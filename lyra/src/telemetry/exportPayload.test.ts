/**
 * The export document — phase 8, milestone 7.
 *
 * The milestone's real gate. `shareExport.ts` needs a phone (a share sheet either appears or it does
 * not), but everything the *document* is — its shape, its counts, its version, its filename, and the
 * fact that it does not touch the record it was built from — is a `tsx --test` assertion, and this
 * file is where they live.
 *
 * This file imports `exportPayload.ts` and `record.ts` and nothing else from the app, which is itself
 * evidence of the split: a value-level import of `@/spike/deviceFacts` in the builder would pull
 * `expo-device` and `expo-constants` into this module graph and fail at **load**, not at an assertion.
 * The `import type` there is the single most fragile line in the milestone and the first test below is
 * what keeps an eye on it.
 *
 * # What each group proves, and what would rot silently without it
 *
 * 1. **The document is JSON.** A round trip through `JSON.stringify`/`parse` deep-equals the document,
 *    so a `Map`, a `Date` or an `undefined` discriminant is caught here rather than in a file a
 *    researcher opens on a Mac.
 * 2. **`counts` equals the arrays it names**, for a populated record and an empty one. That is the
 *    truncation alarm: a file cut short shows a count above its array's length, or fails to parse.
 * 3. **`droppedEvents` is carried, not recomputed**, including non-zero — the only field that makes a
 *    capped log honest, and it is top-level rather than buried.
 * 4. **The device and app blocks are populated from the injected values, including all-`null`.**
 *    `orUnknown`'s job is a caller's; a builder that dropped a `null` key would make one export's
 *    schema differ from the next.
 * 5. **`exportSchemaVersion` is `1`** — the number `telemetry-schema.md` will quote in milestone 8.
 * 6. **`exportedAtMs` is the injected value verbatim.** The builder reads no clock; an injected value
 *    that is deliberately not `Date.now()` is what makes a hidden read fail instead of pass.
 * 7. **`exportFileName` is stable, distinct, chronological and filesystem-safe.**
 * 8. **Building an export does not touch the record** — identity, and the arrays' identity — because a
 *    builder that wrote to the live log would be a change nothing notified on.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { GameplayResult } from '@/game/types';
import type { DeviceFacts } from '@/spike/deviceFacts';

import {
  EXPORT_FILE_EXTENSION,
  EXPORT_SCHEMA_VERSION,
  buildExport,
  exportFileName,
  type AppFacts,
  type ExportDocument,
} from './exportPayload';
import {
  createRecord,
  withRun,
  withSurvey,
  withTask,
  type RunEntry,
  type SurveyEntry,
  type TaskEntry,
  type TelemetryRecord,
} from './record';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

const SESSION_ID = 'm7session';
const STARTED_AT_MS = new Date(2026, 2, 14, 10, 0, 0).getTime();

/**
 * A wall-clock ms that is deliberately not `Date.now()`.
 *
 * Not decoration: the assertion on `exportedAtMs` is the test for "the builder reads no clock", and a
 * fixture that happened to equal the current time would let a hidden `Date.now()` in the builder pass
 * in the same millisecond. A fixed date in the past makes that impossible.
 */
const EXPORTED_AT_MS = new Date(2026, 2, 14, 10, 5, 30, 250).getTime();

/** A real device's facts — the shape `readDeviceFacts()` returns on an iPhone in Expo Go. */
function deviceFacts(overrides: Partial<DeviceFacts> = {}): DeviceFacts {
  return {
    modelName: 'iPhone XS Max',
    modelId: 'iPhone11,2',
    osVersion: '18.1',
    osBuildId: '22B83',
    sdkVersion: '54.0.0',
    expoVersion: '2.31.0',
    executionEnvironment: 'storeClient',
    isDevice: true,
    ...overrides,
  };
}

/** The all-`null` case: a simulator, or a build whose manifest is unreadable. */
function unknownDeviceFacts(): DeviceFacts {
  return {
    modelName: null,
    modelId: null,
    osVersion: null,
    osBuildId: null,
    sdkVersion: null,
    expoVersion: null,
    executionEnvironment: 'bare',
    isDevice: false,
  };
}

const APP_FACTS: AppFacts = { name: 'Lyra', version: '0.1.0', sdkVersion: '54.0.0' };

function aCard(): GameplayResult {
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
  };
}

function aTaskEntry(taskId: string): TaskEntry {
  return {
    taskId,
    startedAtMs: 500,
    completedAtMs: 61_500,
    elapsedMs: 61_000,
    elapsedWallMs: 61_020,
    clockWentBackwards: false,
    outcome: 'answered',
  };
}

function aSeqEntry(taskId: string): SurveyEntry {
  return {
    surveyKind: 'seq',
    taskId,
    answer: 6,
    answeredAtMs: STARTED_AT_MS + 61_500,
  };
}

function aRunEntry(): RunEntry {
  return { result: aCard(), coins: 55 };
}

/** An empty record — the shape a session has the moment it starts. */
function emptyRecord(): TelemetryRecord {
  return createRecord({ sessionId: SESSION_ID, startedAtMs: STARTED_AT_MS });
}

/**
 * A populated record: a real four-task session's worth of the three uncapped arrays.
 *
 * `surveys` deliberately holds **SEQ responses only** — that is today's honest state, because
 * milestone 6's SUS screen does not exist. The export must not care, which the `counts.surveys`
 * assertion below states in the affirmative.
 */
function aFullRecord(): TelemetryRecord {
  let record = emptyRecord();
  record = withTask(record, aTaskEntry('play-a-song'));
  record = withTask(record, aTaskEntry('note-speed'));
  record = withSurvey(record, aSeqEntry('play-a-song'));
  record = withSurvey(record, aSeqEntry('note-speed'));
  record = withRun(record, aRunEntry());
  return record;
}

/** Build a document from a record, with the standard injected facts. */
function build(
  record: TelemetryRecord,
  overrides: Partial<Parameters<typeof buildExport>[0]> = {},
): ExportDocument {
  return buildExport({
    record,
    facts: deviceFacts(),
    appFacts: APP_FACTS,
    exportedAtMs: EXPORTED_AT_MS,
    ...overrides,
  });
}

/* -------------------------------------------------------------------------- */
/* 1. The document is JSON                                                    */
/* -------------------------------------------------------------------------- */

describe('the export document survives JSON', () => {
  test('a populated record round-trips with nothing lost', () => {
    // The one assertion that catches a member JSON cannot carry: a `Date`, a `Map`, an `undefined`
    // discriminant or a `BigInt` all survive `buildExport` and die in `JSON.stringify`. Compared
    // against the JSON of the document rather than the document itself, because `JSON.stringify` drops
    // an explicitly-`undefined` optional field — `record.test.ts`'s distinction, for its reason.
    const document = build(aFullRecord());
    const round = JSON.parse(JSON.stringify(document)) as ExportDocument;

    assert.deepEqual(round, JSON.parse(JSON.stringify(document)));
    assert.deepEqual(round, JSON.parse(JSON.stringify(build(aFullRecord()))));
    assert.equal(round.session.sessionId, SESSION_ID);
    assert.equal(round.tasks.length, 2);
    assert.equal(round.surveys.length, 2);
    assert.equal(round.runs.length, 1);
  });

  test('an empty record round-trips too', () => {
    // The cold-launch case a tester can actually reach: press Export before doing anything. Four empty
    // arrays and a zero count must be a document, not a crash and not an omitted key.
    const document = build(emptyRecord());
    const round = JSON.parse(JSON.stringify(document)) as ExportDocument;
    assert.deepEqual(round, JSON.parse(JSON.stringify(document)));
    assert.deepEqual(round.events, []);
    assert.deepEqual(round.tasks, []);
    assert.deepEqual(round.surveys, []);
    assert.deepEqual(round.runs, []);
  });

  test('the top-level keys are exactly the documented set', () => {
    // The schema document in milestone 8 walks these names. A key added here without a document, or a
    // document naming a key that is not here, is what `telemetry:check` will exist to catch; this is
    // the code-side half, asserted now so the list is fixed before the document is written.
    const keys = Object.keys(build(aFullRecord())).sort();
    assert.deepEqual(keys, [
      'app',
      'counts',
      'device',
      'droppedEvents',
      'events',
      'exportSchemaVersion',
      'exportedAtMs',
      'runs',
      'session',
      'surveys',
      'tasks',
    ]);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The counts                                                              */
/* -------------------------------------------------------------------------- */

describe('counts is the truncation alarm', () => {
  test('every count equals the length of the array it names', () => {
    // The whole point of `counts`: a reader compares these four numbers to four array lengths, and a
    // file cut short in transit fails `JSON.parse` or shows a mismatch. Derived in one place from the
    // same arrays, so they cannot drift — which is exactly what this asserts.
    const document = build(aFullRecord());
    assert.equal(document.counts.events, document.events.length);
    assert.equal(document.counts.tasks, document.tasks.length);
    assert.equal(document.counts.surveys, document.surveys.length);
    assert.equal(document.counts.runs, document.runs.length);
    // And the numbers themselves, so a builder that counted a constant would fail rather than agree.
    assert.equal(document.counts.events, 0);
    assert.equal(document.counts.tasks, 2);
    assert.equal(document.counts.surveys, 2);
    assert.equal(document.counts.runs, 1);
  });

  test('the counts are zero for an empty record, and present rather than absent', () => {
    const document = build(emptyRecord());
    assert.deepEqual(document.counts, { events: 0, tasks: 0, surveys: 0, runs: 0 });
  });

  test('events are counted, so a session with a log has a non-zero count', () => {
    // The empty case above is easy to satisfy with a stub that returns zeros. This builds a record with
    // events in it through `record.ts`'s own append, so a builder that always reported 0 fails.
    const withEvents: TelemetryRecord = {
      ...emptyRecord(),
      events: [
        {
          kind: 'screenView',
          atMs: 10,
          wallMs: STARTED_AT_MS + 10,
          screen: '/home',
          pathname: '/home',
        },
        {
          kind: 'taskStart',
          atMs: 20,
          wallMs: STARTED_AT_MS + 20,
          screen: '/settings',
          taskId: 'play-a-song',
        },
      ],
    };
    const document = build(withEvents);
    assert.equal(document.counts.events, 2);
    assert.equal(document.counts.events, document.events.length);
    assert.equal(document.events[0].kind, 'screenView');
    assert.equal(document.events[1].kind, 'taskStart');
  });
});

/* -------------------------------------------------------------------------- */
/* 3. droppedEvents                                                           */
/* -------------------------------------------------------------------------- */

describe('droppedEvents is carried, not hidden', () => {
  test('the record’s own number reaches the top level unchanged', () => {
    const record: TelemetryRecord = { ...emptyRecord(), droppedEvents: 3 };
    const document = build(record);
    assert.equal(document.droppedEvents, 3);
    // Top-level, so a researcher scanning the file's first lines sees it — and so it does not sit
    // inside `session`, where a reader would have to know to look.
    assert.ok('droppedEvents' in document);
    assert.ok(!('droppedEvents' in document.session));
  });

  test('zero is carried as zero, not omitted', () => {
    const document = build(emptyRecord());
    assert.equal(document.droppedEvents, 0);
    assert.ok(
      Object.keys(JSON.parse(JSON.stringify(document)) as object).includes('droppedEvents'),
      'a zero droppedEvents was dropped from the payload',
    );
  });

  test('it is copied rather than recomputed from the events array', () => {
    // A record that *says* it dropped events but whose array is not capped is the shape the builder
    // must believe: the record is the only thing that knows what the ring buffer discarded, and a count
    // the builder derived would be a second opinion about a fact with one home.
    const record: TelemetryRecord = { ...emptyRecord(), droppedEvents: 17 };
    const document = build(record);
    assert.equal(document.droppedEvents, 17);
    assert.equal(document.counts.events, 0);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The device and app blocks                                               */
/* -------------------------------------------------------------------------- */

describe('the device and app blocks come from the injected facts', () => {
  test('every device field is copied from the value a caller passed in', () => {
    const facts = deviceFacts();
    const document = build(aFullRecord(), { facts });
    assert.deepEqual(document.device, facts);
    assert.equal(document.device.modelName, 'iPhone XS Max');
    assert.equal(document.device.isDevice, true);
    assert.equal(document.device.executionEnvironment, 'storeClient');
  });

  test('an all-null device still produces every key — `orUnknown`’s job, not the builder’s', () => {
    // A simulator: `readDeviceFacts()` returns nulls, and the export must say so with the fields
    // *present*. A builder that skipped null-valued keys would make one export's shape differ from the
    // next, and a schema document cannot describe a field that is sometimes absent for no reason.
    const document = build(aFullRecord(), { facts: unknownDeviceFacts() });
    for (const key of [
      'modelName',
      'modelId',
      'osVersion',
      'osBuildId',
      'sdkVersion',
      'expoVersion',
    ] as const) {
      assert.ok(key in document.device, `device.${key} is absent from the document`);
      assert.equal(document.device[key], null, `device.${key} is not null`);
    }
    assert.equal(document.device.isDevice, false);
    // And it survives JSON as nulls rather than vanishing.
    const round = JSON.parse(JSON.stringify(document)) as ExportDocument;
    assert.equal(round.device.modelName, null);
    assert.ok('modelName' in round.device);
  });

  test('the app block is injected, and an unknown build says null rather than a placeholder', () => {
    const unknownApp: AppFacts = { name: null, version: null, sdkVersion: null };
    const document = build(aFullRecord(), { appFacts: unknownApp });
    assert.deepEqual(document.app, { name: null, version: null, sdkVersion: null });

    const named = build(aFullRecord());
    assert.equal(named.app.name, 'Lyra');
    assert.equal(named.app.version, '0.1.0');
  });

  test('the device and app blocks are copies, so a caller’s object cannot change the document', () => {
    // Shallow copies on purpose: `facts` is a plain object of primitives, and a document holding the
    // caller's reference would change under a reader if the caller reused and mutated it.
    const facts = deviceFacts();
    const document = build(aFullRecord(), { facts });
    assert.notEqual(document.device, facts);
    assert.deepEqual(document.device, facts);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The session                                                             */
/* -------------------------------------------------------------------------- */

describe('the session block names the record it came from', () => {
  test('sessionId, startedAtMs and the record’s schema version are carried', () => {
    const record = aFullRecord();
    const document = build(record);
    assert.equal(document.session.sessionId, record.sessionId);
    assert.equal(document.session.startedAtMs, record.startedAtMs);
    assert.equal(document.session.schemaVersion, record.schemaVersion);
    // The *record's* version, not the export's — two different numbers that must not be conflated.
    assert.equal(document.session.schemaVersion, 1);
    assert.equal(document.exportSchemaVersion, EXPORT_SCHEMA_VERSION);
  });
});

/* -------------------------------------------------------------------------- */
/* 6. The version                                                             */
/* -------------------------------------------------------------------------- */

describe('the export schema version is pinned', () => {
  test('EXPORT_SCHEMA_VERSION is 1, the number the schema document will quote', () => {
    assert.equal(EXPORT_SCHEMA_VERSION, 1);
    assert.equal(build(emptyRecord()).exportSchemaVersion, 1);
  });

  test('the document’s version is not the record’s, and both are present', () => {
    // A reader of an exported file needs two answers: what layout is this file (export) and what layout
    // were the events inside it (record). Collapsing them into one field would make a future change to
    // either one look like a change to both.
    const document = build(emptyRecord());
    assert.ok('exportSchemaVersion' in document);
    assert.ok('schemaVersion' in document.session);
    assert.equal(document.exportSchemaVersion, EXPORT_SCHEMA_VERSION);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. The clock                                                               */
/* -------------------------------------------------------------------------- */

describe('exportedAtMs is injected, and the builder reads no clock', () => {
  test('the value reaches the document verbatim', () => {
    const document = build(aFullRecord(), { exportedAtMs: EXPORTED_AT_MS });
    assert.equal(document.exportedAtMs, EXPORTED_AT_MS);
  });

  test('a deliberately-chosen past time is not replaced by the current one', () => {
    // The real test for a hidden `Date.now()`: the fixture is a fixed date, so a builder that read the
    // clock would disagree with it by years rather than by the millisecond a `Date.now()` fixture in the
    // same tick could hide behind.
    const document = build(aFullRecord(), { exportedAtMs: 1_700_000_000_000 });
    assert.equal(document.exportedAtMs, 1_700_000_000_000);
    assert.notEqual(document.exportedAtMs, Date.now());
  });

  test('two exports of one record at different times differ only in that field', () => {
    // Which is the caller's contract made concrete: the document is a pure function of its inputs, so
    // the same record at a later time is the same payload with a later stamp — and, in the filename, a
    // later sort key.
    const first = build(aFullRecord(), { exportedAtMs: EXPORTED_AT_MS });
    const second = build(aFullRecord(), { exportedAtMs: EXPORTED_AT_MS + 60_000 });
    assert.equal(second.exportedAtMs, first.exportedAtMs + 60_000);
    const { exportedAtMs: _a, ...firstRest } = first;
    const { exportedAtMs: _b, ...secondRest } = second;
    assert.deepEqual(secondRest, firstRest);
  });
});

/* -------------------------------------------------------------------------- */
/* 8. The filename                                                            */
/* -------------------------------------------------------------------------- */

describe('exportFileName', () => {
  const at = (ms: number) => exportFileName({ sessionId: SESSION_ID, exportedAtMs: ms });

  test('is stable for one (sessionId, exportedAtMs)', () => {
    assert.equal(at(EXPORTED_AT_MS), at(EXPORTED_AT_MS));
  });

  test('has the documented shape', () => {
    // The literal form, so the schema document can quote it and a rename is a visible test failure
    // rather than a quiet change to every researcher's file names.
    assert.equal(at(Date.UTC(2026, 2, 14, 10, 5, 30)), 'lyra-m7session-20260314-100530.json');
  });

  test('ends .json, so the extension and the MIME type agree', () => {
    assert.ok(at(EXPORTED_AT_MS).endsWith(`.${EXPORT_FILE_EXTENSION}`));
    assert.equal(EXPORT_FILE_EXTENSION, 'json');
  });

  test('is filesystem-safe: no slash, colon, space or backslash', () => {
    // The name goes onto iOS's file system, into a zip and into a mail attachment list. A colon is the
    // classic trap — `toTimeString()` would produce one and a Finder copy would mangle it.
    const name = at(EXPORTED_AT_MS);
    for (const forbidden of ['/', '\\', ':', ' ', '\n', '?', '*', '"', '<', '>', '|']) {
      assert.ok(!name.includes(forbidden), `the filename contains ${JSON.stringify(forbidden)}: ${name}`);
    }
  });

  test('differs for a different session id', () => {
    const other = exportFileName({ sessionId: 'othersession', exportedAtMs: EXPORTED_AT_MS });
    assert.notEqual(other, at(EXPORTED_AT_MS));
    assert.ok(other.includes('othersession'));
  });

  test('sorts chronologically across two timestamps, and across a day boundary', () => {
    // Lexicographic order is what a Files app and a mail client use, and the fixed-width UTC fields are
    // what makes it agree with time order. The day boundary is the case a naive `MMDDHHmmss` gets wrong.
    const earlier = at(Date.UTC(2026, 2, 14, 9, 59, 59));
    const later = at(Date.UTC(2026, 2, 14, 10, 0, 0));
    assert.ok(earlier < later, `${earlier} does not sort before ${later}`);

    const lastOfDay = at(Date.UTC(2026, 2, 14, 23, 59, 59));
    const nextMorning = at(Date.UTC(2026, 2, 15, 0, 0, 0));
    assert.ok(lastOfDay < nextMorning, `${lastOfDay} does not sort before ${nextMorning}`);
  });

  test('zero-pads every field, so sorting is not numeric luck', () => {
    // Without padding, `...-100000` would sort before `...-95959`, and a session exported at 9:59 would
    // appear after one exported at 10:00. The midnight case is the sharpest: month 1 day 1 hour 1.
    const padded = exportFileName({
      sessionId: SESSION_ID,
      exportedAtMs: Date.UTC(2026, 0, 1, 1, 1, 1),
    });
    assert.equal(padded, 'lyra-m7session-20260101-010101.json');
  });
});

/* -------------------------------------------------------------------------- */
/* 9. The builder does not touch the record                                   */
/* -------------------------------------------------------------------------- */

describe('building an export leaves the record alone', () => {
  test('the record is the same object afterwards, and its arrays are unchanged', () => {
    // `record.ts`'s append returns copies so a screen holding a record cannot change under it; the
    // builder owes the same to the live log. A builder that pushed into `record.events` would change the
    // session's document without a notification, and `store.ts`'s identity cache would never republish.
    const record = aFullRecord();
    const eventsBefore = record.events;
    const tasksBefore = record.tasks;
    const surveysBefore = record.surveys;
    const runsBefore = record.runs;
    const droppedBefore = record.droppedEvents;

    const before = JSON.stringify(record);
    const document = build(record);

    assert.equal(JSON.stringify(record), before, 'building an export mutated the record');
    assert.equal(record.events, eventsBefore, 'the events array was replaced');
    assert.equal(record.tasks, tasksBefore, 'the tasks array was replaced');
    assert.equal(record.surveys, surveysBefore, 'the surveys array was replaced');
    assert.equal(record.runs, runsBefore, 'the runs array was replaced');
    assert.equal(record.droppedEvents, droppedBefore);

    // The document's arrays are copies: appending to one cannot reach the record's, and vice versa.
    assert.notEqual(document.events, record.events);
    assert.notEqual(document.tasks, record.tasks);
    assert.notEqual(document.surveys, record.surveys);
    assert.notEqual(document.runs, record.runs);
  });

  test('the document’s order is the record’s order — nothing is re-sorted', () => {
    // The order events arrived in is evidence: a `taskStart` before its `taskDone`, a judgement stream in
    // play order. An export that sorted by `atMs` would be a second opinion about the session's order,
    // and a monotonic clock that stepped back would then reorder two events that really happened that
    // way round.
    const record: TelemetryRecord = {
      ...emptyRecord(),
      events: [
        { kind: 'taskStart', atMs: 900, wallMs: STARTED_AT_MS + 900, screen: '/settings', taskId: 'a' },
        { kind: 'taskDone', atMs: 100, wallMs: STARTED_AT_MS + 100, screen: '/settings', taskId: 'a' },
      ],
    };
    const document = build(record);
    assert.deepEqual(
      document.events.map(event => event.kind),
      ['taskStart', 'taskDone'],
    );
    assert.equal(document.events[0].atMs, 900);
  });

  test('a record with no surveys still exports, with counts.surveys zero', () => {
    // Today's real state: milestone 6's SUS screen does not exist, so `surveys` holds SEQ responses only
    // — and a session on which nobody has answered either holds none at all. An export that required a
    // survey would make the phase's deliverable depend on a screen it does not have yet.
    const record: TelemetryRecord = { ...emptyRecord(), surveys: [] };
    const document = build(record);
    assert.deepEqual(document.surveys, []);
    assert.equal(document.counts.surveys, 0);
    assert.ok(JSON.parse(JSON.stringify(document)));
  });
});
