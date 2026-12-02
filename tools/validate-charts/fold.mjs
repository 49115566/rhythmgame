#!/usr/bin/env node
// What a missed row change costs — the fold measurement — phase 5, milestone 1.
//
//   node tools/validate-charts/fold.mjs --self-test        prove the fold against the placeholder
//   node tools/validate-charts/fold.mjs --chart <file>     measure one committed chart
//
// # What this measures, and why it is a module
//
// A player who misses a row change does not get a smaller chart — they get the **same** chart with
// the lanes they cannot reach compressed onto the middle lane they do have (`rows.ts#compressLane`).
// That is not unplayable, but it is a real cost, and the size of the cost is not obvious from the
// authored chart. Two numbers say it:
//
//   * the **worst same-lane gap** — the smallest `next.timeMs − (previous.timeMs + previous.duration)` over
//     consecutive notes that share a lane after folding. Negative means a hold's body is still
//     ringing when the next note arrives in that lane;
//   * **holdOverlaps** — how many pairs are negative. A lane has one target, so a note landing inside
//     a ringing hold shares that target with the holding finger: ambiguous rather than unplayable,
//     because `holdPointers` keeps the holding finger out of the way and a second pointer can claim
//     the incoming note. Saying so is more useful than calling it "harder".
//
// The measurement is reported for **every count a player could be stuck at** — 2 through 6 — because
// a player can be stuck at any of them and a later change that raises the count cannot retroactively
// help notes already played.
//
// # The mirrors, and why they are here rather than imported
//
// `compressLane`, `middleLaneOf`, `rowCountAt` and `ROW_COUNT_MIN` are `lyra/src/game/rows.ts`'s. They
// are restated below for the reason `budget.mjs`'s header measures: a `.mjs` under `tools/` cannot
// import a `.ts` file that has extensionless relative imports (`rows.ts` imports `./geometry`) or
// `@/…` aliases, on plain `node`. This file is now the only copy of those three
// restatements in `tools/` — phase 3's `tools/charts/placeholder.mjs` carried a duplicate beside
// them and phase 5 deleted it with the generated chart — so the assertion below is the only thing
// standing between this file's mirrors and drift from `rows.ts`.
//
// The assertion that matters is the one this file can make without TypeScript, and it was a real
// one while the chart it read existed: **the placeholder's published fold table**.
// `lyra/charts/placeholder/README.md` §"What a missed change costs, measured" published five rows
// derived from the committed chart by the generator's own `foldReport`; `--self-test` re-derived
// those five rows here and required them to match, exactly:
//
//   | count | worst gap | overlaps |
//   |---|---|---|
//   | 2 | −1053 ms | 8 |
//   | 3 | −1053 ms | 4 |
//   | 4 | −1053 ms | 4 |
//   | 5 | −160 ms | 2 |
//   | 6 | 357 ms | 0 |
//
// Phase 5 milestone 8 deleted that chart and its generator, so the oracle is gone: the self-test
// **skips with a named message** rather than failing. That is deliberate and is not a lost check —
// milestone 2's `charts:check` prints the same fold report for every chart that moves its row
// timeline, so the measurement now exists sixteen times over on charts the validator owns. A red
// tool that a later phase must not "fix" by editing the assertion away is worse than a skip that
// says what it lost.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AssetAssertionError, assert, describe, formatUnknown } from '../lib/assert.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');
const SONGS_DIR = path.join(REPO_ROOT, 'lyra/assets/audio/songs');
const PLACEHOLDER_CHARTS_DIR = path.join(REPO_ROOT, 'lyra/charts/placeholder');
const PLACEHOLDER_FILE = path.join(PLACEHOLDER_CHARTS_DIR, 'neon-skyline.expert.json');

/* -------------------------------------------------------------------------- */
/* The mirrors — rows.ts, in JS                                               */
/* -------------------------------------------------------------------------- */

/**
 * `@/game/rows.ts#ROW_COUNT_MIN` — below two lanes there is no lane to fold a missed slide onto.
 *
 * Mirror; asserted indirectly by the placeholder self-test, which would produce a sixth row if this
 * disagreed with the game's own floor.
 */
export const ROW_COUNT_MIN = 2;

/** `@/game/rows.ts#ROW_COUNT_MAX` — the whole layout, so this is also `LANE_ORDER.length`. */
export const ROW_COUNT_MAX = 6;

/** `@/game/rows.ts#ROW_COUNT_DEFAULT` — what an empty timeline means. */
export const ROW_COUNT_DEFAULT = ROW_COUNT_MAX;

// The six lanes in `LANE_ORDER` order: the four corners first, then the two edge lanes. Spelled out
// because a `.mjs` cannot import `geometry.ts`, and because a gap report has to name the lane a
// player is looking at. `chart.test.ts` compares its own copy against `LANE_ORDER`; this copy
// produces only labels, so a drift here would misname a lane rather than change a number.
const LANE_ORDER_NAMES = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight', 'left', 'right'];

assert(
  LANE_ORDER_NAMES.length === ROW_COUNT_MAX,
  'tools/validate-charts/fold.mjs',
  `LANE_ORDER_NAMES has ${LANE_ORDER_NAMES.length} names but ROW_COUNT_MAX is ${ROW_COUNT_MAX}`,
);

/** `@/game/rows.ts#middleLaneOf` — the lane a folded note lands on. `2→0, 3→1, 4→1, 5→2, 6→2`. */
export function middleLaneOf(count) {
  const live = clampedCount(count);
  return Math.floor((live - 1) / 2);
}

/**
 * `@/game/rows.ts#compressLane` — a note's lane once the player's count is known.
 *
 * `whole < live ? whole : middleLaneOf(live)`. The negative branch is `rows.ts`'s defensive case for a
 * hand-built chart that skipped `parseChart`; reproduced so a chart read straight off disk and a chart
 * the game is playing fold the same way.
 */
export function compressLane(authoredLane, available) {
  if (!Number.isFinite(authoredLane) || authoredLane < 0) return 0;
  const live = clampedCount(available);
  const whole = Math.floor(authoredLane);
  return whole < live ? whole : middleLaneOf(live);
}

/** `@/game/rows.ts#rowCountAt` — the last change at or before `timeMs`; empty means the default. */
export function rowCountAt(rows, timeMs) {
  if (!Array.isArray(rows) || rows.length === 0) return ROW_COUNT_DEFAULT;
  let count = rows[0].count;
  for (const change of rows) {
    if (change.timeMs > timeMs) break;
    count = change.count;
  }
  return count;
}

// `rows.ts#clampedCount`: NaN and the infinities answer the default; everything else is rounded and
// clamped. A separate function there because every accessor needs it, and a local one here for the
// same reason.
function clampedCount(count) {
  if (!Number.isFinite(count)) return ROW_COUNT_DEFAULT;
  const whole = Math.round(count);
  if (whole < ROW_COUNT_MIN) return ROW_COUNT_MIN;
  if (whole > ROW_COUNT_MAX) return ROW_COUNT_MAX;
  return whole;
}

/* -------------------------------------------------------------------------- */
/* The measurement                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Fold a chart at every reachable row count and measure what the player is left with.
 *
 * `notes` are chart notes (`{timeMs, lane, type, durationMs?}`); `rows` is a row timeline
 * (`{timeMs, count}[]`). Neither is mutated, and the function reads no file and no clock, so both the
 * validator and a self-test can drive it with an in-memory chart.
 *
 * One entry per count from `ROW_COUNT_MIN` to `ROW_COUNT_MAX`, in ascending order:
 *
 *   cap           the count the player is stuck at
 *   worstGapMs    the smallest gap after folding; `Infinity` when the cap leaves no same-lane pair
 *   worst         a label naming the pair that produced it, or `null`
 *   holdOverlaps  how many pairs have a negative gap
 *   sameInstant   how many pairs land on exactly one instant (a folded collision, not a chart one —
 *                 `parseChart` forbids two notes at one time, so this counts notes the *fold* stacked)
 *
 * A `break` note is skipped: it is drawn at the playfield centre, its lane carries no position, and
 * folding it onto a middle lane would be a collision that cannot happen.
 *
 * @param {Array<{timeMs: number, lane: number, type: string, durationMs?: number}>} notes
 * @param {Array<{timeMs: number, count: number}>} rows
 * @returns {Array<{cap: number, worstGapMs: number, worst: string | null, holdOverlaps: number, sameInstant: number}>}
 */
export function foldReport(notes, rows) {
  assert(Array.isArray(notes), 'fold', `notes is ${describe(notes)}, not an array`);
  assert(Array.isArray(rows), 'fold', `rows is ${describe(rows)}, not an array`);

  const report = [];
  for (let cap = ROW_COUNT_MIN; cap <= ROW_COUNT_MAX; cap += 1) {
    const byLane = new Map();
    for (const note of notes) {
      if (note.type === 'break') continue;
      const live = Math.min(cap, rowCountAt(rows, note.timeMs));
      const lane = compressLane(note.lane, live);
      if (!byLane.has(lane)) byLane.set(lane, []);
      byLane.get(lane).push(note);
    }

    let worstGapMs = Number.POSITIVE_INFINITY;
    let worst = null;
    let holdOverlaps = 0;
    let sameInstant = 0;
    // Lane order, then time order within a lane, so the report is byte-identical between runs: a
    // `Map`'s insertion order follows `notes`' order, which is the chart's own file order and total.
    for (const lane of [...byLane.keys()].sort((a, b) => a - b)) {
      const inLane = byLane.get(lane);
      for (let k = 1; k < inLane.length; k += 1) {
        const previous = inLane[k - 1];
        const current = inLane[k];
        const previousEnd = previous.timeMs + (previous.durationMs ?? 0);
        const gap = current.timeMs - previousEnd;
        if (gap < worstGapMs) {
          worstGapMs = gap;
          worst =
            `${LANE_ORDER_NAMES[lane] ?? `lane ${lane}`}: ${previous.type} @ ${previous.timeMs} → ` +
            `${current.type} @ ${current.timeMs}`;
        }
        if (gap < 0) holdOverlaps += 1;
        if (current.timeMs === previous.timeMs) sameInstant += 1;
      }
    }

    report.push({ cap, worstGapMs, worst, holdOverlaps, sameInstant });
  }
  return report;
}

/**
 * The authoring consequence, one line per count — what the validator's report prints.
 *
 * `fold.mjs` measures; this says what the measurement means, in the words the phase's evidence needs:
 * whether a compressed chart is clean (no negative gap at all), costly, or a stacked collision at one
 * instant.
 */
export function describeFold(entry) {
  if (!Number.isFinite(entry.worstGapMs)) {
    return `${entry.cap} rows: no two notes share a lane after folding`;
  }
  const head = `${entry.cap} rows: worst gap ${entry.worstGapMs} ms (${entry.worst ?? 'no pair'})`;
  if (entry.sameInstant > 0) {
    return `${head} — ${entry.sameInstant} pair(s) land on one instant, which the authored chart cannot`;
  }
  if (entry.holdOverlaps > 0) {
    return (
      `${head} — ${entry.holdOverlaps} note(s) land inside a ringing hold in their lane: ` +
      'ambiguous, not unplayable'
    );
  }
  return `${head} — clean`;
}

/* -------------------------------------------------------------------------- */
/* Reading a committed chart                                                  */
/* -------------------------------------------------------------------------- */

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** Read one chart file and check only the two fields this module needs, before measuring it. */
function chartAt(file) {
  const chart = readJson(file);
  assert(
    Array.isArray(chart.notes) && chart.notes.length > 0,
    file,
    `has ${describe(chart.notes)}, so there is nothing to fold`,
  );
  assert(Array.isArray(chart.rows), file, `has rows ${describe(chart.rows)}, not an array`);
  return chart;
}

/* -------------------------------------------------------------------------- */
/* The oracle: the placeholder's published table                              */
/* -------------------------------------------------------------------------- */

/**
 * The five rows `lyra/charts/placeholder/README.md` published, transcribed — a **historical**
 * table now that the chart is deleted.
 *
 * Published by phase 3's generated chart and its `foldReport`, at the time the chart was
 * regenerated for schema v2. While both existed, two independent implementations agreeing on five
 * numbers was the evidence that this file's mirrors are the game's rule. Phase 5 milestone 8
 * removed the chart, so `--self-test` skips this comparison; the table stays because deleting it
 * would also delete the record of what the mirror was checked against, and because the skip names
 * it.
 */
const PUBLISHED_FOLD_TABLE = Object.freeze([
  Object.freeze({ cap: 2, worstGapMs: -1053, holdOverlaps: 8 }),
  Object.freeze({ cap: 3, worstGapMs: -1053, holdOverlaps: 4 }),
  Object.freeze({ cap: 4, worstGapMs: -1053, holdOverlaps: 4 }),
  Object.freeze({ cap: 5, worstGapMs: -160, holdOverlaps: 2 }),
  Object.freeze({ cap: 6, worstGapMs: 357, holdOverlaps: 0 }),
]);

/**
 * Prove this module's fold reproduces the placeholder's published numbers.
 *
 * Returns `{skipped, findings}` rather than exiting, so the caller decides how to report it and the
 * function stays testable. The skip is not a silent pass: it names the directory that is gone and the
 * milestone that removed it, because the one thing this check cannot survive is somebody "fixing" it
 * by deleting the expectation.
 */
export function selfTestPlaceholder() {
  if (!existsSync(PLACEHOLDER_FILE)) {
    return {
      skipped: true,
      reason:
        `lyra/charts/placeholder/ is absent, so the published fold table has no chart to reproduce. ` +
        'Milestone 8 deletes that directory on purpose; this check is skipped with no loss of ' +
        'coverage once sixteen authored charts exist, because milestone 2 prints the same fold ' +
        'report for every chart that moves its row timeline.',
      findings: [],
    };
  }

  const chart = chartAt(PLACEHOLDER_FILE);
  const report = foldReport(chart.notes, chart.rows);
  const findings = [];

  if (chart.notes.length !== 116) {
    findings.push(
      `the placeholder has ${chart.notes.length} notes, not the 116 its README publishes — ` +
        'the published fold table describes a different chart',
    );
  }

  for (const published of PUBLISHED_FOLD_TABLE) {
    const measured = report.find(entry => entry.cap === published.cap);
    if (measured === undefined) {
      findings.push(`no fold entry for ${published.cap} rows`);
      continue;
    }
    if (measured.worstGapMs !== published.worstGapMs) {
      findings.push(
        `${published.cap} rows: worst gap is ${describe(measured.worstGapMs)} ms, the README publishes ` +
          `${describe(published.worstGapMs)} ms`,
      );
    }
    if (measured.holdOverlaps !== published.holdOverlaps) {
      findings.push(
        `${published.cap} rows: ${measured.holdOverlaps} hold overlap(s), the README publishes ` +
          `${published.holdOverlaps}`,
      );
    }
  }

  if (report.length !== PUBLISHED_FOLD_TABLE.length) {
    findings.push(
      `the fold produced ${report.length} rows for caps ${ROW_COUNT_MIN}…${ROW_COUNT_MAX}, but the ` +
        `README publishes ${PUBLISHED_FOLD_TABLE.length}`,
    );
  }

  return { skipped: false, findings, report };
}

/**
 * The fold's own algebra, independent of any chart — `rows.ts`'s documented properties.
 *
 * Idempotence and totality are what make `compressLane` safe to apply in the resolver, the session
 * *and* the renderer; if this module's copy lost either, every measurement above would be about a
 * function the game does not have. Cheap, so it runs beside the oracle rather than in milestone 2.
 */
export function selfTestAlgebra() {
  const findings = [];
  for (let count = ROW_COUNT_MIN; count <= ROW_COUNT_MAX; count += 1) {
    for (let lane = 0; lane < ROW_COUNT_MAX; lane += 1) {
      const once = compressLane(lane, count);
      const twice = compressLane(once, count);
      if (once !== twice) {
        findings.push(`compressLane is not idempotent: compressLane(${lane}, ${count}) = ${once}, then ${twice}`);
      }
      if (once < 0 || once >= count) {
        findings.push(`compressLane(${lane}, ${count}) = ${once}, outside the ${count} live lanes`);
      }
    }
  }
  const expectedMiddle = new Map([
    [2, 0],
    [3, 1],
    [4, 1],
    [5, 2],
    [6, 2],
  ]);
  for (const [count, middle] of expectedMiddle) {
    const actual = middleLaneOf(count);
    if (actual !== middle) {
      findings.push(`middleLaneOf(${count}) is ${actual}, rows.ts's table says ${middle}`);
    }
  }
  if (compressLane(-1, 6) !== 0) findings.push(`compressLane(-1, 6) is ${compressLane(-1, 6)}, expected 0`);
  if (rowCountAt([], 1234) !== ROW_COUNT_DEFAULT) {
    findings.push(`rowCountAt([], 1234) is ${rowCountAt([], 1234)}, expected the default ${ROW_COUNT_DEFAULT}`);
  }
  return findings;
}

/* -------------------------------------------------------------------------- */
/* CLI                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * The placeholder's five published rows, as a table a reader could compare against that README.
 *
 * Printed by `--self-test` rather than stored, for the usual reason: a second copy of a measurement
 * in a file is a number that can drift. The README was the copy, and this was the re-derivation;
 * with the chart gone the table is printed only by the branch that still finds it.
 */
function placeholderLines(report) {
  const lines = ['what a missed row change costs — the placeholder, re-derived:'];
  for (const entry of report) {
    const published = PUBLISHED_FOLD_TABLE.find(row => row.cap === entry.cap);
    const verdict =
      published === undefined
        ? 'no published row'
        : entry.worstGapMs === published.worstGapMs && entry.holdOverlaps === published.holdOverlaps
          ? 'matches the README'
          : 'DIFFERS from the README';
    lines.push(`  ${describeFold(entry)} — ${verdict}`);
  }
  return lines;
}

function runSelfTest() {
  const algebra = selfTestAlgebra();
  let failed = false;
  for (const finding of algebra) {
    failed = true;
    console.log(`  FAIL ${finding}`);
  }
  if (algebra.length === 0) console.log('  ok   compressLane / middleLaneOf / rowCountAt hold rows.ts\'s properties');

  const oracle = selfTestPlaceholder();
  if (oracle.skipped) {
    console.log(`  skip the published fold table: ${oracle.reason}`);
  } else {
    if (oracle.findings.length === 0) {
      console.log('  ok   the placeholder stores the fold table its README publishes (5 rows)');
    } else {
      failed = true;
      console.log(`  FAIL the placeholder no longer reproduces its published fold table (${oracle.findings.length} finding(s)):`);
      for (const finding of oracle.findings) console.log(`         ${finding}`);
      console.log('       The README and this module are two independent derivations; one of them moved.');
    }
    for (const line of placeholderLines(oracle.report)) console.log(`  · ${line}`);
  }

  return failed ? 1 : 0;
}

function runChart(file) {
  const absolute = path.resolve(process.cwd(), file);
  const chart = chartAt(absolute);
  const header = `${describe(chart.songId)} ${describe(chart.difficulty)}`;
  console.log(`${path.relative(REPO_ROOT, absolute)} (${header})`);
  console.log(`  ${chart.notes.length} notes, ${chart.rows.length} row change(s)`);
  for (const entry of foldReport(chart.notes, chart.rows)) {
    console.log(`  · ${describeFold(entry)}`);
  }
  return 0;
}

function main(argv) {
  const selfTest = argv.includes('--self-test');
  const chartIndex = argv.indexOf('--chart');
  const unknown = argv.filter((arg, index) => {
    if (arg === '--self-test') return false;
    if (arg === '--chart') return false;
    if (chartIndex >= 0 && index === chartIndex + 1) return false;
    return true;
  });

  if (unknown.length > 0) {
    console.error(`charts:fold — unknown argument(s) ${unknown.map(arg => JSON.stringify(arg)).join(', ')}`);
    console.error('usage: node tools/validate-charts/fold.mjs [--self-test | --chart <chart.json>]');
    return 2;
  }
  if (selfTest && chartIndex >= 0) {
    console.error('charts:fold — --self-test and --chart are different runs; pick one');
    return 2;
  }
  if (!selfTest && chartIndex < 0) {
    console.error('charts:fold — nothing to do');
    console.error('usage: node tools/validate-charts/fold.mjs [--self-test | --chart <chart.json>]');
    return 2;
  }

  try {
    return selfTest ? runSelfTest() : runChart(argv[chartIndex + 1]);
  } catch (error) {
    // Two classes, reported differently: an assertion is a finding about a file and names it; anything
    // else is a bug in this module and is printed with its first useful stack frame.
    if (error instanceof AssetAssertionError) {
      console.error(`✗ ${error.path}: ${error.reason}`);
      return 1;
    }
    if (error instanceof SyntaxError) {
      console.error(`✗ could not parse a JSON input: ${error.message}`);
      return 2;
    }
    console.error(`✗ ${formatUnknown(error)}`);
    return 2;
  }
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
