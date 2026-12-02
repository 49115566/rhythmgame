/**
 * The menu characters' motion arithmetic — phase 6, milestones 4 and 5.
 *
 * `05_home_menu.json` draws a mascot at `{47, 22, 24, 53}` and a pet at
 * `{48, 68, 24, 12}`, and phase 6's decision 7 splits what that drawing *does* from
 * what it *is*: this file owns every number that can be checked without eyes, and
 * `Mascot.tsx` / `Pet.tsx` turn them plus their own path strings into Skia nodes.
 * Milestone 5 adds the two partners the shop sells — `PartnerOne.tsx` and
 * `PartnerTwo.tsx` — on the same contract, which is why the four seeds, the four
 * periods and the four boxes all live here rather than two to a component.
 *
 * That split is the `layout.ts` / `NoteSprite.tsx` one, and it exists for the same
 * mechanical reason: a component importing `@shopify/react-native-skia` cannot be loaded
 * by `node --test` (the package throws without its native module), so any number a test
 * has to see must live somewhere Node can import. So the amplitudes, the two periods, the
 * blink window, the per-character seeds and the character's own box are here, and
 * `pose.test.ts` pins them — including the box, read back out of the wireframe JSON.
 *
 * # What is pinned, and why those things
 *
 * A still frame cannot show any of this: an amplitude that is off by a factor of ten, a
 * period that has drifted, a blink that never closes, or two characters breathing in
 * lockstep all look like "a character" in a screenshot. The test asserts the properties
 * that are invisible when stopped: bounds, the bounds actually being reached, periodicity
 * with a tolerance, continuity across the wrap, an eyelid closed for exactly
 * `BLINK_CLOSED_MS` per period, and two seeds that differ.
 *
 * # The period is a parameter
 *
 * The phase plan's prose says the pet bobs "at a slightly different seed **and period**",
 * which `idlePhase(tMs, seed)` cannot express on its own, so `idlePhase` takes the period
 * and the per-character constants live at the bottom of this file. `poseFrameAt` is the
 * one function a component calls; the individual functions stay exported because the test
 * is written against them rather than against the bundle.
 *
 * # Worklets, and no renderer
 *
 * Every function carries a `'worklet'` directive, on the `layout.ts` precedent: the
 * components compute their poses inside `useDerivedValue` from a clock's shared value, so
 * these have to be callable on the UI runtime — and they are *called* there rather than
 * re-spelled there, because a second copy of the bob formula is exactly the drift this
 * phase keeps refusing. The directive is inert under `tsx`, which strips it as a bare
 * string expression, so the same file is the test's definition and the worklet's.
 *
 * The imports are `@/game/geometry` (a `Pct` type and `pctRectToCanvas`), which itself
 * imports only `@/design/canvas` and a type. No React, no React Native, no Skia, no state
 * store, no asset registry — `pose.test.ts` asserts that by reading this file's source,
 * because the whole reason this module exists is that `node --test` can import it.
 *
 * # Units
 *
 * Angles are **degrees** at this file's surface and **radians** in `PoseFrame`, because
 * Skia's `rotate` transform takes radians and converting in each component would be two
 * places to get it wrong. Design px are the wireframe canvas's px; the components apply one
 * uniform scale from their own box to whatever the caller allocated, which is what keeps
 * `BOB_AMPLITUDE_DESIGN_PX` a real distance rather than a percentage of a squashed box.
 */

import { pctRectToCanvas, type Pct, type Rect, type Size } from '@/game/geometry';

/* -------------------------------------------------------------------------- */
/* The constants                                                              */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` one full bob of the mascot, ms.
 *
 * 2.6 s is a calm breath at roughly 23 per minute — fast enough to read as alive on a
 * menu a player sits on while deciding, slow enough not to pull the eye off the buttons.
 * Nothing upstream fixes it; phase 9 tunes against a device, and the test asserts
 * *relations to these constants* rather than their literals for exactly that reason.
 */
export const IDLE_PERIOD_MS = 2600;

/**
 * The pet's own bob period, ms — deliberately different from {@link IDLE_PERIOD_MS}.
 *
 * Two characters on the same clock at the same period would breathe in lockstep, which
 * reads as one mechanism rather than two creatures. 2.2 s against 2.6 s means the pair
 * realigns only every 28.6 s (the lcm), so within any plausible glance they are out of
 * phase. The test asserts the inequality, not the value.
 */
export const PET_PERIOD_MS = 2200;

/**
 * Partner One's bob period, ms — the third distinct period.
 *
 * 3.0 s is the slowest of the four, which suits a creature that is bought as *company*
 * rather than as decoration: it settles where the mascot breathes. Against the committed
 * 2.6 s and 2.2 s and Partner Two's 1.9 s, **every pairwise ratio stays inside the
 * `(0.5, 2)` band `pose.test.ts` asserts** (0.73…1.58), and all four are distinct, so no
 * two characters can hold a fixed relation and read as one mechanism.
 */
export const PARTNER_ONE_PERIOD_MS = 3000;

/**
 * Partner Two's bob period, ms — the fastest of the four, deliberately.
 *
 * 1.9 s: the bug-like creature is drawn at card and pop-up size only
 * (`PartnerTwo.tsx`'s header says why), so its motion has to read over a smaller
 * silhouette in a shorter glance. 1900 / 2600 = 0.731 keeps it inside the same band as
 * the other three.
 */
export const PARTNER_TWO_PERIOD_MS = 1900;

/**
 * `Tuning choice:` how far a character bobs from its rest position, design px.
 *
 * Small on purpose: ~6 px in a 530 px character is a settle, not a float. A character
 * that visibly rises and falls on a menu reads as broken rather than alive, and the test
 * pins a 12 px sanity ceiling on top of the bound so the next tuning pass cannot quietly
 * turn this into a hover.
 */
export const BOB_AMPLITUDE_DESIGN_PX = 6;

/**
 * `Tuning choice:` the hair and skirt sway's amplitude, degrees.
 *
 * Applied to those two groups rather than the whole body — a whole-body rotation reads as
 * the character tipping over, while hair and skirt lagging behind a static torso is what
 * reads as weight. ±3.5° at the top of the head (≈170 px from the neck) is ~10 design px
 * of travel, which is visible and still a sway.
 */
export const SWAY_MAX_DEG = 3.5;

/**
 * `Tuning choice:` the raised arm's wave period, ms — longer than the bob, deliberately.
 *
 * A hand waving at the bob's rate reads as a twitch; a slower arc reads as a greeting.
 * 5.2 s is exactly two bob periods, so the wave and the body stay in a stable
 * relationship instead of drifing into an unreadable beat pattern.
 */
export const WAVE_PERIOD_MS = 5200;

/** `Tuning choice:` the raised arm's swing, degrees either side of its drawn angle. */
export const WAVE_MAX_DEG = 9;

/**
 * The raised arm's angle in the `thumbs-up` pose, degrees.
 *
 * Zero: the arm's art is drawn already raised, so the thumbs-up holds it still and swaps
 * the *hand* for a thumb (`Mascot.tsx`). Results is phase 7's and nothing calls this yet;
 * it exists so the pose parameter is a branch this milestone implements rather than a prop
 * that does nothing.
 */
export const THUMBS_UP_ARM_DEG = 0;

/** `Tuning choice:` one blink cycle, ms. 4.4 s is ~14 blinks a minute — a calm, alert face. */
export const BLINK_PERIOD_MS = 4400;

/**
 * `Tuning choice:` how long the eyelid is closed, ms.
 *
 * 130 ms is about eight frames at 60 Hz: long enough to be a blink rather than a dropped
 * frame, short enough that a character blinking while you look at the buttons is not
 * distracting. The test caps it at 250 ms, past which it reads as a slow wink.
 */
export const BLINK_CLOSED_MS = 130;

/**
 * How much of an eye remains when the eyelid is shut, as a scale.
 *
 * Not zero, for two reasons. A zero scale is a degenerate matrix — Skia draws nothing, but
 * the node is still recorded every frame — and a closed eye that leaves a lash line looks
 * like a closed eye, where a vanished one looks like a missing eye.
 */
export const EYE_OPEN_MIN_SCALE = 0.08;

/**
 * `Tuning choice:` the mascot's phase offset, in cycles.
 *
 * Any two different values do; 0.13 and 0.57 are far enough apart that the two characters
 * are never near the same point of their cycles, and neither is 0, so a character is not
 * at its rest position on the first frame.
 */
export const MASCOT_SEED = 0.13;

/** The pet's phase offset, in cycles — see {@link MASCOT_SEED}. */
export const PET_SEED = 0.57;

/**
 * Partner One's phase offset, in cycles — see {@link MASCOT_SEED}.
 *
 * # Why the four-character threshold is 0.2 and not 0.25
 *
 * `pose.test.ts` asserted that two seeds are more than **0.25 cycles** apart, which is
 * satisfiable by two points on a unit circle (the maximum achievable minimum spacing for two
 * is 0.5) and by three (0.33). Four points on a circle can be at most **0.25** apart, and only
 * when they are exactly the quarters — and 0.13 and 0.57 are already committed, so the
 * remaining two cannot be at the quarters either. The best available pair, with 0.13 and 0.57
 * fixed, is 0.35 and 0.85:
 *
 * | pair | cyclic distance |
 * |------|-----------------|
 * | 0.13 – 0.35 | 0.22 |
 * | 0.35 – 0.57 | 0.22 |
 * | 0.57 – 0.85 | 0.28 |
 * | 0.85 – 0.13 | 0.28 |
 *
 * The minimum is therefore 0.22 < 0.25, and no choice of two new seeds can do better while
 * the committed two stay put: the free arc between 0.57 and 0.13 (forward through 1) is 0.56
 * long, and two new points inside it are at best 0.187 from each other and from an endpoint if
 * they are evenly spread — 0.35/0.85 is better than the even split because it trades two of
 * the four distances up rather than minimising the sum. The threshold drops to **0.2**, which
 * is a real statement (0.187 would fail it) and is what the fourth character costs.
 */
export const PARTNER_ONE_SEED = 0.35;

/**
 * Partner Two's phase offset, in cycles — see {@link PARTNER_ONE_SEED} for the arithmetic.
 *
 * 0.85 is the second of the best available pair, 0.28 from the mascot (wrapping through 1)
 * and 0.28 from Partner One. It is also the largest cycle offset of the four, which means it
 * starts *furthest* from rest — the property `pose.test.ts` checks for every seed.
 */
export const PARTNER_TWO_SEED = 0.85;

/* -------------------------------------------------------------------------- */
/* The boxes: two transcribed, two invented                                   */
/* -------------------------------------------------------------------------- */

/**
 * `05_home_menu.json#mascot`'s `bounds_pct`, verbatim.
 *
 * A transcription, not an invention, and `pose.test.ts` reads the wireframe back out of
 * `wireframes/05_home_menu.json` and compares — so a mistyped digit here is a test failure
 * rather than a character drawn a few percent off its spec rect. Milestone 1's
 * `menuLayout.ts` owns the same numbers for Home's own layout; the duplication is
 * deliberate, because this module has to be checkable without importing the menu.
 */
export const MASCOT_BOX_PCT: Pct = { x: 47, y: 22, w: 24, h: 53 };

/** `05_home_menu.json#mascot_pet`'s `bounds_pct`, verbatim. See {@link MASCOT_BOX_PCT}. */
export const PET_BOX_PCT: Pct = { x: 48, y: 68, w: 24, h: 12 };

/** The mascot's box on the reference canvas, design px: 384 × 530 at (752, 220). */
export const MASCOT_BOX: Rect = pctRectToCanvas(MASCOT_BOX_PCT);

/** The pet's box on the reference canvas, design px: 384 × 120 at (768, 680). */
export const PET_BOX: Rect = pctRectToCanvas(PET_BOX_PCT);

/*
 * The two partners' boxes are **invented**, and they are `Size`s rather than `Rect`s or `Pct`s.
 *
 * That is the honest shape of the fact. No wireframe file contains a partner *illustration*
 * rect: `07_shop.json#partners_grid` draws two cards with a `preview_doodle` and no per-item
 * `bounds_pct` at all, and `10_customization_menu.json` draws two card previews whose rects are
 * already transcribed as `CUSTOMIZATION_LAYOUT.partnerOne` / `partnerTwoLocked` in
 * `@/ui/menuLayout`. So there is no `bounds_pct` to transcribe, nothing for `pose.test.ts` to
 * read back out of a spec file, and — per decision 1's rule that `menuLayout.ts` holds
 * wireframe-derived rects only — nothing to put in that table either. A partner is drawn
 * *inside* host rects that other screens own, at whatever size they allocate, and
 * `characterFit` is what makes that one art set work at every host size.
 *
 * They are `Size` and not `Rect` because they have no position: `characterFit(box, width,
 * height)` uses only the two dimensions, and a fabricated `x`/`y` would be a number that means
 * nothing waiting for someone to believe it.
 */

/**
 * Partner One's design box, `384 × 530` — exactly Home's mascot slot.
 *
 * The purchasable partner replaces the mascot on Home (§3.5, §3.6), so it is drawn in the
 * mascot's own box: an equipped Pip then draws at `scale 1.0` on the screen it is bought for,
 * and every other host centres it through `characterFit` with no second art set.
 *
 * The smallest host is the Skin Detail pop-up's `preview_image` — `{37, 20, 8, 11}` pct, which
 * is 128 × 110 design px on the reference canvas. Pip into that box is
 * `min(128/384, 110/530) = 0.2075`, i.e. 80 × 110 drawn with 24 px of margin either side.
 * Comfortable; a two-variant art set would not have been worth it.
 */
export const PARTNER_ONE_BOX: Size = { width: 384, height: 530 };

/**
 * Partner Two's design box, `460 × 400` — wider than it is tall, because Vesper is wide-winged.
 *
 * A judgement, and recorded as one: there is no wireframe number to appeal to (see above). The
 * silhouette is the reason — wings and splayed legs spread sideways, so a tall narrow box would
 * waste its height and force the body small. Its hosts are squarish: the Shop card's preview,
 * Customization's `{10.5, 17}` card (168 × 170 design px) and the pop-up's 128 × 110, into
 * which it fits at `0.275` leaving 1 px of horizontal margin.
 *
 * It is the **only** character that can never be equipped (`CATALOGUE['partner-two'].soldOut`),
 * so this box never has to fit Home's mascot slot — which is exactly why it need not be 384 × 530.
 */
export const PARTNER_TWO_BOX: Size = { width: 460, height: 400 };

/* -------------------------------------------------------------------------- */
/* Motion                                                                     */
/* -------------------------------------------------------------------------- */

/** A full turn. A named constant so every `sin` below is the same 2π. */
const TAU = Math.PI * 2;

/**
 * The fractional part, in `[0, 1)` for every input including negatives.
 *
 * `value - Math.floor(value)` rather than `value % 1` because `%` keeps the dividend's
 * sign: `-0.25 % 1` is `-0.25`, which would put a phase outside the range every bound
 * below is measured over. A clock should never run backwards, but a guard that costs one
 * call is cheaper than a pose that flips inside out if it does.
 */
function fract(value: number): number {
  'worklet';
  return value - Math.floor(value);
}

/** Degrees → radians. */
export function degToRad(degrees: number): number {
  'worklet';
  return (degrees * Math.PI) / 180;
}

/**
 * Where a character is in its idle cycle, in `[0, 1)`.
 *
 * `(tMs / periodMs + seed) mod 1`, with the seed in *cycles* rather than ms: two characters
 * given seeds 0.13 and 0.57 are 44 % of a cycle apart whatever their periods are, which is
 * what makes the seeds comparable across the mascot's 2.6 s and the pet's 2.2 s.
 *
 * A non-positive or `NaN` period — a caller that has not been given one yet — returns 0,
 * i.e. a held pose, rather than `Infinity`/`NaN` propagating into a transform. `NaN`
 * propagates the same way `alphaAt` guards it in `layout.ts`: a static character is the
 * honest failure, a character smeared across the screen is not.
 */
export function idlePhase(tMs: number, seed: number, periodMs: number = IDLE_PERIOD_MS): number {
  'worklet';
  if (!(periodMs > 0) || !Number.isFinite(periodMs) || !Number.isFinite(tMs)) return 0;
  return fract(tMs / periodMs + seed);
}

/** The bob's vertical offset at `phase`, design px, positive is down. */
export function bobOffset(phase: number): number {
  'worklet';
  return BOB_AMPLITUDE_DESIGN_PX * Math.sin(TAU * phase);
}

/** The hair/skirt sway at `phase`, degrees — twice the bob's frequency, one full cycle per bob. */
export function swayAngleDeg(phase: number): number {
  'worklet';
  return SWAY_MAX_DEG * Math.sin(2 * TAU * phase);
}

/**
 * Where a character is in its wave cycle, in `[0, 1)`.
 *
 * Separate from {@link idlePhase} because the wave runs on {@link WAVE_PERIOD_MS} — the
 * point of a slower arm is lost if it inherits the bob's period.
 */
export function wavePhase(tMs: number, seed: number): number {
  'worklet';
  if (!Number.isFinite(tMs)) return 0;
  return fract(tMs / WAVE_PERIOD_MS + seed);
}

/** The raised arm's swing at `phase`, degrees either side of its drawn angle. */
export function waveAngleDeg(phase: number): number {
  'worklet';
  return WAVE_MAX_DEG * Math.sin(TAU * phase);
}

/**
 * The eyelid at `tMs`: 1 while shut, 0 while open.
 *
 * A **step**, not a ramp, and the test treats it as one (it is excluded from the wrap
 * continuity sweep for that reason). The window is `[start, start + BLINK_CLOSED_MS)` in
 * each period, where `start` is the seed's position in the period, so the eyelid is shut
 * for exactly `BLINK_CLOSED_MS` of every `BLINK_PERIOD_MS` and two seeds differ in *when*
 * they blink. At 130 ms the transition is ~8 frames, which is the whole blink; an eased
 * ramp would look the same and would make "closed for exactly this long" a statement about
 * a curve's tail rather than a window a test can name.
 *
 * The modular window handles the wrap: a seed past `1 − BLINK_CLOSED_MS/BLINK_PERIOD_MS`
 * blinks across the period boundary without a special case.
 */
export function blinkAt(tMs: number, seed: number): number {
  'worklet';
  if (!Number.isFinite(tMs)) return 0;
  const startMs = fract(seed) * BLINK_PERIOD_MS;
  const elapsedMs = tMs - startMs;
  const phaseMs = elapsedMs - Math.floor(elapsedMs / BLINK_PERIOD_MS) * BLINK_PERIOD_MS;
  return phaseMs < BLINK_CLOSED_MS ? 1 : 0;
}

/** The two poses a character can be drawn in. `thumbs-up` is Results' — phase 7's. */
export type CharacterPose = 'idle' | 'thumbs-up';

/**
 * The raised arm's angle at `tMs`, degrees.
 *
 * The idle arm waves; the thumbs-up holds `THUMBS_UP_ARM_DEG`. The *hand* differs between
 * the two and lives in `Mascot.tsx` — this is the angle only, which is the part a test can
 * pin without a renderer.
 */
export function armAngleDeg(tMs: number, seed: number, pose: CharacterPose = 'idle'): number {
  'worklet';
  return pose === 'thumbs-up' ? THUMBS_UP_ARM_DEG : waveAngleDeg(wavePhase(tMs, seed));
}

/** How open an eye is, as a vertical scale, from the eyelid's 0–1. */
export function eyeOpenScale(eyelid: number): number {
  'worklet';
  // A clamped eyelid: the scale must stay a scale, and `blinkAt` is already 0 or 1.
  const closed = eyelid < 0 ? 0 : eyelid > 1 ? 1 : eyelid;
  return 1 - (1 - EYE_OPEN_MIN_SCALE) * closed;
}

/* -------------------------------------------------------------------------- */
/* The per-frame bundle                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Everything one frame of idle motion needs, in the units a Skia transform wants.
 *
 * One object rather than four calls in a component, for two reasons: a single
 * `useDerivedValue` returning it is one node the runtime walks per frame instead of four,
 * and a component cannot accidentally use the bob's phase for the wave. Angles are
 * **radians** here because that is what `transform: [{ rotate }]` takes.
 */
export type PoseFrame = {
  /** Vertical offset in design px, positive down. */
  bobY: number;
  /** Hair/skirt rotation in radians, about their own pivots. */
  swayRad: number;
  /** The raised arm's rotation in radians, about its shoulder. */
  armRad: number;
  /** 0 open, 1 shut. */
  eyelid: number;
};

/**
 * The whole pose at `tMs` for a character with `seed` and `periodMs`.
 *
 * `pose` defaults to `'idle'`, so the pet — which has no pose — need not name one.
 */
export function poseFrameAt(
  tMs: number,
  seed: number,
  periodMs: number = IDLE_PERIOD_MS,
  pose: CharacterPose = 'idle',
): PoseFrame {
  'worklet';
  const phase = idlePhase(tMs, seed, periodMs);

  return {
    bobY: bobOffset(phase),
    swayRad: degToRad(swayAngleDeg(phase)),
    armRad: degToRad(armAngleDeg(tMs, seed, pose)),
    eyelid: blinkAt(tMs, seed),
  };
}

/* -------------------------------------------------------------------------- */
/* Fitting the box, and rotating about a pivot                                */
/* -------------------------------------------------------------------------- */

/** Where a design-px drawing lands inside the box a caller allocated, and at what scale. */
export type CharacterFit = {
  /** Design px per drawn px. `1` when the caller's box is the character's own. */
  scale: number;
  /** Where the drawing's origin goes, in the caller's px. */
  offsetX: number;
  offsetY: number;
};

/**
 * Fit `box` inside a `width × height` allocation, uniformly, centred.
 *
 * **One** scale for both axes, not one per axis: a caller that hands the mascot a box of
 * the wrong shape must get a smaller character with margins, never a sheared one. The
 * offsets centre what is left over, so the drawing stays where the wireframe put it
 * relative to its own box rather than hugging a corner.
 *
 * A degenerate allocation — a zero-height stage on the first frame before the safe-area
 * provider has measured — returns a zero scale, which draws nothing, rather than
 * `Infinity`. That is the same choice `computeStageRect` makes by returning `scale: 0`.
 */
export function characterFit(box: Size, width: number, height: number): CharacterFit {
  if (!(box.width > 0) || !(box.height > 0) || !(width > 0) || !(height > 0)) {
    return { scale: 0, offsetX: 0, offsetY: 0 };
  }

  const scale = Math.min(width / box.width, height / box.height);

  return {
    scale,
    offsetX: (width - box.width * scale) / 2,
    offsetY: (height - box.height * scale) / 2,
  };
}

/** A pivot in the drawing's own design px. */
export type Pivot = { x: number; y: number };

/**
 * A Skia transform array that rotates about `pivot` rather than about the origin.
 *
 * `translate(pivot) · rotate(angle) · translate(−pivot)`. Skia's `rotate` is about the
 * origin, so a group drawn in design px would otherwise swing its contents off the body —
 * the one failure here that no still frame and no arithmetic test can see, which is why the
 * pivot is a value this file owns and `transformPointAbout` lets the test prove the pivot
 * is the point that does not move.
 */
export type PivotTransform = [
  { translateX: number },
  { translateY: number },
  { rotate: number },
  { translateX: number },
  { translateY: number },
];

/**
 * A Skia transform array that scales about `pivot` on the vertical axis only.
 *
 * This is the blink: an eye that shuts is an eye whose height goes to
 * `EYE_OPEN_MIN_SCALE`, and scaling about the eye's own centre is what keeps the lid where
 * the eye is. Scaling the whole face, or moving a lid rect, would read as the character
 * shrinking.
 */
export type PivotScaleTransform = [
  { translateX: number },
  { translateY: number },
  { scaleY: number },
  { translateX: number },
  { translateY: number },
];

/** The transform described by {@link PivotScaleTransform}, as data. */
export function scaleAbout(pivot: Pivot, scaleY: number): PivotScaleTransform {
  'worklet';
  return [
    { translateX: pivot.x },
    { translateY: pivot.y },
    { scaleY },
    { translateX: -pivot.x },
    { translateY: -pivot.y },
  ];
}

/** The transform described by {@link PivotTransform}, as data. */
export function rotateAbout(pivot: Pivot, angleRad: number): PivotTransform {
  'worklet';
  return [
    { translateX: pivot.x },
    { translateY: pivot.y },
    { rotate: angleRad },
    { translateX: -pivot.x },
    { translateY: -pivot.y },
  ];
}

/**
 * Where `rotateAbout(pivot, angleRad)` sends `point` — the arithmetic behind the transform.
 *
 * The test uses it to prove two things at once: the pivot is fixed (a point at the pivot
 * maps to itself), and the rotation is in the direction and by the amount the angle says.
 */
export function transformPointAbout(pivot: Pivot, angleRad: number, point: Pivot): Pivot {
  'worklet';
  const dx = point.x - pivot.x;
  const dy = point.y - pivot.y;
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);

  return {
    x: pivot.x + dx * cos - dy * sin,
    y: pivot.y + dx * sin + dy * cos,
  };
}
