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
 * drift if `NOTE_CELL_DESIGN_PX` moved. That conversion, the anchor-relative box and the
 * clipped-cell blit live in `./AtlasFrame` since phase 4 milestone 5, because the
 * lane-change arc's head marker draws from the same sheet and a second copy of the blit
 * would drift.
 *
 * # What is not drawn here
 *
 * A **lane change** is not a sprite. Since phase 4's D7 it is a stationary arc with a marker
 * at its head target, drawn by `LaneChanges.tsx`; `NoteLayer` skips those notes. This file
 * keeps `frameFor(skin, 'laneChange')` reachable through its `skin` prop — the marker's layer
 * resolves the same frame — but its own `map` never runs for one.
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
import { FrameImage, NOTE_SOURCE_SCALE, type Frame } from './AtlasFrame';
import {
  alphaAt,
  holdBodyGeometry,
  holdDrawProgress,
  holdRemainingSourcePx,
  holdPieceScale,
  holdShrink,
  isHoldVisible,
  isNoteVisible,
  noteScaleAt,
  songTimeToProgress,
  spriteRotationRad,
  type HoldBodyGeometry,
  type HoldPiece as HoldPieceShape,
} from './layout';

/**
 * How a hold's body is **greyed** while it is actually being held — and how far the wash is inset
 * from the body's edges, in **source px**.
 *
 * These are **presentation** constants, not difficulty knobs, so they deliberately do not live in
 * `tuning.ts`: a tuning pass would find them there and treat them as things a chart or a difficulty
 * tier tunes, when all they decide is how a held hold reads against four skins' body colours. That
 * is `feedback/cues.ts#HEALTH_CRITICAL_THRESHOLD`'s precedent — a feedback number that changes how
 * the game *speaks*, kept out of the module that owns how hard it *is*.
 *
 * # Grey means "you have it", and only then
 *
 * The wash is drawn **only while the hold is live** (`state.openHolds` contains it), so it is a
 * statement about the player's own gesture rather than about the note. An approaching hold is in the
 * skin's normal colours, and so is one the player never managed to claim: nothing turns grey unless
 * the start was performed correctly, which is what makes greying legible as "scorable from here".
 *
 * The values: a neutral grey, because it has to read against a saturated purple body (default), a
 * flat primary body and two pastel/tropical washes *without* inheriting any song's palette, and
 * because "grey" is the word the picture is described with; 0.45, low enough that the body's own
 * silhouette and its skin's identity still show through — the note is held, not erased — and high
 * enough to separate from all four bodies at a glance. 2 source px of inset so the wash's edge sits
 * inside the capsule's anti-aliased rim rather than on it.
 */
export const HOLD_HELD_GREY = '#8E8E93';
export const HOLD_HELD_GREY_OPACITY = 0.45;
export const HOLD_HELD_INSET_PX = 2;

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
  /** The transform that slides the hold's tail cap toward its head — `holdShrink`'s `tailShift`. */
  tailTransform: Transforms3d;
  /**
   * The transform that narrows the hold's stretch band about its right edge — `holdShrink`'s
   * `bandScale`, spelled out because a `Transforms3d` entry's fields must be plain numbers: only a
   * whole `transform` prop accepts a `select`, so the array has to be built in the worklet rather
   * than assembled from derived scalars at the call site.
   */
  bandTransform: Transforms3d;
  /** The held wash's opacity: non-zero exactly while this hold is open. */
  heldGrey: number;
};

/**
 * The value an **off-screen** note's derived value returns, shared by every such note.
 *
 * Two things make this worth a module constant rather than a fresh object per frame:
 *
 * 1. **It allocates nothing**, which is the point — the cull exists so the notes nobody can see
 *    stop costing the UI runtime anything, and a literal here would still be a fresh object (and a
 *    fresh `transform` array inside it) sixty times a second per invisible note.
 * 2. **It carries the same keys the visible value does**, so every `select(live, …)` binds the same
 *    scene-graph shape either way. That is what makes this a value-level cull rather than a
 *    conditional mount: no hook order moves, and Skia's node tree is structurally identical from
 *    the first frame to the last. The three hold keys are **load-bearing here** — a culled hold
 *    whose value lacked them would bind `undefined` into a transform or an opacity, which is a
 *    `NaN` node rather than an invisible one.
 *
 * The transform is a single `translateX: 0` — the sprite is drawn at the anchor with zero opacity,
 * so it is invisible wherever it lands, and a zero translate cannot take it off-canvas into a
 * non-finite coordinate that would be worse than the cost it saves. The two hold transforms are
 * identity arrays for the same reason: a culled note's ink is already hidden by `opacity`, and the
 * identity cannot introduce a `NaN`.
 */
const HIDDEN_NOTE: NoteFrame = {
  transform: [{ translateX: 0 }],
  opacity: 0,
  tailTransform: [{ translateX: 0 }],
  bandTransform: [{ translateX: 0 }],
  heldGrey: 0,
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
  /**
   * The note indices whose hold is **open right now** — `state.openHolds`, as a shared value.
   *
   * A hold's body only greys while its start has actually been claimed, so this is the fact the
   * sprite cannot compute for itself: it comes from the session, not from the clock. A shared value
   * rather than a prop per note because it changes at input speed while the layer's props must keep
   * their identity for the memo (`memoBoundaries.test.ts` is the alarm) — one array, written from a
   * `useEffect` on `state.openHolds`, read inside the sprite's derived value.
   */
  heldHolds: SharedValue<readonly number[]>;
};

export function NoteSprite({ note, image, songTime, travelMs, skin, heldHolds }: NoteSpriteProps) {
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
   * the shrinking worklet needs the same two numbers at 60 Hz. Computing them once here is what
   * keeps the body and its shrink from disagreeing about how long the hold is — `layout.ts
   * #holdRemainingSourcePx` documents that `durationMs` is the one denominator.
   */
  const holdEndMs = note.endTimeMs ?? note.timeMs;
  const holdDurationMs = Math.max(0, holdEndMs - note.timeMs);

  const hold = note.type === 'hold' ? holdBodyFor(note, holdDurationMs, travelMs, frame) : null;
  /*
   * Keyed on the note's **type**, not on `hold !== null`: a hold whose atlas frame has no usable
   * 9-slice insets falls back to drawing the frame whole (`HoldBody`'s honest degradation), and that
   * fallback sprite is still a hold with a duration — culling it at the travel bound would bring the
   * bug back in exactly the case where the art is already broken.
   */
  const isHold = note.type === 'hold';

  // Hoisted to consts so the worklet closure captures numbers rather than an object graph.
  // A worklet that closed over `note` would deep-copy it to the UI runtime at mount; four
  // numbers are free.
  const fromX = from.x;
  const fromY = from.y;
  const toX = to.x;
  const toY = to.y;
  const noteTimeMs = note.timeMs;
  /** This note's index in the session's own list — what `heldHolds` is keyed by. */
  const noteIndex = note.index;

  /*
   * The band's two edges and the body's full length, which the shrink is expressed against. All zero
   * for a note that is not a hold (or a hold whose atlas frame has no usable insets), where the
   * shrink keys are never read — `HoldBody` only draws a 9-slice when there is one.
   */
  const bandLeft = hold === null ? 0 : hold.pieces.band.destLeft;
  const bandRight = hold === null ? 0 : hold.pieces.band.destLeft + hold.pieces.band.destWidth;
  const bodySourceLength = hold === null ? 0 : hold.bodySourceLength;

  const live = useDerivedValue(() => {
    // `songTimeToProgress`, `isNoteVisible`, `noteScaleAt` and `alphaAt` are the worklets in
    // `./layout`: the formula has one home and the renderer calls it rather than restating it.
    const travelProgress = songTimeToProgress(noteTimeMs, songTime.value, travelMs);

    /*
     * The cull, by type, and the whole point is that it stops **before** building the frame's value.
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
     *
     * # A hold is culled by its own span, not by the travel bound
     *
     * `CULL_MAX_PROGRESS` is an overshoot distance for a *missed* note, not a duration. The shipped
     * holds are 1379–1715 ms against a 1454.5 ms travel, so a hold's tail sits near progress 2 and
     * the travel bound culled the whole sprite about 204 ms after its head landed — while the player
     * was still holding it, and with its fill at roughly a quarter. `layout.ts#isHoldVisible` is the
     * duration-based window instead; `playfield.test.ts` pins both bounds.
     */
    const progress = isHold
      ? holdDrawProgress(noteTimeMs, songTime.value, travelMs)
      : travelProgress;
    const visible = isHold
      ? isHoldVisible(noteTimeMs, holdEndMs, songTime.value, travelMs)
      : isNoteVisible(travelProgress);
    if (!visible) return HIDDEN_NOTE;

    /*
     * The hold's body, eaten at the target. It is a length, so it is derived here rather than fixed
     * at mount like the 9-slice's pieces — and it freezes on a pause for free, because a paused
     * clock stops writing `songTime`; no pause check belongs in this file.
     *
     * `holdRemainingSourcePx` falls to 0 exactly at `endMs`, which is the instant `isHoldVisible`
     * culls the sprite: the body's trailing end reaches the hit target and the note is gone. Before
     * that, the head is pinned on the target by `holdDrawProgress`, so the greyed section's inner end
     * stands over the pad the player is holding and the note is consumed there.
     */
    const remainingSourcePx = holdRemainingSourcePx({
      bodySourceLength,
      durationMs: holdDurationMs,
      headMs: noteTimeMs,
      songTimeMs: songTime.value,
    });
    const { tailShift, bandScale } = holdShrink({
      bodySourceLength,
      remainingSourcePx,
      bandLeft,
      bandRight,
    });

    /*
     * The two transforms that eat the body at the target, built here rather than at the call site
     * because a `Transforms3d` entry's fields are plain numbers — only a whole `transform` prop
     * takes a `select`, so the arrays have to be built inside the worklet.
     *
     * The tail cap slides toward the head by `tailShift`; the band is scaled about its **right**
     * edge, so its right edge stays welded to the head while its left edge travels with the tail.
     * Both are the identity while the body is whole.
     */
    const tailTransform: Transforms3d = [{ translateX: tailShift }];
    const bandTransform: Transforms3d = [
      { translateX: bandRight },
      { scaleX: bandScale },
      { translateX: -bandRight },
    ];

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
      // The hold's shrink, after `transform`/`opacity` on purpose — the cull-before-allocation scan
      // in `memoBoundaries.test.ts` searches for `transform: [` after the cull, and this keeps that
      // reading intact.
      tailTransform,
      bandTransform,
      /*
       * Zero unless this hold is one the player is **actually holding**, which is a fact from the
       * session rather than from the clock: `heldHolds` is written from `state.openHolds`, so a hold
       * nobody claimed never greys. A note that is not a hold has no index in that list and is 0 for
       * the same reason.
       */
      heldGrey: heldHolds.value.includes(noteIndex) ? HOLD_HELD_GREY_OPACITY : 0,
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
 * # The body is eaten at the target
 *
 * A hold's body is not a fixed length with a fill sweeping along it: it **shortens**, and it
 * shortens from the tail. The head stays pinned on the hit target (`holdDrawProgress`), so the
 * body's inner end is the pad the player is holding and its outer end closes in; at `endMs` the
 * trailing end reaches the target and the note is gone. `layout.ts#holdRemainingSourcePx` owns that
 * length and `holdShrink` turns it into the two transforms below.
 *
 * # Why transforms rather than resized rects
 *
 * The three pieces are laid out once at the hold's full length and their rects are fixed at mount —
 * only transforms animate. So the tail cap slides toward the head (`tailShift`) and the band is
 * scaled about its **right** edge (`bandScale`), which keeps its right edge welded to the head while
 * its left edge travels with the tail. The band's clip lives inside the scaled group, so it
 * narrows with it, and the atlas generator guarantees the band is flat — a narrower band drawn from
 * it is the same pixels the 9-slice would have produced for a body authored that short.
 *
 * # The held wash, and why it sits between the band and the head
 *
 * While the hold is open a neutral grey wash is drawn **over the band and under the head**, so it
 * reads as "you have this" and can never cover the star that says which end is the head. It is
 * clipped to the band's own destination rect — the same numbers `HoldPiece` gives that band — so the
 * wash cannot spill onto either cap. A hold nobody claimed never greys at all: the opacity comes
 * from the session's open holds, not from the note's own timing.
 *
 * `live` is threaded in because the shrink and the wash are the parts of the body that move: they
 * are functions of the song time and of the run's open holds, so they are read from the sprite's
 * single `useDerivedValue` rather than computed at mount like the three pieces. The wash's height is
 * `frame.h` inset by `HOLD_HELD_INSET_PX`.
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
      <Group transform={select(live, 'tailTransform')}>
        <HoldPiece image={image} frame={frame} piece={hold.pieces.tail} />
      </Group>
      <Group transform={select(live, 'bandTransform')}>
        <HoldPiece image={image} frame={frame} piece={band} />
      </Group>
      {/*
       * The held wash, inside the band's own clip so it can only ever paint the stretchable region.
       * The scale group above turns source px into design px, so this is the frame's own pixels like
       * every other rect in `HoldBody`.
       */}
      <Group clip={{ x: band.destLeft, y: -frame.anchorY, width: band.destWidth, height: frame.h }}>
        <Rect
          x={band.destLeft}
          y={-frame.anchorY + HOLD_HELD_INSET_PX}
          width={band.destWidth}
          height={frame.h - 2 * HOLD_HELD_INSET_PX}
          color={HOLD_HELD_GREY}
          opacity={select(live, 'heldGrey')}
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
