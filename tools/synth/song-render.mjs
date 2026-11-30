// Turns a song definition into the three files it delivers:
//
//   <id>.m4a         the audio, loudness-normalised and true-peak limited
//   <id>.meta.json   BPM, sample rate, exact sample count, section boundaries
//   <id>.events.json every onset with its integer sample index
//
// plus the intermediate WAV, which exists only between the render and the encode and
// is deleted in a `finally` — intermediate PCM must never enter the tree.
//
// ## Why this file does not reuse the SFX encode path's assertions
//
// Milestone 1 asserts the container frame count *exactly* and the pre-encode peak
// *exactly* at −3 dBFS. Neither survives a 51-second song, and I measured both limits
// rather than assuming them:
//
// 1. **`loudnorm` in the filter graph breaks the frame contract.** A 2,268,000-frame
//    WAV encoded through `loudnorm=I=-14:TP=-2` came back with `duration_ts` 2,271,150
//    — +3,150 frames, +71 ms. Milestone 1 asserts equality, so such a song fails the
//    build; if the assertion were loosened instead, the ±71 ms would be a real
//    chart-alignment bug. One-pass `loudnorm` also *missed its own target* on peaky
//    material (−16.59 LUFS for −14, encoded true peak +0.7 dBFS), because it silently
//    falls back to dynamic mode.
//
//    So loudness normalisation is done here, in Node, as **one static gain** computed
//    from a measurement, and ffmpeg is given no audio filter at all.
//
// 2. **A 51 s AAC does not encode to an exact frame count.** Measured on ffmpeg 6.1.1:
//    2,268,000 frames in → 2,267,975 out (−25 frames, 0.57 ms). It is content- and
//    bitrate-independent, and the delta varies with the input length in a way I could
//    not model (−25 at +0, −33 at +8, +3 at +16, +7 at +56), so padding the definition
//    to force a match would be a trap that breaks on the next edit. The song path
//    therefore asserts a **declared tolerance** on `duration_ts` and records the actual
//    delta in the manifest, so the claim stays honest: alignment is to `lengthSamples`
//    and to the event indices, not to a container frame count.
//
// 3. **The encoder overshoots true peak by +0.6…+0.9 dB.** A pre-encode −2.0 dBFS
//    became −1.35 dBTP after AAC. So the pre-encode ceiling is −2.0 dBFS and the
//    *encoded* file is measured; that measurement is the gate, not the ceiling.
//
// ## The loop
//
// measure → static gain → re-limit → re-measure, at most three passes, then **fail** if
// integrated loudness is not inside −14 ± 0.5 LUFS or the pre-encode true peak is above
// the ceiling. A near-miss that ships is worse than a build that stops: the plan's whole
// point is that the numbers are measured, not asserted into existence. My first
// look-ahead limiter attempt did not converge at all (it landed at −24 LUFS), which is
// why this is a bounded loop with a hard failure rather than a single calculation.
// Measured on this material the loop converges in two passes.

import { mkdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { AssetAssertionError, assert, assertEqual, assertRange, describe } from '../lib/assert.mjs';
import { measureLoudness, probeJson, encodeAac, SAMPLE_RATE } from '../lib/ffmpeg.mjs';
import { canonicalise, sha256Buffer, sha256File } from '../lib/manifest.mjs';
import { writeWav } from '../lib/wav.mjs';
import { dbToGain, gainToDb, renderSong, softLimitChannels } from './engine.mjs';
import { assertSongStructure, eventsDocument, metaDocument } from './engine.mjs';

// The delivery targets. −14 LUFS integrated and ≤ −1 dBTP are §"Song audio"'s numbers;
// the bands around them are tight enough to be a promise and wide enough that a
// different ffmpeg build's meter reading does not fail an otherwise good song.
export const TARGET_LUFS = -14;
export const LUFS_TOLERANCE = 0.5;
export const MAX_TRUE_PEAK_DBTP = -1.0;

// Pre-encode ceiling. The encoder adds up to +0.9 dB of true peak, so a −2.0 dBFS
// ceiling lands near −1.1 dBTP encoded — inside the −1.0 limit with a little room.
export const PRE_ENCODE_CEILING_DBFS = -2.0;
const LOUDNESS_PASSES = 3;
const ENCODE_ATTEMPTS = 2;

// Gain is snapped to 0.01 dB before it touches a sample. The measurement is stable for a
// given ffmpeg build, but snapping means a meter that reads −15.1001 one run and
// −15.1000 the next cannot change the delivered bytes.
const GAIN_DECIMALS = 2;

// The declared tolerance for the container's frame count, from §"Verification": the
// container duration equals the declared length within 1 ms. 44 frames at 44.1 kHz.
export const CONTAINER_TOLERANCE_SAMPLES = Math.round(SAMPLE_RATE * 0.001);

function snapGain(db) {
  const factor = 10 ** GAIN_DECIMALS;
  return Math.round(db * factor) / factor;
}

function peakOf(channels) {
  let peak = 0;
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i += 1) {
      const magnitude = Math.abs(channel[i]);
      if (magnitude > peak) peak = magnitude;
    }
  }
  return peak;
}

// Applies one static gain and the master limiter, in place, to a copy of the master.
// Gain first, then limit, so the limiter's knee is exercised by the peaks the
// normalisation just created rather than by a mix whose level was accidental.
function applyGainAndLimit(baseChannels, gainDb, ceilingDbfs) {
  const gain = dbToGain(gainDb);
  const channels = baseChannels.map(channel => {
    const out = new Float32Array(channel.length);
    for (let i = 0; i < channel.length; i += 1) out[i] = channel[i] * gain;
    return out;
  });
  const limited = softLimitChannels(channels, { ceilingDbfs, kneeDbfs: Math.min(-6, ceilingDbfs) });
  return { channels, limited };
}

// Resolves the static gain that puts the rendered mix at `TARGET_LUFS`, re-measuring
// after each attempt. Returns the gain, the measurement that justified it and a
// per-pass log so a failure can say *how* it failed rather than only that it did.
function resolveLoudness({ id, baseChannels, wavFile }) {
  const log = [];
  let gainDb = 0;

  for (let pass = 1; pass <= LOUDNESS_PASSES; pass += 1) {
    const { channels, limited } = applyGainAndLimit(baseChannels, gainDb, PRE_ENCODE_CEILING_DBFS);
    writeWav(wavFile, { channels, sampleRate: SAMPLE_RATE });
    const measured = measureLoudness(wavFile);
    const preEncodePeakDbfs = gainToDb(peakOf(channels));

    log.push({
      pass,
      gainDb: Number(gainDb.toFixed(GAIN_DECIMALS)),
      integratedLufs: measured.integratedLufs,
      truePeakDbtp: measured.truePeakDbtp,
      loudnessRangeLu: measured.loudnessRangeLu,
      preEncodePeakDbfs: Number(preEncodePeakDbfs.toFixed(3)),
      limiterSamplesTouched: limited.samplesTouched,
    });

    // The limiter must hold its own ceiling *before* gain is used to chase loudness.
    // If it does not, that is a limiter bug and more gain would only hide it.
    if (measured.truePeakDbtp > PRE_ENCODE_CEILING_DBFS + 0.5) {
      throw new AssetAssertionError(
        id,
        `pre-encode true peak is ${measured.truePeakDbtp} dBTP after pass ${pass}, above the ` +
          `${PRE_ENCODE_CEILING_DBFS} dBFS ceiling the limiter is supposed to hold`,
      );
    }

    const delta = TARGET_LUFS - measured.integratedLufs;
    if (Math.abs(delta) <= LUFS_TOLERANCE) {
      return { gainDb, measured, preEncodePeakDbfs, log };
    }
    gainDb = snapGain(gainDb + delta);
  }

  throw new AssetAssertionError(
    id,
    `integrated loudness did not converge to ${TARGET_LUFS} ±${LUFS_TOLERANCE} LUFS in ` +
      `${LOUDNESS_PASSES} passes: ` +
      log.map(entry => `pass ${entry.pass} ${entry.integratedLufs} LUFS at ${entry.gainDb} dB`).join(', ') +
      '. Refusing to ship a near-miss.',
  );
}

// Encodes the resolved WAV with no audio filter and verifies the delivered file. If the
// *encoded* loudness sits outside the band — which it can, because AAC is lossy and can
// shift a gated measurement — one corrective encode is attempted from the un-gained mix,
// and a second miss fails. Same bounded discipline as above.
function encodeAndVerify({ id, baseChannels, wavFile, m4aFile, gainDb, lengthSamples, bitrate }) {
  const attempts = [];
  let currentGain = gainDb;

  for (let attempt = 1; attempt <= ENCODE_ATTEMPTS; attempt += 1) {
    encodeAac({ input: wavFile, output: m4aFile, bitrate, channels: 2 });
    const probe = probeJson(m4aFile);
    const encoded = measureLoudness(m4aFile);
    const deltaFrames = probe.stream.duration_ts - lengthSamples;

    attempts.push({
      attempt,
      gainDb: currentGain,
      integratedLufs: encoded.integratedLufs,
      truePeakDbtp: encoded.truePeakDbtp,
      durationTs: probe.stream.duration_ts,
      deltaFrames,
    });

    const loudnessOk = Math.abs(TARGET_LUFS - encoded.integratedLufs) <= LUFS_TOLERANCE;
    const peakOk = encoded.truePeakDbtp <= MAX_TRUE_PEAK_DBTP;
    if (loudnessOk && peakOk) {
      return { probe, encoded, deltaFrames, gainDb: currentGain, attempts };
    }
    if (attempt === ENCODE_ATTEMPTS) break;

    // Correct on the encoded measurement, not the pre-encode one: the file is what
    // ships, and the codec's own level shift is part of what the listener hears.
    currentGain = snapGain(currentGain + (TARGET_LUFS - encoded.integratedLufs));
    const { channels: corrected } = applyGainAndLimit(baseChannels, currentGain, PRE_ENCODE_CEILING_DBFS);
    writeWav(wavFile, { channels: corrected, sampleRate: SAMPLE_RATE });
  }

  const last = attempts[attempts.length - 1];
  const why = [];
  if (Math.abs(TARGET_LUFS - last.integratedLufs) > LUFS_TOLERANCE) {
    why.push(`integrated loudness ${last.integratedLufs} LUFS is outside ${TARGET_LUFS} ±${LUFS_TOLERANCE}`);
  }
  if (last.truePeakDbtp > MAX_TRUE_PEAK_DBTP) {
    why.push(`true peak ${last.truePeakDbtp} dBTP is above ${MAX_TRUE_PEAK_DBTP}`);
  }
  throw new AssetAssertionError(
    id,
    `the encoded file misses its target after ${ENCODE_ATTEMPTS} attempts: ${why.join('; ')}`,
  );
}

// Asserts the delivered container. Codec, rate and channels exactly; frame count within
// the declared tolerance, with the actual delta reported rather than merely allowed.
function assertContainer(id, { probe, deltaFrames }, lengthSamples) {
  const { stream } = probe;
  assertEqual(stream.codec_name, 'aac', id, 'encoded codec');
  assertEqual(stream.sample_rate, SAMPLE_RATE, id, 'encoded sample rate');
  assertEqual(stream.channels, 2, id, 'encoded channel count');
  assert(
    Math.abs(deltaFrames) <= CONTAINER_TOLERANCE_SAMPLES,
    id,
    `container duration_ts is ${stream.duration_ts}, ${deltaFrames} frames from the declared ${lengthSamples}; ` +
      `the declared tolerance is ±${CONTAINER_TOLERANCE_SAMPLES} frames (1 ms). The delta is measured, not ` +
      'assumed, because a 51 s AAC does not encode to an exact frame count — see this file\'s header.',
  );
  assert(
    stream.duration_ts > 0 && Number.isFinite(stream.duration),
    id,
    `container reports no usable duration (duration_ts ${describe(stream.duration_ts)}, duration ${describe(stream.duration)})`,
  );
}

// Writes one JSON output with the pipeline's canonical formatting: every float rounded
// through `canonicalise`, exactly one trailing newline, so a rebuild is byte-identical.
function jsonBuffer(document) {
  return Buffer.from(`${JSON.stringify(canonicalise(document), null, 2)}\n`, 'utf8');
}

function writeJsonOutput(file, document) {
  const buffer = jsonBuffer(document);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, buffer);
  return { bytes: buffer.length, sha256: sha256Buffer(buffer) };
}

// ---------------------------------------------------------------------------
// The step
// ---------------------------------------------------------------------------

// Builds the orchestrator's step descriptor for one song.
//
// `render({ tempDir, outDir })` returns **three** outputs — the audio, the events and
// the meta — so the orchestrator writes the manifest from a list without knowing how
// many files a step delivers. `outDir` is the asset root for a build and a scratch
// directory for `--check`, which is what lets a check render without overwriting the
// committed asset it is comparing against.
export function songStep({ definition, bitrate = '160k' }) {
  const id = definition.id;
  const stem = definition.id.replace(/^song\//, '');
  const outputPath = `audio/songs/${stem}.m4a`;
  const eventsPath = `audio/songs/${stem}.events.json`;
  const metaPath = `audio/songs/${stem}.meta.json`;

  return {
    id,
    kind: 'song',
    outputPath,
    bitrate,
    channels: 2,
    // The paths this step delivers. Declared statically so `--clean`, the usage text and
    // the manifest's completeness check can see them without rendering anything. A
    // single-output step only declares `outputPath`; a song delivers three files.
    declaredPaths: [outputPath, eventsPath, metaPath],

    // Per-step declaration of the encode contract. Milestone 1's SFX steps declare none
    // of this and keep the orchestrator's defaults, so their behaviour cannot move.
    audio: {
      // `normalised` rather than `exact`: the pre-encode peak is a limiter ceiling, not a
      // fixed −3 dBFS, and the *encoded* loudness is the assertion.
      peakPolicy: 'normalised',
      maxBytes: 2 * 1024 * 1024,
      durationToleranceSamples: CONTAINER_TOLERANCE_SAMPLES,
      audioFilter: null,
      // A song's spectral centroid is not asserted and is expensive to measure (a
      // 4,194,304-point FFT on a 2.27 M-frame buffer: ~67 MB, ~1 s). §"Verification"
      // asks for it on SFX only.
      measureCentroid: false,
      loudness: {
        targetLufs: TARGET_LUFS,
        toleranceLu: LUFS_TOLERANCE,
        maxTruePeakDbtp: MAX_TRUE_PEAK_DBTP,
        preEncodeCeilingDbfs: PRE_ENCODE_CEILING_DBFS,
      },
    },

    render({ tempDir, outDir }) {
      const song = renderSong(definition);
      const structure = assertSongStructure(song, definition);

      // Exactly the declared frame count, never "however long the render ran".
      assertEqual(song.lengthSamples, song.clock.lengthSamples, id, 'rendered lengthSamples');
      for (const channel of song.channels) {
        assertEqual(channel.length, song.lengthSamples, id, 'rendered channel frame count');
      }

      const baseChannels = song.channels.map(channel => Float32Array.from(channel));
      mkdirSync(tempDir, { recursive: true });
      const wavFile = path.join(tempDir, `${stem}.wav`);
      const m4aFile = path.join(tempDir, `${stem}.m4a`);

      try {
        // 1. Loudness: the WAV the encoder is fed is the normalised one.
        const resolved = resolveLoudness({ id, baseChannels, wavFile });

        // 2. Encode with no audio filter, then verify the delivered file.
        const encoded = encodeAndVerify({
          id,
          baseChannels,
          wavFile,
          m4aFile,
          gainDb: resolved.gainDb,
          lengthSamples: song.lengthSamples,
          bitrate,
        });

        // 3. The container, against the declared tolerance.
        assertContainer(id, encoded, song.lengthSamples);

        // 4. The encoded file's loudness and true peak are the gate, not the render's.
        assertRange(
          encoded.encoded.integratedLufs,
          TARGET_LUFS - LUFS_TOLERANCE,
          TARGET_LUFS + LUFS_TOLERANCE,
          id,
          'encoded integrated loudness',
          ' LUFS',
        );
        assert(
          encoded.encoded.truePeakDbtp <= MAX_TRUE_PEAK_DBTP,
          id,
          `encoded true peak is ${encoded.encoded.truePeakDbtp} dBTP, above the ${MAX_TRUE_PEAK_DBTP} dBTP limit`,
        );

        // 5. Deliver the measured file. Hashing the file that is renamed into place is
        //    what makes the manifest's hash a fact about what shipped. `outDir` is the
        //    asset root for a build and a scratch directory for `--check`, so a check
        //    never overwrites the committed asset it is comparing against.
        const audioFile = path.join(outDir, outputPath);
        mkdirSync(path.dirname(audioFile), { recursive: true });
        renameSync(m4aFile, audioFile);
        const audioBytes = statSync(audioFile).size;
        const audioSha = sha256File(audioFile);
        assert(audioBytes > 0, id, 'the delivered file is empty');

        // 6. The JSON, from the scheduler's own arrays — the same event list that
        //    produced the audio, which is why alignment is a fact rather than a claim.
        const events = eventsDocument(song, definition);
        const meta = metaDocument(song, definition);

        const eventsRecord = writeJsonOutput(path.join(outDir, eventsPath), events);
        const metaRecord = writeJsonOutput(path.join(outDir, metaPath), meta);

        const lastPass = resolved.log[resolved.log.length - 1];

        return {
          outputs: [
            {
              path: outputPath,
              bytes: audioBytes,
              sha256: audioSha,
              kind: 'song-audio',
              meta: {
                title: definition.title,
                genre: definition.genre,
                bpm: song.clock.bpm,
                sampleRate: song.clock.sampleRate,
                lengthSamples: song.lengthSamples,
                lengthMs: song.clock.lengthMs,
                samplesPerBeat: song.clock.samplesPerBeat,
                samplesPerBar: song.clock.samplesPerBar,
                samplesPerBeatIsInteger: song.clock.samplesPerBeatIsInteger,
                totalBars: song.clock.totalBars,
                eventCount: song.events.length,
                sectionNames: song.sections.map(section => section.name),
                breakStartSample: structure.breakSection.startSample,
                breakEndSample: structure.breakSection.endSample,
                integratedLufs: encoded.encoded.integratedLufs,
                truePeakDbtp: encoded.encoded.truePeakDbtp,
                loudnessRangeLu: encoded.encoded.loudnessRangeLu,
                normalisationGainDb: encoded.gainDb,
                preEncodePeakDbfs: lastPass.preEncodePeakDbfs,
                limiterSamplesTouched: lastPass.limiterSamplesTouched,
                containerDurationTs: encoded.probe.stream.duration_ts,
                containerFrameDelta: encoded.deltaFrames,
                containerToleranceSamples: CONTAINER_TOLERANCE_SAMPLES,
                encodeAttempts: encoded.attempts.length,
                loudnessPasses: resolved.log.length,
                encodedBytes: audioBytes,
                bitrate,
              },
            },
            {
              path: eventsPath,
              bytes: eventsRecord.bytes,
              sha256: eventsRecord.sha256,
              kind: 'song-events',
              meta: {
                song: definition.id,
                eventCount: events.eventCount,
                countByVoice: events.countByVoice,
                sectionNames: events.sections.map(section => section.name),
              },
            },
            {
              path: metaPath,
              bytes: metaRecord.bytes,
              sha256: metaRecord.sha256,
              kind: 'song-meta',
              meta: {
                song: definition.id,
                title: definition.title,
                genre: definition.genre,
                bpm: song.clock.bpm,
                lengthSamples: song.lengthSamples,
                lengthMs: song.clock.lengthMs,
              },
            },
          ],
          measured: {
            integratedLufs: encoded.encoded.integratedLufs,
            truePeakDbtp: encoded.encoded.truePeakDbtp,
            loudnessRangeLu: encoded.encoded.loudnessRangeLu,
            normalisationGainDb: encoded.gainDb,
            containerFrameDelta: encoded.deltaFrames,
            eventCount: song.events.length,
            sectionNames: song.sections.map(section => section.name),
            encodeAttempts: encoded.attempts.length,
            loudnessPasses: resolved.log.length,
          },
          // Printed by the orchestrator's build line: a song reports loudness where an
          // SFX reports a peak and a centroid.
          summary: {
            lengthSamples: song.lengthSamples,
            channels: 2,
            integratedLufs: encoded.encoded.integratedLufs,
            truePeakDbtp: encoded.encoded.truePeakDbtp,
            containerFrameDelta: encoded.deltaFrames,
            eventCount: song.events.length,
          },
        };
      } finally {
        // Intermediate PCM never enters the tree, and a failed encode does not leave an
        // 18 MB WAV behind.
        rmSync(wavFile, { force: true });
        rmSync(m4aFile, { force: true });
      }
    },
  };
}
