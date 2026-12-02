/**
 * The results card's view model, and §3.3's level numbers — phase 3, milestone 7.
 *
 * This file is **one beyond the milestone's declared file list**, on the precedent
 * `countdown.ts`, `mapping.ts` and `render/layout.ts` set: `app/results.tsx` and
 * `app/select.tsx` import React Native, so `node --test` cannot load them, and a card
 * whose accuracy string or stamp word is decided by an `if` inside a route component is a
 * card no test can pin. The formatting lives here; the routes render what this returns.
 *
 * # Why the score formatter moved here
 *
 * `Hud.tsx` and `app/game.tsx` already each had a private `formatScore` copy (identical,
 * both `Math.max(0, Math.round(score)).toLocaleString('en-US')`), and `/results` would
 * have made a third. One exported formatter is cheaper than three that agree by luck, and
 * this is the only place it can be tested. Both callers now import it.
 *
 * # `formatLevel` prints the chart's header; `SONG_LEVELS` is what it is checked against
 *
 * `SONG_LEVELS` is the difficulty table from `project-description.md` §3.3 — the
 * medallion's number under each difficulty, `13+` and `12+` included. It is **not** the
 * display source: a chart file carries `level` and `levelSuffix` (`types.ts#ChartHeader`),
 * and since phase 5 authors all sixteen charts, the number a player sees comes from the
 * chart about to be played.
 *
 * So the table's job is now the one it already had for `charts:check` (`headerFindings`
 * in `lyra/scripts/validate-charts.ts`): it is the **oracle** each chart's header is
 * validated against. A chart whose header disagreed with §3.3 would fail the gate, and
 * Song Select and Pause would print the header. Keeping the transcription here is what
 * makes that comparison possible at all in a Node test, because `chartFor` is unimportable
 * outside the app (its registry `require`s an `.m4a`).
 */

import type { GameplayStamp, GameplayResult, Judgement } from './types';
import { JUDGEMENTS } from './types';
import type { JudgementCounts } from './scoring';
import type { DifficultyId, SongId } from './types';
import type { IconName } from '@/assets/types';

/* -------------------------------------------------------------------------- */
/* Numbers                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Score with thousands separators, as every screen that shows one prints it.
 *
 * `toLocaleString` with an explicit locale rather than the default: the app's copy is
 * English, and a device set to a locale that groups differently would otherwise change a
 * HUD value's width between two runs of the same build. `en-US` groups in threes.
 */
export function formatScore(score: number): string {
  if (!Number.isFinite(score)) return '0';
  return Math.max(0, Math.round(score)).toLocaleString('en-US');
}

/**
 * Accuracy as the results card prints it: `0–1` in, a two-decimal percentage out.
 *
 * `0.425 → '42.50'`, `1 → '100.00'`, `0 → '0.00'`. Always two decimals rather than a
 * trimmed form: the wireframe's card draws a fixed column, and `42.5` beside `100.00`
 * would make the digits jump between runs. Clamped to `0–100`, and `NaN` prints as
 * `0.00` rather than as `NaN%` — a card is the last place a number should be able to
 * become a word.
 */
export function formatAccuracy(accuracy: number): string {
  if (!Number.isFinite(accuracy)) return '0.00';
  const percent = Math.min(100, Math.max(0, accuracy * 100));
  return percent.toFixed(2);
}

/**
 * The stamp word: the wireframe's `CLEAR` / `FC` / `AP` written out, plus `FAILED`.
 *
 * One map rather than a ternary chain so a sixth stamp cannot be added to
 * `GameplayStamp` without failing `typecheck` here — the point of `Record` over `switch`
 * throughout this phase.
 */
export const STAMP_WORDS: Record<GameplayStamp, string> = {
  clear: 'CLEAR',
  fullCombo: 'FULL COMBO',
  allPerfect: 'ALL PERFECT',
  failed: 'FAILED',
};

export function stampWordFor(stamp: GameplayStamp): string {
  return STAMP_WORDS[stamp];
}

/**
 * The stamp's raster: the pipeline's three badge PNGs, and `null` for the fourth stamp.
 *
 * The caller is `app/results.tsx`, which draws `ICONS[STAMP_ICONS[card.stamp]]` in
 * `clear_stamp`'s rect. Three things about this map are deliberate:
 *
 * 1. **It holds `IconName`s, and the import is `import type`.** The names have to come from
 *    `@/assets/types` rather than from `@/assets/registry`, because `registry.ts` `require()`s a
 *    PNG at module scope — under `tsx --test` that throws, and every Node test that loads this
 *    file (`handoff.test.ts`, `charts:check`'s validator) would die with it. A map of *names* is
 *    also the honest shape: the screen is what owns the lookup, and a name is checkable in Node
 *    while an asset handle is not.
 * 2. **`Record<GameplayStamp, …>` rather than a ternary**, on `STAMP_WORDS`'s device: a fifth
 *    stamp added to the contract is a `typecheck` failure here rather than a card that draws
 *    nothing where a stamp belongs.
 * 3. **`failed → null` is a decision, not a gap.** A failed run's stamp *is* the word `FAILED`,
 *    and a crossed-out `CLEAR` PNG underneath it would be two claims about one run — one of which
 *    says it cleared. The screen draws `STAMP_WORDS.failed` in that rect instead, so the rect is
 *    never empty and never lies.
 */
export const STAMP_ICONS: Record<GameplayStamp, IconName | null> = {
  clear: 'stamp-clear',
  fullCombo: 'stamp-full-combo',
  allPerfect: 'stamp-all-perfect',
  failed: null,
};

/** The judgements' display names, in `JUDGEMENTS` order. */
export const JUDGEMENT_LABELS: Record<Judgement, string> = {
  perfect: 'Perfect',
  great: 'Great',
  good: 'Good',
  bad: 'Bad',
  miss: 'Miss',
};

/**
 * The card's five count rows, **zeroes included**.
 *
 * Walked from `JUDGEMENTS` rather than from the record's keys, and never filtered: the
 * sum of these five numbers equalling `noteCount` is the invariant the whole phase is
 * built on (decision 3), and a card that hid the zeroes would hide the evidence.
 *
 * On a failed run the five rows describe the portion of the chart the player reached, because
 * `noteCount` is notes resolved and `session.ts#fail` no longer stamps notes that never flew by.
 */
export function judgementRows(
  counts: JudgementCounts,
): readonly { judgement: Judgement; label: string; count: number }[] {
  return JUDGEMENTS.map(judgement => ({
    judgement,
    label: JUDGEMENT_LABELS[judgement],
    count: counts[judgement],
  }));
}

/* -------------------------------------------------------------------------- */
/* §3.3's level table                                                         */
/* -------------------------------------------------------------------------- */

/**
 * `project-description.md` §3.3's levels, per song and tier — **the validator's oracle**.
 *
 * `Tuning choice:` none of it. These are wireframe facts (`Wireframe fact:` in
 * `tuning.ts`'s vocabulary), copied from the table rather than derived. They are what a
 * chart's `level`/`levelSuffix` header is checked against — `charts:check`'s
 * `headerFindings` asserts the equality per chart, and `handoff.test.ts` pins the table
 * itself. Song Select and Pause read the chart, not this.
 */
export const SONG_LEVELS: Record<SongId, Record<DifficultyId, string>> = {
  'neon-skyline': { easy: '3', normal: '7', hard: '11', expert: '15' },
  'bloom-theory': { easy: '2', normal: '6', hard: '10', expert: '13+' },
  overclock: { easy: '4', normal: '8', hard: '12', expert: '16' },
  'pixel-heart': { easy: '1', normal: '5', hard: '9', expert: '12+' },
};

/**
 * The medallion text for a chart header's level: `13+`, `15`.
 *
 * A `string` rather than two fields because that is what the wireframe draws in one
 * medallion — the same pair `ChartHeader.level`/`levelSuffix` splits into a number and an
 * optional `+`, recombined exactly once, here.
 *
 * No guard for a non-finite level, unlike `formatScore` and `formatAccuracy` above: those
 * two take numbers a run computes and can be `NaN`; a level is guaranteed positive by
 * `parseChart`, so a guard here could only invent a display for a state the validator has
 * already refused.
 */
export function formatLevel(level: number, levelSuffix?: string): string {
  return levelSuffix === undefined ? String(level) : `${level}${levelSuffix}`;
}

/* -------------------------------------------------------------------------- */
/* The whole card                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Everything `/results` draws, derived once from the contract.
 *
 * A view model rather than the route reading fields off `GameplayResult` inline: it is
 * the piece a test can hold, and it keeps the route a renderer. `failed` is stated
 * separately from the stamp word because the card draws it as a banner *and* as the
 * stamp — the one thing the milestone names outright ("`FAILED` when health emptied").
 */
export type ResultCard = {
  readonly title: string;
  readonly difficulty: DifficultyId;
  readonly score: string;
  readonly accuracy: string;
  readonly grade: GameplayResult['grade'];
  readonly stamp: string;
  readonly rows: readonly { judgement: Judgement; label: string; count: number }[];
  readonly maxCombo: string;
  readonly noteCount: number;
  readonly failed: boolean;
};

/** The card's view model from the session's result. */
export function resultCard(card: GameplayResult, title: string): ResultCard {
  return {
    title,
    difficulty: card.difficulty,
    score: formatScore(card.score),
    accuracy: formatAccuracy(card.accuracy),
    grade: card.grade,
    stamp: stampWordFor(card.stamp),
    rows: judgementRows(card.judgementCounts),
    maxCombo: String(card.maxCombo),
    noteCount: card.noteCount,
    failed: card.outcome === 'failed',
  };
}
