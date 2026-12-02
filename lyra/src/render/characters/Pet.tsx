/**
 * The pet — phase 6, milestone 4. `05_home_menu.json#mascot_pet`, drawn as Skia nodes.
 *
 * The wireframe's element is `{48, 68, 24, 12}` — 384 × 120 design px — described as "a
 * rounded creature/pet at the mascot's feet, drawn as a soft blob with two pointed ears and
 * a small squiggle face line", filled with light hatching. This file draws that, and
 * `./pose` owns how it moves: its bob runs on `PET_PERIOD_MS` (2.2 s) with its own seed, so
 * the pet and the mascot never breathe in lockstep. `pose.test.ts` pins both facts.
 *
 * # The same fragment contract as the mascot
 *
 * No `Canvas` — Home composes the mascot, the pet and the divider inside one canvas — and a
 * `clock` the caller supplies, so the pair share one menu clock and neither registers a
 * frame callback. No `useState`, no timers, no store, no asset registry: see
 * `Mascot.tsx`'s header, whose reasoning applies here unchanged and which `pose.test.ts`
 * asserts against both files.
 *
 * # Fewer moving parts than the mascot, on purpose
 *
 * The pet gets a bob and a blink and nothing else. It has no arm to wave and no hair to
 * sway, so `poseFrameAt`'s `swayRad` and `armRad` are computed and simply not used — which
 * is the honest shape of a two-expression character, and cheaper than a second pose
 * function with two outputs nobody reads. Its ears are static strokes: they are the shape's
 * identity, and a twitch there would be a third animation for one blob.
 *
 * # Coordinates
 *
 * Design px inside the pet's own 384 × 120 box, origin at the box's top-left, fitted to the
 * caller's allocation by one uniform scale plus a centring translate (`characterFit`). The
 * drawn extent runs x ≈ 34…350 and y ≈ 18…114, so the ±6 px bob stays inside 0…120.
 */

import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { Group, Path, Circle, Oval, type Transforms3d } from '@shopify/react-native-skia';

import { characterColours } from './palette';
import {
  PET_BOX,
  PET_PERIOD_MS,
  PET_SEED,
  characterFit,
  eyeOpenScale,
  poseFrameAt,
  scaleAbout,
  type Pivot,
} from './pose';

/** The pet's eyes, in the box's design px — each eyelid scales about its own eye. */
const LEFT_EYE_PIVOT: Pivot = { x: 150, y: 70 };
const RIGHT_EYE_PIVOT: Pivot = { x: 196, y: 66 };

/* -------------------------------------------------------------------------- */
/* The art                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The blob: one soft closed curve, wider at the base, tucked in at the crown.
 *
 * A single path rather than an oval, because the wireframe's creature is "soft" and an
 * ellipse reads geometric at this size. Written as four cubic segments so it is smooth at
 * the joins without the reader having to trust a `Q`.
 */
const BODY_PATH =
  'M 192 22 C 268 22 330 58 340 86 C 350 112 300 114 192 114 ' +
  'C 84 114 34 112 44 86 C 54 58 116 22 192 22 Z';

/** The two pointed ears, filled and stroked — the shape's identity, so they are static. */
const LEFT_EAR_PATH = 'M 116 40 C 104 18 96 10 84 14 C 78 30 84 46 98 56 Z';
const RIGHT_EAR_PATH = 'M 268 40 C 280 18 288 10 300 14 C 306 30 300 46 286 56 Z';

/** The inner ear: a smaller wedge of accent inside each. */
const LEFT_INNER_EAR_PATH = 'M 112 38 C 104 24 98 20 92 22 C 90 32 94 42 102 48 Z';
const RIGHT_INNER_EAR_PATH = 'M 272 38 C 280 24 286 20 292 22 C 294 32 290 42 282 48 Z';

/**
 * The squiggle face line — the wireframe's "small squiggle".
 *
 * One stroke that runs across the face like a scribbled mouth, which is what makes the
 * creature read as pleased without a drawn mouth shape. It is static; the eyes blink.
 */
const SQUIGGLE_PATH = 'M 138 88 C 148 80 156 96 166 88 C 176 80 184 96 194 88 C 204 80 212 96 222 88';

/** Two short whisker strokes, for the same reason the mascot's hand has fingers. */
const WHISKER_LEFT_PATH = 'M 120 76 L 100 72';
const WHISKER_RIGHT_PATH = 'M 226 76 L 246 72';

export type PetProps = {
  /** The width the caller allocated, in its own px. The pet is fitted uniformly. */
  width: number;
  /** The height the caller allocated, in its own px. The pet is fitted uniformly. */
  height: number;
  /** The menu clock — the same one the mascot is given. See `Mascot.tsx`. */
  clock: SharedValue<number>;
  /**
   * The greyscale treatment for an unowned preview (decision 7's prop, `./palette`'s
   * reading). No `pose` prop: nothing draws a pet in a pose — the mascot is the character a
   * partner replaces, and a pet has one shape.
   */
  muted?: boolean;
};

export function Pet({ width, height, clock, muted = false }: PetProps) {
  const colours = characterColours(muted);

  const fit = characterFit(PET_BOX, width, height);
  const origin: Transforms3d = [
    { translateX: fit.offsetX },
    { translateY: fit.offsetY },
    { scale: fit.scale },
  ];

  /*
   * The pet's own period and seed. `poseFrameAt`'s `periodMs` argument is why this call names
   * `PET_PERIOD_MS` explicitly rather than relying on the default — the pet and the mascot
   * bobbing at different rates is the point. `pose` is left at its `'idle'` default; the pet
   * has no thumbs-up.
   */
  const frame = useDerivedValue(() => poseFrameAt(clock.value, PET_SEED, PET_PERIOD_MS));

  const bob = useDerivedValue(() => [{ translateY: frame.value.bobY }]);
  const leftEye = useDerivedValue(() => scaleAbout(LEFT_EYE_PIVOT, eyeOpenScale(frame.value.eyelid)));
  const rightEye = useDerivedValue(() => scaleAbout(RIGHT_EYE_PIVOT, eyeOpenScale(frame.value.eyelid)));

  return (
    <Group transform={origin}>
      <Group transform={bob}>
        {/* Ears behind the blob, so their bases are covered by the body's edge. */}
        <Group>
          <Path path={LEFT_EAR_PATH} color={colours.cloth} />
          <Path path={LEFT_EAR_PATH} style="stroke" strokeWidth={4} strokeJoin="round" color={colours.outline} />
          <Path path={LEFT_INNER_EAR_PATH} color={colours.accent} />
          <Path path={RIGHT_EAR_PATH} color={colours.cloth} />
          <Path path={RIGHT_EAR_PATH} style="stroke" strokeWidth={4} strokeJoin="round" color={colours.outline} />
          <Path path={RIGHT_INNER_EAR_PATH} color={colours.accent} />
        </Group>

        <Group>
          <Path path={BODY_PATH} color={colours.skin} />
          <Path path={BODY_PATH} style="stroke" strokeWidth={4} color={colours.outline} />
          {/* The body's shading: the wireframe fills the blob with light hatching. */}
          <Oval x={60} y={84} width={264} height={30} color={colours.clothShade} opacity={0.12} />
        </Group>

        {/* Each eye scales about itself, so a blink shuts both lids in place. */}
        <Group transform={leftEye}>
          <Circle cx={LEFT_EYE_PIVOT.x} cy={LEFT_EYE_PIVOT.y} r={9} color={colours.eye} />
          <Circle cx={LEFT_EYE_PIVOT.x - 2.5} cy={LEFT_EYE_PIVOT.y - 3} r={3} color={colours.outline} />
        </Group>
        <Group transform={rightEye}>
          <Circle cx={RIGHT_EYE_PIVOT.x} cy={RIGHT_EYE_PIVOT.y} r={9} color={colours.eye} />
          <Circle cx={RIGHT_EYE_PIVOT.x - 2.5} cy={RIGHT_EYE_PIVOT.y - 3} r={3} color={colours.outline} />
        </Group>

        <Path path={WHISKER_LEFT_PATH} style="stroke" strokeWidth={3} strokeCap="round" color={colours.face} />
        <Path path={WHISKER_RIGHT_PATH} style="stroke" strokeWidth={3} strokeCap="round" color={colours.face} />
        <Path path={SQUIGGLE_PATH} style="stroke" strokeWidth={4} strokeCap="round" color={colours.face} />
      </Group>
    </Group>
  );
}
