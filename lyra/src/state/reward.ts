/**
 * What one finished run is worth — phase 7, milestone 2.
 *
 * `project-description.md` §3.5 fixes the *existence* of both halves of the payout and fixes no
 * amount: a run earns coins, a mission completion awards coins, and the Rewards screen shows
 * "level, XP". `03_rewards_screen.json` prints `+125` beside `level_progress_bar` and `+ 10` under
 * `coins_earned`, and both are sketch values — the coins figure is drawn in an 11 × 4 % rect next
 * to a `Owned: 10,123` balance, so it says "coins go up", not "ten". **Every figure below is
 * therefore this phase's `Tuning choice:`**, and each one is a named export so a later tuning pass
 * is a one-file diff and `reward.test.ts` pins the table rather than discovering it.
 *
 * # Why this is not arithmetic in a screen or in the store
 *
 * Three of this phase's failure modes are the same bug wearing different clothes: coins paid
 * twice, XP double-counted, a mission payout that fires on every render. Two of them are fixed by
 * where the *award* happens (the store's one handoff call, decision 2); this file fixes the third by
 * making the *numbers* a pure function of a `GameplayResult`, so a screen renders a `RunReward` and
 * never multiplies an accuracy by anything.
 *
 * The mission reducer is deliberately **not** called here, and this module does not import it: the
 * store is the one place that reads completion before and after a run and pays for it (decision 4),
 * and it has to be the only place, or a double award becomes writable in two files. What this
 * module contributes to that flow is `missionEventFor` — the three counters one run moves — which
 * is data, not a payment.
 *
 * # Everything is total over a `GameplayResult`
 *
 * A card is a contract one module (`session.ts`) produces and every screen reads, so nothing here
 * throws or returns `null`. The two inputs that can arrive damaged are guarded rather than trusted:
 * a non-finite `accuracy` reads as 0 and a non-finite `xp`/`level` is treated as 0, both following
 * `handoff.ts#formatAccuracy`'s precedent for the same reason — a card is the last place a number
 * should be able to become `NaN` on a screen.
 *
 * Gates are written as `outcome === 'cleared'` rather than as `grade !== 'F'`: a card whose fields
 * disagree with each other must not pay, and `grade` is the field a naive implementation would
 * trust. `quit` is in `GameplayOutcome` but `session.endSession` produces no card for it, so the
 * gate pays 0 for one without a special case.
 *
 * # Why `xpBarStages` is here and not in the screen
 *
 * `profile.ts#levelProgress` clamps to 1, so one `withTiming` from `xpBefore/span` to `xpAfter/span`
 * freezes the bar at full when a run crossed a level, and shows a bar that *shrank* when the carry
 * is small. The stages are the fix, they are arithmetic, and a screenshot cannot tell a correct bar
 * from a wrong one — a test can. The screen only plays what this returns.
 */

import type { GameplayResult, GameplayStamp } from '@/game/types';

import type { MissionId, MissionProgressEvent } from './missions';
import { LEVEL_XP_SPAN } from './profile';

/* -------------------------------------------------------------------------- */
/* The award table                                                            */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` every figure a run is worth, in one block.
 *
 * The shape is chosen and the numbers are a first pass: `XP_BASE` + `XP_ACCURACY_SPAN` makes a
 * flawless run 140 XP before the stamp, so a level (1,000) is about five flawless runs or eight
 * ordinary ones — slow enough that the bar is worth watching, fast enough that a tester sees a
 * level-up in a session. `XP_STAMP_BONUS` is on top of accuracy because an all-perfect run already
 * has accuracy 1 and would otherwise be worth nothing extra for its the harder achievement.
 */
export const XP_BASE = 20;
export const XP_ACCURACY_SPAN = 120;

/**
 * `Tuning choice:` the stamp bonus, as a `Record<GameplayStamp, number>` so a fifth stamp is a
 * `typecheck` failure — the idiom `handoff.ts#STAMP_WORDS` uses for the same set.
 *
 * `failed` is 0 rather than absent: a failed card pays nothing at all (see `xpFor`), and stating
 * the zero keeps this total.
 */
export const XP_STAMP_BONUS: Record<GameplayStamp, number> = {
  clear: 0,
  fullCombo: 40,
  allPerfect: 80,
  failed: 0,
};

/**
 * `Tuning choice:` coins per grade. Monotone by construction here and pinned by the test rather
 * than by this comment, because the property that matters ("a better run never pays less") is what
 * a tuning pass could break while every number still looks reasonable.
 *
 * `F` is 0: it is the failure grade, and a failed run pays nothing. Since the grading rework `F`
 * also means *only* that — `GRADE_THRESHOLDS_TENTHS`' floor is `D ≥ 0`, so a cleared run is never
 * graded `F` and this entry is unreachable for a card `session.result()` can produce. It stays in
 * the record because the map is total over `GameplayResult['grade']`, which still has the letter.
 */
export const COINS_BY_GRADE: Record<GameplayResult['grade'], number> = {
  SS: 60,
  S: 50,
  A: 40,
  B: 30,
  C: 20,
  D: 10,
  F: 0,
};

/** `Tuning choice:` a full combo's coin bonus, small against a grade's 10–60. */
export const COINS_FULL_COMBO_BONUS = 5;

/**
 * Which stamps carry the full-combo bonus.
 *
 * `allPerfect` counts: it implies a full combo by `scoring.ts#stampFor`'s precedence, and a run that
 * hit every note perfectly being worth *less* than one that merely hit them all is the kind of
 * detail a player notices. `Record`, so a fifth stamp fails `typecheck`.
 */
const COUNTS_AS_FULL_COMBO: Record<GameplayStamp, boolean> = {
  clear: false,
  fullCombo: true,
  allPerfect: true,
  failed: false,
};

/* -------------------------------------------------------------------------- */
/* Coins and XP                                                               */
/* -------------------------------------------------------------------------- */

/**
 * What a run pays in coins: its grade's value, plus the full-combo bonus.
 *
 * `0` unless the run was **cleared** — gated on `outcome`, not on `grade`, so a card whose grade
 * field disagrees with its outcome cannot be paid.
 *
 * A cleared run graded `F` used to be described here as a legal card: finished, but below the old
 * `D ≥ 70` floor, so there was no grade to pay for. **No session produces that card any more** — the
 * floor is `D ≥ 0`, so a cleared run grades at least `D` (`tuning.ts#GRADE_THRESHOLDS_TENTHS`). The
 * total form is kept rather than narrowed: this function is total over `GameplayResult` by
 * contract, and `reward.test.ts` still builds the pair by hand to prove it pays 0 rather than
 * trusting the type.
 */
export function coinsFor(card: GameplayResult): number {
  if (card.outcome !== 'cleared') return 0;

  const base = COINS_BY_GRADE[card.grade];
  const bonus = COUNTS_AS_FULL_COMBO[card.stamp] === true ? COINS_FULL_COMBO_BONUS : 0;
  return (Number.isFinite(base) ? Math.max(0, base) : 0) + bonus;
}

/**
 * What a run earns in XP: a base, an accuracy share and a stamp bonus, **rounded exactly once**.
 *
 * `20 + 120 × accuracy` is a float in general (`0.33` is not representable), and a fractional XP
 * value would make the stored profile disagree with both `xpBarStages` and `formatXpGain` — the bar
 * would animate to `0.45300000000000007` and the label would print `+125` from `124.5`. So the sum
 * is rounded once, at the end, and the result is always an integer.
 *
 * `0` unless the run was cleared, on the same gate as `coinsFor` and for the same reason. Accuracy
 * is clamped into `0–1` (a card cannot be worth more than a flawless run) and a non-finite one
 * counts as 0.
 */
export function xpFor(card: GameplayResult): number {
  if (card.outcome !== 'cleared') return 0;

  const accuracy = clampedFraction(card.accuracy);
  const bonus = XP_STAMP_BONUS[card.stamp];
  const stampBonus = Number.isFinite(bonus) ? Math.max(0, bonus) : 0;
  return Math.round(XP_BASE + XP_ACCURACY_SPAN * accuracy + stampBonus);
}

/* -------------------------------------------------------------------------- */
/* The missions' half                                                         */
/* -------------------------------------------------------------------------- */

/**
 * The three mission counters one run moves, as `missions.ts`'s `MissionProgressEvent`.
 *
 * `notesHit` is `noteCount − miss`, which is what `missions.ts`'s header defines notes *hit* to be
 * (every judgement except a miss) given the contract's invariant that the five counts sum to
 * `noteCount` — the same number as summing the four non-miss counts when the invariant holds, and a
 * truthful one when it does not.
 *
 * `coinsEarned` is the **run's** coins only. Mission income must never feed the `earn-coins`
 * mission (decision 4): a 100-coin payout counted toward a 500-coin target would chase its own
 * tail. `coinsFor` is called rather than recomputed so the mission and the balance cannot disagree.
 */
export function missionEventFor(card: GameplayResult): MissionProgressEvent {
  const noteCount = wholeNumber(card.noteCount);
  const misses = wholeNumber(card.judgementCounts.miss);
  return {
    cleared: card.outcome === 'cleared',
    notesHit: Math.max(0, noteCount - misses),
    coinsEarned: coinsFor(card),
  };
}

/* -------------------------------------------------------------------------- */
/* Levels                                                                     */
/* -------------------------------------------------------------------------- */

/** A profile's level and XP after a gain. */
export type XpAfter = {
  readonly levelAfter: number;
  readonly xpAfter: number;
};

/**
 * Apply earned XP to a profile's level and XP, rolling over as many whole `LEVEL_XP_SPAN`s as the
 * gain crosses and carrying the remainder.
 *
 * The inputs are sanitised rather than trusted, because this is the one place a stored profile and
 * a fresh card meet: a non-finite `level` or `xp` reads as 0, a `gain` that is not a positive finite
 * number is 0 (an award is never a subtraction), and an `xp` that already sits at or past the span
 * is normalised into levels — a profile from an older build, or one this function is called on
 * twice, must not leave the bar over full. `xpAfter` is therefore always strictly inside
 * `[0, LEVEL_XP_SPAN)` and the level only ever grows.
 */
export function applyXp(level: number, xp: number, gained: number): XpAfter {
  const wholeXp = wholeNumber(xp);
  const total = wholeXp + wholeNumber(gained);

  // Integer arithmetic, and O(1) rather than a loop: a gain of 10,000,000 is not a reason to spin.
  const levels = Math.floor(total / LEVEL_XP_SPAN);
  const xpAfter = total - levels * LEVEL_XP_SPAN;
  return { levelAfter: wholeNumber(level) + levels, xpAfter };
}

/* -------------------------------------------------------------------------- */
/* The whole reward                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Everything one finished run is worth — `project-description.md` §3.5's profile fields, as one
 * object.
 *
 * The mission half (`coinsFromMissions`, `missionsCompleted`) is the caller's: only the store pays
 * mission completions, because only the store reads `complete` before and after the run (decision
 * 4). Here it is stated as empty rather than left as a second constructor, so every `RunReward` in
 * the app is shaped by this type and a screen reads one object.
 */
export type RunReward = {
  readonly coinsFromRun: number;
  readonly coinsFromMissions: number;
  readonly xpGained: number;
  readonly levelBefore: number;
  readonly xpBefore: number;
  readonly levelAfter: number;
  readonly xpAfter: number;
  readonly missionsCompleted: readonly MissionId[];
};

/**
 * The run's own half of a `RunReward`, from the card and the profile it was played on.
 *
 * `levelBefore`/`xpBefore` are the **normalised** pair `applyXp` starts from, not the raw arguments:
 * a profile whose `xp` already sits past the span would otherwise describe a bar at `1.4` and a
 * stage that shrinks. Normalising first means `xpBarStages(runRewardFor(...))` always agrees with
 * `profile.ts#levelProgress`.
 */
export function runRewardFor(card: GameplayResult, level: number, xp: number): RunReward {
  const xpGained = xpFor(card);
  const start = applyXp(level, xp, 0);
  const end = applyXp(start.levelAfter, start.xpAfter, xpGained);
  return {
    coinsFromRun: coinsFor(card),
    coinsFromMissions: 0,
    xpGained,
    levelBefore: start.levelAfter,
    xpBefore: start.xpAfter,
    levelAfter: end.levelAfter,
    xpAfter: end.xpAfter,
    missionsCompleted: [],
  };
}

/* -------------------------------------------------------------------------- */
/* The bar and its label                                                      */
/* -------------------------------------------------------------------------- */

/**
 * The five numbers a bar animation depends on — `RunReward` satisfies this exactly.
 *
 * Structural rather than `RunReward` itself so a test can hand-build a delta without constructing a
 * card, and so a future caller (a level-up celebration, a reset animation) can drive the same
 * stages from numbers that did not come from one run.
 */
export type XpBarDelta = Pick<
  RunReward,
  'levelBefore' | 'xpBefore' | 'xpGained' | 'levelAfter' | 'xpAfter'
>;

/** One leg of the bar's animation: `from` and `to` are `0–1` fills at one level. */
export type XpBarStage = {
  readonly from: number;
  readonly to: number;
  readonly level: number;
};

/**
 * The stages the bar plays, decision 5's four cases:
 *
 * - no level crossed → one stage, `xpBefore/span → xpAfter/span`, at `levelBefore`;
 * - each level crossed → a stage from where the bar was (or `0`, on the later ones) to `1`, at the
 *   level being left;
 * - then a stage from `0` to the carry at the level entered — **omitted** when the carry is 0, so a
 *   run that lands exactly on a boundary ends on a full bar rather than blinking to empty;
 * - every `from`/`to` is clamped into `[0, 1]`, the same clamp `profile.ts#levelProgress` makes, so
 *   a hand-built delta with an impossible `xp` cannot overflow a rect.
 */
export function xpBarStages(delta: XpBarDelta): readonly XpBarStage[] {
  const levelBefore = wholeNumber(delta.levelBefore);
  const levelAfter = wholeNumber(delta.levelAfter);
  const from = fraction(delta.xpBefore);
  const to = fraction(delta.xpAfter);
  const crossed = Math.max(0, levelAfter - levelBefore);

  if (crossed === 0) return [{ from, to, level: levelBefore }];

  const stages: XpBarStage[] = [];
  for (let index = 0; index < crossed; index += 1) {
    stages.push({ from: index === 0 ? from : 0, to: 1, level: levelBefore + index });
  }
  if (to > 0) stages.push({ from: 0, to, level: levelAfter });
  return stages;
}

/**
 * The `+125`-shaped label beside the bar.
 *
 * Whole, never `+125.0` and never `+0.00`: the wireframe prints `+125`, and a gain is always an
 * integer by construction (`xpFor` rounds once). `+0` for a failed run, which is the case this
 * function exists to get right — a card that paid nothing should say nothing rather than `+NaN`, and
 * a gain that is not a positive finite number reads as 0.
 */
export function formatXpGain(delta: Pick<RunReward, 'xpGained'>): string {
  return `+${wholeNumber(delta.xpGained)}`;
}

/* -------------------------------------------------------------------------- */
/* Guards                                                                     */
/* -------------------------------------------------------------------------- */

/** A number as a whole number `≥ 0`. A non-finite input counts as zero. */
function wholeNumber(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/** A `0–1` fraction. A non-finite input counts as zero, and both edges clamp. */
function clampedFraction(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** An XP value as a `0–1` fraction of a level. */
function fraction(xp: number): number {
  return clampedFraction(wholeNumber(xp) / LEVEL_XP_SPAN);
}
