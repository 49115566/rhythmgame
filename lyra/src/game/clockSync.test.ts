/**
 * The clock sync: two numbers, a hysteresis rule, and a guarantee that no note moves backwards.
 *
 * `clockSync.ts` decides how far the picture may lead the judge and how fast it may be brought
 * back; this file drives it. Every case below is one a device can produce and a unit test cannot
 * otherwise see, which is why the decision was kept out of `useSongClock.ts` in the first place —
 * that file imports Reanimated and no Node test can load it.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  CLOCK_SYNC_HOLD_MS,
  CLOCK_SYNC_STEP_MS,
  CLOCK_SYNC_TOLERANCE_MS,
  EMPTY_CLOCK_SYNC,
  applyClockCorrection,
  nextClockSync,
  type ClockSyncState,
} from '@/game/clockSync';

/** Feed the rule a steady gap for `totalMs`, at `stepMs` intervals, and return the final state. */
function holdGap(gapMs: number, totalMs: number, intervalMs = 100, start: ClockSyncState = EMPTY_CLOCK_SYNC): ClockSyncState {
  let state = start;
  for (let elapsed = 0; elapsed < totalMs; elapsed += intervalMs) {
    state = nextClockSync(state, {
      rendererMs: 10_000 + gapMs,
      judgeMs: 10_000,
      elapsedMs: intervalMs,
    });
  }
  return state;
}

describe('the tolerance band', () => {
  test('the band is under Expert’s Perfect window, so a felt lead is outside it', () => {
    // ±35 ms is the tightest judgement window in the game; a lead a player could feel as "that
    // note was on the ring and would not take" has to be outside the band to be chased at all.
    assert.ok(CLOCK_SYNC_TOLERANCE_MS < 35, `tolerance ${CLOCK_SYNC_TOLERANCE_MS} must be under Expert's perfect window`);
    // And it must cover the honest one-frame difference the two readers have by construction.
    assert.ok(CLOCK_SYNC_TOLERANCE_MS >= 17, 'the band must cover one 60 Hz frame of sampling difference');
  });

  test('agreement moves nothing, and resets the persistence timer', () => {
    const state = nextClockSync({ correctionMs: 0, heldMs: 300, excessMs: 0 }, {
      rendererMs: 5000 + 10,
      judgeMs: 5000,
      elapsedMs: 100,
    });
    assert.equal(state.correctionMs, 0, 'no correction inside the band');
    assert.equal(state.heldMs, 0, 'the timer resets the moment the readers agree');
    assert.equal(state.excessMs, 10);
  });

  test('exactly on the boundary is inside the band', () => {
    const at = nextClockSync(EMPTY_CLOCK_SYNC, {
      rendererMs: CLOCK_SYNC_TOLERANCE_MS,
      judgeMs: 0,
      elapsedMs: 100,
    });
    assert.equal(at.heldMs, 0, 'the band is inclusive — a gap of exactly the tolerance is not a defect');
    assert.equal(at.correctionMs, 0);
  });
});

describe('the persistence rule', () => {
  test('a brief excursion is ignored entirely', () => {
    // One bad frame, or one noisy comparison: the gap is real at that instant and gone a moment
    // later. Correcting it would make the picture chase noise for the rest of the song.
    const brief = holdGap(200, CLOCK_SYNC_HOLD_MS - 100);
    assert.equal(brief.correctionMs, 0, 'a gap shorter than the hold time must not move the picture');
    assert.ok(brief.heldMs > 0, 'but the timer does accumulate, so a real gap is caught next interval');
  });

  test('a persistent gap is corrected once the hold time has passed', () => {
    const held = holdGap(200, CLOCK_SYNC_HOLD_MS + 100);
    assert.ok(held.correctionMs > 0, `a gap held for ${CLOCK_SYNC_HOLD_MS} ms must be corrected`);
  });

  test('a gap that is interrupted restarts its clock', () => {
    // Outside the band for most of the hold time, then one good sample: the next excursion starts
    // from zero, which is what makes the rule "continuous" rather than "cumulative".
    let state = holdGap(200, CLOCK_SYNC_HOLD_MS - 100);
    assert.ok(state.heldMs > 0);
    state = nextClockSync(state, { rendererMs: 10_000, judgeMs: 10_000, elapsedMs: 100 });
    assert.equal(state.heldMs, 0);
    state = nextClockSync(state, { rendererMs: 10_200, judgeMs: 10_000, elapsedMs: 100 });
    assert.equal(state.heldMs, 100, 'the count restarts from one interval, not from where it left off');
    assert.equal(state.correctionMs, 0, 'and nothing was corrected from the interrupted excursion');
  });
});

describe('convergence', () => {
  test('the correction closes a large gap in bounded steps rather than snapping', () => {
    // 500 ms of lead is far past anything a player should ever see, and is here to show the shape:
    // the correction grows by one step per interval, never in one jump.
    let state = EMPTY_CLOCK_SYNC;
    const perStep: number[] = [];
    for (let step = 0; step < 40; step += 1) {
      const previous = state.correctionMs;
      state = nextClockSync(state, { rendererMs: 10_500, judgeMs: 10_000, elapsedMs: CLOCK_SYNC_HOLD_MS });
      perStep.push(state.correctionMs - previous);
    }

    for (const step of perStep) {
      assert.ok(step >= 0, 'the correction never runs the wrong way against a positive lead');
      assert.ok(step <= CLOCK_SYNC_STEP_MS, `a single step was ${step} ms; it must not exceed the bound`);
    }
    assert.ok(state.correctionMs > CLOCK_SYNC_STEP_MS, 'and it does make progress');
  });

  test('it converges onto the gap and stops rather than overshooting forever', () => {
    const gap = 60;
    const settled = holdGap(gap, 60_000);
    assert.ok(
      Math.abs(settled.correctionMs - gap) <= CLOCK_SYNC_STEP_MS,
      `correction ${settled.correctionMs} did not settle on the ${gap} ms gap`,
    );
    // And having settled, further intervals do not keep adding to it.
    const after = nextClockSync(settled, { rendererMs: 10_000 + gap, judgeMs: 10_000, elapsedMs: 100 });
    assert.equal(after.correctionMs, settled.correctionMs, 'a settled correction must be stable');
  });

  test('a picture that is behind is corrected the other way, with the same bound', () => {
    const behind = holdGap(-200, CLOCK_SYNC_HOLD_MS + 500);
    assert.ok(behind.correctionMs < 0, 'a renderer behind the judge needs a negative correction');
    assert.ok(
      behind.correctionMs >= -CLOCK_SYNC_STEP_MS * 20,
      'and it is bounded by the same per-step rule, not by the size of the gap',
    );
  });

  test('the correction is not unwound the instant the gap closes', () => {
    /*
     * With a correction of a few ms against a 34 ms band, unwinding on the first quiet sample would
     * oscillate around the band's edge every interval — a permanent, pointless wobble in the
     * picture. Holding it is invisible: the residual it leaves is inside the band by definition.
     */
    const corrected = holdGap(200, CLOCK_SYNC_HOLD_MS + 500);
    assert.ok(corrected.correctionMs > 0);

    const quiet = nextClockSync(corrected, { rendererMs: 10_000, judgeMs: 10_000, elapsedMs: 100 });
    assert.equal(quiet.correctionMs, corrected.correctionMs, 'a quiet interval keeps the correction');
  });
});

describe('degenerate inputs', () => {
  test('an unmeasured clock holds the state rather than resetting it', () => {
    // A `NaN` is "the clock has not anchored", not "the gap is zero" — treating it as agreement
    // would clear the persistence timer every time the clock hiccuped and no gap would ever be
    // held long enough to correct.
    const state: ClockSyncState = { correctionMs: 8, heldMs: 400, excessMs: 40 };
    assert.deepEqual(nextClockSync(state, { rendererMs: Number.NaN, judgeMs: 0, elapsedMs: 100 }), state);
    assert.deepEqual(nextClockSync(state, { rendererMs: 0, judgeMs: Number.NaN, elapsedMs: 100 }), state);
    assert.deepEqual(nextClockSync(state, { rendererMs: 0, judgeMs: 0, elapsedMs: Number.NaN }), state);
    assert.deepEqual(nextClockSync(state, { rendererMs: 0, judgeMs: 0, elapsedMs: -1 }), state);
  });

  test('a zero elapsed interval cannot accumulate a hold', () => {
    // The route feeds this from a wall clock, and a double-fired interval must not count twice.
    const state = nextClockSync(EMPTY_CLOCK_SYNC, { rendererMs: 10_500, judgeMs: 10_000, elapsedMs: 0 });
    assert.equal(state.heldMs, 0);
    assert.equal(state.correctionMs, 0);
  });

  test('the empty state is a real value, so a run can start from it', () => {
    assert.equal(EMPTY_CLOCK_SYNC.correctionMs, 0);
    assert.equal(EMPTY_CLOCK_SYNC.heldMs, 0);
    assert.deepEqual(nextClockSync(EMPTY_CLOCK_SYNC, { rendererMs: 0, judgeMs: 0, elapsedMs: 100 }).correctionMs, 0);
  });
});

describe('applying the correction never rewinds a note', () => {
  test('a corrected position ahead of the previous one is published as-is', () => {
    assert.equal(applyClockCorrection(1000, 900, 4), 996);
  });

  test('a correction that would move backwards holds the previous position instead', () => {
    // The whole guarantee: the picture slows down, it never jumps back. 1000 − 40 is behind the
    // 990 already drawn, so 990 is what the player keeps seeing until the raw clock catches up.
    assert.equal(applyClockCorrection(1000, 990, 40), 990);
    assert.equal(applyClockCorrection(900, 990, 40), 990);
  });

  test('a non-finite raw position or correction cannot corrupt the picture', () => {
    assert.equal(applyClockCorrection(Number.NaN, 500, 4), 500, 'a NaN raw position keeps the last good one');
    // A NaN correction is treated as zero rather than as NaN: a NaN position would draw every note
    // at the origin, which is a worse failure than not correcting at all.
    assert.equal(applyClockCorrection(1000, 900, Number.NaN), 1000);
  });

  test('a correction of zero is the identity, so an undisturbed run is unchanged', () => {
    for (const raw of [0, 1, 5000, 51_428.571]) {
      assert.equal(applyClockCorrection(raw, 0, 0), raw);
    }
  });

  test('the monotone guarantee holds over a whole convergence, frame by frame', () => {
    /*
     * The composed property, which is the one that actually matters on a device: run the rule and
     * the clamp together across a gap closing, and assert the published value never decreases.
     * A rewind is the one failure a player would see instantly; a slow catch-up is invisible.
     */
    let state = EMPTY_CLOCK_SYNC;
    let published = 0;
    let raw = 20_000;

    for (let step = 0; step < 120; step += 1) {
      // The picture runs ahead of the judge and both advance at 1×, so the gap persists.
      state = nextClockSync(state, { rendererMs: raw, judgeMs: raw - 300, elapsedMs: CLOCK_SYNC_HOLD_MS });
      const next = applyClockCorrection(raw, published, state.correctionMs);
      assert.ok(next >= published, `the published position went backwards: ${published} → ${next}`);
      published = next;
      raw += 16;
    }

    assert.ok(state.correctionMs > 0, 'and the run did correct something, so the sweep is not vacuous');
  });
});
