/**
 * The health bar's arithmetic — phase 3, milestone 4.
 *
 * Small on purpose: the rule the plan states (`project-description.md` §"Supporting
 * systems": "drops on Miss/Bad, rises on hits; depletion ends the song") is a clamp
 * and a table, and both live in `tuning.ts`. This module exists so that the clamp has
 * one implementation and the session reducer never adds a delta by hand.
 *
 * # Why the deltas are exact
 *
 * `tuning.ts` uses only binary-exact fractions (`0.5`, `1`, `1.5`, `-4`, `-8`), so
 * `100 + 1.5` and `4 - 8` are exact and the floor really is exactly 0. That is what
 * lets the tests say "thirteen misses from full reach exactly zero" and mean it: with
 * a delta like `0.1`, thirteen subtractions would land at `0.7000000000000028` and a
 * "depleted at exactly 0" assertion would be about float noise instead of the rule.
 *
 * `depleted` is reported by the same call that applies the delta rather than being
 * asked for separately, because the only moment depletion matters is the moment it
 * becomes true — the session's failure transition — and two calls would let a caller
 * apply a delta and forget to check.
 */

import { HEALTH_DELTA, HEALTH_MAX, HEALTH_MIN, clamp } from './tuning';
import type { Judgement } from './types';

/** The bar a run starts at: full. */
export function initialHealth(): number {
  return HEALTH_MAX;
}

/** The result of applying one judgement to the bar. */
export type HealthApplication = {
  /** The clamped bar, `0–100`. Never negative even when the delta would be. */
  health: number;
  /** The clamped delta actually applied — `0` when already at a bound. */
  applied: number;
  /** `true` when the bar has just reached its floor. The session's failure trigger. */
  depleted: boolean;
};

/**
 * Apply a judgement's delta to `health`, with the floor and the cap.
 *
 * The cap matters as much as the floor and is easier to forget: a flawless section
 * adds `1.5` per note, so without the cap the bar would read 130 after twenty notes
 * and the wireframe's bar would overflow its track.
 */
export function applyHealth(health: number, judgement: Judgement): HealthApplication {
  const next = clamp(health + HEALTH_DELTA[judgement], HEALTH_MIN, HEALTH_MAX);
  return { health: next, applied: next - health, depleted: next <= HEALTH_MIN };
}

/** Whether a bar value is at (or below) the floor — the session's "is this run over" test. */
export function isDepleted(health: number): boolean {
  return health <= HEALTH_MIN;
}

/** The bar's fill, `0–1`, for a renderer that wants a fraction rather than a percentage. */
export function healthFraction(health: number): number {
  return clamp(health, HEALTH_MIN, HEALTH_MAX) / HEALTH_MAX;
}
