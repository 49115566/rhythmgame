/**
 * The Start screen's logo lockup — the arithmetic behind "the title and description breach the
 * cloud's bottom and right edges".
 *
 * `app/index.tsx` imports React Native and Skia, so `tsx --test` cannot load it; the geometry lives
 * in `startLayout.ts` for that reason (`stageMetrics.ts`'s split). This file proves four things,
 * and the first two are the defect stated as a measurement:
 *
 * 1. **The blob's extents are measured from the path, not assumed.** The path is authored in a
 *    608 × 270 box but only reaches 328 × 178 of it; the whole bug is that the word was centred on
 *    the box instead of the drawing.
 * 2. **The word column is inside the drawn blob at every stage size** — the wordmark's height, the
 *    tagline's height and the gap between them all fit `inner`, and the column's width is inside
 *    the blob's width.
 * 3. **The word cannot exceed its advance budget**, which is how a font size computed from height
 *    alone would still overflow a narrow box.
 * 4. **A wider stage does not distort the blob** — the fit is uniform, so the cloud's aspect is the
 *    path's aspect at every box shape.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  LOGO_CLOUD_PATH,
  LOGO_CLOUD_STROKE_PX,
  WORD_ADVANCE_EM,
  lockupTextHeight,
  logoLockup,
  pathExtents,
} from './startLayout';
import { START_LAYOUT } from './menuLayout';
import type { StageBox } from './menuLayout';

/* -------------------------------------------------------------------------- */
/* 1. The measured path                                                       */
/* -------------------------------------------------------------------------- */

describe('the cloud is where the path says it is', () => {
  test('the extents are 328 × 178, not the authored 608 × 270 box', () => {
    // The numbers are the defect: every `logo_cloud` rect is 608 × 270 on the reference canvas, so
    // fitting and centring against the box put the word 78 design px right and 28 below the blob's
    // own centre.
    const extents = pathExtents(LOGO_CLOUD_PATH);
    assert.equal(extents.minX, 62);
    assert.equal(extents.maxX, 390);
    assert.equal(extents.minY, 18);
    assert.equal(extents.maxY, 196);
    assert.equal(extents.width, 328);
    assert.equal(extents.height, 178);
  });

  test('the extents are strictly inside the authored box', () => {
    // If a future edit made the path fill its box, this test would be telling the next reader that
    // the "drawn vs authored" distinction is now empty — which is information, not a failure.
    const extents = pathExtents(LOGO_CLOUD_PATH);
    assert.ok(extents.minX > 0 && extents.maxX < 608, 'the blob spans the authored box in x');
    assert.ok(extents.minY > 0 && extents.maxY < 270, 'the blob spans the authored box in y');
  });

  test('a relative-command path reads the same as its absolute spelling', () => {
    // The reader handles `l`, `v`, `h` and `c`; a path that only used absolute commands would not
    // exercise them, and a reader that silently mis-adds a relative delta would pass this file
    // everywhere else.
    assert.deepEqual(pathExtents('M0 0l10 0v10h-10z'), {
      minX: 0,
      minY: 0,
      maxX: 10,
      maxY: 10,
      width: 10,
      height: 10,
    });
  });

  test('a path with no coordinates is an error, not a zero-size blip', () => {
    assert.throws(() => pathExtents('Z'), /visits no point/);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The fit                                                                 */
/* -------------------------------------------------------------------------- */

/** The stage boxes a phone actually produces, plus the reference canvas's own rect. */
function stageBoxes(): StageBox[] {
  // `menuRect(logoCloud, canvas, scale)` for four stage shapes. Rather than re-implementing
  // `menuRect`, these are the resulting boxes: 16:10 reference, a 19.5:9 phone, a squat box and a
  // tall box. The percentages are constants of the spec and are not under test here.
  return [
    { left: 432, top: 320, width: 608, height: 270 },
    { left: 400, top: 260, width: 844, height: 375 },
    { left: 0, top: 0, width: 300, height: 300 },
    { left: 20, top: 10, width: 200, height: 500 },
  ];
}

describe('the lockup fits inside the blob that is drawn', () => {
  test('the blob keeps the path aspect at every box shape', () => {
    const extents = pathExtents(LOGO_CLOUD_PATH);
    const pathAspect = extents.width / extents.height;

    for (const box of stageBoxes()) {
      const layout = logoLockup(box);
      assert.ok(Math.abs(layout.blob.width / layout.blob.height - pathAspect) < 1e-9, 'the blob is distorted');
    }
  });

  test('the blob is centred in the box it is given', () => {
    for (const box of stageBoxes()) {
      const layout = logoLockup(box);
      const leftGap = layout.blob.left - box.left;
      const rightGap = box.left + box.width - (layout.blob.left + layout.blob.width);
      const topGap = layout.blob.top - box.top;
      const bottomGap = box.top + box.height - (layout.blob.top + layout.blob.height);
      assert.ok(Math.abs(leftGap - rightGap) < 1e-9, 'the blob is not centred horizontally');
      assert.ok(Math.abs(topGap - bottomGap) < 1e-9, 'the blob is not centred vertically');
    }
  });

  test('the word and tagline column fits inside the blob', () => {
    // The reported defect, as an inequality. `inner` is the blob inset by half the stroke, so this
    // is "the text clears the outline" rather than "the text clears the extents".
    for (const box of stageBoxes()) {
      const layout = logoLockup(box);
      assert.ok(
        lockupTextHeight(layout) <= layout.inner.height + 1e-9,
        `text column ${lockupTextHeight(layout)} exceeds the blob's ${layout.inner.height}`,
      );
      assert.ok(layout.wordFontSize > 0, 'the word was sized to nothing');
    }
  });

  test('the word cannot exceed its advance budget', () => {
    // Width and height are independent constraints; a font sized only from height overflows a
    // narrow box. The budget is the ceiling, so this holds at every shape by construction — and
    // the test is what keeps a future edit from dropping the width term.
    for (const box of stageBoxes()) {
      const layout = logoLockup(box);
      assert.ok(
        layout.wordFontSize * WORD_ADVANCE_EM <= layout.inner.width + 1e-9,
        `the word needs ${layout.wordFontSize * WORD_ADVANCE_EM} of a ${layout.inner.width} box`,
      );
    }
  });

  test('the whole text column is horizontally inside the blob', () => {
    for (const box of stageBoxes()) {
      const layout = logoLockup(box);
      const columnLeft = layout.blob.left + (layout.blob.width - layout.wordFontSize * WORD_ADVANCE_EM) / 2;
      assert.ok(columnLeft >= layout.inner.left - 1e-9, 'the word starts left of the blob');
      assert.ok(
        columnLeft + layout.wordFontSize * WORD_ADVANCE_EM <= layout.inner.left + layout.inner.width + 1e-9,
        'the word ends right of the blob',
      );
    }
  });

  test('a zero-sized box is a zero-sized layout, not a NaN', () => {
    const layout = logoLockup({ left: 0, top: 0, width: 0, height: 0 });
    assert.equal(layout.blobScale, 0);
    assert.equal(layout.wordFontSize, 0);
    assert.ok(Number.isFinite(layout.inner.width));
  });

  test('the transform replays the fit, so the path’s min corner lands on the blob', () => {
    // The canvas draws from the path's own coordinates, so the translation has to place
    // `extents.minX/minY` at the blob's top-left. Box-relative, which is what Skia's group wants.
    for (const box of stageBoxes()) {
      const layout = logoLockup(box);
      const extents = pathExtents(LOGO_CLOUD_PATH);
      const drawnMinX = layout.translate.x + extents.minX * layout.blobScale;
      const drawnMinY = layout.translate.y + extents.minY * layout.blobScale;
      assert.ok(Math.abs(drawnMinX - (layout.blob.left - box.left)) < 1e-9, 'x translation');
      assert.ok(Math.abs(drawnMinY - (layout.blob.top - box.top)) < 1e-9, 'y translation');
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The screen's rects are still the spec's                                 */
/* -------------------------------------------------------------------------- */

describe('the layout module changes no wireframe value', () => {
  test('the spec rect is narrower than the authored blob box, which is the bug', () => {
    // The box the screen hands the lockup is 38 % × 27 %; on the reference canvas that is
    // 608 × 270, and it is preserved. What changed is *inside* the box.
    assert.equal(START_LAYOUT.logoCloud.w, 38);
    assert.equal(START_LAYOUT.logoCloud.h, 27);
  });

  test('the stroke is a real width, because the inset depends on it', () => {
    assert.ok(LOGO_CLOUD_STROKE_PX > 0);
  });
});
