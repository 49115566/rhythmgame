/**
 * The chart format, the committed Neon Skyline Expert chart, and the resolver
 * — phase 3, milestone 3; repointed at the hand-authored chart in phase 5, milestone 8.
 *
 * Three suites, deliberately independent:
 *
 * 1. **The validator, on hand-built fixtures.** No file is read, so these assertions are
 *    about `parseChart` alone and stay true whatever the committed chart contains.
 * 2. **The committed chart, read from disk.** Exactly the file the app plays, and the
 *    properties the format promises for it.
 * 3. **The resolver.** `song.ts` against the real chart and a small fixture.
 *
 * # Why `readFileSync` and not a JSON `import`
 *
 * These tests are about the **committed file**, not about a bundler's JSON module. A JSON
 * `import` would make the test pass through Metro's (or tsx's) resolution and its
 * inference, and would also make the whole file impossible to run if the import needed
 * anything from the registry. Reading the bytes with `new URL(…, import.meta.url)` is
 * cwd-independent (verified under `tsx --test`) and tests the artifact that ships.
 *
 * The same reason shapes the imports below: **nothing here imports `@/assets/registry`**,
 * because its `require()` of an `.m4a` throws in Node. `chart.ts` and `song.ts` take the
 * song's timing as an argument precisely so this file can exist.
 *
 * # What this file stopped asserting, and why
 *
 * Until phase 5 milestone 8 the chart read here was phase 3's *generated* placeholder, and
 * five tests in section 2 re-derived the generator's own rules from `events.json`: every
 * tap on a kick or snare, the tap set as the exact downbeat/backbeat transient list, every
 * slide starting a three-eighth lead run, every flick the offbeat hat, every hold bass on
 * an even bar lasting 1231 ms. Those were statements about **the generator's mapping**, not
 * about the chart format, and a hand-authored chart is free to place a note on any of its
 * song's events. They were retired with the generator. What stays is every *format* claim:
 * monotonicity, integer times, type coverage, break-section membership, no same-lane
 * overlap, and that each note time is some event's `round(sample / 44.1)` — which is
 * §6.5's rule for any chart, hand-authored or not.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { DIFFICULTY_IDS, NOTE_TYPES, SONG_IDS, type SongMeta } from '@/assets/types';
import {
  CHART_SCHEMA_VERSION,
  ChartValidationError,
  breakNotesOutsideSection,
  parseChart,
  type ChartTiming,
} from '@/game/chart';
import { LANES, PLAYFIELD_CENTRE, hitTargetCentre } from '@/game/geometry';
import { LEAD_IN_MS, chartTimingOf, resolveSong } from '@/game/song';
import type { Chart, ChartNote } from '@/game/types';

/* -------------------------------------------------------------------------- */
/* The committed files                                                        */
/* -------------------------------------------------------------------------- */

function readJson(relativePath: string): unknown {
  const url = new URL(relativePath, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')) as unknown;
}

/**
 * The committed chart and the song timing it must satisfy.
 *
 * `SONGS` cannot be imported here (see the header), so the meta the chart is checked
 * against is the committed `meta.json` parsed as `SongMeta`. The cast is the one place
 * this file asserts rather than proves: `SongMeta`'s shape is `tools/`' type for the
 * synth's output, and the fields read below (`schema.lengthMs`, `breakSection`, `bpm`)
 * are the ones `asset-pipeline.md` §8 documents. A wrong shape fails the first assertion
 * that touches it.
 */
const meta = readJson('../../assets/audio/songs/neon-skyline.meta.json') as SongMeta;
const events = readJson('../../assets/audio/songs/neon-skyline.events.json') as {
  events: {
    index: number;
    voice: string;
    sample: number;
    bar: number;
    beatInBar: number;
    section: string;
    durationSamples: number;
  }[];
};

const timing: ChartTiming = chartTimingOf(meta);
const committedChartValue = readJson('../../charts/neon-skyline/neon-skyline.expert.json');

/** `asset-pipeline.md` §6.5 — the only conversion from a sample index to a chart time. */
function timeMsOfSample(sample: number): number {
  return Math.round(sample / 44.1);
}

const isInAB = (event: { section: string }): boolean => event.section === 'A' || event.section === 'B';

/* -------------------------------------------------------------------------- */
/* 1. The validator                                                           */
/* -------------------------------------------------------------------------- */

/**
 * A known-good chart: one of each note type, strictly increasing, a break inside the
 * section. Every rejection test below is one mutation of this value, so a failure says
 * which rule broke rather than "some chart was bad".
 */
function goodChartValue(): Record<string, unknown> {
  return {
    schemaVersion: 2,
    songId: 'neon-skyline',
    difficulty: 'expert',
    level: 15,
    bpm: 168,
    offsetMs: 0,
    // Schema v2's timeline: empty means the default count throughout, which is every
    // pre-v2 chart and keeps these fixtures about the rules they were written for.
    rows: [],
    notes: [
      { timeMs: 1000, lane: 0, type: 'tap' },
      { timeMs: 2000, lane: 1, type: 'hold', durationMs: 500 },
      { timeMs: 3000, lane: 2, type: 'slide', slideDir: 'outward' },
      { timeMs: 4000, lane: 3, type: 'flick' },
      { timeMs: 35000, lane: 0, type: 'break' },
    ],
  };
}

const FIXTURE_TIMING: ChartTiming = { lengthMs: 60000, breakSection: { startMs: 30000, endMs: 40000 } };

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

describe('parseChart accepts a well-formed chart', () => {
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
      ['tap', 'hold', 'slide', 'flick', 'break'],
    );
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

  test('a lane of 6, naming the note and the valid range', () => {
    const value = withNote(0, note => (note.lane = 6));
    const error = expectReject(value, /note 0 has lane 6; lanes are 0–5/);
    assert.equal(error.noteIndex, 0);
  });

  test('lanes 4 and 5 are accepted, because the geometry has six lanes', () => {
    // The direction that would otherwise be silent: a validator still carrying `[0, 1, 2, 3]`
    // refuses two lanes the layout draws, and the symptom is a load error on a valid chart rather
    // than anything visible on the field. So both new lanes are asserted *accepted*, not merely
    // that a seventh is refused.
    for (const lane of [4, 5] as const) {
      const value = withNote(0, note => (note.lane = lane));
      const chart = parseChart(value, FIXTURE_TIMING);
      assert.equal(chart.notes[0].lane, lane);
    }
  });

  test('a hold without durationMs', () => {
    const value = withNote(1, note => delete note.durationMs);
    const error = expectReject(value, /note 1 \(a hold\) has a non-finite durationMs/);
    assert.equal(error.noteIndex, 1);
  });

  test('a tap with a durationMs', () => {
    const value = withNote(0, note => (note.durationMs = 500));
    const error = expectReject(value, /note 0 is a tap with a durationMs; only a hold has a duration/);
    assert.equal(error.noteIndex, 0);
  });

  test('a slide without slideDir', () => {
    const value = withNote(2, note => delete note.slideDir);
    const error = expectReject(value, /note 2 \(a slide\) has no slideDir/);
    assert.equal(error.noteIndex, 2);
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

  test('a durationMs on a slide — the "only on holds" half of the rule', () => {
    const value = withNote(2, note => (note.durationMs = 500));
    expectReject(value, /note 2 is a slide with a durationMs; only a hold has a duration/);
  });

  test('a slideDir on a flick', () => {
    const value = withNote(3, note => (note.slideDir = 'outward'));
    expectReject(value, /note 3 is a flick with a slideDir; only a slide has a direction/);
  });

  test('a slideDir that is not one of the two directions', () => {
    const value = withNote(2, note => (note.slideDir = 'sideways'));
    expectReject(value, /note 2 has slideDir "sideways"; expected one of "outward", "inward"/);
  });

  test('a note type that is not in NOTE_TYPES', () => {
    const value = withNote(0, note => (note.type = 'trill'));
    expectReject(value, /note 0 has type "trill"; expected one of tap, flick, slide, hold, break/);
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
    const value = mutated(chart => (chart.schemaVersion = 3));
    expectReject(value, /schemaVersion is 3; expected 2/);
  });

  test('a v1 chart, which has no row timeline and is a different format', () => {
    const value = mutated(chart => (chart.schemaVersion = 1));
    expectReject(value, /schemaVersion is 1; expected 2/);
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

describe('the documented wart: lane is required on a break and ignored by it', () => {
  test('a break with lane 6 is accepted — the validator exempts break from lane validity', () => {
    // Phase 4's validator table has one row per field, so `lane` stays required for every
    // note. A break is drawn at PLAYFIELD_CENTRE and never travels a lane, so its lane
    // carries no meaning — and inventing a lane-range constraint for a value nobody reads would be
    // the format pretending to more than it knows. This test is what keeps that settled: 6 is
    // outside the six-lane range, so it can only be accepted by the break exemption.
    const value = withNote(4, note => (note.lane = 6));
    const chart = parseChart(value, FIXTURE_TIMING);
    assert.equal(chart.notes[4].lane, 6);
  });

  test('a break with no lane at all is still rejected — the field is required', () => {
    const value = withNote(4, note => delete note.lane);
    expectReject(value, /note 4 has a non-integer lane \(undefined\)/);
  });

  test('a non-break note with lane 6 is rejected, so the exemption really is break-only', () => {
    for (const index of [0, 1, 2, 3]) {
      const value = withNote(index, note => (note.lane = 6));
      expectReject(value, new RegExp(`note ${index} has lane 6; lanes are 0–5`));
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
/* 2. The committed chart                                                     */
/* -------------------------------------------------------------------------- */

describe('the committed Neon Skyline Expert chart', () => {
  const chart: Chart = parseChart(committedChartValue, timing);

  test('parses against its own song’s timing', () => {
    assert.equal(chart.songId, 'neon-skyline');
    assert.equal(chart.difficulty, 'expert');
    assert.ok(chart.notes.length > 0);
  });

  test('its header agrees with the song it names', () => {
    assert.equal(chart.bpm, meta.schema.bpm);
    assert.equal(chart.bpm, 168);
    assert.equal(chart.offsetMs, 0);
    // §3.3's Neon Skyline Expert level.
    assert.equal(chart.level, 15);
    assert.equal(chart.levelSuffix, undefined);
    assert.equal(chart.schemaVersion, CHART_SCHEMA_VERSION);
  });

  test('is strictly monotone, and every time is an integer', () => {
    for (let index = 1; index < chart.notes.length; index += 1) {
      assert.ok(
        chart.notes[index].timeMs > chart.notes[index - 1].timeMs,
        `note ${index} at ${chart.notes[index].timeMs} ms does not follow note ${index - 1} at ${chart.notes[index - 1].timeMs} ms`,
      );
    }
    chart.notes.forEach((note, index) => {
      assert.ok(Number.isInteger(note.timeMs), `note ${index} has a non-integer timeMs ${note.timeMs}`);
    });
  });

  test('exercises all five note types', () => {
    const types = new Set(chart.notes.map(note => note.type));
    for (const type of NOTE_TYPES) {
      assert.ok(types.has(type), `the chart has no ${type} note`);
    }
    // The authored distribution, so an authoring change that silently dropped a whole rule
    // fails here rather than passing on "all five types are present somehow".
    const counts = new Map<string, number>();
    for (const note of chart.notes) counts.set(note.type, (counts.get(note.type) ?? 0) + 1);
    assert.equal(counts.get('tap'), 164);
    assert.equal(counts.get('hold'), 4);
    assert.equal(counts.get('slide'), 8);
    assert.equal(counts.get('flick'), 20);
    assert.equal(counts.get('break'), 3);
    assert.equal(chart.notes.length, 199);
  });

  test('puts every break inside the song’s break section', () => {
    assert.notEqual(timing.breakSection, null);
    const section = timing.breakSection as { startMs: number; endMs: number };
    const breaks = chart.notes.filter(note => note.type === 'break');
    assert.equal(breaks.length, 3);
    for (const note of breaks) {
      assert.ok(
        note.timeMs >= section.startMs && note.timeMs <= section.endMs,
        `break at ${note.timeMs} ms is outside ${section.startMs}–${section.endMs} ms`,
      );
    }
    // And the reporting helper agrees with the assertion above.
    assert.deepEqual(breakNotesOutsideSection(chart, timing), []);
    // The documented tight margin: bar 26's first event rounds *up* to 37143 ms against a
    // section start of 37142.857 ms. It passes by 0.14 ms, which is why this assertion stays
    // with the authored chart too — a change from `round` to `floor` anywhere in the authoring
    // chain would break it silently otherwise.
    assert.equal(breaks[0].timeMs, 37143);
    assert.ok(section.startMs <= breaks[0].timeMs);
  });

  test('carries both slide directions — this is the chart that exercises `inward`', () => {
    // The format offers two directions and phase 3's generated chart only ever used `outward`, so
    // `judgement.ts`'s inward branch and the input layer's negated axis went unexercised
    // against a shipped chart. The authored Expert chart is the first one to use both.
    const slides = chart.notes.filter(note => note.type === 'slide');
    const inward = slides.filter(note => note.slideDir === 'inward').map(note => note.timeMs);
    const outward = slides.filter(note => note.slideDir === 'outward').map(note => note.timeMs);
    assert.deepEqual(inward, [15357, 21071, 26786, 32500]);
    assert.deepEqual(outward, [13214, 18929, 24643, 30357]);
    assert.equal(inward.length + outward.length, slides.length);
  });

  test('has no same-lane overlap, counting a hold’s end as occupancy', () => {
    // Break notes are exempt: their `lane` is required by the record and ignored, because
    // they are drawn at PLAYFIELD_CENTRE rather than travelling a lane.
    const byLane = new Map<number, { index: number; note: ChartNote }[]>();
    chart.notes.forEach((note, index) => {
      if (note.type === 'break') return;
      const inLane = byLane.get(note.lane) ?? [];
      inLane.push({ index, note });
      byLane.set(note.lane, inLane);
    });

    assert.equal(byLane.size, 6, 'the chart should use all six lanes');
    // And every lane carries notes, which is the stronger claim: a chart that touched six lanes
    // once would satisfy `size === 6` while still being a four-lane chart in practice. The
    // authored counts are close — 29 / 36 / 30 / 37 / 29 / 35 — which is the signature of a
    // chart written to spread over every lane rather than to overflow into the edges.
    const perLaneCounts = [...byLane.values()].map(inLane => inLane.length);
    assert.equal(perLaneCounts.length, 6);
    assert.ok(
      Math.min(...perLaneCounts) > 0,
      `a lane has no notes: ${perLaneCounts.join(', ')}`,
    );
    // The tightest start-to-previous-end gap on any lane. 267 ms is the authored chart's own
    // number; an edit that slid a note earlier shows up here as a non-positive value naming the
    // lane and the note index, and a change that merely tightened the spread shows up as a
    // smaller positive one.
    let minimumGapMs = Number.POSITIVE_INFINITY;
    for (const [lane, inLane] of byLane) {
      for (let k = 1; k < inLane.length; k += 1) {
        const previous = inLane[k - 1].note;
        const previousEnd = previous.timeMs + (previous.durationMs ?? 0);
        assert.ok(
          inLane[k].note.timeMs >= previousEnd,
          `lane ${lane}: note ${inLane[k].index} at ${inLane[k].note.timeMs} ms starts before note ${inLane[k - 1].index} ends at ${previousEnd} ms`,
        );
        minimumGapMs = Math.min(minimumGapMs, inLane[k].note.timeMs - previousEnd);
      }
    }
    assert.equal(minimumGapMs, 267, 'the authored chart’s tightest same-lane gap');
  });
});

describe('the committed chart is aligned to the song’s own events', () => {
  const chart: Chart = parseChart(committedChartValue, timing);
  const eventTimes = new Set(events.events.map(event => timeMsOfSample(event.sample)));

  test('every note time is some event’s round(sample / 44.1)', () => {
    // The one mapping rule that is a *format* rule rather than a generator rule: §6.5's
    // conversion is how any chart — hand-authored or generated — places a note on a transient.
    // The authored chart satisfies it with no misses. The tests that pinned *which voice* each
    // type sits on were the generator's rules and are retired with it (see the header).
    chart.notes.forEach((note, index) => {
      assert.ok(
        eventTimes.has(note.timeMs),
        `note ${index} at ${note.timeMs} ms is not any event's round(sample / 44.1)`,
      );
    });
  });

  test('the song ids and difficulty ids the chart claims are the closed asset ids', () => {
    assert.ok((SONG_IDS as readonly string[]).includes(chart.songId));
    assert.ok((DIFFICULTY_IDS as readonly string[]).includes(chart.difficulty));
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The resolver                                                            */
/* -------------------------------------------------------------------------- */

describe('resolveSong', () => {
  const travelMs = 1455; // The default note speed's travel time (milestone 4's formula).

  test('resolves the committed chart index for index, in the chart’s own order', () => {
    const chart = parseChart(committedChartValue, timing);
    const song = resolveSong({ meta, chart, travelMs });

    assert.equal(song.songId, 'neon-skyline');
    assert.equal(song.difficulty, 'expert');
    assert.equal(song.meta, meta);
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
    const chart = parseChart(committedChartValue, timing);
    const song = resolveSong({ meta, chart, travelMs });

    for (const note of song.notes) {
      if (note.type === 'break') continue;
      assert.deepEqual(note.geometry, LANES[note.lane]);
      assert.deepEqual(note.target, hitTargetCentre(LANES[note.lane]));
    }
  });

  test('points a break at the playfield centre rather than down its authored lane', () => {
    const chart = parseChart(committedChartValue, timing);
    const song = resolveSong({ meta, chart, travelMs });
    const breaks = song.notes.filter(note => note.type === 'break');
    assert.equal(breaks.length, 3);
    for (const note of breaks) {
      // The wart one layer up: the authored lane is kept, and the target ignores it.
      assert.equal(note.lane, 0);
      assert.deepEqual(note.target, PLAYFIELD_CENTRE);
      assert.notDeepEqual(note.target, hitTargetCentre(note.geometry));
    }
  });

  test('gives a hold an endTimeMs and gives a tap none', () => {
    const chart = parseChart(committedChartValue, timing);
    const song = resolveSong({ meta, chart, travelMs });

    for (const note of song.notes) {
      if (note.type === 'hold') {
        const authored = chart.notes[note.index];
        assert.equal(note.endTimeMs, note.timeMs + (authored.durationMs as number));
        assert.ok((note.endTimeMs as number) > note.timeMs);
      } else {
        assert.equal(note.endTimeMs, undefined);
      }
    }
  });

  test('keeps a slide’s direction and drops it from every other type', () => {
    const chart = parseChart(committedChartValue, timing);
    const song = resolveSong({ meta, chart, travelMs });
    // Both directions survive resolution: the authored chart carries four of each, so a
    // resolver that defaulted every slide to `outward` would fail here rather than pass on
    // "some direction is set".
    const resolved = new Map(song.notes.filter(note => note.type === 'slide').map(note => [note.timeMs, note.slideDir]));
    for (const authored of chart.notes) {
      if (authored.type === 'slide') assert.equal(resolved.get(authored.timeMs), authored.slideDir);
    }
    assert.deepEqual(
      [...resolved.values()].filter(direction => direction === 'inward').length,
      4,
      'the four inward slides must reach the judge as inward',
    );
    for (const note of song.notes) {
      if (note.type !== 'slide') assert.equal(note.slideDir, undefined);
    }
  });

  test('applies the chart’s offsetMs to every note time', () => {
    // A hand-built chart with a 250 ms author nudge: the whole chart moves, not just its
    // first note, and the song's own 0-based timeline is what the offset is measured in.
    const chart = parseChart(mutated(value => (value.offsetMs = 250)), FIXTURE_TIMING);
    const song = resolveSong({
      meta: { ...meta, song: 'song/neon-skyline', schema: { ...meta.schema, lengthMs: 60000 } },
      chart,
      travelMs,
    });

    assert.deepEqual(
      song.notes.map(note => note.timeMs),
      [1250, 2250, 3250, 4250, 35250],
    );
    // A hold's end moves with its head, so its duration is unchanged.
    assert.equal(song.notes[1].endTimeMs, 2250 + 500);
    assert.equal(song.notes[1].endTimeMs! - song.notes[1].timeMs, 500);
  });

  test('leaves travelMs untouched — the formula belongs to milestone 4', () => {
    const chart = parseChart(goodChartValue(), FIXTURE_TIMING);
    for (const candidate of [400, 1455, 4000]) {
      const song = resolveSong({
        meta: { ...meta, song: 'song/neon-skyline', schema: { ...meta.schema, lengthMs: 60000 } },
        chart,
        travelMs: candidate,
      });
      assert.equal(song.travelMs, candidate);
    }
  });

  test('derives the countdown window from the song start to the first note minus the lead-in', () => {
    const chart = parseChart(committedChartValue, timing);
    const song = resolveSong({ meta, chart, travelMs });

    const firstNoteMs = chart.notes[0].timeMs;
    assert.equal(song.countdownWindow.startMs, 0);
    assert.equal(song.countdownWindow.endMs, firstNoteMs - LEAD_IN_MS);
    // Neon Skyline's intro is six bars, so the pre-roll is long: 8571 − 1500.
    assert.equal(firstNoteMs, 8571);
    assert.equal(song.countdownWindow.endMs, 7071);
    // The window ends before the first note, never at or after it.
    assert.ok(song.countdownWindow.endMs < firstNoteMs);
  });

  test('clamps the countdown window at zero when the first note is inside the lead-in', () => {
    const chart = parseChart(goodChartValue(), FIXTURE_TIMING); // first note at 1000 ms
    const song = resolveSong({
      meta: { ...meta, song: 'song/neon-skyline', schema: { ...meta.schema, lengthMs: 60000 } },
      chart,
      travelMs,
    });
    assert.equal(song.countdownWindow.endMs, 0);
  });

  test('derives the outro window from the last note’s end to the song’s length', () => {
    const chart = parseChart(committedChartValue, timing);
    const song = resolveSong({ meta, chart, travelMs });

    const lastEndMs = Math.max(...chart.notes.map(note => note.timeMs + (note.durationMs ?? 0)));
    assert.equal(song.outroWindow.startMs, lastEndMs);
    assert.equal(song.outroWindow.endMs, meta.schema.lengthMs);
    assert.equal(song.outroWindow.startMs, 51071);
    assert.ok(song.outroWindow.endMs > song.outroWindow.startMs);
  });

  test('takes a hold’s end, not its head, as where the outro begins', () => {
    // A chart whose last note is a hold: the outro must start after the ring, or the
    // resolution card would appear while a note is still being held.
    const value = mutated(chart => {
      chart.notes = [
        { timeMs: 1000, lane: 0, type: 'tap' },
        { timeMs: 50000, lane: 1, type: 'hold', durationMs: 2000 },
      ];
    });
    const chart = parseChart(value, FIXTURE_TIMING);
    const song = resolveSong({
      meta: { ...meta, song: 'song/neon-skyline', schema: { ...meta.schema, lengthMs: 60000 } },
      chart,
      travelMs,
    });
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
      () =>
        resolveSong({
          meta: { ...meta, song: 'song/neon-skyline', schema: { ...meta.schema, lengthMs: 60000 } },
          chart,
          travelMs,
        }),
      /note 4 is at 62000 ms after the chart offset 3000 ms plus the player offset 0 ms, outside the song's 0–60000 ms/,
    );
  });

  test('throws when the offset pushes a hold’s end past the song, naming that note', () => {
    const value = mutated(chart => {
      chart.offsetMs = 2000;
      chart.notes = [
        { timeMs: 1000, lane: 0, type: 'tap' },
        { timeMs: 57000, lane: 1, type: 'hold', durationMs: 2000 },
      ];
    });
    const chart = parseChart(value, FIXTURE_TIMING); // valid at 57000 + 2000 = 59000 authored
    assert.throws(
      () =>
        resolveSong({
          meta: { ...meta, song: 'song/neon-skyline', schema: { ...meta.schema, lengthMs: 60000 } },
          chart,
          travelMs,
        }),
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
    const quietMeta = { ...meta, song: 'song/neon-skyline', schema: { ...meta.schema, lengthMs: 60000 } };
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.throws(
        () => resolveSong({ meta: quietMeta, chart, travelMs: bad }),
        /travelMs is .*; a note must be on screen for a positive, finite time/,
      );
    }
  });
});
