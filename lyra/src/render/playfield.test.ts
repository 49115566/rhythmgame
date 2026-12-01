/**
 * The playfield's drawing arithmetic — phase 3, milestone 5.
 *
 * The milestone names what is checkable without eyes, and this file is that list:
 *
 * - progress maps to the spawn point at 0 and the corner target at 1;
 * - a note past its time is drawn *beyond* the target rather than disappearing;
 * - the sprite's destination rect is inside the stage for every lane at every progress;
 * - a hold's stretched body length is monotone in its duration.
 *
 * Four more are cheap and catch real bugs, so they are here too: the rotation offsets are
 * asserted against the atlas's own drawn orientations (a missing quarter turn on a slide
 * is invisible as a number and obvious as art), every frame's source rect is inside the
 * sheet, the alpha ramp's shape, and the reachability guard that `layout.ts` imports no
 * React Native — the pattern `clock.test.ts` established, because the whole reason this
 * module exists is that it can be imported by `node --test`.
 *
 * # What is deliberately not asserted
 *
 * Whether it *looks* right. The milestone says visual quality is the tuning pass's and
 * phase 8's judgement, and a test that pinned a pixel position of a note would make the
 * tuning pass fail the build for doing its job. The numbers below are invariants — inside,
 * beyond, monotone — not values.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { ATLAS_MAP, ATLAS_SIZE, frameFor } from '@/assets/atlas';
import { NOTE_TYPES, SKIN_IDS, type AtlasFrame, type NoteType, type SkinId } from '@/assets/types';
import {
  LANES,
  gameplayLayout,
  hitTargetCentre,
  laneAngleDeg,
  laneLength,
  laneUnitOutward,
  targetRingRadius,
  type GameplayLayout,
  type Lane,
  type Point,
} from '@/game/geometry';
import { hitRadiusPxFor } from '@/game/tuning';
import {
  ALPHA_RAMP_PROGRESS,
  CULL_MAX_PROGRESS,
  CULL_MIN_PROGRESS,
  NOTE_CELL_DESIGN_PX,
  NOTE_SCALE_AT_SPAWN,
  NOTE_SCALE_AT_TARGET,
  alphaAt,
  holdBodyGeometry,
  holdBodyLengthPx,
  holdPieceScale,
  holdPieces,
  isNoteVisible,
  noteScaleAt,
  rectInsideCanvas,
  songTimeToProgress,
  spriteBoundsAt,
  spritePositionAt,
  spriteRotationDeg,
  spriteRotationRad,
} from '@/render/layout';

/** Tight enough to catch a real arithmetic mistake; the spawn points are non-terminating
 * divisions, so most comparisons are not exact. */
const EPSILON = 1e-9;

/**
 * The atlas cell edge, source px — one note occupies one cell, which the map itself states
 * as `cellSize`. Read from `ATLAS_MAP` rather than assumed, so a regenerated sheet at a
 * different cell size needs no edit here.
 */
const CELL_SIZE = ATLAS_MAP.cellSize;

/** The sheet is `columns × rows` cells, and the spec's own dimensions agree. */
const SHEET_IS_GRID = ATLAS_SIZE.width === CELL_SIZE * ATLAS_MAP.columns;

/** Design px per source px at the hit target. */
const SOURCE_SCALE = NOTE_CELL_DESIGN_PX / CELL_SIZE;

/**
 * The note cell phase 3 shipped, design px — the value phase 4's milestone 3 doubled.
 *
 * The single literal in the size assertions, and deliberately so: the atlas supplies the
 * ink-to-cell ratio (186/256 for a tap) and `layout.ts` supplies today's cell, so this is
 * the one historical number the doubling has to be measured *against*. If the milestone is
 * remembered wrongly this line is what is wrong, not the test — which is the opposite of
 * what a magic number in the assertion would tell you.
 */
const PHASE3_NOTE_CELL_DESIGN_PX = 56;

/** The default note speed's travel, `travelMsFor(11)` — the chart's own number. */
const TRAVEL_MS = 16000 / 11;

/**
 * The canvas widths the sprite sweep covers.
 *
 * - **1600** — `gameplayLayout(1600)` is the reference instance, i.e. the layout every phase-3
 *   assertion in this file was written against. It stays as that regression pin.
 * - **2027** — what the measured 750 × 370 safe area implies for a real phone
 *   (`geometry.test.ts` pins the same three numbers, and its comment derives this one).
 * - **2166** — a 19.5:9 canvas, which is the aspect the shipping iPhone actually reports.
 *
 * 2027 is not enough on its own: at phase 3's `CULL_MAX_PROGRESS` the widest frame cleared the
 * edge by 0.15 px there and was 6.09 px *outside* at 2166, because the overshoot past the target
 * is a fraction of a lane and the lane grows with the canvas. Two widths of {1600, 2027} would
 * have gone green on a build that clips a note on the phone. 2166 is here to make that visible,
 * and the bound in `layout.ts` (`CULL_MAX_PROGRESS`, 1.14 since milestone 3 re-derived it for the
 * doubled note cell) is kept where all three pass.
 */
const SWEEP_CANVAS_WIDTHS = [1600, 2027, 2166] as const;

/**
 * `CULL_MIN_PROGRESS` → `CULL_MAX_PROGRESS` in 1 % steps, plus the exact endpoints.
 *
 * A function rather than a constant because it is evaluated per lane in the sweep above only
 * conceptually — the value never changes, but building it next to the loop that documents why it
 * spans the *cull bound* keeps the two from drifting apart if the bound moves.
 */
function sweepProgresses(): number[] {
  const progresses: number[] = [CULL_MIN_PROGRESS, CULL_MAX_PROGRESS];
  for (let step = 0; step <= 100; step += 1) {
    progresses.push(CULL_MIN_PROGRESS + ((CULL_MAX_PROGRESS - CULL_MIN_PROGRESS) * step) / 100);
  }
  return progresses;
}

function approx(actual: number, expected: number, tolerance = EPSILON): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} of ${expected} (off by ${Math.abs(actual - expected)})`,
  );
}

describe('progress from song time', () => {
  test('is 0 at spawn and 1 at the hit time', () => {
    const noteTimeMs = 10000;
    // The note spawns exactly one travel before its hit time. `TRAVEL_MS` is 16000/11, so
    // subtracting it and dividing back is a float round trip, not an exact identity.
    approx(songTimeToProgress(noteTimeMs, noteTimeMs - TRAVEL_MS, TRAVEL_MS), 0);
    approx(songTimeToProgress(noteTimeMs, noteTimeMs, TRAVEL_MS), 1);
  });

  test('is linear in time between the two', () => {
    const noteTimeMs = 20000;
    for (const fraction of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      const songTimeMs = noteTimeMs - TRAVEL_MS * (1 - fraction);
      approx(songTimeToProgress(noteTimeMs, songTimeMs, TRAVEL_MS), fraction);
    }
  });

  test('is unclamped: a note before its spawn is negative and one past its time is above 1', () => {
    const noteTimeMs = 30000;
    assert.ok(songTimeToProgress(noteTimeMs, 0, TRAVEL_MS) < 0);
    // Two travels past its hit time is progress 3, not 1 — the extrapolation is honest and
    // the cull, not a clamp, is what hides it.
    approx(songTimeToProgress(noteTimeMs, noteTimeMs + TRAVEL_MS, TRAVEL_MS), 2);
  });

  test('progress 0 puts the sprite on the lane’s spawn point and 1 on its corner target', () => {
    for (const lane of LANES) {
      const atSpawn = spritePositionAt(lane, 0);
      approx(atSpawn.x, lane.from.x);
      approx(atSpawn.y, lane.from.y);

      const atTarget = spritePositionAt(lane, 1);
      const corner = hitTargetCentre(lane);
      approx(atTarget.x, corner.x);
      approx(atTarget.y, corner.y);
    }
  });
});

describe('notes past their time', () => {
  test('keep travelling outward instead of disappearing at the target', () => {
    for (const lane of LANES) {
      const unit = laneUnitOutward(lane);
      const atTarget = spritePositionAt(lane, 1);
      const past = spritePositionAt(lane, 1.05);

      // Along the lane's own outward axis, strictly further out, and by half a lane's
      // travel — that is what "beyond the target" has to mean for a diagonal lane.
      const alongTarget = atTarget.x * unit.x + atTarget.y * unit.y;
      const alongPast = past.x * unit.x + past.y * unit.y;
      assert.ok(alongPast > alongTarget, `${lane.id}: a note past its time must move outward`);

      const distance = Math.hypot(past.x - atTarget.x, past.y - atTarget.y);
      approx(distance, laneLength(lane) * 0.05, 1e-6);
    }
  });

  test('are still drawn at 1.05 and culled by the cull bound', () => {
    assert.equal(alphaAt(1), 1);
    assert.equal(alphaAt(1.05), 1);
    assert.ok(isNoteVisible(1.05));
    assert.equal(alphaAt(CULL_MAX_PROGRESS + 0.01), 0);
    assert.ok(!isNoteVisible(CULL_MAX_PROGRESS + 0.01));
  });

  test('not yet spawned notes are invisible, with no ramp leaking below zero', () => {
    assert.equal(alphaAt(-0.001), 0);
    assert.equal(alphaAt(CULL_MIN_PROGRESS - 0.5), 0);
    assert.ok(!isNoteVisible(-0.5));
  });
});

describe('the alpha ramp', () => {
  test('fades in over the first 8 % of travel and is solid after', () => {
    assert.equal(alphaAt(0), 0);
    approx(alphaAt(ALPHA_RAMP_PROGRESS / 2), 0.5);
    assert.equal(alphaAt(ALPHA_RAMP_PROGRESS), 1);
    assert.equal(alphaAt(ALPHA_RAMP_PROGRESS + 0.01), 1);
    assert.equal(alphaAt(0.5), 1);
  });

  test('is monotone non-decreasing across the ramp', () => {
    let previous = -1;
    for (let step = 0; step <= 100; step += 1) {
      const alpha = alphaAt((ALPHA_RAMP_PROGRESS * step) / 100);
      assert.ok(alpha >= previous, `alpha fell from ${previous} to ${alpha}`);
      previous = alpha;
    }
  });

  test('a NaN progress — an unanchored clock — draws nothing rather than NaN', () => {
    // `useSongClock` publishes nothing until its first anchor; on the frame before that the
    // derived progress is NaN. An invisible note is the correct picture; a NaN one is a red
    // box or a sprite at the origin.
    assert.equal(alphaAt(Number.NaN), 0);
    assert.ok(!isNoteVisible(Number.NaN));
    // The scale is allowed to be anything finite — it only multiplies a frame that is not
    // drawn — but it must not be a value a Skia scene graph chokes on.
    assert.ok(Number.isNaN(noteScaleAt(Number.NaN)) || Number.isFinite(noteScaleAt(Number.NaN)));
  });
});

describe('perspective', () => {
  test('grows monotonically from spawn to target', () => {
    assert.equal(noteScaleAt(0), NOTE_SCALE_AT_SPAWN);
    assert.equal(noteScaleAt(1), NOTE_SCALE_AT_TARGET);
    assert.ok(NOTE_SCALE_AT_SPAWN < NOTE_SCALE_AT_TARGET);

    let previous = noteScaleAt(CULL_MIN_PROGRESS);
    for (let step = 1; step <= 20; step += 1) {
      const scale = noteScaleAt((step / 20) * CULL_MAX_PROGRESS);
      assert.ok(scale > previous, 'a note travelling outward must not shrink');
      previous = scale;
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Milestone 3: notes a thumb can see                                         */
/* -------------------------------------------------------------------------- */

/**
 * The skin gameplay actually draws with, `NOTE_SKIN_ID` in `NoteSprite.tsx`.
 *
 * A copy rather than the import: `NoteSprite.tsx` imports
 * `@shopify/react-native-skia`, which throws without its native module, so importing it
 * here would make this whole file unloadable under `node --test` — the one property
 * `layout.ts` exists to keep. Kept equal by the assertion below rather than by memory.
 */
const SHIPPED_SKIN: SkinId = 'default';

/**
 * How many design px of ink a frame covers at `cell`, before perspective, in each axis.
 *
 * The unrotated ink, deliberately: for a rectangle `w × h` turned by `θ` the axis-aligned
 * box is `(w|cos θ| + h|sin θ|, w|sin θ| + h|cos θ|)`, and since `|cos θ| + |sin θ| ≥ 1`
 * that box is never smaller than `min(w, h)` in either axis. So a bar this measure clears
 * is also cleared by the rotated sprite — the conservative number, not a convenient one.
 */
function inkAt(type: NoteType, skin: SkinId, cellDesignPx: number): { width: number; height: number } {
  const frame: AtlasFrame = frameFor(skin, type);
  const scale = cellDesignPx / CELL_SIZE;
  return { width: frame.w * scale, height: frame.h * scale };
}

describe('notes a thumb can see — phase 4, milestone 3', () => {
  test('the skin these size assertions are about is the one gameplay draws', () => {
    // `SHIPPED_SKIN` cannot be imported (see above), so it is checked against the atlas's own
    // record of which skin a player has: exactly one skin is `unlocked`, and it is this one.
    // A phase-5 unlock that flips `primary` on makes this assertion fail loudly instead of
    // leaving the strict bar pointed at a skin nobody sees.
    const unlocked = SKIN_IDS.filter(skin => ATLAS_MAP.skins[skin].unlocked);
    assert.deepEqual(unlocked, [SHIPPED_SKIN]);
  });

  test('a tap’s ink is at least twice what phase 3 drew — measured against the atlas', () => {
    // The milestone's requirement, and its shape: both numbers are *drawings*, derived from
    // the atlas's own 186-of-256 ink and the two cell sizes, so this compares two pictures
    // rather than restating the constant it is meant to guard. It holds at exactly 2× by
    // construction today — its job is to catch the next change that is not a doubling, and
    // to fail with a number that says which way the note moved.
    const frame = frameFor(SHIPPED_SKIN, 'tap');
    const phase3 = inkAt('tap', SHIPPED_SKIN, PHASE3_NOTE_CELL_DESIGN_PX);
    const now = inkAt('tap', SHIPPED_SKIN, NOTE_CELL_DESIGN_PX);

    assert.ok(
      now.width >= 2 * phase3.width,
      `a tap is ${now.width.toFixed(3)} design px across; phase 3 drew ${phase3.width.toFixed(3)} ` +
        `(${frame.w}/${CELL_SIZE} of the cell), so the milestone's doubling is not in effect`,
    );
    assert.ok(now.height >= 2 * phase3.height);

    // The size that motivated the doubling, stated as the player sees it: 30 pt is a thumb's
    // width, 15 pt was not. The 0.370 scale is the measured one (docs/gameplay-tuning.md §3.1).
    approx(phase3.width, 40.6875, 1e-9);
    approx(now.width, 81.375, 1e-9);
    assert.ok(now.width * 0.37 >= 30, `a tap is only ${(now.width * 0.37).toFixed(1)} pt across at the measured scale`);
  });

  test('every note type’s ink is at least a third of the touch radius it is aimed within', () => {
    // The milestone's second requirement. The bar is the *touch radius* from `tuning.ts`,
    // imported rather than written as 80/170 so milestone 4 raising it to the ring radius
    // re-aims this test instead of quietly passing a stale one. Scale 1 — the target — is
    // where the note matters; at `NOTE_SCALE_AT_SPAWN`'s 0.4 every type would be a third
    // smaller and this would read as a failure of a deliberate choice.
    const scale = noteScaleAt(NOTE_SCALE_AT_TARGET);
    assert.equal(scale, 1);

    // The shipped skin in both axes: this is the assertion that is red before the doubling
    // and green after, which is what makes it news rather than a restatement. At 56 the
    // slide was 17.50 × 38.72 (a narrow column) and the hold 43.75 × 18.38 — both under
    // 26.67 — so a thumb aimed at the ink, not at the radius, was aiming at a sliver.
    for (const type of NOTE_TYPES) {
      const ink = inkAt(type, SHIPPED_SKIN, NOTE_CELL_DESIGN_PX * scale);
      const bar = hitRadiusPxFor(type) / 3;
      assert.ok(
        ink.width >= bar,
        `${SHIPPED_SKIN}/${type} is ${ink.width.toFixed(2)} px wide, under a third of the ` +
          `${hitRadiusPxFor(type)} px radius it must be aimed within (${bar.toFixed(2)})`,
      );
      assert.ok(
        ink.height >= bar,
        `${SHIPPED_SKIN}/${type} is ${ink.height.toFixed(2)} px tall, under a third of the ` +
          `${hitRadiusPxFor(type)} px radius it must be aimed within (${bar.toFixed(2)})`,
      );
    }

    // Every skin, on the ink's larger axis. `primary/hold` is 91.00 × 24.50 at this cell and
    // 24.50 is under 26.67, so a both-axes bar for *every* skin is impossible without
    // exceeding the milestone's "double the cell" — that is a recorded exclusion, not an
    // oversight, and milestone 4's ring radius is where it belongs. `primary` is not drawn
    // (it is `"unlocked": false`), which is why the shipped-skin bar above can be the strict
    // one and this can be the weaker one without the game shipping a sliver.
    for (const skin of SKIN_IDS) {
      for (const type of NOTE_TYPES) {
        const ink = inkAt(type, skin, NOTE_CELL_DESIGN_PX * scale);
        const bar = hitRadiusPxFor(type) / 3;
        assert.ok(
          Math.max(ink.width, ink.height) >= bar,
          `${skin}/${type} is ${ink.width.toFixed(2)} × ${ink.height.toFixed(2)} px, under a third ` +
            `of the ${hitRadiusPxFor(type)} px radius on its larger axis too (${bar.toFixed(2)})`,
        );
      }
    }
  });

  test('doubling the cell leaves a hold’s drawn body length unchanged', () => {
    // A hold's body is derived in *design* px and stored in *source* px, so a bigger cell
    // halves the stored length (`2321.06 → 1160.53` source px for the placeholder chart's
    // 1231 ms holds) and re-multiplying by the new scale draws the same picture. That is what
    // proves `holdBodyGeometry`'s division by `sourceScale` is the right derivation rather
    // than a coincidence that happened to hold at one cell size.
    const lane = LANES[0];
    const frame = frameFor(SHIPPED_SKIN, 'hold');
    const slice = frame.nineSlice;
    assert.ok(slice, 'a hold must carry nine-slice insets');

    const geometryAt = (cellDesignPx: number) =>
      holdBodyGeometry({
        durationMs: 1231,
        travelMs: TRAVEL_MS,
        laneLengthPx: laneLength(lane),
        sourceScale: cellDesignPx / CELL_SIZE,
        frameWidth: frame.w,
        anchorX: frame.anchorX,
        slice,
      });

    const phase3 = geometryAt(PHASE3_NOTE_CELL_DESIGN_PX);
    const now = geometryAt(NOTE_CELL_DESIGN_PX);
    const phase3Scale = PHASE3_NOTE_CELL_DESIGN_PX / CELL_SIZE;
    const nowScale = NOTE_CELL_DESIGN_PX / CELL_SIZE;

    // Half the source px, because the design-px body is what the duration fixes.
    approx(now.bodySourceLength, phase3.bodySourceLength / 2, 1e-6);

    // The invariant the player sees: from the tail's outer edge to the anchor — the head's
    // own right edge — is the same design-px length at both cells, and equal to the length
    // the duration asks for. `tail.destLeft` is negative source px, hence the sign.
    const bodyAt = (hold: typeof phase3, scale: number) => -hold.pieces.tail.destLeft * scale;
    approx(bodyAt(phase3, phase3Scale), bodyAt(now, nowScale), 1e-6);
    approx(bodyAt(now, nowScale), holdBodyLengthPx(1231, TRAVEL_MS, laneLength(lane)), 1e-6);

    // The caps, by contrast, *do* grow with the cell: their source widths are the art's own
    // pixels and are untouched by the cell, so their drawn width doubles with it. That is
    // inherent to a 9-slice in source px and is the recorded trade of this milestone — a
    // short hold's band narrows by exactly that growth, and `holdPieces` clamps rather than
    // inverting. Phase 5's chart authoring owns whether that is acceptable for short holds.
    for (const piece of ['tail', 'head'] as const) {
      assert.equal(now.pieces[piece].sourceWidth, phase3.pieces[piece].sourceWidth);
      approx(now.pieces[piece].destWidth * nowScale, 2 * phase3.pieces[piece].destWidth * phase3Scale, 1e-6);
    }

    // The band still shows the frame's own band as its source, never a neighbouring cell.
    assert.equal(now.pieces.band.sourceWidth, frame.w - slice.left - slice.right);
    assert.ok(now.pieces.band.destWidth > 0, 'the placeholder chart’s 1231 ms hold must still have a band');
  });
});

describe('rotation', () => {
  test('is asserted in radians, because Skia takes radians', () => {
    const lane = LANES[0];
    const degrees = spriteRotationDeg('tap', laneAngleDeg(lane));
    approx(spriteRotationRad('tap', laneAngleDeg(lane)), (degrees * Math.PI) / 180);

    // The conversion is the whole point. Passing the degree value straight to
    // `processTransform3d` would feed a number in the −180…180 range into `Math.sin`, which is
    // not a small error in orientation but a completely different one. The expected value is
    // *derived from the lane* rather than written out: since phase 4's milestone 1 the lane
    // angle is a function of canvas width (the reference lane is −155.671°, it was −137.2648°
    // on phase 3's narrower playfield), so any literal here would go stale the moment the
    // playfield's width changed — which is exactly what happened.
    approx(spriteRotationRad('tap', laneAngleDeg(lane)), (laneAngleDeg(lane) * Math.PI) / 180, 1e-4);
    assert.ok(
      Math.abs(spriteRotationRad('tap', laneAngleDeg(lane)) - degrees) > 100,
      'a degrees value must not be usable as a radians value by accident',
    );
  });

  test('gives a slide its quarter turn and a flick none', () => {
    for (const lane of LANES) {
      const angle = laneAngleDeg(lane);
      // A slide's chevrons are drawn pointing −y (screen up); rotating −y by θ = angle + 90°
      // yields exactly the lane's outward unit vector. That is the assertion below.
      approx(spriteRotationDeg('slide', angle), angle + 90);

      const rad = spriteRotationRad('slide', angle);
      const artDirection = { x: 0, y: -1 };
      const turned = {
        x: artDirection.x * Math.cos(rad) - artDirection.y * Math.sin(rad),
        y: artDirection.x * Math.sin(rad) + artDirection.y * Math.cos(rad),
      };
      const outward = laneUnitOutward(lane);
      approx(turned.x, outward.x, 1e-12);
      approx(turned.y, outward.y, 1e-12);

      // A flick's arrow is drawn pointing +x, so the lane angle alone turns it outward.
      approx(spriteRotationDeg('flick', angle), angle);
      const flickRad = spriteRotationRad('flick', angle);
      const arrow = { x: 1, y: 0 };
      approx(arrow.x * Math.cos(flickRad) - arrow.y * Math.sin(flickRad), outward.x, 1e-12);
      approx(arrow.x * Math.sin(flickRad) + arrow.y * Math.cos(flickRad), outward.y, 1e-12);
    }
  });

  test('mirrors an inward slide by 180° and leaves an outward one alone', () => {
    for (const lane of LANES) {
      const angle = laneAngleDeg(lane);
      approx(spriteRotationDeg('slide', angle, 'outward'), angle + 90);
      approx(spriteRotationDeg('slide', angle, 'inward'), angle + 270);
      // Inward is exactly the opposite direction, which is why a mirror is the right shape
      // of edit rather than a second offset table.
      approx(spriteRotationDeg('slide', angle, 'inward') - spriteRotationDeg('slide', angle, 'outward'), 180);
    }
  });

  test('leaves tap, hold and break on the lane axis', () => {
    for (const lane of LANES) {
      const angle = laneAngleDeg(lane);
      for (const type of ['tap', 'hold', 'break'] as const) {
        approx(spriteRotationDeg(type, angle), angle);
      }
    }
  });
});

describe('sprites stay on the canvas', () => {
  test('every frame’s source rect is inside the sheet', () => {
    assert.ok(SHEET_IS_GRID, `the ${ATLAS_SIZE.width}×${ATLAS_SIZE.height} sheet is not a ${CELL_SIZE} px grid`);
    for (const skin of SKIN_IDS) {
      for (const type of NOTE_TYPES) {
        const frame = frameFor(skin, type);
        assert.ok(frame.w > 0 && frame.h > 0, `${skin}/${type} has an empty frame`);
        assert.ok(frame.x >= 0 && frame.y >= 0, `${skin}/${type} starts off-sheet`);
        assert.ok(frame.x + frame.w <= ATLAS_SIZE.width, `${skin}/${type} runs past the sheet's width`);
        assert.ok(frame.y + frame.h <= ATLAS_SIZE.height, `${skin}/${type} runs past the sheet's height`);
        // The anchor lands on the lane, so it has to be inside the frame — the guarantee
        // `atlas.ts` validates at load and this test re-states against real numbers.
        assert.ok(frame.anchorX >= 0 && frame.anchorX <= frame.w, `${skin}/${type} anchor is outside its frame`);
        assert.ok(frame.anchorY >= 0 && frame.anchorY <= frame.h, `${skin}/${type} anchor is outside its frame`);
      }
    }
  });

  test('the destination rect is inside the canvas for every lane, frame and progress, at every width', () => {
    // Deliberately every frame of every type, not one representative: `primary/tap`'s 194 px
    // frame and `default/break`'s 208 px ink are the largest, and a slide's rotation is the one
    // that sticks out furthest, so the bound is only meaningful if it holds for all ten.
    //
    // # Three widths, because two would have hidden the bug
    //
    // Phase 4's milestone 2 put the playfield on a device-width canvas, and the overshoot past
    // the target is `(CULL_MAX_PROGRESS − 1) × laneLength` — a *fraction* of a lane that grows
    // with the width, against an inset that does not. At 1.2 the worst frame's left edge was
    // 0.15 px inside the canvas at 2027 and **6.09 px outside** at 2166, a real 19.5:9 canvas.
    // A sweep of {1600, 2027} would therefore have gone green while the phone the build ships
    // on clipped a note, so 2166 is here as the width that makes the failure visible.
    // `layout.ts#CULL_MAX_PROGRESS` records the table; this loop is its authority.
    let checked = 0;

    for (const width of SWEEP_CANVAS_WIDTHS) {
      const layout = gameplayLayout(width);

      // The notes that travel a lane. A break is *not* one of them — see below.
      for (const lane of layout.lanes) {
        for (const skin of SKIN_IDS) {
          for (const type of NOTE_TYPES) {
            if (type === 'break') continue;
            const frame = frameFor(skin, type);
            for (const slideDir of type === 'slide' ? (['outward', 'inward'] as const) : ([undefined] as const)) {
              const rotation = spriteRotationRad(type, laneAngleDeg(lane), slideDir);

              for (const progress of sweepProgresses()) {
                const bounds = spriteBoundsAt(lane, progress, frame, SOURCE_SCALE, rotation);
                assert.ok(
                  rectInsideCanvas(bounds, width),
                  `${width}px canvas: ${lane.id} ${skin}/${type}${slideDir ? `/${slideDir}` : ''} ` +
                    `at progress ${progress} is outside the canvas: ${JSON.stringify(bounds)}`,
                );
                checked += 1;
              }
            }
          }
        }
      }

      /*
       * A break, modelled the way `song.ts` and `NoteSprite.tsx` actually draw it.
       *
       * `song.ts` gives a break `target = layout.centre` and lane 0's geometry as an inert
       * placeholder, and `NoteSprite` draws it from `note.target` to `note.target` at rotation
       * 0. So it is **stationary at the centre**, not travelling each of four lanes — sweeping
       * it over the lanes, as this test used to, modelled a picture the renderer cannot
       * produce. At 1600 the error was invisible (a break's y does not move either way); at
       * 2027 the wrong model put its ink at x = −1.71 px, i.e. a red test caused by the test.
       *
       * Its *size* does still depend on progress (`noteScaleAt`), so the sweep covers every
       * progress rather than one placement: the largest ink is at the cull bound.
       */
      const breakLane: Lane = { id: 'upperLeft', from: layout.centre, to: layout.centre };
      for (const skin of SKIN_IDS) {
        const frame = frameFor(skin, 'break');
        for (const progress of sweepProgresses()) {
          const bounds = spriteBoundsAt(breakLane, progress, frame, SOURCE_SCALE, 0);
          assert.ok(
            rectInsideCanvas(bounds, width),
            `${width}px canvas: break ${skin} at progress ${progress} is outside the canvas: ` +
              JSON.stringify(bounds),
          );
          checked += 1;
        }
      }
    }

    // A guard against a loop that silently iterates nothing — this test's whole value is
    // the count of cases it covers.
    assert.ok(checked > 4000, `only ${checked} sprite placements were checked`);
  });

  test('the bounds are anchored on the frame’s anchor, not its centre', () => {
    // The hold's anchor is 162 of a 200 px frame — ignoring `anchorX`/`anchorY` would shift
    // every hold ~30 design px along its lane, which is the bug a centred-fraction
    // implementation would hide. Here the anchor point itself must be the lane point.
    const lane = LANES[0];
    const frame = frameFor('default', 'hold');
    assert.notEqual(frame.anchorX, frame.w / 2);

    const bounds = spriteBoundsAt(lane, 0.5, frame, SOURCE_SCALE, spriteRotationRad('hold', laneAngleDeg(lane)));
    const position = spritePositionAt(lane, 0.5);
    // The anchor is inside the bounding box at the anchor's own relative position: the box
    // is not centred on it, because the head is not in the middle of the frame.
    assert.ok(position.x > bounds.x && position.x < bounds.x + bounds.width);
    assert.ok(position.y > bounds.y && position.y < bounds.y + bounds.height);
  });
});

describe('the rings you can see are the targets you can hit — phase 4, milestone 4', () => {
  /**
   * The perpendicular distance from a point to the nearest edge of a rect.
   *
   * Local rather than imported: `geometry.test.ts` has its own copy, and a shared helper in
   * `geometry.ts` would be a test utility in a production module. Two short copies of three lines
   * is the cheaper trade.
   */
  function clearanceTo(rect: { x: number; y: number; width: number; height: number }, point: Point): number {
    return Math.min(
      point.x - rect.x,
      rect.x + rect.width - point.x,
      point.y - rect.y,
      rect.y + rect.height - point.y,
    );
  }

  test('targetRingRadius is hitRadiusPxFor, for every note type', () => {
    // The brief's "one radius per note type, used by both the renderer and the tests", asserted
    // from the *render* side. `geometry.test.ts` asserts the same equality from the geometry side;
    // this is the copy that would fail if `Playfield.tsx` grew its own radius, which is the drift
    // this milestone exists to remove.
    for (const type of NOTE_TYPES) {
      assert.equal(
        targetRingRadius(type),
        hitRadiusPxFor(type),
        `${type}: the ring the renderer draws must be the radius judgement tests`,
      );
    }
    assert.equal(targetRingRadius('tap'), 80);
    assert.equal(targetRingRadius('break'), 170);
  });

  test('every ring’s disc is on the playfield and on the canvas, at every width', () => {
    // The clearance assertion this milestone is named for. It is checked over the same three
    // widths as the sprite sweep, and it is the reason `geometry.ts` derives `targetInset`: the
    // inset is applied *along* a diagonal lane, so a target's axis-aligned clearance is
    // `min(|ux|,|uy|) × inset` — a factor that shrinks as the canvas widens (0.412 at 1600, 0.336
    // at 2027, 0.317 at 2166). A constant inset sized for 1600 would leave the 80 px disc 40 px
    // outside the playfield's top edge at 2027, which is precisely the bug the derivation prevents.
    //
    // The playfield is the stricter of the two rects at every width (its top edge is `y = 140`
    // against the canvas's 0, and it is inset horizontally by 3 %), so asserting against it
    // implies the canvas — but both are checked rather than reasoned about, because "the frame
    // contains the ring" and "the ring is on screen" are different promises to a player.
    for (const width of SWEEP_CANVAS_WIDTHS) {
      const layout = gameplayLayout(width);
      const canvas = { x: 0, y: 0, width: layout.canvasWidth, height: layout.canvasHeight };

      for (const lane of layout.lanes) {
        const centre = hitTargetCentre(lane);
        // Every type a *corner* target can be. `break` is excluded here because it is not drawn
        // at a lane's target — it is at the playfield centre, checked below.
        for (const type of NOTE_TYPES) {
          if (type === 'break') continue;
          const radius = targetRingRadius(type);
          assert.ok(
            clearanceTo(layout.playfield, centre) >= radius,
            `${width}px canvas: ${lane.id}’s ${type} ring (r = ${radius}) hangs ${(
              radius - clearanceTo(layout.playfield, centre)
            ).toFixed(2)} px off the playfield`,
          );
          assert.ok(
            clearanceTo(canvas, centre) >= radius,
            `${width}px canvas: ${lane.id}’s ${type} ring (r = ${radius}) hangs off the canvas`,
          );
        }
      }

      // The break rim, at the playfield centre. Far from every edge by construction — but the
      // assertion is what makes "by construction" checkable rather than assumed.
      const rim = targetRingRadius('break');
      assert.ok(
        clearanceTo(layout.playfield, layout.centre) >= rim,
        `${width}px canvas: the break rim (r = ${rim}) does not fit in the playfield`,
      );
      assert.ok(
        clearanceTo(canvas, layout.centre) >= rim,
        `${width}px canvas: the break rim (r = ${rim}) does not fit on the canvas`,
      );
    }
  });

  test('the rings do not overlap each other at any swept width', () => {
    // The other half of "the target you can see is the target you can hit": if two rings
    // overlapped, a touch in the overlap would be ambiguous between them. The combined radii are
    // 80 + 170 = 250 against a corner-to-centre of 630.29 px at 1600, so there is room — and after
    // milestone 3's cell doubling this is the first time that has needed to be shown rather than
    // assumed, because the rings grew 5.7×.
    for (const width of SWEEP_CANVAS_WIDTHS) {
      const layout = gameplayLayout(width);
      const rim = targetRingRadius('break');
      const corner = targetRingRadius('tap');

      for (const lane of layout.lanes) {
        const centre = hitTargetCentre(lane);
        const toCentre = Math.hypot(centre.x - layout.centre.x, centre.y - layout.centre.y);
        assert.ok(
          toCentre > rim + corner,
          `${width}px canvas: ${lane.id}’s ${corner} px ring is inside the ${rim} px break rim ` +
            `(${toCentre.toFixed(2)} px apart)`,
        );
      }

      // And pairwise between the four corner rings, which is what keeps a touch from being
      // claimable by the wrong lane. The nearest pair is the upper two, a midline apart.
      const centres = layout.lanes.map(hitTargetCentre);
      for (let i = 0; i < centres.length; i += 1) {
        for (let j = i + 1; j < centres.length; j += 1) {
          const a = centres[i];
          const b = centres[j];
          assert.ok(a && b);
          const apart = Math.hypot(a.x - b.x, a.y - b.y);
          assert.ok(
            apart > 2 * corner,
            `${width}px canvas: two ${corner} px corner rings are only ${apart.toFixed(2)} px apart`,
          );
        }
      }
    }
  });
});

describe('holds stretch with their duration', () => {
  test('the drawn body length is monotone in the duration', () => {
    // The milestone's requirement. It is a theorem here rather than a hope: the body is the
    // distance the head travels during `durationMs`, so it is linear in the duration with a
    // positive slope for any positive lane and travel.
    for (const lane of LANES) {
      let previous = Number.NEGATIVE_INFINITY;
      for (const durationMs of [1, 60, 120, 250, 500, 1231, 2000, 4000]) {
        const length = holdBodyLengthPx(durationMs, TRAVEL_MS, laneLength(lane));
        assert.ok(length > previous, `${lane.id}: a ${durationMs} ms hold must be longer than the one before it`);
        previous = length;
        assert.ok(length > 0);
      }
    }
  });

  test('a hold twice as long is twice as long', () => {
    const lane = LANES[0];
    approx(
      holdBodyLengthPx(1000, TRAVEL_MS, laneLength(lane)),
      2 * holdBodyLengthPx(500, TRAVEL_MS, laneLength(lane)),
    );
  });

  test('a long hold is visibly longer than a short one on a real lane', () => {
    // The placeholder chart's holds are all 1231 ms; a plausible short hold is 250. At the
    // default travel on an upper lane that has to be a difference a player sees, not a
    // rounding artefact.
    const lane = LANES[0];
    const long = holdBodyLengthPx(1231, TRAVEL_MS, laneLength(lane));
    const short = holdBodyLengthPx(250, TRAVEL_MS, laneLength(lane));
    assert.ok(long - short > 100, `1231 ms and 250 ms holds differ by only ${(long - short).toFixed(1)} px`);
  });

  test('the 9-slice keeps both caps at source size and stretches only the band', () => {
    const lane = LANES[0];
    const frame = frameFor('default', 'hold');
    const slice = frame.nineSlice;
    assert.ok(slice, 'a hold must carry nine-slice insets');

    const common = {
      travelMs: TRAVEL_MS,
      laneLengthPx: laneLength(lane),
      sourceScale: SOURCE_SCALE,
      frameWidth: frame.w,
      anchorX: frame.anchorX,
      slice,
    };

    const short = holdBodyGeometry({ ...common, durationMs: 100 });
    const long = holdBodyGeometry({ ...common, durationMs: 1231 });

    // A cap drawn at anything but 1:1 would squash the star that says which end is the head —
    // the whole reason `atlas.ts` refuses a hold without insets.
    for (const hold of [short, long]) {
      approx(holdPieceScale(hold.pieces.tail), 1);
      approx(holdPieceScale(hold.pieces.head), 1);
    }

    // The band is where the duration becomes length, and only there.
    assert.ok(long.pieces.band.destWidth > short.pieces.band.destWidth);
    assert.ok(holdPieceScale(long.pieces.band) > 1, 'a long hold’s band must be stretched');
    // The band always shows the frame's own band as its source — never the neighbouring cells.
    assert.equal(short.pieces.band.sourceWidth, frame.w - slice.left - slice.right);
    assert.equal(long.pieces.band.sourceWidth, frame.w - slice.left - slice.right);
  });

  test('the pieces are contiguous and reproduce the art at the hold’s natural length', () => {
    const lane = LANES[0];
    const frame = frameFor('default', 'hold');
    const slice = frame.nineSlice;
    assert.ok(slice);

    const common = {
      travelMs: TRAVEL_MS,
      laneLengthPx: laneLength(lane),
      sourceScale: SOURCE_SCALE,
      frameWidth: frame.w,
      anchorX: frame.anchorX,
      slice,
    };
    const hold = holdBodyGeometry({ ...common, durationMs: 1231 });
    const { tail, band, head } = hold.pieces;

    // No gaps and no overlaps: a gap shows the background through the middle of a hold, and an
    // overlap double-draws a translucent edge into a seam.
    approx(tail.destLeft + tail.destWidth, band.destLeft);
    approx(band.destLeft + band.destWidth, head.destLeft);

    // The head cap's outer edge is the frame's own right edge, relative to the anchor — it does
    // not move with the duration, which is what keeps the head where the art put it.
    approx(head.destLeft + head.destWidth, frame.w - frame.anchorX);
    approx(head.sourceLeftInFrame, frame.w - slice.right);

    // The tail's outer edge is exactly the body's length behind the anchor.
    approx(tail.destLeft, -hold.bodySourceLength);

    // The invariant that proves the split is right: a body exactly as long as the art's own
    // reach (`anchorX`) draws identically to the undivided frame, because the band's destination
    // then equals its source and every piece is 1:1.
    const natural = holdPieces({
      frameWidth: frame.w,
      anchorX: frame.anchorX,
      slice,
      bodySourceLength: frame.anchorX,
    });
    approx(natural.band.destWidth, natural.band.sourceWidth);
    approx(holdPieceScale(natural.band), 1);
    approx(natural.tail.destLeft, -frame.anchorX);
    approx(natural.head.destLeft + natural.head.destWidth, frame.w - frame.anchorX);
  });
});

describe('reachability', () => {
  test('layout.ts imports no React Native and no renderer', () => {
    const source = readFileSync(fileURLToPath(new URL('./layout.ts', import.meta.url)), 'utf8');
    const imports = Array.from(source.matchAll(/^import\s.+?from\s+'([^']+)';$/gms)).map(match => match[1]);

    assert.ok(imports.length > 0, 'the import scan found nothing — the pattern is wrong, not the file');
    for (const specifier of imports) {
      assert.ok(
        !/react-native|@shopify\/react-native-skia|expo-/.test(specifier),
        `layout.ts imports ${specifier}; it must stay importable by node --test`,
      );
      assert.ok(
        !/assets\/registry/.test(specifier),
        'layout.ts must not reach the asset registry — it require()s .png/.m4a and is not Node-importable',
      );
    }
  });
});
