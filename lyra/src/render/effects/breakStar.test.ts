/**
 * The break supernova arithmetic — phase 9, milestone 3.
 *
 * `breakStar.ts` is pure and `EffectsLayer.tsx` cannot be loaded by a Node test (Skia and React
 * Native throw at import time), so this file is the milestone's whole machine-checkable surface.
 * What it can honestly prove is the class of thing that is invisible in a diff and obvious on a
 * phone:
 *
 * 1. **The expansion ends exactly on the rim and never passes it.** Asserted against
 *    `@/game/tuning`, not against a literal, because `geometry.ts#targetRingRadius('break')` *is*
 *    `hitRadiusPxFor('break')` — so "the star fills the rim" is a statement about the drawn circle.
 * 2. **The window has two ends, and the gap between two breaks is not one.** The plan's ramps hold
 *    at `1` forever, which is correct for the ramp and wrong for the drawing: `activeBreakWindow`
 *    is what stops a fully charged star sitting at the centre through the outro.
 * 3. **A missed break charges and withdraws; it never expands.** And a break judged *earlier* in
 *    the song cannot suppress a later break's charge — the latch is per-window.
 * 4. **A stalled clock draws nothing.** `NaN` in every ramp, every predicate and the frame.
 *
 * Plus the constants asserted as facts, so a build turn that halves a duration has to change a test
 * whose name says what it measures, and a chart-level assertion that no shipped chart can put two
 * supernovas on screen at once.
 *
 * # The source scans
 *
 * `EffectsLayer.tsx` and `app/game.tsx` are the halves nothing can import, so the failure modes are
 * checked as text with the `bursts.test.ts` stripper (comments first, because both files' headers
 * *discuss* the very strings asserted absent):
 *
 * - the layer still has **no time source of its own** and **no asset decode**, which is
 *   milestone 2's contract and must survive this one;
 * - the layer calls `breakStarFrame(` — the branch lives in the pure module, not re-derived here;
 * - the route calls `judgeBreak(` exactly once, inside the judgement effect, guarded on `'miss'`;
 * - neither file computes the rim inline: `170` and `hitRadiusPxFor(` appear in neither.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { BREAK_RADIUS_DESIGN_PX, hitRadiusPxFor } from '@/game/tuning';
import type { NoteInstance } from '@/game/types';
import {
  activeBreakWindow,
  BREAK_CHARGE_LEAD_MS,
  BREAK_EXPAND_MS,
  BREAK_STAR_BASE_FRACTION,
  BREAK_STAR_CHARGE_OPACITY,
  BREAK_STAR_COLOUR,
  BREAK_STAR_INNER_FRACTION,
  BREAK_STAR_POINTS,
  BREAK_STAR_RIM_PX,
  BREAK_STAR_STROKE_PX,
  BREAK_STAR_UNIT_PATH,
  breakChargeProgress,
  breakChargeRadiusPx,
  breakExpandProgress,
  breakNoteTimesMs,
  breakRadiusPx,
  breakStarAnchor,
  breakStarFrame,
  breakStarPath,
  breakStarPoints,
  breakStarStrokeUnit,
  breakStarWindow,
} from '@/render/effects/breakStar';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/** The three break instants the shipped charts carry, from the tightest one (pixel-heart). */
const SHIPPED_BREAKS: readonly number[] = [34_286, 37_714, 39_429];

/** A break note, as `lanes.ts#notesForLaneHistory` hands one to the judge and the renderer. */
function breakNote(timeMs: number, index = 0): NoteInstance {
  const target = { x: 800, y: 480 };
  return {
    index,
    timeMs,
    lane: 'upperLeft',
    type: 'break',
    geometry: { from: { x: 0, y: 0 }, to: target, laneId: 'left' } as unknown as NoteInstance['geometry'],
    target,
  };
}

/** A tap note, so "which notes are breaks" has something to refuse. */
function tapNote(timeMs: number, index = 0): NoteInstance {
  const target = { x: 100, y: 100 };
  return {
    index,
    timeMs,
    lane: 'lowerLeft',
    type: 'tap',
    geometry: { from: { x: 0, y: 0 }, to: target, laneId: 'centre' } as unknown as NoteInstance['geometry'],
    target,
  };
}

/** The frame at `songTimeMs` for a run that has judged nothing. */
function unjudged(songTimeMs: number, breakTimesMs: readonly number[] = SHIPPED_BREAKS) {
  return breakStarFrame({ breakTimesMs, judgedAtMs: Number.NaN, songTimeMs });
}

/* -------------------------------------------------------------------------- */
/* 1. The constants, asserted so a change has to be deliberate                */
/* -------------------------------------------------------------------------- */

describe('the constants are facts with reasons, not defaults', () => {
  test('the charge leads the break by 600 ms and the expansion takes 520', () => {
    // The plan names both. The assertion is here so halving either is a change to a test whose
    // name states the duration rather than a one-character diff.
    assert.equal(BREAK_CHARGE_LEAD_MS, 600);
    assert.equal(BREAK_EXPAND_MS, 520);
  });

  test('the charge is under one beat at 100 BPM and the expansion under two at 168', () => {
    // The reasons in the module header, as arithmetic: 600 ms is one beat at 100 BPM, and 520 ms
    // is short enough to be over before a burst's own 420 ms has read as a separate event.
    assert.equal(BREAK_CHARGE_LEAD_MS, 60_000 / 100);
    assert.ok(BREAK_EXPAND_MS < 2 * (60_000 / 168), 'the expansion runs past two beats at 168 BPM');
  });

  test('the two windows a break owns cannot overlap, even on the tightest chart', () => {
    // Two breaks 1715 ms apart (pixel-heart) against 600 + 520 = 1120: two supernovas can never be
    // on screen at once, which is what lets the layer mount a single star.
    assert.ok(BREAK_CHARGE_LEAD_MS + BREAK_EXPAND_MS < 1715);
  });

  test('the resting star is a visible fraction of the rim, faint rather than solid', () => {
    // The wireframe's 6 %-wide centre star scaled into the rim, drawn at the rim's own 0.35 so the
    // star and its rim read as one object at rest.
    assert.ok(BREAK_STAR_BASE_FRACTION > 0 && BREAK_STAR_BASE_FRACTION < 1, 'the base must sit inside the rim');
    assert.ok(
      BREAK_STAR_CHARGE_OPACITY > 0 && BREAK_STAR_CHARGE_OPACITY < 1,
      `a charge at ${BREAK_STAR_CHARGE_OPACITY} is invisible or solid`,
    );
    assert.equal(BREAK_STAR_POINTS, 5);
    assert.ok(BREAK_STAR_INNER_FRACTION > 0 && BREAK_STAR_INNER_FRACTION < 1);
    assert.ok(BREAK_STAR_STROKE_PX > 0 && BREAK_STAR_STROKE_PX < 2 * hitRadiusPxFor('break'));
  });

  test('the star is white, and the rim around it is the song’s', () => {
    // `A_BREAK` says "faint white star". Asserted so a later palette pass changes this line
    // deliberately rather than by copying a `SONG_PALETTE` value in.
    assert.equal(BREAK_STAR_COLOUR, '#ffffff');
  });

  test('the rim is `hitRadiusPxFor(brake)` — the number `Playfield.tsx` draws', () => {
    // Against `tuning.ts`, not a literal: the drawn rim *is* the touch radius, so this is "the
    // expansion ends on the line the player can see". A change to the tuning radius moves both.
    assert.equal(BREAK_STAR_RIM_PX, hitRadiusPxFor('break'));
    assert.equal(BREAK_STAR_RIM_PX, BREAK_RADIUS_DESIGN_PX);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The radius never passes the rim                                         */
/* -------------------------------------------------------------------------- */

describe('the expansion ends on the rim and stops there', () => {
  test('progress 0 is the base radius and progress 1 is exactly the rim', () => {
    const base = BREAK_STAR_RIM_PX * BREAK_STAR_BASE_FRACTION;
    assert.ok(Math.abs(breakRadiusPx(0) - base) < 1e-9, `the star starts at ${breakRadiusPx(0)}, not ${base}`);
    assert.equal(breakRadiusPx(1), hitRadiusPxFor('break'), 'the star does not reach the drawn rim exactly');
  });

  test('a sweep across 0 → 1 is monotone and never exceeds the rim', () => {
    // The invariant rather than three sample points: an ease that overshot would still pass the
    // endpoint tests.
    let previous = -1;
    for (let step = 0; step <= 100; step += 1) {
      const radius = breakRadiusPx(step / 100);
      assert.ok(radius >= previous - 1e-12, `the radius fell at progress ${step / 100}`);
      assert.ok(radius <= BREAK_STAR_RIM_PX + 1e-12, `the radius passed the rim at ${step / 100}`);
      previous = radius;
    }
  });

  test('nonsense input still lands between zero and the rim', () => {
    // A progress above 1 (a lagging clock), a negative one, and `NaN`: all must be a drawable
    // radius rather than a mark bigger than the field or a `NaN` paint.
    for (const progress of [-1, -0.001, 1.001, 100, Number.NaN, Number.POSITIVE_INFINITY]) {
      const radius = breakRadiusPx(progress);
      assert.ok(Number.isFinite(radius), `progress ${progress} produced ${radius}`);
      assert.ok(radius >= 0 && radius <= BREAK_STAR_RIM_PX + 1e-12, `progress ${progress} produced ${radius}`);
    }
  });

  test('the charge swells from nothing to the base radius', () => {
    // "The radius is 0 before the charge" has to be true of the drawing, not only of the wall of
    // constants: the faint star appears by growing, never at its resting size.
    assert.equal(breakChargeRadiusPx(0), 0);
    assert.ok(Math.abs(breakChargeRadiusPx(1) - BREAK_STAR_RIM_PX * BREAK_STAR_BASE_FRACTION) < 1e-9);
    assert.ok(breakChargeRadiusPx(0.5) > 0 && breakChargeRadiusPx(0.5) < breakChargeRadiusPx(1));
    assert.equal(breakChargeRadiusPx(Number.NaN), 0);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The charge's two ends                                                   */
/* -------------------------------------------------------------------------- */

describe('the charge ramps from the lead to the instant and holds', () => {
  const breakAtMs = 37_714;

  test('0 at the lead and just before it, above 0 just after', () => {
    assert.equal(breakChargeProgress(breakAtMs, breakAtMs - BREAK_CHARGE_LEAD_MS), 0, 'the charge started early');
    assert.equal(breakChargeProgress(breakAtMs, breakAtMs - BREAK_CHARGE_LEAD_MS - 1), 0);
    assert.ok(breakChargeProgress(breakAtMs, breakAtMs - BREAK_CHARGE_LEAD_MS + 1) > 0, 'the charge never started');
  });

  test('1 at the instant and 1 far past it', () => {
    // The ramp holds rather than decaying: withdrawing the star is `activeBreakWindow`'s job, not
    // the ramp's — see the module header.
    assert.equal(breakChargeProgress(breakAtMs, breakAtMs), 1);
    assert.equal(breakChargeProgress(breakAtMs, breakAtMs + 10 * BREAK_CHARGE_LEAD_MS), 1);
  });

  test('the middle of the lead is half charged, and 0 for a stalled clock', () => {
    const half = breakChargeProgress(breakAtMs, breakAtMs - BREAK_CHARGE_LEAD_MS / 2);
    assert.ok(Math.abs(half - 0.5) < 1e-9, `half-way is ${half}`);
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.equal(breakChargeProgress(breakAtMs, bad), 0, `${bad} charged the star`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The expansion's three states                                            */
/* -------------------------------------------------------------------------- */

describe('the expansion fires only on a judged break', () => {
  const judgedAtMs = 20_000;

  test('null means "no break was judged" — the miss case', () => {
    // The whole point of returning a union: a missed break charges and withdraws, and the star
    // never expands. `NaN` is the absent instant the route's shared value starts at.
    assert.equal(breakExpandProgress(Number.NaN, judgedAtMs), null);
    assert.equal(breakExpandProgress(Number.NEGATIVE_INFINITY, judgedAtMs), null);
  });

  test('0 at the judged instant, 1 at the end and past it, monotone between', () => {
    assert.equal(breakExpandProgress(judgedAtMs, judgedAtMs), 0);
    assert.equal(breakExpandProgress(judgedAtMs, judgedAtMs + BREAK_EXPAND_MS), 1);
    assert.equal(breakExpandProgress(judgedAtMs, judgedAtMs + 10 * BREAK_EXPAND_MS), 1);

    let previous = -1;
    for (let step = 0; step <= 100; step += 1) {
      const progress = breakExpandProgress(judgedAtMs, judgedAtMs + (BREAK_EXPAND_MS * step) / 100);
      assert.ok(progress !== null, 'a judged break reported no progress');
      assert.ok(progress >= previous - 1e-12, `the expansion fell at step ${step}`);
      assert.ok(progress >= 0 && progress <= 1, `the expansion left [0, 1] at step ${step}`);
      previous = progress;
    }
  });

  test('0 before the judged instant rather than a negative progress', () => {
    assert.equal(breakExpandProgress(judgedAtMs, judgedAtMs - 1), 0);
    assert.equal(breakExpandProgress(judgedAtMs, judgedAtMs - BREAK_EXPAND_MS), 0);
  });

  test('the middle is past the half-way point — an impulse, not a linear inflate', () => {
    // The ease-out is the reading: most of the growth happens in the first frames. Asserted as an
    // inequality rather than a value so the easing curve stays a tuning choice.
    const half = breakExpandProgress(judgedAtMs, judgedAtMs + BREAK_EXPAND_MS / 2);
    assert.ok(half !== null && half > 0.5, `the expansion is ${half} at the half-way point`);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The window, which decides whether the star is drawn at all              */
/* -------------------------------------------------------------------------- */

describe('activeBreakWindow bounds when the star is on screen', () => {
  test('the window is [breakAt − lead, breakAt + expand)', () => {
    const window = breakStarWindow(10_000);
    assert.equal(window.startMs, 10_000 - BREAK_CHARGE_LEAD_MS);
    assert.equal(window.breakAtMs, 10_000);
    assert.equal(window.endMs, 10_000 + BREAK_EXPAND_MS);
  });

  test('null before the lead, non-null inside, null at and past the end', () => {
    const breakAtMs = 10_000;
    assert.equal(activeBreakWindow([breakAtMs], breakAtMs - BREAK_CHARGE_LEAD_MS - 1), null, 'lit before its lead');
    assert.notEqual(activeBreakWindow([breakAtMs], breakAtMs - BREAK_CHARGE_LEAD_MS), null, 'dark at its lead');
    assert.notEqual(activeBreakWindow([breakAtMs], breakAtMs), null, 'dark at the break’s instant');
    assert.notEqual(activeBreakWindow([breakAtMs], breakAtMs + BREAK_EXPAND_MS - 1), null, 'dark one ms early');
    assert.equal(activeBreakWindow([breakAtMs], breakAtMs + BREAK_EXPAND_MS), null, 'lit at the far edge');
    assert.equal(activeBreakWindow([breakAtMs], breakAtMs + 60_000), null, 'still lit a minute later');
  });

  test('null in the gap between two breaks — the reason it is a scan', () => {
    // Without this, "the star holds at full charge" would mean a 30.6 px star at 0.35 opacity
    // through the outro, which is scenery rather than feedback.
    const firstEnd = SHIPPED_BREAKS[0] + BREAK_EXPAND_MS;
    const secondStart = SHIPPED_BREAKS[1] - BREAK_CHARGE_LEAD_MS;
    assert.ok(firstEnd < secondStart, 'the fixture’s breaks are too close to have a gap');
    assert.equal(activeBreakWindow(SHIPPED_BREAKS, (firstEnd + secondStart) / 2), null, 'lit in the gap');
  });

  test('null for no breaks and for a stalled clock', () => {
    assert.equal(activeBreakWindow([], 10_000), null);
    assert.equal(activeBreakWindow(SHIPPED_BREAKS, Number.NaN), null);
    assert.equal(activeBreakWindow(SHIPPED_BREAKS, Number.POSITIVE_INFINITY), null);
  });

  test('the later break wins when two windows overlap', () => {
    // Cannot happen on a shipped chart (the gap is 1715 ms), but the rule has to be stated: an
    // overlapped star charges for the next thing, never the last one.
    const active = activeBreakWindow([10_000, 10_100], 10_050);
    assert.equal(active?.breakAtMs, 10_100);
  });

  test('a non-finite break time is skipped rather than poisoning the scan', () => {
    assert.equal(activeBreakWindow([Number.NaN], 10_000), null);
    assert.equal(activeBreakWindow([Number.NaN, 10_000], 10_000)?.breakAtMs, 10_000);
  });
});

/* -------------------------------------------------------------------------- */
/* 6. The frame, which is what the layer draws                                */
/* -------------------------------------------------------------------------- */

describe('breakStarFrame composes the two halves in the right order', () => {
  test('a missed break charges and withdraws, and never expands', () => {
    // The only visible difference between a hit and a miss at the centre, and the reason the frame
    // exists as a function: a miss has no judged instant, so the charge is all there is.
    assert.deepEqual(unjudged(SHIPPED_BREAKS[0] - BREAK_CHARGE_LEAD_MS - 1), { radiusPx: 0, opacity: 0 });
    const midCharge = unjudged(SHIPPED_BREAKS[0] - BREAK_CHARGE_LEAD_MS / 2);
    assert.ok(midCharge.opacity > 0 && midCharge.opacity < BREAK_STAR_CHARGE_OPACITY);
    assert.ok(midCharge.radiusPx > 0 && midCharge.radiusPx < BREAK_STAR_RIM_PX);

    // Past the break's instant the charge is full but the window still holds it...
    const atBreak = unjudged(SHIPPED_BREAKS[0]);
    assert.ok(Math.abs(atBreak.opacity - BREAK_STAR_CHARGE_OPACITY) < 1e-9, 'a missed break did not reach full charge');
    // ...and once the window closes, the miss leaves nothing behind.
    assert.deepEqual(unjudged(SHIPPED_BREAKS[0] + BREAK_EXPAND_MS), { radiusPx: 0, opacity: 0 });
  });

  test('a hit break jumps to the base radius at peak opacity, then reaches the rim and vanishes', () => {
    const judgedAtMs = SHIPPED_BREAKS[0] + 20;
    // One break only: with all three, `judgedAtMs + 10 × BREAK_EXPAND_MS` lands inside the *third*
    // break's window and the charge legitimately shows there. That is the next test's subject.
    const at = (songTimeMs: number) =>
      breakStarFrame({ breakTimesMs: [SHIPPED_BREAKS[0]], judgedAtMs, songTimeMs });

    const atJudgement = at(judgedAtMs);
    assert.ok(Math.abs(atJudgement.radiusPx - BREAK_STAR_RIM_PX * BREAK_STAR_BASE_FRACTION) < 1e-9, 'not the base radius');
    assert.equal(atJudgement.opacity, 1, 'the supernova is not at full opacity on its first frame');

    const almostOver = at(judgedAtMs + BREAK_EXPAND_MS - 1);
    assert.ok(almostOver.radiusPx > 0.99 * BREAK_STAR_RIM_PX, `the star only reached ${almostOver.radiusPx}`);

    assert.deepEqual(at(judgedAtMs + BREAK_EXPAND_MS), { radiusPx: 0, opacity: 0 });
    assert.deepEqual(at(judgedAtMs + 10 * BREAK_EXPAND_MS), { radiusPx: 0, opacity: 0 }, 'the expansion came back');
  });

  test('a hit break never shows two stars: the charge is suppressed from the judgement on', () => {
    // If the precedence were the other way round, a hit break would draw the charge *and* the
    // expansion in the same frame — two concentric stars where the player expects one. At peak
    // opacity, and never the charge's 0.35.
    const judgedAtMs = SHIPPED_BREAKS[0] + 10;
    const frame = breakStarFrame({ breakTimesMs: SHIPPED_BREAKS, judgedAtMs, songTimeMs: judgedAtMs + 1 });
    assert.ok(frame.opacity > 0.99, `the charge faded the supernova to ${frame.opacity}`);
    assert.ok(frame.opacity > BREAK_STAR_CHARGE_OPACITY);
    assert.ok(frame.radiusPx >= BREAK_STAR_RIM_PX * BREAK_STAR_BASE_FRACTION);
  });

  test('a hit judged late still finishes its expansion past the break’s window', () => {
    // A `bad` on Expert is up to 160 ms late (215 on Easy), so a legitimate hit can start
    // expanding near the end of its charge window. Clipping the expansion to that window would cut
    // a real hit's supernova off mid-flight, which is the one direction the frame must not err.
    const judgedAtMs = SHIPPED_BREAKS[0] + 160;
    const frame = breakStarFrame({ breakTimesMs: SHIPPED_BREAKS, judgedAtMs, songTimeMs: judgedAtMs + 300 });
    assert.ok(frame.opacity > 0, 'a late hit’s expansion was clipped');
    assert.ok(frame.radiusPx > BREAK_STAR_RIM_PX * BREAK_STAR_BASE_FRACTION);
  });

  test('a break judged for an earlier break cannot suppress a later one', () => {
    // The route keeps one judged instant for the whole run, so the latch has to be per-window: run
    // 1 hits break 1, run 2 misses break 2 — and break 2 must still charge.
    const judgedAtMs = SHIPPED_BREAKS[0] + 5;
    const frame = breakStarFrame({
      breakTimesMs: SHIPPED_BREAKS,
      judgedAtMs,
      songTimeMs: SHIPPED_BREAKS[1] - BREAK_CHARGE_LEAD_MS / 2,
    });
    assert.ok(frame.opacity > 0, 'a stale judged instant suppressed this break’s charge');
    assert.ok(Math.abs(frame.opacity - BREAK_STAR_CHARGE_OPACITY * 0.5) < 1e-9);
  });

  test('a sweep over a whole window never exceeds the rim and never goes negative', () => {
    const judgedAtMs = SHIPPED_BREAKS[0] + 5;
    const startMs = SHIPPED_BREAKS[0] - BREAK_CHARGE_LEAD_MS;
    const endMs = SHIPPED_BREAKS[0] + BREAK_EXPAND_MS;
    for (let step = 0; step <= 200; step += 1) {
      const songTimeMs = startMs + ((endMs - startMs) * step) / 200;
      const frame = breakStarFrame({ breakTimesMs: SHIPPED_BREAKS, judgedAtMs, songTimeMs });
      assert.ok(Number.isFinite(frame.radiusPx) && frame.radiusPx >= 0, `step ${step}: radius ${frame.radiusPx}`);
      assert.ok(frame.radiusPx <= BREAK_STAR_RIM_PX + 1e-12, `step ${step}: radius ${frame.radiusPx} passed the rim`);
      assert.ok(Number.isFinite(frame.opacity) && frame.opacity >= 0, `step ${step}: opacity ${frame.opacity}`);
      assert.ok(frame.opacity <= 1 + 1e-12, `step ${step}: opacity ${frame.opacity}`);
    }
  });

  test('a stalled clock draws nothing, and a stalled judged instant draws the charge', () => {
    // `alphaAt`'s precedent: `NaN` time is a state the app is genuinely in before the first anchor,
    // so it has to produce invisible-but-finite numbers rather than a `NaN` paint.
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const frame = breakStarFrame({ breakTimesMs: SHIPPED_BREAKS, judgedAtMs: bad, songTimeMs: bad });
      assert.deepEqual(frame, { radiusPx: 0, opacity: 0 }, `${bad} drew a star`);
    }
  });

  test('a run with no breaks at all draws nothing, ever', () => {
    // Two difficulties ship the same three breaks, but a chart with none must not fall through to
    // "the first break is undefined, so draw at the centre".
    for (const songTimeMs of [0, 5_000, 30_000, 60_000]) {
      assert.deepEqual(breakStarFrame({ breakTimesMs: [], judgedAtMs: Number.NaN, songTimeMs }), {
        radiusPx: 0,
        opacity: 0,
      });
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 7. Selecting the breaks, and the point they are drawn at                   */
/* -------------------------------------------------------------------------- */

describe('breakNoteTimesMs is a tested decision', () => {
  test('only break notes, ascending, and only finite instants', () => {
    const notes = [
      tapNote(1_000, 0),
      breakNote(3_000, 1),
      tapNote(2_000, 2),
      breakNote(Number.NaN, 3),
      breakNote(2_000, 4),
    ];
    assert.deepEqual(breakNoteTimesMs(notes), [2_000, 3_000]);
  });

  test('a chart with no break notes yields an empty list', () => {
    assert.deepEqual(breakNoteTimesMs([tapNote(1_000), tapNote(2_000)]), []);
    assert.deepEqual(breakNoteTimesMs([]), []);
  });

  test('the anchor is the break note’s own hoisted target, not geometry arithmetic', () => {
    // `rows.ts` aims every break at `layout.centre`, so taking the note's own point is what makes
    // the star and the rim `Playfield.tsx` draws at `layout.centre` the same point by construction.
    const note = breakNote(3_000);
    assert.deepEqual(breakStarAnchor([tapNote(1_000), note]), note.target);
  });

  test('a chart with no breaks still anchors somewhere finite', () => {
    const anchor = breakStarAnchor([tapNote(1_000)]);
    assert.ok(Number.isFinite(anchor.x) && Number.isFinite(anchor.y));
  });
});

/* -------------------------------------------------------------------------- */
/* 8. The star's path                                                         */
/* -------------------------------------------------------------------------- */

describe('the star is a closed five-point star at any radius', () => {
  test('it has two vertices per point, and the path closes', () => {
    const points = breakStarPoints(100);
    assert.equal(points.length, BREAK_STAR_POINTS * 2);
    assert.ok(breakStarPath(100).endsWith('Z'), 'the path is not closed');
  });

  test('the outer vertices are exactly the radius and the inner ones the fraction of it', () => {
    // The end of the expansion is a stated fact — "it fills the rim" — so the outermost vertex has
    // to be the radius exactly, or the star stops just short of the circle it fills.
    const radius = 50;
    const points = breakStarPoints(radius);
    const distances = points.map(point => Math.hypot(point.x, point.y));

    // Tolerance rather than equality: `hypot(cos(−π/2)·r, sin(−π/2)·r)` is the radius to within a
    // ulp, and `cos(−π/2)` is 6e-17 rather than 0.
    assert.ok(Math.abs(distances[0] - radius) < 1e-9, `the top vertex is at ${distances[0]}, not ${radius}`);
    for (let vertex = 1; vertex < distances.length; vertex += 2) {
      assert.ok(Math.abs(distances[vertex] - radius * BREAK_STAR_INNER_FRACTION) < 1e-9, `inner ${vertex} is off`);
    }
    for (let vertex = 0; vertex < distances.length; vertex += 2) {
      assert.ok(Math.abs(distances[vertex] - radius) < 1e-9, `outer ${vertex} is off`);
    }
  });

  test('it is upright, symmetric about the vertical axis, and deterministic', () => {
    const points = breakStarPoints(10);
    assert.ok(Math.abs(points[0].x) < 1e-12, 'the first point is not straight up');
    assert.ok(points[0].y < 0, 'the first point is not at the top');
    // Mirror symmetry: every vertex has a partner with the same y and the opposite x.
    for (const point of points) {
      const partner = points.find(other => Math.abs(other.y - point.y) < 1e-9 && Math.abs(other.x + point.x) < 1e-9);
      assert.ok(partner !== undefined, `(${point.x}, ${point.y}) has no mirror`);
    }
    assert.equal(breakStarPath(10), breakStarPath(10));
  });

  test('the path string is the points, rounded, and the unit path is the radius-1 star', () => {
    assert.equal(breakStarPath(1), BREAK_STAR_UNIT_PATH);
    const coordinates = breakStarPath(1).match(/-?\d+(\.\d+)?/g) ?? [];
    assert.equal(coordinates.length, BREAK_STAR_POINTS * 2 * 2, 'the path lost a vertex');
    assert.equal(buildFromPoints(breakStarPoints(1)), BREAK_STAR_UNIT_PATH);
  });

  test('nonsense radii produce a degenerate star rather than a NaN path', () => {
    for (const radius of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const path = breakStarPath(radius);
      assert.ok(!/NaN|Infinity/.test(path), `radius ${radius} produced ${path}`);
      assert.ok(path.endsWith('Z'));
    }
  });

  test('the stroke is divided by the scale, so the outline stays 3 design px', () => {
    // Skia multiplies a stroked path's width by the group transform: at the rim the unit path is
    // scaled 170×, so the width handed over has to be 3/170.
    for (const radius of [BREAK_STAR_RIM_PX * BREAK_STAR_BASE_FRACTION, 50, BREAK_STAR_RIM_PX]) {
      assert.ok(Math.abs(breakStarStrokeUnit(radius) * radius - BREAK_STAR_STROKE_PX) < 1e-9, `radius ${radius}`);
    }
    // At scale 0 nothing is drawn; the plain width is finite and usable, where `3/0` is `Infinity`.
    for (const radius of [0, -1, Number.NaN]) {
      assert.equal(breakStarStrokeUnit(radius), BREAK_STAR_STROKE_PX);
    }
  });
});

/** The same path string `breakStarPath` builds, from points — the equivalence asserted above. */
function buildFromPoints(points: { x: number; y: number }[]): string {
  const round = (value: number) => {
    const rounded = Math.round(value * 1e4) / 1e4;
    return rounded === 0 ? 0 : rounded;
  };
  return `${points.map((point, index) => `${index === 0 ? 'M' : 'L'}${round(point.x)} ${round(point.y)}`).join(' ')} Z`;
}

/* -------------------------------------------------------------------------- */
/* 9. A chart-level fact: two supernovas can never overlap                     */
/* -------------------------------------------------------------------------- */

describe('no shipped chart can put two supernovas on screen at once', () => {
  test('every consecutive pair of breaks is further apart than a whole window', () => {
    /*
     * Read the sixteen committed charts directly, like `song.test.ts` does: this is a fact about
     * the data the layer is drawn from, and the layer mounts exactly one star. If a future chart
     * breaks it, this fails here rather than on a phone where the second break's charge silently
     * replaces the first's expansion.
     */
    const chartsRoot = new URL('../../../charts/', import.meta.url);
    const files: string[] = [];
    for (const songDir of readdirSync(chartsRoot, { withFileTypes: true })) {
      if (!songDir.isDirectory()) continue;
      for (const file of readdirSync(new URL(`${songDir.name}/`, chartsRoot))) {
        if (file.endsWith('.json')) files.push(`${songDir.name}/${file}`);
      }
    }
    assert.equal(files.length, 16, `expected the sixteen committed charts, found ${files.length}`);

    const windowMs = BREAK_CHARGE_LEAD_MS + BREAK_EXPAND_MS;
    let tightest = Number.POSITIVE_INFINITY;

    for (const relative of files) {
      const chart = JSON.parse(readFileSync(new URL(`../../../charts/${relative}`, import.meta.url), 'utf8')) as {
        notes: { timeMs: number; type: string }[];
      };
      const breaks = chart.notes
        .filter(note => note.type === 'break')
        .map(note => note.timeMs)
        .sort((a, b) => a - b);

      assert.ok(breaks.length > 0, `${relative} ships no break notes, so nothing would ever charge`);
      for (let index = 1; index < breaks.length; index += 1) {
        const gap = breaks[index] - breaks[index - 1];
        tightest = Math.min(tightest, gap);
        assert.ok(gap > windowMs, `${relative} puts two breaks ${gap} ms apart, inside one ${windowMs} ms window`);
      }
    }

    // The measured number, so the headroom is visible rather than implied.
    assert.equal(tightest, 1715, `the tightest gap between two breaks is ${tightest} ms, not 1715`);
  });
});

/* -------------------------------------------------------------------------- */
/* 10. The layer and the route, read as text                                  */
/* -------------------------------------------------------------------------- */

/** Live code from a source file: block comments, then line comments, removed. */
function liveCodeOf(url: URL): string {
  const source = readFileSync(fileURLToPath(url), 'utf8');
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, '\n');
  return withoutBlocks
    .split('\n')
    .map(line => {
      const index = line.indexOf('//');
      return index === -1 ? line : line.slice(0, index);
    })
    .join('\n');
}

const LAYER = liveCodeOf(new URL('./EffectsLayer.tsx', import.meta.url));
const ROUTE = liveCodeOf(new URL('../../../app/game.tsx', import.meta.url));

describe('the layer draws the frame and does not re-derive it', () => {
  test('the stripped sources are substantial, so the scans below mean something', () => {
    assert.ok(LAYER.length > 2500, `EffectsLayer.tsx stripped to ${LAYER.length} chars — stripper or path broken?`);
    assert.ok(ROUTE.length > 20_000, `app/game.tsx stripped to ${ROUTE.length} chars — stripper or path broken?`);
  });

  test('milestone 2’s contract survived: no time source of its own, no asset decode', () => {
    // These are `bursts.test.ts`'s assertions too; repeated here because this milestone edited the
    // file, and a scan that only ran before the edit would not have noticed a regression after it.
    assert.ok(!/useFrameCallback/.test(LAYER), 'EffectsLayer drives itself from a frame callback');
    assert.ok(!/useSongClock/.test(LAYER), 'EffectsLayer creates a second clock');
    assert.ok(!/useImage\(/.test(LAYER), 'EffectsLayer starts an image decode');
    assert.ok(!/@\/assets\/registry/.test(LAYER), 'EffectsLayer reaches the asset registry');
    assert.ok(!/@\/game\/session/.test(LAYER), 'EffectsLayer imports the session');
    assert.ok(!/diagnostics/.test(LAYER), 'EffectsLayer reads diagnostics');
    assert.ok(!/input\(/.test(LAYER), 'EffectsLayer calls the reducer');
  });

  test('the layer calls breakStarFrame rather than re-deriving the branch', () => {
    // The precedence between the charge and the expansion is the one thing in this milestone that
    // cannot be seen in a diff and is wrong in one direction only. It lives in the pure module, so
    // a layer that re-derived it is the regression this scan exists for.
    assert.ok(/breakStarFrame\(/.test(LAYER), 'the layer does not call breakStarFrame');
  });

  test('the route calls judgeBreak once, inside the judgement effect, guarded on miss', () => {
    // One write per judged break, on the JS thread, in the effect that already fires once per
    // judgement — milestone 2's rule, and `tapInstrumentation.test.ts`'s.
    const calls = ROUTE.match(/judgeBreak\(/g) ?? [];
    assert.equal(calls.length, 1, `the route calls judgeBreak ${calls.length} times`);

    const effectStart = ROUTE.indexOf('useEffect(() => {');
    assert.ok(effectStart >= 0);
    assert.ok(ROUTE.indexOf('judgeBreak(') > effectStart, 'judgeBreak is called outside an effect');
    assert.ok(/lastJudgement !== 'miss'/.test(ROUTE), 'the route does not exclude a missed break');
    assert.ok(/type === 'break'/.test(ROUTE), 'the route does not require a break note');
  });

  test('neither file computes the rim inline', () => {
    // The rim is `hitRadiusPxFor('break')`, reached as a constant in `breakStar.ts` because a worklet
    // may not call a plain function. A second copy of 170 — or a `hitRadiusPxFor` call in the layer —
    // is the drift this milestone is built to avoid.
    for (const [name, source] of [
      ['EffectsLayer.tsx', LAYER],
      ['app/game.tsx', ROUTE],
    ] as const) {
      assert.ok(!/\b170\b/.test(source), `${name} types the rim radius out`);
      assert.ok(!/hitRadiusPxFor\(/.test(source), `${name} computes a hit radius itself`);
    }
  });
});
