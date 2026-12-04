/**
 * One cell out of the note-skin atlas — phase 4, milestone 5.
 *
 * This is the clipped-cell primitive, lifted out of `NoteSprite.tsx` in phase 4 milestone 5
 * so the arc's head marker could draw from the same sheet without re-spelling the 1:1 blit.
 * Two copies of these four numbers would drift the moment the sheet, the cell grid or the
 * anchor convention moved, and the drift would look like art rather than like a bug.
 *
 * # Drawing one cell out of a twenty-cell sheet
 *
 * The installed `@shopify/react-native-skia@2.14.0` exposes **no crop or subset on the
 * drawing path**. `Image` takes a `rect` and a `fit`, and `drawImage` derives its source
 * sub-rect from `fit` alone (`sksg/Recorder/commands/Drawing.ts`); `fit="none"` clamps the
 * source to the destination's size and centres it, which is not "this cell", and
 * `ImageShader` maps the *whole* image into its rect with the same consequence. What the
 * API does support is an exact `fill` plus a clip, so a frame is drawn by:
 *
 * 1. clipping to the frame's box in frame-local coordinates, and
 * 2. filling that box with the whole sheet positioned so the frame's own source offset
 *    lands on the clip.
 *
 * The clip does real work: the sheet is 1280×1024 and a frame at most 234×234 of it, so
 * without the clip the neighbouring cells' ink would bleed in.
 *
 * # Units, and the one scale
 *
 * Coordinates are **source pixels with the origin at the frame's anchor**. One `scale`
 * converts them to design px, so every rect below is the frame's own measured pixels — the
 * numbers `tools/artgen/atlas.mjs` wrote — rather than pre-multiplied design-px values that
 * would drift if `NOTE_CELL_DESIGN_PX` moved. `NOTE_SOURCE_SCALE` is that one conversion,
 * and it lives here because it is a fact about one cell rather than about the sprite: a
 * note, a hold's body and the arc's marker all need it.
 */

import { Group, Image, type SkImage } from '@shopify/react-native-skia';

import { ATLAS_MAP, frameFor } from '@/assets/atlas';
import { NOTE_CELL_DESIGN_PX } from './layout';

/** Design px per source px at the hit target, for one atlas cell. */
export const NOTE_SOURCE_SCALE = NOTE_CELL_DESIGN_PX / ATLAS_MAP.cellSize;

/** A frame's numbers, as `frameFor` returns them. A hold's `nineSlice` is validated present. */
export type Frame = ReturnType<typeof frameFor>;

/**
 * The frame's ink box, in frame-local source px, with the anchor at the origin.
 *
 * `left`/`top` are where the frame's own top-left sits relative to the anchor — negative
 * when the anchor is inside the frame, which it always is: `atlas.ts` refuses an anchor
 * outside its own frame, and that check is why this arithmetic is safe.
 */
function frameBox(frame: Frame): { left: number; top: number } {
  return { left: -frame.anchorX, top: -frame.anchorY };
}

/**
 * The whole sheet as an `Image` rect, positioned so source pixel `(sourceX, sourceY)` lands
 * at frame-local `(destLeft, destTop)` at 1:1.
 *
 * `fit="fill"` maps the sheet's own (0,0) to the rect's corner with no letterboxing, so the
 * sheet pixel lands exactly where it is asked to. The size is the sheet's own, which makes this
 * a 1:1 blit rather than a stretch — the *clip* is what selects a region, and the scale group
 * around this node converts source px to design px.
 */
function sheetImageRect(sourceX: number, sourceY: number, destLeft: number, destTop: number) {
  return {
    x: destLeft - sourceX,
    y: destTop - sourceY,
    width: ATLAS_MAP.width,
    height: ATLAS_MAP.height,
    fit: 'fill' as const,
  };
}

/**
 * One clipped frame — a note, a hold piece's cell, or the lane-change marker.
 *
 * The clip is the frame's ink box and the image is the whole sheet offset so the frame's first
 * pixel sits on it, which draws exactly the frame and nothing around it.
 */
export function FrameImage({ image, frame }: { image: SkImage; frame: Frame }) {
  const box = frameBox(frame);

  return (
    <Group clip={{ x: box.left, y: box.top, width: frame.w, height: frame.h }}>
      <Image image={image} {...sheetImageRect(frame.x, frame.y, box.left, box.top)} />
    </Group>
  );
}
