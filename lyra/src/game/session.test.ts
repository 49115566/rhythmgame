/**
 * The session reducer — phase 3, milestone 4.
 *
 * The milestone's two counting invariants live here, and they are the reason this file
 * is long:
 *
 * 1. **Mid-run**: `countedTotal(state) === judgedCount(state)` — the five counts always
 *    equal the number of notes with a final judgement. A hold that is being sustained
 *    has *no* judgement yet, which is why this is stated against the judgements record
 *    rather than against `noteCount`.
 * 2. **Finished**: `perfect + great + good + bad + miss === noteCount`, exactly, for
 *    every sequence the tests construct — including seeded pseudo-random ones, because
 *    a fixed chart only proves the cases its author thought of.
 *
 * # The pseudo-random sequences use a seeded PRNG, never `Math.random`
 *
 * A flaky test in a run that merges unattended is worse than no test: it fails on a
 * commit that is fine, and the failure cannot be reproduced. `mulberry32` below is a
 * six-line deterministic generator, so a failing seed is a number that can be typed
 * into the test and re-run.
 *
 * # Fixtures are built like `song.ts` builds them
 *
 * `NoteInstance.target` is hoisted and a break targets `PLAYFIELD_CENTRE`, because that
 * is what the resolver produces and what `judgement.ts` targets. A fixture with an
 * invented target would test a shape the game never produces.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import type { SongMeta } from '@/assets/types';
import { parseChart } from '@/game/chart';
import {
  LANES,
  PLAYFIELD_CENTRE,
  hitTargetCentre,
  laneUnitOutward,
  type LaneIndex,
  type Point,
} from '@/game/geometry';
import {
  activeLaneIndicesFor,
  advanceTo,
  countedTotal,
  endSession,
  input,
  judgedCount,
  pause,
  pendingCount,
  restart,
  result,
  resume,
  rowCount,
  start,
  type GameplayState,
  type SessionInit,
} from '@/game/session';
import { chartTimingOf, resolveSong } from '@/game/song';
import type { PointerSample } from '@/game/judgement';
import { HOLD_TAIL_TOLERANCE_MS, MISS_GRACE_MS, travelMsFor } from '@/game/tuning';
import type { NoteInstance, SlideDir } from '@/game/types';
import type { NoteType } from '@/assets/types';
import { designPointToStage, sampleFromTouch } from '@/input/mapping';
import { computeStageRect } from '@/ui/stageMetrics';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

type NoteOptions = {
  timeMs?: number;
  lane?: LaneIndex;
  type?: NoteType;
  slideDir?: SlideDir;
  durationMs?: number;
};

/** A `NoteInstance` shaped the way `song.ts` resolves one. */
function note(index: number, options: NoteOptions = {}): NoteInstance {
  // Spread over however many lanes the geometry has rather than a literal four: the six-lane
  // layout should flow through these fixtures without a second edit, and `LANES.length` is what
  // the chart format's own range is derived from.
  const laneIndex = options.lane ?? ((index % LANES.length) as LaneIndex);
  const type = options.type ?? 'tap';
  const geometry = LANES[laneIndex];
  const resolved: NoteInstance = {
    index,
    timeMs: options.timeMs ?? 1000 + index * 400,
    lane: laneIndex,
    type,
    geometry,
    target: type === 'break' ? PLAYFIELD_CENTRE : hitTargetCentre(geometry),
  };
  if (options.slideDir !== undefined) resolved.slideDir = options.slideDir;
  if (type === 'hold') resolved.endTimeMs = resolved.timeMs + (options.durationMs ?? 1000);
  return resolved;
}

function session(init: Partial<SessionInit> & { notes: readonly NoteInstance[] }): GameplayState {
  return start({
    songId: 'neon-skyline',
    difficulty: 'expert',
    breakSection: null,
    ...init,
  });
}

function tap(point: Point, timeMs: number, pointerId = 1): PointerSample {
  return { pointerId, timeMs, point, phase: 'down' };
}

function down(point: Point, timeMs: number, pointerId = 1): PointerSample {
  return { pointerId, timeMs, point, phase: 'down' };
}

function move(point: Point, timeMs: number, pointerId = 1): PointerSample {
  return { pointerId, timeMs, point, phase: 'move' };
}

function up(point: Point, timeMs: number, pointerId = 1): PointerSample {
  return { pointerId, timeMs, point, phase: 'up' };
}

/** Push a session to `timeMs` in one step (and out of the countdown). */
function playTo(state: GameplayState, timeMs: number, wallClockMs = 1_000_000): GameplayState {
  return advanceTo(state, Math.max(timeMs, 0), wallClockMs);
}

/** The lane's outward unit vector, from the real geometry. */
function outward(laneIndex: LaneIndex): Point {
  const lane = LANES[laneIndex];
  const length = Math.hypot(lane.to.x - lane.from.x, lane.to.y - lane.from.y);
  return { x: (lane.to.x - lane.from.x) / length, y: (lane.to.y - lane.from.y) / length };
}

function offset(origin: Point, direction: Point, distance: number): Point {
  return { x: origin.x + direction.x * distance, y: origin.y + direction.y * distance };
}

/** A hand channel: four taps 400 ms apart, one per lane. */
const FOUR_TAPS = [note(0), note(1), note(2), note(3)];

/* -------------------------------------------------------------------------- */
/* Transitions                                                                */
/* -------------------------------------------------------------------------- */

describe('the transition table', () => {
  test('countdown → playing → cleared', () => {
    let state = session({ notes: FOUR_TAPS, countdownEndMs: 500 });
    assert.equal(state.status, 'countdown');

    state = playTo(state, 200);
    assert.equal(state.status, 'countdown', 'still counting down before the window closes');

    state = playTo(state, 500);
    assert.equal(state.status, 'playing');

    // Every note judged and the song past the last one's end.
    state = playTo(state, 5000);
    assert.equal(state.status, 'cleared');
  });

  test('playing → failed when the bar empties', () => {
    // Fourteen taps nobody hits; the eighth miss empties 100 − 8×13, so thirteen are
    // needed. Spacing is 400 ms so each expiry is reachable.
    const notes = Array.from({ length: 20 }, (_, index) => note(index, { timeMs: 1000 + index * 400 }));
    let state = playTo(session({ notes }), 0);
    assert.equal(state.status, 'playing');

    // 100 / 8 = 12.5 → the thirteenth miss is the one that empties the bar.
    state = playTo(state, notes[12].timeMs + 400);
    assert.equal(state.status, 'failed');
    assert.equal(state.health, 0);
  });

  test('paused ↔ playing, and pause is a no-op on a finished run', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    assert.equal(state.status, 'playing');

    state = pause(state);
    assert.equal(state.status, 'paused');

    state = resume(state);
    assert.equal(state.status, 'playing');

    const cleared = playTo(session({ notes: FOUR_TAPS }), 6000);
    assert.equal(cleared.status, 'cleared');
    assert.equal(pause(cleared).status, 'cleared');
    assert.equal(resume(cleared).status, 'cleared');
  });

  test('a paused run judges nothing until it resumes', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = pause(state);
    // The whole song goes by while paused: no expiry, because expiry is a playing rule.
    state = advanceTo(state, 8000);
    assert.equal(state.status, 'paused');
    assert.equal(judgedCount(state), 0);

    state = resume(state);
    state = advanceTo(state, 8100);
    assert.equal(judgedCount(state), 4, 'all four expire at once on resuming past the song');
  });

  test('restart returns a fresh run with the same configuration', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 6000);
    assert.equal(state.status, 'cleared');
    assert.equal(judgedCount(state), 4);

    const fresh = restart(state);
    assert.equal(fresh.status, 'countdown');
    assert.equal(fresh.songTimeMs, 0);
    assert.equal(judgedCount(fresh), 0);
    assert.equal(fresh.score, 0);
    assert.equal(fresh.combo, 0);
    assert.equal(fresh.health, 100);
    assert.deepEqual(fresh.counts, { perfect: 0, great: 0, good: 0, bad: 0, miss: 0 });
    assert.equal(fresh.finishedAtMs, undefined);
  });

  test('the song clock is monotone: a backwards advance does not move it back', () => {
    const state = playTo(session({ notes: FOUR_TAPS }), 2000);
    const backwards = advanceTo(state, 500);
    assert.equal(backwards.songTimeMs, 2000);
  });
});

/*
 * The windowed scan, and the early break in `advanceTo`, must change **cost** and not outcome.
 *
 * Both are narrowing passes over a chart that is time-ordered (`chart.ts` refuses a chart whose
 * times are not strictly increasing). The risk they carry is silent: a scan that stops too early,
 * or a window that is too tight, drops a legal claim or lets an expired note sit unjudged — and
 * neither shows up as a crash, only as a run that scores strangely.
 */
describe('narrowing the scans changes no outcome', () => {
  /** A chart long enough that windowing is a real narrow, spaced like a dense tier. */
  const DENSE = Array.from({ length: 200 }, (_, index) => note(index, { timeMs: 1000 + index * 90 }));

  test('every note in a long chart is claimable at its own instant', () => {
    let state = playTo(session({ notes: DENSE }), 0);
    assert.equal(state.status, 'playing');

    // Walk the first stretch in order, tapping each note at its own time. With a 90 ms spacing
    // and a `bad + grace` of 280 ms several notes sit inside one window, so this also exercises
    // nearest-first within the narrowed list.
    for (const target of DENSE.slice(0, 25)) {
      state = playTo(state, target.timeMs);
      state = input(state, tap(target.target, target.timeMs));
      assert.equal(state.judgements[target.index], 'perfect', `note ${target.index} claimed at its own instant`);
    }

    assert.equal(judgedCount(state), 25);
  });

  test('a partly judged chart still auto-misses every note it reaches', () => {
    // Note 0 is tapped; notes 1..3 are never touched and are well past their windows.
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = input(state, tap(FOUR_TAPS[0].target, FOUR_TAPS[0].timeMs));
    assert.equal(state.judgements[0], 'perfect');

    state = playTo(state, 4000);
    assert.deepEqual(
      [0, 1, 2, 3].map(index => state.judgements[index]),
      ['perfect', 'miss', 'miss', 'miss'],
      'the early break must not stop at the judged note and leave the rest pending',
    );
    assert.equal(state.status, 'cleared');
  });

  test('a hold’s tail resolves even with later notes still pending', () => {
    /*
     * The tail pass is separate from the expiry pass precisely because a hold's tail is due at its
     * `endTimeMs`, which can be far past its head — and past several later notes. The expiry scan
     * stops at the first unexpired note, so a tail reachable only through that scan would be lost.
     */
    const hold = note(0, { type: 'hold', lane: 0, timeMs: 1000, durationMs: 1200 });
    const later = [note(1, { timeMs: 1400 }), note(2, { timeMs: 1800 })];
    let state = playTo(session({ notes: [hold, ...later] }), 0);

    state = input(state, down(hold.target, hold.timeMs));
    state = playTo(state, 1400);
    assert.equal(state.judgements[0], undefined, 'the hold is still open at 1400');

    // 2200 is the tail. Notes 1 and 2 are expired by now; the hold must resolve as well.
    state = playTo(state, 2300);
    assert.equal(state.judgements[0], 'perfect', 'contact kept to the tail keeps the head’s tier');
    assert.equal(state.judgements[1], 'miss');
    assert.equal(state.judgements[2], 'miss');
  });
});

describe('advanceTo is idempotent', () => {
  test('a repeated song time returns the identical state, so a doubled frame cannot double-judge', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    // Note 0 is at 1000 ms and expires at 1000 + 160 + 120 = 1280; 1300 is past it.
    state = playTo(state, 1300);
    assert.equal(state.counts.miss, 1);

    // The exact same call again — the object must be `===`, not merely equal.
    const repeated = advanceTo(state, 1300);
    assert.equal(repeated, state, 'a repeated instant must return the same state object');

    // And the note that expired on the first call does not expire again on a later one.
    const missed = playTo(state, 1400);
    assert.equal(missed.counts.miss, 1, 'note 0 expired exactly once');
    const again = advanceTo(missed, 1400);
    const twice = advanceTo(again, 1400);
    assert.equal(twice, again);
  });

  test('the same instant past the countdown boundary still transitions once, then is flat', () => {
    const state = session({ notes: FOUR_TAPS, countdownEndMs: 500 });
    const started = advanceTo(state, 500);
    assert.equal(started.status, 'playing');
    const again = advanceTo(started, 500);
    assert.equal(again, started);
  });

  /*
   * The countdown's exit, forced by an input — the reported "the notes fly by but I cannot hit them
   * and it does not count them as misses either".
   *
   * The transition out of `countdown` lives inside `advanceTo`, which only the route's
   * `requestAnimationFrame` tick calls. A JS thread starved badly enough to miss that tick leaves
   * the run in `countdown` while the UI runtime keeps drawing notes, and `input()` used to return
   * before judging anything at all. The player's tap was silently discarded — not claimed, not
   * counted, not missed — which is exactly the report.
   *
   * A touch carries the instant it happened, and that instant is ground truth about whether play
   * has begun: at or past `countdownEndMs`, the song is into its first note whether or not React
   * has applied the transition. So the sample promotes the status from its own instant.
   */
  test('a tap at the first note is judged even if the tick never left the countdown', () => {
    const first = note(0, { timeMs: 1000, lane: 0 });
    // The pre-roll ends 200 ms before the first note, so a tap at the note's own instant is live.
    let state = session({ notes: [first], countdownEndMs: 800 });
    assert.equal(state.status, 'countdown');

    state = input(state, tap(first.target, first.timeMs));

    assert.equal(state.status, 'playing', 'the sample that was live in time must not be discarded');
    assert.equal(state.judgements[0], 'perfect', 'and it must judge the note it was aimed at');
  });

  test('a tap inside the pre-roll is still held back, so the countdown keeps its meaning', () => {
    const first = note(0, { timeMs: 1000, lane: 0 });
    let state = session({ notes: [first], countdownEndMs: 800 });

    // Before the window closes nothing is judged — the trailing `SONG` beat is not a note.
    state = input(state, tap(first.target, 400));
    assert.equal(state.judgements[0], undefined);
    assert.equal(state.status, 'countdown', 'a pre-roll tap must not start play early');
  });

  test('promoting the status does not raise song time, so one stale stamp cannot expire the chart', () => {
    /*
     * The promotion is about which samples may be judged, not about where the song is. Advancing
     * `songTimeMs` from an input would let a single stale or bogus touch timestamp jump the session
     * clock forward and auto-miss every note in between — the exact hazard `interruptions.ts`
     * exists for, arriving through the input path instead of through a backgrounding.
     */
    const first = note(0, { timeMs: 1000, lane: 0 });
    const second = note(1, { timeMs: 1400, lane: 1 });
    let state = session({ notes: [first, second], countdownEndMs: 800 });

    // A press far in the future, aimed at nothing: it promotes play but must not move the clock.
    state = input(state, tap({ x: 0, y: 0 }, 30_000));
    assert.equal(state.status, 'playing');
    assert.equal(state.songTimeMs, 0, 'the tick owns song time; an input must not advance it');
    assert.equal(judgedCount(state), 0, 'nothing expired from the jump');
  });

  test('an up during the pre-roll is not promoted — there is no hold to release', () => {
    const first = note(0, { timeMs: 1000, lane: 0 });
    const state = session({ notes: [first], countdownEndMs: 800 });
    const released = input(state, up(first.target, 1000));
    assert.equal(released.status, 'countdown', 'a release cannot open play on its own');
  });

  test('a paused or finished run is never promoted by an input', () => {
    const first = note(0, { timeMs: 1000, lane: 0 });

    // Paused: the clock is frozen, so "past the pre-roll" may be true of the wall clock and false
    // of the song. `input` drops a paused sample whole before this question is ever asked.
    const paused = pause(session({ notes: [first], countdownEndMs: 800 }));
    assert.equal(input(paused, tap(first.target, 5000)).status, 'paused');

    // Cleared: nothing may be judged after the run is over.
    const cleared = playTo(session({ notes: [first] }), 5000);
    assert.equal(cleared.status, 'cleared');
    assert.equal(input(cleared, tap(first.target, 5000)).status, 'cleared');
  });

  test('a doubled frame and two single frames reach the same state', () => {
    const oneBigStep = playTo(playTo(session({ notes: FOUR_TAPS }), 0), 2500);
    const twoSteps = playTo(playTo(playTo(session({ notes: FOUR_TAPS }), 0), 1200), 2500);

    assert.deepEqual(twoSteps.counts, oneBigStep.counts);
    assert.equal(twoSteps.score, oneBigStep.score);
    assert.equal(twoSteps.combo, oneBigStep.combo);
    assert.equal(twoSteps.maxCombo, oneBigStep.maxCombo);
    assert.equal(twoSteps.health, oneBigStep.health);
  });
});

/* -------------------------------------------------------------------------- */
/* Hits, combo, score, accuracy                                               */
/* -------------------------------------------------------------------------- */

describe('a flawless run', () => {
  test('every note Perfect: score, accuracy, grade and stamp', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    for (const noteInstance of FOUR_TAPS) {
      state = input(state, tap(noteInstance.target, noteInstance.timeMs));
    }
    state = playTo(state, 6000);

    assert.equal(state.status, 'cleared');
    assert.deepEqual(state.counts, { perfect: 4, great: 0, good: 0, bad: 0, miss: 0 });

    const finished = result(state);
    assert.equal(finished.accuracy, 1);
    assert.equal(finished.grade, 'SS');
    assert.equal(finished.stamp, 'allPerfect');
    assert.equal(finished.outcome, 'cleared');
    assert.equal(finished.noteCount, 4);
    assert.equal(finished.maxCombo, 4);

    // Four Perfects inside the flat part of the ladder: 4 × 10000.
    assert.equal(finished.score, 40000);
  });
});

describe('accuracy is a hand-computed value for a small fixed chart', () => {
  test('one Perfect, one Great, two Misses → 0.425', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);

    // Note 0 dead on: Perfect.
    state = input(state, tap(FOUR_TAPS[0].target, FOUR_TAPS[0].timeMs));
    // Note 1 late by 50 ms: inside Great's 75, outside Perfect's 35.
    state = input(state, tap(FOUR_TAPS[1].target, FOUR_TAPS[1].timeMs + 50));
    // Notes 2 and 3 are never touched; advance past both expiries.
    state = playTo(state, 6000);

    assert.deepEqual(state.counts, { perfect: 1, great: 1, good: 0, bad: 0, miss: 2 });

    const finished = result(state);
    // (10 + 7 + 0 + 0) / (10 × 4) = 17 / 40.
    assert.equal(finished.accuracy, 0.425);
    assert.equal(finished.score, 10000 + 7000, 'Perfect at 1.0, then Great at combo 1 → still 1.0');
    assert.equal(finished.maxCombo, 2);
    assert.equal(finished.stamp, 'clear');
    assert.equal(finished.grade, 'F');
  });
});

describe('combo', () => {
  test('increments on hits, breaks on Miss and on Bad, and never exceeds the note count', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);

    state = input(state, tap(FOUR_TAPS[0].target, FOUR_TAPS[0].timeMs));
    assert.equal(state.combo, 1);
    state = input(state, tap(FOUR_TAPS[1].target, FOUR_TAPS[1].timeMs));
    assert.equal(state.combo, 2);

    // Note 2 expires: combo resets.
    state = playTo(state, FOUR_TAPS[2].timeMs + 300);
    assert.equal(state.counts.miss, 1);
    assert.equal(state.combo, 0);

    // Note 3 hit but 150 ms late: Bad — a hit that still breaks the combo.
    state = input(state, tap(FOUR_TAPS[3].target, FOUR_TAPS[3].timeMs + 150));
    assert.equal(state.counts.bad, 1);
    assert.equal(state.combo, 0, 'a Bad breaks the combo');

    state = playTo(state, 6000);
    assert.equal(result(state).maxCombo, 2);

    for (const judgement of ['perfect', 'great', 'good', 'bad', 'miss'] as const) {
      assert.ok(state.counts[judgement] <= FOUR_TAPS.length);
    }
  });

  test('the combo never exceeds the number of notes judged', () => {
    // A long run of hits: the combo can reach the note count and not pass it.
    const notes = Array.from({ length: 12 }, (_, index) => note(index));
    let state = playTo(session({ notes }), 0);
    for (const noteInstance of notes) {
      state = input(state, tap(noteInstance.target, noteInstance.timeMs));
      assert.ok(state.combo <= state.config.notes.length);
    }
    assert.equal(state.combo, 12);
    assert.equal(state.maxCombo, 12);
  });
});

/* -------------------------------------------------------------------------- */
/* Health and failure                                                         */
/* -------------------------------------------------------------------------- */

describe('health depletion fails the run', () => {
  test('the bar empties to exactly zero and the run ends once as failed', () => {
    const notes = Array.from({ length: 20 }, (_, index) => note(index, { timeMs: 1000 + index * 400 }));
    let state = playTo(session({ notes }), 0);
    state = playTo(state, 12000);

    assert.equal(state.status, 'failed');
    assert.equal(state.health, 0);
    assert.ok(state.health >= 0);

    const finished = result(state);
    assert.equal(finished.outcome, 'failed');
    assert.equal(finished.stamp, 'failed');
    assert.equal(finished.grade, 'F', 'a failure is F whatever the accuracy');
    /*
     * **The failed card describes the portion of the chart that was reached.** Notes that never
     * flew by are not misses — the reported accounting bug — so the five counts sum to the notes
     * the run actually resolved, not to the chart's length.
     *
     * Twenty notes 400 ms apart starting at 1000: the bar empties on the seventh miss
     * (`−8 × 7 = −56` from 100 after the first five are also missed; `HEALTH_DELTA` keeps it
     * binary-exact), so every note at or before that instant is judged and nothing after it is.
     */
    assert.ok(
      countedTotal(state) < notes.length,
      'the failure stamped notes the player never reached — the bug this test now pins',
    );
    assert.equal(
      countedTotal(state),
      Object.keys(state.judgements).length,
      'every judgement is counted exactly once',
    );
    assert.equal(finished.noteCount, countedTotal(state), 'the card reports notes resolved');
  });

  test('a failed run cannot lose further health or judge further notes', () => {
    const notes = Array.from({ length: 20 }, (_, index) => note(index, { timeMs: 1000 + index * 400 }));
    const failed = playTo(playTo(session({ notes }), 0), 12000);
    assert.equal(failed.status, 'failed');

    const later = playTo(failed, 20000);
    assert.equal(later.health, 0);
    assert.equal(later.counts.miss, failed.counts.miss);

    const touched = input(later, tap(notes[19].target, 20000));
    assert.equal(touched.status, 'failed');
    assert.equal(touched.counts.miss, failed.counts.miss);
  });

  test('hits refill the bar and the cap holds', () => {
    const notes = [note(0), note(1, { timeMs: 1400 }), note(2, { timeMs: 1800 })];
    let state = playTo(session({ notes }), 0);
    state = input(state, tap(notes[0].target, 1000));
    assert.equal(state.health, 100, 'a Perfect at full stays full');
  });
});

/* -------------------------------------------------------------------------- */
/* Holds                                                                      */
/* -------------------------------------------------------------------------- */

describe('a hold yields exactly one judgement', () => {
  const hold = note(0, { type: 'hold', lane: 0, timeMs: 1000, durationMs: 1000 });
  const HOLD_CHART = [hold];

  function press(headOffsetMs = 0): GameplayState {
    let state = playTo(session({ notes: HOLD_CHART }), 0);
    state = input(state, down(hold.target, hold.timeMs + headOffsetMs, 1));
    assert.equal(judgedCount(state), 0, 'a sustained hold has no verdict yet');
    return state;
  }

  test('contact kept to the tail keeps the head tier, and yields one judgement', () => {
    let state = press();
    state = playTo(state, (hold.endTimeMs ?? 0) + 10);

    assert.deepEqual(state.counts, { perfect: 1, great: 0, good: 0, bad: 0, miss: 0 });
    assert.equal(judgedCount(state), 1, 'exactly one judgement for the hold');
    assert.equal(state.combo, 1);
  });

  test('an early release downgrades exactly one tier', () => {
    let state = press();
    // Released 500 ms in: well before `endTimeMs − tolerance`, well after the minimum
    // sustain, so it is a real hold that was dropped.
    state = input(state, up(hold.target, 1500, 1));

    assert.equal(state.counts.perfect, 0);
    assert.equal(state.counts.great, 1, 'Perfect → Great, one rung');
    assert.equal(judgedCount(state), 1);
  });

  test('a release inside the tail tolerance keeps the tier', () => {
    let state = press();
    const end = hold.endTimeMs ?? 0;
    state = input(state, up(hold.target, end - HOLD_TAIL_TOLERANCE_MS + 1, 1));
    assert.equal(state.counts.perfect, 1);
  });

  test('a drop-out — releasing almost immediately — is a Miss', () => {
    let state = press();
    state = input(state, up(hold.target, 1040, 1));

    assert.equal(state.counts.miss, 1);
    assert.equal(state.counts.perfect, 0);
    assert.equal(state.combo, 0);
    assert.equal(state.health, 92, 'a Miss costs 8');
    assert.equal(judgedCount(state), 1);
  });

  test('the downgraded verdict also applies to a Great head (Great → Good)', () => {
    // Press 50 ms late: Great. Released early: Good.
    let state = press(50);
    state = input(state, up(hold.target, 1500, 1));
    assert.equal(state.counts.good, 1);
  });

  test('a hold whose head is already a Miss is judged Miss and never opened', () => {
    // Press 200 ms late: inside `bad + grace`, so it claims, but the verdict is a Miss.
    let state = playTo(session({ notes: HOLD_CHART }), 0);
    state = input(state, down(hold.target, hold.timeMs + 200, 1));
    assert.equal(state.counts.miss, 1);
    assert.equal(judgedCount(state), 1);
    assert.deepEqual(state.openHolds, {}, 'nothing to sustain');
  });

  test('every note is judged exactly once across the whole hold lifecycle', () => {
    let state = press();
    state = input(state, up(hold.target, 1500, 1));
    // Replaying the same release must not judge it again.
    state = input(state, up(hold.target, 1600, 1));
    state = playTo(state, 5000);

    assert.equal(countedTotal(state), 1);
    assert.equal(judgedCount(state), 1);
  });
});

/* -------------------------------------------------------------------------- */
/* Pointer identity                                                           */
/* -------------------------------------------------------------------------- */

describe('two pointers: a hold is not stolen by a tap', () => {
  const hold = note(0, { type: 'hold', lane: 0, timeMs: 1000, durationMs: 1200 });
  const tapNote = note(1, { type: 'tap', lane: 3, timeMs: 1400 });
  const CHART = [hold, tapNote];

  test('pointer 1 sustains the hold while pointer 2 taps another lane', () => {
    let state = playTo(session({ notes: CHART }), 0);

    state = input(state, down(hold.target, 1000, 1));
    assert.equal(state.holdPointers[1], hold.index);

    // Pointer 2 taps lane 3 at its own time.
    state = input(state, down(tapNote.target, 1400, 2));
    assert.equal(state.counts.perfect, 1, 'the tap landed');
    assert.equal(state.holdPointers[2], undefined, 'the tap did not steal the hold');
    assert.equal(state.holdPointers[1], hold.index, 'pointer 1 still owns the hold');

    // Pointer 1 keeping contact through pointer 2's tap; the tail resolves it.
    state = advanceTo(state, (hold.endTimeMs ?? 0) + 10);
    assert.equal(state.counts.perfect, 2);
    assert.equal(judgedCount(state), 2);
    assert.equal(countedTotal(state), 2);
  });

  test('a held pointer cannot claim a second note by moving onto it', () => {
    let state = playTo(session({ notes: CHART }), 0);
    state = input(state, down(hold.target, 1000, 1));
    // Pointer 1 wanders onto the tap note's target at the tap's time.
    state = input(state, move(tapNote.target, 1400, 1));
    assert.equal(state.counts.perfect, 0, 'the held pointer claimed nothing');
    assert.equal(state.holdPointers[1], hold.index);
  });

  test('releasing pointer 2 does not resolve pointer 1s hold', () => {
    let state = playTo(session({ notes: CHART }), 0);
    state = input(state, down(hold.target, 1000, 1));
    state = input(state, down(tapNote.target, 1400, 2));
    state = input(state, up(tapNote.target, 1410, 2));

    assert.equal(state.holdPointers[1], hold.index, 'the hold survived an unrelated release');
    assert.equal(judgedCount(state), 1, 'only the tap is judged so far');
  });
});

/* -------------------------------------------------------------------------- */
/* Gestures through the reducer                                               */
/* -------------------------------------------------------------------------- */

describe('gestures are enforced by the reducer, not by the input layer', () => {
  test('an outward flick is not claimed and the note expires as a Miss', () => {
    const flick = note(0, { type: 'flick', lane: 2, timeMs: 1000 });
    let state = playTo(session({ notes: [flick] }), 0);

    const axis = outward(2);
    // Landing on the target from inside it — i.e. moving outwards, away from the centre, which
    // is the wrong way for a flick now that its arrow points inward.
    state = input(state, down(offset(flick.target, axis, -50), 970, 1));
    state = input(state, move(flick.target, 1000, 1));
    assert.equal(judgedCount(state), 0, 'an outward flick claims nothing');

    state = playTo(state, 3000);
    assert.equal(state.counts.miss, 1);
  });

  test('an inward flick is claimed', () => {
    const flick = note(0, { type: 'flick', lane: 2, timeMs: 1000 });
    let state = playTo(session({ notes: [flick] }), 0);

    const axis = outward(2);
    // Landing on the target from outside it — sweeping back toward the playfield's centre.
    state = input(state, down(offset(flick.target, axis, 50), 970, 1));
    state = input(state, move(flick.target, 1000, 1));
    assert.equal(state.counts.perfect, 1);
  });

  test('a break note is rejected outside its section and accepted inside it', () => {
    const breakNote = note(0, { type: 'break', timeMs: 40000 });
    const section = { startMs: 37143, endMs: 45714 };

    // Inside the section.
    let inside = playTo(session({ notes: [breakNote], breakSection: section }), 0);
    inside = input(inside, tap(PLAYFIELD_CENTRE, breakNote.timeMs));
    assert.equal(inside.counts.perfect, 1);

    // Same touch, a song whose break section is elsewhere.
    let outside = playTo(
      session({ notes: [breakNote], breakSection: { startMs: 1000, endMs: 2000 } }),
      0,
    );
    outside = input(outside, tap(PLAYFIELD_CENTRE, breakNote.timeMs));
    assert.equal(judgedCount(outside), 0);
    outside = playTo(outside, 41000);
    assert.equal(outside.counts.miss, 1);

    // No break section at all.
    let none = playTo(session({ notes: [breakNote], breakSection: null }), 0);
    none = input(none, tap(PLAYFIELD_CENTRE, breakNote.timeMs));
    assert.equal(judgedCount(none), 0);
  });

  test('a break note scores double', () => {
    const breakNote = note(0, { type: 'break', timeMs: 40000 });
    let state = playTo(session({ notes: [breakNote], breakSection: { startMs: 37143, endMs: 45714 } }), 0);
    state = input(state, tap(PLAYFIELD_CENTRE, breakNote.timeMs));
    assert.equal(state.score, 20000, '10000 × 1.0 × 2');
  });
});

/* -------------------------------------------------------------------------- */
/* Results                                                                    */
/* -------------------------------------------------------------------------- */

describe('result()', () => {
  test('throws while the run is in flight', () => {
    const state = playTo(session({ notes: FOUR_TAPS }), 0);
    assert.throws(() => result(state), /still playing/);
  });

  test('reports the finishedAtMs the caller injected', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0, 555);
    state = advanceTo(state, 6000, 999_000);
    assert.equal(result(state).finishedAtMs, 999_000);
  });

  test('the card carries the run’s own song and difficulty', () => {
    let state = playTo(session({ notes: FOUR_TAPS, difficulty: 'normal' }), 0);
    for (const noteInstance of FOUR_TAPS) {
      state = input(state, tap(noteInstance.target, noteInstance.timeMs));
    }
    state = playTo(state, 6000);

    const finished = result(state);
    assert.equal(finished.songId, 'neon-skyline');
    assert.equal(finished.difficulty, 'normal');
    assert.equal(finished.noteCount, FOUR_TAPS.length);
    // `normal`'s Perfect window is ±55, so a dead-on input is still Perfect.
    assert.equal(finished.grade, 'SS');
  });
});

/* -------------------------------------------------------------------------- */
/* The HUD's newest judgement                                                 */
/* -------------------------------------------------------------------------- */

describe('lastJudgement names the newest resolved note, not the highest index', () => {
  test('it is absent until something is judged, then tracks each verdict', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    assert.equal(state.lastJudgement, undefined);
    assert.equal(state.lastJudgedIndex, undefined);

    state = input(state, tap(FOUR_TAPS[0].target, FOUR_TAPS[0].timeMs));
    assert.equal(state.lastJudgement, 'perfect');
    assert.equal(state.lastJudgedIndex, 0);

    // Note 1, 50 ms late: Great. The HUD must say Great, not the earlier Perfect.
    state = input(state, tap(FOUR_TAPS[1].target, FOUR_TAPS[1].timeMs + 50));
    assert.equal(state.lastJudgement, 'great');
    assert.equal(state.lastJudgedIndex, 1);
  });

  test('a hold resolved at its tail is newest even though its index is lower', () => {
    /*
     * The reason this field exists at all. `judgements` is keyed by note index, and a record's
     * numeric keys iterate in ascending order — so a hold opened at index 0 and resolved at its
     * tail *after* a tap at index 1 would report index 1 as "last" if it were derived from the
     * record. It is not derived; `resolveNote` sets it.
     */
    const hold = note(0, { type: 'hold', lane: 0, timeMs: 1000, durationMs: 1200 });
    const tapNote = note(1, { type: 'tap', lane: 3, timeMs: 1400 });

    let state = playTo(session({ notes: [hold, tapNote] }), 0);
    state = input(state, down(hold.target, hold.timeMs, 1));
    // The hold is open, so nothing has resolved for it yet.
    assert.equal(state.lastJudgement, undefined);

    // A *second* pointer taps lane 3 — pointer 1 is sustaining the hold and cannot claim
    // anything else (risk 6), so using it here would make the tap a no-op and the test would
    // pass for the wrong reason.
    state = input(state, tap(tapNote.target, tapNote.timeMs, 2));
    assert.equal(state.lastJudgedIndex, 1, 'the tap is the newest so far');

    // The hold's tail resolves at 2200 — after the tap — and becomes the newest.
    state = advanceTo(state, (hold.endTimeMs ?? 0) + 10);
    assert.equal(state.lastJudgement, 'perfect');
    assert.equal(state.lastJudgedIndex, 0, 'the hold’s low index is the newest judgement');
  });

  test('an early release records the downgraded verdict, not the head’s', () => {
    const hold = note(0, { type: 'hold', lane: 0, timeMs: 1000, durationMs: 1200 });
    let state = playTo(session({ notes: [hold] }), 0);
    state = input(state, down(hold.target, hold.timeMs, 1));
    state = input(state, up(hold.target, 1500, 1));
    assert.equal(state.lastJudgement, 'great', 'Perfect → Great, and the HUD must show Great');
  });

  test('a miss recorded by expiry becomes the newest judgement', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = input(state, tap(FOUR_TAPS[0].target, FOUR_TAPS[0].timeMs));
    // Notes 1, 2 and 3 all expire; the last one to be filed is the newest.
    state = playTo(state, FOUR_TAPS[3].timeMs + 400);
    assert.equal(state.lastJudgement, 'miss');
    assert.equal(state.lastJudgedIndex, 3);
  });

  test('a mass miss at failure still leaves a coherent newest judgement', () => {
    const notes = Array.from({ length: 20 }, (_, index) => note(index, { timeMs: 1000 + index * 400 }));
    let state = playTo(session({ notes }), 0);
    state = playTo(state, 12000);

    assert.equal(state.status, 'failed');
    // `fail()` no longer writes remaining notes as misses at all — it only closes the run — so the
    // field holds the last verdict the reducer actually resolved. A run whose every note was
    // judged is the cleared case, where this must never be `undefined`; a failed run stops at the
    // note that emptied the bar, which is always a miss or a bad.
    assert.ok(state.lastJudgement === 'miss' || state.lastJudgement === 'bad');
    assert.equal(countedTotal(state), Object.keys(state.judgements).length);
    assert.ok(countedTotal(state) <= notes.length, 'a failure cannot judge more notes than exist');
  });

  test('input after a failure does not move the newest judgement', () => {
    const notes = Array.from({ length: 20 }, (_, index) => note(index, { timeMs: 1000 + index * 400 }));
    const failed = playTo(playTo(session({ notes }), 0), 12000);
    const touched = input(failed, tap(notes[0].target, 20000));
    assert.equal(touched.lastJudgement, failed.lastJudgement);
    assert.equal(touched.lastJudgedIndex, failed.lastJudgedIndex);
  });
});

/* -------------------------------------------------------------------------- */
/* The counting invariants                                                    */
/* -------------------------------------------------------------------------- */

/**
 * A deterministic PRNG (mulberry32). Seeded, so a failing sequence is reproducible —
 * see the file header for why `Math.random` is not used.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A pseudo-random chart of `count` notes, every type represented. */
function randomChart(random: () => number, count: number): NoteInstance[] {
  const types: NoteType[] = ['tap', 'flick', 'slide', 'hold', 'break'];
  const notes: NoteInstance[] = [];
  let timeMs = 500;
  for (let index = 0; index < count; index += 1) {
    // 170–420 ms apart: frequently narrower than the ±160 Bad window, so overlapping
    // windows and out-of-order expiries are exercised rather than assumed away.
    timeMs += 170 + Math.floor(random() * 250);
    const type = types[Math.floor(random() * types.length)];
    const lane = Math.floor(random() * LANES.length) as LaneIndex;
    notes.push(
      note(index, {
        timeMs,
        lane,
        type,
        slideDir: type === 'slide' ? (random() < 0.5 ? 'outward' : 'inward') : undefined,
        durationMs: type === 'hold' ? 400 + Math.floor(random() * 800) : undefined,
      }),
    );
  }
  return notes;
}

describe('the counting invariants hold for every sequence', () => {
  test('a pseudo-random play sequence: five counts sum to the note count, exactly', () => {
    for (const seed of [1, 2, 3, 7, 11, 42, 1234, 90210]) {
      const random = mulberry32(seed);
      const notes = randomChart(random, 40);
      let state = session({ notes, breakSection: { startMs: 0, endMs: 100_000 } });

      let timeMs = 0;
      let pointerId = 1;

      // Drive the song with random frame steps and random inputs. The sequence need not
      // play well — the invariant must hold however badly it is played.
      while (timeMs < notes[notes.length - 1].timeMs + 2000) {
        timeMs += 1 + Math.floor(random() * 90);
        state = advanceTo(state, timeMs, 1_000_000 + Math.floor(timeMs));

        // Mid-run: the counts always equal the number of judged notes, and never exceed
        // the chart.
        assert.equal(countedTotal(state), judgedCount(state), `seed ${seed} at ${timeMs}`);
        assert.ok(countedTotal(state) <= notes.length, `seed ${seed} over-counted`);
        assert.equal(judgedCount(state) + pendingCount(state), notes.length);

        if (state.status !== 'playing') break;
        if (random() > 0.45) continue;

        const target = notes[Math.floor(random() * notes.length)];
        const jitter = Math.floor(random() * 400) - 200;
        const point =
          target.type === 'break'
            ? PLAYFIELD_CENTRE
            : offset(target.target, outward(target.lane), Math.floor(random() * 120) - 60);
        const sampleTime = target.timeMs + jitter;
        if (sampleTime < timeMs) continue;

        pointerId = (pointerId % 4) + 1;
        state = input(state, down(point, sampleTime, pointerId), 1_000_000 + sampleTime);
        if (random() < 0.5) {
          // Half the moves run inward (the way a flick is swept) and half outward (the way a
          // slide runs), so both accepted directions and both rejections are exercised.
          const axis = outward(target.lane);
          const direction = random() < 0.5 ? -1 : 1;
          state = input(
            state,
            move(offset(point, axis, 40 * direction), sampleTime + 30, pointerId),
            1_000_000 + sampleTime,
          );
        }
        if (random() < 0.6) {
          state = input(state, up(point, sampleTime + 60, pointerId), 1_000_000 + sampleTime);
        }
      }

      // Finish the song.
      state = advanceTo(state, notes[notes.length - 1].timeMs + 5000, 2_000_000);

      assert.ok(
        state.status === 'cleared' || state.status === 'failed',
        `seed ${seed} ended ${state.status}`,
      );

      /*
       * The invariant is **outcome-aware**, and that is the bug-fix pass's change: a cleared run
       * judged every note, a failed run judged only the ones that reached the judgement line.
       * Comparing a failure against the chart's length would demand the old behaviour — stamping
       * notes the player never saw as misses — so the assertion follows the run's own outcome.
       */
      assert.equal(
        countedTotal(state),
        Object.keys(state.judgements).length,
        `seed ${seed}: every judgement must be counted exactly once`,
      );
      assert.ok(countedTotal(state) <= notes.length, `seed ${seed}: more judgements than notes`);
      if (state.status === 'cleared') {
        assert.equal(
          countedTotal(state),
          notes.length,
          `seed ${seed}: a cleared run must account for every note`,
        );
      }

      const finished = result(state);
      const summed = Object.values(finished.judgementCounts).reduce((total, value) => total + value, 0);
      assert.equal(summed, finished.noteCount, `seed ${seed}: the card does not add up`);
    }
  });

  test('mass auto-miss still accounts for every note', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = playTo(state, 60_000);
    assert.equal(countedTotal(state), FOUR_TAPS.length);
    assert.equal(state.counts.miss, FOUR_TAPS.length);
  });

  test('a flawless run through mapping.ts samples clears the authored Expert chart', () => {
    /*
     * The milestone's playable-loop test, end to end and pure: the committed chart, resolved
     * the way the app resolves it, played by samples manufactured by the *input layer's own
     * conversion functions* rather than by hand-built `PointerSample`s.
     *
     * That is the point of the test. `session.test.ts`'s other runs prove the reducer; this one
     * proves the seam between the surface and the reducer — that a touch at a target's **stage**
     * position, converted with a real stage scale and real touch timestamps, lands inside the
     * radius and the window judgement uses. A broken `scale` direction, or a timestamp
     * conversion that never fires, breaks this test and no other.
     *
     * Every note is played, with the gesture its own type needs, because the chart is 199 notes
     * and the health bar only survives ~13 misses: a run that only hit the taps would fail on
     * health and would be testing the failure path instead of the playable one. Each gesture is
     * the *minimum* one `judgement.ts` accepts, built from the note's own lane axis — 120 design
     * px over 120 ms is 1000 px/s, which clears the flick's 900 and the slide's 250 plus its
     * 60 ms sustain.
     *
     * **The slide's direction is the subtle one.** `judgement.ts` negates the acceptance axis
     * for `slideDir: 'inward'` exactly as it does for every flick, and this chart carries four
     * of each direction (outward at 13214 / 18929 / 24643 / 30357 ms, inward at 15357 / 21071 /
     * 26786 / 32500 ms). A slide swept the wrong way is not *failed* — it expires as a `miss`,
     * and the assertion that catches it is a health or count assertion many notes later. So the
     * branch below is stated explicitly rather than left to "a slide arrives from the spawn box".
     */
    const meta = JSON.parse(
      readFileSync(new URL('../../assets/audio/songs/neon-skyline.meta.json', import.meta.url), 'utf8'),
    ) as SongMeta;
    const chart = parseChart(
      JSON.parse(readFileSync(new URL('../../charts/neon-skyline/neon-skyline.expert.json', import.meta.url), 'utf8')),
      chartTimingOf(meta),
    );
    const song = resolveSong({ meta, chart, travelMs: travelMsFor(11) });

    let state = session({
      notes: song.notes,
      breakSection: meta.breakSection === null ? null : { startMs: meta.breakSection.startMs, endMs: meta.breakSection.endMs },
      countdownEndMs: song.countdownWindow.endMs,
      // The chart's own row timeline, shifted by its offset exactly as `game.tsx` passes it. This
      // chart's timeline is one change at count 6, so the fold is the identity and this changes
      // nothing today — which is the point of passing it: the test then does not depend on that
      // fact, and a later timeline edit cannot silently invalidate the run's lane assumptions.
      rowTimeline: song.chart.rows.map(change => ({
        timeMs: change.timeMs + song.chart.offsetMs,
        count: change.count,
      })),
    });

    // A real stage: an iPhone 13 in landscape, through the app's own measurement function.
    const scale = computeStageRect(
      { width: 844, height: 390 },
      { top: 0, right: 47, bottom: 21, left: 47 },
    ).scale;

    /** One touch, converted exactly as `GameSurface` converts it: stage px in, a sample out. */
    const sampleAt = (pointerId: number, design: Point, timeMs: number, phase: 'down' | 'move'): PointerSample => {
      const stage = designPointToStage(design, scale);
      const sample = sampleFromTouch(
        { identifier: pointerId, locationX: stage.x, locationY: stage.y, timestamp: timeMs },
        phase,
        { scale, performanceNowMs: timeMs, offsetMs: 0, songTimeAt: value => value },
      );
      assert.ok(sample !== null, `no sample at ${timeMs} ms`);
      return sample;
    };

    // The countdown ends where the chart says, and play begins.
    state = advanceTo(state, song.countdownWindow.endMs, 1_000_000);
    assert.equal(state.status, 'playing');

    let pointerId = 100;
    let clockMs = song.countdownWindow.endMs;

    for (const note of song.notes) {
      pointerId += 1;
      const axis = laneUnitOutward(note.geometry);
      /** `distance` design px back along the note's lane from its target, toward the spawn box. */
      const towardSpawn = (distance: number): Point => ({
        x: note.target.x - axis.x * distance,
        y: note.target.y - axis.y * distance,
      });
      /** `distance` design px forward along the note's lane, further from the centre. */
      const awayFromCentre = (distance: number): Point => ({
        x: note.target.x + axis.x * distance,
        y: note.target.y + axis.y * distance,
      });

      const samples: PointerSample[] =
        note.type === 'hold'
          ? // A press on the head; contact is kept by simply never sending an `up`, so the
            // reducer resolves the tail at `endTimeMs` on a later `advanceTo`.
            [sampleAt(pointerId, note.target, note.timeMs, 'down')]
          : note.type === 'flick'
            ? // A flick is swept *inward*, so its finger starts past the target and comes back.
            [
                sampleAt(pointerId, awayFromCentre(120), note.timeMs - 120, 'down'),
                sampleAt(pointerId, note.target, note.timeMs, 'move'),
              ]
            : note.type === 'slide'
              ? // A slide runs along its *accepted* axis. `judgement.ts` negates the axis for
                // `slideDir: 'inward'`, so an inward slide is swept from past the target back
                // to it — exactly the flick's shape — while an outward slide starts short and
                // arrives. Getting this backwards leaves the note to expire as a miss.
                note.slideDir === 'inward'
                ? [
                    sampleAt(pointerId, awayFromCentre(120), note.timeMs - 120, 'down'),
                    sampleAt(pointerId, note.target, note.timeMs, 'move'),
                  ]
                : [
                    sampleAt(pointerId, towardSpawn(120), note.timeMs - 120, 'down'),
                    sampleAt(pointerId, note.target, note.timeMs, 'move'),
                  ]
              : // tap and break: a press on the target (the playfield centre, for a break).
                [sampleAt(pointerId, note.target, note.timeMs, 'down')];

      // Advance to just before the gesture begins, feed it, then advance onto the note.
      clockMs = advanceTo(state, Math.max(clockMs, samples[0].timeMs - 1), 1_000_000).songTimeMs;
      for (const sample of samples) {
        state = input(state, sample, 1_000_000 + sample.timeMs);
      }
      clockMs = advanceTo(state, Math.max(clockMs, note.timeMs), 1_000_000).songTimeMs;
    }

    state = advanceTo(state, meta.schema.lengthMs + 1000, 2_000_000);

    assert.equal(state.status, 'cleared', 'a chart played note for note clears');
    assert.equal(state.counts.perfect, song.notes.length, 'every note claimed dead on, once');
    assert.equal(state.counts.miss, 0, 'nothing was left to expire');
    assert.equal(state.maxCombo, song.notes.length, 'the combo ran the whole chart');

    const finished = result(state);
    assert.equal(finished.noteCount, song.notes.length);
    assert.equal(finished.outcome, 'cleared');
    assert.equal(
      Object.values(finished.judgementCounts).reduce((total, value) => total + value, 0),
      finished.noteCount,
      'the card adds up',
    );
  });

  test('the real Expert chart: a failure stops counting at the note that ended it', () => {
    // The committed chart, resolved the way the app resolves it. `playable.ts` cannot be
    // imported here (the registry `require`s an `.m4a`), so the two files it binds are
    // read directly — the same approach `chart.test.ts` uses and documents.
    const meta = JSON.parse(
      readFileSync(new URL('../../assets/audio/songs/neon-skyline.meta.json', import.meta.url), 'utf8'),
    ) as SongMeta;
    const chart = parseChart(
      JSON.parse(readFileSync(new URL('../../charts/neon-skyline/neon-skyline.expert.json', import.meta.url), 'utf8')),
      chartTimingOf(meta),
    );
    const song = resolveSong({ meta, chart, travelMs: travelMsFor(11) });
    const noteCount = song.notes.length;
    assert.equal(noteCount, 199, 'the authored Expert chart is 199 notes');

    let state = session({
      notes: song.notes,
      breakSection: meta.breakSection === null ? null : { startMs: meta.breakSection.startMs, endMs: meta.breakSection.endMs },
    });

    /*
     * Played with no input at all: everything auto-misses, the bar empties and the run fails. The
     * failure stops at the note that emptied the bar — the notes after it never flew by, so they
     * are **not** counted, which is the reported accounting bug. Before the fix this run stamped
     * all 199 as misses.
     */
    state = playTo(state, 0);
    state = playTo(state, meta.schema.lengthMs + 1000);

    assert.equal(state.status, 'failed');
    const finished = result(state);
    assert.equal(finished.outcome, 'failed');
    assert.equal(finished.stamp, 'failed');
    assert.equal(finished.grade, 'F');

    const resolved = Object.values(finished.judgementCounts).reduce((total, value) => total + value, 0);
    assert.equal(resolved, finished.noteCount, 'the card reports the notes it judged');
    assert.ok(resolved > 0, 'the run judged nothing at all, so this proves nothing');
    assert.ok(
      resolved < noteCount,
      'a failure after a handful of misses cannot have judged all 199 notes — the old bug is back',
    );
    assert.equal(
      countedTotal(state),
      Object.keys(state.judgements).length,
      'every judgement is counted exactly once',
    );
  });
});

/* -------------------------------------------------------------------------- */
/* Milestone 7: pause, restart, quit and the handoff                          */
/* -------------------------------------------------------------------------- */

describe('a paused run is frozen', () => {
  test('advanceTo returns the identical object, however far the song has run', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = pause(state);
    assert.equal(state.status, 'paused');

    const advanced = advanceTo(state, 8000);
    assert.equal(advanced, state, 'a paused run must not move its song time or judge anything');
    assert.equal(advanced.songTimeMs, 0, 'the note cursor is where the player left it');
    assert.equal(judgedCount(advanced), 0);
  });

  test('resume returns to playing without advancing the note cursor', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = playTo(state, 900); // one note claimed by nobody yet, none expired
    state = pause(state);

    const before = { time: state.songTimeMs, pending: pendingCount(state), judged: judgedCount(state) };

    const resumed = resume(state);
    assert.equal(resumed.status, 'playing');
    assert.equal(resumed.songTimeMs, before.time, 'resuming itself moves nothing');
    assert.equal(pendingCount(resumed), before.pending, 'and judges nothing');
    assert.equal(judgedCount(resumed), before.judged);
  });

  test('the gap a pause covered is not replayed: time resumes where it stopped', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = playTo(state, 900);
    state = pause(state);
    // The audio clock would now read 8000 if it were consulted; the reducer refuses.
    state = advanceTo(state, 8000);
    state = resume(state);

    // The first post-resume sample is the honest position, a little after 900.
    state = advanceTo(state, 950);
    assert.equal(state.songTimeMs, 950);
    assert.equal(judgedCount(state), 0, 'nothing expired across the pause');
  });

  test('a paused run records no trail, so a stale press cannot lend a flick its speed', () => {
    const flick = note(0, { type: 'flick', lane: 2, timeMs: 1000 });
    let state = playTo(session({ notes: [flick] }), 0);
    state = pause(state);

    // The finger lands while the menu is up. Nothing may be recorded from it.
    const paused = input(state, down(offset(flick.target, outward(2), 40), 900, 1));
    assert.equal(paused, state, 'a sample while paused is dropped whole');
    assert.deepEqual(paused.trails, {});

    state = resume(paused);
    assert.deepEqual(state.trails, {}, 'the pause left no trail behind');
  });
});

describe('a hold open at the pause instant is settled by the early-release rule', () => {
  const hold = note(0, { type: 'hold', lane: 0, timeMs: 1000, durationMs: 1000 });

  function pressAndRunTo(timeMs: number): GameplayState {
    let state = playTo(session({ notes: [hold] }), 0);
    state = input(state, down(hold.target, hold.timeMs, 1));
    return playTo(state, timeMs);
  }

  test('paused inside the tail tolerance keeps the head tier', () => {
    const end = hold.endTimeMs ?? 0;
    const state = pause(pressAndRunTo(end - HOLD_TAIL_TOLERANCE_MS + 1));

    assert.deepEqual(state.counts, { perfect: 1, great: 0, good: 0, bad: 0, miss: 0 });
    assert.deepEqual(state.openHolds, {}, 'nothing is left open across the pause');
    assert.deepEqual(state.holdPointers, {}, 'and the pointer is not still claimed');
    assert.equal(judgedCount(state), 1, 'the hold yields exactly one judgement');
  });

  test('paused after a real sustain downgrades exactly one tier', () => {
    const state = pause(pressAndRunTo(1500));
    assert.deepEqual(state.counts, { perfect: 0, great: 1, good: 0, bad: 0, miss: 0 });
    assert.deepEqual(state.openHolds, {});
  });

  test('paused almost immediately is the drop-out it is: a Miss', () => {
    const state = pause(pressAndRunTo(1050));
    assert.deepEqual(state.counts, { perfect: 0, great: 0, good: 0, bad: 0, miss: 1 });
    assert.equal(state.health, 92);
  });

  test('a hold that never opened survives the pause untouched, and is judged once after it', () => {
    let state = playTo(session({ notes: [hold] }), 0);
    const paused = pause(state);
    assert.deepEqual(paused.openHolds, {}, 'no hold was open, so nothing was settled');

    state = resume(paused);
    state = input(state, down(hold.target, hold.timeMs, 1));
    state = playTo(state, (hold.endTimeMs ?? 0) + 10);
    assert.equal(countedTotal(state), 1);
  });
});

describe('endSession is the one way out', () => {
  test('handoff on a cleared run produces the card and points at results', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    for (const noteInstance of FOUR_TAPS) {
      state = input(state, tap(noteInstance.target, noteInstance.timeMs));
    }
    state = playTo(state, 6000, 444_000);
    assert.equal(state.status, 'cleared');

    const end = endSession(state, 'handoff');
    assert.equal(end.next, 'results');
    assert.ok(end.result !== null);
    assert.equal(end.result.outcome, 'cleared');
    assert.equal(end.result.stamp, 'allPerfect');
    assert.equal(end.result.finishedAtMs, 444_000, 'the caller’s wall clock reaches the card');
  });

  test('handoff on a failed run is F / failed, and the card does not change on a second ask', () => {
    const notes = Array.from({ length: 20 }, (_, index) => note(index, { timeMs: 1000 + index * 400 }));
    const failed = playTo(playTo(session({ notes }), 0), 12000);
    assert.equal(failed.status, 'failed');

    const first = endSession(failed, 'handoff', 777_000);
    const second = endSession(failed, 'handoff', 999_000);

    assert.equal(first.next, 'results');
    assert.ok(first.result !== null && second.result !== null);
    assert.equal(first.result.outcome, 'failed');
    assert.equal(first.result.grade, 'F');
    assert.equal(first.result.stamp, 'failed');
    assert.deepEqual(second.result, first.result, 'a repeated handoff is the same card');
    // The card reports the notes the run actually judged, so a failure is a **partial** card —
    // `fail()` no longer stamps the notes the player never reached (the reported bug). The
    // arithmetic still holds: every judgement is counted exactly once.
    assert.equal(
      countedTotal(first.state),
      Object.keys(first.state.judgements).length,
      'every judgement is counted exactly once',
    );
    assert.equal(first.result.noteCount, countedTotal(first.state), 'the card reports notes judged');
    assert.ok(
      countedTotal(first.state) < notes.length,
      'the failure judged notes the player never reached',
    );
  });

  test('handoff on a run that is still in flight throws, naming the status', () => {
    const playing = playTo(session({ notes: FOUR_TAPS }), 0);
    assert.throws(() => endSession(playing, 'handoff'), /still playing/);

    const paused = pause(playing);
    assert.throws(() => endSession(paused, 'handoff'), /still paused/);
  });

  test('restart returns a pristine countdown run with the same chart and no card', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = playTo(state, 6000);
    assert.equal(state.status, 'cleared');

    const end = endSession(state, 'restart');
    assert.equal(end.next, 'game');
    assert.equal(end.result, null, 'a restart is not a finish');

    assert.equal(end.state.status, 'countdown');
    assert.equal(end.state.songTimeMs, 0);
    assert.equal(judgedCount(end.state), 0);
    assert.equal(end.state.score, 0);
    assert.equal(end.state.maxCombo, 0);
    assert.deepEqual(end.state.counts, { perfect: 0, great: 0, good: 0, bad: 0, miss: 0 });
    assert.equal(end.state.finishedAtMs, undefined);

    // The same chart, not a copy of its state: `notes` is the configuration's identity.
    assert.equal(end.state.config.notes, state.config.notes);
    assert.equal(end.state.config.songId, state.config.songId);
    assert.equal(end.state.config.difficulty, state.config.difficulty);
    assert.equal(end.state.config.countdownEndMs, state.config.countdownEndMs);
  });

  test('restarting twice in a row stays pristine, so a doubled command cannot double-count', () => {
    const played = playTo(session({ notes: FOUR_TAPS }), 0);
    const once = endSession(played, 'restart');
    const twice = endSession(once.state, 'restart');

    assert.equal(twice.state.status, 'countdown');
    assert.equal(judgedCount(twice.state), 0);
    assert.equal(countedTotal(twice.state), 0);
    assert.equal(twice.result, null);
    assert.equal(twice.next, 'game');
  });

  test('quit mid-song yields no result object and leaves the run alone', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = input(state, tap(FOUR_TAPS[0].target, FOUR_TAPS[0].timeMs));

    const end = endSession(state, 'quit');
    assert.equal(end.result, null, 'a quit is not a result');
    assert.equal(end.next, 'select');
    assert.equal(end.state, state, 'and nothing about the run is rewritten on the way out');
    // The quit path cannot have produced a card: `result()` still refuses the live run.
    assert.throws(() => result(end.state), /still playing/);
  });
});

describe('session.ts and sessionStore.ts stay importable by node --test', () => {
  test('neither imports React Native, Skia, expo, or the asset registry', () => {
    // Two claims at once. The engine's Node-testability rule (phase-3 plan decision 1)
    // depends on the first, and the second is what proves the audio teardown is not
    // hiding in the pure module: `player.remove()` belongs to `useSongClock`, and a
    // module that cannot import `expo-audio` cannot be a second caller.
    for (const file of ['./session.ts', './sessionStore.ts']) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      const imports = Array.from(source.matchAll(/^import\s.+?from\s+'([^']+)';$/gms)).map(match => match[1]);

      assert.ok(imports.length > 0, `${file}: the import scan found nothing — the pattern is wrong`);
      for (const specifier of imports) {
        assert.ok(
          !/react-native|@shopify\/react-native-skia|expo-/.test(specifier),
          `${file} imports ${specifier}; it must stay importable by node --test`,
        );
        assert.ok(
          !/assets\/registry/.test(specifier),
          `${file} must not reach the asset registry — it require()s .png/.m4a`,
        );
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* The diagnostics observations                                               */
/* -------------------------------------------------------------------------- */

/**
 * Milestone 8 adds two additive fields to the state — `lastJudgedTiming` and
 * `lateInputCount` — and these tests are the reducer's half of the overlay's evidence.
 *
 * The rules they pin are the ones that would quietly corrupt the tuning numbers:
 *
 * - the delta is **signed** (`input − note`), so a late input is positive;
 * - an **auto-miss carries no delta**, because inventing one would pull the mean toward
 *   "early" by exactly the amount the player never played;
 * - a **hold's delta is its head's press**, not its tail's resolve instant, or every
 *   hold would read uniformly early;
 * - `lateInputCount` counts inputs that found their note already missed, and nothing
 *   else.
 */
describe('the diagnostics observations', () => {
  test('a judged note records the signed delta, positive when late', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);

    state = input(state, tap(FOUR_TAPS[0].target, FOUR_TAPS[0].timeMs));
    assert.deepEqual(state.lastJudgedTiming, {
      noteIndex: 0,
      type: 'tap',
      judgement: 'perfect',
      deltaMs: 0,
    });

    // 50 ms after the note: Great, and the delta keeps the sign.
    state = input(state, tap(FOUR_TAPS[1].target, FOUR_TAPS[1].timeMs + 50));
    assert.equal(state.lastJudgedTiming?.deltaMs, 50);
    assert.equal(state.lastJudgedTiming?.judgement, 'great');

    // 20 ms before the next: still a hit, and the delta is negative.
    state = input(state, tap(FOUR_TAPS[2].target, FOUR_TAPS[2].timeMs - 20));
    assert.equal(state.lastJudgedTiming?.deltaMs, -20);
  });

  test('an auto-miss records no delta, and clears the previous note’s', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = input(state, tap(FOUR_TAPS[0].target, FOUR_TAPS[0].timeMs));
    assert.equal(state.lastJudgedTiming?.noteIndex, 0);

    // Notes 1 and 2 expire with no input; the last one filed is a miss with nothing to
    // measure. Leaving note 0's delta in place would attribute it to note 2.
    state = playTo(state, FOUR_TAPS[2].timeMs + 400);
    assert.equal(state.lastJudgement, 'miss');
    assert.equal(state.lastJudgedTiming, undefined);
  });

  test('a hold’s delta is its head’s press, not its tail’s resolve instant', () => {
    const hold = note(0, { type: 'hold', lane: 0, timeMs: 1000, durationMs: 1200 });

    // Pressed 10 ms late, contact kept to the tail.
    let state = playTo(session({ notes: [hold] }), 0);
    state = input(state, down(hold.target, hold.timeMs + 10, 1));
    assert.equal(state.lastJudgedTiming, undefined, 'an open hold has no verdict yet');

    state = advanceTo(state, (hold.endTimeMs ?? 0) + 10);
    assert.equal(state.lastJudgement, 'perfect');
    assert.equal(
      state.lastJudgedTiming?.deltaMs,
      10,
      'the press, not endTimeMs + 10 − timeMs (which would be 1210)',
    );
  });

  test('a hold released early keeps the press’s delta, not the release’s', () => {
    const hold = note(0, { type: 'hold', lane: 0, timeMs: 1000, durationMs: 1200 });

    let state = playTo(session({ notes: [hold] }), 0);
    state = input(state, down(hold.target, hold.timeMs - 5, 1));
    state = input(state, up(hold.target, 1500, 1));

    assert.equal(state.lastJudgement, 'great', 'downgraded one tier');
    assert.equal(state.lastJudgedTiming?.deltaMs, -5);
  });

  test('a note judged late by an input still records its delta', () => {
    // 200 ms late on Expert is past the Bad window (160) but inside the grace, so the
    // input wins the race with the clock and is judged `miss` — with a delta, because an
    // input really did arrive.
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = input(state, tap(FOUR_TAPS[0].target, FOUR_TAPS[0].timeMs + 200));

    assert.equal(state.lastJudgement, 'miss');
    assert.equal(state.lastJudgedTiming?.deltaMs, 200);
  });

  test('lateInputCount starts at zero and stays zero for inputs that were on time', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    assert.equal(state.lateInputCount, 0);

    state = input(state, tap(FOUR_TAPS[0].target, FOUR_TAPS[0].timeMs));
    assert.equal(state.lateInputCount, 0);
  });

  test('lateInputCount counts an input that arrived after its note was missed', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);

    // Let note 0 expire: `bad + grace` = 160 + 120 = 280 ms after its time.
    state = playTo(state, FOUR_TAPS[0].timeMs + 400);
    assert.equal(state.judgements[0], 'miss');
    assert.equal(state.lateInputCount, 0, 'the expiry itself is not a late input');

    // A press lands where that note was, at an instant that would have claimed it had it
    // arrived on time. The note is already gone; the input was late.
    state = input(state, tap(FOUR_TAPS[0].target, FOUR_TAPS[0].timeMs + 150));
    assert.equal(state.lateInputCount, 1);
  });

  /*
   * The overload case this grace exists for, as a reducer test.
   *
   * The sequence is the reported one: a frame stalls, the tick jumps, the note's window
   * closes inside that gap, and the player's tap — which landed *on time* but is delivered
   * on the next turn of the JS thread — arrives to find the note already expired. With a
   * 40 ms grace a single 80 ms stalled frame plus handler latency lost that race, which is
   * why a tap at the right instant scored nothing while the note flew by apparently
   * unjudged.
   */
  test('a tap delivered after a stalled frame still claims its note', () => {
    const head = FOUR_TAPS[0];
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    let previous = state.songTimeMs;

    // An 80 ms frame gap: the tick jumps past the note's Bad window in one call.
    for (const step of [40, 80]) {
      const next = advanceTo(state, head.timeMs + 160 + step);
      const jumped = next.songTimeMs - previous;
      assert.equal(jumped, head.timeMs + 160 + step - previous, 'the tick moved by the whole gap');
      previous = next.songTimeMs;
      state = next;
    }
    assert.equal(state.judgements[head.index], undefined, 'the note survives its own Bad window');

    // The tap, delivered late, still carries its own on-time instant. Inside the Bad
    // window is a real hit — not a miss, and not a lost note.
    state = input(state, tap(head.target, head.timeMs + 40));
    assert.equal(state.judgements[head.index], 'great', 'a tap 40 ms late is a Great on Expert');
    assert.equal(state.lateInputCount, 0, 'the input was not late: the note was still there');
  });

  test('the grace is still finite: a note nobody claims auto-misses on time', () => {
    const head = FOUR_TAPS[0];
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = playTo(state, head.timeMs + 160 + MISS_GRACE_MS + 1);
    assert.equal(state.judgements[head.index], 'miss', 'the deferral cannot wedge a run');

    // And a tap after that is too late even for the grace, so it is counted as late input.
    state = input(state, tap(head.target, head.timeMs + 40));
    assert.equal(state.lateInputCount, 1, 'the input arrived to find the note gone');
  });

  test('lateInputCount does not count a press near nothing', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = playTo(state, FOUR_TAPS[0].timeMs + 400);

    // Far from every missed note, and far from every pending one.
    state = input(state, tap({ x: 0, y: 0 }, FOUR_TAPS[0].timeMs + 150));
    assert.equal(state.lateInputCount, 0);
  });

  test('a move stream does not multiply the late-input count', () => {
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = playTo(state, FOUR_TAPS[0].timeMs + 400);

    // A flick's move samples arrive at ~100 Hz; counting each one would report a hundred
    // late inputs for a single late gesture.
    for (let step = 0; step < 5; step += 1) {
      state = input(state, move(FOUR_TAPS[0].target, FOUR_TAPS[0].timeMs + 150 + step));
    }
    assert.equal(state.lateInputCount, 0);

    state = input(state, tap(FOUR_TAPS[0].target, FOUR_TAPS[0].timeMs + 150));
    assert.equal(state.lateInputCount, 1);
  });

  test('the observation fields change no judgement, score or count', () => {
    /*
     * The load-bearing claim: milestone 8 observes the reducer and does not touch it. A
     * run played identically must produce the same card whether or not the new fields
     * exist — and the counting invariant is the strongest statement of that.
     */
    let state = playTo(session({ notes: FOUR_TAPS }), 0);
    state = input(state, tap(FOUR_TAPS[0].target, FOUR_TAPS[0].timeMs + 30));
    state = input(state, tap(FOUR_TAPS[1].target, FOUR_TAPS[1].timeMs - 10));
    state = playTo(state, 6000);

    assert.equal(state.status, 'cleared');
    assert.equal(countedTotal(state), FOUR_TAPS.length);
    assert.equal(judgedCount(state), FOUR_TAPS.length);
    assert.equal(result(state).noteCount, FOUR_TAPS.length);
  });
});

/* -------------------------------------------------------------------------- */
/* Rows — the up/down slide                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The row model in the reducer, tested against the quote it implements.
 *
 * The session is where the quote's two halves meet: a swipe **claims** a charted change, and a
 * change nobody claimed simply never enters the history — which is the compression. So these tests
 * are about ownership rather than arithmetic: `lanes.test.ts` pins the fold, and this pins which
 * samples are allowed to cause it.
 */
describe('lane changes — a swipe claims a charted change, a miss leaves the chart folded', () => {
  /** Two rows, then three 10 s in. The quote's own example. */
  const TIMELINE = [
    { timeMs: 0, count: 2 },
    { timeMs: 10000, count: 3 },
  ];

  /** A note per lane at 1 s intervals, the last two in the lane the change adds. */
  const ROW_NOTES: NoteInstance[] = [
    note(0, { timeMs: 1000, lane: 0 }),
    note(1, { timeMs: 2000, lane: 1 }),
    note(2, { timeMs: 12000, lane: 2 }),
    note(3, { timeMs: 13000, lane: 2 }),
  ];

  const rowsSession = () => session({ notes: ROW_NOTES, rowTimeline: TIMELINE });

  /** A pointer trail: a fast vertical sweep of `dy` design px over ~60 ms, from `origin`. */
  function sweep(
    state: GameplayState,
    dy: number,
    timeMs: number,
    pointerId = 1,
    origin: Point = { x: 800, y: 480 },
  ): GameplayState {
    let next = input(state, down(origin, timeMs, pointerId));
    for (let step = 1; step <= 5; step += 1) {
      next = input(next, move({ x: origin.x, y: origin.y + (dy * step) / 5 }, timeMs + step * 12, pointerId));
    }
    return next;
  }

  test('a run opens in the timeline’s first count, with that change already claimed', () => {
    // A player does not slide to reach the count the song starts in, and treating the opening
    // change as pending would make the song's first instant a gesture.
    const state = rowsSession();
    assert.equal(rowCount(state), 2);
    assert.deepEqual(state.claimedRowChanges, [0]);
    assert.deepEqual(state.rowHistory, [{ timeMs: 0, count: 2 }]);
  });

  test('a run with no timeline is every lane, and folds nothing', () => {
    // The compatibility claim: a pre-v2 chart plays byte-identically.
    const plain = session({ notes: ROW_NOTES });
    assert.equal(rowCount(plain), LANES.length);
    assert.deepEqual(
      plain.notes.map(n => n.geometry),
      ROW_NOTES.map(n => n.geometry),
    );
  });

  test('an up swipe inside the window claims the change, and the lane arrives at the change', () => {
    let state = playTo(rowsSession(), 9800);
    assert.equal(rowCount(state), 2);

    // The window leads the change, so the swipe lands *before* 10 000 ms.
    state = sweep(state, -300, 9800);
    assert.deepEqual(state.claimedRowChanges, [0, 1]);
    // The claim is recorded at the change's **authored** instant, not the swipe's — so two players
    // who make the same change hold identical histories however far apart their fingers landed.
    assert.deepEqual(state.rowHistory, [
      { timeMs: 0, count: 2 },
      { timeMs: 10000, count: 3 },
    ]);
    // Claiming early does not raise the count early: the count is a property of *time*, so it
    // arrives when the chart says it does and not a frame before.
    assert.equal(rowCount(state), 2);

    state = playTo(state, 10000);
    assert.equal(rowCount(state), 3);
  });

  test('a claimed change leaves the chart unfolded: the new lane keeps its notes', () => {
    // The fold is applied over the whole timeline at claim time, so this holds at the swipe's
    // instant rather than only after the change has passed.
    let state = playTo(rowsSession(), 9800);
    state = sweep(state, -300, 9800);

    // Notes 2 and 3 were authored in lane 2 — live once the change takes effect, so they stay there.
    assert.equal(state.notes[2].geometry, LANES[2]);
    assert.equal(state.notes[3].geometry, LANES[2]);
    // And the lane the player already had is untouched, which is the prefix property.
    assert.equal(state.notes[0].geometry, LANES[0]);
    assert.equal(state.notes[1].geometry, LANES[1]);
  });

  test('a missed change folds the new lane’s notes onto the open lane on its own side', () => {
    // No swipe at all: the player stays in two lanes, and the notes that would have used lane 2
    // fold onto the only open lane on that side — the quote's example, end to end. The fold is
    // geometric now (`lanes.ts#foldLane`), so the reason is the same-side rule rather than index
    // arithmetic; with this live set the two happen to agree on lane 0.
    const state = playTo(rowsSession(), 11000);

    assert.equal(rowCount(state), 2, 'a missed change is not a failure and does not move the count');
    assert.deepEqual(state.claimedRowChanges, [0]);
    assert.equal(state.notes[2].geometry, LANES[0], 'the open lane on lane 2’s side is lane 0');
    assert.equal(state.notes[3].geometry, LANES[0]);
    // The authored lane is kept, so a judgement can still report what the chart asked for.
    assert.equal(state.notes[2].lane, 2);
  });

  test('the fold is idempotent across repeated frames at the same instant', () => {
    // `advanceTo` is idempotent and returns the identical object; the fold must not disagree.
    const state = playTo(rowsSession(), 11000);
    assert.equal(playTo(state, 11000), state);
    assert.equal(playTo(state, 11000).notes[2].geometry, LANES[0]);
  });

  test('a swipe after the change claims nothing — the count has already taken effect', () => {
    // The window closes *on* the change. A trailing window would let a late claim append a history
    // entry at the authored instant and re-lane notes the player had already seen, so it is the
    // property under test rather than an arbitrary boundary.
    for (const late of [10001, 10500, 10800]) {
      let state = playTo(rowsSession(), late);
      state = sweep(state, -300, late);
      assert.equal(rowCount(state), 2, `a swipe at ${late} ms must not change the count`);
      assert.deepEqual(state.claimedRowChanges, [0], `a swipe at ${late} ms must claim nothing`);
    }
  });

  test('a swipe before the window opens claims nothing', () => {
    // The window opens 700 ms before the change; 800 ms before it there is nothing to claim.
    let state = playTo(rowsSession(), 9200);
    state = sweep(state, -300, 9200);
    assert.deepEqual(state.claimedRowChanges, [0]);
  });

  test('a swipe in the wrong direction claims nothing, and the change stays claimable', () => {
    // A down swipe during an up change is not "the change in the wrong direction": there is
    // nothing to claim, and treating it as one would let a player skip the mechanic.
    let state = playTo(rowsSession(), 9800);
    state = sweep(state, 300, 9800);
    assert.deepEqual(state.claimedRowChanges, [0]);
    assert.equal(rowCount(playTo(state, 10000)), 2);

    // And the correct swipe still works afterwards, inside the same window.
    state = sweep(state, -300, 9900);
    assert.equal(rowCount(playTo(state, 10000)), 3);
  });

  test('a change can only be claimed once', () => {
    let state = playTo(rowsSession(), 9700);
    state = sweep(state, -300, 9700);
    const claimed = state.claimedRowChanges.length;

    state = sweep(state, -300, 9900, 2);
    assert.equal(state.claimedRowChanges.length, claimed);
    assert.equal(rowCount(playTo(state, 10000)), 3);
  });

  test('a diagonal slide is not a row change — the note gesture wins', () => {
    let state = playTo(rowsSession(), 9800);
    // 300 px vertical against 250 px horizontal is inside the 2:1 band: a lane slide, not a row swipe.
    const point = { x: 800, y: 480 };
    state = input(state, down(point, 9800, 1));
    for (let step = 1; step <= 5; step += 1) {
      state = input(state, move({ x: 800 + (250 * step) / 5, y: 480 - (300 * step) / 5 }, 9800 + step * 12));
    }
    assert.deepEqual(state.claimedRowChanges, [0]);
  });

  test('a slow drag is not a row change', () => {
    let state = playTo(rowsSession(), 9000);
    const point = { x: 800, y: 480 };
    state = input(state, down(point, 9000));
    for (let step = 1; step <= 5; step += 1) {
      // 300 px over 1000 ms is far under 700 px/s.
      state = input(state, move({ x: 800, y: 480 - (300 * step) / 5 }, 9000 + step * 200));
    }
    assert.deepEqual(state.claimedRowChanges, [0]);
  });

  test('a sample that claims a note never becomes a row change', () => {
    /*
     * Claim order is load-bearing. A note at 10 000 ms in lane 0 is pressed inside the row
     * change's window with a fast upward sweep that would otherwise satisfy the recogniser; the
     * note must win, because a slide up a lane is a note gesture and a row change is only what a
     * *spare* sample means.
     */
    const atChange = note(0, { timeMs: 10000, lane: 0 });
    let state = playTo(session({ notes: [atChange], rowTimeline: TIMELINE }), 9930);
    // The sweep starts **on the note's target**, which is what makes it a gesture that could have
    // hit the note rather than one that merely shares an instant with it. It runs 9930 → 9990, so
    // every sample is inside the change's window.
    state = sweep(state, -300, 9930, 1, atChange.target);

    assert.equal(state.judgements[0] !== undefined, true, 'the note must be judged');
    assert.deepEqual(state.claimedRowChanges, [0], 'and the row change must not have been claimed');
  });

  test('the folds keep the judgement-count invariant intact', () => {
    // A fold re-lanes; it must never add, drop or renumber a note, or `result()` would throw.
    let state = playTo(rowsSession(), 9800);
    state = sweep(state, -300, 9800);
    state = playTo(state, 20000);

    assert.equal(state.status, 'cleared');
    assert.equal(countedTotal(state), ROW_NOTES.length);
    assert.equal(result(state).noteCount, ROW_NOTES.length);
    assert.deepEqual(
      state.notes.map(n => n.index),
      ROW_NOTES.map(n => n.index),
    );
  });

  test('two players who miss the same change hold byte-identical notes', () => {
    // The quote's requirement, at the level a run actually experiences it.
    const playerA = playTo(rowsSession(), 14000);
    const playerB = playTo(rowsSession(), 14000);
    assert.equal(JSON.stringify(playerA.notes), JSON.stringify(playerB.notes));
  });

  test('two players who make the same change hold byte-identical notes', () => {
    // The other half of the quote's promise, and the stronger one: the history records the
    // *authored* instant, so where the finger landed cannot leak into the chart.
    const makeIt = (swipeAt: number) => {
      let state = playTo(rowsSession(), swipeAt);
      state = sweep(state, -300, swipeAt);
      return playTo(state, 14000);
    };
    assert.equal(JSON.stringify(makeIt(9500).notes), JSON.stringify(makeIt(9950).notes));
  });

  test('a player who makes the change holds different notes from one who missed it', () => {
    const missed = playTo(rowsSession(), 14000);
    let claimed = playTo(rowsSession(), 9800);
    claimed = sweep(claimed, -300, 9800);
    claimed = playTo(claimed, 14000);

    assert.notEqual(JSON.stringify(missed.notes), JSON.stringify(claimed.notes));
    // And specifically: only the lanes the change added differ.
    const moved = missed.notes.filter((resolved, index) => resolved.geometry !== claimed.notes[index].geometry);
    for (const resolved of moved) assert.ok(resolved.lane >= 2, `note ${resolved.index} must not have moved`);
    assert.ok(moved.length > 0);
  });

  test('restart re-seeds the history from the chart, not from the previous run', () => {
    let state = playTo(rowsSession(), 9800);
    state = sweep(state, -300, 9800);
    state = playTo(state, 10000);
    assert.equal(rowCount(state), 3);

    const restarted = restart(state);
    assert.equal(rowCount(restarted), 2);
    assert.deepEqual(restarted.claimedRowChanges, [0]);
    assert.deepEqual(restarted.rowHistory, [{ timeMs: 0, count: 2 }]);
  });

  test('a paused run records no swipe', () => {
    let state = playTo(rowsSession(), 9800);
    state = pause(state);
    const before = state.claimedRowChanges.length;

    state = sweep(state, -300, 9800);
    assert.equal(state.claimedRowChanges.length, before);
  });

  test('activeLaneIndicesFor reports the lanes the player has, in LANE_ORDER order', () => {
    // A prefix of `LANE_ORDER` only for as long as schema v2's bridge lasts (`laneSetForCount`);
    // the accessor reports membership, so phase 4's arbitrary sets already work here.
    const state = rowsSession();
    assert.deepEqual(activeLaneIndicesFor(state), [0, 1]);

    let claimed = playTo(rowsSession(), 9800);
    claimed = sweep(claimed, -300, 9800);
    claimed = playTo(claimed, 10000);
    assert.deepEqual(activeLaneIndicesFor(claimed), [0, 1, 2]);
  });
});
