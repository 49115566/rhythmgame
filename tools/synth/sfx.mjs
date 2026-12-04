// The SFX set from §3.3, synthesised from first principles.
//
// Nine delivered files:
//
//   tap-1 … tap-5         short pitched clicks, stereo, one fixed pan each, baked in. One
//                         voice per note type — see `TAP_VARIATIONS` below for the mapping
//   break-charge          rising noise-plus-sine swell, ~600 ms, mono
//   ui-tick               soft blip, ~64 ms, mono
//   purchase-chime        two-note arpeggio, ~450 ms, mono
//   stamp-hit             low thump plus metallic sparkle, ~300 ms, mono
//
// Everything here is a pure function of the sample rate, the declared length and one
// named seeded stream per sound — no `Math.random`, no clock, no file input. The same
// Node version therefore produces the same samples, which the build asserts by
// rebuilding and byte-comparing.
//
// Deliberately *not* `voices.mjs`: milestone 2's engine owns the reusable song voices
// (kick, snare, pad, lead), and extracting them from this file now would let
// milestone 2's shape dictate milestone 1's. The helpers below are the SFX-shaped
// subset — a pitched click, a noise burst, a swell, a bell partial — and are private
// to this module.
//
// Why each sound is shaped the way it is:
//
//   - Taps must read as "hit" at 56–96 ms and not as a blip. The body is a pitched
//     sine whose decay is short enough that the tail is energy, not a note, and the
//     transient is a noise burst confined to the first few milliseconds. The five
//     voices differ in *pitch, decay time, length and noise brightness*, not just in
//     level, so a player hears five different hits rather than the same hit five times;
//     that difference is what the spectral-centroid assertion in the build measures.
//   - **One voice per note type, and the note type picks it.** This used to be the other
//     way round: three voices rotated by note index, which told the player nothing. Now
//     `TAP_VARIATIONS` below names the note type each voice belongs to, the runtime reads
//     the same mapping from `lyra/src/audio/noteVoice.ts`, and the manifest records it in
//     each file's `meta.noteType` so the two tables can be cross-checked by a test. Pitch
//     is a *function of what was hit*, so a low thud is a break and a bright blip is a
//     lane change every time — which is the whole point of a feedback sound.
//   - The taps are the only stereo files. §3.3 asks for them "panned per lane", and
//     the phase plan's format table says mono; the resolution recorded in `meta` is a
//     fixed per-voice pan baked into the file. **The lane half of that is retired**: a
//     voice now belongs to a note *type*, not to a lane, so a pan baked per voice would
//     be a lie about where the note came from if it were read as a lane pan. Better to
//     admit it: the pan below is a per-voice placement that helps the ear separate the
//     five, and per-lane pan is still unfinished in the runtime.
//   - Every sound is faded in over ≤ 2 ms and out to exactly zero at the final sample
//     before peak normalisation. A tail that stops at a non-zero value is a click, and
//     a click on a 64 ms file is a larger part of the sound than the sound.

import { createStream } from '../lib/rng.mjs';

export const SAMPLE_RATE = 44100;

// −3 dBFS as a linear amplitude. The plan asks for "about −3 dBFS", so this is the
// exact target and the build asserts the pre-encode peak at it to within 0.01 dB.
export const PEAK_DBFS = -3;
export const PEAK_AMPLITUDE = 10 ** (PEAK_DBFS / 20);

// §3.2's four lanes, left to right. Kept because the *runtime* still wants lane pan (it
// is unimplemented, not withdrawn), and because the number has to live somewhere
// documented; what no longer exists is the lane→variation rotation that used to sit
// beneath it, since a voice now belongs to a note type. See this file's header.
export const LANE_PANS = [-0.6, -0.2, 0.2, 0.6];

export function samplesForMs(ms) {
  return Math.round((SAMPLE_RATE * ms) / 1000);
}

// ---------------------------------------------------------------------------
// Signal helpers
// ---------------------------------------------------------------------------

const TAU = Math.PI * 2;

function smoothstep(x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return x * x * (3 - 2 * x);
}

// A short smooth attack. Longer than a sample so the first sample is near zero (no
// DC step at the start of the file, which some decoders turn into a click) and short
// enough that the transient is still a transient.
function attackGain(t, attackSec) {
  if (attackSec <= 0) return 1;
  return smoothstep(t / attackSec);
}

// The last `tailSec` of the sound fades to exactly zero. Applied before normalisation
// so the peak is achieved inside the sound rather than by the fade.
function tailGain(t, lengthSec, tailSec) {
  if (tailSec <= 0) return 1;
  return smoothstep((lengthSec - t) / tailSec);
}

function expDecay(t, tau) {
  return Math.exp(-t / tau);
}

// Equal-power pan: the sum of the two squared gains is 1, so a centred sound is not
// quieter than a panned one. `pan` is -1 (hard left) to +1 (hard right).
function panGains(pan) {
  const angle = ((pan + 1) * Math.PI) / 4;
  return [Math.cos(angle), Math.sin(angle)];
}

// One-pole low-pass, used only to darken a noise burst. Stateful, so it is applied as
// a filter pass rather than per sample from a closure — keeping the loop explicit makes
// the determinism obvious: float adds and multiplies only.
function lowpass(signal, cutoffHz) {
  const alpha = 1 - Math.exp((-TAU * cutoffHz) / SAMPLE_RATE);
  const out = new Float32Array(signal.length);
  let state = 0;
  for (let i = 0; i < signal.length; i += 1) {
    state += alpha * (signal[i] - state);
    out[i] = state;
  }
  return out;
}

// A band as the difference of two one-pole low-passes: the fast one lets the band's
// top through, subtracting the slow one removes everything below it. Cheap, stable,
// and enough to make a noise sweep audible as a sweep rather than as a hiss.
function bandpassSweep(signal, lowCutoffFn, highCutoffFn) {
  const out = new Float32Array(signal.length);
  let lowState = 0;
  let highState = 0;
  for (let i = 0; i < signal.length; i += 1) {
    const lowAlpha = 1 - Math.exp((-TAU * highCutoffFn(i)) / SAMPLE_RATE);
    const highAlpha = 1 - Math.exp((-TAU * lowCutoffFn(i)) / SAMPLE_RATE);
    highState += lowAlpha * (signal[i] - highState);
    lowState += highAlpha * (signal[i] - lowState);
    out[i] = highState - lowState;
  }
  return out;
}

// Normalises a channel set so the loudest sample across all channels sits exactly at
// `target`. One scalar for every channel: normalising each channel independently would
// silently undo the per-variation pan baked into the taps.
function normalise(channels, target = PEAK_AMPLITUDE) {
  let peak = 0;
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i += 1) {
      const magnitude = Math.abs(channel[i]);
      if (magnitude > peak) peak = magnitude;
    }
  }
  if (!(peak > 0)) throw new Error('sfx: refusing to normalise a silent render');
  const gain = target / peak;
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i += 1) channel[i] *= gain;
  }
  return { gain, peakBefore: peak, peakAfter: peak * gain };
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

export function dbfs(amplitude) {
  return amplitude > 0 ? 20 * Math.log10(amplitude) : -Infinity;
}

function round(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

// ---------------------------------------------------------------------------
// Spectral centroid — the measurement behind "the five note voices are mutually distinct"
// ---------------------------------------------------------------------------

// Iterative radix-2 Cooley–Tukey FFT over a real input. In-place, `size` a power of
// two. Twiddles come from `Math.cos`/`Math.sin`, which are implementation-defined in
// ECMAScript: the centroid is a *measurement*, and the build's asserted determinism is
// for the pinned Node version, same as the synthesis itself.
function fft(real, imag) {
  const n = real.length;

  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }

  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = (-TAU) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k += 1) {
        const angle = step * k;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);
        const a = start + k;
        const b = a + half;
        const tr = real[b] * wr - imag[b] * wi;
        const ti = real[b] * wi + imag[b] * wr;
        real[b] = real[a] - tr;
        imag[b] = imag[a] - ti;
        real[a] += tr;
        imag[a] += ti;
      }
    }
  }
}

function nextPowerOfTwo(value) {
  let size = 1;
  while (size < value) size <<= 1;
  return size;
}

// Magnitude-weighted mean frequency of a channel set (summed to mono), with a Hann
// window and the DC bin excluded. Reported in Hz.
export function spectralCentroid(channels, sampleRate = SAMPLE_RATE) {
  const frames = channels[0].length;
  for (const channel of channels) {
    if (channel.length !== frames) throw new Error('spectralCentroid: channel lengths differ');
  }

  const size = nextPowerOfTwo(frames);
  const real = new Float64Array(size);
  const imag = new Float64Array(size);
  for (let i = 0; i < frames; i += 1) {
    let mono = 0;
    for (const channel of channels) mono += channel[i];
    mono /= channels.length;
    // Periodic Hann: exactly zero at both ends, so the window adds no edge transient.
    const window = 0.5 - 0.5 * Math.cos((TAU * i) / frames);
    real[i] = mono * window;
  }

  fft(real, imag);

  const binHz = sampleRate / size;
  let weighted = 0;
  let total = 0;
  for (let bin = 1; bin < size / 2; bin += 1) {
    const magnitude = Math.hypot(real[bin], imag[bin]);
    weighted += magnitude * bin * binHz;
    total += magnitude;
  }
  if (!(total > 0)) throw new Error('spectralCentroid: silent signal has no centroid');
  return weighted / total;
}

// ---------------------------------------------------------------------------
// The individual sounds
// ---------------------------------------------------------------------------

// The five note voices — one per note type, and the note type is what selects one.
//
// Each differs in four dimensions at once — base pitch, body decay, length and noise
// brightness — so both the ear and the spectral centroid separate them; that is the
// same reasoning the three-voice set used, extended because five types cannot share
// three sounds without two of them lying about what was hit.
//
// # The mapping, and why it is in this file rather than only in the app
//
// `noteType` is the runtime's key. `lyra/src/audio/noteVoice.ts` holds the same table on
// the app side (it cannot import this file: `tools/` is dependency-free ESM, the app is a
// Metro bundle), and `noteVoice.test.ts` cross-checks the two by reading each file's
// manifest entry. The mirror is the risk, exactly as `types.ts`'s header says of the ids
// and for the same reason, so it is asserted rather than trusted.
//
//   tap        → tap-1   mid pitch, the baseline hit every other voice is a deviation from
//   flick      → tap-2   high and short with a bright transient — a swipe is quick and bright
//   laneChange → tap-3   low-mid and quieter in the top end — a move, not an impact
//   hold       → tap-4   low, long decay, almost no noise — the one voice that lingers
//   break      → tap-5   the lowest and fattest — weight is what a break needs
//
// The three original specs are unchanged in every audio-relevant field, so `tap-1..3` keep
// their committed bytes and their measured centroids; only their `meta` grew a `noteType`.
// Verified by `assets:check` re-rendering and byte-comparing them.
const TAP_VARIATIONS = [
  {
    variation: 1,
    noteType: 'tap',
    lengthMs: 64,
    baseHz: 1320, // E6
    decayTau: 0.016,
    noiseMix: 0.4,
    noiseTau: 0.0035,
    noiseCutoffHz: 3000,
    secondHarmonic: 0.18,
    pan: -0.35,
    character: 'mid pitched click, medium decay, soft noise transient',
  },
  {
    variation: 2,
    noteType: 'flick',
    lengthMs: 68,
    baseHz: 1760, // A6
    decayTau: 0.011,
    noiseMix: 0.62,
    noiseTau: 0.0025,
    noiseCutoffHz: 7000,
    secondHarmonic: 0.3,
    pan: 0,
    character: 'high pitched click, short decay, bright noise transient',
  },
  {
    variation: 3,
    noteType: 'laneChange',
    lengthMs: 72,
    baseHz: 988, // B5
    decayTau: 0.023,
    noiseMix: 0.1,
    noiseTau: 0.004,
    noiseCutoffHz: 1500,
    secondHarmonic: 0.12,
    pan: 0.35,
    character: 'low pitched click, longer decay, almost no noise',
  },
  {
    variation: 4,
    noteType: 'hold',
    // The brightest voice in the set: a hold is the gesture that *lasts*, so its sound is
    // the one that rings — highest pitch, longest decay, and the only voice whose transient
    // is genuinely bright. It sits above `flick` rather than beside it because the set's
    // pairwise centroid gate needs the gap, and because "rings high" is audible at 200 ms
    // apart while "100 Hz higher" is not.
    lengthMs: 96,
    baseHz: 3520, // A7
    decayTau: 0.03,
    noiseMix: 0.6,
    noiseTau: 0.0035,
    noiseCutoffHz: 12000,
    secondHarmonic: 0.3,
    pan: -0.6,
    character: 'highest pitched click, long ringing decay, bright noise transient',
  },
  {
    variation: 5,
    noteType: 'break',
    // The lowest and fattest voice: mostly fundamental with a broad second harmonic for
    // weight, and noise dark enough to read as grit rather than as a hiss. A break already
    // has `break-charge` swelling underneath it, so this voice has to be *impact* —
    // arriving after the charge, low, short — not another rise.
    lengthMs: 88,
    baseHz: 587, // D5
    decayTau: 0.026,
    noiseMix: 0.3,
    noiseTau: 0.0035,
    noiseCutoffHz: 1400,
    secondHarmonic: 0.2,
    pan: 0.6,
    character: 'lowest pitched click, heavy decay, dark noise transient',
  },
];

function renderTap(spec, seed) {
  const stream = createStream(seed);
  const frames = samplesForMs(spec.lengthMs);
  const lengthSec = frames / SAMPLE_RATE;
  const attackSec = 0.0008;
  const tailSec = 0.006;

  const noise = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) noise[i] = stream.white();
  const shapedNoise = lowpass(noise, spec.noiseCutoffHz);

  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    const t = i / SAMPLE_RATE;
    const envelope = expDecay(t, spec.decayTau) * attackGain(t, attackSec) * tailGain(t, lengthSec, tailSec);
    const body =
      Math.sin(TAU * spec.baseHz * t) + spec.secondHarmonic * Math.sin(TAU * spec.baseHz * 2 * t);
    const transient = spec.noiseMix * shapedNoise[i] * expDecay(t, spec.noiseTau);
    mono[i] = (body + transient) * envelope;
  }

  const [leftGain, rightGain] = panGains(spec.pan);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    left[i] = mono[i] * leftGain;
    right[i] = mono[i] * rightGain;
  }

  const channels = [left, right];
  const { peakBefore } = normalise(channels);

  return {
    channels,
    meta: {
      sfx: `tap-${spec.variation}`,
      group: 'tap',
      variation: spec.variation,
      // The runtime's key, and the reason this voice exists. Read back by
      // `lyra/src/audio/noteVoice.test.ts` and compared against the app's own table.
      noteType: spec.noteType,
      character: spec.character,
      baseHz: spec.baseHz,
      decayTauMs: round(spec.decayTau * 1000, 2),
      noiseMix: spec.noiseMix,
      pan: spec.pan,
      panPolicy:
        'file pan is a fixed per-voice placement that helps the ear separate the five; it is not a ' +
        'lane pan. Per-lane pan is still unimplemented in the runtime, and the lane->variation ' +
        'rotation this file used to record is retired: the note type selects the voice now',
      seed: stream.seed,
      peakBeforeNormaliseDbfs: round(dbfs(peakBefore), 2),
    },
  };
}

// Break charge: a ~600 ms swell. The noise band's cutoffs climb while a sine climbs an
// octave and a half underneath, and the amplitude grows with a squared curve so the
// energy arrives late — a charge should feel like it is about to break, not like it has
// already broken. The final 20 ms fades out; there is no impact at the end because the
// impact is a separate sound (stamp-hit) and doubling it would fight it.
function renderBreakCharge(seed) {
  const stream = createStream(seed);
  const lengthMs = 600;
  const frames = samplesForMs(lengthMs);
  const lengthSec = frames / SAMPLE_RATE;
  const noise = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) noise[i] = stream.white();

  const lowCutoff = i => 120 + 900 * (i / frames);
  const highCutoff = i => 400 + 5200 * (i / frames) ** 1.5;
  const band = bandpassSweep(noise, lowCutoff, highCutoff);

  const mono = new Float32Array(frames);
  let phase = 0;
  for (let i = 0; i < frames; i += 1) {
    const t = i / SAMPLE_RATE;
    const progress = i / frames;
    // Linear frequency sweep 150 Hz → 1300 Hz, integrated into phase so the sweep has
    // no steps at the update boundaries.
    const frequency = 150 + 1150 * progress;
    phase += (TAU * frequency) / SAMPLE_RATE;
    const swell = 0.15 + 0.85 * progress ** 2;
    const envelope = swell * attackGain(t, 0.012) * tailGain(t, lengthSec, 0.02);
    mono[i] = (0.55 * Math.sin(phase) + 0.75 * band[i]) * envelope;
  }

  const channels = [mono];
  const { peakBefore } = normalise(channels);
  return {
    channels,
    meta: {
      sfx: 'break-charge',
      group: 'cue',
      variation: 0,
      character: 'rising noise band plus sine swell, no closing impact',
      sweepHz: [150, 1300],
      noiseBandHz: [120, 5600],
      seed: stream.seed,
      peakBeforeNormaliseDbfs: round(dbfs(peakBefore), 2),
    },
  };
}

// UI tick: the quietest thing in the set by design — it plays on every menu press, so
// it is a soft 880 Hz blip with a 2 ms attack and a single quiet harmonic, no noise.
// 64 ms is long enough to be heard on a phone speaker and short enough not to overlap
// a second press.
function renderUiTick(seed) {
  const stream = createStream(seed);
  const lengthMs = 64;
  const frames = samplesForMs(lengthMs);
  const lengthSec = frames / SAMPLE_RATE;
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    const t = i / SAMPLE_RATE;
    const envelope = expDecay(t, 0.018) * attackGain(t, 0.002) * tailGain(t, lengthSec, 0.008);
    const tone = Math.sin(TAU * 880 * t) + 0.16 * Math.sin(TAU * 1760 * t);
    mono[i] = tone * envelope;
  }

  const channels = [mono];
  const { peakBefore } = normalise(channels);
  return {
    channels,
    meta: {
      sfx: 'ui-tick',
      group: 'cue',
      variation: 0,
      character: 'soft 880 Hz blip, 2 ms attack, single quiet harmonic',
      baseHz: 880,
      seed: stream.seed,
      peakBeforeNormaliseDbfs: round(dbfs(peakBefore), 2),
    },
  };
}

// Purchase chime: two bell-ish notes a fifth apart, the second entering at 110 ms. The
// 2.76 partial is what makes a sine sound struck rather than blown, and it decays
// about twice as fast as the fundamental, which is how a struck bell behaves.
const CHIME_NOTES = [
  { startMs: 0, frequency: 1046.5, tau: 0.13 }, // C6
  { startMs: 110, frequency: 1568.0, tau: 0.17 }, // G6
];

function renderPurchaseChime(seed) {
  const stream = createStream(seed);
  const lengthMs = 450;
  const frames = samplesForMs(lengthMs);
  const lengthSec = frames / SAMPLE_RATE;
  const mono = new Float32Array(frames);

  for (const note of CHIME_NOTES) {
    const startFrame = samplesForMs(note.startMs);
    for (let i = startFrame; i < frames; i += 1) {
      const t = (i - startFrame) / SAMPLE_RATE;
      const envelope = expDecay(t, note.tau) * attackGain(t, 0.004);
      const fundamental = Math.sin(TAU * note.frequency * t);
      const partial = 0.28 * Math.sin(TAU * note.frequency * 2.76 * t) * expDecay(t, note.tau * 0.5);
      mono[i] += (fundamental + partial) * envelope;
    }
  }
  for (let i = 0; i < frames; i += 1) {
    mono[i] *= tailGain(i / SAMPLE_RATE, lengthSec, 0.03);
  }

  const channels = [mono];
  const { peakBefore } = normalise(channels);
  return {
    channels,
    meta: {
      sfx: 'purchase-chime',
      group: 'cue',
      variation: 0,
      character: 'two-note arpeggio, C6 then G6, bell partial',
      notesHz: CHIME_NOTES.map(note => note.frequency),
      noteStartsMs: CHIME_NOTES.map(note => note.startMs),
      seed: stream.seed,
      peakBeforeNormaliseDbfs: round(dbfs(peakBefore), 2),
    },
  };
}

// Stamp hit: the results-card slam. A low thump (90 Hz falling to 55 Hz over the decay)
// carries the weight; an inharmonic cluster of three high partials plus a bright noise
// burst gives it the metal edge that separates it from the tap family. The sparkle is
// delayed 8 ms so the thump's transient arrives first — together they read as one
// impact rather than two.
const STAMP_PARTIALS = [2410, 3170, 4090];

function renderStampHit(seed) {
  const stream = createStream(seed);
  const lengthMs = 300;
  const frames = samplesForMs(lengthMs);
  const lengthSec = frames / SAMPLE_RATE;
  const sparkleStart = samplesForMs(8);

  const noise = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) noise[i] = stream.white();
  const brightNoise = lowpass(noise, 9000);

  const mono = new Float32Array(frames);
  let phase = 0;
  for (let i = 0; i < frames; i += 1) {
    const t = i / SAMPLE_RATE;
    // Exponential glide 90 Hz → 55 Hz, integrated so the pitch fall is smooth.
    const frequency = 55 + 35 * Math.exp(-t / 0.05);
    phase += (TAU * frequency) / SAMPLE_RATE;
    const thump = Math.sin(phase) * expDecay(t, 0.07);

    let sparkle = 0;
    if (i >= sparkleStart) {
      const ts = (i - sparkleStart) / SAMPLE_RATE;
      const partials =
        Math.sin(TAU * STAMP_PARTIALS[0] * ts) +
        0.7 * Math.sin(TAU * STAMP_PARTIALS[1] * ts) +
        0.5 * Math.sin(TAU * STAMP_PARTIALS[2] * ts);
      sparkle = (0.32 * partials + 0.5 * brightNoise[i]) * expDecay(ts, 0.035);
    }

    const envelope = attackGain(t, 0.0015) * tailGain(t, lengthSec, 0.02);
    mono[i] = (thump + sparkle) * envelope;
  }

  const channels = [mono];
  const { peakBefore } = normalise(channels);
  return {
    channels,
    meta: {
      sfx: 'stamp-hit',
      group: 'cue',
      variation: 0,
      character: 'low thump with inharmonic metallic sparkle 8 ms later',
      thumpHz: [90, 55],
      partialsHz: STAMP_PARTIALS,
      seed: stream.seed,
      peakBeforeNormaliseDbfs: round(dbfs(peakBefore), 2),
    },
  };
}

// ---------------------------------------------------------------------------
// The step list
// ---------------------------------------------------------------------------

// One entry per delivered file, in manifest order. Each declares everything the build
// needs to render, encode and then assert against the *encoded* file, so the
// orchestrator holds no per-sound knowledge.
function tapStep(spec, seed) {
  const lengthSamples = samplesForMs(spec.lengthMs);
  return {
    id: `sfx/tap-${spec.variation}`,
    kind: 'sfx',
    outputPath: `audio/sfx/tap-${spec.variation}.m4a`,
    channels: 2,
    bitrate: '128k',
    lengthSamples,
    lengthMs: round((lengthSamples / SAMPLE_RATE) * 1000, 3),
    durationBandMs: [spec.lengthMs - 2, spec.lengthMs + 2],
    peakBandDbfs: [-6, -1.5],
    render: () => renderTap(spec, seed),
  };
}

// Peaks are asserted on the encoded file, and AAC does not preserve peak exactly: a
// 0.5 full-scale sine measured −5.09 dBFS after encoding here, i.e. about +1 dB of
// overshoot from the codec's own ringing. So the pre-encode peak is asserted exactly at
// −3.0 dBFS and the decoded peak is asserted in a band that brackets that overshoot;
// the band is wide enough for a different ffmpeg build's ringing and narrow enough to
// catch a render that is silent or clipping. Measured decoded peaks on ffmpeg 6.1.1:
// −3.11 / −2.84 / −3.07 / −2.76 / −3.02 / −2.97 / −2.02 dBFS.
function cueStep({ id, outputPath, lengthMs, render, durationBandMs }) {
  const lengthSamples = samplesForMs(lengthMs);
  return {
    id,
    kind: 'sfx',
    outputPath,
    channels: 1,
    bitrate: '128k',
    lengthSamples,
    lengthMs: round((lengthSamples / SAMPLE_RATE) * 1000, 3),
    durationBandMs: durationBandMs ?? [lengthMs - 2, lengthMs + 2],
    peakBandDbfs: [-6, -1.5],
    render,
  };
}

export function sfxSteps() {
  return [
    ...TAP_VARIATIONS.map(spec => tapStep(spec, `sfx/tap-${spec.variation}`)),
    cueStep({
      id: 'sfx/break-charge',
      outputPath: 'audio/sfx/break-charge.m4a',
      lengthMs: 600,
      render: () => renderBreakCharge('sfx/break-charge'),
    }),
    cueStep({
      id: 'sfx/ui-tick',
      outputPath: 'audio/sfx/ui-tick.m4a',
      lengthMs: 64,
      render: () => renderUiTick('sfx/ui-tick'),
    }),
    cueStep({
      id: 'sfx/purchase-chime',
      outputPath: 'audio/sfx/purchase-chime.m4a',
      lengthMs: 450,
      render: () => renderPurchaseChime('sfx/purchase-chime'),
    }),
    cueStep({
      id: 'sfx/stamp-hit',
      outputPath: 'audio/sfx/stamp-hit.m4a',
      lengthMs: 300,
      render: () => renderStampHit('sfx/stamp-hit'),
    }),
  ];
}

// The taps' distinctness assertion needs to know which steps form the family. Kept
// here, next to the variations, rather than duplicated in the orchestrator.
export const TAP_IDS = TAP_VARIATIONS.map(spec => `sfx/tap-${spec.variation}`);

// The note type each voice belongs to, by `sfx/` step id — the generator's copy of the
// runtime's `NOTE_VOICE_FOR`. `lyra/src/audio/noteVoice.test.ts` reads the manifest's
// `meta.noteType` back and compares it against the app's table, so the two copies cannot
// drift without a red test.
export const TAP_NOTE_TYPES = Object.freeze(
  TAP_VARIATIONS.map(spec => Object.freeze({ id: `sfx/tap-${spec.variation}`, noteType: spec.noteType })),
);

// Every note type the app knows, as this file spells them. A type in `types.ts#NOTE_TYPES`
// with no voice here is a build-time failure in `noteVoice.test.ts`; a type with no entry
// in `NOTE_VOICE_FOR` is a `typecheck` failure there.
export const NOTE_TYPES_WITH_VOICES = Object.freeze(TAP_VARIATIONS.map(spec => spec.noteType));

// Minimum pairwise spectral-centroid separation, as a fraction of the lower centroid.
//
// Measured on the five encoded files (recorded per file in `manifest.json`'s
// `centroidHz`): tap-1 1705 Hz, tap-2 2867 Hz, tap-3 1169 Hz, tap-4 4564 Hz, tap-5
// 823 Hz — the closest pair is 42.1% apart (tap-3 vs tap-5), and the full matrix is
// printed by every build and every `--check`. The threshold stays at the value the
// three-voice set shipped with so a codec-version shift in the centroid does not fail
// the build, while two voices that converge on one timbre (the realistic failure, and
// the one this change risks by adding two voices near an existing pitch) still do.
export const MIN_TAP_CENTROID_SEPARATION = 0.25;
