/**
 * Song Select's carousel arithmetic, checked — phase 6, milestone 7.
 *
 * `carousel.ts` holds every number in the carousel that a machine can check: the row pitch, the
 * fan, the snap, the disk's rotation and the cross-fade's weights. This file is what makes those
 * claims true rather than plausible. It is the `pose.test.ts` contract for the same reason: a
 * still frame of a carousel shows a fan, a snap that lands one row too far shows a fan, and an
 * off-by-one between the finger's travel and the rows' travel shows a fan. Only arithmetic read
 * back off the artifact can tell them apart.
 *
 * # What is asserted, and why those things
 *
 * 1. **The transcribed numbers are the wireframe's.** `song_list.style` states `row_height_px`,
 *    `jacket_size_px` and `font_size_px`; `available_difficulty_dots.style` states
 *    `diameter_px` and `gap_px`. Four of those are read back off
 *    `wireframes/04_song_select.json` and compared, and the fan's cap is *re-derived* from two
 *    rects (`song_list.x` and `dj_disk_edge.x`) rather than trusted as a number.
 * 2. **The fan is a fan.** Monotone in `|d|`, symmetric in sign, identity at the selection,
 *    `translateX` never positive, bounded by the derived cap and *reaching* it at the outermost
 *    row, and the opacity floored above zero. A fan that never arrives at its own maximum is a
 *    straight line, which is the failure a screenshot would not report.
 * 3. **Snapping lands where the player expects.** A fine sweep of every offset returns an
 *    integer in range; the four fling cases are chosen to fail the obvious wrong implementation
 *    ("nearest + 1") specifically; and both clamps hold.
 * 4. **The cross-fade is a fade.** The weights sum to 1 at every position and exactly two are
 *    non-zero mid-transition.
 * 5. **The screen ships no placeholder, no fixed canvas and no stand-in copy.** `app/select.tsx`
 *    cannot be imported by Node (it imports `react-native` and the asset registry), so this is
 *    the comment-stripping source scan `menuScreens.test.ts` established — the claims that are
 *    otherwise only eyeballed once and then rot silently.
 *
 * # The guard on the guard
 *
 * Every scan asserts a **minimum** first, and the spec read-back asserts the element was found
 * before comparing against its numbers. A regex broken by a reformat would otherwise pass
 * vacuously over no match at all — the risk `pose.test.ts` names and pays the same price for.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { SONG_IDS } from '@/assets/types';
import { SELECT_LAYOUT } from '@/ui/menuLayout';
import {
  CAROUSEL_FAN_MAX_SHIFT_PX,
  CAROUSEL_FAN_REFERENCE_ROWS,
  CAROUSEL_FLING_VELOCITY_PX_PER_S,
  CAROUSEL_JACKET_PX,
  CAROUSEL_ROW_COUNT,
  CAROUSEL_ROW_FONT_PX,
  CAROUSEL_ROW_OPACITY_MIN,
  CAROUSEL_ROW_PITCH_PX,
  CAROUSEL_SETTLE_MS_MAX,
  CAROUSEL_SETTLE_MS_MIN,
  CAROUSEL_SETTLE_MS_PER_ROW,
  DIFFICULTY_DOT_DIAMETER_PX,
  DIFFICULTY_DOT_GAP_PX,
  DISK_DEG_PER_ROW,
  clampPosition,
  diskRotationDeg,
  jacketOpacity,
  offsetOfRow,
  rowPositionOf,
  rowTransform,
  settleDurationMs,
  settleIndex,
  snapTo,
  stepDifficulty,
} from '@/ui/carousel';

/* -------------------------------------------------------------------------- */
/* The spec, read off disk                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The shape of `04_song_select.json` this file depends on, validated before it is trusted.
 *
 * Deliberately narrow: only the four places a number is compared against. A spec-schema change
 * that moved `style` would otherwise surface as `undefined` compared against `96` — a failure
 * whose message names neither the field nor the file. `readSpec` below names both.
 */
type SpecStyle = {
  row_height_px?: number;
  jacket_size_px?: number;
  font_size_px?: number;
  diameter_px?: number;
  gap_px?: number;
};

type SpecElement = { id: string; style?: SpecStyle };

type Spec = {
  wireframe_id: string;
  canvas: { width: number; height: number };
  elements: SpecElement[];
  layout?: Record<string, unknown>;
};

/** `wireframes/04_song_select.json`, resolved from this module's URL rather than the cwd. */
const SPEC_URL = new URL('../../../wireframes/04_song_select.json', import.meta.url);

const SPEC = JSON.parse(readFileSync(fileURLToPath(SPEC_URL), 'utf8')) as Spec;

/** One spec element by id, failing loudly when it is missing or shapeless. */
function elementOf(id: string): SpecElement {
  const element = SPEC.elements.find(candidate => candidate.id === id);
  assert.ok(element, `04_song_select.json has no element \`${id}\``);
  return element;
}

/** One spec element's `style`, failing loudly when it has none. */
function styleOf(id: string): SpecStyle {
  const element = elementOf(id);
  assert.ok(element.style, `element \`${id}\` has no \`style\``);
  return element.style;
}

/** One `style` field as a number, failing loudly when it is absent or not a number. */
function styleNumber(id: string, field: keyof SpecStyle): number {
  const style = styleOf(id);
  const value = style[field];
  assert.equal(typeof value, 'number', `\`${id}\`.style.${field} is not a number`);
  return value as number;
}

/* -------------------------------------------------------------------------- */
/* 1. The transcribed numbers are the wireframe's                             */
/* -------------------------------------------------------------------------- */

describe('the carousel constants are the wireframe’s own numbers', () => {
  test('the spec is the canvas the numbers are measured on', () => {
    // 1600 × 1000 is the design canvas every menu percentage is a fraction of. A spec whose
    // canvas moved would make every derived design-px number below wrong while still comparing
    // equal to itself.
    assert.equal(SPEC.canvas.width, 1600);
    assert.equal(SPEC.canvas.height, 1000);
    assert.equal(SPEC.wireframe_id, 'song_select');
  });

  test('the row pitch is `song_list.style.row_height_px`', () => {
    assert.equal(CAROUSEL_ROW_PITCH_PX, styleNumber('song_list', 'row_height_px'));
    assert.equal(CAROUSEL_ROW_PITCH_PX, 96);
  });

  test('the jacket is `song_list.style.jacket_size_px`', () => {
    assert.equal(CAROUSEL_JACKET_PX, styleNumber('song_list', 'jacket_size_px'));
    // A jacket taller than its row could not sit inside it, which would be a spec defect
    // rather than a carousel one — so the relation is asserted, not just the value.
    assert.ok(CAROUSEL_JACKET_PX < CAROUSEL_ROW_PITCH_PX, 'the jacket is taller than its row');
  });

  test('the row type is `song_list.style.font_size_px`', () => {
    assert.equal(CAROUSEL_ROW_FONT_PX, styleNumber('song_list', 'font_size_px'));
  });

  test('the availability dots are `available_difficulty_dots.style`', () => {
    assert.equal(DIFFICULTY_DOT_DIAMETER_PX, styleNumber('available_difficulty_dots', 'diameter_px'));
    assert.equal(DIFFICULTY_DOT_GAP_PX, styleNumber('available_difficulty_dots', 'gap_px'));
    // Four dots plus three gaps must fit the box the spec gives them (16 % of 1600 = 256 design
    // px). A dot that grew would push the fourth outside its own element's rect.
    const dotsWidth = 4 * DIFFICULTY_DOT_DIAMETER_PX + 3 * DIFFICULTY_DOT_GAP_PX;
    const boxWidth = (SELECT_LAYOUT.availableDifficultyDots.w / 100) * SPEC.canvas.width;
    assert.ok(
      dotsWidth <= boxWidth,
      `four dots at ${DIFFICULTY_DOT_DIAMETER_PX}px + three gaps do not fit the ${boxWidth}px box (${dotsWidth}px)`,
    );
  });

  test('the row count is the spec’s four rows and the build’s four songs', () => {
    const rows = (elementOf('song_list') as { rows?: unknown[] }).rows;
    assert.ok(Array.isArray(rows), 'song_list has no `rows` array');
    assert.equal(CAROUSEL_ROW_COUNT, rows.length, 'the carousel’s row count is not the spec’s');
    assert.equal(
      CAROUSEL_ROW_COUNT,
      SONG_IDS.length,
      'the carousel’s row count is not the number of songs the build ships',
    );
    assert.equal(CAROUSEL_FAN_REFERENCE_ROWS, CAROUSEL_ROW_COUNT - 1);
  });

  test('the fan’s cap is derived from the list’s and the disk’s own rects', () => {
    // `song_list` starts at x: 14 and `dj_disk_edge` at x: 10, so the fan's whole budget is
    // (14 − 10) % of 1600 = 64 design px: at full travel a row's left edge lands exactly on the
    // disk's left edge and cannot leave the card (whose own x is 9).
    const listPx = (SELECT_LAYOUT.songList.x / 100) * SPEC.canvas.width;
    const diskPx = (SELECT_LAYOUT.djDiskEdge.x / 100) * SPEC.canvas.width;
    const cardPx = (SELECT_LAYOUT.screenCard.x / 100) * SPEC.canvas.width;

    // A tolerance, not equality: `0.14 × 1600 − 0.1 × 1600` is `64.00000000000003` in binary
    // floating point, and the claim being made is about the *relation*, not about a ULP.
    assert.ok(
      Math.abs(CAROUSEL_FAN_MAX_SHIFT_PX - (listPx - diskPx)) < 1e-9,
      `the fan cap is ${CAROUSEL_FAN_MAX_SHIFT_PX}, but the list starts ${listPx - diskPx}px right of the disk`,
    );
    assert.ok(CAROUSEL_FAN_MAX_SHIFT_PX > 0, 'the list does not start right of the disk');
    assert.ok(
      listPx - CAROUSEL_FAN_MAX_SHIFT_PX >= cardPx,
      'the fan carries a row outside the screen card',
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The fan                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * The sweep the fan's assertions walk: every 0.05 rows from the first row to the last, inclusive.
 *
 * Fine enough that a maximum is sampled to within a twentieth of a row, coarse enough to run in
 * no time. `SAMPLE_STEP` is named so a failure message can say which grid disproved it.
 */
const SAMPLE_STEP = 0.05;

/** Every sampled offset in design px, from row 0 to the last row. */
function sweepOffsets(): number[] {
  const offsets: number[] = [];
  const last = CAROUSEL_FAN_REFERENCE_ROWS;
  for (let position = 0; position <= last + 1e-9; position += SAMPLE_STEP) {
    offsets.push(offsetOfRow(position));
  }
  return offsets;
}

describe('the rows fan out from the selection', () => {
  test('the selected row at rest is the identity transform', () => {
    // The plan's own test, and the one case a reader can hold in their head: with no drag, the
    // row at the selection must be drawn exactly where it is laid out.
    const atRest = rowTransform(0, 0);
    assert.equal(atRest.translateX, 0);
    assert.equal(atRest.translateY, 0);
    assert.equal(atRest.scale, 1);
    assert.equal(atRest.rotateDeg, 0);
    assert.equal(atRest.opacity, 1);

    // And the same holds mid-list: the *selected* row is identity at every position, not just
    // at the first. A transform keyed on the index rather than on the distance would pass the
    // assertion above and fail this one.
    for (const position of [1, 2, 3]) {
      const selected = rowTransform(position, offsetOfRow(position));
      assert.equal(selected.translateX, 0, `row ${position} is not at its rest position`);
      assert.equal(selected.scale, 1, `row ${position} is not at full scale`);
      assert.equal(selected.rotateDeg, 0, `row ${position} leans at rest`);
      assert.equal(selected.opacity, 1, `row ${position} is dimmed at rest`);
    }
  });

  test('every row’s vertical position is exactly its distance in pitches', () => {
    // No compression and no overlap: the vertical axis is the spec's `row_height_px` exactly,
    // which is what keeps four rows inside `song_list`'s 420 px box with the level numbers the
    // spec draws in them still readable.
    for (const offset of sweepOffsets()) {
      const position = rowPositionOf(offset);
      for (let index = 0; index < CAROUSEL_ROW_COUNT; index += 1) {
        const transform = rowTransform(index, offset);
        assert.equal(
          transform.translateY,
          (index - position) * CAROUSEL_ROW_PITCH_PX,
          `row ${index} at offset ${offset} is not ${index - position} pitches from the selection`,
        );
      }
    }
  });

  test('the fan is monotone in |d| and symmetric in sign', () => {
    const d = 2;
    const near = rowTransform(1, 0);
    const far = rowTransform(1 + d, 0);

    // Further means further left, smaller, dimmer and more lean.
    assert.ok(far.translateX < near.translateX, 'a further row is not further left');
    assert.ok(far.scale < near.scale, 'a further row is not smaller');
    assert.ok(far.opacity < near.opacity, 'a further row is not dimmer');

    // ...and the two sides of the selection are mirrors in `translateX`, `scale` and `opacity`,
    // and exact negatives in lean. A fan that leaned the same way on both sides would read as a
    // sheet sliding rather than rows fanning about the selection.
    //
    // Compared at **integer** positions, where a row `d` either side of the selection actually
    // exists: row 0 and row 2 mirror about row 1, but rows 0 and 3 mirror about 1.5, which is a
    // drag position rather than a row.
    let pairs = 0;
    for (let position = 0; position < CAROUSEL_ROW_COUNT; position += 1) {
      for (let d = 1; position - d >= 0 && position + d < CAROUSEL_ROW_COUNT; d += 1) {
        const offset = offsetOfRow(position);
        const below = rowTransform(position - d, offset);
        const above = rowTransform(position + d, offset);
        assert.ok(
          Math.abs(below.translateX - above.translateX) < 1e-9,
          `rows ${position - d} and ${position + d} do not share a horizontal offset`,
        );
        assert.ok(
          Math.abs(below.scale - above.scale) < 1e-9,
          `rows ${position - d} and ${position + d} do not share a scale`,
        );
        assert.ok(
          Math.abs(below.opacity - above.opacity) < 1e-9,
          `rows ${position - d} and ${position + d} do not share an opacity`,
        );
        assert.ok(
          Math.abs(below.rotateDeg + above.rotateDeg) < 1e-9,
          `rows ${position - d} and ${position + d} do not lean in opposite directions`,
        );
        assert.ok(above.rotateDeg > 0 && below.rotateDeg < 0, 'a row does not lean away from the selection');
        pairs += 1;
      }
    }
    // The guard: with four rows, the only rows that have a mirror on *both* sides of the same
    // row are 1 and 2 — row 0's +1 mirror is row 2 but its −1 does not exist. So two pairs:
    // 0↔2 about row 1, and 1↔3 about row 2. A loop that never ran would pass every assertion
    // above, which is why the count is asserted rather than assumed.
    assert.equal(pairs, 2, `only ${pairs} mirrored pairs were compared`);
  });

  test('translateX is never positive, and reaches its cap at the outermost row', () => {
    let furthest = 0;
    for (const offset of sweepOffsets()) {
      for (let index = 0; index < CAROUSEL_ROW_COUNT; index += 1) {
        const { translateX } = rowTransform(index, offset);
        assert.ok(translateX <= 0, `row ${index} at offset ${offset} slides right (${translateX})`);
        assert.ok(
          translateX >= -CAROUSEL_FAN_MAX_SHIFT_PX,
          `row ${index} at offset ${offset} slides past the disk (${translateX})`,
        );
        furthest = Math.min(furthest, translateX);
      }
    }

    // The bound is *reached*: the first row with the list dragged to the last row is a full
    // three rows from the selection, and that is the cap. A fan that only ever got most of the
    // way there would pass the bounds assertion above and read as a straight line on a phone.
    assert.ok(
      Math.abs(furthest + CAROUSEL_FAN_MAX_SHIFT_PX) < 1e-9,
      `the fan reaches ${furthest} of its ${-CAROUSEL_FAN_MAX_SHIFT_PX} cap`,
    );
  });

  test('a receded row’s opacity never reaches zero', () => {
    // A row at zero opacity is still tappable and cannot be seen — the worst of both. The floor
    // is what keeps "further away" a depth cue instead of a disappearance.
    assert.ok(CAROUSEL_ROW_OPACITY_MIN > 0, 'the opacity floor is zero');
    for (const offset of sweepOffsets()) {
      for (let index = 0; index < CAROUSEL_ROW_COUNT; index += 1) {
        const { opacity } = rowTransform(index, offset);
        assert.ok(
          opacity > 0 && opacity <= 1,
          `row ${index} at offset ${offset} has opacity ${opacity}`,
        );
        assert.ok(
          opacity >= CAROUSEL_ROW_OPACITY_MIN - 1e-9,
          `row ${index} at offset ${offset} dims below the floor`,
        );
      }
    }
  });

  test('the disk rotates one constant angle per row of travel', () => {
    assert.equal(diskRotationDeg(0), 0);
    assert.equal(diskRotationDeg(offsetOfRow(1)), DISK_DEG_PER_ROW);
    assert.equal(diskRotationDeg(offsetOfRow(-1)), -DISK_DEG_PER_ROW);
    // Proportional, so the disk *is* the list's position drawn another way rather than a second
    // animation that could drift out of step with it.
    assert.ok(Math.abs(diskRotationDeg(offsetOfRow(2)) - 2 * DISK_DEG_PER_ROW) < 1e-9);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Snapping                                                                */
/* -------------------------------------------------------------------------- */

describe('the drag snaps to a row', () => {
  test('every position in a fine sweep settles to an integer inside the list', () => {
    for (const velocity of [-2000, -100, 0, 100, 2000]) {
      for (let position = -1; position <= CAROUSEL_ROW_COUNT; position += 0.01) {
        const settled = snapTo(position, velocity, CAROUSEL_ROW_COUNT);
        assert.ok(Number.isInteger(settled), `snapTo(${position}, ${velocity}) returned ${settled}`);
        assert.ok(settled >= 0 && settled < CAROUSEL_ROW_COUNT, `snapTo(${position}) left the list`);
      }
    }
  });

  test('below the fling threshold the nearest row wins', () => {
    const slow = CAROUSEL_FLING_VELOCITY_PX_PER_S - 1;
    assert.equal(snapTo(1.2, slow, 4), 1);
    assert.equal(snapTo(1.4, slow, 4), 1);
    assert.equal(snapTo(1.6, slow, 4), 2);
    assert.equal(snapTo(1.8, slow, 4), 2);
  });

  test('an exact tie goes to the direction of travel', () => {
    // A dead 0.5 has no direction, so forward is the honest answer; either way it must be one of
    // the two neighbours and never a third row.
    assert.equal(snapTo(1.5, 0.0001, 4), 2);
    assert.equal(snapTo(1.5, -0.0001, 4), 1);
    assert.equal(snapTo(1.5, 0, 4), 2);
  });

  test('a fling advances exactly one row, and never two', () => {
    /*
     * The four cases that fail a "nearest + 1" implementation, which double-counts the bias:
     * a fling from a position already most of the way to the next row must still land on the
     * *next* row, not the one after it.
     */
    const fling = CAROUSEL_FLING_VELOCITY_PX_PER_S;

    // From 1.4 → 2, not 3.
    assert.equal(snapTo(1.4, fling, 4), 2, 'a rightward fling from 1.4 overshot');
    // From 1.6 → 2, not 3: the fling is measured from floor(position), so the extra 0.1 of drag
    // does not buy a second row.
    assert.equal(snapTo(1.6, fling, 4), 2, 'a rightward fling from 1.6 overshot');
    // From 0.0 → 1, so a fling works from a dead rest position too.
    assert.equal(snapTo(0, fling, 4), 1, 'a rightward fling from rest did not advance');
    // From 2.6 with a leftward fling → 2, measured from ceil(position).
    assert.equal(snapTo(2.6, -fling, 4), 2, 'a leftward fling from 2.6 overshot');
    // From 1.0 leftward, floor is 1 and ceil is 1, so the answer is 0.
    assert.equal(snapTo(1, -fling, 4), 0, 'a leftward fling from a whole row did not advance');
  });

  test('a fling clamps at both ends instead of running off the list', () => {
    const fling = CAROUSEL_FLING_VELOCITY_PX_PER_S;
    // From the first row a leftward fling stays put — four rows, no loop.
    assert.equal(snapTo(0, -fling, 4), 0);
    // From the last row a rightward fling stays put.
    assert.equal(snapTo(3, fling, 4), 3);
    // And a drag that has already left the list is clamped before it is snapped.
    assert.equal(snapTo(-2, -fling, 4), 0);
    assert.equal(snapTo(9, fling, 4), 3);
  });

  test('settleIndex is identity in range, clamped outside it, and always an integer', () => {
    for (let index = 0; index < CAROUSEL_ROW_COUNT; index += 1) {
      assert.equal(settleIndex(index, CAROUSEL_ROW_COUNT), index);
    }
    assert.equal(settleIndex(-1, 4), 0);
    assert.equal(settleIndex(-100, 4), 0);
    assert.equal(settleIndex(4, 4), 3);
    assert.equal(settleIndex(100, 4), 3);
    // A fractional index is rounded rather than truncated: `Math.trunc` would land a 1.9 on 1,
    // which is a row away from where the drag ended.
    assert.equal(settleIndex(1.9, 4), 2);
    assert.equal(settleIndex(1.4, 4), 1);
    assert.equal(settleIndex(Number.NaN, 4), 0);
  });

  test('clampPosition holds a drag inside the list', () => {
    assert.equal(clampPosition(-5, 4), 0);
    assert.equal(clampPosition(0, 4), 0);
    assert.equal(clampPosition(1.5, 4), 1.5);
    assert.equal(clampPosition(3, 4), 3);
    assert.equal(clampPosition(9, 4), 3);
    assert.equal(clampPosition(Number.NaN, 4), 0);
  });

  test('a settle’s duration is proportional to the distance and stays in its bounds', () => {
    // The constants exist so the screen's `withTiming` call has no numbers of its own. A settle
    // that was constant in time would make a two-row snap feel identical to a one-row one.
    assert.ok(CAROUSEL_SETTLE_MS_MIN > 0, 'a settle could be instantaneous');
    assert.ok(CAROUSEL_SETTLE_MS_MAX >= CAROUSEL_SETTLE_MS_MIN, 'the settle bounds are inverted');

    assert.equal(settleDurationMs(1, 1), CAROUSEL_SETTLE_MS_MIN);
    assert.equal(settleDurationMs(0, 0), CAROUSEL_SETTLE_MS_MIN);

    const oneRow = settleDurationMs(0, 1);
    const twoRows = settleDurationMs(0, 2);
    assert.ok(twoRows > oneRow, 'a two-row settle is not slower than a one-row settle');

    const far = settleDurationMs(0, CAROUSEL_ROW_COUNT - 1);
    assert.ok(far <= CAROUSEL_SETTLE_MS_MAX, `a full-list settle takes ${far}ms`);
    assert.equal(far, CAROUSEL_SETTLE_MS_MAX, 'the ceiling is not the one a full-list settle uses');

    for (let position = 0; position <= 3; position += 0.25) {
      for (let index = 0; index < CAROUSEL_ROW_COUNT; index += 1) {
        const ms = settleDurationMs(position, index);
        assert.ok(
          ms >= CAROUSEL_SETTLE_MS_MIN && ms <= CAROUSEL_SETTLE_MS_MAX,
          `settleDurationMs(${position}, ${index}) = ${ms} is outside its bounds`,
        );
      }
    }

    // The per-row constant is what the two bounds are made of, so a settle of exactly two rows
    // must be twice it when that is inside the bounds.
    assert.equal(settleDurationMs(0, 2), 2 * CAROUSEL_SETTLE_MS_PER_ROW);
  });
});

/* -------------------------------------------------------------------------- */
/* 3b. The difficulty arrows                                                   */
/* -------------------------------------------------------------------------- */

describe('the difficulty arrows step along the strip they are drawn on', () => {
  const TIERS = 4;

  test('right moves one tier harder and left one tier easier', () => {
    // The reported defect in one assertion: the old chevron pointed left and called "next".
    assert.equal(stepDifficulty(0, 1, TIERS), 1, 'right did not move one tier harder');
    assert.equal(stepDifficulty(2, 1, TIERS), 3, 'right did not move one tier harder');
    assert.equal(stepDifficulty(1, -1, TIERS), 0, 'left did not move one tier easier');
    assert.equal(stepDifficulty(3, -1, TIERS), 2, 'left did not move one tier easier');
  });

  test('both ends wrap, so neither arrow is ever a dead control', () => {
    assert.equal(stepDifficulty(0, -1, TIERS), TIERS - 1, 'left from the easiest tier did not wrap');
    assert.equal(stepDifficulty(TIERS - 1, 1, TIERS), 0, 'right from the hardest tier did not wrap');
  });

  test('four steps either way return to the start, and every answer is in range', () => {
    for (let index = 0; index < TIERS; index += 1) {
      for (const step of [-1, 1] as const) {
        let at = index;
        for (let n = 0; n < TIERS; n += 1) {
          at = stepDifficulty(at, step, TIERS);
          assert.ok(Number.isInteger(at) && at >= 0 && at < TIERS, `step landed on ${at}`);
        }
        assert.equal(at, index, `four ${step === 1 ? 'right' : 'left'} steps did not return to ${index}`);
      }
    }
  });

  test('a step is monotone until it wraps, and never skips a tier', () => {
    for (let index = 0; index < TIERS - 1; index += 1) {
      assert.equal(stepDifficulty(index, 1, TIERS), index + 1);
      assert.equal(stepDifficulty(index + 1, -1, TIERS), index);
    }
  });

  test('an unmeasurable index or an empty strip answers 0 rather than NaN', () => {
    assert.equal(stepDifficulty(Number.NaN, 1, TIERS), 0);
    assert.equal(stepDifficulty(0, 1, 0), 0);
    assert.equal(stepDifficulty(-5, 1, TIERS), 1, 'a negative index is clamped before it steps');
    assert.equal(stepDifficulty(99, 1, TIERS), 0, 'an out-of-range index is clamped before it steps');
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The cross-fade                                                          */
/* -------------------------------------------------------------------------- */

describe('the preview jacket cross-fades', () => {
  test('the weights sum to 1 at every position', () => {
    // Load-bearing: a preview that dimmed mid-drag would look like a bug in the artwork rather
    // than a transition, because the card behind it does not change.
    for (let position = 0; position <= CAROUSEL_ROW_COUNT - 1; position += 0.01) {
      let sum = 0;
      for (let index = 0; index < CAROUSEL_ROW_COUNT; index += 1) {
        sum += jacketOpacity(index, offsetOfRow(position));
      }
      assert.ok(
        Math.abs(sum - 1) < 1e-9,
        `the jacket weights at position ${position} sum to ${sum}`,
      );
    }
  });

  test('exactly one jacket is visible at rest, and it is the selected one', () => {
    for (let selected = 0; selected < CAROUSEL_ROW_COUNT; selected += 1) {
      for (let index = 0; index < CAROUSEL_ROW_COUNT; index += 1) {
        const weight = jacketOpacity(index, offsetOfRow(selected));
        assert.equal(weight === 0 || weight === 1, true, `jacket ${index} is partly faded at rest`);
        assert.equal(weight, index === selected ? 1 : 0, `jacket ${index} is not at its rest weight`);
      }
    }
  });

  test('exactly two jackets are visible mid-transition', () => {
    // The shape of a tent function, and what a cross-fade means: never three (which would fade
    // through a song nobody selected) and never one (which would be a cut, not a fade).
    let checked = 0;
    for (let position = 0.01; position <= CAROUSEL_ROW_COUNT - 1 - 0.01; position += 0.01) {
      const visible = [];
      for (let index = 0; index < CAROUSEL_ROW_COUNT; index += 1) {
        if (jacketOpacity(index, offsetOfRow(position)) > 0) visible.push(index);
      }
      assert.equal(
        visible.length,
        2,
        `position ${position.toFixed(2)} shows ${visible.length} jackets (${visible.join(', ')})`,
      );
      // ...and they are adjacent, which is what makes it a fade between neighbours.
      assert.equal(visible[1], visible[0] + 1, 'the two visible jackets are not adjacent');
      checked += 1;
    }
    assert.ok(checked > 200, `only ${checked} positions were checked — the sweep is broken`);
  });

  test('the fade is linear across the crossing', () => {
    // At a quarter of the way from row 1 to row 2, row 1 holds 0.75 and row 2 holds 0.25. A
    // weight that lagged the position would make the fade finish after the drag did.
    const quarter = offsetOfRow(1.25);
    assert.ok(Math.abs(jacketOpacity(1, quarter) - 0.75) < 1e-9);
    assert.ok(Math.abs(jacketOpacity(2, quarter) - 0.25) < 1e-9);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The module is pure, and the screen ships no stand-in                    */
/* -------------------------------------------------------------------------- */

/** A source file's live code: block comments, then line comments, removed. */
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

/** `app/select.tsx`, resolved from this module's URL. */
const SELECT_URL = new URL('../../app/select.tsx', import.meta.url);
const CAROUSEL_URL = new URL('./carousel.ts', import.meta.url);

const SELECT_SOURCE = readFileSync(fileURLToPath(SELECT_URL), 'utf8');
const CAROUSEL_SOURCE = readFileSync(fileURLToPath(CAROUSEL_URL), 'utf8');

const SELECT = liveCodeOf(SELECT_SOURCE);
const CAROUSEL = liveCodeOf(CAROUSEL_SOURCE);

describe('carousel.ts stays loadable by Node', () => {
  test('it imports nothing, which is what makes it testable', () => {
    // The whole reason this module exists apart from the screen: a file importing
    // `react-native` or Skia cannot be loaded by `node --test`, and the carousel's arithmetic
    // is exactly the thing a device cannot prove.
    const imports = CAROUSEL.match(/^\s*import\b/gm) ?? [];
    assert.deepEqual(imports, [], 'carousel.ts has an import; it must stay dependency-free');
    // The guard: the stripper has to have left real code behind for the scan above to mean
    // anything.
    const liveLines = CAROUSEL.split('\n').filter(line => line.trim().length > 0).length;
    assert.ok(liveLines > 50, `carousel.ts stripped to ${liveLines} live lines — stripper broken?`);
  });

  test('every function a component calls on the UI runtime is a worklet', () => {
    // The `pose.ts` contract: the directive is inert under `tsx`, so the same file is both the
    // test's definition and the worklet's. A function the screen calls from `useDerivedValue`
    // without it throws on the UI runtime and works in this test — the silent failure.
    const workletFunctions = [
      'rowTransform',
      'diskRotationDeg',
      'jacketOpacity',
      'snapTo',
      'settleIndex',
      'clampPosition',
      'rowPositionOf',
      'offsetOfRow',
      'settleDurationMs',
    ];

    for (const name of workletFunctions) {
      const body = CAROUSEL.match(new RegExp(`function ${name}\\([^)]*\\)[^{]*\\{([\\s\\S]*?)\\n\\}`));
      assert.ok(body, `${name} is not defined as a top-level function`);
      assert.ok(
        /'worklet';/.test(body![1]),
        `${name} has no 'worklet' directive, but carousel.ts's header says it is called on the UI runtime`,
      );
    }
  });
});

describe('Song Select ships no stand-in and no fixed canvas', () => {
  test('the stripped source is substantial, so the scans below mean something', () => {
    assert.ok(SELECT.length > 2000, `app/select.tsx stripped to ${SELECT.length} chars — stripper broken?`);
  });

  test('no placeholder text reached the screen', () => {
    /*
     * `preview_song_name` is literally `"SONG NAME"`, `preview_artist` is `"Artist"` and the three
     * unselected rows are `~~~` / `~~`. A bracketed-caps scan (the `menuScreens.test.ts` pattern)
     * would miss every one of them, because none is bracketed — so this names the spec's
     * placeholders directly. The screen draws `SONGS[id].meta.title` / `.artist` instead.
     */
    for (const placeholder of ['SONG NAME', '~~~', 'phase 6 replaces', 'phase 3']) {
      assert.ok(
        !SELECT.includes(placeholder),
        `app/select.tsx still ships the placeholder \`${placeholder}\``,
      );
    }
  });

  test('no literal 1600 and no spread of a layout Pct', () => {
    // `menuRect` takes the canvas it is actually drawing on. A `1600` here would typecheck and be
    // wrong on any stage that is not the 16:10 reference, and a `...SELECT_LAYOUT.x` spread
    // typechecks while landing every box at the stage's top-left.
    assert.ok(!/\b1600\b/.test(SELECT), 'app/select.tsx hard-codes the 1600-px canvas');
    assert.ok(!/\.\.\.[A-Z_]+_LAYOUT\./.test(SELECT), 'app/select.tsx spreads a layout Pct into a style');
    assert.ok(!/bounds_pct/.test(SELECT), 'app/select.tsx reads a wireframe field directly');
  });

  test('every rect comes through menuRect, from the milestone-1 table', () => {
    assert.ok(/SELECT_LAYOUT/.test(SELECT), 'app/select.tsx does not use SELECT_LAYOUT');
    assert.ok(
      /import \{[^}]*menuRect[^}]*\} from '@\/ui\/menuLayout'/.test(SELECT),
      'app/select.tsx does not import menuRect',
    );
    const calls = SELECT.match(/menuRect\(/g) ?? [];
    assert.ok(calls.length >= 8, `app/select.tsx calls menuRect only ${calls.length} time(s)`);
  });

  test('the levels and the availability answer come from the chart, not from a table', () => {
    // Both survived from the phase-3/5 screen deliberately: `formatLevel` prints the header of the
    // chart that is about to be played, and `chartFor` is the same query `/game` uses. A rewrite
    // that printed `SONG_LEVELS` directly would look identical on all sixteen shipped pairs and
    // would be a second source of truth.
    assert.ok(/formatLevel\(/.test(SELECT), 'the medallions no longer print the chart’s level');
    assert.ok(/chartFor\(/.test(SELECT), 'the availability answer no longer comes from chartFor');
    assert.ok(/SONG_LEVELS/.test(SELECT), 'the documented fallback for a chartless pair is gone');
  });

  test('Begin navigates with the selected pair', () => {
    assert.ok(
      /\/game\?song=\$\{songId\}&difficulty=\$\{difficulty\}/.test(SELECT),
      'Begin does not carry the selected song and difficulty to /game',
    );
  });

  test('the screen owns no audio and no transitions', () => {
    // `MenuBgmHost` in `app/_layout.tsx` is the single owner of the menu loop (decision 8), and
    // `/select` is already in `MENU_BGM_ROUTES` — a screen that started its own player would
    // restart the loop on every visit and create a second native player.
    for (const forbidden of ['startMenuBgm', 'createAudioPlayer', 'expo-audio']) {
      assert.ok(!SELECT.includes(forbidden), `app/select.tsx reaches for ${forbidden}`);
    }
  });

  test('the difficulty selector hangs outside the card it must not be clipped by', () => {
    /*
     * `difficulty_selector` is at `x: 81` and `screen_card` ends at `78`, and nothing else on this
     * screen hangs outside the card. `MenuCard` clips its children (`overflow: 'hidden'`), so a
     * selector rendered as a child would be cut off at the card's edge and nothing would fail —
     * the check for that is here because no type checks a component tree.
     */
    const cardEnd = SELECT_LAYOUT.screenCard.x + SELECT_LAYOUT.screenCard.w;
    assert.ok(
      SELECT_LAYOUT.difficultySelector.x > cardEnd,
      'the difficulty selector is inside the card, so this test is asserting nothing',
    );
    assert.ok(!/MenuCard[^>]*>\s*\{?[^<]*DifficultySelector/s.test(SELECT), 'the selector is a child of the card');
  });

  test('the disk is drawn under the rows and cannot eat a drag', () => {
    // A receding row is *supposed* to overlap the disk's edge, so the disk is painted first; and
    // a decorative Skia node that answered touches would steal every drag near the left edge.
    assert.ok(/pointerEvents="none"/.test(SELECT), 'no layer on this screen is touch-transparent');
    assert.ok(
      /accessibilityElementsHidden/.test(SELECT) && /importantForAccessibility="no-hide-descendants"/.test(SELECT),
      'the disk art is not hidden from a screen reader',
    );
  });

  test('a drag is vertical-only and taps still reach a row', () => {
    // `onStartShouldSetResponder: () => true` would swallow every row tap (the lesson
    // `VolumeSlider`'s header records). The claim is two conditions: more vertical than
    // horizontal, and past a minimum. `GameSurface` is the app's raw-responder precedent.
    assert.ok(/onMoveShouldSetResponder/.test(SELECT), 'the list has no move-responder');
    assert.ok(/onResponderRelease/.test(SELECT), 'a drag has no release');
    assert.ok(/onResponderTerminate/.test(SELECT), 'a taken-away drag would leave the fan mid-move');
    assert.ok(!/onStartShouldSetResponder/.test(SELECT), 'the list claims every touch, so row taps cannot land');
  });

  test('no per-frame value reaches React state', () => {
    // The bug `app/home.tsx`'s header was written to avoid: a 60 Hz drag lifted into `useState`
    // re-renders four rows per frame. The continuous position is a shared value; only the settled
    // index is React state.
    const stateful = SELECT.match(/useState\(/g) ?? [];
    assert.ok(stateful.length <= 3, `app/select.tsx holds ${stateful.length} React states; the drag must not be one`);
    assert.ok(/useSharedValue\(/.test(SELECT), 'the drag position is not a shared value');
  });
});
