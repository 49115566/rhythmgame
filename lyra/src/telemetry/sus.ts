/**
 * The System Usability Scale — phase 8, milestone 6.
 *
 * Ten statements, five points each, the standard alternating scoring, and nothing else. This module
 * is the **instrument**: the items, the closed point range, the completeness gate, the arithmetic
 * and the one written number. It is deliberately tiny and takes **no value import at all** — one
 * `import type`, erased before anything loads — for the same reason `record.ts` is Node-loadable:
 * `sus.test.ts` loading it *is* the proof that no clock, no device and no React reached the formula.
 * `answeredAtMs` is wall-clock and belongs to the screen that has a clock; `SUS_ITEMS`' text does not
 * need a resource; and the two numbers `scoreSus` returns are the whole of the computation.
 *
 * # The one import is `import type`, and it is `SUS_POINTS`' tie to the record
 *
 * Phase 9's milestone 1 found this module in a genuine contradiction: `telemetryScreens.test.ts`
 * requires every non-test `.ts` in this directory to parse to **at least one** import specifier (the
 * non-vacuity guard on its device scan), while this file had none. Deleting the guard would have
 * weakened a scan that protects five other modules, and adding an unused type would have been the
 * fabricated import that requirement exists to forbid. What the module actually owes `record.ts` is a
 * *tie*: `record.ts` declares `SusResponse.answers` as `readonly number[]` and says the closed point
 * range is this milestone's to declare, so {@link SUS_POINTS} is written
 * `as const satisfies SusResponse['answers']` — the compiler now checks that the closed tuple is
 * exactly what the record stores, and the import is used by live code rather than counted by a scan.
 * A type-only import is erased, so nothing is loaded and the purity proof stands; `sus.test.ts`'s
 * scan was sharpened from "not one `import` line" to "not one *value* import, and the one type
 * import names `./record`", which is the claim it was always trying to make.
 *
 * # The wording is Brooke's, verbatim — including "the system"
 *
 * The SUS is only comparable to the published norms if it is administered unmodified, and the norms
 * (Brooke 1996; Bangor, Kortum & Miller 2008's adjective scale) are keyed to *these ten sentences*.
 * "System" is therefore not swapped for "Lyra", and the screen's header says so out loud: a
 * researcher reading a 72.5 needs to know it came from the standard questionnaire, and a tester
 * reading "the system" needs to know it means this app. That is open question 2 of the phase plan,
 * resolved here in the direction that plan recommended — it is a research decision, and the
 * conservative side of it is the reproducible one.
 *
 * # Polarity is declared per item, not derived from the index
 *
 * The standard instrument alternates: items 1, 3, 5, 7 and 9 are positively worded, 2, 4, 6, 8 and 10
 * negatively. The arithmetic could read `index % 2`, and that is exactly what it must not do: a
 * derived rule makes `SUS_ITEMS`' order unobservable — reorder two statements and the table still
 * "works", silently reversing the score of both. So every item carries its own `polarity`, the
 * scoring switches on that name, and `sus.test.ts` asserts the alternation **against the table**, so
 * a mis-ordered table fails a test rather than a session.
 *
 * # The two worked examples the phase plan states are wrong, and the ones that are right
 *
 * Decision 6 of the phase plan says "all-1s and all-5s are the two extremes" and that "the worked
 * example of a straight-3s answer set scoring 50 is included because it is the one value that
 * catches a reversal applied backwards". Neither claim survives arithmetic or a moment's thought:
 *
 * - **all-1s is 50, not an extreme.** Five odd items at 1 contribute 0, five even items at 1
 *   contribute `5 − 1 = 4` each, so the raw sum is 20 and the score is 50. all-5s is also 50 (odd
 *   items 20, even items 0). A constant answer set scores 50 by construction, which is a property
 *   worth pinning — but it is not a boundary.
 * - **a constant set cannot catch a backwards reversal.** Every constant set is invariant under
 *   swapping which parity gets `score − 1` and which gets `5 − score`: the two rules merely exchange
 *   which half contributes. So straight-3s (raw 20, score 50) pins nothing about parity at all.
 *
 * The real extremes are **odd 5 / even 1 → raw 40 → 100** and **odd 1 / even 5 → raw 0 → 0**, and the
 * only assertion that catches a reversed parity rule is a per-item sweep: from an all-3s baseline
 * (raw 20), moving item *k* to 5 must give **22 when k is odd and 18 when k is even**. `sus.test.ts`
 * asserts all four of those numbers for all ten items. The approved plan is not edited; the
 * correction lives in this comment and in that test's header, which is where the next reader looks.
 *
 * # `scoreSus` returns `null`, never a partial number
 *
 * An incomplete answer set has no SUS score: the formula sums ten terms and a set of nine is not "a
 * bit less", it is a different instrument. So the gate and the arithmetic are one question asked
 * twice — `scoreSus` calls `isComplete` rather than re-checking — and `sus.test.ts` asserts the two
 * agree on every fixture, which is what stops them drifting into "the button is enabled but the
 * score is `null`".
 *
 * # Why `SusPoint` lives here and not in `record.ts`
 *
 * `record.ts` declares `SusResponse.answers` as `readonly number[]` and says in as many words that
 * "the closed point range is milestone 6's to declare … so that milestone narrows without a
 * migration". This module is that declaration: `readonly SusPoint[]` is assignable to
 * `readonly number[]`, so a stored response written before this type existed still parses, and a
 * response written from here carries the narrowing for free. Nothing in `record.ts` changes.
 */

import type { SusResponse } from './record';

/**
 * The five points, as a tuple so `SusPoint` is derived rather than restated.
 *
 * The `satisfies` is the tie to the record, and the reason this file has an import: `record.ts`
 * stores `SusResponse.answers` as `readonly number[]` and left the closed range to this module (its
 * own comment says so). It catches the two drifts that matter — the record's field changing to a type
 * a point cannot be stored in (`readonly string[]`, `readonly (1|2|3)[]`), and this tuple acquiring a
 * point the record's declared range would refuse — so the narrowing the record deferred is now
 * compiler-checked rather than promised in a comment.
 */
export const SUS_POINTS = [1, 2, 3, 4, 5] as const satisfies SusResponse['answers'];

/** The lowest point: "Strongly disagree" on the screen. */
export const SUS_MIN = 1;

/** The highest point: "Strongly agree" on the screen. */
export const SUS_MAX = 5;

/** One answer to one item. Closed, so a 0 or a 6.5 cannot be constructed as a `SusPoint`. */
export type SusPoint = (typeof SUS_POINTS)[number];

/** Ten answers, one per item, in item order. */
export type SusAnswers = readonly SusPoint[];

/**
 * The five points' words, for the screen that draws them.
 *
 * `Record<SusPoint, string>` is `SEQ_ANCHORS`' shape and its reason, one instrument over: a point
 * cannot be drawn without a word, so the compile fails rather than a column rendering blank. The
 * screen draws these over the answer columns instead of repeating five strings in `app/sus.tsx`,
 * which is what keeps the point *range* and the point *words* from drifting apart — a `SUS_POINTS`
 * that grew a sixth entry would be a typecheck failure here on the same day.
 *
 * The wording is the conventional five-point Likert administration of the instrument. The middle
 * point's published label is "Neither agree nor disagree", shortened to `'Neither'` because a
 * `PillButton` column is ~57 dp wide on the phone this phase targets and two lines of that label
 * do not fit; the *record* stores the point, so nothing a researcher reads depends on this
 * truncation, and the screen's own header states the direction.
 */
export const SUS_ANCHORS = {
  1: 'Strongly disagree',
  2: 'Disagree',
  3: 'Neither',
  4: 'Agree',
  5: 'Strongly agree',
} as const satisfies Record<SusPoint, string>;

/**
 * What the scoring functions accept: anything array-shaped, or nothing.
 *
 * Widened past `SusAnswers` on purpose. These are the **runtime** gates — a screen holds
 * `readonly (SusPoint | null)[]` while the questionnaire is half-filled, and a test has to be able to
 * ask what `0`, `6`, `2.5`, `-1` or `'four'` does without a cast. Validity is a runtime question
 * here, and `isComplete` is the one place it is answered.
 */
export type SusAnswerInput = readonly unknown[] | null | undefined;

/** A statement's direction: scoring subtracts from the low end or reverses from the high end. */
export type SusPolarity = 'positive' | 'negative';

/** One statement of the instrument. */
export type SusItem = {
  /** Stable id, `sus-1` … `sus-10`, in the numbering a researcher reads. */
  readonly id: string;
  /** The statement, verbatim as Brooke published it. */
  readonly text: string;
  /** `positive` scores `point − 1`; `negative` scores `5 − point`. Declared per item — see header. */
  readonly polarity: SusPolarity;
};

/**
 * The instrument, in the order it is administered.
 *
 * Ten entries, alternating `positive`/`negative` from a positive first item, which is the standard
 * and the order every published norm assumes. The text is Brooke's, unedited (see the header on
 * "the system").
 */
export const SUS_ITEMS: readonly SusItem[] = [
  {
    id: 'sus-1',
    text: 'I think that I would like to use this system frequently.',
    polarity: 'positive',
  },
  {
    id: 'sus-2',
    text: 'I found the system unnecessarily complex.',
    polarity: 'negative',
  },
  {
    id: 'sus-3',
    text: 'I thought the system was easy to use.',
    polarity: 'positive',
  },
  {
    id: 'sus-4',
    text: 'I think that I would need the support of a technical person to be able to use this system.',
    polarity: 'negative',
  },
  {
    id: 'sus-5',
    text: 'I found the various functions in this system were well integrated.',
    polarity: 'positive',
  },
  {
    id: 'sus-6',
    text: 'I thought there was too much inconsistency in this system.',
    polarity: 'negative',
  },
  {
    id: 'sus-7',
    text: 'I would imagine that most people would learn to use this system very quickly.',
    polarity: 'positive',
  },
  {
    id: 'sus-8',
    text: 'I found the system very cumbersome to use.',
    polarity: 'negative',
  },
  {
    id: 'sus-9',
    text: 'I felt very confident using the system.',
    polarity: 'positive',
  },
  {
    id: 'sus-10',
    text: 'I needed to learn a lot of things before I could get going with this system.',
    polarity: 'negative',
  },
] as const;

/**
 * The largest raw sum: every item contributing its maximum, `10 × (5 − 1)`.
 *
 * Derived from the table rather than typed as 40, so a seventh point or an eleventh item would move
 * the number instead of contradicting it.
 */
export const SUS_RAW_MAX = SUS_ITEMS.length * (SUS_MAX - SUS_MIN);

/**
 * The 0–40 raw sum's multiplier, and the only place 2.5 appears.
 *
 * `raw × 2.5` maps 0–40 onto 0–100 so a reader can place a score against the published norms, which
 * are quoted on the 0–100 scale. Every intermediate value is a multiple of 0.25, which is exact in
 * binary floating point, so `score === raw * 2.5` is an equality and not an approximation — the test
 * asserts that, and a screen must call `scoreSus` rather than re-derive `raw * 2.5` itself.
 */
export const SUS_SCORE_FACTOR = 2.5;

/** The highest score, 100. Derived, like `SUS_RAW_MAX`. */
export const SUS_SCORE_MAX = SUS_RAW_MAX * SUS_SCORE_FACTOR;

/**
 * The scale's direction in one line, for a screen that draws five unlabelled columns.
 *
 * Derived from {@link SUS_ANCHORS} rather than typed, so the sentence a tester reads and the words
 * the table holds cannot drift apart: reword the top point and the hint follows. This is
 * `SEQ_SCALE_HINT`'s shape, one instrument over.
 */
export const SUS_SCALE_HINT = `${SUS_MIN} = ${SUS_ANCHORS[SUS_MIN]} · ${SUS_MAX} = ${SUS_ANCHORS[SUS_MAX]}`;

/** What the instrument produces: the 0–40 sum and the 0–100 score. */
export type SusScore = {
  /** The sum of the ten scored items, 0–40, always an integer. */
  readonly raw: number;
  /** `raw × 2.5`, 0–100. */
  readonly score: number;
};

/**
 * Is this a complete, in-range answer set?
 *
 * A **type predicate over a nullable array**, so one call does two jobs: it gates the Submit button
 * and it narrows the screen's half-filled state (`readonly (SusPoint | null)[]`) into something
 * `scoreSus` accepts. Two separate checks — one for the button, one for the arithmetic — is how a
 * screen ends up enabled with a `null` score.
 *
 * Every point must be an integer in `SUS_MIN`–`SUS_MAX`, and there must be exactly one per item.
 * `2.5`, `0`, `6`, `-1`, `NaN` and `'4'` are all refused: the instrument has five discrete points and
 * a value between them is not a sixth.
 */
export function isComplete(answers: SusAnswerInput): answers is SusAnswers {
  if (!Array.isArray(answers)) return false;
  if (answers.length !== SUS_ITEMS.length) return false;
  return answers.every(
    point =>
      typeof point === 'number' && Number.isInteger(point) && point >= SUS_MIN && point <= SUS_MAX,
  );
}

/**
 * Score a complete answer set, or `null` for an incomplete one.
 *
 * Odd (positive) items score `point − 1`; even (negative) items score `5 − point`; the ten values sum
 * to 0–40 and the score is that times 2.5. The polarity comes from the item, never from the position
 * — see the header.
 *
 * `null` is the whole answer for a half-filled set: not a partial score, not a zero, not a throw.
 * The caller's `isComplete` call is the same question, and `scoreSus` asks it again rather than
 * trusting its caller, because a screen that forgot the gate must not produce a number.
 */
export function scoreSus(answers: SusAnswerInput): SusScore | null {
  if (!isComplete(answers)) return null;

  let raw = 0;
  for (let index = 0; index < SUS_ITEMS.length; index += 1) {
    const item = SUS_ITEMS[index];
    const point = answers[index];
    raw += item.polarity === 'positive' ? point - SUS_MIN : SUS_MAX - point;
  }

  return { raw, score: raw * SUS_SCORE_FACTOR };
}

/**
 * The score as it is shown: one decimal place, no unit.
 *
 * `'0.0'`, `'50.0'`, `'72.5'`, `'100.0'` — a column of scores aligns, and a whole number still reads
 * as a score rather than as a count. The SUS is conventionally reported one decimal place, so this is
 * the reported number and not a cosmetic one.
 *
 * It takes the **score**, not the raw sum: `formatSus(40)` is `'40.0'`, and a caller holding a raw
 * sum has mistaken which number a researcher reads. Deliberately unitless — the caller supplies
 * "SUS" or nothing, because the header of a screen and a table cell want different framing.
 */
export function formatSus(score: number): string {
  return score.toFixed(1);
}
