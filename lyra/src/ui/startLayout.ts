/**
 * The Start screen's logo lockup and its stage — the arithmetic, out of the component.
 *
 * `app/index.tsx` imports React Native and Skia, so `tsx --test` cannot load it. `stageMetrics.ts`
 * moved out of `DesignStage.tsx` for the same reason and `glyphMetrics.ts` out of `IconButton.tsx`;
 * this is the third instance of one convention, and it is what lets `startLayout.test.ts` prove
 * the thing the player reported:
 *
 * > the startup page title and description breach the cloud borders on the bottom and right.
 *
 * # Why they breached it, in one paragraph
 *
 * `LOGO_CLOUD_PATH` is authored in a **608 × 270** box, but its coordinates only reach
 * `x 62…390, y 18…196` — a `328 × 178` drawing in that box's upper-left area. The screen fitted the
 * blob with a uniform scale against the box (correct) and then centred the word on the **box**
 * (wrong): the word sat on (304, 135) while the blob's own centre is (226, 107), so the right-hand
 * letters and the tagline under them hung off the cloud. The invariant this module states instead
 * is the one the player can see: **the word is laid out inside the blob that is actually drawn.**
 *
 * The drawn rect is therefore *derived* from the path — {@link pathExtents} parses the same string
 * the canvas draws — so there is no second number that could disagree with the drawing. That is the
 * repository's one-derivation rule applied to a path: the extents are a measured fact, not a
 * constant someone retypes.
 *
 * # The font is sized from the drawn cloud, not from `font_size_px: 54`
 *
 * `06_start_screen.json` gives the placeholder `[LOGO]` a 54 design px font on the 1600 × 1000
 * reference canvas. The word drawn is `lyra`, four lowercase letters with tracking, and the box it
 * has to fit is the cloud's own. So the size is a fraction of the cloud's inner height, clamped by
 * its width through a deliberately generous advance budget — {@link WORD_ADVANCE_EM}. A word that
 * cannot exceed its cloud is the whole requirement; the budget is what makes that a computed fact
 * rather than a hope about the system font's metrics.
 *
 * No React, no React Native, no Skia: this file is loadable by `tsx --test`.
 */

import type { StageBox } from './menuLayout';

/* -------------------------------------------------------------------------- */
/* The path                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The cloud blob, in design px — the shape `06_start_screen.json#logo_cloud` describes as "a large
 * cloud-shaped blob drawn with a bumpy outline".
 *
 * One closed path with six lobes, authored in a 608 × 270 box (the `logoCloud` rect's own size on
 * the reference canvas). It deliberately does **not** fill that box; {@link pathExtents} measures
 * where it actually lands, and the screen draws and lays out against that measurement.
 */
export const LOGO_CLOUD_PATH =
  'M 150 196 ' +
  'C 96 196 62 166 62 128 C 62 96 84 74 112 70 ' +
  'C 118 40 148 18 182 18 C 212 18 236 34 248 58 ' +
  'C 262 44 284 40 302 48 C 326 58 338 82 334 106 ' +
  'C 366 112 390 138 390 168 C 390 184 384 196 372 196 ' +
  'Z';

/** The blob's outline weight, in design px — `stroke_width_px` for a lit neon edge. */
export const LOGO_CLOUD_STROKE_PX = 4;

/* -------------------------------------------------------------------------- */
/* Measuring a path                                                           */
/* -------------------------------------------------------------------------- */

/** A path's axis-aligned extents, in the path's own units. */
export type PathExtents = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly width: number;
  readonly height: number;
};

/**
 * The extents of an SVG path's **coordinates**.
 *
 * A deliberately small reader for the vocabulary this repository's authored paths use — `M L H V
 * C S A Z`, absolute and relative. It reads coordinate arguments and skips the ones that are not
 * coordinates (`A`'s radii, rotation and flags), and it includes control points, because a control
 * point outside the drawing is still a point the curve is pulled toward.
 *
 * Used at module load by {@link logoLockup} and asserted independently in `startLayout.test.ts`, so
 * "the blob lands at x 62…390" is a measured fact on both sides rather than a comment.
 */
export function pathExtents(path: string): PathExtents {
  const tokens = path.match(/[MmLlHhVvCcSsAaZz]|-?\d*\.?\d+/g) ?? [];
  let cursor = { x: 0, y: 0 };
  let command = 'M';
  let index = 0;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  function record(x: number, y: number): void {
    cursor = { x, y };
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }

  while (index < tokens.length) {
    const token = tokens[index];
    if (token === undefined) break;

    if (/[A-Za-z]/.test(token)) {
      command = token;
      index += 1;
      if (command === 'Z' || command === 'z') continue;
    }

    const relative = command === command.toLowerCase();
    const origin = relative ? cursor : { x: 0, y: 0 };
    const kind = command.toUpperCase();

    const number = (): number => {
      const value = Number(tokens[index] ?? Number.NaN);
      index += 1;
      if (!Number.isFinite(value)) {
        throw new Error(`[lyra] unreadable path argument in ${JSON.stringify(path)}`);
      }
      return value;
    };
    const pair = (): void => {
      record(origin.x + number(), origin.y + number());
    };

    switch (kind) {
      case 'M':
        pair();
        // A second coordinate pair after `M` is an implicit line, per the SVG grammar.
        command = relative ? 'l' : 'L';
        break;
      case 'L':
      case 'C':
        pair();
        // `C` holds three pairs and only the last is the end point; the other two are control
        // points, which are coordinates too — so all three are read and recorded.
        if (kind === 'C') {
          pair();
          pair();
        }
        break;
      case 'S':
        pair();
        pair();
        break;
      case 'H':
        record(origin.x + number(), cursor.y);
        break;
      case 'V':
        record(cursor.x, origin.y + number());
        break;
      case 'A':
        // rx, ry, x-axis-rotation, large-arc-flag and sweep-flag are not coordinates.
        for (let skip = 0; skip < 5; skip += 1) number();
        pair();
        break;
      default:
        throw new Error(`[lyra] unsupported path command ${JSON.stringify(command)}`);
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    throw new Error(`[lyra] path visits no point: ${JSON.stringify(path)}`);
  }

  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

/* -------------------------------------------------------------------------- */
/* The lockup                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * How much horizontal room one wordmark em is budgeted, in em.
 *
 * The word is four lowercase letters plus tracking, set in the system face the rest of the app
 * uses. Measured advances for `lyra` at a typical sans face are ≈ 0.28 + 0.50 + 0.35 + 0.50 = 1.63
 * em, plus 0.085 em of tracking on four letters ≈ 0.34 em — call it 2.0 em. The budget is 2.6, so a
 * face with wider glyphs, a bold weight or a larger tracking still fits. It is a **ceiling**, not a
 * measurement: the test asserts a wordmark never exceeds it, and the layout uses it to cap the font.
 */
export const WORD_ADVANCE_EM = 2.6;

/** The wordmark's size as a fraction of the cloud's inner height. */
const WORD_HEIGHT_FRACTION = 0.4;

/** The tagline's size as a fraction of the wordmark's — `15 / 118` in the pre-fix screen, rounded up. */
const TAGLINE_SCALE = 0.16;

/** The wordmark's tracking, as a fraction of its size. */
const WORD_TRACKING = 0.085;

/** The gap between the word and the tagline, as a fraction of the wordmark's size. */
const TAGLINE_GAP = 0.08;

/** One line of text as a multiple of its font size — RN's default line height, conservatively rounded up. */
const LINE_HEIGHT = 1.25;

/**
 * Where everything in the lockup goes, for one stage box, in screen px.
 *
 * `blob` is the rect the path's extents are drawn into; `inner` is that rect inset by half the
 * stroke (a stroke straddles its path, so half of it is outside the extents); `wordmark` is the
 * text column, centred on `inner`. There is no field that describes the *authored* box, because a
 * caller that centred anything on it is the defect this module exists to prevent.
 */
export type LogoLockupLayout = {
  /** Uniform fit of the path's extents into the caller's box, centred. */
  readonly blob: StageBox;
  /** `blob` inset by the stroke, which is where the word and the tagline live. */
  readonly inner: StageBox;
  /** Path units → screen px. */
  readonly blobScale: number;
  /** The transform's translation, box-relative, for the Skia group. */
  readonly translate: { readonly x: number; readonly y: number };
  /** The word's font size, in dp. */
  readonly wordFontSize: number;
  /** The tagline's font size, in dp. */
  readonly taglineFontSize: number;
  /** The word's tracking, in dp. */
  readonly wordTracking: number;
  /** The gap between the word and the tagline, in dp. */
  readonly taglineGap: number;
};

/**
 * Lay the lockup out inside `box`.
 *
 * The orders are fixed and each is load-bearing:
 *
 * 1. Fit the **path's extents** into the box, uniformly, and centre that. A box of another shape
 *    gets margins; the cloud never distorts.
 * 2. Inset by half the stroke for the text, so the word cannot sit on the outline.
 * 3. Size the word from that inner height, then clamp it by the inner width through
 *    {@link WORD_ADVANCE_EM}. A narrow box therefore shrinks the word rather than letting it
 *    overflow — which is the reported breach, expressed as arithmetic.
 */
export function logoLockup(box: StageBox): LogoLockupLayout {
  const extents = pathExtents(LOGO_CLOUD_PATH);

  const blobScale =
    extents.width > 0 && extents.height > 0 && box.width > 0 && box.height > 0
      ? Math.min(box.width / extents.width, box.height / extents.height)
      : 0;

  const drawnWidth = extents.width * blobScale;
  const drawnHeight = extents.height * blobScale;
  const blob: StageBox = {
    left: box.left + (box.width - drawnWidth) / 2,
    top: box.top + (box.height - drawnHeight) / 2,
    width: drawnWidth,
    height: drawnHeight,
  };

  const halfStroke = (LOGO_CLOUD_STROKE_PX * blobScale) / 2;
  const inner: StageBox = {
    left: blob.left + halfStroke,
    top: blob.top + halfStroke,
    width: Math.max(0, blob.width - 2 * halfStroke),
    height: Math.max(0, blob.height - 2 * halfStroke),
  };

  const byHeight = inner.height * WORD_HEIGHT_FRACTION;
  const byWidth = inner.width / WORD_ADVANCE_EM;
  const wordFontSize = Math.max(0, Math.min(byHeight, byWidth));

  return {
    blob,
    inner,
    blobScale,
    translate: {
      x: blob.left - box.left - extents.minX * blobScale,
      y: blob.top - box.top - extents.minY * blobScale,
    },
    wordFontSize,
    taglineFontSize: wordFontSize * TAGLINE_SCALE,
    wordTracking: wordFontSize * WORD_TRACKING,
    taglineGap: wordFontSize * TAGLINE_GAP,
  };
}

/**
 * The height the two text lines occupy, in dp — the word, the gap, the tagline.
 *
 * Exported so the screen and the test agree about it: the screen centres on it (a column centred by
 * flexbox and a column measured by this function are the same number), and the test asserts it
 * fits `inner.height`.
 */
export function lockupTextHeight(layout: LogoLockupLayout): number {
  return (
    layout.wordFontSize * LINE_HEIGHT +
    layout.taglineGap +
    layout.taglineFontSize * LINE_HEIGHT
  );
}
