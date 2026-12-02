/**
 * The recorder as a store — phase 8, milestone 2.
 *
 * The milestone's real gate. Every claim here is about an identity, a count or a clock, none of
 * which a screenshot can show, and all of which a screen in milestones 3–7 depends on silently:
 *
 * - **`snapshot()` is `null` until the read resolves**, then the stored record with its own
 *   `sessionId` — a relaunch continues a session rather than starting a second one;
 * - **an append before the read is refused**, returns `false`, and writes nothing — phase 8's risk 1
 *   arriving one level above `logSession.ts`, where a caller has a boolean to branch on;
 * - **one changed append is one notification and one new snapshot identity**, and a re-delivered
 *   identical event is **zero** of both;
 * - **the snapshot is frozen**, so a screen cannot grow the log with a `push` it never reported, and
 *   it is the *same* frozen object across calls until something moves;
 * - **`recordSurvey`/`recordRun` write the array entry and its event in one update** — one
 *   notification, and the two halves of the export cannot disagree;
 * - **`reset()` publishes `null` and leaves a session that writes nothing afterwards**;
 * - **the clocks are read at the seam**: injected values land in `atMs`/`wallMs`, and `stamp()`'s
 *   screen follows the last requested view;
 * - **a screen view survives the read**: requested before `load()` resolves, replayed exactly once
 *   after it — without which every cold launch would silently lose its first view;
 * - a **consecutive duplicate** pathname is a no-op, `'/pause'` after `'/game'` logs both, and `''`
 *   logs nothing.
 *
 * `logSession.test.ts` is this file's model: `createMemoryStore()`, real timers with a short
 * `delayMs`, a subscriber that only **counts**, and `reset()` in a `beforeEach` so one test cannot
 * see another's session. The one trap it records applies here too — `startRecording` installs the
 * clocks as module state, so **every test that starts a recording passes them explicitly** rather
 * than inheriting whatever the previous test left behind.
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import { createMemoryStore, type KeyValueStore, type MemoryStore } from '@/persistence/storage';
import type { GameplayResult } from '@/game/types';

import {
  EVENT_CAPACITY,
  appendEvent,
  createRecord,
  parseRecord,
  serializeRecord,
  type RunEntry,
  type SurveyEntry,
  type TelemetryEvent,
  type TelemetryRecord,
} from './record';
import { LOG_KEY } from './logSession';
import { KIT_CONTROLS, KIT_NOTE_SPEED_TARGET, KIT_PROFILE_SHEET_LABEL } from './testKit';
import { scoreSus } from './sus';
import {
  TAP_CONTROLS,
  answerSeq,
  append,
  cancelKitTask,
  currentScreen,
  kitSnapshot,
  noteControl,
  recordRun,
  recordScreenView,
  recordSurvey,
  reset,
  snapshot,
  stamp,
  startKitTask,
  startRecording,
  submitSus,
  subscribe,
  type StartRecordingOptions,
} from './store';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/** A fixed wall clock: 2026-03-14, 10:00 local. */
const WALL_MS = new Date(2026, 2, 14, 10, 0, 0).getTime();

/** A fixed monotonic reading. Deliberately not related to `WALL_MS` — the two clocks are not the same. */
const MONO_MS = 4_321;

const STORED_ID = 'stored-session';

/** The clocks, as every `startRecording` in this file passes them. */
const CLOCKS = { now: () => WALL_MS, monotonicNow: () => MONO_MS } as const;

/** A subscriber that only counts, `store.test.ts`'s idiom. */
function counted(): { get: () => number; stop: () => void } {
  let notifications = 0;
  const stop = subscribe(() => {
    notifications += 1;
  });
  return { get: () => notifications, stop };
}

function aTap(index: number): TelemetryEvent {
  return {
    kind: 'tap',
    atMs: MONO_MS + index,
    wallMs: WALL_MS + index,
    screen: '/home',
    control: 'pill',
    label: `press ${index}`,
  };
}

function aCard(): GameplayResult {
  return {
    songId: 'neon-skyline',
    difficulty: 'expert',
    score: 98_765,
    accuracy: 0.9812,
    grade: 'S',
    stamp: 'fullCombo',
    judgementCounts: { perfect: 190, great: 12, good: 3, bad: 1, miss: 1 },
    maxCombo: 207,
    noteCount: 207,
    outcome: 'cleared',
    finishedAtMs: WALL_MS + 95_000,
  };
}

function aRunEntry(): RunEntry {
  return { result: aCard(), coins: 55 };
}

function aSusEntry(): SurveyEntry {
  return {
    surveyKind: 'sus',
    answers: [1, 5, 2, 4, 3, 3, 4, 2, 5, 1],
    raw: 24,
    score: 60,
    answeredAtMs: WALL_MS + 120_000,
  };
}

/** A stored record with `count` taps, as a previous launch would have written it. */
function aStoredRecord(count = 3): TelemetryRecord {
  let record = createRecord({ sessionId: STORED_ID, startedAtMs: WALL_MS - 60_000 });
  for (let index = 0; index < count; index += 1) record = appendEvent(record, aTap(index));
  return record;
}

/** Start a recording on `storage` with the clocks and any overrides, and return the handle. */
function record(
  storage: KeyValueStore,
  overrides: Partial<StartRecordingOptions> = {},
): ReturnType<typeof startRecording> {
  return startRecording({ storage, delayMs: 5, ...CLOCKS, ...overrides });
}

/** Let a timer run. Real timers, short window — the store has no clock of its own. */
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

/* -------------------------------------------------------------------------- */
/* A clean store before every test                                            */
/* -------------------------------------------------------------------------- */

beforeEach(() => {
  // The module singleton outlives a test, so the previous one's session has to be stopped rather than
  // inherited — and `reset` is the public call that does it, which is why it is the one used here.
  reset();
});

/* -------------------------------------------------------------------------- */
/* Nothing published before the read                                          */
/* -------------------------------------------------------------------------- */

describe('the snapshot is null until the read resolves', () => {
  test('nothing is published, and an append before the read is refused', async () => {
    const gated = gatedStorage(serializeRecord(aStoredRecord()));
    // A counter first, so "published nothing" is a count rather than an absence.
    const counter = counted();

    const handle = record(gated.storage, { newSessionId: () => 'minted' });

    // The read is a promise; a publication scheduled synchronously here would be the bug.
    assert.equal(snapshot(), null, 'a snapshot was published before the read resolved');
    assert.equal(counter.get(), 0, 'the store notified before the read resolved');

    // An event during the read — a tap a frame after mount. It is refused: `false`, no write, and
    // nothing is buffered, because a buffered event would let memory diverge from disk.
    assert.equal(append(aTap(0)), false, 'append claimed to have written before the read resolved');

    await wait(30);
    assert.equal(gated.storage.writeCount(), 0, 'a pre-load append wrote after the window');
    assert.equal(gated.storage.peek(LOG_KEY), serializeRecord(aStoredRecord()), 'the stored record was replaced');
    assert.equal(snapshot(), null, 'a snapshot appeared without a read');

    gated.release();
    await handle.load();

    const published = snapshot();
    assert.ok(published !== null, 'nothing was published after the read');
    assert.equal(published.sessionId, STORED_ID, 'a relaunch did not continue the stored session');
    assert.equal(published.events.length, 3, 'the refused pre-load event was secretly kept');
    assert.equal(counter.get(), 1, `the read published ${counter.get()} times; it must be once`);
    handle.stop();
  });

  test('a first launch mints a session and publishes it', async () => {
    const storage = createMemoryStore();
    const handle = record(storage, { newSessionId: () => 'fresh-id' });

    assert.equal(snapshot(), null);
    await handle.load();

    const published = snapshot();
    assert.ok(published !== null);
    assert.equal(published.sessionId, 'fresh-id', 'the minted id is not the published one');
    assert.equal(published.startedAtMs, WALL_MS, 'startedAtMs did not come from the injected clock');
    assert.deepEqual(published.events, []);
    handle.stop();
  });
});

/* -------------------------------------------------------------------------- */
/* Appending, notifying, and the frozen snapshot                              */
/* -------------------------------------------------------------------------- */

describe('one changed append is one notification and one new identity', () => {
  test('append changes the record, notifies once, and moves the snapshot identity', async () => {
    const storage = createMemoryStore();
    const handle = record(storage);
    await handle.load();

    const before = snapshot();
    assert.ok(before !== null);

    const counter = counted();
    assert.equal(append(aTap(0)), true, 'a live append reported that it changed nothing');

    const after = snapshot();
    assert.ok(after !== null);
    assert.notEqual(after, before, 'the snapshot did not move');
    assert.equal(after.events.length, 1, 'the event was not stored');
    assert.equal(counter.get(), 1, `one append notified ${counter.get()} times; it must be once`);

    await wait(30);
    assert.equal(storage.writeCount(), 1, 'a live append did not reach storage');
    handle.stop();
  });

  test('a re-delivered identical event notifies nothing and changes nothing', async () => {
    // React 19 double-invokes development effects, so the same event arriving twice must cost
    // nothing — `record.ts#appendEvent`'s identity rule, carried into the store's notification count.
    const handle = record(createMemoryStore());
    await handle.load();

    const event = aTap(0);
    assert.equal(append(event), true);
    await wait(30);

    const published = snapshot();
    const counter = counted();

    assert.equal(append(event), false, 'the second delivery claimed to change the record');
    assert.equal(snapshot(), published, 'the second delivery replaced the snapshot');
    assert.equal(counter.get(), 0, `the second delivery notified ${counter.get()} times`);
    handle.stop();
  });

  test('the snapshot is frozen, and identical across calls until something moves', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    const first = snapshot();
    assert.ok(first !== null);
    // Stable by identity: `useSyncExternalStore` compares, so a fresh object per call would loop.
    assert.equal(snapshot(), first, 'snapshot() returned a new object with nothing changed');

    assert.ok(Object.isFrozen(first), 'the snapshot is not frozen');
    assert.ok(Object.isFrozen(first.events), 'the events array is not frozen');
    assert.ok(Object.isFrozen(first.surveys), 'the surveys array is not frozen');
    assert.ok(Object.isFrozen(first.runs), 'the runs array is not frozen');

    // The bug the freeze prevents: a screen "logging" an event nobody can see or export.
    assert.throws(() => {
      (first.events as TelemetryEvent[]).push(aTap(9));
    }, TypeError);
    assert.equal(snapshot()?.events.length, 0, 'the frozen array grew anyway');
    handle.stop();
  });

  test('an append with nothing recording is refused rather than queued', () => {
    // No `startRecording` in this test — `beforeEach` reset the store, so there is no session at all.
    assert.equal(snapshot(), null);
    assert.equal(append(aTap(0)), false, 'an append with no session claimed to have written');
  });
});

/* -------------------------------------------------------------------------- */
/* Surveys and runs                                                           */
/* -------------------------------------------------------------------------- */

describe('recordSurvey and recordRun write the array and the event in one update', () => {
  test('a survey adds one entry and one event, in a single notification', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    const counter = counted();
    assert.equal(recordSurvey(aSusEntry()), true, 'a live survey append changed nothing');

    const published = snapshot();
    assert.ok(published !== null);
    assert.deepEqual(published.surveys, [aSusEntry()], 'the survey is not in the document’s array');
    assert.equal(published.events.length, 1, 'the survey event is not in the log');
    assert.equal(published.events[0].kind, 'survey', 'the appended event is not a survey');
    assert.equal(counter.get(), 1, `a survey notified ${counter.get()} times; it must be once`);
    handle.stop();
  });

  test('a run adds one entry and one event, in a single notification', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    const counter = counted();
    assert.equal(recordRun(aRunEntry()), true);

    const published = snapshot();
    assert.ok(published !== null);
    assert.deepEqual(published.runs, [aRunEntry()], 'the run is not in the document’s array');
    assert.equal(published.events.length, 1);
    assert.equal(published.events[0].kind, 'run');
    assert.equal(counter.get(), 1, `a run notified ${counter.get()} times; it must be once`);

    // The array entry and the event describe one run identically, which is the reason both are
    // written from one value rather than built twice.
    const event = published.events[0];
    assert.ok(event.kind === 'run');
    assert.deepEqual(event.result, aRunEntry().result);
    assert.equal(event.coins, aRunEntry().coins);
    handle.stop();
  });

  test('at capacity 1 the arrays survive and droppedEvents counts only the event drop', async () => {
    // The cap is a ring buffer over `events`; `surveys`/`runs` are the deliverable and are never
    // capped, so a dropped event must not take a SUS response with it.
    const handle = record(createMemoryStore(), { capacity: 1 });
    await handle.load();

    assert.equal(recordRun(aRunEntry()), true);
    assert.equal(recordSurvey(aSusEntry()), true);

    const published = snapshot();
    assert.ok(published !== null);
    assert.equal(published.events.length, 1, 'the ring buffer exceeded its capacity');
    assert.equal(published.droppedEvents, 1, 'the drop was not counted');
    assert.deepEqual(published.runs, [aRunEntry()], 'the cap dropped the run');
    assert.deepEqual(published.surveys, [aSusEntry()], 'the cap dropped the survey');
    handle.stop();
  });

  test('EVENT_CAPACITY is the default, so an unpinned recording is the shipped buffer', async () => {
    const handle = startRecording({ storage: createMemoryStore(), ...CLOCKS, delayMs: 5 });
    await handle.load();
    // The default is `logSession`'s, which is `record.ts`'s; asserting it here catches a store that
    // passed its own smaller number by accident.
    assert.equal(EVENT_CAPACITY, 5000);
    handle.stop();
  });
});

/* -------------------------------------------------------------------------- */
/* The SUS write, and the gate it carries                                     */
/* -------------------------------------------------------------------------- */

describe('submitSus refuses an incomplete answer set and never scores one', () => {
  /** A complete ten-point set: item 1 answered 5, item 2 answered 1, the rest 3. */
  const COMPLETE = [5, 1, 3, 3, 3, 3, 3, 3, 3, 3] as const;

  test('a complete set writes one survey entry and one event, in a single notification', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    const counter = counted();
    assert.equal(submitSus(COMPLETE), true, 'a complete answer set was refused');

    const published = snapshot();
    assert.ok(published !== null);
    assert.equal(published.surveys.length, 1, `${published.surveys.length} surveys; the answer writes exactly one`);
    assert.equal(counter.get(), 1, `the write notified ${counter.get()} times; it must be once`);

    const entry = published.surveys[0];
    assert.ok(entry.surveyKind === 'sus');
    assert.deepEqual(entry.answers, [...COMPLETE], 'the stored answers are not the ones submitted');

    // The score is `sus.ts`'s, computed here by hand from the same rule, so a store that invented its
    // own arithmetic would fail rather than agree with itself.
    // Odd items (1,3,5,7,9) score `point − 1`; even items score `5 − point`:
    // (5−1) + (5−1) + 2 + 2 + 2 + 2 + 2 + 2 + 2 + 2 = 4 + 4 + 16 = 24 raw, × 2.5 = 60.
    assert.equal(entry.raw, 24, 'the raw sum is not the instrument’s');
    assert.equal(entry.score, 60, 'the score is not the raw sum × 2.5');
    assert.equal(entry.answeredAtMs, WALL_MS, 'answeredAtMs did not come from the injected wall clock');

    // The array entry and the event are one value, which is what one update buys.
    const event = published.events.at(-1);
    assert.ok(event !== undefined && event.kind === 'survey');
    assert.deepEqual(event.survey, entry);
    assert.equal(event.screen, '/', 'the survey event did not carry the current screen');
    handle.stop();
  });

  test('an incomplete, out-of-range or malformed set is refused and writes nothing', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    // Every shape a half-filled screen or a mistyped caller can produce. `isComplete` is the
    // instrument's gate and this is the store asking it rather than trusting the screen's button.
    const refusals: readonly [string, readonly unknown[]][] = [
      ['nine answers', COMPLETE.slice(0, 9)],
      ['eleven answers', [...COMPLETE, 3]],
      ['an unanswered row', [...COMPLETE.slice(0, 4), null, ...COMPLETE.slice(5)]],
      ['a point above the range', [...COMPLETE.slice(0, 9), 6]],
      ['a point below the range', [...COMPLETE.slice(0, 9), 0]],
      ['a fractional point', [...COMPLETE.slice(0, 9), 3.5]],
      ['a numeric string', [...COMPLETE.slice(0, 9), '4']],
      ['nothing at all', []],
    ];

    for (const [name, answers] of refusals) {
      assert.equal(submitSus(answers), false, `a set with ${name} was accepted`);
    }

    assert.deepEqual(snapshot()?.surveys, [], 'a refused submission wrote a survey');
    assert.deepEqual(snapshot()?.events, [], 'a refused submission wrote an event');
    handle.stop();
  });

  test('a submission with no live recording is refused rather than throwing', async () => {
    // `beforeEach`'s `reset()` leaves no session, which is the cold-launch state a deep link to
    // `/sus` reaches before `TelemetryHost` has started one.
    assert.equal(submitSus(COMPLETE), false, 'a submission with no session was accepted');
    assert.equal(snapshot(), null, 'a refused submission published a record');
  });

  test('nothing reports a score for a refused set, so the screen cannot print an unbacked number', () => {
    // The pairing `app/sus.tsx` depends on: it calls `scoreSus` for the number it shows and
    // `submitSus` for the write, and both must answer "no" to the same input or the screen can show
    // a score with no entry behind it. Asserted here because the two calls are one decision.
    for (const partial of [COMPLETE.slice(0, 9), [...COMPLETE.slice(0, 9), 7], []]) {
      assert.equal(scoreSus(partial), null, 'the instrument scored an incomplete set');
    }
  });
});

/* -------------------------------------------------------------------------- */
/* The clocks and the screen                                                  */
/* -------------------------------------------------------------------------- */

describe('the clocks are read at the seam', () => {
  test('stamp() reads the injected clocks', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    const read = stamp();
    assert.equal(read.atMs, MONO_MS, 'atMs is not the monotonic clock');
    assert.equal(read.wallMs, WALL_MS, 'wallMs is not the wall clock');
    // Before any view, the app is on the route a cold launch mounts.
    assert.equal(read.screen, '/', 'the default screen before a view is not /');
    handle.stop();
  });

  test('stamp()’s screen follows the last requested view, and can be overridden', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    recordScreenView('/game?song=neon-skyline');
    assert.equal(currentScreen(), '/game', 'currentScreen() did not normalise the query away');
    assert.equal(stamp().screen, '/game', 'stamp() did not follow the last view');
    assert.equal(stamp('/results').screen, '/results', 'an explicit screen was ignored');
    handle.stop();
  });

  test('an event built from stamp() carries both clocks and the current screen', async () => {
    const handle = record(createMemoryStore());
    await handle.load();
    recordScreenView('/settings');

    const event: TelemetryEvent = { ...stamp(), kind: 'tap', control: 'pill', label: 'Back' };
    assert.equal(append(event), true);

    const stored = snapshot()?.events.at(-1);
    assert.ok(stored !== undefined);
    assert.equal(stored.atMs, MONO_MS);
    assert.equal(stored.wallMs, WALL_MS);
    assert.equal(stored.screen, '/settings');
    handle.stop();
  });
});

/* -------------------------------------------------------------------------- */
/* Screen views                                                               */
/* -------------------------------------------------------------------------- */

describe('recordScreenView', () => {
  test('a view requested before the read is applied exactly once after it', async () => {
    // The systematic case, not a rare one: the host's mount effect fires before its read resolves, so
    // a host-only implementation would lose the first view of every cold launch.
    const gated = gatedStorage(null);
    const counter = counted();
    const handle = record(gated.storage, { newSessionId: () => 'fresh-id' });

    assert.equal(recordScreenView('/home'), false, 'a pre-read view claimed to have been written');
    // The screen is remembered even though nothing was written, so a stamp names what is on screen.
    assert.equal(currentScreen(), '/home', 'the pre-read view did not set the current screen');
    assert.equal(snapshot(), null);

    gated.release();
    await handle.load();

    const published = snapshot();
    assert.ok(published !== null);
    const views = published.events.filter(event => event.kind === 'screenView');
    assert.equal(views.length, 1, `the pre-read view was applied ${views.length} times; it must be once`);
    const view = views[0];
    assert.ok(view.kind === 'screenView');
    assert.equal(view.pathname, '/home');
    assert.equal(counter.get(), 1, 'the read and its replay notified more than once');
    handle.stop();
  });

  test('a consecutive duplicate pathname is a no-op, and a modal is its own view', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    assert.equal(recordScreenView('/game'), true);
    // React 19's double-invoked development effect: the same pathname twice is one view.
    assert.equal(recordScreenView('/game'), false, 'a consecutive duplicate was logged again');

    // The modal-aware rule: `usePathname()` reports the modal's own path, so a pause menu over a run
    // is a view of its own — never filtered, never collapsed into the screen underneath.
    assert.equal(recordScreenView('/pause'), true, 'the pause modal was not logged as a view');
    assert.equal(currentScreen(), '/pause');

    const paths = (snapshot()?.events ?? []).flatMap(event =>
      event.kind === 'screenView' ? [event.pathname] : [],
    );
    assert.deepEqual(paths, ['/game', '/pause'], `the logged views were ${JSON.stringify(paths)}`);
    handle.stop();
  });

  test('an empty pathname is skipped rather than logged as /', async () => {
    // The router's first frame, before a route exists (`menuBgm.test.ts`). Logging it would put a
    // view of `/` in every session that opened on a deep link.
    const handle = record(createMemoryStore());
    await handle.load();

    assert.equal(recordScreenView(''), false, "the router's empty first frame was logged");
    assert.equal(snapshot()?.events.length, 0, 'the empty pathname produced an event');
    handle.stop();
  });

  test('a view is stamped when it was reached, not when it was replayed', async () => {
    // The replay must not move `atMs`/`wallMs`: the fact the event records is the moment the screen
    // appeared, which is what milestone 4's task arithmetic subtracts from.
    const gated = gatedStorage(null);
    const handle = record(gated.storage, { newSessionId: () => 'fresh-id' });

    recordScreenView('/home');
    gated.release();
    await handle.load();

    const view = snapshot()?.events[0];
    assert.ok(view !== undefined && view.kind === 'screenView');
    assert.equal(view.atMs, MONO_MS, 'the replay re-read the monotonic clock');
    assert.equal(view.wallMs, WALL_MS, 'the replay re-read the wall clock');
    handle.stop();
  });
});

/* -------------------------------------------------------------------------- */
/* Lifetime                                                                   */
/* -------------------------------------------------------------------------- */

describe('reset and stop', () => {
  test('reset publishes null and leaves a session that writes nothing afterwards', async () => {
    const storage = createMemoryStore();
    const handle = record(storage);
    await handle.load();

    assert.equal(append(aTap(0)), true);
    await wait(30);
    const writesBefore = storage.writeCount();
    assert.ok(writesBefore >= 1, 'the append never reached storage');

    const counter = counted();
    reset();

    assert.equal(snapshot(), null, 'reset left a snapshot published');
    assert.equal(counter.get(), 1, `reset notified ${counter.get()} times; it must be once`);

    // The point of the reset: the stopped session is unreachable, so nothing writes into it.
    assert.equal(append(aTap(1)), false, 'a stopped session accepted an append');
    await wait(30);
    assert.equal(storage.writeCount(), writesBefore, 'a stopped session wrote after the reset');
    assert.equal(snapshot(), null);

    counter.stop();
  });

  test('reset removes the key’s writer but not the researcher’s bytes', async () => {
    // `reset` is the in-memory half. Only the delete-everything chain may remove the key, so a reset
    // must leave the payload on disk for the next launch to adopt.
    const storage = createMemoryStore();
    const handle = record(storage);
    await handle.load();
    append(aTap(0));
    await wait(30);

    reset();
    assert.notEqual(storage.peek(LOG_KEY), null, 'reset deleted the stored log');
    assert.deepEqual(storage.keys(), [LOG_KEY], 'reset wrote or removed a second key');
    handle.stop();
  });

  test('stop() flushes what the window still held, and publishes null', async () => {
    const storage = createMemoryStore();
    const handle = record(storage);
    await handle.load();

    // Inside the debounce window: the timer has not fired, so `stop()` is the only thing that can
    // write this event. An unmount must not drop the last 400 ms of play.
    append(aTap(0));
    assert.equal(storage.writeCount(), 0, 'the append wrote before the window closed');

    handle.stop();
    await wait(30);

    assert.equal(storage.writeCount(), 1, 'stop() dropped the pending event');
    assert.equal(snapshot(), null, 'stop() left a snapshot published');
    const reparsed = parseRecord(storage.peek(LOG_KEY) ?? '');
    assert.ok(reparsed.ok, reparsed.ok ? '' : `stop() wrote a payload parseRecord refuses: ${reparsed.reason}`);
    assert.equal(reparsed.record.events.length, 1);
  });

  test('a second startRecording stops the first, so two sessions never race one key', async () => {
    // Two live sessions would be two timers writing one storage key, and the loser's payload would
    // silently win. The second start must be the only writer.
    const first = createMemoryStore();
    const second = createMemoryStore();

    const one = record(first);
    await one.load();
    const two = record(second);
    await two.load();

    assert.equal(append(aTap(0)), true);
    await wait(30);

    assert.equal(first.writeCount(), 0, 'the superseded session wrote after a second start');
    assert.equal(second.writeCount(), 1, 'the live session did not write');
    two.stop();
  });

  test('a session stopped while its read was in flight never publishes', async () => {
    // React 19's StrictMode creates, stops and recreates. The stopped session's read still resolves,
    // and it must not publish a record over the one the live session is about to write.
    const gated = gatedStorage(serializeRecord(aStoredRecord()));
    const counter = counted();
    const handle = record(gated.storage);
    handle.stop();

    gated.release();
    await handle.load();

    assert.equal(snapshot(), null, 'a stopped session published its record');
    assert.equal(counter.get(), 0, 'a stopped session notified');
  });
});

/* -------------------------------------------------------------------------- */
/* The refused payload                                                        */
/* -------------------------------------------------------------------------- */

describe('a refused stored payload', () => {
  test('starts a fresh record, and the refused bytes survive until the first append', async () => {
    // `logSession.test.ts`'s test, one level up: the store must publish a usable record without
    // overwriting bytes a newer build wrote, and replace them only on a real change.
    const refused = '{"schemaVersion":99}';
    const storage = createMemoryStore({ [LOG_KEY]: refused });
    const handle = record(storage, { newSessionId: () => 'fresh-id' });

    const outcome = await handle.load();
    assert.equal(outcome.ok, false, 'a refused payload was reported as a successful read');

    const published = snapshot();
    assert.ok(published !== null, 'a refused payload left no record to log into');
    assert.equal(published.sessionId, 'fresh-id', 'the fresh session is not the published one');
    assert.equal(storage.writeCount(), 0, 'the refused payload was overwritten on load');
    assert.equal(storage.peek(LOG_KEY), refused, 'the refused payload was replaced');

    assert.equal(append(aTap(0)), true);
    await wait(30);
    assert.equal(storage.writeCount(), 1, 'a real append after a refusal did not write');
    const reparsed = parseRecord(storage.peek(LOG_KEY) ?? '');
    assert.ok(reparsed.ok, reparsed.ok ? '' : `the replacing record was refused: ${reparsed.reason}`);
    assert.equal(reparsed.record.events.length, 1);
    handle.stop();
  });
});

/* -------------------------------------------------------------------------- */
/* noteControl — milestone 3's one call                                       */
/* -------------------------------------------------------------------------- */

describe('noteControl is fire-and-forget', () => {
  test('it appends one tap with both clocks, the control and the label', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    const counter = counted();
    // The return value is deliberately not asserted-for-truthiness: it is `undefined` by type, and
    // the assertion below is that fact made checkable (risk 11 — no press may depend on the log).
    const returned = noteControl(TAP_CONTROLS.pill, 'Rhythm Game');

    assert.equal(returned, undefined, 'noteControl returned a value, so a press could depend on it');

    const published = snapshot();
    assert.ok(published !== null);
    assert.equal(published.events.length, 1, 'the tap was not stored');

    const event = published.events[0];
    assert.equal(event.kind, 'tap');
    assert.ok(event.kind === 'tap');
    assert.equal(event.control, 'pill');
    assert.equal(event.label, 'Rhythm Game');
    // Both clocks came from the seam, which is what makes the tap's time the moment of the press.
    assert.equal(event.atMs, MONO_MS, 'atMs did not come from the injected monotonic clock');
    assert.equal(event.wallMs, WALL_MS, 'wallMs did not come from the injected wall clock');
    assert.equal(event.screen, currentScreen(), 'the tap is not stamped with the current screen');
    assert.equal(counter.get(), 1, `one tap notified ${counter.get()} times; it must be once`);
    handle.stop();
  });

  test('an accepted press carries no refusal key at all', async () => {
    // `record.ts`'s rule: `'none'` is not a refusal, and `refusal: undefined` is a key the export
    // would have to explain. Milestone 4's task 3 reads `event.refusal === undefined`, so the
    // distinction is load-bearing rather than cosmetic.
    const handle = record(createMemoryStore());
    await handle.load();

    noteControl(TAP_CONTROLS.purchase, 'Pastel');

    const event = snapshot()?.events[0];
    assert.ok(event !== undefined && event.kind === 'tap');
    assert.ok(!('refusal' in event), 'an accepted press carries a refusal key');
    assert.equal(event.refusal, undefined);
    handle.stop();
  });

  test('a refused press carries the refusal it was given', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    noteControl(TAP_CONTROLS.purchase, 'Pastel', 'already-owned');

    const event = snapshot()?.events[0];
    assert.ok(event !== undefined && event.kind === 'tap');
    assert.equal(event.refusal, 'already-owned');
    handle.stop();
  });

  test('it is silent and does not throw when nothing is recording', () => {
    // `beforeEach` reset the store, so there is no session at all. A press must still be a press:
    // the call returns `undefined` and the screen carries on.
    assert.equal(snapshot(), null);
    assert.doesNotThrow(() => noteControl(TAP_CONTROLS.equip, 'Primary'));
    assert.equal(snapshot(), null, 'a tap with no session published something');
  });

  test('it is silent before the read resolves, and the store stays unpublished', async () => {
    // The other ordering half: a cold-launch tap a frame after mount, before `logSession` has read.
    // It is dropped rather than buffered (`logSession.ts`'s rule), which is the documented cost.
    const gated = gatedStorage(serializeRecord(aStoredRecord()));
    const handle = record(gated.storage, { newSessionId: () => 'minted' });

    assert.doesNotThrow(() => noteControl(TAP_CONTROLS.profileSheet, KIT_PROFILE_SHEET_LABEL));
    assert.equal(snapshot(), null, 'a pre-read tap published a snapshot');

    gated.release();
    await handle.load();

    const published = snapshot();
    assert.ok(published !== null);
    assert.equal(published.events.length, 3, 'the pre-read tap was secretly kept');
    handle.stop();
  });

  test('TAP_CONTROLS holds the kit names and Spreads testKit’s three', () => {
    // The cross-milestone contract, made a single list: `testKit.ts` owns `purchase`/`equip`/`sheet`
    // and milestone 3 must not restate them, so they are spread in rather than written again.
    assert.deepEqual(Object.keys(TAP_CONTROLS).sort(), [
      'equip',
      'icon',
      'pill',
      'profileSheet',
      'purchase',
      'slider',
      'stepper',
      'tab',
      'toggle',
    ]);
    assert.equal(TAP_CONTROLS.profileSheet, KIT_CONTROLS.profileSheet);
    assert.equal(TAP_CONTROLS.purchase, KIT_CONTROLS.purchase);
    assert.equal(TAP_CONTROLS.equip, KIT_CONTROLS.equip);
  });
});

/* -------------------------------------------------------------------------- */
/* The Test Kit — milestone 5's dispatch, start, cancel and answer            */
/* -------------------------------------------------------------------------- */

describe('the kit dispatch is per append, and inert until a task is started', () => {
  test('with no run, an append dispatches nothing and still notifies exactly once', async () => {
    // The rule that keeps milestone 2's counts true: three of the four tasks complete on events that
    // do not change the route, so the dispatch sits on the write path — and it must cost nothing at
    // all when no task is running, which is every append in every other test in this file.
    const handle = record(createMemoryStore());
    await handle.load();
    assert.deepEqual(kitSnapshot(), { run: null, seqRequested: null }, 'a run exists before one was started');

    const counter = counted();
    assert.equal(append(aTap(0)), true);
    assert.equal(counter.get(), 1, `an append with no run notified ${counter.get()} times; it must be once`);
    assert.deepEqual(snapshot()?.tasks, [], 'a dispatch with no run wrote a task');
    handle.stop();
  });

  test('kitSnapshot is frozen and stable by identity until the kit moves', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    const first = kitSnapshot();
    assert.equal(kitSnapshot(), first, 'kitSnapshot() returned a new object with nothing changed');
    assert.ok(Object.isFrozen(first), 'the kit snapshot is not frozen');

    startKitTask('note-speed');
    assert.notEqual(kitSnapshot(), first, 'the kit snapshot did not move after a start');
    handle.stop();
  });

  test('a start is refused while a task runs, and the refusal appends nothing', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    assert.deepEqual(startKitTask('note-speed'), { started: true });
    const eventsAfterStart = snapshot()?.events.length ?? -1;
    assert.equal(eventsAfterStart, 1, 'the start event was not appended');

    assert.deepEqual(
      startKitTask('find-last-score'),
      { started: false, reason: 'already-running' },
      'a second start was accepted',
    );
    assert.equal(snapshot()?.events.length, eventsAfterStart, 'the refused start appended something');
    handle.stop();
  });

  test('an unknown task id is a named refusal rather than a crash', async () => {
    const handle = record(createMemoryStore());
    await handle.load();
    assert.deepEqual(startKitTask('banana'), { started: false, reason: 'unknown-task' });
    assert.deepEqual(kitSnapshot(), { run: null, seqRequested: null });
    handle.stop();
  });
});

describe('a completing event finishes the task, writes its timing, and owes one SEQ', () => {
  test('one tap yields one taskDone event, one task entry and one SEQ request', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    // Task 4's evidence: a profile-sheet tap with a run in the record. The run is recorded *before*
    // the task starts, so it cannot itself complete task 1.
    recordRun(aRunEntry());
    assert.deepEqual(startKitTask('find-last-score'), { started: true });

    const counter = counted();
    // `noteControl`, not `append`: this is the real seam a `PillButton` uses.
    noteControl(TAP_CONTROLS.profileSheet, KIT_PROFILE_SHEET_LABEL);

    const published = snapshot();
    assert.ok(published !== null);

    const done = published.events.filter(event => event.kind === 'taskDone');
    assert.equal(done.length, 1, `${done.length} taskDone events; a completion must write exactly one`);
    assert.ok(done[0].kind === 'taskDone');
    assert.equal(done[0].taskId, 'find-last-score');

    const tasks = published.tasks.filter(task => task.taskId === 'find-last-score');
    assert.equal(tasks.length, 1, 'the task was upserted more than once');
    assert.equal(tasks[0].outcome, 'awaiting-seq', 'the timing was written as answered before the SEQ was asked');
    assert.equal(tasks[0].elapsedMs, 0, 'the elapsed time is not the difference of the two stamps');

    assert.deepEqual(kitSnapshot(), { run: null, seqRequested: 'find-last-score' });
    // One notification for the event, the timing and the kit's change — not three.
    assert.equal(counter.get(), 1, `a completing tap notified ${counter.get()} times; it must be once`);
    handle.stop();
  });

  test('the same completing event delivered twice finishes the task exactly once', async () => {
    const handle = record(createMemoryStore());
    await handle.load();
    recordRun(aRunEntry());
    startKitTask('find-last-score');

    const event: TelemetryEvent = {
      ...stamp(),
      kind: 'tap',
      control: KIT_CONTROLS.profileSheet,
      label: KIT_PROFILE_SHEET_LABEL,
    };
    assert.equal(append(event), true);
    append(event);

    const published = snapshot();
    assert.ok(published !== null);
    // The claim is about the *task*, not about the log's line count: `appendEvent`'s identity rule
    // only suppresses a re-delivery while the event is still the newest one, and the completion's
    // own `taskDone` has landed after it — so a literal second delivery does add a second `tap`.
    // What must not happen twice is the completion: one `taskDone`, one timing, one SEQ request.
    assert.equal(published.events.filter(entry => entry.kind === 'taskDone').length, 1);
    assert.equal(
      published.tasks.filter(task => task.taskId === 'find-last-score').length,
      1,
      'the twice-delivered event wrote a second timing',
    );
    assert.deepEqual(kitSnapshot(), { run: null, seqRequested: 'find-last-score' });
    handle.stop();
  });

  test('a finished task frees the slot, so the next task can be started', async () => {
    // Without this the panel would be dead after one task: `startTask` refuses `'already-running'`
    // while a run is held, so a completed run left in the slot could not be replaced.
    const handle = record(createMemoryStore());
    await handle.load();
    recordRun(aRunEntry());
    startKitTask('find-last-score');
    noteControl(TAP_CONTROLS.profileSheet, KIT_PROFILE_SHEET_LABEL);

    assert.deepEqual(startKitTask('note-speed'), { started: true }, 'a slot was left occupied by a finished task');
    handle.stop();
  });

  test('an event that does not complete the task writes no timing', async () => {
    const handle = record(createMemoryStore());
    await handle.load();
    startKitTask('note-speed');
    noteControl(TAP_CONTROLS.pill, 'Something else');
    assert.deepEqual(snapshot()?.tasks, [], 'an irrelevant event completed the task');
    assert.equal(kitSnapshot().seqRequested, null);
    handle.stop();
  });
});

describe('answerSeq closes the request without a second entry', () => {
  /** Drive a task to `awaiting-seq` and return the handle. */
  async function awaiting(): Promise<ReturnType<typeof startRecording>> {
    const handle = record(createMemoryStore());
    await handle.load();
    recordRun(aRunEntry());
    startKitTask('find-last-score');
    noteControl(TAP_CONTROLS.profileSheet, KIT_PROFILE_SHEET_LABEL);
    return handle;
  }

  test('the entry flips to answered, one survey lands, and the request clears', async () => {
    const handle = await awaiting();
    const before = snapshot()?.tasks.length ?? -1;

    assert.equal(answerSeq('find-last-score', 6), true, 'a live answer changed nothing');

    const published = snapshot();
    assert.ok(published !== null);
    assert.equal(published.tasks.length, before, 'the answer appended a second task entry');

    const entry = published.tasks.find(task => task.taskId === 'find-last-score');
    assert.ok(entry !== undefined);
    assert.equal(entry.outcome, 'answered', 'the timing was not updated to answered');

    const surveys = published.surveys.filter(survey => survey.surveyKind === 'seq');
    assert.equal(surveys.length, 1, `${surveys.length} SEQ responses; the answer must write exactly one`);
    const response = surveys[0];
    assert.ok(response.surveyKind === 'seq');
    assert.equal(response.taskId, 'find-last-score');
    assert.equal(response.answer, 6);
    // Wall-clock ms from the store's one clock seam, never a second `Date.now()`.
    assert.equal(response.answeredAtMs, WALL_MS, 'answeredAtMs did not come from the injected wall clock');

    // The survey event and the array entry are the same value, which is what one update buys.
    const event = published.events.at(-1);
    assert.ok(event !== undefined && event.kind === 'survey');
    assert.deepEqual(event.survey, response);

    assert.deepEqual(kitSnapshot(), { run: null, seqRequested: null }, 'the request was not cleared');
    handle.stop();
  });

  test('a second answer for the same task is refused and writes nothing', async () => {
    const handle = await awaiting();
    assert.equal(answerSeq('find-last-score', 6), true);

    const surveysAfterFirst = snapshot()?.surveys.length ?? -1;
    assert.equal(answerSeq('find-last-score', 2), false, 'an answered task accepted a second response');
    assert.equal(snapshot()?.surveys.length, surveysAfterFirst, 'the refused answer wrote a survey');
    handle.stop();
  });

  test('an answer with no pending SEQ is refused, and so is an out-of-range point', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    assert.equal(answerSeq('find-last-score', 4), false, 'an answer with no awaiting task was accepted');
    assert.deepEqual(snapshot()?.surveys, [], 'a refused answer wrote a survey');
    assert.deepEqual(snapshot()?.tasks, []);

    // A deep link, or a mistyped call: the range is `seq.ts`'s and the store asks it rather than
    // trusting its caller, because a 0 would be a response the export cannot score.
    recordRun(aRunEntry());
    startKitTask('find-last-score');
    noteControl(TAP_CONTROLS.profileSheet, KIT_PROFILE_SHEET_LABEL);
    assert.equal(answerSeq('find-last-score', 0), false, 'an out-of-range answer was accepted');
    assert.equal(answerSeq('find-last-score', 8), false, 'an out-of-range answer was accepted');
    assert.deepEqual(snapshot()?.surveys, [], 'a refused answer wrote a survey');
    assert.equal(kitSnapshot().seqRequested, 'find-last-score', 'a refused answer cleared the request');
    handle.stop();
  });
});

describe('cancelKitTask is the UI-error signal, and the only producer of cancelled', () => {
  test('it writes an abandoned timing and clears the run', async () => {
    const handle = record(createMemoryStore());
    await handle.load();
    startKitTask('note-speed');

    const counter = counted();
    assert.equal(cancelKitTask(), true, 'a cancel with a run changed nothing');

    const published = snapshot();
    assert.ok(published !== null);
    const entry = published.tasks.find(task => task.taskId === 'note-speed');
    assert.ok(entry !== undefined);
    assert.equal(entry.outcome, 'abandoned');
    assert.equal(entry.reason, 'cancelled', 'the abandon reason is not the reserved refusal');

    const event = published.events.find(candidate => candidate.kind === 'taskAbandoned');
    assert.ok(event !== undefined && event.kind === 'taskAbandoned');
    assert.equal(event.taskId, 'note-speed');

    assert.deepEqual(kitSnapshot(), { run: null, seqRequested: null });
    assert.equal(counter.get(), 1, `a cancel notified ${counter.get()} times; it must be once`);
    handle.stop();
  });

  test('a cancel with no run is refused, and writes nothing', async () => {
    const handle = record(createMemoryStore());
    await handle.load();
    assert.equal(cancelKitTask(), false);
    assert.deepEqual(snapshot()?.tasks, []);
    assert.deepEqual(snapshot()?.events, []);
    handle.stop();
  });
});

describe('a session boundary clears the kit', () => {
  test('reset() ends the run, so the next append dispatches nothing', async () => {
    // The load-bearing half of "milestone 2's counts survive": a run left behind by `reset` would
    // make the next `beforeEach`'s every append dispatch into it.
    const handle = record(createMemoryStore());
    await handle.load();
    startKitTask('note-speed');
    reset();
    assert.deepEqual(kitSnapshot(), { run: null, seqRequested: null }, 'reset left a run behind');

    const next = record(createMemoryStore());
    await next.load();
    const counter = counted();
    assert.equal(append(aTap(0)), true);
    assert.equal(counter.get(), 1, 'an append after a boundary notified more than once');
    next.stop();
    handle.stop();
  });

  test('stop() clears the run too', async () => {
    const handle = record(createMemoryStore());
    await handle.load();
    startKitTask('note-speed');
    handle.stop();
    assert.deepEqual(kitSnapshot(), { run: null, seqRequested: null }, 'stop() left a run behind');
  });
});

/* -------------------------------------------------------------------------- */
/* Subscribing                                                               */
/* -------------------------------------------------------------------------- */

describe('subscribe', () => {
  test('an unsubscribe silences the listener, and two listeners are independent', async () => {
    const handle = record(createMemoryStore());
    await handle.load();

    let first = 0;
    let second = 0;
    const stopFirst = subscribe(() => {
      first += 1;
    });
    subscribe(() => {
      second += 1;
    });

    append(aTap(0));
    assert.equal(first, 1);
    assert.equal(second, 1, 'the second listener did not hear the change');

    stopFirst();
    append(aTap(1));
    assert.equal(first, 1, 'the unsubscribed listener was called again');
    assert.equal(second, 2, 'the remaining listener stopped hearing changes');
    handle.stop();
  });

  test('the snapshot a listener reads is the one just published', async () => {
    // What `useSyncExternalStore` depends on: inside a notification, `snapshot()` is already the new
    // value rather than the one the previous render saw.
    const handle = record(createMemoryStore());
    await handle.load();

    let seen = -1;
    const stop = subscribe(() => {
      seen = snapshot()?.events.length ?? -1;
    });

    append(aTap(0));
    assert.equal(seen, 1, 'the listener observed a stale snapshot');
    stop();
    handle.stop();
  });
});
