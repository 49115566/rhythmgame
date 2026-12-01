/**
 * The playfield's drawing arithmetic — phase 3, milestone 5.
 *
 * This file is **one beyond the milestone's declared file list**, and deliberately so,
 * on the same precedent `playable.ts` set in milestone 3: the parts of drawing that can
 * be checked by a machine have to live where a machine can import them. A component
 * that imports `@shopify/react-native-skia` cannot be loaded by `node --test` (the
 * package throws at import time without its native module), so every number the sprite
 * arithmetic depends on is resolved here instead:
 *
 * - where a note sits at a given song time (`songTimeToProgress`, `noteScaleAt`),
 * - whether it is drawn at all (`alphaAt`, the cull bounds),
 * - which way its art has to be turned (`spriteRotationDeg`),
 * - how long a hold's stretched body is (`holdBodyLengthPx`, `holdStretchBandPx`).
 *
 * `NoteSprite.tsx` is then a translation of these into Skia nodes, and
 * `playfield.test.ts` checks the arithmetic without eyes — which is the milestone's
 * own definition of what is checkable.
 *
 * # Pure, and no React Native
 *
 * The imports are `@/design/canvas` (two numbers), `@/game/geometry` (the layout
 * contract) and `@/assets/types` (types only). No React, no React Native, no Skia — the
 * same reachability rule `geometry.ts` and `clock.ts` follow, and `playfield.test.ts`
 * asserts it by reading this file's source.
 *
 * # Three functions are worklets, on purpose
 *
 * `songTimeToProgress`, `noteScaleAt` and `alphaAt` carry a `'worklet'` directive. The
 * sprite positions are computed on the UI runtime from the audio clock's shared value
 * (decision 2: the renderer never touches the JS thread), so these three have to be
 * callable from inside `useDerivedValue` — and they are called there rather than
 * re-spelled there, because a second copy of the position formula is the drift this
 * phase keeps refusing. The directive is inert under Node: `tsx` strips it as a bare
 * string expression, so the same file is the test's definition and the worklet's.
 *
 * `spritePositionAt` is deliberately **not** a worklet: it is `notePositionAt` from
 * `geometry.ts`, which is the single definition of "where along a lane is this", and
 * the one line the worklet restates inline is commented as such — the same trade
 * `useSongClock` makes for `clock.timeAt`.
 *
 * # Where the note's drawn size comes from
 *
 * Phase 1's probe grew a note from radius 10 to 26 as it travelled (`noteRadiusAt`) and
 * that is the *intent* the milestone asks to keep: an outward-moving note under
 * one-point perspective gets bigger as it approaches. It is reimplemented here against
 * the chart's real progress rather than a fixed period, as `src/spike/playfield.ts`
 * says phase 3 must.
 *
 * The absolute size is anchored to the atlas cell, not to each frame. The generator drew
 * every note type inside a 256 px cell at its intended relative size (a break is wider
 * than a tap, a slide is a narrow column), so scaling `cellSize` to a fixed design-px
 * size keeps those relationships and no note type needs its own constant.
 */

import type { NoteType } from '@/assets/types';
import { DESIGN_CANVAS } from '@/design/canvas';
import { notePositionAt, type Lane, type Point, type Rect } from '@/game/geometry';
// `SlideDir` lives in `@/game/types`, not `@/assets/types` — it is the chart's vocabulary
// (which way a slide runs) rather than the art pipeline's, and `types.ts` says so. A
// type-only import, so this file stays importable by `node --test`.
import type { SlideDir } from '@/game/types';

/* -------------------------------------------------------------------------- */
/* Notes on screen                                                            */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` how many design px one 256 px atlas cell occupies, at the moment a
 * note reaches its target.
 *
 * This sets the absolute size of every note, and since phase 4's milestone 3 it is chosen
 * against the thing the note has to be *aimed at* — the touch radius in `tuning.ts` — rather
 * than against the marker the renderer happens to draw. At 112 a tap's 186 px of ink is
 * 81.375 design px across, which is 30.1 pt at the measured 0.370 stage scale
 * (`docs/gameplay-tuning.md` §3.1: 592 / 1600), and a break's 208 px is 91.0 — about the
 * width of the 80 px radius `tuning.ts#HIT_RADIUS_DESIGN_PX` asks a thumb to cover. On the
 * way in the same tap is 32.55 design px (12.0 pt), because `NOTE_SCALE_AT_SPAWN` scales it
 * by 0.4; the endpoints are untouched by the doubling, so this is a uniformly bigger picture
 * and not a different foreshortening.
 *
 * Phase 3 shipped 56, which drew a tap at 40.6875 design px (15.1 pt) — exactly half — and
 * that is why the milestone asks for a doubling rather than a fresh judgement call.
 * `playfield.test.ts` asserts the ratio against the atlas's own 186/256 rather than against
 * a literal, so it compares two drawings and catches the next change that is not a doubling.
 *
 * One thing this milestone deliberately did **not** do, and milestone 4 since has: at the time
 * the drawn target ring in `geometry.ts` was still a 14 px marker, so a note was intentionally
 * larger than the marker it landed in. Since milestone 4 the ring *is* the touch radius
 * (`targetRingRadius(type) === hitRadiusPxFor(type)`, 80 for a corner), so the ink is now sized
 * against, and drawn inside, the same circle a thumb has to cover.
 *
 * Milestone 9 owns whether it is right; the wireframe fixes no note size.
 */
export const NOTE_CELL_DESIGN_PX = 112;

/**
 * `Tuning choice:` the perspective endpoints — the scale multiplier at the spawn point
 * and at the hit target.
 *
 * Phase 1's probe drew a note's radius from 10 to 26 as it travelled, i.e. a scale ratio
 * of 10/26 ≈ 0.385, and looking at that on a device is what made it the phase's baseline
 * intent. 0.4 is that ratio as a round number, and 1.0 means the note's design size is
 * reached exactly at the target, which is what makes `NOTE_CELL_DESIGN_PX` the size a
 * player sees when the note matters.
 */
export const NOTE_SCALE_AT_SPAWN = 0.4;
export const NOTE_SCALE_AT_TARGET = 1;

/**
 * `Tuning choice:` the fraction of a note's travel over which it fades in.
 *
 * Without it a note pops into existence at full opacity on the spawn box's edge, which
 * reads as a flicker rather than as a note entering the field. 8 % of 1454.5 ms (the
 * default `travelMs`) is ≈116 ms — about seven frames at 60 Hz, long enough to read as a
 * fade and short enough that the note is fully solid well before it is judged.
 */
export const ALPHA_RAMP_PROGRESS = 0.08;

/**
 * `Tuning choice:` the progress range over which a note is drawn.
 *
 * `0` is the spawn point and `1` the hit target. The lower bound is 0 rather than a
 * negative number because a note has not entered the field yet; the upper bound is past
 * the target so a missed note keeps travelling outward instead of vanishing at the ring
 * it failed to hit — the milestone asks for exactly that.
 *
 * # Why the bound is a fraction that has to be re-derived — phase 4, milestones 2 and 3
 *
 * The overshoot past the target is `(bound − 1) × laneLength`, and `laneLength` grows with
 * the canvas width (599.934 px at the reference width, 816.218 at 2166) while the corner's
 * distance from the canvas edge does not. So a *fraction* of the lane stops being a safe
 * distance the moment the playfield spans the device. Milestone 2 chose 1.15 for that on
 * phase 3's note size; milestone 3 doubled the note cell, which doubles the ink and halves
 * the margin, so the fraction had to be re-derived rather than kept.
 *
 * # The re-derivation at the doubled cell (112)
 *
 * Clearance is the worst of the four margins between a sprite's bounding box and its
 * canvas edge, over every lane, skin, note type and slide direction at the bound, with a
 * break drawn stationary at the layout centre as `song.ts` places it. The binding frame is
 * `primary/tap` — 194 source px, i.e. 84.875 design px at `NOTE_SCALE_AT_TARGET` — because
 * a break never travels a lane and the rotated `primary/tap` is the widest thing that does.
 *
 * | canvas width | overshoot at 1.14 | clearance at 1.15 | clearance at 1.14 | last safe bound |
 * |---|---|---|---|---|
 * | 1600 (reference) | 84.0 px | 14.14 | 19.94 | 1.174 |
 * | 2027 (measured phone) | 106.7 px | 7.28 | 14.78 | 1.160 |
 * | 2166 (a 19.5:9 canvas) | 114.3 px | 4.16 | 12.23 | 1.155 |
 * | 2333 (a 21:9 canvas) | 123.4 px | **0.45** | 9.19 | 1.150 |
 * | 2600 | 138.1 px | **−5.91** | 3.90 | 1.144 |
 *
 * **1.15 survives the sweep's three widths but not the arithmetic behind it.** It clears
 * 2166 by 4.16 px, yet the same phone class at 21:9 (2333) is down to 0.45 px and a
 * 2600-wide tablet is 5.91 px *outside*. A margin of 0.45 px is the same thinness milestone
 * 2 refused at 0.15 px, so the bound moves again rather than being kept and explained.
 *
 * The rule that picked 1.14: the sweep in `playfield.test.ts` at {1600, 2027, 2166} is the
 * authority, and 1.14 is the largest bound that also keeps a positive margin at 2600 — the
 * far end of `PLAYFIELD_INSET_FRAC`'s unclamped range and the width `geometry.test.ts` pins
 * alongside 1600 and 2027. It is not the largest bound that is safe everywhere: the
 * clearance crosses zero at ≈2790 px wide, and past that the same re-derivation applies
 * again. The sweep's widths are unchanged by this milestone, so 2333 is covered by the
 * table above rather than by the loop.
 *
 * 1.14 still keeps the phase-3 requirement — a missed note travels 84.0 px past the target
 * at the reference width and 114.3 px at 2166, i.e. visibly past the ring rather than
 * vanishing on it — while stopping short of the canvas edge on every width the layout
 * supports. The alternative fix, raising the target inset, was rejected in milestone 2 for
 * needing a wider inset than the layout's own 120, and at this note size it would need 126 at
 * 2600 and still not cover a 21:9 phone. (Milestone 4 did re-derive that inset — to 195 at the
 * reference width and 253 at 2166, because the drawn ring became the touch radius — and it is
 * still not the right lever: the inset moves the target *inward*, which shortens the lane and
 * therefore shrinks the overshoot this bound is measured against. Moving this bound stays a
 * one-constant change; the inset is the geometry's, not the cull's.)
 */
export const CULL_MIN_PROGRESS = 0;
export const CULL_MAX_PROGRESS = 1.14;

/**
 * How far a note has travelled along its lane, as a fraction of the lane.
 *
 * `0` at the moment it spawns (its hit time minus `travelMs`), `1` at its hit time.
 * **Unclamped**, like `geometry.ts#notePositionAt`: a not-yet-spawned note is negative and
 * a passed one is above 1, and the alpha ramp plus the cull bounds decide visibility. A
 * clamp here would pile every future note onto the spawn point.
 *
 * This is the one place the chart's real time meets the note's drawn position: the chart
 * supplies `noteTimeMs`, the clock supplies `songTimeMs`, and the note-speed setting
 * supplies `travelMs`.
 */
export function songTimeToProgress(noteTimeMs: number, songTimeMs: number, travelMs: number): number {
  'worklet';
  return 1 - (noteTimeMs - songTimeMs) / travelMs;
}

/** The perspective multiplier at `progress` — `NOTE_SCALE_AT_SPAWN` → `NOTE_SCALE_AT_TARGET`. */
export function noteScaleAt(progress: number): number {
  'worklet';
  return NOTE_SCALE_AT_SPAWN + (NOTE_SCALE_AT_TARGET - NOTE_SCALE_AT_SPAWN) * progress;
}

/** Whether `progress` is inside the drawn range at all — the cheapest possible cull. */
export function isNoteVisible(progress: number): boolean {
  'worklet';
  return progress >= CULL_MIN_PROGRESS && progress <= CULL_MAX_PROGRESS;
}

/**
 * The note's opacity at `progress`: 0 before it spawns, a linear ramp over the first
 * `ALPHA_RAMP_PROGRESS` of travel, then solid until the cull bound.
 *
 * A `NaN` progress — which is what the clock produces before its first anchor — returns
 * 0 rather than propagating: `!(progress > 0)` is true for `NaN`, so a note drawn from an
 * unanchored clock is invisible instead of being drawn at `NaN`.
 */
export function alphaAt(progress: number): number {
  'worklet';
  if (!(progress > CULL_MIN_PROGRESS) || progress > CULL_MAX_PROGRESS) return 0;
  if (progress >= ALPHA_RAMP_PROGRESS) return 1;
  return progress / ALPHA_RAMP_PROGRESS;
}

/* -------------------------------------------------------------------------- */
/* Rotation                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The extra turn each note type's art needs before it reads along a lane, in degrees.
 *
 * **This is a fact about the committed atlas, not a tuning choice.** `tools/artgen/atlas.mjs`
 * draws:
 *
 * - the **flick** arrow pointing `+x` (`[96, …] → [232, …]`), i.e. its own forward
 *   direction is already the lane's outward axis, so it takes no offset;
 * - the **slide** chevron chain marching `−y` (screen up, `direction: -Math.PI / 2`, star
 *   at the top), so it needs a quarter turn to point along the lane;
 * - **tap**, **hold** and **break**: symmetric, or (for a hold) a capsule whose star head
 *   is at `+x`, so no offset.
 *
 * `geometry.ts#laneAngleDeg` flags that this per-type offset exists but leaves it to the
 * renderer, which is here — its comment attributed it to "milestone 7", a stale
 * cross-reference, because milestone 5 is the only milestone that draws sprites.
 */
export function spriteRotationOffsetDeg(type: NoteType): number {
  return type === 'slide' ? 90 : 0;
}

/**
 * The rotation a note's art needs, in **degrees**, for a lane whose direction is
 * `laneAngleDeg`.
 *
 * Two facts compose here, and both are easy to get wrong silently:
 *
 * 1. **Art orientation.** A slide's chevrons point `−y` in the source, so they need
 *    `+90°` on top of the lane angle. Verified rather than guessed: rotating `−y` by
 *    `θ` gives `(sin θ, −cos θ)`, and `θ = laneAngle + 90°` gives exactly
 *    `(cos laneAngle, sin laneAngle)` — the lane's outward unit vector.
 * 2. **`slideDir: 'inward'`.** An inward slide runs against the lane's outward axis, so
 *    its art is mirrored by a further `180°`.
 *
 * Degrees, not radians, because `geometry.ts` works in degrees and a caller converting
 * at the last moment is how a `π/180` gets forgotten; `spriteRotationRad` is the one
 * conversion, and it is named so it cannot be missed.
 */
export function spriteRotationDeg(type: NoteType, laneAngleDeg: number, slideDir?: SlideDir): number {
  const mirror = type === 'slide' && slideDir === 'inward' ? 180 : 0;
  return laneAngleDeg + spriteRotationOffsetDeg(type) + mirror;
}

/** Radians, for Skia — whose `transform={[{ rotate }]}` passes the value straight to
 * `Math.sin`/`Math.cos`, so degrees would silently rotate by a fraction of a turn. */
export function spriteRotationRad(type: NoteType, laneAngleDeg: number, slideDir?: SlideDir): number {
  return (spriteRotationDeg(type, laneAngleDeg, slideDir) * Math.PI) / 180;
}

/* -------------------------------------------------------------------------- */
/* Holds                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * How long a hold's body is, in design px, at the moment its head reaches the target.
 *
 * Derived, not chosen — which is why it is monotone in `durationMs` by construction
 * rather than by hope: a hold's tail sits on the lane where the head will be
 * `durationMs` later, so the distance between them is exactly how far the head travels
 * in that time. A note travelling `laneLengthPx` in `travelMs` covers
 * `laneLengthPx × durationMs / travelMs`, so a 1231 ms hold on a 370 px upper lane at the
 * default travel is ≈313 px of lane — visibly longer than a 250 ms one, which is the
 * milestone's requirement stated as arithmetic.
 */
export function holdBodyLengthPx(durationMs: number, travelMs: number, laneLengthPx: number): number {
  return (durationMs / travelMs) * laneLengthPx;
}

/** The 9-slice fields the hold arithmetic reads; `NineSlice` satisfies it. */
export type HoldSlice = {
  left: number;
  right: number;
};

/**
 * One of a hold's three 9-slice pieces, as a source region and a destination region.
 *
 * `sourceWidth` is how many of the frame's own pixels the piece shows; `destWidth` is how
 * wide it is drawn. The two differ for the band — that difference *is* the stretch — and are
 * equal for both caps, which is what keeps the head's star a star.
 *
 * `destLeft` is measured from the sprite's **anchor** (the head cap's centre), negative
 * toward the tail, in the frame's own source pixels. The whole piece set is therefore an
 * offset from the point that lands on the lane, which is what makes a hold's tail hang back
 * along the lane rather than drifting off it.
 */
export type HoldPiece = {
  /** Source x within the frame, of the piece's first pixel. */
  sourceLeftInFrame: number;
  sourceWidth: number;
  /** Destination left edge, in source px from the anchor. */
  destLeft: number;
  destWidth: number;
};

/** A hold's three pieces, in the order they are drawn: tail, band, head. */
export type HoldPieces = {
  tail: HoldPiece;
  band: HoldPiece;
  head: HoldPiece;
};

/**
 * A hold's three 9-slice pieces.
 *
 * The layout is the one `tools/artgen/atlas.mjs` drew: a capsule whose **star is at the
 * frame's right end** (`cx: 190` of a 200 px frame, i.e. the anchor at `anchorX: 162`), so
 * the head is the right cap and the tail extends to the left. Stated as arithmetic:
 *
 * - the **tail cap** is the frame's first `slice.left` px, drawn at its source size with its
 *   outer edge `bodySourceLength` behind the anchor;
 * - the **head cap** is the frame's last `slice.right` px, drawn at its source size, sitting
 *   where the art put it relative to the anchor;
 * - the **band** fills whatever is between them, showing the frame's natural band
 *   (`frameWidth − left − right`) stretched to the width the duration asks for.
 *
 * # Why the band cannot simply be widened
 *
 * The tempting version — "draw the band `bodySourceLength` wide" — reveals neighbouring
 * cells of the atlas, because a wider *source* region runs off the end of the frame. The
 * stretch is a destination/source ratio, so `destWidth` may exceed `sourceWidth` and the
 * renderer must scale the sheet by that ratio. `holdPieceScale` is that ratio, and it is
 * exactly 1 for both caps.
 */
export function holdPieces(args: {
  frameWidth: number;
  anchorX: number;
  slice: HoldSlice;
  /** How far the tail's outer edge sits behind the anchor, in source px. */
  bodySourceLength: number;
}): HoldPieces {
  const { frameWidth, anchorX, slice } = args;
  const naturalBand = holdNaturalBandPx(frameWidth, slice);

  // The tail's outer edge. Never in front of the head — a "negative" body is drawn as the
  // art's own proportions rather than as an inverted capsule.
  const tailEdge = -Math.max(0, args.bodySourceLength);

  const headLeftInFrame = frameWidth - slice.right;
  // Relative to the anchor, which is where the art's own head cap already sits.
  const headLeft = headLeftInFrame - anchorX;

  const tail: HoldPiece = {
    sourceLeftInFrame: 0,
    sourceWidth: slice.left,
    destLeft: tailEdge,
    destWidth: slice.left,
  };

  const head: HoldPiece = {
    sourceLeftInFrame: headLeftInFrame,
    sourceWidth: slice.right,
    destLeft: headLeft,
    destWidth: slice.right,
  };

  const bandLeft = tailEdge + slice.left;
  const bandWidth = Math.max(0, headLeft - bandLeft);

  const band: HoldPiece = {
    sourceLeftInFrame: slice.left,
    sourceWidth: naturalBand,
    destLeft: bandLeft,
    destWidth: bandWidth,
  };

  return { tail, band, head };
}

/**
 * How much a piece's source is scaled to fill its destination.
 *
 * 1 for both caps (drawn at source size) and `destWidth / sourceWidth` for the band — the
 * number that turns a widened destination into a stretch of the art rather than a window onto
 * its neighbours.
 */
export function holdPieceScale(piece: HoldPiece): number {
  if (!(piece.sourceWidth > 0)) return 1;
  return piece.destWidth / piece.sourceWidth;
}

/** The frame's own band width: what is left of the frame once the two caps are fixed. */
export function holdNaturalBandPx(frameWidth: number, slice: HoldSlice): number {
  return frameWidth - slice.left - slice.right;
}

/** A hold's body length and the three pieces that draw it. */
export type HoldBodyGeometry = {
  /** How far the tail's outer edge sits behind the anchor, in source px. Monotone in the
   * duration by construction: it is the distance the head travels during the hold. */
  bodySourceLength: number;
  pieces: HoldPieces;
};

/**
 * A hold's 9-slice geometry for a hold of `durationMs`.
 *
 * # Why this is derived rather than chosen
 *
 * A hold's tail is where its head will be `durationMs` later, so the distance between the two
 * ends of the body is exactly how far the head travels in that time — `holdBodyLengthPx`,
 * converted from design px into the frame's own source px by `sourceScale`. That is what makes
 * monotonicity in the duration a theorem (a positive duration on a positive lane at a positive
 * travel gives a longer body) rather than something the art has to be checked for.
 *
 * The two caps are drawn at their source size and never stretched; only the band grows, which is
 * what keeps the star at the head a star. `atlas.ts` refuses a hold without insets for exactly
 * this reason.
 *
 * The result is in source px, so it is fixed for the note's whole journey: the perspective
 * multiplier scales the whole body uniformly as the note travels, rather than the tail creeping
 * relative to the head.
 */
export function holdBodyGeometry(args: {
  durationMs: number;
  travelMs: number;
  /** Design-px length of the note's lane — `geometry.ts#laneLength`. */
  laneLengthPx: number;
  /** Design px per source px at the target: `NOTE_CELL_DESIGN_PX / cellSize`. */
  sourceScale: number;
  frameWidth: number;
  /** The frame's `anchorX`, i.e. how far the body already reaches at rest. */
  anchorX: number;
  slice: HoldSlice;
}): HoldBodyGeometry {
  // A degenerate scale means the note draws nothing at all; fall back to the art's own
  // proportions rather than dividing by zero into an `Infinity`-long body.
  const bodySourceLength =
    args.sourceScale > 0
      ? holdBodyLengthPx(args.durationMs, args.travelMs, args.laneLengthPx) / args.sourceScale
      : args.anchorX;

  return {
    bodySourceLength,
    pieces: holdPieces({
      frameWidth: args.frameWidth,
      anchorX: args.anchorX,
      slice: args.slice,
      bodySourceLength,
    }),
  };
}

/* -------------------------------------------------------------------------- */
/* Where a sprite lands, for tests and for hit checks                         */
/* -------------------------------------------------------------------------- */

/** The frame fields the bounds arithmetic needs; `AtlasFrame` satisfies it. */
export type SpriteFrameSize = {
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
};

/** Where a note's anchor point is at `progress` — `geometry.ts` owns the arithmetic. */
export function spritePositionAt(lane: Lane, progress: number): Point {
  return notePositionAt(lane, progress);
}

/**
 * The axis-aligned bounding box, in design px, of a sprite's drawn frame at `progress`.
 *
 * The anchor, not the frame's centre, is what lands on the lane point — a hold anchors on
 * its head cap (`anchorX: 162` of a 200 px frame), so treating the frame as centred would
 * put every hold ≈30 design px off its lane. The box is the rotated frame's corners, which
 * is the honest bound for "is any of this sprite off screen".
 */
export function spriteBoundsAt(
  lane: Lane,
  progress: number,
  frame: SpriteFrameSize,
  sourceScale: number,
  rotationRad: number,
): Rect {
  const anchor = notePositionAt(lane, progress);
  const scale = sourceScale * noteScaleAt(progress);
  const cos = Math.cos(rotationRad);
  const sin = Math.sin(rotationRad);

  const corners: readonly Point[] = [
    { x: -frame.anchorX, y: -frame.anchorY },
    { x: frame.w - frame.anchorX, y: -frame.anchorY },
    { x: frame.w - frame.anchorX, y: frame.h - frame.anchorY },
    { x: -frame.anchorX, y: frame.h - frame.anchorY },
  ];

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const corner of corners) {
    const x = anchor.x + (corner.x * cos - corner.y * sin) * scale;
    const y = anchor.y + (corner.x * sin + corner.y * cos) * scale;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * Whether a design-px rect is fully inside a `canvasWidth` × 1000 canvas. Half a pixel of
 * slack for the floats `rayBoxExit` produces.
 *
 * `canvasWidth` is required since phase 4 milestone 2, and deliberately **not** defaulted:
 * gameplay's canvas is as wide as the device, so a caller that forgot to pass a width would
 * silently be checked against 1600 and would pass while a note was drawn off a 2027-wide
 * screen. Every call site has the number it needs — a layout's `canvasWidth`, or the width
 * the sweep is iterating.
 */
export function rectInsideCanvas(rect: Rect, canvasWidth: number, slackPx = 0.5): boolean {
  return (
    rect.x >= -slackPx &&
    rect.y >= -slackPx &&
    rect.x + rect.width <= canvasWidth + slackPx &&
    rect.y + rect.height <= DESIGN_CANVAS.height + slackPx
  );
}
