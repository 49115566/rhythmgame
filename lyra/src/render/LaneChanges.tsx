/**
 * The lane-change arcs — phase 4, milestone 5.
 *
 * Every planned arc of the run, drawn as a quadratic Bézier between its two **resolved** targets:
 * the whole arc in gold, its progress fill derived on the UI runtime from the run's one `songTime`,
 * and the atlas's third column as a marker at the head target, turned by its chord.
 *
 * # A sibling of the playfield, never a prop through it
 *
 * `playfield.test.ts`'s scope guard fails if `Playfield.tsx` so much as mentions `songTime`,
 * `useDerivedValue` or `Judgement`, and that guard is the reason this layer is mounted by
 * `app/game.tsx` inside the same `<Group transform>` as `<NoteLayer>` and `<EffectsLayer>`, rather
 * than as a prop into the static art. It takes the picture's `arcs`, the decoded sheet, one atlas
 * frame, a clock and the playfield centre, and it **decides nothing**: no chart, no lane model, no
 * judgement, no fold, no skin lookup.
 *
 * It is mounted **between** `<Playfield>` and `<NoteLayer>`, which is also a picture decision: an arc
 * is playfield furniture and a note flies over it. It draws over the rails and the targets, and that
 * is intended — the arc is the gesture those two marks are for.
 *
 * # The marker arrives as a frame, not as a skin
 *
 * The route passes `frame={frameFor(runSkin, 'laneChange')}`. Two reasons, and the second is the
 * load-bearing one:
 *
 * - `frameFor` returns an object out of `atlas.ts`'s deep-frozen module table, so it is the *same
 *   object* on every render — this layer's `memo` and each arc's hold without a single `useMemo`
 *   here, where a `skin` prop would have to be resolved inside the layer and the frame re-derived on
 *   every mount;
 * - the run's skin reaches the note layer through exactly one `skin={runSkin}`, which is the seam
 *   `noteSkin.test.ts` asserts ("a second answer"). A second `skin={…}` for four marks would be a
 *   second place a skin is decided, and the honest alternative — resolving the frame here from a skin
 *   prop — buys nothing the frame does not already carry.
 *
 * # The four presentation constants, and where they come from
 *
 * `ARC_COLOUR`, `ARC_STROKE_PX`, `ARC_FILL_COLOUR` and `ARC_FILL_OPACITY` are **presentation**
 * constants, not difficulty knobs, so they do not live in `tuning.ts` — `NoteSprite.tsx`'s
 * `HOLD_HELD_GREY` precedent, one layer over. They live here rather than in `layout.ts` because
 * they decide no arithmetic: `layout.ts` is where a Node test can read a number, and these are a
 * colour, a width and an opacity chosen against four skins' ink.
 *
 * Gold, and fixed: the arc says "these two targets are one gesture" in every song, and the marker at
 * its head is drawn from the skin's own third column. The fill is white at the hold's own opacity
 * for the same reason the hold has one — it is the same idea, a core that advances on the clock, and
 * the two should read alike.
 *
 * # What it draws, and the order
 *
 * Per arc: the **full** path, then the fill, then the marker. The full arc is a static string built
 * once when the arc mounts (`arcPath`, on the JS thread — it is a plain function); the fill is the
 * only per-frame string in this file; the marker's rotation is fixed for the arc's life
 * (`laneChangeRotationDeg`, also plain, resolved here on the JS thread).
 *
 * # The arc approaches, because every other note does
 *
 * Phase 4's D7 drew the whole arc from the instant it spawned, with the marker pinned on the start
 * target for the note's entire life. The effect was a note that gave no read on *when* it means
 * anything: a finished picture, at full length, ~1.45 s early, with nothing moving to say which end
 * arrives first.
 *
 * So both ends travel out of the **playfield centre** at note speed (`layout.ts#laneArcSpanAt`):
 * the press end lands on the start target exactly at `headMs`, and the release end lands on the end
 * target exactly at `endMs`, which means it leaves the centre `endMs − travelMs` — later than the
 * press end whenever the arc is longer than one travel time. The arc therefore unfurls, and its two
 * ends are two instants of one gesture rather than two points of one shape.
 *
 * Nothing is invented about what happens after the end: the ghost's solidity after a release is
 * `laneTargetStates`' business, not this layer's, and a failed run drops its open arcs unjudged, so
 * the picture can freeze mid-arc. Both are harmless, and second-guessing the reducer here would be a
 * second judge.
 *
 * # Visibility, derived on the UI runtime
 *
 * One `useDerivedValue` per arc returns `{ path, opacity }`, and an arc outside `[spawnMs, endMs]`
 * returns the shared `HIDDEN_ARC` — the same value-level cull `NoteSprite` uses, for the same
 * reason: a culled arc allocates nothing, binds the same `select` keys either way, and keeps the
 * hook order and the scene graph's shape fixed. `spawnMs` is `headMs − travelMs` and comes from the
 * session (`LaneArc`), because the spawn instant is a fact about the run, not about the drawing.
 *
 * A `NaN` song time — the clock before its first anchor — fails the window test and hides, which is
 * `alphaAt`'s and `arcFillProgress`'s posture for the same input: silence rather than a path at
 * `NaN`.
 *
 * # The fill's cap is `butt`, deliberately
 *
 * `arcProgressPath` at fraction 0 is a bare `M` at the start point, and the fill is 0 for the whole
 * `[spawnMs, headMs]` window — roughly the note's travel time. With a round cap, Skia draws a **dot**
 * at the point, so every arc would carry a blob on its head for a second and a half before the press.
 * A butt cap draws nothing for a path with no length, which is the honest picture: the arc is drawn,
 * its fill has not started.
 */

import { memo } from 'react';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { Group, Path, select, type SkImage, type Transforms3d } from '@shopify/react-native-skia';

import type { AtlasFrame } from '@/assets/types';
import type { Point } from '@/game/geometry';
import type { LaneArc } from '@/game/session';
import { FrameImage, NOTE_SOURCE_SCALE } from './AtlasFrame';
import {
  ARC_FILL_SEGMENTS,
  alphaAt,
  arcFillProgress,
  arcProgressPath,
  laneArcSpanAt,
  laneChangeRotationDeg,
} from './layout';

/**
 * `Tuning choice:` the arc's own line.
 *
 * A fixed gold rather than the song's `palette.glow`, and the choice is about what the object *is*:
 * a lane change says the same thing in every song, and the marker drawn at its head comes from the
 * skin, so a per-song arc colour would pull the arc and its own head apart. Gold is also the hue the
 * Default skin's third column already uses, so the two halves of the object agree on the commonest
 * skin.
 */
export const ARC_COLOUR = '#E8B84B';

/**
 * The arc's stroke width, design px — the playfield's own weight, so the furniture shares one weight.
 *
 * Not thinner, and that is a measurement rather than a preference: the polyline's flattening at 24
 * segments is ≤ 0.034 px, so a 3 px stroke along it is the resolution the arc was sampled at, the
 * same number `PLAYFIELD_STROKE_PX` gives the rectangle and the rings are drawn inside of.
 */
export const ARC_STROKE_PX = 3;

/** The progress fill's colour and opacity — a white core, so it reads over four skins' arc colours. */
export const ARC_FILL_COLOUR = '#FFFFFF';
export const ARC_FILL_OPACITY = 0.6;

/**
 * The value an **off-window** arc's derived value returns, shared by every such arc.
 *
 * `HIDDEN_NOTE`'s reasoning, applied to one string and one number: it allocates nothing per frame,
 * and it carries exactly the keys the visible value does, so `select(live, 'path')` and
 * `select(live, 'opacity')` bind the same scene-graph shape whether the arc is on screen or not.
 *
 * The path is a bare `M` at the origin rather than an empty string, because a `path` prop is parsed
 * as SVG and an empty string is not a path — a culled arc must still bind something Skia can read.
 * Opacity 0 makes where it lands irrelevant.
 */
const HIDDEN_ARC: ArcFrame = {
  path: 'M 0 0',
  fillPath: 'M 0 0',
  opacity: 0,
  markerTransform: [{ translateX: 0 }],
};

/**
 * What one arc's derived value returns, visible or culled.
 *
 * Four keys, not two, since the arc became a moving shape: the arc's own polyline, its fill, the
 * group's opacity, and the marker's transform (the marker rides the press end now, so its position
 * is per-frame — the reason `markerTransform` exists rather than a static `transform` prop).
 */
type ArcFrame = {
  path: string;
  fillPath: string;
  opacity: number;
  markerTransform: Transforms3d;
};

export type LaneChangesProps = {
  /** The run's planned arcs, from `lanePictureOf(state).arcs` — resolved, in chart order. */
  arcs: readonly LaneArc[];
  /** The decoded skin sheet, from the route's one `useNoteSkinImage`. */
  image: SkImage | null;
  /** Song position in ms, written by the audio clock every frame. */
  songTime: SharedValue<number>;
  /**
   * The marker's frame — `frameFor(runSkin, 'laneChange')`, resolved by the route.
   *
   * A stable object out of the atlas's frozen module table, so it costs this layer's memo nothing:
   * see the header for why it is a frame rather than the run's skin id.
   */
  frame: AtlasFrame;
  /**
   * The playfield centre, which the arc bows toward (`arcControlPoint`).
   *
   * A prop rather than a lookup here, for `EffectsLayer`'s `breakAnchor` reason: the layer decides
   * no geometry. It is the **device** layout's centre, so it cannot be a constant in this file.
   */
  centre: Point;
};

/**
 * The arc layer.
 *
 * `memo`-wrapped for `NoteLayer`'s and `EffectsLayer`'s reason: the route re-renders every frame,
 * and every prop here keeps its identity across those renders — `arcs` is the memoised picture's own
 * field, `image` is one decode's result, `frame` is a module-table object, and `songTime` and
 * `centre` are a shared value and the memoised layout's centre. So this mounts once per run and all
 * of the motion happens on the UI runtime.
 */
export const LaneChanges = memo(function LaneChanges({
  arcs,
  image,
  songTime,
  frame,
  centre,
}: LaneChangesProps) {
  /*
   * Before the sheet decodes there is nothing to draw a marker from. `Image` accepts a null image,
   * but an arc drawn with no head marker is a different picture from the one this layer promises, so
   * the honest first frames are empty — the same early return `NoteSprite` makes.
   */
  if (image === null) return null;

  return (
    <Group>
      {arcs.map(arc => (
        <MemoLaneArc
          key={arc.index}
          arc={arc}
          image={image}
          songTime={songTime}
          frame={frame}
          centre={centre}
        />
      ))}
    </Group>
  );
});

/**
 * One arc: its unfurling path, its fill and its marker.
 *
 * Everything static is resolved **here, on the JS thread** — `laneChangeRotationDeg` is a plain
 * function and a worklet may not call a plain function, so the marker's angle is computed once. The
 * moving geometry is not static any more: both endpoints travel, so the path, the control point and
 * the marker's position are all derived from the run's clock inside the one `useDerivedValue`, and
 * the worklet calls only `layout.ts`'s two worklets (`laneArcSpanAt`, `arcProgressPath`).
 *
 * The worklet captures the three plain points and four numbers it needs, not the `arc` object — the
 * same trade `NoteSprite` makes for its coordinates.
 */
function LaneArcView({
  arc,
  image,
  songTime,
  frame,
  centre,
}: {
  arc: LaneArc;
  image: SkImage;
  songTime: SharedValue<number>;
  frame: AtlasFrame;
  centre: Point;
}) {
  const from = arc.from;
  const to = arc.to;

  // Fixed for the arc's life: the chord, and so the marker's angle. Resolved once, on the JS thread.
  const rotationDeg = laneChangeRotationDeg(from, to);

  /*
   * The run's one clock, read on the UI runtime — the window test, both endpoints and the fill are
   * in the same worklet, so a pause freezes all of them for free (a paused clock stops writing
   * `songTime`, and there is no pause check anywhere in this file).
   *
   * `spawnMs`/`headMs`/`endMs`/`travelMs` are hoisted to consts so the worklet closes over numbers
   * rather than an object graph.
   */
  const spawnMs = arc.spawnMs;
  const headMs = arc.headMs;
  const endMs = arc.endMs;
  // The travel a note takes to reach a target — `spawnMs` is exactly `headMs − travelMs`, and the
  // session already applies the finite guard, so deriving it here cannot disagree with the window.
  const travelMs = headMs - spawnMs;
  const centreX = centre.x;
  const centreY = centre.y;
  const fromX = from.x;
  const fromY = from.y;
  const toX = to.x;
  const toY = to.y;

  const live = useDerivedValue<ArcFrame>(() => {
    const songTimeMs = songTime.value;
    // The window is the arc's own life: `[spawnMs, endMs]`, the press end's travel to the release
    // end's arrival. A `NaN` song time fails this comparison, so the arc is silent on that frame.
    if (!(songTimeMs >= spawnMs && songTimeMs <= endMs)) return HIDDEN_ARC;

    /*
     * The unfurling shape, and the fill.
     *
     * `laneArcSpanAt` is given the centre and the two targets as plain objects — it is a worklet, and
     * a worklet may take freshly built ones — and returns both moving endpoints plus the control
     * point it derived from them. `arcProgressPath` then samples that moving curve, so the fill and
     * the arc share one grid exactly as they did when the curve was static: at fraction 1 it emits
     * the arc's own polyline character for character, which is why the two calls below cannot
     * disagree.
     */
    const span = laneArcSpanAt({
      centre: { x: centreX, y: centreY },
      from: { x: fromX, y: fromY },
      to: { x: toX, y: toY },
      headMs,
      endMs,
      songTimeMs,
      travelMs,
    });

    // At most four arcs, at most 26 points each, only while an arc is on screen:
    // `ARC_FILL_SEGMENTS` is fixed, so two strings per arc per frame is the whole per-frame cost.
    return {
      path: arcProgressPath(span.a, span.control, span.b, 1, ARC_FILL_SEGMENTS),
      fillPath: arcProgressPath(
        span.a,
        span.control,
        span.b,
        arcFillProgress(headMs, endMs, songTimeMs),
        ARC_FILL_SEGMENTS,
      ),
      opacity: alphaAt(span.aProgress),
      /*
       * The marker rides the **press end**, so it lands on the start target exactly at `headMs` like
       * any arriving note and says "press here" from there on. The transform order is `NoteSprite`'s
       * — translate, then scale source px to design px, then rotate about the anchor — which is the
       * order `spriteBoundsAt` models and the one the marker's canvas assertion sweeps.
       */
      markerTransform: [
        { translateX: span.a.x },
        { translateY: span.a.y },
        { scale: NOTE_SOURCE_SCALE },
        { rotate: (rotationDeg * Math.PI) / 180 },
      ],
    };
  }, [songTime, spawnMs, headMs, endMs, travelMs, centreX, centreY, fromX, fromY, toX, toY, rotationDeg]);

  return (
    <Group opacity={select(live, 'opacity')}>
      {/*
       * The arc itself, rebuilt every frame because both ends move. It is drawn before the fill so
       * the white core sits over the gold line, and both are under the marker.
       */}
      <Path
        path={select(live, 'path')}
        style="stroke"
        strokeWidth={ARC_STROKE_PX}
        strokeCap="round"
        strokeJoin="round"
        color={ARC_COLOUR}
      />
      {/*
       * The progress fill, over the arc and under the marker. `strokeCap="butt"` on purpose — see
       * the header: a round cap would draw a dot at the start for the whole pre-press window.
       */}
      <Path
        path={select(live, 'fillPath')}
        style="stroke"
        strokeWidth={ARC_STROKE_PX}
        strokeCap="butt"
        color={ARC_FILL_COLOUR}
        opacity={ARC_FILL_OPACITY}
      />
      {/* The head marker: the atlas's third column, riding the press end. */}
      <Group transform={select(live, 'markerTransform')}>
        <FrameImage image={image} frame={frame} />
      </Group>
    </Group>
  );
}

/**
 * `LaneArcView` memoised, `MemoNoteSprite`'s shape: the layer's `memo` is the one that matters (it
 * stops the walk when an arc's signature has not moved), and this one additionally stops the shared
 * `image` prop from being a reason to rebuild every arc's derived value.
 */
const MemoLaneArc = memo(LaneArcView);
