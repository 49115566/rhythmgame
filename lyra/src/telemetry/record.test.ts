/**
 * The telemetry record — phase 8, milestone 1.
 *
 * The document's gate. Every claim here is about a shape, a count or an identity, which is why none
 * of them is provable on a screenshot:
 *
 * - a record survives `serialize → parse` with nothing lost, with **one event of every kind** in it,
 *   so a member JSON cannot carry is caught by the round trip rather than on a phone;
 * - each of the four refusals is produced from a real input, because `parseRecord` is on the launch
 *   path and must answer rather than throw;
 * - the ring buffer drops **oldest-first**, keeps the newest event, and counts the loss exactly —
 *   which is the only thing that makes a truncated log honest;
 * - `tasks`, `surveys` and `runs` are never capped, because a dropped SUS answer cannot be
 *   reconstructed;
 * - both identity rules hold, so a no-op append and a re-cap cost nothing — which is what makes
 *   `logSession`'s "an update that changes nothing schedules nothing" a write count rather than a
 *   hope;
 * - the cap's serialised size is **measured**, not asserted in prose, because the phase plan guessed
 *   "a few hundred kilobytes" and the schema document in milestone 8 has to quote a number.
 *
 * This file imports the module, which is the strongest evidence it is device-free: a `react-native`
 * or `async-storage` import anywhere in `record.ts`'s graph would fail at **load**, not at an
 * assertion — the trap `settings.ts`'s header records for Skia.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { PURCHASE_OUTCOME_KINDS } from '@/state/economy';
import type { GameplayResult } from '@/game/types';

import {
  EVENT_CAPACITY,
  EVENT_KINDS,
  REFUSAL_KINDS,
  TASK_OUTCOMES,
  TELEMETRY_SCHEMA_VERSION,
  appendEvent,
  capEvents,
  createRecord,
  parseRecord,
  screenOf,
  serializeRecord,
  withRun,
  withSurvey,
  withTask,
  type EventKind,
  type RunEntry,
  type SurveyEntry,
  type TaskEntry,
  type TelemetryEvent,
  type TelemetryRecord,
} from './record';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

const SESSION_ID = 'm1-session';
const STARTED_AT_MS = new Date(2026, 2, 14, 10, 0, 0).getTime();

function emptyRecord(): TelemetryRecord {
  return createRecord({ sessionId: SESSION_ID, startedAtMs: STARTED_AT_MS });
}

/** A judgement event — the only kind that arrives per note, so the one the cap is sized for. */
function aJudgement(noteIndex: number): TelemetryEvent {
  return {
    kind: 'judgement',
    atMs: 1000 + noteIndex,
    wallMs: STARTED_AT_MS + 1000 + noteIndex,
    screen: '/game',
    songId: 'overclock',
    difficulty: 'expert',
    noteIndex,
    judgement: 'perfect',
    timingMs: -12.5,
  };
}

/** A real result card: the shape `session.ts` produces and the Results screen draws. */
function aCard(overrides: Partial<GameplayResult> = {}): GameplayResult {
  return {
    songId: 'overclock',
    difficulty: 'expert',
    score: 987_654,
    accuracy: 0.9812,
    grade: 'S',
    stamp: 'fullCombo',
    judgementCounts: { perfect: 190, great: 12, good: 3, bad: 1, miss: 1 },
    maxCombo: 207,
    noteCount: 207,
    outcome: 'cleared',
    finishedAtMs: STARTED_AT_MS + 95_000,
    ...overrides,
  };
}

function aTaskEntry(overrides: Partial<TaskEntry> = {}): TaskEntry {
  return {
    taskId: 'note-speed',
    startedAtMs: 500,
    completedAtMs: 61_500,
    elapsedMs: 61_000,
    elapsedWallMs: 61_020,
    clockWentBackwards: false,
    outcome: 'answered',
    ...overrides,
  };
}

function aSusEntry(): SurveyEntry {
  return {
    surveyKind: 'sus',
    answers: [1, 5, 2, 4, 3, 3, 4, 2, 5, 1],
    raw: 24,
    score: 60,
    answeredAtMs: STARTED_AT_MS + 120_000,
  };
}

function aSeqEntry(): SurveyEntry {
  return {
    surveyKind: 'seq',
    taskId: 'note-speed',
    answer: 6,
    answeredAtMs: STARTED_AT_MS + 61_500,
  };
}

function aRunEntry(): RunEntry {
  return { result: aCard(), coins: 55 };
}

/**
 * One event of every kind, as a `Record<EventKind, …>`.
 *
 * The `Record` is the totality check `typecheck` makes: a member added to `EVENT_KINDS` without a
 * builder here fails to compile, so the round trip below cannot silently stop covering a kind.
 * Optional fields are built by conditional spread, because `JSON.stringify` drops an explicitly
 * `undefined` field and a comparison against the original object would then fail for a reason that is
 * not a bug.
 */
const ONE_OF_EACH: Record<EventKind, TelemetryEvent> = {
  screenView: {
    kind: 'screenView',
    atMs: 10,
    wallMs: STARTED_AT_MS + 10,
    screen: '/home',
    pathname: '/home',
  },
  tap: {
    kind: 'tap',
    atMs: 20,
    wallMs: STARTED_AT_MS + 20,
    screen: '/shop',
    control: 'pill',
    label: 'Buy',
    ...(true ? { refusal: 'insufficient' as const } : {}),
  },
  settingChange: {
    kind: 'settingChange',
    atMs: 30,
    wallMs: STARTED_AT_MS + 30,
    screen: '/settings',
    key: 'noteSpeed',
    from: 11,
    to: 12,
  },
  judgement: aJudgement(7),
  run: {
    kind: 'run',
    atMs: 40,
    wallMs: STARTED_AT_MS + 40,
    screen: '/results',
    result: aCard(),
    coins: 55,
  },
  taskStart: {
    kind: 'taskStart',
    atMs: 50,
    wallMs: STARTED_AT_MS + 50,
    screen: '/settings',
    taskId: 'note-speed',
  },
  taskDone: {
    kind: 'taskDone',
    atMs: 60,
    wallMs: STARTED_AT_MS + 60,
    screen: '/settings',
    taskId: 'note-speed',
  },
  taskAbandoned: {
    kind: 'taskAbandoned',
    atMs: 70,
    wallMs: STARTED_AT_MS + 70,
    screen: '/settings',
    taskId: 'note-speed',
    reason: 'left the panel',
  },
  survey: {
    kind: 'survey',
    atMs: 80,
    wallMs: STARTED_AT_MS + 80,
    screen: '/seq',
    survey: aSeqEntry(),
  },
  export: {
    kind: 'export',
    atMs: 90,
    wallMs: STARTED_AT_MS + 90,
    screen: '/settings',
    fileName: 'm1-session-2026-03-14.json',
    characters: 12_345,
    itemCount: 42,
  },
};

/** A record with one of every event kind plus one of every uncapped entry. */
function aFullRecord(): TelemetryRecord {
  let record = emptyRecord();
  for (const kind of EVENT_KINDS) record = appendEvent(record, ONE_OF_EACH[kind]);
  record = withTask(record, aTaskEntry());
  record = withSurvey(record, aSusEntry());
  record = withSurvey(record, aSeqEntry());
  record = withRun(record, aRunEntry());
  return record;
}

/* -------------------------------------------------------------------------- */
/* The round trip                                                             */
/* -------------------------------------------------------------------------- */

describe('serializeRecord → parseRecord', () => {
  test('loses nothing, with one event of every kind in the record', () => {
    const record = aFullRecord();
    const parsed = parseRecord(serializeRecord(record));

    assert.ok(parsed.ok, parsed.ok ? '' : `refused: ${parsed.reason}`);

    // The payload is JSON, so the comparison target is the JSON of the original: a deep-equal
    // against the original object would fail on an explicitly-`undefined` optional field that JSON
    // legitimately dropped.
    assert.deepEqual(parsed.record, JSON.parse(serializeRecord(record)));
    assert.equal(parsed.record.schemaVersion, TELEMETRY_SCHEMA_VERSION);
    assert.equal(parsed.record.sessionId, SESSION_ID);
    assert.equal(parsed.record.startedAtMs, STARTED_AT_MS);
    assert.equal(parsed.record.droppedEvents, 0);
    assert.deepEqual(
      parsed.record.events.map(event => event.kind),
      [...EVENT_KINDS],
      'a kind did not survive the round trip',
    );
    assert.equal(parsed.record.tasks.length, 1);
    assert.equal(parsed.record.surveys.length, 2);
    assert.equal(parsed.record.runs.length, 1);
  });

  test('a tap’s refusal survives, and an accepted tap has no refusal field at all', () => {
    // The plan's `tap{refusal:'none'}` is read as "the field is absent", so milestone 4's task-3
    // predicate is `refusal === undefined`. Asserted both ways here because it is the one place the
    // plan's literal text became a type.
    const refused = parseRecord(
      serializeRecord(appendEvent(emptyRecord(), ONE_OF_EACH.tap)),
    );
    assert.ok(refused.ok);
    assert.equal(refused.record.events[0].kind, 'tap');
    assert.equal(
      (refused.record.events[0] as { refusal?: string }).refusal,
      'insufficient',
    );

    const accepted: TelemetryEvent = {
      kind: 'tap',
      atMs: 21,
      wallMs: STARTED_AT_MS + 21,
      screen: '/shop',
      control: 'pill',
      label: 'Buy',
    };
    const plain = parseRecord(serializeRecord(appendEvent(emptyRecord(), accepted)));
    assert.ok(plain.ok);
    assert.equal((plain.record.events[0] as { refusal?: string }).refusal, undefined);
  });

  test('the two clocks are carried, not computed — the record reads no clock', () => {
    // A duration is `atMs` subtraction and "when in the day" is `wallMs`; the module carries both and
    // reads neither, which is why a test can build a record at all.
    const parsed = parseRecord(serializeRecord(aFullRecord()));
    assert.ok(parsed.ok);
    for (const event of parsed.record.events) {
      assert.equal(typeof event.atMs, 'number');
      assert.equal(typeof event.wallMs, 'number');
      assert.ok(Number.isFinite(event.atMs) && Number.isFinite(event.wallMs));
      assert.equal(typeof event.screen, 'string');
    }
  });

  test('the version is inside the payload, and pinned', () => {
    assert.equal(TELEMETRY_SCHEMA_VERSION, 1);
    const parsed = JSON.parse(serializeRecord(emptyRecord())) as Record<string, unknown>;
    assert.equal(parsed.schemaVersion, TELEMETRY_SCHEMA_VERSION);
  });

  test('unknown extra keys are ignored, so a newer build’s record is not refused by itself', () => {
    const payload = JSON.parse(serializeRecord(aFullRecord())) as Record<string, unknown>;
    payload.futureField = 'ignored';
    const parsed = parseRecord(JSON.stringify(payload));

    assert.ok(parsed.ok, parsed.ok ? '' : `refused: ${parsed.reason}`);
    assert.deepEqual(parsed.record, JSON.parse(serializeRecord(aFullRecord())));
  });
});

/* -------------------------------------------------------------------------- */
/* The vocabulary                                                             */
/* -------------------------------------------------------------------------- */

describe('the tuples', () => {
  test('EVENT_KINDS is duplicate-free and covers every member of the union', () => {
    // Duplicate-free is the runtime half; `ONE_OF_EACH`'s `Record<EventKind, …>` is the compile-time
    // half, so a kind added without a builder fails `typecheck` rather than the round trip.
    assert.equal(new Set(EVENT_KINDS).size, EVENT_KINDS.length, 'EVENT_KINDS repeats a kind');
    assert.deepEqual(Object.keys(ONE_OF_EACH), [...EVENT_KINDS]);
    assert.equal(EVENT_KINDS.length, 10);
  });

  test('TASK_OUTCOMES is duplicate-free and holds the four this phase can write', () => {
    assert.equal(new Set(TASK_OUTCOMES).size, TASK_OUTCOMES.length);
    assert.deepEqual([...TASK_OUTCOMES], ['completed', 'abandoned', 'awaiting-seq', 'answered']);
  });

  test('REFUSAL_KINDS is the app’s own refusals, and holds no “none”', () => {
    // The four failures `economy.ts` can return plus equip's `not-owned` — derived, so a fifth
    // purchase outcome fails here rather than silently missing from the log.
    for (const kind of PURCHASE_OUTCOME_KINDS) {
      if (kind === 'purchased') continue;
      assert.ok(
        (REFUSAL_KINDS as readonly string[]).includes(kind),
        `${kind} is a purchase outcome the log cannot name`,
      );
    }
    assert.ok((REFUSAL_KINDS as readonly string[]).includes('not-owned'));
    assert.ok((REFUSAL_KINDS as readonly string[]).includes('cancelled'));
    // 'none' is not a refusal, and a member of that name would be a lie the export repeats for every
    // successful tap — see the module header.
    assert.ok(!(REFUSAL_KINDS as readonly string[]).includes('none'));
    assert.equal(new Set(REFUSAL_KINDS).size, REFUSAL_KINDS.length);
  });
});

/* -------------------------------------------------------------------------- */
/* The refusals                                                               */
/* -------------------------------------------------------------------------- */

describe('parseRecord’s refusals', () => {
  test('a truncated string is not-json', () => {
    const truncated = serializeRecord(aFullRecord()).slice(0, 40);
    assert.deepEqual(parseRecord(truncated), { ok: false, reason: 'not-json' });
  });

  test('an array, a null, a number and a string are all not-an-object', () => {
    for (const raw of ['[]', 'null', '42', '"a string"', 'true']) {
      assert.deepEqual(parseRecord(raw), { ok: false, reason: 'not-an-object' }, `for ${raw}`);
    }
  });

  test('a version this build does not know is unknown-version — newer or older', () => {
    // No migration: unlike the save, a refused log costs a session rather than a purchase, and a
    // migration path for a document with no legacy build would be dead code that passes its own tests.
    const newer = JSON.parse(serializeRecord(emptyRecord())) as Record<string, unknown>;
    newer.schemaVersion = 99;
    assert.deepEqual(parseRecord(JSON.stringify(newer)), {
      ok: false,
      reason: 'unknown-version',
    });

    const older = JSON.parse(serializeRecord(emptyRecord())) as Record<string, unknown>;
    older.schemaVersion = 0;
    assert.deepEqual(parseRecord(JSON.stringify(older)), {
      ok: false,
      reason: 'unknown-version',
    });
  });

  test('a non-integer version is bad-shape, not a version at all', () => {
    const payload = JSON.parse(serializeRecord(emptyRecord())) as Record<string, unknown>;
    payload.schemaVersion = 1.5;
    assert.deepEqual(parseRecord(JSON.stringify(payload)), { ok: false, reason: 'bad-shape' });
  });

  test('each damaged top-level field is bad-shape', () => {
    const base = JSON.parse(serializeRecord(aFullRecord())) as Record<string, unknown>;

    const damages: readonly ((payload: Record<string, unknown>) => void)[] = [
      payload => delete payload.schemaVersion,
      payload => delete payload.events,
      payload => (payload.events = 'nope'),
      payload => delete payload.tasks,
      payload => (payload.surveys = null),
      payload => (payload.runs = {}),
      payload => (payload.droppedEvents = -1),
      payload => (payload.droppedEvents = 1.5),
      payload => (payload.sessionId = ''),
      payload => (payload.sessionId = 7),
      payload => (payload.startedAtMs = 'soon'),
    ];

    for (const [index, damage] of damages.entries()) {
      const payload = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
      damage(payload);
      assert.deepEqual(
        parseRecord(JSON.stringify(payload)),
        { ok: false, reason: 'bad-shape' },
        `damage ${index} was accepted`,
      );
    }
  });

  test('an event with an unknown kind, or a clock JSON cannot carry, is bad-shape', () => {
    const withEvent = (event: unknown): string => {
      const payload = JSON.parse(serializeRecord(aFullRecord())) as Record<string, unknown>;
      payload.events = [event];
      return JSON.stringify(payload);
    };

    assert.deepEqual(
      parseRecord(withEvent({ kind: 'nope', atMs: 1, wallMs: 1, screen: '/' })),
      { ok: false, reason: 'bad-shape' },
    );
    // `atMs: null` is the shape a `NaN` becomes through JSON — `JSON.stringify(NaN)` is `null` — so a
    // record written from a broken seam refuses rather than arriving with a silent gap in its
    // timeline.
    assert.deepEqual(
      parseRecord(withEvent({ kind: 'tap', atMs: null, wallMs: 1, screen: '/', control: 'a', label: 'b' })),
      { ok: false, reason: 'bad-shape' },
    );
    assert.deepEqual(
      parseRecord(withEvent({ kind: 'tap', atMs: 1, screen: '/', control: 'a', label: 'b' })),
      { ok: false, reason: 'bad-shape' },
    );
    // A damaged *leaf* is not refused: the trust boundary is the app's own file, and a validator that
    // checked every field would be a second implementation of types this module does not own.
    assert.ok(parseRecord(withEvent({ kind: 'tap', atMs: 1, wallMs: 2, screen: '/' })).ok);
  });

  test('nothing throws, whatever the payload is', () => {
    // `parseRecord` is on the launch path: a corrupt log must not red-box the app a tester is opening.
    const hostile = [
      '',
      '{',
      'null',
      'true',
      '42',
      '"a string"',
      '{"schemaVersion": null}',
      '{"schemaVersion": 1}',
      '{}',
      '[]',
      '\u0000',
      '{"schemaVersion":1,"sessionId":"s","startedAtMs":0,"events":[[]],"tasks":[],"surveys":[],"runs":[],"droppedEvents":0}',
      '{"schemaVersion":1,"sessionId":"s","startedAtMs":0,"events":[{"kind":"tap"}],"tasks":[],"surveys":[],"runs":[],"droppedEvents":0}',
    ];
    for (const raw of hostile) {
      assert.doesNotThrow(() => parseRecord(raw), `parseRecord threw on ${JSON.stringify(raw)}`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* The ring buffer                                                            */
/* -------------------------------------------------------------------------- */

describe('the cap', () => {
  test('drops oldest-first, keeps the newest, and counts the loss exactly', () => {
    let record = emptyRecord();
    for (let index = 0; index < 5; index += 1) record = appendEvent(record, aJudgement(index), 3);

    assert.equal(record.events.length, 3);
    assert.equal(record.droppedEvents, 2);
    assert.deepEqual(
      record.events.map(event => (event as { noteIndex: number }).noteIndex),
      [2, 3, 4],
      'the survivors are not the three newest, in order',
    );
    // The newest event is what a reader looks for first: the run that just finished.
    assert.equal(
      (record.events[record.events.length - 1] as { noteIndex: number }).noteIndex,
      4,
    );
  });

  test('droppedEvents accumulates across overflows and is never negative', () => {
    let record = emptyRecord();
    for (let index = 0; index < 10; index += 1) record = appendEvent(record, aJudgement(index), 3);

    assert.equal(record.events.length, 3);
    assert.equal(record.droppedEvents, 7);
    assert.ok(record.droppedEvents >= 0);

    // And a record within capacity never decrements it.
    const within = capEvents(record, 10);
    assert.equal(within.droppedEvents, 7);
  });

  test('capacity 0 stores nothing and counts every append as dropped', () => {
    let record = emptyRecord();
    for (let index = 0; index < 4; index += 1) record = appendEvent(record, aJudgement(index), 0);

    assert.equal(record.events.length, 0);
    assert.equal(record.droppedEvents, 4);
  });

  test('a non-finite capacity does not silently keep everything', () => {
    // `Math.max(0, Math.floor(NaN))` is `NaN` and `events.length <= NaN` is false, so an unnormalised
    // capacity would make `slice(overflow)` keep everything while claiming to cap. The fallback is
    // `EVENT_CAPACITY` — a mistyped option must not discard a session.
    let record = emptyRecord();
    for (let index = 0; index < 5; index += 1) record = appendEvent(record, aJudgement(index), NaN);

    assert.equal(record.events.length, 5, 'a NaN capacity discarded events');
    assert.equal(capEvents(record, NaN), record, 'a NaN capacity was not normalised to the default');

    // And the default is the exported one, so the number in the schema document is the number in use.
    assert.equal(EVENT_CAPACITY, 5000);
    let full = emptyRecord();
    for (let index = 0; index < EVENT_CAPACITY + 3; index += 1) {
      full = appendEvent(full, aJudgement(index), NaN);
    }
    assert.equal(full.events.length, EVENT_CAPACITY);
    assert.equal(full.droppedEvents, 3);
  });

  test('capEvents is identity within the cap, so re-capping is free', () => {
    const record = appendEvent(emptyRecord(), aJudgement(0));
    assert.equal(capEvents(record, 3), record, 'a re-cap inside the capacity built a new record');
    assert.equal(capEvents(record), record);
    assert.equal(capEvents(record, 1), record);
  });

  test('appendEvent is identity for a re-delivered newest event', () => {
    // React 19 double-invokes development effects, and milestone 4's "the same event delivered twice
    // completes once" needs the second delivery to cost nothing — reaching the write count through
    // `logSession`, which writes only what is pending.
    const event = aJudgement(0);
    const once = appendEvent(emptyRecord(), event);

    const twice = appendEvent(once, event);
    assert.equal(twice, once, 'a re-delivered event built a new record');
    assert.equal(twice.events.length, 1);
    assert.equal(twice.droppedEvents, 0);

    // A *different* event with equal fields is a new event, not a re-delivery: identity is what the
    // seam delivers, not what a value comparison finds.
    const equal = appendEvent(once, { ...event } as TelemetryEvent);
    assert.notEqual(equal, once);
    assert.equal(equal.events.length, 2);
  });

  test('a re-delivered event at capacity does not drop anything', () => {
    let record = emptyRecord();
    for (let index = 0; index < 3; index += 1) record = appendEvent(record, aJudgement(index), 3);
    const newest = record.events[record.events.length - 1];

    const again = appendEvent(record, newest, 3);
    assert.equal(again, record);
    assert.equal(again.droppedEvents, 0, 'a re-delivery dropped an event it never added');
  });
});

/* -------------------------------------------------------------------------- */
/* The deliverable arrays                                                     */
/* -------------------------------------------------------------------------- */

describe('tasks, surveys and runs are never capped', () => {
  test('5 001 events leave the three arrays by identity and count one drop', () => {
    const base = withRun(
      withSurvey(withTask(emptyRecord(), aTaskEntry()), aSusEntry()),
      aRunEntry(),
    );

    let record = base;
    for (let index = 0; index < EVENT_CAPACITY + 1; index += 1) {
      record = appendEvent(record, aJudgement(index));
    }

    assert.equal(record.events.length, EVENT_CAPACITY);
    assert.equal(record.droppedEvents, 1);
    // Identity, not merely equality: the cap must not rebuild what it does not touch, or every
    // append would invalidate a screen holding the surveys.
    assert.equal(record.tasks, base.tasks, 'the cap rebuilt the tasks');
    assert.equal(record.surveys, base.surveys, 'the cap rebuilt the surveys');
    assert.equal(record.runs, base.runs, 'the cap rebuilt the runs');
    assert.deepEqual(record.tasks, [aTaskEntry()]);
    assert.deepEqual(record.surveys, [aSusEntry()]);
    assert.deepEqual(record.runs, [aRunEntry()]);
  });

  test('withTask replaces an entry by taskId rather than appending a second', () => {
    // Decision 7: the timing is written at completion with `outcome: 'awaiting-seq'` and updated to
    // `'answered'` when the SEQ lands. An append-only array could not express that.
    const awaiting = aTaskEntry({ outcome: 'awaiting-seq', completedAtMs: 61_500 });
    const answered = aTaskEntry({ outcome: 'answered', completedAtMs: 61_500 });

    let record = withTask(emptyRecord(), awaiting);
    assert.equal(record.tasks.length, 1);

    record = withTask(record, answered);
    assert.equal(record.tasks.length, 1, 'the completion appended a second entry for one task');
    assert.deepEqual(record.tasks[0], answered);

    // A different task is a second entry, in arrival order.
    record = withTask(record, aTaskEntry({ taskId: 'find-score' }));
    assert.deepEqual(
      record.tasks.map(task => task.taskId),
      ['note-speed', 'find-score'],
    );

    // And replacement keeps the position rather than moving the updated task to the end.
    record = withTask(record, aTaskEntry({ taskId: 'note-speed', outcome: 'abandoned' }));
    assert.deepEqual(
      record.tasks.map(task => task.taskId),
      ['note-speed', 'find-score'],
    );
    assert.equal(record.tasks[0].outcome, 'abandoned');
  });

  test('withSurvey and withRun append, and neither touches the other arrays', () => {
    const base = emptyRecord();
    const withSus = withSurvey(base, aSusEntry());
    const withSeq = withSurvey(withSus, aSeqEntry());
    const withOneRun = withRun(withSeq, aRunEntry());

    assert.equal(base.surveys.length, 0);
    assert.deepEqual(withSeq.surveys, [aSusEntry(), aSeqEntry()]);
    assert.equal(withOneRun.runs.length, 1);
    assert.equal(withOneRun.events, base.events, 'a survey touched the event buffer');
    assert.equal(withOneRun.surveys, withSeq.surveys, 'a run rebuilt the surveys');
  });
});

/* -------------------------------------------------------------------------- */
/* The screen key                                                             */
/* -------------------------------------------------------------------------- */

describe('screenOf', () => {
  test('strips a query and a hash, collapses a trailing slash, and keeps a plain path', () => {
    assert.equal(screenOf('/settings'), '/settings');
    assert.equal(screenOf('/settings/'), '/settings');
    assert.equal(screenOf('/game?song=overclock&difficulty=expert'), '/game');
    assert.equal(screenOf('/shop-item?item=pastel#top'), '/shop-item');
    assert.equal(screenOf('/'), '/');
    assert.equal(screenOf(''), '/', 'the empty path is the root, not an empty key');
    assert.equal(screenOf('/home/'), '/home');
    assert.equal(screenOf('/home//'), '/home/', 'only one trailing slash is collapsed');
  });

  test('a query cannot split one screen into four buckets', () => {
    // The reason the field exists: a researcher grouping by `screen` must see one `/game`, not four.
    const screens = new Set(
      ['neon-skyline', 'bloom-theory', 'overclock', 'pixel-heart'].map(songId =>
        screenOf(`/game?song=${songId}`),
      ),
    );
    assert.deepEqual([...screens], ['/game']);
  });

  test('a modal is its own screen, and is not filtered out', () => {
    // Decision 7 and the phase plan's risk 3: the SEQ over Settings is two views, and the entry is
    // what proves the instrument appeared.
    assert.equal(screenOf('/seq'), '/seq');
    assert.notEqual(screenOf('/seq'), screenOf('/settings'));
    assert.equal(screenOf('/pause'), '/pause');
    assert.equal(screenOf('/shop-item?item=primary'), '/shop-item');
  });
});

/* -------------------------------------------------------------------------- */
/* The payload size — measured, because the schema document must quote a number */
/* -------------------------------------------------------------------------- */

describe('the serialised size at the cap', () => {
  test('5 000 judgement events stay under a named ceiling', () => {
    // The phase plan's risk 8 says "a few hundred kilobytes"; the arithmetic says closer to one
    // megabyte, because a judgement event carries two clocks, a screen, a song, a difficulty, a note
    // index, a tier and a signed timing. This is the measurement the schema document in milestone 8
    // has to quote, and the number that says whether one `AsyncStorage` entry can hold the log.
    let record = emptyRecord();
    for (let index = 0; index < EVENT_CAPACITY; index += 1) {
      record = appendEvent(record, aJudgement(index % 207));
    }
    const bytes = serializeRecord(record).length;

    assert.equal(record.events.length, EVENT_CAPACITY);
    // 852 KB measured on 2026-03-14's judgement shape. iOS's AsyncStorage is file-backed with no 2 MB
    // per-entry window, which is what makes the single-entry arrangement legal; raising
    // `EVENT_CAPACITY` past this needs the record split across keys, which is a different design
    // rather than a bigger number.
    assert.ok(
      bytes < 1_500_000,
      `a full record serialises to ${bytes} bytes — the cap and the entry's size need re-deciding`,
    );
    assert.ok(bytes > 500_000, `a full record is only ${bytes} bytes — is the cap being applied?`);
  });
});
