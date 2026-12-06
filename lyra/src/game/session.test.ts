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

import { NOTE_TYPES, type SongMeta } from '@/assets/types';
import { parseChart } from '@/game/chart';
import {
  LANES,
  LANE_ORDER,
  PLAYFIELD_CENTRE,
  gameplayLayout,
  hitTargetCentre,
  laneById,
  laneUnitOutward,
  type LaneId,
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
  lanePictureOf,
  laneSignatureOf,
  laneTargetStates,
  pause,
  pendingCount,
  restart,
  result,
  resume,
  start,
  type GameplayState,
  type SessionInit,
} from '@/game/session';
import { chartTimingOf, resolveSong } from '@/game/song';
import { laneSetOf, laneStatesAt, refoldChange } from '@/game/lanes';
import type { PointerSample } from '@/game/judgement';
import { HOLD_TAIL_GRACE_MS, HOLD_TAIL_TOLERANCE_MS, LANE_CHANGE_TAIL_GRACE_MS, MISS_GRACE_MS, NOTE_SPEED_DEFAULT, judgementWindowsFor, travelMsFor } from '@/game/tuning';
import type { NoteInstance } from '@/game/types';
import type { NoteType } from '@/assets/types';
import { designPointToStage, sampleFromTouch } from '@/input/mapping';
import { computeStageRect } from '@/ui/stageMetrics';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

type NoteOptions = {
  timeMs?: number;
  lane?: LaneId;
  type?: NoteType;
  toLane?: LaneId;
  durationMs?: number;
};

/** A `NoteInstance` shaped the way `song.ts` resolves one. */
function note(index: number, options: NoteOptions = {}): NoteInstance {
  // Spread over however many lanes the geometry has rather than a literal four: the six-lane
  // layout should flow through these fixtures without a second edit, and `LANE_ORDER` is what
  // the chart format's own ids are derived from.
  const laneId = options.lane ?? LANE_ORDER[index % LANE_ORDER.length];
  const type = options.type ?? 'tap';
  const geometry = laneById(laneId);
  const resolved: NoteInstance = {
    index,
    timeMs: options.timeMs ?? 1000 + index * 400,
    lane: laneId,
    type,
    geometry,
    target: type === 'break' ? PLAYFIELD_CENTRE : hitTargetCentre(geometry),
  };
  if (options.toLane !== undefined) resolved.toLane = options.toLane;
  if (type === 'hold' || type === 'laneChange') {
    resolved.endTimeMs = resolved.timeMs + (options.durationMs ?? 1000);
  }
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
function outward(laneId: LaneId): Point {
  const lane = laneById(laneId);
  const length = Math.hypot(lane.to.x - lane.from.x, lane.to.y - lane.from.y);
  return { x: (lane.to.x - lane.from.x) / length, y: (lane.to.y - lane.from.y) / length };
}

function offset(origin: Point, direction: Point, distance: number): Point {
  return { x: origin.x + direction.x * distance, y: origin.y + direction.y * distance };
}

/** A point `fraction` of the way from `from` to `to` — a drag's position along its chord. */
function chordPoint(from: Point, to: Point, fraction: number): Point {
  return { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction };
}

/** Feed a list of samples to the reducer in order. */
function feed(state: GameplayState, samples: readonly PointerSample[]): GameplayState {
  return samples.reduce((accumulated, sample) => input(accumulated, sample), state);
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
    const hold = note(0, { type: 'hold', lane: 'upperLeft', timeMs: 1000, durationMs: 1200 });
    const later = [note(1, { timeMs: 1400 }), note(2, { timeMs: 1800 })];
    let state = playTo(session({ notes: [hold, ...later] }), 0);

    state = input(state, down(hold.target, hold.timeMs));
    state = playTo(state, 1400);
    assert.equal(state.judgements[0], undefined, 'the hold is still open at 1400');

    // 2200 is the tail; the clock gives it `HOLD_TAIL_GRACE_MS` more for a late `up`. Notes 1 and 2
    // are expired by now; the hold must resolve as well.
    state = playTo(state, 2300 + HOLD_TAIL_GRACE_MS);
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
    const first = note(0, { timeMs: 1000, lane: 'upperLeft' });
    // The pre-roll ends 200 ms before the first note, so a tap at the note's own instant is live.
    let state = session({ notes: [first], countdownEndMs: 800 });
    assert.equal(state.status, 'countdown');

    state = input(state, tap(first.target, first.timeMs));

    assert.equal(state.status, 'playing', 'the sample that was live in time must not be discarded');
    assert.equal(state.judgements[0], 'perfect', 'and it must judge the note it was aimed at');
  });

  test('a tap inside the pre-roll is still held back, so the countdown keeps its meaning', () => {
    const first = note(0, { timeMs: 1000, lane: 'upperLeft' });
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
    const first = note(0, { timeMs: 1000, lane: 'upperLeft' });
    const second = note(1, { timeMs: 1400, lane: 'upperRight' });
    let state = session({ notes: [first, second], countdownEndMs: 800 });

    // A press far in the future, aimed at nothing: it promotes play but must not move the clock.
    state = input(state, tap({ x: 0, y: 0 }, 30_000));
    assert.equal(state.status, 'playing');
    assert.equal(state.songTimeMs, 0, 'the tick owns song time; an input must not advance it');
    assert.equal(judgedCount(state), 0, 'nothing expired from the jump');
  });

  test('an up during the pre-roll is not promoted — there is no hold to release', () => {
    const first = note(0, { timeMs: 1000, lane: 'upperLeft' });
    const state = session({ notes: [first], countdownEndMs: 800 });
    const released = input(state, up(first.target, 1000));
    assert.equal(released.status, 'countdown', 'a release cannot open play on its own');
  });

  test('a paused or finished run is never promoted by an input', () => {
    const first = note(0, { timeMs: 1000, lane: 'upperLeft' });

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
    // 42.5 % lands in the `C` band (35–55 %) — under the old `D ≥ 70` ladder it was `F`,
    // which was the defect: a completed song graded as a failure. See
    // `tuning.ts#GRADE_THRESHOLDS_TENTHS`.
    assert.equal(finished.grade, 'C');
  });
});

/* -------------------------------------------------------------------------- */
/* A completed chart cannot fail                                              */
/* -------------------------------------------------------------------------- */

/*
 * The invariant this block exists to establish: **a run that has judged every note in the chart is
 * `cleared`, whatever the health bar reads.**
 *
 * It used to be reachable, and as an ordinary bug rather than a hypothetical one. The failure
 * branch in `resolveNote` ran unconditionally on the state being produced, while `advanceTo`'s
 * completion check ran after the event loop — so a Miss that emptied the bar on the chart's **last**
 * note failed a run that had already judged everything. The card read `outcome: 'failed'`,
 * `grade: 'F'`, `stamp: 'failed'` and paid 0 coins, for a player who finished the song.
 *
 * Each case below is built with the same arithmetic so the depletion is exact rather than
 * approximate: `HEALTH_DELTA.miss` is `−8` and the bar holds 100, so **twelve** auto-missed notes
 * leave it at exactly 4 and a thirteenth Miss takes it to exactly 0 (the values are binary-exact —
 * `health.test.ts` leans on the same fact).
 */
describe('a completed chart cannot fail', () => {
  /** `count` taps a second apart from 1000 ms, so each auto-misses in turn. */
  function missTaps(count: number): NoteInstance[] {
    return Array.from({ length: count }, (_, index) => note(index, { timeMs: 1000 + index * 1000 }));
  }

  test('the final note emptying the bar still clears — the reported bug', () => {
    const notes = missTaps(13);
    let state = playTo(session({ notes }), 0);

    // Notes 0–11 have expired: twelve misses, so the bar reads exactly 4 and the run is alive.
    state = playTo(state, 13000);
    assert.equal(state.status, 'playing');
    assert.equal(state.counts.miss, 12);
    assert.equal(state.health, 4);

    // Note 12, tapped 200 ms late: past Expert's Bad window (160) but inside the claim grace, so it
    // is judged a Miss — and that Miss empties the bar on the chart's last note.
    state = input(state, tap(notes[12].target, notes[12].timeMs + 200));
    assert.equal(state.counts.miss, 13);
    assert.equal(state.health, 0, 'the bar is at its floor');
    assert.equal(state.status, 'playing', 'every note is judged, so the run is not failed');

    state = playTo(state, 13500);
    assert.equal(state.status, 'cleared');

    const finished = result(state);
    assert.equal(finished.outcome, 'cleared');
    assert.equal(finished.stamp, 'clear');
    assert.equal(finished.grade, 'D', 'the floor — finished, and not much else');
    assert.equal(finished.noteCount, 13);
  });

  test('the same depletion with notes still to play fails, unchanged', () => {
    // The guard is not a global amnesty: the run still dies while there is chart left to play.
    const notes = missTaps(14);
    let state = playTo(session({ notes }), 0);

    // Thirteen expiries by 13500: the bar empties on note 12, and note 13 has not been reached.
    state = playTo(state, 13500);
    assert.equal(state.status, 'failed');
    assert.equal(state.counts.miss, 13);

    const finished = result(state);
    assert.equal(finished.outcome, 'failed');
    assert.equal(finished.stamp, 'failed');
    assert.equal(finished.grade, 'F', 'a run with chart left to play still fails');
  });

  test('a hold dropped on the last note clears, at the tail and not before', () => {
    const hold = note(12, { type: 'hold', lane: 'upperRight', timeMs: 20000, durationMs: 400 });
    let state = playTo(session({ notes: [...missTaps(12), hold] }), 0);

    state = playTo(state, 12500);
    assert.equal(state.health, 4);

    // The press opens the hold with no verdict — a hold is judged by its sustain.
    state = input(state, down(hold.target, 20000));
    assert.equal(judgedCount(state), 12, 'the hold is open, not judged');

    // 50 ms of contact is a tap on a hold, not a sustain: a Miss, and it empties the bar.
    state = input(state, up(hold.target, 20050));
    assert.equal(state.counts.miss, 13);
    assert.equal(state.health, 0);
    assert.equal(state.status, 'playing');

    /*
     * Every note is judged, but the run does **not** clear yet: `advanceTo` requires all-judged
     * *and* past the last note's end, and the hold's authored tail is 20400. That second condition
     * is what keeps SONG CLEAR off a run whose last hold still has 350 ms to sound.
     */
    state = playTo(state, 20300);
    assert.equal(state.status, 'playing', 'a depleted, completed run does not clear early');
    state = playTo(state, 20400);
    assert.equal(state.status, 'cleared');
    assert.equal(result(state).outcome, 'cleared');
  });

  test('an arc missed on the last note clears', () => {
    const arc = note(12, {
      type: 'laneChange',
      lane: 'lowerLeft',
      toLane: 'left',
      timeMs: 20000,
      durationMs: 400,
    });
    let state = playTo(session({ notes: [...missTaps(12), arc] }), 0);

    state = playTo(state, 12500);
    assert.equal(state.health, 4);

    /*
     * The **resolved** note, not the authored one: `laneModelFrom` folds an arc's spawn lane onto the
     * set the chart opens in, so the target the player must press is `state.notes`', and the authored
     * `arc.target` can be a different lane's corner entirely. Pressing the authored one lands on no
     * note at all and the arc is never claimed — which is the fixture bug this line avoids, and the
     * reason every arc fixture in this file reads its target back out of the state.
     */
    const resolved = state.notes[12];
    state = input(state, down(resolved.target, 20000));
    assert.equal(Object.keys(state.openLaneChanges).length, 1, 'the arc opened');

    // Released on the start pad, so the end ring was never reached — a Miss, which empties the bar.
    state = input(state, up(resolved.target, 20050));
    assert.equal(state.counts.miss, 13);
    assert.equal(state.health, 0);
    assert.equal(state.status, 'playing');

    state = playTo(state, 20400);
    assert.equal(state.status, 'cleared');
    assert.equal(result(state).outcome, 'cleared');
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
  const hold = note(0, { type: 'hold', lane: 'upperLeft', timeMs: 1000, durationMs: 1000 });
  const HOLD_CHART = [hold];

  function press(headOffsetMs = 0): GameplayState {
    let state = playTo(session({ notes: HOLD_CHART }), 0);
    state = input(state, down(hold.target, hold.timeMs + headOffsetMs, 1));
    assert.equal(judgedCount(state), 0, 'a sustained hold has no verdict yet');
    return state;
  }

  test('contact kept to the tail keeps the head tier, and yields one judgement', () => {
    let state = press();
    state = playTo(state, (hold.endTimeMs ?? 0) + HOLD_TAIL_GRACE_MS + 10);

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

  describe('a release delivered after the frame tick still decides the tail', () => {
    /*
     * The race `HOLD_TAIL_GRACE_MS` exists for, and the reported "Perfect for a hold I dropped".
     *
     * An `up` carries the instant it happened but is delivered by a handler that can run tens of ms
     * behind the frame that calls `advanceTo`. The tail's auto-resolve reads "no release was seen",
     * so without a grace the frame wins — and a hold released a quarter of the way in scores the
     * head's tier, as Perfect. These tests hold the release's *timestamp* fixed and only move the
     * clock past it, which is exactly the ordering a stalled JS thread produces.
     */
    const end = hold.endTimeMs ?? 0;

    test('an early release whose `up` arrives after the tail instant is not a Perfect', () => {
      let state = press();
      // The clock reaches the tail first, as a stalled frame would let it.
      state = advanceTo(state, end + 10);

      // Then the `up`, timestamped 750 ms before the tail — a real drop, not a late one.
      state = input(state, up(hold.target, end - 750, 1));

      assert.equal(state.counts.perfect, 0, 'the clock must not have scored the dropped hold Perfect');
      assert.equal(state.counts.great, 1, 'the release decides: one tier down');
      assert.equal(judgedCount(state), 1, 'still exactly one judgement for the hold');
    });

    test('the same ordering with a drop-out is a Miss, not a Perfect', () => {
      let state = press();
      state = advanceTo(state, end + 10);
      state = input(state, up(hold.target, 1040, 1));
      assert.equal(state.counts.miss, 1);
      assert.equal(state.counts.perfect, 0);
    });

    test('the tail resolves one instant past `endTimeMs + HOLD_TAIL_GRACE_MS`, exclusive', () => {
      // Never earlier than the grace: that instant is still the input's to claim.
      const atDue = playTo(press(), end + HOLD_TAIL_GRACE_MS);
      assert.equal(judgedCount(atDue), 0, 'the due instant belongs to a late `up`');

      const pastDue = playTo(press(), end + HOLD_TAIL_GRACE_MS + 1);
      assert.equal(pastDue.counts.perfect, 1, 'a finger genuinely still down resolves Perfect');
      assert.equal(judgedCount(pastDue), 1);
    });

    test('a finger held past the tail is unaffected by the grace', () => {
      // The grace delays *when* the clock settles a held tail; it must not change the verdict, and
      // it must not leave the hold open.
      const state = playTo(press(), end + HOLD_TAIL_GRACE_MS + 500);
      assert.equal(state.counts.perfect, 1);
      assert.deepEqual(state.openHolds, {});
    });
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

  test('a Great head held to the tail is still a Perfect', () => {
    // Press 50 ms late — a Great press — and hold it all the way: the sustain is what the note
    // asked for, so the head's lateness does not survive to the verdict.
    let state = press(50);
    state = playTo(state, (hold.endTimeMs ?? 0) + HOLD_TAIL_GRACE_MS + 10);
    assert.equal(state.counts.perfect, 1);
    assert.equal(state.counts.great, 0);
  });

  test('a Bad head held to the tail is a Perfect too', () => {
    // 150 ms late is inside Expert's Bad window, so the hold opens; holding it to the end is a
    // Perfect. The head only gates the note — it never grades it.
    let state = press(150);
    assert.equal(judgedCount(state), 0, 'inside the window, so the hold opened');
    state = playTo(state, (hold.endTimeMs ?? 0) + HOLD_TAIL_GRACE_MS + 10);
    assert.equal(state.counts.perfect, 1);
    assert.equal(state.counts.bad, 0, 'the press’s own tier is recorded nowhere');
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
  const hold = note(0, { type: 'hold', lane: 'upperLeft', timeMs: 1000, durationMs: 1200 });
  const tapNote = note(1, { type: 'tap', lane: 'lowerRight', timeMs: 1400 });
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
    state = advanceTo(state, (hold.endTimeMs ?? 0) + HOLD_TAIL_GRACE_MS + 10);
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
    const flick = note(0, { type: 'flick', lane: 'lowerLeft', timeMs: 1000 });
    let state = playTo(session({ notes: [flick] }), 0);

    const axis = outward('lowerLeft');
    // Landing on the target from inside it — i.e. moving outwards, away from the centre, which
    // is the wrong way for a flick now that its arrow points inward.
    state = input(state, down(offset(flick.target, axis, -50), 970, 1));
    state = input(state, move(flick.target, 1000, 1));
    assert.equal(judgedCount(state), 0, 'an outward flick claims nothing');

    state = playTo(state, 3000);
    assert.equal(state.counts.miss, 1);
  });

  test('an inward flick is claimed', () => {
    const flick = note(0, { type: 'flick', lane: 'lowerLeft', timeMs: 1000 });
    let state = playTo(session({ notes: [flick] }), 0);

    const axis = outward('lowerLeft');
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
    const hold = note(0, { type: 'hold', lane: 'upperLeft', timeMs: 1000, durationMs: 1200 });
    const tapNote = note(1, { type: 'tap', lane: 'lowerRight', timeMs: 1400 });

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
    state = advanceTo(state, (hold.endTimeMs ?? 0) + HOLD_TAIL_GRACE_MS + 10);
    assert.equal(state.lastJudgement, 'perfect');
    assert.equal(state.lastJudgedIndex, 0, 'the hold’s low index is the newest judgement');
  });

  test('an early release records the downgraded verdict, not the head’s', () => {
    const hold = note(0, { type: 'hold', lane: 'upperLeft', timeMs: 1000, durationMs: 1200 });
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
  const types: NoteType[] = [...NOTE_TYPES];
  const notes: NoteInstance[] = [];
  let timeMs = 500;
  for (let index = 0; index < count; index += 1) {
    // 170–420 ms apart: frequently narrower than the ±160 Bad window, so overlapping
    // windows and out-of-order expiries are exercised rather than assumed away.
    timeMs += 170 + Math.floor(random() * 250);
    const type = types[Math.floor(random() * types.length)];
    const lane = LANE_ORDER[Math.floor(random() * LANE_ORDER.length)];
    // A laneChange needs an arc, or `note()` builds a run the app cannot create: the arrival lane
    // is a real id, distinct from the head, chosen next door in `LANE_ORDER` order.
    const toLane =
      type === 'laneChange'
        ? LANE_ORDER[(LANE_ORDER.indexOf(lane) + 1) % LANE_ORDER.length]
        : undefined;
    notes.push(
      note(index, {
        timeMs,
        lane,
        type,
        toLane,
        durationMs: type === 'hold' || type === 'laneChange' ? 400 + Math.floor(random() * 800) : undefined,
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
          // Half the moves run inward (the way a flick is swept) and half outward (across the
          // lane), so both accepted directions and both rejections are exercised.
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

      /*
       * Lift every pointer before finishing the song.
       *
       * The loop above sends an `up` only 60 % of the time, so a finger can be left down with an arc
       * still open — and an open arc is deliberately **never auto-missed** (D8: a lane change is
       * judged at its authored end, and a finger tracing one is not a Miss). A run therefore cannot
       * reach `cleared` with a gesture still in flight, exactly as `GameSurface`'s terminate handler
       * lifts every pointer for the same reason. Without this the seeded run can end `playing` with
       * one note unjudged, and the assertion below fails on the harness rather than on the reducer.
       *
       * An `up` here is honest rather than a concession to the reducer: a player who is still
       * touching the screen when the song ends is not a state the app can produce.
       */
      for (let pointer = 1; pointer <= 4; pointer += 1) {
        state = input(state, up(PLAYFIELD_CENTRE, timeMs + 1, pointer), 1_000_000 + timeMs + 1);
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
     * Every note is played, with the gesture its own type needs, because the health bar only
     * survives a handful of misses: a run that only hit the taps would fail on health and would be
     * testing the failure path instead of the playable one. The two demanding types get the rule
     * `judgement.ts` actually grades:
     *
     * - a **flick** is swept inward, 120 design px over 120 ms — 1000 px/s, clearing its 900;
     * - a **laneChange** is a press on the head target, a drag along the chord, and a release
     *   **exactly on the end target at `endTimeMs`** — the four travel conditions in
     *   `laneChangeJudge` are met by a straight drag, and the decision is the end instant itself, so its
     *   verdict is `perfect` like every other note's.
     *
     * # The target is read from `state.notes`, not from `song.notes`
     *
     * This is the one subtlety a simpler version of this test gets wrong, and it is worth stating
     * because it looks like a redundancy. `resolveSong` seeds its lane history with the chart's
     * **opening set only** (`song.ts`), so it folds the notes authored on `left`/`right` onto
     * `upperLeft`/`upperRight` — those lanes are not open at 0 ms. The session, in contrast, folds
     * again once each opening arc **performs**, and `reResolveFrom` moves the unspawned suffix onto
     * the lanes the arc opened. So the two foldings genuinely disagree on the Expert chart (eight
     * notes differ), and a run fed `song.notes[...].target` would be aiming at a lane the note is
     * not on. Advancing to each note's spawn first and then reading `state.notes[note.index]` is
     * aiming at what the playfield draws — which is the seam this test exists to prove.
     *
     * # The gesture trail is 250 ms long, so only its tail is what the arc is graded on
     *
     * `GESTURE_TRAIL_MS` drops every sample older than 250 ms before the release, so the head press
     * and the mid-chord move are gone by the time `measureMotion` reads the trail. The two moves
     * inside the final 80 ms are what carry the ≥ 250 px/s the speed test asks for — including on
     * the two arcs whose chord is only 266 px (a corner to its neighbouring fifth lane), where a
     * recipe that measured the whole arc would still pass but one that left the tail empty would
     * not.
     */
    const meta = JSON.parse(
      readFileSync(new URL('../../assets/audio/songs/neon-skyline.meta.json', import.meta.url), 'utf8'),
    ) as SongMeta;
    const chart = parseChart(
      JSON.parse(readFileSync(new URL('../../charts/neon-skyline/neon-skyline.expert.json', import.meta.url), 'utf8')),
      chartTimingOf(meta),
    );
    const song = resolveSong({ meta, chart, travelMs: travelMsFor(11) });
    const noteCount = song.notes.length;

    let state = session({
      notes: song.notes,
      breakSection: meta.breakSection === null ? null : { startMs: meta.breakSection.startMs, endMs: meta.breakSection.endMs },
      countdownEndMs: song.countdownWindow.endMs,
      // The chart's own opening lane set, exactly as `game.tsx` passes it, with the note speed's
      // flight time. The chart opens the four corners, so the fold is not the identity — which is
      // the point of passing it: the run then folds the same way the app does.
      openingLanes: laneSetOf(song.chart.lanes),
      travelMs: song.travelMs,
    });

    // A real stage: an iPhone 13 in landscape, through the app's own measurement function.
    const scale = computeStageRect(
      { width: 844, height: 390 },
      { top: 0, right: 47, bottom: 21, left: 47 },
    ).scale;

    /** One touch, converted exactly as `GameSurface` converts it: stage px in, a sample out. */
    const sampleAt = (
      pointerId: number,
      design: Point,
      timeMs: number,
      phase: 'down' | 'move' | 'up',
    ): PointerSample => {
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

    for (let index = 0; index < noteCount; index += 1) {
      pointerId += 1;

      // Advance to this note's **spawn** — the instant `state.notes[index]` is final. Any arc that
      // performed earlier has already re-resolved the suffix by the time this returns.
      clockMs = advanceTo(state, Math.max(clockMs, song.notes[index].timeMs - song.travelMs), 1_000_000).songTimeMs;
      const note = state.notes[index];

      const axis = laneUnitOutward(note.geometry);
      /** `distance` design px forward along the note's lane, further from the centre. */
      const awayFromCentre = (distance: number): Point => ({
        x: note.target.x + axis.x * distance,
        y: note.target.y + axis.y * distance,
      });
      /** `fraction` of the way along the arc's chord, from the head target to the end target. */
      const endTarget = (): Point => {
        const endLane = state.config.lanes.find(candidate => candidate.id === note.toLane);
        return hitTargetCentre(endLane ?? laneById(note.toLane as LaneId));
      };
      const alongChord = (to: Point, fraction: number): Point => ({
        x: note.target.x + (to.x - note.target.x) * fraction,
        y: note.target.y + (to.y - note.target.y) * fraction,
      });

      let samples: PointerSample[];
      if (note.type === 'hold') {
        // A press on the head; contact is kept by simply never sending an `up`, so the reducer
        // resolves the tail at `endTimeMs` on a later `advanceTo`.
        samples = [sampleAt(pointerId, note.target, note.timeMs, 'down')];
      } else if (note.type === 'flick') {
        // A flick is swept *inward*, so its finger starts past the target and comes back.
        samples = [
          sampleAt(pointerId, awayFromCentre(120), note.timeMs - 120, 'down'),
          sampleAt(pointerId, note.target, note.timeMs, 'move'),
        ];
      } else if (note.type === 'laneChange' && note.endTimeMs !== undefined) {
        /*
         * The arc's full gesture: press the head, cross the chord, release on the end target at the
         * authored end. `endTimeMs` is `number | undefined` on a `NoteInstance` at the type level
         * even though a `laneChange` always carries it, hence the narrow above.
         *
         * The two moves at `end − 80` and `end − 40` are the ones the 250 ms trail keeps, and the
         * `up` at `end` is the crossing `laneChangeJudge` grades — on the end pad at the authored end,
         * so `perfect`.
         */
        const to = endTarget();
        const end = note.endTimeMs;
        samples = [
          sampleAt(pointerId, note.target, note.timeMs, 'down'),
          sampleAt(pointerId, alongChord(to, 0.5), note.timeMs + (end - note.timeMs) / 2, 'move'),
          sampleAt(pointerId, alongChord(to, 0.85), end - 80, 'move'),
          sampleAt(pointerId, alongChord(to, 0.95), end - 40, 'move'),
          sampleAt(pointerId, to, end, 'up'),
        ];
      } else {
        // tap and break: a press on the target (the playfield centre, for a break).
        samples = [sampleAt(pointerId, note.target, note.timeMs, 'down')];
      }

      // Advance to just before the gesture begins, feed it, then advance onto the note's anchor.
      clockMs = advanceTo(state, Math.max(clockMs, samples[0].timeMs - 1), 1_000_000).songTimeMs;
      for (const sample of samples) {
        state = input(state, sample, 1_000_000 + sample.timeMs);
      }
      // An arc is judged at its authored end, so that is where this note is finished; every other
      // type is judged at its head.
      const anchorMs = note.type === 'laneChange' && note.endTimeMs !== undefined ? note.endTimeMs : note.timeMs;
      clockMs = advanceTo(state, Math.max(clockMs, anchorMs), 1_000_000).songTimeMs;
    }

    state = advanceTo(state, meta.schema.lengthMs + 1000, 2_000_000);

    assert.equal(state.status, 'cleared', 'a chart played note for note clears');
    assert.equal(state.counts.perfect, noteCount, `every one of the ${noteCount} notes claimed dead on, once`);
    assert.equal(state.counts.miss, 0, 'nothing was left to expire');
    assert.equal(state.maxCombo, noteCount, 'the combo ran the whole chart');

    const finished = result(state);
    assert.equal(finished.noteCount, noteCount);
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
    // The pin that ties this file to the schedule: the same total `chart.test.ts`'s
    // `SHIPPED_TYPE_COUNTS` adds up to. A re-authored chart changes one line in each file, and the
    // two disagreeing is the failure rather than a coincidence to be re-derived.
    //
    // **Verified rather than assumed, at phase 1's close.** The per-hand re-authoring moved this
    // chart's 44 notes off their instants and re-laned 72 of the 155 that kept theirs, and the total
    // is still 199: re-lane, re-time and shorten never add, drop or retype a note, so the census was
    // never at risk. Measured on the committed JSON at `9ef8854`, 2026-12-06 (UTC), node v24.18.0 /
    // tsx 4.23.15 — no numeric change here, and `chart.test.ts`'s per-type pin is the same 160 / 28
    // / 4 / 4 / 3.
    assert.equal(noteCount, 199, 'the authored Expert chart is 199 notes');

    let state = session({
      notes: song.notes,
      breakSection: meta.breakSection === null ? null : { startMs: meta.breakSection.startMs, endMs: meta.breakSection.endMs },
    });

    /*
     * Played with no input at all: everything auto-misses, the bar empties and the run fails. The
     * failure stops at the note that emptied the bar — the notes after it never flew by, so they
     * are **not** counted, which is the reported accounting bug. Before the fix this run stamped
     * every note in the chart as a miss; the assertion below is that it stamps fewer.
     *
     * The arithmetic that makes "fewer" true without a coincidence: a tap Miss costs 8 and the bar
     * holds 100, so thirteen misses end the run — and the chart is a great many notes longer.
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
      `a failure after a handful of misses judged ${resolved} of ${noteCount} notes — the old bug is back`,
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
    const flick = note(0, { type: 'flick', lane: 'lowerLeft', timeMs: 1000 });
    let state = playTo(session({ notes: [flick] }), 0);
    state = pause(state);

    // The finger lands while the menu is up. Nothing may be recorded from it.
    const paused = input(state, down(offset(flick.target, outward('lowerLeft'), 40), 900, 1));
    assert.equal(paused, state, 'a sample while paused is dropped whole');
    assert.deepEqual(paused.trails, {});

    state = resume(paused);
    assert.deepEqual(state.trails, {}, 'the pause left no trail behind');
  });
});

describe('a hold open at the pause instant is settled by the early-release rule', () => {
  const hold = note(0, { type: 'hold', lane: 'upperLeft', timeMs: 1000, durationMs: 1000 });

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
    state = playTo(state, (hold.endTimeMs ?? 0) + HOLD_TAIL_GRACE_MS + 10);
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
    const hold = note(0, { type: 'hold', lane: 'upperLeft', timeMs: 1000, durationMs: 1200 });

    // Pressed 10 ms late, contact kept to the tail.
    let state = playTo(session({ notes: [hold] }), 0);
    state = input(state, down(hold.target, hold.timeMs + 10, 1));
    assert.equal(state.lastJudgedTiming, undefined, 'an open hold has no verdict yet');

    state = advanceTo(state, (hold.endTimeMs ?? 0) + HOLD_TAIL_GRACE_MS + 10);
    assert.equal(state.lastJudgement, 'perfect');
    assert.equal(
      state.lastJudgedTiming?.deltaMs,
      10,
      'the press, not endTimeMs + 10 − timeMs (which would be 1210)',
    );
  });

  test('a hold released early keeps the press’s delta, not the release’s', () => {
    const hold = note(0, { type: 'hold', lane: 'upperLeft', timeMs: 1000, durationMs: 1200 });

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
/* The lane model the run holds — phase 3, milestone 2                        */
/* -------------------------------------------------------------------------- */

/**
 * `GameplayState.laneModel` replaces the count timeline: the header's opening set, plus the chart's
 * arcs with a `performed` flag each — and every note's lane is a function of that model.
 *
 * These are **state-shape** claims rather than gesture claims, deliberately. The free-standing swipe
 * is deleted (§4.2), and nothing in this milestone can flip `performed`: the release that settles an
 * arc is milestone 3's. So the `restart` claim here is "the model and the notes come back identical
 * to a fresh start's" rather than "the swipe's history reset" — that is honest for this milestone
 * rather than a gap papered over with a test-only way to seed the flags.
 *
 * `lanes.test.ts` pins the arithmetic underneath (the fold, the states, the refold); this pins the
 * seam — what a run holds, what it planned, and what its notes resolve to.
 */
describe('the lane model a run holds', () => {
  /** Two left lanes and one right: §4.3-valid, and `left` is closed until an arc opens it. */
  const OPENING: LaneId[] = ['upperLeft', 'lowerLeft', 'upperRight'];

  const ARC_TIME_MS = 10000;
  const ARC_DURATION_MS = 2000;

  /** An **opening** arc: `lowerLeft` is open, `left` is not, so `left` arrives if it is performed. */
  const OPENING_ARC = note(1, {
    timeMs: ARC_TIME_MS,
    lane: 'lowerLeft',
    type: 'laneChange',
    toLane: 'left',
    durationMs: ARC_DURATION_MS,
  });

  /** Notes on three lanes, none of them a lane change — the "no arcs" fixture. */
  const PLAIN: NoteInstance[] = [
    note(0, { timeMs: 1000, lane: 'upperLeft' }),
    note(1, { timeMs: 2000, lane: 'upperLeft' }),
    note(2, { timeMs: 3000, lane: 'upperLeft' }),
  ];

  const modelSession = (notes: readonly NoteInstance[], openingLanes: LaneId[] = OPENING) =>
    session({ notes, openingLanes: laneSetOf(openingLanes) });

  /**
   * The live lanes' ids, in `LANE_ORDER` order — the set the picture hands the renderer.
   *
   * The picture orders its lanes by `LANE_ORDER` rather than by the authored header, so comparisons
   * go through `laneSetOf`-normalised expectations. That is not an accident of the derivation: the
   * renderer maps the array straight to geometry, and a stable order means the props' identity can
   * be compared without the array's order churning.
   */
  const liveIdsOf = (state: GameplayState): readonly LaneId[] => lanePictureOf(state).live.map(lane => lane.id);

  test('a run opens in the header’s lane set — the model’s opening and its indices', () => {
    const state = modelSession([OPENING_ARC]);

    assert.deepEqual(state.laneModel.opening, laneSetOf(OPENING));
    assert.deepEqual(liveIdsOf(state), laneSetOf(OPENING), 'the drawn set is the header’s, not a prefix of six');
    assert.deepEqual(activeLaneIndicesFor(state), [0, 1, 2], 'LANE_ORDER order, as membership');
    assert.deepEqual(state.config.openingLanes, laneSetOf(OPENING));
  });

  test('a run with no arcs plans nothing, and folds nothing', () => {
    // The compatibility claim: with no arcs and the whole layout open, every note keeps its authored
    // lane — which is exactly how every pre-v3 fixture behaved, and why the default opening set is
    // every lane.
    const state = session({ notes: PLAIN });

    assert.deepEqual(state.laneModel.changes, []);
    assert.deepEqual(state.laneModel.opening, laneSetOf([...LANE_ORDER]));
    assert.deepEqual(liveIdsOf(state), [...LANE_ORDER], 'all six drawn, in `LANE_ORDER` order');
    assert.equal(activeLaneIndicesFor(state).length, LANES.length);
    for (const resolved of state.notes) {
      assert.equal(resolved.geometry, laneById(resolved.lane), `note ${resolved.index} must not have moved`);
    }
    // And the authored list is untouched: resolving produces new objects, it does not re-lane these.
    assert.deepEqual(
      PLAIN.map(entry => entry.geometry),
      PLAIN.map(entry => laneById(entry.lane)),
    );
  });

  test('a planned arc is carried with its authored endpoints, unperformed', () => {
    const state = modelSession([OPENING_ARC]);

    assert.equal(state.laneModel.changes.length, 1);
    assert.deepEqual(state.laneModel.changes[0].spec, {
      lane: 'lowerLeft',
      toLane: 'left',
      timeMs: ARC_TIME_MS,
      durationMs: ARC_DURATION_MS,
    });
    assert.equal(state.laneModel.changes[0].performed, false, 'nothing has performed it');
  });

  test('the drawn set follows §3.1: not before spawn, drawn in flux, gone after an unperformed settle', () => {
    /*
     * The set is derived from the model at the run's own instant, so it moves at an arc's **spawn**
     * and at its authored **end** — twice per arc, and never at a swipe. In flux counts as drawn
     * (§3.1: the lane is still drawn and still hittable), which is why `left` is in the set and in
     * `flux` in the middle window.
     *
     * Asserted as a set rather than a count because that is the claim: a count could only be sliced
     * into a prefix by the renderer, and `left` is not `layout.lanes[3]`'s prefix position. The
     * signature is checked too, since it is what the route memoises on and it must move with the
     * set.
     */
    const travelMs = travelMsFor(NOTE_SPEED_DEFAULT);
    const spawnMs = ARC_TIME_MS - travelMs;
    let state = modelSession([OPENING_ARC]);

    const before = lanePictureOf(state);
    assert.deepEqual(
      before.live.map(lane => lane.id),
      laneSetOf(OPENING),
      'before the arc spawns, `left` does not exist',
    );
    assert.deepEqual(before.flux, [], 'and nothing is in flux');
    assert.deepEqual(lanePictureOf(playTo(state, spawnMs - 1)).live.map(lane => lane.id), laneSetOf(OPENING));

    state = playTo(state, spawnMs + 1);
    const spawned = lanePictureOf(state);
    assert.ok(liveIdsOf(state).includes('left'), 'in flux, the lane is drawn even though it is not routable');
    assert.deepEqual(
      spawned.flux.map(lane => lane.id),
      ['left'],
      'and it is the in-flux list that makes its rail faint',
    );
    assert.equal(spawned.live.length, 4);
    assert.ok(liveIdsOf(playTo(state, ARC_TIME_MS + ARC_DURATION_MS - 1)).includes('left'));

    state = playTo(state, ARC_TIME_MS + ARC_DURATION_MS);
    assert.deepEqual(
      liveIdsOf(state),
      laneSetOf(OPENING),
      'an unperformed arc never settles, so `left` never arrives',
    );
    assert.equal(lanePictureOf(state).flux.length, 0, 'and nothing is left in flux');
    assert.deepEqual(state.laneModel.changes[0].performed, false);
    assert.notEqual(laneSignatureOf(state), spawned.signature, 'the signature moved with the picture');
  });

  test('a non-prefix opening set reports membership, not a prefix', () => {
    /*
     * `{upperLeft, upperRight, lowerLeft, right}` is not a prefix of `LANE_ORDER`, and the picture
     * says so: indices `[0, 1, 2, 5]`, skipping `lowerRight` and `left`. This is the honest model,
     * and it is why the renderer takes a set: `Playfield` maps exactly this list, so `right` draws
     * at its own target rather than `lowerRight`'s — the picture bug phase 3's count made
     * unreachable and phase 4 retires.
     */
    const set: LaneId[] = ['upperLeft', 'upperRight', 'lowerLeft', 'right'];
    const state = modelSession([OPENING_ARC], set);

    assert.deepEqual(liveIdsOf(state), [...LANE_ORDER].filter(id => set.includes(id)));
    assert.deepEqual(activeLaneIndicesFor(state), [0, 1, 2, 5]);
  });

  test('travelMs defaults to the default note speed’s flight time, and restart carries an explicit one', () => {
    // The default has to equal what the app passes at the default Note Speed, or a fixture and a real
    // run fold against different spawn instants.
    assert.equal(session({ notes: PLAIN }).config.travelMs, travelMsFor(NOTE_SPEED_DEFAULT));

    const explicit = session({ notes: PLAIN, travelMs: 1200 });
    assert.equal(explicit.config.travelMs, 1200);
    assert.equal(restart(explicit).config.travelMs, 1200, 'restart reuses the configuration, not the default');
  });

  test('a laneChange whose authored endpoints are outside the opening set still resolves', () => {
    /*
     * `upperLeft → left` with only `lowerLeft` open on that side: both authored endpoints are closed.
     * The head folds by §3.3 onto the one open lane; the end comes from `refoldChange` (§4.6), which
     * has to find a playable pair. A hand-built fixture like this is why `start` does not assert
     * §4.3 — a run must still be resolvable, and the validator is what reports the authoring.
     */
    const stranded = note(0, {
      timeMs: ARC_TIME_MS,
      lane: 'upperLeft',
      type: 'laneChange',
      toLane: 'left',
      durationMs: ARC_DURATION_MS,
    });
    const state = modelSession([stranded], ['lowerLeft', 'upperRight']);

    assert.equal(state.laneModel.changes.length, 1, 'the arc is planned even though its endpoints are not');
    assert.equal(state.notes[0].geometry, laneById('lowerLeft'), 'the head folds onto the open lane');
    assert.notEqual(state.notes[0].toLane, undefined);
    assert.ok(LANE_ORDER.includes(state.notes[0].toLane as LaneId), 'and the end is a lane the layout draws');
    assert.equal(state.status, 'countdown');
  });

  test('the resolved end lane is the refolded one, not the authored one (D5)', () => {
    /*
     * `left → upperLeft` against `{upperLeft, lowerLeft, upperRight}`: `left` is closed, so the arc's
     * kind does not hold as authored and §4.6 repairs both endpoints against the run's actual state.
     * The resolved note carries the **refolded** end (`lowerLeft`) — the arc a player is judged
     * against and phase 4 draws — while `config.notes` keeps the authored pair.
     */
    const crossed = note(0, {
      timeMs: ARC_TIME_MS,
      lane: 'left',
      type: 'laneChange',
      toLane: 'upperLeft',
      durationMs: ARC_DURATION_MS,
    });
    const state = modelSession([crossed]);

    const refolded = refoldChange(
      { lane: 'left', toLane: 'upperLeft', timeMs: ARC_TIME_MS, durationMs: ARC_DURATION_MS },
      state.laneModel,
      LANES,
    );
    assert.equal(state.notes[0].toLane, refolded.spec.toLane);
    assert.equal(state.notes[0].toLane, 'lowerLeft');
    assert.notEqual(state.notes[0].toLane, 'upperLeft', 'the authored end does not hold, so it is not what is drawn');
    // The authored pair is untouched on the configuration.
    assert.equal(state.config.notes[0].lane, 'left');
    assert.equal(state.config.notes[0].toLane, 'upperLeft');
  });

  test('two runs with the same performed set hold byte-identical notes', () => {
    // Nothing in this milestone can flip `performed`, so the performed set is empty in both runs —
    // which is exactly the claim that matters: the notes are a function of the chart plus those
    // booleans, and of nothing else. Two independently built runs are compared, not one object twice.
    const build = () => modelSession([OPENING_ARC]).notes;
    assert.equal(JSON.stringify(build()), JSON.stringify(build()));

    // And `start` does not mutate the authored list it was handed.
    const authored = [OPENING_ARC, ...PLAIN];
    const before = JSON.stringify(authored);
    session({ notes: authored, openingLanes: laneSetOf(OPENING) });
    assert.equal(JSON.stringify(authored), before, 'resolving must not rewrite the chart');
  });

  test('restart re-seeds the model and the notes from the chart', () => {
    const fresh = modelSession([OPENING_ARC]);
    let played = playTo(fresh, 9000);
    played = input(played, down(OPENING_ARC.target, 9000));
    played = playTo(played, ARC_TIME_MS + ARC_DURATION_MS + 500);

    const restarted = restart(played);
    assert.deepEqual(restarted.laneModel, fresh.laneModel);
    assert.equal(JSON.stringify(restarted.notes), JSON.stringify(fresh.notes));
    assert.equal(restarted.songTimeMs, 0);
    assert.deepEqual(activeLaneIndicesFor(restarted), [0, 1, 2], 'back to the header’s set, as membership');
  });

  test('resolving re-lanes but never adds, drops or renumbers a note', () => {
    // A fold re-lanes; it must never change the list's shape, or `result()`'s invariant would throw.
    const notes = [note(0, { timeMs: 1000, lane: 'upperLeft' }), OPENING_ARC, note(2, { timeMs: 14000, lane: 'left' })];
    let state = modelSession(notes);
    state = playTo(state, 20000);

    assert.deepEqual(
      state.notes.map(entry => entry.index),
      [0, 1, 2],
    );
    assert.equal(state.notes.length, notes.length);
    assert.equal(state.status, 'cleared');
    assert.equal(countedTotal(state), notes.length);
    assert.equal(result(state).noteCount, notes.length);
  });
});

/* -------------------------------------------------------------------------- */
/* The arc gesture in the reducer — phase 3, milestone 3                      */
/* -------------------------------------------------------------------------- */

/**
 * The exit bar's list, plus the cases this design forces.
 *
 * The two instants the phase is about are the ones under test, and they are deliberately kept
 * apart: **the lane settles at the authored end**, never at the player's release, and **a note is
 * routed at its spawn**, never at the instant it is played.
 *
 * # Fixtures are built from the **resolved** note, not from the authored lane
 *
 * `downRig` reads `state.notes[i].target` and `state.notes[i].toLane`, which is what the surface
 * draws and what the player presses — the same thing `judgement.ts` tests a touch against. That is
 * not a convenience: a **closing** arc's start lane is in flux from its own spawn (§4.4: "traffic
 * stops arriving at a lane that is about to disappear"), and `resolveSpawnLanes` folds at exactly
 * that instant, so a closing arc's *resolved* head is a different lane from its authored one. A
 * fixture that pressed the authored lane's target would simply never claim the arc.
 *
 * Three constraints every fixture honours, all of them `tuning.ts`'s:
 *
 * 1. the **press** is within `bad + grace` (280 ms on Expert) of the arc's head — what lets
 *    `claimNote` open the note at all;
 * 2. only the last `GESTURE_TRAIL_MS` (250 ms) of samples survive, so the travel that has to clear
 *    `LANE_CHANGE_MIN_SPEED_PX_PER_S` sits in the final ~200 ms of the drag;
 * 3. the **release** lands within `hitRadiusPxFor('laneChange')` (80 px) of the end target.
 */
describe('the arc gesture in the reducer', () => {
  const ARC_HEAD_MS = 10_000;
  const ARC_END_MS = 12_000;
  const ARC_DURATION_MS = ARC_END_MS - ARC_HEAD_MS;

  /** `bad + grace` on Expert — when a note anchored on its head expires. */
  const HEAD_EXPIRY_MS = judgementWindowsFor('expert').bad + MISS_GRACE_MS;

  const travelMs = travelMsFor(NOTE_SPEED_DEFAULT);

  /** Every lane open: both of a closing arc's endpoints hold, so the fold changes no kind. */
  const ALL_LANES: LaneId[] = [...LANE_ORDER];
  /** Three lanes, one closed on the left: `left` exists only if an opening arc performs. */
  const THREE_LANES: LaneId[] = ['upperLeft', 'lowerLeft', 'upperRight'];

  const at = (id: LaneId): Point => hitTargetCentre(laneById(id));

  /**
   * An opening arc: `lowerLeft` is open and `left` is not, so performing it opens `left` at its
   * authored end. Its own head folds to itself — the lane in flux is its *destination* — which makes
   * it the clean fixture for anything about a lane that arrives.
   */
  const openingArc = (timeMs = ARC_HEAD_MS) =>
    note(0, { timeMs, lane: 'lowerLeft', type: 'laneChange', toLane: 'left', durationMs: ARC_DURATION_MS });

  /**
   * A closing arc: `left` and `lowerLeft` are both open, so performing it closes `left`.
   *
   * Authored `left → lowerLeft` rather than `upperLeft → lowerLeft` on purpose: its chord on screen
   * is the vertical `upperLeft → lowerLeft` line, which passes 57.7 px from `left`'s own target —
   * inside the 80 px ring — so one fixture serves both the settle test and the "claims nothing else
   * on the way across" test.
   */
  const closingArc = () =>
    note(0, { timeMs: ARC_HEAD_MS, lane: 'left', type: 'laneChange', toLane: 'lowerLeft', durationMs: ARC_DURATION_MS });

  /**
   * A started run and its arc, read through the **resolved** notes.
   *
   * `from` is the head target the player must press and `to` the end target they must release on;
   * `closedLane` is the lane the arc settles (for a closing arc) or opens (for an opening one).
   */
  function rig(notes: readonly NoteInstance[], opening: readonly LaneId[] = ALL_LANES) {
    const state = playTo(session({ notes, openingLanes: laneSetOf(opening) }), 0);
    const arc = state.notes[0];
    assert.equal(arc.type, 'laneChange');
    return {
      state,
      arc,
      from: arc.target,
      to: hitTargetCentre(laneById(arc.toLane as LaneId)),
      /** The lane whose drawn state this arc settles: `left` for both fixtures above. */
      affected: 'left' as LaneId,
    };
  }

  /**
   * The trailing part of a drag: five moves inside the retention window, then the release.
   *
   * `GESTURE_TRAIL_MS` keeps only the last 250 ms, so the whole of the measured travel lives here —
   * a move stream sprayed over the arc's full two bars would leave `measureMotion` with nothing to
   * measure at the release. The moves run at increasing fractions of the chord, which is what makes
   * `netForward` positive and `maxBacktrack` zero.
   */
  function dragTravel(from: Point, to: Point, releaseTimeMs: number, pointerId = 1): PointerSample[] {
    const fractions = [0.5, 0.62, 0.74, 0.86, 0.94];
    const samples = fractions.map((fraction, index) =>
      move(chordPoint(from, to, fraction), releaseTimeMs - (fractions.length - index) * 40, pointerId),
    );
    samples.push(up(to, releaseTimeMs, pointerId));
    return samples;
  }

  /** Is the lane the arc settles currently **drawn**? §3.1's "open or in flux", by membership. */
  function drawn(state: GameplayState, lane: LaneId): boolean {
    // `LANE_ORDER.indexOf` is a number only because `Array#indexOf` is; the lane is from `LANE_ORDER`,
    // so it is that lane's index exactly.
    return activeLaneIndicesFor(state).includes(LANE_ORDER.indexOf(lane) as LaneIndex);
  }

  /**
   * A closing arc with a hold in flight across its settle — **in chart order**.
   *
   * The hold is index 0 and the arc index 1, because that is the only order the two can be
   * authored in: `index` and array position never diverge, and a chart's times are strictly
   * increasing. So the hold's head at 9 000 precedes the arc's at 10 000, which is exactly what
   * puts its spawn (7 545) before the arc's window opens (8 545) and therefore draws it on `left`,
   * the lane the arc is about to close. It stays in flight until its tail at 14 000.
   *
   * The hold is the honest fixture and not a convenience: a tap's flight is exactly `travelMs`, so
   * it always lands before an arc's authored end can pass it, and only a sustained note can still
   * be in the air when a lane settles.
   *
   * Hoisted out of `the ghost target’s lifetime` in phase 4's milestone 4 so that the lane-picture
   * suite below can use the same run: it is the one fixture in which a `solid` target outlives its
   * rail, which is the clause the picture's split exists for. A move, not a behaviour change.
   */
  function closingArcWithHoldInFlight() {
    const hold = note(0, { type: 'hold', lane: 'left', timeMs: 9_000, durationMs: 5_000 });
    const arcNote = note(1, {
      timeMs: ARC_HEAD_MS,
      lane: 'left',
      type: 'laneChange',
      toLane: 'lowerLeft',
      durationMs: ARC_DURATION_MS,
    });
    const fresh = playTo(session({ notes: [hold, arcNote] }), 0);

    const arc = fresh.notes[1];
    assert.equal(arc.type, 'laneChange');
    assert.equal(
      fresh.notes[0].geometry.id,
      'left',
      'the hold spawned before the arc’s window, so it is drawn on `left`',
    );

    /** Press the hold on pointer 3, perform the arc on pointer 1, and land at `ARC_END_MS + 1`. */
    function play(): GameplayState {
      let state = input(fresh, down(fresh.notes[0].target, 9_000, 3));
      state = input(state, down(arc.target, ARC_HEAD_MS));
      state = feed(state, dragTravel(arc.target, hitTargetCentre(laneById(arc.toLane as LaneId)), ARC_END_MS - 100));
      return playTo(state, ARC_END_MS + 1);
    }

    return { fresh, hold, arc, play };
  }

  test('a release inside the tail tolerance settles the lane and is Perfect', () => {
    const { state: fresh, arc, from, to, affected } = rig([closingArc()]);
    let state = input(fresh, down(from, ARC_HEAD_MS));
    // Released 100 ms early: inside `LANE_CHANGE_TAIL_TOLERANCE_MS` (160), so the crossing is
    // Perfect — and the lane must still be drawn at 11 999 and gone at 12 000, not gone at 11 900.
    state = feed(state, dragTravel(from, to, ARC_END_MS - 100));

    assert.equal(state.judgements[arc.index], 'perfect', 'inside the tolerance, the crossing is Perfect');
    assert.equal(state.laneModel.changes[0].performed, true);

    assert.ok(drawn(playTo(state, ARC_END_MS - 1), affected), 'still drawn at the instant before the authored end');
    assert.ok(!drawn(playTo(state, ARC_END_MS), affected), 'gone at the authored end — not at the early release');
  });

  test('a release well before the tolerance is Great, and still moves the lane', () => {
    // Early enough to cost a tier, but the crossing happened — so it performs, and the lane still
    // settles at the authored end. This is what makes `performed` independent of the tier (§4.4).
    const { state: fresh, arc, from, to, affected } = rig([closingArc()]);
    let state = input(fresh, down(from, ARC_HEAD_MS));
    state = feed(state, dragTravel(from, to, ARC_END_MS - 400));

    assert.equal(state.judgements[arc.index], 'great', 'finishing early costs one tier, not the note');
    assert.equal(state.laneModel.changes[0].performed, true, 'a Great arc still moves the lane');
    assert.ok(!drawn(playTo(state, ARC_END_MS), affected), 'and the lane settles at the authored end regardless');
  });

  test('a finger that never crossed is decided by the clock at the tail, as a Miss', () => {
    const { state: fresh, arc, from, affected } = rig([closingArc()]);
    let state = input(fresh, down(from, ARC_HEAD_MS));

    // D8's other half: the open arc is *not* auto-missed on the way past its own head.
    state = playTo(state, ARC_HEAD_MS + HEAD_EXPIRY_MS + 1);
    assert.equal(state.judgements[arc.index], undefined, 'an arc being played is never auto-missed');

    /*
     * At `endTimeMs + LANE_CHANGE_TAIL_GRACE_MS` the clock decides the still-open arc from where the
     * finger was last seen — the head target, since it never moved. That is off the end ring, so it
     * is a Miss that moves nothing.
     */
    state = playTo(state, ARC_END_MS + LANE_CHANGE_TAIL_GRACE_MS + 1);
    assert.equal(state.judgements[arc.index], 'miss');
    assert.deepEqual(state.counts, { perfect: 0, great: 0, good: 0, bad: 0, miss: 1 }, 'one count, as a tap');
    assert.equal(state.combo, 0, 'combo break');
    assert.equal(state.health, 92, '−8, exactly what a tap Miss costs');
    assert.equal(state.laneModel.changes[0].performed, false);
    assert.ok(drawn(playTo(state, ARC_END_MS), affected), 'a missed arc moves nothing');
    assert.deepEqual(state.openLaneChanges, {}, 'and the gesture is closed, so the run can finish');
  });

  test('a release long past the authored end is Perfect and moves the lane', () => {
    /*
     * The reported bug. This used to be the `outside-window` Miss: a release past the Bad window was
     * mistimed however well it was drawn, which made a hold-length arc unhittable. The note asks for
     * the crossing, so a finger that stays on the end pad and lifts late has done exactly right.
     */
    const { state: fresh, arc, from, to, affected } = rig([closingArc()]);
    let state = input(fresh, down(from, ARC_HEAD_MS));
    state = feed(state, dragTravel(from, to, ARC_END_MS + 200));

    assert.equal(state.judgements[arc.index], 'perfect', 'lateness is never penalised');
    assert.equal(state.counts.perfect, 1);
    assert.equal(state.laneModel.changes[0].performed, true, 'and the lane moves');
    // The settle is the *authored end*, which this release is past — so the lane is already closed
    // once the clock catches up to where the release happened.
    assert.ok(!drawn(playTo(state, ARC_END_MS + 200), affected), 'the lane settled at the authored end');
  });

  test('a press with no real travel fails: no movement, and a Miss', () => {
    const { state: fresh, arc, from, to, affected } = rig([closingArc()]);
    let state = input(fresh, down(from, ARC_HEAD_MS));
    // Dead on the end target and dead inside the window, so only the travel test is wrong — and the
    // press is 1.9 s before the release, so retention has dropped it and `durationMs` is 0.
    state = input(state, up(to, ARC_END_MS - 100));

    assert.equal(state.judgements[arc.index], 'miss');
    assert.equal(state.counts.miss, 1);
    assert.equal(state.laneModel.changes[0].performed, false);
    assert.ok(drawn(playTo(state, ARC_END_MS), affected), 'the lane did not move');
  });

  test('in-flight pinning: a spawned note keeps its lane, an unspawned one folds onto the new set', () => {
    /*
     * The opening arc, because its settlement changes a *fold*: `left` does not exist before it, so
     * a note authored `left` is drawn on `upperLeft` until the arc performs.
     *
     * - note A spawned during the arc's in-flux window, so it was drawn on `upperLeft` — and it stays
     *   there when the settlement arrives afterwards;
     * - note B has not spawned by the release, so it folds onto the post-settlement set.
     */
    const spawnedInFlux = note(1, { timeMs: ARC_END_MS - 200, lane: 'left' });
    const notYetSpawned = note(2, { timeMs: ARC_END_MS + travelMs + 500, lane: 'left' });
    const { state: fresh, arc, from, to } = rig([openingArc(), spawnedInFlux, notYetSpawned], THREE_LANES);

    assert.equal(fresh.notes[1].geometry.id, 'upperLeft', '`left` does not exist yet, so the note folds away');
    assert.equal(fresh.notes[2].geometry.id, 'upperLeft');

    let state = input(fresh, down(from, ARC_HEAD_MS));
    state = playTo(state, ARC_END_MS - 150);
    state = feed(state, dragTravel(from, to, ARC_END_MS - 100));
    assert.equal(state.laneModel.changes[0].performed, true);
    assert.equal(state.judgements[arc.index], 'perfect');
    assert.equal(state.notes[1].geometry.id, 'upperLeft', 'a note already in flight keeps the lane it was drawn on');
    assert.equal(state.notes[2].geometry.id, 'left', 'a note that has not spawned folds onto the new set');

    // And the settle-crossing frame changes neither: what was pinned stays pinned.
    const settled = playTo(state, ARC_END_MS);
    assert.equal(settled.notes[1].geometry.id, 'upperLeft');
    assert.equal(settled.notes[2].geometry.id, 'left');
    assert.ok(drawn(settled, 'left'), 'and the lane really opened');
  });

  test('a missed opening arc folds the notes it would have opened the lane for, deterministically', () => {
    const notes = [
      openingArc(),
      note(1, { timeMs: 13_000, lane: 'left' }),
      note(2, { timeMs: 15_000, lane: 'left' }),
    ];
    const play = () => playTo(session({ notes, openingLanes: laneSetOf(THREE_LANES) }), 20_000);

    const missed = play();
    assert.equal(missed.judgements[notes[0].index], 'miss', 'nobody pressed, so it auto-missed at its end');
    assert.equal(missed.laneModel.changes[0].performed, false);
    for (const resolved of missed.notes.slice(1)) {
      assert.notEqual(
        resolved.geometry.id,
        'left',
        `note ${resolved.index} was never routed onto a lane that never opened`,
      );
    }

    // D3: the model is the chart plus the booleans, so the same miss is the same notes — byte for
    // byte, from two independently built runs rather than one object compared with itself.
    assert.equal(JSON.stringify(play().notes), JSON.stringify(play().notes));
  });

  test('a release after the authored end moves the lane and pins the notes that spawned in the gap (D6)', () => {
    /*
     * The sharp case, and the reason pinning is not an optimisation: the arc is released 100 ms
     * *after* the instant it settles at. `lanes.ts` records `performed` as "since the authored end",
     * so no history is rewritten — but a note that spawned between the settle and the release was
     * routed while the arc was still hypothetical, and must keep what it was drawn on.
     */
    const inTheGap = note(1, { timeMs: ARC_END_MS + 1_500, lane: 'left' }); // spawn ≈ end + 45
    const afterTheGap = note(2, { timeMs: ARC_END_MS + 2_000, lane: 'left' }); // spawn ≈ end + 545
    const { state: fresh, arc, from, to } = rig([openingArc(), inTheGap, afterTheGap], THREE_LANES);

    let state = input(fresh, down(from, ARC_HEAD_MS));
    // Past the gap note's spawn, before the later one's: the release's re-resolve must make exactly
    // that split.
    state = playTo(state, ARC_END_MS + 50);
    assert.equal(state.notes[1].geometry.id, 'upperLeft', 'spawned in the gap, drawn before the settlement');

    state = feed(state, dragTravel(from, to, ARC_END_MS + 100));
    assert.equal(state.judgements[arc.index], 'perfect', 'released after the end — lateness is not penalised');
    assert.equal(state.laneModel.changes[0].performed, true, 'a late-but-in-window release moves the lane');

    assert.equal(state.notes[1].geometry.id, 'upperLeft', 'the gap note keeps the lane it was drawn on');
    assert.equal(state.notes[2].geometry.id, 'left', 'the note that had not spawned folds onto the new set');
    assert.ok(drawn(state, 'left'));
  });

  test('an arc is never auto-missed at its head, and its tail decision is the clock’s (D8)', () => {
    // Played: the head's own expiry instant passes with the arc open, and nothing is judged.
    const played = rig([closingArc()]);
    let held = input(played.state, down(played.from, ARC_HEAD_MS));
    held = playTo(held, ARC_HEAD_MS + HEAD_EXPIRY_MS + 1);
    assert.equal(held.judgements[played.arc.index], undefined, 'a head-anchored expiry would have missed it here');

    /*
     * Then the clock's own tail. A finger that pressed and never left the head is decided from its
     * last sighting, which is off the end ring — so it is the tail that Misses it, one grace past the
     * authored end, and the run can go on to finish rather than being wedged by an open gesture.
     */
    held = playTo(held, ARC_END_MS + LANE_CHANGE_TAIL_GRACE_MS + 1);
    assert.equal(held.judgements[played.arc.index], 'miss', 'the clock decides a gesture nobody finished');
    assert.deepEqual(held.openLaneChanges, {});

    // Unpressed: the anchor is the authored end, so the head's expiry passes harmlessly...
    const unplayed = rig([closingArc()]);
    let idle = playTo(unplayed.state, ARC_HEAD_MS + HEAD_EXPIRY_MS + 1);
    assert.equal(idle.judgements[unplayed.arc.index], undefined, 'the anchor is the arc’s end, not its head');
    // ... and the miss lands one grace past the end.
    idle = playTo(idle, ARC_END_MS + HEAD_EXPIRY_MS + 1);
    assert.equal(idle.judgements[unplayed.arc.index], 'miss');
  });

  test('a live long arc does not hide the note behind it, and a quiet frame judges nothing', () => {
    /*
     * The early break in the expiry scan reads the conservative `timeMs + offset` bound, and that is
     * what makes it sound under D8's per-type anchor. Anchoring the *break* on the real expiry
     * instead would stop the scan at the live arc and the note behind it would never be missed —
     * silently, because the card still adds up.
     */
    const behind = note(1, { timeMs: ARC_HEAD_MS + 500, lane: 'lowerLeft' });
    const { state: fresh, arc, from } = rig([closingArc(), behind]);

    let state = input(fresh, down(from, ARC_HEAD_MS));
    // Nothing is due yet: the frame advances and judges nothing.
    state = playTo(state, ARC_HEAD_MS + 100);
    assert.equal(judgedCount(state), 0);

    // The note behind the live arc expires on its own head anchor, as it must.
    state = playTo(state, behind.timeMs + HEAD_EXPIRY_MS + 1);
    assert.equal(state.judgements[behind.index], 'miss', 'the note behind a live arc still expires');
    assert.equal(state.judgements[arc.index], undefined, 'and the arc is untouched');
  });

  test('a finger dragging an arc claims nothing else on the way across', () => {
    /*
     * The closing fixture's chord passes 57.7 px from `left`'s target — inside the 80 px ring — and
     * this note is live right as the finger crosses. Without the pointer-busy rule the `move` would
     * claim it as a side effect of a gesture the player was already making.
     */
    const crossed = note(1, { timeMs: 11_400, lane: 'left' });
    const { state: fresh, arc, from, to } = rig([closingArc(), crossed]);

    let state = input(fresh, down(from, ARC_HEAD_MS));
    state = input(state, move(chordPoint(from, to, 0.5), crossed.timeMs));
    assert.equal(state.judgements[crossed.index], undefined, 'the dragging finger claimed nothing on the way across');

    // A second pointer pressing the same arc's head claims nothing either — the arc is keyed by
    // note index, and without `pendingAmong`'s filter it would be handed to the second finger.
    state = input(state, down(from, ARC_HEAD_MS + 100, 2));
    assert.equal(state.openLaneChanges[arc.index]?.pointerId, 1, 'pointer 1 still owns the arc');

    // The untouched note expires on its own clock, before the drag is even released.
    state = playTo(state, crossed.timeMs + HEAD_EXPIRY_MS + 1);
    assert.equal(state.judgements[crossed.index], 'miss');

    state = feed(state, dragTravel(from, to, ARC_END_MS - 100));
    assert.equal(state.laneModel.changes[0].performed, true, 'the drag performed its own arc');
    assert.equal(state.openLaneChanges[arc.index], undefined, 'and the arc is closed');
  });

  test('a slow, even trace of the arc performs it — the gesture the drawing asks for', () => {
    /*
     * The reported "I've not been able to hit it correctly yet", at the reducer's own seam.
     *
     * The arc now unfurls at note speed, so the gesture it asks for is a trace: press the start
     * target, follow the chord, release on the end target at the authored end. The retired rule
     * measured the finger's speed over the last 120 ms and required 250 px/s, so this — a finger
     * crossing the chord over the note's whole ~2 s life — was rejected as `no-travel`. That is why
     * the gesture could not be performed as drawn.
     *
     * The trace here is deliberately *sparse* (one sample every 100 ms) and crosses in even steps,
     * ending exactly on the end target at exactly the authored end.
     */
    const { state: fresh, arc, from, to } = rig([closingArc()]);
    let state = input(fresh, down(from, ARC_HEAD_MS));

    const spanMs = ARC_END_MS - ARC_HEAD_MS;
    const steps = 10;
    for (let step = 1; step <= steps; step += 1) {
      const at = ARC_HEAD_MS + (spanMs * step) / steps;
      const point = step === steps ? to : chordPoint(from, to, step / steps);
      state = input(state, step === steps ? up(point, at) : move(point, at));
    }

    assert.equal(state.judgements[arc.index], 'perfect', 'an even trace released on the end is Perfect');
    assert.equal(state.laneModel.changes[0].performed, true, 'and it moves the lane');
    assert.deepEqual(state.openLaneChanges, {}, 'the arc is closed');
  });

  test('a drag that jitters across the chord is still not real travel', () => {
    /*
     * The rule the traversal test keeps from the retired one: `maxBacktrack`. A press at the start
     * and a release on the end ring always cover most of the chord in net terms — which is why the
     * *fraction* alone cannot tell a trace from a shaking finger, and why this rule still needs the
     * wobble limit. Here the finger crosses while oscillating 10 % of the chord per step in the last
     * 250 ms, so its net movement is right and its motion is not.
     *
     * It is measured on the **retained** trail, which is why the wobble is in the final stretch: a
     * jitter at the start of a two-bar arc has aged out by the release.
     */
    const { state: fresh, arc, from, to } = rig([closingArc()]);
    let state = input(fresh, down(from, ARC_HEAD_MS));

    // A smooth trace for most of the gesture, so only the final wobble is in question.
    for (let step = 1; step <= 5; step += 1) {
      state = input(state, move(chordPoint(from, to, step / 10), ARC_HEAD_MS + step * 100));
    }

    // The last 250 ms, oscillating: 0.8 → 0.7 → 0.9 → 0.8, then released on the end.
    const wobble: [number, number][] = [
      [0.8, ARC_END_MS - 200],
      [0.7, ARC_END_MS - 150],
      [0.9, ARC_END_MS - 100],
      [0.8, ARC_END_MS - 50],
    ];
    for (const [fraction, at] of wobble) {
      state = input(state, move(chordPoint(from, to, fraction), at));
    }
    state = input(state, up(to, ARC_END_MS));

    assert.equal(state.laneModel.changes[0].performed, false, 'a jitter is not a trace, however far it nets');
    assert.equal(state.judgements[arc.index], 'miss');
  });

  test('a paused run settles an open arc as a Miss and resumes with no arc open', () => {
    const { state: fresh, arc, from } = rig([closingArc()]);
    let state = input(fresh, down(from, ARC_HEAD_MS));
    state = playTo(state, ARC_HEAD_MS + 400);
    assert.equal(state.judgements[arc.index], undefined);

    state = pause(state);
    assert.equal(state.judgements[arc.index], 'miss', 'a pause is not a release (§4.5)');
    assert.deepEqual(state.openLaneChanges, {}, 'nothing is left open across the pause');
    assert.equal(state.laneModel.changes[0].performed, false);

    const resumed = resume(state);
    assert.equal(resumed.status, 'playing');
    assert.deepEqual(resumed.openLaneChanges, {});
  });

  test('an arc’s delta is release-against-authored-end, not release-against-head', () => {
    // The third anchor. A tap's delta is its head's, a hold's is its press, and an arc's is the
    // authored end — because that is the instant `laneChangeJudge` decides against, so it is the
    // only anchor whose sign means "released early".
    const { state: fresh, arc, from, to } = rig([closingArc()]);
    let state = input(fresh, down(from, ARC_HEAD_MS));
    state = feed(state, dragTravel(from, to, ARC_END_MS - 100));

    assert.deepEqual(state.lastJudgedTiming, {
      noteIndex: arc.index,
      type: 'laneChange',
      judgement: 'perfect',
      deltaMs: -100,
    });
    assert.equal(state.lastJudgedIndex, arc.index);
  });

  test('the lane model is marked, not mutated: a performed arc is a new model with one flag', () => {
    // `markPerformed`'s contract, read through the reducer: the state before the release is
    // untouched, so a frame that already drew it cannot change under its feet.
    const { state: fresh, arc, from, to } = rig([closingArc()]);
    const beforeRelease = input(fresh, down(from, ARC_HEAD_MS));

    const released = feed(beforeRelease, dragTravel(from, to, ARC_END_MS - 100));
    assert.equal(beforeRelease.laneModel.changes[0].performed, false, 'the earlier state is unchanged');
    assert.notEqual(released.laneModel, beforeRelease.laneModel);
    assert.equal(released.laneModel.changes.length, 1);
    assert.deepEqual(
      released.laneModel.changes[0].spec,
      beforeRelease.laneModel.changes[0].spec,
      'the spec stays authored',
    );
    assert.equal(released.judgements[arc.index], 'perfect');
  });

  test('the whole arc lifecycle keeps the one-judgement-per-note rule', () => {
    // A replayed release must not judge the arc twice, exactly as a replayed hold release must not.
    const { state: fresh, arc, from, to } = rig([closingArc()]);
    let state = input(fresh, down(from, ARC_HEAD_MS));
    state = feed(state, dragTravel(from, to, ARC_END_MS - 100));
    state = input(state, up(to, ARC_END_MS + 50));
    state = playTo(state, ARC_END_MS + 5_000);

    assert.equal(judgedCount(state), 1);
    assert.equal(countedTotal(state), 1);
    assert.equal(state.judgements[arc.index], 'perfect', 'the second release changed nothing');
  });

  /* ------------------------------------------------------------------------ */
  /* The ghost target’s lifetime — phase 3, milestone 4                       */
  /* ------------------------------------------------------------------------ */

  /**
   * §4.4 and §6, as three clocks rather than one.
   *
   * The milestone's two sentences are the ones under test, and they are deliberately kept apart
   * because they run on different instants: a **ghost** becomes **solid at the release** (§6) while
   * its lane only *settles* and becomes **open** at the authored end (§4.4); and a lane's target
   * **outlives its rail** while a note it was drawn for is still in flight, disappearing when the
   * last of them lands. Both are statements about `laneTargetStates` and neither can be read off
   * `activeLaneIndicesFor` — which is the point of the derivation existing at all.
   */
  describe('the ghost target’s lifetime', () => {
    /** The arc's spawn: `timeMs − travelMs`, the instant the ghost first appears (§4.4). */
    const ARC_SPAWN_MS = ARC_HEAD_MS - travelMs;

    /** One lane's target state, the way the renderer reads it. */
    function targetOf(state: GameplayState, lane: LaneId) {
      return laneTargetStates(state)[lane];
    }

    /**
     * Does anything still have to land on `lane` — rule 3's own question, asked independently.
     *
     * "Has a judgement" is *not* the same question, and the hold is why: a sustained hold carries its
     * head's verdict from the press while its body is still in flight. So a note is still up there
     * while it is unjudged **or** while an open hold keeps it alive.
     */
    function inFlightOn(state: GameplayState, lane: LaneId): boolean {
      return state.notes.some(
        note =>
          note.geometry.id === lane &&
          note.type !== 'laneChange' &&
          note.type !== 'break' &&
          (state.judgements[note.index] === undefined || state.openHolds[note.index] !== undefined),
      );
    }

    test('the ghost appears at the arc’s spawn and not a millisecond before', () => {
      /*
       * `openingArc` on a three-lane opening set: `left` is closed, so before the arc spawns there is
       * nothing at that lane at all. The instant the arc spawns, §6's ghost endpoint is there.
       *
       * This case also pins that a ghost outranks the closed-lane fallback: at the spawn `left` is
       * `inFlux` — drawn, and emphatically not open — so a derivation that composed these as an
       * if/else chain over `laneStatesAt` would answer `hidden` here and the ghost would never show.
       */
      const { state: fresh } = rig([openingArc()], THREE_LANES);

      assert.equal(targetOf(playTo(fresh, ARC_SPAWN_MS - 1), 'left'), 'hidden', 'nothing to promise yet');
      const spawned = playTo(fresh, ARC_SPAWN_MS);
      assert.equal(targetOf(spawned, 'left'), 'ghost', 'the ghost appears exactly at the spawn');
      assert.ok(drawn(spawned, 'left'), 'and the lane is drawn — in flux, not open');
    });

    test('it is a ghost through the head, for as long as the gesture is unreleased', () => {
      // The press earns no judgement (§5), so nothing about the target changes at the head: it is a
      // ghost when the arc reaches the judgement line and a ghost while the finger is still tracing.
      const { state: fresh, from, to } = rig([openingArc()], THREE_LANES);
      let state = input(fresh, down(from, ARC_HEAD_MS));

      assert.equal(targetOf(playTo(state, ARC_HEAD_MS), 'left'), 'ghost', 'a ghost at the head');
      state = input(state, move(chordPoint(from, to, 0.5), ARC_HEAD_MS + 200));
      assert.equal(targetOf(playTo(state, ARC_HEAD_MS + 400), 'left'), 'ghost', 'still a ghost mid-trace');
    });

    test('a performing release makes the target solid before the lane settles', () => {
      /*
       * The milestone's two instants, and the reason they are two: §6 says "the target becomes solid
       * at the release", §4.4 says the *lane* changes at the authored end. Here they are 2 s apart,
       * and this test stands in the gap — released at 11 900 (`good`), inspected at 11 999 while the
       * lane is still `inFlux`.
       *
       * An **opening** arc on purpose: it is the arc with a ghost endpoint, so the transition
       * ghost → solid at the release is the thing being pinned.
       */
      const { state: fresh, arc, from, to } = rig([openingArc()], THREE_LANES);
      let state = input(fresh, down(from, ARC_HEAD_MS));
      state = playTo(state, ARC_END_MS - 150);
      assert.equal(targetOf(state, 'left'), 'ghost', 'a ghost right up to the release');

      state = feed(state, dragTravel(from, to, ARC_END_MS - 100));
      assert.equal(state.judgements[arc.index], 'perfect', 'inside the tolerance, so the crossing is Perfect');
      assert.equal(state.laneModel.changes[0].performed, true);

      const beforeSettle = playTo(state, ARC_END_MS - 1);
      assert.equal(targetOf(beforeSettle, 'left'), 'solid', 'solid at the release, not at the settle');
      assert.equal(
        laneStatesAt(beforeSettle.laneModel, beforeSettle.songTimeMs, beforeSettle.config.travelMs).left,
        'inFlux',
        'and the lane itself has not settled yet',
      );

      const settled = playTo(state, ARC_END_MS);
      assert.equal(targetOf(settled, 'left'), 'solid', 'the target is still solid once the rail arrives');
      assert.equal(
        laneStatesAt(settled.laneModel, settled.songTimeMs, settled.config.travelMs).left,
        'open',
        'now the lane has settled — the second instant',
      );
    });

    test('an unperformed arc’s ghost is hidden on the Miss, not on the window closing', () => {
      /*
       * The inverse of the case above: pressed and released with no travel, so the arc is a Miss at
       * 11 900 — while its lane is still drawn (in flux until 12 000). A rail with no target, which
       * is exactly the picture §4.5's "the lane does not change" implies.
       */
      const { state: fresh, arc, from, to } = rig([openingArc()], THREE_LANES);
      let state = input(fresh, down(from, ARC_HEAD_MS));
      state = playTo(state, ARC_END_MS - 150);
      assert.equal(targetOf(state, 'left'), 'ghost');

      // Dead on the end target and inside the window, so only the travel test is wrong.
      state = input(state, up(to, ARC_END_MS - 100));
      assert.equal(state.judgements[arc.index], 'miss');
      assert.equal(state.laneModel.changes[0].performed, false);

      const afterMiss = playTo(state, ARC_END_MS - 1);
      assert.equal(targetOf(afterMiss, 'left'), 'hidden', 'the Miss took the ghost with it');
      assert.ok(drawn(afterMiss, 'left'), 'even though the arc’s rail is still drawn until the authored end');
    });

    test('an unperformed arc’s window closing hides the ghost once the Miss is final', () => {
      // Nobody presses: the expiry anchor is the arc's authored end (D8), so the Miss lands one
      // `bad + grace` past 12 000 — and the ghost is gone at that verdict.
      const { state: fresh, arc } = rig([openingArc()], THREE_LANES);
      assert.equal(playTo(fresh, ARC_END_MS + HEAD_EXPIRY_MS).judgements[arc.index], undefined);

      const missed = playTo(fresh, ARC_END_MS + HEAD_EXPIRY_MS + 1);
      assert.equal(missed.judgements[arc.index], 'miss');
      assert.equal(targetOf(missed, 'left'), 'hidden');
    });

    test('the ghost survives the gap between its window closing and its Miss being final', () => {
      /*
       * The case the milestone's two sentences disagree about, pinned so the reading is visible
       * rather than left to whoever reads the code next: §6 hides a ghost "once a Miss is final",
       * and a Miss is not final at the authored end — it is final `bad + grace` later. So between
       * 12 000 (window closed, lane closed) and 12 280 the lane's target is still the arc's ghost.
       */
      const { state: fresh, arc } = rig([openingArc()], THREE_LANES);
      const gap = playTo(fresh, ARC_END_MS + 100);

      assert.equal(gap.judgements[arc.index], undefined, 'the Miss is not final yet');
      assert.ok(!drawn(gap, 'left'), 'and the lane itself has already gone');
      assert.equal(targetOf(gap, 'left'), 'ghost', 'only a final Miss hides an opening arc’s ghost');
    });

    test('a closed lane keeps a solid target while a note in flight is still on it', () => {
      /*
       * §4.4's closing clause, and the milestone's second sentence: "Their target stays drawn until
       * the last of them lands; then the lane's target disappears."
       */
      const { hold, arc, play } = closingArcWithHoldInFlight();
      const closed = play();

      assert.equal(closed.judgements[arc.index], 'perfect', 'the arc performed');
      assert.equal(closed.laneModel.changes[0].performed, true);
      assert.ok(
        !activeLaneIndicesFor(closed).includes(LANE_ORDER.indexOf('left') as LaneIndex),
        'the lane is no longer drawn: its rail went with the closing',
      );
      assert.equal(targetOf(closed, 'left'), 'solid', 'and its target outlives the rail, on the hold’s clock');

      // The clock resolves a tail one instant *past* `endTimeMs + HOLD_TAIL_GRACE_MS` — the due
      // instant is the last one a late `up` could still claim (see `HOLD_TAIL_GRACE_MS`).
      const landed = playTo(closed, 14_000 + HOLD_TAIL_GRACE_MS + 1);
      assert.equal(landed.judgements[hold.index], 'perfect', 'the tail is the landing');
      assert.equal(targetOf(landed, 'left'), 'hidden', 'the last note landed, so the target disappears');
    });

    test('a closing arc’s own lane is hidden at its spawn when nothing else is in flight on it', () => {
      /*
       * The exclusion that makes the rule above meaningful: a closing arc's unjudged head is itself
       * an already-spawned note sitting on the very lane it closes, so counting `laneChange` notes as
       * in flight would leave §4.4's clause trivially true and never reachable.
       *
       * The literal reading of §4.4 for the same reason: a closing arc's lane is about to disappear,
       * so its target is hidden from its own spawn — the press point is phase 4's head marker's job,
       * not a ring's. Reversing that decision would invert this test and nothing else.
       */
      const { state: fresh, from } = rig([closingArc()]);
      const state = playTo(input(fresh, down(from, ARC_HEAD_MS)), ARC_END_MS - 2_000);

      assert.ok(drawn(state, 'left'), 'the lane is still drawn — a closing arc’s source is in flux');
      assert.equal(targetOf(state, 'left'), 'hidden', 'but it has no target of its own');
    });

    test('the derivation is pure, total, and never lets a target outlive every reason for it', () => {
      const { play } = closingArcWithHoldInFlight();
      const state = play();

      const first = laneTargetStates(state);
      const second = laneTargetStates(state);
      assert.deepEqual(first, second, 'same state, same answer');
      assert.notEqual(first, second, 'and a fresh record each call, so a caller may keep one');

      for (const lane of LANE_ORDER) {
        assert.ok(
          first[lane] === 'solid' || first[lane] === 'ghost' || first[lane] === 'hidden',
          `${lane} carries one of exactly three states`,
        );
        // The invariant that makes a rail-less solid legitimate rather than a bug: something at this
        // lane is either drawn, or has a note on its way to it.
        if (first[lane] === 'solid') {
          assert.ok(
            drawn(state, lane) || inFlightOn(state, lane),
            `${lane} is solid only while it is drawn or something is still flying at it`,
          );
        }
      }
    });
  });

  /* ------------------------------------------------------------------------ */
  /* The lane picture the route is handed — phase 4, milestone 4             */
  /* ------------------------------------------------------------------------ */

  /**
   * `session.ts#lanePictureOf` and `laneSignatureOf`, as the route uses them.
   *
   * The route hands `Playfield` three props — the live lane array, the in-flux subset and the six
   * target states — and memoises them on the signature. Three claims make that arrangement correct
   * rather than merely working, and each is checked here:
   *
   * 1. **Agreement.** Two derivations of one instant give one answer, and the picture's own
   *    `signature` is what `laneSignatureOf` reports. The memo key and the value it caches cannot
   *    drift apart.
   * 2. **Where the signature moves.** An arc's spawn and its authored settle, and nowhere in
   *    between — which is §4.4's claim that a lane changes at two instants and never at the swipe.
   * 3. **A `solid` target outlives its rail.** §4.4's closing clause, and the reason rails and
   *    targets are two derivations (D5): a renderer that drew targets only over the live lanes would
   *    lose this, and no other test in the phase could see it.
   */
  describe('the lane picture the route is handed', () => {
    /** The arc's spawn: `timeMs − travelMs`, the instant a lane first appears in flux (§4.4). */
    const ARC_SPAWN_MS = ARC_HEAD_MS - travelMs;

    /** The ids of the picture's rails, in the order the renderer maps them. */
    const idsOf = (state: GameplayState): readonly LaneId[] => lanePictureOf(state).live.map(lane => lane.id);

    /** One lane's drawn state, the way `flux` reports it: drawn and not yet settled. */
    const inFlux = (state: GameplayState, lane: LaneId): boolean =>
      lanePictureOf(state).flux.some(candidate => candidate.id === lane);

    test('two derivations of one instant agree, and the picture carries the signature it was keyed on', () => {
      // A run built twice from the same chart and played to the same instant, compared by value: the
      // picture is a function of the state, not of how that state was reached.
      const build = () => playTo(rig([openingArc()], THREE_LANES).state, ARC_HEAD_MS);
      const first = lanePictureOf(build());
      const second = lanePictureOf(build());

      assert.deepEqual(first.signature, second.signature, 'same instant, same signature');
      assert.deepEqual(first.targets, second.targets);
      assert.deepEqual(idsOf(build()), idsOf(build()));

      // And the picture's own signature is what the route memoises on: the key and the value it
      // caches cannot describe different pictures.
      const state = build();
      assert.equal(lanePictureOf(state).signature, laneSignatureOf(state));

      // Repeated calls on one state are equal in value and independent as objects — the derivation is
      // pure, so a caller may keep one while asking again.
      const one = lanePictureOf(state);
      const two = lanePictureOf(state);
      assert.deepEqual(one, two);
      assert.notEqual(one, two);
      assert.notEqual(one.live, two.live, 'a fresh array each call, so nothing can mutate a held one');
    });

    test('the signature moves at the arc’s spawn and its settle, and nowhere in between', () => {
      /*
       * An **unperformed** opening arc, sampled across its whole life. The signature is what the
       * route memoises the picture on, so "it changes exactly when the picture does" is the claim
       * that keeps six rails off the per-frame path: a signature that moved every sample would
       * rebuild the playfield sixty times a second, and one that never moved would freeze it.
       *
       * Sampled every 50 ms rather than at three instants, because "nowhere in between" is a claim
       * about a window and not about two endpoints. The third instant — the arc's final Miss at
       * `end + bad + grace` — is recorded because it *does* move the signature: "nowhere in
       * between" is about this window, not about there being only two changes ever.
       */
      const { state: fresh } = rig([openingArc()], THREE_LANES);

      const at = (timeMs: number) => laneSignatureOf(playTo(fresh, timeMs));
      const before = at(ARC_SPAWN_MS - 200);
      const spawned = at(ARC_SPAWN_MS);
      const settled = at(ARC_END_MS);

      assert.notEqual(spawned, before, 'the spawn puts the lane in the picture, so the signature moves');
      assert.notEqual(settled, spawned, 'the settle takes it out again, so the signature moves again');

      for (let timeMs = ARC_SPAWN_MS; timeMs < ARC_END_MS; timeMs += 50) {
        assert.equal(
          at(timeMs),
          spawned,
          `the signature moved inside the arc's window at ${timeMs} ms — a per-frame rebuild of the ` +
            'playfield follows from exactly that',
        );
        const picture = lanePictureOf(playTo(fresh, timeMs));
        assert.deepEqual(
          picture.flux.map(lane => lane.id),
          ['left'],
          `${timeMs} ms: the lane is in flux for the whole window, and nothing else is`,
        );
        // `flux ⊆ live` by construction, asserted at every sample so a later refactor cannot split
        // the two derivations the picture is built from.
        for (const lane of picture.flux) {
          assert.ok(
            picture.live.some(candidate => candidate.id === lane.id),
            `${timeMs} ms: ${lane.id} is in flux but not drawn`,
          );
        }
      }

      // And the Miss does move it: the ghost goes with the verdict, a `bad + grace` past the end.
      const missed = at(ARC_END_MS + judgementWindowsFor('expert').bad + MISS_GRACE_MS + 1);
      assert.notEqual(missed, settled, 'the final Miss hides the ghost, so the signature moves once more');
    });

    test('a solid target outlives its rail — the clause the two derivations exist for', () => {
      /*
       * §4.4's closing clause in the picture's own terms, and the case a **flattened** renderer would
       * lose: the closing arc takes `left`'s rail away at the authored end, and the hold still in
       * flight on it keeps the target `solid` until its tail at 14 000.
       *
       * Read off `lanePictureOf` rather than `laneTargetStates` alone, because this is exactly what
       * `Playfield` is handed: `targets.left === 'solid'` **and** `left` absent from both `live` and
       * `flux` is a picture a renderer drawing targets over the live set cannot produce.
       */
      const { hold, arc, play } = closingArcWithHoldInFlight();
      const closed = play();
      const picture = lanePictureOf(closed);

      assert.equal(closed.judgements[arc.index], 'perfect', 'the arc performed');
      assert.equal(picture.targets.left, 'solid', 'the target is still there');
      assert.ok(!idsOf(closed).includes('left'), 'while its rail has gone');
      assert.ok(!inFlux(closed, 'left'), 'and it is not in flux either — it is closed, and only its target remains');
      // The signature names the target state, not only the lane state: two lanes both `closed` can
      // carry different characters, which is what lets the memo see a rail-less target change.
      assert.equal(
        laneSignatureOf(closed).charAt(LANE_ORDER.indexOf('left')),
        'c',
        'the signature’s `left` character is "closed, solid" — the pair, not the lane alone',
      );

      // The last note lands, and with it the target: the picture returns to a lane with neither rail
      // nor target, which is the same signature a lane that never had one has.
      // The clock resolves a tail one instant *past* `endTimeMs + HOLD_TAIL_GRACE_MS` — the due
      // instant is the last one a late `up` could still claim (see `HOLD_TAIL_GRACE_MS`).
      const landed = playTo(closed, 14_000 + HOLD_TAIL_GRACE_MS + 1);
      assert.equal(landed.judgements[hold.index], 'perfect', 'the tail is the landing');
      assert.equal(lanePictureOf(landed).targets.left, 'hidden', 'the last note landed, so the target disappears');
      assert.notEqual(laneSignatureOf(landed), laneSignatureOf(closed), 'and the route would redraw');
      assert.ok(!idsOf(landed).includes('left'));
    });
  });

  /* ------------------------------------------------------------------------ */
  /* The arcs the picture hands the arc layer — phase 4, milestone 5          */
  /* ------------------------------------------------------------------------ */

  /**
   * `LanePicture.arcs` — each planned arc's **resolved** pair, its window and its kind.
   *
   * Four claims, and the first is the one the plan's "Tests and verification" section names as worth
   * carrying: the end target comes from the **run's** `config.lanes` rather than from `laneById`, the
   * reference layout. The wrong source is invisible at 1600 px — where every fixture before phase 4
   * lived — and ~59 px wrong at 2027, which is the width a device actually draws.
   *
   * The other three are the shape of the array: one entry per planned arc in chart order, the
   * resolved endpoints rather than the authored ones, and a signature that encodes the endpoints and
   * not only the kind — because a refold can re-pick an arc's lanes while its kind stays the same,
   * and that is exactly the stale-memo case the signature exists to prevent.
   */
  describe('the arcs the picture hands the arc layer', () => {
    /** The device-width layout the vacuity guard is about: 2027 is the width `geometry.test.ts` pins. */
    const wide = gameplayLayout(2027);

    test('the end target is the layout’s, not the reference layout’s', () => {
      /*
       * A closing arc `left → lowerLeft`, played on a **2027-wide** layout: `start` is given the
       * run's own `lanes` and `centre`, as `app/game.tsx` does, so every resolved target is the
       * device layout's.
       *
       * Then the assertion that matters is the pair of them: `to` **is** the run layout's target and
       * is **not** `laneById`'s. The `notDeepEqual` is not decoration — it is the vacuity guard.
       * Without it, an implementation that re-spelled `hitTargetCentre(laneById(endLane))` would be
       * green here at 1600 (where the two layouts agree) and wrong on every device, which is the
       * precise bug the plan says phase 4's drawing must not inherit.
       */
      const state = playTo(
        session({
          notes: [closingArc()],
          lanes: wide.lanes,
          centre: wide.centre,
        }),
        0,
      );

      const [arc] = lanePictureOf(state).arcs;
      assert.ok(arc, 'the run planned no arc to check');

      /*
       * Both endpoints are read through the **run's** lane table, by the id the arc names, and each
       * is asserted to differ from the reference layout's same id. The `notDeepEqual`s are not
       * decoration — they are the vacuity guard. An implementation that re-spelled
       * `hitTargetCentre(laneById(endLane))` would be green at 1600 (where the two layouts agree)
       * and wrong on every device, which is the precise bug the plan says phase 4 must not inherit.
       *
       * The start is read from `arc.startLane`, not from the authored `left`: a **closing** arc's
       * start lane is in flux from its own spawn (§4.4 — traffic stops arriving at a lane that is
       * about to disappear), so `resolveSpawnLanes` folds its head onto the nearest open lane at
       * that instant. That is phase 3's documented behaviour, and the drawn arc must follow it.
       */
      const endLane = wide.lanes.find(candidate => candidate.id === arc.endLane);
      const startLane = wide.lanes.find(candidate => candidate.id === arc.startLane);
      assert.ok(endLane, `the run layout carries no ${arc.endLane}`);
      assert.ok(startLane, `the run layout carries no ${arc.startLane}`);

      assert.equal(arc.endLane, 'lowerLeft', 'the authored end holds, so the arc ends there');
      assert.deepEqual(arc.to, hitTargetCentre(endLane), 'the arc ends on the run layout’s target');
      assert.notDeepEqual(
        arc.to,
        hitTargetCentre(laneById('lowerLeft')),
        'the arc ends on the reference layout’s target — the wrong source, invisible at 1600 px',
      );

      // The start target is the note's own hoisted `target`, which is how the sprite and the judge
      // both read it: one hoisted value, never a second lookup.
      const resolved = state.notes[0];
      assert.deepEqual(arc.from, resolved.target, 'the start is the note’s own target');
      assert.deepEqual(arc.from, hitTargetCentre(startLane), 'and the run layout’s target for that lane');
      assert.notDeepEqual(
        arc.from,
        hitTargetCentre(laneById(arc.startLane)),
        'and it is not the reference layout’s, either',
      );
      assert.equal(arc.startLane, resolved.geometry.id, 'the resolved, folded start lane');
      assert.notEqual(arc.startLane, state.config.notes[0].lane, 'which is not the authored `left`');

      // The window and the kind, from the resolved note and the repaired change.
      assert.equal(arc.headMs, ARC_HEAD_MS);
      assert.equal(arc.endMs, ARC_END_MS);
      assert.equal(arc.spawnMs, ARC_HEAD_MS - travelMs, 'the spawn is the head less the run’s travel');
      assert.equal(arc.kind, 'closing');
      // A closing arc's resolved start, named: §4.4 stops traffic arriving at a lane about to
      // disappear, so its head folds onto the nearest lane that is still open at its spawn.
      assert.equal(arc.startLane, 'upperLeft');
      assert.equal(arc.endLane, 'lowerLeft');
    });

    test('one arc per planned arc, in chart order, with the resolved endpoints', () => {
      /*
       * Three notes, two of them lanes changes, on a three-lane opening set — so both arcs are
       * planned and the tap between them is not. The picture's array is exactly the arcs, in chart
       * order, and each carries the **resolved** pair: `startLane` is the note's folded
       * `geometry.id`, which `resolveSpawnLanes` moves, never the authored `lane`.
       */
      const tapNote = note(2, { timeMs: 20_000, lane: 'upperLeft' });
      // The two arcs get distinct indices: `closingArc()` is also index 0, and `note.index` is the
      // key a judgement is filed under, so two notes sharing one would be a fixture bug rather than a
      // session one.
      const opening = { ...openingArc(), index: 0 };
      const closing = { ...closingArc(), index: 1 };
      const state = playTo(
        session({ notes: [opening, closing, tapNote], openingLanes: laneSetOf(THREE_LANES) }),
        0,
      );

      const { arcs } = lanePictureOf(state);
      assert.equal(arcs.length, 2, 'one entry per planned arc and none for the tap');
      assert.deepEqual(
        arcs.map(arc => arc.index),
        [0, 1],
        'chart order, indexed by the note a judgement is filed under',
      );

      for (const arc of arcs) {
        const resolved = state.notes[arc.index];
        assert.equal(arc.startLane, resolved.geometry.id, `arc ${arc.index}: the resolved start lane`);
        assert.equal(arc.endLane, resolved.toLane, `arc ${arc.index}: the resolved (refolded) end lane`);
        assert.deepEqual(arc.from, resolved.target, `arc ${arc.index}: the start is the note’s target`);
        assert.equal(arc.headMs, resolved.timeMs);
        assert.equal(arc.endMs, resolved.endTimeMs);
        // The kind is `refoldChange`'s — the chart's intent repaired against the run — which is the
        // same call `laneTargetStates` makes, so the drawn arc and the ghost cannot disagree.
        assert.equal(
          arc.kind,
          refoldChange(state.laneModel.changes[arc.index].spec, state.laneModel, state.config.lanes).kind,
        );
      }

      // The first is an opening arc on the three-lane set (`left` arrives if it is performed); the
      // second is a closing one. Asserted as a pair so the order is the chart's, not a sort's.
      assert.deepEqual(
        arcs.map(arc => arc.kind),
        ['opening', 'closing'],
      );
    });

    test('a refolded arc names the lane it is really drawn between, not the authored pair', () => {
      /*
       * Phase 3's D5, drawn: `left → upperLeft` against `{upperLeft, lowerLeft, upperRight}` has no
       * kind as authored, so §4.6 repairs both endpoints. The resolved note carries the repaired
       * pair (`upperLeft → lowerLeft`) and the authored one stays on `config.notes` — and the arc the
       * player sees is the repaired one, on the repaired lanes.
       *
       * This is also the case a renderer reading `config.notes` would get silently wrong: it would
       * draw a chord between two lanes one of which is not even open.
       */
      const crossed = note(0, {
        timeMs: ARC_HEAD_MS,
        lane: 'left',
        type: 'laneChange',
        toLane: 'upperLeft',
        durationMs: ARC_DURATION_MS,
      });
      const state = playTo(session({ notes: [crossed], openingLanes: laneSetOf(THREE_LANES) }), 0);

      const [arc] = lanePictureOf(state).arcs;
      assert.ok(arc);
      assert.equal(arc.startLane, 'upperLeft', 'the repaired start, not the authored `left`');
      assert.equal(arc.endLane, 'lowerLeft', 'the repaired end, not the authored `upperLeft`');
      assert.notEqual(arc.startLane, state.config.notes[0].lane, 'the authored pair is untouched on the config');
      assert.notEqual(arc.endLane, state.config.notes[0].toLane);
      assert.equal(arc.kind, 'closing');
      // And the picture's own endpoints are those lanes' targets, so the drawing and the judgement
      // agree by construction rather than by two files agreeing on an id.
      assert.deepEqual(arc.from, hitTargetCentre(laneById('upperLeft')));
      assert.deepEqual(arc.to, hitTargetCentre(laneById('lowerLeft')));
    });

    test('the signature moves when a re-resolve changes an arc’s endpoints, at the same kind', () => {
      /*
       * The stale-memo case the arc characters exist for, and it needs a fixture where the **kind**
       * does not change: two closing arcs of `left → lowerLeft`, the first performed (closing `left`)
       * and the second authored against the lane the first took away. Once the first has settled,
       * the second's authored pair no longer holds — its start folds and its end is re-picked — but
       * it is still a closing arc. A signature that encoded the kind alone would be identical before
       * and after, and the route's memo would go on drawing the arc between its old endpoints.
       *
       * The fixture is also the reason the signature names lane **ids**: the lanes' own state
       * characters can be equal while the arc's endpoints differ, because both endpoints sit on lanes
       * that are open (or in flux) either way.
       */
      const arcA = note(0, {
        timeMs: ARC_HEAD_MS,
        lane: 'left',
        type: 'laneChange',
        toLane: 'lowerLeft',
        durationMs: ARC_DURATION_MS,
      });
      const arcB = note(1, {
        timeMs: 20_000,
        lane: 'left',
        type: 'laneChange',
        toLane: 'lowerLeft',
        durationMs: ARC_DURATION_MS,
      });

      const fresh = playTo(session({ notes: [arcA, arcB] }), 0);
      const missed = playTo(fresh, ARC_END_MS + 1);

      // Perform the first arc: press its head, drag the chord, release on its end target.
      const from = fresh.notes[0].target;
      const to = hitTargetCentre(laneById(fresh.notes[0].toLane as LaneId));
      const fractions = [0.5, 0.62, 0.74, 0.86, 0.94];
      const samples: PointerSample[] = [down(from, ARC_HEAD_MS)];
      fractions.forEach((fraction, index) => {
        samples.push(
          move(
            { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction },
            ARC_END_MS - 100 - (fractions.length - index) * 40,
          ),
        );
      });
      samples.push(up(to, ARC_END_MS - 100));
      const performed = playTo(feed(fresh, samples), ARC_END_MS + 1);

      assert.equal(performed.judgements[0], 'perfect', 'the first arc performed');
      assert.equal(performed.laneModel.changes[0].performed, true);

      const performedArcs = lanePictureOf(performed).arcs;
      const missedArcs = lanePictureOf(missed).arcs;
      assert.equal(performedArcs[1].kind, 'closing', 'the second arc is still a closing arc');
      assert.equal(missedArcs[1].kind, 'closing', 'in both runs');

      // The endpoints differ, and that difference is the whole assertion: the second arc's start
      // moved off `left`, which the performed first arc took away.
      assert.notEqual(performedArcs[1].startLane, missedArcs[1].startLane, 'the re-resolve moved the start lane');
      assert.deepEqual(missedArcs[1].startLane, 'left', 'unperformed, it keeps its authored start');
      assert.equal(performedArcs[1].startLane, 'upperLeft', 'performed, it folds onto the lane that is still open');

      // And the signature sees it — the lanes' own characters differ too here (one lane's state
      // moved), so the claim is about the whole string, which is what the route keys its memo on.
      assert.notEqual(laneSignatureOf(performed), laneSignatureOf(missed), 'the memo key moved with the picture');

      // The arc group itself: three characters per arc, appended after the six lane characters. The
      // milestone-4 tests deliberately assert no exact length, so only the tail is asserted here.
      const suffix = (state: GameplayState) => laneSignatureOf(state).slice(LANE_ORDER.length);
      assert.equal(suffix(performed).length, 6, 'two arcs, three characters each');
      assert.equal(suffix(missed).length, 6);
      assert.notEqual(suffix(performed).slice(3), suffix(missed).slice(3), 'the second arc’s own group moved');
    });
  });
});
