/**
 * The save file — phase 7, milestone 6.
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
 * - `flush()` writes immediately, and a failed write warns instead of throwing.
 *
 * The three source scans at the end are the ones that rot silently: **no file in this directory but
 * `AsyncStorageAdapter.ts` may mention `async-storage`**, `save.ts`/`storage.ts` must import nothing
 * from a device, and `app/_layout.tsx` must mount `<SaveHost />` once and before `<Stack>`.
 *
 * They read **text**, never a module: importing `AsyncStorageAdapter.ts` or `SaveHost.tsx` under
 * `tsx --test` throws on the missing native module and would take the whole suite down with it.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { dayKeyOf } from '@/state/missions';
import { resetToFirstLaunch, saveData, SAVE_SCHEMA_VERSION, type SaveData } from '@/state/store';

import { SAVE_KEY, createSaveSession, migrate, parseSave, serializeSave, type SaveStore } from './save';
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

  test('a refused save keeps first launch and hydrates nothing', async () => {
    const storage = createMemoryStore({ [SAVE_KEY]: '{"saveSchemaVersion": 99}' });
    const store = fakeStore(aSave());
    const session = createSaveSession({ storage, store, now: () => NOW_MS });

    assert.deepEqual(await session.load(), { ok: false, reason: 'unknown-version' });
    assert.equal(store.hydrations.length, 0, 'a save this build cannot read was adopted anyway');
    assert.equal(storage.writeCount(), 0, 'and it was overwritten before the player changed anything');
    session.stop();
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
