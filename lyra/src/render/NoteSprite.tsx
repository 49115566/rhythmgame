/**
 * One note, drawn from the note-skin atlas — phase 3, milestone 5.
 *
 * Five note types, one component: the type selects a frame from `NOTE_SKIN_ATLAS`, and
 * everything else is arithmetic from `./layout`. Nothing here decides a position, an
 * angle or a length — `layout.ts` does, and `playfield.test.ts` checks it — so this file
 * is the translation of those numbers into Skia nodes and is the one place a rendering
 * bug can hide.
 *
 * # The skin is a prop, and the run owns it
 *
 * Phase 3 shipped `export const NOTE_SKIN_ID: SkinId = 'default'` in this file, with a comment
 * saying the constant would become a setting. Phase 6's milestone 10 is that milestone: the
 * constant is gone and `skin` is a required prop, threaded from `app/game.tsx`'s run — the skin
 * the profile has equipped, frozen once per run.
 *
 * A **prop rather than a store read**, and that is the load-bearing choice. `frame` feeds
 * `holdBodyFor`, the 9-slice insets and the clip rects, so it is a per-mount constant: a
 * `useSyncExternalStore` read in this file would let a sprite re-lay out mid-song, and the four
 * skins' holds are genuinely different geometry (`pastel`'s is 184×132, `tropical`'s 200×188).
 * Read once per run, `MemoNoteSprite`'s memo and the sprite tree's mount-once premise both hold,
 * and "equip a skin, start a run, every note changes" is exactly one remount away.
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
 * Inside the outer group, coordinates are **source pixels with the origin at the frame's
 * anchor**. One `scale` converts them to design px and one `rotate` turns them onto the
 * lane, so every rect below is the frame's own measured pixels — the numbers
 * `tools/artgen/atlas.mjs` wrote — rather than pre-multiplied design-px values that would
 * drift if `NOTE_CELL_DESIGN_PX` moved.
 *
 * # Driven by the clock, not by React
 *
 * The position formula runs in a worklet on the UI runtime (decision 2: the renderer never
 * touches the JS thread while the audio clock owns time). One `useDerivedValue` per note
 * produces `{ transform, opacity }` and Skia binds it. Only the parts that *move* are
 * derived — rotation, frame rects and a hold's body length are fixed for the note's life
 * and are computed once on the JS thread at mount.
 *
 * # What is not here
 *
 * No judgement, no input, no hit test, no pooling. A chart mounts one sprite per note — 199 on
 * Neon Skyline Expert — and a handful are visible at once; drawing them all with a per-sprite
 * opacity is the honest first version, and a measured frame-rate number is what would justify
 * Skia's `Atlas` batching.
 */

import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { Group, Image, select, useImage, type SkImage } from '@shopify/react-native-skia';

import { ATLAS_MAP, frameFor } from '@/assets/atlas';
import { NOTE_SKIN_ATLAS } from '@/assets/registry';
import type { SkinId } from '@/assets/types';
import { laneAngleDeg, laneLength } from '@/game/geometry';
import type { NoteInstance } from '@/game/types';
import {
  NOTE_CELL_DESIGN_PX,
  alphaAt,
  holdBodyGeometry,
  holdPieceScale,
  isNoteVisible,
  noteScaleAt,
  songTimeToProgress,
  spriteRotationRad,
  type HoldBodyGeometry,
  type HoldPiece as HoldPieceShape,
} from './layout';

/** Design px per source px at the hit target, for one atlas cell. */
export const NOTE_SOURCE_SCALE = NOTE_CELL_DESIGN_PX / ATLAS_MAP.cellSize;

/**
 * The value an **off-screen** note's derived value returns, shared by every such note.
 *
 * Two things make this worth a module constant rather than a fresh object per frame:
 *
 * 1. **It allocates nothing**, which is the point — the cull exists so the notes nobody can see
 *    stop costing the UI runtime anything, and a literal here would still be a fresh object (and a
 *    fresh `transform` array inside it) sixty times a second per invisible note.
 * 2. **It carries the same keys the visible value does**, so `select(live, 'transform')` and
 *    `select(live, 'opacity')` bind the same scene-graph shape either way. That is what makes this a
 *    value-level cull rather than a conditional mount: no hook order moves, and Skia's node tree is
 *    structurally identical from the first frame to the last.
 *
 * The transform is a single `translateX: 0` — the sprite is drawn at the anchor with zero opacity,
 * so it is invisible wherever it lands, and a zero translate cannot take it off-canvas into a
 * non-finite coordinate that would be worse than the cost it saves.
 */
const HIDDEN_NOTE: { transform: { translateX: number }[]; opacity: number } = {
  transform: [{ translateX: 0 }],
  opacity: 0,
};

/**
 * Load the atlas sheet once, for the whole scene.
 *
 * A hook rather than a `useImage` call inside `NoteSprite` on purpose: `useImage` starts a
 * separate decode per call, so a per-sprite call would decode the same 1280×1024 PNG 116
 * times. The scene calls this once and passes the image down, which also makes
 * `NoteSprite` a pure function of its props and its clock.
 *
 * Returns `null` until the decode completes — the route's first frames.
 */
export function useNoteSkinImage(): SkImage | null {
  return useImage(NOTE_SKIN_ATLAS.image);
}

export type NoteSpriteProps = {
  /** The resolved chart note: lane geometry, type, timing, and `target` for a break. */
  note: NoteInstance;
  /** The decoded sheet, from `useNoteSkinImage` one level up. */
  image: SkImage | null;
  /** Song position in ms, written by the audio clock every frame. */
  songTime: SharedValue<number>;
  /** How long a note is on screen before its hit time — the note-speed setting. */
  travelMs: number;
  /**
   * The atlas row to draw with — the equipped cosmetic skin, from the run.
   *
   * Read **once per run** and passed down, not read from the store here: see the header. It is a
   * per-mount constant, so `frame` below is too, which is what `MemoNoteSprite`'s memo needs.
   */
  skin: SkinId;
};

export function NoteSprite({ note, image, songTime, travelMs, skin }: NoteSpriteProps) {
  /*
   * A break is drawn at the playfield's centre, not on its lane. `song.ts` hoists
   * `target: layout.centre` for exactly this reason and leaves `geometry` as lane 0's —
   * a placeholder that must never be drawn, or a break would fly down the upper-left lane.
   *
   * `note.target` rather than a layout prop: it *is* the centre for a break, hoisted at
   * resolve time, so taking it here keeps the prop surface to stable primitives and
   * cannot disagree with the layout the song was resolved against.
   */
  const isBreak = note.type === 'break';
  const from = isBreak ? note.target : note.geometry.from;
  const to = isBreak ? note.target : note.geometry.to;

  const frame = frameFor(skin, note.type);

  /*
   * Fixed for the note's life, so computed once on the JS thread: the rotation, from the
   * lane's own angle plus the type's art offset, and a hold's body, from its own duration.
   * A break has no lane; its art is a star, so any angle draws the same silhouette and 0 is
   * the honest one.
   */
  const rotationRad = isBreak ? 0 : spriteRotationRad(note.type, laneAngleDeg(note.geometry), note.slideDir);

  const hold = note.type === 'hold' ? holdBodyFor(note, travelMs, frame) : null;

  // Hoisted to consts so the worklet closure captures numbers rather than an object graph.
  // A worklet that closed over `note` would deep-copy it to the UI runtime at mount; four
  // numbers are free.
  const fromX = from.x;
  const fromY = from.y;
  const toX = to.x;
  const toY = to.y;
  const noteTimeMs = note.timeMs;

  const live = useDerivedValue(() => {
    // `songTimeToProgress`, `isNoteVisible`, `noteScaleAt` and `alphaAt` are the worklets in
    // `./layout`: the formula has one home and the renderer calls it rather than restating it.
    const progress = songTimeToProgress(noteTimeMs, songTime.value, travelMs);

    /*
     * The cull, and the whole point is that it stops **before** building the frame's value.
     *
     * `isNoteVisible` has existed in `layout.ts` and been tested since milestone 5, but nothing
     * called it: every one of the chart's notes — 199 on Neon Skyline Expert — was drawn at
     * opacity 0 rather than skipped, and each one allocated a fresh `transform` array plus four
     * transform objects on **every frame**. At 60 Hz that is roughly a thousand short-lived objects
     * a second from the notes nobody can see, which is exactly the garbage the UI runtime collects
     * while it is also trying to pace the notes that *are* visible. Under a dense section that is
     * the irregular frame pacing that reads as notes flying glitchily.
     *
     * Returning the shared `HIDDEN_NOTE` value instead makes an off-screen note allocate nothing
     * at all — the compare is two numbers and the object is reused for the run's life. Skia binds
     * the same `select` keys either way, so the scene graph's shape does not change and the hook
     * order is untouched: this is a value-level cull, not a conditional mount, which is what keeps
     * it safe to do inside a worklet.
     */
    if (!isNoteVisible(progress)) return HIDDEN_NOTE;

    return {
      // `notePositionAt` is not a worklet and is one line; this is its spelling on the UI
      // runtime — the same trade `useSongClock` makes for `clock.timeAt`. If you change
      // one, change the other.
      transform: [
        { translateX: fromX + (toX - fromX) * progress },
        { translateY: fromY + (toY - fromY) * progress },
        { scale: NOTE_SOURCE_SCALE * noteScaleAt(progress) },
        { rotate: rotationRad },
      ],
      opacity: alphaAt(progress),
    };
  });

  /*
   * Before the atlas decodes there is nothing to draw. `Image` accepts a null image, but a
   * null image inside a clip still records a scene graph per note for no picture; the early
   * return keeps the first frames cheap. It is also the route's honest state for a moment.
   */
  if (image === null) return null;

  return (
    <Group transform={select(live, 'transform')} opacity={select(live, 'opacity')}>
      {hold === null ? (
        <FrameImage image={image} frame={frame} />
      ) : (
        <HoldBody image={image} frame={frame} hold={hold} />
      )}
    </Group>
  );
}

/* -------------------------------------------------------------------------- */
/* One rect out of the sheet                                                  */
/* -------------------------------------------------------------------------- */

/** A frame's numbers, as `frameFor` returns them. A hold's `nineSlice` is validated present. */
type Frame = ReturnType<typeof frameFor>;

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
 * above converts source px to design px.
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
 * One clipped frame — every type except a hold.
 *
 * The clip is the frame's ink box and the image is the whole sheet offset so the frame's first
 * pixel sits on it, which draws exactly the frame and nothing around it.
 */
function FrameImage({ image, frame }: { image: SkImage; frame: Frame }) {
  const box = frameBox(frame);

  return (
    <Group clip={{ x: box.left, y: box.top, width: frame.w, height: frame.h }}>
      <Image image={image} {...sheetImageRect(frame.x, frame.y, box.left, box.top)} />
    </Group>
  );
}

/* -------------------------------------------------------------------------- */
/* A hold: three clipped pieces, the middle one stretched                     */
/* -------------------------------------------------------------------------- */

/**
 * A hold's body length, from its resolved end time.
 *
 * `song.ts` guarantees a hold carries `endTimeMs`; the `?? note.timeMs` is for the type checker
 * and produces a zero-duration hold, which `layout.ts` floors to the art's own proportions
 * rather than a negative body.
 */
function holdBodyFor(note: NoteInstance, travelMs: number, frame: Frame): HoldBodyGeometry | null {
  const slice = frame.nineSlice;

  /*
   * A validated map guarantees a hold's insets — `atlas.ts` fails loudly at import otherwise —
   * and a `y`-stretch hold would need the pieces transposed, which neither shipped skin asks
   * for. Refusing here rather than guessing keeps a regenerated atlas from silently
   * misplacing the art; the fallback draws the frame undivided so the note is still visible.
   */
  if (!slice || slice.stretchAxis !== 'x') return null;

  const durationMs = Math.max(0, (note.endTimeMs ?? note.timeMs) - note.timeMs);

  return holdBodyGeometry({
    durationMs,
    travelMs,
    laneLengthPx: laneLength(note.geometry),
    sourceScale: NOTE_SOURCE_SCALE,
    frameWidth: frame.w,
    anchorX: frame.anchorX,
    slice: { left: slice.left, right: slice.right },
  });
}

/**
 * A hold, drawn as its 9-slice.
 *
 * The whole purpose of the insets is that a hold's body grows with its duration while its head
 * cap stays the art it is — so both caps are drawn at their source size and only the middle band
 * is stretched. `layout.ts#holdPieces` owns where the three pieces go; this turns them into
 * nodes.
 *
 * The head is the frame's **right** cap: the generator draws the body's star at the leading end
 * (`cx: 190` of a 200 px frame) and records `anchorOrigin: "cap-head"` with `anchorX: 162`, which
 * is why the anchor is not the frame's centre. So the tail extends in **−x from the head** —
 * the direction the note came *from*, because a hold's tail is at a later song time and
 * therefore less far along the lane.
 */
function HoldBody({
  image,
  frame,
  hold,
}: {
  image: SkImage;
  frame: Frame;
  hold: HoldBodyGeometry | null;
}) {
  // No usable insets: draw the frame whole rather than inventing a split. The note is still a
  // hold, just not a stretched one, which is the honest degradation.
  if (hold === null) return <FrameImage image={image} frame={frame} />;

  return (
    <Group>
      <HoldPiece image={image} frame={frame} piece={hold.pieces.tail} />
      <HoldPiece image={image} frame={frame} piece={hold.pieces.band} />
      <HoldPiece image={image} frame={frame} piece={hold.pieces.head} />
    </Group>
  );
}

/**
 * One 9-slice piece.
 *
 * A piece shows `sourceWidth` of the frame's pixels but is drawn `destWidth` wide; the ratio is
 * the stretch, and it is exactly 1 for both caps. `fit="fill"` onto a rect of
 * `ATLAS_MAP.width × ratio` gives the sheet that scale, and the rect's origin is placed so the
 * source pixel `sourceLeftInFrame` lands on the piece's destination left edge.
 *
 * The clip is what limits the drawing to the piece: without it the scaled sheet would spill
 * across the whole frame (and into the neighbouring atlas cells).
 */
function HoldPiece({ image, frame, piece }: { image: SkImage; frame: Frame; piece: HoldPieceShape }) {
  const stretch = holdPieceScale(piece);

  /*
   * The piece's destination left edge is already measured from the anchor — the outer group's
   * origin — so it is used as-is. Adding `-frame.anchorX` here would subtract the anchor twice
   * and slide every hold's body a cap's width along its lane.
   */
  const destLeft = piece.destLeft;
  const destTop = -frame.anchorY;

  return (
    <Group clip={{ x: destLeft, y: destTop, width: piece.destWidth, height: frame.h }}>
      <Image
        image={image}
        fit="fill"
        x={destLeft - piece.sourceLeftInFrame * stretch}
        y={destTop - frame.y}
        width={ATLAS_MAP.width * stretch}
        height={ATLAS_MAP.height}
      />
    </Group>
  );
}
