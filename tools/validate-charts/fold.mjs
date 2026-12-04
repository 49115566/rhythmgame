#!/usr/bin/env node
// What a missed lane change costs — the fold measurement — phase 5, milestone 2.
//
//   node tools/validate-charts/fold.mjs --self-test        the fold's algebra, over the 49 reachable sets
//   node tools/validate-charts/fold.mjs --chart <file>     measure one committed chart
//
// # What this measures, and why it is a module
//
// A player who misses a lane change does not get a smaller chart — they get the **same** chart with
// every note on a lane that is no longer open folded onto the nearest open lane they do have
// (`lanes.ts#foldLane`, §3.3). That is not unplayable, but it is a real cost, and the size of the
// cost is not obvious from the authored chart. Two numbers say it:
//
//   * the **worst same-lane gap** — the smallest `next.timeMs − (previous.timeMs + previous.durationMs)`
//     over consecutive notes that share a lane after folding. Negative means a hold's body is still
//     ringing when the next note arrives in that lane;
//   * **holdOverlaps** — how many pairs are negative. A lane has one target, so a note landing inside
//     a ringing hold shares that target with the holding finger: ambiguous rather than unplayable,
//     because `holdPointers` keeps the holding finger out of the way and a second pointer can claim
//     the incoming note. Saying so is more useful than calling it "harder".
//
// # The sets it measures at — phase 5's whole change
//
// Until this milestone the report was over row *counts*: 2 through 6, folding onto the middle lane.
// Schema v3 has no row timeline, and the game's fold is not a count at all — it is nearest open lane
// on the authored lane's side. So the measurement is now reported for **every lane set a player can
// be stuck in**: §4.3 keeps one to three lanes open per side, so the reachable sets are the
// (left, right) pairs with one to three lanes each — **49** of them, enumerated below in a fixed order
// so two runs of the report are byte-identical. A player can miss any arc, so any of the 49 is a set
// they can be holding when the next note arrives, and a later arc cannot retroactively help notes
// already folded.
//
// # The mirrors, and why they are here rather than imported
//
// `foldLane`, `LANE_SIDES` and the six hit-target centres are `lyra/src/game/lanes.ts`'s and
// `geometry.ts`'s, restated below for the reason `budget.mjs`'s header measures: a `.mjs` under
// `tools/` cannot import a `.ts` file on plain `node`. Node 24 strips types but does not resolve the
// extensionless relative imports (`lanes.ts` imports `./geometry`) or `@/…` aliases
// (`@/assets/types`), so:
//
//   $ node -e "import('./lyra/src/game/lanes.ts')"
//   Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/lyra/src/game/geometry'
//
// Three facts about the copies, each of which is why the code below looks the way it does:
//
//   * **Only the induced ordering of distances matters, never the magnitudes.** `nearestOn` compares
//     `hypot` distances between target centres and picks a strictly-smaller winner in `LANE_ORDER`
//     order. Any layout whose six targets stand in the same relative order would produce the same 49
//     folds; the report never prints a distance. That is what makes the restatement safe to hold at
//     the reference layout (1600 × 1000) while the game folds at the device's own width.
//   * **The first caller that can import both is the cross-check.** `lyra/scripts/validate-charts.ts`
//     runs under `tsx`, so its `--self-test` compares `fold.mjs#foldLane` with
//     `lanes.ts#foldLane(id, set, LANES)` for all 6 authored lanes × 49 sets, and requires identical
//     answers. That is the assertion `chart-format.md` §9 and `budget.mjs`'s header place in this
//     milestone, and it is the only thing that can catch a tuning edit which moves `targetInset` and
//     silently changes the game's fold without changing this report's.
//   * **The second oracle is the sixteen charts themselves.** `charts:check` prints this report for
//     every chart that moves its lanes (§5.3), so from milestone 3 the measurement exists sixteen
//     times over on data the validator owns. That is what replaces the placeholder's published fold
//     table, which phase 3 deleted the chart for.
//
// The row-count mirrors this file used to carry — `ROW_COUNT_MIN`/`MAX`/`DEFAULT`, `middleLaneOf`,
// `compressLane`, `rowCountAt` — are gone with the row timeline. `laneInvariantFindings` in
// `lanes.ts` is the validator's other lane check, and it is *not* mirrored here: it is TypeScript
// and the validator imports it directly.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AssetAssertionError, assert, describe, formatUnknown } from '../lib/assert.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');

/* -------------------------------------------------------------------------- */
/* The lane table — geometry.ts, in JS                                        */
/* -------------------------------------------------------------------------- */

// The six lanes in `LANE_ORDER` order: the four corners first, then the two edge lanes. Spelled out
// because a `.mjs` cannot import `geometry.ts`, and because every report line has to name the lane
// set a player is stuck with. `chart.test.ts` compares its own copy of this order against the real
// `LANE_ORDER`; here a drift would misname a lane rather than change a number.
export const LANE_ORDER = Object.freeze(['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight', 'left', 'right']);

/**
 * `@/game/geometry.ts#LANE_ORDER.length` — the whole layout, and therefore how many lanes a set may
 * name at most. Derived from `LANE_ORDER` rather than written as a literal, and used below both as
 * the enumeration's outer bound and as the ceiling its shape check reports.
 *
 * Phase 5 milestone 1's `budget.mjs` exports the same number as `LANE_COUNT_MAX`, and `supply.mjs`
 * reads that one: it is the module that answers "how many lanes may an author use" without wanting a
 * fold. Both are mirrors of the one constant, so the agreement worth asserting is against
 * `geometry.ts#LANE_ORDER` itself rather than these numbers against each other — two copies agreeing
 * is not the fact that matters. `validate-charts.ts#runSelfTest` is where that case lives, because it
 * is the only file under `tsx` that can import the game and these mirrors together.
 */
export const LANE_COUNT = LANE_ORDER.length;

/** `@/game/lanes.ts#LANE_SIDES` — `project-description.md` §3.1's table, verbatim. */
export const LANE_SIDES = Object.freeze({
  upperLeft: 'left',
  upperRight: 'right',
  lowerLeft: 'left',
  lowerRight: 'right',
  left: 'left',
  right: 'right',
});

/** `@/game/lanes.ts#LANES_PER_SIDE_MIN` — below one open lane a side has no target at all. */
export const LANES_PER_SIDE_MIN = 1;

/** `@/game/lanes.ts#LANES_PER_SIDE_MAX` — the side's physical maximum, three of six. */
export const LANES_PER_SIDE_MAX = 3;

/**
 * `@/game/geometry.ts#hitTargetCentre(laneById(id))` at the **reference** layout, transcribed.
 *
 * The six numbers are `geometry.test.ts`'s pinned target centres (1600 × 1000, corners inset 195,
 * edge lanes floored at 120), which is the layout every committed chart is authored against. The
 * value of a centre is never printed and never compared — see the header: only the ordering of the
 * distances between them is used.
 */
const REFERENCE_TARGETS = Object.freeze({
  upperLeft: Object.freeze({ x: 225.6829420311339, y: 220.33537272684245 }),
  upperRight: Object.freeze({ x: 1374.317057968866, y: 220.33537272684245 }),
  lowerLeft: Object.freeze({ x: 225.6829420311339, y: 739.6646272731575 }),
  lowerRight: Object.freeze({ x: 1374.317057968866, y: 739.6646272731575 }),
  left: Object.freeze({ x: 168, y: 480 }),
  right: Object.freeze({ x: 1432, y: 480 }),
});

assert(
  LANE_ORDER.every(id => REFERENCE_TARGETS[id] !== undefined && LANE_SIDES[id] !== undefined),
  'tools/validate-charts/fold.mjs',
  'REFERENCE_TARGETS and LANE_SIDES must cover every one of the six lanes in LANE_ORDER',
);

/** The three lanes on `side`, in `LANE_ORDER` order — `lanes.ts#lanesOnSide`, unexported there. */
function lanesOnSide(side) {
  return LANE_ORDER.filter(id => LANE_SIDES[id] === side);
}

/**
 * `@/game/lanes.ts#laneSetOf` — any collection of ids, deduplicated, in `LANE_ORDER` order.
 *
 * The canonical form is load-bearing twice: the enumeration writes each set through this so its
 * printed order is `LANE_ORDER`'s, and the set operations below are `filter`s over `LANE_ORDER`
 * rather than over whatever order a caller happened to hand over.
 */
export function laneSetOf(ids) {
  return LANE_ORDER.filter(id => ids.includes(id));
}

/**
 * `@/game/lanes.ts#nearestOn` — the candidate nearest `lane`, or `null` when there are none.
 *
 * Ties are real, not float noise: folding `left` onto `{upperLeft, lowerLeft}` is an exact tie, since
 * the two corner targets mirror about the layout's horizontal axis and `left`'s target sits on it.
 * The candidates are therefore iterated in **`LANE_ORDER` order** and a candidate wins only on a
 * **strictly** smaller distance, which makes `LANE_ORDER` the tie-break with no epsilon and no
 * dependence on the caller's list order.
 */
export function nearestOn(lane, candidates) {
  if (candidates.length === 0) return null;

  const origin = REFERENCE_TARGETS[lane];
  let best = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const id of LANE_ORDER) {
    if (!candidates.includes(id)) continue;
    const centre = REFERENCE_TARGETS[id];
    const distance = Math.hypot(centre.x - origin.x, centre.y - origin.y);
    if (distance < bestDistance) {
      best = id;
      bestDistance = distance;
    }
  }

  return best;
}

/**
 * `@/game/lanes.ts#foldLane` — an authored lane folded into the lanes that are actually live.
 *
 * The rule, in the order the branches are written (the order is the specification):
 *
 * 1. **`live` is empty** → `LANE_ORDER[0]`. The total-function fallback: no validated model empties a
 *    side, so this is unreachable for a committed chart, and a caller that hands over no lanes gets
 *    an answer rather than `undefined`.
 * 2. **Identity** — `authored` is live → `authored`. Written first because it is what makes the fold
 *    **idempotent**, which is what makes a re-resolve or a replayed frame a no-op on the picture.
 * 3. **Nearest open lane on the same side** — §3.3's rule, and the one every reachable fold here
 *    takes, because `live` always has one to three lanes on the authored lane's side.
 * 4. **Nearest open lane anywhere** — §3.3's cross-side branch. A total-function fallback, and
 *    **unreachable** for any set this module measures: 49 sets all keep a lane on each side.
 * 5. Otherwise `LANE_ORDER[0]`: unreachable, and answering a lane rather than throwing keeps the
 *    function total for a hand-built set that violates §4.3.
 *
 * Branch 3 is what the milestone's algebra self-test calls "a fold never moves a note across the
 * centre" — the property the row-count fold (`compressLane`) never had, because a count could not
 * express a side.
 *
 * @param {string} authored a lane id
 * @param {readonly string[]} live the open lanes
 * @returns {string} one of the six lane ids
 */
export function foldLane(authored, live) {
  if (live.length === 0) return LANE_ORDER[0];
  if (live.includes(authored)) return authored;

  const side = LANE_SIDES[authored];
  const sameSide = nearestOn(
    authored,
    live.filter(id => LANE_SIDES[id] === side),
  );
  if (sameSide !== null) return sameSide;

  const anywhere = nearestOn(authored, live);
  if (anywhere !== null) return anywhere;

  return LANE_ORDER[0];
}

/* -------------------------------------------------------------------------- */
/* The reachable lane sets — §4.3's one to three lanes a side                 */
/* -------------------------------------------------------------------------- */

/** A side's non-empty lane subsets of 1–3 lanes, in `LANE_ORDER` index order, lexicographically. */
function subsetsOfSide(side) {
  const ids = lanesOnSide(side);
  const subsets = [];

  for (let mask = 1; mask < 1 << ids.length; mask += 1) {
    const subset = ids.filter((_, index) => (mask & (1 << index)) !== 0);
    if (subset.length < LANES_PER_SIDE_MIN || subset.length > LANES_PER_SIDE_MAX) continue;
    subsets.push(subset);
  }

  // Lexicographic over the `LANE_ORDER` indices, with the shorter tuple first where one is a prefix:
  // `[0] < [0,1] < [0,1,2] < [0,2] < [1] …`. Written out rather than relying on `mask` order, which
  // interleaves sizes and would make the report's row order an artefact of bit counting.
  return subsets.sort((a, b) => {
    for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
      const delta = LANE_ORDER.indexOf(a[index]) - LANE_ORDER.indexOf(b[index]);
      if (delta !== 0) return delta;
    }
    return a.length - b.length;
  });
}

const LEFT_SUBSETS = Object.freeze(subsetsOfSide('left'));
const RIGHT_SUBSETS = Object.freeze(subsetsOfSide('right'));

/**
 * Every lane set a player can be stuck in, in a fixed order — the report's 49 rows.
 *
 * Enumerated by **total size (2…6), then left size (1…3), then each side's subsets
 * lexicographically**, and each set is written through `laneSetOf` so the ids inside it are in
 * `LANE_ORDER` order. The order is the specification of the report's byte-stability: two runs, and
 * two machines, print the same 49 rows in the same order.
 *
 * Every (left, right) pair with one to three lanes a side is reachable, because §4.3 lets a chart
 * close a lane down to one a side and no arc ever runs across the centre — so a player who misses
 * arcs can hold any of them when a note arrives.
 *
 * @returns {string[][]} 49 lane sets, each a `LaneSet` in `LANE_ORDER` order
 */
export function reachableLaneSets() {
  const sets = [];

  for (let size = LANES_PER_SIDE_MIN * 2; size <= LANE_COUNT; size += 1) {
    for (let leftSize = LANES_PER_SIDE_MIN; leftSize <= LANES_PER_SIDE_MAX; leftSize += 1) {
      const rightSize = size - leftSize;
      if (rightSize < LANES_PER_SIDE_MIN || rightSize > LANES_PER_SIDE_MAX) continue;
      for (const left of LEFT_SUBSETS) {
        if (left.length !== leftSize) continue;
        for (const right of RIGHT_SUBSETS) {
          if (right.length !== rightSize) continue;
          sets.push(laneSetOf([...left, ...right]));
        }
      }
    }
  }

  return sets;
}

/**
 * How many lane sets the report has, derived rather than written as a literal.
 *
 * The arithmetic closes as `Σ_{l,r} C(3,l)·C(3,r) = (2³−1)² = 49`, which the self-test asserts against
 * the enumeration's own length so the two cannot drift.
 */
export const LANE_SET_COUNT = reachableLaneSets().length;

/* -------------------------------------------------------------------------- */
/* The measurement                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Fold a chart at every reachable lane set and measure what the player is left with.
 *
 * `notes` are chart notes (`{timeMs, lane, type, durationMs?}`). Nothing is mutated, and the
 * function reads no file and no clock, so both the validator and a self-test can drive it with an
 * in-memory chart.
 *
 * One entry per set, in `reachableLaneSets()` order:
 *
 *   live          the open lanes, `LANE_ORDER` order
 *   left / right  the set's lanes per side — what `describeFold` labels the row with
 *   worstGapMs    the smallest gap after folding; `Infinity` when the fold leaves no same-lane pair
 *   worst         a label naming the pair that produced it, or `null`
 *   holdOverlaps  how many pairs have a negative gap
 *   sameInstant   how many pairs land on exactly one instant (a folded collision, not a chart one —
 *                 `parseChart` forbids two notes at one time, so this counts notes the *fold* stacked)
 *
 * Three things a reader should know before trusting a number here:
 *
 *   * **A `break` note is skipped.** It is drawn at the playfield centre, its lane carries no
 *     position, and folding it onto a lane would be a collision that cannot happen.
 *   * **A `laneChange` is folded at its head only.** §4.6's refold (`lanes.ts#refoldChange`) repairs
 *     an arc's *endpoints* for the player who missed the arc before it; this measurement is about the
 *     notes, so it folds the lane the note is pressed on and leaves `toLane` alone.
 *   * **A `laneChange`'s `durationMs` counts as occupancy**, exactly as it does in
 *     `sameLaneFindings` — an arc holds its lane for its own length, so the two measurements stay
 *     comparable. The cost is that a fold can read worse than a player's experience of an arc whose
 *     lane closed; that is deliberate, and it is the same convention the rule uses.
 *
 * @param {Array<{timeMs: number, lane: string, type: string, durationMs?: number}>} notes
 * @returns {Array<{live: string[], left: string[], right: string[], worstGapMs: number, worst: string | null,
 *                  holdOverlaps: number, sameInstant: number}>}
 */
export function foldReport(notes) {
  assert(Array.isArray(notes), 'fold', `notes is ${describe(notes)}, not an array`);

  const report = [];

  for (const live of reachableLaneSets()) {
    const byLane = new Map();
    for (const note of notes) {
      if (note.type === 'break') continue;
      const lane = foldLane(note.lane, live);
      if (!byLane.has(lane)) byLane.set(lane, []);
      byLane.get(lane).push(note);
    }

    let worstGapMs = Number.POSITIVE_INFINITY;
    let worst = null;
    let holdOverlaps = 0;
    let sameInstant = 0;
    // Lane order, then time order within a lane, so the report is byte-identical between runs: a
    // `Map`'s insertion order follows `notes`' order, which is the chart's own file order and total.
    for (const lane of LANE_ORDER.filter(id => byLane.has(id))) {
      const inLane = byLane.get(lane);
      for (let k = 1; k < inLane.length; k += 1) {
        const previous = inLane[k - 1];
        const current = inLane[k];
        const previousEnd = previous.timeMs + (previous.durationMs ?? 0);
        const gap = current.timeMs - previousEnd;
        if (gap < worstGapMs) {
          worstGapMs = gap;
          worst = `${lane}: ${previous.type} @ ${previous.timeMs} → ${current.type} @ ${current.timeMs}`;
        }
        if (gap < 0) holdOverlaps += 1;
        if (current.timeMs === previous.timeMs) sameInstant += 1;
      }
    }

    report.push({
      live,
      left: live.filter(id => LANE_SIDES[id] === 'left'),
      right: live.filter(id => LANE_SIDES[id] === 'right'),
      worstGapMs,
      worst,
      holdOverlaps,
      sameInstant,
    });
  }

  return report;
}

/**
 * The authoring consequence, one line per set — what the validator's report prints.
 *
 * `fold.mjs` measures; this says what the measurement means, in the words the phase's evidence
 * needs: whether the fold is clean (no negative gap at all), costly, or a stacked collision at one
 * instant. The label is the lane set — `upperLeft+left | upperRight` — because in v3 that is what the
 * player is stuck with, where a row count used to be.
 */
export function describeFold(entry) {
  const label = `${entry.left.join('+')} | ${entry.right.join('+')}`;

  if (!Number.isFinite(entry.worstGapMs)) {
    return `${label}: no two notes share a lane after folding`;
  }
  const head = `${label}: worst gap ${entry.worstGapMs} ms (${entry.worst ?? 'no pair'})`;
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

/** Read one chart file and check the two fields this module needs, before measuring it. */
function chartAt(file) {
  const chart = readJson(file);
  assert(
    Array.isArray(chart.lanes),
    file,
    `has lanes ${describe(chart.lanes)}, not an array — the fold measures lane sets (schema v3), ` +
      'and a v2 chart carries a row timeline instead',
  );
  assert(
    Array.isArray(chart.notes) && chart.notes.length > 0,
    file,
    `has ${describe(chart.notes)}, so there is nothing to fold`,
  );
  return chart;
}

/* -------------------------------------------------------------------------- */
/* The algebra self-test                                                      */
/* -------------------------------------------------------------------------- */

/**
 * The fold's own algebra, independent of any chart — the four properties that matter.
 *
 * Each is over all 6 authored lanes × 49 reachable sets: **294 cases per property**.
 *
 *   totality       the answer is always one of the six ids — `foldLane` never returns `undefined`
 *   idempotence    `fold(fold(l, L), L) === fold(l, L)` — a re-resolve or a replayed frame is a no-op
 *   folded-open    the answer is in `live` — a fold cannot land on a lane the player does not have
 *   same-side      the answer is on the authored lane's side — **a fold never moves a note across the
 *                  centre**, which is the property `compressLane` never had, since a count cannot
 *                  express a side
 *
 * Plus the enumeration's own shape: 49 sets, each with one to three lanes a side, no two equal, and
 * every set written in `LANE_ORDER` order.
 *
 * @returns {string[]} one finding per broken property, empty when every one holds
 */
export function selfTestFold() {
  const findings = [];
  const sets = reachableLaneSets();

  if (sets.length !== LANE_SET_COUNT) {
    findings.push(`reachableLaneSets() returned ${sets.length} sets but LANE_SET_COUNT is ${LANE_SET_COUNT}`);
  }
  if (LANE_SET_COUNT !== (2 ** LANES_PER_SIDE_MAX - 1) ** 2) {
    findings.push(
      `LANE_SET_COUNT is ${LANE_SET_COUNT}, but (2^${LANES_PER_SIDE_MAX} − 1)^2 is ` +
        `${(2 ** LANES_PER_SIDE_MAX - 1) ** 2} — the enumeration does not cover every (left, right) pair`,
    );
  }

  const seen = new Set();
  for (const live of sets) {
    const label = live.join('+');
    if (seen.has(label)) findings.push(`the set ${label} is enumerated twice`);
    seen.add(label);

    for (const side of ['left', 'right']) {
      const count = live.filter(id => LANE_SIDES[id] === side).length;
      if (count < LANES_PER_SIDE_MIN || count > LANES_PER_SIDE_MAX) {
        findings.push(`the set ${label} has ${count} ${side} lane(s), outside 1–3`);
      }
    }
    if (live.length < LANES_PER_SIDE_MIN * 2 || live.length > LANE_COUNT) {
      findings.push(`the set ${label} has ${live.length} lanes, outside 2–${LANE_COUNT}`);
    }
    if (live.join(',') !== laneSetOf(live).join(',')) {
      findings.push(`the set ${label} is not in LANE_ORDER order`);
    }
  }

  for (const authored of LANE_ORDER) {
    for (const live of sets) {
      const once = foldLane(authored, live);
      const label = `${authored} into ${live.join('+')}`;

      if (!LANE_ORDER.includes(once)) {
        findings.push(`foldLane(${label}) is ${describe(once)}, not one of the six lane ids`);
        continue;
      }
      if (foldLane(once, live) !== once) {
        findings.push(`foldLane is not idempotent: ${label} is ${once}, which folds again to ${foldLane(once, live)}`);
      }
      if (!live.includes(once)) {
        findings.push(`foldLane(${label}) is ${once}, which is not in the live set — a fold must land on an open lane`);
      }
      if (LANE_SIDES[once] !== LANE_SIDES[authored]) {
        findings.push(
          `foldLane(${label}) is ${once}, on the ${LANE_SIDES[once]} side, while ${authored} is on the ` +
            `${LANE_SIDES[authored]} side — a fold never crosses the centre`,
        );
      }
    }
  }

  return findings;
}

/* -------------------------------------------------------------------------- */
/* CLI                                                                        */
/* -------------------------------------------------------------------------- */

const PROPERTIES = ['totality', 'idempotence', 'the folded lane is open', 'no fold crosses the centre'];

const USAGE = 'usage: node tools/validate-charts/fold.mjs [--self-test | --chart <chart.json>]';

function runSelfTest() {
  const findings = selfTestFold();

  for (const finding of findings) console.log(`  FAIL ${finding}`);
  if (findings.length === 0) {
    for (const property of PROPERTIES) {
      console.log(`  ok   ${property} — over 6 lanes × ${LANE_SET_COUNT} reachable sets`);
    }
    console.log(`  ok   the enumeration is ${LANE_SET_COUNT} distinct sets, 1–3 lanes a side, in LANE_ORDER order`);
  }

  return findings.length === 0 ? 0 : 1;
}

function runChart(file) {
  const absolute = path.resolve(process.cwd(), file);
  const chart = chartAt(absolute);
  const header = `${describe(chart.songId)} ${describe(chart.difficulty)}`;
  const arcs = Array.isArray(chart.notes) ? chart.notes.filter(note => note.type === 'laneChange') : [];
  const opening = laneSetOf(chart.lanes);

  console.log(`${path.relative(REPO_ROOT, absolute)} (${header})`);
  console.log(
    `  ${chart.notes.length} notes, ${arcs.length} lane change(s), opening ${opening.join('+')} ` +
      `(${chart.lanes.length} lanes)`,
  );
  for (const entry of foldReport(chart.notes)) {
    const mark = entry.live.join('+') === opening.join('+') ? '  ← the chart\'s own opening set' : '';
    console.log(`  · ${describeFold(entry)}${mark}`);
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
    console.error(USAGE);
    return 2;
  }
  if (selfTest && chartIndex >= 0) {
    console.error('charts:fold — --self-test and --chart are different runs; pick one');
    return 2;
  }
  if (!selfTest && chartIndex < 0) {
    console.error('charts:fold — nothing to do');
    console.error(USAGE);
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
