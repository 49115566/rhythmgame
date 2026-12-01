#!/usr/bin/env node
// The placeholder chart generator — phase 3, milestone 3.
//
//   node tools/charts/placeholder.mjs           write the chart
//   node tools/charts/placeholder.mjs --check   re-derive it and byte-compare the committed file
//
// (or from `lyra/`: `npm run charts:placeholder`, `charts:placeholder:check`)
//
// # What this produces, and what it is not
//
// `lyra/charts/placeholder/neon-skyline.expert.json` — the one chart phase 3 plays. It
// is **explicitly not a §3.4 deliverable**: phase 4 hand-authors the 16 real charts
// under `lyra/charts/` and owns `tools/validate-charts/`, which must exclude this
// directory. Generating it is the right call for this phase precisely because it is
// throwaway: every note time is `round(sample / 44.1)` taken from the synth's own
// `events.json`, so each note sits on a real transient by construction and the phase's
// timing tuning is not measuring chart-authoring error.
//
// # Determinism
//
// The same inputs produce the same bytes. There is no clock, no `Math.random`, and no
// iteration over an unordered structure: events are read in file order, the assembled
// notes are sorted by `(timeMs, source event index)` — a total order, since two notes
// may not share a time — and the output is serialised with an explicit key order,
// 2-space indent and a trailing newline. `--check` re-derives the chart and compares it
// byte for byte against the committed file, so a chart that has drifted from the
// generator fails rather than passing quietly.
//
// # The mapping
//
// Five note types, each from a rule over the synth's event list. Everything below was
// measured against the committed `neon-skyline.events.json`, not assumed:
//
//   tap    kicks at beatInBar 0 and 2, snares at 1 and 3, in sections A and B — one per
//          beat, which is the "thinned to a playable density" the milestone asks for.
//          Skipped where a slide starts on the same time (the lead owns that instant).
//   hold   `bass` at beatInBar 0.5 on the even bars of A and B. The duration comes from
//          the bar's own `bass` at 3.5 plus that event's `durationSamples`, i.e. the
//          six-eighth run and the last note's own ring: 1231 ms. **A/B has no single
//          sustained bass event** — every bass onset there is 7875 samples (178.6 ms)
//          apart and carries a 7056-sample ring, so a literal per-event duration would
//          yield one 160 ms "hold" that ends before the next bass starts. Taking the
//          run and its trailing ring is the reading that keeps every number derived from
//          `durationSamples` while producing something a player can actually hold.
//   flick  `hat` at beatInBar 3.5 in A and B — the offbeat at the bar's end.
//   slide  a run of at least three consecutive `lead` events at 7875-sample (eighth)
//          spacing, in A and B; one note at the run's first event. The chain runs
//          outward along its lane, so `slideDir` is `outward`.
//   break  the first event of each bar in the BREAK section, one note per bar.
//
// # Lanes
//
// A deterministic walk over the notes in `(timeMs, source index)` order, holding a
// per-lane `freeAt` array. For each non-break note it picks the free lane whose
// `freeAt` is smallest (ties to the lowest index) and then marks that lane busy until
// `noteEnd + MIN_LANE_GAP_MS`. So no two notes in one lane are closer than the minimum
// gap, and the placeholder is playable by construction rather than by luck.
//
// The lane list is the game's own six (`@/game/geometry#LANE_ORDER`): the four playfield
// corners, then the playfield's left and right edge midpoints. The order matters and is
// asserted against `LANE_ORDER` in `chart.test.ts` — the four corners keep indices 0–3 so this
// regeneration re-laned the file without changing what any lane index means. The walk needed no
// change to spread across six: "smallest free time, then lowest index" reaches every lane the
// count allows, which is why lanes 4 and 5 stop being overflow and start being ordinary lanes.
//
// Break notes take `lane: 0` and **do not consume lane occupancy**: they are drawn at
// `PLAYFIELD_CENTRE` and never travel a lane, which is the format's one documented wart
// (`lyra/src/game/chart.ts`). The chart's own `lane` for a break is authored and
// ignored — required so the record stays rectangular.
//
// If the walk ever finds no free lane it throws rather than dropping the note: a
// silently thinner chart would make the density report a lie.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { assert, assertEqual } from '../lib/assert.mjs';

const CHARTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(CHARTS_DIR, '../..');
const SONGS_DIR = path.join(REPO_ROOT, 'lyra/assets/audio/songs');
const OUT_FILE = path.join(REPO_ROOT, 'lyra/charts/placeholder/neon-skyline.expert.json');

const SONG_ID = 'neon-skyline';
const DIFFICULTY = 'expert';
/** §3.3's Neon Skyline Expert level. A medallion number, not a tier. */
const LEVEL = 15;
const SCHEMA_VERSION = 1;

/**
 * Samples per millisecond. `asset-pipeline.md` §6.5: the synth exports integer sample
 * indices, so `round(sample / 44.1)` is exact by construction and a chart time is a
 * fact about the rendered buffer rather than a measurement of it.
 */
const SAMPLES_PER_MS = 44.1;

/**
 * The closest two notes may sit in one lane.
 *
 * A tuning choice, and a deliberately conservative one: at the default note speed a
 * note is on screen for ~1.5 s, and 250 ms is comfortably longer than a finger takes to
 * lift and re-press. Raising it thins the chart; lowering it makes same-lane pairs that
 * a player cannot separate. Phase 9's tuning pass is where this number is judged — it
 * prints the achieved minimum gap, so that judgement can start from a measurement.
 */
const MIN_LANE_GAP_MS = 250;

/** A run of lead eighths this long becomes one slide note. Two is not a gesture. */
const MIN_SLIDE_RUN = 3;

const LANE_COUNT = 6;
/**
 * `@/game/geometry#LANE_ORDER`, spelled out because this is a `.mjs` tool that does not go through
 * the TypeScript path aliases. The order is load-bearing and must match exactly: the four corners
 * first, then the two edge lanes, so a lane index means the same physical lane in the generator,
 * in the committed file and in the game. `chart.test.ts` compares this list against `LANE_ORDER`
 * so a drift is a red test rather than a chart whose lanes moved.
 */
const LANE_ORDER_NAMES = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight', 'left', 'right'];
assert(
  LANE_ORDER_NAMES.length === LANE_COUNT,
  OUT_FILE,
  `LANE_ORDER_NAMES has ${LANE_ORDER_NAMES.length} names but LANE_COUNT is ${LANE_COUNT}`,
);

/** `round(sample / 44.1)` — the only place a time is converted. */
const timeMsOf = sample => Math.round(sample / SAMPLES_PER_MS);

const isInAB = event => event.section === 'A' || event.section === 'B';

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/* -------------------------------------------------------------------------- */
/* The mapping                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Assemble the source notes — one per event-derived instant, before lanes exist.
 *
 * Each carries the `sourceIndex` of the event it came from, which is what makes the
 * sort a total order and what lets the report and the test name the same event.
 */
function buildSourceNotes(events, meta) {
  // File order, so `sourceIndex` is the position in the committed file and ties break the
  // same way on every run. The events are already sorted by sample, but sorting by
  // (sample, index) states the dependency rather than relying on it.
  const sorted = events
    .map((event, fileIndex) => ({ event, fileIndex }))
    .sort((a, b) => a.event.sample - b.event.sample || a.fileIndex - b.fileIndex)
    .map(entry => entry.event);

  const sources = [];

  /* slide — a run of consecutive lead eighths, one note at its start. */
  const lead = sorted.filter(event => event.voice === 'lead');
  const leadRuns = [];
  let run = [];
  for (const event of lead) {
    const previous = run[run.length - 1];
    if (previous && event.sample - previous.sample === meta.schema.samplesPerBeat / 2) {
      run.push(event);
    } else {
      if (run.length > 0) leadRuns.push(run);
      run = [event];
    }
  }
  if (run.length > 0) leadRuns.push(run);

  const slideTimes = new Set();
  for (const leadRun of leadRuns) {
    if (leadRun.length < MIN_SLIDE_RUN) continue;
    const start = leadRun[0];
    if (!isInAB(start)) continue;
    const timeMs = timeMsOf(start.sample);
    slideTimes.add(timeMs);
    sources.push({ type: 'slide', timeMs, slideDir: 'outward', sourceIndex: start.index });
  }

  /* tap — one per beat in A and B, where no slide starts on that instant. */
  for (const event of sorted) {
    if (!isInAB(event)) continue;
    const onDownbeat = event.voice === 'kick' && (event.beatInBar === 0 || event.beatInBar === 2);
    const onBackbeat = event.voice === 'snare' && (event.beatInBar === 1 || event.beatInBar === 3);
    if (!onDownbeat && !onBackbeat) continue;
    const timeMs = timeMsOf(event.sample);
    if (slideTimes.has(timeMs)) continue;
    sources.push({ type: 'tap', timeMs, sourceIndex: event.index });
  }

  /* hold — bass at 0.5 on an even bar of A/B, lasting to that bar's own bass at 3.5. */
  const bassByBar = new Map();
  for (const event of sorted) {
    if (event.voice !== 'bass') continue;
    if (!bassByBar.has(event.bar)) bassByBar.set(event.bar, new Map());
    bassByBar.get(event.bar).set(event.beatInBar, event);
  }
  for (const event of sorted) {
    if (event.voice !== 'bass' || !isInAB(event)) continue;
    if (event.beatInBar !== 0.5 || event.bar % 2 !== 0) continue;
    const barBass = bassByBar.get(event.bar);
    const last = barBass && barBass.get(3.5);
    assert(
      last !== undefined,
      OUT_FILE,
      `bar ${event.bar} has a bass at 0.5 but none at 3.5, so its hold has no derived length`,
    );
    const durationMs = Math.round((last.sample + last.durationSamples - event.sample) / SAMPLES_PER_MS);
    sources.push({ type: 'hold', timeMs: timeMsOf(event.sample), durationMs, sourceIndex: event.index });
  }

  /* flick — the offbeat hat at the bar's end, in A and B. */
  for (const event of sorted) {
    if (event.voice !== 'hat' || !isInAB(event) || event.beatInBar !== 3.5) continue;
    sources.push({ type: 'flick', timeMs: timeMsOf(event.sample), sourceIndex: event.index });
  }

  /* break — one per bar of the BREAK section, at the bar's first event. */
  const breakBars = [...new Set(sorted.filter(event => event.section === 'BREAK').map(event => event.bar))].sort(
    (a, b) => a - b,
  );
  assert(breakBars.length > 0, OUT_FILE, 'the song has no BREAK events, so no break note can be derived');
  for (const bar of breakBars) {
    const first = sorted.filter(event => event.section === 'BREAK' && event.bar === bar)[0];
    assert(first !== undefined, OUT_FILE, `BREAK bar ${bar} reported by the bar set but has no first event`);
    sources.push({ type: 'break', timeMs: timeMsOf(first.sample), sourceIndex: first.index });
  }

  // Total order: time, then the source event's own index. Two notes may not share a time
  // (asserted below), so this is deterministic by definition.
  sources.sort((a, b) => a.timeMs - b.timeMs || a.sourceIndex - b.sourceIndex);
  return sources;
}

/* -------------------------------------------------------------------------- */
/* Lanes                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Assign every note a lane, and break notes lane 0 without consuming occupancy.
 *
 * Pure and deterministic: `freeAt` starts at zero of the song, the pick is
 * "smallest free time, then lowest index", and nothing here reads a clock or a random
 * source. Throws rather than dropping a note when every lane is busy — a chart that
 * quietly lost notes would make the density report describe a different chart.
 */
function assignLanes(sources) {
  const freeAt = new Array(LANE_COUNT).fill(0);
  const notes = [];

  for (const source of sources) {
    const note = { timeMs: source.timeMs, lane: 0, type: source.type };
    if (source.durationMs !== undefined) note.durationMs = source.durationMs;
    if (source.slideDir !== undefined) note.slideDir = source.slideDir;

    if (source.type === 'break') {
      // Drawn at PLAYFIELD_CENTRE; the lane is required by the record and ignored.
      note.lane = 0;
      notes.push(note);
      continue;
    }

    let chosen = -1;
    for (let lane = 0; lane < LANE_COUNT; lane += 1) {
      if (freeAt[lane] > note.timeMs) continue;
      if (chosen === -1 || freeAt[lane] < freeAt[chosen]) chosen = lane;
    }
    assert(
      chosen !== -1,
      OUT_FILE,
      `no free lane at ${note.timeMs} ms (${note.type}); freeAt ${JSON.stringify(freeAt)} — ` +
        'the minimum gap is too tight for this song',
    );

    note.lane = chosen;
    const noteEndMs = note.timeMs + (note.durationMs ?? 0);
    freeAt[chosen] = noteEndMs + MIN_LANE_GAP_MS;
    notes.push(note);
  }

  return notes;
}

/* -------------------------------------------------------------------------- */
/* Self-checks                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Assert the invariants the chart is supposed to have, before it is written.
 *
 * These are the same properties `chart.test.ts` asserts about the committed file. Both
 * places on purpose: the test guards the file in the repository, and this guards the
 * generator's output before it becomes the file — so a mapping change fails here, on
 * the line that broke it, rather than later in a test that has to explain itself.
 */
function assertChart(notes, meta) {
  const events = readJson(path.join(SONGS_DIR, `${SONG_ID}.events.json`));
  assert(notes.length > 0, OUT_FILE, 'the mapping produced no notes');

  // Strictly increasing, integer times — the format's own contract.
  for (let index = 1; index < notes.length; index += 1) {
    assert(
      notes[index].timeMs > notes[index - 1].timeMs,
      OUT_FILE,
      `note ${index} at ${notes[index].timeMs} ms does not follow note ${index - 1} at ${notes[index - 1].timeMs} ms`,
    );
  }
  for (const [index, note] of notes.entries()) {
    assert(
      Number.isInteger(note.timeMs),
      OUT_FILE,
      `note ${index} has a non-integer timeMs ${note.timeMs} — round(sample / 44.1) is always an integer`,
    );
  }

  // Inside the song, and inside the section map the song actually declares.
  for (const [index, note] of notes.entries()) {
    assertEqual(
      note.timeMs <= meta.schema.lengthMs,
      true,
      OUT_FILE,
      `note ${index} at ${note.timeMs} ms is inside the ${meta.schema.lengthMs} ms song`,
    );
    const endMs = note.timeMs + (note.durationMs ?? 0);
    assert(
      endMs <= meta.schema.lengthMs,
      OUT_FILE,
      `note ${index} ends at ${endMs} ms, past the song's ${meta.schema.lengthMs} ms`,
    );
  }

  // Every note time is an event's round(sample / 44.1) — the alignment claim, asserted
  // here so it cannot be broken by a mapping edit that forgets it.
  const eventTimes = new Set(events.events.map(event => timeMsOf(event.sample)));
  for (const [index, note] of notes.entries()) {
    assert(
      eventTimes.has(note.timeMs),
      OUT_FILE,
      `note ${index} at ${note.timeMs} ms is not any event's round(sample / 44.1)`,
    );
  }

  // All five types exercised — the milestone's reason for the five rules.
  const types = new Set(notes.map(note => note.type));
  for (const type of ['tap', 'hold', 'slide', 'flick', 'break']) {
    assert(types.has(type), OUT_FILE, `the chart has no ${type} note, so that type is untested`);
  }

  // Every break inside the song's break section.
  const section = meta.breakSection;
  assert(section !== null && section !== undefined, OUT_FILE, 'the song declares no break section');
  for (const [index, note] of notes.entries()) {
    if (note.type !== 'break') continue;
    assert(
      note.timeMs >= section.startMs && note.timeMs <= section.endMs,
      OUT_FILE,
      `break note ${index} at ${note.timeMs} ms is outside ${section.startMs}–${section.endMs} ms`,
    );
  }

  // No same-lane overlap, with a hold's end counting as occupancy. Break is exempt: it is
  // drawn at the playfield centre and its lane is not a position.
  const byLane = new Map();
  for (const [index, note] of notes.entries()) {
    if (note.type === 'break') continue;
    if (!byLane.has(note.lane)) byLane.set(note.lane, []);
    byLane.get(note.lane).push({ index, note });
  }
  for (const [lane, inLane] of byLane) {
    for (let k = 1; k < inLane.length; k += 1) {
      const previous = inLane[k - 1].note;
      const current = inLane[k];
      const previousEnd = previous.timeMs + (previous.durationMs ?? 0);
      assert(
        current.note.timeMs >= previousEnd + MIN_LANE_GAP_MS,
        OUT_FILE,
        `lane ${LANE_ORDER_NAMES[lane]} has note ${current.index} at ${current.note.timeMs} ms only ` +
          `${current.note.timeMs - previousEnd} ms after note ${inLane[k - 1].index} ended at ${previousEnd} ms`,
      );
    }
  }

  return { eventTimes };
}

/* -------------------------------------------------------------------------- */
/* Serialisation                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Serialise the chart with an explicit key order, 2-space indent, trailing newline.
 *
 * Written out rather than handed to `JSON.stringify` on the assembled objects so the
 * byte layout is a property of this function, not of the order the mapping happened to
 * insert keys in. A `durationMs` is emitted only on a hold and a `slideDir` only on a
 * slide, which is the format's own rule expressed twice — here as layout, and in
 * `parseChart` as validation.
 */
function serialiseChart(header, notes) {
  const noteLines = notes.map(note => {
    const lines = [`      "timeMs": ${note.timeMs}`, `      "lane": ${note.lane}`, `      "type": ${JSON.stringify(note.type)}`];
    if (note.durationMs !== undefined) lines.push(`      "durationMs": ${note.durationMs}`);
    if (note.slideDir !== undefined) lines.push(`      "slideDir": ${JSON.stringify(note.slideDir)}`);
    return `    {\n${lines.join(',\n')}\n    }`;
  });

  return (
    '{\n' +
    `  "schemaVersion": ${SCHEMA_VERSION},\n` +
    `  "songId": ${JSON.stringify(header.songId)},\n` +
    `  "difficulty": ${JSON.stringify(header.difficulty)},\n` +
    `  "level": ${header.level},\n` +
    `  "bpm": ${header.bpm},\n` +
    `  "offsetMs": ${header.offsetMs},\n` +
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
 * The numbers a reader — and milestone 9's tuning doc — needs from this run.
 *
 * Printed rather than stored: the chart file is the record, and a second copy of these
 * facts in a comment would be a number that can drift.
 */
function report(notes) {
  const counts = {};
  for (const note of notes) counts[note.type] = (counts[note.type] ?? 0) + 1;

  const firstMs = notes[0].timeMs;
  const lastMs = notes[notes.length - 1].timeMs;
  const lastEndMs = Math.max(...notes.map(note => note.timeMs + (note.durationMs ?? 0)));
  const spanSeconds = (lastMs - firstMs) / 1000;

  const laneCounts = new Array(LANE_COUNT).fill(0);
  for (const note of notes) laneCounts[note.lane] += 1;

  const byLane = new Map();
  for (const note of notes) {
    if (note.type === 'break') continue;
    if (!byLane.has(note.lane)) byLane.set(note.lane, []);
    byLane.get(note.lane).push(note);
  }
  let minStartGapMs = Number.POSITIVE_INFINITY;
  let minEndGapMs = Number.POSITIVE_INFINITY;
  for (const inLane of byLane.values()) {
    for (let k = 1; k < inLane.length; k += 1) {
      const previousEnd = inLane[k - 1].timeMs + (inLane[k - 1].durationMs ?? 0);
      minStartGapMs = Math.min(minStartGapMs, inLane[k].timeMs - inLane[k - 1].timeMs);
      minEndGapMs = Math.min(minEndGapMs, inLane[k].timeMs - previousEnd);
    }
  }

  // Peak simultaneity, counting a hold's body as occupying its lane.
  const edges = [];
  for (const note of notes) {
    edges.push([note.timeMs, 1]);
    edges.push([note.timeMs + (note.durationMs ?? 0), -1]);
  }
  edges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let live = 0;
  let peak = 0;
  for (const [, delta] of edges) {
    live += delta;
    peak = Math.max(peak, live);
  }

  return [
    `${notes.length} notes over ${spanSeconds.toFixed(3)} s — ${(notes.length / spanSeconds).toFixed(2)} notes/s`,
    `types: ${['tap', 'hold', 'slide', 'flick', 'break'].map(type => `${type} ${counts[type] ?? 0}`).join(', ')}`,
    `lanes: ${laneCounts.map((count, lane) => `${LANE_ORDER_NAMES[lane]} ${count}`).join(', ')}`,
    `first note ${firstMs} ms, last note ${lastMs} ms, last note end ${lastEndMs} ms`,
    `min same-lane gap ${minStartGapMs} ms between starts, ${minEndGapMs} ms after the previous end`,
    `peak simultaneous notes ${peak}, minimum lane gap enforced ${MIN_LANE_GAP_MS} ms`,
  ];
}

/* -------------------------------------------------------------------------- */
/* Entry point                                                                */
/* -------------------------------------------------------------------------- */

function main(argv) {
  const check = argv.includes('--check');
  const unknown = argv.filter(arg => arg !== '--check');
  if (unknown.length > 0) {
    console.error(`charts:placeholder — unknown argument(s) ${unknown.map(arg => JSON.stringify(arg)).join(', ')}`);
    console.error('usage: node tools/charts/placeholder.mjs [--check]');
    process.exit(2);
  }

  const events = readJson(path.join(SONGS_DIR, `${SONG_ID}.events.json`));
  const meta = readJson(path.join(SONGS_DIR, `${SONG_ID}.meta.json`));

  // The chart's header must agree with the song it names, or the chart is for a different
  // song than its path claims. `bpm` and `offsetMs` are derived rather than typed in.
  const header = {
    songId: SONG_ID,
    difficulty: DIFFICULTY,
    level: LEVEL,
    bpm: meta.schema.bpm,
    offsetMs: 0,
  };

  const sources = buildSourceNotes(events.events, meta);
  const notes = assignLanes(sources);
  assertChart(notes, meta);
  const text = serialiseChart(header, notes);

  if (check) {
    let committed;
    try {
      committed = readFileSync(OUT_FILE, 'utf8');
    } catch {
      console.error(`✗ ${path.relative(REPO_ROOT, OUT_FILE)} is missing — run \`npm run charts:placeholder\` from lyra/`);
      process.exit(1);
    }
    if (committed !== text) {
      const committedLines = committed.split('\n');
      const derivedLines = text.split('\n');
      let firstDifference = 0;
      while (
        firstDifference < committedLines.length &&
        firstDifference < derivedLines.length &&
        committedLines[firstDifference] === derivedLines[firstDifference]
      ) {
        firstDifference += 1;
      }
      console.error(
        `✗ ${path.relative(REPO_ROOT, OUT_FILE)} differs from what the generator derives, ` +
          `first at line ${firstDifference + 1}:`,
      );
      console.error(`    committed: ${JSON.stringify(committedLines[firstDifference] ?? '<end of file>')}`);
      console.error(`    derived:   ${JSON.stringify(derivedLines[firstDifference] ?? '<end of file>')}`);
      console.error('  Regenerate with `npm run charts:placeholder` from lyra/ and commit both.');
      process.exit(1);
    }
    console.log(`✓ ${path.relative(REPO_ROOT, OUT_FILE)} matches the generator, byte for byte`);
    for (const line of report(notes)) console.log(`  · ${line}`);
    return;
  }

  mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  writeFileSync(OUT_FILE, text);
  console.log(`wrote ${path.relative(REPO_ROOT, OUT_FILE)}`);
  for (const line of report(notes)) console.log(`  · ${line}`);
}

main(process.argv.slice(2));
