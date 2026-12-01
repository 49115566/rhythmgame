import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { DESIGN_CANVAS, DESIGN_STAGE_ASPECT } from '@/design/canvas';
import {
  LANES,
  LANE_ORDER,
  PLAYFIELD,
  PLAYFIELD_CENTRE,
  PLAYFIELD_CORNERS,
  PLAYFIELD_DIAMOND,
  PLAYFIELD_DIAMOND_PATH,
  SPAWN_BOX,
  SPAWN_BOX_PCT,
  VANISHING_POINT,
  fitCanvasInto,
  hitTargetCentre,
  hitTargetRingRadius,
  laneAngleDeg,
  laneById,
  laneByIndex,
  laneLength,
  laneUnitOutward,
  notePositionAt,
  pctPointToCanvas,
  pctRectToCanvas,
  rayBoxExit,
  type Lane,
  type LaneId,
  type Point,
} from '@/game/geometry';

/**
 * Playfield geometry, asserted against the numbers the wireframe fixes.
 *
 * These are the assertions that make the promotion in phase 3's milestone 1 worth
 * doing: every number below is read out of `wireframes/01_gameplay_screen.json`,
 * so a change to a percentage that moves the playfield fails here rather than on a
 * phone.
 *
 * # Float discipline
 *
 * Exact `===` is used only where the arithmetic is exact in binary floating point:
 * the playfield rect (percentages of 1600×1000 that land on integers), the
 * corners, and the diamond's midpoints. Everything derived from a division that
 * does not terminate — the spawn points (`391.30434782608694`), the lower lanes'
 * `735.0588235294117`, the unit vectors, the angles — goes through `approx`.
 * Comparing those exactly would be a test that fails for no reason.
 */

/** ±1e-9: tight enough to catch a real arithmetic mistake, loose enough for a
 * non-terminating division evaluated in a different order. */
const EPSILON = 1e-9;
/** Half a millimetre, for assertions that are deliberately about UI-scale
 * tolerance rather than float exactness. */
const HALF_MILLIMETRE_PX = 0.5;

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

describe('design canvas', () => {
  test('is the wireframe’s 1600×1000 at 16:10', () => {
    assert.deepEqual(DESIGN_CANVAS, { width: 1600, height: 1000 });
    // Exact: 16/10 is representable, and 1600/1000 is the same value.
    assert.equal(DESIGN_STAGE_ASPECT, DESIGN_CANVAS.width / DESIGN_CANVAS.height);
  });
});

describe('percentage → design px', () => {
  test('pctRectToCanvas maps the playfield to (432, 140, 736, 680)', () => {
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

describe('playfield', () => {
  test('PLAYFIELD is exactly (432, 140, 736, 680)', () => {
    assert.deepEqual(PLAYFIELD, { x: 432, y: 140, width: 736, height: 680 });
  });

  test('the four corners are the playfield’s own corners', () => {
    assert.deepEqual(PLAYFIELD_CORNERS.upperLeft, { x: 432, y: 140 });
    assert.deepEqual(PLAYFIELD_CORNERS.upperRight, { x: 1168, y: 140 });
    assert.deepEqual(PLAYFIELD_CORNERS.lowerLeft, { x: 432, y: 820 });
    assert.deepEqual(PLAYFIELD_CORNERS.lowerRight, { x: 1168, y: 820 });
  });

  test('the diamond is the four edge midpoints', () => {
    assert.deepEqual(PLAYFIELD_DIAMOND, [
      { x: 800, y: 140 },
      { x: 1168, y: 480 },
      { x: 800, y: 820 },
      { x: 432, y: 480 },
    ]);
  });

  test('the diamond path serializes those points for both renderers', () => {
    assert.equal(PLAYFIELD_DIAMOND_PATH, 'M 800 140 L 1168 480 L 800 820 L 432 480 Z');
  });

  test('PLAYFIELD_CENTRE equals VANISHING_POINT — the phase-1 consistency assertion', () => {
    // Kept from phase 1 deliberately: both are *computed* from different
    // percentages, so a typo in either breaks this equality and the wireframe's
    // "vanishing point near the centre" claim along with it.
    assert.equal(PLAYFIELD_CENTRE.x, 800);
    assert.equal(PLAYFIELD_CENTRE.y, 480);
    assert.equal(PLAYFIELD_CENTRE.x, VANISHING_POINT.x);
    assert.equal(PLAYFIELD_CENTRE.y, VANISHING_POINT.y);
  });

  test('the spawn box contains the vanishing point', () => {
    assert.ok(VANISHING_POINT.x > SPAWN_BOX.x);
    assert.ok(VANISHING_POINT.x < SPAWN_BOX.x + SPAWN_BOX.width);
    assert.ok(VANISHING_POINT.y > SPAWN_BOX.y);
    assert.ok(VANISHING_POINT.y < SPAWN_BOX.y + SPAWN_BOX.height);
  });
});

describe('lanes', () => {
  test('LANE_ORDER and LANES agree, index for index', () => {
    assert.equal(LANES.length, 4);
    assert.equal(LANE_ORDER.length, 4);
    LANE_ORDER.forEach((id, index) => {
      assert.equal(LANES[index].id, id);
      assert.equal(laneByIndex(index as 0 | 1 | 2 | 3).id, id);
    });
  });

  test('laneById resolves every id in LANE_ORDER', () => {
    LANE_ORDER.forEach((id: LaneId) => {
      assert.equal(laneById(id).id, id);
    });
  });

  test('every lane’s `to` is its playfield corner', () => {
    LANE_ORDER.forEach(id => {
      assert.deepEqual(laneById(id).to, PLAYFIELD_CORNERS[id]);
    });
  });

  test('every lane’s `from` sits exactly on the spawn box edge', () => {
    // `rayBoxExit` should land on one of the box's four boundary lines. Measuring
    // the distance to the nearest edge is stronger than checking `x`/`y` against
    // the box: it would also catch a point that escaped through a corner.
    const edges = [
      SPAWN_BOX.x, // left
      SPAWN_BOX.x + SPAWN_BOX.width, // right
      SPAWN_BOX.y, // top
      SPAWN_BOX.y + SPAWN_BOX.height, // bottom
    ];
    LANES.forEach(lane => {
      const onVerticalEdge =
        (lane.from.x === SPAWN_BOX.x || lane.from.x === SPAWN_BOX.x + SPAWN_BOX.width) &&
        lane.from.y >= SPAWN_BOX.y &&
        lane.from.y <= SPAWN_BOX.y + SPAWN_BOX.height;
      const onHorizontalEdge =
        (lane.from.y === SPAWN_BOX.y || lane.from.y === SPAWN_BOX.y + SPAWN_BOX.height) &&
        lane.from.x >= SPAWN_BOX.x &&
        lane.from.x <= SPAWN_BOX.x + SPAWN_BOX.width;
      assert.ok(
        onVerticalEdge || onHorizontalEdge,
        `${lane.id} spawn point ${JSON.stringify(lane.from)} is not on the spawn box edge (edges: ${edges})`,
      );
    });
  });

  test('rayBoxExit gives the upper-left lane its documented spawn point', () => {
    approxPoint(
      rayBoxExit(VANISHING_POINT, PLAYFIELD_CORNERS.upperLeft, SPAWN_BOX),
      { x: 704, y: 391.30434782608694 },
    );
  });

  test('the upper lanes are mirror-equal, and so are the lower lanes', () => {
    // Exact equality, not `approx`: both lanes of a pair are computed from
    // symmetric inputs through the same arithmetic, so they agree bit for bit.
    // This is the structural assertion that survives below.
    assert.equal(laneLength(laneById('upperLeft')), laneLength(laneById('upperRight')));
    assert.equal(laneLength(laneById('lowerLeft')), laneLength(laneById('lowerRight')));
  });

  test('the lanes are not all the same length — and this is the documented reason', () => {
    // The milestone's plan said "lane lengths equal to within a millimetre". That
    // is false, and carrying `SPAWN_BOX_PCT` over verbatim while asserting it
    // would have made the test wrong rather than the geometry. The spawn box is
    // centred at y = 460 while the playfield centre is y = 480, so the upper rays
    // leave through the box's side edges (y ≈ 391.3) and the lower rays through
    // its bottom edge (y = 540). Result: upper lanes ~370.3 px, lower ~412.6 px.
    //
    // The gameplay consequence is small and time-based judgement is unaffected:
    // with one `travelMs` shared by all four, a lower-lane note moves ~11.4 %
    // faster in px/s. Since judgement compares times, not distances, that is a
    // visual difference, not a fairness one. Moving the box to `{44,40,12,16}`
    // would equalize them at 383.20 px, but that edits geometry phase 1 verified
    // on a device and the wireframe never specified — so the numbers are recorded
    // rather than the box moved.
    const upper = laneLength(laneById('upperLeft'));
    const lower = laneLength(laneById('lowerLeft'));

    approx(upper, 370.3213135053057, 1e-6);
    approx(lower, 412.607138230825, 1e-6);

    // Not a rounding difference: the two pairs differ by tens of pixels.
    assert.ok(Math.abs(lower - upper) > HALF_MILLIMETRE_PX * 2);
    // The spawn box's centre really is above the playfield centre.
    assert.ok(SPAWN_BOX.y + SPAWN_BOX.height / 2 < PLAYFIELD_CENTRE.y);
    // And the box is where the comment above says it is.
    assert.deepEqual(SPAWN_BOX_PCT, { x: 44, y: 38, w: 12, h: 16 });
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

  test('the unit vectors are the documented mirror pairs', () => {
    const ul = laneUnitOutward(laneById('upperLeft'));
    approx(ul.x, -0.7344972867625752, 1e-12);
    approx(ul.y, -0.6786116236393357, 1e-12);

    const ur = laneUnitOutward(laneById('upperRight'));
    approx(ur.x, -ul.x, 1e-12);
    approx(ur.y, ul.y, 1e-12);

    const ll = laneUnitOutward(laneById('lowerLeft'));
    approx(ll.x, ul.x, 1e-12);
    approx(ll.y, -ul.y, 1e-12);

    const lr = laneUnitOutward(laneById('lowerRight'));
    approx(lr.x, -ul.x, 1e-12);
    approx(lr.y, -ul.y, 1e-12);
  });

  test('lane angles are the documented degrees, upper lanes negative (y points down)', () => {
    // atan2 in a y-down canvas: the upper lanes travel up-screen, so θ < 0.
    approx(laneAngleDeg(laneById('upperLeft')), -137.26475454822344, 1e-9);
    approx(laneAngleDeg(laneById('upperRight')), -42.73524545177658, 1e-9);
    approx(laneAngleDeg(laneById('lowerLeft')), 137.26475454822344, 1e-9);
    approx(laneAngleDeg(laneById('lowerRight')), 42.73524545177658, 1e-9);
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
    // Milestone 7's renderer computes negative progress for notes not yet
    // spawned; clamping would collapse them onto the spawn point, so the
    // extrusion past 1 (and below 0) is the deliberate behaviour.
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
  test('the target centre is the lane’s corner for all four lanes', () => {
    LANE_ORDER.forEach(id => {
      assert.deepEqual(hitTargetCentre(laneById(id)), PLAYFIELD_CORNERS[id]);
    });
  });

  test('the ring radius is the carried-over probe value', () => {
    // A probe number, not a wireframe fact; milestone 4 moves it to `tuning.ts`.
    assert.equal(hitTargetRingRadius, 14);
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
