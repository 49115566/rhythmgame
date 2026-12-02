/**
 * The save file — phase 7, milestone 6.
 *
 * One key, one versioned JSON payload, one write policy. This module is the **whole** of
 * persistence's logic and it is deliberately Node-loadable: it imports the store's types and its
 * version constant and nothing else from `src/state/`, and it imports nothing at all from React or
 * a device. `AsyncStorageAdapter.ts` beside it is the single import of
 * `@react-native-async-storage/async-storage`, and `SaveHost.tsx` is the single component. So every
 * claim below is a `tsx --test` assertion rather than a device pass — which matters, because the
 * two failure modes that cost a player their purchases are both orderings, and neither is visible
 * on a screen.
 *
 * # The key does **not** carry the version
 *
 * `SAVE_KEY` is `'lyra.save'`, not `'lyra.save.v2'`. The version lives inside the payload, in
 * `SaveData.saveSchemaVersion`, and that is the only arrangement in which `migrate` can work: a
 * version-2 build looking for `'lyra.save.v2'` would find nothing, silently start every tester at
 * first launch, and leave the migration as dead code that passes its own tests. This is the
 * cheapest way to orphan a save and it leaves no trace, so it is worth a paragraph.
 *
 * # Read before write, and the two mechanisms that enforce it
 *
 * A subscriber installed before hydration fires on a player's first tap and writes first-launch
 * state over a real save. Two things prevent it, and both are tested:
 *
 * 1. `load()` subscribes **after** it has read and hydrated;
 * 2. `schedule` is a no-op until `load()` has resolved, so even a caller that reaches it early
 *    (a host that mounted a frame before the read came back) writes nothing.
 *
 * The session owns both subscriptions rather than `SaveHost`, because the claim has to be an
 * assertion in Node, and a component that imports `react-native` cannot be imported by a test.
 *
 * # The lifecycle flush, and the one line that must not change
 *
 * A force-quit inside the 400 ms window is the one write the debounce loses, so the session takes a
 * `subscribeAppState` hook (milestone 7) and, on `FLUSH_APP_STATES`, calls **`flush()`**.
 *
 * `flush()` and not `schedule(store.saveData())`: `schedule` is guarded by `loaded`, and handing it
 * a freshly-taken `saveData()` would let an *early* event write first-launch state over a real save
 * — the ordering bug above, through a second door. `flush()` writes only what `schedule` already
 * queued, so an early, duplicated or post-`stop` event is inert **by construction** rather than by
 * a guard someone has to remember. That is the single most important line in this file.
 *
 * What it does not prove, stated because the over-claim is the easy one: `flush()` *starts* the
 * write immediately; `setItem` finishes later. A kill inside the write's own latency still loses
 * it, and no Node assertion can say otherwise. `save.test.ts` proves "immediate, not deferred to
 * the window"; only the documented restart on the phone speaks to durability.
 *
 * # Why the writes are a throttle with a trailing write
 *
 * `VolumeSlider` reports at 60 Hz, so a naive subscription is 60 JSON writes a second to
 * AsyncStorage — a disk write per frame of a drag. The first `schedule` arms one timer of
 * `SAVE_DEBOUNCE_MS`; every schedule inside that window replaces the pending payload; the timer
 * writes the **latest** once. So a drag is one write per 400 ms, and it always ends with the value
 * the player left the slider on rather than the value it passed through.
 *
 * `flush()` writes immediately, and it is the call both lifecycle points make: the `AppState`
 * listener (see above) and `stop()` on unmount.
 *
 * # Nothing here throws
 *
 * `parseSave` is on the launch path, so it returns named refusals instead of throwing, and a failed
 * `getItem` or `setItem` is warned rather than propagated: a storage error must not red-box the app
 * the player is trying to open. The four reasons are `'not-json'`, `'not-an-object'`,
 * `'unknown-version'` and `'bad-shape'` — a malformed payload is exercised by more than one input
 * (a missing `missions` and a malformed `missionsDay` are both `'bad-shape'`), but "no version
 * field" is more honestly a bad shape than a fifth class of its own.
 */

import { MISSION_IDS, dayKeyOf, type MissionState } from '@/state/missions';
import type { ProfileState } from '@/state/profile';
import { initialSettings, SETTING_KEYS, type Settings } from '@/state/settings';
import { SAVE_SCHEMA_VERSION, type SaveData } from '@/state/store';

import type { KeyValueStore } from './storage';

/* -------------------------------------------------------------------------- */
/* The key, the delay and the version                                         */
/* -------------------------------------------------------------------------- */

/**
 * The one storage key. **Not** versioned — see the header.
 *
 * `'lyra.save'` is stable for the life of the app; the format version is inside the payload, so a
 * build that adds a field can still read what the build before it wrote.
 */
export const SAVE_KEY = 'lyra.save';

/**
 * `Tuning choice:` how long a pending write waits.
 *
 * 400 ms is longer than a slider frame (17 ms) by two orders of magnitude — so a drag is tens of
 * writes rather than hundreds — and shorter than a player's pause between two adjustments, so the
 * file on disk is almost always the state on screen. The one case it loses is a force-quit inside
 * the window, which is exactly what milestone 7's `AppState` flush is for.
 */
export const SAVE_DEBOUNCE_MS = 400;

/**
 * The app states that mean "the player is leaving", so the pending write must not wait.
 *
 * `'background'` is the one that matters: iOS gives an app a short window there and then may kill
 * it. `'inactive'` is included because iOS fires it *first* — the app switcher, an incoming call,
 * the notification shade — and it is therefore one earlier safety point for free: the second event
 * finds `pending === null`, which is the already-tested "a flush with nothing pending writes
 * nothing" path rather than a second write.
 *
 * A constant rather than a literal inside the listener, because "which transitions count as
 * leaving" is a policy decision a test asserts as a set (`save.test.ts`) rather than a string
 * buried in a callback. `save.ts` stays device-free: the state arrives as a plain `string`.
 */
export const FLUSH_APP_STATES = ['background', 'inactive'] as const;

/* -------------------------------------------------------------------------- */
/* Parsing                                                                    */
/* -------------------------------------------------------------------------- */

/** Why a stored payload was refused. Four reasons, and `parseSave` never throws one. */
export type SaveRefusal = 'not-json' | 'not-an-object' | 'unknown-version' | 'bad-shape';

/** The result of reading a stored payload: the save, or why it could not be used. */
export type ParseOutcome =
  | { readonly ok: true; readonly save: SaveData; readonly migratedFrom?: number }
  | { readonly ok: false; readonly reason: SaveRefusal };

/** `SaveData` as a string. The only serializer, so a test's round trip is the app's. */
export function serializeSave(save: SaveData): string {
  return JSON.stringify(save);
}

/** A local `YYYY-MM-DD` day key, which is what `missionsDay` holds. */
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Read a stored payload. **Never throws** — this is the launch path.
 *
 * The order of the refusals is the order in which a payload fails: text that is not JSON, JSON that
 * is not an object (an array, a number, `null`), an object whose version this build does not know,
 * and an object whose fields are the wrong shape. Each is a different thing to tell a tester.
 */
export function parseSave(raw: string, nowMs: number = Date.now()): ParseOutcome {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'not-json' };
  }
  if (!isRecord(value)) return { ok: false, reason: 'not-an-object' };
  return migrate(value, nowMs);
}

/**
 * Bring a versioned payload up to `SAVE_SCHEMA_VERSION`, or refuse it.
 *
 * Version 1 had no `missionsDay`: a version-1 build never tracked a day, so its missions are
 * today's set and today's key is filled in. That is the whole migration — `profile`, `settings` and
 * `missions` are unchanged shapes, which is why the bump is safe rather than a rewrite.
 *
 * A version **newer** than this build is refused as `'unknown-version'` rather than guessed at. The
 * cost of refusing is that a player who downgraded sees first launch; the cost of guessing is a
 * corrupted save.
 */
export function migrate(payload: Record<string, unknown>, nowMs: number): ParseOutcome {
  const version = payload.saveSchemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    return { ok: false, reason: 'bad-shape' };
  }
  if (version !== 1 && version !== SAVE_SCHEMA_VERSION) {
    return { ok: false, reason: 'unknown-version' };
  }

  const profile = parseProfile(payload.profile);
  if (profile === null) return { ok: false, reason: 'bad-shape' };

  const settings = parseSettings(payload.settings);
  if (settings === null) return { ok: false, reason: 'bad-shape' };

  const missions = parseMissions(payload.missions);
  if (missions === null) return { ok: false, reason: 'bad-shape' };

  let missionsDay: string;
  if (version === 1) {
    missionsDay = dayKeyOf(new Date(nowMs));
  } else if (typeof payload.missionsDay === 'string' && DAY_KEY.test(payload.missionsDay)) {
    missionsDay = payload.missionsDay;
  } else {
    return { ok: false, reason: 'bad-shape' };
  }

  const save: SaveData = {
    saveSchemaVersion: SAVE_SCHEMA_VERSION,
    profile,
    settings,
    missions,
    missionsDay,
  };

  // The migrated-from version is reported rather than hidden, so a caller can log it: seeing "a
  // version-1 save was migrated" once in a tester's console is how this code path gets exercised
  // at all.
  return version === 1 ? { ok: true, save, migratedFrom: version } : { ok: true, save };
}

/* -------------------------------------------------------------------------- */
/* Shape validation                                                           */
/* -------------------------------------------------------------------------- */

/**
 * How deep the validation goes, and why it stops there.
 *
 * Every top-level field must be present with the right primitive type, all eight setting keys must
 * be present with their row's own type, the three missions must be the three known ids **in
 * `MISSION_IDS` order** (the store compares missions by index, so a reordered set is not a set this
 * build can advance), and `missionsDay` must look like a day key.
 *
 * It stops there deliberately. A validator that checked every `bests` leaf would be a second
 * implementation of `ProfileState` — one that has to be kept in step with the first, with its own
 * tests, to defend against a payload only a hostile editor produces. The trust boundary here is the
 * app's own file, and what a corrupt *leaf* can do (a `null` score on a row that should have one)
 * is a rendering question no validator would fully answer anyway.
 *
 * **Unknown extra keys are ignored**, and that is load-bearing rather than lenient: a build that
 * adds a field writes it, and a validator that refused unknown keys would make that build refuse
 * its own save on the next launch.
 */
function parseProfile(value: unknown): ProfileState | null {
  if (!isRecord(value)) return null;
  if (!isFiniteNumber(value.level) || !isFiniteNumber(value.xp) || !isFiniteNumber(value.coins)) {
    return null;
  }
  if (!isStringArray(value.ownedSkins) || !isStringArray(value.ownedPartners)) return null;

  const equipped = value.equipped;
  if (!isRecord(equipped)) return null;
  if (typeof equipped.skin !== 'string' || typeof equipped.partner !== 'string') return null;

  if (!isRecord(value.bests)) return null;

  // The checks above are the whole claim; the cast is the one place this file asserts rather than
  // proves, and the compiler is told by the comment rather than by a lie about `unknown`.
  return value as unknown as ProfileState;
}

function parseSettings(value: unknown): Settings | null {
  if (!isRecord(value)) return null;

  // The expected primitive type per row comes from the defaults rather than from a second list, so
  // a ninth setting is validated by existing rather than by someone remembering to add it here.
  const defaults = initialSettings();
  for (const key of SETTING_KEYS) {
    if (typeof value[key] !== typeof defaults[key]) return null;
  }
  if (!Number.isFinite(value.noteSpeed)) return null;

  return value as unknown as Settings;
}

function parseMissions(value: unknown): readonly MissionState[] | null {
  if (!Array.isArray(value) || value.length !== MISSION_IDS.length) return null;

  const missions: MissionState[] = [];
  for (const [index, id] of MISSION_IDS.entries()) {
    const mission = value[index];
    if (!isRecord(mission)) return null;
    if (mission.id !== id) return null;
    if (typeof mission.label !== 'string') return null;
    if (!isWholeNumber(mission.target) || mission.target <= 0) return null;
    if (!isWholeNumber(mission.progress) || mission.progress < 0) return null;
    if (typeof mission.complete !== 'boolean') return null;
    if (!isWholeNumber(mission.rewardCoins) || mission.rewardCoins < 0) return null;
    missions.push(mission as unknown as MissionState);
  }
  return missions;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A finite number — the store's `nextSettingValue` refuses `NaN` and so does a save. */
function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** A whole number ≥ 0 — a mission counter, never a fraction and never `NaN`. */
function isWholeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every(entry => typeof entry === 'string');
}

/* -------------------------------------------------------------------------- */
/* The session                                                                */
/* -------------------------------------------------------------------------- */

/**
 * What a save session needs from the app store — three functions, so `save.ts` has no runtime
 * dependency on `src/state/store.ts`'s singleton and a test can hand it a fake.
 *
 * `@/state/store` satisfies this structurally (`saveData`, `subscribe`, `hydrateFrom`), which is
 * what `SaveHost.tsx` passes.
 */
export type SaveStore = {
  /** The live state, as save data. */
  saveData(): SaveData;
  /** Subscribe to changes. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** Adopt a persisted save as the live state. */
  hydrateFrom(save: SaveData, nowMs?: number): void;
};

/** What `load()` found. A refusal is reported rather than thrown; the session keeps first launch. */
export type LoadOutcome =
  | {
      readonly ok: true;
      /** `'stored'` when a save was adopted, `'first-launch'` when there was nothing stored. */
      readonly source: 'stored' | 'first-launch';
      /** The version a migration upgraded, when one was adopted from an older build. */
      readonly migratedFrom?: number;
    }
  | { readonly ok: false; readonly reason: SaveRefusal };

/** Everything a session reads and writes. The clock and the delay are injected, as the store's are. */
export type SaveSessionOptions = {
  readonly storage: KeyValueStore;
  readonly store: SaveStore;
  /** The wall clock. Injected for the migration's day key and for `hydrateFrom`'s rollover. */
  readonly now?: () => number;
  /** The coalescing window. `SAVE_DEBOUNCE_MS` unless a test wants a shorter one. */
  readonly delayMs?: number;
  /**
   * A lifecycle-event source, injected for the same reason the clock is: so the flush policy is a
   * Node assertion rather than a phrase in a comment.
   *
   * `SaveHost.tsx` passes `AppState.addEventListener('change', …)` here; the state arrives as a
   * plain `string`, so `save.ts` imports nothing from a device. Optional, so every session without
   * one behaves exactly as it did before milestone 7 and a test can leave it out.
   */
  readonly subscribeAppState?: (listener: (state: string) => void) => () => void;
};

/** The whole persistence policy: read once, subscribe after, coalesce writes, flush on demand. */
export type SaveSession = {
  /** Read, migrate, hydrate, then subscribe. Resolves once the launch state is decided. */
  load(): Promise<LoadOutcome>;
  /** Queue a write of `save`, coalesced. A **no-op** before `load()` has resolved. */
  schedule(save: SaveData): void;
  /** Write the pending payload now. Resolves when it has landed (or failed and been warned). */
  flush(): Promise<void>;
  /**
   * Stop coalescing, unsubscribe from the store **and** from app-state events, and flush. Call
   * `flush()` first if the write must be awaited; a pending write is also flushed here.
   */
  stop(): void;
};

/**
 * The one persistence policy.
 *
 * `load()`: read `SAVE_KEY` once; parse; hydrate the store or keep first launch; **then** subscribe.
 * The subscription is the session's, not the host's, so "nothing is written before the read
 * resolves" is a Node assertion (`save.test.ts`) instead of a comment on a component.
 *
 * `schedule(save)`: remember the payload and arm one timer. A second schedule inside the window
 * replaces the payload and arms nothing.
 *
 * `flush()`: cancel the timer and write now.
 *
 * `stop()`: unsubscribe, remove the lifecycle listener, cancel the timer, and flush anything still
 * pending (fire and forget) — so an unmount cannot silently drop the last 400 ms of play.
 *
 * The `AppState` listener is installed in the **same** conditional block as the store
 * subscription, which is not tidiness: both are writers, so both must sit behind the one `loaded`
 * guard that stops a write before the read resolves. Its body calls `flush()` and never
 * `schedule()`, for the reason the header states at length.
 */
export function createSaveSession({
  storage,
  store,
  now = Date.now,
  delayMs = SAVE_DEBOUNCE_MS,
  subscribeAppState,
}: SaveSessionOptions): SaveSession {
  let loaded = false;
  let stopped = false;
  let unsubscribe: (() => void) | null = null;
  let unsubscribeAppState: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: SaveData | null = null;
  /** Writes are chained so `flush()` can wait for one already on its way. */
  let chain: Promise<void> = Promise.resolve();

  function clearTimer(): void {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
  }

  /** Take the pending payload and write it. Never rejects: a storage error is a warning. */
  function writePending(): Promise<void> {
    const save = pending;
    pending = null;
    if (save === null) return chain;

    const write = async (): Promise<void> => {
      try {
        await storage.setItem(SAVE_KEY, serializeSave(save));
      } catch (error: unknown) {
        // A storage failure on the launch path or mid-drag must not take the app down. The visible
        // cost is a save that is one change behind, which is better than a red box.
        console.warn('[lyra] save write failed', error);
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

  function schedule(save: SaveData): void {
    // The ordering guarantee, as code: before the read resolves there is nothing to compare
    // against, so a write now could only be first-launch state over a real save.
    if (!loaded || stopped) return;
    pending = save;
    arm();
  }

  async function load(): Promise<LoadOutcome> {
    let raw: string | null = null;
    try {
      raw = await storage.getItem(SAVE_KEY);
    } catch (error: unknown) {
      console.warn('[lyra] save read failed; starting at first launch', error);
    }

    let outcome: LoadOutcome;
    if (raw === null) {
      // Nothing stored is not a refusal: it is a first launch, and the sketch's state stands.
      outcome = { ok: true, source: 'first-launch' };
    } else {
      const parsed = parseSave(raw, now());
      if (parsed.ok) {
        store.hydrateFrom(parsed.save, now());
        outcome =
          parsed.migratedFrom === undefined
            ? { ok: true, source: 'stored' }
            : { ok: true, source: 'stored', migratedFrom: parsed.migratedFrom };
      } else {
        // A save this build cannot read is not one it should silently replace: the player keeps
        // first launch, the reason is warned, and the next real change overwrites it.
        console.warn(`[lyra] save refused (${parsed.reason}); starting at first launch`);
        outcome = { ok: false, reason: parsed.reason };
      }
    }

    if (!stopped) {
      loaded = true;
      // **After** hydrating, always. A subscriber installed first would fire on hydration's one
      // notification and write first-launch state over the save it was in the middle of reading.
      unsubscribe?.();
      unsubscribe = store.subscribe(() => {
        schedule(store.saveData());
      });

      // The lifecycle listener is a *second* writer, so it sits behind the same guard and for the
      // same reason. Its body calls `flush()`, never `schedule(store.saveData())`: a payload taken
      // here would bypass `loaded` and could write first-launch state over a real save. With no
      // pending payload `flush()` is the tested no-op, so an early or duplicated event is inert.
      unsubscribeAppState?.();
      unsubscribeAppState =
        subscribeAppState?.(state => {
          if ((FLUSH_APP_STATES as readonly string[]).includes(state)) void flush();
        }) ?? null;
    }

    return outcome;
  }

  function flush(): Promise<void> {
    clearTimer();
    return writePending();
  }

  function stop(): void {
    stopped = true;
    clearTimer();
    unsubscribe?.();
    unsubscribe = null;
    // The lifecycle listener goes with the store subscription: a double-invoked effect in React 19
    // development creates a session, stops it and creates another, and a listener left behind would
    // be a second `flush()` on a session that no longer exists — a write nobody asked for.
    unsubscribeAppState?.();
    unsubscribeAppState = null;
    // A pending write is still a change the player made. `flush()` is the documented call, and this
    // makes calling it in the other order harmless rather than lossy.
    void writePending();
  }

  return { load, schedule, flush, stop };
}
