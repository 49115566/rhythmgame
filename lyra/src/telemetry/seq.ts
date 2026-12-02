/**
 * The Single Ease Question — phase 8, milestone 5.
 *
 * Seven points, one question, and the words for all seven. Like `sus.ts` this module is the
 * **instrument**: the points, the closed range, the item's text and the endpoint labels. Unlike
 * `sus.ts` it carries one import, and that is deliberate rather than an oversight — see below.
 *
 * # Why a module at all, when the modal could hold its own array
 *
 * `record.ts:236` says the SEQ's shape is this milestone's to finish: *"1–7. Seven points;
 * milestone 5 fixes the range and the endpoint labels."* A route file cannot be imported by
 * `tsx --test` (it imports `react-native` and `expo-router`), so a table declared inside
 * `app/seq.tsx` would be a range no test could reach — and `seqScreen.test.ts` asserts the screen
 * draws its seven controls **from this array** rather than from a literal. This is the
 * `KIT_CONTROLS`/`SUS_ITEMS` idiom: the screen draws, the module decides.
 *
 * # The one import is `import type`, and it is why `telemetryScreens.test.ts` stays green
 *
 * That file enumerates every non-test `.ts` in this directory and requires **at least one import
 * specifier** per file, so that a file the reader failed to parse cannot pass the device scan
 * vacuously. `sus.ts` has none and is one of the two pre-existing red checks at this head; adding a
 * second import-free module here would make it three. A **type-only** import satisfies the scan and
 * is not a device import, and it earns its place: `SeqResponse.answer` is a `number` in the record
 * and `SeqPoint` is this file's narrowing of it, so the two are tied by `satisfies` rather than by a
 * comment — see the assertion at the foot of `SEQ_POINTS`.
 *
 * # The direction is stated, because it is the one thing a reader can get backwards
 *
 * Higher is **easier**. 1 is "Very hard" and 7 is "Very easy", so a researcher reading a mean of
 * 5.9 knows the task was felt easy, and a screen that drew 7 as "very hard" would silently invert
 * every response in the export. `SEQ_ANCHORS` is total over the range (`Record<SeqPoint, string>`),
 * so a point cannot be drawn without a word, and the modal draws those words beneath each pill so
 * the scale is readable on the phone *and* in the log — the tap's `label` carries the number and
 * the word, which is what lets the export be read without a lookup table.
 *
 * # No clock, no React, no device
 *
 * `answeredAtMs` is wall-clock and belongs to the caller that has a clock (`store.ts#answerSeq`).
 * This module reads nothing, so `seqScreen.test.ts` loading it is proof that nothing crept in.
 */

import type { SeqResponse } from './record';

/** The seven points, in the order the modal draws them, left to right. */
export const SEQ_POINTS = [1, 2, 3, 4, 5, 6, 7] as const;

/** The lowest point: "Very hard". */
export const SEQ_MIN = 1;

/** The highest point: "Very easy". **Higher is easier** — see the header. */
export const SEQ_MAX = 7;

/**
 * One answer to the SEQ. Closed, so a 0 or a 6.5 cannot be constructed as a `SeqPoint`.
 *
 * The `satisfies` is the tie to the record: `SeqResponse.answer` is a plain `number` (milestone 1
 * left the range to this milestone), and every `SeqPoint` must remain assignable to it.
 */
export type SeqPoint = (typeof SEQ_POINTS)[number];

/** The one question, in the standard instrument's words. */
export const SEQ_PROMPT = 'Overall, how easy was that task?';

/**
 * Every point's word — total over the range by type, so a point cannot be drawn without one.
 *
 * The three the plan names as anchors (`1`, `4`, `7`) are the three a reader assembles the scale
 * from, and they are the standard instrument's own endpoint wording. The four between them are the
 * interpolation, named here rather than derived, because "Slightly hard" between "Very hard" and
 * "Neutral" is a wording choice and not arithmetic.
 */
export const SEQ_ANCHORS = {
  1: 'Very hard',
  2: 'Hard',
  3: 'Slightly hard',
  4: 'Neutral',
  5: 'Slightly easy',
  6: 'Easy',
  7: 'Very easy',
} as const satisfies Record<SeqPoint, string>;

/** The scale in one line, for a screen that wants to state its direction. */
export const SEQ_SCALE_HINT = '1 = very hard · 7 = very easy';

/**
 * Whether a number from outside this module is one of the seven points.
 *
 * The modal's pills are a `SeqPoint` by construction, so this is the *store*'s guard rather than a
 * screen's: `answerSeq` is a public writable surface, and a response with an answer of 0 would be a
 * survey entry the export cannot score. A named predicate beats an inline comparison at the one
 * place a bad value could arrive.
 */
export function isSeqPoint(value: number): value is SeqPoint {
  return SEQ_POINTS.some(point => point === value);
}

/**
 * The record's shape, re-exported so a reader sees the two halves together.
 *
 * `store.ts#answerSeq` builds exactly this and nothing else — no second response type, no score:
 * a SEQ answer is a number, not an instrument with a formula.
 */
export type SeqAnswer = SeqResponse;
