/**
 * The telemetry write policy — phase 8, milestone 1.
 *
 * The milestone's gate, and `save.test.ts`'s twin. Every claim here is about an ordering or a count,
 * which is why none of them is provable on a screenshot:
 *
 * - **nothing is written before the read resolves**, which is phase 8's risk 1 and the single most
 *   damaging bug available in it — an append before `load` would write an empty record over a real
 *   session, and the loss is silent until a researcher opens the file;
 * - ten appends inside the window are **one** `setItem` of the last record, so a 207-note run is a
 *   few writes rather than one per note;
 * - an update that changes nothing writes **nothing**, which is what carries `appendEvent`'s
 *   identity rule into the write count;
 * - `flush()` writes immediately, and a flush with nothing pending does not resurrect a written
 *   record;
 * - a stored record is adopted **with its own `sessionId`**, so a relaunch continues a session
 *   rather than starting a second one;
 * - a refused payload is not overwritten until something is appended, and then a valid record
 *   replaces it;
 * - the lifecycle flush: `'background'`/`'inactive'` write a pending record without waiting out the
 *   window, `'active'` does not, the listener is not installed until the read resolves, and `stop()`
 *   removes it;
 * - a failing storage warns rather than throwing, and the session keeps writing afterwards.
 *
 * The source scans at the end are the claims that rot silently: neither module may import React,
 * React Native, Skia or an `expo-` package (this file *imports* them, so a device import would fail
 * at load rather than at an assertion — `save.test.ts`'s stated trap), `logSession.ts` must **import**
 * `FLUSH_APP_STATES` rather than restate it, and it must not read `performance.now()` — the two
 * clocks belong to the emitting seam, not to the policy.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { FLUSH_APP_STATES } from '@/persistence/save';
import { createMemoryStore, type KeyValueStore, type MemoryStore } from '@/persistence/storage';

import {
  EVENT_CAPACITY,
  TELEMETRY_SCHEMA_VERSION,
  appendEvent,
  createRecord,
  parseRecord,
  serializeRecord,
  type TelemetryEvent,
  type TelemetryRecord,
} from './record';
import { LOG_DEBOUNCE_MS, LOG_KEY, createLogSession, type LogSession } from './logSession';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/** A fixed wall clock: 2026-03-14, 10:00 local. */
const NOW_MS = new Date(2026, 2, 14, 10, 0, 0).getTime();

const STORED_ID = 'stored-session';

/** An id minter that counts its calls, so "a stored id is not replaced" is proved rather than assumed. */
function countingIds(): { newSessionId: (wallMs: number) => string; calls: () => number } {
  let calls = 0;
  return {
    newSessionId: (wallMs: number) => {
      calls += 1;
      return `minted-${calls}-${wallMs}`;
    },
    calls: () => calls,
  };
}

function aTap(index: number): TelemetryEvent {
  return {
    kind: 'tap',
    atMs: 100 + index,
    wallMs: NOW_MS + 100 + index,
    screen: '/home',
    control: 'pill',
    label: `press ${index}`,
  };
}

/** A stored record with `count` events, as the app would have written it. */
function aStoredRecord(count = 3): TelemetryRecord {
  let record = createRecord({ sessionId: STORED_ID, startedAtMs: NOW_MS - 60_000 });
  for (let index = 0; index < count; index += 1) record = appendEvent(record, aTap(index));
  return record;
}

/** A session factory: the common options, with the test's overrides on top. */
function aSession(
  storage: KeyValueStore,
  overrides: Partial<Parameters<typeof createLogSession>[0]> = {},
): LogSession {
  const ids = countingIds();
  return createLogSession({
    storage,
    now: () => NOW_MS,
    newSessionId: ids.newSessionId,
    ...overrides,
  });
}

/** Let a timer run. Real timers, short window — the policy has no other clock. */
function wait(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** A storage whose `getItem` resolves only when the test says so — the read-in-flight case. */
function gatedStorage(initial: string | null): { storage: MemoryStore; release(): void } {
  const inner = createMemoryStore(initial === null ? {} : { [LOG_KEY]: initial });
  let release: () => void = () => {};
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });

  return {
    storage: {
      ...inner,
      getItem: async (key: string) => {
        await gate;
        return inner.getItem(key);
      },
    },
    release: () => release(),
  };
}

/**
 * A stand-in for `react-native`'s `AppState`, in the shape `logSession.ts` asks for.
 *
 * A plain emitter, because the whole point of the injected `subscribeAppState` option is that the
 * lifecycle policy is drivable in Node with no device. `listeners()` is how "the listener is not
 * installed before the read resolves" and "`stop()` removes it" become counts rather than comments.
 */
type FakeAppState = {
  subscribe: (listener: (state: string) => void) => () => void;
  emit(state: string): void;
  listeners: () => number;
};

function fakeAppState(): FakeAppState {
  const listeners = new Set<(state: string) => void>();
  return {
    subscribe: (listener: (state: string) => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit: (state: string) => {
      for (const listener of listeners) listener(state);
    },
    listeners: () => listeners.size,
  };
}

/** `console.warn`'s calls, captured so "warns rather than throws" is asserted rather than heard. */
function captureWarnings(): { warnings: string[]; restore(): void } {
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => {
    warnings.push(args.map(String).join(' '));
  };
  return {
    warnings,
    restore: () => {
      console.warn = original;
    },
  };
}

/* -------------------------------------------------------------------------- */
/* The key and the delay                                                      */
/* -------------------------------------------------------------------------- */

describe('the key and the window', () => {
  test('LOG_KEY is stable, unversioned, and distinct from the save', () => {
    // The cheapest way to orphan every tester's session: a build looking for 'lyra.telemetry.v2'
    // finds nothing, starts a fresh session, and leaves `parseRecord`'s version branch dead.
    assert.equal(LOG_KEY, 'lyra.telemetry');
    assert.ok(!/\d/.test(LOG_KEY), `LOG_KEY carries a version: ${LOG_KEY}`);
    assert.notEqual(LOG_KEY, 'lyra.save', 'the log and the save share a key');
  });

  test('the window matches the save’s, so the two writers cannot disagree about a burst', () => {
    assert.equal(LOG_DEBOUNCE_MS, 400);
  });
});

/* -------------------------------------------------------------------------- */
/* The ordering rule — the one that silently costs a session                  */
/* -------------------------------------------------------------------------- */

describe('nothing is written before the read resolves', () => {
  test('an append during the read writes nothing and is not deferred either', async () => {
    const gated = gatedStorage(serializeRecord(aStoredRecord()));
    const session = aSession(gated.storage, { delayMs: 5 });

    const loading = session.load();
    // The read is a promise; a write scheduled synchronously here would be the bug.
    assert.equal(gated.storage.writeCount(), 0, 'the session wrote before its read resolved');

    // An event during the read — a host that mounted a frame early. It is a **total** no-op: not
    // buffered, because a buffered event would let the in-memory record diverge from the stored one
    // and then overwrite it, which is the same bug through a second door.
    const duringRead = session.append(aTap(0));
    assert.equal(duringRead, null, 'append returned a record before the read resolved');
    assert.equal(session.record(), null, 'record() answered before the read resolved');

    await wait(30);
    assert.equal(gated.storage.writeCount(), 0, 'a pre-load append wrote after the window');
    assert.equal(gated.storage.peek(LOG_KEY), serializeRecord(aStoredRecord()), 'the stored record was replaced');

    gated.release();
    const outcome = await loading;
    assert.deepEqual(outcome, { ok: true, source: 'stored', sessionId: STORED_ID });

    // The cost, stated as an assertion: the pre-load event was dropped rather than buffered.
    assert.equal(session.record()?.events.length, 3, 'the pre-load event was secretly kept');
    session.stop();
  });

  test('append and update are no-ops before load, even when called directly', async () => {
    const gated = gatedStorage(null);
    const session = aSession(gated.storage, { delayMs: 5 });

    assert.equal(session.append(aTap(0)), null);
    assert.equal(session.update(record => appendEvent(record, aTap(1))), null);
    await wait(30);
    assert.equal(gated.storage.writeCount(), 0, 'an update before the read wrote');

    gated.release();
    await session.load();
    session.append(aTap(2));
    await wait(30);
    assert.equal(gated.storage.writeCount(), 1, 'an append after the read did not write');
    assert.equal(session.record()?.events.length, 1, 'the post-load event is not the only one');
    session.stop();
  });

  test('a lifecycle event during the read writes nothing', async () => {
    // The listener is a *second* writer, so it must sit behind the same `loaded` guard — and a
    // listener installed early would be able to flush a payload taken before the read.
    const save = serializeRecord(aStoredRecord());
    const gated = gatedStorage(save);
    const appState = fakeAppState();
    const session = aSession(gated.storage, { subscribeAppState: appState.subscribe });

    const loading = session.load();
    assert.equal(appState.listeners(), 0, 'the lifecycle listener was installed before the read resolved');

    gated.release();
    await loading;
    assert.equal(appState.listeners(), 1, 'the lifecycle listener was never installed');

    session.stop();
    assert.equal(appState.listeners(), 0, 'stop() left the lifecycle listener attached');
  });
});

/* -------------------------------------------------------------------------- */
/* The read itself                                                            */
/* -------------------------------------------------------------------------- */

describe('load()', () => {
  test('a stored record is adopted with its own sessionId, and no id is minted', async () => {
    // "The log survives a restart" is exactly this: the same id, the same events, one session.
    const stored = aStoredRecord(5);
    const storage = createMemoryStore({ [LOG_KEY]: serializeRecord(stored) });
    const ids = countingIds();
    const session = createLogSession({
      storage,
      now: () => NOW_MS,
      newSessionId: ids.newSessionId,
    });

    const outcome = await session.load();
    assert.deepEqual(outcome, { ok: true, source: 'stored', sessionId: STORED_ID });
    assert.equal(ids.calls(), 0, 'a stored record’s session was replaced by a minted id');

    const record = session.record();
    assert.ok(record !== null);
    assert.equal(record.sessionId, STORED_ID);
    assert.equal(record.startedAtMs, NOW_MS - 60_000, 'the stored start time was not kept');
    assert.equal(record.events.length, 5);
    session.stop();
  });

  test('an empty storage is a first launch, not a refusal', async () => {
    const storage = createMemoryStore();
    const ids = countingIds();
    const session = createLogSession({ storage, now: () => NOW_MS, newSessionId: ids.newSessionId });

    const outcome = await session.load();
    assert.ok(outcome.ok);
    assert.equal(outcome.source, 'first-launch');
    assert.equal(ids.calls(), 1, 'a first launch did not mint an id');

    const record = session.record();
    assert.ok(record !== null);
    assert.equal(record.sessionId, `minted-1-${NOW_MS}`, 'the minted id was not built from the injected clock');
    assert.equal(record.startedAtMs, NOW_MS, 'startedAtMs did not come from the injected clock');
    assert.equal(record.schemaVersion, TELEMETRY_SCHEMA_VERSION);
    assert.deepEqual(record.events, []);
    assert.equal(record.droppedEvents, 0);
    session.stop();
  });

  test('a refused payload is not overwritten until something is appended, and then it is replaced', async () => {
    // `save.test.ts`'s milestone-7 test, whose reasoning transfers exactly: the refusal must not be
    // permanent, and it must not be a licence to write over bytes a newer build produced.
    const refused = '{"schemaVersion":99}';
    const storage = createMemoryStore({ [LOG_KEY]: refused });
    const session = aSession(storage, { delayMs: 5 });

    assert.deepEqual(await session.load(), { ok: false, reason: 'unknown-version' });
    assert.equal(storage.writeCount(), 0, 'a refused payload was overwritten on load');

    await wait(30);
    assert.equal(storage.writeCount(), 0, 'the refusal wrote once the window closed, with nothing pending');
    assert.equal(storage.peek(LOG_KEY), refused, 'the refused payload was replaced');

    session.append(aTap(0));
    await wait(30);

    assert.equal(storage.writeCount(), 1, 'a real append after a refusal did not write');
    const reparsed = parseRecord(storage.peek(LOG_KEY) ?? '');
    assert.ok(reparsed.ok, reparsed.ok ? '' : `the replacing record was itself refused: ${reparsed.reason}`);
    assert.equal(reparsed.record.events.length, 1);
    assert.notEqual(reparsed.record.sessionId, '');
    session.stop();
  });

  test('an unreadable storage is a first launch, not a refusal', async () => {
    const warnings = captureWarnings();
    try {
      const session = aSession({
        getItem: () => Promise.reject(new Error('unreadable')),
        setItem: () => Promise.resolve(),
        removeItem: () => Promise.resolve(),
      });

      const outcome = await session.load();
      assert.ok(outcome.ok, 'an unreadable key was reported as a refusal');
      assert.equal(outcome.source, 'first-launch');
      assert.ok(warnings.warnings.length >= 1, 'the read failure was silent');
      session.stop();
    } finally {
      warnings.restore();
    }
  });

  test('a session stopped mid-read never adopts the payload it read', async () => {
    // React 19's double-invoked development effect creates a session, stops it and creates another.
    // A stopped session that went on to `loaded = true` would be a second writer nobody owns.
    const gated = gatedStorage(serializeRecord(aStoredRecord()));
    const session = aSession(gated.storage, { delayMs: 5 });

    const loading = session.load();
    session.stop();
    gated.release();
    await loading;

    assert.equal(session.record(), null, 'a stopped session adopted a record');
    session.append(aTap(0));
    await wait(20);
    assert.equal(gated.storage.writeCount(), 0, 'a stopped session wrote');
  });
});

/* -------------------------------------------------------------------------- */
/* The throttle                                                               */
/* -------------------------------------------------------------------------- */

describe('the throttle', () => {
  test('ten appends inside the window are one write of the last record, in order', async () => {
    const storage = createMemoryStore();
    const session = aSession(storage, { delayMs: 25 });
    await session.load();

    for (let index = 0; index < 10; index += 1) session.append(aTap(index));
    await wait(60);

    assert.equal(storage.writeCount(), 1, 'a burst of ten appends was not coalesced');
    const parsed = parseRecord(storage.peek(LOG_KEY) ?? '');
    assert.ok(parsed.ok);
    assert.deepEqual(
      parsed.record.events.map(event => (event as { label: string }).label),
      Array.from({ length: 10 }, (_unused, index) => `press ${index}`),
      'the payload does not hold the ten events in order',
    );
    session.stop();
  });

  test('a second burst after a write is a second write', async () => {
    // A throttle that never fires again would pass the coalescing test and fail this one.
    const storage = createMemoryStore();
    const session = aSession(storage, { delayMs: 10 });
    await session.load();

    session.append(aTap(0));
    await wait(40);
    session.append(aTap(1));
    await wait(40);

    assert.equal(storage.writeCount(), 2, 'the throttle wrote once for two windows');
    const parsed = parseRecord(storage.peek(LOG_KEY) ?? '');
    assert.ok(parsed.ok);
    assert.equal(parsed.record.events.length, 2, 'the second write did not hold both events');
    session.stop();
  });

  test('an update that changes nothing writes nothing', async () => {
    // `appendEvent` returns the record by identity for a re-delivered newest event, and this is where
    // that identity reaches the disk: React 19's double-invoked effect must cost zero writes.
    const storage = createMemoryStore();
    const session = aSession(storage, { delayMs: 10 });
    await session.load();

    const event = aTap(0);
    session.append(event);
    await wait(40);
    assert.equal(storage.writeCount(), 1);

    // The same event object, delivered again.
    const unchanged = session.append(event);
    assert.equal(unchanged, session.record(), 'a re-delivered event changed the record');
    await wait(40);

    assert.equal(storage.writeCount(), 1, 'a re-delivered event caused a write');
    // And the same through `update` directly, which is the same path `append` takes.
    session.update(record => record);
    await wait(40);
    assert.equal(storage.writeCount(), 1, 'an identity update caused a write');
    session.stop();
  });

  test('update re-caps, so the session’s invariant does not depend on the caller', async () => {
    const storage = createMemoryStore();
    const session = aSession(storage, { capacity: 3, delayMs: 5 });
    await session.load();

    // A caller that ignores the cap entirely — the shape a future milestone's bulk import would have.
    const fat = session.update(record => {
      let grown = record;
      for (let index = 0; index < 5_010; index += 1) grown = appendEvent(grown, aTap(index), 10_000);
      return grown;
    });
    assert.ok(fat !== null);
    assert.equal(fat.events.length, 3, 'update did not re-cap');

    await wait(30);
    const parsed = parseRecord(storage.peek(LOG_KEY) ?? '');
    assert.ok(parsed.ok);
    assert.equal(parsed.record.events.length, 3);
    assert.equal(parsed.record.droppedEvents, 5_007, 'the dropped count is not the exact loss');
    // The newest events survive, which is the whole point of a ring buffer over a truncation.
    assert.equal((parsed.record.events[2] as { label: string }).label, 'press 5009');
    session.stop();
  });

  test('the default capacity is the record’s own, not a second number', async () => {
    // A session with no `capacity` must cap at `EVENT_CAPACITY`, or the schema document's number is a
    // statement about a constant nothing uses.
    const storage = createMemoryStore();
    const session = aSession(storage, { delayMs: 5 });
    await session.load();
    session.update(record => ({ ...record, events: Array.from({ length: EVENT_CAPACITY + 2 }, (_u, i) => aTap(i)) }));
    const capped = session.record();
    assert.ok(capped !== null);
    assert.equal(capped.events.length, EVENT_CAPACITY);
    assert.equal(capped.droppedEvents, 2);
    session.stop();
  });
});

/* -------------------------------------------------------------------------- */
/* flush()                                                                    */
/* -------------------------------------------------------------------------- */

describe('flush()', () => {
  test('writes the latest record immediately rather than waiting for the window', async () => {
    const storage = createMemoryStore();
    // A window far longer than the test: a write that lands can only be `flush()`'s.
    const session = aSession(storage, { delayMs: 60_000 });
    await session.load();

    session.append(aTap(0));
    session.append(aTap(1));
    assert.equal(storage.writeCount(), 0, 'an append wrote before the window closed');

    await session.flush();
    // One turn of the timer queue: `flush()` starts the write synchronously and the memory store
    // resolves immediately. Deliberately not `wait(delayMs)` — the point is that the write does not
    // wait for the window. (This proves "immediate, not deferred"; it does not claim a force-quit
    // inside `setItem`'s own latency is safe. Nothing headless can.)
    await wait(0);

    assert.equal(storage.writeCount(), 1, 'flush() did not write the pending record');
    const parsed = parseRecord(storage.peek(LOG_KEY) ?? '');
    assert.ok(parsed.ok);
    assert.equal(parsed.record.events.length, 2);
    session.stop();
  });

  test('is a no-op with nothing pending, and does not resurrect a written record', async () => {
    // A backgrounded idle app must not churn a disk write per lock/unlock cycle. This is also why
    // `'inactive'` arriving after `'background'` is free rather than a second write.
    const storage = createMemoryStore();
    const session = aSession(storage, { delayMs: 10 });
    await session.load();

    session.append(aTap(0));
    await wait(40);
    const writes = storage.writeCount();
    await session.flush();

    assert.equal(storage.writeCount(), writes, 'a flush with nothing pending wrote the last record again');
    session.stop();
  });
});

/* -------------------------------------------------------------------------- */
/* The lifecycle flush                                                        */
/* -------------------------------------------------------------------------- */

describe('the AppState flush', () => {
  test('FLUSH_APP_STATES is the save’s, imported rather than restated', async () => {
    // One definition of "the player is leaving", so the two writers cannot drift. Asserted at the
    // value level here and at the import level in the source scans below.
    assert.deepEqual([...FLUSH_APP_STATES].sort(), ['background', 'inactive']);
    assert.ok(!(FLUSH_APP_STATES as readonly string[]).includes('active'));
  });

  test('background writes a pending record without waiting out the window', async () => {
    const storage = createMemoryStore();
    const appState = fakeAppState();
    const session = aSession(storage, { delayMs: 60_000, subscribeAppState: appState.subscribe });
    await session.load();

    session.append(aTap(0));
    assert.equal(storage.writeCount(), 0, 'the append wrote before the window closed');

    appState.emit('background');
    await wait(0);

    assert.equal(storage.writeCount(), 1, 'a background event did not write the pending record');
    session.stop();
  });

  test('inactive also flushes — the earlier of iOS’s two leaving events', async () => {
    const storage = createMemoryStore();
    const appState = fakeAppState();
    const session = aSession(storage, { delayMs: 60_000, subscribeAppState: appState.subscribe });
    await session.load();

    session.append(aTap(0));
    appState.emit('inactive');
    await wait(0);

    assert.equal(storage.writeCount(), 1);
    session.stop();
  });

  test('active writes nothing, and a background with nothing pending writes nothing', async () => {
    const storage = createMemoryStore();
    const appState = fakeAppState();
    const session = aSession(storage, { delayMs: 60_000, subscribeAppState: appState.subscribe });
    await session.load();

    appState.emit('active');
    appState.emit('background');
    appState.emit('inactive');
    await wait(20);

    assert.equal(storage.writeCount(), 0, 'a lifecycle event with nothing pending wrote');

    session.append(aTap(0));
    appState.emit('active');
    await wait(20);
    assert.equal(storage.writeCount(), 0, 'a return to the foreground wrote');
    session.stop();
  });

  test('stop() removes the listener, so a remount cannot double-flush', async () => {
    const storage = createMemoryStore();
    const appState = fakeAppState();
    const session = aSession(storage, { delayMs: 60_000, subscribeAppState: appState.subscribe });
    await session.load();
    assert.equal(appState.listeners(), 1);

    session.stop();
    assert.equal(appState.listeners(), 0, 'stop() did not remove the lifecycle listener');

    appState.emit('background');
    await wait(20);
    assert.equal(storage.writeCount(), 0, 'a stopped session still flushed');
  });

  test('a session with no lifecycle source behaves exactly as it otherwise would', async () => {
    // The option is optional; the absence must be a supported arrangement rather than a missing
    // dependency.
    const storage = createMemoryStore();
    const session = aSession(storage, { delayMs: 5 });
    await session.load();

    session.append(aTap(0));
    await wait(30);
    assert.equal(storage.writeCount(), 1);
    session.stop();
  });
});

/* -------------------------------------------------------------------------- */
/* stop()                                                                     */
/* -------------------------------------------------------------------------- */

describe('stop()', () => {
  test('flushes a pending record, so an unmount cannot drop the last 400 ms', async () => {
    const storage = createMemoryStore();
    const session = aSession(storage, { delayMs: 60_000 });
    await session.load();

    session.append(aTap(0));
    session.stop();
    await wait(20);

    assert.equal(storage.writeCount(), 1);
    const parsed = parseRecord(storage.peek(LOG_KEY) ?? '');
    assert.ok(parsed.ok);
    assert.equal(parsed.record.events.length, 1);
  });

  test('makes every later append, update and flush inert', async () => {
    const storage = createMemoryStore();
    const session = aSession(storage, { delayMs: 5 });
    await session.load();
    const before = session.record();

    session.stop();
    session.append(aTap(0));
    session.update(record => appendEvent(record, aTap(1)));
    await session.flush();
    await wait(20);

    assert.equal(storage.writeCount(), 0, 'a stopped session wrote');
    assert.equal(session.record(), before, 'a stopped session changed its record');
  });

  test('is idempotent — a double stop writes once', async () => {
    // React 19's double-invoked effect, and a route that unmounts twice.
    const storage = createMemoryStore();
    const session = aSession(storage, { delayMs: 60_000 });
    await session.load();

    session.append(aTap(0));
    session.stop();
    session.stop();
    await wait(20);

    assert.equal(storage.writeCount(), 1, 'a second stop wrote the record again');
  });
});

/* -------------------------------------------------------------------------- */
/* A failing storage                                                          */
/* -------------------------------------------------------------------------- */

describe('a failing storage', () => {
  test('a throwing setItem is warned, not propagated, and does not stop later writes', async () => {
    const warnings = captureWarnings();
    try {
      let attempts = 0;
      const session = createLogSession({
        storage: {
          getItem: () => Promise.resolve(null),
          setItem: async () => {
            attempts += 1;
            throw new Error('disk full');
          },
          removeItem: () => Promise.resolve(),
        },
        now: () => NOW_MS,
        delayMs: 5,
      });
      await session.load();

      session.append(aTap(0));
      await assert.doesNotReject(session.flush(), 'a failed write propagated to its caller');
      assert.equal(attempts, 1, 'the write was never attempted');
      assert.ok(warnings.warnings.length >= 1, 'a failed write was silent');

      // The session is still usable: one failure must not silently stop logging for the rest of the
      // session, which is what a rejected-and-uncaught chain would do.
      session.append(aTap(1));
      await session.flush();
      assert.equal(attempts, 2, 'the session stopped writing after one failure');

      session.stop();
    } finally {
      warnings.restore();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* The restart, simulated — two sessions over one storage                     */
/* -------------------------------------------------------------------------- */

describe('a relaunch is a read', () => {
  test('what one session wrote, the next session loads, under the same id', async () => {
    // The cheapest honest "a relaunch is a read" claim available headlessly: two sessions and one
    // storage. The phone script in `docs/device-testing.md` is what confirms this for real.
    const storage = createMemoryStore();

    const first = aSession(storage, { delayMs: 5 });
    await first.load();
    const id = first.record()?.sessionId;
    first.append(aTap(0));
    first.append(aTap(1));
    await first.flush();
    first.stop();

    const second = aSession(storage, { delayMs: 5 });
    const outcome = await second.load();

    assert.ok(outcome.ok);
    assert.equal(outcome.source, 'stored');
    assert.equal(second.record()?.sessionId, id, 'the session id did not survive the relaunch');
    assert.equal(second.record()?.events.length, 2, 'the events did not survive the relaunch');
    second.stop();
  });
});

/* -------------------------------------------------------------------------- */
/* The source scans — the claims that would otherwise rot                     */
/* -------------------------------------------------------------------------- */

const TELEMETRY_DIRECTORY = fileURLToPath(new URL('.', import.meta.url));

/** A file's live code: block comments, then line comments, removed (`settingsScreen.test.ts`'s idiom). */
function stripComments(source: string): string {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, '\n');
  return withoutBlocks
    .split('\n')
    .map(line => {
      const index = line.indexOf('//');
      return index === -1 ? line : line.slice(0, index);
    })
    .join('\n');
}

function sourceOf(file: string): string {
  return readFileSync(`${TELEMETRY_DIRECTORY}${file}`, 'utf8');
}

describe('the device boundary is zero files deep in src/telemetry/', () => {
  test('no module here imports React, React Native, Skia or an expo- package', () => {
    // This file *imports* both modules, so a device import anywhere in their graph would fail at
    // load time rather than at an assertion — the trap `save.ts` records for Skia. The scan is the
    // statement of *why* the load succeeds, and it catches a future module in this directory too.
    for (const file of ['record.ts', 'logSession.ts']) {
      const source = sourceOf(file);
      const specifiers = Array.from(source.matchAll(/^import\s[\s\S]+?from\s+'([^']+)';$/gm)).map(
        match => match[1],
      );
      assert.ok(specifiers.length > 0, `${file}'s imports could not be read — scan broken?`);
      for (const specifier of specifiers) {
        assert.ok(
          !/^(react|react-native|@shopify\/react-native-skia|expo-|@react-native)/.test(specifier),
          `${file} imports ${specifier}; it must stay importable by node --test`,
        );
        assert.ok(!/assets\/registry/.test(specifier), `${file} reaches the asset registry`);
      }
    }
  });

  test('logSession.ts imports FLUSH_APP_STATES rather than restating the array', () => {
    // One definition of "the player is leaving", so the save's policy and the log's cannot disagree.
    // A restated `['background', 'inactive']` would pass every test above and still be a second
    // place to change.
    const live = stripComments(sourceOf('logSession.ts'));
    assert.ok(live.length > 3000, 'logSession.ts stripped to nothing — stripper broken?');
    assert.ok(
      /import\s*\{[^}]*FLUSH_APP_STATES[^}]*\}\s*from\s*'@\/persistence\/save';/.test(live),
      'logSession.ts does not import FLUSH_APP_STATES from the save',
    );
    assert.ok(
      !/\[\s*'background'\s*,\s*'inactive'\s*\]/.test(live),
      'logSession.ts restates the flush states instead of importing them',
    );
  });

  test('logSession.ts reads no monotonic clock — that read belongs to the seam', () => {
    // Every event's `atMs` comes from the emitting seam (phase plan decision 5). A `performance.now()`
    // here would make the policy itself a clock reader, and the injected `now` exists so a test does
    // not have to believe one.
    const live = stripComments(sourceOf('logSession.ts'));
    assert.ok(!/performance\s*\.\s*now/.test(live), 'logSession.ts reads performance.now()');
    assert.ok(!/Date\s*\.\s*now\s*\(/.test(live.replace(/now\s*=\s*Date\.now/, '')), 'logSession.ts ignores its injected clock');
    const recordLive = stripComments(sourceOf('record.ts'));
    assert.ok(!/performance\s*\.\s*now/.test(recordLive), 'record.ts reads performance.now()');
    assert.ok(!/Date\s*\.\s*now\s*\(/.test(recordLive), 'record.ts reads the clock; it must only carry it');
  });
});
