#!/usr/bin/env node
// Onset alignment — phase 5, milestone 2.
//
// §3.4 rule 3: "each tap/hold onset falls within a tolerance window of a real transient in the
// generated audio". This module decides that rule, and it is **data and pure functions**: no
// `main`, no file reads at import, no imports beyond relative ones. The same three callers as
// `budget.mjs` drive it — `lyra/scripts/validate-charts.ts` for the sixteen charts, that script's
// `--self-test` for each refusal, and nothing else — so the rule has one spelling.
//
// # The rule is two rules, and the split is what makes it exact
//
// The repository already has a machine-proven chain from the audio to `events.json`:
// `asset-pipeline.md` §6.5 records phase 2's gate — the 64 strongest detected transients within
// ±5 ms of a declared event, on all four songs — via `tools/synth/song-checks.mjs`. So the
// default gate does not re-decode anything; it reads the file the synth wrote and checks the two
// facts a chart can get wrong:
//
//   1. **the instant exists.** Every note's `timeMs` equals `round(sample / 44.1)` for at least
//      one event in the song's own `events.json`. The expander guarantees this by construction
//      (a schedule names a `(bar, beatInBar)` position, and the position resolves to an event),
//      so a finding here means somebody hand-edited a number.
//   2. **the instant is an attack.** For `tap` and `hold` — the two types §3.4 names — some event
//      at that instant carries an *attack* voice. An `fx` event is a reverse-cymbal swell or an
//      impact tail: a note on one is a note on nothing.
//
// Part 1 is exact (tolerance 0) rather than a ±window, and that is the whole point of the grid
// rule: there is no "approximately here". A ±5 ms tolerance would let a hand-typed 8573 pass,
// and the next edit would move it again. `INSTANT_TOLERANCE_MS` exists as a named constant so
// the report can say *why* the gate is tighter than the audio one below.
//
// Part 2 applies only to `tap` and `hold`. `break`, `slide` and `flick` are held to part 1 and no
// more, which is §3.4's own wording — "each tap/hold onset" — and it is the right reading: a
// break is a section marker rather than a transient, and a slide or flick is a gesture over an
// interval, so demanding an attack under either would fail a legal chart. Getting this backwards
// fails a break on a non-attack instant and passes a tap on a swell.
//
// # Why an instant is aggregated, not decided by its first event
//
// `events.json` stacks voices: one instant routinely carries `hat + bass + kick + lead` (Neon
// Skyline's bar 6 downbeat carries five). So the index aggregates every event at an instant and
// the rule reads the **set**: an instant passes part 2 if *at least one* event there is an attack
// voice, and counts as strong for the report if at least one is a strong voice. "The first event
// at that instant decides" would make a lane-independent verdict depend on the order the synth
// happened to write the file in — a terrible property for a gate.
//
// # What is reported and not gated
//
// The share of notes landing on a *strong* transient (`kick`, `snare`, `lead`, `voxChop`) versus
// a weak one (`hat`, `bass`, `chordPad`), and the minimum distance from any note to a strong
// transient. A chart entirely on hats plays as if the music had no accents, and these numbers are
// how a reviewer sees that. They are reported because they are matters of degree; the two rules
// above are reported as findings because they are matters of fact.
//
// # `--audio` is a detector measurement, not a chart gate
//
// `audioAlignment` takes a **decoded channel array** and an onset list, so `ffmpeg` and
// `spectral.mjs` stay out of this module's graph and out of the default path: re-decoding four
// songs would add ~6 s, a detector's thresholds and a non-deterministic recall figure to a gate
// that should be exact and fast.
//
// The audio gate is **80 %, not 100 %**, and its median gate is what carries the verdict. The
// reason is `MIN_TRANSIENT_RECALL = 0.75` (`tools/synth/song-checks.mjs`): a continuous 16th-note
// arpeggio at 174 BPM has 86 ms between notes and the detector legitimately merges some, so a
// gate demanding 100 % would be measuring the detector rather than the charts. A chart genuinely
// off the grid moves the median; a merged arpeggio does not. Both figures are printed exactly.

import { describe } from '../lib/assert.mjs';
import { ONSET_ATTACK_VOICES, ONSET_STRONG_VOICES } from './budget.mjs';

/* -------------------------------------------------------------------------- */
/* The sample grid                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Samples per millisecond at the pipeline's 44.1 kHz.
 *
 * Not `sampleRate / 1000` derived at run time: `chart.test.ts` and `placeholder.mjs` both spell
 * the conversion this way, `meta.json`'s own `alignment` note names it, and a chart's integer
 * `timeMs` has to mean one thing everywhere. `supply.mjs` carries the same constant for the same
 * reason.
 */
export const SAMPLES_PER_MS = 44.1;

/**
 * The one conversion from a sample index to a chart time — `round(sample / 44.1)`.
 *
 * Exact by construction: the synth advances by an integer sample accumulator, so this is the
 * number the chart carries and the number this module looks up.
 */
export function timeMsOfSample(sample) {
  return Math.round(sample / SAMPLES_PER_MS);
}

/* -------------------------------------------------------------------------- */
/* The tolerances                                                             */
/* -------------------------------------------------------------------------- */

/**
 * How far a note's time may be from an event's own instant: not at all.
 *
 * The default gate is exact because the grid rule is exact (see the header). A window here would
 * be a tolerance for a mistake nobody has to make.
 */
export const INSTANT_TOLERANCE_MS = 0;

/** The audio cross-check's per-note window, in ms: the detector's own precision gate is ±5. */
export const AUDIO_TOLERANCE_MS = 10;

/** The audio cross-check's median gate: a chart genuinely off the grid moves this. */
export const AUDIO_MEDIAN_MAX_MS = 10;

/**
 * The share of notes the audio cross-check requires to have a detected onset within ±10 ms.
 *
 * 0.8 rather than 1: the detector's designed recall floor is `MIN_TRANSIENT_RECALL = 0.75`, so a
 * 100 % gate would measure `spectral.mjs`, not the chart. See the header.
 */
export const AUDIO_WITHIN_RATE_MIN = 0.8;

/**
 * The note types §3.4's onset rule names — the attack-voice half applies to these and only these.
 *
 * Part 1 (the instant exists) applies to every type including `break`; this list is part 2.
 */
export const ATTACK_NOTE_TYPES = Object.freeze(['tap', 'hold']);

/** Whether this note type must sit on an attack voice, rather than merely on an instant. */
export function needsAttackVoice(type) {
  return ATTACK_NOTE_TYPES.includes(type);
}

/* -------------------------------------------------------------------------- */
/* The event index                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Index a song's events by the chart time they round to, aggregating every voice at an instant.
 *
 * One entry per distinct instant:
 *
 *   timeMs     the instant, `round(sample / 44.1)`
 *   voices     the distinct voices sounding there, sorted, so a finding's text is byte-stable
 *   hasAttack  at least one event there is an attack voice (see `needsAttackVoice`)
 *   hasStrong  at least one event there is a strong accent (report only)
 *
 * An instant is *aggregated*, never decided by its first event — see the header. Two events that
 * round onto one millisecond collapse to one entry by design: `parseChart` forbids two notes at
 * one instant, so one chart note can only ever ask about the set.
 *
 * @param {Array<{sample: number, voice: string}>} events
 * @returns {Map<number, {timeMs: number, voices: string[], hasAttack: boolean, hasStrong: boolean}>}
 */
export function buildEventIndex(events) {
  const index = new Map();

  for (const event of events) {
    const timeMs = timeMsOfSample(event.sample);
    let entry = index.get(timeMs);
    if (entry === undefined) {
      entry = { timeMs, voices: [], hasAttack: false, hasStrong: false };
      index.set(timeMs, entry);
    }
    if (!entry.voices.includes(event.voice)) entry.voices.push(event.voice);
    if (ONSET_ATTACK_VOICES.includes(event.voice)) entry.hasAttack = true;
    if (ONSET_STRONG_VOICES.includes(event.voice)) entry.hasStrong = true;
  }

  // Sorted rather than insertion-ordered: `events.json`'s order is the synth's, and a finding
  // that names `[bass, fx, hat]` must read the same on two runs for two reports to be diffable.
  for (const entry of index.values()) entry.voices.sort();
  return index;
}

/* -------------------------------------------------------------------------- */
/* The rule                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Every way a chart's notes miss the song's own transients — §3.4 rule 3.
 *
 * Pure, synchronous, `string[]` out, empty when the chart aligns — the shape
 * `budget.mjs#checkBudgets` and `check-palette-sync.mjs#diffPalette` established, so the
 * self-test can drive this with a mutated fixture rather than needing a bad chart on disk.
 *
 * Each finding names the note's **index in file order**, because that is the number a person
 * editing the JSON counts to, and `parseChart`'s own messages use it for the same reason.
 *
 * @param {Array<{timeMs: number, type: string}>} notes a parsed chart's notes
 * @param {Map<number, {voices: string[], hasAttack: boolean}>} index from `buildEventIndex`
 * @param {string} label the events file's name, for the message
 * @returns {string[]} one-line findings, empty when every note aligns
 */
export function checkOnsets(notes, index, label) {
  const findings = [];

  notes.forEach((note, index_) => {
    const entry = index.get(note.timeMs);

    if (entry === undefined) {
      findings.push(
        `note ${index_} (${note.type} at ${note.timeMs} ms) is on no event instant — no event in ` +
          `${label} rounds to ${note.timeMs} ms within ±${INSTANT_TOLERANCE_MS} ms. Derive the time ` +
          'from the event (`round(sample / 44.1)`) rather than computing it from the tempo.',
      );
      return;
    }

    if (!needsAttackVoice(note.type)) return;

    if (entry.hasAttack) return;

    findings.push(
      `note ${index_} (${note.type} at ${note.timeMs} ms) sits on ${describe(entry.voices)} — ` +
        'none of those is an attack voice, so the note lands on a swell rather than a transient',
    );
  });

  return findings;
}

/**
 * The onset report's half: strong versus weak, and how near the chart gets to an accent.
 *
 * Reported, never gated (see the header). Every figure is over the chart's notes:
 *
 *   strongShare          notes on an instant with a strong accent (`kick`, `snare`, `lead`, `voxChop`)
 *   weakShare            notes on an attack instant that carries no strong accent
 *   unattackedShare      notes on an instant whose only voices are `fx` — the shape rule 2 refuses
 *   offInstantShare      notes on no event instant at all — the shape rule 1 refuses
 *   minStrongDistanceMs  the smallest |note.timeMs − nearest strong instant|, over every note;
 *                        `null` when the song has no strong instant at all (it reports, not fails)
 *
 * The shares are of `noteCount`, so the four of them plus `break`-only instants add up to 1 and a
 * reader can tell "88 % on accents" from "88 % on accents and 12 % off the grid".
 *
 * @param {Array<{timeMs: number, type: string}>} notes
 * @param {Map<number, {timeMs: number, hasAttack: boolean, hasStrong: boolean}>} index
 * @returns {{strongShare: number, weakShare: number, unattackedShare: number, offInstantShare: number,
 *            minStrongDistanceMs: number | null, strongCount: number, weakCount: number}}
 */
export function onsetReport(notes, index) {
  const strongTimes = [...index.values()]
    .filter(entry => entry.hasStrong)
    .map(entry => entry.timeMs)
    .sort((a, b) => a - b);

  let strongCount = 0;
  let weakCount = 0;
  let unattackedCount = 0;
  let offInstantCount = 0;
  let minStrongDistanceMs = Number.POSITIVE_INFINITY;

  for (const note of notes) {
    const entry = index.get(note.timeMs);
    if (entry === undefined) {
      offInstantCount += 1;
    } else if (entry.hasStrong) {
      strongCount += 1;
    } else if (entry.hasAttack) {
      weakCount += 1;
    } else {
      unattackedCount += 1;
    }

    if (strongTimes.length > 0) {
      const distance = nearestDistance(note.timeMs, strongTimes);
      if (distance < minStrongDistanceMs) minStrongDistanceMs = distance;
    }
  }

  const total = notes.length === 0 ? 1 : notes.length;
  return {
    strongShare: strongCount / total,
    weakShare: weakCount / total,
    unattackedShare: unattackedCount / total,
    offInstantShare: offInstantCount / total,
    minStrongDistanceMs: Number.isFinite(minStrongDistanceMs) ? minStrongDistanceMs : null,
    strongCount,
    weakCount,
  };
}

/** The distance from `value` to the nearest member of an ascending, non-empty array. */
function nearestDistance(value, ascending) {
  let low = 0;
  let high = ascending.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (ascending[middle] < value) low = middle + 1;
    else high = middle;
  }
  // `low` is the first member ≥ value; its predecessor is the last one < value.
  let best = Math.abs(ascending[low] - value);
  if (low > 0) best = Math.min(best, Math.abs(ascending[low - 1] - value));
  return best;
}

/* -------------------------------------------------------------------------- */
/* The audio cross-check                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Measure a chart against the onsets a detector found in the decoded audio — `--audio`'s half.
 *
 * Takes already-decoded inputs on purpose (a channel array is the caller's business, so
 * `ffmpeg.mjs` and `spectral.mjs` stay out of this module's graph and out of the default path):
 *
 *   noteTimesMs  the chart's note times, in ms
 *   onsets       `detectOnsets`' result — anything with an integer `sample` will do
 *   sampleRate   the decoded rate, to turn a detected sample into a time
 *
 * Returns the two figures `--audio` gates and the two it prints:
 *
 *   medianMs     median of each note's distance to its nearest detected onset
 *   withinRate   the share of notes whose nearest detected onset is within ±10 ms
 *   toleranceMs  the window `withinRate` was measured at
 *   noteCount / onsetCount   so a report can say what it measured over
 *
 * The median is the gate that survives a low-recall song: a merged arpeggio leaves most notes
 * exactly on a detected onset and moves the median not at all, while a chart genuinely off the
 * grid moves every distance at once. `withinRate` is the second gate at 80 % — see
 * `AUDIO_WITHIN_RATE_MIN`.
 *
 * @param {{noteTimesMs: number[], onsets: Array<{sample: number}>, sampleRate: number}} input
 * @returns {{medianMs: number | null, withinRate: number, toleranceMs: number, noteCount: number, onsetCount: number}}
 */
export function audioAlignment({ noteTimesMs, onsets, sampleRate }) {
  if (!(sampleRate > 0)) {
    throw new Error(`audioAlignment: sampleRate is ${describe(sampleRate)}, expected a positive rate`);
  }

  const onsetTimes = onsets.map(onset => (onset.sample / sampleRate) * 1000).sort((a, b) => a - b);
  const distances = noteTimesMs.map(timeMs => nearestDistance(timeMs, onsetTimes)).sort((a, b) => a - b);

  const count = distances.length;
  let medianMs = null;
  if (count > 0) {
    const middle = Math.floor(count / 2);
    medianMs = count % 2 === 1 ? distances[middle] : (distances[middle - 1] + distances[middle]) / 2;
  }

  const within = distances.filter(distance => distance <= AUDIO_TOLERANCE_MS).length;
  return {
    medianMs,
    withinRate: count === 0 ? 0 : within / count,
    toleranceMs: AUDIO_TOLERANCE_MS,
    noteCount: count,
    onsetCount: onsetTimes.length,
  };
}

/**
 * Every way an `audioAlignment` measurement misses the gate — findings, empty when it clears.
 *
 * Kept here rather than in the CLI so the thresholds and the sentences about them live beside the
 * constants they quote, and so a future chart milestone does not have to re-derive "was 82 %
 * enough".
 *
 * @param {ReturnType<typeof audioAlignment>} report
 * @returns {string[]} one-line findings
 */
export function checkAudioAlignment(report) {
  const findings = [];

  if (report.onsetCount === 0) {
    findings.push('the onset detector found no onsets in the decoded audio, so nothing was measured');
    return findings;
  }
  if (report.noteCount === 0) return findings;

  if (report.medianMs === null || report.medianMs > AUDIO_MEDIAN_MAX_MS) {
    findings.push(
      `the median distance from a note to the nearest detected onset is ${describe(report.medianMs)} ms, ` +
        `above the ${AUDIO_MEDIAN_MAX_MS} ms gate — the chart is off the decoded audio's grid, not merely ` +
        'under-served by the detector',
    );
  }
  if (report.withinRate < AUDIO_WITHIN_RATE_MIN) {
    findings.push(
      `${(report.withinRate * 100).toFixed(1)}% of notes have a detected onset within ` +
        `±${report.toleranceMs} ms, below the ${(AUDIO_WITHIN_RATE_MIN * 100).toFixed(0)}% gate — ` +
        'the gate is 80% and not 100% because the detector\'s own recall floor is 75%, but this is ' +
        'below even that',
    );
  }

  return findings;
}
