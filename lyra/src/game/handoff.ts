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
 * # The level numbers are §3.3's, and phase 4 supersedes them
 *
 * `SONG_LEVELS` is the difficulty table from `project-description.md` §3.3 — the
 * medallion's number under each difficulty, `13+` and `12+` included. It is a
 * *placeholder for a chart header*: a chart file carries `level` and `levelSuffix`
 * (`types.ts#ChartHeader`), and once phase 4 authors the fifteen missing charts the real
 * number comes from the chart that is about to be played rather than from this table. It
 * lives here, not in `select.tsx`, exactly so that swap is one lookup's replacement.
 */

import type { GameplayStamp, GameplayResult, Judgement } from './types';
import { JUDGEMENTS } from './types';
import type { JudgementCounts } from './scoring';
import type { DifficultyId, SongId } from './types';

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
 * `project-description.md` §3.3's levels, per song and tier — the medallion's number.
 *
 * `Tuning choice:` none of it. These are wireframe facts (`Wireframe fact:` in
 * `tuning.ts`'s vocabulary), copied from the table rather than derived, and the two
 * suffixed entries are why the value is a `string`: `13+` is a level *and* a suffix, the
 * same pair `ChartHeader.level`/`levelSuffix` splits into a number and an optional `+`.
 */
export const SONG_LEVELS: Record<SongId, Record<DifficultyId, string>> = {
  'neon-skyline': { easy: '3', normal: '7', hard: '11', expert: '15' },
  'bloom-theory': { easy: '2', normal: '6', hard: '10', expert: '13+' },
  overclock: { easy: '4', normal: '8', hard: '12', expert: '16' },
  'pixel-heart': { easy: '1', normal: '5', hard: '9', expert: '12+' },
};

/** The medallion text for a pair. Phase 4 replaces this with the chart's own header. */
export function levelFor(songId: SongId, difficulty: DifficultyId): string {
  return SONG_LEVELS[songId][difficulty];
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
