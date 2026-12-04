/**
 * Judgement: the verdict, targeting, and auto-miss — phase 3, milestone 4.
 *
 * The milestone's payload test lives here: **window boundaries at exactly
 * ±35/±75/±110/±160 landing in the inclusive tier**, and the ±1 outside them not doing
 * so. A person cannot feel a 35 ms boundary, so this file is the only thing that can
 * say the windows land where they claim.
 *
 * Two fixture sets, deliberately:
 *
 * - **Explicit window objects** for the boundary table, so the test names the numbers
 *   it is asserting rather than reading them from `tuning.ts`. If the tuning pass moves
 *   Expert's windows, these tests move with a visible edit.
 * - **The real `JUDGEMENT_WINDOWS`** for the per-tier relationships (nested windows,
 *   never narrower on an easier tier), because those are properties of the table and
 *   should be checked against it.
 *
 * Every geometry fixture is built from the real `LANES` / `PLAYFIELD_CENTRE` rather
 * than hand-written coordinates: the radii are design-px budgets around real targets,
 * and a fixture at an invented point would prove nothing about whether the budget fits.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { DIFFICULTY_IDS, NOTE_TYPES } from '@/assets/types';
import {
  LANE_ORDER,
  PLAYFIELD_CENTRE,
  gameplayLayout,
  hitTargetCentre,
  laneById,
  targetRingRadius,
  type LaneId,
  type Point,
} from '@/game/geometry';
import {
  appendPointerSample,
  claimNote,
  expiryMsFor,
  isExpired,
  isWithinWindow,
  judgementFor,
  laneChangeJudge,
  measureMotion,
  type ClaimOptions,
  type ClaimResult,
  type LaneChangeDecision,
  type PointerSample,
  type PointerTrail,
} from '@/game/judgement';
import {
  FLICK_MIN_SPEED_PX_PER_S,
  GESTURE_SAMPLE_WINDOW_MS,
  GESTURE_TRAIL_MS,
  HIT_RADIUS_DESIGN_PX,
  BREAK_RADIUS_DESIGN_PX,
  JUDGEMENT_WINDOWS,
  LANE_CHANGE_MAX_BACKTRACK_PX,
  LANE_CHANGE_MIN_DURATION_MS,
  LANE_CHANGE_MIN_TRAVEL_FRACTION,
  MISS_GRACE_MS,
  hitRadiusPxFor,
  judgementWindowsFor,
  travelMsFor,
  type JudgementWindows,
} from '@/game/tuning';
import type { NoteInstance } from '@/game/types';
import type { NoteType } from '@/assets/types';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/** The milestone's Expert windows, written out rather than imported. */
const EXPERT: JudgementWindows = { perfect: 35, great: 75, good: 110, bad: 160 };

type NoteOptions = {
  timeMs?: number;
  lane?: LaneId;
  type?: NoteType;
  toLane?: LaneId;
  durationMs?: number;
  index?: number;
};

/**
 * A `NoteInstance` on a real lane (or the playfield centre for a break), shaped the
 * way `song.ts` resolves one — `target` hoisted, `geometry` the lane.
 *
 * The lane is an **id**, because schema v3 names a lane rather than indexing the lanes live at
 * its instant. `geometry` is looked up by that id, so a fixture cannot disagree with the chart a
 * player would author.
 */
function note(options: NoteOptions = {}): NoteInstance {
  const laneId = options.lane ?? 'upperLeft';
  const type = options.type ?? 'tap';
  const geometry = laneById(laneId);
  const resolved: NoteInstance = {
    index: options.index ?? 0,
    timeMs: options.timeMs ?? 1000,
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

/**
 * A `laneChange` fixture whose **end target** is exposed alongside the note.
 *
 * `note({ type: 'laneChange', toLane })` already sets `endTimeMs`, but a release test needs the end
 * lane's hit-target centre too, and the real geometry is where that comes from — a hand-written
 * point would prove nothing about whether the end ring fits.
 *
 * The pairs used are legal same-side ones (`upperLeft → lowerLeft`, `upperLeft → left`,
 * `lowerLeft → left`), never a pair the validator would reject for crossing the centre (§4.3): a
 * fixture the chart format refuses makes a weak test of a rule the format guards.
 */
function laneChangeNote(
  from: LaneId,
  to: LaneId,
  options: { timeMs?: number; durationMs?: number; index?: number } = {},
): { note: NoteInstance; endTarget: Point } {
  const timeMs = options.timeMs ?? 1000;
  const resolved = note({
    type: 'laneChange',
    lane: from,
    toLane: to,
    timeMs,
    durationMs: options.durationMs ?? 1000,
    index: options.index,
  });
  return { note: resolved, endTarget: hitTargetCentre(laneById(to)) };
}

/** The chord of a lane change as a unit vector, from the start target to the end target. */
function chord(startTarget: Point, endTarget: Point): Point {
  const length = Math.hypot(endTarget.x - startTarget.x, endTarget.y - startTarget.y);
  return { x: (endTarget.x - startTarget.x) / length, y: (endTarget.y - startTarget.y) / length };
}

/** A pointer sample at a point, in the design px the geometry uses. */
function sample(
  point: Point,
  timeMs: number,
  phase: PointerSample['phase'] = 'down',
  pointerId = 1,
): PointerSample {
  return { pointerId, timeMs, point, phase };
}

/** A trail along `from` → `to` over `durationMs`, sampled every `stepMs`. */
function straightTrail(
  from: Point,
  to: Point,
  timeMs: number,
  durationMs: number,
  stepMs = 10,
  pointerId = 1,
): PointerTrail {
  let trail: PointerTrail = { pointerId, samples: [] };
  const steps = Math.max(1, Math.round(durationMs / stepMs));
  for (let index = 0; index <= steps; index += 1) {
    const progress = index / steps;
    trail = appendPointerSample(
      trail,
      sample(
        { x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress },
        timeMs - durationMs + progress * durationMs,
        index === 0 ? 'down' : 'move',
        pointerId,
      ),
      GESTURE_TRAIL_MS,
    );
  }
  return trail;
}

/** The lane's outward unit direction, from the real geometry. */
function outward(laneId: LaneId): Point {
  const lane = laneById(laneId);
  const length = Math.hypot(lane.to.x - lane.from.x, lane.to.y - lane.from.y);
  return { x: (lane.to.x - lane.from.x) / length, y: (lane.to.y - lane.from.y) / length };
}

/** A point `distance` design px from `origin` along `direction`. */
function offset(origin: Point, direction: Point, distance: number): Point {
  return { x: origin.x + direction.x * distance, y: origin.y + direction.y * distance };
}

/** ±1e-9 — the tolerance `geometry.test.ts` uses for the same derived distances. */
function approx(actual: number, expected: number, tolerance = 1e-9): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} of ${expected} (off by ${Math.abs(actual - expected)})`,
  );
}

const NO_BREAK_SECTION: ClaimOptions = { windows: EXPERT, breakSection: null };
const CHART_BREAK_SECTION = { startMs: 37143, endMs: 45714 };

/** Claim, asserting one was made. Returns the claimed note. */
function claimedNote(result: ClaimResult): NoteInstance {
  assert.ok(result.claimed, 'expected a claim');
  return result.claimed;
}

/** Why a single-note claim was rejected, or `undefined` when it was claimed. */
function rejectionFor(result: ClaimResult): string | undefined {
  return result.claimed ? undefined : result.rejected[0]?.[1];
}

/* -------------------------------------------------------------------------- */
/* The verdict: window boundaries                                             */
/* -------------------------------------------------------------------------- */

describe('judgement windows are inclusive at exactly their boundary', () => {
  // The milestone's table, both signs. At the boundary → that tier; one ms outside → the
  // next tier down. Both halves are asserted because an exclusive-`<` typo would pass a
  // test that only checked the inside.
  const boundaries: [number, 'perfect' | 'great' | 'good' | 'bad', 'great' | 'good' | 'bad' | 'miss'][] = [
    [35, 'perfect', 'great'],
    [75, 'great', 'good'],
    [110, 'good', 'bad'],
    [160, 'bad', 'miss'],
  ];

  for (const [window, inside, outside] of boundaries) {
    test(`±${window} ms is ${inside}; ±${window + 1} ms is ${outside}`, () => {
      for (const sign of [1, -1] as const) {
        assert.equal(
          judgementFor(1000, 1000 + sign * window, EXPERT),
          inside,
          `${sign > 0 ? 'late' : 'early'} by exactly ${window}`,
        );
        assert.equal(
          judgementFor(1000, 1000 + sign * (window + 1), EXPERT),
          outside,
          `${sign > 0 ? 'late' : 'early'} by ${window + 1}`,
        );
        // One ms inside the boundary must still be that tier.
        assert.equal(
          judgementFor(1000, 1000 + sign * (window - 1), EXPERT),
          inside,
          `${sign > 0 ? 'late' : 'early'} by ${window - 1}`,
        );
      }
    });
  }

  test('dead on the note is Perfect, and the windows are monotone outward', () => {
    assert.equal(judgementFor(1000, 1000, EXPERT), 'perfect');

    let previous = judgementFor(1000, 1000, EXPERT);
    const order = ['perfect', 'great', 'good', 'bad', 'miss'];
    for (let error = 0; error <= 200; error += 1) {
      const current = judgementFor(1000, 1000 + error, EXPERT);
      assert.ok(order.indexOf(current) >= order.indexOf(previous), `regressed at ${error} ms`);
      previous = current;
    }
  });

  test('the verdict is symmetric in sign', () => {
    for (const error of [0, 10, 35, 36, 75, 76, 110, 111, 160, 161, 500]) {
      assert.equal(
        judgementFor(1000, 1000 + error, EXPERT),
        judgementFor(1000, 1000 - error, EXPERT),
        `error ${error}`,
      );
    }
  });

  test('isWithinWindow is exactly the Bad window, inclusive', () => {
    assert.equal(isWithinWindow(1000, 1160, EXPERT), true);
    assert.equal(isWithinWindow(1000, 1161, EXPERT), false);
    assert.equal(isWithinWindow(1000, 840, EXPERT), true);
    assert.equal(isWithinWindow(1000, 839, EXPERT), false);
  });
});

describe('the per-tier window table', () => {
  test('every tier has its windows, nested, and no tier is narrower than a harder one', () => {
    const order = ['easy', 'normal', 'hard', 'expert'] as const;
    for (const difficulty of DIFFICULTY_IDS) {
      const windows = judgementWindowsFor(difficulty);
      assert.ok(
        windows.perfect <= windows.great &&
          windows.great <= windows.good &&
          windows.good <= windows.bad,
        `${difficulty} windows are not nested`,
      );
    }

    // Harder = narrower, so walking from expert up to easy must never tighten a window.
    for (let index = 1; index < order.length; index += 1) {
      const easier = judgementWindowsFor(order[index]);
      const harder = judgementWindowsFor(order[index - 1]);
      for (const key of ['perfect', 'great', 'good', 'bad'] as const) {
        assert.ok(
          easier[key] <= harder[key],
          `${order[index]}'s ${key} (${easier[key]}) is wider than ${order[index - 1]}'s (${harder[key]})`,
        );
      }
    }
  });

  test('Expert is the milestone’s 35 / 75 / 110 / 160 and Easy is genuinely wider', () => {
    assert.deepEqual(JUDGEMENT_WINDOWS.expert, { perfect: 35, great: 75, good: 110, bad: 160 });
    assert.ok(JUDGEMENT_WINDOWS.easy.perfect >= 2 * JUDGEMENT_WINDOWS.expert.perfect);
  });
});

/* -------------------------------------------------------------------------- */
/* Expiry                                                                     */
/* -------------------------------------------------------------------------- */

describe('auto-miss expiry', () => {
  test('expiry is bad + grace after the note, and exclusive', () => {
    const noteAt1000 = note({ timeMs: 1000 });
    const expiry = expiryMsFor(1000, EXPERT, 40);
    assert.equal(expiry, 1200);

    assert.equal(isExpired(noteAt1000, 1199, EXPERT, 40), false);
    assert.equal(isExpired(noteAt1000, 1200, EXPERT, 40), false, 'still claimable at the instant');
    assert.equal(isExpired(noteAt1000, 1201, EXPERT, 40), true);
  });

  test('the grace keeps a note claimable after the clock has passed it', () => {
    const noteAt1000 = note({ timeMs: 1000 });
    // The clock is at 1190 ms — 190 ms past the note. Without the grace the note would
    // already be missed at 1160; with it, it is still claimable.
    assert.equal(isExpired(noteAt1000, 1190, EXPERT, 40), false);

    // A touch timestamped 1160 (the last ms of the Bad window, delivered late) still
    // claims the note, and is judged Bad rather than beaten to it by the pass.
    const lateInWindow = sample(noteAt1000.target, 1160);
    assert.ok(claimNote([noteAt1000], lateInWindow, undefined, NO_BREAK_SECTION).claimed);
    assert.equal(judgementFor(noteAt1000.timeMs, 1160, EXPERT), 'bad');
  });

  test('an input outside the Bad window earns nothing, whether it claims or not', () => {
    const noteAt1000 = note({ timeMs: 1000 });
    // 190 ms late is inside the grace but outside the Bad window: the verdict is a Miss,
    // which is the same outcome auto-miss would produce — so the grace never upgrades a
    // late input, only stops the clock deciding before the input arrives.
    assert.equal(judgementFor(noteAt1000.timeMs, 1190, EXPERT), 'miss');
  });

  test('past bad + grace the claim finds nothing', () => {
    const noteAt1000 = note({ timeMs: 1000 });
    /*
     * Derived from the constant rather than written as a literal: the claim window is
     * `bad + MISS_GRACE_MS`, and the grace is exactly the number this suite exists to keep
     * honest (`tuning.ts` explains the 120). A hard-coded `1201` here was the old 40's
     * boundary and stopped meaning anything the moment the grace moved.
     */
    const tooLate = sample(noteAt1000.target, 1000 + EXPERT.bad + MISS_GRACE_MS + 1);
    assert.equal(claimNote([noteAt1000], tooLate, undefined, NO_BREAK_SECTION).claimed, undefined);
  });
});

/* -------------------------------------------------------------------------- */
/* Targeting                                                                  */
/* -------------------------------------------------------------------------- */

describe('targeting is nearest-first within the window', () => {
  test('two notes in radius: the nearer in time is claimed', () => {
    const earlier = note({ timeMs: 1000, index: 0 });
    const later = note({ timeMs: 1120, index: 1 });
    // 1060 is 60 ms from the first and 60 ms from the second — equidistant, so the
    // tie-break by index decides. Use 1050 to make the intent unambiguous.
    const at1050 = sample(earlier.target, 1050);
    assert.equal(claimedNote(claimNote([earlier, later], at1050, undefined, NO_BREAK_SECTION)).index, 0);

    const at1110 = sample(earlier.target, 1110);
    assert.equal(claimedNote(claimNote([earlier, later], at1110, undefined, NO_BREAK_SECTION)).index, 1);
  });

  test('the nearest note wins even when it is later in the array', () => {
    const first = note({ timeMs: 900, index: 0 });
    const second = note({ timeMs: 1080, index: 1 });
    // 1085 is 5 ms from the second and 185 ms from the first — only the second is in
    // window, so this is really "out of window"; the nearest-first case needs both in.
    const nearLater = sample(first.target, 1060);
    const claimed = claimedNote(claimNote([first, second], nearLater, undefined, NO_BREAK_SECTION));
    assert.equal(claimed.index, 1);
  });

  test('an equidistant pair is broken deterministically by note index', () => {
    const a = note({ timeMs: 1000, index: 4 });
    const b = note({ timeMs: 1000 + 40, index: 2 });
    const result = claimNote([a, b], sample(a.target, 1020), undefined, NO_BREAK_SECTION);
    assert.equal(claimedNote(result).index, 2, 'the lower index wins a tie');
  });

  test('a note already claimed is never returned, and the reason says so', () => {
    const only = note({ timeMs: 1000, index: 7 });
    const claimed = new Set([7]);
    const result = claimNote([only], sample(only.target, 1000), undefined, {
      ...NO_BREAK_SECTION,
      claimed,
    });
    assert.equal(result.claimed, undefined);
    assert.equal(rejectionFor(result), 'already-claimed');
  });

  test('one claim per note: two identical samples claim once', () => {
    const only = note({ timeMs: 1000, index: 3 });
    const first = claimNote([only], sample(only.target, 1005), undefined, NO_BREAK_SECTION);
    assert.equal(claimedNote(first).index, 3);

    // The reducer removes the claimed note from `pending`; the `claimed` set is the
    // belt-and-braces that makes a double claim impossible even if it forgets.
    const second = claimNote([only], sample(only.target, 1006), undefined, {
      ...NO_BREAK_SECTION,
      claimed: new Set([3]),
    });
    assert.equal(second.claimed, undefined);
  });

  test('out of the hit radius is not claimed, even inside the window', () => {
    const laneNote = note({ timeMs: 1000 });
    const justOutside = offset(laneNote.target, outward('upperLeft'), HIT_RADIUS_DESIGN_PX + 1);
    const result = claimNote([laneNote], sample(justOutside, 1000), undefined, NO_BREAK_SECTION);
    assert.equal(result.claimed, undefined);
    assert.equal(rejectionFor(result), 'out-of-radius');

    const justInside = offset(laneNote.target, outward('upperLeft'), HIT_RADIUS_DESIGN_PX - 1);
    assert.ok(claimNote([laneNote], sample(justInside, 1000), undefined, NO_BREAK_SECTION).claimed);
  });

  test('out of the time window is not claimed, even on target', () => {
    const laneNote = note({ timeMs: 1000 });
    const result = claimNote([laneNote], sample(laneNote.target, 500), undefined, NO_BREAK_SECTION);
    assert.equal(result.claimed, undefined);
    assert.equal(rejectionFor(result), 'out-of-window');
  });

  test('the touch radius is the drawn ring, and the two target types cannot overlap', () => {
    // **This inverts phase 3's assertion.** It pinned `HIT_RADIUS_DESIGN_PX > ringRadius` (80 > 14),
    // because the drawn ring was a marker and the touch radius an invisible, much larger area. Phase
    // 4's decision 4 collapses the two: the ring *is* the radius a note is claimed within, so the
    // relationship to assert is equality — the target you can hit is the target you can see.
    for (const type of NOTE_TYPES) {
      assert.equal(
        targetRingRadius(type),
        hitRadiusPxFor(type),
        `${type}: the drawn ring must be the radius judgement claims within`,
      );
    }
    // The corner ring and the break rim, as the renderer draws them (`Playfield.tsx` asks for
    // exactly these two types).
    assert.equal(targetRingRadius('tap'), HIT_RADIUS_DESIGN_PX);
    assert.equal(targetRingRadius('break'), BREAK_RADIUS_DESIGN_PX);

    // A break rim that reached a lane's corner ring would make a break touch claimable from a lane
    // — the corner-to-centre distance is the budget. Since the rings are 80 and 170 rather than 14
    // and 34, the budget is now genuinely tested: 250 against 630.29 at the reference width.
    const cornerToCentre = Math.hypot(
      laneById('upperLeft').to.x - PLAYFIELD_CENTRE.x,
      laneById('upperLeft').to.y - PLAYFIELD_CENTRE.y,
    );
    approx(cornerToCentre, 630.2902519719955, 1e-9);
    assert.ok(
      BREAK_RADIUS_DESIGN_PX + HIT_RADIUS_DESIGN_PX < cornerToCentre,
      `a break rim (r = ${BREAK_RADIUS_DESIGN_PX}) and a corner ring (r = ${HIT_RADIUS_DESIGN_PX}) ` +
        `together span ${BREAK_RADIUS_DESIGN_PX + HIT_RADIUS_DESIGN_PX} px, more than the ` +
        `${cornerToCentre.toFixed(2)} px between the targets`,
    );

    // And at every width, not just the reference one — the non-overlap is re-checked against the
    // wide geometry rather than assumed to improve. It does improve (773.36 at 2027, 969.42 at
    // 2600), which is the phase's own claim: widening buys room rather than spending it.
    for (const width of [1600, 2027, 2600]) {
      const layout = gameplayLayout(width);
      for (const lane of layout.lanes) {
        const centre = hitTargetCentre(lane);
        const apart = Math.hypot(centre.x - layout.centre.x, centre.y - layout.centre.y);
        assert.ok(
          BREAK_RADIUS_DESIGN_PX + HIT_RADIUS_DESIGN_PX < apart,
          `at ${width} px ${lane.id}’s corner ring overlaps the break rim: ${apart.toFixed(2)} px apart`,
        );
      }
    }
  });

  test('the drawn break rim clears the drawn corner rings — the 9.7 px case', () => {
    // The milestone's own newly-created risk, asserted rather than assumed. The rim is 170 and a
    // corner ring 80, so the gap between the rim's edge and the nearest corner ring's edge is
    // `cornerToCentre − 250`: 380.29 px at 1600, 523.36 at 2027, 570.28 at 2166, 719.42 at 2600.
    // Comfortable — but the *vertical* gap is the thin one, because the nearest approach is along y
    // and the rim's top is only 170 px above the centre: the rim's top edge is at y = 310, and the
    // corner rings' lowest edge at 220.335 + 80 = 300.335 at 1600, so the two are **9.66 px** apart.
    // At the other widths the derived inset pins each target's clearance to just over 80, which
    // puts its y just under 220.15, and the band stays 9.85–9.99 px. That thinness is why this is a
    // test rather than a remark: it is the tightest distance in the whole playfield.
    for (const width of [1600, 2027, 2166, 2600]) {
      const layout = gameplayLayout(width);
      const corner = targetRingRadius('tap');
      const rim = targetRingRadius('break');

      // Centre-to-centre clearance, all six lanes.
      for (const lane of layout.lanes) {
        const centre = hitTargetCentre(lane);
        const apart = Math.hypot(centre.x - layout.centre.x, centre.y - layout.centre.y);
        assert.ok(
          apart - (rim + corner) > 0,
          `at ${width} px the ${rim} px rim and ${lane.id}’s ${corner} px ring intersect`,
        );
      }

      // The rim's own bounding box against the corner ring's, which is the tight direction — for
      // the **corner** lanes only, and that restriction is the six-lane layout's doing. The two
      // edge targets sit on the rim's own horizontal midline (`y = 480`), so their *vertical* offset
      // from the centre is zero and a vertical-band measure would report a −250 px "gap" for two
      // discs that are 632 px apart horizontally. The Euclidean assertion above is the honest one
      // for every lane; this one is about the diagonal lanes' vertical approach, which is the
      // tightest distance in the playfield and stays a claim about them.
      const nearest = Math.min(
        ...layout.lanes
          .filter(lane => lane.id !== 'left' && lane.id !== 'right')
          .map(lane => {
            const centre = hitTargetCentre(lane);
            return Math.abs(centre.y - layout.centre.y) - (rim + corner);
          }),
      );
      assert.ok(
        nearest > 0,
        `at ${width} px the break rim reaches into a corner ring vertically: ${nearest.toFixed(2)} px of gap`,
      );

      // And the edge lanes' own tight direction is horizontal: their rings clear the rim by the
      // same 250 px budget against a 632–946 px horizontal separation.
      for (const id of ['left', 'right'] as const) {
        const lane = layout.lanes.find(candidate => candidate.id === id);
        assert.ok(lane, `at ${width} px the layout has no ${id} lane`);
        const centre = hitTargetCentre(lane);
        const horizontal = Math.abs(centre.x - layout.centre.x) - (rim + corner);
        assert.ok(
          horizontal > 0,
          `at ${width} px the break rim reaches into the ${id} ring horizontally: ${horizontal.toFixed(2)} px of gap`,
        );
      }
    }
  });

  test('a sample between two corner targets claims neither', () => {
    // The vertical midline between the two upper targets is 574.32 px from each at the reference
    // width — the playfield's 752 px half-width minus the derived 195 px target inset, and 728.35
    // px at 2027 — far outside both 80 px radii, so a touch in the middle of the top edge is a
    // miss. (It was 642.66 px against the old 120 px inset, and 368 px before phase 4 widened the
    // playfield. The number moved with the inset; the conclusion did not.)
    const between = { x: PLAYFIELD_CENTRE.x, y: laneById('upperLeft').to.y };
    const upperLeft = note({ lane: 'upperLeft', index: 0 });
    const upperRight = note({ lane: 'upperRight', index: 1 });
    // Asserted as arithmetic as well as through the claim: a claim that was rejected for some
    // *other* reason would otherwise make this test pass while proving nothing.
    for (const lane of [upperLeft.geometry, upperRight.geometry]) {
      const target = hitTargetCentre(lane);
      assert.ok(
        Math.hypot(between.x - target.x, between.y - target.y) > targetRingRadius('tap'),
        `${lane.id}’s target is inside its own radius of the midline`,
      );
    }
    const result = claimNote([upperLeft, upperRight], sample(between, 1000), undefined, NO_BREAK_SECTION);
    assert.equal(result.claimed, undefined);
  });
});

/* -------------------------------------------------------------------------- */
/* Type rules                                                                 */
/* -------------------------------------------------------------------------- */

describe('flick needs inward motion', () => {
  test('an inward flick is accepted', () => {
    const flick = note({ type: 'flick', lane: 'lowerLeft' });
    const axis = outward('lowerLeft');
    // Landing on the target from *outside* it — i.e. sweeping back down the lane, toward the
    // playfield's centre, which is the way the note's arrow points.
    const trail = straightTrail(
      offset(flick.target, axis, 40),
      flick.target,
      1000,
      40,
    );
    const result = claimNote([flick], sample(flick.target, 1000, 'move'), trail, NO_BREAK_SECTION);
    assert.ok(result.claimed, 'an inward swipe at the target must claim the flick');
  });

  test('an outward flick is rejected, and says why', () => {
    const flick = note({ type: 'flick', lane: 'lowerLeft' });
    const axis = outward('lowerLeft');
    // Moving the opposite way, at the same speed, ending on the target.
    const trail = straightTrail(
      offset(flick.target, axis, -40),
      flick.target,
      1000,
      40,
    );
    const result = claimNote([flick], sample(flick.target, 1000, 'move'), trail, NO_BREAK_SECTION);
    assert.equal(result.claimed, undefined);
    assert.equal(rejectionFor(result), 'needs-sustained-motion');
  });

  test('an inward but too-slow flick is rejected', () => {
    const flick = note({ type: 'flick', lane: 'lowerLeft' });
    const axis = outward('lowerLeft');
    // 40 px over 200 ms is 200 px/s, well under the threshold.
    const trail = straightTrail(
      offset(flick.target, axis, 40),
      flick.target,
      1000,
      200,
    );
    const motion = measureMotion(trail, { x: -axis.x, y: -axis.y }, GESTURE_SAMPLE_WINDOW_MS);
    assert.ok(motion.forwardSpeed < FLICK_MIN_SPEED_PX_PER_S);
    const result = claimNote([flick], sample(flick.target, 1000, 'move'), trail, NO_BREAK_SECTION);
    assert.equal(result.claimed, undefined);
    assert.equal(rejectionFor(result), 'needs-sustained-motion');
  });

  test('a flick with no trail at all is rejected rather than accepted', () => {
    const flick = note({ type: 'flick' });
    const result = claimNote([flick], sample(flick.target, 1000, 'move'), undefined, NO_BREAK_SECTION);
    assert.equal(result.claimed, undefined);
  });

  test('a bare press does not flick', () => {
    const flick = note({ type: 'flick' });
    const trail = straightTrail(flick.target, flick.target, 1000, 0);
    const result = claimNote([flick], sample(flick.target, 1000, 'move'), trail, NO_BREAK_SECTION);
    assert.equal(result.claimed, undefined);
  });

  test('all six lanes each measure along their own axis', () => {
    // Extended to six by the six-lane layout. The two edge lanes are the interesting entries: their
    // axis is exactly `(∓1, 0)`, so for the first time a flick is a purely *horizontal* gesture, and
    // a sign error in `laneUnitOutward` would be invisible in the diagonal cases (where both
    // components are non-zero and a flip looks like a different lane).
    //
    // The accepted direction is `−axis` — inward, toward the centre — because that is the gesture
    // the note's arrow asks for. So each lane is tested both ways: inward claimed, outward not.
    for (const laneId of LANE_ORDER) {
      const flick = note({ type: 'flick', lane: laneId, index: LANE_ORDER.indexOf(laneId) });
      const axis = outward(laneId);
      const trail = straightTrail(offset(flick.target, axis, 40), flick.target, 1000, 40);
      const result = claimNote([flick], sample(flick.target, 1000, 'move'), trail, NO_BREAK_SECTION);
      assert.ok(result.claimed, `lane ${laneId} rejected an inward flick`);
      // And the outward version of the same lane is rejected.
      const outwardTrail = straightTrail(offset(flick.target, axis, -40), flick.target, 1000, 40);
      const rejected = claimNote([flick], sample(flick.target, 1000, 'move'), outwardTrail, NO_BREAK_SECTION);
      assert.equal(rejected.claimed, undefined, `lane ${laneId} accepted an outward flick`);
    }

    // The edge lanes' axes, stated exactly: the left lane's outward direction is `−x`, so a
    // *leftward* flick on it runs away from the centre and must be rejected, while a rightward
    // one — toward the middle of the playfield — is accepted.
    assert.deepEqual(outward('left'), { x: -1, y: 0 });
    assert.deepEqual(outward('right'), { x: 1, y: 0 });

    const leftFlick = note({ type: 'flick', lane: 'left', index: 0 });
    const leftward = straightTrail(
      offset(leftFlick.target, { x: -1, y: 0 }, -40),
      leftFlick.target,
      1000,
      40,
    );
    assert.equal(
      claimNote([leftFlick], sample(leftFlick.target, 1000, 'move'), leftward, NO_BREAK_SECTION).claimed,
      undefined,
      'a leftward swipe on the left lane is an outward flick and must not claim it',
    );
    const rightward = straightTrail(
      offset(leftFlick.target, { x: 1, y: 0 }, -40),
      leftFlick.target,
      1000,
      40,
    );
    assert.ok(
      claimNote([leftFlick], sample(leftFlick.target, 1000, 'move'), rightward, NO_BREAK_SECTION).claimed,
      'a rightward swipe on the left lane is an inward flick and must claim it',
    );
  });
});

describe('slide needs sustained movement along the lane — retired with schema v3', () => {
  /*
   * Named, not deleted.
   *
   * Five tests lived here (`a sustained outward sweep is accepted`, `a sweep too brief to be
   * sustained is rejected`, `jitter in place is rejected`, `an inward slide accepts movement along
   * −laneUnitOutward only`, `a slide with no trail is rejected`). They pinned
   * `judgement.ts#typeRuleRejection`'s `needs-sustained-slide` branch, and phase 2, milestone 2
   * **deleted that branch**: schema v3 has no `slide` type and no `slideDir`, so there is no
   * direction for the rule to be right or wrong about.
   *
   * A `laneChange` is not the same gesture, so these five are still not resurrected here — but the
   * travel rule they pinned *did* survive, renamed: it is now `laneChangeRelease`'s third test, on
   * the arc's own chord axis, and `a lane change needs real travel` below restates what still
   * holds. What does not carry over is the *direction*: a slide swept along its lane, while a lane
   * change sweeps from one lane's target to another's, so the axis is the chord rather than
   * `±laneUnitOutward`.
   *
   * `measureMotion` itself survives and still has its own suite below — the flick uses it, and so
   * does the lane-change release.
   */
});

describe('holds need a press', () => {
  test('a down claims a hold; a move on the target does not', () => {
    const hold = note({ type: 'hold', lane: 'upperLeft' });
    assert.ok(
      claimNote([hold], sample(hold.target, 1000, 'down'), undefined, NO_BREAK_SECTION).claimed,
    );
    const moved = claimNote([hold], sample(hold.target, 1000, 'move'), undefined, NO_BREAK_SECTION);
    assert.equal(moved.claimed, undefined);
    assert.equal(rejectionFor(moved), 'needs-press');
  });
});

describe('a lane change needs a press', () => {
  test('a down claims a lane change; a move on the start target does not', () => {
    // The hold's rule, for the hold's reason: a `move` that happens to cross the start target must
    // not open an arc. The press itself earns no judgement — it only opens the note (§5).
    const { note: arc } = laneChangeNote('upperLeft', 'lowerLeft');
    assert.ok(
      claimNote([arc], sample(arc.target, 1000, 'down'), undefined, NO_BREAK_SECTION).claimed,
    );

    const moved = claimNote([arc], sample(arc.target, 1000, 'move'), undefined, NO_BREAK_SECTION);
    assert.equal(moved.claimed, undefined, 'a move must not open a lane change');
    assert.equal(rejectionFor(moved), 'needs-press');
  });
});

/* -------------------------------------------------------------------------- */
/* The lane change's release                                                  */
/* -------------------------------------------------------------------------- */

/**
 * A release fixture's arc: `upperLeft → lowerLeft`, head 1000, end `1000 + durationMs`.
 *
 * That pair is chosen for its chord. Both targets share an x, so the chord is exactly `(0, 1)` and a
 * fixture placed `n` design px along it has *exactly* `n` px of forward travel — which is what makes
 * "exactly at the threshold" mean something in binary floating point. It is also a legal arc: both
 * lanes are on the left side, so the validator would author it (§4.3).
 */
function arcFixture(durationMs = 1000): {
  arc: NoteInstance;
  endTarget: Point;
  end: number;
  direction: Point;
} {
  const { note: arc, endTarget } = laneChangeNote('upperLeft', 'lowerLeft', {
    timeMs: 1000,
    durationMs,
  });
  const path = chord(arc.target, endTarget);
  assert.deepEqual(path, { x: 0, y: 1 }, 'the fixture arc’s chord is exactly downward');
  return { arc, endTarget, end: arc.endTimeMs as number, direction: path };
}

/** The release sample of a trail: the last sample, which the reducer appends before dispatching. */
function releaseOf(trail: PointerTrail): PointerSample {
  return trail.samples[trail.samples.length - 1];
}

/**
 * The decision a release produces: where the finger was, when, and that it let go.
 *
 * The reducer builds exactly this from the `up` sample in `releasePointer`, and the clock builds it
 * from an arc's `lastPoint` for a finger that never lifted — so a trail's last sample is the honest
 * stand-in for the first and the tests below use it rather than restating the shape every time.
 */
function decisionOf(trail: PointerTrail): LaneChangeDecision {
  const last = releaseOf(trail);
  return { point: last.point, pointMs: last.timeMs, released: last.phase === 'up' };
}

/** A trail with a release sample appended — the shape the reducer hands to a release judgement. */
function withRelease(trail: PointerTrail, point: Point, timeMs: number): PointerTrail {
  return appendPointerSample(trail, sample(point, timeMs, 'up', trail.pointerId), GESTURE_TRAIL_MS);
}

/**
 * A trail whose samples sit `positions` design px from `origin` along `direction`, one every
 * `stepMs` — the shape a real drag has when the test needs each sample's position stated rather than
 * interpolated.
 */
function chordTrail(
  origin: Point,
  direction: Point,
  positions: readonly number[],
  startMs: number,
  stepMs = 10,
): PointerTrail {
  let trail: PointerTrail = { pointerId: 1, samples: [] };
  positions.forEach((position, index) => {
    const phase = index === 0 ? 'down' : index === positions.length - 1 ? 'up' : 'move';
    const point = offset(origin, direction, position);
    trail = appendPointerSample(trail, sample(point, startMs + index * stepMs, phase), GESTURE_TRAIL_MS);
  });
  return trail;
}

describe('a lane change is judged by its crossing, not by when the finger left', () => {
  test('a crossing finished before the authored end is Great, not Perfect', () => {
    // 200 ms early: past Expert's 160 ms tail tolerance, so the crossing is real but was finished
    // before the note asked for it. One tier down — and the *head* delta is irrelevant, which is
    // the whole rework.
    const { arc, endTarget, end } = arcFixture();
    const release = end - 200;
    const trail = withRelease(straightTrail(arc.target, endTarget, release, 800), endTarget, release);

    /*
     * The press point is passed as the reducer passes it. Without it, the judgement falls back to
     * the trail's oldest *retained* sample — 800 ms of trace against 250 ms of retention — and the
     * travel reads as a quarter of the chord. That fallback is only for callers with no record.
     */
    const result = laneChangeJudge(arc, decisionOf(trail), trail, endTarget, {
      pressPoint: arc.target,
    });
    assert.equal(result.judgement, 'great', 'finishing early costs one tier, not the note');
    assert.equal(result.performed, true, 'a Great arc still moves the lane');
    assert.equal(result.rejection, 'released-early');
  });

  test('a release 155 ms early — inside the tolerance — is Perfect', () => {
    const { arc, endTarget, end } = arcFixture();
    const release = end - 155;
    const trail = withRelease(straightTrail(arc.target, endTarget, release, 800), endTarget, release);

    const result = laneChangeJudge(arc, decisionOf(trail), trail, endTarget, {
      pressPoint: arc.target,
    });
    assert.equal(result.judgement, 'perfect');
    assert.equal(result.performed, true);
    assert.equal(result.rejection, undefined);
  });

  test('a release long after the authored end is Perfect — lateness is never penalised', () => {
    /*
     * The reported bug, in one assertion. This used to be the `outside-window` Miss: a release half
     * a second past the authored end was mistimed no matter how well it was drawn, which made a
     * hold-length arc unhittable. What the note asks for is the crossing, so a finger that stays on
     * the end pad is doing exactly the right thing.
     */
    const { arc, endTarget, end } = arcFixture();
    for (const late of [161, 500, 2000]) {
      const release = end + late;
      const trail = withRelease(straightTrail(arc.target, endTarget, release, 800), endTarget, release);
      const result = laneChangeJudge(arc, decisionOf(trail), trail, endTarget, {
        pressPoint: arc.target,
      });
      assert.equal(result.judgement, 'perfect', `released ${late} ms late`);
      assert.equal(result.performed, true, `released ${late} ms late must still move the lane`);
      assert.equal(result.rejection, undefined);
    }
  });

  test('a finger still down at the authored end decides on where it is, and is Perfect', () => {
    // The clock's tail decision: no `up` ever arrived, so the decision carries the last sighting.
    // This is the case that used to be unreachable entirely — see `session.ts#resolveArc`.
    const { arc, endTarget, end } = arcFixture();
    const trail = straightTrail(arc.target, endTarget, end, 800);
    const last = releaseOf(trail);

    const result = laneChangeJudge(
      arc,
      { point: last.point, pointMs: last.timeMs, released: false },
      trail,
      endTarget,
      { pressPoint: arc.target },
    );
    assert.equal(result.judgement, 'perfect');
    assert.equal(result.performed, true);
  });

  test('a release off the end ring does not perform the arc', () => {
    const { arc, endTarget, end, direction } = arcFixture();
    // One design px outside the ring the renderer draws for the end lane's target.
    const short = offset(endTarget, direction, -(HIT_RADIUS_DESIGN_PX + 1));
    assert.ok(Math.hypot(short.x - endTarget.x, short.y - endTarget.y) > HIT_RADIUS_DESIGN_PX);
    const trail = withRelease(straightTrail(arc.target, short, end, 800), short, end);

    const result = laneChangeJudge(arc, decisionOf(trail), trail, endTarget, {});
    assert.equal(result.judgement, 'miss');
    assert.equal(result.performed, false);
    assert.equal(result.rejection, 'end-ring-missed');
  });

  test('the two rejections are ordered: ring, then travel', () => {
    /*
     * Off the end ring *and* with no travel at all: the aim failure is reported, because it is the
     * test the player can see themselves failing. The order is pinned because the diagnostics
     * overlay counts these separately, so a silent swap would move two counters at once.
     */
    const { arc, endTarget, direction } = arcFixture();
    const far = offset(endTarget, direction, -(HIT_RADIUS_DESIGN_PX + 200));
    const trail = withRelease(straightTrail(arc.target, far, 1800, 800), far, 1800);

    const result = laneChangeJudge(arc, decisionOf(trail), trail, endTarget, {});
    assert.equal(result.rejection, 'end-ring-missed');
    assert.equal(result.performed, false);
  });
});

describe('a lane change needs real travel', () => {
  test('a press and release in one place does not perform the arc', () => {
    // The exit bar's "press-with-no-travel failing": a finger that lands and lifts without going
    // anywhere. On the end ring — so only the travel test is wrong — that is `no-travel`; on the
    // start target it fails the ring first, and the precedence above reports that instead.
    const { arc, endTarget, end } = arcFixture();

    let jitter = appendPointerSample(undefined, sample(endTarget, end - 20, 'down'), GESTURE_TRAIL_MS);
    jitter = appendPointerSample(jitter, sample(endTarget, end, 'up'), GESTURE_TRAIL_MS);
    const still = laneChangeJudge(arc, decisionOf(jitter), jitter, endTarget, {});
    assert.equal(still.judgement, 'miss');
    assert.equal(still.performed, false);
    assert.equal(still.rejection, 'no-travel');

    let atStart = appendPointerSample(undefined, sample(arc.target, end - 20, 'down'), GESTURE_TRAIL_MS);
    atStart = appendPointerSample(atStart, sample(arc.target, end, 'up'), GESTURE_TRAIL_MS);
    const neverMoved = laneChangeJudge(arc, decisionOf(atStart), atStart, endTarget, {});
    assert.equal(neverMoved.performed, false);
    assert.equal(neverMoved.rejection, 'end-ring-missed');
  });

  test('an even trace of the whole arc performs it, however slowly', () => {
    /*
     * The reported bug: "I've not been able to hit it correctly yet."
     *
     * This is a finger that presses the start target and traces to the end target over the arc's
     * whole authored duration — exactly the gesture the drawing asks for. The retired rule measured
     * speed over the last 120 ms and required 250 px/s, so this trace was rejected as `no-travel`;
     * 23 of the 40 arcs the shipped charts author trace slower than that.
     *
     * A 3000 ms arc is used because that is the length the floor actually excluded: the fixture's
     * chord over three seconds is ~173 px/s, well under 250 and well over half the chord.
     */
    const { arc, endTarget, end, direction } = arcFixture(3000);
    const chordLength = Math.hypot(endTarget.x - arc.target.x, endTarget.y - arc.target.y);
    const steps = 100;
    const positions = Array.from({ length: steps + 1 }, (_, index) => (chordLength * index) / steps);
    const trail = chordTrail(arc.target, direction, positions, end - 3000, 30);

    // The trace is genuinely below the retired floor, or this test would not be the regression.
    assert.ok(chordLength / 3000 < 250, `the fixture traces at ${(chordLength / 3000).toFixed(0)} px/s`);
    // And it crosses the whole chord from the press point.
    const motion = measureMotion(trail, direction, GESTURE_SAMPLE_WINDOW_MS);
    assert.equal(motion.maxBacktrack, 0);

    /*
     * The press point is passed exactly as the reducer passes it (`openLaneChanges[…]pressPoint`).
     * It has to be: `GESTURE_TRAIL_MS` retention keeps only the last ~250 ms of a 3 s trace, so the
     * trail's own oldest sample is a point near the end, not the press.
     */
    const result = laneChangeJudge(arc, decisionOf(trail), trail, endTarget, {
      pressPoint: arc.target,
    });
    assert.equal(result.performed, true, 'an honest trace of the arc must perform it');
    assert.equal(result.judgement, 'perfect');
    assert.equal(result.rejection, undefined);
  });

  test('the travel is measured from the press point, not from the trail’s oldest sample', () => {
    /*
     * An arc's authored span is up to two bars, so by the release the press has aged out of
     * `GESTURE_TRAIL_MS` (250 ms) and the trail handed to the judgement begins partway along the
     * chord. A rule measured from *that* sample sees only the tail of the gesture — which is exactly
     * why the reducer records the press point on the open arc.
     *
     * This is the reported "I could never hit it": the finger traced the arc, and the evidence of
     * the crossing had already been dropped by the time it let go.
     */
    const { arc, endTarget, end } = arcFixture(3000);

    // A realistic trace: sampled throughout, of which retention keeps only the last ~250 ms.
    const chordLength = Math.hypot(endTarget.x - arc.target.x, endTarget.y - arc.target.y);
    const steps = 100;
    const positions = Array.from({ length: steps + 1 }, (_, index) => (chordLength * index) / steps);
    const trail = chordTrail(arc.target, { x: 0, y: 1 }, positions, end - 3000, 30);

    // Evidence of the crossing is gone: the oldest retained sample is well along the chord.
    const motion = measureMotion(trail, { x: 0, y: 1 }, GESTURE_SAMPLE_WINDOW_MS);
    assert.equal(motion.maxBacktrack, 0);
    assert.ok(motion.durationMs >= LANE_CHANGE_MIN_DURATION_MS, 'retention still leaves a sustained gesture');

    // Measured from the retained trail alone, the gesture looks like a short final drift.
    const withoutPress = laneChangeJudge(arc, decisionOf(trail), trail, endTarget, {});
    assert.equal(
      withoutPress.performed,
      false,
      'the trail alone cannot see the crossing — this is the failure the press point fixes',
    );

    // With the press the reducer recorded, the same trail is the whole traversal.
    const withPress = laneChangeJudge(arc, decisionOf(trail), trail, endTarget, {
      pressPoint: arc.target,
    });
    assert.equal(withPress.performed, true);
    assert.equal(withPress.judgement, 'perfect');
  });

  test('exactly half the chord performs, and a hair less does not', () => {
    /*
     * The boundary, on a synthetic 10 px chord so `5/10` is exact in binary: with the fixture's real
     * chord, `chordLength × 0.5 / chordLength` lands either side of 0.5 depending on the rounding, and
     * a test that failed there would be about IEEE 754 rather than about the rule.
     *
     * The press is recorded explicitly, as the reducer records it, so the fraction is measured from
     * the press and not from whatever the trail happened to retain.
     */
    const { arc, endTarget: realEnd, end } = arcFixture();
    const press = arc.target;
    const endTarget = { x: press.x + 10, y: press.y };

    const trailFrom = (from: Point): PointerTrail =>
      chordTrail(from, { x: 1, y: 0 }, [0, 2.5, 5].map(px => Math.min(px, 10)), end - 60);

    // Exactly half: 5 px of the 10 px chord.
    const atHalf = { x: press.x + 5, y: press.y };
    const halfTrail = withRelease(trailFrom(press), atHalf, end);
    const performed = laneChangeJudge(arc, decisionOf(halfTrail), halfTrail, endTarget, {
      pressPoint: press,
    });
    assert.equal(performed.performed, true, 'exactly the fraction is travel, and it must perform');
    assert.equal(performed.judgement, 'perfect');

    // A hair short: the press sits 5.001 px back, so the finger covers 4.999 px.
    const slightlyBack = { x: press.x + 0.001, y: press.y };
    const shortTrail = withRelease(trailFrom(slightlyBack), atHalf, end);
    const rejected = laneChangeJudge(arc, decisionOf(shortTrail), shortTrail, endTarget, {
      pressPoint: slightlyBack,
    });
    assert.equal(rejected.performed, false);
    assert.equal(rejected.rejection, 'no-travel');
    assert.ok(realEnd.x !== endTarget.x, 'the synthetic end target must be the one passed in');
  });

  test('ten milliseconds short of the duration threshold fails on duration alone', () => {
    // A full traversal compressed into 50 ms: the distance is right, the gesture is too brief to be
    // a trace. The duration floor is what refuses a single coalesced `move`.
    const { arc, endTarget, end } = arcFixture();
    const trail = withRelease(straightTrail(arc.target, endTarget, end, 50), endTarget, end);

    const motion = measureMotion(trail, { x: 0, y: 1 }, GESTURE_SAMPLE_WINDOW_MS);
    assert.equal(motion.durationMs, 50);
    assert.ok(motion.durationMs < LANE_CHANGE_MIN_DURATION_MS);

    const result = laneChangeJudge(arc, decisionOf(trail), trail, endTarget, {});
    assert.equal(result.rejection, 'no-travel');
    assert.equal(result.performed, false);
  });

  test('exactly the backtrack tolerance still performs the arc', () => {
    const { arc, endTarget, end } = arcFixture();
    const chordLength = Math.hypot(endTarget.x - arc.target.x, endTarget.y - arc.target.y);
    // A full traversal with one 6 px back-step in it: a shaky thumb, not a jitter.
    const positions = [0, 100, 94, 100, 200, chordLength, chordLength];
    const trail = chordTrail(arc.target, { x: 0, y: 1 }, positions, end - 60);

    const motion = measureMotion(trail, { x: 0, y: 1 }, GESTURE_SAMPLE_WINDOW_MS);
    assert.equal(motion.maxBacktrack, LANE_CHANGE_MAX_BACKTRACK_PX);

    const result = laneChangeJudge(arc, decisionOf(trail), trail, endTarget, {
      pressPoint: arc.target,
    });
    assert.equal(result.performed, true);
    assert.equal(result.judgement, 'perfect');
  });

  test('two pixels more backtrack than the tolerance does not perform the arc', () => {
    const { arc, endTarget, end } = arcFixture();
    const chordLength = Math.hypot(endTarget.x - arc.target.x, endTarget.y - arc.target.y);
    const positions = [0, 100, 92, 100, 200, chordLength, chordLength];
    const trail = chordTrail(arc.target, { x: 0, y: 1 }, positions, end - 60);

    const motion = measureMotion(trail, { x: 0, y: 1 }, GESTURE_SAMPLE_WINDOW_MS);
    assert.equal(motion.maxBacktrack, LANE_CHANGE_MAX_BACKTRACK_PX + 2);
    assert.equal(motion.durationMs, 60);

    const result = laneChangeJudge(arc, decisionOf(trail), trail, endTarget, {
      pressPoint: arc.target,
    });
    assert.equal(result.rejection, 'no-travel');
    assert.equal(result.performed, false);
  });

  test('a drag the wrong way along the chord is not travel toward the end lane', () => {
    // The whole movement is *backwards* along the chord — 15 px in 60 ms — ending inside the end
    // ring only because it started 79 px past it. This is the fixture that pins the axis's sign: a
    // reversed chord would read +15 px of travel and perform the arc.
    const { arc, endTarget, end, direction } = arcFixture();
    const start = offset(endTarget, direction, 79);
    const positions = [0, -2.5, -5, -7.5, -10, -12.5, -15];
    const trail = chordTrail(start, direction, positions, end - 60);

    const motion = measureMotion(trail, direction, GESTURE_SAMPLE_WINDOW_MS);
    assert.equal(motion.netForward, -15);
    assert.equal(motion.maxBacktrack, 2.5);

    const result = laneChangeJudge(arc, decisionOf(trail), trail, endTarget, {});
    assert.equal(result.judgement, 'miss');
    assert.equal(result.performed, false);
    assert.equal(result.rejection, 'no-travel');
  });

  test('a missing trail is a failure rather than a pass', () => {    const { arc, endTarget, end } = arcFixture();
    const result = laneChangeJudge(arc, { point: endTarget, pointMs: end, released: true }, undefined, endTarget, {
    });
    assert.equal(result.performed, false);
    assert.equal(result.rejection, 'no-travel');
  });

  test('a degenerate chord reports no travel rather than a NaN speed', () => {
    // Start and end targets coincide — a fixture `laneChangeKind` refuses (`lane === toLane`, so a
    // validated chart cannot produce it), but one a hand-built note can. There is no axis to measure
    // along, so the arc cannot have shown travel however far the finger moved.
    const { note: arc, endTarget } = laneChangeNote('upperLeft', 'upperLeft');
    const end = arc.endTimeMs as number;
    const trail = withRelease(
      straightTrail(offset(endTarget, { x: 0, y: 1 }, -100), endTarget, end, 200),
      endTarget,
      end,
    );

    const result = laneChangeJudge(arc, decisionOf(trail), trail, endTarget, {});
    assert.equal(result.performed, false);
    assert.equal(result.rejection, 'no-travel');
    assert.equal(result.judgement, 'miss');
  });
});

describe('a lane change without an authored end cannot be judged', () => {
  test('a lane change missing its endTimeMs throws rather than grading against the head', () => {
    const { note: arc, endTarget } = laneChangeNote('upperLeft', 'lowerLeft');
    const withoutEnd: NoteInstance = { ...arc };
    delete withoutEnd.endTimeMs;

    assert.throws(
      () =>
        laneChangeJudge(withoutEnd, { point: endTarget, pointMs: 2000, released: true }, undefined, endTarget, {
            }),
      /endTimeMs/,
    );
  });
});

describe('taps have no gesture rule', () => {
  test('a press on target claims, and a press on another lane does not', () => {
    const tap = note({ type: 'tap', lane: 'lowerRight' });
    assert.ok(claimNote([tap], sample(tap.target, 1000), undefined, NO_BREAK_SECTION).claimed);
    const elsewhere = note({ type: 'tap', lane: 'upperLeft', index: 1 });
    assert.equal(
      claimNote([tap], sample(elsewhere.target, 1000), undefined, NO_BREAK_SECTION).claimed,
      undefined,
    );
  });
});

describe('break notes are gated on the section and the centre', () => {
  const breakNote = note({ type: 'break', timeMs: 40000 });

  test('a touch at the centre inside the section is accepted', () => {
    const result = claimNote([breakNote], sample(PLAYFIELD_CENTRE, 40000), undefined, {
      windows: EXPERT,
      breakSection: CHART_BREAK_SECTION,
    });
    assert.ok(result.claimed);
  });

  test('the same touch outside the section is rejected, with that reason', () => {
    // Before the section.
    const early = claimNote([breakNote], sample(PLAYFIELD_CENTRE, 40000), undefined, {
      windows: EXPERT,
      breakSection: { startMs: 41000, endMs: 45000 },
    });
    assert.equal(early.claimed, undefined);
    assert.equal(rejectionFor(early), 'break-outside-section');

    // After the section.
    const late = claimNote([breakNote], sample(PLAYFIELD_CENTRE, 40000), undefined, {
      windows: EXPERT,
      breakSection: { startMs: 30000, endMs: 39000 },
    });
    assert.equal(late.claimed, undefined);

    // And a song with no break section never accepts one.
    const none = claimNote([breakNote], sample(PLAYFIELD_CENTRE, 40000), undefined, NO_BREAK_SECTION);
    assert.equal(none.claimed, undefined);
    assert.equal(rejectionFor(none), 'break-outside-section');
  });

  test('outside the central radius is rejected even inside the section', () => {
    const outside = { x: PLAYFIELD_CENTRE.x + BREAK_RADIUS_DESIGN_PX + 1, y: PLAYFIELD_CENTRE.y };
    const result = claimNote([breakNote], sample(outside, 40000), undefined, {
      windows: EXPERT,
      breakSection: CHART_BREAK_SECTION,
    });
    assert.equal(result.claimed, undefined);
    assert.equal(rejectionFor(result), 'out-of-radius');
  });

  test('a touch on a lane corner does not claim a break', () => {
    const result = claimNote([breakNote], sample(laneById('upperLeft').to, 40000), undefined, {
      windows: EXPERT,
      breakSection: CHART_BREAK_SECTION,
    });
    assert.equal(result.claimed, undefined);
  });

  test('a break in radius does not also claim a lane note at that point', () => {
    // A lane note at the same instant, whose corner target is 501 px away from centre.
    const laneNote = note({ type: 'tap', lane: 'upperLeft', timeMs: 40000, index: 1 });
    const result = claimNote([breakNote, laneNote], sample(PLAYFIELD_CENTRE, 40000), undefined, {
      windows: EXPERT,
      breakSection: CHART_BREAK_SECTION,
    });
    assert.equal(claimedNote(result).index, breakNote.index);
    assert.equal(result.rejected[0][1], 'out-of-radius');
  });
});

/* -------------------------------------------------------------------------- */
/* The motion measurement itself                                              */
/* -------------------------------------------------------------------------- */

describe('measureMotion', () => {
  test('a straight run along the axis reports its speed, distance and no backtrack', () => {
    const axis = { x: 1, y: 0 };
    const trail = straightTrail({ x: 0, y: 0 }, { x: 120, y: 0 }, 1000, 120);
    const motion = measureMotion(trail, axis, 120);
    assert.ok(Math.abs(motion.forwardSpeed - 1000) < 1, `speed ${motion.forwardSpeed}`);
    assert.ok(Math.abs(motion.netForward - 120) < 0.001);
    assert.equal(motion.maxBacktrack, 0);
    assert.ok(Math.abs(motion.durationMs - 120) < 0.001);
  });

  test('movement perpendicular to the axis measures as zero forward', () => {
    const axis = { x: 0, y: 1 };
    const trail = straightTrail({ x: 0, y: 0 }, { x: 120, y: 0 }, 1000, 120);
    const motion = measureMotion(trail, axis, 120);
    assert.ok(Math.abs(motion.forwardSpeed) < 1);
  });

  test('an empty trail reports zero rather than NaN', () => {
    const motion = measureMotion({ pointerId: 1, samples: [] }, { x: 1, y: 0 }, 120);
    assert.deepEqual(motion, {
      forwardSpeed: 0,
      forwardDistance: 0,
      netForward: 0,
      maxBacktrack: 0,
      durationMs: 0,
    });
  });

  test('backtracking is reported as the largest backwards step', () => {
    const trail = straightTrail({ x: 0, y: 0 }, { x: 100, y: 0 }, 1000, 100, 50);
    const jitter = appendPointerSample(trail, sample({ x: 70, y: 0 }, 1010, 'move'), GESTURE_TRAIL_MS);
    const motion = measureMotion(jitter, { x: 1, y: 0 }, 120);
    assert.ok(motion.maxBacktrack >= 29.9);
  });
});

/* -------------------------------------------------------------------------- */
/* Pointer trails                                                             */
/* -------------------------------------------------------------------------- */

describe('pointer trails', () => {
  test('samples older than the retention window are dropped', () => {
    let trail: PointerTrail = { pointerId: 9, samples: [] };
    for (let timeMs = 0; timeMs <= 1000; timeMs += 50) {
      trail = appendPointerSample(trail, sample({ x: 0, y: 0 }, timeMs, 'move', 9), 200);
    }
    assert.ok(trail.samples.length > 0);
    const latest = trail.samples[trail.samples.length - 1].timeMs;
    for (const kept of trail.samples) {
      assert.ok(latest - kept.timeMs <= 200, `kept a sample ${latest - kept.timeMs} ms old`);
    }
  });

  test('the retention window outlasts the longest gesture it must prove', () => {
    assert.ok(GESTURE_TRAIL_MS >= GESTURE_SAMPLE_WINDOW_MS);
    assert.ok(GESTURE_TRAIL_MS >= LANE_CHANGE_MIN_DURATION_MS);
  });

  test('two pointers keep separate trails', () => {
    const one = appendPointerSample(undefined, sample({ x: 0, y: 0 }, 0, 'down', 1), 250);
    const two = appendPointerSample(undefined, sample({ x: 10, y: 10 }, 0, 'down', 2), 250);
    assert.equal(one.pointerId, 1);
    assert.equal(two.pointerId, 2);
    assert.notDeepEqual(one.samples, two.samples);
  });
});

/* -------------------------------------------------------------------------- */
/* The travel formula                                                         */
/* -------------------------------------------------------------------------- */

describe('the note-speed formula', () => {
  test('the default 11.0 gives 1454.5 ms, and the clamp bounds both ends', () => {
    assert.equal(travelMsFor(11), 1454.5454545454545);
    assert.ok(Math.abs(travelMsFor(11) - 1455) < 1);

    assert.equal(travelMsFor(1), 4000, 'clamped high');
    assert.equal(travelMsFor(1000), 400, 'clamped low');
    for (const speed of [0.5, 1, 5, 11, 20, 40, 200]) {
      const travel = travelMsFor(speed);
      assert.ok(travel >= 400 && travel <= 4000, `travel ${travel} at speed ${speed}`);
    }
  });

  test('a faster note speed means a shorter travel time', () => {
    assert.ok(travelMsFor(12) < travelMsFor(11));
  });
});
