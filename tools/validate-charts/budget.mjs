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
// # The two mirrors, and where each one is asserted
//
// `tools/` cannot import the game's TypeScript. Measured in this worktree on node v24.18:
//
//   $ node -e "import('./lyra/src/game/rows.ts')"
//   Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/lyra/src/game/geometry'
//
// Node 24 strips types, but it does not resolve the extensionless relative imports a TypeScript
// source file is free to use (`rows.ts` imports `./geometry`), and it does not read
// `tsconfig.json`'s `paths`, so `@/assets/types` is unreachable too. A `.mjs` therefore *restates*
// what it needs, and the repository's answer to a mirror is an assertion:
//
//   * `DIFFICULTIES` mirrors `lyra/src/assets/types.ts#DIFFICULTY_IDS`. The assertion belongs in
//     **milestone 2's `--self-test`**, which runs under `tsx` and can import both:
//     `Object.keys(BUDGETS)` deep-equals `DIFFICULTY_IDS`, in order.
//   * `ROW_CHANGE_MIN_SPACING_MS` mirrors `lyra/src/game/rows.ts#ROW_SWIPE_WINDOW_MS` (= 700). Same
//     home: milestone 2's self-test asserts the equality. The number is not arbitrary — the claim
//     window *leads* a change (`[change − 700, change]`), so two changes closer than 700 ms could
//     have overlapping claim windows, which is why the row policy's spacing rule is drawn from it
//     rather than picked.
//   * `ONSET_ATTACK_VOICES` / `ONSET_FX_VOICE` mirror the `voice` values the synth writes. These are
//     not mirrored from a TS constant — there is none — so `supply.mjs` asserts the *other*
//     direction at run time: every voice that appears in any `events.json` is exactly one of these
//     eight. A new voice in the synth therefore fails a command rather than silently becoming
//     unclassifiable.
//
// The plans's own wording names milestone 2 for the cross-check; it is recorded here so it is not
// forgotten between the two milestones, and it is the one thing no command in milestone 1 proves.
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
/* The row-count policy — decision 6                                          */
/* -------------------------------------------------------------------------- */

/**
 * How far apart two row changes must be, in ms.
 *
 * Mirror of `lyra/src/game/rows.ts#ROW_SWIPE_WINDOW_MS` (700) — asserted in milestone 2's
 * `--self-test`. The claim window leads the change (`[change − 700, change]`), so two changes closer
 * together than the window would have overlapping claim windows: the player would be asked to swipe
 * twice with one gesture's worth of warning.
 */
export const ROW_CHANGE_MIN_SPACING_MS = 700;

/** An increase in the live row count adds exactly this many rows — one swipe, one row. */
export const ROW_INCREASE_STEP = 1;

/**
 * The row-count policy, one entry per tier — the phase plan's decision 6.
 *
 * The row mechanic is a *second* difficulty axis and a *compression* risk: `rows.ts#compressLane`
 * folds notes the player could not reach onto the middle live lane, and a missed swipe therefore
 * makes a chart **harder**, not easier. The measured cost is in `lyra/charts/placeholder/README.md`
 * and reproduced by `fold.mjs --self-test`: at two rows the placeholder's worst same-lane gap is
 * −1053 ms with 8 notes landing inside a ringing hold.
 *
 * So the two tiers a first-time player meets ask nothing of the mechanic:
 *
 *   * **easy** — a constant timeline: one change at `timeMs: 0`, never a second one, pinned to the
 *     four corner lanes. A constant entry is still a timeline (`chart.ts` requires the field and
 *     accepts a single change at 0) and starting the run *in* that count is free: `session.start`
 *     seeds the opening count as claimed, so no swipe is ever demanded.
 *   * **normal** — constant too, at the same four, so the tier a tester reaches second still asks
 *     nothing of it.
 *   * **hard** and **expert** — `constant: false`: a hand-authored timeline is *allowed*, subject to
 *     the spacing rule and one row per increase. Allowed, not required: a constant timeline is legal
 *     at these tiers too, and a chart that never asks for a swipe cannot be failed by one.
 *
 * The pinned count is 4 because the four corner lanes are the wireframe's own four, the only
 * symmetric four, and two fewer targets than the full field.
 */
export const ROW_POLICY = Object.freeze({
  easy: Object.freeze({ constant: true, count: 4 }),
  normal: Object.freeze({ constant: true, count: 4 }),
  hard: Object.freeze({ constant: false }),
  expert: Object.freeze({ constant: false }),
});

/* -------------------------------------------------------------------------- */
/* The budget bands — decision 5                                              */
/* -------------------------------------------------------------------------- */

/**
 * Per-tier budgets, in eight numbers.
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
 *   maxConcurrent     overlapping `[timeMs, endMs]` intervals — i.e. sustained holds at once.
 *   holdShareMax / tapShareMin / slideFlickShareMax   the type mix. `tap` is the readable default
 *                     and flicks/slides are the demanding gestures, so the tap floor falls and the
 *                     slide+flick ceiling rises with the tier.
 *   breakCount        a range, not a number, because Pixel Heart's whole BREAK section supplies 11
 *                     attack instants: a flat "N breaks" would be unsatisfiable there.
 *
 * `holdShareMax` is 0.25 at both hard and expert on purpose — it is not a difficulty lever above
 * hard, it is a cap on how much of a chart can be sustain.
 */
export const BUDGETS = Object.freeze({
  easy: Object.freeze({
    notesPerSecond: Object.freeze({ low: 1.5, high: 2.6 }),
    peakIn2s: 7,
    minSameLaneGapMs: 380,
    maxConcurrent: 2,
    holdShareMax: 0.15,
    tapShareMin: 0.65,
    slideFlickShareMax: 0.15,
    breakCount: Object.freeze({ low: 2, high: 3 }),
  }),
  normal: Object.freeze({
    notesPerSecond: Object.freeze({ low: 2.6, high: 3.6 }),
    peakIn2s: 10,
    minSameLaneGapMs: 300,
    maxConcurrent: 2,
    holdShareMax: 0.2,
    tapShareMin: 0.55,
    slideFlickShareMax: 0.25,
    breakCount: Object.freeze({ low: 2, high: 4 }),
  }),
  hard: Object.freeze({
    notesPerSecond: Object.freeze({ low: 3.4, high: 4.4 }),
    peakIn2s: 14,
    minSameLaneGapMs: 240,
    maxConcurrent: 3,
    holdShareMax: 0.25,
    tapShareMin: 0.45,
    slideFlickShareMax: 0.35,
    breakCount: Object.freeze({ low: 3, high: 5 }),
  }),
  expert: Object.freeze({
    notesPerSecond: Object.freeze({ low: 4.2, high: 5.0 }),
    peakIn2s: 18,
    minSameLaneGapMs: 180,
    maxConcurrent: 3,
    holdShareMax: 0.25,
    tapShareMin: 0.35,
    slideFlickShareMax: 0.45,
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
 * shipping a table that describes an impossible difficulty curve. The idiom is `rows.ts`'s
 * `ROW_COUNT_MAX !== LANE_ORDER.length` check at the foot of that file: a restated constant is worth
 * nothing unless the thing it must agree with is declared next to it.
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
    for (const key of ['holdShareMax', 'tapShareMin', 'slideFlickShareMax']) {
      const value = budget[key];
      if (!(typeof value === 'number' && value >= 0 && value <= 1)) {
        findings.push(`${difficulty}: ${key} is ${describe(value)}, expected a share in 0..1`);
      }
    }
    if (ROW_POLICY[difficulty] === undefined) {
      findings.push(`${difficulty}: has no entry in ROW_POLICY`);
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
    ascending('slideFlickShareMax', budget => budget.slideFlickShareMax);
    ascending('breakCount.low', budget => budget.breakCount.low);
    ascending('breakCount.high', budget => budget.breakCount.high);
    // Descending: the gap floor falls and the tap floor falls.
    if (!(b.minSameLaneGapMs <= a.minSameLaneGapMs)) {
      findings.push(
        `${upper}: minSameLaneGapMs (${describe(b.minSameLaneGapMs)}) is above ${lower}'s ` +
          `${describe(a.minSameLaneGapMs)} — a harder tier may not require a wider lane gap`,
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
const BUDGET_FIELDS = Object.freeze([
  'noteCount',
  'notesPerSecond',
  'peakIn2s',
  'minSameLaneGapMs',
  'maxConcurrent',
  'holdShare',
  'tapShare',
  'slideFlickShare',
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
 *     maxConcurrent,       // peak overlapping [timeMs, endMs] intervals
 *     holdShare, tapShare, slideFlickShare,
 *     breakCount,          // break notes in the chart
 *   }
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

  const { notesPerSecond, peakIn2s, minSameLaneGapMs, maxConcurrent, breakCount } = summary;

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
  if (summary.slideFlickShare > budget.slideFlickShareMax) {
    findings.push(
      `${difficulty}: slideFlickShare is ${pct(summary.slideFlickShare)}, above the tier's ceiling ` +
        `${pct(budget.slideFlickShareMax)} — too much of the chart is a demanding gesture`,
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
 * Every way a chart's row timeline breaks the tier's row-count policy — decision 6.
 *
 * The format's own rules (opens at 0, strictly increasing, no repeated count, counts inside
 * `ROW_COUNT_MIN…ROW_COUNT_MAX`) are `chart.ts#parseRows`'s and are **not** repeated here: this is
 * the policy on top of the format, so a finding means "legal chart, wrong policy".
 *
 * The rules, and why the asymmetry between them is deliberate:
 *
 *   * an **increase** adds exactly one row, because the gesture is a single up swipe and nothing in
 *     the design says one swipe may add several rows;
 *   * a **decrease** may be any size at a section boundary. That is the reading the placeholder
 *     takes from the design doc, which describes compression on a *missed up slide* and says
 *     nothing about a down one — so contracting in one step invents nothing.
 *
 * @param {{difficulty: string, rows: Array<{timeMs: number, count: number}>}} summary
 * @returns {string[]} one-line findings, empty when the timeline obeys the policy
 */
export function checkRowPolicy(summary) {
  if (summary === null || typeof summary !== 'object') {
    return [`a row timeline summary is ${describe(summary)}, not an object`];
  }
  const { difficulty, rows } = summary;
  if (!DIFFICULTIES.includes(difficulty)) {
    return [`a row timeline summary has difficulty ${describe(difficulty)}, expected one of ${DIFFICULTIES.join(', ')}`];
  }
  if (!Array.isArray(rows)) {
    return [`${difficulty}: rows is ${describe(rows)}, not an array`];
  }

  const policy = ROW_POLICY[difficulty];
  const findings = [];

  if (policy.constant) {
    if (rows.length !== 1) {
      findings.push(
        `${difficulty}: the row timeline has ${rows.length} changes; this tier ships a constant timeline ` +
          '(exactly one change, at 0 ms) so the mechanic is never demanded',
      );
      return findings;
    }
    if (rows[0].timeMs !== 0) {
      findings.push(
        `${difficulty}: the constant timeline is at ${describe(rows[0].timeMs)} ms; it must open at 0 ms`,
      );
    }
    if (rows[0].count !== policy.count) {
      findings.push(
        `${difficulty}: the constant timeline pins ${describe(rows[0].count)} rows, not the policy's ` +
          `${describe(policy.count)}`,
      );
    }
    return findings;
  }

  // hard / expert: a timeline is allowed, and if present it must be claimable one step at a time.
  if (rows.length === 0) {
    findings.push(
      `${difficulty}: rows is empty, which means the default count for the whole song — state the tier's ` +
        'opening count as one change at 0 ms so the chart says what it means',
    );
    return findings;
  }

  for (let index = 1; index < rows.length; index += 1) {
    const previous = rows[index - 1];
    const change = rows[index];
    const spacingMs = change.timeMs - previous.timeMs;
    if (spacingMs < ROW_CHANGE_MIN_SPACING_MS) {
      findings.push(
        `${difficulty}: rows[${index}] is ${describe(spacingMs)} ms after rows[${index - 1}] at ` +
          `${previous.timeMs} ms; changes must be at least ${ROW_CHANGE_MIN_SPACING_MS} ms apart ` +
          '(a claim window is 700 ms long and would overlap)',
      );
    }
    const step = change.count - previous.count;
    if (step > ROW_INCREASE_STEP) {
      findings.push(
        `${difficulty}: rows[${index}] raises the count by ${describe(step)} rows in one change; ` +
          'an increase is one row per swipe',
      );
    }
  }

  return findings;
}
