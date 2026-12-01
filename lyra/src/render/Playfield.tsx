/**
 * The playfield's static art — phase 3, milestone 5.
 *
 * The song background, the four lane rays, the diamond, and the five targets (four corner
 * rings plus the break target at the playfield's centre). Everything here is drawn from
 * `@/game/geometry`, which is the layout contract: this file makes **no** geometry
 * decisions, it only turns the contract into Skia nodes. That is the milestone's own
 * framing — "§3.2's geometry is already exact in `geometry.ts`; this milestone only draws
 * it" — and it is what keeps the probe's numbers and the game's numbers identical.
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
 */

import { Image, Line, Path, Rect, Circle, Group, useImage } from '@shopify/react-native-skia';

import type { AssetModule } from '@/assets/types';
import { hitTargetCentre, targetRingRadius, type GameplayLayout, type Lane } from '@/game/geometry';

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
 * The drawn rings' stroke width, design px. `Wireframe fact:` the wireframe's playfield
 * stroke is `3` (`01_gameplay_screen.json`, `layout.playfield.style.stroke_width_px`), and
 * the probe drew the targets to match at 3.
 */
export const PLAYFIELD_STROKE_PX = 3;

/**
 * `Tuning choice:` how strongly the lane rays sit against the background art.
 *
 * Lower than the diamond and the targets on purpose: the lanes are guides, the targets are
 * where the player aims. 0.28 is the phase-1 probe's value, which was looked at on a device
 * against a plain background, so it is a starting point rather than a measurement.
 */
export const LANE_RAY_OPACITY = 0.28;

/**
 * `Tuning choice:` how far along each lane its ray is drawn.
 *
 * The lane runs from the spawn box's edge to the corner target, which is where a note
 * travels — but drawing the whole ray puts a bright line *under* every incoming note. The
 * ray therefore stops short of the ring, and 0.92 is far enough out to read as "this lane
 * ends at that target" while leaving the target's own ring legible.
 */
export const LANE_RAY_END_FRACTION = 0.92;

/** The wireframe's pencil-graphite idiom, restated for a dark stage. */
const PALETTE = {
  lane: '#5EE0C0',
  diamond: '#F2F2F7',
  target: '#F2F2F7',
  breakTarget: '#FFD166',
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
};

/** The background brightness formula: 100 is untouched, 0 is black. */
export function brightnessOverlayOpacity(brightness: number): number {
  const clamped = brightness < 0 ? 0 : brightness > 100 ? 100 : brightness;
  return 1 - clamped / 100;
}

export function Playfield({ background, brightness = BACKGROUND_BRIGHTNESS_DEFAULT, layout }: PlayfieldProps) {
  const overlayOpacity = brightnessOverlayOpacity(brightness);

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

      {/* The four lane rays, spawn point → almost the corner target. */}
      {layout.lanes.map(lane => (
        <LaneRay key={`lane-${lane.id}`} lane={lane} />
      ))}

      {/* The diamond: a fixed-proportion rhombus, one committed path string per layout. */}
      <Path
        path={layout.diamondPath}
        color={PALETTE.diamond}
        strokeWidth={PLAYFIELD_STROKE_PX}
        style="stroke"
        opacity={0.55}
      />

      {/* The four corner hit targets, as rings, at each lane's own inset target. */}
      {layout.lanes.map(lane => {
        const centre = hitTargetCentre(lane);
        return (
          <Circle
            key={`target-${lane.id}`}
            cx={centre.x}
            cy={centre.y}
            r={targetRingRadius('tap')}
            color={PALETTE.target}
            strokeWidth={PLAYFIELD_STROKE_PX}
            style="stroke"
            opacity={0.75}
          />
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
       */}
      <Circle
        cx={layout.centre.x}
        cy={layout.centre.y}
        r={targetRingRadius('break')}
        color={PALETTE.breakTarget}
        strokeWidth={PLAYFIELD_STROKE_PX}
        style="stroke"
        opacity={0.35}
      />
    </Group>
  );
}

/**
 * One lane ray, shortened at its outer end.
 *
 * The shortening is applied to the lane's own `from` → `to` vector rather than to an axis,
 * because the four lanes have four different directions — see `geometry.ts#laneLength`. Their
 * lengths are equal since phase 4 centred the spawn box, but a fixed-pixel ray would still end
 * at a different fraction of each lane, because each travels a different distance on each
 * axis.
 *
 * Since phase 4's milestone 2 a lane's `to` is the *inset* hit target, `layout.targetInset`
 * inside the corner, so a ray ending at 0.92 leaves `0.08 × laneLength + targetInset` px before
 * the corner — ≈237 px at the reference width (0.08 × 524.93 + 195), not the ≈34 px it was when
 * `to` was the corner itself. It still reads as "this lane ends at that target", and the gap is
 * now large enough to hold the 80 px ring milestone 4 draws there without the ray running under
 * it; the number did not need to change, only its description.
 */
function LaneRay({ lane }: { lane: Lane }) {
  const end = {
    x: lane.from.x + (lane.to.x - lane.from.x) * LANE_RAY_END_FRACTION,
    y: lane.from.y + (lane.to.y - lane.from.y) * LANE_RAY_END_FRACTION,
  };

  return (
    <Line
      p1={lane.from}
      p2={end}
      color={PALETTE.lane}
      strokeWidth={PLAYFIELD_STROKE_PX}
      style="stroke"
      opacity={LANE_RAY_OPACITY}
    />
  );
}
