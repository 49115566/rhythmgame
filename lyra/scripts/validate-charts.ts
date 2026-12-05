#!/usr/bin/env node
/**
 * `npm run charts:check` — the six rules of §3.4, the report, and a self-test that proves it can
 * fail — phase 5, milestone 2.
 *
 *   npm run charts:check                      the phase gate: every one of the sixteen must exist and pass
 *   npm run charts:check -- --partial         the authoring gate (milestones 3–7): present charts pass
 *   npm run charts:check -- --chart <pair>    one chart, e.g. neon-skyline.expert
 *   npm run charts:check -- --audio           the default rules, plus the decoded-audio cross-check
 *   npm run charts:check -- --self-test       prove each rule refuses a bad chart, before sixteen exist
 *
 * # Why this file is TypeScript and lives in `lyra/scripts/`
 *
 * The single most valuable thing a chart validator can do is **reuse `parseChart`** rather than grow
 * a second spelling of the format. `lyra/src/game/chart.ts` imports `SONG_IDS`/`NOTE_TYPES` as
 * *values* from `@/assets/types` and `lanesAt` from `@/game/lanes`, and `@/…` is a tsconfig
 * `paths` alias that plain Node cannot resolve. `tsx` (already a devDependency, already how
 * `npm test` runs) can, so the CLI runs under it and the four parse-time rules come for free.
 *
 * **Precondition, and it is worth knowing before you debug anything:** `lyra/node_modules/` must
 * exist (`npm install` once). Without it `tsx` cannot load `tsconfig.json` at all — it `extends`
 * `expo/tsconfig.base` — and every `@/…` import fails with `Cannot find module '@/game/chart'`,
 * which looks like a code bug and is not one. The failure is named in `loadSongs`' message rather
 * than left as a bare stack trace for exactly that reason.
 *
 * Measured in this worktree (node v24.18, tsx 4.x): a file under `scripts/` resolves `@/…` with
 * **no** `--tsconfig` flag, and `tsc --noEmit` accepts a `.ts` importing `tools/**\/*.mjs` because
 * `expo/tsconfig.base` sets `allowJs: true`. So the phase plan's documented fallbacks are not
 * needed, and `charts:check` is the bare `tsx scripts/validate-charts.ts`.
 *
 * # The split: what is here and what is in `tools/validate-charts/`
 *
 * The parts that must not depend on the app's module graph are `.mjs` under `tools/`, so they load
 * under plain `node` too: `budget.mjs` (the bands and the row policy), `align.mjs` (the onset rules
 * and the audio measurement), `fold.mjs` (the missed-row-change cost). This file is the CLI and the
 * whole-chart rules: it reads the two JSON files per song, calls `parseChart`, measures, and
 * decides the exit code. Every rule below is a pure function so `--self-test` can drive it.
 *
 * # The six rules, and who owns each
 *
 *   1. times increasing and inside the song   `parseChart` (called here, not restated)
 *   2. lanes valid for the note's time        `parseChart` (`lanesAt` per note, schema v2)
 *   3. tap/hold onsets on a real transient    `align.mjs#checkOnsets` — exact instant, attack voice
 *   4. no same-lane overlap, holds included   `sameLaneFindings` here
 *   4a. no same-side pair closer than a hand   `handFindings` here, against `BUDGETS[tier].minSameSideGapMs`
 *   5. density and simultaneity in the band   `budget.mjs#checkBudgets`, measured here
 *   6. at least one BREAK section, breaks in it  `breakFindings` here + `chart.ts#breakNotesOutsideSection`
 *
 * Plus the two decisions that are not one of the six: header hygiene (`FIRST_NOTE_MIN_MS`,
 * `OFFSET_MS_REQUIRED`, the level against `handoff.ts#SONG_LEVELS`) and the **lane policy**
 * (`budget.mjs#checkLanePolicy`, `lanes.ts#laneInvariantFindings` and the half-bar-to-two-bars hold
 * rule, all three in `laneFindings`), with the **lane-set fold** printed for any chart that moves its
 * lanes — `fold.mjs#foldReport` over the 49 reachable sets. The row-count policy and its fold block
 * are gone: schema v3 has no row timeline, and phase 5 milestone 1 retired `checkRowPolicy` with its
 * last driver.
 *
 * Rule 4 and the `minSameLaneGapMs` budget are the same measurement seen twice — the plan and
 * `chart-format.md` both put it in the band table *and* give it a rule — so a violation is reported
 * by both: the band finding says "this chart is outside its tier", and the rule finding names the
 * two notes. That is deliberate; a pair-level number without the band reads as a fact without a
 * verdict, and a band without the pair sends the author counting notes in a 200-line file.
 *
 * The **per-hand rule** (`handFindings`, phase 1) is that same pairing one level out, in exactly the
 * same words: `minSameSideGapMs` in `budget.mjs#BUDGETS` and `handFindings` here are one measurement
 * seen twice. Rule 4 asks what one *finger* can separate on one lane; the per-hand rule asks what one
 * *hand* can separate on one side, from the earlier note's commitment time (a sustain's duration, a
 * flick's sample window, nothing for a tap) rather than its start. The sustain corollary — "no note
 * inside a sustain on its side" — is the `gap < 0` case of it, not a seventh rule, because no positive
 * floor admits a negative gap.
 *
 * # The report
 *
 * One line per chart in `chart-format.md` §4.7's shape, then an inventory and a per-tier summary.
 * It is **printed, never written**: the chart file is the record, and a second copy of these facts
 * in a file is a number that can drift. Lines are byte-stable between runs (no `Map` iteration
 * order leaks into the output) so two runs can be compared with `diff`.
 *
 * Every directory under `lyra/charts/` is read. There is no skip list: phase 3's machine-generated
 * `placeholder/` was the only entry one ever needed, and phase 5 milestone 8 deleted it.
 *
 * # Exit codes — the repository's idiom, not a new one
 *
 *   0  every present chart passes, and (without `--partial`) all sixteen exist
 *   1  a chart has a finding, or a pair is missing without `--partial`, or `--self-test` failed
 *   2  something could not be read: a missing `meta.json`/`events.json`, an unknown `--chart`, a
 *      malformed argument, or `--audio` without ffmpeg. Separate from 1 on purpose — "the chart is
 *      wrong" and "I could not look" are different answers, and a log that conflates them sends the
 *      next reader to the wrong file.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DIFFICULTY_IDS, SONG_IDS, type DifficultyId, type SongEvents, type SongId, type SongMeta } from '@/assets/types';
import { ChartValidationError, breakNotesOutsideSection, parseChart, type ChartTiming } from '@/game/chart';
import { LANE_ORDER, LANES, type LaneId } from '@/game/geometry';
import { SONG_LEVELS } from '@/game/handoff';
import { foldLane, laneInvariantFindings, laneModelFrom, LANE_SIDES as GAME_LANE_SIDES, type LaneChangeSpec } from '@/game/lanes';
import { chartTimingOf } from '@/game/song';
import { GESTURE_SAMPLE_WINDOW_MS } from '@/game/tuning';
import type { Chart, ChartNote } from '@/game/types';

import { describe } from '../../tools/lib/assert.mjs';
import {
  audioAlignment,
  buildEventIndex,
  checkAudioAlignment,
  checkOnsets,
  onsetReport,
  timeMsOfSample,
} from '../../tools/validate-charts/align.mjs';

/**
 * One instant in a song's event index, as `align.mjs#buildEventIndex` produces it.
 *
 * Declared here rather than imported: `align.mjs` is JavaScript, so it has no type export to
 * import — and the shape is worth stating beside the code that reads it, because `hasAttack` is
 * the field the whole onset rule turns on. `align.mjs`'s own JSDoc declares the same four fields;
 * a drift between the two is a `typecheck` error at every read below.
 */
export type EventInstant = {
  timeMs: number;
  voices: string[];
  hasAttack: boolean;
  hasStrong: boolean;
};

import {
  BUDGETS,
  DIFFICULTIES,
  FIRST_NOTE_MIN_MS,
  LANE_COUNT_MAX,
  LANE_POLICY,
  LANE_SIDES as BUDGET_LANE_SIDES,
  OFFSET_MS_REQUIRED,
  budgetPolicyFindings,
  checkBudgets,
  checkLanePolicy,
} from '../../tools/validate-charts/budget.mjs';

import {
  LANE_COUNT as FOLD_LANE_COUNT,
  LANE_SET_COUNT,
  LANE_SIDES as FOLD_LANE_SIDES,
  describeFold,
  foldLane as foldLaneMirror,
  foldReport,
  reachableLaneSets,
} from '../../tools/validate-charts/fold.mjs';

/* -------------------------------------------------------------------------- */
/* Where things are                                                           */
/* -------------------------------------------------------------------------- */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LYRA_ROOT = path.resolve(HERE, '..');
const SONGS_DIR = path.join(LYRA_ROOT, 'assets/audio/songs');
const CHARTS_DIR = path.join(LYRA_ROOT, 'charts');

/** Four songs × four tiers — the inventory `--partial` reports against. */
const PAIR_COUNT = SONG_IDS.length * DIFFICULTY_IDS.length;

/* -------------------------------------------------------------------------- */
/* Reading the songs                                                          */
/* -------------------------------------------------------------------------- */

/** One song's two committed records plus the derived facts every rule needs. */
type SongRecord = {
  songId: SongId;
  meta: SongMeta;
  events: SongEvents;
  timing: ChartTiming;
  index: Map<number, EventInstant>;
};

/** `readFileSync` + `import.meta.url`, the cwd-independent idiom `chart.test.ts` uses. */
function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8')) as unknown;
}

/**
 * Load all four songs, or throw a message a person can act on.
 *
 * The missing-`node_modules` case is caught and re-worded because it is the one failure here whose
 * stack trace names nothing useful: `tsx` reports `Cannot find module '@/game/chart'`, which reads
 * like a typo in this file rather than a missing install.
 */
function loadSongs(): SongRecord[] {
  const missing = SONG_IDS.filter(
    songId =>
      !existsSync(path.join(SONGS_DIR, `${songId}.meta.json`)) ||
      !existsSync(path.join(SONGS_DIR, `${songId}.events.json`)),
  );
  if (missing.length > 0) {
    throw new CouldNotRead(
      `${missing.map(songId => `${songId}.meta.json`).join(', ')} not found under assets/audio/songs — ` +
        'the audio pipeline has not run in this worktree',
    );
  }

  return SONG_IDS.map(songId => {
    const meta = readJson(path.join(SONGS_DIR, `${songId}.meta.json`)) as SongMeta;
    const events = readJson(path.join(SONGS_DIR, `${songId}.events.json`)) as SongEvents;
    return {
      songId,
      meta,
      events,
      timing: chartTimingOf(meta),
      index: buildEventIndex(events.events) as Map<number, EventInstant>,
    };
  });
}

/** A failure about *reading*, which exits 2 rather than 1 — see the header's exit codes. */
class CouldNotRead extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CouldNotRead';
  }
}

/* -------------------------------------------------------------------------- */
/* The measurement                                                           */
/* -------------------------------------------------------------------------- */

/**
 * Every number the report and the budget band need, from one parsed chart.
 *
 * The three definitions worth stating, because each has a defensible alternative:
 *
 *   * `notesPerSecond` is over **the chart's own first-to-last span**, not the song's. A chart that
 *     opens in section A and stops before the outro is measured over what it plays; dividing by the
 *     song's length would make the same chart read sparser on a song with a longer intro.
 *   * `minSameLaneGapMs` is the minimum over consecutive same-lane pairs of
 *     `next.timeMs − (previous.timeMs + (previous.durationMs ?? 0))`. Because a duration is ≥ 0
 *     this is *simultaneously* §4.3's start-to-start comparison and its "after a hold's end" one,
 *     and it is the smaller of the two — so rule 4 and `budget.mjs`'s field are one number, not two
 *     spellings. `null` when no two non-break notes share a lane, because there is no pair to
 *     measure; the caller substitutes the tier's floor, which such a chart cannot breach.
 *   * `minSameSideGapMs` is that same measurement one level out: the minimum over **every** same-side
 *     pair, in time order, of `next.timeMs − (previous.timeMs + previous's commitment)`, where the
 *     commitment is `durationMs` for a hold or a laneChange, `GESTURE_SAMPLE_WINDOW_MS` for a flick
 *     and nothing for a tap (`commitmentMsOf`). `null` when no side carries two notes. Every pair
 *     rather than consecutive ones, because a sustain's body can swallow a note two indices later —
 *     the census in `budget.mjs`'s header is 822 pairs against a consecutive walk's 637.
 *   * `maxConcurrent` is an edge sweep over `[timeMs, timeMs + durationMs]`, with ends processed
 *     before starts at one instant, so a tap at exactly the instant a hold ends is not counted as
 *     overlapping it. The tie-break is stated here because it is the one that decides whether a
 *     tap landing on the instant a hold ends counts as a second concurrent note.
 *
 * `break` notes take part in the count, the span and the type shares, but not in the same-lane gap
 * or the sweep: a break is drawn at the playfield centre and occupies no lane (§2's wart).
 */
export type ChartSummary = {
  noteCount: number;
  notesPerSecond: number;
  peakIn2s: number;
  minSameLaneGapMs: number | null;
  maxConcurrent: number;
  holdShare: number;
  tapShare: number;
  demandingShare: number;
  laneChangeShare: number;
  breakCount: number;
  firstNoteMs: number;
  /** How many same-lane pairs the gap was measured over; 0 means `minSameLaneGapMs` is `null`. */
  sameLanePairs: number;
  /**
   * The smallest gap between two notes on **one side**, measured from the earlier note's commitment
   * time to the later one's start — `null` when no side carries two notes.
   *
   * The per-hand counterpart of `minSameLaneGapMs`, and a *measured* number rather than a verdict:
   * the band that compares it is `BUDGETS[tier].minSameSideGapMs`, and the rule that names the
   * offending notes is `handFindings` below.
   */
  minSameSideGapMs: number | null;
  /** How many same-side pairs were walked — **measured**, not violating. See the note in `summarise`. */
  sameSidePairs: number;
};

/** The two-second window the density rule counts inside: about one bar at these tempos. */
const PEAK_WINDOW_MS = 2000;

/**
 * How long a note keeps **its hand** busy, in ms — the commitment time the per-hand rule turns on.
 *
 * Three cases, each with its own justification, and the middle one is the one that has to be imported
 * rather than restated:
 *
 *   * a `hold` or a `laneChange` holds the hand for its authored `durationMs` — the lane settles at
 *     the end, so that is when the hand is free;
 *   * a `flick` holds it for `GESTURE_SAMPLE_WINDOW_MS` (120 ms), the window `measureMotion` reads
 *     the swipe's speed over. Treating a flick as instantaneous would make every chart with flicks
 *     easier than it is, and 120 ms is the game's own answer to "how long is the gesture", so a
 *     literal here would be a second copy of a tuning constant;
 *   * a `tap` (and a `break`, which is exempt anyway) holds it for nothing: the hand is free the
 *     instant it lands.
 *
 * Defined once and read by both `summarise`'s measurement and `handFindings`' rule, because a
 * summary that measures with one definition and a rule that reports with another is how a chart
 * passes one and fails its twin.
 */
function commitmentMsOf(note: ChartNote): number {
  if (note.type === 'hold' || note.type === 'laneChange') return note.durationMs ?? 0;
  if (note.type === 'flick') return GESTURE_SAMPLE_WINDOW_MS;
  return 0;
}

export function summarise(notes: readonly ChartNote[]): ChartSummary {
  const firstNoteMs = notes[0]?.timeMs ?? 0;
  const lastNoteMs = notes[notes.length - 1]?.timeMs ?? 0;
  const spanMs = lastNoteMs - firstNoteMs;
  // A one-note chart has a zero span; dividing by it would be `Infinity` and every band comparison
  // would be a comparison against `Infinity`. Treating the span as one second makes such a chart
  // measure at 1 note/s, which is below every tier's floor — the verdict it deserves.
  const spanSeconds = spanMs > 0 ? spanMs / 1000 : 1;

  let peakIn2s = 0;
  for (let index_ = 0; index_ < notes.length; index_ += 1) {
    let count = 0;
    for (let later = index_; later < notes.length && notes[later].timeMs - notes[index_].timeMs < PEAK_WINDOW_MS; later += 1) {
      count += 1;
    }
    if (count > peakIn2s) peakIn2s = count;
  }

  // Edge sweep for simultaneity. Ends before starts at one instant, so touching intervals do not
  // overlap — a tap landing exactly as a hold ends is not a second concurrent note.
  const edges: [number, number][] = [];
  for (const note of notes) {
    edges.push([note.timeMs, 1]);
    edges.push([note.timeMs + (note.durationMs ?? 0), -1]);
  }
  edges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let live = 0;
  let maxConcurrent = 0;
  for (const [, delta] of edges) {
    live += delta;
    if (live > maxConcurrent) maxConcurrent = live;
  }

  // Same-lane pairs, in lane order then time order so the report cannot depend on a Map's insertion
  // order — the stability `fold.mjs` also solves deliberately. `LANE_ORDER` order, not alphabetical:
  // the report is read down the page, so its lanes should run in the order the layout draws them.
  const byLane = new Map<LaneId, ChartNote[]>();
  for (const note of notes) {
    if (note.type === 'break') continue;
    const inLane = byLane.get(note.lane);
    if (inLane === undefined) byLane.set(note.lane, [note]);
    else inLane.push(note);
  }
  let minSameLaneGapMs: number | null = null;
  let sameLanePairs = 0;
  for (const lane of [...byLane.keys()].sort((a, b) => LANE_ORDER.indexOf(a) - LANE_ORDER.indexOf(b))) {
    const inLane = byLane.get(lane) as ChartNote[];
    for (let index_ = 1; index_ < inLane.length; index_ += 1) {
      const previous = inLane[index_ - 1];
      const current = inLane[index_];
      const gap = current.timeMs - (previous.timeMs + (previous.durationMs ?? 0));
      sameLanePairs += 1;
      if (minSameLaneGapMs === null || gap < minSameLaneGapMs) minSameLaneGapMs = gap;
    }
  }

  // Same-side pairs — the per-hand rule's measurement (phase 1, milestone 1), and the deliberate
  // mirror of the lane block above. Sides come from `LANE_ORDER`, first-appearance order, so the walk
  // is deterministic (left then right, because `upperLeft` is `LANE_ORDER[0]`) rather than depending on
  // a `Map`'s insertion order.
  //
  // **Every pair, not only consecutive ones.** A note two indices after a hold on its own side is just
  // as unplayable as the one immediately after it, and it is the sustain's *body* that swallows it, so
  // a consecutive-only walk would undercount exactly the defect this rule exists for: 637 of the
  // sixteen committed charts' 822 violating pairs, with 114 notes inside a sustain missed (the census
  // is in `budget.mjs`'s header). The minimum is identical under either reading, because a minimum is
  // always attained on a consecutive pair; only the pair count and the findings depend on it, and they
  // use the same walk so a report's number and the rule's list cannot disagree.
  const bySide = new Map<string, ChartNote[]>();
  for (const lane of LANE_ORDER) {
    const onSide = GAME_LANE_SIDES[lane];
    if (bySide.has(onSide)) continue;
    bySide.set(
      onSide,
      notes.filter(note => note.type !== 'break' && GAME_LANE_SIDES[note.lane] === onSide),
    );
  }
  let minSameSideGapMs: number | null = null;
  let sameSidePairs = 0;
  for (const inSide of bySide.values()) {
    // Sorted rather than assumed: `parseChart` guarantees strictly increasing times, but
    // `handFindings` drives the same walk from hand-built lists in `--self-test`, and the rule is
    // about time order rather than about file order.
    const ordered = [...inSide].sort((a, b) => a.timeMs - b.timeMs);
    for (let earlier = 0; earlier < ordered.length; earlier += 1) {
      const settledMs = ordered[earlier].timeMs + commitmentMsOf(ordered[earlier]);
      for (let later = earlier + 1; later < ordered.length; later += 1) {
        const gap = ordered[later].timeMs - settledMs;
        sameSidePairs += 1;
        if (minSameSideGapMs === null || gap < minSameSideGapMs) minSameSideGapMs = gap;
      }
    }
  }

  const counts: Record<string, number> = {};
  for (const note of notes) counts[note.type] = (counts[note.type] ?? 0) + 1;
  const total = notes.length === 0 ? 1 : notes.length;

  return {
    noteCount: notes.length,
    notesPerSecond: notes.length / spanSeconds,
    peakIn2s,
    minSameLaneGapMs,
    maxConcurrent,
    holdShare: (counts.hold ?? 0) / total,
    tapShare: (counts.tap ?? 0) / total,
    // The measurement is the demanding gestures, and in v3 that is `laneChange` (which took the
    // retired slide's column and its tier meaning) plus the flick. Reading `counts.slide` here would
    // now always be 0 and would silently exempt every lane change from the band that exists to
    // bound it. The name matches `budget.mjs`'s `BUDGET_FIELDS` entry and `demandingShareMax`, the
    // ceiling it is compared against.
    demandingShare: ((counts.laneChange ?? 0) + (counts.flick ?? 0)) / total,
    // The split's other half: the lane-change share on its own, which phase 5 milestone 1 put in
    // `BUDGETS` as a per-tier band and `checkBudgets` now demands. It is the same numerator as
    // `demandingShare` with the flicks left out, because the two fields answer different questions
    // — "how much of this chart is the mechanic" and "how much of it is any demanding gesture".
    laneChangeShare: (counts.laneChange ?? 0) / total,
    breakCount: counts.break ?? 0,
    firstNoteMs,
    sameLanePairs,
    minSameSideGapMs,
    sameSidePairs,
  };
}

/* -------------------------------------------------------------------------- */
/* The rules — pure, so the self-test can drive each one                      */
/* -------------------------------------------------------------------------- */

/**
 * Rule 4: two notes in one lane must be far enough apart for a finger to separate them.
 *
 * `break` is exempt: its lane is required by the format and carries no meaning (`chart.ts`).
 *
 * The comparison is §4.3's, verbatim: `next.timeMs >= previous.timeMs + (previous.durationMs ?? 0) +
 * minGap`. A hold's body therefore has to finish before the next note in its lane arrives — the
 * second half of the rule, and the reason a "hold overlap" is not a separate check.
 *
 * @param notes a parsed chart's notes
 * @param difficulty the tier whose floor applies
 * @returns {string[]} one finding per offending pair, naming both notes by file index
 */
export function sameLaneFindings(notes: readonly ChartNote[], difficulty: DifficultyId): string[] {
  const floorMs = BUDGETS[difficulty].minSameLaneGapMs;
  const findings: string[] = [];

  const byLane = new Map<LaneId, { note: ChartNote; index: number }[]>();
  notes.forEach((note, index) => {
    if (note.type === 'break') return;
    const inLane = byLane.get(note.lane);
    if (inLane === undefined) byLane.set(note.lane, [{ note, index }]);
    else inLane.push({ note, index });
  });

  for (const lane of [...byLane.keys()].sort((a, b) => LANE_ORDER.indexOf(a) - LANE_ORDER.indexOf(b))) {
    const inLane = byLane.get(lane) as { note: ChartNote; index: number }[];
    for (let k = 1; k < inLane.length; k += 1) {
      const previous = inLane[k - 1];
      const current = inLane[k];
      const previousEndMs = previous.note.timeMs + (previous.note.durationMs ?? 0);
      const gapMs = current.note.timeMs - previousEndMs;
      if (gapMs >= floorMs) continue;

      const after =
        previous.note.durationMs === undefined
          ? `note ${previous.index} (${previous.note.type} at ${previous.note.timeMs} ms)`
          : `note ${previous.index}'s hold, which ends at ${previousEndMs} ms`;
      findings.push(
        `note ${current.index} (${current.note.type} at ${current.note.timeMs} ms, lane ${lane}) comes ` +
          `${gapMs} ms after ${after}; the ${difficulty} tier needs ${floorMs} ms between notes in one ` +
          'lane, measured from the previous note\'s end so a hold body cannot ring into the next note',
      );
    }
  }

  return findings;
}

/**
 * The per-hand rule: two notes **on one side** must be far enough apart for one hand to play both.
 *
 * Phase 1's rule, and the deliberate mirror of rule 4 one level out. A hand reaches across the three
 * targets on its own side of the playfield, so "one finger cannot separate two notes in one lane" and
 * "one hand cannot separate two notes on one side" are the same statement about different targets —
 * which is why the floor is the same ladder (`BUDGETS[tier].minSameSideGapMs`, 380/300/240/180) and
 * joins the same monotonicity check.
 *
 * The gap is measured from the earlier note's **commitment times**, which is what makes the rule
 * cover a sustain without a second rule:
 *
 *   * a `hold` or `laneChange` is busy for its `durationMs` — the lane settles at the authored end, so
 *     a note that starts inside that body has a *negative* gap, and no positive floor admits it. The
 *     sustain corollary is therefore the `gap < 0` case rather than an extra clause;
 *   * a `flick` is busy for `GESTURE_SAMPLE_WINDOW_MS` (120 ms), the window the gesture is measured
 *     over — the committed, not instantaneous, reading that makes the charts as demanding as they are;
 *   * a `tap` is busy for nothing.
 *
 * `break` is exempt, for the reason rule 4 and `chart.ts` both give: it is drawn at the playfield
 * centre and never travels a lane, so it is not played by either hand's reach.
 *
 * The side comes from `lanes.ts#LANE_SIDES` (`GAME_LANE_SIDES`), the table the fold and the renderer
 * read — not a second mirror. An arc's side is its head `lane`: `checkCentralCrossing` (§4.1) forbids
 * an arc across the centre and `laneInvariantFindings` refuses one, so `toLane` is always on the head's
 * side and one side covers the whole drag.
 *
 * **Every pair, not only consecutive ones** — see `summarise`'s block for the measurement argument
 * and the census it was checked against (822 pairs, of which a consecutive walk finds 637).
 *
 * The comparison is `gap >= floor` passes, so `floor − 1` fails and a note landing exactly as a
 * sustain settles (gap 0) fails.
 *
 * @param notes a chart's notes
 * @param difficulty the tier whose floor applies
 * @returns {string[]} one finding per offending pair, naming both notes by index
 */
export function handFindings(notes: readonly ChartNote[], difficulty: DifficultyId): string[] {
  const floorMs = BUDGETS[difficulty].minSameSideGapMs;
  const findings: string[] = [];

  // `LANE_ORDER` order rather than a `Map`'s insertion order, exactly as `summarise` does it, so the
  // findings print left side first on every run.
  const sides: { side: string; notes: { note: ChartNote; index: number }[] }[] = [];
  const seen = new Set<string>();
  for (const lane of LANE_ORDER) {
    const side = GAME_LANE_SIDES[lane];
    if (seen.has(side)) continue;
    seen.add(side);
    sides.push({
      side,
      notes: notes
        .map((note, index) => ({ note, index }))
        .filter(({ note }) => note.type !== 'break' && GAME_LANE_SIDES[note.lane] === side)
        .sort((a, b) => a.note.timeMs - b.note.timeMs),
    });
  }

  for (const { side, notes: onSide } of sides) {
    for (let earlier = 0; earlier < onSide.length; earlier += 1) {
      const previous = onSide[earlier];
      const busyMs = commitmentMsOf(previous.note);
      const settledMs = previous.note.timeMs + busyMs;
      for (let later = earlier + 1; later < onSide.length; later += 1) {
        const current = onSide[later];
        const gapMs = current.note.timeMs - settledMs;
        if (gapMs >= floorMs) continue;

        const after =
          busyMs === 0
            ? `note ${previous.index} (${previous.note.type} at ${previous.note.timeMs} ms, lane ${previous.note.lane})`
            : `note ${previous.index}'s ${previous.note.type}, which keeps the hand busy until ${settledMs} ms`;
        findings.push(
          `note ${current.index} (${current.note.type} at ${current.note.timeMs} ms, lane ${current.note.lane}) ` +
            `is ${gapMs} ms after ${after} — both are on the ${side} hand, and the ${difficulty} tier needs ` +
            `${floorMs} ms between notes one hand plays`,
        );
      }
    }
  }

  return findings;
}

/**
 * Rule 5: the measured summary against the tier's band — `checkBudgets`, with one substitution.
 *
 * A chart with no same-lane pair has `minSameLaneGapMs: null`, and `checkBudgets` refuses a
 * non-numeric field. Passing the tier's own floor is the honest substitution: such a chart cannot
 * breach a *minimum* gap, and rule 4 reports the vacuous case in its own words if it ever matters.
 *
 * `minSameSideGapMs` gets the identical substitution for the identical reason: a chart with one note
 * per side, or none, has no per-hand gap to breach, and passing the floor keeps a measure it never
 * made out of a comparison it cannot fail.
 */
export function budgetFindings(summary: ChartSummary, difficulty: DifficultyId): string[] {
  const measured = {
    difficulty,
    noteCount: summary.noteCount,
    notesPerSecond: summary.notesPerSecond,
    peakIn2s: summary.peakIn2s,
    minSameLaneGapMs: summary.minSameLaneGapMs ?? BUDGETS[difficulty].minSameLaneGapMs,
    minSameSideGapMs: summary.minSameSideGapMs ?? BUDGETS[difficulty].minSameSideGapMs,
    maxConcurrent: summary.maxConcurrent,
    holdShare: summary.holdShare,
    tapShare: summary.tapShare,
    demandingShare: summary.demandingShare,
    laneChangeShare: summary.laneChangeShare,
    breakCount: summary.breakCount,
  };
  return checkBudgets(measured) as string[];
}

/**
 * Rule 6: the song has a BREAK section, and every break note is inside it.
 *
 * `chart.ts#breakNotesOutsideSection` compares milliseconds, inclusively at both ends, against
 * `[startMs, endMs]` — that is the bound `supply.mjs` counts the break budget against, so the two
 * agree by construction rather than by both happening to be right.
 *
 * The "at least one break" half is not repeated here: the tier's `breakCount.low` is 2 at every
 * tier, so a chart with none is already outside its band and `checkBudgets` names it. What is
 * checked here is the thing a band cannot see — *where* the breaks are.
 */
export function breakFindings(chart: Chart, timing: ChartTiming): string[] {
  const findings: string[] = [];
  const section = timing.breakSection;

  if (section === null) {
    findings.push(
      `the song has no BREAK section, so no break note can sit in one — §3.4 needs a chartable break ` +
        `and ${chart.songId}'s meta.json declares breakSection: null`,
    );
    return findings;
  }

  for (const index of breakNotesOutsideSection(chart, timing) as number[]) {
    const note = chart.notes[index];
    findings.push(
      `note ${index} is a break at ${note.timeMs} ms, outside the song's BREAK section ` +
        `[${section.startMs}, ${section.endMs}] ms — a break is drawn in the section and is a mistake ` +
        'anywhere else',
    );
  }

  return findings;
}

/**
 * One bar in ms at `bpm` — the unit the lane and hold rules are expressed in.
 *
 * Local rather than imported because `budget.mjs#checkLanePolicy` **takes** `barMs` as an argument
 * instead of exporting the conversion: the policy is a function of the song's bar and not of a
 * constant, so the one place that knows both the chart and the policy is this file. `4 × 60_000 / bpm`
 * is the same expression `LANE_CHANGE_MIN_SPACING_BARS`' doc gives, and it is the *exact* bar length,
 * never a rounded one — the policy rounds the threshold itself.
 */
function barMsOf(bpm: number): number {
  return (4 * 60_000) / bpm;
}

/**
 * The lane-change policy's three lists — phase 5's replacement for `rowFindings`.
 *
 * `rowFindings` used to live here: `checkRowPolicy`'s verdict over `chart.rows`, plus the fold print
 * `fold.mjs` produced from the same timeline. Schema v3 deleted the row timeline, and phase 5
 * milestone 1 retires `checkRowPolicy`, `ROW_POLICY` and their constants with it — that rule's last
 * driver was this file's `--self-test`, so the rule and the driver go together rather than leaving a
 * policy nothing reads.
 *
 * Three lists, because the three things they check fail independently:
 *
 *   1. **`checkLanePolicy`** — the per-tier arc count, the 4-bar head-to-tail spacing, and the two
 *      per-arc endpoint rules. It sees only what one arc and its predecessor can tell it.
 *   2. **`laneInvariantFindings` over `laneModelFrom(chart.lanes, arcs)`** — §4.3's two set-level
 *      invariants, one to three open lanes a side and no arc across the centre, accumulated over the
 *      model. This is the **first production caller** that function has ever had: it was written for
 *      this validator in phase 3 and tested only by its own suite until now, which is why the caller
 *      is what turns it from a library function into a rule.
 *   3. **the hold duration rule** — half a bar to two bars, from the chart's own bpm (§4.1, decision
 *      8). It covers `hold` **and** `laneChange`: both carry a `durationMs`, both are a gesture that
 *      lasts, and §4.1 gives the arc the same range. It is not in `budget.mjs` because it needs no
 *      tier — the bound is a function of the song, not of the difficulty.
 *
 * @param chart a parsed chart
 * @returns {string[]} one finding per violation, in the three lists' order
 */
export function laneFindings(chart: Chart): string[] {
  const findings: string[] = [];
  const arcs = chart.notes.filter(note => note.type === 'laneChange');
  const barMs = barMsOf(chart.bpm);

  const policyFindings = checkLanePolicy({
    difficulty: chart.difficulty,
    // `parseChart` refuses a `laneChange` without a `durationMs` or a `toLane`, so the defaults
    // below are unreachable for a parsed chart; they are here because `ChartNote`'s fields are
    // optional for the two note types that carry them, and a rule that reads an optional field
    // must not become the thing that throws on it.
    arcs: arcs.map(note => ({
      timeMs: note.timeMs,
      durationMs: note.durationMs ?? 0,
      lane: note.lane,
      toLane: note.toLane ?? note.lane,
    })),
    barMs,
  }) as string[];

  const specs: LaneChangeSpec[] = arcs.map(note => ({
    lane: note.lane,
    toLane: note.toLane ?? note.lane,
    timeMs: note.timeMs,
    durationMs: note.durationMs ?? 0,
  }));
  const invariantFindings = laneInvariantFindings(laneModelFrom(chart.lanes, specs), LANES);

  // The two per-arc rules the two lists share are reported **once**, by the policy. `checkLanePolicy`
  // and `laneInvariantFindings` both see §4.3.1 (no arc across the centre) and both see an arc from a
  // lane to itself, because a per-arc pass and an accumulated pass genuinely both have the fact; two
  // lines for one broken arc read like two bugs. The policy's wording wins because it names both
  // sides, and the invariant check keeps everything only it can see — the set accumulation, a closing
  // arc on a side's last lane, and an endpoint the layout does not draw.
  findings.push(
    ...policyFindings,
    ...invariantFindings.filter(finding => !policyAlreadySaid(finding, policyFindings)),
  );

  // Half a bar to two bars, with ±1 ms of slack. The slack is not cosmetic: at 168 bpm one bar is
  // 1428.571 ms, so a legal half-bar hold is 714 ms while half of that bar is 714.286 — a strict
  // comparison refuses the first legal hold any phase-5 author writes. One millisecond is the size
  // of a chart's own time resolution (every time is `round(sample / 44.1)`), so it cannot admit a
  // hold a reader would call half a bar short.
  const minMs = barMs / 2 - HOLD_DURATION_SLACK_MS;
  const maxMs = barMs * 2 + HOLD_DURATION_SLACK_MS;
  chart.notes.forEach((note, index) => {
    if (note.type !== 'hold' && note.type !== 'laneChange') return;
    const durationMs = note.durationMs ?? 0;
    if (durationMs >= minMs && durationMs <= maxMs) return;
    findings.push(
      `note ${index} is a ${note.type} lasting ${durationMs} ms; a ${note.type} lasts between half a ` +
        `bar and two bars — ${Math.round(minMs)}–${Math.round(maxMs)} ms at ${chart.bpm} bpm ` +
        `(§4.1, and ${Math.round(barMs)} ms is one bar)`,
    );
  });

  return findings;
}

/**
 * The arc index a per-arc finding names, in either module's spelling — `null` when it names none.
 *
 * The two lists label an arc differently and both spellings are load-bearing: `lanes.ts` writes
 * `change 3 (…)`, carried over from the lane model's own `changes` indexes, while `budget.mjs` writes
 * `${difficulty}: arcs[3]`. Recognising only one of them would leave the dedupe below blind to the
 * other module's findings — the duplication would come back as two lines for one broken arc, and the
 * self-test would still pass, because it only asserts the dedupe's happy path.
 */
function arcIndexOf(finding: string): number | null {
  const change = /^change (\d+) \(/.exec(finding);
  if (change !== null) return Number(change[1]);
  const indexed = /: arcs\[(\d+)\]/.exec(finding);
  return indexed === null ? null : Number(indexed[1]);
}

/**
 * The two per-arc rules both lists check, recognised by the phrase each uses for it.
 *
 * A phrase rather than a rule id because neither module exports one — these are two independent
 * readings of §4.3, and the point is that they agree about the arc, not that they share a vocabulary.
 */
const SHARED_ARC_PHRASES = ['crosses the centre', 'starts and ends on'];

/**
 * Whether a finding from `laneInvariantFindings` is one `checkLanePolicy` has already reported.
 *
 * Only the two shared per-arc rules qualify: an arc across the centre and an arc from a lane to
 * itself. Both modules see each of those, and printing both would report one broken arc as two
 * findings — the noise this validator's findings list exists to avoid. Everything else the invariant
 * check says (a side emptied, a closing arc on its last lane, a lane the layout does not draw) is
 * uniquely its own and always survives.
 */
function policyAlreadySaid(invariantFinding: string, policyFindings: readonly string[]): boolean {
  const index = arcIndexOf(invariantFinding);
  if (index === null) return false;
  const phrase = SHARED_ARC_PHRASES.find(candidate => invariantFinding.includes(candidate));
  if (phrase === undefined) return false;
  return policyFindings.some(finding => arcIndexOf(finding) === index && finding.includes(phrase));
}

/**
 * The milliseconds of slack the half-bar and two-bar bounds allow — see `laneFindings`.
 *
 * Exported so the self-test can build a hold that is 1 ms outside the bound rather than one that is
 * 1 ms outside a locally recomputed copy of it.
 */
export const HOLD_DURATION_SLACK_MS = 1;

/**
 * Header hygiene — decisions 7 and 8 of the phase plan, plus §3.3's level as a checked fact.
 *
 * `level`/`levelSuffix` are compared against `handoff.ts#SONG_LEVELS`, which is still the table the
 * song-select screen and the pause menu read. Milestone 8 makes the chart's header authoritative and
 * deletes that table; until then this check is what stops the two disagreeing silently, and `13+`
 * is the case that makes the split worth stating: `level: 13, levelSuffix: '+'`.
 */
export function headerFindings(chart: Chart): string[] {
  const findings: string[] = [];

  const firstNoteMs = chart.notes[0]?.timeMs ?? 0;
  if (firstNoteMs < FIRST_NOTE_MIN_MS) {
    findings.push(
      `the first note is at ${firstNoteMs} ms, before the ${FIRST_NOTE_MIN_MS} ms floor — ` +
        'song.ts derives the countdown window from it and countdown.ts draws four steps in the last ' +
        '1500 ms, so an earlier first note truncates or loses the countdown',
    );
  }

  if (chart.offsetMs !== OFFSET_MS_REQUIRED) {
    findings.push(
      `offsetMs is ${chart.offsetMs}, and every chart ships ${OFFSET_MS_REQUIRED} — the Offset ` +
        'setting is phase 6\'s and there is no measurement to justify a per-chart nudge yet, so a ' +
        'stray one would be an invisible timing bias',
    );
  }

  const expected = SONG_LEVELS[chart.songId][chart.difficulty];
  const actual = `${chart.level}${chart.levelSuffix ?? ''}`;
  if (actual !== expected) {
    findings.push(
      `the header says L${actual} but handoff.ts#SONG_LEVELS (project-description.md §3.3) says ` +
        `L${expected} for ${chart.songId} ${chart.difficulty} — the medallion on song select and ` +
        'the one on the results card would disagree',
    );
  }

  return findings;
}

/* -------------------------------------------------------------------------- */
/* One chart, end to end                                                      */
/* -------------------------------------------------------------------------- */

/**
 * What the report prints beyond the findings, all derived once.
 *
 * `laneCount` is the lane column phase 5 adds: `ChartReport`'s doc used to apologise for its absence
 * because schema v3's header has no row timeline to print. The column says how many lanes the chart
 * opens with, in the slot v2's `rows 4` / `rows 4-6` used — it is the same question ("how much of the
 * field is this chart asking about") asked of the thing that replaced it.
 *
 * `arcCount` and `minArcSpacingBars` are the tier table's two numbers. Spacing is measured
 * **head-to-tail** — the earlier arc's authored end to the later arc's head — which is the
 * comparison `LANE_CHANGE_MIN_SPACING_BARS` states, so the report and the rule cannot disagree.
 * `minArcSpacingBars` is `null` below two arcs, because there is no pair to measure and a `0` would
 * read as "two arcs on one instant".
 */
export type ChartReport = {
  chart: Chart;
  summary: ChartSummary;
  onsets: ReturnType<typeof onsetReport>;
  levelLabel: string;
  laneCount: number;
  arcCount: number;
  minArcSpacingBars: number | null;
};

/** Everything a chart's verdict depends on besides the chart itself. */
export type ChartContext = {
  songId: SongId;
  difficulty: DifficultyId;
  timing: ChartTiming;
  index: Map<number, EventInstant>;
  eventsLabel: string;
};

/**
 * Validate one chart value: parse it, then apply every rule, in one list of findings.
 *
 * `parseChart`'s own rejections are returned as **findings**, not thrown, because a malformed
 * committed file is a finding about that chart (exit 1), not a failure to read (exit 2). That is
 * also what lets `--self-test` assert a parse-time refusal through the same path a real file takes:
 * one route, so the self-test cannot pass while the command is broken.
 */
export function validateChartValue(
  value: unknown,
  context: ChartContext,
): { findings: string[]; report: ChartReport | null } {
  let chart: Chart;
  try {
    chart = parseChart(value, context.timing);
  } catch (error) {
    if (error instanceof ChartValidationError) {
      return { findings: [`does not parse — ${error.message}`], report: null };
    }
    throw error;
  }

  const findings: string[] = [];

  // Provenance: a chart filed under the wrong pair validates on its own terms and plays at the
  // wrong song's timing, which is the one thing no rule below would notice.
  if (chart.songId !== context.songId || chart.difficulty !== context.difficulty) {
    findings.push(
      `the file is filed as ${context.songId}.${context.difficulty} but its header says ` +
        `${chart.songId}.${chart.difficulty}`,
    );
  }

  const summary = summarise(chart.notes);
  const onsets = onsetReport(chart.notes, context.index);

  findings.push(
    ...sameLaneFindings(chart.notes, chart.difficulty),
    ...handFindings(chart.notes, chart.difficulty),
    ...budgetFindings(summary, chart.difficulty),
    ...breakFindings(chart, context.timing),
    ...headerFindings(chart),
    ...laneFindings(chart),
    ...(checkOnsets(chart.notes, context.index, context.eventsLabel) as string[]),
  );

  const arcsMs = chart.notes
    .filter(note => note.type === 'laneChange')
    .map(note => ({ timeMs: note.timeMs, endMs: note.timeMs + (note.durationMs ?? 0) }));
  let minArcSpacingMs: number | null = null;
  for (let index_ = 1; index_ < arcsMs.length; index_ += 1) {
    const gap = arcsMs[index_].timeMs - arcsMs[index_ - 1].endMs;
    if (minArcSpacingMs === null || gap < minArcSpacingMs) minArcSpacingMs = gap;
  }

  return {
    findings,
    report: {
      chart,
      summary,
      onsets,
      levelLabel: `${chart.level}${chart.levelSuffix ?? ''}`,
      laneCount: chart.lanes.length,
      arcCount: arcsMs.length,
      minArcSpacingBars: minArcSpacingMs === null ? null : minArcSpacingMs / barMsOf(chart.bpm),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* The report                                                                 */
/* -------------------------------------------------------------------------- */

/** A share as the report prints it: whole percent, because a report is read, not computed with. */
function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

/**
 * One chart's line, in `chart-format.md` §4.7's shape.
 *
 * Fixed-width columns and two-space separators, so two runs diff cleanly and a column can be read
 * down the block. Nothing here rounds a verdict: `minGap` is the measured integer, and a chart with
 * no same-lane pair prints `—` rather than a number nobody measured.
 *
 * `lanes N` sits between the level and the note count — phase 5's replacement for v2's `rows 4` /
 * `rows 4-6` column, and the same slot, because it answers the same question about the header.
 */
export function reportLine(songId: string, difficulty: string, report: ChartReport): string {
  const { summary, onsets } = report;
  const minGap = summary.minSameLaneGapMs === null ? '—' : `${summary.minSameLaneGapMs}ms`;
  const handGap = summary.minSameSideGapMs === null ? '—' : `${summary.minSameSideGapMs}ms`;
  return [
    songId.padEnd(14),
    difficulty.padEnd(9),
    `L${report.levelLabel}`.padEnd(5),
    `lanes ${report.laneCount}`,
    `${summary.noteCount} notes`,
    `${summary.notesPerSecond.toFixed(2)}/s`,
    `peak ${summary.peakIn2s}/2s`,
    `minGap ${minGap}`,
    `hand ${handGap}`,
    `sim ${summary.maxConcurrent}`,
    `hold ${percent(summary.holdShare)}`,
    `break ${summary.breakCount}`,
    `strong ${percent(onsets.strongShare)}`,
    `first ${summary.firstNoteMs}ms`,
  ].join('  ');
}

/* -------------------------------------------------------------------------- */
/* The inventory                                                              */
/* -------------------------------------------------------------------------- */

type Pair = { songId: SongId; difficulty: DifficultyId };
type Inventory = {
  present: { pair: Pair; file: string }[];
  missing: Pair[];
  unexpected: string[];
};

const pairKey = (pair: Pair): string => `${pair.songId}.${pair.difficulty}`;

/**
 * Which of the sixteen committed files exist, which are absent, and what else is lying around.
 *
 * `lyra/charts/<song>/<song>.<difficulty>.json` is the format's path (§1), so the inventory is a
 * scan of that shape rather than a list in this file: a chart added under a wrong name is reported
 * as *unexpected* instead of being silently ignored.
 */
function inventory(): Inventory {
  if (!existsSync(CHARTS_DIR)) throw new CouldNotRead(`${CHARTS_DIR} does not exist`);

  const known = new Map<string, Pair>();
  for (const songId of SONG_IDS) {
    for (const difficulty of DIFFICULTY_IDS) known.set(pairKey({ songId, difficulty }), { songId, difficulty });
  }

  const present: { pair: Pair; file: string }[] = [];
  const unexpected: string[] = [];
  const found = new Set<string>();

  for (const entry of readdirSync(CHARTS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const directory = path.join(CHARTS_DIR, entry.name);
    for (const file of readdirSync(directory).sort()) {
      if (!file.endsWith('.json')) continue;
      const key = file.slice(0, -'.json'.length);
      const pair = known.get(key);
      const relative = path.relative(LYRA_ROOT, path.join(directory, file));
      if (pair === undefined || pair.songId !== entry.name) {
        unexpected.push(relative);
        continue;
      }
      found.add(key);
      present.push({ pair, file: path.join(directory, file) });
    }
  }

  const missing = [...known.entries()].filter(([key]) => !found.has(key)).map(([, pair]) => pair);
  present.sort((a, b) => pairKey(a.pair).localeCompare(pairKey(b.pair)));
  return { present, missing, unexpected };
}

/* -------------------------------------------------------------------------- */
/* Arguments                                                                  */
/* -------------------------------------------------------------------------- */

export type CliOptions = {
  partial: boolean;
  audio: boolean;
  selfTest: boolean;
  chart: string | null;
};

/**
 * Parse the flags, or say why not.
 *
 * Pure and exported so `--self-test` can assert that an unknown argument is refused without
 * spawning a second process — the flag surface is part of the command's contract, not decoration.
 */
export function parseArgs(argv: readonly string[]): { options: CliOptions } | { error: string } {
  const options: CliOptions = { partial: false, audio: false, selfTest: false, chart: null };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--partial') options.partial = true;
    else if (arg === '--audio') options.audio = true;
    else if (arg === '--self-test') options.selfTest = true;
    else if (arg === '--chart') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) return { error: '--chart needs a <song>.<difficulty> pair' };
      options.chart = value;
      index += 1;
    } else if (arg.startsWith('--chart=')) {
      options.chart = arg.slice('--chart='.length);
    } else {
      return { error: `unknown argument ${JSON.stringify(arg)}` };
    }
  }

  if (options.selfTest && options.chart !== null) {
    return { error: '--self-test and --chart are different runs; pick one' };
  }
  if (options.selfTest && options.audio) {
    return { error: '--self-test is in-memory and cannot also decode audio' };
  }
  return { options };
}

/** `<song>.<difficulty>` → a pair, or a message naming what is wrong with it. */
function parsePair(value: string): Pair {
  const dot = value.lastIndexOf('.');
  if (dot <= 0) throw new CouldNotRead(`--chart ${describe(value)} is not a <song>.<difficulty> pair`);
  const songId = value.slice(0, dot);
  const difficulty = value.slice(dot + 1);
  if (!(SONG_IDS as readonly string[]).includes(songId)) {
    throw new CouldNotRead(`--chart names song ${describe(songId)}; the four songs are ${SONG_IDS.join(', ')}`);
  }
  if (!(DIFFICULTY_IDS as readonly string[]).includes(difficulty)) {
    throw new CouldNotRead(
      `--chart names difficulty ${describe(difficulty)}; the four tiers are ${DIFFICULTY_IDS.join(', ')}`,
    );
  }
  return { songId: songId as SongId, difficulty: difficulty as DifficultyId };
}

/* -------------------------------------------------------------------------- */
/* The audio cross-check — off the default path                              */
/* -------------------------------------------------------------------------- */

/**
 * `--audio`: decode each chart's song once, detect onsets, and measure the chart against them.
 *
 * The imports are dynamic on purpose: `ffmpeg.mjs` and `spectral.mjs` are only reachable when this
 * flag is asked for, so the default gate stays exact and fast and does not depend on a binary
 * being installed. A missing ffmpeg is exit 2, naming it — a check that silently skipped itself
 * would read as a pass.
 */
async function audioSection(
  records: SongRecord[],
  charts: { pair: Pair; report: ChartReport }[],
): Promise<{ lines: string[]; findings: string[] }> {
  let ffmpeg: typeof import('../../tools/lib/ffmpeg.mjs');
  let spectral: typeof import('../../tools/lib/spectral.mjs');
  try {
    ffmpeg = await import('../../tools/lib/ffmpeg.mjs');
    spectral = await import('../../tools/lib/spectral.mjs');
    ffmpeg.requireTools(['ffmpeg', 'ffprobe']);
  } catch (error) {
    throw new CouldNotRead(
      `--audio needs ffmpeg and ffprobe on PATH: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const analysed = new Map<string, { onsets: { sample: number }[]; sampleRate: number }>();
  const lines: string[] = [];
  const findings: string[] = [];

  for (const { pair, report } of charts) {
    const record = records.find(candidate => candidate.songId === pair.songId);
    if (record === undefined) continue;

    let analysis = analysed.get(pair.songId);
    if (analysis === undefined) {
      const file = path.join(SONGS_DIR, `${pair.songId}.m4a`);
      const probe = ffmpeg.probeJson(file);
      // `probeJson` is JavaScript, so its `stream` block infers as `{}`; the channel count is the
      // one field this needs, and `decodeToF32` refuses anything that is not a positive integer.
      const stream = probe.stream as { channels?: number };
      const decoded = ffmpeg.decodeToF32(file, { channels: Number(stream.channels ?? 2) });
      const flux = spectral.spectralFlux(decoded.channels, decoded.sampleRate);
      const onsets = spectral.detectOnsets(flux, decoded.sampleRate);
      analysis = { onsets, sampleRate: decoded.sampleRate };
      analysed.set(pair.songId, analysis);
    }

    const measured = audioAlignment({
      noteTimesMs: report.chart.notes.map(note => note.timeMs),
      onsets: analysis.onsets,
      sampleRate: analysis.sampleRate,
    });
    const audioFindings = checkAudioAlignment(measured) as string[];

    lines.push(
      `  audio ${pairKey(pair)}: median ${measured.medianMs === null ? '—' : measured.medianMs.toFixed(1)} ms, ` +
        `${percent(measured.withinRate)} within ±${measured.toleranceMs} ms, ` +
        `${measured.noteCount} notes against ${measured.onsetCount} detected onsets`,
    );
    for (const finding of audioFindings) findings.push(`${pairKey(pair)}: ${finding}`);
  }

  return { lines, findings };
}

/* -------------------------------------------------------------------------- */
/* The self-test                                                              */
/* -------------------------------------------------------------------------- */

/**
 * The four corner lanes, in `LANE_ORDER` order — the fixture's opening set and its note lanes.
 *
 * The four lanes the Easy policy pins (`budget.mjs`), so the fixture is an Easy-shaped chart by
 * construction rather than by luck; the same set v2 expressed as `count: 4` before `LANE_ORDER`'s
 * first four entries *were* the corners.
 */
const FIXTURE_LANES = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'] as const;

/**
 * The fixture's tap spacing, in ms — one constant, used everywhere the fixture is built except the
 * density case.
 *
 * 550 rather than 500 because of the per-hand rule's arithmetic: consecutive same-side notes are two
 * taps apart, and the fixture's sustains commit a hand for half a bar (714 ms), so the spacing has to
 * clear `2 × spacing ≥ 714 + 380 = 1094` in principle (≥ 547). Measured, the real tap grid clears it
 * a little earlier — **538 ms** is the first spacing that selects the sparse grid (61 taps rather
 * than 80) and holds a 715 ms same-side minimum, so 550 is the first round number above the
 * boundary. See `fixtureChart`'s doc-block for the measurement, including the 0.8 % density margin
 * this value leaves.
 */
const FIXTURE_SPACING_MS = 550;

/**
 * A layer that re-types fixture notes before they are sorted — how the arc and hold cases are built.
 *
 * Keyed by the note's position in the **tap list** rather than by time, so a case says "the eleventh
 * tap becomes this arc" and every rule sees a chart whose times are still real event instants. That
 * matters: `checkOnsets` requires every note to sit on an instant the synth wrote, and an arc or a
 * hold at an invented timestamp would be refused by rule 3 instead of by the rule under test.
 */
type FixtureLayer = {
  /** Tap index → the fields to overlay on that note. */
  replacements?: Readonly<Record<number, Record<string, unknown>>>;
};

/**
 * The fixture's one legal arc, in place of the eleventh tap.
 *
 * `lowerLeft → left` is an **opening** arc at the four-corner opening set — the one shape Easy's
 * single mandated arc takes — and its length is **half a bar** at Neon Skyline's 168 bpm (714 ms),
 * which is inside §4.1's half-a-bar-to-two-bars range and at its lower edge.
 *
 * Phase 1 gave it that length. It was one bar (1429 ms) before, and the per-hand rule refused it: the
 * arc's span ended 1429 ms after its head, which swallowed the left-side tap two taps later, 1100 ms
 * after the head at the fixture's spacing. An arc is a *commitment* — the hand is busy until the lane
 * settles — so a one-bar arc on a 1100 ms same-side grid is genuinely unplayable, and the fix is
 * arithmetic rather than a policy hole: half a bar clears the floor with 1100 − 714 = 386 ms to spare.
 */
function fixtureArc(record: SongRecord): Record<string, unknown> {
  return {
    type: 'laneChange',
    lane: 'lowerLeft',
    toLane: 'left',
    durationMs: Math.round(barMsOf(record.meta.schema.bpm) / 2),
  };
}

/**
 * The known-good fixture, built from **the committed `neon-skyline.events.json`**.
 *
 * It has to be built from real events, because rule 3's first half is exact: no invented timestamp
 * on any of the four songs satisfies "this instant is one the synth wrote". So the fixture selects
 * real attack instants from section A onward, at least `FIXTURE_SPACING_MS` apart, and spreads them
 * over the four corner lanes — giving an Easy-shaped chart that sits inside every band of Neon
 * Skyline Easy by measurement rather than by hope:
 *
 *   64 notes over 42.322 s = 1.5122 notes/s (band 1.5–2.6), peak 4 in 2 s (≤ 7),
 *   smallest same-lane gap 2143 ms (≥ 380), smallest same-side gap 715 ms (≥ 380),
 *   3 breaks inside the BREAK window (2–3), first note 8571 ms,
 *   `lanes` = the four corners, `level: 3`, one opening arc of half a bar.
 *
 * **The spacing is 550 ms, and that number is arithmetic rather than taste** (phase 1, milestone 1).
 * The per-hand rule gives a note on one side 380 ms at Easy measured from the *other* note's
 * commitment, and the fixture's two sustains are half a bar (714 ms), so same-side notes must be at
 * least 714 + 380 = 1094 ms apart. The four-corner rotation puts consecutive same-side notes two
 * taps apart, which asks for spacing ≥ 547 in principle; measured on this song's grid the tap pattern
 * switches from 80 taps to 61 at **538 ms**, and every spacing from 538 to 625 produces the same
 * 64 notes with a 715 ms same-side minimum. 550 is the first round number above that boundary. At the
 * old 500 ms the arc (then a full bar, 1429 ms) swallowed the left-side tap two indices later, and the
 * half-bar hold left only 357 ms before the next left note — two violations, refused.
 *
 * **The density is the tight edge of this fixture, and it is stated rather than glossed.** The 61-tap
 * grid gives 64 notes over 42.322 s = 1.5122 notes/s against a 1.5 floor — **0.8 % of margin**. Every
 * spacing from 538 to 625 produces identically 1.5122, so this is a plateau rather than a knife-edge:
 * there is no value in that range that improves it, and none below 538 that clears the hand rule. A
 * fourth break is not available (Easy's `breakCount` is 2–3) and a denser grid re-breaks the hand
 * rule. It is still the right fixture: it is a *legal* chart, which is the one thing the passing case
 * has to prove, and it proves it with 0.8 % to spare rather than comfortably.
 *
 * **Schema v3 as of phase 2 milestone 2.** The value carries `schemaVersion: 3` and a `lanes` header
 * instead of `rows`, and every note names a `LaneId`.
 *
 * **Phase 5 milestone 2 gives it an arc.** Easy's lane policy mandates exactly one, so a fixture
 * without one is no longer a legal Easy chart and the "known-good fixture passes" case below would
 * fail on the count rule — the count is a floor *and* a ceiling (`budget.mjs#LANE_POLICY`), which is
 * the whole reason the passing case is worth keeping: it is the only case that proves a *legal* arc
 * clears the policy through the real path, rather than only that an illegal one is caught.
 *
 * `--self-test` asserts it passes **first**, before any mutation: otherwise "every mutation is
 * refused" would read as a working gate while a green run was impossible — the reason
 * `check-palette-sync.mjs#selfTest` leads with the passing case too.
 *
 * The spacing is a parameter so the density mutation can rebuild the same fixture denser without
 * inventing a second fixture that no rule has vetted, and `layer` re-types individual notes so the
 * arc and hold cases do the same.
 */
function fixtureChart(record: SongRecord, spacingMs: number, layer: FixtureLayer = {}): Record<string, unknown> {
  const breakSection = record.timing.breakSection;
  if (breakSection === null) throw new CouldNotRead('neon-skyline has no BREAK section, so no fixture can be built');

  const sectionA = record.meta.sections.find(section => section.name === 'A');
  if (sectionA === undefined) throw new CouldNotRead('neon-skyline has no section A');

  const attackInstants = [...record.index.values()]
    .filter(instant => instant.hasAttack && instant.timeMs >= timeMsOfSample(sectionA.startSample))
    .map(instant => instant.timeMs)
    .sort((a, b) => a - b);

  const taps: number[] = [];
  for (const timeMs of attackInstants) {
    if (taps.length === 0 || timeMs >= taps[taps.length - 1] + spacingMs) taps.push(timeMs);
  }

  const used = new Set(taps);
  const availableForBreaks = attackInstants.filter(
    timeMs => timeMs >= breakSection.startMs && timeMs <= breakSection.endMs && !used.has(timeMs),
  );
  if (availableForBreaks.length < 3) {
    throw new CouldNotRead('neon-skyline\'s BREAK section has fewer than three unused attack instants');
  }
  const breaks = [0, 1, 2].map(index => availableForBreaks[Math.floor((index * availableForBreaks.length) / 3)]);

  const replacements = layer.replacements ?? {};
  const notes: Record<string, unknown>[] = [
    ...taps.map((timeMs, index) => ({
      timeMs,
      lane: FIXTURE_LANES[index % FIXTURE_LANES.length],
      type: 'tap',
      ...(replacements[index] ?? {}),
    })),
    // A break's lane is required by the format and carries no meaning (`types.ts#ChartNote`). One
    // corner is named, which keeps the fixture's lanes inside its own header — `parseChart` checks
    // that every authored lane is an id the layout draws, for breaks too.
    ...breaks.map(timeMs => ({ timeMs, lane: 'upperLeft', type: 'break' })),
  ].sort((a, b) => (a.timeMs as number) - (b.timeMs as number));

  return {
    schemaVersion: 3,
    songId: 'neon-skyline',
    difficulty: 'easy',
    level: 3,
    bpm: record.meta.schema.bpm,
    offsetMs: 0,
    lanes: [...FIXTURE_LANES],
    notes,
  };
}

/**
 * The tap index the fixture's default arc replaces, and the index a case adds its own gesture at.
 *
 * Beyond the first two taps on purpose: cases 1, 2 and 12 mutate `notes[0]`/`notes[1]` to build a
 * same-lane collision and a stray `durationMs`, and an arc sitting there would make those mutations
 * legal or already-refused for the wrong reason.
 */
const FIXTURE_ARC_INDEX = 10;
const FIXTURE_SECOND_INDEX = 40;

type SelfTestCase = {
  name: string;
  /** The chart value to validate; may be a mutation of the baseline. */
  value: unknown;
  /** The event index to validate against — only the `fx` case overrides it (see below). */
  index?: Map<number, EventInstant>;
  /** The tier whose bands apply; the baseline is easy. */
  difficulty?: DifficultyId;
  /** A substring the refusal must contain, or `null` for "this must pass". */
  expect: string | null;
};

/** Run the self-test and return its exit code: 0 every case behaved, 1 otherwise. */
function runSelfTest(records: SongRecord[]): number {
  const record = records.find(candidate => candidate.songId === 'neon-skyline');
  if (record === undefined) throw new CouldNotRead('neon-skyline is not among the loaded songs');

  const baseline = fixtureChart(record, FIXTURE_SPACING_MS, {
    replacements: {
      [FIXTURE_ARC_INDEX]: fixtureArc(record),
      // Exactly half a bar, rounded down — the `HOLD_DURATION_SLACK_MS` case. At 168 bpm half a bar is
      // 714.2857 ms, so the shortest legal hold anyone can write is 714 ms, and a strict comparison
      // against `barMs / 2` would refuse it. Putting it in the baseline rather than in a case of its own
      // makes "the known-good fixture passes every rule" above the assertion that the slack is enough.
      [FIXTURE_SECOND_INDEX]: { type: 'hold', durationMs: Math.floor(barMsOf(record.meta.schema.bpm) / 2) },
    },
  });
  const context: ChartContext = {
    songId: 'neon-skyline',
    difficulty: 'easy',
    timing: record.timing,
    index: record.index,
    eventsLabel: 'neon-skyline.events.json',
  };

  const baselineNotes = baseline.notes as { timeMs: number; lane: string; type: string; durationMs?: number }[];
  const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

  // Two consecutive taps, used by the same-lane and hold-body cases: a hold whose body ends 379 ms
  // before the next note in its lane is 1 ms inside Easy's 380 ms floor, and one whose body runs
  // 1 ms past it is the collision §4.3's second half exists for.
  const pairStart = 0;
  const pairEnd = 1;
  const pairGapMs = baselineNotes[pairEnd].timeMs - baselineNotes[pairStart].timeMs;

  const cases: SelfTestCase[] = [];

  // 0. The unperturbed fixture. First, and it must pass — see `fixtureChart`.
  cases.push({ name: 'the known-good fixture passes every rule', value: clone(baseline), expect: null });

  // 1. Same-lane pair 1 ms inside the tier's floor.
  {
    const value = clone(baseline) as { notes: { timeMs: number; lane: string; type: string; durationMs?: number }[] };
    const head = value.notes[pairStart];
    const next = value.notes[pairEnd];
    // One id, not one index: neighbouring taps in the fixture already share a lane, so this is
    // stating which lane rather than forcing a collision.
    head.lane = 'upperLeft';
    next.lane = 'upperLeft';
    head.type = 'hold';
    head.durationMs = pairGapMs - (BUDGETS.easy.minSameLaneGapMs - 1);
    cases.push({ name: 'a same-lane pair 1 ms inside the tier gap is refused', value, expect: 'needs 380 ms' });
  }

  // 2. A hold whose body collides with the next note in its lane.
  {
    const value = clone(baseline) as { notes: { timeMs: number; lane: string; type: string; durationMs?: number }[] };
    const head = value.notes[pairStart];
    const next = value.notes[pairEnd];
    head.lane = 'upperLeft';
    next.lane = 'upperLeft';
    head.type = 'hold';
    head.durationMs = pairGapMs + 1;
    cases.push({ name: 'a hold body colliding with the next note in its lane is refused', value, expect: 'ring into the next note' });
  }

  // 3. A note 1 ms off every event instant — the exact half of rule 3.
  {
    const value = clone(baseline) as { notes: { timeMs: number }[] };
    value.notes[0].timeMs += 1;
    cases.push({ name: 'a note 1 ms off every event instant is refused', value, expect: 'is on no event instant' });
  }

  // 4. A tap on an instant whose only voice is `fx`.
  //
  // Measured on the committed audio: **no instant in any of the four songs is fx-only** — every
  // `fx` event shares its millisecond with an attack voice (Neon 6 such instants, and 0 fx-only).
  // So this branch cannot be exercised by a real instant, and the mutation is made where the rule
  // reads: the index. That is not a weaker test — `checkOnsets` takes the index as its input, and
  // this asserts the branch that turns "some event here is an attack" into a refusal.
  {
    const fxInstant = baselineNotes[0].timeMs;
    const index = new Map(record.index);
    index.set(fxInstant, { timeMs: fxInstant, voices: ['fx'], hasAttack: false, hasStrong: false });
    cases.push({
      name: 'a tap on an fx-only instant is refused',
      value: clone(baseline),
      index,
      expect: 'none of those is an attack voice',
    });
  }

  // 5. Density above the band's ceiling: the same fixture at 250 ms spacing (3.45 notes/s).
  //
  //    This case keeps its deliberate 250 ms while every other build of the fixture uses
  //    `FIXTURE_SPACING_MS`: the whole point is the density, and 250 is the value that breaches the
  //    ceiling. Its hand rule is checked rather than assumed, because a denser grid is exactly where a
  //    reviewer would expect a second fault: the same-side minimum measures **535 ms** (taps are
  //    250 ms apart and the rotation puts the same side two taps apart), which clears Easy's 380 ms
  //    floor with `handFindings` empty. So density is the only thing wrong here, and that is measured
  //    rather than asserted — if a future rotation made it two faults, the assertion below would still
  //    pass, and this comment would be the thing that was wrong.
  cases.push({
    name: 'density above the band ceiling is refused',
    value: fixtureChart(record, 250),
    expect: 'above the band\'s ceiling',
  });

  // 6. A break outside the BREAK section.
  //
  //    The mutation has to relocate the note as well as retime it: moving the last break to an
  //    OUTRO instant that is *later* than every tap would leave it at its old array position, and
  //    `parseChart`'s strictly-increasing rule would refuse it before rule 6 was ever reached —
  //    the self-test would then pass for the wrong reason. So the break is removed from its slot
  //    and appended, which keeps file order valid and leaves the break-section rule as the only
  //    thing broken.
  {
    const value = clone(baseline) as { notes: { timeMs: number; lane: string; type: string }[] };
    const section = record.timing.breakSection as { startMs: number; endMs: number };
    const lastTapMs = Math.max(...value.notes.filter(note => note.type === 'tap').map(note => note.timeMs));
    const outside = [...record.index.values()]
      .filter(instant => instant.hasAttack && instant.timeMs > section.endMs && instant.timeMs > lastTapMs)
      .map(instant => instant.timeMs)
      .sort((a, b) => a - b)[0];
    if (outside === undefined) throw new CouldNotRead('neon-skyline has no instant after its BREAK section to move a break to');

    const lastBreak = value.notes.map(note => note.type).lastIndexOf('break');
    value.notes.splice(lastBreak, 1);
    value.notes.push({ timeMs: outside, lane: 'upperLeft', type: 'break' });
    cases.push({ name: 'a break outside the BREAK section is refused', value, expect: 'outside the song\'s BREAK section' });
  }

  // 7. A first note at 2999 ms — decision 7.
  {
    const value = clone(baseline) as { notes: { timeMs: number }[] };
    value.notes[0].timeMs = 2999;
    cases.push({ name: 'a first note at 2999 ms is refused', value, expect: 'before the 3000 ms floor' });
  }

  // 8. A nonzero offsetMs — decision 8.
  {
    const value = clone(baseline) as { offsetMs: number };
    value.offsetMs = 12;
    cases.push({ name: 'a nonzero offsetMs is refused', value, expect: 'offsetMs is 12' });
  }

  // 9. A note on a lane id the layout does not draw — `parseChart`'s lane rule in v3, and the one
  //    lane-shaped refusal v3 keeps (D5/D6). v2's "a lane equal to the row count at its time" has no
  //    v3 analogue: ids are names, membership in the header's `lanes` is not required, and a note on
  //    a closed lane is folded rather than refused. So this case moves to the rule that does exist.
  {
    const value = clone(baseline) as { notes: { lane: string }[] };
    value.notes[1].lane = 'upLeft';
    cases.push({ name: 'a note on a lane id the layout does not draw is refused', value, expect: 'expected one of' });
  }

  // 10. A wrong level against §3.3's table.
  {
    const value = clone(baseline) as { level: number };
    value.level = 4;
    cases.push({ name: 'a level that disagrees with §3.3 is refused', value, expect: 'SONG_LEVELS' });
  }

  // 11. A `lanes` header with every lane on one side — the rule v3 *adds* in place of v2's
  //     row-timeline policy. A chart that opens with no lane on a side has no target there to aim
  //     at, so `parseChart` refuses the header rather than letting the fold discover it.
  {
    const value = clone(baseline) as { lanes: string[] };
    value.lanes = ['upperLeft', 'lowerLeft', 'left'];
    cases.push({ name: 'a lanes header with every lane on one side is refused', value, expect: 'has no lane on' });
  }

  // 12. `durationMs` on a tap — `parseChart`'s "only a hold or a laneChange has a duration" half,
  //     proving the parse-time rules reach the same findings list the other rules write into.
  {
    const value = clone(baseline) as { notes: { durationMs?: number }[] };
    value.notes[0].durationMs = 100;
    cases.push({
      name: 'a tap carrying a durationMs is refused',
      value,
      expect: 'only a hold or a laneChange has a duration',
    });
  }

  // 13. Easy with two arcs — the count rule, driven through `validateChartValue` so it is proved
  //     through the real path. The second arc sits head-to-tail clear of the first by more than four
  //     bars, so the count is the only policy thing wrong: a case that failed on two rules would not
  //     prove the count rule ran. (Since phase 1 it also carries hand findings, because a second
  //     one-bar arc commits the left hand for a bar on a 1100 ms same-side grid — the assertion is on
  //     the count substring, and that is stated rather than papered over.)
  {
    const value = fixtureChart(record, FIXTURE_SPACING_MS, {
      replacements: {
        [FIXTURE_ARC_INDEX]: fixtureArc(record),
        [FIXTURE_SECOND_INDEX]: { type: 'laneChange', lane: 'left', toLane: 'lowerLeft', durationMs: Math.round(barMsOf(record.meta.schema.bpm)) },
      },
    });
    cases.push({ name: 'an easy chart with two arcs is refused', value, expect: 'this tier\'s policy is 1' });
  }

  // 14. An arc whose endpoints are on different sides — §4.3.1, through `laneInvariantFindings`.
  //     Reported by both the policy and the model check, which is deliberate: the per-arc pass and
  //     the accumulated pass see the same §4.3.1, so either finding is a correct answer and the case
  //     asserts the invariant's own words.
  {
    const value = fixtureChart(record, FIXTURE_SPACING_MS, {
      replacements: {
        [FIXTURE_ARC_INDEX]: { ...fixtureArc(record), lane: 'upperLeft', toLane: 'right' },
      },
    });
    cases.push({ name: 'an arc whose endpoints are on different sides is refused', value, expect: 'crosses the centre' });
  }

  // 15. A hold of three bars — §4.1's two-bar ceiling. Easy's bars are 1428.571 ms, so 3 bars is
  //     4285 ms; the tap it replaces keeps its real event instant, so the duration rule is what this
  //     case is about. It also carries three hand findings (measured: same-side minimum −2857 ms),
  //     because a 4285 ms hold swallows the two left-side taps that follow it — which is correct, and
  //     the assertion is on the duration substring rather than a claim that duration is the only fault.
  {
    const barMs = barMsOf(record.meta.schema.bpm);
    const value = fixtureChart(record, FIXTURE_SPACING_MS, {
      replacements: {
        [FIXTURE_ARC_INDEX]: fixtureArc(record),
        [FIXTURE_SECOND_INDEX]: { type: 'hold', durationMs: Math.round(barMs * 3) },
      },
    });
    cases.push({ name: 'a hold of three bars is refused', value, expect: 'lasts between half a bar and two bars' });
  }

  // 16–18. The per-hand rule, driven through `validateChartValue` — phase 1's rule, and the pair of
  //     cases (16 refused / 17 passing) that proves it is "a hand is busy", not "no notes during a
  //     hold".
  //
  //     The fixture rotates `upperLeft, upperRight, lowerLeft, lowerRight`, so even tap indices are on
  //     the **left** and consecutive same-side notes are two taps apart — 1100 ms at
  //     `FIXTURE_SPACING_MS`. A one-bar hold (1429 ms) at an even index therefore swallows the
  //     left-side tap two indices later; a half-bar one does not (the baseline's own hold is the
  //     half-bar case and passes). `tapIndex` walks the non-break notes, so the three breaks in the
  //     BREAK section cannot shift the index a case names.
  {
    const barMs = barMsOf(record.meta.schema.bpm);
    type MutableNote = { timeMs: number; lane: string; type: string; durationMs?: number };
    const tapIndex = (value: { notes: { type: string }[] }, index: number) =>
      value.notes.filter(note => note.type !== 'break')[index] as MutableNote;

    // 16. A note inside a sustain **on the same side**, refused through the real path.
    {
      const value = clone(baseline) as { notes: { type: string }[] };
      const head = tapIndex(value, 20);
      head.type = 'hold';
      head.durationMs = Math.round(barMs);
      cases.push({
        name: 'a note inside a same-side hold is refused',
        value,
        expect: 'both are on the left hand',
      });
    }

    // 17. The **same** note on the other side passes. This is the case that separates "a hand is
    //     busy" from "no notes during a hold": the hold is still ringing and the chart is legal,
    //     because the hold is on the left and the swallowed tap is now on the right. Asserted as
    //     passing *every* rule, so a rule that refused any note during a hold would fail it.
    {
      const value = clone(baseline) as { notes: { type: string; lane: string }[] };
      const head = tapIndex(value, 20);
      head.type = 'hold';
      head.durationMs = Math.round(barMs);
      tapIndex(value, 22).lane = 'upperRight';
      cases.push({
        name: 'the same note on the other side of the hold passes',
        value,
        expect: null,
      });
    }

    // 18. A note at exactly the instant a hold settles — gap 0, the boundary the definition is exact
    //     about. The duration is read from the pair rather than assumed: the fixture's spacing is a
    //     *floor* on the tap grid ("at least 550 ms apart"), not an exact period, so the same-side
    //     gap is ≥ 1100 ms and case 17's numbers will not do. Setting the hold to the actual distance
    //     between the two left-side notes makes it settle on the instant the second lands, which is
    //     gap 0 for the hand and still a legal hold inside half a bar to two bars.
    {
      const value = clone(baseline) as { notes: { type: string }[] };
      const head = tapIndex(value, 20);
      const settled = tapIndex(value, 22).timeMs;
      head.type = 'hold';
      head.durationMs = settled - head.timeMs;
      cases.push({
        name: 'a note at the instant a hold settles (gap 0) is refused',
        value,
        expect: 'is 0 ms after',
      });
    }
  }

  const results: { name: string; ok: boolean; detail: string[] }[] = [];

  for (const testCase of cases) {
    const findings = validateChartValue(testCase.value, {
      ...context,
      difficulty: testCase.difficulty ?? context.difficulty,
      index: testCase.index ?? context.index,
    }).findings;

    if (testCase.expect === null) {
      results.push({
        name: testCase.name,
        ok: findings.length === 0,
        detail: findings.length === 0 ? [] : findings,
      });
    } else {
      const matched = findings.some(finding => finding.includes(testCase.expect as string));
      results.push({
        name: testCase.name,
        ok: matched,
        detail: matched ? [] : [...findings, `(no finding contained ${describe(testCase.expect)})`],
      });
    }
  }

  // 19. The differential pair that proves `GESTURE_SAMPLE_WINDOW_MS` is **in** the rule rather than
  //     beside it: the same time difference, once after a flick and once after a tap.
  //
  //     Driven against `handFindings` directly, because the timestamps are invented and rule 3
  //     (`checkOnsets`) would refuse them before the hand rule was reached — the reason this and case
  //     20 are the two pure-rule drives rather than `validateChartValue` cases. 420 ms apart at Easy
  //     is 420 ms for a tap (≥ 380, legal) and 300 ms after a flick's 120 ms commitment (< 380,
  //     refused): the only thing that differs between the two lists is the earlier note's type.
  {
    const floorMs = BUDGETS.easy.minSameSideGapMs;
    const gapMs = 420;
    const base = { timeMs: 10_000, lane: 'upperLeft' as LaneId };
    const afterFlick = handFindings(
      [
        { ...base, type: 'flick' },
        { timeMs: base.timeMs + gapMs, lane: 'lowerLeft', type: 'tap' },
      ],
      'easy',
    );
    const afterTap = handFindings(
      [
        { ...base, type: 'tap' },
        { timeMs: base.timeMs + gapMs, lane: 'lowerLeft', type: 'tap' },
      ],
      'easy',
    );
    const flickRefused = afterFlick.length === 1 && afterFlick[0].includes(`${gapMs - GESTURE_SAMPLE_WINDOW_MS} ms after`);
    results.push({
      name: `a tap ${gapMs} ms after a flick on one side is refused, and after a tap it passes`,
      ok: flickRefused && afterTap.length === 0,
      detail:
        flickRefused && afterTap.length === 0
          ? []
          : [
              `after a flick (${GESTURE_SAMPLE_WINDOW_MS} ms commitment, so ${gapMs - GESTURE_SAMPLE_WINDOW_MS} ms of ` +
                `gap against ${floorMs}): ${afterFlick.length === 0 ? 'no finding — the flick is being treated as instantaneous' : afterFlick.join(' | ')}`,
              `after a tap (${gapMs} ms of gap): ${afterTap.length === 0 ? 'passed, as it must' : afterTap.join(' | ')}`,
            ],
    });
  }

  // 20. The pure-rule drive, cheap and exact: a two-note list 100 ms apart on one side is **exactly
  //     one** finding, and the same pair with the second note re-sided is none. Case 16 proves the
  //     rule through the whole validator; this proves the rule itself counts pairs the way it says it
  //     does, with no fixture, no song and no other rule in the answer.
  {
    const first: ChartNote = { timeMs: 10_000, lane: 'upperLeft', type: 'tap' };
    const second: ChartNote = { timeMs: 10_100, lane: 'lowerLeft', type: 'tap' };
    const violation = handFindings([first, second], 'easy');
    const reSided = handFindings([first, { ...second, lane: 'lowerRight' }], 'easy');
    results.push({
      name: 'handFindings returns one finding for a two-note violation and none for the same pair re-sided',
      ok: violation.length === 1 && reSided.length === 0,
      detail:
        violation.length === 1 && reSided.length === 0
          ? []
          : [
              `same side: ${violation.length} finding(s), expected exactly 1` +
                (violation.length === 0 ? '' : ` — ${violation.join(' | ')}`),
              `re-sided: ${reSided.length} finding(s), expected 0` +
                (reSided.length === 0 ? '' : ` — ${reSided.join(' | ')}`),
            ],
    });
  }

  // The lane-change policy, driven directly, because the Easy fixture cannot reach the spacing rule
  // past its own one-arc count: two hand-written arcs one bar apart, at a tier whose count is 4 so
  // the count finding is not what this case is about. `checkLanePolicy` is the rule, and
  // `budget.mjs`'s header names this self-test as the place it is driven.
  {
    const barMs = barMsOf(record.meta.schema.bpm);
    const findings = checkLanePolicy({
      difficulty: 'expert',
      barMs,
      arcs: [
        { timeMs: 10_000, durationMs: Math.round(barMs), lane: 'upperLeft', toLane: 'lowerLeft' },
        { timeMs: 10_000 + Math.round(barMs), durationMs: Math.round(barMs), lane: 'lowerLeft', toLane: 'upperLeft' },
      ],
    }) as string[];
    const matched = findings.some(finding => finding.includes('lane changes must be at least'));
    results.push({
      name: 'an arc one bar after the previous one ends is refused',
      ok: matched,
      detail: matched ? [] : findings,
    });
  }

  // The lane-set fold's mirror, cross-checked against the game's own fold — the one thing that can
  // catch a tuning edit moving `targetInset` in `geometry.ts` (and so the game's fold) without moving
  // `fold.mjs`'s restated targets. This is the cross-check `budget.mjs`'s header and
  // `chart-format.md` §9 assign to this milestone, and the reason it lives here is that this file
  // is the only caller under `tsx` that can import both sides.
  {
    const sets = reachableLaneSets();
    const mismatched: string[] = [];
    for (const authored of LANE_ORDER) {
      for (const live of sets) {
        // `reachableLaneSets()` is JavaScript, so its rows infer as `string[]`; the cross-check's
        // whole subject is that those strings are `geometry.ts`'s lane ids, and a set holding
        // anything else would make `foldLane` fall back rather than fold — so narrowing here rather
        // than casting is what keeps that claim asserted.
        const asLaneSet = live.filter((id): id is LaneId => (LANE_ORDER as readonly string[]).includes(id));
        if (asLaneSet.length !== live.length) {
          mismatched.push(`fold.mjs enumerated ${live.join('+')}, which contains a lane geometry.ts does not draw`);
          continue;
        }
        const mirror = foldLaneMirror(authored, live);
        const game = foldLane(authored, asLaneSet, LANES);
        if (mirror !== game) mismatched.push(`${authored} into ${live.join('+')}: fold.mjs ${mirror}, lanes.ts ${game}`);
      }
    }
    const expectedCases = LANE_ORDER.length * LANE_SET_COUNT;
    results.push({
      name: `fold.mjs#foldLane agrees with lanes.ts#foldLane over ${expectedCases} case(s)`,
      ok: mismatched.length === 0 && sets.length === LANE_SET_COUNT,
      detail:
        mismatched.length === 0
          ? []
          : [
              ...mismatched.slice(0, 5),
              `${mismatched.length} disagreement(s) — fold.mjs's REFERENCE_TARGETS no longer stands in the same ` +
                'order as geometry.ts\'s targets',
            ],
    });
  }

  // The lane-model mirrors, compared against the game itself. `budget.mjs`'s header assigns this
  // case to this self-test by name: `LANE_SIDES` and `LANE_COUNT_MAX` are restated in a `.mjs`
  // because `tools/` cannot resolve `@/…` or the extensionless `./geometry` import, and a mirror's
  // only honest oracle is the thing it mirrors. Importing both sides is what `tsx` is for, which is
  // why the assertion lives here and not in either module.
  //
  // Three copies now exist — `lanes.ts` (the authority), `budget.mjs` (`checkLanePolicy`'s "are these
  // two endpoints on one side") and `fold.mjs` (`foldLane`'s nearest-open-lane-on-a-side search) — so
  // this asserts all three agree per lane, and that both restatements of the layout's size agree with
  // `geometry.ts#LANE_ORDER`. A tuning or authoring edit that reordered one table and not the others
  // would otherwise show up as a fold that disagrees with the game only on a chart nobody has written
  // yet, which is the least findable kind of defect this validator can ship.
  {
    const disagreements: string[] = [];
    for (const lane of LANE_ORDER) {
      const drawn = GAME_LANE_SIDES[lane];
      if (BUDGET_LANE_SIDES[lane] !== drawn) {
        disagreements.push(`budget.mjs puts ${lane} on the ${BUDGET_LANE_SIDES[lane]} side, lanes.ts the ${drawn} side`);
      }
      if (FOLD_LANE_SIDES[lane] !== drawn) {
        disagreements.push(`fold.mjs puts ${lane} on the ${FOLD_LANE_SIDES[lane]} side, lanes.ts the ${drawn} side`);
      }
    }
    // Sizes, both directions: a restatement short a lane would make every "are these two lanes on one
    // side" answer permissive (an unknown id compares `undefined === undefined`), and one long a lane
    // would let a set name a lane the layout does not draw.
    for (const [name, count] of [
      ['budget.mjs#LANE_COUNT_MAX', LANE_COUNT_MAX],
      ['fold.mjs#LANE_COUNT', FOLD_LANE_COUNT],
    ] as const) {
      if (count !== LANE_ORDER.length) {
        disagreements.push(`${name} is ${count}, geometry.ts#LANE_ORDER has ${LANE_ORDER.length}`);
      }
    }
    if (LANES.length !== LANE_ORDER.length) {
      disagreements.push(`geometry.ts#LANES has ${LANES.length} lanes but LANE_ORDER has ${LANE_ORDER.length}`);
    }
    results.push({
      name: 'LANE_SIDES and the layout size agree with lanes.ts and geometry.ts',
      ok: disagreements.length === 0,
      detail: disagreements,
    });
  }

  // The lane policy's own table, read through the same `DIFFICULTY_IDS` order: `LANE_POLICY` is keyed
  // by tier, and a tier added to one list and not the other would make `checkLanePolicy` refuse every
  // chart at that tier with `undefined` as the count.
  {
    const names = Object.keys(LANE_POLICY);
    const same = names.length === DIFFICULTY_IDS.length && names.every((name, index) => name === DIFFICULTY_IDS[index]);
    results.push({
      name: 'Object.keys(LANE_POLICY) is DIFFICULTY_IDS, in order',
      ok: same,
      detail: same ? [] : [`LANE_POLICY has ${describe(names)}, DIFFICULTY_IDS has ${describe([...DIFFICULTY_IDS])}`],
    });
  }

  // The one cross-check `budget.mjs`'s header and `chart-format.md` §9 assign to this milestone,
  // because it needs `tsx`: the restatement's keys are the tier list, in order. (The row-spacing
  // half of this pair went with the free-standing swipe: `ROW_CHANGE_MIN_SPACING_MS` no longer
  // mirrors a constant in `lanes.ts`, so there is nothing left to cross-check it against.)
  {
    const names = Object.keys(BUDGETS);
    const same = names.length === DIFFICULTY_IDS.length && names.every((name, index) => name === DIFFICULTY_IDS[index]);
    results.push({
      name: 'Object.keys(BUDGETS) is DIFFICULTY_IDS, in order',
      ok: same,
      detail: same ? [] : [`BUDGETS has ${describe(names)}, DIFFICULTY_IDS has ${describe([...DIFFICULTY_IDS])}`],
    });
  }
  {
    const findings = budgetPolicyFindings() as string[];
    results.push({ name: 'the budget policy is internally consistent', ok: findings.length === 0, detail: findings });
  }

  // The lane-change band's reachability, recomputed from the songs rather than trusted.
  //
  // An arc is one note and `LANE_POLICY` pins the count exactly, so a tier's share is nothing but
  // `count / noteCount`. That makes the band easy to set to a number no legal chart can reach: the
  // 0.10 floor an earlier draft carried was, by roughly 5–10× at every tier, which turned the
  // known-good fixture red and would have been unsatisfiable for milestones 3–6 to author against.
  //
  // The **floor** bound below is rigorous and assumption-free: a chart inside its density band holds
  // at most `notesPerSecond.high × span` notes, and no span exceeds a song's play window, so its
  // share cannot fall below `count / (high × the longest window)`. The **ceiling** bound is the
  // matching statement at the sparsest density and *does* carry an assumption — that a chart plays
  // most of its song. That is true of all sixteen committed charts and of what milestones 3–6
  // re-author, and it is stated here rather than hidden, because a future chart deliberately
  // confined to one section would sit above it and would be a legal chart the ceiling refused.
  {
    const windowsMs = records.map(record => {
      const sectionA = record.meta.sections.find(section => section.name === 'A');
      if (sectionA === undefined) {
        throw new CouldNotRead(`${record.songId} has no section A, so no play window can bound the lane-change share`);
      }
      return timeMsOfSample(record.meta.schema.lengthSamples) - timeMsOfSample(sectionA.startSample);
    });
    const longestWindowSeconds = Math.max(...windowsMs) / 1000;
    const shortestWindowSeconds = Math.min(...windowsMs) / 1000;

    const unreachable: string[] = [];
    // `DIFFICULTY_IDS`, not the `.mjs`'s `DIFFICULTIES`: the latter infers as `readonly string[]`
    // across the module boundary, so indexing `LANE_POLICY`/`BUDGETS` with it is an implicit `any`.
    for (const difficulty of DIFFICULTY_IDS) {
      const count = LANE_POLICY[difficulty].count;
      const band = BUDGETS[difficulty].laneChangeShare;
      const densityHigh = BUDGETS[difficulty].notesPerSecond.high;
      const densityLow = BUDGETS[difficulty].notesPerSecond.low;
      const smallestReachable = count / (densityHigh * longestWindowSeconds);
      const largestReachable = count / (densityLow * shortestWindowSeconds);
      if (band.low > smallestReachable) {
        unreachable.push(
          `${difficulty}: the band's floor ${(band.low * 100).toFixed(2)}% is above the smallest share a legal chart ` +
            `can reach (${(smallestReachable * 100).toFixed(2)}% — ${count} arc(s) over ${densityHigh} notes/s across ` +
            `the longest ${longestWindowSeconds.toFixed(1)} s window), so no chart at this tier could clear it`,
        );
      }
      if (band.high < largestReachable) {
        unreachable.push(
          `${difficulty}: the band's ceiling ${(band.high * 100).toFixed(2)}% is below the largest share a legal chart ` +
            `can reach (${(largestReachable * 100).toFixed(2)}% — ${count} arc(s) over ${densityLow} notes/s across ` +
            `the shortest ${shortestWindowSeconds.toFixed(1)} s window)`,
        );
      }
    }
    results.push({
      name: "every tier's lane-change band admits the charts its own density band permits",
      ok: unreachable.length === 0,
      detail: unreachable,
    });
  }
  {
    const parsed = parseArgs(['--nope']);
    results.push({
      name: 'an unknown argument is refused',
      ok: 'error' in parsed && parsed.error.includes('unknown argument'),
      detail: 'error' in parsed ? [] : ['parseArgs accepted an unknown argument'],
    });
  }

  let failed = false;
  for (const result of results) {
    if (result.ok) {
      console.log(`  ok   ${result.name}`);
      continue;
    }
    failed = true;
    console.log(`  FAIL ${result.name}`);
    for (const line of result.detail) console.log(`         ${line}`);
  }

  console.log(
    failed
      ? `\ncharts:check --self-test: ${results.filter(result => !result.ok).length} of ${results.length} case(s) failed`
      : `\ncharts:check --self-test: ${results.length} case(s) — the fixture passes and every rule refuses its violation`,
  );
  return failed ? 1 : 0;
}

/* -------------------------------------------------------------------------- */
/* The command                                                                */
/* -------------------------------------------------------------------------- */

function printReport(
  rows: { pair: Pair; report: ChartReport; findings: string[] }[],
  inventoryResult: Inventory,
  options: CliOptions,
): void {
  for (const { pair, report, findings } of rows) {
    const verdict = findings.length === 0 ? '✓' : '✗';
    console.log(`${reportLine(pair.songId, pair.difficulty, report)}  ${verdict}`);
    for (const finding of findings) console.log(`  - ${finding}`);
    // The fold block, for every chart that moves its lanes. That is the chart-level evidence §5.3
    // describes: a chart with no arc has nothing folded, so it prints nothing rather than 49 rows of
    // "no two notes share a lane after folding" — the absence of an arc is already on the line above,
    // as `laneChange 0` in the type mix and `lanes N` in the header column.
    if (report.arcCount > 0) {
      for (const entry of foldReport(report.chart.notes)) {
        console.log(`  · fold ${describeFold(entry)}`);
      }
    }
  }

  if (rows.length > 0) console.log('');

  // Inventory. `--partial` reports a missing pair without failing; the plain command does not.
  console.log(
    `${PAIR_COUNT} pairs: ${inventoryResult.present.length} present, ${inventoryResult.missing.length} missing, ` +
      `${inventoryResult.unexpected.length} unexpected`,
  );
  for (const pair of inventoryResult.missing) console.log(`  missing     ${pairKey(pair)}`);
  for (const file of inventoryResult.unexpected) console.log(`  unexpected  ${file}`);

  // Per-tier totals over what is present, with phase 5's two lane numbers beside them. The arc count
  // prints as a single number only when every present chart at the tier agrees — from milestone 3 each
  // tier pins one count, so a disagreement is a fact worth seeing rather than an average. Spacing is
  // the **minimum** across the tier's charts, because that is the number the 4-bar rule bounds.
  const tiers: string[] = [];
  for (const difficulty of DIFFICULTIES) {
    const inTier = rows.filter(row => row.pair.difficulty === difficulty);
    const notes = inTier.reduce((sum, row) => sum + row.report.summary.noteCount, 0);
    const arcCounts = [...new Set(inTier.map(row => row.report.arcCount))].sort((a, b) => a - b);
    const counted = inTier.length === 0 ? '—' : arcCounts.length === 1 ? `${arcCounts[0]}` : arcCounts.join('/');
    const spacings = inTier
      .map(row => row.report.minArcSpacingBars)
      .filter((bars): bars is number => bars !== null);
    const spacing = spacings.length === 0 ? '—' : `spacing ≥ ${Math.min(...spacings).toFixed(1)} bars`;
    tiers.push(
      `  ${String(difficulty).padEnd(7)} ${inTier.length} chart(s), ${notes} notes, ` +
        `arcs ${counted}, ${spacing}`,
    );
  }
  console.log('per tier:');
  for (const line of tiers) console.log(line);

  // Monotonicity, per song, over the tiers actually present. Reported, never failed, while a song
  // has fewer than two charts — otherwise `--partial` would be red from milestone 2 to milestone 8
  // for a reason no author can fix until the sixteenth chart exists.
  console.log('per song, tier order:');
  for (const songId of SONG_IDS) {
    const inSong = rows
      .filter(row => row.pair.songId === songId)
      .sort(
        (a, b) =>
          (DIFFICULTIES as readonly string[]).indexOf(a.pair.difficulty) -
          (DIFFICULTIES as readonly string[]).indexOf(b.pair.difficulty),
      );
    if (inSong.length < 2) {
      console.log(`  ${String(songId).padEnd(14)} not comparable yet — ${inSong.length} chart(s) present`);
      continue;
    }
    const densityOrdered = inSong.every(
      (row, index) => index === 0 || inSong[index - 1].report.summary.notesPerSecond < row.report.summary.notesPerSecond,
    );
    const gapOrdered = inSong.every((row, index) => {
      if (index === 0) return true;
      const previous = inSong[index - 1].report.summary.minSameLaneGapMs;
      const current = row.report.summary.minSameLaneGapMs;
      if (previous === null || current === null) return true;
      return previous > current;
    });
    const described = inSong
      .map(row => `${row.pair.difficulty} ${row.report.summary.notesPerSecond.toFixed(2)}/s`)
      .join(' < ');
    console.log(`  ${String(songId).padEnd(14)} ${described}${densityOrdered ? '' : '  ✗ density does not rise with the tier'}`);
    if (!gapOrdered) console.log(`  ${' '.repeat(14)} ✗ the same-lane gap does not fall with the tier`);
  }

  if (!options.partial && inventoryResult.missing.length > 0) {
    console.log('\nThis is the phase gate: every one of the sixteen must exist. Use --partial while authoring.');
  }
}

async function main(argv: readonly string[]): Promise<number> {
  const parsed = parseArgs(argv);
  if ('error' in parsed) {
    console.error(`charts:check — ${parsed.error}`);
    console.error(
      'usage: tsx scripts/validate-charts.ts [--partial] [--chart <song>.<difficulty>] [--audio] [--self-test]',
    );
    return 2;
  }
  const { options } = parsed;

  let records: SongRecord[];
  try {
    records = loadSongs();
  } catch (error) {
    console.error(`charts:check — ${error instanceof Error ? error.message : String(error)}`);
    console.error(
      '  If the message names an `@/…` module, run `npm install` in lyra/ first: tsx needs node_modules to\n' +
        '  load tsconfig.json, and without it every path alias fails.',
    );
    return 2;
  }

  if (options.selfTest) {
    try {
      return runSelfTest(records);
    } catch (error) {
      if (error instanceof CouldNotRead) {
        console.error(`charts:check --self-test — ${error.message}`);
        return 2;
      }
      throw error;
    }
  }

  let requested: Pair | null = null;
  let inventoryResult: Inventory;
  try {
    inventoryResult = inventory();
    if (options.chart !== null) requested = parsePair(options.chart);
  } catch (error) {
    if (error instanceof CouldNotRead) {
      console.error(`charts:check — ${error.message}`);
      return 2;
    }
    throw error;
  }

  const selected =
    requested === null
      ? inventoryResult.present
      : inventoryResult.present.filter(
          entry => entry.pair.songId === requested?.songId && entry.pair.difficulty === requested?.difficulty,
        );

  if (requested !== null && selected.length === 0) {
    console.error(`charts:check — no chart for ${pairKey(requested)} (looked for ${requested.songId}/${pairKey(requested)}.json)`);
    return 2;
  }

  // `report` is null for a file that did not parse: it is still a present chart with a finding, so
  // it must be counted and reported, but there is no measurement to print for it.
  const validated: { pair: Pair; report: ChartReport | null; findings: string[] }[] = [];

  for (const { pair, file } of selected) {
    const record = records.find(candidate => candidate.songId === pair.songId);
    if (record === undefined) {
      console.error(`charts:check — ${pair.songId}.meta.json is not among the loaded songs`);
      return 2;
    }

    let value: unknown;
    try {
      value = readJson(file);
    } catch (error) {
      console.error(`charts:check — could not read ${path.relative(LYRA_ROOT, file)}: ${error instanceof Error ? error.message : String(error)}`);
      return 2;
    }

    const context: ChartContext = {
      songId: pair.songId,
      difficulty: pair.difficulty,
      timing: record.timing,
      index: record.index,
      eventsLabel: `${pair.songId}.events.json`,
    };
    const { findings, report } = validateChartValue(value, context);
    validated.push({ pair, report, findings });
  }

  // Charts that parsed get a line; a file that did not is reported by pair with its parse finding,
  // so the report still accounts for every present file. The type predicate is what lets the
  // printing path read `entry.report.summary` without a non-null assertion at every use.
  const printable = validated.filter(
    (entry): entry is { pair: Pair; report: ChartReport; findings: string[] } => entry.report !== null,
  );
  const broken = validated.filter(entry => entry.report === null);

  printReport(printable, inventoryResult, options);
  if (broken.length > 0) {
    console.log('');
    for (const { pair, findings } of broken) {
      console.log(`${pairKey(pair)}  ✗`);
      for (const finding of findings) console.log(`  - ${finding}`);
    }
  }

  let audioFindings: string[] = [];
  if (options.audio && printable.length > 0) {
    try {
      const audio = await audioSection(records, printable);
      console.log('');
      for (const line of audio.lines) console.log(line);
      audioFindings = audio.findings;
      for (const finding of audioFindings) console.log(`  - ${finding}`);
    } catch (error) {
      if (error instanceof CouldNotRead) {
        console.error(`charts:check --audio — ${error.message}`);
        return 2;
      }
      throw error;
    }
  }

  const anyFindings = validated.some(entry => entry.findings.length > 0) || audioFindings.length > 0;
  // `--chart` asks about one pair, so it must not also fail on the other fifteen: the flag exists to
  // debug a single chart during authoring, and a run that said "this chart is fine, but fifteen are
  // missing" would be reporting the phase gate rather than the answer to the question asked.
  const missingFails = !options.partial && requested === null && inventoryResult.missing.length > 0;
  const unexpectedFails = requested === null && inventoryResult.unexpected.length > 0;

  if (anyFindings || missingFails || unexpectedFails) {
    const reasons: string[] = [];
    if (anyFindings) reasons.push('a chart has findings');
    if (missingFails) reasons.push(`${inventoryResult.missing.length} pair(s) missing`);
    if (unexpectedFails) reasons.push(`${inventoryResult.unexpected.length} unexpected file(s)`);
    console.error(`\ncharts:check — FAILED: ${reasons.join(', ')}`);
    return 1;
  }

  console.log(
    `\ncharts:check — ${printable.length} chart(s) pass every rule` +
      (options.partial ? ' (--partial)' : '') +
      (options.audio ? ', with the decoded-audio cross-check' : ''),
  );
  return 0;
}

/* -------------------------------------------------------------------------- */
/* Entry point                                                                */
/* -------------------------------------------------------------------------- */

// Run only when executed, so the pure functions above stay importable — the guard
// `lyra/scripts/check-palette-sync.mjs` uses, and `process.argv[1]` is the script path under `tsx`.
//
// **No top-level `await`:** `lyra/package.json` has no `"type": "module"`, so `tsx` transforms this
// file as CommonJS and rejects top-level await at transform time. `main` is `async` only because
// `--audio` awaits its two dynamic imports, so the call is wrapped and its rejection re-thrown —
// an unhandled rejection inside a `.then` would otherwise exit 0 and report a pass.
if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main(process.argv.slice(2)).then(
    code => process.exit(code),
    error => {
      console.error(`charts:check — ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
      process.exit(2);
    },
  );
}
