/**
 * The chart format and the resolver — phase 3, milestone 3; repointed at schema v3 in phase 2,
 * milestone 3; given the expander round trip in phase 2, milestone 4.
 *
 * Four suites, deliberately independent:
 *
 * 1. **The validator, on hand-built v3 fixtures.** No chart file is read, so these assertions are
 *    about `parseChart` alone and stay true whatever the committed charts contain.
 * 2. **The committed chart — restored in phase 5.** The Neon Skyline Expert file, parsed against its
 *    own song's timing, plus the same file measured against the song's own event list: what it
 *    contains, and that every instant in it is one the synth wrote.
 * 3. **The resolver.** `song.ts` against the same v3 fixture, so `resolveSong` coverage survives
 *    whatever the committed chart contains.
 * 4. **The expander's round trip.** `tools/charts/authoring.mjs` expands an in-memory v3 schedule,
 *    and the bytes it writes survive `parseChart` and re-serialisation unchanged — the one place both
 *    halves of the format are loaded together.
 *
 * # Why `readFileSync` and not a JSON `import`
 *
 * The `meta.json` read here is the committed file the app plays, not a bundler's JSON module. A JSON
 * `import` would make the test pass through Metro's (or tsx's) resolution and its inference.
 *
 * The same reason shapes the imports below: **nothing here imports `@/assets/registry`**, because
 * its `require()` of an `.m4a` throws in Node. `chart.ts` and `song.ts` take the song's timing as
 * an argument precisely so this file can exist.
 *
 * # What moved in phase 2
 *
 * Schema v3 replaced the `rows` count timeline with `lanes` (the opening lane set), renamed the
 * `slide` note type to `laneChange`, and replaced a slide's `slideDir` with the `toLane` its arc
 * arrives at. So this file authors lane **ids** and states the v3 pair rules: `toLane` on a
 * `laneChange` and nowhere else, `durationMs` on a `hold` and a `laneChange`. The per-note
 * lane-range rule of v2 is gone (D6) and its replacement is stated as an *acceptance* — a note on a
 * lane the header does not list parses, because a closed lane is folded rather than refused.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { DIFFICULTY_IDS, NOTE_TYPES, SONG_IDS, type NoteType, type SongMeta } from '@/assets/types';
import {
  CHART_SCHEMA_VERSION,
  ChartValidationError,
  breakNotesOutsideSection,
  parseChart,
  type ChartTiming,
} from '@/game/chart';
import { LANE_ORDER, PLAYFIELD_CENTRE, hitTargetCentre, laneById } from '@/game/geometry';
import { SONG_LEVELS, formatLevel } from '@/game/handoff';
import { LEAD_IN_MS, chartTimingOf, resolveSong } from '@/game/song';

// The expander that writes the shipped JSON. A `.mjs` tool, imported statically: its CLI guard is
// inert under `import`, and the file has no top-level `await`, so this works however `tsx` compiles
// this module. The `.mjs` carries no type export, so its return shapes are inferred — which is enough
// for the round trip, because every assertion below is about the bytes rather than a type.
import {
  LANE_ORDER as EXPANDER_LANE_ORDER,
  expandSchedule,
  serialiseChart,
} from '../../../tools/charts/authoring.mjs';

/* -------------------------------------------------------------------------- */
/* The committed meta                                                         */
/* -------------------------------------------------------------------------- */

function readJson(relativePath: string): unknown {
  const url = new URL(relativePath, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')) as unknown;
}

/**
 * The song meta the resolver is checked against.
 *
 * `SONGS` cannot be imported here (see the header), so the meta is the committed `meta.json`
 * parsed as `SongMeta`. The cast is the one place this file asserts rather than proves: `SongMeta`'s
 * shape is `tools/`' type for the synth's output, and the fields read below (`song`,
 * `schema.lengthMs`) are the ones `asset-pipeline.md` §8 documents. A wrong shape fails the first
 * assertion that touches it.
 */
const meta = readJson('../../assets/audio/songs/neon-skyline.meta.json') as SongMeta;

/* -------------------------------------------------------------------------- */
/* 1. The validator                                                           */
/* -------------------------------------------------------------------------- */

/**
 * A known-good **v3** chart: one of each note type, strictly increasing, a break inside the
 * section, and every lane open at 0 ms.
 *
 * Every rejection test below is one mutation of this value, so a failure says which rule broke
 * rather than "some chart was bad". Two properties are load-bearing and deliberately kept:
 *
 * - the note **count and times** (1000, 2000, 3000, 4000, 35000), because eleven mutations address
 *   a note by its index — `withNote(4, …)` is the break — and the offset test states the five
 *   shifted times;
 * - the **opening set is all six lanes**, so the resolver's `note.geometry === laneById(note.lane)`
 *   is an identity rather than a fold. A four-corner opening set would silently move the `left` and
 *   `right` notes onto other lanes and turn that assertion into a different one.
 */
function goodChartValue(): Record<string, unknown> {
  return {
    schemaVersion: 3,
    songId: 'neon-skyline',
    difficulty: 'expert',
    level: 15,
    bpm: 168,
    offsetMs: 0,
    lanes: [...LANE_ORDER],
    notes: [
      { timeMs: 1000, lane: 'upperLeft', type: 'tap' },
      { timeMs: 2000, lane: 'lowerRight', type: 'hold', durationMs: 500 },
      { timeMs: 3000, lane: 'lowerLeft', type: 'laneChange', toLane: 'upperLeft', durationMs: 400 },
      { timeMs: 4000, lane: 'upperRight', type: 'flick' },
      { timeMs: 35000, lane: 'upperLeft', type: 'break' },
    ],
  };
}

const FIXTURE_TIMING: ChartTiming = { lengthMs: 60000, breakSection: { startMs: 30000, endMs: 40000 } };

/** The fixture's song, as `resolveSong` needs it: the same meta, at the fixture's length. */
const FIXTURE_META: SongMeta = {
  ...meta,
  song: 'song/neon-skyline',
  schema: { ...meta.schema, lengthMs: FIXTURE_TIMING.lengthMs },
};

/**
 * Assert that `parseChart` throws, with `pattern` matching the message.
 *
 * Matching the message and not only the error class is deliberate: a validator that threw
 * for the wrong reason would still be "rejecting", and every one of these tests exists to
 * pin a specific rule. `noteIndex` is checked separately where the test is about the index.
 */
function expectReject(value: unknown, pattern: RegExp, fixture: ChartTiming = FIXTURE_TIMING): ChartValidationError {
  let thrown: unknown;
  try {
    parseChart(value, fixture);
  } catch (error) {
    thrown = error;
  }
  assert.ok(thrown instanceof ChartValidationError, `expected a ChartValidationError, got ${String(thrown)}`);
  assert.match(thrown.message, pattern);
  return thrown;
}

/** `goodChartValue()` with `mutate` applied to a structured copy of it. */
function mutated(mutate: (chart: Record<string, unknown>) => void): Record<string, unknown> {
  const chart = structuredClone(goodChartValue());
  mutate(chart);
  return chart;
}

/** `goodChartValue()` with its note at `index` replaced field by field. */
function withNote(index: number, patch: (note: Record<string, unknown>) => void): Record<string, unknown> {
  return mutated(chart => {
    const notes = chart.notes as Record<string, unknown>[];
    patch(notes[index]);
  });
}

describe('parseChart accepts a well-formed v3 chart', () => {
  test('returns the header and the notes, unchanged and in file order', () => {
    const chart = parseChart(goodChartValue(), FIXTURE_TIMING);
    assert.equal(chart.schemaVersion, CHART_SCHEMA_VERSION);
    assert.equal(chart.songId, 'neon-skyline');
    assert.equal(chart.difficulty, 'expert');
    assert.equal(chart.level, 15);
    assert.equal(chart.bpm, 168);
    assert.equal(chart.offsetMs, 0);
    assert.equal(chart.levelSuffix, undefined);
    assert.equal(chart.notes.length, 5);
    assert.deepEqual(
      chart.notes.map(note => note.type),
      ['tap', 'hold', 'laneChange', 'flick', 'break'],
    );
    // Every v3 note type is in the vocabulary and represented once.
    assert.deepEqual([...chart.notes.map(note => note.type)].sort(), [...NOTE_TYPES].sort());
    // The `toLane` pair survives the reader intact — the arc is the one note-level field with two
    // lane values.
    assert.equal(chart.notes[2].lane, 'lowerLeft');
    assert.equal(chart.notes[2].toLane, 'upperLeft');
    assert.equal(chart.notes[2].durationMs, 400);
    // `parseChart` does not sort: file order is the contract.
    assert.deepEqual(
      chart.notes.map(note => note.timeMs),
      [1000, 2000, 3000, 4000, 35000],
    );
  });

  test('carries an optional levelSuffix through when the level has one', () => {
    const chart = parseChart(mutated(value => (value.levelSuffix = '+')), FIXTURE_TIMING);
    assert.equal(chart.levelSuffix, '+');
  });

  test('normalises the opening lane set into LANE_ORDER order (D7)', () => {
    // The order an author writes is not constrained, so every later reader must still see one
    // canonical set: the determinism claim ("two players hold byte-identical note arrays") has no
    // order to mean otherwise. Written deliberately scrambled.
    const scrambled = ['right', 'upperLeft', 'lowerRight', 'lowerLeft', 'upperRight', 'left'];
    const chart = parseChart(mutated(value => (value.lanes = scrambled)), FIXTURE_TIMING);
    assert.deepEqual(chart.lanes, [...LANE_ORDER]);
    assert.notDeepEqual(scrambled, [...LANE_ORDER], 'the fixture must not already be in order');
  });
});

describe('parseChart rejects a malformed chart — the six the milestone names', () => {
  test('a non-monotone chart, naming the note that goes backwards', () => {
    const value = withNote(2, note => (note.timeMs = 1500));
    const error = expectReject(value, /note 2 is at 1500 ms, which is not after note 1/);
    assert.equal(error.noteIndex, 2);
  });

  test('a time beyond lengthMs, naming the note and the song length', () => {
    const value = withNote(4, note => (note.timeMs = 60001));
    const error = expectReject(value, /note 4 is at 60001 ms, outside the song's 0–60000 ms/);
    assert.equal(error.noteIndex, 4);
  });

  test('a lane id the layout does not draw, naming the note and the ids there are', () => {
    const value = withNote(0, note => (note.lane = 'centre'));
    const error = expectReject(value, /note 0 has lane "centre"; expected one of "upperLeft", "upperRight"/);
    assert.equal(error.noteIndex, 0);
  });

  test('every one of the six drawn ids is accepted', () => {
    // The direction that would otherwise be silent: a validator carrying a stale four-lane list
    // refuses two lanes the layout draws, and the symptom is a load error on a valid chart rather
    // than anything visible on the field. So every id is asserted *accepted*, not merely that a
    // seventh is refused.
    for (const id of LANE_ORDER) {
      const chart = parseChart(withNote(0, note => (note.lane = id)), FIXTURE_TIMING);
      assert.equal(chart.notes[0].lane, id);
    }
  });

  test('a hold without durationMs', () => {
    const value = withNote(1, note => delete note.durationMs);
    const error = expectReject(value, /note 1 \(a hold\) has a non-finite durationMs/);
    assert.equal(error.noteIndex, 1);
  });

  test('a tap with a durationMs', () => {
    const value = withNote(0, note => (note.durationMs = 500));
    const error = expectReject(value, /note 0 is a tap with a durationMs; only a hold or a laneChange has a duration/);
    assert.equal(error.noteIndex, 0);
  });
});

describe('parseChart rejects the neighbours of those six rules', () => {
  test('two notes at the same instant — strictly increasing, not merely non-decreasing', () => {
    const value = withNote(1, note => (note.timeMs = 1000));
    expectReject(value, /note 1 is at 1000 ms, which is not after note 0's 1000 ms/);
  });

  test('a hold whose end rings past lengthMs', () => {
    const value = withNote(1, note => (note.durationMs = 59000));
    // note 1 is at 2000 ms, so it ends at 61000 ms against a 60000 ms song.
    const error = expectReject(value, /note 1 is a hold ending at 61000 ms, past the song's 60000 ms/);
    assert.equal(error.noteIndex, 1);
  });

  test('a hold that lasts 0 ms', () => {
    const value = withNote(1, note => (note.durationMs = 0));
    expectReject(value, /note 1 is a hold with durationMs 0; a hold lasts longer than 0 ms/);
  });

  test('a durationMs on a flick — the “only on holds and laneChanges” half of the rule', () => {
    const value = withNote(3, note => (note.durationMs = 500));
    expectReject(value, /note 3 is a flick with a durationMs; only a hold or a laneChange has a duration/);
  });

  test('a laneChange without toLane', () => {
    const value = withNote(2, note => delete note.toLane);
    const error = expectReject(value, /note 2 \(a laneChange\) has no toLane/);
    assert.equal(error.noteIndex, 2);
  });

  test('a laneChange without durationMs', () => {
    const value = withNote(2, note => delete note.durationMs);
    expectReject(value, /note 2 \(a laneChange\) has a non-finite durationMs \(undefined\)/);
  });

  test('a toLane on a non-laneChange', () => {
    const value = withNote(3, note => (note.toLane = 'lowerLeft'));
    expectReject(value, /note 3 is a flick with a toLane; only a laneChange moves lanes/);
  });

  test('a laneChange that arcs to its own lane', () => {
    const value = withNote(2, note => (note.toLane = 'lowerLeft'));
    expectReject(
      value,
      /note 2 is a laneChange from "lowerLeft" to "lowerLeft"; an arc moves the note to a different lane/,
    );
  });

  test('a laneChange with a durationMs of 0 — an arc with no length', () => {
    const value = withNote(2, note => (note.durationMs = 0));
    expectReject(value, /note 2 is a laneChange with durationMs 0; a laneChange lasts longer than 0 ms/);
  });

  test('a laneChange whose toLane is not an id the layout draws', () => {
    const value = withNote(2, note => (note.toLane = 'centre'));
    expectReject(value, /note 2 \(a laneChange\) has toLane "centre"; expected one of/);
  });

  test('a note type that is not in NOTE_TYPES', () => {
    const value = withNote(0, note => (note.type = 'trill'));
    expectReject(value, /note 0 has type "trill"; expected one of tap, flick, laneChange, hold, break/);
  });

  test('a note that is missing timeMs entirely', () => {
    const value = withNote(0, note => delete note.timeMs);
    expectReject(value, /note 0 has a non-finite timeMs \(undefined\)/);
  });

  test('an unknown note key — a typo the format must not silently ignore', () => {
    const value = withNote(1, note => {
      note.duration = note.durationMs;
      delete note.durationMs;
    });
    expectReject(value, /note 1 has unknown key\(s\) "duration"/);
  });

  test('an unknown header key', () => {
    const value = mutated(chart => (chart.tempo = 168));
    expectReject(value, /chart header has unknown key\(s\) "tempo"/);
  });

  test('a schemaVersion this validator does not understand', () => {
    // A v2 value is the case that matters: phase 5's re-authoring moved every committed chart to
    // v3, so a v2 file in the tree is a schedule someone forgot to expand — and the message says
    // the format moved rather than calling the file malformed.
    const value = mutated(chart => (chart.schemaVersion = 2));
    expectReject(value, /schemaVersion is 2; this validator reads 3/);
  });

  test('a v1 chart, which has no lane ids and is a different format', () => {
    const value = mutated(chart => (chart.schemaVersion = 1));
    expectReject(value, /schemaVersion is 1; this validator reads 3/);
  });

  test('a songId no song has', () => {
    const value = mutated(chart => (chart.songId = 'midnight-drive'));
    expectReject(value, /songId is "midnight-drive"/);
  });

  test('a difficulty no tier has', () => {
    const value = mutated(chart => (chart.difficulty = 'lunatic'));
    expectReject(value, /difficulty is "lunatic"/);
  });

  test('a level of 0 — a level is a positive number', () => {
    const value = mutated(chart => (chart.level = 0));
    expectReject(value, /level is 0; a level is a positive number/);
  });

  test('a non-positive tempo', () => {
    const value = mutated(chart => (chart.bpm = 0));
    expectReject(value, /bpm is 0; a tempo is positive/);
  });

  test('an empty notes array, which is not playable', () => {
    const value = mutated(chart => (chart.notes = []));
    expectReject(value, /notes is empty; a chart with no notes is not playable/);
  });

  test('a value that is not an object at all', () => {
    expectReject('not a chart', /a chart is an object, not "not a chart"/);
  });

  test('a header failure carries no note index', () => {
    const error = expectReject(mutated(chart => (chart.level = -1)), /level is -1/);
    assert.equal(error.noteIndex, undefined);
  });
});

describe('the opening lane set — v3’s replacement for the row timeline', () => {
  test('a missing lanes key is a typo, not a chart that opens every lane', () => {
    const value = mutated(chart => delete chart.lanes);
    const error = expectReject(
      value,
      /lanes is not an array \(undefined\); a chart must state the lanes it opens with/,
    );
    // The failure is about the header, so a caller can tell it from a note-level failure.
    assert.equal(error.noteIndex, undefined);
  });

  test('lanes that is not an array', () => {
    const value = mutated(chart => (chart.lanes = 'all'));
    expectReject(value, /lanes is not an array \("all"\)/);
  });

  test('an empty lane set', () => {
    const value = mutated(chart => (chart.lanes = []));
    expectReject(value, /lanes has 0 entries; a lane set is 2–6 lanes, one per entry/);
  });

  test('a one-entry lane set', () => {
    const value = mutated(chart => (chart.lanes = ['upperLeft']));
    expectReject(value, /lanes has 1 entry; a lane set is 2–6 lanes, one per entry/);
  });

  test('a seventh entry is always a repeat, and is named as one', () => {
    // A seventh entry cannot reach the size rule: `LANE_ORDER` holds six ids and the duplicate
    // check runs on the raw array *before* the size check, so a seventh id is necessarily one of
    // the six already named. This test pins the message the reader actually produces rather than a
    // size refusal that is unreachable — and it is why a `lanes` of seven entries is a duplicate,
    // not a "too many" error.
    assert.equal(LANE_ORDER.length, 6);
    const value = mutated(chart => (chart.lanes = [...LANE_ORDER, 'upperLeft']));
    expectReject(
      value,
      /lanes\[6\] repeats lane "upperLeft", which lanes\[0\] already names — a lane set lists each lane once/,
    );
  });

  test('a lane set with no lane on one side', () => {
    const value = mutated(chart => (chart.lanes = ['upperLeft', 'lowerLeft', 'left']));
    expectReject(
      value,
      /lanes has no lane on the right side; a chart opens with at least 1 lane on each side/,
    );
  });

  test('a repeated id', () => {
    const value = mutated(chart => (chart.lanes = ['upperLeft', 'upperLeft', 'upperRight']));
    expectReject(
      value,
      /lanes\[1\] repeats lane "upperLeft", which lanes\[0\] already names — a lane set lists each lane once/,
    );
  });

  test('an id the layout does not draw', () => {
    const value = mutated(chart => (chart.lanes = ['upperLeft', 'upperRight', 'centre']));
    expectReject(value, /lanes\[2\] has lane "centre"; expected one of "upperLeft", "upperRight"/);
  });

  test('a note on a lane the header does not list parses — the fold is the behaviour (D6)', () => {
    // The one place v3's deliberate loosening is visible. v2 refused a note whose lane was not live
    // at its own instant; v3 names lanes, and a lane a lane change closed is folded onto the
    // nearest open lane on its side (`lanes.ts#foldLane`) rather than refused, because the fold is
    // what a player who missed the change actually gets. Without this test the regression — a
    // validator that silently went back to refusing — would be a load error on a legal chart and
    // nothing else would notice.
    const fourCorners = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];
    const value = mutated(chart => {
      chart.lanes = fourCorners;
      (chart.notes as Record<string, unknown>[])[0].lane = 'left';
    });
    const chart = parseChart(value, FIXTURE_TIMING);
    assert.equal(chart.notes[0].lane, 'left', 'the authored lane is kept, not rewritten');
    assert.deepEqual(chart.lanes, fourCorners);
  });
});

describe('the documented wart: lane is required on a break and ignored by it', () => {
  test('a break on a lane the header does not list is accepted', () => {
    // Phase 4's validator table has one row per field, so `lane` stays required for every note. A
    // break is drawn at PLAYFIELD_CENTRE and never travels a lane, so its lane carries no meaning —
    // and inventing a membership constraint for a value nobody reads would be the format pretending
    // to more than it knows. `right` is a real id the header's four-corner set does not list, so it
    // can only be accepted by the break exemption. (In v3 a *non*-break note on an unlisted lane is
    // also legal, per D6; what stays special about break is that the value is ignored entirely.)
    const value = mutated(chart => {
      chart.lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];
      (chart.notes as Record<string, unknown>[])[4].lane = 'right';
    });
    const chart = parseChart(value, FIXTURE_TIMING);
    assert.equal(chart.notes[4].lane, 'right');
    assert.equal(chart.notes[4].type, 'break');
  });

  test('a break with no lane at all is still rejected — the field is required', () => {
    const value = withNote(4, note => delete note.lane);
    expectReject(value, /note 4 has no lane/);
  });

  test('a non-break note with an id the layout does not draw is rejected, so lane validity is real', () => {
    for (const index of [0, 1, 2, 3]) {
      const value = withNote(index, note => (note.lane = 'centre'));
      expectReject(value, new RegExp(`note ${index} has lane "centre"; expected one of`));
    }
  });
});

describe('break notes outside the break section are permitted but reported', () => {
  test('a break inside the section reports nothing', () => {
    assert.deepEqual(breakNotesOutsideSection(parseChart(goodChartValue(), FIXTURE_TIMING), FIXTURE_TIMING), []);
  });

  test('a break outside the section parses, and its index is reported', () => {
    const value = withNote(4, note => (note.timeMs = 5000));
    const chart = parseChart(value, FIXTURE_TIMING);
    assert.deepEqual(breakNotesOutsideSection(chart, FIXTURE_TIMING), [4]);
  });

  test('a break ending exactly on either boundary is inside', () => {
    const atStart = parseChart(withNote(4, note => (note.timeMs = 30000)), FIXTURE_TIMING);
    const atEnd = parseChart(withNote(4, note => (note.timeMs = 40000)), FIXTURE_TIMING);
    assert.deepEqual(breakNotesOutsideSection(atStart, FIXTURE_TIMING), []);
    assert.deepEqual(breakNotesOutsideSection(atEnd, FIXTURE_TIMING), []);
  });

  test('a song with no break section reports every break note', () => {
    const timingWithoutBreak: ChartTiming = { lengthMs: 60000, breakSection: null };
    const chart = parseChart(goodChartValue(), timingWithoutBreak);
    assert.deepEqual(breakNotesOutsideSection(chart, timingWithoutBreak), [4]);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The committed chart — phase 5                                           */
/* -------------------------------------------------------------------------- */

/*
 * The two suites that live here, restored in phase 5 once the sixteen schedules were re-authored
 * as v3. They are deliberately **independent**: this one parses the file and states what it
 * contains, the next one checks it against the song's own event list, and neither imports the
 * other's helpers. If a chart edit breaks only one of them, which one says what kind of edit it was.
 */

/**
 * One committed chart, read once: the Neon Skyline Expert file against its own song's timing.
 *
 * The file is read as text and `JSON.parse`d, not imported as a JSON module — the header's reason
 * for `readFileSync` is the same here: this is the file the app plays.
 */
const committedTiming = chartTimingOf(meta);
const committedChart = parseChart(
  readJson('../../charts/neon-skyline/neon-skyline.expert.json'),
  committedTiming,
);

/**
 * What the re-authored Expert chart ships, per type. **Measured from the committed file, then
 * pinned here on purpose.**
 *
 * A count is the one property of an authored chart a test can state more strictly than a rule, and
 * pinning it is what makes the note count stop being a number two files agree about by luck: the
 * schedule, the expanded JSON, `session.test.ts`'s two real-chart runs and this suite all name the
 * same total. If a chart edit changes a count, this constant is the single line the edit has to
 * touch — and the comment states the arithmetic so the next author can check it rather than
 * reverse-engineer it.
 *
 * 160 + 28 + 4 + 4 + 3 = 199.
 *
 * **Verified rather than assumed, at phase 1's close.** The per-hand re-authoring (phase 1,
 * milestones 2–4) moved 399 of the sixteen charts' 2296 notes to new attack instants and 705 of the
 * 1897 that kept theirs to another lane, and **retyped none**: the type census is identical before
 * and after on every one of the sixteen — 2023 `tap` / 122 `flick` / 40 `laneChange` / 63 `hold` /
 * 48 `break` across the set, and this chart's own 160 / 28 / 4 / 4 / 3 = 199 unchanged. So this pin
 * and `session.test.ts`'s `199` are the *successful* outcome of a re-siding strategy rather than a
 * number that moved: the levers were re-lane, re-time and shorten, none of which adds, drops or
 * retypes a note, so no count was forced and no pin needed re-deriving. Measured on the committed
 * JSON at **`9ef8854`, 2026-12-06 (UTC)**, node v24.18.0 / tsx 4.23.15 — `npm run charts:check`
 * reading `neon-skyline expert … 199 notes`, and `npm test` green with this constant untouched.
 *
 * A count that *does* move in future is still a deliberate edit in three places together — here,
 * `session.test.ts`'s pin and the schedule the expander reads — and the comment says which chart
 * forced it and which lever was refused.
 */
const SHIPPED_TYPE_COUNTS: Readonly<Record<NoteType, number>> = {
  tap: 160,
  flick: 28,
  laneChange: 4,
  hold: 4,
  break: 3,
};

describe('the committed Neon Skyline Expert chart', () => {
  test('parses against its own song’s timing', () => {
    // The one assertion the rest of the suite's every line depends on. `chartTimingOf` is the
    // function the app calls, so the length and break window are the song's rather than a
    // fixture's.
    assert.equal(committedChart.schemaVersion, CHART_SCHEMA_VERSION);
    assert.equal(committedTiming.lengthMs, meta.schema.lengthMs);
    assert.notEqual(committedTiming.breakSection, null, 'Neon Skyline has a break section');
    assert.ok(committedChart.notes.length > 0);
  });

  test('its header agrees with the meta it names', () => {
    // `meta.song` is `song/neon-skyline`, so the tail after the slash is the id the chart claims.
    assert.equal(committedChart.songId, meta.song.split('/')[1]);
    assert.equal(committedChart.bpm, meta.schema.bpm);
    assert.equal(committedChart.offsetMs, 0, 'the shipped chart applies no author offset');

    // The medallion, cross-checked against §3.3's table rather than a bare literal: a chart that
    // agreed with a test's copy of the number and not with the design doc would still be wrong.
    assert.equal(formatLevel(committedChart.level, committedChart.levelSuffix), SONG_LEVELS['neon-skyline'].expert);
    assert.equal(committedChart.level, 15);
    assert.equal(committedChart.levelSuffix, undefined);

    // The opening set is the four corners, in `LANE_ORDER`'s own order — §7's "the opening set is
    // the four corner lanes on every tier", and `parseChart`'s D7 normalisation makes the order a
    // property of the reader rather than of the file.
    assert.deepEqual(committedChart.lanes, ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight']);
    assert.deepEqual(committedChart.lanes, LANE_ORDER.filter(lane => committedChart.lanes.includes(lane)));
  });

  test('its notes are strictly monotone integers inside the song', () => {
    const notes = committedChart.notes;
    assert.ok(notes[0].timeMs >= 0, `the first note is at ${notes[0].timeMs} ms`);

    notes.forEach((note, index) => {
      assert.ok(Number.isInteger(note.timeMs), `note ${index} has a non-integer timeMs (${note.timeMs})`);
      if (note.durationMs !== undefined) {
        assert.ok(
          Number.isInteger(note.durationMs),
          `note ${index} has a non-integer durationMs (${note.durationMs})`,
        );
      }
      const end = note.timeMs + (note.durationMs ?? 0);
      assert.ok(
        end <= committedTiming.lengthMs,
        `note ${index} ends at ${end} ms, past the song's ${committedTiming.lengthMs} ms`,
      );
      if (index > 0) {
        assert.ok(
          note.timeMs > notes[index - 1].timeMs,
          `note ${index} is at ${note.timeMs} ms, not after note ${index - 1}'s ${notes[index - 1].timeMs} ms`,
        );
      }
    });
  });

  test('it exercises all five note types, with the counts it actually ships', () => {
    const counts = {} as Record<NoteType, number>;
    for (const type of NOTE_TYPES) counts[type] = 0;
    for (const note of committedChart.notes) counts[note.type] += 1;

    // Every type is represented, which is what "exercises all five" means — a chart of one type
    // would satisfy the per-type pins below only by having zeros.
    assert.deepEqual(
      Object.keys(counts).sort(),
      [...NOTE_TYPES].sort(),
      'the tally covers exactly the note types the format names',
    );
    for (const type of NOTE_TYPES) {
      assert.ok(counts[type] > 0, `the chart ships no ${type} notes at all`);
    }

    assert.deepEqual(counts, SHIPPED_TYPE_COUNTS);
    const total = Object.values(SHIPPED_TYPE_COUNTS).reduce((sum, count) => sum + count, 0);
    assert.equal(total, 199);
    assert.equal(total, committedChart.notes.length, 'the pin and the file disagree — one of them moved');
  });

  test('every break sits inside the break section', () => {
    assert.deepEqual(breakNotesOutsideSection(committedChart, committedTiming), []);
    // And there is more than the report's silence to check: a chart with no breaks reports nothing
    // too, so the section would be untested if this were the only assertion.
    assert.equal(SHIPPED_TYPE_COUNTS.break, 3);
    const breaks = committedChart.notes.filter(note => note.type === 'break');
    const section = committedTiming.breakSection;
    // `assert.fail` returns `never`, so this is also what narrows `section` for the loop below —
    // `assert.notEqual` would assert the same thing and leave the type nullable.
    if (section === null) assert.fail('Neon Skyline has a break section, so this chart has one');
    for (const note of breaks) {
      assert.ok(
        note.timeMs >= section.startMs && note.timeMs <= section.endMs,
        `a break at ${note.timeMs} ms is outside ${section.startMs}–${section.endMs} ms`,
      );
    }
  });

  test('no two notes on one lane overlap, counting a hold’s end as occupancy', () => {
    /*
     * The validator's rule, mirrored rather than imported (`validate-charts.ts` is a script and this
     * is the reader's test): a lane holds one target at a time, so the next note on a lane must
     * start at or after the previous one's **end** — and a hold's end is `timeMs + durationMs`,
     * which is precisely the case a start-to-start reading would miss.
     *
     * Breaks are excluded because they are drawn at `PLAYFIELD_CENTRE` and never travel a lane, so
     * their `lane` carries no meaning (§2's documented wart). Arcs count on their **head** lane,
     * the lane they are authored on: their `toLane` is where they arrive, and a note landing on the
     * arrival lane at the settle instant is the fold's business, not an overlap.
     */
    const occupancy = new Map<string, { index: number; start: number; end: number }>();
    committedChart.notes.forEach((note, index) => {
      if (note.type === 'break') return;
      const previous = occupancy.get(note.lane);
      if (previous !== undefined) {
        assert.ok(
          note.timeMs >= previous.end,
          `notes ${previous.index} and ${index} overlap on "${note.lane}": ` +
            `${previous.start}–${previous.end} ms, then ${note.timeMs} ms`,
        );
      }
      occupancy.set(note.lane, {
        index,
        start: note.timeMs,
        end: note.timeMs + (note.durationMs ?? 0),
      });
    });

    /*
     * Every one of the six lanes is occupied, which is a stronger statement than the opening set
     * alone: the chart opens the four corners and its four arcs open `left` and `right`, so notes
     * authored on those lanes exist and are checked by the loop above. Asserting the exact set
     * rather than a count says *which* two lanes the mechanic adds — the property §7's "the fifth
     * and sixth lanes become reachable only by an opening arc" is about.
     */
    assert.deepEqual([...occupancy.keys()].sort(), [...LANE_ORDER].sort());
    for (const lane of committedChart.lanes) {
      assert.ok(occupancy.has(lane), `the chart opens "${lane}" but never lands a note on it`);
    }
  });
});

describe('the committed chart is aligned to the song’s own events', () => {
  /**
   * `align.mjs#SAMPLES_PER_MS`, spelled locally.
   *
   * The suite is independent of the graph suite above by design and independent of the tools for the
   * same reason: this is the one arithmetic fact both sides of the build agree on, and importing it
   * would make the test agree with the expander by construction rather than by measurement.
   */
  const SAMPLES_PER_MS = 44.1;

  const events = readJson('../../assets/audio/songs/neon-skyline.events.json') as {
    events: readonly { sample: number }[];
  };

  test('every note time is some event’s round(sample / 44.1)', () => {
    // The grid rule (§6.5): a chart may only name instants the synth wrote, and the expander
    // resolves a bar/beat position to exactly this value. So a note off the set means either the
    // chart was hand-edited past the expander or the two sides round differently — both of which
    // are silent in a chart that merely sounds close.
    const instants = new Set(events.events.map(event => Math.round(event.sample / SAMPLES_PER_MS)));
    assert.ok(instants.size > 0, 'the events file names no instants');

    const offGrid = committedChart.notes.filter(note => !instants.has(note.timeMs));
    assert.deepEqual(
      offGrid.map(note => note.timeMs),
      [],
      `${offGrid.length} note(s) are not on an event instant`,
    );
  });

  test('the ids it claims are the closed asset ids', () => {
    assert.ok(
      (SONG_IDS as readonly string[]).includes(committedChart.songId),
      `songId "${committedChart.songId}" is not one of ${SONG_IDS.join(', ')}`,
    );
    assert.ok(
      (DIFFICULTY_IDS as readonly string[]).includes(committedChart.difficulty),
      `difficulty "${committedChart.difficulty}" is not one of ${DIFFICULTY_IDS.join(', ')}`,
    );
    // And they are the ids of the *file* — the path the app loads is the header's own claim, so a
    // chart moved to the wrong directory would name a song it is not.
    assert.equal(committedChart.songId, 'neon-skyline');
    assert.equal(committedChart.difficulty, 'expert');
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The resolver                                                            */
/* -------------------------------------------------------------------------- */

describe('resolveSong', () => {
  const travelMs = 1455; // The default note speed's travel time (milestone 4's formula).

  test('resolves the fixture chart index for index, in the chart’s own order', () => {
    const chart = parseChart(goodChartValue(), FIXTURE_TIMING);
    const song = resolveSong({ meta: FIXTURE_META, chart, travelMs });

    assert.equal(song.songId, 'neon-skyline');
    assert.equal(song.difficulty, 'expert');
    assert.equal(song.meta, FIXTURE_META);
    assert.equal(song.chart, chart);
    assert.equal(song.travelMs, travelMs);
    assert.equal(song.notes.length, chart.notes.length);
    song.notes.forEach((note, index) => {
      assert.equal(note.index, index);
      assert.equal(note.timeMs, chart.notes[index].timeMs);
      assert.equal(note.lane, chart.notes[index].lane);
      assert.equal(note.type, chart.notes[index].type);
    });
  });

  test('attaches each note’s lane geometry and its corner target', () => {
    const chart = parseChart(goodChartValue(), FIXTURE_TIMING);
    const song = resolveSong({ meta: FIXTURE_META, chart, travelMs });

    // The fixture opens every lane, so this is the identity rather than a fold: `geometry` is the
    // authored lane, looked up by id.
    for (const note of song.notes) {
      if (note.type === 'break') continue;
      assert.deepEqual(note.geometry, laneById(note.lane));
      assert.deepEqual(note.target, hitTargetCentre(laneById(note.lane)));
    }
  });

  test('points a break at the playfield centre rather than down its authored lane', () => {
    const chart = parseChart(goodChartValue(), FIXTURE_TIMING);
    const song = resolveSong({ meta: FIXTURE_META, chart, travelMs });
    const breaks = song.notes.filter(note => note.type === 'break');
    assert.equal(breaks.length, 1);
    for (const note of breaks) {
      // The wart one layer up: the authored lane is kept, and the target ignores it.
      assert.equal(note.lane, 'upperLeft');
      assert.deepEqual(note.target, PLAYFIELD_CENTRE);
      assert.notDeepEqual(note.target, hitTargetCentre(note.geometry));
    }
  });

  test('gives a hold and a laneChange an endTimeMs, and a tap none', () => {
    const chart = parseChart(goodChartValue(), FIXTURE_TIMING);
    const song = resolveSong({ meta: FIXTURE_META, chart, travelMs });

    for (const note of song.notes) {
      const authored = chart.notes[note.index];
      if (note.type === 'hold' || note.type === 'laneChange') {
        assert.equal(note.endTimeMs, note.timeMs + (authored.durationMs as number));
        assert.ok((note.endTimeMs as number) > note.timeMs);
      } else {
        assert.equal(note.endTimeMs, undefined);
      }
    }
  });

  test('resolves a laneChange to endTimeMs = timeMs + durationMs with both endpoint ids intact (D8)', () => {
    // Phase 3 judges a release against `toLane` and phase 4 draws the curve between the two ids, so
    // both endpoints have to reach the note a player is judged against — and the arc's length is
    // the same `durationMs` a hold uses. This is the only test that asserts the pair end to end.
    const chart = parseChart(goodChartValue(), FIXTURE_TIMING);
    const song = resolveSong({ meta: FIXTURE_META, chart, travelMs });

    const arcs = song.notes.filter(note => note.type === 'laneChange');
    assert.equal(arcs.length, 1);
    const [arc] = arcs;
    assert.equal(arc.lane, 'lowerLeft', 'the authored lane is the arc’s head');
    assert.equal(arc.toLane, 'upperLeft', 'the authored arrival lane survives resolution');
    assert.equal(arc.endTimeMs, arc.timeMs + 400);
    assert.equal(arc.endTimeMs, 3400);

    // And no other type grows a `toLane`, so the field really is the laneChange’s.
    for (const note of song.notes) {
      if (note.type !== 'laneChange') assert.equal(note.toLane, undefined, `${note.type} carries a toLane`);
    }
  });

  // The slide’s direction no longer exists: v3 has no `slideDir`, and the angle that describes an
  // arc comes from its two endpoints. Deriving and drawing that curve is phase 4’s, so the old
  // “keeps a slide’s direction” test is retired rather than restated.

  test('applies the chart’s offsetMs to every note time', () => {
    // A hand-built chart with a 250 ms author nudge: the whole chart moves, not just its
    // first note, and the song's own 0-based timeline is what the offset is measured in.
    const chart = parseChart(mutated(value => (value.offsetMs = 250)), FIXTURE_TIMING);
    const song = resolveSong({ meta: FIXTURE_META, chart, travelMs });

    assert.deepEqual(
      song.notes.map(note => note.timeMs),
      [1250, 2250, 3250, 4250, 35250],
    );
    // A hold's end moves with its head, so its duration is unchanged.
    assert.equal(song.notes[1].endTimeMs, 2250 + 500);
    assert.equal(song.notes[1].endTimeMs! - song.notes[1].timeMs, 500);
    // And so does the arc's, for the same reason.
    assert.equal(song.notes[2].endTimeMs! - song.notes[2].timeMs, 400);
  });

  test('leaves travelMs untouched — the formula belongs to milestone 4', () => {
    const chart = parseChart(goodChartValue(), FIXTURE_TIMING);
    for (const candidate of [400, 1455, 4000]) {
      const song = resolveSong({ meta: FIXTURE_META, chart, travelMs: candidate });
      assert.equal(song.travelMs, candidate);
    }
  });

  test('derives the countdown window from the song start to the first note minus the lead-in', () => {
    // The fixture's first note is inside the lead-in, which the next test covers as the clamp, so
    // this one shifts the whole chart out to 5000 ms — keeping it strictly increasing — and states
    // the subtraction where it is visible.
    const value = mutated(chart => {
      (chart.notes as Record<string, unknown>[]).forEach((note, index) => (note.timeMs = 5000 + index * 1000));
    });
    const chart = parseChart(value, FIXTURE_TIMING);
    const song = resolveSong({ meta: FIXTURE_META, chart, travelMs });

    const firstNoteMs = chart.notes[0].timeMs;
    assert.equal(firstNoteMs, 5000);
    assert.equal(song.countdownWindow.startMs, 0);
    assert.equal(song.countdownWindow.endMs, firstNoteMs - LEAD_IN_MS);
    assert.equal(song.countdownWindow.endMs, 3500);
    // The window ends before the first note, never at or after it.
    assert.ok(song.countdownWindow.endMs < firstNoteMs);
  });

  test('clamps the countdown window at zero when the first note is inside the lead-in', () => {
    const chart = parseChart(goodChartValue(), FIXTURE_TIMING); // first note at 1000 ms
    const song = resolveSong({ meta: FIXTURE_META, chart, travelMs });
    assert.equal(song.countdownWindow.endMs, 0);
  });

  test('derives the outro window from the last note’s end to the song’s length', () => {
    const chart = parseChart(goodChartValue(), FIXTURE_TIMING);
    const song = resolveSong({ meta: FIXTURE_META, chart, travelMs });

    const lastEndMs = Math.max(...chart.notes.map(note => note.timeMs + (note.durationMs ?? 0)));
    assert.equal(song.outroWindow.startMs, lastEndMs);
    assert.equal(song.outroWindow.endMs, FIXTURE_META.schema.lengthMs);
    // The fixture's last note is the break at 35000 ms, which carries no duration.
    assert.equal(song.outroWindow.startMs, 35000);
    assert.ok(song.outroWindow.endMs > song.outroWindow.startMs);
  });

  test('takes a hold’s end, not its head, as where the outro begins', () => {
    // A chart whose last note is a hold: the outro must start after the ring, or the
    // resolution card would appear while a note is still being held.
    const value = mutated(chart => {
      chart.notes = [
        { timeMs: 1000, lane: 'upperLeft', type: 'tap' },
        { timeMs: 50000, lane: 'lowerRight', type: 'hold', durationMs: 2000 },
      ];
    });
    const chart = parseChart(value, FIXTURE_TIMING);
    const song = resolveSong({ meta: FIXTURE_META, chart, travelMs });
    assert.equal(song.outroWindow.startMs, 52000);
  });

  test('throws, naming the note, when the offset pushes a note past the song', () => {
    // The break sits at 59000 ms authored — inside the song, so `parseChart` accepts it —
    // and a 3000 ms offset is what moves it out. This is the one path that can take a note
    // past the end after validation, which is why the resolver re-checks.
    const value = mutated(chart => {
      chart.offsetMs = 3000;
      (chart.notes as Record<string, unknown>[])[4].timeMs = 59000;
    });
    const chart = parseChart(value, FIXTURE_TIMING);
    assert.equal(chart.notes[4].timeMs, 59000);

    assert.throws(
      () => resolveSong({ meta: FIXTURE_META, chart, travelMs }),
      /note 4 is at 62000 ms after the chart offset 3000 ms plus the player offset 0 ms, outside the song's 0–60000 ms/,
    );
  });

  test('throws when the offset pushes a hold’s end past the song, naming that note', () => {
    const value = mutated(chart => {
      chart.offsetMs = 2000;
      chart.notes = [
        { timeMs: 1000, lane: 'upperLeft', type: 'tap' },
        { timeMs: 57000, lane: 'lowerRight', type: 'hold', durationMs: 2000 },
      ];
    });
    const chart = parseChart(value, FIXTURE_TIMING); // valid at 57000 + 2000 = 59000 authored
    assert.throws(
      () => resolveSong({ meta: FIXTURE_META, chart, travelMs }),
      // Shifted: the hold is at 59000 and ends at 61000.
      /note 1 is a hold ending at 61000 ms after the chart offset 2000 ms plus the player offset 0 ms, past the song's 60000 ms/,
    );
  });

  test('throws when the chart and the song meta disagree about the song', () => {
    const chart = parseChart(goodChartValue(), FIXTURE_TIMING);
    assert.throws(
      () => resolveSong({ meta: { ...meta, song: 'song/bloom-theory' }, chart, travelMs }),
      /chart is for "neon-skyline" but the song meta is "song\/bloom-theory"/,
    );
  });

  test('throws on a travelMs that is not a positive, finite time', () => {
    const chart = parseChart(goodChartValue(), FIXTURE_TIMING);
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.throws(
        () => resolveSong({ meta: FIXTURE_META, chart, travelMs: bad }),
        /travelMs is .*; a note must be on screen for a positive, finite time/,
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The expander's round trip                                               */
/* -------------------------------------------------------------------------- */

/**
 * `tools/charts/authoring.mjs` → `parseChart` → back to text, byte for byte.
 *
 * This is the one place both halves of the format are loaded together: the expander is the only writer
 * of the shipped JSON and `chart.ts` is its only reader, so a field either side renamed without the
 * other is invisible until this runs. The fixture is built **here** rather than imported from the
 * expander's own `SELF_TEST_META`, deliberately: a shared fixture could drift into agreeing with
 * whatever the expander happened to emit, and the test would then prove nothing.
 *
 * What it does not prove: that a real chart loads. The committed sixteen are still schema v2 until
 * phase 5, and both sides here are in-memory.
 */
describe('the expander’s output round-trips through the reader', () => {
  /**
   * A four-bar, four-beat song at 120 BPM with 22,050 samples per beat — exactly 500 ms a beat, so
   * every position below is a round number and a wrong one is obvious. Two voices per instant, at
   * least one of them an attack, so a tap or hold anywhere in the fixture is legal.
   */
  const EXPAND_META = {
    schema: { bpm: 120, beatsPerBar: 4, totalBars: 4, lengthMs: 8000, samplesPerBeat: 22050 },
  };

  /** `bar`/`beatInBar` → the sample the synth would have written there. */
  const sampleAt = (bar: number, beatInBar: number): number => (bar * 4 + beatInBar) * 22050;

  const EXPAND_EVENTS = (() => {
    const events: { voice: string; sample: number; bar: number; beatInBar: number }[] = [];
    for (let bar = 0; bar < 4; bar += 1) {
      for (let beatInBar = 0; beatInBar < 4; beatInBar += 1) {
        events.push({ voice: 'kick', sample: sampleAt(bar, beatInBar), bar, beatInBar });
        events.push({ voice: 'snare', sample: sampleAt(bar, beatInBar), bar, beatInBar });
      }
    }
    return events;
  })();

  const EXPAND_TIMING: ChartTiming = { lengthMs: EXPAND_META.schema.lengthMs, breakSection: null };

  /**
   * The schedule: one note of each of the five types plus a `laneChange`, strictly increasing.
   *
   * Two properties are load-bearing and stated here rather than left to be re-derived:
   *
   * - **`lanes` is written scrambled**, so D7 is proven end to end: the bytes must come out in
   *   `LANE_ORDER` order even though the schedule did not write them that way.
   * - **the tap at 500 ms names `left`**, which the opening set does not list. D6 makes that a legal
   *   chart — a note on a closed lane is folded at play time, not refused — so the round trip must
   *   carry the authored id through without rewriting it.
   */
  function expandScheduleFixture() {
    return {
      header: { songId: 'neon-skyline', difficulty: 'expert', level: 12 },
      lanes: ['right', 'upperLeft', 'lowerRight', 'upperRight'],
      notes: [
        { bar: 0, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
        { bar: 0, beatInBar: 1, lane: 'left', type: 'tap' },
        { bar: 0, beatInBar: 2, lane: 'lowerLeft', type: 'hold', endBar: 1, endBeat: 0 },
        { bar: 1, beatInBar: 0, lane: 'upperRight', type: 'flick' },
        { bar: 2, beatInBar: 0, lane: 'upperRight', type: 'laneChange', toLane: 'lowerRight', endBar: 2, endBeat: 3 },
        { bar: 3, beatInBar: 0, lane: 'upperLeft', type: 'break' },
      ],
    };
  }

  /** The schedule expanded and serialised — the bytes the shipped JSON would carry. */
  function expandToText(): string {
    const { header, notes } = expandSchedule(expandScheduleFixture(), EXPAND_META, EXPAND_EVENTS);
    return serialiseChart(header, notes);
  }

  test('serialise(parse(serialise(expand(s)))) === serialise(expand(s)), byte for byte', () => {
    const first = expandToText();

    const parsed = parseChart(JSON.parse(first), EXPAND_TIMING);
    const second = serialiseChart(parsed, parsed.notes);

    assert.equal(second, first);
    // Stated separately so a failure says which half moved: the reader accepted the document at all,
    // and the re-serialisation is a fixed point rather than merely equal by luck.
    assert.equal(parsed.notes.length, 6);
    assert.deepEqual(JSON.parse(second), JSON.parse(first));
  });

  test('writes a v3 document — lanes, not rows — in LANE_ORDER order (D7)', () => {
    const text = expandToText();
    const parsed = JSON.parse(text) as Record<string, unknown>;

    assert.equal(parsed.schemaVersion, 3);
    assert.match(text, /"lanes": \[/);
    assert.doesNotMatch(text, /"rows"/);
    assert.doesNotMatch(text, /"slideDir"/);

    // The schedule listed four of the six ids, scrambled; the document carries them in layout order.
    assert.deepEqual(parsed.lanes, ['upperLeft', 'upperRight', 'lowerRight', 'right']);
    assert.match(text, /"lanes": \[\n {4}"upperLeft",\n {4}"upperRight",\n {4}"lowerRight",\n {4}"right"\n {2}\]/);
    // `lanes` sits between `offsetMs` and `notes`, as `HEADER_KEYS` declares.
    assert.ok(text.indexOf('"offsetMs"') < text.indexOf('"lanes"'));
    assert.ok(text.indexOf('"lanes"') < text.indexOf('"notes"'));
  });

  test('emits durationMs and toLane only where they belong', () => {
    const parsed = JSON.parse(expandToText()) as { notes: Record<string, unknown>[] };
    const byType = (type: string) => parsed.notes.find(note => note.type === type)!;

    // The arc carries both halves of the pair, resolved from endBar/endBeat exactly as a hold is.
    const arc = byType('laneChange');
    assert.equal(arc.lane, 'upperRight');
    assert.equal(arc.toLane, 'lowerRight');
    assert.equal(arc.durationMs, 1500); // bar 2 beat 0 (4000 ms) → bar 2 beat 3 (5500 ms)
    assert.equal(arc.timeMs, 4000);

    // A hold carries a duration and no toLane; a tap carries neither.
    const hold = byType('hold');
    assert.equal(hold.durationMs, 1000); // bar 0 beat 2 (1000 ms) → bar 1 beat 0 (2000 ms)
    assert.equal(hold.toLane, undefined);
    for (const type of ['tap', 'flick', 'break']) {
      assert.equal(byType(type).durationMs, undefined, `${type} carries a durationMs`);
      assert.equal(byType(type).toLane, undefined, `${type} carries a toLane`);
    }

    // The literal bytes too: a block for a tap really has three keys and no more.
    assert.match(
      expandToText(),
      /"timeMs": 500,\n {6}"lane": "left",\n {6}"type": "tap"\n {4}\}/,
      'a tap’s block carries exactly timeMs, lane and type',
    );
  });

  test('carries a note on a lane the opening set does not list, unrewritten (D6)', () => {
    // `left` is a real id the fixture's `lanes` omits. v3 removed the per-note lane-range rule, so
    // this is accepted and kept exactly as authored; without this test the loosening could be undone
    // by a reader that started refusing again, and the symptom would be a load error on a legal chart.
    const text = expandToText();
    const parsed = parseChart(JSON.parse(text), EXPAND_TIMING);

    assert.equal(parsed.notes[1].lane, 'left');
    assert.ok(!parsed.lanes.includes('left'), 'the opening set must not have grown a lane');
    assert.match(text, /"lane": "left"/);
    // And it survives the re-serialisation as itself, which is the round trip's own claim.
    assert.match(serialiseChart(parsed, parsed.notes), /"lane": "left"/);
  });

  test('the expander’s LANE_ORDER mirror is the layout’s own list', () => {
    // The expander cannot import `geometry.ts` (a `.mjs` tool, extensionless relative specifiers), so
    // it restates the six ids. A typo there would refuse a legal schedule or accept an illegal one,
    // and nothing else in either direction would notice — `charts:expand:check` only compares bytes
    // against files this same list wrote.
    assert.deepEqual([...EXPANDER_LANE_ORDER], [...LANE_ORDER]);
    assert.equal(EXPANDER_LANE_ORDER.length, LANE_ORDER.length);
  });
});
