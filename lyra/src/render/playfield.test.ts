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
import { NOTE_TYPES, SKIN_IDS } from '@/assets/types';
import {
  LANES,
  gameplayLayout,
  hitTargetCentre,
  laneAngleDeg,
  laneLength,
  laneUnitOutward,
  type Lane,
} from '@/game/geometry';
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
 * 2027 is not enough on its own: at `CULL_MAX_PROGRESS = 1.2` the widest frame cleared the edge
 * by 0.15 px there and was 6.09 px *outside* at 2166, because the overshoot past the target is a
 * fraction of a lane and the lane grows with the canvas. Two widths of {1600, 2027} would have
 * gone green on a build that clips a note on the phone. 2166 is here to make that visible, and
 * the bound in `layout.ts` was re-derived until all three passed.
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
