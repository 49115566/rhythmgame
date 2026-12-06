/**
 * Score, accuracy, grade and stamp — phase 3, milestone 4.
 *
 * Four things a finished run reports, all pure functions of the judgement counts and
 * the combo history. Nothing here knows what a note is: the session reducer decides
 * *when* a note is judged and passes the count record in.
 *
 * # The two float traps this module exists to avoid
 *
 * Both were measured in this worktree before the module was written, and both are the
 * kind of thing that passes today and fails on a phase-6 results card:
 *
 * 1. **`7000 * 1.1 === 7700.000000000001`.** So the combo ladder and the break bonus
 *    are integer tenths in `tuning.ts` and every multiply here is integer arithmetic
 *    until a single `Math.round` at the end. `noteScore` always returns an integer.
 * 2. **`(199 / 200) * 100 >= 99.5` is true, but equivalents are not.** `99.5 %`
 *    computed as a float can land at `99.49999999999999`, and a grade boundary is
 *    exactly where that shows. So `gradeFor` never computes a percentage: it
 *    cross-multiplies integers (`100 × weighted ≥ thresholdTenths × noteCount`), which
 *    is exact for every count record and makes `≥` genuinely inclusive.
 *
 * `accuracyFor` does return a float, because `GameplayResult.accuracy` is a `0–1`
 * number for display and there is no exact representable value for most fractions.
 * It is the same weighted sum, so the grade and the printed percentage cannot disagree
 * by more than the print's own rounding.
 *
 * # One judgement per note
 *
 * `types.ts` states the invariant this module's inputs must satisfy: the five counts
 * sum to `noteCount` (phase-3 plan decision 3). `gradeFor` and `stampFor` do not
 * enforce it — the session does, and `session.result()` throws rather than returning a
 * card that does not add up — but they do treat a zero-note record as "no grade"
 * (`F`, `clear`), because that is the only answer that is not a lie.
 */

import {
  ACCURACY_WEIGHT_TENTHS,
  BASE_POINTS,
  BREAK_MULTIPLIER_TENTHS,
  COMBO_LADDER,
  GRADE_THRESHOLDS_TENTHS,
} from './tuning';
import { JUDGEMENTS, type GameplayStamp, type Judgement } from './types';

/** The per-judgement tally a run carries, and the Results card draws. */
export type JudgementCounts = Record<Judgement, number>;

/** The letters the Results card can show. `F` is failure or "below D". */
export type Grade = (typeof GRADE_THRESHOLDS_TENTHS)[number]['grade'] | 'F';

/** A zeroed tally. Built by walking `JUDGEMENTS`, so a sixth tier cannot be forgotten. */
export function emptyJudgementCounts(): JudgementCounts {
  const counts = {} as JudgementCounts;
  for (const judgement of JUDGEMENTS) counts[judgement] = 0;
  return counts;
}

/** How many notes have been judged. */
export function judgementCountTotal(counts: JudgementCounts): number {
  return JUDGEMENTS.reduce((total, judgement) => total + counts[judgement], 0);
}

/** A tally with one more judgement of `judgement`. Never mutates its input. */
export function withJudgement(counts: JudgementCounts, judgement: Judgement): JudgementCounts {
  return { ...counts, [judgement]: counts[judgement] + 1 };
}

/**
 * The combo multiplier at a given combo, in integer tenths.
 *
 * `combo` is the count of notes hit *before* this one, so the eleventh note of a chain
 * is the first to score at 1.1. The ladder is a lookup, not an accumulator: a
 * multiplier that grew per note would make the score depend on the order notes were
 * judged in, and a hold's judgement lands at its tail rather than its head.
 */
export function comboMultiplierTenths(combo: number): number {
  let tenths = COMBO_LADDER[0].tenths;
  for (const step of COMBO_LADDER) {
    if (combo >= step.minCombo) tenths = step.tenths;
    else break;
  }
  return tenths;
}

/**
 * What one note scores: `base × combo multiplier × break multiplier`, as an integer.
 *
 * A `miss` scores zero by construction (`BASE_POINTS.miss`), whatever the multipliers.
 * A `bad` still scores — it breaks combo and costs health, which is the rule; scoring
 * nothing as well would make the tier redundant with `miss` for the score.
 */
export function noteScore(judgement: Judgement, comboBefore: number, isBreak: boolean): number {
  const base = BASE_POINTS[judgement];
  const combo = comboMultiplierTenths(comboBefore);
  const breakBonus = isBreak ? BREAK_MULTIPLIER_TENTHS : 10;
  return Math.round((base * combo * breakBonus) / 100);
}

/**
 * Accuracy as a `0–1` fraction, weighted by `ACCURACY_WEIGHT_TENTHS`.
 *
 * A `perfect` is worth 1.0, a `great` 0.7, a `good` 0.4, a `bad` 0.1 and a `miss` 0.
 * The card prints this as a percentage; `gradeFor` uses the same sum without the
 * division, so the two cannot drift.
 */
export function accuracyFor(counts: JudgementCounts): number {
  const total = judgementCountTotal(counts);
  if (total === 0) return 0;
  return weightedAccuracyTenths(counts) / (10 * total);
}

/** The weighted numerator: ten per Perfect, seven per Great, and so on. Integer. */
function weightedAccuracyTenths(counts: JudgementCounts): number {
  return JUDGEMENTS.reduce(
    (total, judgement) => total + ACCURACY_WEIGHT_TENTHS[judgement] * counts[judgement],
    0,
  );
}

/**
 * The grade the counts earn — `F` when the run failed, and **only** then.
 *
 * `F` used to be reachable two ways: a failed run, and a cleared run whose accuracy fell
 * below `D`'s threshold. The second is gone — `D` now sits at 0, so every record with at
 * least one judged note grades at least `D` and the letter carries exactly one meaning.
 * **A run that finished the song cannot be graded `F`**, whatever it scored; the
 * `clear`/`fullCombo`/`allPerfect` stamp and the accuracy figure are what describe how
 * well it went.
 *
 * `failed` still short-circuits: a run that died at 98 % accuracy is a failed run, and
 * phase 3's acceptance table says it routes with `FAILED`.
 *
 * The one record that answers `F` without failing is the **zero-note** one, on the honest
 * grounds that a record of no notes is not a run at all (the header's rule). No shipped
 * chart can reach it — they hold 76–207 notes — and `scoring.test.ts` pins it as the sole
 * non-failure path to `F`.
 *
 * The comparison is integer cross-multiplication — see the header. `≥` is inclusive at
 * every boundary by construction.
 */
export function gradeFor(counts: JudgementCounts, failed: boolean): Grade {
  if (failed) return 'F';
  const total = judgementCountTotal(counts);
  if (total === 0) return 'F';

  const weighted = weightedAccuracyTenths(counts);
  for (const threshold of GRADE_THRESHOLDS_TENTHS) {
    // accuracy% × 10 ≥ minTenths  ⇔  100 × weighted ≥ minTenths × total, in integers.
    if (100 * weighted >= threshold.minTenths * total) return threshold.grade;
  }
  return 'F';
}

/**
 * The stamp word: `failed` → `allPerfect` → `fullCombo` → `clear`.
 *
 * Precedence, not a sum: a run with every note Perfect is also a full combo, and the
 * card shows the stronger claim (the wireframe's `AP` / `FC` / `CLEAR`). A failure
 * beats all three — the stamp exists to say how the run ended, and a failed run that
 * happened to combo well until it died is still a failure.
 */
export function stampFor(counts: JudgementCounts, failed: boolean): GameplayStamp {
  if (failed) return 'failed';
  const total = judgementCountTotal(counts);
  // A zero-note record is not a run; `clear` is the only stamp that claims nothing.
  if (total === 0) return 'clear';
  if (counts.perfect === total) return 'allPerfect';
  if (counts.miss === 0 && counts.bad === 0) return 'fullCombo';
  return 'clear';
}
