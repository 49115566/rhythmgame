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
 * - how long a hold's stretched body is (`holdBodyLengthPx`, `holdStretchBandPx`),
 * - where the playfield's static surface goes — the rails' three bands, the diamond's vertex
 *   ticks and each target's corner bracket (`railSpan`, `railBandWidths`,
 *   `diamondVertexTicks`, `bracketArc`, phase 4 milestone 5).
 *
 * `NoteSprite.tsx` and `Playfield.tsx` are then translations of these into Skia nodes, and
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
 * That rule is also why `PLAYFIELD_STROKE_PX` and `LANE_RAY_END_FRACTION` live here rather
 * than in `Playfield.tsx`, where phase 3 first defined them: the milestone-5 assertions have
 * to check the rails against the stroke and the fraction, and a test cannot import a component
 * that pulls in Skia. `Playfield.tsx` re-exports both, so their public names and their values
 * are unchanged; only the module that owns the number moved, into the one Node can load.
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
import { laneLength, notePositionAt, type Lane, type Point, type Rect } from '@/game/geometry';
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
 * - the **flick** arrow pointing `−x` (`[160, …] → [24, …]`) — the *inward* direction, the way
 *   the player has to swipe it — so the lane angle alone already turns it back down the lane
 *   and it takes no offset. Its `0` is not "unconsidered": flipping the arrow is what flipped
 *   the direction, and adding a half turn on top of it would cancel the art exactly
 *   (`playfield.test.ts` asserts the arrow lands on `−laneUnitOutward`, so the pair cannot
 *   drift);
 * - the **slide** chevron chain marching `−y` (screen up, `direction: -Math.PI / 2`, star
 *   at the top), so it needs a quarter turn to point along the lane;
 * - **tap**, **hold** and **break**: symmetric, or (for a hold) a capsule whose star head
 *   is at `+x`, so no offset.
 *
 * The flick's direction is a *direction of play* rather than an art convention:
 * `game/judgement.ts#acceptanceAxis` accepts a flick along `−laneUnitOutward`, and the arrow
 * has to agree with the gesture it is asking for. Two places, one fact.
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
 * The flick's half turn is a fact of the art, not of this function: its arrow is drawn
 * pointing `−x` (inward), so the lane angle alone already aims it back down the lane and
 * `spriteRotationOffsetDeg` returns 0 for it. What must not happen is *both* — a flipped
 * arrow and a 180° offset cancel, and the note would still point outward.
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
/* The playfield's static surface — phase 4, milestone 5                      */
/* -------------------------------------------------------------------------- */

/**
 * The playfield rectangle's corner radius, design px.
 *
 * `Wireframe fact:`, not a choice — `01_gameplay_screen.json` gives the playfield element
 * `style: { stroke: "dark graphite pencil", stroke_width_px: 3, fill: "none",
 * corner_radius_px: 12 }`, and milestone 5 draws exactly that rectangle for the first time.
 * It lives here rather than in `Playfield.tsx` because the rectangle's *shape* is geometry and
 * the drawing is a translation of it, the same split as everything else in this file.
 */
export const PLAYFIELD_CORNER_RADIUS_PX = 12;

/**
 * The playfield rectangle's stroke width, design px — the wireframe's `3`.
 *
 * Moved here from `Playfield.tsx` in milestone 5, value and meaning unchanged: it is the
 * *wireframe's* stroke, so the rails' 2 px core is a separate constant (`RAIL_CORE_PX`) rather
 * than a re-pointing of this one. `Playfield.tsx` re-exports it, so the public name is the same
 * and the brightness consumer and phase 8's tuning still read one definition.
 *
 * The targets' rings, the diamond and the bracket all stroke at this width too, which is why
 * the bracket's radius has to clear `ringRadius + PLAYFIELD_STROKE_PX / 2` rather than merely
 * `ringRadius`.
 */
export const PLAYFIELD_STROKE_PX = 3;

/**
 * How strongly the lane rails sit against the background art — unchanged from phase 3.
 *
 * Applied **once**, as a `Group` opacity around all three bands, so the constant keeps meaning
 * "how strongly the lane sits against the background" while `RAIL_BAND_OPACITY` carries the
 * bands' weighting *within* that. Applied per band instead, the bands' ratios would be
 * multiplied by a number that is not about them, and moving this dial would change the
 * picture's contrast ratios as well as its weight.
 */
export const LANE_RAY_OPACITY = 0.28;

/**
 * `Tuning choice:` how far along each lane its rail is drawn — unchanged from phase 3.
 *
 * The lane runs from the spawn box's edge to the inset corner target, which is where a note
 * travels — but drawing the whole rail puts a bright line *under* every incoming note. The rail
 * therefore stops short of the ring, and 0.92 is far enough out to read as "this lane ends at
 * that target" while leaving the target's own ring legible.
 *
 * # What the 0.92 does and does not buy — corrected in phase 4, milestone 5
 *
 * The gap it leaves is `(1 − 0.92) × |to − from|`, measured to the **target centre**, because
 * since milestone 2 a lane's `to` *is* the inset target. Phase 3's comment in `Playfield.tsx`
 * claimed `0.08 × laneLength + targetInset` — the distance to the *corner*, which nothing draws
 * — and concluded the ring sat clear of the rail. It does not: at the reference width the gap is
 * 42.0 px against an 80 px ring, so the ring's footprint contains the rail's last 38 px. The
 * rail therefore *leads into* its target rather than stopping outside it, which is the picture
 * milestone 5 draws and asserts (`playfield.test.ts`, "the rail leads into its target").
 *
 * The fraction is not re-derived: the milestone keeps it, and moving it would trade a rail that
 * visibly points at its target for one that stops in open space. Both properties the assertion
 * states are recorded with the width at which each expires.
 */
export const LANE_RAY_END_FRACTION = 0.92;

/**
 * The bright core of a lane rail, design px.
 *
 * `Tuning choice:` the milestone names the number (a 2 px core) and it is deliberately *not*
 * `PLAYFIELD_STROKE_PX`: the wireframe's 3 px is the playfield rectangle's stroke, and a rail
 * that matched it would read as a second frame line rather than as a guide. The halo and glow
 * widths are derived from this by `railBandWidths`, so the three bands can never disagree about
 * what they are scaling.
 */
export const RAIL_CORE_PX = 2;

/**
 * The three rail bands' widths, as multiples of the core.
 *
 * 7× core is a 14 px halo — 7 px either side of the rail's line — which is the number the
 * "rails stay on the canvas" margin is measured against. 3× is the 6 px mid glow: wide enough to
 * be seen over the background art, narrow enough that the core still reads as the rail's edge.
 *
 * They are stacked as three strokes rather than one stroke with a blur, for the reason recorded
 * in `Playfield.tsx`'s header: `tools/lib/svg.mjs#blurViaStrokes` is this project's own
 * established way to fake a bloom without filter support, and this is that idea one layer down.
 */
export const RAIL_HALO_MULTIPLE = 7;
export const RAIL_GLOW_MULTIPLE = 3;

/**
 * The bands' opacities, **relative** to the group that `LANE_RAY_OPACITY` is applied to.
 *
 * Each is a fraction of the lane's own weight, not of the canvas: the halo is a fifth of the
 * glow and the glow a little over half the core, so the three nest as one soft band around one
 * bright line instead of reading as three parallel lines. The core is 1 — the rail at full
 * `LANE_RAY_OPACITY` is exactly the single line phase 3 drew, which is what makes this
 * milestone a change of *art* rather than a change of lane brightness.
 */
export const RAIL_BAND_OPACITY = { halo: 0.22, glow: 0.55, core: 1 } as const;

/** The rail's three widths in design px, widest first. */
export type RailBandWidths = { halo: number; glow: number; core: number };

/**
 * The three rail bands' stroke widths for a core of `corePx`.
 *
 * A function of the core rather than three constants, so the bands are in a fixed ratio to each
 * other by construction: changing `RAIL_CORE_PX` rescales the halo and glow with it, and there
 * is no second place to forget. `playfield.test.ts` asserts the ordering (halo > glow > core)
 * and the relative opacities' ordering, which are the two properties a reader assumes.
 */
export function railBandWidths(corePx: number = RAIL_CORE_PX): RailBandWidths {
  return {
    halo: corePx * RAIL_HALO_MULTIPLE,
    glow: corePx * RAIL_GLOW_MULTIPLE,
    core: corePx,
  };
}

/** One rail, as the segment that is actually drawn. */
export type RailSpan = {
  /** The lane's spawn point — the rail's `wash` end. */
  start: Point;
  /** `LANE_RAY_END_FRACTION` along `from → to` — the rail's `glow` end. */
  end: Point;
  /** Drawn length, design px. */
  length: number;
  /** From `end` to the target centre: how far the rail stops short of the point a note is hit. */
  endGapToTarget: number;
};

/**
 * The segment one lane's rail is drawn along — the single definition the component and the
 * test both use.
 *
 * The shortening is applied to the lane's own `from → to` vector rather than to an axis, because
 * the four lanes have four different directions — see `geometry.ts#laneLength`. Their lengths
 * are equal since phase 4 centred the spawn box, but a fixed-pixel rail would still end at a
 * different fraction of each lane, because each travels a different distance on each axis.
 *
 * Returning `endGapToTarget` rather than leaving the caller to subtract is what makes the
 * milestone's rail/target property checkable without the test re-deriving the fraction: a test
 * that recomputed `0.92` itself would pass while the renderer drew something else.
 */
export function railSpan(lane: Lane): RailSpan {
  const end: Point = {
    x: lane.from.x + (lane.to.x - lane.from.x) * LANE_RAY_END_FRACTION,
    y: lane.from.y + (lane.to.y - lane.from.y) * LANE_RAY_END_FRACTION,
  };
  return {
    start: lane.from,
    end,
    length: laneLength(lane) * LANE_RAY_END_FRACTION,
    endGapToTarget: Math.hypot(end.x - lane.to.x, end.y - lane.to.y),
  };
}

/**
 * `Tuning choice:` how long each of the diamond's four vertex ticks is, design px.
 *
 * The diamond's top and bottom vertices sit exactly on the playfield's top and bottom edges
 * (`y = 140` and `y = 820`), so a tick pointing **outward** at either would leave the playfield
 * and land in the HUD's zone. All four therefore point **inward**, and 22 px keeps the tick
 * inside the diamond while staying visible against a 3 px stroke: the top and bottom ticks end
 * 22 px from the playfield edge, and the left and right ones have 230 px or more to spare.
 */
export const DIAMOND_TICK_PX = 22;

/** One diamond vertex tick: where it starts and where it points. */
export type DiamondTick = {
  /** The diamond vertex the tick sits on. */
  vertex: Point;
  /** The tick's inner end — `DIAMOND_TICK_PX` from the vertex, toward the diamond's centre. */
  tip: Point;
};

export type DiamondTickOptions = {
  /** The tick's drawn length, design px. Defaults to `DIAMOND_TICK_PX`. */
  lengthPx?: number;
  /**
   * Omit the ticks at the two **horizontal** vertices — the ones whose inward direction is along
   * `x`. The renderer sets this; see the note on the six-lane layout below.
   */
  omitHorizontalAxis?: boolean;
};

/**
 * A short tick at each of the diamond's four vertices, all pointing inward.
 *
 * The direction is **toward the diamond's own centre**, not along an edge or along the lane:
 * a vertex's inward bisector is the one direction that can never leave the shape, so no
 * per-vertex clamping is needed and the four ticks are uniform by construction. `lengthPx` is
 * an option rather than the constant so a caller can probe the bound — a tick longer than the
 * diamond's half-height would overshoot the centre, and that is worth being able to state.
 *
 * # Why the horizontal pair can be omitted — phase 4, milestone 8
 *
 * The six-lane layout put rails along the diamond's **horizontal axis**: the left lane runs
 * `(704, 480) → (168, 480)` and the right `(896, 480) → (1432, 480)`, both at `y = 480`, and the
 * diamond's left and right vertices — `(256, 480)` and `(1344, 480)` at the reference width — sit
 * exactly on them. A tick at either vertex points along `+x`/`−x`, i.e. **exactly down the rail it
 * sits on**, so it is a 22 px brighter segment of a line that is already there: it marks nothing
 * and collides with the art. `Playfield.tsx` therefore passes `omitHorizontalAxis`, and the top and
 * bottom ticks — which mark vertices no lane reaches — still read as the rhombus's own marks.
 *
 * The option is a property of **the shape alone** (`vertex.y === centre.y`), not of the lanes, so
 * this function keeps its contract of knowing nothing about gameplay; and it is opt-in, so the
 * "four ticks, all inward" property stays available to a caller that has no rails.
 *
 * `diamond` is `layout.diamond`: four points, top → right → bottom → left.
 */
export function diamondVertexTicks(
  diamond: readonly Point[],
  options: DiamondTickOptions = {},
): DiamondTick[] {
  if (diamond.length < 3) return [];
  const lengthPx = options.lengthPx ?? DIAMOND_TICK_PX;

  // The diamond's centre is the mean of its vertices — exact for a rhombus, and it does not
  // need the playfield's centre, which keeps this function a property of the shape alone.
  const centre: Point = {
    x: diamond.reduce((sum, point) => sum + point.x, 0) / diamond.length,
    y: diamond.reduce((sum, point) => sum + point.y, 0) / diamond.length,
  };

  const vertices = options.omitHorizontalAxis
    ? diamond.filter(vertex => vertex.y !== centre.y)
    : diamond;

  return vertices.map(vertex => {
    const dx = centre.x - vertex.x;
    const dy = centre.y - vertex.y;
    const distance = Math.hypot(dx, dy);
    // A degenerate diamond (all vertices equal) has no inward direction to point in;
    // a zero-length tick is drawn as nothing rather than as a `NaN` coordinate.
    if (!(distance > 0)) return { vertex, tip: { x: vertex.x, y: vertex.y } };
    return {
      vertex,
      tip: { x: vertex.x + (dx / distance) * lengthPx, y: vertex.y + (dy / distance) * lengthPx },
    };
  });
}

/**
 * `Tuning choice:` how far outside its ring a target's corner bracket sits, design px.
 *
 * 12 is chosen against the stroke, not against the eye: the bracket's radius is
 * `ringRadius + 12`, and the two strokes together occupy `PLAYFIELD_STROKE_PX` (3), so the
 * bracket's inner edge clears the ring's outer edge by 12 − 3 = 9 px at every radius. It is also
 * close enough to read as belonging to the target rather than as part of the playfield frame.
 */
export const BRACKET_GAP_PX = 12;

/**
 * `Tuning choice:` the half-angle of the bracket's arc, degrees.
 *
 * The bracket opens **toward the playfield's centre** — the direction the target faces — and
 * that direction is what makes the angle safe rather than the angle being the largest that fits.
 * Measured from the committed geometry, the bracket's worst endpoint sits 63.5 px inside the
 * playfield at 1600 and 57.2 px at 2600, the tightest of the swept widths; opening the same arc
 * *outward*, away from the centre, is what fails, at 1.2 px inside at 35° and outside the
 * playfield at 40°. So 30° is a taste choice with a real margin behind it, and the inward
 * direction is the load-bearing half of the decision.
 *
 * A bracket is a corner mark, not a frame: 60° of arc reads as a mark at one point of the ring
 * (a quarter would read as a second ring segment), which is why it is not widened toward the
 * limit the margin would allow.
 */
export const BRACKET_HALF_ANGLE_DEG = 30;

/**
 * How many straight segments approximate the bracket's arc.
 *
 * A bracket is 60° of a 92 px circle — 96 px of arc. Sixteen segments make each one 6 px, well
 * under the 3 px stroke, so the polygon is indistinguishable from the arc it stands for at any
 * render scale and needs no arc primitive: the path string is built here, where the test can
 * read it, rather than by a Skia call the test cannot reach.
 */
export const BRACKET_SEGMENTS = 16;

/** A target's corner bracket: the arc's radius, its ends, and the path that draws it. */
export type BracketArc = {
  /** Radius from the target centre — always `ringRadius + gapPx`. */
  radius: number;
  /** The arc's ends, first then second, in radian angles about the target centre. */
  startAngleRad: number;
  endAngleRad: number;
  start: Point;
  end: Point;
  /** The arc as an SVG path string — an open, stroked run of `BRACKET_SEGMENTS` short lines. */
  path: string;
};

/**
 * The corner bracket for one target: an arc of `2 × halfAngleDeg` at `ringRadius + gapPx`,
 * centred on the direction from the target toward `face` (the playfield's centre).
 *
 * # Why the ring radius is an argument and not an import
 *
 * `ringRadius` is a parameter because this function's contract is "an arc outside a circle of
 * radius `ringRadius`" — a fact about two strokes, not about the game's tuning. Importing
 * `geometry.ts#targetRingRadius` would put a gameplay number inside a drawing primitive that has
 * no opinion about it, and would make the function untestable at a radius the game does not use.
 * The caller passes `targetRingRadius('tap')`, so one radius per target stays in the one place
 * that already owns it.
 *
 * The guarantee the test relies on is therefore by construction: `radius = ringRadius + gapPx`
 * with `gapPx ≥ PLAYFIELD_STROKE_PX` means the bracket's inner stroke edge is strictly outside
 * the ring's outer stroke edge, at any radius.
 */
export function bracketArc(args: {
  /** The target's centre — a corner target's `hitTargetCentre`. */
  target: Point;
  /** The point the bracket opens toward: the playfield's centre, in the drawing. */
  face: Point;
  /** The ring radius the bracket must sit outside of. */
  ringRadius: number;
  gapPx?: number;
  halfAngleDeg?: number;
  segments?: number;
}): BracketArc {
  const gapPx = args.gapPx ?? BRACKET_GAP_PX;
  const halfAngleDeg = args.halfAngleDeg ?? BRACKET_HALF_ANGLE_DEG;
  const segments = args.segments ?? BRACKET_SEGMENTS;
  const radius = args.ringRadius + gapPx;

  const centreAngle = Math.atan2(args.face.y - args.target.y, args.face.x - args.target.x);
  const halfAngleRad = (halfAngleDeg * Math.PI) / 180;
  const startAngleRad = centreAngle - halfAngleRad;
  const endAngleRad = centreAngle + halfAngleRad;

  const points: Point[] = [];
  for (let step = 0; step <= segments; step += 1) {
    const angleRad = startAngleRad + ((endAngleRad - startAngleRad) * step) / segments;
    points.push({
      x: args.target.x + radius * Math.cos(angleRad),
      y: args.target.y + radius * Math.sin(angleRad),
    });
  }

  const path = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ');

  return {
    radius,
    startAngleRad,
    endAngleRad,
    start: points[0],
    end: points[points.length - 1],
    path,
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
