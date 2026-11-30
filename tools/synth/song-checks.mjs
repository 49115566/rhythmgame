// The two machine checks milestone 3 puts in place of an ear, plus the decoded-file
// seam measurement.
//
// ## What these can and cannot prove
//
// **Onset alignment** is the tight one and it is genuinely meaningful: decode the
// delivered `.m4a`, detect transients with spectral flux, and require each **strong**
// detected onset to sit within ±5 ms of a declared onset from `events.json`. Since
// `events.json` *is* the array that generated the audio, a pass says the codec and the
// mixer have not moved an event; a fail says something in the chain did.
//
// It is asserted as **precision on the strongest N peaks**, not as an ungated pass rate,
// and that is a measured decision rather than a convenience. Measured on the delivered
// files with the front end in `lib/spectral.mjs`, per song:
//
//   ungated (all detected peaks)   33.0% (Neon)  34.6% (Bloom)  63.0% (Overclock)  38.1% (Pixel)
//   strongest 64 peaks            100.0%         100.0%         100.0%              100.0%
//
// An ungated detector fires on every pad swell and every hat's noise, and most of those
// are not *declared* as separate onsets — measuring that would be measuring the
// detector's sensitivity, not the song's alignment. The milestone's own wording is "each
// detected **strong** onset", which is this gate. The ungated figure is printed beside it
// so a regression shows as a falling number rather than a binary.
//
// (The first version of this check summed spectral flux over every frequency bin and
// reached 96.9% on the strongest peaks — 3 misses in Overclock, 2 in Pixel Heart. The
// waveform showed those transients perfectly aligned, so the detector was wrong: a bass
// swell could out-rank a snare's attack within the same peak-picking neighbourhood. See
// the header of `lib/spectral.mjs` for the fix and the evidence it is a fix rather than a
// loosened threshold.)
//
// **A global BPM estimator is not a check**, and is deliberately absent: measured, a
// naive autocorrelation detector read 168 BPM material as 165.4 (0.2–2.6 BPM of error),
// which is far too loose to gate §3.3's tempo table. Tempo is asserted by construction —
// an integer-sample clock, a definition that states the BPM, and a per-song geometry
// assertion that every section boundary equals `round(bars × 4 × samplesPerBeat)`.
//
// **Genre distinctness** catches the realistic failure — "all four songs came out as the
// same pad at a different tempo" — and nothing more. It cannot prove a song sounds like
// J-pop; that is the listen step in milestone 7, and the fingerprint belongs *beside*
// that verdict, not instead of it.
//
// **The seam** is measured here as well as in `song-render.mjs`, but for a different
// reason: there it gates the generator's float buffer, here it records what survived the
// encoder. A codec-introduced click is visible as a number instead of being invisible.

import { readFileSync } from 'node:fs';

import { AssetAssertionError, assert, describe } from '../lib/assert.mjs';
import { decodeToF32, measureBandRms, probeJson } from '../lib/ffmpeg.mjs';
import {
  ONSET_GATE_PEAKS,
  ONSET_HOP,
  ONSET_WINDOW,
  detectOnsets,
  onsetDensity,
  spectralFlux,
  strongestOnsets,
} from '../lib/spectral.mjs';
import { SEAM_LOOP_TAIL_WINDOW_MS, measureSeam } from './song-render.mjs';

// ±5 ms at 44.1 kHz. The milestone's number, not a tuned one.
export const ONSET_WINDOW_SAMPLES = Math.round(44100 * 0.005);

// The four bands the fingerprint splits into, in Hz. Chosen to separate the things a
// genre brief actually names: sub/kick weight (0–200), the body where a bass and a
// snare live (200–1000), the midrange where a lead and a chord sit (1000–4000), and the
// "air" a hat and a chip's noise channel occupy (4000+).
export const FINGERPRINT_BANDS = [
  { name: 'sub', lowHz: 0, highHz: 200 },
  { name: 'body', lowHz: 200, highHz: 1000 },
  { name: 'mid', lowHz: 1000, highHz: 4000 },
  { name: 'air', lowHz: 4000, highHz: null },
];

// Voices whose onsets are transients, for the recall figure. Pads are excluded and the
// reason is measured: on Neon Skyline `chordPad` recall is 53% because a pad's onset is
// a swell, not a transient — several overlapping pad notes produce one flux peak, and
// the others are correctly not detected. Gating pad recall would gate the detector's
// inability to hear something that is not there.
const TRANSIENT_VOICES = new Set(['kick', 'snare', 'hat', 'bass', 'lead', 'voxChop']);

// The recall bar. Recall is **printed** and gated only loosely, because it measures the
// detector's sensitivity as much as the song's alignment: a nearly-continuous 16th-note
// arpeggio at 174 BPM has 86 ms between notes and every one of them is real, so the
// detector legitimately merges some of them. Measured at the front end in
// `lib/spectral.mjs`, per song, over transient voices:
//
//   Neon Skyline 97%   Bloom Theory 99%   Overclock 84%   Pixel Heart 95%
//
// Overclock is the low one and it is the arrangement's fault, not the alignment's: its
// missed onsets are spread evenly through every section with no other event within 9 ms,
// which is the signature of an unresolvable density rather than of drift. The floor is
// therefore 0.75 — under the worst measured song, and still far above what a real
// misalignment or a wrong sample rate would produce (a one-frame clock error drops it to
// near zero). Precision on the strongest peaks, not this, is the gate.
export const MIN_TRANSIENT_RECALL = 0.75;

// ---------------------------------------------------------------------------
// Measuring one song
// ---------------------------------------------------------------------------

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

// Decodes the delivered file once and derives everything the two checks need from that
// single decode and single flux pass. The bands are separate ffmpeg calls because astats
// works on the container, not on a buffer, and they are the expensive part (~1.6 s).
//
// The decode is truncated to the declared `lengthSamples`: AAC decoding returns ~160
// extra frames of trailing padding, and letting those into the measurement would read
// encoder padding as signal.
export function measureSong({ id, audioPath, eventsPath, metaPath, isLoop = false }) {
  const meta = readJson(metaPath);
  const events = readJson(eventsPath);
  const lengthSamples = meta.schema.lengthSamples;

  const decoded = decodeToF32(audioPath, { channels: 2 });
  const channels = decoded.channels.map(channel =>
    channel.length > lengthSamples ? channel.subarray(0, lengthSamples) : channel,
  );
  assert(
    channels[0].length === lengthSamples,
    id,
    `decoded stream is ${channels[0].length} frames but the container declares ${lengthSamples}`,
  );

  const analysis = spectralFlux(channels, 44100, { size: ONSET_WINDOW, hop: ONSET_HOP });
  const onsets = detectOnsets(analysis, 44100);

  // The declared onsets, sorted for binary search, and with their voice kept so recall
  // can be computed per family.
  const declared = events.events
    .map(event => ({ sample: event.sample, voice: event.voice }))
    .sort((a, b) => a.sample - b.sample);
  const declaredSamples = declared.map(event => event.sample);

  const nearestDeclared = sample => {
    let low = 0;
    let high = declaredSamples.length - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (declaredSamples[mid] < sample) low = mid + 1;
      else high = mid;
    }
    let best = Math.abs(declaredSamples[low] - sample);
    if (low > 0) best = Math.min(best, Math.abs(declaredSamples[low - 1] - sample));
    return best;
  };

  // Precision, gated: the strongest peaks must each be near a declared onset.
  const strong = strongestOnsets(onsets, ONSET_GATE_PEAKS);
  const strongWithin = strong.filter(onset => nearestDeclared(onset.sample) <= ONSET_WINDOW_SAMPLES).length;
  // The same figure ungated, for the record only — see this file's header for why it is
  // not the gate.
  const allWithin = onsets.filter(onset => nearestDeclared(onset.sample) <= ONSET_WINDOW_SAMPLES).length;

  // Recall, printed: for each transient voice, what fraction of its declared onsets had
  // a detected peak within the window.
  const byVoice = new Map();
  for (const event of declared) {
    if (!TRANSIENT_VOICES.has(event.voice)) continue;
    if (!byVoice.has(event.voice)) byVoice.set(event.voice, { total: 0, hit: 0 });
    byVoice.get(event.voice).total += 1;
  }
  if (onsets.length > 0) {
    const sorted = onsets.map(onset => onset.sample).sort((a, b) => a - b);
    const nearestDetected = sample => {
      let low = 0;
      let high = sorted.length - 1;
      while (low < high) {
        const mid = (low + high) >> 1;
        if (sorted[mid] < sample) low = mid + 1;
        else high = mid;
      }
      let best = Math.abs(sorted[low] - sample);
      if (low > 0) best = Math.min(best, Math.abs(sorted[low - 1] - sample));
      return best;
    };
    for (const event of declared) {
      const bucket = byVoice.get(event.voice);
      if (!bucket) continue;
      if (nearestDetected(event.sample) <= ONSET_WINDOW_SAMPLES) bucket.hit += 1;
    }
  }
  const recallByVoice = {};
  let recallHit = 0;
  let recallTotal = 0;
  for (const [voice, bucket] of [...byVoice].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    recallByVoice[voice] = bucket.total > 0 ? bucket.hit / bucket.total : 0;
    recallHit += bucket.hit;
    recallTotal += bucket.total;
  }
  const recall = recallTotal > 0 ? recallHit / recallTotal : 0;

  // The bands, in dBFS, converted to a linear energy share of the four bands so the
  // fingerprint is a distribution rather than four arbitrary levels. Normalising to
  // *each other* rather than to the file's total RMS is what makes a quiet song and a
  // loud song with the same timbre compare equal.
  const bandDbs = FINGERPRINT_BANDS.map(band => measureBandRms(audioPath, { lowHz: band.lowHz, highHz: band.highHz }).rmsDb);
  const bandPowers = bandDbs.map(db => (Number.isFinite(db) ? 10 ** (db / 10) : 0));
  const bandTotal = bandPowers.reduce((sum, power) => sum + power, 0);
  assert(bandTotal > 0, id, 'every fingerprint band is silent — the file has no measurable signal');
  const bandFractions = bandPowers.map(power => power / bandTotal);

  const density = onsetDensity(onsets, lengthSamples, 44100);
  const seconds = lengthSamples / 44100;
  const eventDensity = events.events.length / seconds;

  // The seam, on the decoded file. For a song this only has to be small; for a loop the
  // same relative predicate as the render's applies, because the codec is what phase 5
  // will actually loop.
  const seam = measureSeam(channels);

  return {
    id,
    isLoop,
    lengthSamples,
    seconds,
    bpm: meta.schema.bpm,
    sectionNames: meta.schema.sectionOrder,
    breakSection: meta.breakSection,
    loop: meta.loop,
    eventCount: events.events.length,
    // alignment
    detectedOnsets: onsets.length,
    strongPeaks: strong.length,
    strongWithin,
    strongPrecision: strong.length > 0 ? strongWithin / strong.length : 0,
    ungatedPrecision: onsets.length > 0 ? allWithin / onsets.length : 0,
    recall,
    recallByVoice,
    // fingerprint
    bandDbs,
    bandFractions,
    bandNames: FINGERPRINT_BANDS.map(band => band.name),
    transientDensity: density.density,
    meanIntervalMs: density.intervalMs,
    eventDensity,
    centroidHz: analysis.centroidHz,
    // seam
    seam,
    containerDurationTs: probeJson(audioPath).stream.duration_ts,
  };
}

// ---------------------------------------------------------------------------
// Check 1: onset alignment
// ---------------------------------------------------------------------------

// Precision on the strongest peaks is the gate. Recall is returned as lines so the build
// prints it and a regression is visible as a number moving, and it is gated at a much
// lower bar because a dense arrangement legitimately produces overlapping transients.
export function assertOnsetAlignment(measurement) {
  const { id } = measurement;
  assert(
    measurement.strongPeaks >= ONSET_GATE_PEAKS,
    id,
    `only ${measurement.strongPeaks} onsets were detected; the gate needs ${ONSET_GATE_PEAKS} strong ` +
      'peaks, and too few means the detector found almost nothing rather than that the song is aligned',
  );
  assert(
    measurement.strongPrecision >= 1,
    id,
    `${measurement.strongWithin}/${measurement.strongPeaks} of the strongest detected onsets are within ` +
      `±5 ms (${ONSET_WINDOW_SAMPLES} samples) of a declared onset; the gate is all of them. The strongest ` +
      'peaks are the ones a chart will place notes on, so one of them landing off the grid is a real ' +
      'misalignment rather than detector noise',
  );
  assert(
    measurement.recall >= MIN_TRANSIENT_RECALL,
    id,
    `only ${(measurement.recall * 100).toFixed(1)}% of declared transient onsets have a detected peak ` +
      `within ±5 ms (floor ${(MIN_TRANSIENT_RECALL * 100).toFixed(0)}%); per voice ` +
      Object.entries(measurement.recallByVoice)
        .map(([voice, value]) => `${voice} ${(value * 100).toFixed(1)}%`)
        .join(', '),
  );

  return [onsetLine(measurement)];
}

// The menu loop's onset numbers, recorded and printed but **not gated**. Said plainly
// because it is a deliberate asymmetry and not an oversight:
//
// The onset gate's premise is "each detected strong onset corresponds to a declared
// onset" — true for a song, where the arrangement is dense with transients, and false
// for this loop by design. The loop is 20 s of sustained pads and a sparse triangle
// melody: 30 declared events in the whole file, and the detector's strongest flux peaks
// are pad swells, which are correctly not declared as onsets. Gating it would either
// fail on purpose or force the gate down until it stopped meaning anything. The loop's
// actual requirement — sample-exact looping — is `assertDecodedSeam` and the loop-point
// assertions, and those are gated.
export function recordOnsetAlignment(measurement) {
  return [onsetLine(measurement)];
}

function onsetLine(measurement) {
  return (
    `  ${measurement.id.padEnd(22)} precision ${measurement.strongWithin}/${measurement.strongPeaks} strong peaks within ±5 ms` +
    `  (${(measurement.strongPrecision * 100).toFixed(1)}%),  recall ` +
    `${(measurement.recall * 100).toFixed(1)}% of transient onsets` +
    `  [ungated ${(measurement.ungatedPrecision * 100).toFixed(1)}% of ${measurement.detectedOnsets}]`
  );
}

// ---------------------------------------------------------------------------
// Check 2: genre distinctness
// ---------------------------------------------------------------------------

// The fingerprint vector. Each component is divided by a **fixed** reference scale
// rather than normalised across the set, so two identical songs measure a distance of
// exactly 0 — a set-relative normalisation would manufacture separation by construction,
// which is the one thing this check must not do.
export const FINGERPRINT_SCALES = {
  bandFraction: 0.25, // a quarter of the energy moving from one band to another = 1.0
  centroidOctaves: 1, // one octave of brightness = 1.0
  transientDensity: 5, // five onsets per second = 1.0
  eventDensity: 5, // five declared events per second = 1.0
  meanIntervalMs: 500, // half a second of mean inter-onset interval = 1.0
};

export function fingerprintVector(measurement) {
  return [
    ...measurement.bandFractions.map(fraction => fraction / FINGERPRINT_SCALES.bandFraction),
    Math.log2(measurement.centroidHz / 100) / FINGERPRINT_SCALES.centroidOctaves,
    measurement.transientDensity / FINGERPRINT_SCALES.transientDensity,
    measurement.eventDensity / FINGERPRINT_SCALES.eventDensity,
    (measurement.meanIntervalMs / 1000) / (FINGERPRINT_SCALES.meanIntervalMs / 1000),
  ];
}

// RMS distance, so the number reads as "an average difference of X in these units"
// rather than growing with the number of dimensions.
export function fingerprintDistance(a, b) {
  const va = fingerprintVector(a);
  const vb = fingerprintVector(b);
  let sum = 0;
  for (let i = 0; i < va.length; i += 1) {
    const delta = va[i] - vb[i];
    sum += delta * delta;
  }
  return Math.sqrt(sum / va.length);
}

// The gate. This number could not be chosen before the four songs existed, so it was set
// **after** measuring them, and it is a documented fraction of the smallest observed
// distance rather than a round number someone liked. Measured pairwise distances on the
// four finished songs:
//
//   neon vs bloom 0.670   neon vs overclock 0.677   bloom vs overclock 0.681
//   neon vs pixel 0.751   bloom vs pixel    1.024   overclock vs pixel  1.094
//
// The smallest is 0.670 (Neon Skyline vs Bloom Theory — the two that share a pad-led,
// four-chords-and-a-melody shape, so it is the right pair to be closest). The gate is set
// at just over **half** of it, 0.35: a pair of songs that converged toward each other by
// 2× would fail, which is exactly the "same pad at a different tempo" failure, while the
// real margin above the gate is 1.9×. The measurement is deterministic on fixed input
// bytes (ffmpeg band RMS is stable to six decimals and the rest is Node arithmetic over
// the decoded PCM), so the headroom does not need to absorb run-to-run noise — only a
// different ffmpeg build's band filters.
export const MIN_FINGERPRINT_DISTANCE = 0.35;
// The menu loop is not a genre, so it makes a weaker claim than the songs: it must not be
// a duplicate of any of them. Measured, its closest song is Neon Skyline at 1.999 — the
// loop really is a different thing, since it is a sustained pad bed at 84 BPM. The gate is
// half that, same rule as above.
export const MIN_BGM_DISTANCE = 1.0;

export function assertGenreDistinctness(measurements) {
  const songs = measurements.filter(measurement => !measurement.isLoop);
  if (songs.length < 2) return [];

  const lines = [];
  let smallest = Infinity;
  let smallestPair = null;
  for (let i = 0; i < songs.length; i += 1) {
    for (let j = i + 1; j < songs.length; j += 1) {
      const distance = fingerprintDistance(songs[i], songs[j]);
      if (distance < smallest) {
        smallest = distance;
        smallestPair = [songs[i].id, songs[j].id];
      }
      lines.push({
        pair: `${songs[i].id} vs ${songs[j].id}`,
        distance,
      });
    }
  }

  if (!(smallest >= MIN_FINGERPRINT_DISTANCE)) {
    throw new AssetAssertionError(
      smallestPair.join(' vs '),
      `fingerprint distance ${describe(smallest)} is below the gate ${MIN_FINGERPRINT_DISTANCE}; these two ` +
        'songs have converged in band balance, brightness, transient rate and event density — the realistic ' +
        '"same pad at a different tempo" failure. Change the arrangement, not the threshold',
    );
  }

  const loopLines = [];
  for (const loop of measurements.filter(measurement => measurement.isLoop)) {
    for (const song of songs) {
      const distance = fingerprintDistance(loop, song);
      if (!(distance >= MIN_BGM_DISTANCE)) {
        throw new AssetAssertionError(
          `${loop.id} vs ${song.id}`,
          `the menu loop's fingerprint distance ${describe(distance)} is below the gate ${MIN_BGM_DISTANCE}; ` +
            'the loop is a duplicate of a song rather than its own asset',
        );
      }
      loopLines.push({ pair: `${loop.id} vs ${song.id}`, distance });
    }
  }

  return { lines, loopLines, smallest, smallestPair };
}

// The decoded-loop seam gate, measured through the encoder rather than assumed from the
// render's. AAC reconstructs in 1024-sample MDCT frames, so the last frame of an
// 882,000-sample file is a partial one and its windowing smears the final few samples:
// the render's 0.417× seam step decodes at 6.178×. That is the codec, not the generator,
// so a gate at the render's 3× would fail a correct file.
//
// Three-way control, all encoded identically at 160k and decoded back:
//
//   shipped (folded)      6.178 × derivative RMS   ← what is acceptable
//   200 ms fade-to-silence 18.678 ×                ← the "hole at the seam" defect
//   truncated, no fold    24.634 ×                 ← the "click at the seam" defect
//
// The gate at 12× sits 1.9× above the shipped file and 1.6× below the nearer defect, and
// neither defect can pass it with a little measurement noise. The tail floor below is the
// independent second guard, and it is the one that catches a fade that happens to be
// smooth enough to keep the derivative small.
export const DECODED_LOOP_SEAM_LIMIT = 12;
export const DECODED_LOOP_TAIL_FLOOR_DB = -12;
export function assertDecodedSeam(measurement) {
  const { id, seam, isLoop } = measurement;
  if (isLoop) {
    assert(
      seam.stepRms <= DECODED_LOOP_SEAM_LIMIT,
      id,
      `the decoded loop's seam step is ${describe(seam.stepRms)} × its derivative RMS (limit ` +
        `${DECODED_LOOP_SEAM_LIMIT}); the encoder has turned the loop point into a click. Measured ` +
        'through the same encoder: a correct fold 6.178×, a fade-to-silence 18.678×, a truncated tail ' +
        '24.634× — this number is between the real thing and both defects',
    );
    assert(
      seam.tailSilentMs < 2,
      id,
      `the decoded loop's last ${describe(seam.tailSilentMs)} ms are below −60 dB re RMS — a gap on repeat`,
    );
    assert(
      seam.tailDb >= DECODED_LOOP_TAIL_FLOOR_DB,
      id,
      `the decoded loop's final ${SEAM_LOOP_TAIL_WINDOW_MS} ms sit ${describe(seam.tailDb)} dB below its RMS ` +
        `(floor ${DECODED_LOOP_TAIL_FLOOR_DB}): the loop fades out before it wraps, which is a hole`,
    );
  } else {
    // Loose on purpose: AAC's own ringing around a hard edge is not the generator's
    // fault, so this only catches a delivered file that is audibly wrong (a full-scale
    // step), and the number is recorded regardless.
    assert(
      seam.amplitudeJumpRms <= 1e-2,
      id,
      `the decoded file's last sample is ${describe(seam.amplitudeJumpRms)} × RMS from its first; the ` +
        'encoder has introduced an edge click',
    );
  }
  return [
    `  ${id.padEnd(22)} seam step ${seam.stepRms.toFixed(3)} × derivative RMS` +
      `  tail ${Number.isFinite(seam.tailDb) ? `${seam.tailDb.toFixed(1)} dB` : '-inf'}` +
      `  silent ${seam.tailSilentMs.toFixed(1)} ms`,
  ];
}
