#!/usr/bin/env node
// The only entry point for generating the game's assets.
//
//   node tools/build-assets.mjs             build every step, write the manifest
//   node tools/build-assets.mjs --check     re-render into a temp dir and byte-compare
//   node tools/build-assets.mjs --clean     delete only this pipeline's declared outputs
//   node tools/build-assets.mjs --only <id> build one step (repeatable, or comma-separated)
//   node tools/build-assets.mjs --jobs <n>  accepted, forced to 1 — see below
//
// (or from `lyra/`: `npm run assets:build`, `assets:check`, `assets:clean`)
//
// The ordered step list is the whole pipeline. Milestone 1 declares the nine SFX; later
// milestones append their steps here, and every one of them inherits the same contract:
//
//   Deterministic  — the same inputs produce the same bytes. `--check` re-renders each
//                    step elsewhere and compares hashes, so a step that has quietly
//                    become thread- or clock-dependent fails here.
//   Hermetic       — reads only files under the repo, spawns only ffmpeg/ffprobe, never
//                    touches the network and never reads a clock.
//   Scratch-clean  — `--clean` deletes only the outputs declared below, and refuses any
//                    path that would reach outside `lyra/assets/` or into
//                    `lyra/assets/audio/spike/`, which is the phase-1 device record.
//   Idempotent     — a second run changes nothing, including the manifest.
//   Self-asserting — every step checks its own encoded file before the manifest is
//                    written, so a bad render fails the build instead of landing in the
//                    repository.
//
// Why `--jobs` is accepted and ignored: parallel steps would race on nothing (each
// writes its own file) but would interleave ffmpeg processes whose thread counts the
// encoder may reflect in its output. Determinism is the phase's central claim and
// sequential is fast enough — nine SFX take about a second. If a later milestone's
// songs make this slow, the answer is a measured experiment, not a flag that quietly
// changes the bytes.

import { existsSync, mkdirSync, renameSync, rmSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AssetAssertionError, describe, formatUnknown, assert, assertEqual, assertRange } from './lib/assert.mjs';
import { encodeAac, probeJson, decodeToF32, requireTools, SAMPLE_RATE } from './lib/ffmpeg.mjs';
import { requireTools as requireRasterTools } from './lib/exec.mjs';
import {
  buildManifest,
  readManifest,
  writeManifest,
  serialiseManifest,
  sha256File,
  manifestTotalBytes,
  MAX_TOTAL_BYTES,
} from './lib/manifest.mjs';
import { writeWav } from './lib/wav.mjs';
import {
  sfxSteps,
  TAP_IDS,
  TAP_NOTE_TYPES,
  NOTE_TYPES_WITH_VOICES,
  MIN_TAP_CENTROID_SEPARATION,
  spectralCentroid,
  dbfs,
  PEAK_DBFS,
} from './synth/sfx.mjs';
import { songStep } from './synth/song-render.mjs';
import { neonSkyline } from './synth/songs/neon-skyline.mjs';
import { bloomTheory } from './synth/songs/bloom-theory.mjs';
import { overclock } from './synth/songs/overclock.mjs';
import { pixelHeart } from './synth/songs/pixel-heart.mjs';
import { menuBgm } from './synth/menu-bgm.mjs';
import { jacketSteps } from './artgen/jackets.mjs';
import { backgroundSteps } from './artgen/backgrounds.mjs';
import { washSteps } from './artgen/washes.mjs';
import { atlasStep } from './artgen/atlas.mjs';
import { iconSteps } from './artgen/icons.mjs';
import { reviewSteps } from './review/steps.mjs';
import {
  buildRows,
  assertReviewCoverage,
} from './review/rows.mjs';
import {
  REVIEW_JSON_PATH,
  REVIEW_MD_PATH,
  applyVerdicts,
  assertCommittedCoverage,
  assertCommittedVerdictsBlank,
  assertDocumentsFresh,
  assertEvidencePresent,
  readCommitted,
  readVerdictsFromJson,
  readVerdictsFromMarkdown,
  renderJson,
  renderMarkdown,
} from './review/documents.mjs';
import {
  ALLOWED_BUILTINS,
  NAMESPACE_CONTROL,
  OFFLINE_CLAIM,
  assertOfflineScan,
  nodeModulesAbsent,
  scanTree,
} from './lib/offline.mjs';
import {
  assertDecodedSeam,
  assertGenreDistinctness,
  assertOnsetAlignment,
  measureSong,
  recordOnsetAlignment,
  MIN_FINGERPRINT_DISTANCE,
} from './synth/song-checks.mjs';

// Resolved from this file, never from `process.cwd()`, so `node tools/build-assets.mjs`
// from the repo root and `npm run assets:build` from `lyra/` are the same command.
const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TOOLS_DIR, '..');
const ASSETS_DIR = path.join(REPO_ROOT, 'lyra/assets');
const MANIFEST_FILE = path.join(ASSETS_DIR, 'manifest.json');
const TMP_DIR = path.join(ASSETS_DIR, '.tmp');

// The phase-1 spike tone is referenced by `src/spike/AudioProbe.tsx` and by
// `docs/device-testing.md`. `--clean` must never eat it, so its hash is a constant: if it
// is missing or altered at clean time, the pipeline says so instead of quietly
// "succeeding". (Risk 7 in the phase plan.)
const SPIKE_TONE_FILE = path.join(ASSETS_DIR, 'audio/spike/spike-tone.m4a');
const SPIKE_TONE_SHA256 = 'd706760b819188ba7f7dff55cb56d1c43a422d044a718212cf4376a40b59c490';

// A decoded AAC's peak is not the render's peak: the codec's own ringing overshoots a
// little (measured +0.1 dB here). The pre-encode peak is asserted exactly; the decoded
// one gets a band wide enough for a different ffmpeg build's ringing and narrow enough
// to catch a silent or clipped render.
const DECODED_PEAK_BAND_DBFS = [-6, -1.5];
const DECODED_RMS_FLOOR_DBFS = -40;
const PRE_ENCODE_PEAK_TOLERANCE_DB = 0.01;

const STEPS = [
  ...sfxSteps(),
  // Milestone 2: the songs. Each delivers audio, `events.json` and `meta.json` — three
  // outputs from one step, which is why the step contract below is a list rather than a
  // single path.
  songStep({ definition: neonSkyline }),
  // Milestone 3: the other three songs, then the menu loop. The loop declares its own
  // kind (it is not a song), its own directory and a structure contract without a BREAK.
  songStep({ definition: bloomTheory }),
  songStep({ definition: overclock }),
  songStep({ definition: pixelHeart }),
  songStep({
    definition: menuBgm,
    kind: 'bgm',
    audioDir: 'audio/menu',
    maxBytes: 768 * 1024,
    requireBreak: false,
    minSections: 1,
  }),
  // Milestone 4: the raster half. Eight self-delivering steps in the same shape as a song —
  // four jackets (1600×1600, one per song) and four gameplay backgrounds (2400×1000). They
  // are not filtered into `SONG_CHECK_STEPS` below, which selects on `kind`.
  ...jacketSteps(),
  ...backgroundSteps(),
  // Milestone 5: the rest of the raster set. Three menu washes (1600×1000), the note-skin
  // atlas — the one step that delivers two files, a PNG and the frame map phase 3 draws from —
  // and the icons, stamps, badges and UI textures. Their kinds are new (`wash`, `atlas`,
  // `icon`, `stamp`, `texture`); nothing selects on those, and the build's print branch keys on
  // the summary's shape rather than its kind, so adding them needed no orchestrator change.
  ...washSteps(),
  atlasStep(),
  ...iconSteps(),
  // Milestone 7: the review packet. Fourteen steps — five waveforms, five spectrograms and four
  // contact sheets — in the identical self-delivering shape, so `--check` re-renders them into a
  // scratch tree and byte-compares them like everything else, and `--clean` deletes exactly them.
  //
  // Their `kind` starts with `review-` and that prefix is load-bearing: the packet's coverage rule
  // is "every manifest output whose kind does not start with review-", because a spectrogram is
  // the evidence for judging a song rather than a thing to be judged. See `tools/review/rows.mjs`.
  ...reviewSteps(),
];

// The songs the cross-asset checks (onset alignment and genre distinctness) run over.
// Kept as a list of steps rather than ids so a step that is not one of these cannot be
// dragged into the fingerprint by a matching directory.
const SONG_CHECK_STEPS = STEPS.filter(step => step.kind === 'song' || step.kind === 'bgm');

// Every file a step delivers, whether it is a one-output SFX or a three-output song.
function declaredPaths(step) {
  return step.declaredPaths ?? [step.outputPath];
}

const USAGE = `Usage: node tools/build-assets.mjs [options]

Options:
  --clean            delete only this pipeline's declared outputs, then exit
  --check            re-render every step into a temp directory and byte-compare
                     against the committed manifest and the files on disk
  --review           after building, write lyra/assets/review/{review.json,review.md}
                     from the delivered bytes, carrying any hand-written verdicts forward
  --review-check     verify the committed packet: coverage, freshness, evidence present.
                     Re-renders nothing and writes nothing; exits non-zero on a finding
  --require-blank-verdicts
                     with --review-check: fail if any verdict cell is filled. This is the
                     milestone's gate ("no verdict silently pre-filled") and stops being
                     the right check the moment a person starts judging
  --offline          run the static offline guard before anything else: scan every
                     tools/**/*.mjs for a non-relative import or a network identifier,
                     and require lyra/node_modules/ to be absent. Combinable with
                     --check, --review and --review-check
  --only <id>        build just this step; repeatable, or comma-separated
  --jobs <n>         accepted and forced to 1 (sequential by design: determinism
                     before speed)
  --help             print this text

Step ids:
${STEPS.map(step => `  ${step.id.padEnd(34)} ${declaredPaths(step).join(', ')}`).join('\n')}
`;

function usageError(message) {
  console.error(`build-assets: ${message}\n`);
  console.error(USAGE);
  process.exit(2);
}

function parseArgs(argv) {
  const options = {
    mode: 'build',
    only: [],
    jobs: null,
    help: false,
    offline: false,
    review: false,
    reviewCheck: false,
    requireBlankVerdicts: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }
    if (arg === '--clean') {
      if (options.mode !== 'build') usageError('--clean cannot be combined with another mode');
      options.mode = 'clean';
      continue;
    }
    if (arg === '--check') {
      if (options.mode !== 'build') usageError('--check cannot be combined with another mode');
      options.mode = 'check';
      continue;
    }
    // `--review` is a *post-build* step rather than a mode of its own: it measures the bytes the
    // build just delivered, so it has to run after one. `--review-check` is the opposite — it
    // re-renders nothing and writes nothing, so it is its own mode and is cheap.
    if (arg === '--review') {
      options.review = true;
      continue;
    }
    if (arg === '--review-check') {
      if (options.mode !== 'build') usageError(`--review-check cannot be combined with ${options.mode}`);
      options.mode = 'review-check';
      continue;
    }
    if (arg === '--require-blank-verdicts') {
      options.requireBlankVerdicts = true;
      continue;
    }
    if (arg === '--offline') {
      options.offline = true;
      continue;
    }
    if (arg === '--only') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) usageError('--only needs a step id');
      options.only.push(...value.split(',').map(part => part.trim()).filter(Boolean));
      i += 1;
      continue;
    }
    if (arg.startsWith('--only=')) {
      options.only.push(...arg.slice('--only='.length).split(',').map(part => part.trim()).filter(Boolean));
      continue;
    }
    if (arg === '--jobs' || arg.startsWith('--jobs=')) {
      const raw = arg === '--jobs' ? argv[i + 1] : arg.slice('--jobs='.length);
      if (raw === undefined || raw.startsWith('--')) usageError('--jobs needs a number');
      const jobs = Number(raw);
      if (!Number.isInteger(jobs) || jobs < 1) usageError(`--jobs must be a positive integer, got ${describe(raw)}`);
      options.jobs = jobs;
      if (arg === '--jobs') i += 1;
      continue;
    }
    // `--offline` is milestone 7's and deliberately does not exist yet: a flag that is
    // accepted but does nothing is worse than a flag that is absent.
    usageError(`unknown option ${describe(arg)}`);
  }

  return options;
}

function selectSteps(only) {
  if (only.length === 0) return STEPS;
  const selected = [];
  for (const id of only) {
    const step = STEPS.find(candidate => candidate.id === id);
    if (!step) {
      usageError(`no step with id ${describe(id)}; known ids: ${STEPS.map(s => s.id).join(', ')}`);
    }
    if (!selected.includes(step)) selected.push(step);
  }
  return selected;
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

function bytes(count) {
  return `${count.toLocaleString('en-US')} B`;
}

function relativeToRepo(file) {
  return path.relative(REPO_ROOT, file).split(path.sep).join('/');
}

function formatDbfs(amplitude) {
  const value = dbfs(amplitude);
  return Number.isFinite(value) ? `${value.toFixed(2)} dBFS` : '-inf dBFS';
}

// ---------------------------------------------------------------------------
// Per-step rendering and assertion
// ---------------------------------------------------------------------------

function tempPaths(step, root) {
  const stem = step.id.replace(/\//g, '-');
  return {
    wav: path.join(root, `${stem}.wav`),
    m4a: path.join(root, `${stem}.m4a`),
  };
}

// Renders a step and delivers its output(s).
//
// Two step shapes share this function. A milestone-1 **SFX** step renders mono or
// stereo Float32 channels through `step.render()` and returns one encoded file. A
// **song** step owns its whole pipeline — render, normalise, encode, verify, write JSON
// — and returns the list of files it delivered. Which shape a step is, is declared by
// the step itself (`step.render({tempDir, outDir})` returning `{ outputs }` means the
// step is self-delivering), so the orchestrator holds no per-kind knowledge and adding
// a third shape later cannot mean editing this branch twice.
const SFX_CONTRACT = {
  peakPolicy: 'exact',
  peakDbfs: PEAK_DBFS,
  maxBytes: 512 * 1024,
  durationToleranceSamples: 0,
  measureCentroid: true,
};

function stepContract(step) {
  return { ...SFX_CONTRACT, ...(step.audio ?? {}) };
}

function renderStep(step, { tempDir, outDir }) {
  // A self-delivering step (a song) writes its own declared outputs into `outDir`.
  if (step.declaredPaths) {
    const result = step.render({ tempDir, outDir });
    if (!Array.isArray(result.outputs) || result.outputs.length === 0) {
      throw new AssetAssertionError(step.outputPath, 'step declares paths but its render returned no outputs');
    }
    const declared = [...step.declaredPaths].sort().join(',');
    const produced = result.outputs.map(output => output.path).sort().join(',');
    if (declared !== produced) {
      throw new AssetAssertionError(
        step.outputPath,
        `render delivered [${produced}] but the step declares [${declared}]`,
      );
    }
    for (const output of result.outputs) {
      const file = path.join(outDir, output.path);
      if (!existsSync(file)) {
        throw new AssetAssertionError(output.path, 'declared output was not written');
      }
      if (sha256File(file) !== output.sha256) {
        throw new AssetAssertionError(output.path, 'the file on disk does not match the hash the step reported');
      }
    }
    return result;
  }

  const contract = stepContract(step);
  const outFile = path.join(outDir, step.outputPath);
  const rendered = step.render();

  if (!Array.isArray(rendered.channels) || rendered.channels.length !== step.channels) {
    throw new AssetAssertionError(
      step.outputPath,
      `render produced ${Array.isArray(rendered.channels) ? rendered.channels.length : 'no'} channel(s), step declares ${step.channels}`,
    );
  }
  for (const channel of rendered.channels) {
    if (channel.length !== step.lengthSamples) {
      throw new AssetAssertionError(
        step.outputPath,
        `render produced ${channel.length} frames, step declares ${step.lengthSamples}`,
      );
    }
  }

  // The render's own peak, before encoding. Asserted exactly at −3 dBFS because that is
  // a decision this pipeline makes and can guarantee; the codec's overshoot is not.
  // `peakPolicy: 'normalised'` would skip the fixed target — no milestone-1 step asks
  // for that, and the default keeps their bytes where they are.
  let prePeak = 0;
  for (const channel of rendered.channels) {
    for (const sample of channel) {
      const magnitude = Math.abs(sample);
      if (magnitude > prePeak) prePeak = magnitude;
    }
  }
  const prePeakDb = dbfs(prePeak);
  if (contract.peakPolicy === 'exact' && !(Math.abs(prePeakDb - contract.peakDbfs) <= PRE_ENCODE_PEAK_TOLERANCE_DB)) {
    throw new AssetAssertionError(
      step.outputPath,
      `rendered peak is ${prePeakDb.toFixed(3)} dBFS, expected ${contract.peakDbfs} dBFS ±${PRE_ENCODE_PEAK_TOLERANCE_DB}`,
    );
  }

  const { wav, m4a } = tempPaths(step, tempDir);
  mkdirSync(tempDir, { recursive: true });
  writeWav(wav, { channels: rendered.channels, sampleRate: SAMPLE_RATE });

  try {
    encodeAac({ input: wav, output: m4a, bitrate: step.bitrate, channels: step.channels, cwd: REPO_ROOT });
  } finally {
    rmSync(wav, { force: true });
  }

  const measured = assertEncoded(step, m4a, prePeakDb, contract);

  // Delivery is a rename from the temp directory: measured, ffmpeg's output bytes do not
  // depend on the file's name or directory, so staging cannot change what ships.
  mkdirSync(path.dirname(outFile), { recursive: true });
  renameSync(m4a, outFile);

  const sha256 = sha256File(outFile);
  const outputBytes = statSync(outFile).size;

  return {
    outputs: [
      {
        path: step.outputPath,
        bytes: outputBytes,
        sha256,
        kind: step.kind,
        meta: {
          ...rendered.meta,
          lengthSamples: step.lengthSamples,
          lengthMs: step.lengthMs,
          sampleRate: SAMPLE_RATE,
          channels: step.channels,
          bitrate: step.bitrate,
          peakDbfs: contract.peakDbfs,
          encodedPeakDbfs: measured.encodedPeakDbfs,
          encodedRmsDbfs: measured.encodedRmsDbfs,
          containerDurationMs: measured.containerDurationMs,
          encodedBytes: outputBytes,
          centroidHz: measured.centroidHz,
        },
      },
    ],
    measured,
    summary: {
      lengthSamples: step.lengthSamples,
      channels: step.channels,
      encodedPeakDbfs: measured.encodedPeakDbfs,
      centroidHz: measured.centroidHz,
      containerFrameDelta: 0,
    },
  };
}

// Asserts the *encoded* file: codec, rate, channels, container duration in frames, the
// decoded peak band, and that there is signal at all. Done on the file ffmpeg wrote, not
// on the buffer the renderer produced, because the file is what ships.
//
// `contract` carries the per-step differences (see `stepContract`). The defaults are
// milestone 1's values exactly, so the nine SFX steps keep the assertions they shipped
// with: an exact frame count, a 512 KB cap and a measured spectral centroid.
function assertEncoded(step, file, prePeakDb, contract) {
  const assetPath = step.outputPath;
  const probe = probeJson(file, { cwd: REPO_ROOT });
  const { stream, format } = probe;

  assertEqual(stream.codec_name, 'aac', assetPath, 'codec');
  assertEqual(stream.sample_rate, SAMPLE_RATE, assetPath, 'sample rate');
  assertEqual(stream.channels, step.channels, assetPath, 'channel count');

  // The load-bearing one: the container's frame count must equal the declared sample
  // count exactly. This is what lets charts and audio agree by construction instead of
  // by measurement. Measured exact for all nine SFX on ffmpeg 6.1.1; a step whose
  // encoder pads differently fails here rather than drifting silently.
  //
  // `durationToleranceSamples` is 0 for every SFX step and 44 (1 ms) for a song, where
  // measured encoder behaviour makes an exact match impossible — see the header of
  // `tools/synth/song-render.mjs`.
  const delta = stream.duration_ts - step.lengthSamples;
  assert(
    Math.abs(delta) <= contract.durationToleranceSamples,
    assetPath,
    `container duration_ts is ${stream.duration_ts}, ${delta} frames from the declared ${step.lengthSamples} ` +
      `(tolerance ±${contract.durationToleranceSamples})`,
  );

  // The container's reported duration is a derived float and rounds down by up to a
  // millisecond (0.063991 for 2822/44100 = 0.0639909…), so it is checked in a band.
  const containerDurationMs = stream.duration * 1000;
  assertRange(
    containerDurationMs,
    step.durationBandMs[0],
    step.durationBandMs[1],
    assetPath,
    'container duration',
    'ms',
  );

  assert(format.size > 0, assetPath, 'delivered file is empty');
  assert(
    format.size < contract.maxBytes,
    assetPath,
    `delivered file is ${format.size} bytes, above the step's ${contract.maxBytes}-byte cap`,
  );

  const decoded = decodeToF32(file, { channels: step.channels });
  let peak = 0;
  let sumSquares = 0;
  let count = 0;
  for (const channel of decoded.channels) {
    for (const sample of channel) {
      const magnitude = Math.abs(sample);
      if (magnitude > peak) peak = magnitude;
      sumSquares += sample * sample;
      count += 1;
    }
  }
  const encodedPeakDbfs = Number(dbfs(peak).toFixed(3));
  const encodedRmsDbfs = Number((10 * Math.log10(sumSquares / count)).toFixed(3));

  assertRange(encodedPeakDbfs, DECODED_PEAK_BAND_DBFS[0], DECODED_PEAK_BAND_DBFS[1], assetPath, 'decoded peak', ' dBFS');
  assert(
    encodedRmsDbfs > DECODED_RMS_FLOOR_DBFS,
    assetPath,
    `decoded signal is silent (RMS ${encodedRmsDbfs} dBFS, floor ${DECODED_RMS_FLOOR_DBFS} dBFS)`,
  );

  // An exact-peak render that decodes far below its band means the encoder was fed
  // something other than what the renderer produced — worth naming rather than leaving
  // as an unexplained "too quiet".
  assert(
    Math.abs(encodedPeakDbfs - prePeakDb) < 6,
    assetPath,
    `decoded peak ${encodedPeakDbfs} dBFS is implausible against the rendered ${prePeakDb.toFixed(2)} dBFS`,
  );

  return {
    encodedPeakDbfs,
    encodedRmsDbfs,
    containerDurationMs: Number(containerDurationMs.toFixed(3)),
    containerFrameDelta: delta,
    // The centroid is measured on the decoded file: it is the timbre the player hears,
    // not the one the renderer intended. A song skips it — see `stepContract`.
    centroidHz: contract.measureCentroid ? Number(spectralCentroid(decoded.channels).toFixed(1)) : null,
    decodedFrames: decoded.frames,
  };
}

// §"SFX | tap ×3 mutually distinct by spectral centroid". Measured on the encoded files
// so a codec that blurs two variations together is caught, and reported with the numbers
// so a failure says which pair converged and by how much.
//
// "×3" is now ×5: one voice per note type, so the same assertion covers the five-voice set
// and a new pair (a voice added beside an existing pitch) is checked automatically.
const TAP_CENTROID_FLOOR_HZ = 1; // guards the ratio below against a degenerate zero

function assertTapSeparation(measuredById) {
  const present = TAP_IDS.filter(id => measuredById.has(id));
  if (present.length < 2) return [];

  const lines = [];
  for (let i = 0; i < present.length; i += 1) {
    for (let j = i + 1; j < present.length; j += 1) {
      const a = measuredById.get(present[i]).centroidHz;
      const b = measuredById.get(present[j]).centroidHz;
      const lower = Math.min(a, b);
      const higher = Math.max(a, b);
      const separation = lower > TAP_CENTROID_FLOOR_HZ ? (higher - lower) / lower : Infinity;
      if (!(separation >= MIN_TAP_CENTROID_SEPARATION)) {
        throw new AssetAssertionError(
          `${present[i]} vs ${present[j]}`,
          `spectral centroids are ${a.toFixed(0)} Hz and ${b.toFixed(0)} Hz — ` +
            `${(separation * 100).toFixed(1)}% apart, expected at least ` +
            `${(MIN_TAP_CENTROID_SEPARATION * 100).toFixed(0)}%; change the timbres, not the threshold`,
        );
      }
      lines.push(
        `  ${present[i]} ${a.toFixed(0)} Hz vs ${present[j]} ${b.toFixed(0)} Hz — ${(separation * 100).toFixed(1)}% apart`,
      );
    }
  }
  return lines;
}

// §"One voice per note type". The generator's half of the mirror `types.ts`'s header warns
// about: `lyra/src/audio/noteVoice.ts` holds the same table on the app side, and the two
// cannot import each other. The app-side test reads `meta.noteType` back out of the manifest;
// this is the check that the manifest *can* be read that way — one type per voice, no type
// twice, no voice without a type — so a chart's audio cannot end up as two files claiming the
// same gesture.
//
// Prints the mapping on every build and every `--check`, because the mapping is the change:
// a log that said only "five files byte-identical" would hide which voice belongs to what.
function assertVoiceCoverage() {
  const seenTypes = new Set();
  const lines = [];
  for (const entry of TAP_NOTE_TYPES) {
    if (!TAP_IDS.includes(entry.id)) {
      throw new AssetAssertionError(entry.id, 'declares a note type but is not one of the delivered tap steps');
    }
    if (seenTypes.has(entry.noteType)) {
      throw new AssetAssertionError(
        entry.id,
        `is the second voice for the "${entry.noteType}" note type; each type gets its own voice, ` +
          `or two different gestures sound identical`,
      );
    }
    seenTypes.add(entry.noteType);
    lines.push(`  ${String(entry.noteType).padEnd(11)} ${entry.id}`);
  }
  if (seenTypes.size !== NOTE_TYPES_WITH_VOICES.length) {
    throw new AssetAssertionError(
      'sfx/tap-*',
      `${seenTypes.size} distinct note type(s) across ${NOTE_TYPES_WITH_VOICES.length} voice(s)`,
    );
  }
  if (TAP_NOTE_TYPES.length !== TAP_IDS.length) {
    throw new AssetAssertionError(
      'sfx/tap-*',
      `${TAP_IDS.length} tap step(s) but ${TAP_NOTE_TYPES.length} declared note type(s) — ` +
        `a voice with no note type would be a file nothing plays`,
    );
  }
  return lines;
}

// The cross-asset checks: onset alignment, the decoded seam, and genre distinctness. Run
// after the step loop, mirroring `assertTapSeparation` exactly, and called from both
// build and `--check` — a check that only ran on a build would let a committed asset
// drift past it.
//
// Cost, measured on this machine: ~150 ms decode + ~1.1 s flux per song, plus ~1.6 s of
// ffmpeg band analysis per song. Four songs and a loop is roughly 12 s on a build and
// again on a check, which is printed so it is a known price rather than a surprise.
function runSongChecks(audioRoot, restrictTo = SONG_CHECK_STEPS) {
  const started = Date.now();
  const measurements = [];
  const lines = [];
  const seamLines = [];

  for (const step of restrictTo.filter(candidate => SONG_CHECK_STEPS.includes(candidate))) {
    const audioPath = path.join(audioRoot, step.declaredPaths[0]);
    const eventsPath = path.join(audioRoot, step.declaredPaths[1]);
    const metaPath = path.join(audioRoot, step.declaredPaths[2]);
    if (!existsSync(audioPath) || !existsSync(eventsPath) || !existsSync(metaPath)) {
      throw new AssetAssertionError(step.id, 'the cross-asset checks need the delivered audio and both JSON files');
    }
    const measurement = measureSong({
      id: step.id,
      audioPath,
      eventsPath,
      metaPath,
      isLoop: step.kind === 'bgm',
    });
    measurements.push(measurement);
    // A loop is not onset-gated: see `recordOnsetAlignment` in `song-checks.mjs` for why,
    // with the measured basis. Its numbers are still printed.
    lines.push(...(step.kind === 'bgm' ? recordOnsetAlignment(measurement) : assertOnsetAlignment(measurement)));
    seamLines.push(...assertDecodedSeam(measurement));
  }

  const distinct = assertGenreDistinctness(measurements);

  return {
    lines,
    seamLines,
    distinct,
    measurements,
    elapsedMs: Date.now() - started,
  };
}

function printSongChecks(report) {
  console.log('\nonset alignment (measured on the delivered files):');
  for (const line of report.lines) console.log(line);
  console.log('\ndecoded seam (the generator is gated on the render; this is what the encoder left):');
  for (const line of report.seamLines) console.log(line);

  if (report.distinct.lines.length > 0) {
    console.log(`\ngenre distinctness (fingerprint distance, gate ${MIN_FINGERPRINT_DISTANCE}):`);
    const sorted = report.distinct.lines.slice().sort((a, b) => a.distance - b.distance);
    for (const entry of sorted) console.log(`  ${entry.pair.padEnd(46)} ${entry.distance.toFixed(3)}`);
    console.log(
      `  closest pair: ${report.distinct.smallestPair.join(' vs ')} at ${report.distinct.smallest.toFixed(3)}`,
    );
  }
  if (report.distinct.loopLines.length > 0) {
    const sorted = report.distinct.loopLines.slice().sort((a, b) => a.distance - b.distance);
    console.log(`  menu loop vs songs: closest ${sorted[0].pair} at ${sorted[0].distance.toFixed(3)}`);
  }
  console.log(`checks took ${(report.elapsedMs / 1000).toFixed(1)} s`);
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

function buildSteps(steps, { tempDir }) {
  const outputsById = new Map();
  const measuredById = new Map();

  for (const step of steps) {
    let result;
    try {
      result = renderStep(step, { tempDir, outDir: ASSETS_DIR });
    } catch (error) {
      if (error instanceof AssetAssertionError) {
        console.error(`✗ ${step.id} ${error.path}: ${error.reason}`);
        process.exit(1);
      }
      throw error;
    }
    outputsById.set(step.id, result.outputs);
    measuredById.set(step.id, result.measured);

    const { summary } = result;
    // Three shapes now: an SFX reports a peak and a centroid, a song reports loudness,
    // and a loop reports its seam — for a loop the seam is the thing that can be wrong,
    // and a build line that hid it would hide the only number worth watching.
    //
    // A raster step (milestones 4 and 5) reports a fourth shape: dimensions, mid-tone,
    // spread and high-frequency energy. It has no `channels` and no `lengthSamples`.
    //
    // The test is a *capability* test, not a list of kinds: a raster is anything whose
    // summary carries a width and a mean. The milestone-4 branch named `jacket` and
    // `background` explicitly, which meant the first `wash` step would have written a valid
    // PNG and then fallen through to the audio branch and crashed dereferencing
    // `summary.encodedPeakDbfs`. Every later raster kind (atlas, icon, stamp, texture) would
    // have paid the same price, and so would the next one nobody has thought of yet.
    if (summary.width !== undefined && summary.mean !== undefined) {
      const playfield = summary.playfieldMean === undefined ? '' : `  playfield mid ${summary.playfieldMean.toFixed(3)}`;
      const brightness =
        summary.brightness === undefined
          ? ''
          : `  ×${summary.brightness[0].factor}→${summary.brightness[0].mean.toFixed(3)}` +
            ` ×${summary.brightness[summary.brightness.length - 1].factor}→` +
            `${summary.brightness[summary.brightness.length - 1].mean.toFixed(3)}`;
      // An alpha image's own numbers: how much of the sheet is ink, and how many frames the
      // map describes. Printed here because a build line is where a reviewer notices "the
      // atlas is 9% ink" at all.
      const alpha = summary.inkCoverage === undefined ? '' : `  ink ${summary.inkCoverage.toFixed(3)}`;
      const frames = summary.frameCount === undefined ? '' : `  ${summary.frameCount} frames`;
      // `hfEnergy` and `colours` are optional too. A review figure does not measure them: the
      // high-frequency figure exists to answer "will this art compete with the note lane", and a
      // spectrogram is *supposed* to be busy, so measuring it would only produce a number nobody
      // would ever gate on. Guarded exactly like the fields above, which is the pattern this
      // branch already established for a raster kind whose summary differs.
      const hf = summary.hfEnergy === undefined ? '' : `  hf ${summary.hfEnergy.toFixed(4)}`;
      const colours = summary.colours === undefined ? '' : `  ${summary.colours} colours`;
      const totalRasterBytes = result.outputs.reduce((sum, output) => sum + output.bytes, 0);
      console.log(
        `✓ ${step.id.padEnd(34)} ${result.outputs.map(output => output.path).join(', ').padEnd(34)} ` +
          `${bytes(totalRasterBytes).padStart(9)}  ` +
          `png ${summary.width}×${summary.height}  mid ${summary.mean.toFixed(3)}  ` +
          `sd ${summary.standardDeviation.toFixed(3)}${hf}${colours}${alpha}${frames}${playfield}${brightness}`,
      );
      // A step may also return a `report`: lines that are evidence rather than a one-line
      // summary, and that no reviewer can read off the delivered PNG. The atlas is the one that
      // needs this — its distinctness numbers are the §3.5 gate, measured per note type per pair
      // of skins, and a build that printed only "20 frames" would be hiding the gate it passed.
      // Printed indented under the step's own line so the two read as one entry.
      if (Array.isArray(result.report)) {
        for (const line of result.report) console.log(line);
      }
      continue;
    }

    const detail =
      step.kind === 'song'
        ? `peak ${summary.integratedLufs.toFixed(2)} LUFS  tp ${summary.truePeakDbtp.toFixed(2)} dBTP  ` +
          `${summary.eventCount} events  frames ${formatDelta(summary.containerFrameDelta)}`
        : step.kind === 'bgm'
          ? `peak ${summary.integratedLufs.toFixed(2)} LUFS  tp ${summary.truePeakDbtp.toFixed(2)} dBTP  ` +
            `${summary.eventCount} events  seam ${summary.seamStepRms.toFixed(3)}×deriv  ` +
            `loop ${summary.loop ? `${summary.loop.startSample}..${summary.loop.endSample}` : 'none'}`
          : `peak ${summary.encodedPeakDbfs.toFixed(2)} dBFS  centroid ${summary.centroidHz.toFixed(0)} Hz`;

    const totalBytes = result.outputs.reduce((sum, output) => sum + output.bytes, 0);
    console.log(
      `✓ ${step.id.padEnd(20)} ${result.outputs.map(output => output.path).join(', ').padEnd(30)} ` +
        `${bytes(totalBytes).padStart(9)}  ` +
        `aac ${SAMPLE_RATE} Hz ${step.channels === 1 ? 'mono' : `${step.channels}ch`}  ` +
        `${summary.lengthSamples} frames  ${detail}`,
    );
  }

  const voiceLines = assertVoiceCoverage();
  if (voiceLines.length > 0) {
    console.log(`\nnote voices (one per type, declared in tools/synth/sfx.mjs):`);
    for (const line of voiceLines) console.log(line);
  }

  const separationLines = assertTapSeparation(measuredById);
  if (separationLines.length > 0) {
    console.log(`\ntap variation separation (measured on the encoded files):`);
    for (const line of separationLines) console.log(line);
  }

  // The cross-asset song checks, on the delivered files. Only when a build touched the
  // songs is there anything new to measure; a `--only sfx/...` build would otherwise pay
  // ~12 s to re-assert files it did not write. A full build always runs them.
  const touchedSongs = steps.some(step => SONG_CHECK_STEPS.includes(step));
  if (touchedSongs) {
    try {
      printSongChecks(runSongChecks(ASSETS_DIR));
    } catch (error) {
      if (error instanceof AssetAssertionError) {
        console.error(`✗ ${error.path}: ${error.reason}`);
        process.exit(1);
      }
      throw error;
    }
  }

  return outputsById;
}

// Shows a container frame delta with its sign, because "−25 frames" is a measurement and
// "25 frames" reads like a rounding error in the wrong direction.
function formatDelta(delta) {
  return `${delta >= 0 ? '+' : ''}${delta}`;
}

// Builds the manifest for the *whole* code-declared step list, reusing committed records
// for steps a partial (`--only`) build did not touch. A partial build must never write a
// manifest that has forgotten the steps it skipped.
function assembleManifest(steps, freshlyBuilt) {
  const previous = existsSync(MANIFEST_FILE) ? safeReadManifest() : null;
  const previousById = new Map(previous?.steps.map(step => [step.id, step.outputs]) ?? []);

  const outputsByStep = step => {
    const fresh = freshlyBuilt.get(step.id);
    if (fresh) return fresh;

    const reused = previousById.get(step.id);
    if (!reused) {
      throw new AssetAssertionError(
        step.outputPath,
        `step "${step.id}" was not built and has no manifest record — run a full build (no --only)`,
      );
    }
    // Reuse is only safe if the declared outputs still match what is on disk, otherwise
    // the manifest would vouch for bytes nobody generated.
    for (const output of reused) {
      const file = path.join(ASSETS_DIR, output.path);
      if (!existsSync(file)) {
        throw new AssetAssertionError(output.path, `step "${step.id}" was skipped and its file is missing`);
      }
      if (sha256File(file) !== output.sha256) {
        throw new AssetAssertionError(output.path, `step "${step.id}" was skipped and its file has changed on disk`);
      }
    }
    return reused;
  };

  return buildManifest({ steps: STEPS, outputsByStep });
}

function safeReadManifest() {
  try {
    return readManifest(MANIFEST_FILE);
  } catch (error) {
    if (error instanceof AssetAssertionError) {
      console.error(`✗ manifest ${error.path}: ${error.reason}`);
      process.exit(1);
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// The offline guard
// ---------------------------------------------------------------------------

// Runs both halves of the substitute for a network namespace, and prints what each one proves.
// Called before any tool preflight, so a finding about the source is reported before a machine
// without ffmpeg says something about ffmpeg.
//
// The wording of the claim is the honest one: this is a substitute and a caveat, not a proof.
// `OFFLINE_CLAIM` holds the three sentences and the documentation quotes the same list, so a
// build log and `asset-pipeline.md` cannot drift into different claims.
function runOfflineGuard() {
  const started = Date.now();

  // Half (a): the static scan. `scanTree` returns the report rather than throwing, so the summary
  // can be printed even when it is about to fail — a reader wants to know the scan ran and over
  // how many files before they read the finding.
  const scan = scanTree(TOOLS_DIR, { root: REPO_ROOT });
  console.log(
    `\noffline guard — static scan: ${scan.fileCount} module(s), ${scan.relativeCount} relative import(s), ` +
      `builtins ${scan.builtinsUsed.join(', ') || 'none'}`,
  );
  assertOfflineScan(scan);
  console.log(
    `✓ scan clean — 0 non-relative imports, 0 network identifiers ` +
      `(allowlist: ${ALLOWED_BUILTINS.join(', ')})`,
  );
  // The negative control, named in the output so a reader can check it themselves rather than
  // taking the scan's word for it.
  console.log(
    `  negative control: ${NAMESPACE_CONTROL.file} carries ${NAMESPACE_CONTROL.contains} and the scan is blind to it`,
  );

  // Half (b): no packages. If the pipeline imported one, this process would not have started.
  const modulesDir = path.join(REPO_ROOT, 'lyra/node_modules');
  const absent = nodeModulesAbsent(modulesDir);
  if (!absent) {
    throw new AssetAssertionError(
      'lyra/node_modules',
      'is present, so this run cannot claim "the build needs no package" — remove it (or use a clean ' +
        'checkout) and re-run. `npm install` is required for the app (milestone 6), never for asset generation',
    );
  }
  console.log(`✓ lyra/node_modules/ is absent — the build needs no package and no registry`);

  console.log('\nwhat this proves:');
  for (const line of OFFLINE_CLAIM.proves) console.log(`  · ${line}`);
  console.log('what it does not prove, stated rather than glossed:');
  for (const line of OFFLINE_CLAIM.doesNotProve) console.log(`  · ${line}`);
  console.log(`the remaining proof is a person's, and it is documented as an instruction: ${OFFLINE_CLAIM.humanProof}`);
  console.log(`guard took ${((Date.now() - started) / 1000).toFixed(2)} s`);

  return scan;
}

// ---------------------------------------------------------------------------
// The review packet
// ---------------------------------------------------------------------------

const REVIEW_JSON_FILE = path.join(ASSETS_DIR, REVIEW_JSON_PATH);
const REVIEW_MD_FILE = path.join(ASSETS_DIR, REVIEW_MD_PATH);
const REVIEW_GENERATOR = 'node tools/build-assets.mjs --review';

// Reads the committed documents, merges their verdicts into `rows`, and renders both documents.
// Pure with respect to disk apart from the two reads, so `--review` (write) and `--review-check`
// (compare) can share it and the check compares exactly what the writer would emit.
function prepareReview({ manifest, rows, warn }) {
  const committedJson = readCommitted(REVIEW_JSON_FILE);
  const committedMarkdown = readCommitted(REVIEW_MD_FILE);

  const jsonVerdicts = readVerdictsFromJson(committedJson, { warn });
  const mdVerdicts = readVerdictsFromMarkdown(committedMarkdown);
  const merged = applyVerdicts(rows, { jsonVerdicts, mdVerdicts, warn });

  const coverage = assertReviewCoverage({ rows, manifest });

  return {
    coverage,
    merged,
    json: renderJson({ manifest, rows }),
    markdown: renderMarkdown({ manifest, rows, coverage, generatedBy: REVIEW_GENERATOR }),
    committedJson,
    committedMarkdown,
  };
}

// `--review`: measure the delivered bytes, merge the human verdicts, write both documents.
//
// The documents are written unconditionally, including when their text is unchanged, because
// `writeFileSync` of identical bytes leaves the file untouched on every filesystem that matters
// and the alternative — a "changed?" test — is a second source of truth about the merge.
function runReviewPass({ manifest, warn = message => console.log(`note: ${message}`) }) {
  const started = Date.now();
  const built = buildRows({ manifest, assetsDir: ASSETS_DIR, measureAudio: true });
  const prepared = prepareReview({ manifest, rows: built.rows, warn });

  writeFileSync(REVIEW_JSON_FILE, prepared.json);
  writeFileSync(REVIEW_MD_FILE, prepared.markdown);

  console.log(
    `\nreview packet — ${built.totals.reviewable} asset(s) under review, ${built.totals.evidence} evidence figure(s), ` +
      `${built.totals.outputs} row(s) total`,
  );
  console.log(`  rule: ${prepared.coverage.rule}`);
  if (prepared.merged.carried > 0) {
    console.log(
      `  carried ${prepared.merged.carried} verdict(s) forward from the committed documents; ` +
        `${prepared.merged.blank} cell(s) still blank`,
    );
  } else {
    console.log(`  ${prepared.merged.blank} verdict cell(s) blank — the aesthetic judgement is a person's, and is not made here`);
  }
  console.log(
    `✓ ${relativeToRepo(REVIEW_JSON_FILE)} — ${bytes(statSync(REVIEW_JSON_FILE).size)}, ` +
      `${bytes(built.totals.bytes)} of assets measured from disk`,
  );
  console.log(`✓ ${relativeToRepo(REVIEW_MD_FILE)} — ${bytes(statSync(REVIEW_MD_FILE).size)}`);
  console.log(`review pass took ${((Date.now() - started) / 1000).toFixed(1)} s`);
  return built;
}

// `--review-check`: verify the committed packet without writing anything.
//
// Four findings, each with its own name in the output so a failure says which claim broke:
//
//   coverage   every manifest output (except the evidence) is named exactly once
//   figures    every review figure a row names exists on disk
//   freshness  both documents are byte-for-byte what `--review` would write now
//   verdicts   (only with --require-blank-verdicts) no cell is pre-filled
//
// The freshness pass measures the songs in full — the same `measureSong` pass `--review` runs,
// ~3 s each — because that is the only way "byte-for-byte what `--review` would write" can be
// true. An earlier version of this mode skipped it to save ~20 s, and the check then reported
// both documents as stale on a packet that was correct: the regenerated text had no song
// sections because the rows had no `audio`. A freshness check that regenerates *different* text
// than the writer is measuring itself, not the packet, so it pays the cost.
function runReviewCheck(options) {
  if (!existsSync(MANIFEST_FILE)) {
    console.error(`✗ ${relativeToRepo(MANIFEST_FILE)}: manifest is missing — run \`npm run assets:build\` first`);
    return 1;
  }
  const manifest = safeReadManifest();
  const started = Date.now();

  const built = buildRows({ manifest, assetsDir: ASSETS_DIR, measureAudio: true });
  const prepared = prepareReview({ manifest, rows: built.rows, warn: message => console.log(`note: ${message}`) });

  // The two gates that read the *committed document* run before the freshness comparison, so a
  // missing row and a pre-filled verdict are each reported by the check that names them rather
  // than by "the file differs from what --review would write". Same input, sharper finding.
  const committedJsonText = readCommitted(REVIEW_JSON_FILE);
  const committedCoverage = assertCommittedCoverage({ text: committedJsonText, manifest });
  console.log(
    `✓ coverage — every one of the ${committedCoverage.covered} manifest output(s) is named exactly once in ` +
      `${relativeToRepo(REVIEW_JSON_FILE)}`,
  );

  assertEvidencePresent({ rows: built.rows, assetsDir: ASSETS_DIR, exists: existsSync });
  console.log(`✓ figures — all ${built.totals.evidence} evidence figure(s) named in the packet are on disk`);

  if (options.requireBlankVerdicts) {
    const blank = assertCommittedVerdictsBlank({ text: committedJsonText });
    console.log(`✓ verdicts — all ${blank.checked} verdict cell(s) are blank; none was silently pre-filled`);
  }

  assertDocumentsFresh({
    json: { path: REVIEW_JSON_PATH, committed: prepared.committedJson, regenerated: prepared.json },
    markdown: { path: REVIEW_MD_PATH, committed: prepared.committedMarkdown, regenerated: prepared.markdown },
  });
  console.log(`✓ freshness — both documents are byte-identical to what --review would write now`);

  if (!options.requireBlankVerdicts) {
    console.log(
      `· verdicts — not checked (${prepared.merged.carried} filled); pass --require-blank-verdicts to gate on blankness`,
    );
  }

  console.log(`\nreview check passed in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  return 0;
}

function runBuild(options) {
  const steps = selectSteps(options.only);
  if (options.jobs !== null && options.jobs !== 1) {
    console.log('note: --jobs is accepted and forced to 1 — sequential by design: determinism before speed');
  }

  requireTools(['ffmpeg', 'ffprobe']);
  requireRasterTools(['rsvg-convert', 'convert']);
  // `montage` is only needed by the review steps, but a build that includes them preflights it
  // with the rest: discovering a missing binary half-way through a 35-step build is worse than
  // discovering it before the first step runs.
  requireRasterTools(['montage']);

  const previousText = existsSync(MANIFEST_FILE) ? readFileSync(MANIFEST_FILE, 'utf8') : null;
  const freshlyBuilt = buildSteps(steps, { tempDir: TMP_DIR });
  const manifest = assembleManifest(steps, freshlyBuilt);
  const text = serialiseManifest(manifest);
  const { bytes: manifestBytes } = writeManifest(MANIFEST_FILE, manifest);

  const changed = previousText !== text;
  console.log(
    `\n${changed ? 'wrote' : 'unchanged'} ${relativeToRepo(MANIFEST_FILE)} — ` +
      `${bytes(manifestBytes)}, ${manifest.steps.length} step(s), ` +
      `${bytes(manifestTotalBytes(manifest))} of assets (budget ${bytes(MAX_TOTAL_BYTES)})`,
  );
  if (!changed) console.log('manifest bytes are identical to the previous build (idempotent)');

  // The temp WAVs are already gone; this removes the directory bones too, so a build
  // leaves the tree exactly as it found it apart from the declared outputs.
  if (options.only.length === 0) rmSync(TMP_DIR, { recursive: true, force: true });

  // The packet is measured from what the build just delivered, so it runs last. A partial build
  // still measures the whole tree — the rows are the manifest's outputs, not this run's — which is
  // what makes `--only ... --review` leave a consistent packet rather than a partial one.
  if (options.review) runReviewPass({ manifest });
  return 0;
}

// ---------------------------------------------------------------------------
// Check
// ---------------------------------------------------------------------------

function firstDifference(expected, actual) {
  const expectedLines = expected.split('\n');
  const actualLines = actual.split('\n');
  const limit = Math.max(expectedLines.length, actualLines.length);
  for (let i = 0; i < limit; i += 1) {
    if (expectedLines[i] !== actualLines[i]) {
      return {
        line: i + 1,
        expected: expectedLines[i] ?? '<end of file>',
        actual: actualLines[i] ?? '<end of file>',
      };
    }
  }
  return null;
}

function runCheck(options) {
  const steps = selectSteps(options.only);
  requireTools(['ffmpeg', 'ffprobe']);
  requireRasterTools(['rsvg-convert', 'convert']);

  if (!existsSync(MANIFEST_FILE)) {
    console.error(`✗ ${relativeToRepo(MANIFEST_FILE)}: manifest is missing — run \`npm run assets:build\` first`);
    return 1;
  }

  const committedText = readFileSync(MANIFEST_FILE, 'utf8');
  const committed = safeReadManifest();
  const declaredById = new Map(committed.steps.map(step => [step.id, step.outputs]));

  const checkDir = path.join(TMP_DIR, 'check');
  rmSync(checkDir, { recursive: true, force: true });

  let failures = 0;
  const report = (assetPath, reason) => {
    console.error(`✗ ${assetPath}: ${reason}`);
    failures += 1;
  };

  const freshlyBuilt = new Map();
  const measuredById = new Map();

  try {
    for (const step of steps) {
      const paths = declaredPaths(step);
      const declared = declaredById.get(step.id);
      if (!declared) {
        report(step.outputPath, `step "${step.id}" has no record in the manifest`);
        continue;
      }

      // 1. Every delivered file must still be the one the manifest describes. A song
      //    delivers three, so a check that looked only at `outputPath` would vouch for an
      //    `events.json` nobody verified — and that file is phase 4's input.
      let missing = false;
      const declaredOutputs = [];
      for (const outputPath of paths) {
        const file = path.join(ASSETS_DIR, outputPath);
        if (!existsSync(file)) {
          report(outputPath, 'declared output is missing from lyra/assets');
          missing = true;
          continue;
        }
        const declaredOutput = declared.find(output => output.path === outputPath);
        if (!declaredOutput) {
          report(outputPath, `step "${step.id}" does not declare this path in the manifest`);
          missing = true;
          continue;
        }
        const onDiskHash = sha256File(file);
        if (onDiskHash !== declaredOutput.sha256) {
          report(
            outputPath,
            `file on disk has sha256 ${onDiskHash.slice(0, 16)}…, manifest says ${declaredOutput.sha256.slice(0, 16)}…`,
          );
          missing = true;
          continue;
        }
        declaredOutputs.push(declaredOutput);
      }
      if (missing) continue;

      // 2. Re-render it elsewhere and require the same bytes. `outDir` is the scratch
      //    directory, so the re-render never overwrites the committed asset it is
      //    comparing against.
      const stepDir = path.join(checkDir, step.id.replace(/\//g, '-'));
      let result;
      try {
        result = renderStep(step, { tempDir: stepDir, outDir: stepDir });
      } catch (error) {
        if (error instanceof AssetAssertionError) {
          report(error.path, `re-render failed: ${error.reason}`);
          continue;
        }
        throw error;
      }
      freshlyBuilt.set(step.id, result.outputs);
      measuredById.set(step.id, result.measured);

      let differs = false;
      for (const output of result.outputs) {
        const committed = declaredOutputs.find(candidate => candidate.path === output.path);
        if (!committed) {
          report(output.path, `re-render produced a file the manifest does not list for step "${step.id}"`);
          differs = true;
          continue;
        }
        if (output.sha256 !== committed.sha256) {
          report(
            output.path,
            `re-rendered sha256 ${output.sha256.slice(0, 16)}… differs from the committed ` +
              `${committed.sha256.slice(0, 16)}… — the generator is no longer reproducing its output`,
          );
          differs = true;
          continue;
        }
        if (output.bytes !== committed.bytes) {
          report(output.path, `re-rendered size ${output.bytes} differs from the committed ${committed.bytes}`);
          differs = true;
        }
      }
      if (differs) continue;

      const hashes = result.outputs.map(output => output.sha256.slice(0, 16) + '…').join(' ');
      console.log(`✓ ${step.id.padEnd(20)} byte-identical (${hashes})`);
    }

    try {
      // The mapping is a property of the code, not of the bytes, so it is checked on a check
      // too — a `--check` that re-rendered five files and said nothing about which note type
      // each belongs to would leave the one thing this change is about unverified.
      const voiceLines = assertVoiceCoverage();
      if (voiceLines.length > 0) {
        console.log('\nnote voices (re-checked):');
        for (const line of voiceLines) console.log(line);
      }

      const separationLines = assertTapSeparation(measuredById);
      if (separationLines.length > 0) {
        console.log('\ntap variation separation (re-measured):');
        for (const line of separationLines) console.log(line);
      }
    } catch (error) {
      if (!(error instanceof AssetAssertionError)) throw error;
      report(error.path, error.reason);
    }

    // The cross-asset song checks, re-run. In a full check that is every song, measured
    // from `lyra/assets`; in a partial check it is the songs in the run, measured from
    // the scratch directory so the numbers describe the re-render rather than the
    // committed file it is being compared against.
    const touchedSongs = steps.some(step => SONG_CHECK_STEPS.includes(step));
    if (touchedSongs) {
      const partial = options.only.length > 0;
      try {
        printSongChecks(runSongChecks(partial ? checkDir : ASSETS_DIR, partial ? steps : undefined));
      } catch (error) {
        if (!(error instanceof AssetAssertionError)) throw error;
        report(error.path, error.reason);
      }
    }

    // 3. The manifest itself must be exactly what a build would write: same steps, same
    //    order, same formatting. This is what catches a hand edit that "fixed" a hash.
    //
    //    Only meaningful when every step re-rendered: `assembleManifest` reuses committed
    //    records for steps it was not handed, and reusing one for a step that just failed
    //    would report "was skipped and its file has changed" — true, but it hides the
    //    finding already printed above and points at the wrong thing.
    if (options.only.length > 0) {
      // A partial check compares only what it re-rendered; the manifest covers every step.
    } else if (failures > 0) {
      console.error('  manifest comparison skipped until the step failures above are fixed');
    } else {
      const rebuilt = assembleManifest(steps, freshlyBuilt);
      const rebuiltText = serialiseManifest(rebuilt);
      if (rebuiltText !== committedText) {
        const diff = firstDifference(rebuiltText, committedText);
        report(
          relativeToRepo(MANIFEST_FILE),
          diff
            ? `manifest text differs at line ${diff.line}: rebuilt ${JSON.stringify(diff.expected.slice(0, 120))} ` +
              `but committed ${JSON.stringify(diff.actual.slice(0, 120))}`
            : 'manifest text differs from what a build would write',
        );
      } else {
        console.log(`✓ ${relativeToRepo(MANIFEST_FILE).padEnd(30)} byte-identical`);
      }
    }
  } finally {
    rmSync(checkDir, { recursive: true, force: true });
    if (options.only.length === 0) rmSync(TMP_DIR, { recursive: true, force: true });
  }

  if (failures > 0) {
    console.error(`\n${failures} problem(s) — the committed assets are not what the generators produce.`);
    return 1;
  }
  console.log(`\n${steps.length} step(s) checked, 0 mismatch(es)`);
  return 0;
}

// ---------------------------------------------------------------------------
// Clean
// ---------------------------------------------------------------------------

// Refuses any path that is not strictly inside `lyra/assets/`, or that sits under the
// phase-1 spike directory. Written as a path-segment check on the resolved path rather
// than a string prefix, so `lyra/assets-evil/` cannot pass by looking similar.
function assertCleanable(file) {
  const resolved = path.resolve(file);
  const relative = path.relative(ASSETS_DIR, resolved);
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new AssetAssertionError(relativeToRepo(resolved), 'refusing to clean a path outside lyra/assets/');
  }
  const segments = relative.split(path.sep);
  if (segments[0] === 'audio' && segments[1] === 'spike') {
    throw new AssetAssertionError(relativeToRepo(resolved), 'refusing to clean the phase-1 spike directory');
  }
  return resolved;
}

function assertSpikeToneIntact(when) {
  if (!existsSync(SPIKE_TONE_FILE)) {
    throw new AssetAssertionError(
      relativeToRepo(SPIKE_TONE_FILE),
      `the phase-1 spike tone is missing ${when}; it is a committed asset and must not be deleted`,
    );
  }
  const hash = sha256File(SPIKE_TONE_FILE);
  if (hash !== SPIKE_TONE_SHA256) {
    throw new AssetAssertionError(
      relativeToRepo(SPIKE_TONE_FILE),
      `hash is ${hash.slice(0, 16)}… ${when}, expected ${SPIKE_TONE_SHA256.slice(0, 16)}…`,
    );
  }
}

function runClean() {
  assertSpikeToneIntact('before cleaning');

  // Only paths the code declares, plus the manifest. No globbing: a wildcard is how a
  // clean step eats something it did not generate. A song declares three paths, so every
  // one of them is listed rather than just its audio.
  const targets = STEPS.flatMap(step =>
    declaredPaths(step).map(outputPath => assertCleanable(path.join(ASSETS_DIR, outputPath))),
  );
  targets.push(assertCleanable(MANIFEST_FILE));
  targets.push(assertCleanable(TMP_DIR));

  let removed = 0;
  for (const target of targets) {
    if (!existsSync(target)) continue;
    rmSync(target, { recursive: true, force: true });
    console.log(`removed ${relativeToRepo(target)}`);
    removed += 1;
  }

  assertSpikeToneIntact('after cleaning');
  console.log(
    removed === 0
      ? '\nnothing to clean; the tree already matches a fresh checkout'
      : `\n${removed} path(s) removed; ${relativeToRepo(SPIKE_TONE_FILE)} untouched`,
  );
  return 0;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    return 0;
  }

  // The guard runs before any mode reads, writes or preflights anything, because it is a claim
  // about the source rather than about an asset: if it fails, nothing else this run says is
  // worth reading. `--clean` is exempt — deleting files cannot make a network call, and a clean
  // that a scan could refuse is useful exactly when the tree is in an odd state.
  if (options.offline) {
    if (options.mode === 'clean') {
      console.log('note: --offline with --clean only runs the guard; nothing else about a clean can be offline-gated');
    } else {
      runOfflineGuard();
    }
  }

  if (options.mode === 'clean') {
    if (options.only.length > 0) usageError('--clean cleans every declared output; it cannot be limited with --only');
    return runClean();
  }
  if (options.mode === 'review-check') {
    if (options.only.length > 0) usageError('--review-check reads the whole packet; it cannot be limited with --only');
    return runReviewCheck(options);
  }
  if (options.mode === 'check') {
    if (options.requireBlankVerdicts) usageError('--require-blank-verdicts belongs with --review-check');
    return runCheck(options);
  }
  if (options.requireBlankVerdicts) usageError('--require-blank-verdicts belongs with --review-check');
  return runBuild(options);
}

try {
  process.exitCode = main();
} catch (error) {
  if (error instanceof AssetAssertionError) {
    console.error(`✗ ${error.path}: ${error.reason}`);
    process.exitCode = 1;
  } else {
    // A genuine pipeline bug: message plus the innermost stack frame, not a wall of trace.
    console.error(`build-assets: ${formatUnknown(error)}`);
    process.exitCode = 1;
  }
}
