// The review packet's row model: one row per asset under review, measured from the bytes.
//
// # What a row is, and what it is not
//
// A row names one manifest output and the measurements a person needs beside a judgement:
// a song's duration and loudness, an image's dimensions and dominant hue, the bytes on disk.
// It carries a `verdict` field that is **always `null`** when this module writes it — the
// aesthetic judgement is a person's, and the pipeline's job is to leave the cell empty and
// make filling it cheap. Nothing in `tools/` may guess a verdict; `documents.mjs`'s
// `assertVerdictsBlank` is what makes that a gate during the milestone rather than a promise.
//
// # Why re-measure instead of reading the manifest
//
// Every number here is measured from the delivered file, and each one is then **compared**
// against what the manifest claims. That comparison is the point of the module: a manifest
// records what the generator believed it produced, and the review packet is where a second,
// independent reading meets it. Measured here, for every row:
//
//   audio     `ffprobe` container duration and frame count, `ebur128` integrated loudness and
//             true peak, plus (for songs) the onset precision, recall and band fingerprint
//             that milestone 3's cross-checks compute — ~3 s per song, and the reason a
//             rejected song's numbers sit beside its verdict rather than in a separate log
//   images    decoded PNG dimensions via the pipeline's own decoder, and the circular mean hue
//             of the chromatic ink
//   JSON      that it parses and carries the `schemaVersion` it claims
//
// A disagreement fails the packet with the row's path, so a hand-edited asset or a stale
// manifest is a finding and not a footnote.
//
// # Which outputs are covered
//
// Every manifest output whose `kind` does **not** start with `review-`. A review figure is the
// evidence, not the thing under review: asking a person to judge whether the spectrogram of
// Overclock is good, when its whole purpose is to help them judge the song, would be circular.
// That definition is stated here, in both documents and in `--review-check`'s own output, so a
// reader of `review.json` never has to infer it.

import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { AssetAssertionError, assert, assertEqual, describe } from '../lib/assert.mjs';
import { measureLoudness, probeJson } from '../lib/ffmpeg.mjs';
import { sha256File } from '../lib/manifest.mjs';
import { decodePng, meanHue } from '../lib/png.mjs';
import { measureSong } from '../synth/song-checks.mjs';
import { SONG_ORDER } from '../artgen/palettes.mjs';

// A review figure's kind prefix. See this file's header for why the coverage rule excludes it.
export const EVIDENCE_KIND_PREFIX = 'review-';

export function isEvidence(output) {
  return typeof output.kind === 'string' && output.kind.startsWith(EVIDENCE_KIND_PREFIX);
}

// The tolerance on a re-measured loudness against the manifest's own reading. Both come from
// the same `ebur128` on the same bytes, so equality is the normal case; the band exists because
// a different ffmpeg build's meter can differ in the last decimal, and because the manifest
// rounds its floats to four places before writing. 0.1 LU is far finer than any listener's and
// far coarser than a meter revision.
export const LOUDNESS_TOLERANCE_LU = 0.1;
export const TRUE_PEAK_TOLERANCE_DB = 0.1;

// A container duration may disagree with the declared `lengthMs` by the frame delta the encoder
// introduces; milestone 2 records that delta and allows ±1 ms (44 frames). Re-measured here, so
// the packet asserts the same thing the build did rather than trusting the record.
export const CONTAINER_TOLERANCE_MS = 1.0;

// The shortest file an integrated-loudness reading means anything for.
//
// **Measured, and it changed the packet's design.** EBU R128 (BS.1770) computes integrated
// loudness from 400 ms gating blocks. A file shorter than one block has no block to measure, so
// the meter reports its own absolute-gate floor — exactly **−70.0 LUFS** — which is a *sentinel*,
// not a measurement. On this tree that is every tap (64–72 ms), the UI tick (64 ms) and the stamp
// hit (300 ms): five assets that would have carried a headline of "−70 LUFS" in the review table,
// reading as "silent" for sounds that peak at −1.8 dBFS.
//
// So a row whose container is shorter than this floor is headlined with its **peak** level and its
// RMS, which is what a sound designer actually judges an SFX by, and the table says which number
// it is showing. The 450 ms chime and the 600 ms break charge *do* have a real reading (−13.5 and
// −16.6 LUFS) and keep it, so the boundary is the standard's, not a preference.
export const MIN_LOUDNESS_BLOCK_MS = 400;

// The sentinel `ebur128` reports when no gating block is eligible. Checked as well as the
// duration, because a file over 400 ms whose gated material is all in the silent gate would read
// the same number and mean "silent" rather than "unmeasurable" — and those two are worth telling
// apart even though neither is a loudness figure.
export const LOUDNESS_SENTINEL_LUFS = -70;

// ---------------------------------------------------------------------------
// Hue naming
// ---------------------------------------------------------------------------

// Named sectors around the hue wheel, so `review.md` can say "magenta" where `review.json` holds
// the exact fraction. The boundaries are the midpoint between each primary's centre: red at 0,
// yellow at 1/6, green at 1/3, cyan at 1/2, blue at 2/3, magenta at 5/6. A hue is reported with
// its name *and* its fraction, because the name is for reading and the number is for comparing.
const HUE_SECTORS = Object.freeze([
  { name: 'red', centre: 0 },
  { name: 'orange', centre: 1 / 12 },
  { name: 'yellow', centre: 1 / 6 },
  { name: 'green', centre: 1 / 3 },
  { name: 'cyan', centre: 1 / 2 },
  { name: 'blue', centre: 2 / 3 },
  { name: 'violet', centre: 0.75 },
  { name: 'magenta', centre: 5 / 6 },
]);

export function hueName(hue) {
  if (hue === null || hue === undefined) return 'achromatic';
  let best = null;
  let bestDistance = Infinity;
  for (const sector of HUE_SECTORS) {
    const delta = Math.abs(hue - sector.centre) % 1;
    const distance = delta > 0.5 ? 1 - delta : delta;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = sector.name;
    }
  }
  return best;
}

// Degrees, for a reader who thinks in the 0–360 convention. Rounded to a whole degree: a hue
// minute is not a thing anyone judges.
export function hueDegrees(hue) {
  return hue === null || hue === undefined ? null : Math.round(hue * 360) % 360;
}

// ---------------------------------------------------------------------------
// Measuring one output
// ---------------------------------------------------------------------------

function readJsonFile(file, assetPath) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    throw new AssetAssertionError(assetPath, `cannot be read for the review packet (${error.code ?? error.message})`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new AssetAssertionError(assetPath, `is not valid JSON (${error.message})`);
  }
}

// An image row. Dimensions come from the pipeline's own decoder rather than from
// `identify` — the same choice `lib/png.mjs` documents for the frame map, and for the same
// reason: the number must describe the bytes that ship.
function measureImage(file, output, assetPath) {
  const png = decodePng(readFileSync(file), assetPath);

  // The manifest's own record, checked against the file. A wrong size here is a layout bug in
  // whatever places the image, so it is asserted rather than reported.
  if (Number.isInteger(output.meta.width)) {
    assertEqual(png.width, output.meta.width, assetPath, 'width against the manifest');
  }
  if (Number.isInteger(output.meta.height)) {
    assertEqual(png.height, output.meta.height, assetPath, 'height against the manifest');
  }

  const hue = meanHue(png);
  return {
    measure: 'image',
    dimensions: { width: png.width, height: png.height },
    size: `${png.width}×${png.height}`,
    hue,
    hueName: hueName(hue),
    hueDegrees: hueDegrees(hue),
    hasAlpha: png.hasAlpha,
    // Named so a reader of the JSON knows what "hue" meant: it is the circular mean over pixels
    // above the ink threshold with enough chroma, not a palette entry.
    hueMethod: 'circular mean hue of chromatic ink (saturation ≥ 0.15)',
  };
}

// An audio row. `probe` is the container's own account of itself; `loudness` is a fresh
// `ebur128` pass. Both are compared against the manifest, because the point of the packet is
// that a second reading happened.
function measureAudio(file, output, assetPath) {
  const probe = probeJson(file);
  const loudness = measureLoudness(file);

  if (Number.isFinite(output.meta.integratedLufs)) {
    const delta = Math.abs(loudness.integratedLufs - output.meta.integratedLufs);
    assert(
      delta <= LOUDNESS_TOLERANCE_LU,
      assetPath,
      `integrated loudness re-measures at ${describe(loudness.integratedLufs)} LUFS but the manifest records ` +
        `${describe(output.meta.integratedLufs)} LUFS (${describe(Number(delta.toFixed(3)))} LU apart, tolerance ` +
        `${LOUDNESS_TOLERANCE_LU}) — the delivered file is not the one the manifest describes`,
    );
  }
  if (Number.isFinite(output.meta.truePeakDbtp)) {
    const delta = Math.abs(loudness.truePeakDbtp - output.meta.truePeakDbtp);
    assert(
      delta <= TRUE_PEAK_TOLERANCE_DB,
      assetPath,
      `true peak re-measures at ${describe(loudness.truePeakDbtp)} dBTP but the manifest records ` +
        `${describe(output.meta.truePeakDbtp)} dBTP (tolerance ${TRUE_PEAK_TOLERANCE_DB})`,
    );
  }
  if (Number.isInteger(output.meta.lengthSamples)) {
    const deltaFrames = probe.stream.duration_ts - output.meta.lengthSamples;
    const tolerance = Number.isInteger(output.meta.containerToleranceSamples) ? output.meta.containerToleranceSamples : 0;
    assert(
      Math.abs(deltaFrames) <= tolerance,
      assetPath,
      `the container holds ${probe.stream.duration_ts} frames, ${describe(deltaFrames)} from the declared ` +
        `${output.meta.lengthSamples} (tolerance ±${tolerance})`,
    );
  }

  const durationMs = output.meta.lengthMs ?? probe.stream.duration * 1000;

  // A short file has no eligible loudness block, so its "integrated loudness" is the meter's
  // floor rather than a reading. See MIN_LOUDNESS_BLOCK_MS for the measurement and the five
  // assets it affects. Such a row is headlined with peak and RMS from the manifest — the numbers
  // milestone 1 asserted exactly on the encoded file — and the table says what it is showing.
  const tooShortForLoudness = durationMs < MIN_LOUDNESS_BLOCK_MS;
  const loudnessIsSentinel = Math.abs(loudness.integratedLufs - LOUDNESS_SENTINEL_LUFS) < 1e-9;
  const measurableLoudness = !tooShortForLoudness && !loudnessIsSentinel;

  // The manifest's own decoded peak/RMS. Not re-decoded here: `assets:check` re-encodes every SFX
  // and byte-compares it, so the numbers are already gated; what this module adds is a second,
  // independent reading of the *container* (duration, rate, channels) and of loudness where a
  // loudness reading exists.
  const peakDbfs = Number.isFinite(output.meta.encodedPeakDbfs) ? output.meta.encodedPeakDbfs : loudness.truePeakDbtp;
  const rmsDbfs = Number.isFinite(output.meta.encodedRmsDbfs) ? output.meta.encodedRmsDbfs : null;

  return {
    measure: 'audio',
    durationMs,
    size: durationMs >= 1000 ? `${(durationMs / 1000).toFixed(2)} s` : `${durationMs.toFixed(1)} ms`,
    // Reported as measured, always, so the JSON never hides a number the meter did produce — the
    // sentinel is recorded and labelled rather than dropped.
    loudnessLufs: loudness.integratedLufs,
    loudnessMeasurable: measurableLoudness,
    loudnessNote: measurableLoudness
      ? null
      : tooShortForLoudness
        ? `below the ${MIN_LOUDNESS_BLOCK_MS} ms R128 gating block, so integrated loudness is the meter's floor, not a reading`
        : 'the meter reported its no-eligible-block floor; the gated material is below the absolute gate',
    truePeakDbtp: loudness.truePeakDbtp,
    loudnessRangeLu: loudness.loudnessRangeLu,
    peakDbfs,
    rmsDbfs,
    sampleRate: probe.stream.sample_rate,
    channels: probe.stream.channels,
    codec: probe.stream.codec_name,
    containerDurationTs: probe.stream.duration_ts,
    declaredLengthSamples: output.meta.lengthSamples ?? null,
    containerFrameDelta: Number.isInteger(output.meta.lengthSamples)
      ? probe.stream.duration_ts - output.meta.lengthSamples
      : null,
    bpm: output.meta.bpm ?? null,
    sections: output.meta.sectionNames ?? null,
    // What a reader compares first. Audio over one gating block is headlined by its loudness; a
    // one-shot is headlined by its peak, because that is the number its designer judges.
    figure: measurableLoudness
      ? `${loudness.integratedLufs.toFixed(1)} LUFS`
      : `peak ${peakDbfs.toFixed(1)} dBFS`,
    figureDetail: measurableLoudness
      ? `true peak ${loudness.truePeakDbtp.toFixed(1)} dBTP`
      : rmsDbfs === null
        ? `true peak ${loudness.truePeakDbtp.toFixed(1)} dBTP`
        : `RMS ${rmsDbfs.toFixed(1)} dBFS · true peak ${loudness.truePeakDbtp.toFixed(1)} dBTP`,
  };
}

// A JSON row. No dimensions and no hue; what matters is that it parses, that its schema version
// is the one the manifest declares, and — for an events document — how many events phase 4 will
// be aligning to.
function measureJson(file, output, assetPath) {
  const document = readJsonFile(file, assetPath);
  if (Number.isInteger(output.meta.schemaVersion)) {
    assertEqual(document.schemaVersion, output.meta.schemaVersion, assetPath, 'schemaVersion against the manifest');
  }
  if (Number.isInteger(output.meta.eventCount)) {
    assertEqual(document.events?.length ?? document.eventCount, output.meta.eventCount, assetPath, 'event count');
  }

  let summary = `schema ${document.schemaVersion}`;
  if (Array.isArray(document.events)) summary = `schema ${document.schemaVersion} · ${document.events.length} events`;
  else if (document.skins) summary = `schema ${document.schemaVersion} · ${Object.keys(document.skins).length} skins`;
  else if (Array.isArray(document.sections)) summary = `schema ${document.schemaVersion} · ${document.sections.length} sections`;

  return {
    measure: 'json',
    size: summary,
    figure: '—',
    figureDetail: 'interchange document, no visual or audible surface',
  };
}

// One row, dispatching on the output's kind and its file extension. Extension first, because a
// `.json` is never an image no matter what kind its step declared.
function measureOutput(file, output, assetPath) {
  const extension = path.extname(output.path);
  if (extension === '.png') return measureImage(file, output, assetPath);
  if (extension === '.m4a') return measureAudio(file, output, assetPath);
  if (extension === '.json') return measureJson(file, output, assetPath);
  throw new AssetAssertionError(assetPath, `the review packet has no measurement for a "${extension}" file`);
}

// ---------------------------------------------------------------------------
// The song measurements, which are the reason this is worth doing
// ---------------------------------------------------------------------------

// The three numbers milestone 3's cross-checks produce, attached to a song's row so a rejected
// song's evidence sits beside its verdict. ~3 s per song, measured.
//
// This is not a gate — the build already gates all of it, and re-failing here would report one
// problem twice. It is recorded so `asset-review.md` can print the fingerprint *beside* the
// blank verdict, which is what the phase plan's risk 4 asks for: the measurement cannot replace
// the ear, but a reader should see both at once.
function songDetail({ audioPath, eventsPath, metaPath, id }) {
  const measurement = measureSong({ id, audioPath, eventsPath, metaPath, isLoop: id === 'menu-loop' });
  return {
    bpm: measurement.bpm,
    seconds: Number(measurement.seconds.toFixed(3)),
    sectionNames: measurement.sectionNames,
    breakSection: measurement.breakSection,
    eventCount: measurement.eventCount,
    onsetPrecision: Number((measurement.strongPrecision * 100).toFixed(1)),
    onsetStrongWithin: measurement.strongWithin,
    onsetStrongPeaks: measurement.strongPeaks,
    onsetRecall: Number((measurement.recall * 100).toFixed(1)),
    onsetUngated: Number((measurement.ungatedPrecision * 100).toFixed(1)),
    detectedOnsets: measurement.detectedOnsets,
    centroidHz: Number(measurement.centroidHz.toFixed(1)),
    transientDensity: Number(measurement.transientDensity.toFixed(3)),
    eventDensity: Number(measurement.eventDensity.toFixed(3)),
    bandFractions: measurement.bandFractions.map(value => Number(value.toFixed(4))),
    bandNames: measurement.bandNames,
    seamStepRms: Number(measurement.seam.stepRms.toFixed(3)),
    tailSilentMs: Number(measurement.seam.tailSilentMs.toFixed(2)),
  };
}

// A step's outputs by kind, so a song's three files can be found from its audio row without
// guessing at file names.
function outputsByKind(step) {
  const byKind = new Map();
  for (const output of step.outputs) {
    if (byKind.has(output.kind)) {
      throw new AssetAssertionError(
        output.path,
        `step "${step.id}" has two outputs of kind "${output.kind}" — the review packet finds a song's ` +
          'companion files by kind, so a duplicate makes that lookup ambiguous',
      );
    }
    byKind.set(output.kind, output);
  }
  return byKind;
}

// ---------------------------------------------------------------------------
// The row set
// ---------------------------------------------------------------------------

// Builds every row. Rows are sorted by path so `review.json` is stable, and the sort is on the
// POSIX path string rather than a locale collation so it cannot differ by machine.
//
// `measureAudio: false` skips the ~3 s-per-song fingerprint pass — used by `--review-check`,
// which compares the committed packet's text rather than regenerating its measurements.
export function buildRows({ manifest, assetsDir, measureAudio = true }) {
  const rows = [];
  const songs = [];
  let reviewableBytes = 0;
  let evidenceBytes = 0;

  for (const step of manifest.steps) {
    const byKind = outputsByKind(step);
    for (const output of step.outputs) {
      const file = path.join(assetsDir, output.path);
      const assetPath = `lyra/assets/${output.path}`;
      let stat;
      try {
        stat = statSync(file);
      } catch (error) {
        throw new AssetAssertionError(assetPath, `is in the manifest but not on disk, so the packet cannot cover it`);
      }
      // The manifest's byte count, checked against the filesystem's. This is the cheapest and
      // most direct "the committed asset is the generated asset" reading the packet can take.
      assertEqual(stat.size, output.bytes, assetPath, 'file size against the manifest');

      const evidence = isEvidence(output);
      if (evidence) evidenceBytes += output.bytes;
      else reviewableBytes += output.bytes;

      const measured = measureOutput(file, output, assetPath);

      const row = {
        path: output.path,
        kind: output.kind,
        step: step.id,
        bytes: output.bytes,
        sha256Prefix: sha256File(file).slice(0, 16),
        evidence,
        ...measured,
      };

      // A song's companion files are found through its audio output, which is the one that
      // carries the timing record.
      if (!evidence && output.kind === 'song-audio') {
        const events = byKind.get('song-events');
        const meta = byKind.get('song-meta');
        assert(
          events && meta,
          assetPath,
          'a song audio output has no sibling events/meta output — the packet cannot measure its onsets',
        );
        row.songId = output.meta.songId ?? step.id.replace(/^(song|bgm)\//, '');
        if (measureAudio) {
          row.audio = songDetail({
            audioPath: file,
            eventsPath: path.join(assetsDir, events.path),
            metaPath: path.join(assetsDir, meta.path),
            id: row.songId,
          });
          songs.push(row.songId);
        }
      }

      // Every reviewable row gets a verdict cell, empty. This is the field a person fills and
      // the field the milestone's gate requires to be blank.
      if (!evidence) row.verdict = null;

      rows.push(row);
    }
  }

  rows.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  // The song order the synth and Song Select use, asserted against what the packet found, so a
  // song that dropped out of the pipeline is a finding rather than a shorter table.
  if (measureAudio) {
    for (const songId of SONG_ORDER) {
      assert(
        songs.includes(songId),
        'lyra/assets/review/review.json',
        `the packet has no measured row for song "${songId}" — every song in SONG_ORDER must appear`,
      );
    }
  }

  return {
    rows,
    songIds: songs,
    totals: {
      outputs: rows.length,
      reviewable: rows.filter(row => !row.evidence).length,
      evidence: rows.filter(row => row.evidence).length,
      reviewableBytes,
      evidenceBytes,
      bytes: reviewableBytes + evidenceBytes,
    },
  };
}

// ---------------------------------------------------------------------------
// The coverage assertion
// ---------------------------------------------------------------------------

// Every manifest output that is not itself a review figure is named exactly once. Written as a
// symmetric difference rather than a "for each expected, is it present" loop, because the other
// direction — a row naming an asset the manifest does not list, which is what a hand-edited
// packet looks like — is the failure a one-sided check would miss.
export function assertReviewCoverage({ rows, manifest }) {
  const expected = new Set();
  for (const step of manifest.steps) {
    for (const output of step.outputs) {
      if (!isEvidence(output)) expected.add(output.path);
    }
  }

  const seen = new Map();
  for (const row of rows) {
    if (row.evidence) continue;
    if (seen.has(row.path)) {
      throw new AssetAssertionError(
        row.path,
        `is named ${seen.get(row.path) + 1} times in the packet — every asset under review must appear exactly once`,
      );
    }
    seen.set(row.path, 1);
  }

  const missing = [...expected].filter(assetPath => !seen.has(assetPath)).sort();
  const extra = [...seen.keys()].filter(assetPath => !expected.has(assetPath)).sort();

  if (missing.length > 0 || extra.length > 0) {
    const parts = [];
    if (missing.length > 0) parts.push(`${missing.length} manifest output(s) have no row: ${missing.join(', ')}`);
    if (extra.length > 0) parts.push(`${extra.length} row(s) name an asset the manifest does not list: ${extra.join(', ')}`);
    throw new AssetAssertionError('lyra/assets/review/review.json', parts.join('; '));
  }

  return {
    covered: expected.size,
    // The definition, echoed so `--review-check` prints it rather than leaving a reader to
    // wonder whether the review figures were quietly skipped.
    rule: `every manifest output whose kind does not start with "${EVIDENCE_KIND_PREFIX}"`,
    excluded: rows.filter(row => row.evidence).map(row => row.path).sort(),
  };
}

// A verdict cell that is non-null means a person has judged this asset. The milestone's gate is
// `assertCommittedVerdictsBlank` in `documents.mjs`, because that one reads the **committed
// document** — a row set this process just built is always blank, so gating on it would prove
// nothing about the file on disk. There is deliberately no second implementation here: one gate,
// on the bytes that ship.
