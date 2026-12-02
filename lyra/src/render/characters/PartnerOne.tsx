/**
 * Partner One — phase 6, milestone 5. "Pip", the partner the shop sells for 10,000 coins.
 *
 * This is the character a player sees after the most expensive purchase in the game
 * (`CATALOGUE['partner-one'].price = 10_000`), so it is drawn at the mascot's fidelity rather
 * than as a hedged preview. Two documents agree on what it is and neither draws it: the
 * customization wireframe calls it "round creature with leaf/ear tufts and small feet"
 * (`10_customization_menu.json#partner_one`), the shop's grid says "round creature with small
 * feet/ears" (`07_shop.json`), and the catalogue's own flavour line — "A round little thing with
 * leaf-tuft ears. Follows the beat badly." — is the third. So: a round body, plant tufts on its
 * head, two small feet. No pose is sketched anywhere, so the standing upright posture is this
 * file's decision, and the reason it is upright is the risk below.
 *
 * # It must not read as the pet
 *
 * The pet is "a rounded creature/pet … a soft blob with two pointed ears"
 * (`05_home_menu.json#mascot_pet`), and Pip is "round … with leaf/ear tufts". Described in
 * words they are one animal, and if they read as one animal on a phone then 10,000 coins buys
 * nothing visible and this milestone is a no-op however green its tests are. So the
 * differentiation is **shape and posture**, not colour (both characters share
 * `./palette`, deliberately — see `palette.ts`'s note that a character does not become a
 * different character per song):
 *
 * - **Upright and bipedal**, in a 384 × 530 box, against the pet's 384 × 120 slug lying at the
 *   mascot's feet. The two silhouettes cannot be confused at any host size because one is four
 *   times the other's height.
 * - **Three asymmetric, three-pronged leaf tufts** with visible veins, where the pet has two
 *   symmetric pointed ears with inner-ear wedges.
 * - **Two small feet with a leg stroke each**, where the pet has no legs at all and sits on its
 *   own base.
 * - A **stem collar** at the crown where the tufts meet the body — a plant's join, which the pet
 *   has no equivalent of.
 *
 * # The same fragment contract as the mascot and the pet
 *
 * No `Canvas` (Home composes this with the pet and the divider inside one canvas), a caller's
 * `clock`, one uniform `characterFit` scale, `rotateAbout` / `scaleAbout` for everything that
 * moves, and `poseFrameAt` for the pose. Nothing here starts a timer or registers a frame
 * callback, and the character takes no state; `pose.test.ts` scans this file for that, alongside
 * the other three, because a second copy of the rule is what drifts.
 *
 * # Motion: bob, blink and the tufts' sway — and no wave
 *
 * `poseFrameAt` returns four things; this file reads three of them. The bob runs on
 * `PARTNER_ONE_PERIOD_MS` (3.0 s — its own period, so it cannot breathe with the mascot), the
 * blink on its own eyelid pivots, and `swayRad` on the leaf tufts, which is the same treatment
 * `Mascot.tsx` gives the hair and the skirt: a mass that lags the body reads as weight.
 *
 * `armRad` is computed and **unused**, exactly as `Pet.tsx` documents. A round creature with
 * leaf tufts has no arm to wave, and the tufts' sway *is* its gesture; giving it a waving limb
 * as well would be two animations doing one job, and it would blunt the silhouette that
 * separates it from the pet.
 *
 * # Coordinates, and the ink stays inside the box
 *
 * Design px inside `PARTNER_ONE_BOX` (384 × 530), origin at its top-left, one uniform scale out
 * to whatever the caller allocated. The margins below are **measured from the paths** — every
 * curve sampled, plus each stroke's half-width, the feet's ovals and the eyes' radii — not
 * eyeballed: at rest the ink runs x 62…322, y 42…506. Two motions change that. The tuft sway turns
 * the crown about (192, 168); the tufts' furthest ink is 125 px from that pivot, so ±3.5° carries
 * it 7.6 px within the tufts' own x 118…294 span, i.e. the far corner of that swing is x 112…298 by
 * y 43…174. The bob adds ±6 to every y. Worst case is therefore **x 62…322 by y 36…512** — inside
 * the box with 62 px of margin left and right, 36 above and 18 below.
 *
 * The 18 px at the bottom is the tightest margin in the file, and it is why the feet sit at
 * y = 450 rather than lower: `BOB_AMPLITUDE_DESIGN_PX` is subtracted from the bottom edge on the
 * down-beat, so a foot drawn past y ≈ 480 would leave the box once per period.
 */

import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { Circle, Group, Oval, Path, type Transforms3d } from '@shopify/react-native-skia';

import type { SongPalette } from '@/render/songPalette';
import { characterColours } from './palette';
import {
  PARTNER_ONE_BOX,
  PARTNER_ONE_PERIOD_MS,
  PARTNER_ONE_SEED,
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
 * Where the leaf tufts turn: the crown, where the three leaves meet the body.
 *
 * The tallest leaf's tip is ≈124 px above this point, so `SWAY_MAX_DEG` of ±3.5° moves it
 * ≈7.6 px — enough to read as a leaf in a breeze, far too little to look like the head tipping.
 * A pivot at the body's centre would swing the leaves through the face.
 */
const TUFT_PIVOT: Pivot = { x: 192, y: 168 };

/** Each eye's own centre — an eyelid closes *its* eye, so each one scales about itself. */
const LEFT_EYE_PIVOT: Pivot = { x: 156, y: 282 };
const RIGHT_EYE_PIVOT: Pivot = { x: 228, y: 278 };

/* -------------------------------------------------------------------------- */
/* The art                                                                    */
/* -------------------------------------------------------------------------- */

/*
 * Design px inside the 384 × 530 box, plain SVG strings — no builder, no arithmetic — so the art
 * stays editable by looking at it. Facing the viewer rather than in profile: a round creature has
 * no direction to face, and the pet is the character that faces out.
 */

/**
 * The body: a tall rounded egg, widest at the hips so it reads as standing rather than sitting.
 *
 * Deliberately **taller than it is wide** (260 × 284): the pet's blob is 306 × 92, and the whole
 * point of this silhouette is that the two are not the same animal.
 */
const BODY_PATH =
  'M 192 150 C 278 150 320 236 320 320 C 320 396 268 434 192 434 ' +
  'C 116 434 64 396 64 320 C 64 236 106 150 192 150 Z';

/** The belly: a lighter oval, so the hatching the wireframe implies reads as volume. */
const BELLY_PATH =
  'M 192 232 C 246 232 278 288 278 336 C 278 386 240 414 192 414 ' +
  'C 144 414 106 386 106 336 C 106 288 138 232 192 232 Z';

/** Legs, drawn under the body's edge — short, because the feet are the shape's statement. */
const LEFT_LEG_PATH = 'M 158 414 L 150 470';
const RIGHT_LEG_PATH = 'M 226 414 L 234 470';

/** The two small feet: ovals, so they read as pads rather than as the mascot's shoes. */
const LEFT_FOOT = { x: 110, y: 450, width: 78, height: 54 };
const RIGHT_FOOT = { x: 196, y: 450, width: 78, height: 54 };

/**
 * The three leaf tufts, asymmetric on purpose.
 *
 * A plant does not grow symmetric leaves, and symmetry here would put the tufts back in the pet's
 * territory (two matching pointed ears). Left leaf leans out and down, the centre leaf is the tall
 * one, and the right leaf sweeps sideways past the body's edge — which is also what gives the
 * silhouette a direction at card size.
 */
const LEFT_TUFT_PATH =
  'M 168 166 C 140 138 116 104 118 70 C 148 84 172 116 180 152 Z';
const CENTRE_TUFT_PATH =
  'M 187 160 C 178 112 188 66 208 44 C 226 78 220 126 204 156 Z';
const RIGHT_TUFT_PATH =
  'M 210 162 C 238 134 268 110 294 102 C 290 136 262 164 226 172 Z';

/** The vein down each leaf — one stroke each, in the accent, so the leaves read as leaves. */
const LEFT_TUFT_VEIN_PATH = 'M 172 158 C 156 132 140 106 128 84';
const CENTRE_TUFT_VEIN_PATH = 'M 194 156 C 194 118 198 84 206 58';
const RIGHT_TUFT_VEIN_PATH = 'M 214 164 C 240 142 266 122 288 110';

/** The stem collar: the join where the three tufts meet the body, which the pet has no analogue of. */
const COLLAR_PATH = 'M 162 164 C 180 152 210 152 226 166';

/** The mouth: a small, slightly wry curve — "follows the beat badly", and knows it. */
const MOUTH_PATH = 'M 172 330 Q 190 346 212 330';

/** Two short brow marks: Pip's whole expression, and what keeps the face from being a smiley. */
const LEFT_BROW_PATH = 'M 144 262 L 168 258';
const RIGHT_BROW_PATH = 'M 216 256 L 240 260';

export type PartnerOneProps = {
  /** The width the caller allocated, in its own px. The creature is fitted uniformly. */
  width: number;
  /** The height the caller allocated, in its own px. */
  height: number;
  /** The menu clock — the screen's own, shared with whatever else it draws. */
  clock: SharedValue<number>;
  /**
   * The current song's palette, if a caller has one. Only `glow` is used, and only for the leaf
   * veins and the blush — a trim, never the silhouette, exactly as `Mascot.tsx` uses it.
   */
  songPalette?: SongPalette;
  /**
   * The greyscale treatment for a preview that is not drawable yet (decision 7's prop,
   * `./palette`'s reading): the unowned Shop card. No `pose` prop — Pip has one pose, and a
   * shared prop this component would ignore is a lie in the type (`registry.ts` argues it out).
   */
  muted?: boolean;
};

export function PartnerOne({ width, height, clock, songPalette, muted = false }: PartnerOneProps) {
  const colours = characterColours(muted);

  // Same rule as the mascot's: the song's glow is a prop-driven colour, picked at render time
  // rather than through the UI runtime.
  const accent = songPalette?.glow ?? colours.accent;

  // Static for a given allocation, so computed once per render; `scale: 0` on a degenerate box
  // draws nothing, which is the honest first frame before the stage has measured.
  const fit = characterFit(PARTNER_ONE_BOX, width, height);
  const origin: Transforms3d = [
    { translateX: fit.offsetX },
    { translateY: fit.offsetY },
    { scale: fit.scale },
  ];

  // One derived frame — the only place `clock` is read — then one transform per moving group.
  const frame = useDerivedValue(() => poseFrameAt(clock.value, PARTNER_ONE_SEED, PARTNER_ONE_PERIOD_MS));

  const bob = useDerivedValue(() => [{ translateY: frame.value.bobY }]);
  const tufts = useDerivedValue(() => rotateAbout(TUFT_PIVOT, frame.value.swayRad));
  const leftEye = useDerivedValue(() => scaleAbout(LEFT_EYE_PIVOT, eyeOpenScale(frame.value.eyelid)));
  const rightEye = useDerivedValue(() => scaleAbout(RIGHT_EYE_PIVOT, eyeOpenScale(frame.value.eyelid)));

  return (
    <Group transform={origin}>
      {/* The bob wraps everything: the creature settles, it does not stretch. */}
      <Group transform={bob}>
        {/* Legs and feet under the body, so the body's edge covers where they meet it. */}
        <Path path={LEFT_LEG_PATH} style="stroke" strokeWidth={26} strokeCap="round" color={colours.skin} />
        <Path path={RIGHT_LEG_PATH} style="stroke" strokeWidth={26} strokeCap="round" color={colours.skin} />
        <Group>
          <Oval
            x={LEFT_FOOT.x}
            y={LEFT_FOOT.y}
            width={LEFT_FOOT.width}
            height={LEFT_FOOT.height}
            color={colours.cloth}
          />
          <Oval
            x={LEFT_FOOT.x}
            y={LEFT_FOOT.y}
            width={LEFT_FOOT.width}
            height={LEFT_FOOT.height}
            style="stroke"
            strokeWidth={4}
            color={colours.outline}
          />
          <Oval
            x={RIGHT_FOOT.x}
            y={RIGHT_FOOT.y}
            width={RIGHT_FOOT.width}
            height={RIGHT_FOOT.height}
            color={colours.cloth}
          />
          <Oval
            x={RIGHT_FOOT.x}
            y={RIGHT_FOOT.y}
            width={RIGHT_FOOT.width}
            height={RIGHT_FOOT.height}
            style="stroke"
            strokeWidth={4}
            color={colours.outline}
          />
        </Group>

        {/* The body, then its belly, then one shade band — the wireframe's hatching as volume. */}
        <Group>
          <Path path={BODY_PATH} color={colours.skin} />
          <Path path={BODY_PATH} style="stroke" strokeWidth={4} color={colours.outline} />
          <Path path={BELLY_PATH} color={colours.clothShade} opacity={0.14} />
          <Path
            path="M 132 372 C 176 392 232 392 268 368"
            style="stroke"
            strokeWidth={6}
            strokeCap="round"
            color={colours.clothShade}
            opacity={0.35}
          />
        </Group>

        {/* Each eye scales about itself, so a blink shuts both lids in place. */}
        <Group transform={leftEye}>
          <Circle cx={LEFT_EYE_PIVOT.x} cy={LEFT_EYE_PIVOT.y} r={13} color={colours.eye} />
          <Circle cx={LEFT_EYE_PIVOT.x - 3.5} cy={LEFT_EYE_PIVOT.y - 4} r={4} color={colours.outline} />
        </Group>
        <Group transform={rightEye}>
          <Circle cx={RIGHT_EYE_PIVOT.x} cy={RIGHT_EYE_PIVOT.y} r={11} color={colours.eye} />
          <Circle cx={RIGHT_EYE_PIVOT.x - 3} cy={RIGHT_EYE_PIVOT.y - 3.5} r={3.5} color={colours.outline} />
        </Group>

        <Path path={LEFT_BROW_PATH} style="stroke" strokeWidth={5} strokeCap="round" color={colours.face} />
        <Path path={RIGHT_BROW_PATH} style="stroke" strokeWidth={5} strokeCap="round" color={colours.face} />
        <Path path={MOUTH_PATH} style="stroke" strokeWidth={5} strokeCap="round" color={colours.face} />
        <Circle cx={122} cy={316} r={11} color={accent} opacity={0.45} />

        {/*
         * The tufts last, over the crown: they are the shape's identity and must not be covered
         * by the body's outline. One group, so a single `swayRad` turns all three together —
         * three independent leaves would be three things to keep in phase.
         */}
        <Group transform={tufts}>
          <Path path={LEFT_TUFT_PATH} color={colours.cloth} />
          <Path path={LEFT_TUFT_PATH} style="stroke" strokeWidth={4} strokeJoin="round" color={colours.outline} />
          <Path path={LEFT_TUFT_VEIN_PATH} style="stroke" strokeWidth={5} strokeCap="round" color={accent} />

          <Path path={CENTRE_TUFT_PATH} color={colours.cloth} />
          <Path path={CENTRE_TUFT_PATH} style="stroke" strokeWidth={4} strokeJoin="round" color={colours.outline} />
          <Path path={CENTRE_TUFT_VEIN_PATH} style="stroke" strokeWidth={5} strokeCap="round" color={accent} />

          <Path path={RIGHT_TUFT_PATH} color={colours.cloth} />
          <Path path={RIGHT_TUFT_PATH} style="stroke" strokeWidth={4} strokeJoin="round" color={colours.outline} />
          <Path path={RIGHT_TUFT_VEIN_PATH} style="stroke" strokeWidth={5} strokeCap="round" color={accent} />

          {/* The stem collar: the join, drawn under the body's top edge so the leaves grow out of it. */}
          <Path path={COLLAR_PATH} style="stroke" strokeWidth={9} strokeCap="round" color={colours.clothShade} />
        </Group>
      </Group>
    </Group>
  );
}
