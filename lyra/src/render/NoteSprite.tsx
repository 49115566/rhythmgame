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
 * produces `{ transform, opacity, fillX, fillWidth }` and Skia binds it. Only the parts that
 * *move* are derived — rotation, frame rects and a hold's body length are fixed for the note's
 * life and are computed once on the JS thread at mount, while a hold's **progress fill** is the
 * one exception on the body: it is a length, so it changes every frame, and it advances from the
 * run's single `songTime` shared value. A pause stops writing that value, and the fill freezes
 * with no pause check anywhere in this file.
 *
 * # What is not here
 *
 * No judgement, no input, no hit test, no pooling. A chart mounts one sprite per note — 199 on
 * Neon Skyline Expert — and a handful are visible at once; drawing them all with a per-sprite
 * opacity is the honest first version, and a measured frame-rate number is what would justify
 * Skia's `Atlas` batching.
 */

import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import {
  Group,
  Image,
  Rect,
  select,
  useImage,
  type SkImage,
  type Transforms3d,
} from '@shopify/react-native-skia';

import { ATLAS_MAP, frameFor } from '@/assets/atlas';
import { NOTE_SKIN_ATLAS } from '@/assets/registry';
import type { SkinId } from '@/assets/types';
import { laneAngleDeg, laneLength } from '@/game/geometry';
import type { NoteInstance } from '@/game/types';
import {
  NOTE_CELL_DESIGN_PX,
  alphaAt,
  holdBodyGeometry,
  holdFillSourcePx,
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
 * How much of a hold's body the progress fill covers, by colour and opacity — and how far it is
 * inset from the body's own edges, in **source px**.
 *
 * These are **presentation** constants, not difficulty knobs, so they deliberately do not live in
 * `tuning.ts`: milestone 9's tuning pass would find them there and treat them as things a chart or
 * a difficulty tier tunes, when all they decide is how the fill reads against four skins' body
 * colours. That is `feedback/cues.ts#HEALTH_CRITICAL_THRESHOLD`'s precedent — a feedback number
 * that changes how the game *speaks*, kept out of the module that owns how hard it *is* — and
 * `docs/gameplay-tuning.md` is left untouched for the same reason.
 *
 * The values: white, because it has to separate from a saturated purple body (default), a flat
 * primary body and two pastel/tropical washes without inheriting any song's palette; 0.6, bright
 * enough to read as a moving core and low enough that the head's star still wins; 2 source px of
 * inset so the fill's edge sits inside the capsule's anti-aliased rim rather than on it.
 *
 * `HOLD_FILL_INSET_PX` is only meaningful on a skin whose frame *is* its body (default and
 * primary). On pastel and tropical the frame is taller than the capsule — a crossbar and a
 * sparkle spine respectively — so the fill's height, which the plan fixes at `frame.h`, runs past
 * the body's ink and is clipped by the band's rect, not by the capsule. The measured body ink
 * height on every committed skin is `nineSlice.top + nineSlice.bottom` (84, 56, 84, 72), which is
 * where a later pass would inset from; this milestone draws the approved `frame.h` and records the
 * measurement rather than changing the picture the plan describes.
 */
export const HOLD_FILL_COLOUR = '#FFFFFF';
export const HOLD_FILL_OPACITY = 0.6;
export const HOLD_FILL_INSET_PX = 2;

/**
 * The one object the sprite's `useDerivedValue` returns, visible or culled.
 *
 * Spelled as one type rather than inferred so `HIDDEN_NOTE` and the visible value can share it —
 * `SharedValue` is invariant in its type argument, so a narrower prop type would refuse the real
 * derived value rather than describe it. `transform` is Skia's own `Transforms3d`, because each
 * entry must name exactly one transform and a looser shape is not assignable to the node's prop.
 */
type NoteFrame = {
  transform: Transforms3d;
  opacity: number;
  /** The hold fill's left edge, in the frame's own source px. */
  fillX: number;
  /** The hold fill's length, in the frame's own source px. */
  fillWidth: number;
};

/**
 * The value an **off-screen** note's derived value returns, shared by every such note.
 *
 * Two things make this worth a module constant rather than a fresh object per frame:
 *
 * 1. **It allocates nothing**, which is the point — the cull exists so the notes nobody can see
 *    stop costing the UI runtime anything, and a literal here would still be a fresh object (and a
 *    fresh `transform` array inside it) sixty times a second per invisible note.
 * 2. **It carries the same keys the visible value does**, so `select(live, 'transform')`,
 *    `select(live, 'opacity')`, `select(live, 'fillX')` and `select(live, 'fillWidth')` bind the
 *    same scene-graph shape either way. That is what makes this a value-level cull rather than a
 *    conditional mount: no hook order moves, and Skia's node tree is structurally identical from
 *    the first frame to the last. The two fill keys are **load-bearing here** — a culled hold
 *    whose value lacks them would bind `undefined` into a rect's `x`/`width`, which is a `NaN`
 *    rect rather than an invisible one.
 *
 * The transform is a single `translateX: 0` — the sprite is drawn at the anchor with zero opacity,
 * so it is invisible wherever it lands, and a zero translate cannot take it off-canvas into a
 * non-finite coordinate that would be worse than the cost it saves.
 */
const HIDDEN_NOTE: NoteFrame = {
  transform: [{ translateX: 0 }],
  opacity: 0,
  fillX: 0,
  fillWidth: 0,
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
  const rotationRad = isBreak ? 0 : spriteRotationRad(note.type, laneAngleDeg(note.geometry));

  /*
   * A hold's span, hoisted as plain numbers: `holdBodyFor` derives the body's length from it, and
   * the fill's worklet needs the same three numbers at 60 Hz. Computing them once here is what
   * keeps the body and the fill from disagreeing about how long the hold is — `layout.ts
   * #holdFillSourcePx` documents that `durationMs` is the one denominator.
   */
  const holdEndMs = note.endTimeMs ?? note.timeMs;
  const holdDurationMs = Math.max(0, holdEndMs - note.timeMs);

  const hold = note.type === 'hold' ? holdBodyFor(note, holdDurationMs, travelMs, frame) : null;

  // Hoisted to consts so the worklet closure captures numbers rather than an object graph.
  // A worklet that closed over `note` would deep-copy it to the UI runtime at mount; four
  // numbers are free.
  const fromX = from.x;
  const fromY = from.y;
  const toX = to.x;
  const toY = to.y;
  const noteTimeMs = note.timeMs;

  /*
   * The fill grows **left from the band's right edge**, so the worklet needs that edge as a number,
   * plus the body length the fill is a fraction of. Both are zero for a note that is not a hold (or
   * a hold whose atlas frame has no usable insets), where the fill keys are never read — `HoldBody`
   * only draws a fill when there is a band to clip it to.
   */
  const bandRight = hold === null ? 0 : hold.pieces.band.destLeft + hold.pieces.band.destWidth;
  const bodySourceLength = hold === null ? 0 : hold.bodySourceLength;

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

    /*
     * The hold's progress fill, from the run's one `songTime`. It is a length, so it is derived
     * here rather than fixed at mount like the body — and it freezes on a pause for free, because
     * a paused clock stops writing `songTime`; no pause check belongs in this file.
     */
    const fillWidth = holdFillSourcePx({
      bodySourceLength,
      durationMs: holdDurationMs,
      headMs: noteTimeMs,
      endMs: holdEndMs,
      songTimeMs: songTime.value,
    });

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
      // The fill's left edge: the band's right edge less its own length, so it ends at the head's
      // shoulder and grows back toward the tail. After `transform`/`opacity` on purpose — the
      // cull-before-allocation scan in `memoBoundaries.test.ts` searches for `transform: [` after
      // `isNoteVisible(progress)`, and this keeps that reading intact.
      fillX: bandRight - fillWidth,
      fillWidth,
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
        <HoldBody image={image} frame={frame} hold={hold} live={live} />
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
 * A hold's body length, from its resolved duration.
 *
 * `durationMs` is passed in rather than re-derived here: the fill's worklet needs the same number,
 * and two spellings of `end − time` is exactly the drift that would let the fill and the body
 * disagree about how long the hold is. `song.ts` guarantees a hold carries `endTimeMs`; the
 * `?? note.timeMs` fallback lives at the one place the duration is computed, in `NoteSprite`.
 */
function holdBodyFor(
  note: NoteInstance,
  durationMs: number,
  travelMs: number,
  frame: Frame,
): HoldBodyGeometry | null {
  const slice = frame.nineSlice;

  /*
   * A validated map guarantees a hold's insets — `atlas.ts` fails loudly at import otherwise —
   * and a `y`-stretch hold would need the pieces transposed, which neither shipped skin asks
   * for. Refusing here rather than guessing keeps a regenerated atlas from silently
   * misplacing the art; the fallback draws the frame undivided so the note is still visible.
   */
  if (!slice || slice.stretchAxis !== 'x') return null;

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
 *
 * # The progress fill, and why it sits between the band and the head
 *
 * The fill is drawn **over the band and under the head**, and both halves of that are load-bearing:
 * over the band so it reads as a moving core rather than a stripe behind the art, and under the
 * head so it can never cover the star that says which end is the head.
 *
 * It is clipped to the **band's own destination rect** — the same numbers `HoldPiece` gives that
 * band, so the fill and the band cannot disagree about where the stretchable region is. The clip
 * is the only thing keeping the fill off the caps: a short hold's band is narrower than its fill
 * (`holdPieces` clamps `band.destWidth` to `max(0, headLeft − bandLeft)`, and a 120 ms hold's fill
 * is longer than its band on every skin), so without the clip the fill would paint over the
 * tail's star and the head's.
 *
 * `live` is threaded in because the fill is the one part of the body that moves: its length is a
 * function of the song time, so it is read from the sprite's single `useDerivedValue` rather than
 * computed at mount like the three pieces. The height is `frame.h` inset by
 * `HOLD_FILL_INSET_PX` — see that constant's comment for what that means on pastel and tropical,
 * whose frames are taller than their capsules.
 */
function HoldBody({
  image,
  frame,
  hold,
  live,
}: {
  image: SkImage;
  frame: Frame;
  hold: HoldBodyGeometry | null;
  live: SharedValue<NoteFrame>;
}) {
  // No usable insets: draw the frame whole rather than inventing a split. The note is still a
  // hold, just not a stretched one, which is the honest degradation.
  if (hold === null) return <FrameImage image={image} frame={frame} />;

  const band = hold.pieces.band;

  return (
    <Group>
      <HoldPiece image={image} frame={frame} piece={hold.pieces.tail} />
      <HoldPiece image={image} frame={frame} piece={band} />
      {/*
       * The fill, inside the band's clip and extending left from the band's right edge. The scale
       * group above turns source px into design px, so this is the frame's own pixels like every
       * other rect in `HoldBody`.
       */}
      <Group clip={{ x: band.destLeft, y: -frame.anchorY, width: band.destWidth, height: frame.h }}>
        <Rect
          x={select(live, 'fillX')}
          y={-frame.anchorY + HOLD_FILL_INSET_PX}
          width={select(live, 'fillWidth')}
          height={frame.h - 2 * HOLD_FILL_INSET_PX}
          color={HOLD_FILL_COLOUR}
          opacity={HOLD_FILL_OPACITY}
        />
      </Group>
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
