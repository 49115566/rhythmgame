/**
 * The mascot — phase 6, milestone 4. `05_home_menu.json#mascot`, drawn as Skia nodes.
 *
 * The wireframe's element is `{47, 22, 24, 53}` — 384 × 530 design px on the reference
 * canvas — with `pose: "standing, facing left, one arm raised/waving"`, "the head hatched,
 * the torso and one raised arm hatched", and annotation `A_MASCOT` labelling it
 * "Mascot/Partner". This file draws exactly that character. Nothing about how it *moves*
 * is here: `./pose` owns the bob, the sway, the wave and the blink, and `pose.test.ts`
 * checks them; this is the translation of that arithmetic plus the path strings below into
 * Skia nodes, which is the split decision 7 makes and the same one `layout.ts` /
 * `NoteSprite.tsx` already follows.
 *
 * # A fragment, not a screen
 *
 * There is no `Canvas` here — deliberately, exactly as `Playfield.tsx` and `NoteSprite.tsx`
 * have none. Home (milestone 6) composes this character, the pet and the animated divider
 * inside **one** Skia canvas, so a `Canvas` in this file would nest one canvas inside
 * another and make the mascot un-composable. A caller renders:
 *
 * ```tsx
 * <Canvas style={…}><Mascot width={…} height={…} clock={menuClock} /></Canvas>
 * ```
 *
 * # The clock is the caller's
 *
 * `clock` is a required `SharedValue<number>` — `NoteSprite`'s `songTime` precedent — and
 * this component never starts one. One menu clock drives the mascot, the pet and the
 * divider, so no character registers a `useFrameCallback` of its own and the JS thread is
 * not walked per frame. If a caller hands over a clock that never advances, the character
 * is a still drawing; that is the caller's bug and no headless test can see it.
 *
 * # Coordinates, and the one scale
 *
 * Everything below is in **design px inside the character's own 384 × 530 box**, with the
 * origin at the box's top-left. One uniform `scale` — `min(width / 384, height / 530)` —
 * plus a centring translate turns that into whatever the caller allocated, so a caller that
 * passes a box of the wrong shape gets a smaller character with margins rather than a
 * sheared one, and `BOB_AMPLITUDE_DESIGN_PX = 6` stays a real distance instead of a
 * percentage of a squashed box.
 *
 * The ink stays inside the box, and the margins are **measured from the paths above rather
 * than asserted**. At rest the ink runs x ≈ 84…298, y ≈ 38…509. Two motions change that:
 * the wave turns the raised arm about the shoulder at (162, 220), which carries the raised
 * hand's own ink to x ≈ 38 at the far end of its swing (the thumbs-up's knuckles reach
 * ≈ 125 on the other side), and the sway turns the skirt about (206, 300), which carries its
 * hem to x ≈ 303. Add the bob's ±6 and the worst case is x 38…303 by y 32…515 — inside the
 * 384 × 530 box with 38 px of margin on the left, 81 on the right, 32 above and 15 below.
 *
 * The hand used to be a 34 px circle at (98, 112) with two or three bare strokes on it, and
 * its bounds moved by about 30 px in each direction when it was redrawn from `./hand` — so
 * these numbers are re-derived from the new art rather than carried over. The left margin is
 * the one that shrank, which is expected: the fist has to be wide to read at Results' 0.294,
 * and the head leaves it nowhere to grow but away from the face.
 *
 * # The asymmetry is real, and is left for the device
 *
 * A standing figure with one raised arm is not a symmetric silhouette, so the ink's centre
 * (x ≈ 176) does not sit on the box's (192). That is a 16 px lean — 4 % of the box's width,
 * about 1.4 % of the 1600 px canvas — and the honest place to judge it is a screen: a
 * correction constant guessed here would be a number that looks authoritative, cannot be
 * checked by any test in this repository, and would be the first thing the milestone-6
 * on-device pass had to re-derive. So the paths are drawn where they belong in the box and
 * the lean is recorded. If it reads on a phone, it moves into the paths; if it does not, it
 * is 16 px of a 1600 px canvas and nothing.
 *
 * # Rotations are about pivots, and the pivots are values
 *
 * Skia's `rotate` is about the origin, so a group in design px would swing its contents off
 * the body — the one failure no still frame shows. Every moving group therefore composes
 * `pose.ts`'s `rotateAbout(pivot, angle)` and `scaleAbout(pivot, scale)`: the hair sways
 * about the base of the skull, the skirt about the waist, the raised arm about its shoulder,
 * and each eyelid scales about its own eye. `pose.test.ts` proves the pivot is the point
 * that does not move (`transformPointAbout`).
 *
 * # What this file does not do
 *
 * No `useState`, no timers, no `requestAnimationFrame`, no `withRepeat`, and no import of
 * `@/state` or `@/assets/registry` — the pose arrives from the clock through
 * `useDerivedValue`, so nothing re-renders on the JS thread while the menu is idle.
 * `pose.test.ts` reads this file off disk with comments stripped and asserts it, which is
 * the honest headless proxy for that claim.
 *
 * # Accessibility is the caller's, and it must not be forgotten
 *
 * The mascot is decorative: `A_MASCOT` gives it no interaction, and a screen reader
 * announcing a live character on every Home visit is worse than silence (decision 7). A
 * Skia node has no accessibility surface, so the *canvas* Home composes is what must carry
 * `accessibilityElementsHidden` (and `importantForAccessibility="no-hide-descendants"` on
 * Android). This component cannot set it and does not pretend to; milestone 6 owns it.
 */

import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { Group, Path, Circle, type Transforms3d } from '@shopify/react-native-skia';

import type { SongPalette } from '@/render/songPalette';
import { characterColours } from './palette';
import {
  FOREARM_WIDTH,
  HAND_OUTLINE_WIDTH,
  raisedHand,
  FOREARM_PATH,
  HAND_SHOULDER,
} from './hand';
import {
  IDLE_PERIOD_MS,
  MASCOT_BOX,
  MASCOT_SEED,
  characterFit,
  eyeOpenScale,
  poseFrameAt,
  rotateAbout,
  scaleAbout,
  type CharacterPose,
  type Pivot,
} from './pose';

/* -------------------------------------------------------------------------- */
/* The pivots — the joints the pose rotates about                             */
/* -------------------------------------------------------------------------- */

/**
 * Where the hair turns, in design px: the base of the skull, not the head's centre.
 *
 * At the sketch's own scale the hair's top is ≈156 px above this point, so `SWAY_MAX_DEG`
 * of ±3.5° moves it ≈9.5 px — visible as weight, too small to look like the head tipping.
 * A pivot at the head's centre would move the fringe and the cap in opposite directions and
 * read as the hair detaching.
 */
const HAIR_PIVOT: Pivot = { x: 206, y: 196 };

/** Where the skirt turns: the waist. Same reasoning as {@link HAIR_PIVOT}, below it. */
const SKIRT_PIVOT: Pivot = { x: 206, y: 300 };

/** The raised arm's shoulder — the distant end of the arm, so the hand is what swings. */
const SHOULDER_PIVOT: Pivot = HAND_SHOULDER;

/** Each eye's own centre: an eyelid closes *its* eye, so each one scales about itself. */
const LEFT_EYE_PIVOT: Pivot = { x: 168, y: 140 };
const RIGHT_EYE_PIVOT: Pivot = { x: 214, y: 136 };

/* -------------------------------------------------------------------------- */
/* The art                                                                    */
/* -------------------------------------------------------------------------- */

/*
 * Every path below is design px in the 384 × 530 box, and every one is a plain SVG string —
 * no builder, no arithmetic — so the art is editable by looking at it. Facing left: the
 * face is on the head's left half, the raised arm is the front arm, and the feet point that
 * way. The stroke widths are in design px for the same reason the coordinates are: they
 * scale with the character, so a small card-sized mascot has proportionally thinner lines
 * rather than hairlines.
 */

/** The head: an egg with the heavier end at the chin, as the wireframe's oval. */
const HEAD_PATH =
  'M 132 136 C 132 78 166 52 206 52 C 246 52 280 80 280 138 ' +
  'C 280 178 254 202 206 202 C 158 202 132 176 132 136 Z';

/**
 * The hair: a cap over the skull with a fringe sweeping left across the brow.
 *
 * It is a second filled path over the head rather than a cut-out, so the fringe reads at
 * card size; the lower edge is the fringe's own edge, which is why it is drawn last and on
 * top of the face's upper third.
 */
const HAIR_PATH =
  'M 126 132 C 120 74 156 40 206 40 C 256 40 290 74 284 132 ' +
  'C 278 112 268 100 254 96 C 238 124 200 138 164 128 C 146 122 132 124 126 132 Z';

/** A hair band across the cap — the one place a song's colour reaches the character. */
const HAIR_BAND_PATH = 'M 154 74 C 190 62 240 62 274 78';

/** Torso: shoulders to waist, narrower at the waist. */
const TORSO_PATH =
  'M 160 216 C 178 204 236 204 252 216 C 262 242 260 274 254 302 ' +
  'L 158 302 C 152 274 150 242 160 216 Z';

/** Neck — skin, drawn under the torso so the collar covers its base. */
const NECK_PATH = 'M 192 190 L 222 190 L 222 218 L 192 218 Z';

/**
 * The arm at rest, stroked: shoulder to wrist, hanging and slightly forward.
 *
 * The *raised* arm's path is `./hand`'s `FOREARM_PATH` — the raised arm and its hand are one
 * unit, so they are drawn from one owner — while this one stays here with the body it hangs off.
 */
const RESTING_ARM_PATH = 'M 250 222 C 262 254 268 288 272 312';

/** Skirt: waist to hem, flaring. Its own group, so it sways about the waist. */
const SKIRT_PATH =
  'M 160 296 L 252 296 C 272 336 290 372 296 392 L 116 392 C 124 366 142 330 160 296 Z';

/** The skirt's hem — the accent band along its bottom edge. */
const SKIRT_HEM_PATH = 'M 120 386 C 168 398 246 398 293 386';

/** The mouth: a short, slightly smug curve, on the face's left half because it faces left. */
const MOUTH_PATH = 'M 154 172 Q 168 184 182 172';

/** Leg strokes, drawn under the skirt's hem. */
const LEFT_LEG_PATH = 'M 182 388 L 178 496';
const RIGHT_LEG_PATH = 'M 232 388 L 238 496';

export type MascotProps = {
  /** The width the caller allocated, in its own px. The character is fitted uniformly. */
  width: number;
  /** The height the caller allocated, in its own px. */
  height: number;
  /** The menu clock — one per screen, owned by the caller. See the header. */
  clock: SharedValue<number>;
  /**
   * The current song's palette, if a caller has one. Only `glow` is used, and only for
   * trim — the hair band and the skirt's hem — so a mascot keeps its identity across songs.
   * Optional because Home before Song Select has no song to speak of.
   */
  songPalette?: SongPalette;
  /** `idle` waves an open hand; `thumbs-up` holds the arm still and closes it into a fist. */
  pose?: CharacterPose;
  /**
   * The greyscale treatment for a preview that is not drawable yet (decision 7 names the
   * prop; `./palette` reads it). Not "the Mascot setting is off" — milestone 6 *hides* the
   * character for that setting, which is a different answer.
   */
  muted?: boolean;
};

export function Mascot({ width, height, clock, songPalette, pose = 'idle', muted = false }: MascotProps) {
  const colours = characterColours(muted);

  /*
   * The accent is the song's glow when the caller has one. Picked on the JS thread at render
   * time, not in a worklet: it is a prop-driven colour that cannot change while the menu is
   * up, and a `useDerivedValue` for it would put a colour string through the UI runtime for
   * no reason.
   */
  const accent = songPalette?.glow ?? colours.accent;

  /*
   * The raised hand's geometry, from `./hand`. Two poses are two *masses* — an open mitten and
   * a closed fist — rather than one ball with a different digit on top, because at Results the
   * whole hand is about 13 dp across and only a silhouette survives that. The module owns the
   * numbers and `hand.test.ts` owns the shapes; this component only decides where to draw them.
   */
  const hand = raisedHand(pose);

  // The fit is static for a given allocation, so it is computed once per render rather than
  // per frame. `scale: 0` on a degenerate box draws nothing, which is the honest first frame.
  const fit = characterFit(MASCOT_BOX, width, height);
  const origin: Transforms3d = [
    { translateX: fit.offsetX },
    { translateY: fit.offsetY },
    { scale: fit.scale },
  ];

  /*
   * One derived frame, then one derived transform per moving group.
   *
   * The first is the only place `clock` is read; the rest are `pose.ts`'s pivot arithmetic
   * applied on the UI runtime. Splitting them this way means the expensive part (the
   * trigonometry) runs once per frame and each group merely remaps its own component —
   * and, more importantly, that a component cannot accidentally rotate the hair about the
   * waist by reading the wrong key.
   */
  const frame = useDerivedValue(() => poseFrameAt(clock.value, MASCOT_SEED, IDLE_PERIOD_MS, pose));

  const bob = useDerivedValue(() => [{ translateY: frame.value.bobY }]);
  const hair = useDerivedValue(() => rotateAbout(HAIR_PIVOT, frame.value.swayRad));
  const skirt = useDerivedValue(() => rotateAbout(SKIRT_PIVOT, frame.value.swayRad));
  const arm = useDerivedValue(() => rotateAbout(SHOULDER_PIVOT, frame.value.armRad));
  const leftEye = useDerivedValue(() => scaleAbout(LEFT_EYE_PIVOT, eyeOpenScale(frame.value.eyelid)));
  const rightEye = useDerivedValue(() => scaleAbout(RIGHT_EYE_PIVOT, eyeOpenScale(frame.value.eyelid)));

  return (
    <Group transform={origin}>
      {/* The bob wraps everything: the whole figure settles, it does not stretch. */}
      <Group transform={bob}>
        {/* Legs and feet first, so the hem covers where they meet the skirt. */}
        <Path path={LEFT_LEG_PATH} style="stroke" strokeWidth={26} strokeCap="round" color={colours.skin} />
        <Path path={RIGHT_LEG_PATH} style="stroke" strokeWidth={26} strokeCap="round" color={colours.skin} />

        <Group>
          <Path path={SKIRT_PATH} color={colours.cloth} />
          <Path path={SKIRT_PATH} style="stroke" strokeWidth={4} color={colours.outline} />
          <Path path={SKIRT_HEM_PATH} style="stroke" strokeWidth={7} strokeCap="round" color={accent} />
        </Group>

        <Group>
          <Path path={NECK_PATH} color={colours.skin} />
          <Path path={TORSO_PATH} color={colours.cloth} />
          <Path path={TORSO_PATH} style="stroke" strokeWidth={4} color={colours.outline} />
          {/* One shade band, so the hatching the wireframe draws reads as volume. */}
          <Path
            path="M 168 250 C 190 258 224 258 246 250"
            style="stroke"
            strokeWidth={5}
            strokeCap="round"
            color={colours.clothShade}
          />
        </Group>

        {/* The resting arm behind, the raised arm in front: the wave must not be hidden. */}
        <Group>
          <Path path={RESTING_ARM_PATH} style="stroke" strokeWidth={22} strokeCap="round" color={colours.skin} />
          <Circle cx={276} cy={326} r={16} color={colours.skin} />
          {/* The same outline pass the raised hand gets, so the two hands are one drawing. */}
          <Circle cx={276} cy={326} r={16} style="stroke" strokeWidth={HAND_OUTLINE_WIDTH} color={colours.outline} />
        </Group>

        <Group>
          <Path path={FOREARM_PATH} style="stroke" strokeWidth={FOREARM_WIDTH} strokeCap="round" color={colours.skin} />
          {/*
            The hand itself: filled parts from `./hand`, each with the same 4 px outline the head,
            hair, torso and skirt get. Without that pass every digit is flat skin on flat skin,
            and at Results' 0.294 scale the parts anti-alias into one blob — which is half of why
            the old thumbs-up read as the wrong gesture. `hand.test.ts` owns the shapes.
          */}
          {hand.silhouette.map((part, index) => (
            <Group key={`${pose}-${index}`}>
              <Path path={part.path} color={colours.skin} />
              <Path path={part.path} style="stroke" strokeWidth={HAND_OUTLINE_WIDTH} color={colours.outline} />
            </Group>
          ))}
        </Group>

        <Group>
          <Path path={HEAD_PATH} color={colours.skin} />
          <Path path={HEAD_PATH} style="stroke" strokeWidth={4} color={colours.outline} />

          {/* Each eye scales about itself, so a blink shuts both lids in place. */}
          <Group transform={leftEye}>
            <Circle cx={LEFT_EYE_PIVOT.x} cy={LEFT_EYE_PIVOT.y} r={11} color={colours.eye} />
            <Circle cx={LEFT_EYE_PIVOT.x - 3} cy={LEFT_EYE_PIVOT.y - 4} r={3.5} color={colours.outline} />
          </Group>
          <Group transform={rightEye}>
            <Circle cx={RIGHT_EYE_PIVOT.x} cy={RIGHT_EYE_PIVOT.y} r={9.5} color={colours.eye} />
            <Circle cx={RIGHT_EYE_PIVOT.x - 2.5} cy={RIGHT_EYE_PIVOT.y - 3.5} r={3} color={colours.outline} />
          </Group>

          <Path path={MOUTH_PATH} style="stroke" strokeWidth={4} strokeCap="round" color={colours.face} />
          <Circle cx={148} cy={162} r={8} color={accent} opacity={0.45} />
        </Group>

        {/* The hair last: it is a fringe over the brow, so it must sit on top of the face. */}
        <Group transform={hair}>
          <Path path={HAIR_PATH} color={colours.hair} />
          <Path path={HAIR_PATH} style="stroke" strokeWidth={4} color={colours.outline} />
          <Path path={HAIR_BAND_PATH} style="stroke" strokeWidth={7} strokeCap="round" color={accent} />
        </Group>
      </Group>
    </Group>
  );
}
