#!/usr/bin/env node
// The schedule expander — phase 5, milestone 3.
//
//   node tools/charts/authoring.mjs                      expand every schedule under schedules/
//   node tools/charts/authoring.mjs neon-skyline.easy    expand one
//   node tools/charts/authoring.mjs --check              re-derive and byte-compare the committed JSON
//   node tools/charts/authoring.mjs --self-test          prove each refusal below actually refuses
//
// (or from `lyra/`: `npm run charts:expand`, `charts:expand:check`)
//
// # The no-decisions contract
//
// A chart is **hand-authored as data**, and the authoring source is a schedule
// (`tools/charts/schedules/<song>.<difficulty>.mjs`) — a file of `(bar, beatInBar)` positions, lanes
// and types that a person writes and can read in one sitting. This module is the **formatter** between
// that schedule and the shipped JSON, and it decides nothing. Its three transformations are:
//
//   1. a note's position `(bar, beatInBar)` → the song's own event at that position → `timeMs`;
//   2. a gesture's end position (`hold` or `laneChange`) → its own event → `durationMs`;
//   3. serialise in the format's key order.
//
// The header's lane set has no time of its own, so a v3 schedule states `lanes` as ids and this file
// copies them: there is nothing to resolve. Lane ids are the format's own vocabulary — a note names a
// lane rather than indexing the lanes live at its instant — so the only lane-shaped refusal left is
// "an id the layout does not draw", which is D6's one rule.
//
// That is the whole list. In particular this file has **no lane assignment, no note type choice, no
// dropping, no thinning and no rule over the event list** — it never reads `events` to decide what a
// chart should contain, only to look up the time of a position the schedule already named. The
// distinction is the phase's first sentence: a `buildSourceNotes`/`assignLanes` pair such as phase 3's
// generated placeholder had would make every chart machine-derived, and the sixteen charts
// would be the same difficulty curve at every tier. If this file ever grows a function that takes the
// event list and returns notes, the milestone has failed and the header is the evidence.
//
// # The grid rule, which is why the lookup is exact
//
// `lyra/docs/chart-format.md` §3: a note's time is `round(sample / 44.1)` for the event the synth
// wrote — never float bar arithmetic, because `samplesPerBeat` is 15,206.8966 at Overclock's 174 BPM
// and a chart time is a fact about the rendered buffer rather than a measurement of it. So the index
// is keyed on the exact `(bar, beatInBar)` pair and equality is numeric equality: **no rounding, no
// nearest-neighbour.** A position the song does not have is a refusal that lists the beats the bar
// does have, not a note slid onto the closest transient.
//
// Two exclusions, both measured in `tools/validate-charts/supply.mjs` before being encoded here:
//
//   * events with `beatInBar >= meta.schema.beatsPerBar` are left out of the index — Overclock's own
//     `events.json` carries 20 such aliases (all with a canonical twin at the same sample), and a
//     schedule that named one must be told its bar has no such beat;
//   * a note's voice must be an *attack*: `fx` is a reverse-cymbal swell or an impact tail, so a tap
//     or hold on an `fx`-only instant is a note on nothing (`budget.mjs#ONSET_ATTACK_VOICES`).
//
// Voice choice cannot change a byte of the output — every position in the four committed songs
// resolves to exactly one sample, so all that a voice can affect is which assertion message names it.
// The order is still total (the attack-voice order `budget.mjs` already publishes, not file order),
// because a verdict that depended on the order the synth happened to write events would be a gate
// nobody could reason about.
//
// # `--check`
//
// Re-derives every chart and compares it **byte for byte** with the committed file, printing the first
// differing line — the discipline `assets:check` already applies to the committed art. It is
// what keeps the reviewed schedule and the shipped JSON the same document: a hand edit to the JSON
// that is not also a schedule edit fails here rather than passing quietly.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { assert, describe } from '../lib/assert.mjs';
import { ONSET_ATTACK_VOICES } from '../validate-charts/budget.mjs';

/* -------------------------------------------------------------------------- */
/* Where things are                                                           */
/* -------------------------------------------------------------------------- */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');
const SONGS_DIR = path.join(REPO_ROOT, 'lyra/assets/audio/songs');
const SCHEDULES_DIR = path.join(HERE, 'schedules');
const CHARTS_DIR = path.join(REPO_ROOT, 'lyra/charts');

/* -------------------------------------------------------------------------- */
/* The format's own numbers                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The chart schema this expander writes.
 *
 * **3** replaces v2's `rows` count timeline with `lanes` (the opening lane set, as ids) and a slide's
 * `slideDir` with the `toLane` a `laneChange` arcs to. Bumped in lockstep with
 * `lyra/src/game/chart.ts#CHART_SCHEMA_VERSION`, because a file this expands and a parser that does
 * not understand it is a load error with no useful cause.
 */
const SCHEMA_VERSION = 3;

/**
 * Samples per millisecond at the pipeline's 44.1 kHz — the only conversion in this file.
 *
 * `asset-pipeline.md` §6.5: the synth exports integer sample indices, so `round(sample / 44.1)` is
 * exact by construction. See `align.mjs#SAMPLES_PER_MS`, which spells the same constant for the same
 * reason; a `.mjs` tool cannot import the TypeScript, and the conversion is one line that a test pins.
 */
const SAMPLES_PER_MS = 44.1;

/** Every chart ships with no per-chart nudge — the phase plan's decision 8, asserted in §4.6. */
const OFFSET_MS = 0;

/**
 * `@/game/geometry.ts#LANE_ORDER` — restated, because this is a `.mjs` tool that cannot load the
 * TypeScript (`geometry.ts` imports `@/design/canvas` and `./tuning` extensionlessly and Node does not
 * resolve that). The same six ids `tools/validate-charts/fold.mjs` spells for its gap reports.
 *
 * It is the format's whole lane vocabulary (D5): the one lane-shaped refusal v3 keeps is "an id the
 * layout does not draw", and every lane id in a schedule — a note's `lane`, a `laneChange`'s `toLane`,
 * an entry of the header's `lanes` — is checked against this list. A typo here would refuse legal
 * schedules, so `chart.test.ts` asserts this copy equals `@/game/geometry`'s where both are reachable.
 */
export const LANE_ORDER = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight', 'left', 'right'];

/** The one note type that must *not* resolve to an attack: a break is a section marker (§2's wart). */
const BREAK = 'break';

/* -------------------------------------------------------------------------- */
/* The index: a position → the song's own event                               */
/* -------------------------------------------------------------------------- */

/** `bar` → `beatInBar` → the event(s) there. Nested so a refusal can list a bar's real beats. */
export function buildEventIndex(meta, events) {
  const beatsPerBar = meta.schema.beatsPerBar;
  const index = new Map();
  let excluded = 0;

  for (const event of events) {
    // The alias exclusion: an event labelled outside its own bar's beat count is not a position a
    // schedule may name. Counted rather than silently skipped so a message can say how many exist.
    if (!(event.beatInBar < beatsPerBar)) {
      excluded += 1;
      continue;
    }

    let bar = index.get(event.bar);
    if (bar === undefined) {
      bar = new Map();
      index.set(event.bar, bar);
    }

    let position = bar.get(event.beatInBar);
    if (position === undefined) {
      position = { bar: event.bar, beatInBar: event.beatInBar, sample: event.sample, voices: [] };
      bar.set(event.beatInBar, position);
    }
    position.voices.push(event.voice);
  }

  return { index, excluded };
}

/**
 * The event at a position, or a throw naming the position **and what that bar actually has**.
 *
 * The second half is the point. `chart-format.md` §3 makes the refusal the format's failure mode, and
 * a message that says only "no event at bar 20 beat 3.3" leaves the author guessing between a typo, a
 * triplet grid and the wrong bar. Listing the bar's beats turns the refusal into the answer.
 */
export function resolvePosition(built, bar, beatInBar, label) {
  const inBar = built.index.get(bar);
  if (inBar === undefined) {
    const bars = [...built.index.keys()].sort((a, b) => a - b);
    const have = bars.length === 0 ? 'that song has no events at all' : `the song's bars run ${describe(bars[0])}–${describe(bars[bars.length - 1])}`;
    throw new Error(`${label}: bar ${describe(bar)} has no events at all — ${have}`);
  }

  const position = inBar.get(beatInBar);
  if (position === undefined) {
    const beats = [...inBar.keys()].sort((a, b) => a - b).map(describe).join(', ');
    throw new Error(
      `${label}: bar ${describe(bar)} has no event at beatInBar ${describe(beatInBar)}. ` +
        `That bar's beats are ${beats}.`,
    );
  }

  return position;
}

/** `round(sample / 44.1)` — the format's only conversion, named once so it is named once. */
export function timeMsOfSample(sample) {
  return Math.round(sample / SAMPLES_PER_MS);
}

/**
 * The voices at a position that are attacks, in `budget.mjs`'s published order.
 *
 * A total order rather than file order, so the choice is reproducible; and an empty array is the
 * refusal for a note on an `fx`-only instant.
 */
export function attackVoicesAt(position) {
  return ONSET_ATTACK_VOICES.filter(voice => position.voices.includes(voice));
}

/**
 * `@/game/lanes.ts#laneSetOf` — deduplicated, in `LANE_ORDER` order.
 *
 * Total by construction, like its TypeScript twin: anything not in `LANE_ORDER` is dropped rather than
 * thrown on. That is safe here only because `requireLaneId` refuses such an id first, on the schedule
 * line that named it — this function's job is the *order* (D7), so the bytes a schedule expands to do
 * not depend on the order its author happened to write the opening set in.
 */
export function laneSetOf(ids) {
  return LANE_ORDER.filter(id => ids.includes(id));
}

/**
 * One lane id from a schedule, or a refusal naming the line and every id the layout draws.
 *
 * The single spelling of v3's only lane-shaped rule (D5/D6), used for a note's `lane`, a
 * `laneChange`'s `toLane` and each entry of the header's `lanes`. A note's lane is **not** checked
 * against the header's set: a note on a lane the opening set does not list is a legal chart, because
 * the fold is the behaviour rather than a rejection.
 */
function requireLaneId(value, songLabel, where, key) {
  assert(
    typeof value === 'string' && LANE_ORDER.includes(value),
    songLabel,
    `${where} has ${key} ${describe(value)}; expected one of ${LANE_ORDER.map(id => describe(id)).join(', ')}`,
  );
  return value;
}

/* -------------------------------------------------------------------------- */
/* Expansion                                                                  */
/* -------------------------------------------------------------------------- */

/** `notes[3] (bar 9, beat 0)` — how every assertion below names the line it is about. */
function labelOf(entry, index) {
  return `notes[${index}] (bar ${describe(entry.bar)}, beat ${describe(entry.beatInBar)})`;
}

/**
 * A schedule → the chart's header and notes. Pure: no file reads, no writes, no clock.
 *
 * The assertions are all here rather than in `charts:check` because a failed expand should be a local
 * failure naming a schedule line, not a validator finding far from its cause. They are *form
 * invariants* — strictly increasing times, one note per instant, everything inside the song, every
 * lane id one the layout draws — and not difficulty policy: the budgets, the same-lane floor and the
 * break-count band stay in `budget.mjs`, where there is exactly one spelling of them.
 *
 * The header's `lanes` is a set of ids with no time of its own, so it is copied rather than resolved
 * and normalised to `LANE_ORDER` order (D7) — an author's order is free, and the bytes are not.
 * Deliberately *not* checked here: the set's size, duplicates, and one lane per side. Those are
 * `chart.ts#parseLanes`'s (D5), and a second spelling is a second thing to keep in step.
 *
 * @param {object} schedule the schedule module's `schedule` export
 * @param {object} meta the song's committed `meta.json`
 * @param {Array<object>} events the song's committed `events.json`'s `events`
 */
export function expandSchedule(schedule, meta, events) {
  const { header: authored, lanes: authoredLanes, notes: authoredNotes } = schedule;
  const songLabel = `${authored.songId} ${authored.difficulty}`;
  const built = buildEventIndex(meta, events);

  /* ---- the opening lane set: ids, copied not resolved ------------------- */

  assert(Array.isArray(authoredLanes), songLabel, 'the schedule has no lanes array');
  authoredLanes.forEach((id, index) => requireLaneId(id, songLabel, `lanes[${index}]`, 'lane'));

  /* ---- notes ------------------------------------------------------------ */

  assert(Array.isArray(authoredNotes), songLabel, 'the schedule has no notes array');
  assert(authoredNotes.length > 0, songLabel, 'the schedule has no notes');

  const notes = authoredNotes.map((entry, index) => {
    const where = labelOf(entry, index);
    const position = resolvePosition(built, entry.bar, entry.beatInBar, where);
    const timeMs = timeMsOfSample(position.sample);
    // A real lane id on **every** note, `break` included — the format keeps the field on all five
    // types so its record stays rectangular (`chart.ts`'s header wart). It is not checked against the
    // opening set: D6 makes a note on a lane the set does not list a legal chart, because a closed
    // lane is folded rather than refused.
    const lane = requireLaneId(entry.lane, songLabel, where, 'lane');
    const note = { timeMs, lane, type: entry.type };

    if (entry.type !== BREAK) {
      // A tap or hold needs an attack voice; a laneChange or flick is a gesture over an interval and
      // is held only to "the instant exists" (`align.mjs`'s rule, and §3.4's own wording).
      if (entry.type === 'tap' || entry.type === 'hold') {
        assert(
          attackVoicesAt(position).length > 0,
          songLabel,
          `${where} is a ${entry.type} on [${position.voices.join(', ')}] — no attack voice there, so the note is on nothing`,
        );
      }
    }

    // A hold lasts and a `laneChange`'s arc has a length (D1), so both resolve an end position to the
    // event the synth wrote there. One rule, named once: a zero-length gesture is not a gesture.
    if (entry.type === 'hold' || entry.type === 'laneChange') {
      const end = resolvePosition(built, entry.endBar, entry.endBeat, `${where}'s end (bar ${describe(entry.endBar)}, beat ${describe(entry.endBeat)})`);
      const endMs = timeMsOfSample(end.sample);
      const durationMs = endMs - timeMs;
      assert(durationMs > 0, songLabel, `${where} ends at ${endMs} ms, not after its start at ${timeMs} ms`);
      note.durationMs = durationMs;
    } else {
      assert(entry.endBar === undefined, songLabel, `${where} is a ${entry.type} and may not carry endBar`);
    }

    // The other half of the arc's pair, checked in both directions — the rule `chart.ts#parseNote`
    // already spells, so a schedule cannot produce a document the reader refuses for a reason the
    // expander could have named on the schedule line instead.
    if (entry.type === 'laneChange') {
      const toLane = requireLaneId(entry.toLane, songLabel, where, 'toLane');
      assert(
        toLane !== lane,
        songLabel,
        `${where} is a laneChange from ${describe(lane)} to ${describe(toLane)}; an arc moves the note to a different lane`,
      );
      note.toLane = toLane;
    } else {
      assert(entry.toLane === undefined, songLabel, `${where} is a ${entry.type} and may not carry toLane`);
    }

    return note;
  });

  /* ---- the invariants that make a bad schedule fail here ---------------- */

  const lengthMs = meta.schema.lengthMs;

  for (const [index, note] of notes.entries()) {
    const where = labelOf(authoredNotes[index], index);
    assert(
      note.timeMs >= 0 && note.timeMs <= lengthMs,
      songLabel,
      `${where} resolves to ${note.timeMs} ms, outside the song's 0–${lengthMs} ms`,
    );
    if (note.durationMs !== undefined) {
      const endMs = note.timeMs + note.durationMs;
      assert(endMs <= lengthMs, songLabel, `${where} ends at ${endMs} ms, past the song's ${lengthMs} ms`);
    }

    if (index === 0) continue;
    const previous = notes[index - 1];
    // Equality is checked first and named separately: two entries on one instant is the mistake an
    // author actually makes (a repeated position), and "not strictly increasing" would describe it as
    // an ordering problem when it is a duplicate.
    assert(
      note.timeMs !== previous.timeMs,
      songLabel,
      `${where} and ${labelOf(authoredNotes[index - 1], index - 1)} are both at ${note.timeMs} ms — one note per instant`,
    );
    assert(
      note.timeMs > previous.timeMs,
      songLabel,
      `${where} resolves to ${note.timeMs} ms, not after ${labelOf(authoredNotes[index - 1], index - 1)}'s ` +
        `${previous.timeMs} ms — a chart's notes are strictly increasing in file order, so keep the schedule in time order`,
    );
  }

  /* ---- the header, copied not derived ----------------------------------- */

  assert(
    Number.isInteger(authored.level) && authored.level > 0,
    songLabel,
    `the schedule's level is ${describe(authored.level)}; a level is a positive integer`,
  );
  if (authored.levelSuffix !== undefined) {
    assert(authored.levelSuffix === '+', songLabel, `the schedule's levelSuffix is ${describe(authored.levelSuffix)}; the only suffix is '+'`);
  }

  const header = {
    schemaVersion: SCHEMA_VERSION,
    songId: authored.songId,
    difficulty: authored.difficulty,
    level: authored.level,
    ...(authored.levelSuffix === undefined ? {} : { levelSuffix: authored.levelSuffix }),
    // Copied from the song, not authored: a chart that disagreed with the audio it plays would be a
    // judgement-window bug on the phone rather than a finding.
    bpm: meta.schema.bpm,
    offsetMs: OFFSET_MS,
    // D7: `LANE_ORDER` order, whatever order the schedule listed them in, so an author's editorial
    // ordering cannot change the bytes `--check` compares.
    lanes: laneSetOf(authoredLanes),
  };

  return { header, notes };
}

/* -------------------------------------------------------------------------- */
/* Serialisation                                                              */
/* -------------------------------------------------------------------------- */

/**
 * The chart as text, with an explicit key order, 2-space indent and a trailing newline.
 *
 * Written out rather than handed to `JSON.stringify` so the byte layout is a property of this function
 * rather than of the order the mapping happened to insert keys in — which is what makes `--check` a
 * byte comparison. The header's block order matches `chart.ts#HEADER_KEYS` and the note's matches
 * `#NOTE_KEYS`: `durationMs` on a hold and a laneChange, `toLane` on a laneChange, and neither on the
 * three types that carry neither — the format's own rule expressed twice, here as layout and in
 * `parseChart` as validation.
 *
 * `header.lanes` is written through `laneSetOf` (D7), so a caller that skipped `expandSchedule` —
 * `chart.test.ts` re-serialising a reparsed chart, say — still exports `LANE_ORDER` order.
 */
export function serialiseChart(header, notes) {
  const noteLines = notes.map(note => {
    const lines = [
      `      "timeMs": ${note.timeMs}`,
      `      "lane": ${JSON.stringify(note.lane)}`,
      `      "type": ${JSON.stringify(note.type)}`,
    ];
    if (note.durationMs !== undefined) lines.push(`      "durationMs": ${note.durationMs}`);
    if (note.toLane !== undefined) lines.push(`      "toLane": ${JSON.stringify(note.toLane)}`);
    return `    {\n${lines.join(',\n')}\n    }`;
  });

  const laneLines = laneSetOf(header.lanes).map(id => `    ${JSON.stringify(id)}`);

  const suffix = header.levelSuffix === undefined ? '' : `\n  "levelSuffix": ${JSON.stringify(header.levelSuffix)},`;

  return (
    '{\n' +
    `  "schemaVersion": ${header.schemaVersion},\n` +
    `  "songId": ${JSON.stringify(header.songId)},\n` +
    `  "difficulty": ${JSON.stringify(header.difficulty)},\n` +
    `  "level": ${header.level},` +
    suffix +
    `\n  "bpm": ${header.bpm},\n` +
    `  "offsetMs": ${header.offsetMs},\n` +
    '  "lanes": [\n' +
    laneLines.join(',\n') +
    '\n  ],\n' +
    '  "notes": [\n' +
    noteLines.join(',\n') +
    '\n  ]\n' +
    '}\n'
  );
}

/* -------------------------------------------------------------------------- */
/* The report                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * What a reader needs from an expand: the numbers `charts:check` will measure, so a schedule can be
 * sanity-read before the validator runs. Printed, never written — the chart file is the record, and a
 * second copy of these facts in a comment is a number that can drift.
 */
function report(header, notes) {
  const counts = {};
  for (const note of notes) counts[note.type] = (counts[note.type] ?? 0) + 1;
  const types = Object.keys(counts)
    .sort()
    .map(type => `${type} ${counts[type]}`)
    .join(', ');
  const firstMs = notes[0].timeMs;
  const lastMs = notes[notes.length - 1].timeMs;
  const lastEndMs = Math.max(...notes.map(note => note.timeMs + (note.durationMs ?? 0)));
  const lanes = laneSetOf(header.lanes);

  return [
    `${header.songId} ${header.difficulty} L${header.level}${header.levelSuffix ?? ''}: ${notes.length} notes (${types})`,
    `lanes ${lanes.length} (${lanes.join(', ')}); ${firstMs}–${lastMs} ms, last note ends ${lastEndMs} ms`,
  ];
}

/* -------------------------------------------------------------------------- */
/* The self-test: the refusals this file exists to make                       */
/* -------------------------------------------------------------------------- */

/**
 * A four-bar, four-lane song with one alias event — small enough to read, shaped like the real thing.
 *
 * Deliberately synthetic rather than the committed files: the point of a refusal test is to be able to
 * construct the exact illegal case, and no committed song has a canonical position with no attack
 * voice or a bar the schedule may name but the index excludes. `beatInBar: 4` in bar 1 is Overclock's
 * own defect in miniature.
 *
 * `samplesPerBeat` is 22,050 = 500 ms, so bar *n* beat *b* is `n·4 + b` quarter-beats of 500 ms: the
 * last two events are bar 3's downbeat at 6000 ms and its second beat at 6500 ms, which is what gives
 * the positive control's `laneChange` its 500 ms arc.
 */
const SELF_TEST_META = {
  schema: { bpm: 120, beatsPerBar: 4, totalBars: 4, lengthMs: 8000, samplesPerBeat: 22050 },
};

const SELF_TEST_EVENTS = [
  { voice: 'kick', sample: 0, bar: 0, beatInBar: 0 },
  { voice: 'snare', sample: 22050, bar: 0, beatInBar: 1 },
  { voice: 'hat', sample: 44100, bar: 0, beatInBar: 2 },
  { voice: 'fx', sample: 66150, bar: 0, beatInBar: 3 },
  { voice: 'kick', sample: 88200, bar: 1, beatInBar: 0 },
  // The alias: a sample outside bar 1's four beats, and no canonical label carries it.
  { voice: 'kick', sample: 110250, bar: 1, beatInBar: 4 },
  { voice: 'bass', sample: 132300, bar: 2, beatInBar: 0 },
  { voice: 'chordPad', sample: 154350, bar: 2, beatInBar: 1 },
  // Bar 3, the arc's two endpoints: a laneChange's start and its end resolve exactly like a hold's.
  { voice: 'kick', sample: 264600, bar: 3, beatInBar: 0 },
  { voice: 'snare', sample: 286650, bar: 3, beatInBar: 1 },
];

/**
 * A schedule that expands cleanly, so "every bad schedule is refused" is not the whole story.
 *
 * The `laneChange` is appended as `notes[5]` rather than inserted, so every index-addressed refusal
 * below still names the line it was written about. One note sits on `left`, an id the opening set does
 * not list: D6 makes that legal, so the positive control would fail loudly if the expander ever went
 * back to refusing it.
 */
function selfTestCase() {
  return {
    header: { songId: 'self-test', difficulty: 'easy', level: 1 },
    lanes: ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'],
    notes: [
      { bar: 0, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
      { bar: 0, beatInBar: 1, lane: 'upperRight', type: 'tap' },
      { bar: 0, beatInBar: 2, lane: 'lowerLeft', type: 'hold', endBar: 1, endBeat: 0 },
      { bar: 1, beatInBar: 0, lane: 'lowerRight', type: 'tap' },
      { bar: 2, beatInBar: 0, lane: 'left', type: 'break' },
      { bar: 3, beatInBar: 0, lane: 'upperRight', type: 'laneChange', toLane: 'lowerRight', endBar: 3, endBeat: 1 },
    ],
  };
}

/** Run one case and return its message, failing loudly if it did *not* throw. */
function refusalOf(name, mutate, expected) {
  const schedule = selfTestCase();
  mutate(schedule);
  try {
    expandSchedule(schedule, SELF_TEST_META, SELF_TEST_EVENTS);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes(expected)) {
      return { name, ok: false, detail: `refused, but the message does not mention ${JSON.stringify(expected)}: ${message}` };
    }
    return { name, ok: true, detail: message };
  }
  return { name, ok: false, detail: `accepted a schedule it should have refused (${JSON.stringify(expected)} absent)` };
}

/**
 * Prove the expander can fail, on every refusal this file means.
 *
 * The first case is the positive control: an unperturbed schedule must expand, otherwise a green
 * self-test would mean nothing. It asserts the header's lane set is copied in `LANE_ORDER` order, that
 * the hold resolves its 1000 ms duration and the `laneChange` its 500 ms one, and that the break's
 * lane — an id the opening set does not list — survives (D6).
 *
 * The cases after it are the refusals: a position with no event in its bar (whose message must list
 * the bar's real beats), an alias beat outside `beatsPerBar`, two entries that resolve to one instant,
 * a hold whose end precedes its start, a tap on an `fx`-only instant, a `laneChange` that arcs to its
 * own lane, and a lane id the layout does not draw. v2's "a lane the row timeline does not have is
 * refused" is retired rather than restated: v3 makes such a note legal, and the positive control's
 * break is where that shows.
 */
export function selfTest() {
  const results = [];

  {
    try {
      const expanded = expandSchedule(selfTestCase(), SELF_TEST_META, SELF_TEST_EVENTS);
      const times = expanded.notes.map(note => note.timeMs).join(', ');
      const arc = expanded.notes[5];
      results.push({
        name: 'a well-formed schedule expands',
        ok:
          expanded.notes.length === 6 &&
          expanded.notes[2].durationMs === 1000 &&
          arc !== undefined &&
          arc.durationMs === 500 &&
          arc.toLane === 'lowerRight' &&
          expanded.notes[4].lane === 'left' &&
          expanded.header.lanes.join(',') === 'upperLeft,upperRight,lowerLeft,lowerRight',
        detail:
          `notes ${times}; hold duration ${expanded.notes[2] ? expanded.notes[2].durationMs : 'none'} ms; ` +
          `arc ${arc === undefined ? 'none' : `${arc.durationMs} ms to ${arc.toLane}`}; ` +
          `lanes ${expanded.header.lanes.join(', ')}`,
      });
    } catch (error) {
      results.push({ name: 'a well-formed schedule expands', ok: false, detail: error instanceof Error ? error.message : String(error) });
    }
  }

  results.push(
    refusalOf(
      'a position with no event in its bar is refused, naming the bar\'s beats',
      schedule => {
        schedule.notes[1] = { bar: 0, beatInBar: 3.3, lane: 'upperRight', type: 'tap' };
      },
      'bar 0 has no event at beatInBar 3.3. That bar\'s beats are 0, 1, 2, 3.',
    ),
  );

  results.push(
    refusalOf(
      'a beat outside beatsPerBar is refused rather than resolved to its alias',
      schedule => {
        schedule.notes[3] = { bar: 1, beatInBar: 4, lane: 'upperLeft', type: 'tap' };
      },
      'bar 1 has no event at beatInBar 4',
    ),
  );

  results.push(
    refusalOf(
      'two entries resolving to one instant are refused, naming both',
      schedule => {
        schedule.notes[1] = { bar: 0, beatInBar: 0, lane: 'upperRight', type: 'tap' };
      },
      'one note per instant',
    ),
  );

  results.push(
    refusalOf(
      'a hold whose end precedes its start is refused',
      schedule => {
        schedule.notes[2] = { bar: 0, beatInBar: 2, lane: 'lowerLeft', type: 'hold', endBar: 0, endBeat: 1 };
      },
      'not after its start',
    ),
  );

  results.push(
    refusalOf(
      'a tap on an fx-only instant is refused',
      schedule => {
        schedule.notes[1] = { bar: 0, beatInBar: 3, lane: 'upperRight', type: 'tap' };
      },
      'no attack voice there',
    ),
  );

  results.push(
    refusalOf(
      'a laneChange that arcs to its own lane is refused',
      schedule => {
        schedule.notes[5] = { bar: 3, beatInBar: 0, lane: 'upperRight', type: 'laneChange', toLane: 'upperRight', endBar: 3, endBeat: 1 };
      },
      'an arc moves the note to a different lane',
    ),
  );

  results.push(
    refusalOf(
      'a lane id the layout does not draw is refused, naming the ids it does',
      schedule => {
        schedule.notes[5] = { bar: 3, beatInBar: 0, lane: 'centre', type: 'laneChange', toLane: 'lowerRight', endBar: 3, endBeat: 1 };
      },
      'has lane "centre"; expected one of "upperLeft", "upperRight", "lowerLeft", "lowerRight", "left", "right"',
    ),
  );

  results.push(
    refusalOf(
      'a schedule with no lanes array is refused',
      schedule => {
        delete schedule.lanes;
      },
      'the schedule has no lanes array',
    ),
  );

  let failed = false;
  for (const result of results) {
    if (result.ok) {
      console.log(`  ok   ${result.name}`);
      continue;
    }
    failed = true;
    console.log(`  FAIL ${result.name}`);
    console.log(`       ${result.detail}`);
  }
  console.log(failed ? '\n✗ authoring --self-test: the expander accepted something it must refuse' : '\n✓ authoring --self-test: every refusal refuses');
  return failed ? 1 : 0;
}

/* -------------------------------------------------------------------------- */
/* Discovery and the CLI                                                      */
/* -------------------------------------------------------------------------- */

/** Every schedule module's file name under `schedules/`, sorted so a run is reproducible. */
function scheduleFileNames() {
  let entries;
  try {
    entries = readdirSync(SCHEDULES_DIR);
  } catch {
    return [];
  }
  return entries.filter(name => name.endsWith('.mjs')).sort();
}

/** `neon-skyline.easy` → the schedule's module and the chart path it expands to. */
function pathsFor(id) {
  return {
    module: path.join(SCHEDULES_DIR, `${id}.mjs`),
    outFile: path.join(CHARTS_DIR, id.split('.')[0], `${id}.json`),
  };
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** Load a schedule's own facts — the song it names decides which `meta.json`/`events.json` to read. */
async function loadSchedule(id) {
  const { module: modulePath, outFile } = pathsFor(id);
  const loaded = await import(pathToFileURL(modulePath).href);
  const schedule = loaded.schedule;
  if (schedule === undefined || schedule.header === undefined) {
    throw new Error(`${id}: the module exports no \`schedule\` with a header`);
  }
  return { id, schedule, outFile };
}

/** The song's two committed records, or a message that says the pipeline has not run. */
function readSong(songId) {
  const metaFile = path.join(SONGS_DIR, `${songId}.meta.json`);
  const eventsFile = path.join(SONGS_DIR, `${songId}.events.json`);
  let meta;
  let events;
  try {
    meta = readJson(metaFile);
    events = readJson(eventsFile);
  } catch {
    throw new Error(`${songId}: ${path.relative(REPO_ROOT, SONGS_DIR)} has no meta.json/events.json — the audio pipeline has not run in this worktree`);
  }
  assert(events.events !== undefined && Array.isArray(events.events), songId, 'events.json has no events array');
  return { meta, events: events.events };
}

/** The first line that differs, or `null` when the two texts are the same bytes. */
function firstDifference(committed, derived) {
  if (committed === derived) return null;
  const committedLines = committed.split('\n');
  const derivedLines = derived.split('\n');
  let index = 0;
  while (index < committedLines.length && index < derivedLines.length && committedLines[index] === derivedLines[index]) {
    index += 1;
  }
  return {
    line: index + 1,
    committed: committedLines[index] ?? '<end of file>',
    derived: derivedLines[index] ?? '<end of file>',
  };
}

/** Expand one schedule and either write it or compare it. Returns true on success. */
async function runOne(id, { check }) {
  const { schedule, outFile } = await loadSchedule(id);
  const { meta, events } = readSong(schedule.header.songId);
  const { header, notes } = expandSchedule(schedule, meta, events);
  const text = serialiseChart(header, notes);
  const relative = path.relative(REPO_ROOT, outFile);

  if (check) {
    let committed;
    try {
      committed = readFileSync(outFile, 'utf8');
    } catch {
      console.error(`✗ ${relative} is missing — run \`npm run charts:expand\` from lyra/`);
      return false;
    }
    const difference = firstDifference(committed, text);
    if (difference !== null) {
      console.error(`✗ ${relative} differs from what the schedule expands to, first at line ${difference.line}:`);
      console.error(`    committed: ${JSON.stringify(difference.committed)}`);
      console.error(`    derived:   ${JSON.stringify(difference.derived)}`);
      console.error('  Regenerate with `npm run charts:expand` from lyra/ and commit both.');
      return false;
    }
    console.log(`✓ ${relative} matches its schedule, byte for byte`);
    for (const line of report(header, notes)) console.log(`  · ${line}`);
    return true;
  }

  mkdirSync(path.dirname(outFile), { recursive: true });
  writeFileSync(outFile, text);
  console.log(`wrote ${relative}`);
  for (const line of report(header, notes)) console.log(`  · ${line}`);
  return true;
}

const USAGE = 'usage: node tools/charts/authoring.mjs [<song>.<difficulty>] [--check] [--self-test]';

export async function main(argv) {
  const check = argv.includes('--check');
  const selfTestRequested = argv.includes('--self-test');
  const rest = argv.filter(arg => arg !== '--check' && arg !== '--self-test');
  const unknown = rest.filter(arg => arg.startsWith('--'));
  if (unknown.length > 0) {
    console.error(`authoring — unknown argument(s) ${unknown.map(arg => JSON.stringify(arg)).join(', ')}`);
    console.error(USAGE);
    return 2;
  }
  if (rest.length > 1) {
    console.error(`authoring — one schedule at a time, got ${rest.map(arg => JSON.stringify(arg)).join(', ')}`);
    console.error(USAGE);
    return 2;
  }
  if (selfTestRequested && rest.length > 0) {
    console.error('authoring — --self-test is in-memory and takes no schedule name');
    return 2;
  }

  if (selfTestRequested) return selfTest();

  const available = scheduleFileNames().map(name => name.slice(0, -'.mjs'.length));
  const requested = rest.length === 1 ? rest[0] : null;
  if (requested !== null && !available.includes(requested)) {
    console.error(`authoring — no schedule ${JSON.stringify(requested)} under tools/charts/schedules/`);
    console.error(`  available: ${available.length === 0 ? 'none — the directory is empty' : available.join(', ')}`);
    return 2;
  }
  const ids = requested === null ? available : [requested];
  if (ids.length === 0) {
    console.error('authoring — tools/charts/schedules/ holds no .mjs schedules');
    return 2;
  }

  let ok = true;
  for (const id of ids) {
    try {
      if (!(await runOne(id, { check }))) ok = false;
    } catch (error) {
      ok = false;
      console.error(`✗ ${id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return ok ? 0 : 1;
}

// Run only when invoked as a program, so the self-test and the pure functions stay importable.
//
// Deliberately **not** a top-level `await`: a top-level await makes this whole module graph async, and
// an async module cannot be `require()`d at all (`ERR_REQUIRE_ASYNC_MODULE`). `chart.test.ts` imports
// `expandSchedule`/`serialiseChart` statically for the round-trip test, so whether that import compiles
// to ESM or CJS is not something this file may depend on. Promise callbacks still run to completion
// before the process exits, and setting `process.exitCode` from one is the same contract as before.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main(process.argv.slice(2)).then(code => {
    process.exitCode = code;
  });
}
