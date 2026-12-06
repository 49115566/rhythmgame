/**
 * The effect budget — phase 9, milestone 9.
 *
 * `bursts.ts` says *how* a burst is drawn, `breakStar.ts` says how the supernova is drawn, and
 * `EffectsLayer.tsx` mounts both. This file is the one that says **how much of it there is**: the
 * child count the layer always carries, the number of shapes each of those children draws, and the
 * one predicate that says whether a live count has left the envelope.
 *
 * # Why this exists at all, when `BURST_SLOTS` already existed
 *
 * `BURST_SLOTS = 24` and `EffectsLayer` mounting 24 slots unconditionally have both been in the
 * tree since milestones 2 and 3, and both carried the same note: "milestone 7 measures what it
 * costs". A constant with a note like that is a guess waiting for a number, and three comments
 * pointed here (`EffectsLayer.tsx`'s child-count paragraph, `bursts.ts`'s `BURST_SLOTS` doc, and
 * `useBursts`' drop-count comment). What was missing was not the number — it was the *derivation*
 * as a thing a machine can check. So the derivation lives here, `budget.test.ts` recomputes it from
 * the sixteen committed charts, and the layer reads the count from here rather than from a literal.
 *
 * # The measurement, and the metric that is *not* the basis
 *
 * **The basis is notes inside one burst lifetime.** A burst lives `BURST_LIFETIME_MS` (420 ms) from
 * the instant its note was *judged*, so the number that can put bursts on screen at once is how many
 * notes fall inside a 420 ms window. Measured over all sixteen shipped charts in `budget.test.ts`:
 * **4**, on `neon-skyline.expert`, `overclock.expert`, `bloom-theory.expert`, `bloom-theory.hard`,
 * `bloom-theory.normal`, `pixel-heart.expert`, `neon-skyline.hard` and `overclock.hard` — **eight**
 * charts. (This file named six until phase 1's close, and the undercount predates phase 1: the same
 * eight measured at the baseline `47a9cdf`. It was a hand-maintained list that had already drifted,
 * which is the failure a measured list exists to stop, so it is corrected here rather than left as a
 * second stale copy in a file this milestone edits.)
 *
 * **The re-derivation at phase 1's close did not move either number.** Phase 1 re-authored the
 * sixteen charts for per-hand usability and moved 399 of 2296 notes to new attack instants, so the
 * peak was measured again on the committed set (`9ef8854`, 2026-12-06 UTC, node v24.18.0 / tsx
 * 4.23.15): still **4** nominal and still **7** pessimistic (`pixel-heart.expert`), so the budget's
 * arithmetic is unchanged and its headroom is a confirmation rather than a re-inflation.
 *
 * **`npm run charts:check`'s `maxConcurrent` is a different question, and the trap worth naming.**
 * That field (`scripts/validate-charts.ts#summarise`) is an edge sweep over
 * `[timeMs, timeMs + durationMs]` — *sustained overlapping holds* — and it reads **1 on all sixteen
 * shipped charts**, because no two holds in this chart set overlap. A budget derived from it would
 * be satisfied by two slots, which would drop almost every burst a player earned. The name is
 * unfortunate and `budget.test.ts` asserts both numbers so the trap is documented rather than
 * re-discovered: **`maxConcurrent` in the chart report is 1, and it is not the basis for anything
 * in this file.** If you are here to "tighten the budget to the chart's reported peak", that is the
 * change this paragraph exists to stop.
 *
 * # `maxConcurrent` here means live bursts, which is yet a third thing
 *
 * `EFFECT_BUDGET.maxConcurrent` is the ceiling on **simultaneously live bursts**, the quantity
 * `exceedsBudget(liveCount)` is asked about, and it equals `burstSlots` because a slot is what a
 * live burst occupies. It is not the chart validator's field of the same name (above), and it is
 * not an array length: `bursts.ts` keeps a fixed 24-entry ring buffer, so a table of 24 *dead*
 * bursts and a table of 24 *live* ones are the same array (`spawnBurst`'s doc says why, and
 * `bursts.test.ts` pins it). "How many bursts are live" is therefore a question about
 * `burstIsLive`, not about `slots.length`, which is exactly why this milestone does not ship a live
 * counter: nothing needs one, and a counter maintained on the JS thread for a number no test can
 * check would be a second source of truth for the renderer's state.
 *
 * # Pure: imports one module's values and nothing else
 *
 * `./bursts` only — itself pure (`@/game/tuning` and types) — so this file loads under
 * `tsx --test` and `budget.test.ts` can assert the relationship between the constant, the spark
 * count and the layer's mount count rather than restating it. **The direction is deliberate:**
 * `budget → bursts` and never `bursts → budget`. The reverse would cycle, and it would drag the
 * budget's policy surface into the ring buffer that only needs a size.
 */

import { BURST_SLOTS, BURST_SPARKS } from './bursts';

/* -------------------------------------------------------------------------- */
/* The headroom factor                                                        */
/* -------------------------------------------------------------------------- */

/**
 * How many slots one simultaneous note earns — six.
 *
 * `Tuning choice:` with a measurement behind it rather than a round number's authority. At the
 * measured worst case of four notes inside one lifetime window (`BURST_LIFETIME_MS`), six times
 * four is the 24 slots the layer has shipped since milestone 2, so this constant is a *statement of
 * what was already built* rather than a new cap — which is the point: the milestone's job is to
 * make the existing number have a reason a test can re-derive, not to move it.
 *
 * Six rather than, say, two, for three reasons that survive a chart being re-authored:
 *
 * 1. **Timing slop.** The peak of 4 assumes every judgement lands exactly on its note's instant.
 *    A player may hit anything inside their tier's `bad` window (215 ms on Easy, 160 on Expert), so
 *    a burst can appear anywhere in a 320–430 ms neighbourhood of its note. Swept pessimistically,
 *    the shipped charts put **7** bursts live at once (`pixel-heart.expert`; `budget.test.ts`
 *    measures it). Six times the *nominal* peak still covers the pessimistic one, so a merely slow
 *    player does not make the table drop a burst they earned.
 * 2. **The first frames.** `spawnBurst` appends until the table is full and only then displaces the
 *    oldest, so headroom is what keeps a dense passage from being a rolling "drop oldest" queue in
 *    steady state.
 * 3. **A chart may be re-authored denser.** The test fails loudly if any shipped chart's peak rises
 *    above 4, so this factor is re-argued rather than silently outgrown.
 *
 * That the measured peak is 4 and the factor is 6 is not a coincidence: `bursts.ts`'s `BURST_SLOTS`
 * doc argued "six times the measured worst case of 4", and this is that sentence as arithmetic.
 */
export const BURST_HEADROOM_FACTOR = 6;

/* -------------------------------------------------------------------------- */
/* The derivation                                                             */
/* -------------------------------------------------------------------------- */

/**
 * How many burst slots a chart with `simultaneousNotes` in one lifetime window needs.
 *
 * `ceil(notes × BURST_HEADROOM_FACTOR)`, floored at one — a chart with no notes at all still gets a
 * slot, because the layer's child count may not be zero: `Array.from({ length: 0 })` would mount no
 * slots and the first burst of a run would have nowhere to draw.
 *
 * **Monotone and total.** `burstSlotsFor(0) === 1` and `burstSlotsFor(4) === BURST_SLOTS`; a
 * non-finite or negative argument returns `1` rather than `NaN` or `Infinity`, because the caller
 * this was written for is a test re-deriving the constant from chart data, and a `NaN` slot count
 * would be a node count React could not mount. `1` is the "we learned nothing, so ask for the
 * minimum that can draw" answer, and `budget.test.ts` asserts it for `NaN`, `±Infinity` and `-3`.
 *
 * Rounded **up**, not down: a slot short is a burst dropped, and a slot spare is 6 drawable shapes.
 */
export function burstSlotsFor(simultaneousNotes: number): number {
  if (!Number.isFinite(simultaneousNotes) || simultaneousNotes <= 0) return 1;
  return Math.max(1, Math.ceil(simultaneousNotes * BURST_HEADROOM_FACTOR));
}

/* -------------------------------------------------------------------------- */
/* The budget                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * What the effects layer is allowed to cost, as numbers rather than as an adjective.
 *
 * - **`burstSlots` is `BURST_SLOTS`, imported rather than retyped.** One number serves two duties:
 *   `spawnBurst`'s ring buffer size and the layer's static child count. Writing `24` here beside the
 *   constant would be two numbers that must agree, and `budget.test.ts` asserts the identity so a
 *   change to either is a failing test rather than a table that drops bursts the layer never draws.
 * - **`drawablesPerBurst` is `1 + BURST_SPARKS`, derived rather than typed.** The plan's sketch said
 *   `ringsPerBurst: 8`, and eight is not a count of anything the layer draws: a slot is one stroked
 *   ring plus `BURST_SPARKS` filled spark circles, so the honest per-burst shape count is 6. Renamed
 *   as well as recomputed, because "rings per burst" described a shape this repository never had.
 * - **`maxConcurrent` is `burstSlots`**, the live-burst ceiling `exceedsBudget` is about. See the
 *   header on why it is neither the chart validator's field of that name nor an array length.
 *
 * `readonly` because nothing may adjust the budget at runtime: a cap that a caller can move is not a
 * budget, and a value that changes between two frames is exactly the failure a fixed child count
 * exists to prevent.
 */
export const EFFECT_BUDGET = {
  burstSlots: BURST_SLOTS,
  drawablesPerBurst: 1 + BURST_SPARKS,
  maxConcurrent: BURST_SLOTS,
} as const;

/**
 * How many drawable shapes the effects layer always mounts, live bursts or not.
 *
 * `burstSlots × drawablesPerBurst + 1` — the slots plus the one break-star path — which is **145**
 * with the shipped numbers (24 × 6 + 1). Exported so the device section can quote the node budget it
 * is measuring: a frame rate without a subject is a number about nothing, and §12 of
 * `docs/device-testing.md` states this count beside the figure it records.
 *
 * A function rather than a constant so it stays derived: a reader who changes `BURST_SPARKS` gets a
 * new total in the same commit, and `budget.test.ts` asserts the identity against `bursts.ts` rather
 * than against 145 typed out twice.
 *
 * **The +1 is not decoration.** The star is mounted once, unconditionally, under the bursts
 * (`EffectsLayer`'s "the star draws first" paragraph), so a count that omitted it would understate
 * the layer by one node and the document would quote a budget the phone does not carry.
 */
export function effectDrawableCount(): number {
  return EFFECT_BUDGET.burstSlots * EFFECT_BUDGET.drawablesPerBurst + 1;
}

/**
 * Whether `liveCount` simultaneously live bursts has left the budget.
 *
 * **Strictly greater**, so a count exactly at the ceiling is inside the budget: `maxConcurrent` is a
 * ceiling, and an equality that read as a breach would report the steady state of a full table as a
 * fault. `budget.test.ts` pins the boundary for exactly that reason.
 *
 * **A non-finite count is not a breach.** `NaN` cannot be evidence that the budget was exceeded — it
 * is evidence that nothing was measured, and the two must not read the same in a report. This is the
 * same asymmetry `bursts.ts` uses for a stalled clock (`alphaAt`'s `!(elapsed >= 0)` idiom) and it is
 * stated here because "return false for NaN" looks like a defensive default and is actually a claim.
 * A negative count is likewise not a breach: it is not a count of anything.
 *
 * **A breach is worth knowing, not worth acting on here.** The layer cannot drop a burst to get back
 * inside the budget without choosing which feedback to withhold, and `spawnBurst` already answers
 * that question with "the oldest". This predicate is the instrument — for the test that re-derives
 * the constant, and for whoever reads a device report next.
 */
export function exceedsBudget(liveCount: number): boolean {
  if (!Number.isFinite(liveCount)) return false;
  return liveCount > EFFECT_BUDGET.maxConcurrent;
}
