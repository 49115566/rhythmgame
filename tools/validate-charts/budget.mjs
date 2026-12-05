#!/usr/bin/env node
// The authoring policy — phase 5, milestone 1.
//
// This module is **data and two pure predicates**, and nothing else: no `main`, no output, no file
// reads, no imports beyond `../lib/assert.mjs`. That shape is deliberate, because three different
// callers need the same numbers and must not each invent a copy:
//
//   * `lyra/scripts/validate-charts.ts` (milestone 2) imports it under `tsx` to police sixteen
//     hand-authored charts;
//   * `tools/validate-charts/supply.mjs` imports it under plain `node` to prove the bands are
//     reachable from the committed audio;
//   * milestone 2's `--self-test` drives `checkBudgets` with deliberately out-of-band summaries to
//     prove the rule can fail, before any chart exists to fail on.
//
// So it is dependency-free ESM, exactly like the rest of `tools/`: `build-assets.mjs --check` runs
// the offline scan over every `.mjs` under `tools/`, and the specifier allowlist (`fs`, `path`,
// `url`, `crypto`, `zlib`, `child_process`) permits a relative import and no package.
//
// # The mirrors, and where each one is asserted
//
// `tools/` cannot import the game's TypeScript. Measured in this worktree on node v24.18:
//
//   $ node -e "import('./lyra/src/game/lanes.ts')"
//   Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/lyra/src/game/geometry'
//
// Node 24 strips types, but it does not resolve the extensionless relative imports a TypeScript
// source file is free to use (`lanes.ts` imports `./geometry`), and it does not read
// `tsconfig.json`'s `paths`, so `@/assets/types` is unreachable too. A `.mjs` therefore *restates*
// what it needs, and the repository's answer to a mirror is an assertion:
//
//   * `DIFFICULTIES` mirrors `lyra/src/assets/types.ts#DIFFICULTY_IDS`. The assertion belongs in
//     **milestone 2's `--self-test`**, which runs under `tsx` and can import both:
//     `Object.keys(BUDGETS)` deep-equals `DIFFICULTY_IDS`, in order.
//   * `LANE_SIDES` mirrors `lyra/src/game/lanes.ts#LANE_SIDES` and `LANE_COUNT_MAX` mirrors
//     `lyra/src/game/geometry.ts#LANE_ORDER.length` (= `2 × LANES_PER_SIDE_MAX`). Both are asserted
//     twice: **at import below**, which is what `checkLanePolicy` needs before it can answer "are
//     these two endpoints on one side" (six lanes, three per side), and again in milestone 2's
//     `--self-test`, the only place that can compare the table against `lanes.ts` itself.
//   * `ONSET_ATTACK_VOICES` / `ONSET_FX_VOICE` mirror the `voice` values the synth writes. These are
//     not mirrored from a TS constant — there is none — so `supply.mjs` asserts the *other*
//     direction at run time: every voice that appears in any `events.json` is exactly one of these
//     eight. A new voice in the synth therefore fails a command rather than silently becoming
//     unclassifiable.
//
// The plan's own wording names milestone 2 for the cross-checks it cannot do here; they are recorded
// beside the constants so they are not forgotten between the two milestones.
//
// # Where the numbers come from
//
// `BUDGETS` is the phase plan's decision 5 table, transcribed as data. It was checked against a
// measurement rather than trusted: `supply.mjs` proves every tier's `notesPerSecond.low` is
// reachable on all four songs at that tier's own `minSameLaneGapMs` floor, and that the tightest
// case is Bloom Theory Expert with 217 achievable notes against 189 required. What supply does
// **not** justify is the bands' lower edges — a supply floor is satisfied by far sparser charts, and
// the lower edge is an authoring throttle (how sparse a tier is allowed to be), not a limit the
// music imposes. `lyra/docs/chart-format.md` §6 says so in those words; the stronger reading the
// phase plan uses ("the note supply sets every difficulty budget") is only true of the Expert
// ceiling on Bloom Theory.
//
// The **type mix** is two numbers per tier since phase 5, because the v3 mechanic makes two
// different claims that one ceiling was doing double duty for (decision 5):
//
//   * `laneChangeShare` — a *band* on the share of a chart's notes that are `laneChange` arcs. The
//     **count** in `LANE_POLICY` says how many arcs a chart has; the band says how much of the chart
//     they may be, so a token arc and a chart made of nothing but arcs are both refused. Its
//     ceiling narrows what a whole-chart arc pattern could claim; its floor is the authoring
//     throttle the density bands' own floors are (§6's reading), not a supply limit.
//   * `demandingShareMax` — a *ceiling* over flicks **and** lane changes together, which is exactly
//     the union `summary.demandingShare` measures. It is what stops the retired slides being quietly
//     replaced by taps, or by nothing: the arcs' slots come out of this budget.
//
// Measured basis, from the sixteen committed charts (denominator = total notes, the denominator
// `demandingShare` already uses):
//
//   * **the demanding ceiling** — the demanded share (flicks + slides, which is the union the v3
//     field measures) is 0 % at Easy, ≈ 3 % at Normal, ≈ 4 % at Hard and 7–14 % at Expert, so
//     `demandingShareMax` clears every chart with room and binds only when a re-authoring adds
//     demanding gestures rather than retiring them. That is exactly its job: it is the rule that
//     refuses "the retired slides became taps, or nothing".
//   * **the lane-change band** — an arc is one note, so the share a chart *reaches* is its arc count
//     over its note count, and `LANE_POLICY` pins that count **exactly**. The band is therefore a
//     **reachability statement in the share domain**, not a second throttle: at a tier's count, the
//     densest legal chart (density `high` over the longest play window) reaches the smallest share,
//     and the sparsest (density `low` over the shortest) the largest. Both edges are measured from
//     the four songs' own section-A-to-outro windows, which is the span all sixteen committed charts
//     use and the one milestones 3–6 re-author over, then widened by a fifth at each end so an
//     authored chart has room rather than a hairline. `validate-charts.ts`'s `--self-test`
//     recomputes the envelope from the songs and asserts the band covers it, so a tier's count, a
//     density band or a song's length cannot quietly make the band unsatisfiable again.
//
//     Measured envelope (densest → sparsest a legal chart can be): Easy 0.86–1.62 %, Normal
//     1.24–1.87 %, Hard 1.52–2.15 %, Expert 1.79–2.32 %. The bands below sit outside those.
//
//     This replaces the 0.10 floor an earlier draft carried, which was unreachable by roughly 5–10×
//     at every tier: one Easy arc over the 62–117 notes a legal Easy chart holds is ≈0.86–1.62 %, and
//     no legal chart at any tier clears 2.4 %. A 10 % floor therefore described a chart no density
//     band permits rather than throttling a sparse one, and would have been unsatisfiable for
//     milestones 3–6 to author against. While the count stays exact the ceiling is likewise nearly
//     vacuous — a chart cannot become "all arcs" — so both edges now only bite if a future tier asks
//     for more arcs than its own density can carry, which is exactly when they should.
//
// Both numbers are what milestones 3–6 author against, so they are stated here as measurement rather
// than intent: a reader of a failing chart should be able to tell whether the chart or a band moved.
//
// # The per-hand census this phase was planned against — measured, not estimated
//
// `minSameSideGapMs` (phase 1, milestone 1) has its own baseline, because unlike every other band cell
// it is **expected to fail on all sixteen committed charts** until milestones 2–4 re-author them. The
// table below is that baseline: the pairs each chart breaks today at its own tier's floor, counted
// over **every** same-side pair (not only consecutive ones), with `break` exempt and each note's
// commitment time as its end — `durationMs` for a `hold`/`laneChange`, `GESTURE_SAMPLE_WINDOW_MS`
// (120 ms) for a `flick`, nothing for a `tap`. `worst` is the smallest gap found, negative when the
// later note starts inside the earlier one.
//
//   chart                      notes  pairs  involved  inside  after  hand-rate  worst ms
//   bloom-theory easy             76      7        11       4      3          0      -800
//   bloom-theory normal          127     50        67      13      1         36     -1400
//   bloom-theory hard            153     75       118      15      5         55     -1400
//   bloom-theory expert          196     47        66      25      5         17     -1400
//   neon-skyline easy             92      7        11       4      3          0      -715
//   neon-skyline normal          131     15        22      11      1          3     -1250
//   neon-skyline hard            179     90       142      15      5         70     -1250
//   neon-skyline expert          199    124       179      20      9         95     -1250
//   overclock easy                93      8        12       4      4          0      -690
//   overclock normal             135     18        25       8      2          8     -1034
//   overclock hard               187     93       148      15      5         73     -1207
//   overclock expert             207    119       177      18      8         93     -1207
//   pixel-heart easy              76      7        11       4      3          0      -858
//   pixel-heart normal           107     15        20      12      2          1     -1500
//   pixel-heart hard             145     74       116      15      5         54     -1500
//   pixel-heart expert           193     73       106      29      6         38     -1500
//   sixteen                    2296    822      1231     212     67        543
//
// Per tier: Easy 29 pairs, Normal 98, Hard 332, Expert 363. "inside" is a note starting inside an
// earlier sustain on its side; "after" is a gap of 0 … floor−1 after one; "hand-rate" is neither note
// sustaining, i.e. the defect that is not a hold problem at all.
//
// **The count is all-pairs, deliberately.** A consecutive-only walk — the `sameLaneFindings` idiom —
// finds 637 of these 822 and would miss 114 notes that a sustain swallows. `minSameSideGapMs` *the
// number* is the same under both readings (a minimum is always attained on a consecutive pair), so
// only the finding count depends on the choice, and the census is what the phase's milestones 2–4
// are measured against.
//
// **`charts:check` is expected to be red on all sixteen after phase 1 milestone 1**, for this rule
// and no other new reason. That red is the phase's census, not a regression: the re-authoring in
// milestones 2–4 is what turns it green, and the numbers above are the before-column they report
// against. A green run here would mean the rule had been weakened or a chart exempted — see
// `validate-charts.ts#handFindings` and the fixture's arithmetic in its `--self-test`.

import { assert, describe } from '../lib/assert.mjs';

/* -------------------------------------------------------------------------- */
/* The tiers                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * The four difficulty tiers, in ladder order.
 *
 * Mirror of `lyra/src/assets/types.ts#DIFFICULTY_IDS` — see the header for why a copy exists and
 * where the equality is asserted. Order is load-bearing: the monotonicity check below walks it, and
 * "the ladder orders itself" is a claim about this order.
 */
export const DIFFICULTIES = Object.freeze(['easy', 'normal', 'hard', 'expert']);

/* -------------------------------------------------------------------------- */
/* Rules that are not per-tier                                                */
/* -------------------------------------------------------------------------- */

/**
 * A chart's first note is at least this far into the song — the phase plan's decision 7.
 *
 * `song.ts#resolveSong` derives `countdownWindow.endMs = max(0, firstNoteMs − LEAD_IN_MS)` and
 * `countdown.ts` draws its four steps over that window's last 1500 ms. A first note earlier than
 * 3000 ms truncates or loses the countdown, so it is a hard rule rather than a style note: a chart
 * that reaches into the intro produces a gameplay screen whose countdown never appears.
 *
 * Every song's section A starts later than this (Neon 8571 ms, Bloom 6400, Overclock 5517, Pixel
 * 6857), so beginning in A satisfies the rule on all four songs without a special case.
 */
export const FIRST_NOTE_MIN_MS = 3000;

/**
 * Every shipped chart's `offsetMs` — the phase plan's decision 8.
 *
 * The Offset *setting* is phase 6's, `tuning.ts` holds no offset constant, and
 * `docs/gameplay-tuning.md` §7.7 records exactly one tap sample (−17.48 ms) with the note that "one
 * tap sample is not a measurement". A per-chart nudge now would be an invisible timing bias with
 * nothing to justify it, so it ships as 0 and the validator says so by name.
 */
export const OFFSET_MS_REQUIRED = 0;

/**
 * The voices a *note* may sit on — the phase plan's decision 4.
 *
 * A tap or hold whose onset is an `fx` event is a note on nothing: `fx` in the synth is a
 * reverse-cymbal swell or an impact tail, not an attack. So the onset rule is "some event sits at
 * this instant" *and* "that event is one of these seven". Measured coverage: every song carries at
 * least four of the seven, and **Overclock carries no `kick` at all** (its voices are bass, chordPad,
 * fx, hat, lead, snare) — which is why a tap-on-kick shape is impossible to author there and why the
 * per-song voice map is in `chart-format.md` §7 rather than left to discovery.
 */
export const ONSET_ATTACK_VOICES = Object.freeze([
  'kick',
  'snare',
  'hat',
  'bass',
  'lead',
  'voxChop',
  'chordPad',
]);

/** The voices a *strong* accent lands on — reported, never gated (decision 4's third bullet). */
export const ONSET_STRONG_VOICES = Object.freeze(['kick', 'snare', 'lead', 'voxChop']);

/** The one voice that is not an attack. Reported alongside the seven so the split is exhaustive. */
export const ONSET_FX_VOICE = 'fx';

/* -------------------------------------------------------------------------- */
/* The lane vocabulary — as much as "one side" needs, without `lanes.ts`      */
/* -------------------------------------------------------------------------- */

/**
 * The six lanes, as `lyra/src/game/geometry.ts#LANE_ORDER.length` — i.e. `2 × LANES_PER_SIDE_MAX`.
 *
 * Mirror, asserted at import below and again in milestone 2's `--self-test` (the only place that can
 * compare it against the game's own constant). A chart names a *set*, so this is the ceiling on how
 * many lanes an author may open, and it is the number `supply.mjs` reports as "lanes available".
 */
export const LANE_COUNT_MAX = 6;

/**
 * Which half of the playfield each lane sits on — mirror of `lanes.ts#LANE_SIDES`, in its order.
 *
 * A table rather than a geometric predicate for the reason `lanes.ts` gives: "which side is this lane
 * on" is a fact about the id, and deriving it from an anchor would make the rule depend on the canvas
 * width. `checkLanePolicy` needs it for exactly one rule — an arc whose endpoints are on different
 * sides crosses the centre, which §4.1 forbids — and needs no other part of the lane model.
 */
export const LANE_SIDES = Object.freeze({
  upperLeft: 'left',
  lowerLeft: 'left',
  left: 'left',
  upperRight: 'right',
  lowerRight: 'right',
  right: 'right',
});

// Both halves of the mirror, at import. A table that is short a lane would make every "are these two
// lanes on one side" answer permissive (an unknown id is `undefined === undefined`), and a side with
// four lanes would let a three-lane side exist — §4.3's floor is one per side, its ceiling is three.
{
  const lanes = Object.keys(LANE_SIDES);
  assert(
    lanes.length === LANE_COUNT_MAX,
    'tools/validate-charts/budget.mjs',
    `LANE_SIDES names ${lanes.length} lanes but LANE_COUNT_MAX is ${LANE_COUNT_MAX}`,
  );
  for (const side of ['left', 'right']) {
    const onSide = lanes.filter(lane => LANE_SIDES[lane] === side).length;
    assert(
      onSide === LANE_COUNT_MAX / 2,
      'tools/validate-charts/budget.mjs',
      `LANE_SIDES puts ${onSide} lanes on the ${side}, but the layout is ${LANE_COUNT_MAX / 2} per side`,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* The lane-change policy — decision 7                                        */
/* -------------------------------------------------------------------------- */

/**
 * The lane-change policy, one entry per tier — the phase plan's decision 7.
 *
 * The mechanic is now the *only* difficulty axis a chart carries beyond density and type: v3 has no
 * row timeline, so a `laneChange` arc is how a lane opens or closes, and how many of them a tier asks
 * for is the tier's own statement about the mechanic. The counts are the plan's decision 4, and they
 * are a floor *and* a ceiling: §7 says "at the tier's count", and a chart with fewer arcs never
 * teaches the mechanic while a chart with more has spent notes on it that the type mix did not budget.
 *
 * The retired row policy asked a different question — for easy and normal "never perform a swipe",
 * for hard and expert "allowed, but one row per swipe". In v3 there is no swipe: the opening set is
 * the four corners on **every** tier (decision 9), and the fifth and sixth lanes are reachable only by
 * an authored opening arc. So no tier pins a lane count any more and there is nothing left to keep
 * constant — which is why the policy is four counts and two invariants rather than four shapes.
 */
export const LANE_POLICY = Object.freeze({
  easy: Object.freeze({ count: 1 }),
  normal: Object.freeze({ count: 2 }),
  hard: Object.freeze({ count: 3 }),
  expert: Object.freeze({ count: 4 }),
});

/**
 * How many bars apart two consecutive arcs must be — head to tail, per the plan's risk 3.
 *
 * Module-level rather than per-tier because it is one rule about one gesture: a per-tier copy could
 * only ever disagree with itself, and §7 states a single minimum.
 *
 * Measured **from the earlier arc's end to the later arc's head**, which is the stricter of the two
 * readings: §4.4 says a lane settles at the authored end, so an arc is not finished until it settles
 * and a two-bar arc may not sit on top of the next one. `checkLanePolicy` is where it is applied.
 */
export const LANE_CHANGE_MIN_SPACING_BARS = 4;

/**
 * The two authoring invariants v3 rests on, as policy text — the plan's decision 7.
 *
 * They are *stated* here rather than re-derived, and the division of labour matters:
 *
 *   * **"no arc crosses the centre"** is checked here, by `checkLanePolicy`, from `LANE_SIDES` alone.
 *   * **"one open lane per side throughout"** is **not** re-derived here. It is a statement about the
 *     whole opening/closing sequence, so it needs the lane model: `lanes.ts#laneInvariantFindings`
 *     implements it and milestone 2 is its first caller. A `.mjs` restating it would be a second
 *     implementation of the thing the game already asserts.
 *
 * Both are kept as text so a validator can quote the rule it enforced in the words the plan uses, and
 * so the pair is one object a reader can see is complete rather than two prose paragraphs in two
 * files.
 */
export const LANE_POLICY_INVARIANTS = Object.freeze([
  'one open lane per side throughout',
  'no arc crosses the centre',
]);

/* -------------------------------------------------------------------------- */
/* The budget bands — decision 5                                              */
/* -------------------------------------------------------------------------- */

/**
 * Per-tier budgets, in nine numbers — the phase plan's decision 5 table, plus decision 5's split of
 * the old single slide+flick ceiling into a lane-change band and a demanding ceiling.
 *
 * A single number cannot express "Easy is easy and Expert is demanding" across four songs of
 * different tempo and supply, so each is a band and the tier *ordering within a song* is itself
 * asserted (monotonically, by `budgetPolicyFindings` below and — per song — by milestone 2).
 *
 * Field by field, with the derivation that makes each one a checked number rather than an invention:
 *
 *   notesPerSecond    over the chart's own first-to-last span. Easy 1.5–2.6 gives ≈ 65–112 notes on
 *                     a 42.9 s chart; against the placeholder's 116 notes at 3.25 n/s for a *level
 *                     15* chart, that is a visible, real drop. Expert's 5.0 ceiling sits under
 *                     Bloom Theory's 4.84 supply ceiling, which is why Bloom's Expert is level 13+
 *                     and sitting at the bottom of the band is correct rather than a compromise.
 *   peakIn2s          the busiest 2 s window. A 2 s window is about one bar at these tempos, so this
 *                     is "not more than N notes in a bar" without pinning it to a bar.
 *   minSameLaneGapMs  start-to-start *and* after a hold's end. Expert's 180 ms against a 160 ms Bad
 *                     window means two same-lane notes can still have overlapping judgement windows
 *                     (handled nearest-first by `judgement.ts`) but never a gap a finger cannot
 *                     separate; Easy's 380 ms is outside every window including its own 215 ms.
 *   minSameSideGapMs  the same question one level out: how long **one hand** needs between the notes
 *                     it plays, whatever lane on its side they are in. Measured from the earlier
 *                     note's *commitment* — its `durationMs` for a hold or a laneChange, its
 *                     `GESTURE_SAMPLE_WINDOW_MS` (120 ms) for a flick, nothing for a tap — to the
 *                     later note's start, so a note inside a sustain has a negative gap and no floor
 *                     admits it. It deliberately **mirrors the lane ladder** (380/300/240/180): one
 *                     finger's lane, 380 ms at Easy; one hand's side, 380 ms at Easy. That is what
 *                     lets the two rules share one monotonicity entry instead of needing a second
 *                     justification. The census this floor was set against is in the header.
 *   maxConcurrent     overlapping `[timeMs, endMs]` intervals — i.e. sustained holds at once.
 *   holdShareMax / tapShareMin   the tap-and-hold half of the type mix. `tap` is the readable
 *                     default, so its floor falls with the tier while the hold cap rises.
 *   laneChangeShare   the share of notes that are `laneChange` arcs, as a **band**. Because
 *                     `LANE_POLICY` pins the count exactly, this is the arc count expressed in the
 *                     share domain: the floor is the densest a legal chart can be at that count and
 *                     the ceiling the sparsest, each with a fifth of room. Widens with the tier
 *                     because the count rises (1 → 4) while the note count rises only ~2.4×. The
 *                     measured envelope and the self-test that re-derives it are in the header.
 *   demandingShareMax `laneChange` + `flick` together, as a ceiling. This is the one number that
 *                     refuses "the retired slides became taps, or nothing": an arc's slot comes out
 *                     of this budget, so the arcs and the flicks compete for one allowance.
 *   breakCount        a range, not a number, because Pixel Heart's whole BREAK section supplies 11
 *                     attack instants: a flat "N breaks" would be unsatisfiable there.
 *
 * `holdShareMax` is 0.25 at both hard and expert on purpose — it is not a difficulty lever above
 * hard, it is a cap on how much of a chart can be sustain. The same is true of `laneChangeShare.high`
 * from hard to expert being a smaller step than easy to normal: it tracks the mandated count, not a
 * judgement about how many arcs a player enjoys.
 */
export const BUDGETS = Object.freeze({
  easy: Object.freeze({
    notesPerSecond: Object.freeze({ low: 1.5, high: 2.6 }),
    peakIn2s: 7,
    minSameLaneGapMs: 380,
    minSameSideGapMs: 380,
    maxConcurrent: 2,
    holdShareMax: 0.15,
    tapShareMin: 0.65,
    laneChangeShare: Object.freeze({ low: 0.007, high: 0.019 }),
    demandingShareMax: 0.25,
    breakCount: Object.freeze({ low: 2, high: 3 }),
  }),
  normal: Object.freeze({
    notesPerSecond: Object.freeze({ low: 2.6, high: 3.6 }),
    peakIn2s: 10,
    minSameLaneGapMs: 300,
    minSameSideGapMs: 300,
    maxConcurrent: 2,
    holdShareMax: 0.2,
    tapShareMin: 0.55,
    laneChangeShare: Object.freeze({ low: 0.01, high: 0.022 }),
    demandingShareMax: 0.35,
    breakCount: Object.freeze({ low: 2, high: 4 }),
  }),
  hard: Object.freeze({
    notesPerSecond: Object.freeze({ low: 3.4, high: 4.4 }),
    peakIn2s: 14,
    minSameLaneGapMs: 240,
    minSameSideGapMs: 240,
    maxConcurrent: 3,
    holdShareMax: 0.25,
    tapShareMin: 0.45,
    laneChangeShare: Object.freeze({ low: 0.012, high: 0.026 }),
    demandingShareMax: 0.5,
    breakCount: Object.freeze({ low: 3, high: 5 }),
  }),
  expert: Object.freeze({
    notesPerSecond: Object.freeze({ low: 4.2, high: 5.0 }),
    peakIn2s: 18,
    minSameLaneGapMs: 180,
    minSameSideGapMs: 180,
    maxConcurrent: 3,
    holdShareMax: 0.25,
    tapShareMin: 0.35,
    laneChangeShare: Object.freeze({ low: 0.014, high: 0.028 }),
    demandingShareMax: 0.6,
    breakCount: Object.freeze({ low: 3, high: 6 }),
  }),
});

/* -------------------------------------------------------------------------- */
/* The policy's own invariants                                                */
/* -------------------------------------------------------------------------- */

/** The tier's break-count ceiling, for a caller that needs one number rather than a range. */
export function maxBreakCount() {
  return Math.max(...DIFFICULTIES.map(difficulty => BUDGETS[difficulty].breakCount.high));
}

/**
 * Prove the policy is internally consistent and monotone across the ladder.
 *
 * Runs at module load, so a one-line edit that inverts the ladder fails at import rather than
 * shipping a table that describes an impossible difficulty curve. The idiom is `lanes.ts`'s
 * foot-of-file assertion that `LANE_SIDES` and the geometry agree: a restated constant is worth
 * nothing unless the thing it must agree with is declared next to it.
 *
 * Four things are checked, because the phase's numbers are four kinds of claim:
 *
 *   1. **shape** — every tier has both tables, every share is in 0..1, every band is not inverted,
 *      and each tier's mandated arc count is a *positive integer* (half an arc is not a chart);
 *   2. **monotonicity across the ladder** — the lane-change share band rises with the tier and the
 *      demanding ceiling does not fall. Both are `>=`, not `>`: the plan's wording is asymmetric
 *      ("rises" for the band, "does not fall" for the ceiling) and a plateau is a legal design
 *      choice here, exactly as `holdShareMax` plateauing at 0.25 above hard already is;
 *   3. **the two type-mix numbers agree with each other** — a tier whose demanding ceiling is below
 *      its own lane-change floor would describe a chart that cannot exist, since the demanding share
 *      contains the lane-change share by construction;
 *   4. **the policy text is present** — both invariants are non-empty, because they are the half of
 *      `LANE_POLICY` a validator quotes rather than re-derives.
 *
 * Exported so milestone 2 can call it by name in a test with a clearer message than an import-time
 * throw.
 *
 * @returns {string[]} one-line findings, empty when the policy is consistent
 */
export function budgetPolicyFindings() {
  const findings = [];

  if (Object.keys(BUDGETS).length !== DIFFICULTIES.length) {
    findings.push(`BUDGETS has ${Object.keys(BUDGETS).length} tiers, DIFFICULTIES names ${DIFFICULTIES.length}`);
  }
  if (Object.keys(LANE_POLICY).length !== DIFFICULTIES.length) {
    findings.push(
      `LANE_POLICY has ${Object.keys(LANE_POLICY).length} tiers, DIFFICULTIES names ${DIFFICULTIES.length}`,
    );
  }
  if (!(Number.isInteger(LANE_CHANGE_MIN_SPACING_BARS) && LANE_CHANGE_MIN_SPACING_BARS > 0)) {
    findings.push(
      `LANE_CHANGE_MIN_SPACING_BARS is ${describe(LANE_CHANGE_MIN_SPACING_BARS)}, expected a positive whole ` +
        'number of bars',
    );
  }
  for (const invariant of LANE_POLICY_INVARIANTS) {
    if (typeof invariant !== 'string' || invariant.trim().length === 0) {
      findings.push(`LANE_POLICY_INVARIANTS has an entry that is ${describe(invariant)}, expected policy text`);
    }
  }

  for (const difficulty of DIFFICULTIES) {
    const budget = BUDGETS[difficulty];
    if (budget === undefined) {
      findings.push(`${difficulty}: has no entry in BUDGETS`);
      continue;
    }
    if (!(budget.notesPerSecond.low <= budget.notesPerSecond.high)) {
      findings.push(
        `${difficulty}: notesPerSecond band is ${describe(budget.notesPerSecond.low)}–` +
          `${describe(budget.notesPerSecond.high)}, which is inverted`,
      );
    }
    if (!(budget.breakCount.low <= budget.breakCount.high)) {
      findings.push(
        `${difficulty}: breakCount band is ${describe(budget.breakCount.low)}–` +
          `${describe(budget.breakCount.high)}, which is inverted`,
      );
    }
    for (const key of ['holdShareMax', 'tapShareMin', 'laneChangeShare.low', 'laneChangeShare.high', 'demandingShareMax']) {
      const value = key.startsWith('laneChangeShare.') ? budget.laneChangeShare?.[key.slice('laneChangeShare.'.length)] : budget[key];
      if (!(typeof value === 'number' && value >= 0 && value <= 1)) {
        findings.push(`${difficulty}: ${key} is ${describe(value)}, expected a share in 0..1`);
      }
    }
    // The band's two comparisons are guarded rather than assumed: the shape loop above already
    // reported a missing or non-numeric `laneChangeShare`, and comparing `undefined` here would throw
    // out of an import-time assertion instead of listing the finding that named the tier.
    const band = budget.laneChangeShare;
    if (band !== undefined && !(band.low <= band.high)) {
      findings.push(
        `${difficulty}: laneChangeShare band is ${describe(band.low)}–` +
          `${describe(band.high)}, which is inverted`,
      );
    }
    if (band !== undefined && budget.demandingShareMax < band.low) {
      findings.push(
        `${difficulty}: demandingShareMax is ${describe(budget.demandingShareMax)}, below its own ` +
          `laneChangeShare floor of ${describe(band.low)} — the demanding share contains ` +
          'the lane-change share, so no chart could sit in both',
      );
    }
    const lanePolicy = LANE_POLICY[difficulty];
    if (lanePolicy === undefined) {
      findings.push(`${difficulty}: has no entry in LANE_POLICY`);
    } else if (!(Number.isInteger(lanePolicy.count) && lanePolicy.count > 0)) {
      findings.push(
        `${difficulty}: LANE_POLICY pins ${describe(lanePolicy.count)} lane change(s), expected a positive ` +
          'whole number of arcs',
      );
    }
  }

  // The ladder itself: every axis moves the way "harder" means, or the bands overlap in a way the
  // plan's word "monotone" would be false about.
  const pairs = DIFFICULTIES.slice(1).map((difficulty, index) => [DIFFICULTIES[index], difficulty]);
  for (const [lower, upper] of pairs) {
    const a = BUDGETS[lower];
    const b = BUDGETS[upper];
    const ascending = (key, read) => {
      if (!(read(b) >= read(a))) {
        findings.push(
          `${upper}: ${key} (${describe(read(b))}) is below ${lower}'s ${describe(read(a))} — ` +
            'a harder tier may not be sparser, more lenient or more tap-only',
        );
      }
    };
    ascending('notesPerSecond.low', budget => budget.notesPerSecond.low);
    ascending('notesPerSecond.high', budget => budget.notesPerSecond.high);
    ascending('peakIn2s', budget => budget.peakIn2s);
    ascending('maxConcurrent', budget => budget.maxConcurrent);
    ascending('holdShareMax', budget => budget.holdShareMax);
    ascending('laneChangeShare.low', budget => budget.laneChangeShare.low);
    ascending('laneChangeShare.high', budget => budget.laneChangeShare.high);
    ascending('demandingShareMax', budget => budget.demandingShareMax);
    ascending('breakCount.low', budget => budget.breakCount.low);
    ascending('breakCount.high', budget => budget.breakCount.high);
    // The mandated arc count is not in `BUDGETS`, so it is compared here rather than through the
    // helper above — and it is strictly ascending, because a tier that demanded no more arcs than the
    // one below it would have no arc count of its own.
    if (!(LANE_POLICY[upper].count > LANE_POLICY[lower].count)) {
      findings.push(
        `${upper}: LANE_POLICY count (${describe(LANE_POLICY[upper].count)}) is not above ${lower}'s ` +
          `${describe(LANE_POLICY[lower].count)} — a harder tier must ask for more of the mechanic`,
      );
    }
    // Descending: the gap floor falls and the tap floor falls, and the per-hand gap falls with the
    // per-lane one because it *is* the same ladder one level out (see `BUDGETS`' field block).
    if (!(b.minSameLaneGapMs <= a.minSameLaneGapMs)) {
      findings.push(
        `${upper}: minSameLaneGapMs (${describe(b.minSameLaneGapMs)}) is above ${lower}'s ` +
          `${describe(a.minSameLaneGapMs)} — a harder tier may not require a wider lane gap`,
      );
    }
    if (!(b.minSameSideGapMs <= a.minSameSideGapMs)) {
      findings.push(
        `${upper}: minSameSideGapMs (${describe(b.minSameSideGapMs)}) is above ${lower}'s ` +
          `${describe(a.minSameSideGapMs)} — a harder tier may not require a wider per-hand gap`,
      );
    }
    if (!(b.tapShareMin <= a.tapShareMin)) {
      findings.push(
        `${upper}: tapShareMin (${describe(b.tapShareMin)}) is above ${lower}'s ` +
          `${describe(a.tapShareMin)} — a harder tier may not be more tap-only`,
      );
    }
  }

  return findings;
}

// Import-time proof. A policy that fails this is not a policy, and a module that cannot be imported
// is a louder failure than a validator that produces a wrong verdict sixteen times.
{
  const findings = budgetPolicyFindings();
  assert(
    findings.length === 0,
    'tools/validate-charts/budget.mjs',
    `the budget policy is inconsistent:\n  - ${findings.join('\n  - ')}`,
  );
}

/* -------------------------------------------------------------------------- */
/* The checks, as pure functions so a self-test can drive them                 */
/* -------------------------------------------------------------------------- */

/** A share as a percentage, because a finding about "12%" reads and a finding about "0.12" does not. */
function pct(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return describe(value);
  return `${(value * 100).toFixed(1)}%`;
}

// Every field `checkBudgets` reads. A caller that omits one gets a finding rather than a `NaN`
// comparison that silently passes — the failure mode this whole module exists to avoid.
//
// `demandingShare` and `laneChangeShare` are two measures of overlapping gestures, not duplicates:
// the first is the **union** (flicks + lane changes) and is the tier's `demandingShareMax`; the
// second is lane changes alone and is the tier's `laneChangeShare` band. The union carried its v2
// name until phase 6's sweep, which renamed it to say what it measures; a second name for the same
// number is how a chart passes one rule and fails its twin.
const BUDGET_FIELDS = Object.freeze([
  'noteCount',
  'notesPerSecond',
  'peakIn2s',
  'minSameLaneGapMs',
  'minSameSideGapMs',
  'maxConcurrent',
  'holdShare',
  'tapShare',
  'demandingShare',
  'laneChangeShare',
  'breakCount',
]);

/**
 * Every way a chart's measured summary sits outside its tier's band.
 *
 * Pure and synchronous, and shaped like `lyra/scripts/check-palette-sync.mjs#diffPalette`: the caller
 * assembles the numbers, this decides. That is what lets milestone 2's `--self-test` perturb a
 * known-good summary once per rule and assert each perturbation is refused — "the validator can fail"
 * becomes a fact before sixteen charts exist to fail on.
 *
 * `summary` is the report's own row, one per chart:
 *
 *   {
 *     difficulty,          // DifficultyId
 *     noteCount,           // notes in the chart
 *     notesPerSecond,      // over the chart's own first-to-last span
 *     peakIn2s,            // busiest 2 s sliding window
 *     minSameLaneGapMs,    // start-to-start, and after a hold's end — the smaller of the two
 *     minSameSideGapMs,    // per hand: from the earlier note's commitment time to the later's start
 *     maxConcurrent,       // peak overlapping [timeMs, endMs] intervals
 *     holdShare, tapShare,
 *     laneChangeShare,     // laneChange notes / total notes — the band's measure
 *     demandingShare,      // (laneChange + flick) / total notes — the demanding measure
 *     breakCount,          // break notes in the chart
 *   }
 *
 * `demandingShare` sums lane changes and flicks, which is exactly what `demandingShareMax` is a
 * ceiling on. It carried a v2 name until phase 6's sweep; the rename changed nothing about what it
 * measures.
 *
 * @param {object} summary
 * @returns {string[]} one-line findings, empty when the chart is inside its band
 */
export function checkBudgets(summary) {
  if (summary === null || typeof summary !== 'object') {
    return [`a chart summary is ${describe(summary)}, not an object`];
  }
  const difficulty = summary.difficulty;
  if (!DIFFICULTIES.includes(difficulty)) {
    return [`a chart summary has difficulty ${describe(difficulty)}, expected one of ${DIFFICULTIES.join(', ')}`];
  }
  const budget = BUDGETS[difficulty];
  const findings = [];

  const missing = BUDGET_FIELDS.filter(field => !(typeof summary[field] === 'number' && Number.isFinite(summary[field])));
  if (missing.length > 0) {
    findings.push(
      `${difficulty}: checkBudgets needs every budget field; missing or non-numeric: ${missing.join(', ')}`,
    );
    return findings;
  }

  const { notesPerSecond, peakIn2s, minSameLaneGapMs, minSameSideGapMs, maxConcurrent, breakCount } = summary;

  if (notesPerSecond < budget.notesPerSecond.low) {
    findings.push(
      `${difficulty}: notesPerSecond is ${describe(notesPerSecond)} notes/s, below the band's floor ` +
        `${describe(budget.notesPerSecond.low)} — the chart is sparser than the tier allows`,
    );
  }
  if (notesPerSecond > budget.notesPerSecond.high) {
    findings.push(
      `${difficulty}: notesPerSecond is ${describe(notesPerSecond)} notes/s, above the band's ceiling ` +
        `${describe(budget.notesPerSecond.high)} — the chart is denser than the tier allows`,
    );
  }
  if (peakIn2s > budget.peakIn2s) {
    findings.push(
      `${difficulty}: peakIn2s is ${describe(peakIn2s)} notes, above the tier's ceiling ` +
        `${describe(budget.peakIn2s)} — one 2 s window is too crowded`,
    );
  }
  if (minSameLaneGapMs < budget.minSameLaneGapMs) {
    findings.push(
      `${difficulty}: minSameLaneGapMs is ${describe(minSameLaneGapMs)} ms, below the tier's floor ` +
        `${describe(budget.minSameLaneGapMs)} ms — two notes in one lane are closer than a finger can separate`,
    );
  }
  if (minSameSideGapMs < budget.minSameSideGapMs) {
    findings.push(
      `${difficulty}: minSameSideGapMs is ${describe(minSameSideGapMs)} ms, below the tier's floor ` +
        `${describe(budget.minSameSideGapMs)} ms — one hand is asked for two notes closer than it can play ` +
        'them, measured from the earlier note\'s end',
    );
  }
  if (maxConcurrent > budget.maxConcurrent) {
    findings.push(
      `${difficulty}: maxConcurrent is ${describe(maxConcurrent)} notes, above the tier's ceiling ` +
        `${describe(budget.maxConcurrent)} — too many sustains ringing at once`,
    );
  }
  if (summary.holdShare > budget.holdShareMax) {
    findings.push(
      `${difficulty}: holdShare is ${pct(summary.holdShare)}, above the tier's ceiling ` +
        `${pct(budget.holdShareMax)} — too much of the chart is sustain`,
    );
  }
  if (summary.tapShare < budget.tapShareMin) {
    findings.push(
      `${difficulty}: tapShare is ${pct(summary.tapShare)}, below the tier's floor ` +
        `${pct(budget.tapShareMin)} — too little of the chart is the readable default gesture`,
    );
  }
  if (summary.laneChangeShare < budget.laneChangeShare.low) {
    findings.push(
      `${difficulty}: laneChangeShare is ${pct(summary.laneChangeShare)}, below the tier's floor ` +
        `${pct(budget.laneChangeShare.low)} — the tier's ${describe(LANE_POLICY[difficulty].count)} arc(s) ` +
        'are too small a part of the chart to teach the mechanic',
    );
  }
  if (summary.laneChangeShare > budget.laneChangeShare.high) {
    findings.push(
      `${difficulty}: laneChangeShare is ${pct(summary.laneChangeShare)}, above the tier's ceiling ` +
        `${pct(budget.laneChangeShare.high)} — too much of the chart is arcs`,
    );
  }
  if (summary.demandingShare > budget.demandingShareMax) {
    findings.push(
      `${difficulty}: the demanding-gesture share (lane changes + flicks) is ${pct(summary.demandingShare)}, ` +
        `above the tier's ceiling ${pct(budget.demandingShareMax)} — too much of the chart is a demanding gesture`,
    );
  }
  if (breakCount < budget.breakCount.low || breakCount > budget.breakCount.high) {
    findings.push(
      `${difficulty}: breakCount is ${describe(breakCount)}, outside the tier's ` +
        `${describe(budget.breakCount.low)}–${describe(budget.breakCount.high)}`,
    );
  }

  return findings;
}

/**
 * Every way a chart's arcs break `LANE_POLICY` — the phase plan's decision 7.
 *
 * This is the pure predicate the policy exists for. The format's own rules (a `laneChange` has a
 * `toLane`, a duration, and `toLane !== lane`) are `chart.ts#parseChart`'s and are **not** repeated
 * here: this is the policy on top of the format, so a finding means "legal chart, wrong policy".
 *
 * The rules, each as its own finding:
 *
 *   1. **the tier's arc count** — exactly `LANE_POLICY[difficulty].count`, because §7 says "at the
 *      tier's count" and the count is a floor *and* a ceiling (see the table). One finding, naming
 *      both numbers, rather than one per missing arc: "0 of 3" is one fact to fix.
 *   2. **heads strictly increasing** — a caller's unsorted array is *reported*, not silently sorted,
 *      because an arc list that reads out of order is a schedule bug worth seeing.
 *   3. **at least four bars apart, head to tail** — measured from the earlier arc's
 *      `timeMs + durationMs` (when its lane settles, §4.4) to the later arc's `timeMs`.
 *   4. **endpoints on one side, and distinct** — §4.1 forbids an arc across the centre, and an arc
 *      from a lane to itself is not a gesture at all. Both are answered from `LANE_SIDES`.
 *
 * **The spacing threshold is rounded on purpose.** Chart times are integer milliseconds
 * (`round(sample / 44.1)`), but four bars is not an integer number of ms on any of the four songs:
 * 5714.286 (Neon), 6400.000 (Bloom), 5517.241 (Overclock), 6857.143 (Pixel Heart). An author who
 * places two arcs *exactly* four bars apart therefore measures 5714 / 6400 / 5517 / 6857 ms, so a
 * literal `gap >= 4 * barMs` would refuse "exactly four bars" on three of the four songs by a
 * fraction of a millisecond. `Math.round` is the quantisation of this rule onto the 1 ms grid the
 * charts are written on, not a loosening of it — do not "simplify" it back.
 *
 * That rounding only does its job if `barMs` is the song's **exact** bar length, `4 × 60_000 / bpm` —
 * which is how the caller derives it from `ChartHeader.bpm` (plan decision 8), never from a rounded
 * figure. A caller that pre-rounds to whole milliseconds lengthens the threshold by up to 2 ms and
 * re-introduces the refusal this paragraph exists to prevent.
 *
 * The half-bar-to-two-bar arc duration rule is **not** here: it is milestone 2's `laneFindings`,
 * because it applies to holds too and needs the same song bpm the caller already has (plan decision
 * 8). Keeping it there means one implementation of one rule.
 *
 * @param {{difficulty: string, barMs: number, arcs: Array<{timeMs: number, durationMs: number, lane: string, toLane: string}>}} summary
 * @returns {string[]} one-line findings, empty when the arcs obey the policy
 */
export function checkLanePolicy(summary) {
  if (summary === null || typeof summary !== 'object') {
    return [`a lane-change summary is ${describe(summary)}, not an object`];
  }
  const { difficulty, barMs, arcs } = summary;
  if (!DIFFICULTIES.includes(difficulty)) {
    return [`a lane-change summary has difficulty ${describe(difficulty)}, expected one of ${DIFFICULTIES.join(', ')}`];
  }
  // `barMs` before anything numeric: a missing one would turn every spacing comparison into a `NaN`
  // that silently passes, which is the failure mode this module exists to avoid.
  if (!(typeof barMs === 'number' && Number.isFinite(barMs) && barMs > 0)) {
    return [`${difficulty}: barMs is ${describe(barMs)}, expected the song's positive bar length in ms`];
  }
  if (!Array.isArray(arcs)) {
    return [`${difficulty}: arcs is ${describe(arcs)}, not an array`];
  }

  // Shape guard, one entry at a time and answering before any rule compares numbers. An arc that is
  // not an arc is a caller bug, not a policy violation, so it is reported in its own terms.
  const shape = [];
  arcs.forEach((arc, index) => {
    if (arc === null || typeof arc !== 'object') {
      shape.push(`${difficulty}: arcs[${index}] is ${describe(arc)}, not an arc`);
      return;
    }
    if (!(typeof arc.timeMs === 'number' && Number.isFinite(arc.timeMs))) {
      shape.push(`${difficulty}: arcs[${index}].timeMs is ${describe(arc.timeMs)}, expected a time in ms`);
    }
    if (!(typeof arc.durationMs === 'number' && Number.isFinite(arc.durationMs) && arc.durationMs >= 0)) {
      shape.push(
        `${difficulty}: arcs[${index}].durationMs is ${describe(arc.durationMs)}, expected a non-negative ` +
          'duration — an arc with no duration has no end to measure spacing from',
      );
    }
    for (const key of ['lane', 'toLane']) {
      const lane = arc[key];
      if (!(typeof lane === 'string' && Object.hasOwn(LANE_SIDES, lane))) {
        shape.push(
          `${difficulty}: arcs[${index}].${key} is ${describe(lane)}, expected one of ` +
            `${Object.keys(LANE_SIDES).join(', ')}`,
        );
      }
    }
  });
  if (shape.length > 0) return shape;

  const findings = [];
  const mandated = LANE_POLICY[difficulty].count;

  if (arcs.length !== mandated) {
    findings.push(
      `${difficulty}: the chart carries ${arcs.length} lane change(s); this tier's policy is ` +
        `${describe(mandated)} (§7's "at the tier's count" is a floor and a ceiling)`,
    );
  }

  for (let index = 0; index < arcs.length; index += 1) {
    const arc = arcs[index];
    const from = LANE_SIDES[arc.lane];
    const to = LANE_SIDES[arc.toLane];
    if (from !== to) {
      findings.push(
        `${difficulty}: arcs[${index}] runs ${arc.lane} → ${arc.toLane}, which crosses the centre ` +
          `(${from} to ${to}) — "${LANE_POLICY_INVARIANTS[1]}"`,
      );
    }
    if (arc.lane === arc.toLane) {
      findings.push(
        `${difficulty}: arcs[${index}] starts and ends on ${arc.lane}, which moves nothing`,
      );
    }
  }

  // Spacing and ordering, pairwise: the earlier arc's *end* to the later arc's *head*.
  const minSpacingMs = Math.round(LANE_CHANGE_MIN_SPACING_BARS * barMs);
  for (let index = 1; index < arcs.length; index += 1) {
    const earlier = arcs[index - 1];
    const later = arcs[index];
    if (!(later.timeMs > earlier.timeMs)) {
      findings.push(
        `${difficulty}: arcs[${index}] is at ${describe(later.timeMs)} ms, not after arcs[${index - 1}] at ` +
          `${describe(earlier.timeMs)} ms — arcs must be listed in time order`,
      );
      continue;
    }
    const settlesAt = earlier.timeMs + earlier.durationMs;
    const gapMs = later.timeMs - settlesAt;
    if (gapMs < minSpacingMs) {
      findings.push(
        `${difficulty}: arcs[${index}] is ${describe(gapMs)} ms after arcs[${index - 1}] settles at ` +
          `${describe(settlesAt)} ms; lane changes must be at least ${LANE_CHANGE_MIN_SPACING_BARS} bars ` +
          `(${describe(minSpacingMs)} ms at this song's ${describe(barMs)} ms bar) apart, measured from ` +
          "the earlier arc's end to the later arc's head",
      );
    }
  }

  return findings;
}
