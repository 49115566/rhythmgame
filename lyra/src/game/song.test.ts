/**
 * The resolver's offset arithmetic — phase 6, milestone 11.
 *
 * `song.ts#resolveSong` gained `playerOffsetMs` in this milestone: the Settings screen's Offset
 * row (±100 ms by 0.1) has to reach the run, and it has to move **the notes and the rows
 * together**. That is the one place in the phase where a partial change typechecks and passes
 * every existing test — all sixteen committed charts ship `offsetMs: 0`, so nothing else in the
 * repository would notice a resolver that added the player offset to a note and forgot the row
 * timeline, or an `app/game.tsx` that re-derived the shift from `chart.offsetMs`.
 *
 * So this file pins the arithmetic directly, against hand-built charts where every number is
 * visible, plus one regression pass over the sixteen committed charts: with no player offset,
 * resolution is byte-identical to what it was before this milestone.
 *
 * # Why nothing here imports `@/assets/registry`
 *
 * Its `require()` of an `.m4a` throws under `tsx --test` — the constraint `chart.test.ts` and
 * `playable.ts`'s header both record. The song metas are read from the committed JSON files
 * instead, which is what `chart.test.ts` already does and what keeps this test about the
 * artifact that ships.
 *
 * # The row assertion is a fold, not a timeline read
 *
 * `shiftedHistory` is a local in `resolveSong` and is not returned. The observable form of "the
 * rows moved by the same amount as the notes" is a note whose live lane set *changes* because the
 * change instant moved past it — `lanes.ts#foldLane` then folds it onto another lane. That is what
 * `the rows move with the notes` below asserts, and it fails if either half is shifted alone.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import type { SongMeta } from '@/assets/types';
import { parseChart, type ChartTiming } from '@/game/chart';
import { LEAD_IN_MS, chartTimingOf, resolveSong } from '@/game/song';
import type { Chart, DifficultyId, SongId } from '@/game/types';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

function readJson(relativePath: string): unknown {
  const url = new URL(relativePath, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')) as unknown;
}

/** A one-minute song, so the offset tests have room at both ends. */
const LENGTH_MS = 60000;

const TIMING: ChartTiming = { lengthMs: LENGTH_MS, breakSection: null };

/**
 * A `SongMeta` for `neon-skyline`, shaped from the committed file.
 *
 * The committed meta is a 168 BPM song of some other length; the tests below want a fixed
 * one-minute timeline so an offset that leaves the song is arithmetic rather than a fact about
 * Neon Skyline. Everything but the two fields `resolveSong` reads is carried through unchanged.
 */
const COMMITTED_META = readJson('../../assets/audio/songs/neon-skyline.meta.json') as SongMeta;
const meta: SongMeta = { ...COMMITTED_META, schema: { ...COMMITTED_META.schema, lengthMs: LENGTH_MS } };

/** The default note speed's travel time — the one number `resolveSong` will not derive. */
const travelMs = 1455;

/**
 * A schema-v3 chart header with no offset and no lane changes, so each test states only what it is
 * about. The opening set is the four corners, which is the common authored shape.
 *
 * Built as a value and run through `parseChart`, rather than cast: the validator is what proves a
 * note's lane is a real id and a `laneChange` carries an arc, and a test that skipped it could
 * assert on a chart the app would refuse.
 */
function chartValue(): Record<string, unknown> {
  return {
    schemaVersion: 3,
    songId: 'neon-skyline',
    difficulty: 'expert',
    level: 15,
    bpm: 168,
    offsetMs: 0,
    lanes: ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'],
    notes: [
      { timeMs: 8000, lane: 'upperLeft', type: 'tap' },
      { timeMs: 12000, lane: 'upperRight', type: 'hold', durationMs: 800 },
      { timeMs: 16000, lane: 'lowerLeft', type: 'laneChange', toLane: 'upperLeft', durationMs: 400 },
      { timeMs: 20000, lane: 'lowerRight', type: 'flick' },
    ],
  };
}

/** Parse a chart value against the fixture timing, so a bad lane fails here and not silently. */
function chartOf(value: Record<string, unknown>, timing: ChartTiming = TIMING): Chart {
  return parseChart(value, timing);
}

/* -------------------------------------------------------------------------- */
/* 1. The default: no player offset is a no-op                                */
/* -------------------------------------------------------------------------- */

describe('playerOffsetMs defaults to 0 and changes nothing', () => {
  test('a chart with no author offset resolves to offsetMs 0', () => {
    const chart = chartOf(chartValue());
    const song = resolveSong({ meta, chart, travelMs });

    assert.equal(song.offsetMs, 0);
    assert.deepEqual(
      song.notes.map(note => note.timeMs),
      [8000, 12000, 16000, 20000],
    );
  });

  test('an explicit 0 is the same as omitting it', () => {
    const chart = chartOf(chartValue());
    const omitted = resolveSong({ meta, chart, travelMs });
    const explicit = resolveSong({ meta, chart, travelMs, playerOffsetMs: 0 });

    assert.deepEqual(explicit.notes, omitted.notes);
    assert.equal(explicit.offsetMs, omitted.offsetMs);
    assert.deepEqual(explicit.countdownWindow, omitted.countdownWindow);
    assert.deepEqual(explicit.outroWindow, omitted.outroWindow);
  });

  test('all sixteen committed charts ship offsetMs 0, and resolve identically either way', () => {
    /*
     * The regression the milestone's plan asks for, and the reason the trap above is invisible
     * without it: every shipped chart has no author offset, so "the player offset is applied"
     * and "the player offset is ignored" are the same thing on this data unless a test says so
     * with a non-zero value (which the next section does).
     */
    const chartsRoot = new URL('../../charts/', import.meta.url);
    const files: string[] = [];
    for (const songDir of readdirSync(chartsRoot, { withFileTypes: true })) {
      if (!songDir.isDirectory()) continue;
      for (const file of readdirSync(new URL(`${songDir.name}/`, chartsRoot))) {
        if (file.endsWith('.json')) files.push(`${songDir.name}/${file}`);
      }
    }
    assert.equal(files.length, 16, `expected the sixteen committed charts, found ${files.length}`);

    for (const relative of files) {
      const value = readJson(`../../charts/${relative}`) as { offsetMs: number; songId: SongId; difficulty: DifficultyId };
      assert.equal(value.offsetMs, 0, `${relative} ships a non-zero author offset`);

      const songMeta = readJson(`../../assets/audio/songs/${value.songId}.meta.json`) as SongMeta;
      const chart = parseChart(value, chartTimingOf(songMeta));
      const withoutOffset = resolveSong({ meta: songMeta, chart, travelMs });
      const withZero = resolveSong({ meta: songMeta, chart, travelMs, playerOffsetMs: 0 });

      assert.equal(withoutOffset.offsetMs, 0, `${relative} resolved to a non-zero offset`);
      assert.deepEqual(withZero.notes, withoutOffset.notes, `${relative} resolved differently at a 0 offset`);
      assert.deepEqual(withZero.countdownWindow, withoutOffset.countdownWindow);
      assert.deepEqual(withZero.outroWindow, withoutOffset.outroWindow);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 2. A positive player offset moves everything                              */
/* -------------------------------------------------------------------------- */

describe('a positive player offset shifts the whole song', () => {
  const chart = chartOf(chartValue());
  const base = resolveSong({ meta, chart, travelMs });
  const shifted = resolveSong({ meta, chart, travelMs, playerOffsetMs: 40 });

  test('every note time moves by exactly the offset', () => {
    assert.equal(shifted.offsetMs, 40);
    assert.equal(shifted.notes.length, base.notes.length);
    shifted.notes.forEach((note, index) => {
      assert.equal(note.timeMs, base.notes[index].timeMs + 40, `note ${index} did not move by 40 ms`);
    });
  });

  test('a hold’s end moves with its head, so its duration is unchanged', () => {
    const before = base.notes[1];
    const after = shifted.notes[1];

    assert.equal(before.type, 'hold');
    assert.equal(after.endTimeMs, (before.endTimeMs ?? Number.NaN) + 40);
    assert.equal((after.endTimeMs ?? 0) - after.timeMs, (before.endTimeMs ?? 0) - before.timeMs);
  });

  test('the two windows follow the notes', () => {
    // The countdown ends where the first note's lead-in ends; the outro starts at the last
    // note's end. Both are derived from shifted times, so both move by the same amount.
    assert.equal(base.countdownWindow.endMs, 8000 - LEAD_IN_MS);
    assert.equal(shifted.countdownWindow.endMs, 8040 - LEAD_IN_MS);
    assert.equal(shifted.outroWindow.startMs, base.outroWindow.startMs + 40);
    assert.equal(shifted.outroWindow.endMs, LENGTH_MS, 'the song’s own end does not move');
  });

  test('the lane history moves with the notes', () => {
    /*
     * The observable proof of "the history moved too", and it needs a specific shape of chart.
     *
     * A *uniform* shift cannot change which lane set a note folds against — the note and the
     * boundary move together, so their relationship is preserved. That invariance is exactly the
     * property this milestone wants, and it is what a note-only shift breaks. The history is the
     * v2-shaped `rowHistory` argument `resolveSong` still takes (D10), so the trap survives the
     * header's move from `rows` to `lanes`:
     *
     * - The history holds 6 lanes until 20000 ms, then 4. The note sits at 19990 ms on `right`,
     *   which exists only in a six-lane set.
     * - At `+60` the note is at 20050 and the boundary at 20060, so the note is still at 6 lanes
     *   and resolves to the **same geometry** it had at a 0 offset.
     * - Hand-shift the notes by 60 and leave the history where it was (the trap, built directly as
     *   a `Chart` value — a note-only shift is not a chart `parseChart` would accept, which is the
     *   point): the same note now sits at 20050 against a boundary still at 20000, so `right` is no
     *   longer live and the note folds onto another lane. Different geometry, from the same
     *   resolver.
     *
     * So the equality above is a statement about the shift, not a fact that holds for any two
     * charts — the second half proves the assertion has teeth.
     */
    const value = chartValue();
    value.notes = [
      { timeMs: 8000, lane: 'upperLeft', type: 'tap' },
      { timeMs: 19990, lane: 'right', type: 'tap' },
    ];
    const rowChart = chartOf(value);
    const rowHistory = [
      { timeMs: 0, count: 6 },
      { timeMs: 20000, count: 4 },
    ];

    const base = resolveSong({ meta, chart: rowChart, travelMs, rowHistory });
    const shifted = resolveSong({ meta, chart: rowChart, travelMs, rowHistory, playerOffsetMs: 60 });

    assert.equal(shifted.notes[1].timeMs, 20050);
    assert.deepEqual(
      shifted.notes[1].geometry,
      base.notes[1].geometry,
      'the note and the lane boundary did not move together',
    );

    const noteOnly: Chart = {
      ...rowChart,
      notes: rowChart.notes.map(note => ({ ...note, timeMs: note.timeMs + 60 })),
    };
    const noteOnlySong = resolveSong({ meta, chart: noteOnly, travelMs, rowHistory });

    assert.equal(noteOnlySong.notes[1].timeMs, 20050);
    assert.notDeepEqual(
      noteOnlySong.notes[1].geometry,
      base.notes[1].geometry,
      'a note-only shift must fold against the wrong lane set — otherwise this proof says nothing',
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The two offsets sum, once                                               */
/* -------------------------------------------------------------------------- */

describe('the chart offset and the player offset sum', () => {
  test('chart 250 + player −40 resolves everything at 210', () => {
    const value = chartValue();
    value.offsetMs = 250;
    const chart = chartOf(value);

    const song = resolveSong({ meta, chart, travelMs, playerOffsetMs: -40 });

    assert.equal(song.offsetMs, 210, 'the combined offset is not chart + player');
    assert.deepEqual(
      song.notes.map(note => note.timeMs),
      [8210, 12210, 16210, 20210],
      'the notes are on the combined shift, not on either offset alone',
    );
    assert.equal(song.countdownWindow.endMs, 8210 - LEAD_IN_MS);
    assert.equal(song.outroWindow.startMs, 20210);
  });

  test('a chart offset with no player offset still uses the chart’s own number', () => {
    const value = chartValue();
    value.offsetMs = -120;
    const chart = chartOf(value);
    const song = resolveSong({ meta, chart, travelMs });

    assert.equal(song.offsetMs, -120);
    assert.equal(song.notes[0].timeMs, 7880);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Windows stay sensible when the shift goes negative                      */
/* -------------------------------------------------------------------------- */

describe('a negative shift keeps the windows non-inverted', () => {
  test('a first note pushed before the lead-in leaves a zero-length countdown', () => {
    // The first note is at 8000, so the countdown *ends* at 6500. A −7500 ms shift puts the note
    // at 500 and the lead-in's end at −1000: the existing `Math.max(0, …)` is what keeps the
    // window from ending before it starts.
    const value = chartValue();
    value.notes = [{ timeMs: 8000, lane: 'upperLeft', type: 'tap' }];
    const chart = chartOf(value);

    const song = resolveSong({ meta, chart, travelMs, playerOffsetMs: -7500 });

    assert.equal(song.notes[0].timeMs, 500);
    assert.equal(song.countdownWindow.startMs, 0);
    assert.equal(song.countdownWindow.endMs, 0);
    assert.ok(song.countdownWindow.endMs >= song.countdownWindow.startMs);
  });

  test('a lane change pushed before 0 means “from the start”, not a negative instant', () => {
    // The session's `rowHistory` (v2's shape, still accepted per D10) must open at 0 ms, so the
    // entry at 0 is the only one a player offset can push below zero — and −100 is the Offset row's
    // own floor, so this is a reachable setting rather than a hypothetical.
    const value = chartValue();
    value.notes = [
      { timeMs: 8000, lane: 'upperLeft', type: 'tap' },
      { timeMs: 12000, lane: 'upperRight', type: 'tap' },
    ];
    const chart = chartOf(value);
    const rowHistory = [{ timeMs: 0, count: 4 }];

    const song = resolveSong({ meta, chart, travelMs, rowHistory, playerOffsetMs: -100 });

    assert.equal(song.countdownWindow.startMs, 0);
    assert.ok(song.notes.every(note => note.timeMs >= 0));
    // The change at −100 is in force at every note, which is what "from the start" means: every
    // resolved note sits in one of the four lanes the history's count names.
    const fourLanes = new Set(['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight']);
    assert.ok(song.notes.every(note => fourLanes.has(note.geometry.id)));
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The guard, and its message                                             */
/* -------------------------------------------------------------------------- */

describe('a shift that leaves the song still fails, naming both offsets', () => {
  test('a player offset past the end throws with both offsets in the message', () => {
    const value = chartValue();
    value.offsetMs = 30;
    value.notes = [
      { timeMs: 8000, lane: 'upperLeft', type: 'tap' },
      { timeMs: 59900, lane: 'upperRight', type: 'tap' },
    ];
    // 59900 authored is inside the song, so `parseChart` accepts it; only the shift moves it out.
    const chart = chartOf(value);
    assert.equal(chart.notes[1].timeMs, 59900);

    assert.throws(
      () => resolveSong({ meta, chart, travelMs, playerOffsetMs: 100 }),
      /note 1 is at 60030 ms after the chart offset 30 ms plus the player offset 100 ms, outside the song's 0–60000 ms/,
    );
  });

  test('a player offset before the start throws with both offsets in the message', () => {
    const value = chartValue();
    value.offsetMs = -10;
    value.notes = [
      { timeMs: 50, lane: 'upperLeft', type: 'tap' },
      { timeMs: 8000, lane: 'upperRight', type: 'tap' },
    ];
    const chart = chartOf(value);

    assert.throws(
      () => resolveSong({ meta, chart, travelMs, playerOffsetMs: -100 }),
      /note 0 is at -60 ms after the chart offset -10 ms plus the player offset -100 ms, outside the song's 0–60000 ms/,
    );
  });

  test('a hold’s end past the song names both offsets too', () => {
    const value = chartValue();
    value.offsetMs = 0;
    value.notes = [
      { timeMs: 8000, lane: 'upperLeft', type: 'tap' },
      { timeMs: 59500, lane: 'upperRight', type: 'hold', durationMs: 500 },
    ];
    const chart = chartOf(value); // the hold ends at 60000 authored — exactly at the song's end

    assert.throws(
      () => resolveSong({ meta, chart, travelMs, playerOffsetMs: 100 }),
      /note 1 is a hold ending at 60100 ms after the chart offset 0 ms plus the player offset 100 ms, past the song's 60000 ms/,
    );
  });

  test('a non-finite player offset is refused rather than landing in every note', () => {
    const chart = chartOf(chartValue());

    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.throws(
        () => resolveSong({ meta, chart, travelMs, playerOffsetMs: bad }),
        /playerOffsetMs is .*; the offset setting must be a finite number of milliseconds/,
      );
    }
  });
});
