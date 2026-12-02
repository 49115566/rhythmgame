/**
 * The save file — phase 7, milestones 6 and 7.
 *
 * The milestone's gate. Every claim here is about an ordering or a count, which is why none of them
 * is provable on a screenshot:
 *
 * - a save survives `serialize → parse` with nothing lost, so a restart is not a re-implementation;
 * - each refusal reason is produced from a real input, because `parseSave` is on the launch path and
 *   must answer rather than throw;
 * - a version-1 save migrates, which is the one thing the store's versioned format was for;
 * - **nothing is written before the read resolves**, which is the single most damaging bug available
 *   here and is silent when it happens;
 * - ten schedules inside the window are one write of the last payload, so a slider drag is not a
 *   disk write per frame;
 * - `flush()` writes immediately, and a failed write warns instead of throwing;
 * - **milestone 7** — the lifecycle flush: a `'background'`/`'inactive'` event writes a pending
 *   payload without waiting out the window, `'active'` does not, the listener is not installed until
 *   the read resolves, and `stop()` removes it. The claim is "immediate, not deferred to the
 *   debounce"; it is **not** "a force-quit cannot lose the write", which no Node test can say and
 *   which the phone script in `docs/device-testing.md` is for;
 * - **milestone 7** — a refused save is not overwritten until the player changes something, and then
 *   a valid payload replaces it;
 * - **milestone 7** — the delete chain's reset reaches the **file**: asserted through `parseSave` of
 *   the stored string, not through `saveData()`, so the claim is about what a relaunch reads;
 * - **milestone 7** — clear-cache never removes `SAVE_KEY`, at the session level and in the screen's
 *   own live code, because that button is the one place this milestone could delete a purchase;
 * - **milestone 7** — a restart simulated as two sessions over one storage: what A wrote is what B
 *   reads.
 *
 * The source scans at the end are the ones that rot silently: **no file in this directory but
 * `AsyncStorageAdapter.ts` may mention `async-storage`**, `save.ts`/`storage.ts` must import nothing
 * from a device, `AppState` belongs to `SaveHost.tsx` alone, and `app/_layout.tsx` must mount
 * `<SaveHost />` once and before `<Stack>`.
 *
 * They read **text**, never a module: importing `AsyncStorageAdapter.ts` or `SaveHost.tsx` under
 * `tsx --test` throws on the missing native module and would take the whole suite down with it.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { NOTE_SPEED_DEFAULT } from '@/game/tuning';
import { dayKeyOf } from '@/state/missions';
import { INITIAL_COINS } from '@/state/profile';
import {
  equipItem,
  hydrateFrom,
  purchaseItem,
  resetToFirstLaunch,
  saveData,
  setSetting,
  snapshot,
  subscribe,
  SAVE_SCHEMA_VERSION,
  type SaveData,
} from '@/state/store';

import {
  FLUSH_APP_STATES,
  SAVE_KEY,
  createSaveSession,
  migrate,
  parseSave,
  serializeSave,
  type SaveStore,
} from './save';
import { createMemoryStore, type MemoryStore } from './storage';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/** A fixed wall clock: 2026-03-14, 10:00 local. The day key below is derived, never typed. */
const NOW_MS = new Date(2026, 2, 14, 10, 0, 0).getTime();

const TODAY = dayKeyOf(new Date(NOW_MS));

/** Yesterday, so a rollover test can differ from today by exactly one local day. */
const YESTERDAY = dayKeyOf(new Date(2026, 2, 13, 23, 30, 0));

/** A real save, from a store that was moved off its defaults first. */
function aSave(overrides: Partial<SaveData> = {}): SaveData {
  resetToFirstLaunch(NOW_MS);
  return {
    ...saveData(),
    missionsDay: TODAY,
    ...overrides,
  };
}

/** Let the debounce's timer run. Real timers, short window — the policy has no other clock. */
function wait(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * A stand-in for `@/state/store`.
 *
 * Counts subscriptions and records every hydrate, which is how "the subscriber is installed only
 * after the read resolved" is asserted rather than described. Its `saveData()` returns whatever the
 * test last set, so a write's payload is checkable.
 */
type FakeStore = SaveStore & {
  listeners: () => number;
  hydrations: SaveData[];
  notify(): void;
  set(save: SaveData): void;
};

function fakeStore(initial: SaveData): FakeStore {
  let stored = initial;
  const listeners = new Set<() => void>();
  const hydrations: SaveData[] = [];

  return {
    saveData: () => stored,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    hydrateFrom: (save: SaveData) => {
      hydrations.push(save);
      stored = save;
    },
    listeners: () => listeners.size,
    hydrations,
    notify: () => {
      for (const listener of listeners) listener();
    },
    set: (save: SaveData) => {
      stored = save;
    },
  };
}

/** A storage whose `getItem` resolves only when the test says so — the read-in-flight case. */
function gatedStorage(initial: string | null): { storage: MemoryStore; release(): void } {
  const inner = createMemoryStore(initial === null ? {} : { [SAVE_KEY]: initial });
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
 * A stand-in for `react-native`'s `AppState`, in the shape `save.ts` asks for.
 *
 * A plain emitter, because the whole point of the injected `subscribeAppState` option is that the
 * lifecycle policy is drivable in Node with no device: a test can say "the app was backgrounded"
 * without an app. `listeners()` is how "the listener is not installed before the read resolves" and
 * "`stop()` removes it" become counts rather than comments.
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

/**
 * A storage that records every key it was asked to remove — the clear-cache guard's instrument.
 *
 * `createMemoryStore` already has `removeItem`; what this adds is the *record*, so "clear-cache never
 * removes `SAVE_KEY`" can be asserted as "nothing was removed" rather than inferred from the key
 * still being present (a delete-then-rewrite would leave the key present and the purchases gone).
 */
type RemovalRecordingStore = MemoryStore & { removed: readonly string[] };

function removalRecordingStore(): RemovalRecordingStore {
  const inner = createMemoryStore();
  const removed: string[] = [];
  return {
    ...inner,
    removeItem: (key: string) => {
      removed.push(key);
      return inner.removeItem(key);
    },
    get removed() {
      return removed;
    },
  };
}

/* -------------------------------------------------------------------------- */
/* The round trip                                                             */
/* -------------------------------------------------------------------------- */

describe('serializeSave → parseSave', () => {
  test('loses nothing: the profile, the settings, the missions and the day', () => {
    const save = aSave();
    const parsed = parseSave(serializeSave(save), NOW_MS);

    assert.ok(parsed.ok, parsed.ok ? '' : `refused: ${parsed.reason}`);
    assert.equal(parsed.migratedFrom, undefined, 'a current save is not a migration');

    // The saved payload is JSON, so the comparison target is the JSON of the original: a
    // deep-equal against a frozen object would fail on nothing but identity.
    assert.deepEqual(parsed.save, JSON.parse(JSON.stringify(save)));
    assert.equal(parsed.save.saveSchemaVersion, SAVE_SCHEMA_VERSION);
    assert.equal(parsed.save.profile.coins, save.profile.coins);
    assert.deepEqual(parsed.save.settings, save.settings);
    assert.deepEqual(
      parsed.save.missions.map(mission => mission.id),
      save.missions.map(mission => mission.id),
    );
    assert.equal(parsed.save.missionsDay, save.missionsDay);
  });

  test('the key carries no version — the payload does', () => {
    // The cheapest way to orphan every tester's save: a build that looked for 'lyra.save.v2' would
    // find nothing, start at first launch, and leave `migrate` as dead code that passes its tests.
    assert.equal(SAVE_KEY, 'lyra.save');
    assert.ok(!/\d/.test(SAVE_KEY), `SAVE_KEY carries a version: ${SAVE_KEY}`);
  });

  test('unknown extra keys are ignored, so a newer build’s save is not refused by itself', () => {
    const save = aSave();
    const withExtra = { ...JSON.parse(JSON.stringify(save)), futureField: 'ignored' };
    const parsed = parseSave(JSON.stringify(withExtra), NOW_MS);

    assert.ok(parsed.ok);
    assert.deepEqual(parsed.save, JSON.parse(JSON.stringify(save)));
  });
});

/* -------------------------------------------------------------------------- */
/* The refusals                                                               */
/* -------------------------------------------------------------------------- */

describe('parseSave’s refusals', () => {
  test('a truncated string is not-json', () => {
    const truncated = serializeSave(aSave()).slice(0, 40);
    assert.deepEqual(parseSave(truncated, NOW_MS), { ok: false, reason: 'not-json' });
  });

  test('an array is not-an-object', () => {
    assert.deepEqual(parseSave('[]', NOW_MS), { ok: false, reason: 'not-an-object' });
  });

  test('a version this build does not know is unknown-version, not a guess', () => {
    assert.deepEqual(parseSave('{"saveSchemaVersion": 99}', NOW_MS), {
      ok: false,
      reason: 'unknown-version',
    });
  });

  test('a payload missing its missions is bad-shape', () => {
    const save = JSON.parse(serializeSave(aSave())) as Record<string, unknown>;
    delete save.missions;
    assert.deepEqual(parseSave(JSON.stringify(save), NOW_MS), { ok: false, reason: 'bad-shape' });
  });

  test('a malformed missionsDay is bad-shape — a second input for the same reason', () => {
    const save = JSON.parse(serializeSave(aSave())) as Record<string, unknown>;
    save.missionsDay = '14/03/2026';
    assert.deepEqual(parseSave(JSON.stringify(save), NOW_MS), { ok: false, reason: 'bad-shape' });
  });

  test('a settings row of the wrong type is bad-shape', () => {
    const save = JSON.parse(serializeSave(aSave())) as Record<string, unknown>;
    (save.settings as Record<string, unknown>).mascot = 1;
    assert.deepEqual(parseSave(JSON.stringify(save), NOW_MS), { ok: false, reason: 'bad-shape' });
  });

  test('missions out of MISSION_IDS order are bad-shape, because the store compares by index', () => {
    const save = JSON.parse(serializeSave(aSave())) as Record<string, unknown>;
    (save.missions as unknown[]).reverse();
    assert.deepEqual(parseSave(JSON.stringify(save), NOW_MS), { ok: false, reason: 'bad-shape' });
  });

  test('nothing throws, whatever the payload is', () => {
    // `parseSave` is on the launch path: a corrupt save must not red-box the app the player is
    // trying to open. Each of these is a shape a damaged file really can have.
    for (const raw of ['', 'null', 'true', '42', '"a string"', '{"saveSchemaVersion": null}', '{}']) {
      assert.doesNotThrow(() => parseSave(raw, NOW_MS), `parseSave threw on ${JSON.stringify(raw)}`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* The migration                                                              */
/* -------------------------------------------------------------------------- */

describe('a version-1 save migrates to version 2', () => {
  /** A version-1 payload: everything but `missionsDay`, and version 1. */
  function versionOne(): Record<string, unknown> {
    const save = JSON.parse(serializeSave(aSave())) as Record<string, unknown>;
    delete save.missionsDay;
    save.saveSchemaVersion = 1;
    return save;
  }

  test('fills today’s key and keeps every other field, coins included', () => {
    const payload = versionOne();
    const coins = (payload.profile as { coins: number }).coins;

    const parsed = parseSave(JSON.stringify(payload), NOW_MS);
    assert.ok(parsed.ok, parsed.ok ? '' : `refused: ${parsed.reason}`);
    assert.equal(parsed.migratedFrom, 1);
    assert.equal(parsed.save.missionsDay, TODAY, 'a v1 build tracked no day, so its set is today’s');
    assert.equal(parsed.save.saveSchemaVersion, 2);
    assert.equal(parsed.save.profile.coins, coins);
    assert.deepEqual(parsed.save.settings, payload.settings);
    assert.deepEqual(parsed.save.missions, payload.missions);
  });

  test('migrate reports the same answer when called directly', () => {
    const parsed = migrate(versionOne(), NOW_MS);
    assert.ok(parsed.ok);
    assert.equal(parsed.migratedFrom, 1);
  });

  test('a version-1 payload keeps working after a JSON round trip of the migrated save', () => {
    // The point of a migration: the *next* launch reads a version-2 file written from the migrated
    // object, and must not need to migrate again.
    const migrated = parseSave(JSON.stringify(versionOne()), NOW_MS);
    assert.ok(migrated.ok);
    const second = parseSave(serializeSave(migrated.save), NOW_MS);
    assert.ok(second.ok);
    assert.equal(second.migratedFrom, undefined);
    assert.deepEqual(second.save, migrated.save);
  });
});

/* -------------------------------------------------------------------------- */
/* The ordering rule — the one that costs a save when it is wrong              */
/* -------------------------------------------------------------------------- */

describe('nothing is written before the read resolves', () => {
  test('the store is not subscribed until load() has resolved', async () => {
    const save = aSave();
    const storage = createMemoryStore({ [SAVE_KEY]: serializeSave(save) });
    const store = fakeStore(save);
    const session = createSaveSession({ storage, store, now: () => NOW_MS });

    const loading = session.load();
    // The read is a promise; a subscriber installed synchronously here would be the bug.
    assert.equal(store.listeners(), 0, 'the session subscribed before its read resolved');

    await loading;
    assert.equal(store.listeners(), 1, 'the session never subscribed');
    assert.equal(store.hydrations.length, 1);

    session.stop();
    assert.equal(store.listeners(), 0);
  });

  test('a store notification during the read writes nothing', async () => {
    const save = aSave();
    const gated = gatedStorage(serializeSave(save));
    const store = fakeStore(save);
    const session = createSaveSession({ storage: gated.storage, store, now: () => NOW_MS });

    const loading = session.load();
    // The store changes *while the read is in flight* — a tap on the start screen, say.
    store.set({ ...save, missionsDay: YESTERDAY });
    store.notify();
    await wait(30);

    assert.equal(gated.storage.writeCount(), 0, 'a notification during the read wrote first-launch state');

    gated.release();
    await loading;
    assert.equal(gated.storage.peek(SAVE_KEY), serializeSave(save), 'the stored save was overwritten');
    session.stop();
  });

  test('schedule() is a no-op before load() has resolved, even when called directly', async () => {
    const save = aSave();
    const gated = gatedStorage(null);
    const store = fakeStore(save);
    const session = createSaveSession({ storage: gated.storage, store, now: () => NOW_MS, delayMs: 5 });

    session.schedule(save);
    await wait(30);
    assert.equal(gated.storage.writeCount(), 0, 'a schedule before the read wrote');

    gated.release();
    await session.load();
    session.schedule(save);
    await wait(30);
    assert.equal(gated.storage.writeCount(), 1, 'a schedule after the read did not write');
    session.stop();
  });
});

/* -------------------------------------------------------------------------- */
/* The read itself                                                            */
/* -------------------------------------------------------------------------- */

describe('load()', () => {
  test('an empty storage is a first launch, not a refusal', async () => {
    const storage = createMemoryStore();
    const store = fakeStore(aSave());
    const session = createSaveSession({ storage, store, now: () => NOW_MS });

    assert.deepEqual(await session.load(), { ok: true, source: 'first-launch' });
    assert.equal(store.hydrations.length, 0, 'there was nothing to hydrate');
    session.stop();
  });

  test('a stored save is hydrated once, with the clock the session was given', async () => {
    const save = { ...aSave({ missionsDay: YESTERDAY }) };
    const storage = createMemoryStore({ [SAVE_KEY]: serializeSave(save) });
    const store = fakeStore(aSave());
    const session = createSaveSession({ storage, store, now: () => NOW_MS });

    assert.deepEqual(await session.load(), { ok: true, source: 'stored' });
    assert.equal(store.hydrations.length, 1);
    assert.equal(store.hydrations[0].profile.coins, save.profile.coins);
    assert.equal(store.hydrations[0].missionsDay, YESTERDAY, 'the stored day is what was read');
    session.stop();
  });

  test('a refused save keeps first launch, hydrates nothing, and is overwritten only by a real change', async () => {
    const storage = createMemoryStore({ [SAVE_KEY]: '{"saveSchemaVersion": 99}' });
    const store = fakeStore(aSave());
    const session = createSaveSession({ storage, store, now: () => NOW_MS, delayMs: 5 });

    assert.deepEqual(await session.load(), { ok: false, reason: 'unknown-version' });
    assert.equal(store.hydrations.length, 0, 'a save this build cannot read was adopted anyway');
    assert.equal(storage.writeCount(), 0, 'and it was overwritten before the player changed anything');

    // The second half, and the milestone-7 claim: the refusal is not permanent. The corrupt payload
    // survives until the player *does* something, and then a valid one replaces it.
    await wait(30);
    assert.equal(storage.writeCount(), 0, 'the refusal wrote after the window closed, with nothing pending');
    assert.equal(storage.peek(SAVE_KEY), '{"saveSchemaVersion": 99}', 'the corrupt payload was replaced');

    store.set(aSave());
    store.notify();
    await wait(30);

    assert.equal(storage.writeCount(), 1, 'a player-initiated change after a refusal did not write');
    const reparsed = parseSave(storage.peek(SAVE_KEY) ?? '', NOW_MS);
    assert.ok(reparsed.ok, reparsed.ok ? '' : `the replacing save was itself refused: ${reparsed.reason}`);
    assert.equal(reparsed.save.profile.coins, INITIAL_COINS, 'the replacing save is not first launch');
    session.stop();
  });
});

/* -------------------------------------------------------------------------- */
/* The lifecycle flush — phase 7, milestone 7                                 */
/* -------------------------------------------------------------------------- */

describe('the AppState flush', () => {
  test('FLUSH_APP_STATES is the set of states that mean "leaving"', () => {
    // Asserted as a set rather than left as a literal inside the callback, so "which transitions
    // count as leaving" is a reviewable claim. `background` is the one that matters; `inactive`
    // fires first on iOS and is therefore one earlier safety point for free.
    assert.deepEqual([...FLUSH_APP_STATES].sort(), ['background', 'inactive']);
    assert.ok(!(FLUSH_APP_STATES as readonly string[]).includes('active'), 'a return to the app flushes');
  });

  test('a background event writes a pending payload without waiting out the window', async () => {
    const storage = createMemoryStore();
    const store = fakeStore(aSave());
    const appState = fakeAppState();
    // A window far longer than the test: a write that lands can only be the flush's.
    const session = createSaveSession({
      storage,
      store,
      now: () => NOW_MS,
      delayMs: 60_000,
      subscribeAppState: appState.subscribe,
    });
    await session.load();

    const save = aSave({ missionsDay: YESTERDAY });
    session.schedule(save);
    assert.equal(storage.writeCount(), 0, 'the schedule wrote before the window closed');

    appState.emit('background');
    // One turn of the timer queue: `flush()` starts the write synchronously and the fake storage
    // resolves immediately. Deliberately not `wait(delayMs)` — the point is that the write does not
    // wait for the window. (This proves "immediate, not deferred"; it does not claim a force-quit
    // inside `setItem`'s own latency is safe. Nothing headless can.)
    await wait(0);

    assert.equal(storage.writeCount(), 1, 'a background event did not write the pending payload');
    assert.equal(storage.peek(SAVE_KEY), serializeSave(save));
    session.stop();
  });

  test('inactive also flushes — the earlier of iOS’s two leaving events', async () => {
    const storage = createMemoryStore();
    const store = fakeStore(aSave());
    const appState = fakeAppState();
    const session = createSaveSession({
      storage,
      store,
      now: () => NOW_MS,
      delayMs: 60_000,
      subscribeAppState: appState.subscribe,
    });
    await session.load();

    session.schedule(aSave({ missionsDay: YESTERDAY }));
    appState.emit('inactive');
    await wait(0);

    assert.equal(storage.writeCount(), 1);
    session.stop();
  });

  test('active writes nothing — the return to the app is not a leaving event', async () => {
    const storage = createMemoryStore();
    const store = fakeStore(aSave());
    const appState = fakeAppState();
    const session = createSaveSession({
      storage,
      store,
      now: () => NOW_MS,
      delayMs: 60_000,
      subscribeAppState: appState.subscribe,
    });
    await session.load();

    session.schedule(aSave());
    appState.emit('active');
    await wait(20);

    assert.equal(storage.writeCount(), 0, 'a return to the foreground wrote');
    session.stop();
  });

  test('a background event with nothing pending writes nothing', async () => {
    // A backgrounded idle app must not churn a disk write per lock/unlock cycle. This is also why
    // `'inactive'` arriving after `'background'` is free rather than a second write.
    const storage = createMemoryStore({ [SAVE_KEY]: serializeSave(aSave()) });
    const store = fakeStore(aSave());
    const appState = fakeAppState();
    const session = createSaveSession({
      storage,
      store,
      now: () => NOW_MS,
      delayMs: 60_000,
      subscribeAppState: appState.subscribe,
    });
    await session.load();

    appState.emit('background');
    appState.emit('inactive');
    await wait(20);

    assert.equal(storage.writeCount(), 0, 'a background event with nothing pending wrote');
    session.stop();
  });

  test('the listener is not installed until load() has resolved', async () => {
    // The exact mirror of the store-subscription test above, and for the same reason: the listener
    // is a second writer, so it must sit behind the same `loaded` guard.
    const save = aSave();
    const gated = gatedStorage(serializeSave(save));
    const store = fakeStore(save);
    const appState = fakeAppState();
    const session = createSaveSession({
      storage: gated.storage,
      store,
      now: () => NOW_MS,
      subscribeAppState: appState.subscribe,
    });

    const loading = session.load();
    assert.equal(appState.listeners(), 0, 'the lifecycle listener was installed before the read resolved');

    gated.release();
    await loading;
    assert.equal(appState.listeners(), 1, 'the lifecycle listener was never installed');

    session.stop();
    assert.equal(appState.listeners(), 0, 'stop() left the lifecycle listener attached');
  });

  test('stop() removes the listener, so a remount cannot double-flush', async () => {
    // React 19's development effects are double-invoked: create, stop, create. A listener left
    // behind by the stopped session would flush a session nobody owns.
    const storage = createMemoryStore();
    const store = fakeStore(aSave());
    const appState = fakeAppState();
    const session = createSaveSession({
      storage,
      store,
      now: () => NOW_MS,
      delayMs: 60_000,
      subscribeAppState: appState.subscribe,
    });
    await session.load();
    assert.equal(appState.listeners(), 1);

    session.stop();
    assert.equal(appState.listeners(), 0, 'stop() did not remove the lifecycle listener');

    // And an event after the stop is inert rather than a write from a dead session.
    appState.emit('background');
    await wait(20);
    assert.equal(storage.writeCount(), 0, 'a stopped session still flushed');
  });

  test('a session with no lifecycle source behaves exactly as it always did', async () => {
    // The option is optional: every call in this file that predates milestone 7 omits it, so the
    // absence must be a supported arrangement rather than a missing dependency.
    const storage = createMemoryStore();
    const store = fakeStore(aSave());
    const session = createSaveSession({ storage, store, now: () => NOW_MS, delayMs: 5 });
    await session.load();

    session.schedule(aSave());
    await wait(30);
    assert.equal(storage.writeCount(), 1);
    session.stop();
  });
});

/* -------------------------------------------------------------------------- */
/* The wipe — the delete chain reaches the file                               */
/* -------------------------------------------------------------------------- */

describe('the delete chain persists', () => {
  test('resetToFirstLaunch writes first-launch state, proved through parseSave of the file', async () => {
    // The real store, not `fakeStore`: the claim is that the store's own notification is what the
    // writer persists, and a fake notifying on command would prove nothing about the chain.
    //
    // `node:test` runs a file's tests sequentially, so seeding and consuming the singleton here is
    // safe. Each test in this block calls `resetToFirstLaunch` at its own start anyway, so the
    // ordering is a convenience rather than a dependency — said out loud because a future
    // `--test-concurrency` change would break it.
    resetToFirstLaunch(NOW_MS);

    // A save the player has played: Pastel bought and equipped, coins spent, a setting moved.
    const base = aSave();
    const seeded: SaveData = {
      ...base,
      profile: {
        ...base.profile,
        coins: 5123,
        ownedSkins: [...base.profile.ownedSkins, 'pastel'],
        equipped: { ...base.profile.equipped, skin: 'pastel' },
      },
      settings: { ...base.settings, noteSpeed: 12 },
    };
    const storage = createMemoryStore({ [SAVE_KEY]: serializeSave(seeded) });
    const session = createSaveSession({
      storage,
      store: { saveData, subscribe, hydrateFrom },
      now: () => NOW_MS,
      delayMs: 5,
    });

    assert.deepEqual(await session.load(), { ok: true, source: 'stored' });
    assert.equal(snapshot().profile.coins, 5123, 'the seeded save was not hydrated');
    assert.equal(snapshot().profile.equipped.skin, 'pastel');

    resetToFirstLaunch(NOW_MS);
    await wait(30);

    // Through the parser, not `saveData()`: the claim is about what a relaunch *reads*, and an
    // assertion on the live object would pass even if the write never happened.
    const parsed = parseSave(storage.peek(SAVE_KEY) ?? '', NOW_MS);
    assert.ok(parsed.ok, parsed.ok ? '' : `the wiped save is itself refused: ${parsed.reason}`);
    assert.equal(parsed.save.profile.coins, INITIAL_COINS, 'the file still holds the spent balance');
    assert.equal(parsed.save.profile.level, 21, 'the file is not back at LV 21');
    assert.equal(parsed.save.profile.equipped.skin, 'default', 'the file still has Pastel equipped');
    assert.deepEqual([...parsed.save.profile.ownedSkins], ['default', 'primary'], 'the purchases survived');
    assert.equal(parsed.save.settings.noteSpeed, NOTE_SPEED_DEFAULT, 'the note speed did not reset');
    assert.equal(parsed.save.settings.mascot, true, 'the mascot reset the wrong way');
    // A valid day key, and today's: a reset that left the old key would write a save whose missions
    // belong to a day that is not the date it was written.
    assert.match(parsed.save.missionsDay, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(parsed.save.missionsDay, TODAY);
    // The sketch's one ticked mission, from `MISSION_CHECKED_AT_FIRST_LAUNCH`.
    assert.deepEqual(
      parsed.save.missions.filter(mission => mission.complete).map(mission => mission.id),
      ['hit-notes'],
    );

    session.stop();
    resetToFirstLaunch(NOW_MS);
  });
});

/* -------------------------------------------------------------------------- */
/* Clear-cache never removes the save                                         */
/* -------------------------------------------------------------------------- */

describe('clear-cache cannot delete a save', () => {
  test('a whole session cycle removes nothing', async () => {
    // `storage.ts`'s header warns about `AsyncStorage.clear()`: it is the call that would delete a
    // tester's purchases. This is the session-level half of the guard — nothing in the policy's own
    // lifecycle removes a key, and the save is still there at the end.
    const storage = removalRecordingStore();
    const store = fakeStore(aSave());
    const appState = fakeAppState();
    const session = createSaveSession({
      storage,
      store,
      now: () => NOW_MS,
      delayMs: 5,
      subscribeAppState: appState.subscribe,
    });
    await session.load();

    session.schedule(aSave());
    await session.flush();
    appState.emit('background');
    await wait(20);
    session.stop();

    assert.deepEqual([...storage.removed], [], `the session removed: ${storage.removed.join(', ')}`);
    assert.ok(storage.keys().includes(SAVE_KEY), 'the save key is gone after a session cycle');
    assert.equal(storage.peek(SAVE_KEY), serializeSave(aSave()), 'the save key holds something else');
  });

  test('app/settings.tsx’s live code never names the save or a removal', () => {
    // The screen-level half. `settingsScreen.test.ts` established the idiom — strip the comments,
    // then scan — because this file's prose legitimately names `AsyncStorage` and the save file in
    // the explanation of why the screen does not use them. The rule is about code, not prose.
    const source = readFileSync(new URL('../../app/settings.tsx', import.meta.url), 'utf8');
    const live = stripComments(source);
    assert.ok(live.length > 6000, `app/settings.tsx stripped to ${live.length} chars — stripper broken?`);

    for (const forbidden of ['SAVE_KEY', 'removeItem', 'asyncStorageStore', 'AsyncStorage']) {
      assert.ok(!live.includes(forbidden), `app/settings.tsx’s live code mentions ${forbidden}`);
    }

    // And the handler still does exactly one thing: hand the run store to `clear()`.
    const start = live.indexOf('const clearCache = useCallback');
    assert.ok(start !== -1, 'clear-cache is no longer a useCallback');
    const body = live.slice(start, live.indexOf('}, []', start));
    assert.ok(/clearSessionStore\(\);/.test(body), 'clear-cache no longer clears the session store');
    assert.ok(!/await|\.then\(/.test(body), 'clear-cache became asynchronous, so it may now reach storage');
  });
});

/* -------------------------------------------------------------------------- */
/* The restart, simulated — two sessions over one storage                     */
/* -------------------------------------------------------------------------- */

describe('a relaunch is a read', () => {
  test('what one session wrote, the next session loads', async () => {
    // The cheapest honest "a relaunch is a read" claim available headlessly: two sessions and one
    // storage, with a `resetToFirstLaunch()` between them standing in for the process dying. The
    // phone script in `docs/device-testing.md` is what confirms this for real; this is what makes
    // that script a confirmation rather than the only evidence.
    resetToFirstLaunch(NOW_MS);
    const storage = createMemoryStore();

    const first = createSaveSession({
      storage,
      store: { saveData, subscribe, hydrateFrom },
      now: () => NOW_MS,
      delayMs: 5,
    });
    assert.deepEqual(await first.load(), { ok: true, source: 'first-launch' });

    // A player's session: buy Pastel, equip it, move a setting.
    assert.equal(purchaseItem('pastel').kind, 'purchased');
    equipItem('skin', 'pastel');
    setSetting('noteSpeed', 12);
    const coins = snapshot().profile.coins;
    assert.notEqual(coins, INITIAL_COINS, 'the purchase did not move the balance');

    await first.flush();
    first.stop();

    // Process death: the stored string survives, the memory does not.
    resetToFirstLaunch(NOW_MS);
    assert.equal(snapshot().profile.coins, INITIAL_COINS, 'the reset did not clear the live store');

    const second = createSaveSession({
      storage,
      store: { saveData, subscribe, hydrateFrom },
      now: () => NOW_MS,
      delayMs: 5,
    });
    assert.deepEqual(await second.load(), { ok: true, source: 'stored' });

    assert.equal(snapshot().profile.coins, coins, 'the second session did not read the balance back');
    assert.equal(snapshot().profile.equipped.skin, 'pastel', 'the equipped skin did not survive');
    assert.equal(snapshot().settings.noteSpeed, 12, 'the note speed did not survive');
    assert.ok(snapshot().profile.ownedSkins.includes('pastel'), 'the purchase did not survive');
    // The stored day is today's, so the hydrated set is the one that was written rather than a
    // rolled-over one — the rollover itself is `store.test.ts`'s claim, not this file's.
    assert.equal(snapshot().missionsDay, TODAY);

    second.stop();
    resetToFirstLaunch(NOW_MS);
  });
});

/* -------------------------------------------------------------------------- */
/* The write policy                                                           */
/* -------------------------------------------------------------------------- */

describe('the debounce', () => {
  test('ten schedules inside the window are one write of the last payload', async () => {
    const storage = createMemoryStore();
    const store = fakeStore(aSave());
    const session = createSaveSession({ storage, store, now: () => NOW_MS, delayMs: 25 });
    await session.load();

    // The 60 Hz slider drag: ten notifications, one drag, one final value.
    const payloads = Array.from({ length: 10 }, (_unused, index) =>
      aSave({ missionsDay: TODAY, settings: { ...aSave().settings, bgmVolume: index } }),
    );
    for (const payload of payloads) session.schedule(payload);
    assert.equal(storage.writeCount(), 0, 'a write landed before the window closed');

    await wait(60);
    assert.equal(storage.writeCount(), 1, 'the drag wrote more than once');
    assert.equal(storage.peek(SAVE_KEY), serializeSave(payloads[payloads.length - 1]));
    session.stop();
  });

  test('a second burst after a write is a second write', async () => {
    const storage = createMemoryStore();
    const store = fakeStore(aSave());
    const session = createSaveSession({ storage, store, now: () => NOW_MS, delayMs: 10 });
    await session.load();

    session.schedule(aSave({ missionsDay: TODAY }));
    await wait(40);
    session.schedule(aSave({ missionsDay: YESTERDAY }));
    await wait(40);

    assert.equal(storage.writeCount(), 2);
    assert.equal(storage.peek(SAVE_KEY), serializeSave(aSave({ missionsDay: YESTERDAY })));
    session.stop();
  });

  test('a store notification is what schedules a write, once subscribed', async () => {
    const save = aSave();
    const storage = createMemoryStore({ [SAVE_KEY]: serializeSave(save) });
    const store = fakeStore(save);
    const session = createSaveSession({ storage, store, now: () => NOW_MS, delayMs: 10 });
    await session.load();

    const moved = { ...save, missionsDay: YESTERDAY };
    store.set(moved);
    store.notify();
    await wait(40);

    assert.equal(storage.writeCount(), 1);
    assert.equal(storage.peek(SAVE_KEY), serializeSave(moved));
    session.stop();
  });
});

describe('flush()', () => {
  test('writes immediately rather than waiting for the window', async () => {
    const storage = createMemoryStore();
    const store = fakeStore(aSave());
    // A window far longer than the test: a write that lands can only be `flush()`'s.
    const session = createSaveSession({ storage, store, now: () => NOW_MS, delayMs: 60_000 });
    await session.load();

    const save = aSave({ missionsDay: YESTERDAY });
    session.schedule(save);
    await session.flush();

    assert.equal(storage.writeCount(), 1);
    assert.equal(storage.peek(SAVE_KEY), serializeSave(save));
    session.stop();
  });

  test('is a no-op with nothing pending, and does not resurrect a written payload', async () => {
    const storage = createMemoryStore();
    const store = fakeStore(aSave());
    const session = createSaveSession({ storage, store, now: () => NOW_MS, delayMs: 10 });
    await session.load();

    session.schedule(aSave());
    await wait(40);
    const writes = storage.writeCount();
    await session.flush();

    assert.equal(storage.writeCount(), writes, 'a flush with nothing pending wrote the last payload again');
    session.stop();
  });

  test('stop() flushes a pending payload, so an unmount cannot drop the last change', async () => {
    const storage = createMemoryStore();
    const store = fakeStore(aSave());
    const session = createSaveSession({ storage, store, now: () => NOW_MS, delayMs: 60_000 });
    await session.load();

    session.schedule(aSave({ missionsDay: YESTERDAY }));
    session.stop();
    await wait(20);

    assert.equal(storage.writeCount(), 1);
    assert.equal(storage.peek(SAVE_KEY), serializeSave(aSave({ missionsDay: YESTERDAY })));
  });
});

describe('a failing storage', () => {
  test('a throwing setItem is warned, not propagated, and does not stop later writes', async () => {
    let attempts = 0;
    const store = fakeStore(aSave());
    const session = createSaveSession({
      storage: {
        getItem: () => Promise.resolve(null),
        setItem: async () => {
          attempts += 1;
          throw new Error('disk full');
        },
        removeItem: () => Promise.resolve(),
      },
      store,
      now: () => NOW_MS,
      delayMs: 10,
    });
    await session.load();

    session.schedule(aSave());
    await assert.doesNotReject(session.flush(), 'a failed write propagated to its caller');
    assert.equal(attempts, 1, 'the write was never attempted');

    // The session is still usable: one failure must not silently stop saving for the rest of the
    // session, which is what a rejected-and-uncaught chain would do.
    session.schedule(aSave({ missionsDay: YESTERDAY }));
    await session.flush();
    assert.equal(attempts, 2, 'the session stopped writing after one failure');

    session.stop();
  });

  test('a throwing getItem starts at first launch rather than throwing', async () => {
    const store = fakeStore(aSave());
    const session = createSaveSession({
      storage: {
        getItem: () => Promise.reject(new Error('unreadable')),
        setItem: () => Promise.resolve(),
        removeItem: () => Promise.resolve(),
      },
      store,
      now: () => NOW_MS,
    });

    assert.deepEqual(await session.load(), { ok: true, source: 'first-launch' });
    assert.equal(store.hydrations.length, 0);
    session.stop();
  });
});

/* -------------------------------------------------------------------------- */
/* The memory store                                                           */
/* -------------------------------------------------------------------------- */

describe('createMemoryStore', () => {
  test('is a byte box: it stores the exact strings it is given', async () => {
    const store = createMemoryStore();
    await store.setItem('k', '  {"a":1}  ');
    assert.equal(store.peek('k'), '  {"a":1}  ');
    assert.equal(await store.getItem('k'), '  {"a":1}  ');
  });

  test('reports a missing key as null, counts writes, and removes', async () => {
    const store = createMemoryStore();
    assert.equal(await store.getItem('absent'), null);
    assert.equal(store.writeCount(), 0);

    await store.setItem('a', '1');
    await store.setItem('a', '2');
    assert.equal(store.writeCount(), 2, 'a write count is of writes, not of keys');
    assert.deepEqual([...store.keys()], ['a']);

    await store.removeItem('a');
    assert.equal(await store.getItem('a'), null);
    assert.deepEqual([...store.keys()], []);
  });

  test('two stores are independent backends', async () => {
    const first = createMemoryStore();
    const second = createMemoryStore();
    await first.setItem('k', 'v');
    assert.equal(await second.getItem('k'), null);
  });
});

/* -------------------------------------------------------------------------- */
/* The source scans — the claims that would otherwise rot                     */
/* -------------------------------------------------------------------------- */

const PERSISTENCE_DIRECTORY = fileURLToPath(new URL('.', import.meta.url));
const LAYOUT_SOURCE = readFileSync(new URL('../../app/_layout.tsx', import.meta.url), 'utf8');

/**
 * A file's live code: block comments, then line comments, removed.
 *
 * `settingsScreen.test.ts`'s idiom, reused here for the same reason it exists there: a file whose
 * *prose* names the thing it must not *use* cannot be scanned as raw text. `save.ts` discusses
 * `AppState` at length and `app/settings.tsx` discusses `AsyncStorage` at length — both correctly —
 * so a raw-text scan would forbid explaining the boundary it is checking.
 */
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

describe('the device boundary is one file deep', () => {
  test('AsyncStorageAdapter.ts is the only module whose imports reach async-storage', () => {
    const files = readdirSync(PERSISTENCE_DIRECTORY).filter(
      entry => (entry.endsWith('.ts') || entry.endsWith('.tsx')) && !entry.endsWith('.test.ts'),
    );
    assert.ok(files.includes('AsyncStorageAdapter.ts'));

    // **Specifiers**, not raw text. `save.ts` and the adapter both *name* the package in prose to
    // explain the boundary, and a text scan would forbid explaining it — the same distinction
    // `store.test.ts` makes for the word `AsyncStorage`.
    const offenders = files.filter(file => {
      if (file === 'AsyncStorageAdapter.ts') return false;
      const source = readFileSync(`${PERSISTENCE_DIRECTORY}${file}`, 'utf8');
      return Array.from(source.matchAll(/^import\s.+?from\s+'([^']+)';$/gms)).some(match =>
        /async-storage/.test(match[1]),
      );
    });
    assert.deepEqual(offenders, [], `these modules import the native storage directly: ${offenders}`);
  });

  test('save.ts and storage.ts import nothing from a device', () => {
    // The claim the whole milestone's Node-testability rests on: `save.test.ts` *loads* these two,
    // so one `import 'react-native'` would break every assertion above at import time — the trap
    // `settings.ts`'s header records for Skia.
    for (const file of ['save.ts', 'storage.ts']) {
      const source = readFileSync(`${PERSISTENCE_DIRECTORY}${file}`, 'utf8');
      const specifiers = Array.from(source.matchAll(/^import\s.+?from\s+'([^']+)';$/gms)).map(
        match => match[1],
      );
      for (const specifier of specifiers) {
        assert.ok(
          !/^(react|react-native|@shopify\/react-native-skia|expo-|@react-native)/.test(specifier),
          `${file} imports ${specifier}; it must stay importable by node --test`,
        );
        assert.ok(!/assets\/registry/.test(specifier), `${file} reaches the asset registry`);
      }
    }
  });

  test('AppState belongs to SaveHost.tsx alone', () => {
    // The lifecycle listener is a writer, so it has to sit behind `save.ts`'s `loaded` guard; that is
    // why the *policy* is in `save.ts` and only the adapter is in the host. The other direction is
    // what this pins: the three Node-loadable modules must not reach for the device API, because a
    // `react-native` import there would take the whole suite down at load time.
    //
    // Comment-stripping is mandatory rather than stylistic: `save.ts` already discusses `AppState` in
    // prose (twice, to explain exactly this boundary), so a raw-text scan would forbid the
    // explanation and invite someone to delete it.
    const devices = ['AsyncStorageAdapter.ts', 'SaveHost.tsx'];
    const stripped = Object.fromEntries(
      [...devices, 'save.ts', 'storage.ts'].map(file => [
        file,
        stripComments(readFileSync(`${PERSISTENCE_DIRECTORY}${file}`, 'utf8')),
      ]),
    );

    assert.ok(stripped['SaveHost.tsx'].length > 1000, 'SaveHost.tsx stripped to nothing — stripper broken?');
    assert.ok(/\bAppState\b/.test(stripped['SaveHost.tsx']), 'SaveHost.tsx does not use AppState');
    for (const file of ['save.ts', 'storage.ts', 'AsyncStorageAdapter.ts']) {
      assert.ok(!/\bAppState\b/.test(stripped[file]), `${file} reaches for AppState in live code`);
    }

    // The host passes the adapter and nothing else: the state's *meaning* is `save.ts`'s.
    assert.ok(
      /AppState\.addEventListener\('change'/.test(stripped['SaveHost.tsx']),
      'SaveHost.tsx does not subscribe to AppState changes',
    );
    assert.ok(
      /subscribeAppState/.test(stripped['SaveHost.tsx']),
      'SaveHost.tsx does not hand the lifecycle source to the session',
    );
  });

  test('no file in src/state/ imports this directory back', () => {
    // The direction of the dependency is one-way: persistence speaks to the store, the store knows
    // nothing about persistence. `store.test.ts`'s own scan enforces the storage half of this; this
    // is the cycle half.
    const stateDirectory = fileURLToPath(new URL('../state/', import.meta.url));
    for (const file of readdirSync(stateDirectory).filter(entry => entry.endsWith('.ts'))) {
      const source = readFileSync(`${stateDirectory}${file}`, 'utf8');
      assert.ok(!/from '\.\.\/persistence\/|@\/persistence\//.test(source), `${file} imports the persistence layer`);
    }
  });
});

describe('the host is mounted once, in the layout', () => {
  test('imported and mounted exactly once', () => {
    assert.ok(
      /import \{ SaveHost \} from '@\/persistence\/SaveHost'/.test(LAYOUT_SOURCE),
      'the layout does not import SaveHost',
    );
    const mounts = LAYOUT_SOURCE.match(/<SaveHost \/>/g) ?? [];
    assert.equal(mounts.length, 1, `SaveHost is mounted ${mounts.length} time(s); it must be exactly once`);
  });

  test('after the audio host and before the Stack', () => {
    // Not cosmetic: a host inside `<Stack>` mounts and unmounts with navigation, and the
    // read-before-subscribe ordering would restart on every screen change. The audio host's own
    // assertion (`menuScreens.test.ts`) must also survive, so the order of the two is fixed.
    const audioAt = LAYOUT_SOURCE.indexOf('<MenuBgmHost />');
    const saveAt = LAYOUT_SOURCE.indexOf('<SaveHost />');
    const stackAt = LAYOUT_SOURCE.indexOf('<Stack ');
    assert.ok(audioAt !== -1 && saveAt !== -1 && stackAt !== -1, 'a host or the stack is missing');
    assert.ok(audioAt < saveAt, 'SaveHost is mounted before MenuBgmHost');
    assert.ok(saveAt < stackAt, 'SaveHost is inside or after the Stack, so it would not outlive a route');
  });
});
