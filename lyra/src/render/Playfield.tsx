/**
 * The playfield's static art — phase 3, milestone 5; production art in phase 4, milestone 5.
 *
 * The song background, the playfield rectangle, the four lane rails, the diamond, and the five
 * targets (four corner rings plus the break target at the playfield's centre). Everything here is
 * drawn from `@/game/geometry` and `@/render/layout`, which are the layout contract and its
 * drawing arithmetic: this file makes **no** geometry decisions and **no** arithmetic ones, it
 * only turns them into Skia nodes. That is the milestone's own framing — "§3.2's geometry is
 * already exact in `geometry.ts`; this milestone only draws it" — and it is what keeps the
 * probe's numbers and the game's numbers identical.
 *
 * # The background bleed
 *
 * `project-description.md` §3.8: the stage is a fixed 16:10 crop of a wider screen, and
 * background art extends past the stage rather than being letterboxed into it. The shipped
 * art is 2400×1000 against the 1600×1000 canvas, so `fit="cover"` into the stage's rect
 * crops 400 px per side and nothing is distorted — which *is* the bleed. Using
 * `fit="contain"` here would letterbox 1600×667 of art into a 1000-tall stage and leave
 * bands, so the fit is not a detail.
 *
 * # Brightness, and why it is a black rect
 *
 * The settings row is "Background brightness" (`project-description.md` §3.5) and phase 5
 * owns the slider; this milestone gives it its first consumer by reading a default of 50.
 * Skia's paint has `opacity`, not a brightness multiply, and a `ColorMatrix` filter is
 * available — but a translucent black over the art is exactly a brightness reduction for a
 * dark neon background, is one node, and cannot tint. The formula is
 * `overlayOpacity = 1 − brightness/100`, so 100 is untouched art and 0 is black.
 *
 * # What this file does not draw
 *
 * Notes (`NoteSprite.tsx`), the HUD (`Hud.tsx`), and the break star's *expansion* — the
 * wireframe's `A_BREAK` describes the centre star growing to fill the rim, which is a
 * judgement animation and belongs to phase 8 with the judgement pop.
 *
 * # The rings are the hit radii — phase 4, milestone 4
 *
 * Every target ring here is drawn at `targetRingRadius(type)`, which *is*
 * `tuning.ts#hitRadiusPxFor(type)`: 80 for a corner, 170 for the break. Before this milestone
 * the corners were a 14 px marker, 5.7× smaller than the area a thumb had to cover, so the
 * picture said nothing about where a hit would land.
 *
 * Skia centres a `style="stroke"` stroke on the radius, so the drawn line sits *on* the hit
 * boundary rather than inside it — which is what makes "the target you can hit is the target
 * you can see" literally true, and what lets the break rim be the exact shape `A_BREAK`'s
 * expansion fills. The large radii are also why `geometry.ts` derives `layout.targetInset`:
 * an 80 px disc at a corner would otherwise hang off the playfield.
 *
 * # The Skia primitives this milestone chose — record kept here and in the mapping doc
 *
 * The plan recorded two capabilities as *assumed*, because the worktree had no `node_modules`
 * to check them against, and nominated a fallback for each. Both were resolved in favour of the
 * cheaper path, and these are the two decisions a reader needs:
 *
 * - **The halo is three stacked strokes, not `BlurMask`.** `@shopify/react-native-skia@2.14.0`
 *   does ship `Blur` (a mask filter) and `BlurMask`, so the blur was available — but the
 *   stacked-stroke idiom is the one this repository already uses in its own raster pipeline
 *   (`tools/lib/svg.mjs#blurViaStrokes`: the same silhouette at increasing widths and low
 *   opacity), and it has two advantages here beyond needing no filter support. It is
 *   **deterministic in a gradient**: a mask-filter blur of a gradient-stroked line bleeds the
 *   gradient's alpha in a way that depends on the device's filter implementation, while three
 *   strokes each carry the same gradient definition and cannot disagree about it. And it is
 *   **three nodes whose widths are arithmetic** (`railBandWidths`), so `playfield.test.ts` can
 *   state the halo's half-width — which is exactly what the "rails stay on the canvas" and "rail
 *   leads into its target" margins are measured against. A blurred stroke's effective width is
 *   a rendering property the test could not see.
 * - **The gradients are `LinearGradient` as a shape's child**, which is the idiom the package
 *   documents (`<Line><LinearGradient start end colors /></Line>`): the shader replaces the
 *   shape's paint, so one gradient definition drives all three rail strokes and the direction
 *   cannot drift between them. The rail runs `wash` → `glow` along its own `from → to` vector,
 *   and the diamond `#F2F2F7` → the song's `glow`. `PALETTE.lane` is kept as the rails' fallback
 *   colour — the shape's own `color` is what would paint if a gradient silently failed — rather
 *   than deleted the moment a gradient arrived.
 *
 * The bracket is drawn from a **path string built in `layout.ts`** (`bracketArc().path`): an
 * arc is 60° of a 92 px circle, and sixteen short lines are indistinguishable from the arc at a
 * 3 px stroke while being arithmetic a Node test can read. No arc primitive is relied on.
 *
 * # Static, and the scope guard that keeps it so
 *
 * Nothing in this file — or in `songPalette.ts` — takes `songTime`, a `Judgement`, or the
 * diagnostics accumulator as an input, and nothing imports a clock. Beat-synced lane glow,
 * particles, judgement pop and the break's expansion are phase 8's. `playfield.test.ts` asserts
 * that by reading this file's source with comments stripped, so the guard is checkable rather
 * than promised.
 */

import { memo } from 'react';
import { Image, Line, Path, Rect, Circle, Group, LinearGradient, RoundedRect, useImage } from '@shopify/react-native-skia';

import type { AssetModule } from '@/assets/types';
import { hitTargetCentre, targetRingRadius, type GameplayLayout, type Lane } from '@/game/geometry';
import {
  LANE_RAY_OPACITY,
  PLAYFIELD_CORNER_RADIUS_PX,
  PLAYFIELD_STROKE_PX,
  RAIL_BAND_OPACITY,
  bracketArc,
  diamondVertexTicks,
  railBandWidths,
  railSpan,
} from '@/render/layout';
import type { SongPalette } from '@/render/songPalette';

/*
 * `PLAYFIELD_STROKE_PX`, `LANE_RAY_OPACITY`, `LANE_RAY_END_FRACTION` and
 * `BACKGROUND_BRIGHTNESS_DEFAULT` keep their names, their meanings and their values. The first
 * three moved to `@/render/layout` in phase 4's milestone 5 because the milestone's assertions
 * have to measure the rails against them and a test cannot import a module that pulls in Skia;
 * they are re-exported here so `app/game.tsx` and phase 8 read the same names they always did.
 */
export { LANE_RAY_OPACITY, LANE_RAY_END_FRACTION, PLAYFIELD_STROKE_PX } from '@/render/layout';

/**
 * The default background brightness, 0–100.
 *
 * `Tuning choice:` as a *value* — §3.5 names the row and fixes no default — but the plan's
 * assumption is 50 and phase 5's slider replaces this constant with a stored setting. It
 * lives here rather than in `tuning.ts` for that reason: it is not a gameplay number and
 * milestone 9's document is about judgement and feel. When phase 5 adds the settings store
 * this becomes the slider's initial value, so the constant is exported for it to import.
 */
export const BACKGROUND_BRIGHTNESS_DEFAULT = 50;

/**
 * The wireframe's pencil-graphite idiom, restated for a dark stage.
 *
 * These are **structure**, not song identity: the playfield rectangle, the diamond, the target
 * rings and the ticks are the same colour on every song, so the song's own `glow` and `wash`
 * (from `songPalette.ts`) are what read as that song. None of these three has a row in
 * `tools/artgen/palettes.mjs`, which is why they are not mirrored there — see `songPalette.ts`.
 *
 * `lane` is kept as the rails' fallback colour, so a shape always has a paint of its own and a
 * gradient that failed to mount would draw phase 3's line rather than nothing.
 */
const PALETTE = {
  lane: '#5EE0C0',
  diamond: '#F2F2F7',
  target: '#F2F2F7',
} as const;

export type PlayfieldProps = {
  /** `BACKGROUNDS[songId]` — the 2400×1000 art, bled to fill the stage. */
  background: AssetModule;
  /**
   * Background brightness, 0–100. Defaulted rather than required so a caller that has no
   * setting yet — which is every caller this milestone — reads as the default.
   */
  brightness?: number;
  /**
   * The gameplay layout to draw — **the device's**, not the reference one.
   *
   * A prop rather than an import since phase 4's milestone 2: the playfield's `x` depends on
   * the canvas width, so importing `LANES`/`PLAYFIELD_*` would draw a 1600-wide playfield on a
   * 2027-wide screen. The layout carries its own `canvasWidth`/`canvasHeight`, which is what the
   * background's `cover` rect and the brightness overlay are sized from — so the art cannot
   * disagree with the lanes about how big the canvas is.
   */
  layout: GameplayLayout;
  /**
   * How many lanes are **live** right now — schema v2's row count.
   *
   * Optional and defaulted to every lane, so a caller that predates the row model (the probe, a
   * test, the static-art assertions) draws exactly the six-lane playfield it always did.
   *
   * A row change is *the number of rails and targets on screen*, so this is the one prop that
   * makes a row swipe visible: `layout.lanes` is always the full six, and the live set is its
   * prefix. Nothing else about the drawing changes — a lane that is out of the count is simply not
   * drawn, and the lanes that remain keep their geometry exactly, so a note does not move when a
   * row appears beside it.
   */
  rowCount?: number;
  /**
   * The song's colours — `SONG_PALETTE[songId]` from `@/render/songPalette`.
   *
   * **Required, not defaulted**, and deliberately so: there is exactly one call site, and a
   * default would silently draw one song's colours on another — a bug that looks like art. Taking
   * the resolved palette rather than a `songId` also keeps this component from importing the
   * palette table, so the drawing depends on two colours rather than on the registry.
   */
  palette: SongPalette;
};

/** The background brightness formula: 100 is untouched, 0 is black. */
export function brightnessOverlayOpacity(brightness: number): number {
  const clamped = brightness < 0 ? 0 : brightness > 100 ? 100 : brightness;
  return 1 - clamped / 100;
}

/**
 * The playfield's static art, memoised — phase 9's overload fix.
 *
 * `app/game.tsx` re-renders about sixty times a second while a song plays (the session's
 * `songTimeMs` is in the state object the route renders), and `NoteLayer` beside this component
 * has always been `memo`ed for that reason. Its *siblings* were not: the background `Image`, six
 * lanes × three strokes, the diamond and the five targets were rebuilt on every one of those
 * frames, which is JS-thread work for a picture that never changes mid-song.
 *
 * Every prop here is stable for a run, which is what makes the memo hold rather than being
 * cosmetic — `background` is a module handle, `brightness`, `rowCount` and the `palette` are
 * primitives or a frozen table, and `layout` is `useMemo`ed on `metrics.canvas.width` in the
 * route (it changes only when the canvas width does). `rowCount` is the only one that moves
 * during a run, and it moves once per row change — which is exactly when this should redraw.
 *
 * The wrapper is a plain `memo` with React's default shallow comparison: a custom comparator
 * here would be a second definition of "the same picture" to keep in step with the props.
 */
export const Playfield = memo(function Playfield({
  background,
  brightness = BACKGROUND_BRIGHTNESS_DEFAULT,
  layout,
  rowCount = layout.lanes.length,
  palette,
}: PlayfieldProps) {
  const overlayOpacity = brightnessOverlayOpacity(brightness);
  const bands = railBandWidths();

  /*
   * The live lanes — `layout.lanes`' prefix for this row count.
   *
   * A prefix rather than a re-derived layout, because `layout` is built once per canvas width and
   * the lane geometry must not depend on the count: lane 0 is the same rail at two rows as at six,
   * so a change adds a rail without moving the ones already there.
   *
   * **The prefix is a lie once lane sets are not prefixes**, and phase 3's lane model makes such
   * sets reachable: an arc closing `upperLeft` while opening `left` gives a count of four, and this
   * slice then draws `upperLeft` where `left` now is. It is a picture bug, not a judgement bug —
   * the judge tests touches against `state.notes[i].target` — and `session.activeLaneIndicesFor`
   * already reports the drawn set as membership rather than as a prefix. Replacing this prop with
   * that set is phase 4's; recorded here rather than half-fixed, so the prop's meaning stays one
   * thing until the drawing that needs it lands.
   */
  const liveLanes = layout.lanes.slice(0, Math.max(0, Math.min(rowCount, layout.lanes.length)));

  /*
   * The background is a bundled PNG, so it has to be decoded into an `SkImage` before Skia
   * can draw it. `useImage` is the only route from a `require()` handle to one, and it
   * returns null for the first frames — which is why the art is conditional rather than
   * assumed. Loading it here rather than in the route keeps the prop a plain asset handle and
   * keeps the decode beside the only node that needs it.
   */
  const art = useImage(background);

  return (
    <Group>
      {/*
       * The art, bled to fill. `fit="cover"` against the canvas's own rect: a 2400×1000
       * source into a 2027×1000 canvas crops ~187 px per side, which is §3.8's bleed rather
       * than a distortion — and on a canvas wider than 2400 design px it would crop nothing
       * and scale up instead, still without letterboxing. The rect is the layout's canvas, not
       * the wireframe's, so the art covers exactly what the lanes are drawn on.
       */}
      {art === null ? null : (
        <Image
          image={art}
          fit="cover"
          x={0}
          y={0}
          width={layout.canvasWidth}
          height={layout.canvasHeight}
        />
      )}
      {overlayOpacity > 0 ? (
        <Rect
          x={0}
          y={0}
          width={layout.canvasWidth}
          height={layout.canvasHeight}
          color="#000000"
          opacity={overlayOpacity}
        />
      ) : null}

      {/*
       * The playfield rectangle — `Wireframe fact:` the element `01_gameplay_screen.json` gives a
       * `corner_radius_px` of 12 and the wireframe's own 3 px stroke. Phase 4's milestone 5 is the
       * first time it is drawn; before it the wide playfield had no frame at all, so the field's
       * edge was wherever the background's contrast happened to fall.
       *
       * Drawn **under** the rails and the diamond: it is the field's edge, so a lane that runs to
       * a corner target must cross it rather than be clipped by it, and the diamond's top and
       * bottom vertices sit exactly *on* the top and bottom edges — inverting the order would put
       * the frame's stroke over the diamond's points.
       */}
      <RoundedRect
        x={layout.playfield.x}
        y={layout.playfield.y}
        width={layout.playfield.width}
        height={layout.playfield.height}
        r={PLAYFIELD_CORNER_RADIUS_PX}
        color={PALETTE.target}
        style="stroke"
        strokeWidth={PLAYFIELD_STROKE_PX}
        opacity={0.4}
      />

      {/*
       * The six lane rails — three stacked strokes each, widest and faintest first, so the
       * halo sits under the glow and the glow under the core.
       *
       * `LANE_RAY_OPACITY` is applied once, here, rather than on each band: the constant means
       * "how strongly the lane sits against the background", and `RAIL_BAND_OPACITY` carries the
       * weighting *within* that. Applied per band, moving the lane dial would change the bands'
       * ratios too.
       *
       * The gradient is defined once per lane and handed to all three strokes, because they share
       * one `start`/`end`: three definitions would be three chances for the direction to drift.
       *
       * Since the six-lane layout this draws six rails with no change beyond the list it maps:
       * two of them are exactly horizontal, at `y = 480` on the playfield's left and right sides,
       * and a horizontal `LinearGradient` is a gradient the engine already handles.
       *
       * Since the row model the list is `liveLanes` rather than `layout.lanes`: a rail is drawn
       * only while its lane is live, which is what makes an up/down slide visible. The geometry of
       * a rail is unaffected by the count, so the rails that remain do not move when one appears.
       */}
      {liveLanes.map(lane => (
        <LaneRail key={`lane-${lane.id}`} lane={lane} palette={palette} bands={bands} />
      ))}

      {/*
       * The diamond: a fixed-proportion rhombus, one committed path string per layout, stroked
       * with a two-colour gradient from the neutral structure colour to the song's glow. The
       * neutral end is what keeps the diamond reading as *structure* — it shares the playfield
       * rectangle's colour at its top vertex and gains the song's identity toward its right and
       * left points. A `wash → glow` gradient was the alternative and was rejected: it would make
       * the diamond the same hue as the rails, and the diamond is the thing a player's eye should
       * find first.
       */}
      <Path
        path={layout.diamondPath}
        color={PALETTE.diamond}
        strokeWidth={PLAYFIELD_STROKE_PX}
        style="stroke"
        opacity={0.55}>
        <LinearGradient
          start={layout.diamond[0]}
          end={layout.diamond[1]}
          colors={[PALETTE.diamond, palette.glow]}
        />
      </Path>

      {/*
       * A short tick at each vertex, pointing inward — see `layout.ts#diamondVertexTicks`.
       *
       * The **horizontal pair is omitted** since the six-lane layout: the left and right lanes run
       * along `y = 480` and the diamond's left and right vertices sit exactly on them, so a tick
       * there would be a brighter 22 px segment of the rail it lies on. The top and bottom vertices
       * no lane reaches, so those two ticks still mark the rhombus.
       */}
      {diamondVertexTicks(layout.diamond, { omitHorizontalAxis: true }).map(tick => (
        <Line
          key={`tick-${tick.vertex.x}-${tick.vertex.y}`}
          p1={tick.vertex}
          p2={tick.tip}
          color={PALETTE.diamond}
          strokeWidth={PLAYFIELD_STROKE_PX}
          style="stroke"
          opacity={0.7}
        />
      ))}

      {/*
       * The four corner hit targets, as rings, at each lane's own inset target — plus a corner
       * bracket just outside each ring. The bracket is a corner mark, not a second ring: it is
       * 60° of an arc at `ringRadius + BRACKET_GAP_PX`, so its inner stroke edge clears the ring's
       * outer edge by `BRACKET_GAP_PX − PLAYFIELD_STROKE_PX` — `layout.ts#bracketArc` states why
       * that is by construction rather than by a measured number here.
       *
       * Live lanes only, for the same reason as the rails: a target a player cannot reach is not
       * a target. Because a row change only ever *adds or removes* lanes, every ring that stays
       * stays exactly where it was.
       */}
      {liveLanes.map(lane => {
        const centre = hitTargetCentre(lane);
        const bracket = bracketArc({
          target: centre,
          face: layout.centre,
          ringRadius: targetRingRadius('tap'),
        });
        return (
          <Group key={`target-${lane.id}`}>
            <Circle
              cx={centre.x}
              cy={centre.y}
              r={targetRingRadius('tap')}
              color={PALETTE.target}
              strokeWidth={PLAYFIELD_STROKE_PX}
              style="stroke"
              opacity={0.75}
            />
            <Path
              path={bracket.path}
              color={PALETTE.target}
              strokeWidth={PLAYFIELD_STROKE_PX}
              style="stroke"
              opacity={0.6}
            />
          </Group>
        );
      })}

      {/*
       * The break target at the playfield's centre, drawn as the rim `A_BREAK` says the centre
       * star expands to fill. Since milestone 4 its radius is the *break's touch radius*, 170
       * (`targetRingRadius('break')`), not a multiple of the corner marker — so the rim is the
       * boundary of the area a break touch claims.
       *
       * Faint on purpose (0.35, down from the 0.5 the small marker had): at 340 design px across
       * it is the largest thing on the field, and it should read as the rim the phase-8
       * expansion fills rather than as a solid disc competing with the notes. The expansion
       * itself is phase 8's; this milestone owns the static rim.
       *
       * In the song's `glow` since phase 4's milestone 5 — the one target that is the song's
       * colour rather than the neutral structural one, because a break is the field's centrepiece
       * and the rim is the largest single mark of the song's identity on screen.
       */}
      <Circle
        cx={layout.centre.x}
        cy={layout.centre.y}
        r={targetRingRadius('break')}
        color={palette.glow}
        strokeWidth={PLAYFIELD_STROKE_PX}
        style="stroke"
        opacity={0.35}
      />
    </Group>
  );
});

/**
 * One lane rail: three stacked strokes along a single segment, all sharing one gradient.
 *
 * The shortening is `layout.ts#railSpan`'s, not this file's: the segment's `end`,
 * `endGapToTarget` and length are the numbers `playfield.test.ts` asserts against, so re-deriving
 * `LANE_RAY_END_FRACTION` here would let the drawing and the test disagree while both looked
 * right.
 *
 * The bands are drawn widest first because Skia composes in document order: the halo must be
 * underneath the glow, and the glow underneath the core, or the faint outer band would paint over
 * the bright line it is meant to surround.
 */
function LaneRail({
  lane,
  palette,
  bands,
}: {
  lane: Lane;
  palette: SongPalette;
  bands: ReturnType<typeof railBandWidths>;
}) {
  const span = railSpan(lane);

  const stroke = (width: number, opacity: number) => (
    <Line
      p1={span.start}
      p2={span.end}
      color={PALETTE.lane}
      strokeWidth={width}
      style="stroke"
      opacity={opacity}>
      <LinearGradient start={span.start} end={span.end} colors={[palette.wash, palette.glow]} />
    </Line>
  );

  return (
    <Group opacity={LANE_RAY_OPACITY}>
      {stroke(bands.halo, RAIL_BAND_OPACITY.halo)}
      {stroke(bands.glow, RAIL_BAND_OPACITY.glow)}
      {stroke(bands.core, RAIL_BAND_OPACITY.core)}
    </Group>
  );
}
