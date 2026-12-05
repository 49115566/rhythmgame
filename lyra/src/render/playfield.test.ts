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
 * Four more are cheap and catch real bugs, so they are here too: the rotation each type's
 * art needs is asserted against the atlas's own drawn directions (a marker turned ninety
 * degrees off its chord is invisible as a number and obvious as art), every frame's source
 * rect is inside the sheet, the alpha ramp's shape, and the reachability guard that
 * `layout.ts` imports no React Native — the pattern `clock.test.ts` established, because the
 * whole reason this module exists is that it can be imported by `node --test`.
 *
 * Since phase 4 milestone 2 it also holds the **lane-change arc's** geometry: the bow, the
 * polyline, the fill's fraction and the marker's angle, each asserted as the arithmetic a
 * Node test can read rather than as a picture (phase 4's D1).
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
import { NOTE_TYPES, SKIN_IDS, SONG_IDS, type AtlasFrame, type NoteType, type SkinId } from '@/assets/types';
import {
  LANES,
  PLAYFIELD_CENTRE,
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
import { HOLD_MIN_SUSTAIN_MS, hitRadiusPxFor } from '@/game/tuning';
import { LANE_SIDES } from '@/game/lanes';
import {
  ALPHA_RAMP_PROGRESS,
  ARC_BOW_FRACTION,
  ARC_FILL_SEGMENTS,
  BRACKET_SEGMENTS,
  CULL_MAX_PROGRESS,
  CULL_MIN_PROGRESS,
  DIAMOND_TICK_PX,
  GHOST_TARGET_OPACITY,
  IN_FLUX_RAY_OPACITY,
  LANE_RAY_END_FRACTION,
  LANE_RAY_OPACITY,
  NOTE_CELL_DESIGN_PX,
  NOTE_SCALE_AT_SPAWN,
  NOTE_SCALE_AT_TARGET,
  PLAYFIELD_CORNER_RADIUS_PX,
  PLAYFIELD_STROKE_PX,
  RAIL_BAND_OPACITY,
  RAIL_CORE_PX,
  RAIL_GLOW_MULTIPLE,
  RAIL_HALO_MULTIPLE,
  TARGET_BRACKET_OPACITY,
  TARGET_RING_OPACITY,
  alphaAt,
  arcBounds,
  arcControlPoint,
  arcFillProgress,
  arcPath,
  arcProgressPath,
  bracketArc,
  diamondVertexTicks,
  holdBodyGeometry,
  holdBodyLengthPx,
  holdDrawProgress,
  holdRemainingSourcePx,
  holdShrink,
  holdPieceScale,
  holdPieces,
  isHoldVisible,
  isNoteVisible,
  laneArcSpanAt,
  laneChangeRotationDeg,
  noteScaleAt,
  quadraticPointAt,
  railBandWidths,
  railSpan,
  rectInsideCanvas,
  songTimeToProgress,
  spriteBoundsAt,
  spritePositionAt,
  spriteRotationDeg,
  spriteRotationOffsetDeg,
  spriteRotationRad,
} from '@/render/layout';
import { SONG_PALETTE } from '@/render/songPalette';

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

describe('a hold stays drawn for its whole length', () => {
  /*
   * The reported bug, stated as arithmetic.
   *
   * `CULL_MAX_PROGRESS` (1.14) is a *travel* bound — how far past its ring a **missed** note may go
   * before its ink reaches the canvas edge. It says nothing about how long a note is supposed to
   * stay on screen, and for a hold it is much too short: the shipped holds are 1379–1715 ms against
   * a 1454.5 ms travel, so a hold's tail is due at progress 1.95–2.18. Culling on the travel bound
   * hid the entire sprite `(1.14 − 1) × travelMs ≈ 204 ms` after the head landed — with the fill at
   * about a quarter — which is exactly "the grey section is only at the first quarter when I
   * release".
   */
  const HEAD_MS = 5000;
  const HOLD_MS = 1500;

  test('is drawn at every instant from spawn to tail, unlike a note culled by travel', () => {
    const endMs = HEAD_MS + HOLD_MS;

    for (let step = 0; step <= 100; step += 1) {
      const songTimeMs = HEAD_MS - TRAVEL_MS + ((HOLD_MS + TRAVEL_MS) * step) / 100;
      assert.ok(
        isHoldVisible(HEAD_MS, endMs, songTimeMs, TRAVEL_MS),
        `a ${HOLD_MS} ms hold is culled at ${Math.round(songTimeMs - HEAD_MS)} ms from its head, ` +
          'while the player is still holding it',
      );
    }

    // The two instants the old rule got wrong, named: the fill's midpoint and its last frame.
    assert.ok(isHoldVisible(HEAD_MS, endMs, HEAD_MS + HOLD_MS / 2, TRAVEL_MS), 'culled at half the hold');
    assert.ok(isHoldVisible(HEAD_MS, endMs, endMs, TRAVEL_MS), 'culled on the tail itself');

    // And the same instant under the travel bound, which is what the renderer used to ask: the
    // divergence is the bug, so pinning it here means a regression cannot be blamed on the window.
    assert.ok(
      songTimeToProgress(HEAD_MS, HEAD_MS + HOLD_MS / 2, TRAVEL_MS) > CULL_MAX_PROGRESS,
      'the fixture must be long enough for the travel bound to cull it; otherwise this proves nothing',
    );
  });

  test('is culled one instant past its tail, and before its own spawn', () => {
    const endMs = HEAD_MS + HOLD_MS;
    assert.ok(!isHoldVisible(HEAD_MS, endMs, endMs + 1, TRAVEL_MS));
    assert.ok(!isHoldVisible(HEAD_MS, endMs, HEAD_MS - TRAVEL_MS - 1, TRAVEL_MS));
    // A `NaN` song time — the clock before its first anchor — draws nothing.
    assert.ok(!isHoldVisible(HEAD_MS, endMs, Number.NaN, TRAVEL_MS));
  });

  test('a zero-duration hold degrades to visible-until-its-head rather than forever', () => {
    // A hold with no `endTimeMs` reaches the sprite as `endMs === headMs`; it must not be drawn
    // forever, so the window has to close at the head when the note names no tail.
    assert.ok(isHoldVisible(HEAD_MS, HEAD_MS, HEAD_MS, TRAVEL_MS));
    assert.ok(!isHoldVisible(HEAD_MS, HEAD_MS, HEAD_MS + 1, TRAVEL_MS));
  });

  test('the head is pinned on its target for the whole hold, not slid past the ring', () => {
    // `songTimeToProgress` is unclamped on purpose — a missed tap keeps travelling. A hold is the
    // exception: its head lands and stays, so its body hangs back along the lane and the fill sweeps
    // toward the tail. Without this the head would sail past the ring while the tail was still
    // arriving.
    const endMs = HEAD_MS + HOLD_MS;

    for (let step = 0; step <= 100; step += 1) {
      const songTimeMs = HEAD_MS + (HOLD_MS * step) / 100;
      assert.equal(holdDrawProgress(HEAD_MS, songTimeMs, TRAVEL_MS), 1, `head moved at step ${step}`);
    }
    // After the tail it is still pinned: the sprite is culled by `isHoldVisible`, not moved.
    assert.equal(holdDrawProgress(HEAD_MS, endMs + TRAVEL_MS, TRAVEL_MS), 1);

    // The approach is untouched, so the fade-in and the perspective ramp are the ordinary ones.
    approx(holdDrawProgress(HEAD_MS, HEAD_MS - TRAVEL_MS, TRAVEL_MS), 0);
    approx(holdDrawProgress(HEAD_MS, HEAD_MS - TRAVEL_MS / 2, TRAVEL_MS), 0.5);
    // And it agrees with the unclamped formula wherever the clamp does not bite.
    for (let step = 0; step <= 20; step += 1) {
      const songTimeMs = HEAD_MS - TRAVEL_MS + (TRAVEL_MS * step) / 20;
      approx(holdDrawProgress(HEAD_MS, songTimeMs, TRAVEL_MS), songTimeToProgress(HEAD_MS, songTimeMs, TRAVEL_MS));
    }
  });

  test('a non-hold keeps the travel bound, so a missed tap still overshoots visibly', () => {
    // The hold's window is not a replacement for the cull: everything that travels still uses it,
    // and `CULL_MAX_PROGRESS` must stay past the target so a missed note is seen to miss.
    assert.ok(CULL_MAX_PROGRESS > 1);
    assert.ok(isNoteVisible(1.05));
    assert.ok(!isNoteVisible(CULL_MAX_PROGRESS + 0.01));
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
    // halves the stored length (`2321.06 → 1160.53` source px for the 1231 ms hold used here)
    // and re-multiplying by the new scale draws the same picture. That is what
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
    // inverting. The chart authoring owns whether that is acceptable for short holds: the
    // shortest hold the shipped charts carry is 200 ms, which is where the clamp does the work.
    for (const piece of ['tail', 'head'] as const) {
      assert.equal(now.pieces[piece].sourceWidth, phase3.pieces[piece].sourceWidth);
      approx(now.pieces[piece].destWidth * nowScale, 2 * phase3.pieces[piece].destWidth * phase3Scale, 1e-6);
    }

    // The band still shows the frame's own band as its source, never a neighbouring cell.
    assert.equal(now.pieces.band.sourceWidth, frame.w - slice.left - slice.right);
    assert.ok(now.pieces.band.destWidth > 0, 'a 1231 ms hold must still have a band');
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

  test('gives no type an offset: the table is empty and the lane angle is the whole rotation', () => {
    /*
     * Phase 4's D2, asserted as the table it left behind. Until phase 4 milestone 2,
     * `spriteRotationOffsetDeg('laneChange')` was 90 because the emitted art was the old slide's
     * chevron chain marching `−y`, so it needed a quarter turn to point along its lane. The marker
     * is now drawn with its direction along `+x` and its orientation is the **chord's** angle (see
     * the arc block below), so the quarter turn goes and every row is zero.
     *
     * All five types by name, because the whole value of this assertion is that a redraw needing an
     * offset fails a test that says which type — a `spriteRotationDeg(type, a) === a` alone would
     * pass while the table grew a row nothing used.
     */
    for (const type of NOTE_TYPES) {
      assert.equal(spriteRotationOffsetDeg(type), 0, `${type} must take no art offset`);
      const angle = laneAngleDeg(LANES[0]);
      // Which also means the composition is the identity on the lane angle, for every type.
      approx(spriteRotationDeg(type, angle), angle);
    }

    for (const lane of LANES) {
      const angle = laneAngleDeg(lane);
      const outward = laneUnitOutward(lane);
      for (const type of NOTE_TYPES) {
        /*
         * The property that holds for a sprite *on a lane*: the art's own `+x`, rotated by
         * `spriteRotationDeg(type, laneAngle)`, lands on the lane's outward unit vector. This
         * replaces the old "rotating `−y` by θ gives the lane's outward vector" derivation, which
         * was a fact about the old third-column art and is false for a marker drawn at `+x`.
         *
         * A **flick** is the deliberate exception and is asserted separately below: its art points
         * `−x` and asks for the inward swipe.
         */
        if (type === 'flick') continue;
        const rad = spriteRotationRad(type, angle);
        approx(Math.cos(rad), outward.x, 1e-12);
        approx(Math.sin(rad), outward.y, 1e-12);
      }

      /*
       * A flick's arrow is drawn pointing `−x`, which already *is* the direction the player has to
       * swipe (inward, back along the lane toward the centre), so the lane angle alone turns it
       * onto the lane and it takes no extra offset. Asserted against the lane's negated unit
       * vector rather than against a literal, so the art and
       * `game/judgement.ts#acceptanceAxis` cannot drift apart: the arrow must ask for exactly the
       * gesture the rule accepts.
       */
      approx(spriteRotationDeg('flick', angle), angle);
      const flickRad = spriteRotationRad('flick', angle);
      const arrow = { x: -1, y: 0 };
      approx(arrow.x * Math.cos(flickRad) - arrow.y * Math.sin(flickRad), -outward.x, 1e-12);
      approx(arrow.x * Math.sin(flickRad) + arrow.y * Math.cos(flickRad), -outward.y, 1e-12);

      // And it is *not* the lane's outward direction — the whole point of the flip. A flick
      // whose offset grew a half turn on top of the flipped art would cancel silently, so the
      // difference from `tap` (which sits on the lane axis) is asserted to be zero.
      approx(spriteRotationDeg('flick', angle) - spriteRotationDeg('tap', angle), 0);
    }
  });

  test('a laneChange marker is turned by its chord, and swapping the endpoints turns it by 180°', () => {
    /*
     * A lane change no longer travels a lane, so `spriteRotationDeg` is not what places it: its
     * rotation is `laneChangeRotationDeg(from, to)`, the chord's angle, and its art is drawn along
     * `+x` (D2). First the composition itself on the reference layout — the marker's angle for any
     * same-side ordered pair *is* the chord's angle, and differs from the start lane's angle by
     * everything that makes an arc an arc.
     */
    const layout = gameplayLayout(1600);

    for (const from of layout.lanes) {
      for (const to of layout.lanes) {
        if (from.id === to.id) continue;
        if (LANE_SIDES[from.id] !== LANE_SIDES[to.id]) continue;

        const degrees = laneChangeRotationDeg(hitTargetCentre(from), hitTargetCentre(to));
        const rad = (degrees * Math.PI) / 180;
        const dx = to.to.x - from.to.x;
        const dy = to.to.y - from.to.y;
        const chord = Math.hypot(dx, dy);

        // The art's own `+x`, rotated by the marker's rotation, lands on the chord's unit vector.
        // This is the assertion that replaces `+90` and the `−y` derivation: it names the art
        // convention (`+x`), the geometry (the chord) and the composition, so any one of the three
        // drifting fails with the pair in the message.
        approx(Math.cos(rad), dx / chord, 1e-12);
        approx(Math.sin(rad), dy / chord, 1e-12);

        /*
         * D2's antisymmetry: swapping the endpoints turns the marker by 180°, which is the whole
         * of "the arc has a direction" now that v3 has no `slideDir` to mirror.
         *
         * Note what is **not** asserted: `delta === 180`. `atan2` lands either side of its branch
         * cut, so the measured raw difference is −180 for some pairs (upperLeft→lowerLeft) and
         * +180 for others (left→upperLeft). Asserting the signed value would be red on half the
         * layout, and the failure would be about `Math.atan2`, not about the arc.
         */
        const reversed = laneChangeRotationDeg(hitTargetCentre(to), hitTargetCentre(from));
        approx(Math.abs(Math.abs(reversed - degrees) - 180), 0, 1e-9);
      }
    }

    // Degenerate chord — a lane change refolded onto its own start lane, which no validated chart
    // produces. 0 rather than `NaN`, for the same reason `spriteRotationOffsetDeg` is exhaustive.
    assert.equal(laneChangeRotationDeg(layout.centre, layout.centre), 0);
  });

  test('no longer mirrors an inward laneChange: the arc between its two endpoints is phase 4’s', () => {
    /*
     * Named, not deleted.
     *
     * `mirrors an inward slide by 180° and leaves an outward one alone` lived here. It called
     * `spriteRotationDeg('slide', angle, 'outward'|'inward')` and asserted the inward case was the
     * outward case plus a half turn — v2's `slideDir` mirror. Schema v3 has no `slideDir`: a
     * `laneChange` is an arc from `lane` to `toLane`, and the angle (and curvature) that describes
     * it comes from those two endpoints. Phase 4 draws the Bezier; `spriteRotationDeg` is back to
     * two arguments (`type`, `laneAngleDeg`) and has no direction to mirror. Restating this test
     * would assert a field the format no longer has.
     */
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

describe('the lane-change arc — phase 4, milestone 2', () => {
  /**
   * Every **same-side ordered** lane pair, as `[from, to]` — the pairs a validated chart can author.
   *
   * Same-side because §4.1 forbids an arc that crosses the centre, and *ordered* because the arc
   * has a direction: `upperLeft → lowerLeft` and `lowerLeft → upperLeft` are two different arcs, a
   * fact D2's antisymmetry turns into an assertion. The side comes from `LANE_SIDES` — §3.1's table,
   * which `lanes.ts` asserts against the reference layout's anchors — rather than from comparing
   * `anchor.x` to the centre, for the reason that module's own doc gives: the side is a property of
   * the id, not of a pixel that moves with the canvas width.
   *
   * Three pairs of lanes per side of three, ordered both ways: 3 × 2 × 2 = 12.
   */
  function sameSidePairs(layout: GameplayLayout): [Lane, Lane][] {
    const pairs: [Lane, Lane][] = [];
    for (const from of layout.lanes) {
      for (const to of layout.lanes) {
        if (from.id === to.id) continue;
        if (LANE_SIDES[from.id] !== LANE_SIDES[to.id]) continue;
        pairs.push([from, to]);
      }
    }
    return pairs;
  }

  /** The perpendicular distance from a point to the nearest edge of a rect — negative outside. */
  function clearanceTo(rect: { x: number; y: number; width: number; height: number }, point: Point): number {
    return Math.min(
      point.x - rect.x,
      rect.x + rect.width - point.x,
      point.y - rect.y,
      rect.y + rect.height - point.y,
    );
  }

  /** The points a polyline path string names, in order — what the drawing actually consumes. */
  function pointsOf(path: string): Point[] {
    const tokens = path.split(' ');
    const points: Point[] = [];
    for (let index = 0; index < tokens.length; index += 1) {
      const command = tokens[index];
      if (command === 'M' || command === 'L') {
        const x = Number(tokens[index + 1]);
        const y = Number(tokens[index + 2]);
        points.push({ x, y });
        index += 2;
      }
    }
    return points;
  }

  const ARC_WIDTHS = [1600, 2027, 2166, 2600] as const;

  test('the bow is a quarter of the chord and always points at the playfield centre', () => {
    /*
     * §12's one fixed rule, over **every** same-side ordered pair at the three widths the sprite
     * sweep covers: the control point is the chord's midpoint displaced by
     * `ARC_BOW_FRACTION × |chord|`, and the displacement has a positive dot with
     * `toward − midpoint` — it points *at* the centre, not away from it.
     *
     * The sign is the part worth asserting per pair rather than once: the perpendicular that
     * "toward the centre" means differs for every pair, which is exactly why
     * `arcControlPoint` resolves it by dot product instead of a per-lane table. Measured, the
     * worst conditioning over these pairs is `|cos| = 0.902`, so none of them is near a sign flip.
     */
    for (const width of SWEEP_CANVAS_WIDTHS) {
      const layout = gameplayLayout(width);

      for (const [from, to] of sameSidePairs(layout)) {
        const a = hitTargetCentre(from);
        const b = hitTargetCentre(to);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const chord = Math.hypot(b.x - a.x, b.y - a.y);

        const control = arcControlPoint(a, b, layout.centre);

        // The bow's length is the rule, exactly — ≤ 1.8e-13 measured on the twelve pairs.
        approx(Math.hypot(control.x - mid.x, control.y - mid.y), ARC_BOW_FRACTION * chord, 1e-9);

        // And its direction is the centre's side of the chord.
        const towardX = layout.centre.x - mid.x;
        const towardY = layout.centre.y - mid.y;
        assert.ok(
          (control.x - mid.x) * towardX + (control.y - mid.y) * towardY > 0,
          `${width}px canvas: ${from.id}→${to.id}'s bow points away from the playfield centre`,
        );

        // It is perpendicular to the chord — that is what "bowed" means rather than "offset".
        approx((control.x - mid.x) * (b.x - a.x) + (control.y - mid.y) * (b.y - a.y), 0, 1e-9);
      }
    }

    // The rule as a constant, and the bow's dependence on the pair's own length rather than on a
    // fixed pixel offset: a short chord and a long one bow by different amounts, in proportion.
    const layout = gameplayLayout(1600);
    const [first] = sameSidePairs(layout);
    assert.ok(first, 'the reference layout must have same-side pairs to measure');
    const [from, to] = first;
    const a = hitTargetCentre(from);
    const b = hitTargetCentre(to);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const control = arcControlPoint(a, b, layout.centre);
    approx(
      Math.hypot(control.x - mid.x, control.y - mid.y),
      ARC_BOW_FRACTION * Math.hypot(b.x - a.x, b.y - a.y),
      1e-9,
    );
    assert.equal(ARC_BOW_FRACTION, 0.25);

    // Degenerate chords: the midpoint, for a zero-length chord and for a `toward` at the midpoint.
    assert.deepEqual(arcControlPoint(layout.centre, layout.centre, layout.centre), layout.centre);
    // `toward === midpoint` has a zero dot, which takes the deterministic `+perp` branch: a point
    // one bow-length from the midpoint rather than the midpoint itself.
    const midpointControl = arcControlPoint(a, b, mid);
    approx(Math.hypot(midpointControl.x - mid.x, midpointControl.y - mid.y), ARC_BOW_FRACTION * Math.hypot(b.x - a.x, b.y - a.y), 1e-9);
  });

  test('the curve starts exactly on one target and ends exactly on the other', () => {
    /*
     * Strict equality, not a tolerance. The quadratic is written in Bernstein form for exactly this
     * property: `t = 0` is `p0` to the last bit and `t = 1` is `p1`, so "the arc starts at the start
     * target" is a fact rather than a segment's worth of flattening. The path string is parsed too,
     * because the string is what the renderer strokes — a correct `quadraticPointAt` printing its
     * coordinates through a lossy formatter would still be a wrong drawing.
     */
    const layout = gameplayLayout(1600);

    for (const [from, to] of sameSidePairs(layout)) {
      const a = hitTargetCentre(from);
      const b = hitTargetCentre(to);
      const control = arcControlPoint(a, b, layout.centre);

      assert.deepEqual(quadraticPointAt(a, control, b, 0), a);
      assert.deepEqual(quadraticPointAt(a, control, b, 1), b);

      // The midpoint of a quadratic is pulled toward the control point, which is what makes the bow
      // visible: it is *not* the chord's midpoint when the bow is non-zero.
      const half = quadraticPointAt(a, control, b, 0.5);
      const chordMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      assert.ok(
        Math.hypot(half.x - chordMid.x, half.y - chordMid.y) > 0,
        `${from.id}→${to.id}: the curve's midpoint must be bowed off the chord`,
      );

      const points = pointsOf(arcPath(a, control, b, BRACKET_SEGMENTS));
      const first = points[0];
      const last = points[points.length - 1];
      assert.ok(first && last);
      assert.deepEqual(first, a);
      assert.deepEqual(last, b);
    }
  });

  test('the progress path is the start point at 0, the full arc at 1, and grows in between', () => {
    /*
     * The fill's three properties, and the third is the one a re-parameterisation would break
     * silently: if the samples were spread evenly over `[0, fraction]`, each one would shift as the
     * fraction grew and the fill would crawl instead of advancing. `arcProgressPath` shares
     * `arcPath`'s grid, so the points only ever *append* — and at fraction 1 the two strings are
     * equal character for character, which `assert.equal` can state and a tolerance cannot.
     */
    const layout = gameplayLayout(1600);
    const [pair] = sameSidePairs(layout);
    assert.ok(pair);
    const [from, to] = pair;
    const a = hitTargetCentre(from);
    const b = hitTargetCentre(to);
    const control = arcControlPoint(a, b, layout.centre);

    const full = arcPath(a, control, b, BRACKET_SEGMENTS);
    const atOne = arcProgressPath(a, control, b, 1, BRACKET_SEGMENTS);
    assert.equal(atOne, full, 'fraction 1 must be the full arc byte for byte');

    const atZero = arcProgressPath(a, control, b, 0, BRACKET_SEGMENTS);
    assert.deepEqual(pointsOf(atZero), [a], 'fraction 0 is the start point and nothing else');

    // Clamped: below 0 is the start, above 1 is the whole arc.
    assert.equal(arcProgressPath(a, control, b, -0.5, BRACKET_SEGMENTS), atZero);
    assert.equal(arcProgressPath(a, control, b, 1.5, BRACKET_SEGMENTS), full);

    // Monotone in the point count, and the prefix property: each fraction's points are the leading
    // points of the full grid, never a different set.
    const fullPoints = pointsOf(full);
    let previous = 0;
    for (let step = 0; step <= 20; step += 1) {
      const fraction = step / 20;
      const points = pointsOf(arcProgressPath(a, control, b, fraction, BRACKET_SEGMENTS));
      assert.ok(
        points.length >= previous,
        `the fill shrank from ${previous} to ${points.length} points at fraction ${fraction}`,
      );
      previous = points.length;
      for (const [index, point] of points.entries()) {
        const expected = fullPoints[index];
        assert.ok(expected, `fraction ${fraction} has more points than the full arc`);
        // The last point of a fractional path is the exact point at that fraction, which is on the
        // grid only when the fraction lands on one; every other point must be a grid point.
        if (index < points.length - 1) {
          approx(point.x, expected.x, 1e-9);
          approx(point.y, expected.y, 1e-9);
        }
      }
    }
    assert.equal(previous, fullPoints.length);

    // A degenerate segment count is clamped up to one rather than producing an empty path.
    const oneSegment = arcProgressPath(a, control, b, 1, 0);
    assert.deepEqual(pointsOf(oneSegment), [a, b]);
  });

  test('the fill is sampled at a fixed count, and its points lie on the full arc’s own grid', () => {
    /*
     * `ARC_FILL_SEGMENTS` is the phase's only new number, and both halves of it are asserted here
     * because both are the reason it is a constant:
     *
     * 1. **It is a constant**, not a function of the chord's length or of the canvas width. The fill
     *    is rebuilt on the UI runtime every frame while an arc is on screen, so a segment count that
     *    followed the geometry would make the per-frame cost a property of the chart.
     * 2. **The full arc and the fill are drawn with it**, so they share one sampling grid: at
     *    fraction 1 the two strings are byte-equal, and every interior point of a fractional fill is
     *    one of the full path's points. That is what stops the fill from appearing to wander off the
     *    line it is filling.
     */
    assert.equal(ARC_FILL_SEGMENTS, 24, 'the fill’s segment count is a fixed 24');

    for (const width of ARC_WIDTHS) {
      const layout = gameplayLayout(width);

      for (const [from, to] of sameSidePairs(layout)) {
        const a = hitTargetCentre(from);
        const b = hitTargetCentre(to);
        const control = arcControlPoint(a, b, layout.centre);
        const label = `${width}px canvas: the arc ${from.id}→${to.id}`;

        // The full arc, at the count the fill is drawn at, *is* the fraction-1 fill — byte for byte,
        // which is a statement `assert.equal` can make and a tolerance cannot.
        const full = arcPath(a, control, b, ARC_FILL_SEGMENTS);
        assert.equal(arcProgressPath(a, control, b, 1, ARC_FILL_SEGMENTS), full, `${label}: full ≠ fill@1`);

        // And the same statement one step removed: `arcPath` at the default `BRACKET_SEGMENTS` is a
        // *different* string, so the equality above is about the count rather than about `arcPath`
        // ignoring its argument.
        assert.notEqual(full, arcPath(a, control, b, BRACKET_SEGMENTS), `${label}: 24 segments must differ from 16`);

        // `24 + 1` grid points, no more: the cost is the count, not the chord.
        const fullPoints = pointsOf(full);
        assert.equal(fullPoints.length, ARC_FILL_SEGMENTS + 1, `${label}: ${fullPoints.length} points for 24 segments`);

        // Every point of a fractional fill is on that same 24-grid, in order, with the point count
        // monotone in the fraction — the prefix property, at this count.
        let previous = 0;
        for (let step = 0; step <= 12; step += 1) {
          const fraction = step / 12;
          const points = pointsOf(arcProgressPath(a, control, b, fraction, ARC_FILL_SEGMENTS));
          assert.ok(
            points.length >= previous,
            `${label}: the fill shrank from ${previous} to ${points.length} points at fraction ${fraction}`,
          );
          previous = points.length;

          for (const [index, point] of points.entries()) {
            const expected = fullPoints[index];
            assert.ok(expected, `${label}: fraction ${fraction} has more points than the full arc`);
            // The last point may be the exact point at a fraction between grid steps; every other
            // one is a grid point of the full path.
            if (index < points.length - 1) {
              approx(point.x, expected.x, 1e-9);
              approx(point.y, expected.y, 1e-9);
            }
          }
        }
        assert.equal(previous, fullPoints.length, `${label}: the fill at 1 is not the whole grid`);
      }
    }
  });

  test('the fill fraction clamps at both ends, is monotone, and a zero-length arc is full', () => {
    /*
     * Phase 4's D7: the fill runs over the note's authored span `[headMs, endMs]`, so at the head
     * it is empty, at the end it is full, and it never overshoots either. The zero-length case is
     * named because the naive arithmetic is `0/0`: "full" is the truthful answer — its whole span
     * has passed — and the alternative is a `NaN` a `path` string cannot draw at all.
     */
    const headMs = 4000;
    const endMs = 5200;

    assert.equal(arcFillProgress(headMs, endMs, headMs - 1000), 0);
    assert.equal(arcFillProgress(headMs, endMs, headMs), 0);
    assert.equal(arcFillProgress(headMs, endMs, endMs), 1);
    assert.equal(arcFillProgress(headMs, endMs, endMs + 1000), 1);
    approx(arcFillProgress(headMs, endMs, (headMs + endMs) / 2), 0.5);

    // Monotone non-decreasing across the span, and continuous at both clamps.
    let previous = -1;
    for (let step = -5; step <= 25; step += 1) {
      const songTimeMs = headMs + ((endMs - headMs) * step) / 20;
      const fraction = arcFillProgress(headMs, endMs, songTimeMs);
      assert.ok(fraction >= previous, `the fill fell from ${previous} to ${fraction} at ${songTimeMs} ms`);
      assert.ok(fraction >= 0 && fraction <= 1, `the fill left [0, 1] at ${songTimeMs} ms: ${fraction}`);
      previous = fraction;
    }

    // Zero length: 1, not `NaN` and not 0.
    assert.equal(arcFillProgress(headMs, headMs, headMs), 1);
    assert.equal(arcFillProgress(headMs, headMs, headMs - 1000), 1);
    // The reversed pair is unreachable through the chart reader, but it takes the same branch
    // rather than whatever the arithmetic happens to produce.
    assert.equal(arcFillProgress(endMs, headMs, headMs), 1);

    // A NaN song time — the clock before its first anchor — is an unfilled arc, not a NaN path.
    assert.equal(arcFillProgress(headMs, endMs, Number.NaN), 0);
  });

  test('every arc stays inside the playfield and clear of the break rim, at every width', () => {
    /*
     * The measured table in `layout.ts#ARC_BOW_FRACTION`, as a test — over **four** widths, not the
     * sweep's three: 2600 is `PLAYFIELD_INSET_FRAC`'s unclamped far end and the width
     * `geometry.test.ts` pins, and it is where the bow has the most room, so a table that stopped
     * at 2166 would record a trend it had not followed.
     *
     * Measured worst margins, which is what the numbers below should reproduce:
     *
     * | width | inside the playfield | clear of the break rim (r = 170) |
     * |---|---|---|
     * | 1600 | 80.3 px | 339.4 px |
     * | 2027 | 80.0 px | 493.4 px |
     * | 2166 | 80.1 px | 543.1 px |
     * | 2600 | 80.1 px | 699.0 px |
     *
     * The margin inside the playfield *is* the target ring radius because the endpoints are the
     * targets and the bow pulls inward — which is the property that lets the arc need no clamping
     * or collision rule, and the reason it is worth a test rather than a paragraph.
     *
     * `arcBounds` boxes the **polyline**, so it under-reports the analytic box by the flattening —
     * ≤ 0.101 px at 16 segments. That is inside `rectInsideCanvas`'s 0.5 px slack and negligible
     * against 80 px, but the assertion leaves a whole pixel of headroom rather than pretending to
     * exactness.
     */
    for (const width of ARC_WIDTHS) {
      const layout = gameplayLayout(width);
      const centre = layout.centre;

      for (const [from, to] of sameSidePairs(layout)) {
        const a = hitTargetCentre(from);
        const b = hitTargetCentre(to);
        const control = arcControlPoint(a, b, centre);
        const bounds = arcBounds(a, control, b);
        const label = `${width}px canvas: the arc ${from.id}→${to.id}`;

        // Inside the playfield's rectangle, on all four sides.
        assert.ok(
          clearanceTo(layout.playfield, { x: bounds.x, y: bounds.y }) >= 1,
          `${label}'s bounds leave the playfield: ${JSON.stringify(bounds)}`,
        );
        assert.ok(
          clearanceTo(layout.playfield, { x: bounds.x + bounds.width, y: bounds.y + bounds.height }) >= 1,
          `${label}'s far corner leaves the playfield: ${JSON.stringify(bounds)}`,
        );

        // Clear of the break rim: the nearest point of the arc's box to the centre must be outside
        // a 170 px circle around it, since the arc is furniture and the rim marks the break.
        const rim = targetRingRadius('break');
        const nearest = {
          x: Math.min(Math.max(centre.x, bounds.x), bounds.x + bounds.width),
          y: Math.min(Math.max(centre.y, bounds.y), bounds.y + bounds.height),
        };
        const toRim = Math.hypot(nearest.x - centre.x, nearest.y - centre.y);
        assert.ok(
          toRim > rim,
          `${label} reaches within ${toRim.toFixed(2)} px of the break rim (${rim} px)`,
        );

        // And the same for every sampled point of the polyline, not just its box: a box can be
        // clear of the rim while its curve bends across it, and `arcBounds` is the assertion's
        // subject only because it is the cheap one.
        for (const point of pointsOf(arcPath(a, control, b, BRACKET_SEGMENTS))) {
          assert.ok(
            clearanceTo(layout.playfield, point) > 0,
            `${label} has a point outside the playfield at (${point.x.toFixed(2)}, ${point.y.toFixed(2)})`,
          );
          assert.ok(
            Math.hypot(point.x - centre.x, point.y - centre.y) > rim,
            `${label} has a point inside the break rim at (${point.x.toFixed(2)}, ${point.y.toFixed(2)})`,
          );
        }
      }
    }
  });
});

describe('the lane-change arc unfurls from the centre', () => {
  /*
   * The reported bug: "the lane change does not approach like all the other notes, it sits on the two
   * pads with no information regarding timing."
   *
   * Phase 4's D7 drew the whole arc from its spawn instant with the marker pinned on the start target,
   * so the picture was complete ~1.45 s before it meant anything. Now both ends travel out of the
   * playfield centre at note speed: the press end lands on `from` at `headMs`, the release end on `to`
   * at `endMs` (so it leaves the centre `endMs − travelMs`, later than the press end whenever the arc
   * outlives one travel). These tests pin that as arithmetic.
   */
  const HEAD_MS = 8000;
  const END_MS = 10_000;
  const travelMs = TRAVEL_MS;

  function spanAt(songTimeMs: number): ReturnType<typeof laneArcSpanAt> {
    const layout = gameplayLayout(1600);
    const fromLane = layout.lanes[0];
    const toLane = layout.lanes.find(lane => LANE_SIDES[lane.id] === LANE_SIDES[fromLane.id] && lane.id !== fromLane.id);
    assert.ok(toLane, 'the layout must have a same-side pair for this fixture');
    return laneArcSpanAt({
      centre: layout.centre,
      from: hitTargetCentre(fromLane),
      to: hitTargetCentre(toLane),
      headMs: HEAD_MS,
      endMs: END_MS,
      songTimeMs,
      travelMs,
    });
  }

  test('both ends start at the centre and land on their own targets at their own instants', () => {
    const layout = gameplayLayout(1600);
    const atSpawn = spanAt(HEAD_MS - travelMs);

    // Both at the centre at the press end's spawn instant — the arc begins as a point, not a shape.
    approx(atSpawn.a.x, layout.centre.x, 1e-9);
    approx(atSpawn.a.y, layout.centre.y, 1e-9);
    approx(atSpawn.b.x, layout.centre.x, 1e-9);
    approx(atSpawn.b.y, layout.centre.y, 1e-9);

    // The press end lands on `from` exactly at the head, to the last bit.
    const atHead = spanAt(HEAD_MS);
    assert.equal(atHead.aProgress, 1);
    assert.equal(atHead.a.x, hitTargetCentre(layout.lanes[0]).x);
    assert.equal(atHead.a.y, hitTargetCentre(layout.lanes[0]).y);

    // The release end has not left yet at the head: `endMs − travelMs` is later than `headMs` for
    // any arc longer than one travel, which every shipped arc is.
    assert.equal(atHead.bProgress, 0);
    approx(atHead.b.x, layout.centre.x, 1e-9);

    // And at the end both ends are on their targets: the arc is the chord.
    const toLane = layout.lanes.find(lane => lane.id !== layout.lanes[0].id && LANE_SIDES[lane.id] === LANE_SIDES[layout.lanes[0].id]);
    assert.ok(toLane);
    const endTarget = hitTargetCentre(toLane);
    const atEnd = spanAt(END_MS);
    assert.equal(atEnd.aProgress, 1);
    assert.equal(atEnd.bProgress, 1);
    assert.equal(atEnd.b.x, endTarget.x);
    assert.equal(atEnd.b.y, endTarget.y);
  });

  test('the release end arrives at `endMs`, exactly, and is pinned there after', () => {
    const layout = gameplayLayout(1600);
    const toLane = layout.lanes.find(lane => lane.id !== layout.lanes[0].id && LANE_SIDES[lane.id] === LANE_SIDES[layout.lanes[0].id]);
    assert.ok(toLane);
    const target = hitTargetCentre(toLane);

    const atEnd = spanAt(END_MS);
    assert.equal(atEnd.bProgress, 1);
    assert.equal(atEnd.b.x, target.x, 'the release end must land exactly on its target');
    assert.equal(atEnd.b.y, target.y);

    // Past the end it stays: the fill keeps running over a chord that no longer moves.
    for (const after of [END_MS + 1, END_MS + 500, END_MS + travelMs]) {
      const late = spanAt(after);
      assert.equal(late.b.x, target.x, `the release end moved after the end, at ${after} ms`);
      assert.equal(late.b.y, target.y);
      assert.equal(late.bProgress, 1);
    }
  });

  test('the press end leaves before the release end when the arc outlives one travel', () => {
    // The "B appears later" reading: the two ends are two instants of one gesture. At the instant the
    // press end has already left, the release end is still on the centre.
    const layout = gameplayLayout(1600);
    const mid = spanAt(HEAD_MS + 100);
    approx(mid.a.x, hitTargetCentre(layout.lanes[0]).x, 1e-9);
    approx(mid.b.x, layout.centre.x, 1e-9);
    assert.equal(mid.bProgress, 0, 'the release end must not have started while the press end is landing');
  });

  test('both ends approach their targets monotonically, with no overshoot', () => {
    const layout = gameplayLayout(1600);
    const from = hitTargetCentre(layout.lanes[0]);
    const distanceTo = (point: { x: number; y: number }, target: { x: number; y: number }) =>
      Math.hypot(point.x - target.x, point.y - target.y);

    let previous = Number.POSITIVE_INFINITY;
    for (let step = 0; step <= 200; step += 1) {
      const songTimeMs = HEAD_MS - travelMs + ((END_MS - (HEAD_MS - travelMs)) * step) / 200;
      const distance = distanceTo(spanAt(songTimeMs).a, from);
      assert.ok(distance <= previous + 1e-9, `the press end moved away at ${songTimeMs} ms`);
      previous = distance;
    }
    approx(previous, 0, 1e-9);

    // The release end's progress is monotone non-decreasing and inside [0, 1] throughout.
    let lastProgress = -1;
    for (let step = 0; step <= 200; step += 1) {
      const songTimeMs = HEAD_MS - travelMs + ((END_MS - (HEAD_MS - travelMs)) * step) / 200;
      const progress = spanAt(songTimeMs).bProgress;
      assert.ok(progress >= lastProgress, `the release end went backwards at ${songTimeMs} ms`);
      assert.ok(progress >= 0 && progress <= 1, `the release end left [0, 1]: ${progress}`);
      lastProgress = progress;
    }
  });

  test('a NaN song time collapses to the centre rather than producing a NaN path', () => {
    const layout = gameplayLayout(1600);
    const span = spanAt(Number.NaN);
    assert.equal(span.aProgress, 0);
    assert.equal(span.bProgress, 0);
    for (const value of [span.a.x, span.a.y, span.b.x, span.b.y, span.control.x, span.control.y]) {
      assert.ok(Number.isFinite(value), 'an unanchored clock must not put a NaN in the control point');
    }
  });

  test('at the authored end the moving control point is the static one', () => {
    /*
     * The property that keeps the arc's *shape* one rule: `laneArcSpanAt` re-derives the bow inline
     * (a worklet may not call the plain `arcControlPoint`), so at the instant both ends have landed
     * it must agree with `arcControlPoint` to the last bits — otherwise the arc the player ends up
     * with is not the arc the placement sweep measures.
     */
    const layout = gameplayLayout(1600);

    for (const width of SWEEP_CANVAS_WIDTHS) {
      const laid = gameplayLayout(width);
      for (const fromLane of laid.lanes) {
        for (const toLane of laid.lanes) {
          if (fromLane.id === toLane.id) continue;
          if (LANE_SIDES[fromLane.id] !== LANE_SIDES[toLane.id]) continue;

          const from = hitTargetCentre(fromLane);
          const to = hitTargetCentre(toLane);
          const span = laneArcSpanAt({
            centre: laid.centre,
            from,
            to,
            headMs: HEAD_MS,
            endMs: END_MS,
            songTimeMs: END_MS,
            travelMs,
          });
          const staticControl = arcControlPoint(from, to, laid.centre);

          approx(span.control.x, staticControl.x, 1e-9);
          approx(span.control.y, staticControl.y, 1e-9);
        }
      }
    }
    // The fixture's own layout is one of the swept widths, so the loop is not vacuous about 1600.
    assert.ok(SWEEP_CANVAS_WIDTHS.includes(1600));
    assert.ok(layout.lanes.length > 1);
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
    // frame and `default/break`'s 208 px ink are the largest, and a rotated frame's box is the one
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

      // The notes that travel a lane. A break is *not* one of them — see below; nor is a lane
      // change since phase 4 milestone 2 — see below that.
      for (const lane of layout.lanes) {
        for (const skin of SKIN_IDS) {
          for (const type of NOTE_TYPES) {
            if (type === 'break') continue;
            /*
             * The second stationary type, and the *documented sibling* of the break's exclusion
             * rather than a quiet reinterpretation of it (phase 4's D7).
             *
             * A break was never a travelling sprite. A lane change stopped being one in phase 4:
             * its arc's endpoints are the same two targets for the note's whole life, its marker
             * is drawn at the **head** target — the start of the chord — and `NoteLayer` no longer
             * draws a lane-change sprite travelling down a lane at all. Sweeping it over
             * progresses would model a picture the renderer cannot produce, which is exactly the
             * class of test bug the break's exclusion above records (it put a break's ink at
             * x = −1.71 px at 2027 and read as a rendering failure).
             *
             * Its placement is asserted immediately after the loop instead, stationary at the head
             * target, turned by its chord.
             */
            if (type === 'laneChange') continue;
            const frame = frameFor(skin, type);
            const rotation = spriteRotationRad(type, laneAngleDeg(lane));

            for (const progress of sweepProgresses()) {
              const bounds = spriteBoundsAt(lane, progress, frame, SOURCE_SCALE, rotation);
              assert.ok(
                rectInsideCanvas(bounds, width),
                `${width}px canvas: ${lane.id} ${skin}/${type} ` +
                  `at progress ${progress} is outside the canvas: ${JSON.stringify(bounds)}`,
              );
              checked += 1;
            }
          }
        }
      }

      /*
       * A break, modelled the way `song.ts` and `NoteSprite.tsx` actually draw it.
       *
       * `song.ts` gives a break `target = layout.centre` and lane 0's geometry as an inert
       * placeholder, and `NoteSprite` draws it from `note.target` to `note.target` at rotation
       * 0. So it is **stationary at the centre**, not travelling each lane — sweeping
       * it over the lanes, as this test used to, modelled a picture the renderer cannot
       * produce. At 1600 the error was invisible (a break's y does not move either way); at
       * 2027 the wrong model put its ink at x = −1.71 px, i.e. a red test caused by the test.
       *
       * Its *size* does still depend on progress (`noteScaleAt`), so the sweep covers every
       * progress rather than one placement: the largest ink is at the cull bound.
       */
      const breakLane: Lane = {
        id: 'upperLeft',
        from: layout.centre,
        anchor: layout.centre,
        to: layout.centre,
        inset: 0,
      };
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

      /*
       * A lane change's marker, modelled the way the arc layer draws it: **travelling** from the
       * playfield centre to the head target, and pinned there once it lands.
       *
       * It no longer sits on the head target for the arc's whole life (that was phase 4's D7, and it
       * is what made the arc give no read on timing), so the old one-placement model is a picture
       * the renderer can no longer produce. What the sweep has to cover is the whole journey: the
       * marker at every progress from 0 (the centre) to 1 (the head target), where `noteScaleAt` is
       * exactly 1. The centre is the innermost point of every lane, so progress 1 is where the ink
       * is largest and furthest out — but the sweep checks every step rather than trusting that.
       */
      for (const from of layout.lanes) {
        for (const to of layout.lanes) {
          if (from.id === to.id) continue;
          if (LANE_SIDES[from.id] !== LANE_SIDES[to.id]) continue;

          const head = hitTargetCentre(from);
          // The marker's own path: centre → head target. `spriteBoundsAt` takes a lane, so this is
          // one drawn as that segment, which is exactly what `laneArcSpanAt`'s `a` follows.
          const pathLane: Lane = {
            id: from.id,
            from: layout.centre,
            anchor: layout.centre,
            to: head,
            inset: 0,
          };
          const rotation = (laneChangeRotationDeg(head, hitTargetCentre(to)) * Math.PI) / 180;

          for (const skin of SKIN_IDS) {
            const frame = frameFor(skin, 'laneChange');
            for (const progress of sweepProgresses()) {
              const bounds = spriteBoundsAt(pathLane, progress, frame, SOURCE_SCALE, rotation);
              assert.ok(
                rectInsideCanvas(bounds, width),
                `${width}px canvas: the laneChange marker ${skin} at ${from.id}→${to.id} is off the ` +
                  `canvas at progress ${progress}: ${JSON.stringify(bounds)}`,
              );
              checked += 1;
            }
          }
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
    // 1231 ms is a plausible long hold; 250 ms a short one. At the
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

/* -------------------------------------------------------------------------- */
/* The hold's body progress fill — phase 4, milestone 3                       */
/* -------------------------------------------------------------------------- */

/**
 * A hold of `durationMs` on the shipped skin and the reference lane, with the head at `headMs`.
 *
 * Built from `holdBodyGeometry` rather than from a literal body length, so every assertion below
 * is about the drawing the sprite actually makes: if the 9-slice, the cell or the lane changes,
 * these tests follow the change instead of pinning a number that used to be right.
 */
const FILL_LANE = LANES[0];
const FILL_FRAME = frameFor(SHIPPED_SKIN, 'hold');

function holdOf(durationMs: number, headMs = 0) {
  const slice = FILL_FRAME.nineSlice;
  assert.ok(slice, 'a hold must carry nine-slice insets');
  const body = holdBodyGeometry({
    durationMs,
    travelMs: TRAVEL_MS,
    laneLengthPx: laneLength(FILL_LANE),
    sourceScale: SOURCE_SCALE,
    frameWidth: FILL_FRAME.w,
    anchorX: FILL_FRAME.anchorX,
    slice,
  });
  const remainingAt = (songTimeMs: number) =>
    holdRemainingSourcePx({
      bodySourceLength: body.bodySourceLength,
      durationMs,
      headMs,
      songTimeMs,
    });
  const shrinkAt = (songTimeMs: number) =>
    holdShrink({
      bodySourceLength: body.bodySourceLength,
      remainingSourcePx: remainingAt(songTimeMs),
      bandLeft: body.pieces.band.destLeft,
      bandRight: body.pieces.band.destLeft + body.pieces.band.destWidth,
    });
  return { body, remainingAt, shrinkAt };
}

/**
 * One bar of the fastest shipped song, ms — `neon-skyline` at 168 BPM in 4/4.
 *
 * The longest hold the fill has to survive. **No committed chart reaches two bars, and the
 * measurement says so rather than the phase plan's prediction:** every hold in all sixteen charts
 * is authored at exactly one bar of its own song (1379 ms at Overclock's 174 BPM through 1715 ms at
 * Pixel Heart's 140), and two bars of the *fastest* song is 2857 ms. So the two-bar value below is
 * headroom the re-authoring made **authorable** — §7 allows a hold up to two bars — rather than a
 * duration any chart ships, and that is exactly why the bound is here: the fill is a ratio, and a
 * ratio that only holds for the durations a chart happens to carry today is a bug waiting for the
 * next re-authoring.
 */
const BAR_MS = 4 * (60_000 / 168);
const TWO_BARS_MS = 2 * BAR_MS;

describe('the hold’s body is eaten at the hit target — phase 4, milestone 3', () => {
  test('is whole before the head, empty at the tail, clamped outside, and monotone between', () => {
    const headMs = 5000;
    const durationMs = 1231;
    const { body, remainingAt } = holdOf(durationMs, headMs);
    const full = body.bodySourceLength;

    /*
     * The two endpoints, exactly. **Whole before the head** because the note is still arriving and
     * nothing has been consumed yet; **empty at the tail** because the body's trailing end has
     * reached the hit target and the note is over. "Exactly" matters at the tail: a body that
     * stopped a fraction short would leave a sliver behind the pad the player is holding.
     */
    assert.equal(remainingAt(headMs), full);
    assert.equal(remainingAt(headMs + durationMs), 0);

    // Clamped outside the span rather than extrapolating: before the head the body is whole, and
    // past the tail it is empty rather than negative.
    assert.equal(remainingAt(headMs - 5000), full);
    assert.equal(remainingAt(headMs - 1e-9), full);
    assert.equal(remainingAt(headMs + durationMs + 5000), 0);

    // Monotone decreasing across the whole span, on a fine sample: a body that grew would read as
    // the note un-eating itself mid-hold.
    let previous = full + 1;
    for (let step = 0; step <= 200; step += 1) {
      const songTimeMs = headMs + (durationMs * step) / 200;
      const remaining = remainingAt(songTimeMs);
      assert.ok(remaining <= previous, `the body grew at ${songTimeMs} ms (${remaining} > ${previous})`);
      assert.ok(remaining >= 0 && remaining <= full, `the body left [0, ${full}] at ${songTimeMs} ms: ${remaining}`);
      previous = remaining;
    }
    assert.equal(previous, 0);

    // Halfway through the hold, half the body is left — linear in the song time, which is what makes
    // the trailing end travel at exactly the speed the head did.
    approx(remainingAt(headMs + durationMs / 2), full / 2, 1e-6);
  });

  test('the trailing end travels at note speed, so it lands on the target exactly at the tail', () => {
    /*
     * The property that makes the picture mean what it says, stated in design px: the body's
     * remaining length is `(endMs − t) / travelMs × laneLength`, which is precisely the distance the
     * head would still have to travel to reach the target in the time left. So the body's outer end
     * is where the head *was* `durationMs` earlier, and it reaches the pad at `endMs` rather than
     * merely being small there.
     *
     * This is the arithmetic behind "the note is consumed at the target": it cannot be true unless
     * the body's length and the head's travel are derived from the same duration, which is why the
     * test compares them rather than pinning a number.
     */
    const headMs = 5000;
    const laneLengthPx = laneLength(FILL_LANE);

    for (const durationMs of [HOLD_MIN_SUSTAIN_MS, 500, 1231, Math.round(TWO_BARS_MS)]) {
      const { body, remainingAt } = holdOf(durationMs, headMs);

      for (let step = 0; step <= 20; step += 1) {
        const songTimeMs = headMs + (durationMs * step) / 20;
        const leftMs = headMs + durationMs - songTimeMs;
        const headTravelLeftPx = (leftMs / TRAVEL_MS) * laneLengthPx;
        approx(
          remainingAt(songTimeMs) * SOURCE_SCALE,
          headTravelLeftPx,
          1e-6,
        );
      }

      // And it is gone on the tail itself, which is the instant the sprite is culled.
      assert.equal(remainingAt(headMs + durationMs), 0, `a ${durationMs} ms hold's body must be spent at its tail`);
      assert.ok(body.bodySourceLength > 0);
    }
  });

  test('a zero-length hold is spent on arrival, and an unanchored clock leaves it whole', () => {
    /*
     * Both answers are chosen rather than fallen out of the arithmetic. A zero-length hold has no
     * body left by the instant it is reached — the tail *is* the head — so there is nothing to draw
     * and no `0/0` to divide. A `NaN` song time is the clock's state before its first anchor, where
     * nothing has been consumed yet: the sprite is culled at that instant anyway (`isHoldVisible`'s
     * own `NaN` test), so the whole body is the invisible value that is also the truthful one.
     */
    const body = holdOf(1231).body;

    const zeroLength = (songTimeMs: number) =>
      holdRemainingSourcePx({
        bodySourceLength: body.bodySourceLength,
        durationMs: 0,
        headMs: 5000,
        songTimeMs,
      });

    assert.equal(zeroLength(5000), 0);
    assert.equal(zeroLength(4000), 0);
    assert.ok(Number.isFinite(zeroLength(5000)), 'a zero-length hold must not divide by zero');
    assert.equal(holdOf(1231, 5000).remainingAt(Number.NaN), body.bodySourceLength);

    // A degenerate (or negative) body has no length to consume, so the answer is 0 rather than a
    // negative width — a body with a negative width is a Skia error, not an invisible note.
    assert.equal(holdRemainingSourcePx({ bodySourceLength: 0, durationMs: 1000, headMs: 0, songTimeMs: 500 }), 0);
    assert.equal(holdRemainingSourcePx({ bodySourceLength: -50, durationMs: 1000, headMs: 0, songTimeMs: 500 }), 0);
  });

  test('the remaining body is source px, so it is independent of the cell and follows the head at any scale', () => {
    /*
     * The function takes neither `sourceScale` nor `NOTE_CELL_DESIGN_PX`, and that is the correct
     * signature rather than an omission: the remaining length is a fraction of `bodySourceLength`,
     * which is already in the frame's own pixels, so the perspective multiplier scales the body and
     * its remaining length by the same number and the tail cannot creep relative to the head.
     *
     * Stated as a property rather than a restatement: doubling the cell halves both body lengths,
     * the remaining/body ratio at a given song time is unchanged, and the *drawn* remaining length
     * (`remaining × sourceScale`) is identical at both cells.
     */
    const durationMs = 1231;
    const headMs = 5000;
    const songTimeMs = headMs + durationMs * 0.4;

    const at = (cellDesignPx: number) => {
      const slice = FILL_FRAME.nineSlice;
      assert.ok(slice);
      const body = holdBodyGeometry({
        durationMs,
        travelMs: TRAVEL_MS,
        laneLengthPx: laneLength(FILL_LANE),
        sourceScale: cellDesignPx / CELL_SIZE,
        frameWidth: FILL_FRAME.w,
        anchorX: FILL_FRAME.anchorX,
        slice,
      });
      const remaining = holdRemainingSourcePx({
        bodySourceLength: body.bodySourceLength,
        durationMs,
        headMs,
        songTimeMs,
      });
      return { body: body.bodySourceLength, remaining, scale: cellDesignPx / CELL_SIZE };
    };

    const phase3 = at(PHASE3_NOTE_CELL_DESIGN_PX);
    const now = at(NOTE_CELL_DESIGN_PX);

    // Half the source px, because the design-px body is what the duration fixes.
    approx(now.body, phase3.body / 2, 1e-6);
    approx(now.remaining, phase3.remaining / 2, 1e-6);

    // The same fraction of the body at both cells — it did not move relative to the head when the
    // cell doubled.
    approx(now.remaining / now.body, phase3.remaining / phase3.body, 1e-12);

    // And the picture is the same: the drawn length is invariant, which is the whole reason this is
    // computed in source px.
    approx(now.remaining * now.scale, phase3.remaining * phase3.scale, 1e-6);
  });

  test('the remaining body never exceeds the body, from the shortest hold to two bars', () => {
    /*
     * The bound that keeps the body inside its own capsule, swept across the durations that matter:
     * `HOLD_MIN_SUSTAIN_MS` (the shortest thing a chart can author and still call a hold) up to two
     * bars of the fastest shipped song. **No committed chart reaches two bars** — every shipped hold
     * is one bar of its own song (1379–1715 ms against a 2857 ms two-bar bound), so the top of the
     * sweep is the format's headroom rather than a duration in the data, and that is why it is in
     * the sweep. See `BAR_MS` above.
     *
     * The failure this catches is a length derived from the wrong denominator (`endMs − headMs` on
     * one side, `durationMs` on the other), which would overshoot only for some durations.
     */
    const durations = [
      HOLD_MIN_SUSTAIN_MS,
      200,
      250,
      500,
      1000,
      1231,
      2000,
      Math.round(BAR_MS),
      Math.round(TWO_BARS_MS),
    ];

    for (const durationMs of durations) {
      const headMs = 3000;
      const { body, remainingAt } = holdOf(durationMs, headMs);
      const full = body.bodySourceLength;

      assert.ok(full > 0, `a ${durationMs} ms hold has no body`);
      assert.equal(remainingAt(headMs), full, `a ${durationMs} ms hold must be whole at its head`);
      assert.equal(remainingAt(headMs + durationMs), 0, `a ${durationMs} ms hold must be spent at its tail`);

      for (let step = 0; step <= 40; step += 1) {
        const remaining = remainingAt(headMs + (durationMs * step) / 40);
        assert.ok(
          remaining >= 0 && remaining <= full,
          `a ${durationMs} ms hold’s body is ${remaining}, outside [0, ${full}] at step ${step}`,
        );
      }
    }

    // The two-bar case is genuinely the longest thing this sweep covers, so the bound is not
    // vacuous if the tempo constant above is ever mistyped.
    assert.ok(TWO_BARS_MS > HOLD_MIN_SUSTAIN_MS * 20, `two bars is ${TWO_BARS_MS} ms — the tempo constant is wrong`);
  });

  test('the shrink keeps the tail cap and the band tiled, and never scales the band past its width', () => {
    /*
     * The two transforms have to add up to a body of `remaining`, or the pieces come apart: the tail
     * cap slides toward the head by `tailShift` and the band gives up exactly as much of its own
     * width as it has to give, so their shared edge stays a shared edge for as long as there is a
     * band at all.
     *
     * Once the shift outruns the band the band is **fully collapsed** (`bandScale === 0`) and the
     * tail cap keeps sliding — under the head cap, which is drawn last. That is not a gap: it is the
     * last few pixels of body being consumed at the target, and the head is what remains.
     */
    const headMs = 3000;

    for (const durationMs of [HOLD_MIN_SUSTAIN_MS, 200, 500, 1231, Math.round(TWO_BARS_MS)]) {
      const { body, shrinkAt } = holdOf(durationMs, headMs);
      const bandWidth = body.pieces.band.destWidth;

      for (let step = 0; step <= 40; step += 1) {
        const { tailShift, bandScale } = shrinkAt(headMs + (durationMs * step) / 40);

        assert.ok(tailShift >= 0, `a ${durationMs} ms hold shifted its tail backwards (${tailShift})`);
        assert.ok(bandScale >= 0 && bandScale <= 1, `a ${durationMs} ms hold scaled its band to ${bandScale}`);

        if (bandWidth > 0) {
          /*
           * The band gives up exactly the part of the shift it can still afford: scaled width is
           * `bandWidth − tailShift`, floored at 0. That is what keeps the tail cap's edge welded to
           * the band's for as long as the band exists.
           */
          approx(bandScale * bandWidth, Math.max(0, bandWidth - tailShift), 1e-6);
          // And while it exists, the pieces still tile exactly.
          if (tailShift < bandWidth) {
            approx(bandScale * bandWidth + tailShift, bandWidth, 1e-6);
          }
        }
        // The tail cap can never pass the far end of the body it belongs to.
        assert.ok(tailShift <= body.bodySourceLength + 1e-6, `a ${durationMs} ms hold overshot its own body`);
      }

      // At the tail the band is fully collapsed and the tail has moved the whole body length.
      const atTail = shrinkAt(headMs + durationMs);
      approx(atTail.tailShift, body.bodySourceLength, 1e-6);
      assert.equal(atTail.bandScale, 0);
    }

    // The degenerate band: below roughly 92 ms on the shipped skin the body is shorter than the two
    // caps, `holdPieces` clamps the band to 0, and there is nothing to scale — 1 (the identity)
    // rather than a division by zero.
    const { body: veryShort, shrinkAt: shortShrink } = holdOf(60, headMs);
    assert.equal(veryShort.pieces.band.destWidth, 0, 'a 60 ms hold should have no band left to draw in');
    assert.equal(shortShrink(headMs + 30).bandScale, 1);
    const { body: shortest } = holdOf(HOLD_MIN_SUSTAIN_MS, headMs);
    assert.ok(
      shortest.pieces.band.destWidth > 0,
      `the shortest authorable hold (${HOLD_MIN_SUSTAIN_MS} ms) must still have a band to shrink`,
    );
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

/* -------------------------------------------------------------------------- */
/* Milestone 5: the playfield looks like production art                       */
/* -------------------------------------------------------------------------- */

describe('the playfield’s static surface — phase 4, milestone 5', () => {
  /**
   * The perpendicular distance from a point to the nearest edge of a rect — negative outside.
   *
   * A local copy, like the one in the milestone-4 block above: a shared helper in `geometry.ts`
   * would be a test utility in a production module, and three lines twice is the cheaper trade.
   */
  function clearanceTo(rect: { x: number; y: number; width: number; height: number }, point: Point): number {
    return Math.min(
      point.x - rect.x,
      rect.x + rect.width - point.x,
      point.y - rect.y,
      rect.y + rect.height - point.y,
    );
  }

  /** The canvas as a rect, so the same clearance helper works on both boxes. */
  function canvasOf(layout: GameplayLayout): { x: number; y: number; width: number; height: number } {
    return { x: 0, y: 0, width: layout.canvasWidth, height: layout.canvasHeight };
  }

  test('the palette mirror is complete and well-formed on its own', () => {
    /*
     * Deliberately a *second* check beside `scripts/check-palette-sync.mjs`, because the two prove
     * different things and neither implies the other. The script proves the mirror equals
     * `tools/artgen/palettes.mjs`; this proves the mirror is complete against `SONG_IDS` and
     * internally well-formed, which is what a reader of `Playfield.tsx` relies on even if the
     * script never runs. The duplicate is the point: one is a build gate, the other a unit property.
     */
    assert.deepEqual(
      Object.keys(SONG_PALETTE).sort(),
      [...SONG_IDS].sort(),
      'songPalette.ts must define exactly the songs SONG_IDS lists — a missing entry is a colour ' +
        'that would be undefined at run time',
    );

    for (const songId of SONG_IDS) {
      const palette = SONG_PALETTE[songId];
      for (const token of ['glow', 'wash'] as const) {
        assert.match(
          palette[token],
          /^#[0-9a-fA-F]{6}$/,
          `${songId}.${token} is ${JSON.stringify(palette[token])}, not a #rrggbb colour`,
        );
      }
      // The rail's gradient and the diamond's interpolate between two of these; a song whose glow
      // and wash collapsed onto one colour would draw two invisible gradients, which no other
      // assertion here would notice.
      assert.notEqual(
        palette.glow,
        palette.wash,
        `${songId}: glow and wash are the same colour, so its gradients would be flat`,
      );
    }
  });

  test('the rails stay on the canvas at every swept width', () => {
    /*
     * The sign-error catcher. Both of a rail's endpoints are inside a convex playfield, so this
     * passes with room to spare on a correct drawing — and fails loudly on a stray sign, a
     * fraction above 1 or a `from`/`to` swap, which are the three mistakes that actually happen.
     *
     * The halo's half-width is what has to fit, not the core: a 14 px band is the widest ink the
     * rail puts down, so "the rail is on the canvas" means "the halo is".
     */
    const haloHalf = railBandWidths().halo / 2;

    for (const width of SWEEP_CANVAS_WIDTHS) {
      const layout = gameplayLayout(width);
      const canvas = canvasOf(layout);

      for (const lane of layout.lanes) {
        const span = railSpan(lane);
        for (const [name, point] of [['start', span.start], ['end', span.end]] as const) {
          assert.ok(
            clearanceTo(layout.playfield, point) >= haloHalf,
            `${width}px canvas: ${lane.id}'s rail ${name} (x=${point.x.toFixed(2)}, ` +
              `y=${point.y.toFixed(2)}) puts the ${haloHalf.toFixed(1)} px halo half-width outside the playfield`,
          );
          assert.ok(
            clearanceTo(canvas, point) >= haloHalf,
            `${width}px canvas: ${lane.id}'s rail ${name} is off the canvas`,
          );
        }

        // The span is a *shortening* of the lane, so it starts where the lane does and its
        // stated length is the distance it is actually drawn over.
        assert.ok(span.length > 0);
        approx(Math.hypot(span.end.x - span.start.x, span.end.y - span.start.y), span.length, 1e-6);
      }
    }
  });

  test('the rail leads into its target and never reaches it', () => {
    /*
     * The milestone asks for "no rail is drawn over a target", and that sentence is
     * **arithmetically false** for the committed geometry: the rails are drawn along `from → to`
     * at `LANE_RAY_END_FRACTION`, and since milestone 2 a lane's `to` *is* the inset target, so
     * the rail's end sits `0.08 × |to − from|` from the target centre — 42.0 px at the reference
     * width, against an 80 px ring. The ring's footprint therefore contains the rail's last 38 px.
     * (Phase 3's comment in `Playfield.tsx` claimed the gap was
     * `0.08 × laneLength + targetInset` — the distance to the *corner*, which nothing draws.)
     *
     * So what is asserted is the property that is true and that the picture actually wants:
     *
     *   1. the rail's end is inside its target's ring, so the rail reads as pointing at the
     *      target rather than stopping in open space;
     *   2. it never reaches the landing point, so there is no bright line under a note at the
     *      instant the note matters;
     *   3. the whole rail is on the canvas (the test above).
     *
     * (1) is the clause with an expiry, and it is recorded rather than left to be discovered: the
     * gap grows with the canvas while the ring radius does not, so `gap + haloHalf < ringRadius`
     * crosses zero at **≈2964 design px** wide — past every device the layout supports (the sweep
     * tops out at 2166 and `geometry.test.ts` pins 2600) but not infinitely far out. (2) is the
     * opposite bound and has no expiry in the supported range: the gap is a fraction of a lane
     * that grows with the canvas.
     */
    const haloHalf = railBandWidths().halo / 2;

    for (const width of SWEEP_CANVAS_WIDTHS) {
      const layout = gameplayLayout(width);
      const ring = targetRingRadius('tap');

      for (const lane of layout.lanes) {
        const span = railSpan(lane);
        const target = hitTargetCentre(lane);

        // The span's own gap is the same number whether it is returned or measured — asserting
        // both is what keeps `railSpan`'s field and its endpoints from disagreeing.
        approx(span.endGapToTarget, Math.hypot(span.end.x - target.x, span.end.y - target.y), 1e-9);
        approx(span.endGapToTarget, laneLength(lane) * (1 - LANE_RAY_END_FRACTION), 1e-9);

        assert.ok(
          span.endGapToTarget + haloHalf < ring,
          `${width}px canvas: ${lane.id}'s rail ends ${span.endGapToTarget.toFixed(2)} px from its ` +
            `target centre; with a ${haloHalf.toFixed(1)} px halo half-width it no longer reads as ` +
            `pointing at the ${ring} px ring (this expires at ≈2964 px wide)`,
        );
        assert.ok(
          span.endGapToTarget >= ring / 2,
          `${width}px canvas: ${lane.id}'s rail reaches to ${span.endGapToTarget.toFixed(2)} px from ` +
            `the landing point, inside half of the ${ring} px ring — it would draw under a note at ` +
            'the instant the note is judged',
        );
      }
    }
  });

  test('each target’s bracket is outside its ring, inside the playfield, and clear of the break', () => {
    /*
     * Three properties, and the first is by construction (`radius = ringRadius + gapPx` with
     * `gapPx > PLAYFIELD_STROKE_PX`) — which is exactly why it is asserted: the construction is
     * what a future edit "simplifying" the radius to `ringRadius * 1.2` would break.
     *
     * The stroke matters. Skia centres a stroke on its path, so the ring's ink reaches
     * `ringRadius + PLAYFIELD_STROKE_PX / 2` and the bracket's reaches inward by the same half.
     * Comparing radii alone would let two strokes overlap by a full 3 px while the numbers looked
     * ordered.
     */
    for (const width of SWEEP_CANVAS_WIDTHS) {
      const layout = gameplayLayout(width);
      const ring = targetRingRadius('tap');

      for (const lane of layout.lanes) {
        const target = hitTargetCentre(lane);
        const bracket = bracketArc({ target, face: layout.centre, ringRadius: ring });

        assert.ok(
          bracket.radius > ring + PLAYFIELD_STROKE_PX / 2,
          `${width}px canvas: ${lane.id}'s bracket (r = ${bracket.radius}) overlaps its ${ring} px ring`,
        );
        assert.ok(bracket.radius > ring, 'the bracket must sit outside the ring it marks');

        for (const [name, point] of [['start', bracket.start], ['end', bracket.end]] as const) {
          assert.ok(
            clearanceTo(layout.playfield, point) >= 0,
            `${width}px canvas: ${lane.id}'s bracket ${name} is outside the playfield`,
          );
          assert.ok(
            clearanceTo(canvasOf(layout), point) >= 0,
            `${width}px canvas: ${lane.id}'s bracket ${name} is off the canvas`,
          );
        }

        // The bracket must not read as belonging to the break: a corner bracket's arc is far from
        // the centre rim at every supported width (measured 630.29 / 773.36 / 820.28 px from the
        // centre against a 170 + 92 = 262 px sum), and that is worth stating because the two marks
        // share a palette.
        const toCentre = Math.hypot(target.x - layout.centre.x, target.y - layout.centre.y);
        assert.ok(
          toCentre > targetRingRadius('break') + bracket.radius,
          `${width}px canvas: ${lane.id}'s bracket reaches into the break rim ` +
            `(${toCentre.toFixed(2)} px apart, ${targetRingRadius('break') + bracket.radius} needed)`,
        );
      }
    }
  });

  test('the bracket’s path is an open run of short segments, built from the arc it stands for', () => {
    // The path string is what the drawing actually consumes, so the assertions above (which read
    // `start`/`end`) would still pass if the string were malformed. This closes that gap: the path
    // must start at `start`, end at `end`, and be a chain of `L`s with no `Z` — a closed path would
    // stroke a chord across the target's face, which is a visible line nobody wants.
    const lane = LANES[0];
    const bracket = bracketArc({
      target: hitTargetCentre(lane),
      face: PLAYFIELD_CENTRE,
      ringRadius: hitRadiusPxFor('tap'),
    });

    const commands = bracket.path.split(' ').filter(token => token === 'M' || token === 'L' || token === 'Z');
    assert.equal(commands[0], 'M');
    assert.equal(commands.filter(command => command === 'M').length, 1, 'the path must move once');
    assert.equal(commands.filter(command => command === 'Z').length, 0, 'the bracket must not close');
    assert.equal(commands.length, BRACKET_SEGMENTS + 1, 'the path must be one M and one L per segment');

    assert.ok(Math.hypot(bracket.start.x - bracket.end.x, bracket.start.y - bracket.end.y) < bracket.radius);
    assert.ok(
      bracket.endAngleRad > bracket.startAngleRad,
      'the arc must run start → end so its ends are in the order the drawing expects',
    );
  });

  test('the diamond’s vertex ticks stay inside the diamond and the playfield', () => {
    /*
     * The diamond's top and bottom vertices sit exactly on the playfield's edges (`y = 140` and
     * `y = 820`), so an *outward* tick at either would land in the HUD's zone — `score_value`'s box
     * is `{30,14,14,6}`. All four therefore point inward, which is why the assertion is about tips
     * and about distance to the centre rather than about a bounding box: the direction is the whole
     * property.
     */
    for (const width of SWEEP_CANVAS_WIDTHS) {
      const layout = gameplayLayout(width);
      const ticks = diamondVertexTicks(layout.diamond);

      assert.equal(ticks.length, 4, `${width}px canvas: a rhombus has four vertices`);
      for (const tick of ticks) {
        assert.ok(
          clearanceTo(layout.playfield, tick.tip) >= 0,
          `${width}px canvas: a diamond tick ends outside the playfield at ` +
            `(${tick.tip.x.toFixed(2)}, ${tick.tip.y.toFixed(2)})`,
        );
        // And strictly closer to the diamond's centre than the vertex it starts from, which is what
        // "inward" means as a number.
        const vertexDistance = Math.hypot(tick.vertex.x - layout.centre.x, tick.vertex.y - layout.centre.y);
        const tipDistance = Math.hypot(tick.tip.x - layout.centre.x, tick.tip.y - layout.centre.y);
        assert.ok(
          tipDistance < vertexDistance,
          `${width}px canvas: a diamond tick does not point inward ` +
            `(${tipDistance.toFixed(2)} vs ${vertexDistance.toFixed(2)})`,
        );
        approx(vertexDistance - tipDistance, DIAMOND_TICK_PX, 1e-6);
      }
    }

    // A tick longer than the diamond's half-height would overshoot the centre — the bound the
    // length is chosen against, stated so a future lengthening has a number to trip over.
    const layout = gameplayLayout(1600);
    const halfHeight = (layout.diamond[2].y - layout.diamond[0].y) / 2;
    assert.ok(
      DIAMOND_TICK_PX < halfHeight,
      `a ${DIAMOND_TICK_PX} px tick is not short against a ${halfHeight} px half-height`,
    );
  });

  test('the two ticks the renderer omits would lie exactly on the edge lanes’ rails', () => {
    // The six-lane layout's one ink collision, asserted so the omission in `Playfield.tsx` has a
    // reason a test can state. The diamond's left and right vertices are at `y = 480`, which is the
    // edge lanes' own `y` — so an inward tick at either points **along** the rail it sits on and
    // marks nothing, while the top and bottom vertices stay clear of every lane and keep their
    // ticks.
    for (const width of SWEEP_CANVAS_WIDTHS) {
      const layout = gameplayLayout(width);
      const all = diamondVertexTicks(layout.diamond);
      const drawn = diamondVertexTicks(layout.diamond, { omitHorizontalAxis: true });

      assert.equal(drawn.length, 2, `${width}px canvas: only the top and bottom ticks survive`);
      assert.deepEqual(
        drawn.map(tick => tick.vertex.y),
        [layout.diamond[0]?.y, layout.diamond[2]?.y],
        `${width}px canvas: the surviving ticks must be the vertical pair`,
      );

      // Compared by coordinate, not by identity: these are two separate calls and so two separate
      // arrays of objects.
      const isDrawn = (tick: { vertex: { x: number; y: number } }) =>
        drawn.some(other => other.vertex.x === tick.vertex.x && other.vertex.y === tick.vertex.y);
      const omitted = all.filter(tick => !isDrawn(tick));
      assert.equal(omitted.length, 2);
      for (const tick of omitted) {
        // The omitted vertex is on the horizontal axis, and the lane that passes through it is one
        // of the two edge lanes — same `y`, and the vertex lies between its spawn point and target.
        assert.equal(tick.vertex.y, layout.centre.y, `${width}px canvas: an omitted tick is not horizontal`);
        const lane = layout.lanes.find(candidate => {
          if (candidate.from.y !== tick.vertex.y || candidate.to.y !== tick.vertex.y) return false;
          const low = Math.min(candidate.from.x, candidate.to.x);
          const high = Math.max(candidate.from.x, candidate.to.x);
          return tick.vertex.x >= low && tick.vertex.x <= high;
        });
        assert.ok(lane, `${width}px canvas: no edge lane runs through the omitted tick at x = ${tick.vertex.x}`);
        assert.ok(
          lane.id === 'left' || lane.id === 'right',
          `${width}px canvas: the tick at x = ${tick.vertex.x} lies on ${lane.id}, which is not an edge lane`,
        );
        // And the tick's own direction is along `x`, which is what makes it coincide with the rail
        // rather than merely cross it.
        approx(tick.tip.y, tick.vertex.y, 1e-9);
      }

      // The retained pair, by contrast, is vertical and clear of every lane.
      for (const tick of drawn) {
        approx(tick.vertex.x, layout.centre.x, 1e-9);
        for (const lane of layout.lanes) {
          const onLane = lane.from.y === tick.vertex.y && lane.to.y === tick.vertex.y;
          assert.ok(!onLane, `${width}px canvas: ${lane.id} runs through a retained diamond tick`);
        }
      }
    }
  });

  test('the rail bands nest as three widths around one core', () => {
    // The three strokes are the milestone's "wide halo, mid glow, 2 px core", and the halo's width
    // is what the on-canvas margin is measured against. Asserted as ratios rather than as three
    // literals so re-pointing `RAIL_CORE_PX` keeps this true instead of making it stale.
    const bands = railBandWidths();
    assert.ok(bands.halo > bands.glow, `the halo (${bands.halo}) must be wider than the glow (${bands.glow})`);
    assert.ok(bands.glow > bands.core, `the glow (${bands.glow}) must be wider than the core (${bands.core})`);
    assert.equal(bands.core, RAIL_CORE_PX);
    assert.equal(bands.halo, RAIL_CORE_PX * RAIL_HALO_MULTIPLE);
    assert.equal(bands.glow, RAIL_CORE_PX * RAIL_GLOW_MULTIPLE);

    // The core is the rail at full lane opacity and the other two are quieter, which is what makes
    // them a halo rather than three lines of equal weight.
    assert.equal(RAIL_BAND_OPACITY.core, 1);
    assert.ok(RAIL_BAND_OPACITY.glow < RAIL_BAND_OPACITY.core);
    assert.ok(RAIL_BAND_OPACITY.halo < RAIL_BAND_OPACITY.glow);

    // The core is deliberately not the wireframe's stroke: a rail that matched the playfield
    // rectangle's 3 px would read as a second frame line.
    assert.notEqual(RAIL_CORE_PX, PLAYFIELD_STROKE_PX);
  });

  test('the in-flux rail is fainter than a live one, and a ghost target fainter than a solid one', () => {
    /*
     * Phase 4, milestone 4's two new opacities, asserted as **relations** rather than as values: an
     * in-flux lane's rail is the same picture at lower weight (D6), and a ghost target is a promise
     * rather than a target (D5).
     *
     * The multiplications are written out because that is what `Playfield` does: `LANE_RAY_OPACITY`
     * once around the three bands, times `IN_FLUX_RAY_OPACITY` for a lane in flux. A test that only
     * checked `IN_FLUX_RAY_OPACITY < 1` would stay green if the component multiplied instead of
     * scaling, or forgot to apply it to the group the bands hang from.
     */
    assert.ok(IN_FLUX_RAY_OPACITY > 0, 'a zero in-flux opacity would hide a lane a note is still flying at');
    assert.ok(IN_FLUX_RAY_OPACITY < 1, 'at 1 an in-flux lane would be indistinguishable from a live one');

    const inFlux = LANE_RAY_OPACITY * IN_FLUX_RAY_OPACITY;
    assert.ok(inFlux < LANE_RAY_OPACITY, 'an in-flux rail must be strictly fainter than a live one');
    assert.ok(inFlux > 0, 'and still visible — §3.1 says the lane is still drawn and still hittable');

    // A ghost is a ring with no bracket, at a lower opacity than either mark of a solid target: the
    // absence of the bracket is the primary signal and this is the second one.
    assert.ok(GHOST_TARGET_OPACITY > 0, 'a ghost at zero would be a promise nobody can see');
    assert.ok(
      GHOST_TARGET_OPACITY < TARGET_RING_OPACITY,
      `a ghost (${GHOST_TARGET_OPACITY}) must be fainter than a solid ring (${TARGET_RING_OPACITY})`,
    );
    assert.ok(
      GHOST_TARGET_OPACITY < TARGET_BRACKET_OPACITY,
      `a ghost (${GHOST_TARGET_OPACITY}) must be fainter than a solid target's bracket (${TARGET_BRACKET_OPACITY})`,
    );

    // And the solid pair keeps phase 3's values, so the numbers above are a naming rather than a
    // retune. Asserted here because a silent opacity change is invisible in every other test.
    assert.equal(TARGET_RING_OPACITY, 0.75);
    assert.equal(TARGET_BRACKET_OPACITY, 0.6);
  });

  test('the playfield rectangle keeps the wireframe’s corner radius and stroke', () => {
    // `Wireframe fact:`, asserted as one so a reader can tell fidelity from invention: these are
    // `01_gameplay_screen.json`'s `corner_radius_px: 12` and `stroke_width_px: 3`.
    assert.equal(PLAYFIELD_CORNER_RADIUS_PX, 12);
    assert.equal(PLAYFIELD_STROKE_PX, 3);

    // A radius larger than half the playfield's shorter side would not be a rounded rectangle at
    // all — Skia clamps it, and the drawn shape would stop matching the contract silently.
    for (const width of SWEEP_CANVAS_WIDTHS) {
      const layout = gameplayLayout(width);
      assert.ok(
        PLAYFIELD_CORNER_RADIUS_PX * 2 < Math.min(layout.playfield.width, layout.playfield.height),
        `${width}px canvas: a ${PLAYFIELD_CORNER_RADIUS_PX} px radius is too large for the playfield`,
      );
    }
  });

  /*
   * The scope guard, made checkable.
   *
   * The milestone's central promise is that this work is *static*: nothing added in milestone 5
   * reads a song time, a judgement or the diagnostics accumulator, because phase 8 owns every
   * beat-synced and event-driven effect. A promise in a doc comment is not checkable, so the two
   * files this milestone added are read from disk and scanned.
   *
   * # Comments are stripped first, and that is not cosmetic
   *
   * `Playfield.tsx`'s header has to *explain* that it reads no song time — which means the file
   * contains the words "songTime" and "Judgement" in prose. A naive scan would therefore fail on
   * the explanation of its own correctness. The stripper below removes block and line comments, and
   * the live-line guard underneath makes a broken stripper fail loudly rather than pass vacuously —
   * the same idiom as the `imports.length > 0` check in `layout.ts`'s test.
   */
  function liveCodeOf(source: string): string {
    const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, '\n');
    return withoutBlocks
      .split('\n')
      .map(line => {
        const index = line.indexOf('//');
        return index === -1 ? line : line.slice(0, index);
      })
      .join('\n');
  }

  test('the new static surface reads no clock, no judgement and no diagnostics', () => {
    const files = ['./Playfield.tsx', './songPalette.ts'] as const;

    // The identifiers that would mean the guard had been broken. Deliberately a short, precise list
    // of *code* names rather than a broad pattern: a false positive here would train the next
    // reader to loosen the test, so it names the things this milestone would actually reach for if
    // it overstepped.
    const forbidden = ['songTime', 'Judgement', 'diagnostics', 'useDerivedValue', 'useFrameCallback', 'useSongClock', 'Clock'];

    // The imports that would bring those in. A type-only import is not exempt: the point is that
    // the module's dependency graph has no route to the session, so even a type reference is a
    // signal that the drawing has started modelling gameplay.
    const forbiddenImports = [
      '@/game/session',
      '@/game/clock',
      '@/game/useSongClock',
      '@/game/diagnostics',
      '@/game/judgement',
    ];

    let liveLines = 0;

    for (const relative of files) {
      const source = readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
      const live = liveCodeOf(source);

      const liveLineCount = live.split('\n').filter(line => line.trim().length > 0).length;
      assert.ok(
        liveLineCount > 10,
        `${relative}: the comment stripper left only ${liveLineCount} live lines — the pattern is ` +
          'wrong, not the file',
      );
      liveLines += liveLineCount;

      for (const specifier of forbiddenImports) {
        assert.equal(
          live.includes(specifier),
          false,
          `${relative} imports ${specifier}; the static surface must not reach the session`,
        );
      }

      for (const identifier of forbidden) {
        const pattern = new RegExp(`\\b${identifier}\\b`);
        assert.equal(
          pattern.test(live),
          false,
          `${relative}: live code mentions \`${identifier}\`; the milestone is static art and must ` +
            'take no song time, judgement or diagnostics input',
        );
      }
    }

    // The guard on the guard: two files of real code were actually read.
    assert.ok(liveLines > 50, `the scope scan saw only ${liveLines} live lines across ${files.length} files`);
  });

  /*
   * The prefix bug cannot come back through a rename.
   *
   * Phase 3's `Playfield` took a lane **count** and drew `layout.lanes.slice(0, rowCount)`, which
   * was only correct while a lane set was a prefix of `LANE_ORDER` — and an arc closing one lane
   * while another opens makes a set that is not. Milestone 4 replaced the count with the set, and
   * this is the guard that the replacement is not undone by a new prop with the old arithmetic
   * inside it: a reviewer who reads "the set is not a prefix" and adds a `prefixLanes` prop slicing
   * `layout.lanes` would get a green typecheck and this red test.
   *
   * Both patterns are scanned in **comment-stripped** live code, and that is load-bearing rather
   * than tidy: `Playfield.tsx`'s own comments explain that there is no `slice(0, rowCount)` any
   * more, so a naive scan would fail on the explanation of the fix.
   */
  test('Playfield’s live code assumes no lane prefix', () => {
    const live = liveCodeOf(readFileSync(fileURLToPath(new URL('./Playfield.tsx', import.meta.url)), 'utf8'));

    assert.equal(
      /\browCount\b/.test(live),
      false,
      'Playfield.tsx mentions `rowCount` in live code. The lane prop is a **set** (`liveLanes`); a ' +
        'count can only be sliced into a prefix of `layout.lanes`, which draws the wrong lanes as ' +
        'soon as one arc closes a lane while another opens one.',
    );
    assert.equal(
      /slice\(0,/.test(live),
      false,
      'Playfield.tsx slices a lane array in live code. There is no prefix to slice: `liveLanes` is ' +
        'the session’s drawn set, in `LANE_ORDER` order, and mapping it is the whole drawing.',
    );
  });
});
