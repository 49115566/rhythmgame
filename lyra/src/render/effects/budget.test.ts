/**
 * The effect budget — phase 9, milestone 9.
 *
 * `budget.ts` is pure and `EffectsLayer.tsx` cannot be imported by a Node test, so this file is the
 * milestone's whole machine-checkable surface. What it can honestly prove is the class of thing a
 * diff cannot show and a phone will:
 *
 * 1. **The slot count has a derivation, and the derivation is measured.** The sixteen committed
 *    charts are read and the peak number of notes inside one `BURST_LIFETIME_MS` window is
 *    recomputed here. `EFFECT_BUDGET.burstSlots` must equal `burstSlotsFor(thatPeak)`. This is the
 *    assertion that makes the constant a decision rather than a round number, and it fails loudly
 *    the moment a chart is re-authored denser.
 * 2. **The misleading metric is asserted, so no one re-derives from it.** `charts:check`'s
 *    `maxConcurrent` — an edge sweep over sustained holds — is **1 on every shipped chart**. A
 *    budget set from it would be two slots. The test pins both numbers, so the trap is documented
 *    rather than re-discovered.
 * 3. **Timing slop is covered, and it is bigger than the nominal peak.** Judgements land anywhere
 *    inside a tier's `bad` window, so bursts can overlap more than note times suggest. Swept
 *    pessimistically the worst chart puts 7 live at once, and the budget covers 7.
 * 4. **The drawable count is the layer's, not a recollection of it.** `effectDrawableCount()` must
 *    be `burstSlots × (1 + BURST_SPARKS) + 1` *and* the mount count `EffectsLayer.tsx` actually
 *    produces — which the source scan below reads out of the file.
 *
 * # The re-derivation at phase 1's close, and why nothing here moved
 *
 * Phase 1 re-authored all sixteen charts for per-hand usability, moving 399 of 2296 notes to new
 * attack instants. Notes moving in time is exactly what this file's measurement is sensitive to, so
 * the peaks were re-derived from the committed charts at **`9ef8854`, 2026-12-06 (UTC)**, node
 * v24.18.0 / tsx 4.23.15 — and **neither moved**:
 *
 * - the **nominal** peak is still **4** notes inside one `BURST_LIFETIME_MS` (420 ms) window, now on
 *   **eight** charts — `bloom-theory.{normal,hard,expert}`, `neon-skyline.{hard,expert}`,
 *   `overclock.{hard,expert}` — and `pixel-heart.expert`, with `neon-skyline.expert` still among
 *   them, so the assertion below is met by the same chart it was written for;
 * - the **pessimistic** peak is still **7**, still on `pixel-heart.expert` alone;
 * - therefore `EFFECT_BUDGET.burstSlots`, `burstSlotsFor(4) === 24`, `bursts.ts#BURST_SLOTS` and
 *   `EffectsLayer`'s mount count are all unchanged at **24**. Open question 3 of the phase plan
 *   ("accept a raised budget or bound Expert's simultaneity instead") resolved to **neither**: the
 *   peak did not rise, so no rendering decision was owed and none was taken.
 *
 * Re-authoring can move a peak in either direction, so this is a *measurement* and not a
 * preservation-by-construction: the assertions below are unchanged numbers that were re-checked
 * against a chart set that changed underneath them, which is the strongest form this file can give.
 *
 * # The source scans
 *
 * `EffectsLayer.tsx` is the half nothing can import, so three things are checked as text with
 * `bursts.test.ts`'s comment-stripping helper:
 *
 * - **the child count comes from the budget**, not from a bare literal — milestone 9's whole edit;
 * - **milestones 2's and 3's contracts survived it** — no `useFrameCallback`, no `useImage(`, no
 *   `diagnostics`, no `input(`, no `@/game/session` — because a scan that only ever ran before an
 *   edit would have missed a regression made by it;
 * - **the doc has a §12 naming phase 9 and the two charts**, shape only. Figures are deliberately
 *   not asserted: `schemaDoc.test.ts` refuses to test what a document has not measured, and this
 *   file would be the pressure to invent a frame rate if it demanded one.
 *
 * # What this file cannot prove
 *
 * That the effects run at any particular frame rate. 145 drawable shapes is a count a script can
 * check; 60 fps on an iPhone is not. §12 of `docs/device-testing.md` is the half that needs a
 * phone, and it says the 145 so its figure has a subject.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { JUDGEMENT_WINDOWS } from '@/game/tuning';
import {
  BURST_HEADROOM_FACTOR,
  EFFECT_BUDGET,
  burstSlotsFor,
  effectDrawableCount,
  exceedsBudget,
} from '@/render/effects/budget';
import { BURST_LIFETIME_MS, BURST_SLOTS, BURST_SPARKS } from '@/render/effects/bursts';

/* -------------------------------------------------------------------------- */
/* Reading the shipped charts                                                 */
/* -------------------------------------------------------------------------- */

/** One note as the chart file writes it — only the fields the measurements below read. */
type ChartNoteInFile = {
  timeMs: number;
  lane: number;
  type: string;
  durationMs?: number;
};

/** A chart file, as far as this test is concerned. */
type ChartInFile = {
  songId: string;
  difficulty: keyof typeof JUDGEMENT_WINDOWS;
  notes: ChartNoteInFile[];
};

/** Every committed chart's path, relative to `lyra/charts/`. */
function chartPaths(): string[] {
  // `breakStar.test.ts`'s idiom: `readdirSync` over the directory as it is, never a list written
  // here — a seventeenth chart is covered by this file the moment it is committed.
  const chartsRoot = new URL('../../../charts/', import.meta.url);
  const paths: string[] = [];
  for (const songDir of readdirSync(chartsRoot, { withFileTypes: true })) {
    if (!songDir.isDirectory()) continue;
    for (const file of readdirSync(new URL(`${songDir.name}/`, chartsRoot))) {
      if (file.endsWith('.json')) paths.push(`${songDir.name}/${file}`);
    }
  }
  return paths.sort();
}

/** A chart file, parsed — read from `import.meta.url`, so the cwd does not matter. */
function readChart(relative: string): ChartInFile {
  return JSON.parse(readFileSync(new URL(`../../../charts/${relative}`, import.meta.url), 'utf8')) as ChartInFile;
}

const CHARTS: readonly { path: string; chart: ChartInFile }[] = chartPaths().map(path => ({
  path,
  chart: readChart(path),
}));

/**
 * The largest number of notes inside one window, over a sorted note-time list.
 *
 * The same half-open sweep `summarise`'s `peakIn2s` uses (`scripts/validate-charts.ts`): a note at
 * exactly `start + windowMs` is outside the window, which is the side `burstIsLive` puts it on too
 * (`[atMs, atMs + BURST_LIFETIME_MS)`). Both ends therefore agree with the renderer.
 */
function peakInWindow(timesMs: readonly number[], windowMs: number): number {
  let peak = 0;
  for (let start = 0; start < timesMs.length; start += 1) {
    let count = 0;
    for (let later = start; later < timesMs.length && timesMs[later] - timesMs[start] < windowMs; later += 1) {
      count += 1;
    }
    if (count > peak) peak = count;
  }
  return peak;
}

/** The nominal peak: every judgement exactly on its note's instant. */
function nominalPeak(chart: ChartInFile): number {
  const times = chart.notes.map(note => note.timeMs).sort((a, b) => a - b);
  return peakInWindow(times, BURST_LIFETIME_MS);
}

/**
 * The pessimistic peak, with timing slop: every judgement anywhere inside its tier's `bad` window.
 *
 * A burst's instant is `state.songTimeMs` **at the judgement**, not the note's own time, and the
 * player may hit up to `bad` ms early or late. So each note's burst lives in
 * `[timeMs − bad, timeMs + bad + BURST_LIFETIME_MS)`, and the worst case is the largest pile of
 * those intervals to overlap for any single note — every other burst live at that moment, the note's
 * own burst just spawned.
 *
 * Two passes, both closed-form rather than sampled, so the answer cannot depend on a step size:
 * for each note's burst instant `t`, the bursts live then are those whose interval contains `t`.
 * The maximum over the notes' own instants is the maximum over the whole line, because the count
 * only changes at an interval boundary and every boundary is some note's `timeMs − bad` or
 * `timeMs + bad + BURST_LIFETIME_MS`; the set of candidate instants used is every note's own
 * `timeMs − bad` shifted through the notes' times, so the sweep is over every note's earliest
 * judgement rather than a sampled grid.
 */
function pessimisticPeak(chart: ChartInFile): number {
  const bad = JUDGEMENT_WINDOWS[chart.difficulty].bad;
  const starts = chart.notes.map(note => note.timeMs - bad);
  const ends = chart.notes.map(note => note.timeMs + bad + BURST_LIFETIME_MS);
  let peak = 0;
  // Every overlap count on the line is attained at some interval's start, so evaluating each start
  // is exact rather than approximate.
  for (const instant of starts) {
    let live = 0;
    for (let index = 0; index < starts.length; index += 1) {
      if (starts[index] <= instant && instant < ends[index]) live += 1;
    }
    if (live > peak) peak = live;
  }
  return peak;
}

/**
 * The chart validator's own simultaneity metric: an edge sweep over `[timeMs, timeMs + durationMs]`.
 *
 * Ends are processed before starts at one instant, so touching intervals do not overlap — the
 * tie-break `summarise`'s doc states and this function must reproduce, or the number asserted below
 * would be this file's opinion rather than the validator's finding.
 */
function validatorMaxConcurrent(chart: ChartInFile): number {
  const edges: [number, number][] = [];
  for (const note of chart.notes) {
    edges.push([note.timeMs, 1]);
    edges.push([note.timeMs + (note.durationMs ?? 0), -1]);
  }
  edges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let live = 0;
  let max = 0;
  for (const [, delta] of edges) {
    live += delta;
    if (live > max) max = live;
  }
  return max;
}

/** The chart with the largest nominal peak, and that peak. */
const WORST_NOMINAL = CHARTS.reduce(
  (worst, entry) => (nominalPeak(entry.chart) > worst.peak ? { path: entry.path, peak: nominalPeak(entry.chart) } : worst),
  { path: '', peak: 0 },
);

/** The chart with the largest pessimistic peak, and that peak. */
const WORST_PESSIMISTIC = CHARTS.reduce(
  (worst, entry) =>
    pessimisticPeak(entry.chart) > worst.peak ? { path: entry.path, peak: pessimisticPeak(entry.chart) } : worst,
  { path: '', peak: 0 },
);

/* -------------------------------------------------------------------------- */
/* 1. The derivation, measured from the charts                                */
/* -------------------------------------------------------------------------- */

describe('the slot count is derived from the shipped charts, not chosen', () => {
  test('there are sixteen committed charts, so the measurements below are over the whole set', () => {
    // The guard on the guard: a directory walk that found four charts would make every peak below a
    // peak over a quarter of the data and still pass.
    assert.equal(CHARTS.length, 16, `expected the sixteen committed charts, found ${CHARTS.length}`);
    for (const entry of CHARTS) {
      assert.ok(entry.chart.notes.length > 0, `${entry.path} ships no notes`);
    }
  });

  test('the worst nominal peak is 4 notes inside one burst lifetime', () => {
    // The number `bursts.ts` has claimed since milestone 2 ("six times the measured worst case of
    // 4"). Asserted as a value, not an inequality: if a chart is re-authored denser, this line has
    // to be changed deliberately and the headroom re-argued, which is the whole point of pinning it.
    //
    // **Re-derived at phase 1's close and unchanged.** Phase 1 moved 399 of 2296 notes to new
    // instants; the peak is still 4 (on eight charts, `neon-skyline.expert` among them — the chart
    // this assertion names). The value below is therefore measured against the re-authored set
    // rather than carried from before it. `9ef8854`, 2026-12-06 (UTC).
    assert.equal(
      WORST_NOMINAL.peak,
      4,
      `the worst real case is ${WORST_NOMINAL.peak} notes in ${BURST_LIFETIME_MS} ms on ${WORST_NOMINAL.path}`,
    );
    // The charts that reach it, so the reader can go and look rather than trust the number.
    const atPeak = CHARTS.filter(entry => nominalPeak(entry.chart) === 4).map(entry => entry.path);
    assert.ok(atPeak.length > 0, 'no chart reached the asserted peak');
    assert.ok(
      atPeak.includes('neon-skyline/neon-skyline.expert.json'),
      `neon-skyline/expert is not among the charts at the peak: ${atPeak.join(', ')}`,
    );
  });

  test('the budget is exactly the derivation at that peak — the assertion the milestone exists for', () => {
    /*
     * This is the one assertion that makes `EFFECT_BUDGET.burstSlots` a decision rather than a round
     * number: the constant is *what the formula returns for the measured worst case*. Change the
     * headroom factor, the lifetime or a chart, and this is what notices.
     */
    assert.equal(
      EFFECT_BUDGET.burstSlots,
      burstSlotsFor(WORST_NOMINAL.peak),
      `${EFFECT_BUDGET.burstSlots} slots is not burstSlotsFor(${WORST_NOMINAL.peak})`,
    );
    assert.equal(burstSlotsFor(4), 24, 'the derived count at the measured peak is not the shipped 24');
  });

  test('the headroom covers timing slop, which is wider than the nominal peak', () => {
    /*
     * A player may hit anywhere inside their tier's `bad` window, so bursts overlap more than note
     * times alone suggest. Measured over the shipped charts the pessimistic bound is **7**
     * (`pixel-heart.expert`), not 4 — the plan's prose assumed slop would not change the answer and
     * it does. The budget must cover the pessimistic number, or a slow player makes the table drop a
     * burst they earned.
     *
     * **Re-derived at phase 1's close and unchanged.** Phase 1 re-timed notes; the slop bound is
     * still 7, still `pixel-heart.expert` and no other chart. So the budget's cushion is untouched
     * and the headroom argument is a **confirmation** rather than a re-inflation: the 24 shipped
     * slots cover 7 with 17 to spare, exactly as they did before, and this phase did not spend a
     * slot of it. `9ef8854`, 2026-12-06 (UTC).
     */
    assert.equal(
      WORST_PESSIMISTIC.peak,
      7,
      `the pessimistic worst case is ${WORST_PESSIMISTIC.peak} live bursts on ${WORST_PESSIMISTIC.path}`,
    );
    assert.ok(
      EFFECT_BUDGET.burstSlots >= WORST_PESSIMISTIC.peak,
      `${EFFECT_BUDGET.burstSlots} slots cannot hold the ${WORST_PESSIMISTIC.peak} bursts slop can put live`,
    );
    // And the headroom is a cushion rather than a coincidence: six times the nominal peak is well
    // past the pessimistic one, so the factor is not doing exactly enough work.
    assert.ok(
      EFFECT_BUDGET.burstSlots > WORST_PESSIMISTIC.peak,
      'the budget is exactly the pessimistic bound, leaving no headroom for a second chart revision',
    );
  });

  test('the chart validator’s maxConcurrent is 1 everywhere — and is not the basis', () => {
    /*
     * The trap this milestone is most likely to fall into, pinned so it cannot be fallen into twice.
     *
     * `charts:check` reports `maxConcurrent`, which sounds like the number a concurrency budget
     * should be set from. It is not: it is an edge sweep over `[timeMs, timeMs + durationMs]`, i.e.
     * *sustained overlapping holds*, and no two holds in this chart set overlap — so it reads 1 on
     * every chart. A budget of 2 derived from it would drop almost every burst a player earned. The
     * field's name is unfortunate; this assertion is what stops the next reader "tightening" 24 to 2.
     */
    const atTwo = CHARTS.filter(entry => validatorMaxConcurrent(entry.chart) !== 1).map(entry => entry.path);
    assert.deepEqual(atTwo, [], `these charts report a maxConcurrent other than 1: ${atTwo.join(', ')}`);
    assert.ok(
      EFFECT_BUDGET.burstSlots > 2,
      'the budget has been collapsed toward the validator metric, which measures a different question',
    );
  });

  test('every chart could be played with the shipped budget without dropping a burst', () => {
    // The consequence, stated per chart: no chart's pessimistic peak exceeds the slots, so no shipped
    // song can make `spawnBurst` displace a live burst for another live burst.
    for (const entry of CHARTS) {
      const peak = pessimisticPeak(entry.chart);
      assert.ok(
        peak <= EFFECT_BUDGET.burstSlots,
        `${entry.path} can put ${peak} bursts live against ${EFFECT_BUDGET.burstSlots} slots`,
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 2. burstSlotsFor                                                            */
/* -------------------------------------------------------------------------- */

describe('burstSlotsFor is total and monotone', () => {
  test('it is the factor times the notes, rounded up', () => {
    assert.equal(burstSlotsFor(0), 1, 'zero notes must still ask for one drawable slot');
    assert.equal(burstSlotsFor(1), BURST_HEADROOM_FACTOR);
    assert.equal(burstSlotsFor(4), 24);
    assert.equal(burstSlotsFor(5), 30);
    // Rounded up: a fraction of a slot short is a dropped burst.
    assert.equal(burstSlotsFor(1 / 4), 2, 'a fractional note count is not rounded up');
  });

  test('it never decreases as the note count rises', () => {
    // The property rather than three sample points: a derivation that dipped would make a denser
    // chart ask for fewer slots, which is the one shape of wrong that looks plausible in a diff.
    let previous = 0;
    for (let notes = 0; notes <= 64; notes += 1) {
      const slots = burstSlotsFor(notes);
      assert.ok(slots >= previous, `burstSlotsFor fell from ${previous} to ${slots} at ${notes} notes`);
      assert.ok(slots >= 1, `burstSlotsFor(${notes}) is ${slots}`);
      previous = slots;
    }
  });

  test('nonsense input asks for the minimum, never for NaN or Infinity', () => {
    // A slot count is a number React mounts children from, so a `NaN` here is a crash on the frame a
    // run starts rather than a wrong number. One slot is "nothing was learned, ask for the minimum
    // that can draw" — and the same answer `burstSlotsFor(0)` gives.
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, -1e9]) {
      assert.equal(burstSlotsFor(bad), 1, `burstSlotsFor(${bad}) is not 1`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 3. exceedsBudget, at the boundary                                          */
/* -------------------------------------------------------------------------- */

describe('exceedsBudget treats the ceiling as a ceiling', () => {
  test('a count at the ceiling is inside the budget, and one more is not', () => {
    // `maxConcurrent` is a ceiling, not a limit to stay under strictly: a full table is the steady
    // state of a dense passage and reporting it as a breach would make the instrument useless.
    assert.equal(exceedsBudget(EFFECT_BUDGET.maxConcurrent), false, 'a full table reads as a breach');
    assert.equal(exceedsBudget(EFFECT_BUDGET.maxConcurrent - 1), false);
    assert.equal(exceedsBudget(EFFECT_BUDGET.maxConcurrent + 1), true, 'one past the ceiling is not a breach');
  });

  test('nothing real exceeds the budget, and nothing measured reads as an excess', () => {
    for (const entry of CHARTS) {
      const peak = pessimisticPeak(entry.chart);
      assert.equal(exceedsBudget(peak), false, `${entry.path}'s ${peak} live bursts read as a breach`);
    }
    assert.equal(exceedsBudget(0), false);
  });

  test('a non-finite or negative count is not evidence of a breach', () => {
    // `NaN` means nothing was measured, and a negative count is not a count. Both must read
    // differently from "over budget", or a broken instrument looks like a finding. Stated as
    // assertions because "return false for NaN" is a claim, not a defensive default.
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1]) {
      assert.equal(exceedsBudget(value), false, `${value} read as a budget breach`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The drawable count is the layer's                                       */
/* -------------------------------------------------------------------------- */

describe('the drawable budget is derived from the shapes the layer draws', () => {
  test('a burst is one ring plus its sparks — six drawables, not eight', () => {
    /*
     * The plan's sketch said `ringsPerBurst: 8` and eight is not a count of anything
     * `EffectsLayer` draws: a slot is one stroked ring plus `BURST_SPARKS` filled circles. Asserted
     * against `bursts.ts` so the relationship cannot drift into a typed-out number — a change to the
     * spark count moves the budget in the same commit.
     */
    assert.equal(EFFECT_BUDGET.drawablesPerBurst, 1 + BURST_SPARKS);
    assert.equal(BURST_SPARKS, 5);
    assert.equal(EFFECT_BUDGET.drawablesPerBurst, 6);
  });

  test('the layer always mounts 145 drawable shapes', () => {
    // The number §12 of `docs/device-testing.md` quotes beside its frame rate: a figure without a
    // subject is a number about nothing. 24 slots × (1 ring + 5 sparks) + 1 star path.
    assert.equal(effectDrawableCount(), BURST_SLOTS * (1 + BURST_SPARKS) + 1);
    assert.equal(effectDrawableCount(), 145);
  });

  test('the budget and the ring buffer are one number, not two that must agree', () => {
    // `spawnBurst` sizes its table with `BURST_SLOTS` and the layer mounts `EFFECT_BUDGET.burstSlots`.
    // If those were two numbers, the table would either hold bursts the layer cannot draw or the
    // layer would mount slots the table never fills — and neither shows up until a phone is involved.
    assert.equal(EFFECT_BUDGET.burstSlots, BURST_SLOTS);
    assert.equal(EFFECT_BUDGET.maxConcurrent, BURST_SLOTS);
  });

  test('the headroom factor is the one the slot count was derived with', () => {
    // Guarding the derivation itself: `burstSlotsFor(4) === 24` is only meaningful while the factor
    // is 6, and a factor edited to 5 would leave this file asserting a relationship that no longer
    // produced the shipped constant.
    assert.equal(BURST_HEADROOM_FACTOR, 6);
    assert.equal(4 * BURST_HEADROOM_FACTOR, EFFECT_BUDGET.burstSlots);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The layer, read as text                                                 */
/* -------------------------------------------------------------------------- */

/** The layer's live code: block comments, then line comments, removed. */
function liveCodeOf(url: URL): string {
  const source = readFileSync(fileURLToPath(url), 'utf8');
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, '\n');
  return withoutBlocks
    .split('\n')
    .map(line => {
      const index = line.indexOf('//');
      return index === -1 ? line : line.slice(0, index);
    })
    .join('\n');
}

const LAYER = liveCodeOf(new URL('./EffectsLayer.tsx', import.meta.url));

describe('the layer takes its child count from the budget', () => {
  test('the stripped source is substantial, so the scans below mean something', () => {
    assert.ok(LAYER.length > 2500, `EffectsLayer.tsx stripped to ${LAYER.length} chars — stripper or path broken?`);
  });

  test('the slot count is the budget’s, not a literal of its own', () => {
    /*
     * Milestone 9's whole edit to the layer: the count moved to the file whose purpose is that
     * number. `bursts.test.ts` accepts either spelling, and this assertion is what makes the
     * accepted spelling the one actually shipped: the layer cannot be loaded by a Node test, so a
     * text scan is the only machine-checkable claim about it.
     */
    assert.ok(
      /Array\.from\(\{ length: EFFECT_BUDGET\.burstSlots \}/.test(LAYER),
      'the slot count does not come from EFFECT_BUDGET.burstSlots',
    );
    assert.ok(
      !/Array\.from\(\{ length: BURST_SLOTS \}/.test(LAYER),
      'the layer still mounts a bare BURST_SLOTS literal rather than the budget’s count',
    );
    assert.ok(/from '\.\/budget'/.test(LAYER), 'the layer does not import the budget');
  });

  test('milestones 2 and 3’s contracts survived this milestone’s edit', () => {
    // Repeated here on purpose: a scan that only ran before the edit would not notice a regression
    // made by it, and this milestone did edit the file.
    assert.ok(!/useFrameCallback/.test(LAYER), 'EffectsLayer drives itself from a frame callback');
    assert.ok(!/useSongClock/.test(LAYER), 'EffectsLayer creates a second clock');
    assert.ok(!/useImage\(/.test(LAYER), 'EffectsLayer starts an image decode');
    assert.ok(!/@\/assets\/registry/.test(LAYER), 'EffectsLayer reaches the asset registry');
    assert.ok(!/@\/game\/session/.test(LAYER), 'EffectsLayer imports the session');
    assert.ok(!/diagnostics/.test(LAYER), 'EffectsLayer reads diagnostics');
    assert.ok(!/input\(/.test(LAYER), 'EffectsLayer calls the reducer');
    assert.ok(!/bursts\.map\(/.test(LAYER), 'the layer maps over the table, so its hook count follows data');
    assert.ok(!/bursts\.value\.push\(/.test(LAYER), 'the layer pushes into the shared value');
  });

  test('the layer mounts the star as one more shape, which is the +1 in the count', () => {
    // `effectDrawableCount()`'s `+ 1` is a claim about the tree: one break-star path, mounted once.
    // If the star ever became conditional or plural, the budget's total would be wrong in a way no
    // assertion on the arithmetic could catch.
    assert.equal(LAYER.match(/<BreakStar/g)?.length, 1, 'the layer does not mount exactly one break star');
    assert.equal(LAYER.match(/<Path /g)?.length, 1, 'the star is not drawn as exactly one path');
  });
});

/* -------------------------------------------------------------------------- */
/* 6. The document's §12, by shape only                                       */
/* -------------------------------------------------------------------------- */

const DEVICE_DOC = readFileSync(new URL('../../../docs/device-testing.md', import.meta.url), 'utf8');

/** The text of `## 12.` up to the next `## ` heading, or `''` when there is no such section. */
function section12Of(markdown: string): string {
  const start = markdown.indexOf('\n## 12');
  if (start === -1) return '';
  const body = markdown.slice(start);
  const next = body.slice(1).search(/\n## \d/);
  return next === -1 ? body : body.slice(0, next + 1);
}

describe('device-testing.md has the performance section, with a shape and no invented figures', () => {
  test('the document is substantial, so the heading search below means something', () => {
    assert.ok(DEVICE_DOC.length > 20_000, `docs/device-testing.md is ${DEVICE_DOC.length} chars — wrong file?`);
  });

  test('it has an "## 12" heading naming phase 9', () => {
    // The heading is the tie: §§1–9 are phase 1's, §10 is phase 7's, §11 is phase 8's and §12 is
    // this milestone's. Number *and* phase name, because either alone is ambiguous.
    const heading = /^## 12\.\s+(.*)$/m.exec(DEVICE_DOC);
    assert.ok(heading !== null, 'docs/device-testing.md has no "## 12." heading');
    assert.ok(/phase 9/i.test(heading[1]), `§12's heading is "${heading[1]}"; it must name phase 9`);
  });

  test('§12 names the two charts it measures and the overlay row it reads', () => {
    // Shape only, never the figures. `schemaDoc.test.ts` refuses to test what a document has not
    // measured, and this is the same rule: demanding a frame rate here would be pressure to invent
    // one, which is the single most damaging thing that section could contain.
    const section = section12Of(DEVICE_DOC);
    assert.ok(section.length > 2_000, `§12 is only ${section.length} chars — too short to be a script`);
    for (const needle of ['neon-skyline', 'overclock', 'frame rate']) {
      assert.ok(section.includes(needle), `§12 never mentions "${needle}"`);
    }
    // The node budget being measured, so the figure has a subject. This is the one number the
    // section is allowed to state as fact, because a test — not a phone — is what produced it.
    assert.ok(section.includes(String(effectDrawableCount())), `§12 does not state the ${effectDrawableCount()}-shape budget`);
  });

  test('§12 does not read as though a measurement that did not happen did', () => {
    // The honesty vocabulary from §11's rules, applied here: the section must name what was not
    // measured rather than leaving a plausible blank. Asserted on the wording, not on a figure.
    const section = section12Of(DEVICE_DOC);
    assert.ok(/NOT MEASURED/.test(section), '§12 does not mark its unfilled cells NOT MEASURED');
    assert.ok(/Metro/.test(section), '§12 does not state that Metro is attached');
    assert.ok(/Expo Go/.test(section), '§12 does not state which build the figure came from');
  });
});
