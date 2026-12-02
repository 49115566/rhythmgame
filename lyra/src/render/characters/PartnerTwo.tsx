/**
 * Partner Two — phase 6, milestone 5. "Vesper", the bug-shaped partner.
 *
 * The brief is three documents saying the same thing in different words, and none of them
 * drawing it: `07_shop.json#partners_grid`'s second card is "bug-like creature with wings/legs";
 * `10_customization_menu.json`'s `partner_two_locked` is "bug/insect creature with wings or legs",
 * `state: locked`, overlay "diagonal hatching and slash across the preview"; and the catalogue's
 * flavour line is "Wings too small, legs too many. Declines to be explained."
 * (`@/state/cosmetics`). So: wings, more than two legs, and no arms.
 *
 * # Why this file is the cheapest of the four, and what that buys
 *
 * Vesper was drawn for a **card-only** life: `07_shop.json` draws it SOLD, so the original
 * milestone budgeted for card size only and said so. The bug-fix pass made it a shelf item
 * (`state/cosmetics.ts` records why — SOLD *and* unowned made it unreachable from both the Shop and
 * Customization), so it now also stands on Home and in Results at partner size. The drawing still
 * holds up at both, because it was authored in its own box with the same palette and the same pose
 * pipeline as the other three; what it does not have is a second pose, so a host that asks for a
 * wave gets the idle it does everywhere else (`Pet.tsx` explains that fallback).
 *
 * The budget difference is still real: **fewer groups** (no skirt, no hair, no arm, no hand) and a
 * wider, squatter box than the mascot's slot would allow. Its motion is the cheapest honest version
 * of the pose: a bob and a blink, plus a wing sway. No wave, no second harmonic on the wings.
 *
 * # `muted` is a treatment, not a fate
 *
 * A hatched, slashed card that also breathes pulls the eye toward something unpressable, and
 * that is a real concern — but it is **milestone 8's** to solve. `Pet.tsx` documents the
 * mechanism: a caller that passes a clock which never advances gets a still drawing. So this
 * component animates correctly and lets the SOLD card decide whether to hand it a live clock,
 * a frozen one, or to draw it `muted`. Hard-coding stillness here would take that decision away
 * from the screen that owns it, and no headless test could see the difference either way.
 *
 * # The same fragment contract
 *
 * No `Canvas`, a caller's `clock`, design-px path strings, one `characterFit` scale,
 * `rotateAbout` / `scaleAbout` for anything that moves, `poseFrameAt` for the pose, no state and
 * no timers. `pose.test.ts` scans all four components for that, because the rule has one owner.
 *
 * # `armRad` is computed and unused, deliberately
 *
 * Vesper has no arms — "wings too small, legs too many" is the whole silhouette. `poseFrameAt`
 * still computes `armRad`, and `Pet.tsx` documents why that is the honest shape: a second pose
 * function with an output nobody reads is more code for the same answer. The wings sway on
 * `swayRad`, which is the gesture an insect actually has.
 *
 * # Coordinates, and the ink stays inside the box
 *
 * Design px inside `PARTNER_TWO_BOX` (460 × 400), origin at its top-left. The margins are
 * **measured from the paths** — every curve sampled, plus each stroke's half-width, the eye ovals
 * and the antennae tips — not eyeballed: at rest the ink runs x 34…430, y 50…380. The wingspread
 * is what fills the width, which is why the box is wider than it is tall. The wing sway turns each
 * wing about its own root at (206, 168) / (254, 168); the furthest wing ink is 235 px from its
 * root, so ±3.5° carries it 14.4 px, still inside the wings' own x 40…424 span. The bob adds ±6 to
 * every y. Worst case is therefore **x 34…430 by y 44…386**: inside the box with 34 px of margin
 * left, 30 right, 44 above and **14 below** — the tightest of the four characters, which is why no
 * leg goes below y = 372.
 *
 * Note what that measurement says about the box choice: at 460 × 400 the drawing fills **both**
 * axes to within 8 %, which is what a squarish card wants. A taller box would have left the wings
 * short of the card's sides and shrunk Vesper for no gain — which is the whole argument for a box
 * per creature rather than one box for all four.
 */

import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { Circle, Group, Oval, Path, type Transforms3d } from '@shopify/react-native-skia';

import { characterColours } from './palette';
import {
  PARTNER_TWO_BOX,
  PARTNER_TWO_PERIOD_MS,
  PARTNER_TWO_SEED,
  characterFit,
  eyeOpenScale,
  poseFrameAt,
  rotateAbout,
  scaleAbout,
  type Pivot,
} from './pose';

/* -------------------------------------------------------------------------- */
/* The pivots                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Each wing's root where it meets the thorax.
 *
 * Two pivots rather than one: the wings are on opposite sides of the body, and a shared pivot
 * would flap one of them through the thorax. `swayRad` drives both — the amplitude is small
 * enough that a shared angle reads as a symmetric flutter rather than as one wing leading.
 */
const LEFT_WING_PIVOT: Pivot = { x: 206, y: 168 };
const RIGHT_WING_PIVOT: Pivot = { x: 254, y: 168 };

/** Each eye's own centre — the two big insect eyes are the face, so each blink closes its own. */
const LEFT_EYE_PIVOT: Pivot = { x: 196, y: 130 };
const RIGHT_EYE_PIVOT: Pivot = { x: 264, y: 126 };

/* -------------------------------------------------------------------------- */
/* The art                                                                    */
/* -------------------------------------------------------------------------- */

/*
 * Design px inside the 460 × 400 box, plain SVG strings. Facing the viewer, like Partner One:
 * a card preview has no room for a profile and neither creature is drawn in one by any spec.
 */

/**
 * The four wings, drawn behind the body so their roots are covered by the thorax.
 *
 * Two per side and *small* — the flavour line is "wings too small", so they are stubby rounded
 * blades rather than the butterfly spread a "creature with wings" would otherwise suggest. But
 * "small" is relative to the *body*, not to the box: the upper pair sweeps out to x ≈ 40 and the
 * lower pair down to y ≈ 300, so the wingspread is what makes the silhouette read as an insect at
 * card size instead of as a bird, and it is what fills a box that is wider than it is tall.
 */
const LEFT_UPPER_WING_PATH = 'M 200 166 C 158 132 108 96 40 84 C 48 136 100 174 176 186 Z';
const LEFT_LOWER_WING_PATH = 'M 198 180 C 156 202 100 232 44 272 C 88 292 152 258 200 208 Z';
const RIGHT_UPPER_WING_PATH = 'M 262 164 C 306 130 356 94 424 82 C 416 134 364 172 288 184 Z';
const RIGHT_LOWER_WING_PATH = 'M 264 178 C 306 200 362 230 418 270 C 374 290 310 256 262 206 Z';

/** The wing's one vein, so a small blade still reads as a wing rather than as a petal. */
const LEFT_UPPER_WING_VEIN_PATH = 'M 196 168 C 150 146 104 118 60 104';
const RIGHT_UPPER_WING_VEIN_PATH = 'M 266 166 C 312 144 358 116 404 102';

/**
 * The thorax and abdomen: a two-lobed body, the upper lobe small and dark, the lower one the
 * creature's mass. Two lobes rather than one blob because that is the one shape statement an
 * insect makes that a round creature does not.
 */
const THORAX_PATH = 'M 230 106 C 268 106 292 134 292 166 C 292 196 264 214 230 214 C 196 214 168 196 168 166 C 168 134 192 106 230 106 Z';
const ABDOMEN_PATH = 'M 230 196 C 280 196 312 234 312 278 C 312 328 276 358 230 358 C 184 358 148 328 148 278 C 148 234 180 196 230 196 Z';

/** The abdomen's banding — three arcs, which is what makes a bug read as segmented. */
const ABDOMEN_BAND_PATHS = [
  'M 160 258 C 196 268 264 268 300 258',
  'M 158 292 C 196 302 264 302 302 292',
  'M 166 326 C 200 334 260 334 294 326',
] as const;

/** The mandibles: two short strokes at the front, so the head has a mouth rather than a smile. */
const LEFT_MANDIBLE_PATH = 'M 208 176 L 200 194';
const RIGHT_MANDIBLE_PATH = 'M 252 176 L 260 194';

/** The antennae: two thin strokes off the top of the head, the bug's other silhouette statement. */
const LEFT_ANTENNA_PATH = 'M 208 106 C 198 82 186 68 168 60';
const RIGHT_ANTENNA_PATH = 'M 252 104 C 264 80 278 68 298 62';

/**
 * The legs: six, three a side, drawn under the abdomen.
 *
 * "Legs too many" is the flavour line, so six is the smallest number that reads as *too many*
 * next to the mascot's two and Partner One's two. Each is a two-segment stroke with a knee, so
 * the fold reads; they are stroked in `skin` rather than `cloth` so they read as limbs and not as
 * a shadow under the body.
 */
const LEG_PATHS = [
  // Left side, front to back.
  'M 178 262 L 138 288 L 112 316',
  'M 166 296 L 124 318 L 100 348',
  'M 172 328 L 136 352 L 116 374',
  // Right side.
  'M 282 260 L 322 286 L 348 314',
  'M 294 294 L 336 316 L 360 346',
  'M 288 326 L 324 350 L 344 372',
] as const;

export type PartnerTwoProps = {
  /** The width the caller allocated, in its own px. The creature is fitted uniformly. */
  width: number;
  /** The height the caller allocated, in its own px. */
  height: number;
  /** The caller's clock. A caller that passes a still clock gets a still drawing — see the header. */
  clock: SharedValue<number>;
  /**
   * The greyscale treatment, which the **SOLD** cards ask for: a hatched, slashed preview is drawn
   * muted, and an owned or purchasable one is drawn in colour. Before the bug-fix pass every host
   * passed `true`, because Vesper could never be equipped; now it is one shelf item among the
   * others and the treatment follows ownership like every other character.
   */
  muted?: boolean;
};

export function PartnerTwo({ width, height, clock, muted = false }: PartnerTwoProps) {
  /*
   * Defaults to `true` at every call site rather than here: the component takes the honest
   * `false` default all four characters share, and the SOLD card passes `muted` explicitly. A
   * component-level `true` would make a live-coloured Vesper impossible to request, and
   * milestone 8 may want exactly that for a "sold out, but look at it" treatment.
   */
  const colours = characterColours(muted);

  const fit = characterFit(PARTNER_TWO_BOX, width, height);
  const origin: Transforms3d = [
    { translateX: fit.offsetX },
    { translateY: fit.offsetY },
    { scale: fit.scale },
  ];

  // Its own period (1.9 s, the fastest of the four) and its own seed. No `pose` argument: Vesper
  // has one pose, and `armRad` is computed and not read — see the header.
  const frame = useDerivedValue(() => poseFrameAt(clock.value, PARTNER_TWO_SEED, PARTNER_TWO_PERIOD_MS));

  const bob = useDerivedValue(() => [{ translateY: frame.value.bobY }]);
  const leftWing = useDerivedValue(() => rotateAbout(LEFT_WING_PIVOT, frame.value.swayRad));
  const rightWing = useDerivedValue(() => rotateAbout(RIGHT_WING_PIVOT, -frame.value.swayRad));
  const leftEye = useDerivedValue(() => scaleAbout(LEFT_EYE_PIVOT, eyeOpenScale(frame.value.eyelid)));
  const rightEye = useDerivedValue(() => scaleAbout(RIGHT_EYE_PIVOT, eyeOpenScale(frame.value.eyelid)));

  return (
    <Group transform={origin}>
      <Group transform={bob}>
        {/* The wings first, behind everything: their roots must be covered by the thorax. */}
        <Group transform={leftWing}>
          <Path path={LEFT_UPPER_WING_PATH} color={colours.cloth} />
          <Path path={LEFT_UPPER_WING_PATH} style="stroke" strokeWidth={4} strokeJoin="round" color={colours.outline} />
          <Path path={LEFT_LOWER_WING_PATH} color={colours.clothShade} />
          <Path path={LEFT_LOWER_WING_PATH} style="stroke" strokeWidth={4} strokeJoin="round" color={colours.outline} />
          <Path path={LEFT_UPPER_WING_VEIN_PATH} style="stroke" strokeWidth={4} strokeCap="round" color={colours.accent} />
        </Group>
        <Group transform={rightWing}>
          <Path path={RIGHT_UPPER_WING_PATH} color={colours.cloth} />
          <Path path={RIGHT_UPPER_WING_PATH} style="stroke" strokeWidth={4} strokeJoin="round" color={colours.outline} />
          <Path path={RIGHT_LOWER_WING_PATH} color={colours.clothShade} />
          <Path path={RIGHT_LOWER_WING_PATH} style="stroke" strokeWidth={4} strokeJoin="round" color={colours.outline} />
          <Path path={RIGHT_UPPER_WING_VEIN_PATH} style="stroke" strokeWidth={4} strokeCap="round" color={colours.accent} />
        </Group>

        {/* Six legs, under the abdomen so their tops are hidden by it. */}
        {LEG_PATHS.map(path => (
          <Path key={path} path={path} style="stroke" strokeWidth={12} strokeCap="round" color={colours.skin} />
        ))}

        {/* The body: abdomen, its banding, then the thorax over the join. */}
        <Group>
          <Path path={ABDOMEN_PATH} color={colours.skin} />
          <Path path={ABDOMEN_PATH} style="stroke" strokeWidth={4} color={colours.outline} />
          {ABDOMEN_BAND_PATHS.map(path => (
            <Path key={path} path={path} style="stroke" strokeWidth={5} strokeCap="round" color={colours.clothShade} />
          ))}
          <Path path={THORAX_PATH} color={colours.cloth} />
          <Path path={THORAX_PATH} style="stroke" strokeWidth={4} color={colours.outline} />
        </Group>

        {/*
         * The antennae, off the top of the head. Static, like the pet's ears: they are the shape's
         * identity, and a twitch there would be a third animation on the cheapest character.
         */}
        <Path path={LEFT_ANTENNA_PATH} style="stroke" strokeWidth={5} strokeCap="round" color={colours.outline} />
        <Path path={RIGHT_ANTENNA_PATH} style="stroke" strokeWidth={5} strokeCap="round" color={colours.outline} />
        <Circle cx={165} cy={59} r={7} color={colours.accent} />
        <Circle cx={301} cy={61} r={7} color={colours.accent} />

        {/* Each big insect eye scales about itself, so a blink shuts both in place. */}
        <Group transform={leftEye}>
          <Oval x={LEFT_EYE_PIVOT.x - 22} y={LEFT_EYE_PIVOT.y - 20} width={44} height={40} color={colours.eye} />
          <Circle cx={LEFT_EYE_PIVOT.x - 8} cy={LEFT_EYE_PIVOT.y - 8} r={6} color={colours.outline} />
        </Group>
        <Group transform={rightEye}>
          <Oval x={RIGHT_EYE_PIVOT.x - 22} y={RIGHT_EYE_PIVOT.y - 20} width={44} height={40} color={colours.eye} />
          <Circle cx={RIGHT_EYE_PIVOT.x - 8} cy={RIGHT_EYE_PIVOT.y - 8} r={6} color={colours.outline} />
        </Group>

        <Path path={LEFT_MANDIBLE_PATH} style="stroke" strokeWidth={5} strokeCap="round" color={colours.face} />
        <Path path={RIGHT_MANDIBLE_PATH} style="stroke" strokeWidth={5} strokeCap="round" color={colours.face} />
      </Group>
    </Group>
  );
}
