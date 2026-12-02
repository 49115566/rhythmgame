/**
 * Every settings row's value, range, step and formatting — phase 6, milestone 2.
 *
 * `09_settings.json` draws seven rows with a value and `project-description.md` §3.5 names an
 * eighth (`Haptics`: "a master haptics toggle is added to Settings (not in the sketch, but a
 * tester will want it)" — §3.6, same words). This file is where those eight live, and it is the
 * only place their arithmetic happens: a Stepper calls `bumpSetting`, a slider calls
 * `clampSetting` + `roundToStep`, and the row's text comes from `formatSetting`. Milestone 11's
 * screen therefore draws rows and decides nothing.
 *
 * No React, no React Native, no Skia — `settings.test.ts` loads this directly.
 *
 * # Two constants are restated here, and one test holds them equal
 *
 * The plan says `BRIGHTNESS_DEFAULT` should be **imported** from `@/render/Playfield`, which is
 * where `BACKGROUND_BRIGHTNESS_DEFAULT = 50` has lived since phase 3. That import cannot be
 * written: `Playfield.tsx` imports `@shopify/react-native-skia` at module scope, which throws
 * without its native module, so `settings.test.ts` would fail to *load* — the exact problem
 * phase 4's milestone 5 hit with `PLAYFIELD_STROKE_PX` and solved by moving the constant into
 * `@/render/layout` ("a test cannot import a module that pulls in Skia").
 *
 * Two honest options, and this takes the second: move the constant to `@/render/layout` here
 * (a file this milestone does not own — `Playfield.tsx` would re-export it, which is phase 4's
 * own precedent), or restate `50` and make drift a red test. `settings.test.ts` reads
 * `src/render/Playfield.tsx`'s source and asserts the `50`, the idiom `clock.test.ts`,
 * `diagnostics.test.ts` and `GameSurface.test.ts` already use for a claim about a file that
 * cannot be imported. Milestone 11 — which wires the real consumer at `app/game.tsx:1068` —
 * is the milestone that should move the constant into `layout.ts`; the note is in the code, not
 * only here.
 *
 * The second restated constant is the note speed's default: `NOTE_SPEED_DEFAULT` **is**
 * importable (`@/game/tuning` imports types only), so it is imported rather than copied, and
 * the wireframe's `11.0` display is `formatSetting`'s one decimal.
 *
 * # One rounding rule, because 0.1 steps are not exact in float
 *
 * `1.0 + 0.1` thirty times accumulates to `3.9999999999999996`, and a settings screen showing
 * that is a bug a player sees. Every stored value goes through `roundToStep`, which scales by
 * the step's own decimal count and rounds to an integer — so the dust cannot exist rather than
 * being trimmed at display time. `settings.test.ts` walks `+0.1` thirty times and asserts `4.0`
 * exactly.
 *
 * # The offset's unit is a decision, not a fact (the plan's open question 2)
 *
 * `09_settings.json` shows `0` with `±0.1` steppers and no unit. This reads it as
 * **milliseconds at 0.1 ms**, ±100.0, displayed to one decimal — `−12.4` — because the chart's
 * `offsetMs` is in milliseconds and a row that offsets it in a different unit would be a
 * conversion nobody could check. If the intended unit turns out to be seconds, exactly four
 * constants here and one line of `formatSetting` change.
 */

import { NOTE_SPEED_DEFAULT } from '@/game/tuning';

/* -------------------------------------------------------------------------- */
/* The shape                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * The eight settings, in the order the screen draws them (Game Settings first).
 *
 * A `Record<SettingKey, …>` throughout rather than a `switch`, so a ninth row cannot be added
 * without failing `typecheck` in the four places that walk the set.
 */
export type Settings = {
  /** Note travel speed. `travelMsFor(value)` is the consumer (milestone 11). */
  readonly noteSpeed: number;
  /** Audio/visual timing offset in ms. `resolveSong`'s `playerOffsetMs` (milestone 11). */
  readonly offsetMs: number;
  /** Playfield background brightness, 0–100. `Playfield`'s `brightness` prop. */
  readonly brightness: number;
  /** Gates the tap SFX players (milestone 11). */
  readonly tapSounds: boolean;
  /** Whether Home draws the equipped partner (§3.5: off swaps Results' art for the jacket). */
  readonly mascot: boolean;
  /** Menu loop gain, `bgmVolume / 100` (milestone 6). */
  readonly bgmVolume: number;
  /** SFX gain, `sfxVolume / 100` (milestone 11). */
  readonly sfxVolume: number;
  /** §3.6's master toggle, the one row the sketch does not draw. */
  readonly haptics: boolean;
};

export type SettingKey = keyof Settings;

/** The keys, in draw order. */
export const SETTING_KEYS = [
  'noteSpeed',
  'offsetMs',
  'brightness',
  'tapSounds',
  'mascot',
  'bgmVolume',
  'sfxVolume',
  'haptics',
] as const satisfies readonly SettingKey[];

/** Rows whose value is a number; the rest are booleans. Used by `bumpSetting`. */
export type NumericSettingKey = {
  [K in SettingKey]: Settings[K] extends number ? K : never;
}[SettingKey];

/* -------------------------------------------------------------------------- */
/* Ranges and steps                                                           */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` the note-speed range, 1.0–20.0 in 0.1 steps.
 *
 * Decision 5's range, and it is chosen so that **both ends of `tuning.ts`'s `travelMs` clamp are
 * reachable**: `travelMsFor(1.0)` is 16000 ms clamped to 4000, and `travelMsFor(20.0)` is 800 ms.
 * A range whose ends both clamp would make part of the stepper inert; this one makes all of it
 * do something.
 */
export const NOTE_SPEED_MIN = 1;
export const NOTE_SPEED_MAX = 20;
export const NOTE_SPEED_STEP = 0.1;

/** `Tuning choice:` the offset row, ±100.0 ms in 0.1 ms steps. See the header for the unit. */
export const OFFSET_MIN_MS = -100;
export const OFFSET_MAX_MS = 100;
export const OFFSET_STEP_MS = 0.1;

/** `Wireframe fact:` `09_settings.json`'s stepper labels are `+10` / `-10` and its value is 50. */
export const BRIGHTNESS_MIN = 0;
export const BRIGHTNESS_MAX = 100;
export const BRIGHTNESS_STEP = 10;

/** `Wireframe fact:` §3.5 fixes both defaults and both ranges: 0–100, 75 and 73. */
export const VOLUME_MIN = 0;
export const VOLUME_MAX = 100;
export const VOLUME_STEP = 1;

/**
 * The slider rows' step: 1, not 0.1 — the sliders report whole numbers (`{ value: '75' }`) and
 * `VolumeSlider` is a drag track, so a fractional volume would be a number no drag could land on.
 *
 * `Wireframe fact:` `09_settings.json`'s two values and the fill fractions `0.75` / `0.73`.
 */
export const BGM_VOLUME_DEFAULT = 75;
export const SFX_VOLUME_DEFAULT = 73;

/**
 * The default brightness, equal to `@/render/Playfield#BACKGROUND_BRIGHTNESS_DEFAULT`.
 *
 * Restated rather than imported because that module pulls in Skia; `settings.test.ts` asserts the
 * equality by reading the source. See the header.
 */
export const BRIGHTNESS_DEFAULT = 50;

/** `09_settings.json`: `tap_sounds_row` and `mascot_row` both draw `On`. */
export const TAP_SOUNDS_DEFAULT = true;
export const MASCOT_DEFAULT = true;

/**
 * `Haptics`' default, and it has **no wireframe row**: §3.6 adds the toggle, §3.5 repeats it, and
 * neither fixes a value. `true` because the half of §3.6's haptics that exists — the equip tick
 * (milestone 10) — is a confirmation, and a confirmation that starts switched off is a silence
 * the player did not choose.
 */
export const HAPTICS_DEFAULT = true;

/* -------------------------------------------------------------------------- */
/* Step arithmetic                                                            */
/* -------------------------------------------------------------------------- */

/**
 * How many decimal places a step needs: `0.1` → 1, `10` → 0, `0.25` → 2.
 *
 * `String(step)` is the honest reading for the steps this file owns and for any step a later
 * phase writes as a decimal literal. A step of `1e-7` would read as `1e-7` and give 0 places;
 * that is refused loudly rather than rounded wrongly, because silently treating an exponential
 * step as an integer step is the kind of arithmetic bug that shows up as "the +0.1 button does
 * nothing".
 */
export function decimalsOf(step: number): number {
  const text = String(step);
  if (text.includes('e') || text.includes('E')) {
    throw new Error(`settings: step ${text} is not a plain decimal; a step must be written as one`);
  }
  const point = text.indexOf('.');
  return point === -1 ? 0 : text.length - point - 1;
}

/**
 * Round a value to the nearest multiple of `step`, exactly.
 *
 * The naive `Math.round(value / step) * step` fails in **two** ways, which is why this function is
 * not a one-liner: `value / step` lands on `12.000000000000002` for `1.2 / 0.1`, and multiplying
 * back by a decimal step re-introduces dust even when the unit count is exact — `12 * 0.1` is
 * `1.2000000000000002`, so a step-0.1 row would hold a value whose `String()` is sixteen digits long
 * and the value box would print all of them.
 *
 * So the arithmetic is done on integers and divided **once**: the step is read as `s / 10^d`
 * (`d = decimalsOf(step)`, `s = step × 10^d`, both exact), the value is rounded to a whole number of
 * steps, and the result is `units × s / 10^d` — one integer multiply and one division by a power of
 * ten, each of which gives the double nearest the decimal number a player should see.
 * `settings.test.ts` asserts that no row's `String()` carries more decimals than its step.
 */
export function roundToStep(value: number, step: number): number {
  if (!Number.isFinite(value)) return 0;
  const decimals = decimalsOf(step);
  const scale = 10 ** decimals;
  // The step's integer numerator over `scale`: `0.1` → `1/10`, `10` → `10/1`, `0.25` → `25/100`.
  const numerator = Math.round(step * scale);
  const units = Math.round(value / step);
  // `+ 0` folds a `-0` into `0`, which would otherwise print as `-0.0` on the offset row.
  return (units * numerator) / scale + 0;
}

/** Clamp into a row's `[min, max]`, rounded to its step. Idempotent. */
export function clampSetting(key: SettingKey, value: number): number {
  const range = RANGES[key];
  if (range === null) return value;
  const clamped = Math.min(range.max, Math.max(range.min, value));
  return roundToStep(clamped, range.step);
}

/** The range and step for a numeric row; `null` for a boolean row. */
export const RANGES: Readonly<
  Record<SettingKey, { readonly min: number; readonly max: number; readonly step: number } | null>
> = Object.freeze({
  noteSpeed: { min: NOTE_SPEED_MIN, max: NOTE_SPEED_MAX, step: NOTE_SPEED_STEP },
  offsetMs: { min: OFFSET_MIN_MS, max: OFFSET_MAX_MS, step: OFFSET_STEP_MS },
  brightness: { min: BRIGHTNESS_MIN, max: BRIGHTNESS_MAX, step: BRIGHTNESS_STEP },
  tapSounds: null,
  mascot: null,
  bgmVolume: { min: VOLUME_MIN, max: VOLUME_MAX, step: VOLUME_STEP },
  sfxVolume: { min: VOLUME_MIN, max: VOLUME_MAX, step: VOLUME_STEP },
  haptics: null,
});

/** A row's own step, for a screen that draws the stepper labels (`+0.1`, `+10`). */
export function stepFor(key: SettingKey): number | null {
  return RANGES[key]?.step ?? null;
}

/**
 * The next value of a stepper row, clamped and rounded.
 *
 * `direction` is `+1` / `-1` (the screen's two buttons), and the step comes from the row, so a
 * Stepper never knows whether it is moving by 0.1 or by 10. Returns the value unchanged at an
 * end — the caller compares identity to decide whether to notify, so a press at the clamp is
 * free.
 */
export function bumpSetting(settings: Settings, key: NumericSettingKey, direction: 1 | -1): number {
  const range = RANGES[key];
  if (range === null) {
    throw new Error(`settings: ${key} is not a numeric setting`);
  }
  return clampSetting(key, settings[key] + direction * range.step);
}

/* -------------------------------------------------------------------------- */
/* Display                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * A row's value as the screen prints it.
 *
 * The seven wireframe values are the shape of this function: `11.0` (one decimal, always — a
 * stepper row whose width changes between `11.0` and `9.5` is a row that jumps), `0` for the
 * offset's zero rather than `0.0` (the wireframe draws `0`), `-12.4` for a non-zero offset,
 * `50` / `75` / `73` for the integer rows, and `On` / `Off` for the three toggles.
 *
 * The offset's special case is the only asymmetry and it is the wireframe's: `offset_row` draws
 * `"value": "0"`. Keeping the zero bare also makes "the row is untouched" readable at a glance,
 * which is the state a player calibrating latency starts from.
 */
export function formatSetting(key: SettingKey, value: Settings[SettingKey]): string {
  switch (key) {
    case 'noteSpeed':
      return (value as number).toFixed(1);
    case 'offsetMs': {
      const ms = value as number;
      return ms === 0 ? '0' : ms.toFixed(1);
    }
    case 'brightness':
    case 'bgmVolume':
    case 'sfxVolume':
      return String(value);
    case 'tapSounds':
    case 'mascot':
    case 'haptics':
      return value === true ? 'On' : 'Off';
  }
}

/* -------------------------------------------------------------------------- */
/* First launch                                                               */
/* -------------------------------------------------------------------------- */

/**
 * The eight defaults, as a fresh object every call.
 *
 * A function rather than a frozen constant because the store owns the live copy and
 * `resetToFirstLaunch()` has to hand it something no screen can have kept a reference to. The
 * values are §3.5's and `09_settings.json`'s, and `settings.test.ts` reads the wireframe file and
 * compares seven of them row by row so a default cannot drift.
 */
export function initialSettings(): Settings {
  return {
    noteSpeed: NOTE_SPEED_DEFAULT,
    offsetMs: 0,
    brightness: BRIGHTNESS_DEFAULT,
    tapSounds: TAP_SOUNDS_DEFAULT,
    mascot: MASCOT_DEFAULT,
    bgmVolume: BGM_VOLUME_DEFAULT,
    sfxVolume: SFX_VOLUME_DEFAULT,
    haptics: HAPTICS_DEFAULT,
  };
}
