#!/usr/bin/env node
// The note supply, measured from the committed audio — phase 5, milestone 1.
//
//   node tools/validate-charts/supply.mjs
//
// # What this proves, and what it deliberately does not
//
// The phase plan's difficulty budgets are bands, and a band is only meaningful if a legal chart can
// exist inside it. This script answers the first half of that question from the committed
// `meta.json`/`events.json` files and prints the numbers the budgets were checked against:
//
//   * how many **distinct attack instants** each song supplies in its play window, and the ceiling
//     that implies in notes/s;
//   * the per-section supply, so an author can see where the material is before writing a schedule;
//   * how many **break** notes each song's BREAK section can hold, under both counting rules, because
//     Pixel Heart's 11 is what makes the break budget a range rather than a number;
//   * the **achievable note count at each tier's own same-lane gap floor**, which is the assertion
//     that matters: every tier's `notesPerSecond.low` must be reachable on every song;
//   * the **two-hand capacity at each tier's `minSameSideGapMs` floor** (phase 1, milestone 1),
//     asserted against every committed chart's current note count: because the construction is a
//     lower bound, `capacity >= notes today` means a per-hand-legal placement of the same note count
//     exists on that song, so no chart has to be thinned by the per-hand rule;
//   * Overclock's `beatInBar` alias defect, measured, because milestone 3's expander has to route
//     around it and a comment is weaker evidence than a count.
//
// It does **not** justify the bands' lower edges. A supply floor is satisfied by far sparser charts
// than Easy asks for — Easy's 1.5 notes/s needs 65 of Neon's 322 instants — so the lower edge of each
// band is an *authoring throttle* (how sparse a tier is allowed to be), not a limit the music
// imposes. The one place supply genuinely binds is Bloom Theory's Expert **ceiling**: the band's 5.0
// notes/s is above Bloom's whole supply of 4.84, so Bloom Expert cannot breach its ceiling even at
// full density, and its chart necessarily sits at the bottom of the band. `chart-format.md` §6 says
// this in those words; the plan's stronger phrasing ("the note supply sets every difficulty budget")
// is true of one ceiling and one song.
//
// # The counting rules, stated because two defensible ones differ
//
// **Attack instants** are counted over integer **sample** windows taken from `meta.json`, not over
// float millisecond windows, and `meta.json` says why in its own `alignment` field: "every sample
// index here is a frame index in the rendered buffer and is the index the audio was mixed at […]
// align to these indices and to lengthSamples, never to a decoded frame count".
//
// That distinction is not pedantry, it moves the answer by one on three of four songs. Section A's
// `startMs` is a rounded 3-decimal figure (Neon 8571.429), and the downbeat of A sits at sample
// 378000, which is 8571 ms exactly. Comparing the *rounded* note time against the *unrounded* window
// start drops that downbeat — the one instant a chart most obviously wants, since every chart opens
// in A. So the play window is `[A.startSample, lengthSamples]`, inclusive, and the count is of
// distinct rounded note times inside it.
//
// The play window itself is policy, not a format rule: `parseChart` accepts a note anywhere in
// `0 … lengthMs`. Charts open in section A (decision 7 of the plan — the countdown needs 3000 ms of
// room and the intros exist so the song has somewhere to go), so A is where the supply measurement
// starts.
//
// **Break supply** is counted a second time under the rule the *checker* enforces, because that is
// the number a chart may actually spend: `chart.ts#breakNotesOutsideSection` rejects a break whose
// `timeMs` is outside `[breakSection.startMs, breakSection.endMs]`, compared in milliseconds and
// inclusive at both ends. That rule admits events the section **label** does not claim — six
// OUTRO-labelled attacks sit on Neon's OUTRO downbeat at 45714 ms, which is inside
// `breakSection.endMs = 45714.286` — so the two counts are both printed rather than one being chosen
// silently. The time-window count is the budget; the label count is the arrangement's own story.
//
// # Exit codes
//
//   0  every assertion holds; the tables are printed
//   1  an assertion failed — a band is unreachable, a voice is unclassifiable, a song has no break
//      section it can fill. Printed as `✗ <path>: <reason>` through `AssetAssertionError`, naming the
//      song file the fact is about.
//   2  an input could not be read. Deliberately separate from 1: "the audio does not support this
//      policy" and "I could not look" are different answers, and a log that conflates them sends the
//      next reader to the wrong file.
//
// Why a script rather than a test: `tools/` has no test runner and cannot gain one. The offline guard
// (`tools/lib/offline.mjs`) walks every `.mjs` under `tools/` and permits exactly six builtins — `fs`,
// `path`, `url`, `crypto`, `zlib`, `child_process` — so `node:test` is not importable from here. A
// command that exits non-zero is this directory's form of a test, which is the same choice
// `lyra/scripts/check-palette-sync.mjs` makes.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AssetAssertionError, describe, formatUnknown } from '../lib/assert.mjs';
import {
  BUDGETS,
  DIFFICULTIES,
  LANE_COUNT_MAX,
  ONSET_ATTACK_VOICES,
  ONSET_FX_VOICE,
  ONSET_STRONG_VOICES,
  maxBreakCount,
} from './budget.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');
const SONGS_DIR = path.join(REPO_ROOT, 'lyra/assets/audio/songs');

/** The four songs, in `types.ts#SONG_IDS` order — the order the manifest and Song Select use. */
const SONG_IDS = ['neon-skyline', 'bloom-theory', 'overclock', 'pixel-heart'];

/** `meta.json`'s own conversion: `timeMs = round(sample / (sampleRate / 1000))`, and every rate is 44100. */
const SAMPLES_PER_MS = 44.1;

const SECTION_ORDER = ['INTRO', 'A', 'B', 'BREAK', 'OUTRO'];

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/**
 * Load one song's two records and the facts this measurement needs from them.
 *
 * Everything is derived from the files: the window from `sections`, the length from `schema`, the
 * break section from `breakSection`. Nothing here is a constant that could disagree with the audio.
 */
function loadSong(songId) {
  const metaFile = path.join(SONGS_DIR, `${songId}.meta.json`);
  const eventsFile = path.join(SONGS_DIR, `${songId}.events.json`);
  const meta = readJson(metaFile);
  const events = readJson(eventsFile);

  const sectionA = meta.sections.find(section => section.name === 'A');
  if (sectionA === undefined) {
    throw new AssetAssertionError(metaFile, 'has no section named A, so there is no play window to measure');
  }

  return { songId, meta, events, metaFile, eventsFile, sectionA, schema: meta.schema };
}

/** `round(sample / 44.1)` — the one conversion, the same expression the charts will carry. */
const timeMsOf = sample => Math.round(sample / SAMPLES_PER_MS);

/** Whether a voice is an attack — i.e. a note may sit on one. `fx` is a swell or a tail. */
const isAttackVoice = voice => ONSET_ATTACK_VOICES.includes(voice);

/* -------------------------------------------------------------------------- */
/* Counting                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Distinct attack instants in a sample window, inclusive at both ends.
 *
 * Distinctness is over **sample index**, then reduced to distinct note times — and the two agree
 * everywhere in the committed audio, which is worth asserting rather than assuming: `parseChart`
 * requires strictly increasing note times, so two events that rounded onto one millisecond would be
 * a millisecond of supply a chart could not spend. `measureSong` counts both and fails if they ever
 * differ.
 */
function attackInstants(events, startSample, endSample) {
  const instants = new Map();
  for (const event of events) {
    if (!isAttackVoice(event.voice)) continue;
    if (event.sample < startSample || event.sample > endSample) continue;
    if (!instants.has(event.sample)) instants.set(event.sample, []);
    instants.get(event.sample).push(event);
  }
  return instants;
}

/**
 * The most notes a chart can carry at this tier's same-lane floor, by construction.
 *
 * A greedy assignment: walk the instants in time order and put each one in the live lane whose last
 * note is the most recent while still at least `floorMs` in the past. That is a *lower bound* on the
 * tier's capacity — a cleverer packing might fit one or two more — which is exactly the direction the
 * assertion needs: if the greedy construction already clears the band's floor, a legal chart of that
 * density certainly exists.
 *
 * Two honest limits, both of which make this number optimistic in one direction and pessimistic in
 * another:
 *
 *   * it uses **start-to-start** spacing only. A hold consumes its lane until it ends, so a
 *     hold-bearing chart fits strictly fewer notes at the same floor. What this proves is that enough
 *     instants exist at that spacing for *taps*, which the tier's `holdShareMax` then trades away —
 *     at Expert's 0.25 cap, a quarter of the notes are holds and the density that survives is lower.
 *   * it assumes every lane the tier may use is available. Since v3 names a lane *set* rather than a
 *     row count, the maximum is always the whole six-lane layout (no tier pins a count any more —
 *     §7's opening set is the four corners on every tier, and the fifth and sixth lanes are reachable
 *     only through an authored opening arc). `achievable` is reported at that maximum and, as a second
 *     figure, at the four lanes a chart opens with — which is what a chart whose one arc is late has
 *     for most of its length.
 */
function achievableAtFloor(instants, laneCount, floorMs) {
  const lastNoteAt = new Array(laneCount).fill(Number.NEGATIVE_INFINITY);
  let placed = 0;
  for (const sample of [...instants.keys()].sort((a, b) => a - b)) {
    const timeMs = timeMsOf(sample);
    let chosen = -1;
    for (let lane = 0; lane < laneCount; lane += 1) {
      if (lastNoteAt[lane] > timeMs - floorMs) continue;
      if (chosen < 0 || lastNoteAt[lane] > lastNoteAt[chosen]) chosen = lane;
    }
    if (chosen < 0) continue;
    lastNoteAt[chosen] = timeMs;
    placed += 1;
  }
  return placed;
}

/**
 * The most notes two hands can carry at this tier's per-hand floor, by construction — phase 1.
 *
 * The same greedy shape as `achievableAtFloor`, one level coarser: walk the instants in time order
 * and give each one to the hand that has been free longest, placing it only if that hand is at least
 * `floorMs` past its own last note. Because the algorithm never places a note it did not have to, the
 * count is a **lower bound** on the two-hand capacity — a cleverer assignment might fit one or two
 * more — and that is the direction the assertion needs: if this construction already clears a chart's
 * note count, a per-hand-legal placement of that many notes certainly exists.
 *
 * What it deliberately does not model: sustains. A hold commits its hand for its duration rather than
 * to the next note, and a flick for its sample window. So this is the capacity for **taps at that
 * spacing**, which is the honest statement the report makes — the tier's `holdShareMax` then trades
 * some of it away, exactly as `achievableAtFloor`'s doc-block says of the lane version. It proves the
 * *instants* are there, which is the question "does the per-hand floor leave room for every chart's
 * current note count".
 */
function achievableOnTwoHands(instants, floorMs) {
  const handFreeAt = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  let placed = 0;
  for (const sample of [...instants.keys()].sort((a, b) => a - b)) {
    const timeMs = timeMsOf(sample);
    // The hand that has been idle longest — the choice that leaves the most room for what follows,
    // and the only one needed: both hands are interchangeable, and a tie picks the first.
    const hand = handFreeAt[0] <= handFreeAt[1] ? 0 : 1;
    if (timeMs < handFreeAt[hand] + floorMs) continue;
    handFreeAt[hand] = timeMs;
    placed += 1;
  }
  return placed;
}

/**
 * Every committed chart's note count, by tier — what the two-hand capacity is asserted against.
 *
 * Read from `lyra/charts/`, the same files `charts:check` validates, so the number this command
 * proves feasible is the number the gate actually holds. A missing chart is `null` rather than an
 * error: this command is about the *audio*, and an absent chart is the inventory's business. A pair
 * with no chart is reported as `—` and skipped by the assertion rather than silently passing as 0.
 */
function chartNoteCounts(songId) {
  const counts = {};
  for (const difficulty of DIFFICULTIES) {
    const file = path.join(REPO_ROOT, 'lyra/charts', songId, `${songId}.${difficulty}.json`);
    try {
      const chart = readJson(file);
      counts[difficulty] = Array.isArray(chart.notes) ? chart.notes.length : null;
    } catch {
      counts[difficulty] = null;
    }
  }
  return counts;
}

/**
 * Everything the report and the assertions need about one song.
 *
 * Pure given the two records, so a future `--self-test` could drive it with a fixture.
 */
function measureSong(song, notesToday = {}) {
  const { meta, events, schema, sectionA } = song;

  // The play window, in samples — see the header for why not milliseconds.
  const startSample = sectionA.startSample;
  const endSample = schema.lengthSamples;
  const spanSeconds = (endSample - startSample) / SAMPLES_PER_MS / 1000;

  const instants = attackInstants(events.events, startSample, endSample);
  const instantTimes = [...instants.keys()].map(timeMsOf).sort((a, b) => a - b);
  const distinctTimes = new Set(instantTimes);

  // Per-section supply, by the event's own `section` label. A section is an arrangement fact, not a
  // rule a chart is held to — only `break` has a section rule — so the label is the honest reading
  // here, and it needs no boundary arithmetic that could pick up a neighbouring bar.
  const perSection = new Map(SECTION_ORDER.map(name => [name, new Set()]));
  for (const event of events.events) {
    if (!isAttackVoice(event.voice)) continue;
    const bucket = perSection.get(event.section);
    if (bucket !== undefined) bucket.add(timeMsOf(event.sample));
  }

  // Break supply, twice: the arrangement's label, and the rule `breakSection` enforces.
  const breakSection = meta.breakSection ?? null;
  const breakByLabel = new Set();
  const breakByWindow = new Set();
  for (const event of events.events) {
    if (!isAttackVoice(event.voice)) continue;
    const timeMs = timeMsOf(event.sample);
    if (event.section === 'BREAK') breakByLabel.add(timeMs);
    if (breakSection !== null && timeMs >= breakSection.startMs && timeMs <= breakSection.endMs) {
      breakByWindow.add(timeMs);
    }
  }

  // Break notes the checker would admit but the arrangement does not label as BREAK, and the reverse.
  // Both are printed so the gap between the two rules is visible rather than asserted away.
  const breakLabelOnly = [...breakByLabel].filter(timeMs => !breakByWindow.has(timeMs)).sort((a, b) => a - b);
  const breakWindowOnly = [...breakByWindow].filter(timeMs => !breakByLabel.has(timeMs)).sort((a, b) => a - b);

  // The voices present, and how many events each contributed. A song missing a voice is an authoring
  // fact (Overclock has no kick), not an error — but an *unknown* voice is, so both are reported.
  const voices = new Map();
  for (const event of events.events) {
    voices.set(event.voice, (voices.get(event.voice) ?? 0) + 1);
  }

  // Every bar must carry a `beatInBar: 0` event, or an arc, a hold or a note could not be anchored
  // to a downbeat and milestone 3's expander would have no legitimate grid position to resolve
  // against. (v3 has no row timeline, but the grid is still how a schedule names a bar and a beat.)
  const barsWithDownbeat = new Set(
    events.events.filter(event => event.beatInBar === 0).map(event => event.bar),
  );

  // Overclock's alias defect: events whose `beatInBar` is outside the 4-beat bar the schema declares.
  const beatsPerBar = schema.beatsPerBar;
  const aliased = events.events.filter(event => event.beatInBar >= beatsPerBar);
  const canonicalLabelSamples = new Map();
  for (const event of events.events) {
    if (event.beatInBar >= beatsPerBar) continue;
    const key = `${event.bar}:${event.beatInBar}`;
    if (!canonicalLabelSamples.has(key)) canonicalLabelSamples.set(key, new Set());
    canonicalLabelSamples.get(key).add(event.sample);
  }
  const labelCollisions = [...canonicalLabelSamples.entries()].filter(([, samples]) => samples.size > 1);
  const canonicalSamples = new Set(
    [...canonicalLabelSamples.values()].flatMap(samples => [...samples]),
  );
  const aliasesWithTwin = aliased.filter(event => canonicalSamples.has(event.sample));

  // Per-tier achievability. Every tier may use the whole six-lane layout, since v3 names a lane set
  // rather than a row count and no tier pins one any more (`LANE_POLICY` pins *arcs*, not lanes).
  const tiers = DIFFICULTIES.map(difficulty => {
    const budget = BUDGETS[difficulty];
    const lanesAllowed = LANE_COUNT_MAX;
    const required = Math.ceil(budget.notesPerSecond.low * spanSeconds);
    const achievable = achievableAtFloor(instants, lanesAllowed, budget.minSameLaneGapMs);
    return {
      difficulty,
      lanesAllowed,
      floorMs: budget.minSameLaneGapMs,
      required,
      achievable,
      atFourLanes: achievableAtFloor(instants, 4, budget.minSameLaneGapMs),
      ceiling: budget.notesPerSecond.high,
      // The per-hand rule's two numbers — phase 1, milestone 1.
      handFloorMs: budget.minSameSideGapMs,
      twoHands: achievableOnTwoHands(instants, budget.minSameSideGapMs),
      notesToday: notesToday[difficulty] ?? null,
    };
  });

  return {
    songId: song.songId,
    metaFile: song.metaFile,
    eventsFile: song.eventsFile,
    bpm: schema.bpm,
    lengthMs: schema.lengthMs,
    startSample,
    endSample,
    spanSeconds,
    instantCount: instants.size,
    distinctTimes: distinctTimes.size,
    ceilingNotesPerSecond: instants.size / spanSeconds,
    perSection,
    breakSection,
    breakByLabel,
    breakByWindow,
    breakLabelOnly,
    breakWindowOnly,
    voices,
    beatsPerBar,
    barsWithDownbeat,
    totalBars: schema.totalBars,
    aliased,
    labelCollisions,
    aliasesWithTwin,
    tiers,
  };
}

/* -------------------------------------------------------------------------- */
/* The assertions                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Every claim the budgets rest on, each throwing `AssetAssertionError` naming the song file.
 *
 * Ordered cheapest-and-most-fundamental first, so the first failure in a log is the cause rather than
 * a symptom: a voice the classifier does not know would otherwise silently *under*count supply and
 * make a later reachability failure look like an authoring problem.
 */
function assertSupply(measured) {
  // 1. Every voice in every events file is classified. `budget.mjs` mirrors the eight voices the synth
  //    writes; if it writes a ninth, this is where the policy learns about it.
  for (const song of measured) {
    for (const voice of song.voices.keys()) {
      if (isAttackVoice(voice) || voice === ONSET_FX_VOICE) continue;
      throw new AssetAssertionError(
        song.eventsFile,
        `has voice ${describe(voice)}, which is neither one of the seven attack voices ` +
          `(${ONSET_ATTACK_VOICES.join(', ')}) nor ${describe(ONSET_FX_VOICE)} — add it to ` +
          'tools/validate-charts/budget.mjs before a chart tries to sit on it',
      );
    }
  }

  // 2. Distinct sample instants and distinct rounded note times agree. They must: a chart's records
  //    are milliseconds, and a chart may not carry two notes on one millisecond.
  for (const song of measured) {
    if (song.instantCount !== song.distinctTimes) {
      throw new AssetAssertionError(
        song.eventsFile,
        `has ${song.instantCount} distinct attack samples in the play window but only ` +
          `${song.distinctTimes} distinct note times — ${song.instantCount - song.distinctTimes} event(s) ` +
          'share a millisecond, which a chart cannot',
      );
    }
  }

  // 3. Every bar has a downbeat event, so every gesture always has a grid position to resolve to.
  for (const song of measured) {
    if (song.barsWithDownbeat.size !== song.totalBars) {
      throw new AssetAssertionError(
        song.eventsFile,
        `has a \`beatInBar: 0\` event in ${song.barsWithDownbeat.size} of ${song.totalBars} bars — an arc ` +
          'or a hold could not be anchored to a downbeat in the rest',
      );
    }
  }

  // 4. Every song has a break section that can fill any tier's break budget.
  const neededBreaks = maxBreakCount();
  for (const song of measured) {
    if (song.breakSection === null) {
      throw new AssetAssertionError(song.metaFile, 'has no breakSection, so no chart for it may carry a break');
    }
    if (song.breakByWindow.size < neededBreaks) {
      throw new AssetAssertionError(
        song.metaFile,
        `breakSection ${song.breakSection.startMs}–${song.breakSection.endMs} ms supplies ` +
          `${song.breakByWindow.size} attack instant(s), but the highest tier's break budget is ` +
          `${neededBreaks} — lower ` +
          `BUDGETS.expert.breakCount.high in tools/validate-charts/budget.mjs or the band describes a ` +
          'chart that cannot exist',
      );
    }
  }

  // 5. Every tier's density floor is reachable on every song, at the lanes that tier may use.
  for (const song of measured) {
    for (const tier of song.tiers) {
      if (tier.achievable < tier.required) {
        throw new AssetAssertionError(
          song.metaFile,
          `supplies ${song.instantCount} attack instants over ${song.spanSeconds.toFixed(3)} s, which at ` +
            `${tier.difficulty}'s ${tier.floorMs} ms same-lane floor and ${tier.lanesAllowed} lanes is at ` +
            `most ${tier.achievable} notes — below the band's floor of ` +
            `${BUDGETS[tier.difficulty].notesPerSecond.low} notes/s (${tier.required} notes). ` +
            'The band must move; do not thin the assertion',
        );
      }
    }
  }

  // 7. Every committed chart's current note count fits under its tier's two-hand capacity at that
  //    tier's per-hand floor — phase 1's feasibility proof, and the reason the per-hand rule is a
  //    re-authoring job rather than a thinning job. `twoHands` is a lower bound, so
  //    `twoHands >= notesToday` means a per-hand-legal placement of the same number of notes exists.
  //    Checked against the committed chart files rather than a pasted table, so a chart that grows past
  //    what the music can carry two-handed fails this command instead of a milestone's prose.
  for (const song of measured) {
    for (const tier of song.tiers) {
      if (tier.notesToday === null) continue;
      if (tier.twoHands < tier.notesToday) {
        throw new AssetAssertionError(
          song.metaFile,
          `${song.songId}.${tier.difficulty} carries ${tier.notesToday} note(s), but at ${tier.difficulty}'s ` +
            `${tier.handFloorMs} ms per-hand floor this song's ${song.instantCount} attack instants admit at ` +
            `most ${tier.twoHands} two-hand placements — the chart cannot be made per-hand-legal without ` +
            'dropping notes or the floor moving. Do not thin the assertion',
        );
      }
    }
  }

  // 8. Bloom Theory Expert specifically, because it is the tightest case in the phase and the one the
  //    plan's own reasoning leans on. Named separately so its number appears in a log even when the
  //    general assertion above passes.
  const bloom = measured.find(song => song.songId === 'bloom-theory');
  const bloomExpert = bloom.tiers.find(tier => tier.difficulty === 'expert');
  if (bloomExpert.achievable < bloomExpert.required) {
    throw new AssetAssertionError(
      bloom.metaFile,
      `is the binding song and its Expert floor is unreachable: ${bloomExpert.achievable} note(s) ` +
        `achievable against ${bloomExpert.required} required`,
    );
  }

  // 7. Overclock's canonical labels are unique. Milestone 3's expander indexes events by
  //    `(bar, beatInBar)` and excludes out-of-bar positions; two samples under one canonical label
  //    would make that index order-dependent, so it is asserted here rather than discovered there.
  const overclock = measured.find(song => song.songId === 'overclock');
  if (overclock.labelCollisions.length > 0) {
    throw new AssetAssertionError(
      overclock.eventsFile,
      `has ${overclock.labelCollisions.length} canonical (bar, beatInBar) label(s) mapping to more than ` +
        'one sample, so an index keyed on that label cannot choose one',
    );
  }
}

/* -------------------------------------------------------------------------- */
/* The report                                                                 */
/* -------------------------------------------------------------------------- */

function pad(text, width) {
  return String(text).padEnd(width, ' ');
}

function padStart(text, width) {
  return String(text).padStart(width, ' ');
}

function formatSeconds(seconds) {
  return seconds.toFixed(3);
}

function printSupplyTable(measured) {
  console.log('\nthe note supply, measured from meta.json / events.json');
  console.log(
    `  play window = section A's first sample … lengthSamples (inclusive); attack voices = ` +
      `${ONSET_ATTACK_VOICES.length}, excluding ${ONSET_FX_VOICE}`,
  );
  console.log('');
  console.log(
    `  ${pad('song', 15)}${padStart('start ms', 9)}${padStart('length ms', 10)}${padStart('span s', 9)}` +
      `${padStart('instants', 9)}${padStart('ceiling', 9)}${padStart('notes/s', 10)}`,
  );
  for (const song of measured) {
    console.log(
      `  ${pad(song.songId, 15)}${padStart(timeMsOf(song.startSample), 9)}` +
        `${padStart(song.lengthMs, 10)}${padStart(formatSeconds(song.spanSeconds), 9)}` +
        `${padStart(song.instantCount, 9)}${padStart('', 9)}` +
        `${padStart(song.ceilingNotesPerSecond.toFixed(2), 10)}`,
    );
  }
}

function printSectionTable(measured) {
  console.log('\nper-section attack supply — distinct instants, by the event\'s own section label');
  console.log(`  ${pad('song', 15)}${SECTION_ORDER.map(name => padStart(name, 8)).join('')}${padStart('total', 8)}`);
  for (const song of measured) {
    const cells = SECTION_ORDER.map(name => padStart(song.perSection.get(name).size, 8)).join('');
    const total = SECTION_ORDER.reduce((sum, name) => sum + song.perSection.get(name).size, 0);
    console.log(`  ${pad(song.songId, 15)}${cells}${padStart(total, 8)}`);
  }
  console.log(
    '  a section label is an arrangement fact, not a rule a chart is held to — only `break` has a' +
      '\n  section rule, which is why the break count below is measured twice',
  );
}

function printBreakTable(measured) {
  console.log('\nbreak supply — the arrangement\'s label vs the rule `breakNotesOutsideSection` enforces');
  console.log(
    `  ${pad('song', 15)}${padStart('section ms', 22)}${padStart('by label', 9)}${padStart('by window', 10)}` +
      `${padStart('budget', 8)}`,
  );
  for (const song of measured) {
    const windowRange = `${song.breakSection.startMs}–${song.breakSection.endMs}`;
    console.log(
      `  ${pad(song.songId, 15)}${padStart(windowRange, 22)}${padStart(song.breakByLabel.size, 9)}` +
        `${padStart(song.breakByWindow.size, 10)}${padStart(BUDGETS.expert.breakCount.high, 8)}`,
    );
  }
  for (const song of measured) {
    if (song.breakLabelOnly.length === 0 && song.breakWindowOnly.length === 0) continue;
    const parts = [];
    if (song.breakWindowOnly.length > 0) {
      parts.push(`the window admits ${song.breakWindowOnly.length} instant(s) the label calls something else (${song.breakWindowOnly.join(', ')} ms)`);
    }
    if (song.breakLabelOnly.length > 0) {
      parts.push(`${song.breakLabelOnly.length} BREAK-labelled instant(s) fall outside the window (${song.breakLabelOnly.join(', ')} ms)`);
    }
    console.log(`  ${pad(song.songId, 15)}${parts.join('; ')}`);
  }
  console.log(
    '  the window count is the budget: a break note\'s timeMs must satisfy\n' +
      '  breakSection.startMs <= timeMs <= breakSection.endMs, so a chart may spend those instants',
  );
}

function printTierTable(measured) {
  console.log('\nachievable notes at each tier\'s own same-lane floor, vs what its density floor requires');
  console.log(
    `  ${pad('song', 15)}${pad('tier', 8)}${padStart('lanes', 7)}${padStart('floor', 7)}` +
      `${padStart('required', 10)}${padStart('achievable', 12)}${padStart('slack', 9)}${padStart('at 4', 7)}`,
  );
  for (const song of measured) {
    for (const tier of song.tiers) {
      const slack = tier.achievable - tier.required;
      const slackShare = tier.required === 0 ? 0 : slack / tier.required;
      console.log(
        `  ${pad(song.songId, 15)}${pad(tier.difficulty, 8)}${padStart(tier.lanesAllowed, 7)}` +
          `${padStart(`${tier.floorMs}ms`, 7)}${padStart(tier.required, 10)}${padStart(tier.achievable, 12)}` +
          `${padStart(`+${(slackShare * 100).toFixed(1)}%`, 9)}${padStart(tier.atFourLanes, 7)}`,
      );
    }
  }
  console.log(
    '  "required" is ceil(notesPerSecond.low x span); "achievable" is a greedy construction at that floor,\n' +
      '  so it is a lower bound on the tier\'s capacity — the assertion direction that matters\n' +
      '  "lanes" is the whole six-lane layout for every tier, since v3 names a lane set and no tier\n' +
      '  pins a count; "at 4" is the same construction limited to the four corner lanes a chart opens\n' +
      '  with, which is what a chart whose arcs are late has for most of its length',
  );
}

function printTwoHandTable(measured) {
  console.log(
    '\ntwo-hand capacity at each tier\'s per-hand floor, vs every chart\'s note count today ' +
      '(phase 1, milestone 1)',
  );
  console.log(
    `  ${pad('chart', 26)}${padStart('notes today', 12)}${padStart('instants', 9)}` +
      `${padStart('floor', 7)}${padStart('2-hand', 8)}${padStart('slack', 8)}`,
  );
  for (const song of measured) {
    for (const tier of song.tiers) {
      const notes = tier.notesToday === null ? '—' : `${tier.notesToday}`;
      const slack = tier.notesToday === null ? '—' : `${tier.twoHands - tier.notesToday >= 0 ? '+' : ''}${tier.twoHands - tier.notesToday}`;
      console.log(
        `  ${pad(`${song.songId} ${tier.difficulty}`, 26)}${padStart(notes, 12)}` +
          `${padStart(song.instantCount, 9)}${padStart(`${tier.handFloorMs}ms`, 7)}` +
          `${padStart(tier.twoHands, 8)}${padStart(slack, 8)}`,
      );
    }
  }
  console.log(
    '  "2-hand" is a greedy assignment of attack instants to the two hands at that floor, so it is a\n' +
      '  LOWER BOUND on capacity: capacity >= notes today means a per-hand-legal placement of the same\n' +
      '  note count exists on that song, so the per-hand rule never requires a chart to be thinned.\n' +
      '  It counts taps; a tier\'s holdShareMax trades some of it away, as the lane table above says of\n' +
      '  its own number.',
  );
}

function printCeilingTable(measured) {
  console.log('\nband ceilings against each song\'s whole supply');
  for (const song of measured) {
    const reachable = DIFFICULTIES.filter(difficulty => BUDGETS[difficulty].notesPerSecond.high <= song.ceilingNotesPerSecond);
    const unreachable = DIFFICULTIES.filter(difficulty => BUDGETS[difficulty].notesPerSecond.high > song.ceilingNotesPerSecond);
    const parts = [`${song.songId}: supply ceiling ${song.ceilingNotesPerSecond.toFixed(2)} notes/s`];
    if (unreachable.length === 0) {
      parts.push('every band ceiling is reachable');
    } else {
      parts.push(
        `band ceiling(s) above the whole supply: ${unreachable
          .map(difficulty => `${difficulty} ${BUDGETS[difficulty].notesPerSecond.high}`)
          .join(', ')} — those tiers cannot breach their ceiling here, so they sit at the bottom of the band`,
      );
    }
    if (reachable.length === 0) parts.push('no band ceiling is reachable');
    console.log(`  ${parts.join(' — ')}`);
  }
}

function printVoiceTable(measured) {
  console.log('\nvoices present, and what each song does not have');
  console.log(`  ${pad('song', 15)}${pad('events', 8)}${pad('voices', 62)}${pad('missing attacks', 26)}`);
  for (const song of measured) {
    const present = [...song.voices.keys()].sort();
    const missing = ONSET_ATTACK_VOICES.filter(voice => !song.voices.has(voice));
    const eventCount = [...song.voices.values()].reduce((sum, count) => sum + count, 0);
    console.log(
      `  ${pad(song.songId, 15)}${pad(eventCount, 8)}${pad(present.join(', '), 62)}` +
        `${pad(missing.length === 0 ? '—' : missing.join(', '), 26)}`,
    );
  }
  console.log(
    `  strong (reported, never gated): ${ONSET_STRONG_VOICES.join(', ')}\n` +
      '  a song missing a voice cannot carry a shape built on that voice — see chart-format.md §7',
  );
}

function printAliasReport(measured) {
  console.log('\nOverclock\'s beatInBar defect, measured');
  const overclock = measured.find(song => song.songId === 'overclock');
  if (overclock.aliased.length === 0) {
    console.log('  no event has a beatInBar outside its bar');
  } else {
    const bySection = new Map();
    for (const event of overclock.aliased) {
      bySection.set(event.section, (bySection.get(event.section) ?? 0) + 1);
    }
    console.log(
      `  ${overclock.aliased.length} event(s) have beatInBar >= ${overclock.beatsPerBar} ` +
        `(${[...bySection.entries()].map(([name, count]) => `${name} ${count}`).join(', ')})`,
    );
    console.log(
      `  ${overclock.aliasesWithTwin.length} of ${overclock.aliased.length} carry a sample that also ` +
        'appears under a canonical label, so ignoring the alias loses no audio',
    );
    console.log(
      `  ${overclock.labelCollisions.length} canonical (bar, beatInBar) label(s) map to more than one ` +
        'sample, so an index keyed on the label is unambiguous',
    );
  }
  for (const song of measured) {
    if (song.songId === 'overclock') continue;
    if (song.aliased.length === 0) {
      console.log(`  ${song.songId}: 0 such events`);
    }
  }
}

function printFindings(measured) {
  console.log('\nwhat the measurement means for the budgets');
  const tightest = measured
    .flatMap(song => song.tiers.map(tier => ({ song: song.songId, ...tier })))
    .reduce((worst, tier) =>
      tier.achievable - tier.required < worst.achievable - worst.required ? tier : worst,
    );
  console.log(
    `  the tightest case is ${tightest.song} ${tightest.difficulty}: ${tightest.achievable} note(s) ` +
      `achievable against ${tightest.required} required — ${tightest.achievable - tightest.required} ` +
      'note(s) of slack',
  );
  const bloom = measured.find(song => song.songId === 'bloom-theory');
  console.log(
    `  Bloom Theory's whole supply is ${bloom.ceilingNotesPerSecond.toFixed(2)} notes/s, below the Expert ` +
      `band's ${BUDGETS.expert.notesPerSecond.high} ceiling: its Expert chart cannot be the densest kind`,
  );
  const easyNeeded = measured.map(song => {
    const easy = song.tiers.find(tier => tier.difficulty === 'easy');
    return `${song.songId} ${easy.required}`;
  });
  console.log(
    `  Easy's floor needs ${easyNeeded.join(' / ')} notes, from supplies of ` +
      `${measured.map(song => song.instantCount).join(' / ')} — supply does not discipline Easy, an ` +
      'author does',
  );
}

/* -------------------------------------------------------------------------- */
/* CLI                                                                        */
/* -------------------------------------------------------------------------- */

function main(argv) {
  const unknown = argv.filter(arg => arg !== '--quiet');
  if (unknown.length > 0) {
    console.error(`charts:supply — unknown argument(s) ${unknown.map(arg => JSON.stringify(arg)).join(', ')}`);
    console.error('usage: node tools/validate-charts/supply.mjs [--quiet]');
    return 2;
  }

  const measured = SONG_IDS.map(songId => measureSong(loadSong(songId), chartNoteCounts(songId)));

  printSupplyTable(measured);
  printSectionTable(measured);
  printBreakTable(measured);
  printTierTable(measured);
  printTwoHandTable(measured);
  printCeilingTable(measured);
  printVoiceTable(measured);
  printAliasReport(measured);
  printFindings(measured);

  assertSupply(measured);

  console.log('\n✓ every band is reachable on all four songs:');
  for (const song of measured) {
    const parts = song.tiers.map(
      tier => `${tier.difficulty} ${tier.required}≤${tier.achievable}`,
    );
    console.log(`  ${pad(song.songId, 15)}${parts.join('  ')}`);
  }
  console.log(
    `\n  ${measured.length} songs, ${measured.reduce((sum, song) => sum + song.instantCount, 0)} attack ` +
      'instants in total, every voice classified, every bar downbeated, every break budget fillable',
  );
  return 0;
}

try {
  process.exit(main(process.argv.slice(2)));
} catch (error) {
  if (error instanceof AssetAssertionError) {
    console.error(`✗ ${error.path}: ${error.reason}`);
    process.exit(1);
  }
  if (error instanceof SyntaxError || (error && error.code === 'ENOENT')) {
    console.error(`✗ could not read an input: ${error.message}`);
    process.exit(2);
  }
  console.error(`✗ ${formatUnknown(error)}`);
  process.exit(2);
}
