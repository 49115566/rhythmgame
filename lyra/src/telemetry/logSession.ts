/**
 * The telemetry write policy — phase 8, milestone 1.
 *
 * One key, one payload, one throttle. This module is `save.ts`'s twin, deliberately and in its own
 * words rather than by import: it imports `record.ts` and a `KeyValueStore` **type** from
 * `@/persistence/storage`, and nothing from React or a device. So the ordering rules below are
 * `tsx --test` assertions rather than a device pass.
 *
 * # The key does not carry the version
 *
 * `LOG_KEY` is `'lyra.telemetry'`, not `'lyra.telemetry.v2'`. The version lives inside the payload,
 * in `TelemetryRecord.schemaVersion`. `save.ts`'s header spends a paragraph on why: a version-2
 * build looking for a version-2 key finds nothing, silently starts every tester at a fresh session,
 * and leaves `parseRecord`'s version branch as dead code that passes its own tests. The paragraph
 * applies here unchanged, and `logSession.test.ts` pins the key and asserts it carries no digit.
 *
 * # Read before write, and the two mechanisms that enforce it
 *
 * This is phase 8's risk 1, and it is the most damaging bug available in this phase **because it is
 * silent**: an append before the read resolves writes an empty record over a real session, and the
 * loss only shows up when the researcher opens the file. Two things prevent it, and both are tested:
 *
 * 1. `load()` subscribes to nothing and installs its lifecycle listener **after** it has read;
 * 2. `append` and `update` are a **total no-op until `load()` has resolved** — they return the
 *    current record (`null`) and neither mutate memory nor schedule a write.
 *
 * Note what the second mechanism is **not**: it is not "buffer until loaded". Buffering would let
 * the in-memory record diverge from the stored one and then overwrite it, which is risk 1 through
 * the second door. The cost is stated plainly because it is real: **an event emitted before the read
 * resolves is dropped.** The read resolves in milliseconds and the host emits nothing before its
 * mount effect, so the window is empty in practice — and a future reader who "fixes" the loss by
 * buffering reintroduces the bug this file exists to prevent.
 *
 * # The lifecycle listener calls `flush()`, never a fresh payload
 *
 * `save.ts`'s single most important line, for the same reason: `flush()` writes only what `update`
 * already queued, so an early, duplicated or post-`stop` event is inert **by construction** rather
 * than by a guard someone has to remember. A listener that took a payload here would bypass
 * `loaded` and could write an empty record over a real session.
 *
 * `FLUSH_APP_STATES` is **imported** from `@/persistence/save` rather than restated: there is one
 * definition of "the player is leaving", so the two writers cannot disagree about it, and
 * `logSession.test.ts` asserts the import rather than a copy.
 *
 * # Why the writes are a throttle with a trailing write
 *
 * `judgement` events arrive **per note**, so a naive append-per-write is one JSON serialisation and
 * one disk write per note: 207 writes for one Expert chart, at exactly the moments the phone is
 * busiest. The first `update` arms one timer of `LOG_DEBOUNCE_MS`; every update inside that window
 * replaces the pending record and arms nothing; the timer writes the **latest** once. So a 207-note
 * run is roughly 2.5 writes per second instead of 207, and the file always ends with the newest
 * state rather than one it passed through.
 *
 * 400 ms is `SAVE_DEBOUNCE_MS`'s number and its reasoning: an order of magnitude longer than a
 * frame, so a burst of judgements is tens of writes rather than hundreds, and shorter than a
 * tester's pause between two actions, so the file on disk is almost always the state on screen.
 *
 * # An update that changes nothing schedules nothing
 *
 * `update(change)` re-caps the result and **if the identity is unchanged and nothing is pending, no
 * timer is armed**. That is what carries `appendEvent`'s no-op identity rule into the write count:
 * a re-delivered event costs zero writes, and `writeCount() === 0` is an assertion rather than a
 * hope. Without it, React 19's double-invoked development effect would write once per mount for a
 * record that did not change.
 *
 * # What `flush()` proves, and what it does not
 *
 * `flush()` **starts** the write immediately; `setItem` finishes later. A kill inside the write's
 * own latency still loses it, and no Node assertion can say otherwise. This file proves "immediate,
 * not deferred to the window"; only the documented restart on the phone speaks to durability.
 *
 * # Nothing here throws
 *
 * A failed `getItem` is a `console.warn` and a first launch; a failed `setItem` is a `console.warn`
 * and a retry on the next `update`. A storage error must not red-box the app the tester is trying to
 * open, and the visible cost — a log one change behind — is better than a crash.
 */

import { FLUSH_APP_STATES } from '@/persistence/save';
import type { KeyValueStore } from '@/persistence/storage';

import {
  EVENT_CAPACITY,
  appendEvent,
  capEvents,
  createRecord,
  parseRecord,
  serializeRecord,
  type TelemetryEvent,
  type TelemetryRecord,
  type TelemetryRefusal,
} from './record';

/* -------------------------------------------------------------------------- */
/* The key and the delay                                                      */
/* -------------------------------------------------------------------------- */

/**
 * The one storage key. **Not** versioned — see the header.
 *
 * Stable for the life of the app, and distinct from `SAVE_KEY` (`'lyra.save'`): the log is
 * researcher data and the save is the player's, they are written by two sessions with two timers,
 * and one key holding both would make the delete chain's scope a question rather than a decision.
 */
export const LOG_KEY = 'lyra.telemetry';

/**
 * `Tuning choice:` how long a pending write waits. See the header for the arithmetic.
 *
 * Equal to `SAVE_DEBOUNCE_MS` on purpose: two writers with two windows are already a burst of two
 * writes on a lifecycle transition, and giving them different numbers would make "which write landed
 * first" a thing someone has to reason about.
 */
export const LOG_DEBOUNCE_MS = 400;

/* -------------------------------------------------------------------------- */
/* The session                                                                */
/* -------------------------------------------------------------------------- */

/**
 * What `load()` found. A refusal is reported rather than thrown; the session keeps a fresh record.
 *
 * `'stored'` means a record was adopted, `'first-launch'` that there was nothing stored — which is
 * not a failure. The `sessionId` is carried on both so a caller can publish the id it is logging
 * under without reading the record first.
 */
export type LogOutcome =
  | {
      readonly ok: true;
      readonly source: 'stored' | 'first-launch';
      readonly sessionId: string;
    }
  | { readonly ok: false; readonly reason: TelemetryRefusal };

/** Everything a session reads and writes. The clock, the capacity and the delay are injected. */
export type LogSessionOptions = {
  readonly storage: KeyValueStore;
  /** The wall clock: `startedAtMs` and the fresh `sessionId`'s seed. Injected, as the store's is. */
  readonly now?: () => number;
  /** The ring buffer's size. `EVENT_CAPACITY` unless a test wants a smaller one. */
  readonly capacity?: number;
  /** The coalescing window. `LOG_DEBOUNCE_MS` unless a test wants a shorter one. */
  readonly delayMs?: number;
  /**
   * A lifecycle-event source, injected for the same reason the clock is: so the flush policy is a
   * Node assertion rather than a phrase in a comment.
   *
   * `TelemetryHost.tsx` (milestone 2) passes `AppState.addEventListener('change', …)` here; the
   * state arrives as a plain `string`, so this module imports nothing from a device. Optional, so a
   * session without one behaves exactly as it otherwise would.
   */
  readonly subscribeAppState?: (listener: (state: string) => void) => () => void;
  /**
   * Mints a fresh session id when nothing stored is readable.
   *
   * The caller's, because React Native has no `crypto.randomUUID` and the app has no other id
   * source; a default is provided so a test need not care, and a test that *does* care injects a
   * counter to prove a stored id is not replaced (and that it is called exactly once).
   *
   * It is handed the injected clock's reading rather than reading the clock itself — the same reason
   * every other clock in this directory is injected, and what lets a test pin a session id.
   */
  readonly newSessionId?: (wallMs: number) => string;
};

/** The whole write policy: read once, coalesce writes, flush on demand. */
export type LogSession = {
  /** Read, parse, adopt or start fresh, then install the lifecycle listener. */
  load(): Promise<LogOutcome>;
  /**
   * The record as it stands, or `null` before `load()` has resolved.
   *
   * `null` rather than a placeholder first-launch record, because "not read yet" is a different
   * thing from "empty" and a caller publishing a `sessionId` that is about to be replaced by the
   * stored one would be wrong for one render.
   */
  record(): TelemetryRecord | null;
  /** Append one event. A **no-op** before `load()` has resolved, and on a re-delivered event. */
  append(event: TelemetryEvent): TelemetryRecord | null;
  /**
   * Replace the record with `change(record)`, re-capped.
   *
   * The one writer, so `append` is `update(r => appendEvent(r, event, capacity))` and a caller that
   * needs to touch `tasks`/`surveys`/`runs` uses the same path.
   */
  update(change: (record: TelemetryRecord) => TelemetryRecord): TelemetryRecord | null;
  /** Write the pending record now. Resolves when it has landed (or failed and been warned). */
  flush(): Promise<void>;
  /** Remove the listener, clear the timer, and flush anything still pending. */
  stop(): void;
};

/**
 * The one write policy.
 *
 * `load()`: read `LOG_KEY` once, parse, adopt the stored record or start a fresh one, **then**
 * install the lifecycle listener. The read comes first because the listener is a writer.
 *
 * `append`/`update`: a no-op until `loaded`, then replace the record and arm one timer.
 *
 * `flush()`: cancel the timer and write now.
 *
 * `stop()`: remove the listener, cancel the timer, and write anything still pending — so an unmount
 * cannot silently drop the last 400 ms of play.
 */
export function createLogSession({
  storage,
  now = Date.now,
  capacity = EVENT_CAPACITY,
  delayMs = LOG_DEBOUNCE_MS,
  subscribeAppState,
  newSessionId = defaultSessionId,
}: LogSessionOptions): LogSession {
  let loaded = false;
  let stopped = false;
  let unsubscribeAppState: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** The record as the app sees it. `null` until the read resolves. */
  let current: TelemetryRecord | null = null;
  /** The record a write would store. `null` when there is nothing new to write. */
  let pending: TelemetryRecord | null = null;
  /** Writes are chained so `flush()` can wait for one already on its way. */
  let chain: Promise<void> = Promise.resolve();

  function clearTimer(): void {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
  }

  /** Take the pending record and write it. Never rejects: a storage error is a warning. */
  function writePending(): Promise<void> {
    const record = pending;
    pending = null;
    if (record === null) return chain;

    const write = async (): Promise<void> => {
      try {
        await storage.setItem(LOG_KEY, serializeRecord(record));
      } catch (error: unknown) {
        // A storage failure on the launch path or mid-run must not take the app down. The visible
        // cost is a log one change behind, and the next `update` retries — the chain is built so one
        // failure cannot stop writing for the rest of the session.
        console.warn('[lyra] telemetry write failed', error);
      }
    };
    chain = chain.then(write);
    return chain;
  }

  function arm(): void {
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      void writePending();
    }, delayMs);
  }

  function update(change: (record: TelemetryRecord) => TelemetryRecord): TelemetryRecord | null {
    // The ordering guarantee, as code: before the read resolves there is no record to change, and a
    // write now could only be an empty one over a real session. Said as a total no-op rather than as
    // a buffer, deliberately — see the header.
    if (!loaded || stopped) return current;

    const base = current;
    if (base === null) return null;

    // Re-capped unconditionally, so "events never exceed the capacity" holds at the session boundary
    // whatever a caller hands it. Double-capping is inert because `capEvents` is identity within the
    // cap, which is what lets `append` reuse the ring buffer's own rule.
    const next = capEvents(change(base), capacity);
    // An update that changes nothing is not a write. This is what carries `appendEvent`'s no-op
    // identity rule into the write count: a re-delivered event costs zero `setItem` calls.
    if (next === base && pending === null) return current;

    current = next;
    pending = next;
    arm();
    return current;
  }

  function append(event: TelemetryEvent): TelemetryRecord | null {
    return update(record => appendEvent(record, event, capacity));
  }

  async function load(): Promise<LogOutcome> {
    let raw: string | null = null;
    try {
      raw = await storage.getItem(LOG_KEY);
    } catch (error: unknown) {
      // The warning-and-continue path `save.ts` takes: an unreadable key is a fresh session, not a
      // refusal, because a refusal is a payload this build can read and chooses not to use.
      console.warn('[lyra] telemetry read failed; starting a fresh session', error);
    }

    // One clock reading for the whole load, so a fresh record's `startedAtMs` and the seed of its id
    // cannot disagree by a millisecond — and so the read happens before anything is stamped.
    const wallMs = now();

    /** A fresh record, minted once. */
    const mint = (): TelemetryRecord =>
      createRecord({ sessionId: newSessionId(wallMs), startedAtMs: wallMs });

    let record: TelemetryRecord;
    let outcome: LogOutcome;
    if (raw === null) {
      // Nothing stored is not a refusal: it is a first launch, and a fresh session is the record.
      record = mint();
      outcome = { ok: true, source: 'first-launch', sessionId: record.sessionId };
    } else {
      const parsed = parseRecord(raw);
      if (parsed.ok) {
        // A stored record is adopted **with its own `sessionId`**, so a relaunch continues the
        // session rather than starting a second one — which is what §3.7's "survives app restarts"
        // means, and why the minted id is not called on this path.
        record = parsed.record;
        outcome = { ok: true, source: 'stored', sessionId: record.sessionId };
      } else {
        // A record this build cannot read is not one it should silently replace: the refusal is
        // reported (and warned), the bytes stay on disk until something is actually appended — so a
        // researcher can still hand over the payload a newer build wrote — and the session logs into
        // a fresh record that only *replaces* them on the first real append.
        console.warn(`[lyra] telemetry refused (${parsed.reason}); starting a fresh session`);
        record = mint();
        outcome = { ok: false, reason: parsed.reason };
      }
    }

    // A session stopped while its read was in flight must not become a writer: React 19's
    // double-invoked development effect creates, stops and recreates, and `stop()` is the only claim
    // that a listener is gone.
    if (stopped) return outcome;

    current = record;
    loaded = true;

    // After the read, always, and behind the one `loaded` guard — the listener is a second writer.
    // Its body calls `flush()` and never `update`: a payload taken here would bypass `loaded` and
    // could write an empty record over a real one. With nothing pending, `flush()` is the tested
    // no-op, so an early or duplicated event is inert.
    unsubscribeAppState?.();
    unsubscribeAppState =
      subscribeAppState?.(state => {
        if ((FLUSH_APP_STATES as readonly string[]).includes(state)) void flush();
      }) ?? null;

    return outcome;
  }

  function flush(): Promise<void> {
    if (stopped && pending === null) return chain;
    clearTimer();
    return writePending();
  }

  function stop(): void {
    if (stopped) return;
    stopped = true;
    clearTimer();
    // The lifecycle listener goes with the session: a double-invoked effect in React 19 development
    // creates a session, stops it and creates another, and a listener left behind would be a second
    // `flush()` on a session that no longer exists — a write nobody asked for.
    unsubscribeAppState?.();
    unsubscribeAppState = null;
    // A pending record is still play that happened. `flush()` is the documented call, and this makes
    // calling it in the other order harmless rather than lossy.
    void writePending();
  }

  return {
    load,
    record: () => current,
    append,
    update,
    flush,
    stop,
  };
}

/**
 * A session id: the wall clock's epoch ms plus a random suffix.
 *
 * Not a UUID and not claimed to be one. React Native has no `crypto.randomUUID` on this target, and
 * the id's only jobs are to be printed in an export's filename and to distinguish two sessions in a
 * researcher's folder — a sortable prefix and four random base-36 digits do both. It takes the
 * clock's reading as an argument rather than calling `Date.now()` itself, so this module reads no
 * clock at all: the injected `now` is the only one, which is what lets a test pin the id.
 */
function defaultSessionId(wallMs: number): string {
  const stamp = Math.trunc(wallMs).toString(36);
  const suffix = Math.floor(Math.random() * 36 ** 4)
    .toString(36)
    .padStart(4, '0');
  return `${stamp}-${suffix}`;
}
