import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { NoteType } from '@/assets/types';
import { DESIGN_CANVAS, DESIGN_STAGE_ASPECT, GAMEPLAY_CANVAS_HEIGHT, canvasWidthForAspect } from '@/design/canvas';
import {
  CORNER_LANE_ORDER,
  DIAMOND_ASPECT_MAX,
  HIT_TARGET_INSET_MIN_PX,
  LANES,
  LANE_ANCHORS,
  LANE_ORDER,
  PLAYFIELD,
  PLAYFIELD_CENTRE,
  PLAYFIELD_CORNERS,
  PLAYFIELD_DIAMOND,
  PLAYFIELD_DIAMOND_PATH,
  PLAYFIELD_HEIGHT,
  PLAYFIELD_INSET_FRAC,
  PLAYFIELD_INSET_MAX_PX,
  PLAYFIELD_INSET_MIN_PX,
  PLAYFIELD_TOP_Y,
  REFERENCE_LAYOUT,
  SPAWN_BOX,
  VANISHING_POINT,
  clearanceInset,
  fitCanvasInto,
  gameplayLayout,
  hitTargetCentre,
  laneAngleDeg,
  laneById,
  laneByIndex,
  laneLength,
  laneUnitOutward,
  notePositionAt,
  pctPointToCanvas,
  pctRectToCanvas,
  rayBoxExit,
  targetRingRadius,
  type GameplayLayout,
  type Lane,
  type LaneId,
  type LaneIndex,
  type Point,
} from '@/game/geometry';
import { BREAK_RADIUS_DESIGN_PX, HIT_RADIUS_DESIGN_PX, hitRadiusPxFor } from '@/game/tuning';

/**
 * Gameplay geometry, from "the layout is these numbers" to "the layout has these
 * properties at every device width" — phase 4, milestone 1.
 *
 * # Why this file changed shape
 *
 * Until this milestone every number below was a module-level singleton, so the test could
 * only be a list of values: `PLAYFIELD` *is* `(432, 140, 736, 680)`, the upper lanes *are*
 * 370.321 px and the lower *are* 412.607 px. Phase 4 makes the layout a function of canvas
 * width, and a list of numbers cannot be a function of anything — it would have to be
 * re-pinned at every width anyone cares about, and would still only prove that one width
 * was transcribed correctly.
 *
 * So the file is now in two halves, and the split is the point:
 *
 * - **Properties** hold at *every* width, and are asserted at the three the plan pins:
 *   **1600** (the wireframe canvas — the reference instance every phase-3 caller still
 *   uses), **2027** (what the measured 750 × 370 safe area implies, i.e. a real phone),
 *   and **2600** (a wide tablet, and the far end of the inset's unclamped range). A
 *   property test is what makes the widening *safe* rather than merely coded: the
 *   invariants are the contract, so a width nobody has a device for is still checked.
 * - **Reference numbers** are pinned **once, at 1600**. Without them a property suite can
 *   be satisfied by arithmetic that is internally consistent and wrong — half the sizes,
 *   say — so the reference instance keeps its exact values as the regression trap.
 *
 * # The invariants this milestone introduces
 *
 * The playfield spans the canvas (`inset` only); `centre === vanishingPoint` exactly; the four
 * **corner** lanes are the **same length** (the phase-1 wart's removal — see below); every spawn
 * point is on the spawn box edge; the diamond keeps a true diamond's proportion instead of
 * flattening into a band; and every target is inside the playfield with its ring on screen.
 *
 * # Six lanes, added in phase 4's milestone 8
 *
 * The layout carries six lanes: the four corners and the playfield's **left and right edge
 * midpoints**. Everything the four-lane suite asserted about the corner lanes still holds bit for
 * bit — the corner lanes' inset arithmetic is unchanged, so every pinned angle, unit vector and
 * target coordinate kept its value — and what this file gained is the assertions only a sixth lane
 * can fail: a finite inset on a lane whose `y` never changes, six pairwise-disjoint target rings,
 * three distinct spawn points on each side of the box, and the travelled-length ratio between the
 * two lane groups.
 *
 * # Float discipline
 *
 * Exact `===` is used only where the arithmetic is exact in binary floating point, and the
 * two places it is *not* are called out where they bite:
 *
 * - the playfield rect, the spawn box, the diamond's vertices and the target inset along a
 *   lane are exact at these widths;
 * - a lane's `from` is a non-terminating division (`436.59574468085106`), so it goes through
 *   `approx`;
 * - the **corner** lengths are bit-identical across all four corner lanes, but the **inset** lane
 *   lengths are not: `from + (corner − from) · t` for two different `from` values rounds in
 *   a different order, so the four differ by ≈1e-13 px (measured: 1.14e-13 at 1600, 2.27e-13
 *   at 2027, 0 at 2600). That is float ordering, not a design difference, so the equality is
 *   asserted exactly on the corner length and within `EPSILON` on the inset length.
 */

/** ±1e-9: tight enough to catch a real arithmetic mistake, loose enough for a
 * non-terminating division evaluated in a different order. */
const EPSILON = 1e-9;

/**
 * The three widths the plan pins: the wireframe canvas, the measured phone, and a wide
 * tablet. Named rather than inlined so the failure message says which device-class failed.
 */
const DEVICE_WIDTHS = [1600, 2027, 2600] as const;

/** The reference width — `DESIGN_CANVAS.width`, which `gameplayLayout(1600)` reproduces. */
const REFERENCE_WIDTH = 1600;

function approx(actual: number, expected: number, tolerance = EPSILON): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} of ${expected} (off by ${Math.abs(actual - expected)})`,
  );
}

function approxPoint(actual: Point, expected: Point, tolerance = EPSILON): void {
  approx(actual.x, expected.x, tolerance);
  approx(actual.y, expected.y, tolerance);
}

/** Each width's layout, built once. */
const LAYOUTS: readonly { width: number; layout: GameplayLayout }[] = DEVICE_WIDTHS.map(width => ({
  width,
  layout: gameplayLayout(width),
}));

/** A lane's length measured from its spawn point to its **anchor** — corner or edge midpoint. */
function cornerLength(layout: GameplayLayout, lane: Lane): number {
  return Math.hypot(lane.anchor.x - lane.from.x, lane.anchor.y - lane.from.y);
}

/** True when this lane aims at a playfield corner rather than an edge midpoint. */
function isCornerLane(lane: Lane): boolean {
  return (CORNER_LANE_ORDER as readonly string[]).includes(lane.id);
}

/** The perpendicular distance from a point to the nearest playfield edge. */
function clearanceToPlayfield(layout: GameplayLayout, point: Point): number {
  const { playfield } = layout;
  return Math.min(
    point.x - playfield.x,
    playfield.x + playfield.width - point.x,
    point.y - playfield.y,
    playfield.y + playfield.height - point.y,
  );
}

/* -------------------------------------------------------------------------- */
/* The design canvas                                                          */
/* -------------------------------------------------------------------------- */

describe('design canvas', () => {
  test('is the wireframe’s 1600×1000 at 16:10', () => {
    assert.deepEqual(DESIGN_CANVAS, { width: 1600, height: 1000 });
    // Exact: 16/10 is representable, and 1600/1000 is the same value.
    assert.equal(DESIGN_STAGE_ASPECT, DESIGN_CANVAS.width / DESIGN_CANVAS.height);
  });

  test('gameplay’s design height is a literal that happens to equal the wireframe canvas’s', () => {
    // Equal *today*, and deliberately two constants rather than an alias: gameplay's vertical
    // geometry must be stable for its own reasons, so a change to the wireframe canvas (which
    // is the menus' contract) has to be a visible decision here rather than a silent shift.
    assert.equal(GAMEPLAY_CANVAS_HEIGHT, 1000);
    assert.equal(GAMEPLAY_CANVAS_HEIGHT, DESIGN_CANVAS.height);
  });

  test('canvasWidthForAspect rounds aspect × 1000', () => {
    assert.equal(canvasWidthForAspect(DESIGN_STAGE_ASPECT), 1600);
    // The measured phone: a 750 × 370 safe area is 2.0270…:1, and 2027 is the number the
    // plan's tests pin. Rounding, not truncation: 2.027 × 1000 = 2026.9… → 2027.
    assert.equal(canvasWidthForAspect(750 / 370), 2027);
    assert.equal(canvasWidthForAspect(2600 / 1000), 2600);
    assert.equal(canvasWidthForAspect(2400 / 1000), 2400);
  });

  test('a degenerate or nonsense aspect falls back to the reference width', () => {
    // The first frame before the safe-area provider has metrics reports a zero-height window,
    // i.e. aspect 0. A degenerate canvas would draw nothing; the reference width draws the
    // shipped layout for one frame instead.
    for (const aspect of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.equal(canvasWidthForAspect(aspect), DESIGN_CANVAS.width, `aspect ${aspect}`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Percentage → design px                                                     */
/* -------------------------------------------------------------------------- */

describe('percentage → design px', () => {
  // Unchanged by this milestone and still width-independent: they are the *wireframe's* grid,
  // which every `bounds_pct` consumer (`Hud.tsx`, the render probe) still converts through.
  test('pctRectToCanvas maps the wireframe’s playfield to (432, 140, 736, 680)', () => {
    const rect = pctRectToCanvas({ x: 27, y: 14, w: 46, h: 68 });
    assert.equal(rect.x, 432);
    assert.equal(rect.y, 140);
    assert.equal(rect.width, 736);
    assert.equal(rect.height, 680);
  });

  test('pctPointToCanvas maps the vanishing point to (800, 480)', () => {
    const point = pctPointToCanvas({ x: 50, y: 48 });
    assert.equal(point.x, 800);
    assert.equal(point.y, 480);
  });
});

/* -------------------------------------------------------------------------- */
/* Properties at every width                                                  */
/* -------------------------------------------------------------------------- */

describe('properties at every device width', () => {
  test('the layout is the reference instance at 1600', () => {
    // The link between the two halves of this file: `gameplayLayout(1600)` *is* what the
    // named exports are, so every property asserted below through the layout applies to the
    // exports phase 3's renderer still imports.
    const reference = gameplayLayout(REFERENCE_WIDTH);
    assert.deepEqual(reference.playfield, PLAYFIELD);
    assert.deepEqual(reference.vanishingPoint, VANISHING_POINT);
    assert.deepEqual(reference.spawnBox, SPAWN_BOX);
    assert.deepEqual(reference.corners, PLAYFIELD_CORNERS);
    assert.deepEqual(reference.lanes, LANES);
    assert.deepEqual(reference.diamond, PLAYFIELD_DIAMOND);
    assert.equal(reference.diamondPath, PLAYFIELD_DIAMOND_PATH);
    assert.deepEqual(reference.centre, PLAYFIELD_CENTRE);
    assert.equal(reference.canvasWidth, REFERENCE_WIDTH);
    assert.equal(reference.canvasHeight, GAMEPLAY_CANVAS_HEIGHT);
  });

  test('the playfield spans at least 90 % of the canvas width', () => {
    // The milestone's whole purpose. 0.94 exactly, for every width where the 40 px floor does
    // not bind (i.e. above 40 / 0.03 ≈ 1333 px): the playfield is the canvas minus 3 % a side.
    // Below that the floor takes over and the fraction falls — 0.90 at 800 wide, 0.84 at 500 —
    // which is the floor doing its job (keeping the frame and the corner rings on screen)
    // rather than a violation, so this is asserted at the three tested widths, all above it.
    for (const { width, layout } of LAYOUTS) {
      const fraction = layout.playfield.width / width;
      assert.ok(
        fraction >= 0.9,
        `at ${width} px the playfield spans only ${(fraction * 100).toFixed(2)} % of the canvas`,
      );
      // And the span is exactly the inset that was taken: no other horizontal margin hides
      // in the layout.
      assert.equal(layout.playfield.x, layout.inset);
      assert.equal(layout.playfield.width, width - 2 * layout.inset);
    }
  });

  test('the horizontal inset is round(3 % of the width) until the clamp takes over', () => {
    for (const { width, layout } of LAYOUTS) {
      const unclamped = Math.round(PLAYFIELD_INSET_FRAC * width);
      if (unclamped >= PLAYFIELD_INSET_MIN_PX && unclamped <= PLAYFIELD_INSET_MAX_PX) {
        assert.equal(layout.inset, unclamped, `at ${width} px`);
      }
      // Whatever it is, it is inside the clamp — which is what keeps the playfield from
      // degenerating at either end of the device range.
      assert.ok(layout.inset >= PLAYFIELD_INSET_MIN_PX, `at ${width} px the inset is under the floor`);
      assert.ok(layout.inset <= PLAYFIELD_INSET_MAX_PX, `at ${width} px the inset is over the cap`);
    }
  });

  test('the inset clamp holds where the fraction would leave it', () => {
    // The floor binds on a narrow canvas and the cap on a very wide one. Both are asserted
    // through `gameplayLayout` rather than against the constants, because it is the *layout*
    // that must not degenerate.
    assert.equal(gameplayLayout(500).inset, PLAYFIELD_INSET_MIN_PX);
    assert.equal(gameplayLayout(1000).inset, PLAYFIELD_INSET_MIN_PX);
    assert.equal(gameplayLayout(5000).inset, PLAYFIELD_INSET_MAX_PX);
    // And the playfield is still a playfield at both extremes: positive width, full height.
    for (const width of [500, 5000]) {
      const layout = gameplayLayout(width);
      assert.ok(layout.playfield.width > 0, `a ${width} px canvas gave a non-positive playfield`);
      assert.equal(layout.playfield.height, PLAYFIELD_HEIGHT);
      assert.equal(layout.playfield.y, PLAYFIELD_TOP_Y);
    }
  });

  test('the playfield’s vertical geometry does not move with width', () => {
    // The property that makes this change safe for everything else in the app: every radius,
    // judgement window and HUD box is `y`- or time-based, so widening must touch `x` only.
    for (const { width, layout } of LAYOUTS) {
      assert.equal(layout.playfield.y, PLAYFIELD_TOP_Y, `at ${width} px`);
      assert.equal(layout.playfield.height, PLAYFIELD_HEIGHT, `at ${width} px`);
      assert.equal(layout.centre.y, 480, `at ${width} px`);
      assert.equal(layout.vanishingPoint.y, 480, `at ${width} px`);
      assert.equal(layout.spawnBox.height, 160, `at ${width} px`);
      assert.equal(layout.canvasHeight, GAMEPLAY_CANVAS_HEIGHT, `at ${width} px`);
    }
  });

  test('centre === vanishingPoint, exactly, at every width', () => {
    // Phase 1's consistency assertion, kept and extended. Both are computed from the canvas
    // width by separate expressions, so a typo in either breaks this rather than drawing a
    // diamond off-centre from the lanes it is supposed to bound.
    for (const { width, layout } of LAYOUTS) {
      assert.equal(layout.centre.x, width / 2, `at ${width} px`);
      assert.equal(layout.centre.y, 480, `at ${width} px`);
      assert.equal(layout.centre.x, layout.vanishingPoint.x, `at ${width} px: centre.x ≠ vanishingPoint.x`);
      assert.equal(layout.centre.y, layout.vanishingPoint.y, `at ${width} px: centre.y ≠ vanishingPoint.y`);
    }
    // And at the reference width, through the named exports.
    assert.equal(PLAYFIELD_CENTRE.x, VANISHING_POINT.x);
    assert.equal(PLAYFIELD_CENTRE.y, VANISHING_POINT.y);
  });

  test('the spawn box is centred on the playfield centre, on both axes', () => {
    // This assertion exists because the plan's formula was asymmetric. It wrote
    // `x: centre − round(0.06·W)` with `w: round(0.12·W)`, and on an odd width those two
    // roundings disagree — at 2027, `round(0.06·2027) = 122` but `round(0.12·2027) = 243`, so
    // the box spans 891.5…1134.5 around a centre of 1013.5 and the upper-left lane ends up
    // 1.06 px longer than the upper-right. Computing the half-width once and doubling it is
    // what makes the box exactly centred, so the half-pixel cannot come back unnoticed.
    for (const { width, layout } of LAYOUTS) {
      assert.equal(layout.spawnBox.x + layout.spawnBox.width / 2, layout.centre.x, `at ${width} px: box off centre horizontally`);
      assert.equal(layout.spawnBox.y + layout.spawnBox.height / 2, layout.centre.y, `at ${width} px: box off centre vertically`);
      assert.equal(layout.spawnBox.width, 2 * Math.round(0.06 * width), `at ${width} px: width is not 2 × one rounding`);
    }
  });

  test('the spawn box contains the vanishing point', () => {
    for (const { width, layout } of LAYOUTS) {
      const { spawnBox, vanishingPoint } = layout;
      assert.ok(vanishingPoint.x > spawnBox.x, `at ${width} px`);
      assert.ok(vanishingPoint.x < spawnBox.x + spawnBox.width, `at ${width} px`);
      assert.ok(vanishingPoint.y > spawnBox.y, `at ${width} px`);
      assert.ok(vanishingPoint.y < spawnBox.y + spawnBox.height, `at ${width} px`);
    }
  });

  test('LANE_ORDER, the layout’s lanes and laneByIndex agree, index for index', () => {
    // A chart's `lane: 2` silently meaning a different lane is a bug nothing else catches.
    for (const { width, layout } of LAYOUTS) {
      assert.equal(layout.lanes.length, 6, `at ${width} px`);
      assert.equal(LANE_ORDER.length, 6);
      LANE_ORDER.forEach((id, index) => {
        assert.equal(layout.lanes[index]?.id, id, `at ${width} px`);
      });
    }
    LANE_ORDER.forEach((id, index) => {
      assert.equal(LANES[index]?.id, id);
      assert.equal(laneByIndex(index as LaneIndex).id, id);
    });
  });

  test('the four corner lanes keep indices 0–3, so no committed chart re-lanes', () => {
    // The property the append ordering exists for. A chart's `lane: 0` meant "upper left" before
    // the six-lane layout and must still mean exactly that — otherwise every chart authored
    // against the old order would be a *different chart* rather than the same chart on a bigger
    // field, and nothing in the file would say so.
    assert.deepEqual(CORNER_LANE_ORDER, LANE_ORDER.slice(0, CORNER_LANE_ORDER.length));
    assert.deepEqual([...CORNER_LANE_ORDER], ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight']);
    CORNER_LANE_ORDER.forEach((id, index) => {
      assert.equal(laneByIndex(index as LaneIndex).id, id);
      assert.equal(LANES[index]?.id, id);
    });
    // And the two lanes the layout added are the last two, in left-then-right order.
    assert.equal(laneByIndex(4).id, 'left');
    assert.equal(laneByIndex(5).id, 'right');
  });

  test('the two added lanes aim at the playfield’s left and right edge midpoints', () => {
    // "Left and right, not up and down", asserted as arithmetic: the edge anchors are the
    // playfield's own left and right edges at the **centre's** y, and no lane aims at a top or
    // bottom edge midpoint or at the diamond's vertical vertices.
    for (const { width, layout } of LAYOUTS) {
      assert.deepEqual(layout.anchors.left, { x: layout.playfield.x, y: layout.centre.y });
      assert.deepEqual(layout.anchors.right, {
        x: layout.playfield.x + layout.playfield.width,
        y: layout.centre.y,
      });
      // Every anchor is on the playfield's boundary: corners and edge midpoints are all facts about
      // the rect, which is what makes the inset derivation's "clearance = inset × |axis unit|" true.
      for (const id of LANE_ORDER) {
        const anchor = layout.anchors[id];
        const onEdge =
          anchor.x === layout.playfield.x ||
          anchor.x === layout.playfield.x + layout.playfield.width ||
          anchor.y === layout.playfield.y ||
          anchor.y === layout.playfield.y + layout.playfield.height;
        assert.ok(onEdge, `at ${width} px ${id}'s anchor ${JSON.stringify(anchor)} is not on the playfield edge`);
      }
      // The up/down candidates are deliberately not lanes.
      const anchorPoints = LANE_ORDER.map(id => `${layout.anchors[id].x},${layout.anchors[id].y}`);
      for (const forbidden of [
        { x: layout.centre.x, y: layout.playfield.y },
        { x: layout.centre.x, y: layout.playfield.y + layout.playfield.height },
      ]) {
        assert.ok(
          !anchorPoints.includes(`${forbidden.x},${forbidden.y}`),
          `at ${width} px a lane aims at the top or bottom edge midpoint ${JSON.stringify(forbidden)}`,
        );
      }
    }
  });

  test('every lane’s `from` sits exactly on the spawn box edge', () => {
    // `rayBoxExit` should land on one of the box's four boundary lines. Measuring the distance
    // to the nearest edge is stronger than checking `x`/`y` against the box: it would also
    // catch a point that escaped through a corner.
    for (const { width, layout } of LAYOUTS) {
      const box = layout.spawnBox;
      for (const lane of layout.lanes) {
        const onVerticalEdge =
          (lane.from.x === box.x || lane.from.x === box.x + box.width) &&
          lane.from.y >= box.y &&
          lane.from.y <= box.y + box.height;
        const onHorizontalEdge =
          (lane.from.y === box.y || lane.from.y === box.y + box.height) &&
          lane.from.x >= box.x &&
          lane.from.x <= box.x + box.width;
        assert.ok(
          onVerticalEdge || onHorizontalEdge,
          `at ${width} px ${lane.id} spawn point ${JSON.stringify(lane.from)} is not on the spawn box edge ` +
            `(${JSON.stringify(box)})`,
        );
      }
    }
  });

  test('the four corner lane lengths are exactly equal — the phase-1 wart is gone', () => {
    // **This replaces** phase 3's "the lanes are not all the same length", which pinned upper
    // lanes at 370.321 px and lower at 412.607 px — 11.4 % apart, because the spawn box was
    // centred at y = 460 while the playfield centre was y = 480, so the upper rays left
    // through the box's side edges and the lower rays through its bottom edge.
    //
    // Centring the spawn box on the playfield centre is what changed, and it is a real feel
    // improvement rather than a tidy-up: with one `travelMs` shared by all four lanes, a
    // lower-lane note used to move 11.4 % faster in px/s. Equal lengths mean one travel time
    // finally means one pixel speed.
    //
    // The equality is asserted on the **corner** length and is bit-exact, because that is the
    // quantity whose arithmetic is symmetric: `rayBoxExit` from a mirrored origin through a
    // mirrored box hits a mirrored parameter, and the hypot of a mirrored pair is the same
    // double. The inset length is *not* bit-exact for the reason in the file header — the
    // target is `from + (corner − from)·t`, which rounds in a different order for the two
    // sides — so it is asserted within EPSILON of `corner − targetInset`, which is the
    // invariant that actually matters and is tight enough to catch a real error.
    //
    // Since the six-lane layout this is a claim about the four **corner** lanes only: the two
    // edge lanes are a separate group, equal to each other, and their relationship to the corners
    // is asserted by the ratio test below rather than by equality.
    for (const { width, layout } of LAYOUTS) {
      const cornerLanes = layout.lanes.filter(isCornerLane);
      const [first, ...rest] = cornerLanes;
      assert.ok(first);
      assert.equal(cornerLanes.length, 4, `at ${width} px`);
      const referenceCorner = cornerLength(layout, first);

      for (const lane of rest) {
        assert.equal(
          cornerLength(layout, lane),
          referenceCorner,
          `at ${width} px ${lane.id}’s corner length differs from ${first.id}’s`,
        );
      }

      for (const lane of cornerLanes) {
        approx(laneLength(lane), referenceCorner - layout.targetInset);
        // And the four inset lengths agree with each other to within float noise, which is
        // the form of "all four corner lanes are the same length" a renderer relies on.
        approx(laneLength(lane), laneLength(first), 1e-9);
      }
    }
  });

  test('the two edge lanes are equal to each other and each has a positive travelled length', () => {
    // The edge pair is one *pair*, not four mirrors: a left lane and a right lane whose lengths
    // must agree because the spawn box is centred. They are **not** the corner lanes' length — the
    // ratio is the next test's subject.
    for (const { width, layout } of LAYOUTS) {
      const edgeLanes = layout.lanes.filter(lane => !isCornerLane(lane));
      assert.equal(edgeLanes.length, 2, `at ${width} px`);
      const [left, right] = edgeLanes;
      assert.ok(left && right);
      assert.equal(left.id, 'left');
      assert.equal(right.id, 'right');
      approx(laneLength(left), laneLength(right), 1e-9);

      // And no lane of any kind travels backwards. A playfield too short for the ring would derive
      // an inset longer than the lane; this is the assertion that would report it.
      for (const lane of layout.lanes) {
        assert.ok(
          laneLength(lane) > 0,
          `at ${width} px ${lane.id}’s travelled length is ${laneLength(lane)}`,
        );
        assert.ok(
          lane.inset < cornerLength(layout, lane),
          `at ${width} px ${lane.id}’s ${lane.inset} px inset swallows its ${cornerLength(layout, lane).toFixed(2)} px lane`,
        );
      }
    }
  });

  test('the edge lanes travel 2.1 % further at 1600 and 17.2 % further at 2600 — pinned at both ends', () => {
    // The one feel difference the six-lane layout introduces, stated as a number so an unrelated
    // inset change cannot move it silently. The edge lanes' inset is the 120 floor while the corner
    // lanes' grows with width, so the gap widens: the consequence is a pixel-speed difference on
    // one `travelMs`, not a hit-window difference (judgement is time-based).
    //
    // Ratios measured after the change: 536.0 / 524.9340 = 1.02108 at 1600, 710.5 / 643.8241 =
    // 1.10356 at 2027, 946.0 / 807.4922 = 1.17153 at 2600.
    for (const { width, layout } of LAYOUTS) {
      const cornerLanes = layout.lanes.filter(isCornerLane);
      const edgeLanes = layout.lanes.filter(lane => !isCornerLane(lane));
      const cornerTravelled = laneLength(cornerLanes[0] as Lane);
      for (const lane of edgeLanes) {
        const ratio = laneLength(lane) / cornerTravelled;
        const expected = width === 1600 ? 1.02108 : width === 2027 ? 1.10356 : 1.17153;
        approx(ratio, expected, 1e-5);
        // And the direction, which is the part a reader should not have to derive: the edge lane is
        // the *longer* one, because its inset is smaller.
        assert.ok(ratio > 1, `at ${width} px ${lane.id} is shorter than a corner lane`);
      }
    }
  });

  test('a lane’s `to` is its anchor pulled that lane’s `inset` inward along the lane', () => {
    // The target inset, asserted as the definition rather than as a coordinate: on the
    // `from → anchor` segment (so the lane direction is unchanged), and exactly the lane's own
    // inset short of the anchor. Since milestone 4 the inset is derived rather than a constant, and
    // since the six-lane layout it is **per lane** — the corner lanes' 195 at the reference width
    // and the edge lanes' floored 120 — so this reads `lane.inset` rather than the layout's single
    // `targetInset`.
    for (const { width, layout } of LAYOUTS) {
      for (const lane of layout.lanes) {
        const { anchor } = lane;
        approx(Math.hypot(anchor.x - lane.to.x, anchor.y - lane.to.y), lane.inset, 1e-8);

        // Collinear with `from → anchor`: the cross product of the two direction vectors is
        // zero, so the target is on the lane rather than merely near it.
        const cross =
          (anchor.x - lane.from.x) * (lane.to.y - lane.from.y) -
          (anchor.y - lane.from.y) * (lane.to.x - lane.from.x);
        approx(cross, 0, 1e-6);

        // And inward, not outward: the target is strictly between the two ends.
        const wholeLength = cornerLength(layout, lane);
        const toAnchor = Math.hypot(anchor.x - lane.to.x, anchor.y - lane.to.y);
        assert.ok(toAnchor < wholeLength, `at ${width} px ${lane.id}’s target is past its anchor`);
      }

      // The corner lanes still share the layout's one derived value, and the edge lanes are placed
      // by the floor — the two facts `Lane#inset` and `layout.targetInset` exist to keep distinct.
      for (const lane of layout.lanes) {
        if (isCornerLane(lane)) assert.equal(lane.inset, layout.targetInset, `at ${width} px ${lane.id}`);
        else assert.equal(lane.inset, HIT_TARGET_INSET_MIN_PX, `at ${width} px ${lane.id}`);
      }
    }
  });

  test('the diamond’s aspect is capped, and it is full-height at every width', () => {
    // The aesthetic casualty of widening if the diamond is left as edge midpoints: at 2027 wide
    // that construction gives 1950 × 680 — a band, not a diamond. The cap is asserted here so
    // it is caught by arithmetic before anyone looks at a screenshot.
    for (const { width, layout } of LAYOUTS) {
      const [top, right, bottom, left] = layout.diamond;
      assert.ok(top && right && bottom && left, `at ${width} px the diamond has four vertices`);

      const halfWidth = Math.abs(right.x - layout.centre.x);
      const halfHeight = Math.abs(bottom.y - layout.centre.y);
      const aspect = halfWidth / halfHeight;

      assert.ok(
        aspect <= DIAMOND_ASPECT_MAX + EPSILON,
        `at ${width} px the diamond is ${aspect.toFixed(3)} wide per unit tall, over the ${DIAMOND_ASPECT_MAX} cap`,
      );
      // It is exactly the cap wherever the playfield is wide enough for the cap to bite,
      // which is every device width in the plausible range — a diamond at 1.6, not a random
      // narrower one.
      assert.equal(aspect, DIAMOND_ASPECT_MAX, `at ${width} px`);

      // Full playfield height, so it still touches the playfield's top and bottom edges.
      approx(top.y, layout.playfield.y);
      approx(bottom.y, layout.playfield.y + layout.playfield.height);
      // And the left/right vertices are on the horizontal midline.
      approx(right.y, layout.centre.y);
      approx(left.y, layout.centre.y);
      // Vertically centred on the playfield's own centre, not on the canvas.
      approx((top.y + bottom.y) / 2, layout.playfield.y + layout.playfield.height / 2);
    }
  });

  test('all four diamond vertices are strictly inside the playfield', () => {
    for (const { width, layout } of LAYOUTS) {
      for (const vertex of layout.diamond) {
        assert.ok(
          clearanceToPlayfield(layout, vertex) >= 0,
          `at ${width} px vertex ${JSON.stringify(vertex)} is outside ${JSON.stringify(layout.playfield)}`,
        );
      }
    }
  });

  test('every target centre is inside the playfield, with its ring on the field', () => {
    // **The honest form of "the ring is on the field".** For a corner lane the inset is applied
    // *along a diagonal*, so the axis-aligned clearance of a target centre is not the inset — it is
    // `min(|ux|, |uy|) × inset`, and that factor shrinks as the canvas widens (0.412 at 1600,
    // 0.336 at 2027, 0.268 at 2600) because a wider playfield makes every lane shallower. For an
    // edge lane the lane is horizontal, the factor is 1, and the clearance *is* the inset.
    //
    // The corner trend is why the inset is *derived* since milestone 4 rather than pinned: the ring
    // is now the touch radius (80), so the requirement `clearance ≥ radius` inverts to
    // `inset ≥ radius / min(|ux|, |uy|)` — 195 at 1600, 238 at 2027, 253 at 2166, 299 at 2600.
    // Measured after the change: 80.34 / 80.01 / 80.15 / 80.15 px of clearance on the corners and
    // a flat 120 on the two edge lanes, i.e. every ring clears the field edge at every width rather
    // than by luck at one. Before milestone 4 the same measurement at a 14 px ring was
    // 49.44 / 40.34 / 32.17, and that *falling* trend is the arithmetic that made a constant inset
    // impossible.
    for (const { width, layout } of LAYOUTS) {
      for (const lane of layout.lanes) {
        const centre = hitTargetCentre(lane);
        const clearance = clearanceToPlayfield(layout, centre);
        const radius = targetRingRadius('tap');

        assert.ok(
          Number.isFinite(clearance),
          `at ${width} px ${lane.id}’s target centre is not a finite point (${JSON.stringify(centre)}) — ` +
            'a lane direction with a zero component must not divide by it',
        );
        assert.ok(clearance > 0, `at ${width} px ${lane.id}’s target centre is on or outside the playfield edge`);
        assert.ok(
          clearance >= radius,
          `at ${width} px ${lane.id}’s target ring (r = ${radius}) does not fit: ${clearance.toFixed(2)} px of clearance`,
        );
        // And the target really is an inset away from its anchor, not merely near the middle:
        // it moved by the inset alone.
        approx(Math.hypot(lane.anchor.x - centre.x, lane.anchor.y - centre.y), lane.inset, 1e-8);
      }
    }
  });

  test('a lane direction with a zero component derives a finite inset — the six-lane trap', () => {
    // The single arithmetic mistake this feature could introduce, asserted directly. Milestone 4's
    // derivation divided the ring radius by `min(|ux|, |uy|)`, which is **zero** for the two
    // horizontal edge lanes: it would have produced `Infinity`, and `from + Infinity · dx` is a
    // target off the canvas with no crash to announce it. `clearanceInset` skips an axis instead of
    // dividing by it, so the same lane derives `radius / 1 = 80` and then takes the 120 floor.
    for (const { width, layout } of LAYOUTS) {
      for (const lane of layout.lanes) {
        const unit = laneUnitOutward(lane);
        const required = clearanceInset(lane.from, lane.anchor, targetRingRadius('tap'));
        assert.ok(Number.isFinite(required), `at ${width} px ${lane.id} derives a non-finite inset`);

        // Recompute it the way the old formula would, and assert the two agree wherever the old one
        // was defined — that is what proves the edge lanes were added without changing the corners.
        const legs = [Math.abs(unit.x), Math.abs(unit.y)].filter(leg => leg > 0);
        assert.ok(legs.length > 0, `at ${width} px ${lane.id} has a zero-length direction`);
        approx(required, targetRingRadius('tap') / Math.min(...legs), 1e-9);
      }
      // The horizontal lanes specifically: no `y` motion at all, and a finite answer anyway.
      for (const id of ['left', 'right'] as const) {
        const lane = laneById(id);
        assert.equal(laneUnitOutward(lane).y, 0, 'an edge lane must travel exactly horizontally');
        approx(clearanceInset(lane.from, lane.anchor, targetRingRadius('tap')), targetRingRadius('tap'), 1e-9);
      }
    }
  });

  test('the six spawn points are distinct, and the three per side are far enough apart to read', () => {
    // The crowding this feature creates: the box's left edge now hosts three spawn points instead of
    // two. Measured at the reference width they are at y = 436.5957 / 480 / 523.4043, i.e. **43.4 px
    // apart**, against a tap's 32.55 design px of ink at `NOTE_SCALE_AT_SPAWN` — so they are
    // separate at spawn and separate further as they travel. Asserted as a number rather than left
    // to a screenshot, because the first thing a wider spawn box would move is every corner lane.
    for (const { width, layout } of LAYOUTS) {
      const points = layout.lanes.map(lane => `${lane.from.x},${lane.from.y}`);
      assert.equal(new Set(points).size, points.length, `at ${width} px two lanes share a spawn point`);

      // Per side of the box: the same three lanes must be at least a note's ink apart.
      const minimumSeparation = width === 1600 ? 43.4 : undefined; // pinned below for 1600 only
      for (const side of ['left', 'right'] as const) {
        const xs = side === 'left' ? layout.spawnBox.x : layout.spawnBox.x + layout.spawnBox.width;
        const ys = layout.lanes
          .filter(lane => lane.from.x === xs)
          .map(lane => lane.from.y)
          .sort((a, b) => a - b);
        assert.equal(ys.length, 3, `at ${width} px the ${side} edge of the spawn box hosts ${ys.length} lanes`);
        for (let index = 1; index < ys.length; index += 1) {
          const gap = (ys[index] as number) - (ys[index - 1] as number);
          assert.ok(
            gap > 32.6,
            `at ${width} px two ${side}-edge spawn points are only ${gap.toFixed(2)} px apart, ` +
              'less than a tap’s 32.55 design px of ink at spawn',
          );
        }
      }
      if (minimumSeparation !== undefined) {
        const leftYs = layout.lanes
          .filter(lane => lane.from.x === layout.spawnBox.x)
          .map(lane => lane.from.y)
          .sort((a, b) => a - b);
        approx((leftYs[1] as number) - (leftYs[0] as number), minimumSeparation, 0.05);
      }
    }
  });

  test('the corner inset is derived from the ring radius and the lane’s own direction', () => {
    // The milestone's real claim: not that the ring happens to fit, but that the number placing
    // it cannot be hand-tuned into lying. Recomputing the derivation from the layout's own lanes
    // means a future literal here — the "constant that lies" this phase exists to remove — is a
    // red test rather than a target that drifts off the playfield on the next device.
    //
    // The four corner lanes only: `layout.targetInset` is documented as *their* shared value, and
    // the edge lanes are placed by the floor — asserted in the per-lane inset test above.
    for (const { width, layout } of LAYOUTS) {
      const cornerLanes = layout.lanes.filter(isCornerLane);
      const factors = cornerLanes.map(lane => {
        const travel = cornerLength(layout, lane);
        return Math.min(Math.abs(lane.anchor.x - lane.from.x), Math.abs(lane.anchor.y - lane.from.y)) / travel;
      });
      const expected = Math.max(
        HIT_TARGET_INSET_MIN_PX,
        Math.ceil(hitRadiusPxFor('tap') / Math.min(...factors)),
      );
      assert.equal(
        layout.targetInset,
        expected,
        `at ${width} px the inset is ${layout.targetInset}, but the ring radius and the lanes derive ${expected}`,
      );
      // Above the floor, the derivation is what is doing the work rather than the floor — which
      // is every width a device can actually have (the next test covers the narrow case where
      // the floor has to win instead).
      assert.ok(
        expected > HIT_TARGET_INSET_MIN_PX,
        `at ${width} px the floor ${HIT_TARGET_INSET_MIN_PX} is still choosing the inset, so this test proves nothing`,
      );
    }
  });

  test('the rings never overlap on any canvas a device can have, and the floor is not what saves them', () => {
    // The milestone's sharp new risk: the corner ring is 80 and the break rim 170, so the two
    // touch areas are 250 across together rather than 48. The non-overlap invariant
    // `break + corner < corner-to-centre` therefore stops being obvious and becomes arithmetic.
    //
    // Measured for the corner lanes: 630.29 px at 1600, 773.36 at 2027, 969.42 at 2600, and 544.81
    // at 1333 (a 4:3 tablet, the narrowest realistic landscape canvas) — so there is room
    // everywhere a device can land, and the margin *grows* with width. The two **edge** lanes are
    // the tighter case and are asserted by the same expression: their targets sit 632 px from the
    // centre at 1600 (the playfield's 752 px half-width minus the 120 floor), which clears the
    // combined 250 by a wider margin than any corner does. They are the interesting entries because
    // they are the closest a target now comes to the *centre* along the horizontal axis while being
    // the farthest out along `x`, and the numbers say the two facts do not conflict.
    //
    // # The bound this test deliberately stops at
    //
    // The derivation and the non-overlap invariant genuinely conflict on a very narrow canvas:
    // the inset becomes a large fraction of a short lane, so the target ends up close to the
    // centre. At 500 px wide the derivation wants 153 px, the target lands 246.62 px from the
    // centre, and 250 > 246.62 — a conflict the 120 floor cannot resolve, because the derivation
    // is already above it. It clears at ≈520 px and is gone entirely by 700, where the inset
    // falls back to the floor. `canvasWidthForAspect` sanitises an unmeasured stage and no
    // landscape device is under 1333 wide, so the honest statement is "asserted everywhere a
    // canvas can occur, and recorded below that" — which is what this loop is.
    for (const width of [1333, 1600, 2027, 2166, 2600]) {
      const layout = gameplayLayout(width);
      const corner = targetRingRadius('tap');
      const rim = targetRingRadius('break');
      for (const lane of layout.lanes) {
        const centre = hitTargetCentre(lane);
        const cornerToCentre = Math.hypot(centre.x - layout.centre.x, centre.y - layout.centre.y);
        assert.ok(
          rim + corner < cornerToCentre,
          `at ${width} px ${lane.id}’s ring (r = ${corner}) overlaps the break rim (r = ${rim}): ` +
            `${cornerToCentre.toFixed(2)} px apart, needs over ${rim + corner}`,
        );
      }
    }

    // And the derivation is what is placing the **corner** targets at these widths, not the floor —
    // otherwise the loop above would be passing for a reason that has nothing to do with the ring
    // radius. The edge lanes are the mirror case: the floor is what places them, and that is why
    // they still clear.
    for (const width of [1333, 1600, 2027, 2600]) {
      const layout = gameplayLayout(width);
      assert.ok(
        layout.targetInset > HIT_TARGET_INSET_MIN_PX,
        `at ${width} px the floor is choosing the corner inset, so the ring radius is not driving the layout`,
      );
      for (const lane of layout.lanes) {
        if (!isCornerLane(lane)) continue;
        assert.equal(lane.inset, layout.targetInset, `at ${width} px ${lane.id}`);
      }
    }
  });

  test('rayBoxExit lands on the reference case’s documented spawn point', () => {
    // Kept from phase 1 through phase 3: a concrete, hand-checkable consequence of the ray
    // arithmetic, independent of the width parameterisation. At the reference width the
    // upper-left ray leaves the (now re-centred) box through its left edge at y = 436.5957…,
    // i.e. `480 − 160/2 + 40 · (80/176)`-and-a-bit — derived, not hand-placed.
    approxPoint(rayBoxExit(VANISHING_POINT, PLAYFIELD_CORNERS.upperLeft, SPAWN_BOX), {
      x: 704,
      y: 436.59574468085106,
    });

    // The same ray at the other two widths, from their own layouts: the exit x is the box's
    // left edge and the exit y is above the vanishing point, on the box's vertical span.
    for (const { width, layout } of LAYOUTS) {
      const exit = rayBoxExit(layout.vanishingPoint, layout.corners.upperLeft, layout.spawnBox);
      assert.equal(exit.x, layout.spawnBox.x, `at ${width} px`);
      assert.ok(exit.y > layout.spawnBox.y && exit.y < layout.vanishingPoint.y, `at ${width} px`);
    }
  });

  test('a mirrored spawn box gives mirrored lane directions', () => {
    // The lateral symmetry the equal-length property depends on: upper-left and upper-right
    // are each other's reflection through the vertical midline, and so are the lower pair.
    for (const { width, layout } of LAYOUTS) {
      const ul = layout.lanes[0];
      const ur = layout.lanes[1];
      assert.ok(ul && ur);
      approx(laneUnitOutward(ur).x, -laneUnitOutward(ul).x);
      approx(laneUnitOutward(ur).y, laneUnitOutward(ul).y);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* The reference numbers, once                                                */
/* -------------------------------------------------------------------------- */

describe('the reference layout at 1600 px', () => {
  test('PLAYFIELD is exactly (48, 140, 1504, 680)', () => {
    // Was (432, 140, 736, 680) while the playfield was the wireframe's 27 %/46 % box. Since
    // phase 4 it is the canvas minus a 48 px inset a side — the deviation
    // `lyra/docs/wireframe-mapping.md` records, and 94 % of the canvas instead of 46 %.
    assert.deepEqual(PLAYFIELD, { x: 48, y: 140, width: 1504, height: 680 });
  });

  test('SPAWN_BOX is exactly (704, 400, 192, 160) — re-centred on y = 480', () => {
    // Was (704, 380, 192, 160): 20 px above the centre, which is what made the lower lanes
    // 11.4 % longer. Centring it is the whole of the equal-length fix.
    assert.deepEqual(SPAWN_BOX, { x: 704, y: 400, width: 192, height: 160 });
  });

  test('the four corners are the playfield’s own corners', () => {
    assert.deepEqual(PLAYFIELD_CORNERS.upperLeft, { x: 48, y: 140 });
    assert.deepEqual(PLAYFIELD_CORNERS.upperRight, { x: 1552, y: 140 });
    assert.deepEqual(PLAYFIELD_CORNERS.lowerLeft, { x: 48, y: 820 });
    assert.deepEqual(PLAYFIELD_CORNERS.lowerRight, { x: 1552, y: 820 });
  });

  test('the diamond is a 1088 × 680 rhombus, aspect exactly 1.6', () => {
    assert.deepEqual(PLAYFIELD_DIAMOND, [
      { x: 800, y: 140 },
      { x: 1344, y: 480 },
      { x: 800, y: 820 },
      { x: 256, y: 480 },
    ]);
  });

  test('the diamond path serializes those points for both renderers', () => {
    assert.equal(PLAYFIELD_DIAMOND_PATH, 'M 800 140 L 1344 480 L 800 820 L 256 480 Z');
  });

  test('the corner lane length is 524.9340… px — one number, all four corner lanes', () => {
    // Replaces the 370.321 / 412.607 pair, and then this milestone's own earlier 599.934.
    // 524.934 = 719.934 − 195, i.e. the corner-to-corner length minus the **derived**
    // `targetInset`: the ring became the 80 px touch radius, so the target had to move 75 px
    // further in (195 rather than 120) for the disc to clear the playfield edge.
    approx(laneLength(laneById('upperLeft')), 524.9340495925919);
    approx(laneLength(laneById('upperRight')), 524.9340495925919, 1e-9);
    approx(laneLength(laneById('lowerLeft')), 524.9340495925919);
    approx(laneLength(laneById('lowerRight')), 524.9340495925919, 1e-9);
    // The corner-to-corner length the inset is measured from — unchanged by this milestone,
    // because the inset moves the *target*, not the corner.
    const layout = gameplayLayout(REFERENCE_WIDTH);
    approx(cornerLength(layout, laneById('upperLeft')), 719.9340495925919);
    approx(cornerLength(layout, laneById('lowerLeft')), 719.9340495925919);
    // And the inset itself, pinned once: 195 = ceil(80 / 0.41197627039406387).
    assert.equal(layout.targetInset, 195);
  });

  test('the two edge lanes are 536.0 px and 656.0 px long — the floor-placed pair', () => {
    // The numbers the six-lane layout adds, pinned once at the reference width. `from` is
    // `(704, 480)` / `(896, 480)` — the box's own vertical-edge midpoints, because the rays are
    // exactly horizontal — and the anchor is the playfield's edge midpoint 656 px away. The 120
    // floor places the target, so the travelled length is exactly 656 − 120 = 536.
    //
    // The exactness is worth noting: every one of these is a terminating value at 1600, which is
    // why they are `assert.equal` rather than `approx`. At 2027 the same quantities are non-
    // terminating (830.5 and 710.5) and the property tests cover them.
    const left = laneById('left');
    const right = laneById('right');
    assert.deepEqual(left.from, { x: 704, y: 480 });
    assert.deepEqual(right.from, { x: 896, y: 480 });
    assert.deepEqual(left.anchor, { x: 48, y: 480 });
    assert.deepEqual(right.anchor, { x: 1552, y: 480 });
    assert.equal(left.inset, 120);
    assert.equal(right.inset, 120);
    assert.equal(cornerLength(gameplayLayout(REFERENCE_WIDTH), left), 656);
    assert.equal(laneLength(left), 536);
    assert.equal(laneLength(right), 536);
    assert.deepEqual(hitTargetCentre(left), { x: 168, y: 480 });
    assert.deepEqual(hitTargetCentre(right), { x: 1432, y: 480 });
  });

  test('the six lane angles are the documented degrees, and the edge lanes are exactly 0 and 180', () => {
    // Was −137.2648 / −42.7352 / +137.2648 / +42.7352 on the narrow playfield. The angle is a
    // function of canvas width — a wider playfield makes the lanes shallower — so this is a
    // drawn value, and it is pinned here because a sign or a mirror error is otherwise
    // invisible as a number.
    //
    // The edge pair is the first time a lane angle is **exactly** axis-aligned, which is why they
    // are `assert.equal` rather than `approx`: `atan2(0, −656)` is `π` and `atan2(0, 656)` is `0`,
    // both exactly representable, and a renderer rotating a sprite by them is rotating it by
    // nothing. A sign error at 0/180 is invisible in the number, so equality is the only
    // assertion that catches it.
    approx(laneAngleDeg(laneById('upperLeft')), -155.6709583818163, 1e-9);
    approx(laneAngleDeg(laneById('upperRight')), -24.329041618183727, 1e-8);
    approx(laneAngleDeg(laneById('lowerLeft')), 155.6709583818163, 1e-9);
    approx(laneAngleDeg(laneById('lowerRight')), 24.32904161818373, 1e-8);
    assert.equal(laneAngleDeg(laneById('left')), 180);
    assert.equal(laneAngleDeg(laneById('right')), 0);
    // And the unit vectors they come from, exactly: the edge lanes move on one axis only.
    assert.deepEqual(laneUnitOutward(laneById('left')), { x: -1, y: 0 });
    assert.deepEqual(laneUnitOutward(laneById('right')), { x: 1, y: 0 });
  });

  test('the four target centres are the corners inset 195 px inward — the derived value', () => {
    // Was the inset-120 points (157.34, 189.44). The 75 px difference is milestone 4's whole
    // visual consequence: the ring is now an 80 px touch radius rather than a 14 px marker, so
    // each target sits further along its lane and the four rings form a visibly smaller
    // rectangle. The inset is derived (see the property test above), and 195 is what it derives
    // to at the reference width — pinned here so a tuning edit that moves it is visible.
    approxPoint(hitTargetCentre(laneById('upperLeft')), {
      x: 225.6829420311339,
      y: 220.33537272684245,
    });
    approxPoint(hitTargetCentre(laneById('upperRight')), {
      x: 1374.317057968866,
      y: 220.33537272684245,
    });
    approxPoint(hitTargetCentre(laneById('lowerLeft')), {
      x: 225.6829420311339,
      y: 739.6646272731575,
    });
    approxPoint(hitTargetCentre(laneById('lowerRight')), {
      x: 1374.317057968866,
      y: 739.6646272731575,
    });
  });

  test('the unit vectors are the documented mirror pairs', () => {
    const ul = laneUnitOutward(laneById('upperLeft'));
    approx(ul.x, -0.9111945745186354, 1e-9);
    approx(ul.y, -0.41197627039406387, 1e-9);

    const ur = laneUnitOutward(laneById('upperRight'));
    approx(ur.x, -ul.x, 1e-9);
    approx(ur.y, ul.y, 1e-9);

    const ll = laneUnitOutward(laneById('lowerLeft'));
    approx(ll.x, ul.x, 1e-9);
    approx(ll.y, -ul.y, 1e-9);

    const lr = laneUnitOutward(laneById('lowerRight'));
    approx(lr.x, -ul.x, 1e-9);
    approx(lr.y, -ul.y, 1e-9);
  });
});

/* -------------------------------------------------------------------------- */
/* Width-independent behaviour, kept as it was                                */
/* -------------------------------------------------------------------------- */

describe('lane lookup', () => {
  test('laneById resolves every id in LANE_ORDER', () => {
    LANE_ORDER.forEach((id: LaneId) => {
      assert.equal(laneById(id).id, id);
    });
  });

  test('every lane’s `to` is a hit target, never its anchor', () => {
    // Phase 3 asserted `lane.to === PLAYFIELD_CORNERS[id]`. That is now false by design, and
    // the *difference* being exactly the lane's own inset is what keeps the two distinct rather
    // than accidentally equal. Read from `lane.anchor` rather than `layout.corners`, because the
    // two edge lanes have no corner at all.
    LANE_ORDER.forEach(id => {
      const lane = laneById(id);
      const { anchor } = lane;
      assert.notDeepEqual(lane.to, anchor);
      approx(Math.hypot(lane.to.x - anchor.x, lane.to.y - anchor.y), lane.inset, 1e-8);
      // And the anchor is what the layout publishes for every id, corner or edge.
      assert.deepEqual(LANE_ANCHORS[id], anchor);
    });
    // The corner anchors are the corners, which is what keeps `PLAYFIELD_CORNERS` meaningful.
    CORNER_LANE_ORDER.forEach(id => {
      assert.deepEqual(LANE_ANCHORS[id], PLAYFIELD_CORNERS[id]);
    });
  });
});

describe('lane direction', () => {
  test('outward unit vectors have unit length', () => {
    LANES.forEach(lane => {
      const unit = laneUnitOutward(lane);
      approx(Math.hypot(unit.x, unit.y), 1);
    });
  });

  test('outward unit vectors point from `from` to `to`', () => {
    LANES.forEach(lane => {
      const unit = laneUnitOutward(lane);
      // The vector along the lane, unnormalized.
      const dx = lane.to.x - lane.from.x;
      const dy = lane.to.y - lane.from.y;
      // A positive dot with the lane vector means it genuinely points outward
      // rather than inward — the direction flick and slide judgements test.
      assert.ok(unit.x * dx + unit.y * dy > 0, `${lane.id} unit vector points inward`);
    });
  });

  test('the angle agrees with the unit vector it is derived from', () => {
    LANES.forEach(lane => {
      const unit = laneUnitOutward(lane);
      const radians = (laneAngleDeg(lane) * Math.PI) / 180;
      approx(Math.cos(radians), unit.x);
      approx(Math.sin(radians), unit.y);
    });
  });
});

describe('note positions', () => {
  const lane: Lane = laneById('upperLeft');

  test('progress 0 is the spawn point and 1 is the hit target', () => {
    assert.deepEqual(notePositionAt(lane, 0), lane.from);
    assert.deepEqual(notePositionAt(lane, 1), lane.to);
  });

  test('progress 0.5 is the lane midpoint', () => {
    approxPoint(notePositionAt(lane, 0.5), {
      x: (lane.from.x + lane.to.x) / 2,
      y: (lane.from.y + lane.to.y) / 2,
    });
  });

  test('progress is not clamped — extrapolation stays on the lane line', () => {
    // Milestone 7's renderer computes negative progress for notes not yet spawned; clamping
    // would collapse them onto the spawn point, so the extrusion past 1 (and below 0) is the
    // deliberate behaviour.
    const beyond = notePositionAt(lane, 1.5);
    const before = notePositionAt(lane, -0.5);

    const unit = laneUnitOutward(lane);
    const length = laneLength(lane);
    approxPoint(beyond, {
      x: lane.to.x + unit.x * length * 0.5,
      y: lane.to.y + unit.y * length * 0.5,
    });
    approxPoint(before, {
      x: lane.from.x - unit.x * length * 0.5,
      y: lane.from.y - unit.y * length * 0.5,
    });
  });
});

describe('hit targets', () => {
  test('the target centre is the lane’s `to` for all six lanes', () => {
    LANE_ORDER.forEach(id => {
      assert.deepEqual(hitTargetCentre(laneById(id)), laneById(id).to);
    });
  });

  test('the ring radius is the radius judgement tests — 80 for the corners, 170 for a break', () => {
    // **The milestone's invariant**, and the reason this replaced a pinned `14`: the drawn ring
    // and the touch radius are one number, so the picture a player aims at is the area that
    // claims the note. Asserted as an equality against `tuning.ts`'s own function rather than
    // against a literal, so milestone 9 moving the radius moves both at once.
    for (const type of ['tap', 'hold', 'slide', 'flick', 'break'] as NoteType[]) {
      assert.equal(
        targetRingRadius(type),
        hitRadiusPxFor(type),
        `${type}: the drawn ring must be the radius judgement tests`,
      );
    }

    // The two literals, stated once. Everything else above is an equality that would survive a
    // silent tuning edit; this line is what makes such an edit *visible*. 80 and 170 are
    // `HIT_RADIUS_DESIGN_PX` and `BREAK_RADIUS_DESIGN_PX`, and phase 4's decision 4 is that the
    // corners are 80 rather than the 14 px phase-1 marker this milestone removed.
    assert.equal(targetRingRadius('tap'), 80);
    assert.equal(targetRingRadius('break'), 170);
    assert.equal(HIT_RADIUS_DESIGN_PX, 80);
    assert.equal(BREAK_RADIUS_DESIGN_PX, 170);

    // A break is the only type that is not a corner target, and it is the larger of the two
    // because it is the largest object on the field.
    assert.ok(targetRingRadius('break') > targetRingRadius('tap'));
  });

  test('the drawn rings do not overlap each other at any tested width', () => {
    // The sharp-edged consequence of making the rings big: the six corner discs and the centre
    // rim are now 80 and 170 rather than 14 and 34, so "they cannot collide" is arithmetic rather
    // than obvious. Corner-to-centre at 1600 is 630.29 and at 2027 is 773.36, against a combined
    // 250 — and between two corner rings the midline is 574.32 px at 1600.
    //
    // The pair the six-lane layout makes tight is **not** a corner pair: it is a corner ring and
    // the edge ring beside it. At 1600 upper-left's target is `(225.683, 220.335)` and the left
    // target is `(168, 480)`, so they are 266.60 px apart against a required 160 — still clear, and
    // by a margin nothing else comes close to. That is the pair this loop's pairwise check exists
    // for, and it is why the loop is over all six rather than over the four corners.
    for (const { width, layout } of LAYOUTS) {
      const corner = targetRingRadius('tap');
      const rim = targetRingRadius('break');
      for (const lane of layout.lanes) {
        const centre = hitTargetCentre(lane);
        const toPlayfieldCentre = Math.hypot(centre.x - layout.centre.x, centre.y - layout.centre.y);
        assert.ok(
          rim + corner < toPlayfieldCentre,
          `at ${width} px ${lane.id}’s ring (r = ${corner}) is inside the break rim (r = ${rim}): ` +
            `${toPlayfieldCentre.toFixed(2)} px apart`,
        );
      }

      // And all six discs are pairwise disjoint, which is what keeps a touch from being
      // ambiguous between two lanes. The nearest pair is the upper corner pair; each is a mirror
      // of the other about the midline.
      const centres = layout.lanes.map(hitTargetCentre);
      assert.equal(centres.length, 6, `at ${width} px`);
      for (let i = 0; i < centres.length; i += 1) {
        for (let j = i + 1; j < centres.length; j += 1) {
          const a = centres[i];
          const b = centres[j];
          assert.ok(a && b);
          const apart = Math.hypot(a.x - b.x, a.y - b.y);
          assert.ok(
            apart > 2 * corner,
            `at ${width} px two target rings (r = ${corner}) are only ${apart.toFixed(2)} px apart`,
          );
        }
      }
    }
  });
});

describe('gameplayLayout rejects a canvas it cannot draw', () => {
  test('a non-positive or non-finite width throws instead of drawing a wrong layout', () => {
    // A silent fallback here would draw a 16:10 layout on a 21:9 phone for a whole session,
    // which looks like art rather than like the bug it is. `canvasWidthForAspect` is where an
    // unmeasured stage is sanitised, so by the time a width arrives it must be a real one.
    for (const width of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.throws(() => gameplayLayout(width), /positive, finite canvas width/, `width ${width}`);
    }
  });
});

describe('fitCanvasInto', () => {
  test('a degenerate box yields scale 0 rather than a wrong-sized draw', () => {
    assert.deepEqual(fitCanvasInto({ width: 0, height: 0 }), {
      scale: 0,
      offsetX: 0,
      offsetY: 0,
    });
    assert.deepEqual(fitCanvasInto({ width: 0, height: 500 }), {
      scale: 0,
      offsetX: 0,
      offsetY: 0,
    });
  });

  test('an exact 16:10 box fits with no letterbox', () => {
    assert.deepEqual(fitCanvasInto({ width: 1600, height: 1000 }), {
      scale: 1,
      offsetX: 0,
      offsetY: 0,
    });
  });

  test('a narrower box binds on width and letterboxes vertically', () => {
    // 800/1600 = 0.5 is the binding constraint; 1000 − 1000 × 0.5 = 500, halved.
    assert.deepEqual(fitCanvasInto({ width: 800, height: 1000 }), {
      scale: 0.5,
      offsetX: 0,
      offsetY: 250,
    });
  });

  test('a wider box binds on height and letterboxes horizontally', () => {
    assert.deepEqual(fitCanvasInto({ width: 2000, height: 1000 }), {
      scale: 1,
      offsetX: 200,
      offsetY: 0,
    });
  });
});
