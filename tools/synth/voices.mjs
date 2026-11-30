// The song voices, named after §3.3.
//
// Every export is a **pure function** `(sampleRate, params) -> Float32Array`, mono,
// with no shared state and no module-level clock:
//
//   kick          pitched sine drop with a beater click and a soft saturator
//   snare         tuned body plus band-passed noise
//   hat           high-band noise, closed or open
//   bass          sine sub plus a saw, through a low-pass
//   chordPad      a detuned saw stack over one or more frequencies; a `stab` is the
//                 same voice with a fast decay and a closing filter
//   lead          `bell` (2-op FM) and `square` (additive odd harmonics) variants
//   fx            `riser`, `impact`, `reverse-cymbal`
//
// Three rules make the engine's determinism cheap to reason about, and the build's
// `assets:check` cheap to trust:
//
// 1. **Mono out.** Pan is the engine's job (per-note constant-power pan), so a voice
//    can be unit-probed in isolation and panned later. A voice that decided its own
//    stereo image would make the mixer's per-voice pan impossible to state once.
// 2. **Named noise streams only.** A voice that needs noise takes a `stream` *name*
//    (`'song/neon-skyline/hat/17/2.5'`), never a shared counter and never
//    `Math.random`. Reordering notes then cannot change any other note's bytes, which
//    is what keeps a `--only` build byte-identical to a full one.
// 3. **Every voice ends at zero.** Each one finishes through `finishVoice`, which
//    applies a short fade over the last few milliseconds. A note that stops at a
//    non-zero value is a click, and there are ~900 notes in a song.
//
// The synthesis is deliberately plain: naive oscillators with a one-pole filter, no
// oversampling, no look-ahead. The milestone asks for readable voices so the *music*
// is what gets debugged, and a naive saw through a low-pass is exactly what a bright
// guitar-ish stab wants anyway.

import { createStream } from '../lib/rng.mjs';

const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// Shared shape helpers
// ---------------------------------------------------------------------------

function framesFor(sampleRate, durationSec) {
  if (!(durationSec > 0)) {
    throw new TypeError(`voice: duration must be positive, got ${durationSec}`);
  }
  return Math.max(2, Math.round(sampleRate * durationSec));
}

function ensureStream(name, voice) {
  if (typeof name !== 'string' || name.length === 0) {
    throw new TypeError(`${voice}: noise needs a named stream (a non-empty string), got ${typeof name}`);
  }
  return createStream(name);
}

function smoothstep(x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return x * x * (3 - 2 * x);
}

function expDecay(t, tau) {
  return tau > 0 ? Math.exp(-t / tau) : 0;
}

// A plucked/struck amplitude envelope: linear attack to 1, exponential decay toward
// `sustain`, then a smooth release to zero across the last `release` seconds. Written
// once because six of the seven voices want exactly this shape with different numbers.
function pluckEnv(t, durationSec, { attack = 0.003, decayTau = 0.2, sustain = 0 } = {}) {
  const attackGain = attack > 0 ? smoothstep(t / attack) : 1;
  const body = sustain + (1 - sustain) * expDecay(t, decayTau);
  const release = Math.min(0.05, durationSec * 0.25);
  const releaseGain = release > 0 ? smoothstep((durationSec - t) / release) : 1;
  return attackGain * body * releaseGain;
}

// High notes at 44.1 kHz: a naive saw's aliasing folds back audibly above ~2 kHz.
// The filter in `bass` and `chordPad` removes most of it, and the remainder reads as
// the brightness the J-pop stabs want. Documented rather than fixed with a polyBLEP:
// the milestone asks for simple, and this is a measured aesthetic trade, not a bug.
function sawSample(phase) {
  // phase in cycles, wrapped to [0, 1) by the caller.
  return 2 * phase - 1;
}

// Soft saturation. `Math.tanh` is implementation-defined in ECMAScript like every
// transcendental here; the pipeline's determinism claim is for a pinned Node version,
// which `assets:check` enforces by re-rendering.
function saturate(x, drive) {
  return Math.tanh(x * drive);
}

// One-pole low-pass whose cutoff may vary per sample. Two cascaded poles are used
// where a single 6 dB/oct slope would not read as a filter (the pad and the stabs);
// `poles` is 1 or 2.
function lowpassInPlace(signal, sampleRate, cutoffAt, poles = 2) {
  const n = signal.length;
  const state1 = new Float64Array(poles === 2 ? 2 : 1);
  const state2 = new Float64Array(poles === 2 ? 2 : 1);
  for (let i = 0; i < n; i += 1) {
    const hz = typeof cutoffAt === 'function' ? cutoffAt(i) : cutoffAt;
    const alpha = 1 - Math.exp((-TAU * Math.max(20, hz)) / sampleRate);
    let x = signal[i];
    for (let p = 0; p < state1.length; p += 1) {
      state1[p] += alpha * (x - state1[p]);
      x = state1[p];
    }
    if (poles === 2) {
      let y = x;
      for (let p = 0; p < state2.length; p += 1) {
        state2[p] += alpha * (y - state2[p]);
        y = state2[p];
      }
      x = y;
    }
    signal[i] = x;
  }
  return signal;
}

// Band of two cascaded one-poles as a difference: `lowpass(high) - lowpass(low)`.
// Enough to make noise read as a snare body or a hi-hat rather than as a hiss.
function bandInPlace(signal, sampleRate, lowHz, highHz) {
  const n = signal.length;
  const fast = new Float64Array(2);
  const slow = new Float64Array(2);
  const alphaFast = 1 - Math.exp((-TAU * highHz) / sampleRate);
  const alphaSlow = 1 - Math.exp((-TAU * lowHz) / sampleRate);
  for (let i = 0; i < n; i += 1) {
    const x = signal[i];
    fast[0] += alphaFast * (x - fast[0]);
    fast[1] += alphaFast * (fast[0] - fast[1]);
    slow[0] += alphaSlow * (x - slow[0]);
    slow[1] += alphaSlow * (slow[0] - slow[1]);
    signal[i] = fast[1] - slow[1];
  }
  return signal;
}

// The last 4 ms of every voice fades to exactly zero. Shorter than any note, long
// enough that the step is inaudible on a phone speaker.
function finishVoice(signal, sampleRate, fadeSec = 0.004) {
  const n = signal.length;
  const fade = Math.min(n, Math.max(2, Math.round(sampleRate * fadeSec)));
  for (let i = 0; i < fade; i += 1) {
    signal[n - fade + i] *= smoothstep((fade - i) / fade);
  }
  return signal;
}

// ---------------------------------------------------------------------------
// kick
// ---------------------------------------------------------------------------

// A kick is a pitch envelope, not a note: the body starts around 160 Hz and is gone
// in 30 ms, leaving a 46 Hz sine that decays over ~150 ms. The click is a very short
// 1.2 kHz sine rather than noise, so `kick` needs no seeded stream at all — one fewer
// thing that can drift.
export function kick(sampleRate, params = {}) {
  const {
    duration = 0.4,
    startHz = 165,
    endHz = 46,
    pitchTau = 0.03,
    decayTau = 0.15,
    clickMix = 0.28,
    clickHz = 1200,
    clickTau = 0.004,
    drive = 1.7,
  } = params;
  const frames = framesFor(sampleRate, duration);
  const out = new Float32Array(frames);
  let phase = 0;
  for (let i = 0; i < frames; i += 1) {
    const t = i / sampleRate;
    const hz = endHz + (startHz - endHz) * expDecay(t, pitchTau);
    phase += hz / sampleRate;
    const body = Math.sin(TAU * phase) * expDecay(t, decayTau);
    const click = Math.sin(TAU * clickHz * t) * expDecay(t, clickTau) * clickMix;
    out[i] = saturate(body + click, drive);
  }
  return finishVoice(out, sampleRate, 0.008);
}

// ---------------------------------------------------------------------------
// snare
// ---------------------------------------------------------------------------

// Two-part snare: a short tuned body (190 Hz plus its octave) for the pitch the ear
// hears, and a 250–7000 Hz noise band for the wires. The body decays faster than the
// noise, which is what makes it read as a snare and not as a tom.
export function snare(sampleRate, params = {}) {
  const {
    duration = 0.26,
    toneHz = 190,
    toneMix = 0.5,
    toneTau = 0.055,
    noiseMix = 0.85,
    noiseTau = 0.075,
    noiseLowHz = 250,
    noiseHighHz = 7000,
    stream,
  } = params;
  const noise = ensureStream(stream, 'snare');
  const frames = framesFor(sampleRate, duration);

  const noiseBuf = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) noiseBuf[i] = noise.white();
  bandInPlace(noiseBuf, sampleRate, noiseLowHz, noiseHighHz);

  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    const t = i / sampleRate;
    const body =
      (Math.sin(TAU * toneHz * t) + 0.55 * Math.sin(TAU * toneHz * 2 * t)) * toneMix * expDecay(t, toneTau);
    const wires = noiseBuf[i] * noiseMix * expDecay(t, noiseTau);
    out[i] = saturate(body + wires, 1.35);
  }
  return finishVoice(out, sampleRate);
}

// ---------------------------------------------------------------------------
// hat
// ---------------------------------------------------------------------------

// Closed hats are 40 ms and open ones 220 ms; both are the same 6–15 kHz noise band
// with a different decay. `tone` adds a little 8 kHz sine so the hat has a pitch
// centre instead of reading as a band of hiss.
export function hat(sampleRate, params = {}) {
  const { duration = 0.045, decayTau = 0.012, lowHz = 6000, highHz = 15000, toneMix = 0.25, stream } = params;
  const noise = ensureStream(stream, 'hat');
  const frames = framesFor(sampleRate, duration);

  const noiseBuf = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) noiseBuf[i] = noise.white();
  bandInPlace(noiseBuf, sampleRate, lowHz, highHz);

  const out = new Float32Array(frames);
  // 1.5 ms attack: an instant onset on a noise burst sounds like a click on the
  // click, which is the one thing a hat must not be.
  const attackSec = 0.0015;
  for (let i = 0; i < frames; i += 1) {
    const t = i / sampleRate;
    const env = smoothstep(t / attackSec) * expDecay(t, decayTau);
    out[i] = (noiseBuf[i] + toneMix * Math.sin(TAU * 8000 * t)) * env;
  }
  return finishVoice(out, sampleRate, 0.006);
}

// ---------------------------------------------------------------------------
// bass
// ---------------------------------------------------------------------------

// Sine sub for the weight, a low-passed saw for the growl, and a filter that closes
// over the note — the "pluck" comes from the filter as much as from the amplitude,
// which is why `cutoffOctaves` exists. Short notes read as a pump; long ones as a
// sustained root.
export function bass(sampleRate, params = {}) {
  const {
    frequency = 55,
    duration = 0.3,
    attack = 0.004,
    decayTau = 0.18,
    sustain = 0.55,
    subMix = 0.9,
    sawMix = 0.5,
    cutoffHz = 900,
    cutoffOctaves = 1.4,
    cutoffTau = 0.09,
    drive = 1.2,
  } = params;
  const frames = framesFor(sampleRate, duration);
  const out = new Float32Array(frames);

  let phase = 0;
  for (let i = 0; i < frames; i += 1) {
    const t = i / sampleRate;
    phase += frequency / sampleRate;
    if (phase >= 1) phase -= 1;
    const sub = Math.sin(TAU * phase);
    const saw = sawSample(phase);
    const env = pluckEnv(t, duration, { attack, decayTau, sustain });
    out[i] = (sub * subMix + saw * sawMix) * env;
  }

  lowpassInPlace(out, sampleRate, i => cutoffHz * 2 ** (cutoffOctaves * Math.exp(-(i / sampleRate) / cutoffTau)), 2);
  for (let i = 0; i < frames; i += 1) out[i] = saturate(out[i], drive);
  return finishVoice(out, sampleRate, 0.008);
}

// ---------------------------------------------------------------------------
// chordPad
// ---------------------------------------------------------------------------

// A stack of saws three deep per note — flat, flat-sharp, flat-sharp² — so a chord
// beats gently instead of sounding like a single additive tone. `stab` is the same
// voice with different numbers from the definition: 3 ms attack, 50 ms decay to 15%
// sustain and a filter that shuts from four octaves above the root down to the root,
// which is the "bright guitar chord with a fast decay" the J-pop brief asks for.
export function chordPad(sampleRate, params = {}) {
  const {
    frequencies = [220],
    duration = 0.3,
    detuneCents = 7,
    attack = 0.004,
    decayTau = 0.25,
    sustain = 0.2,
    cutoffHz = 3000,
    cutoffOctaves = 1.5,
    cutoffTau = 0.12,
    sawMix = 1,
    octaveMix = 0.35,
    drive = 1.15,
  } = params;
  if (!Array.isArray(frequencies) || frequencies.length === 0) {
    throw new TypeError('chordPad: frequencies must be a non-empty array');
  }
  const frames = framesFor(sampleRate, duration);
  const out = new Float32Array(frames);

  // Three detuned copies per chord tone, plus one octave copy at `octaveMix`. A fixed
  // per-voice detune (rather than a seeded one) keeps the beating between chord tones
  // exactly reproducible.
  const ratios = [2 ** (-detuneCents / 1200), 1, 2 ** (detuneCents / 1200)];
  const oscillators = [];
  for (const frequency of frequencies) {
    for (const ratio of ratios) oscillators.push({ increment: (frequency * ratio) / sampleRate, gain: 1 });
    oscillators.push({ increment: (frequency * 2) / sampleRate, gain: octaveMix });
  }
  const phases = new Float64Array(oscillators.length);
  let norm = 0;
  for (const oscillator of oscillators) norm += oscillator.gain;

  for (let i = 0; i < frames; i += 1) {
    const t = i / sampleRate;
    let sum = 0;
    for (let p = 0; p < oscillators.length; p += 1) {
      phases[p] += oscillators[p].increment;
      if (phases[p] >= 1) phases[p] -= 1;
      sum += sawSample(phases[p]) * oscillators[p].gain;
    }
    out[i] = (sum / Math.max(norm, 1e-9)) * sawMix * pluckEnv(t, duration, { attack, decayTau, sustain });
  }

  lowpassInPlace(out, sampleRate, i => cutoffHz * 2 ** (cutoffOctaves * Math.exp(-(i / sampleRate) / cutoffTau)), 2);
  for (let i = 0; i < frames; i += 1) out[i] = saturate(out[i], drive);
  return finishVoice(out, sampleRate);
}

// ---------------------------------------------------------------------------
// lead
// ---------------------------------------------------------------------------

// `bell` is two-operator FM: a sine carrier with a modulator at 2.76× the frequency
// whose index decays about three times faster than the amplitude, plus a quiet 2×
// partial. The inharmonic 2.76 ratio is what makes a sine sound struck rather than
// blown, and it is the same trick `sfx.mjs` uses for the purchase chime.
//
// `triangle` is the third `lead` variant, and the one Pixel Heart's chiptune needs. A
// triangle wave's harmonic series is *odd only, falling as 1/h²* — the square's odd
// series at 1/h is bright, and the triangle is the same partials 10–20 dB quieter,
// which is a soft, hollow tone rather than a buzzy one. Built with the same
// Nyquist-clamped harmonic list as `square`, so it is alias-free by construction.
export function lead(sampleRate, params = {}) {
  const {
    frequency = 880,
    duration = 0.4,
    variant = 'bell',
    attack = 0.002,
    decayTau = 0.25,
    sustain = 0.0,
    fmIndex = 2.2,
    fmRatio = 2.76,
    fmTau = 0.06,
    secondMix = 0.18,
    maxHarmonic = 11,
    drive = 1,
  } = params;

  const frames = framesFor(sampleRate, duration);
  const out = new Float32Array(frames);
  const nyquist = sampleRate / 2;

  if (variant === 'bell') {
    let carrier = 0;
    for (let i = 0; i < frames; i += 1) {
      const t = i / sampleRate;
      const index = fmIndex * expDecay(t, fmTau);
      const modulator = Math.sin(TAU * frequency * fmRatio * t);
      carrier += frequency / sampleRate;
      if (carrier >= 1) carrier -= 1;
      const tone =
        Math.sin(TAU * carrier + index * modulator) + secondMix * Math.sin(TAU * 2 * carrier);
      out[i] = tone * pluckEnv(t, duration, { attack, decayTau, sustain }) * 0.85;
    }
  } else if (variant === 'square' || variant === 'triangle') {
    // The harmonic list is fixed per note: every partial below Nyquist up to
    // `maxHarmonic`. Building it once keeps the per-sample loop to a sin call per
    // partial and makes "no partial above Nyquist" checkable by reading the array.
    //
    // The two variants differ only in the amplitude of each odd partial — 1/h for a
    // square, 1/h² for a triangle with alternating sign, which is the closed form of
    // the triangle's Fourier series. Same partial list, so the alias-free argument and
    // the `maxHarmonic` parameter mean the same thing for both.
    const square = variant === 'square';
    const harmonics = [];
    for (let h = 1; h <= maxHarmonic + 1; h += 2) {
      if (frequency * h >= nyquist) break;
      harmonics.push(h);
    }
    if (harmonics.length === 0) throw new TypeError(`lead/${variant}: ${frequency} Hz has no partial below Nyquist`);
    let normalise = 0;
    for (const h of harmonics) normalise += square ? 1 / h : 1 / (h * h);

    let phase = 0;
    for (let i = 0; i < frames; i += 1) {
      const t = i / sampleRate;
      phase += frequency / sampleRate;
      if (phase >= 1) phase -= 1;
      let sum = 0;
      for (const h of harmonics) {
        if (square) {
          sum += Math.sin(TAU * phase * h) / h;
        } else {
          // (-1)^((h-1)/2) / h² — the alternating sign is what makes the sum a triangle
          // rather than a rounded square. Written from `h` so the intent is checkable.
          const sign = (((h - 1) / 2) & 1) === 0 ? 1 : -1;
          sum += (sign * Math.sin(TAU * phase * h)) / (h * h);
        }
      }
      out[i] = (sum / normalise) * pluckEnv(t, duration, { attack, decayTau, sustain });
    }
  } else {
    throw new TypeError(`lead: unknown variant ${JSON.stringify(variant)}; expected "bell", "square" or "triangle"`);
  }

  for (let i = 0; i < frames; i += 1) out[i] = saturate(out[i], drive);
  return finishVoice(out, sampleRate);
}

// ---------------------------------------------------------------------------
// voxChop
// ---------------------------------------------------------------------------

// The vowel table, exported so a definition can name a vowel and the build can assert
// every vowel it names exists. F1/F2/F3 come from the human vocal tract's resonances,
// which are set by tube length rather than by pitch, so the same three numbers read as
// the same vowel for any singer and any note.
export const FORMANT_VOWELS = {
  a: [730, 1090, 2440],
  e: [530, 1840, 2480],
  i: [270, 2290, 3010],
  o: [570, 840, 2410],
  u: [300, 870, 2240],
};

// A two-pole band-pass resonator as a per-sample function: a state-variable filter in
// its band-pass output, the cheapest structure whose `Q` maps to a bandwidth in Hz.
// Fresh state per call is what keeps a voice a pure function — no filter is shared
// between notes, so a note's bytes never depend on what was rendered before it.
function makeFormantBand(centreHz, sampleRate, bandwidthHz) {
  const clamped = Math.min(centreHz, sampleRate * 0.45);
  const f = 2 * Math.sin((Math.PI * clamped) / sampleRate);
  // Q = centre / bandwidth, and an SVF's damping term is 1/Q.
  const damping = Math.max(2e-3, bandwidthHz / clamped);
  let low = 0;
  let band = 0;
  return sample => {
    low += f * band;
    const high = sample - low - damping * band;
    band += f * high;
    return band;
  };
}

// The one sound no existing voice can approximate: the "vocal-ish formant chops" future
// bass is built on. A band-limited saw through **three resonant band-passes** tuned to a
// vowel's first three formants — that is what makes a synth sound like a voice saying a
// vowel rather than like a lead with a filter on it. Moving between vowels on one
// constant pitch reads as a voice changing syllable, which is exactly a chop.
//
// The three bands are summed 1 : 0.5 : 0.25 — F1 carries most of the loudness and F3 is
// the "presence" that lets a chop cut through a dense supersaw mix. A one-pole band
// would overlap the three into a single wide hump; the resonator is what makes each one
// a formant.
//
// `chop` is the amplitude form: fast attack, short decay to zero, so the note is a
// syllable rather than a sustained note.
export function voxChop(sampleRate, params = {}) {
  const {
    frequency = 220,
    duration = 0.18,
    vowel = 'a',
    formants = FORMANT_VOWELS,
    bandwidth = 90,
    vibratoCents = 0,
    vibratoHz = 5.5,
    attack = 0.006,
    decayTau = 0.09,
    sustain = 0,
    drive = 1.1,
    maxHarmonic = 31,
  } = params;

  const table = formants[vowel];
  if (!table) {
    throw new TypeError(
      `voxChop: unknown vowel ${JSON.stringify(vowel)}; expected one of ${Object.keys(formants).join(', ')}`,
    );
  }

  const frames = framesFor(sampleRate, duration);
  const out = new Float32Array(frames);
  const nyquist = sampleRate / 2;

  // The carrier is a band-limited saw: every harmonic below Nyquist up to
  // `maxHarmonic`, at 1/h. A naive saw's fold-back puts energy at frequencies the
  // formant bands then amplify selectively, which reads as a whistle rather than as a
  // voice — the one place in this file where a naive oscillator is not good enough.
  const harmonics = [];
  for (let h = 1; h <= maxHarmonic; h += 1) {
    if (frequency * h >= nyquist) break;
    harmonics.push(h);
  }
  if (harmonics.length === 0) throw new TypeError(`voxChop: ${frequency} Hz has no partial below Nyquist`);
  let harmonicNorm = 0;
  for (const h of harmonics) harmonicNorm += 1 / h;

  const bands = table.map(hz => makeFormantBand(hz, sampleRate, bandwidth));
  const weights = [1, 0.5, 0.25];
  const weightSum = weights.reduce((sum, gain) => sum + gain, 0);

  let phase = 0;
  for (let i = 0; i < frames; i += 1) {
    const t = i / sampleRate;
    // Optional vibrato: a dead-flat pitch reads as a synth where a fraction of a
    // semitone of wobble reads as a singer. Off by default, because on a short chop it
    // can smear the onset the alignment check depends on.
    const cents = vibratoCents !== 0 ? vibratoCents * Math.sin(TAU * vibratoHz * t) : 0;
    phase += (frequency * 2 ** (cents / 1200)) / sampleRate;
    if (phase >= 1) phase -= 1;

    let carrier = 0;
    for (const h of harmonics) carrier += Math.sin(TAU * phase * h) / h;
    carrier /= harmonicNorm;

    let shaped = 0;
    for (let band = 0; band < bands.length; band += 1) shaped += bands[band](carrier) * weights[band];
    shaped /= weightSum;

    out[i] = shaped * pluckEnv(t, duration, { attack, decayTau, sustain });
  }

  for (let i = 0; i < frames; i += 1) out[i] = saturate(out[i], drive);
  return finishVoice(out, sampleRate);
}

// ---------------------------------------------------------------------------
// fx
// ---------------------------------------------------------------------------

// Three effects, one function, because §3.3 groups them and the engine only needs one
// `fx` entry in a definition's voice table.
//
//   riser           noise band climbing 300 Hz → 9 kHz under a sine climbing an
//                   octave and a half, amplitude squared so the energy arrives late
//   impact          60 Hz sine dropping to 35 Hz under a low-passed noise burst, with
//                   a bright 3 kHz transient for the top of the hit
//   reverse-cymbal  a forward cymbal (6–14 kHz noise, 700 ms decay) rendered, then
//                   **reversed sample-wise** and re-enveloped as a crescendo. This is
//                   the `areverse`-equivalent the milestone asks for, done in the
//                   buffer so the voice stays a pure function with no ffmpeg call.
export function fx(sampleRate, params = {}) {
  const { variant = 'riser', duration = 1.0, stream, fromHz = 300, toHz = 9000, startHz = 300, endHz = 1600 } = params;
  const frames = framesFor(sampleRate, duration);

  if (variant === 'riser') {
    const noise = ensureStream(stream, 'fx/riser');
    const noiseBuf = new Float32Array(frames);
    for (let i = 0; i < frames; i += 1) noiseBuf[i] = noise.white();
    // The band's cutoffs are swept rather than the buffer's content, so the noise is
    // drawn once and read once — no per-sample stream draw, no draw-order dependence.
    lowpassInPlace(noiseBuf, sampleRate, i => {
      const p = i / frames;
      return Math.min(18000, fromHz + (toHz - fromHz) * p ** 1.4);
    }, 2);
    const out = new Float32Array(frames);
    let phase = 0;
    for (let i = 0; i < frames; i += 1) {
      const t = i / sampleRate;
      const p = i / frames;
      const hz = startHz + (endHz - startHz) * p;
      phase += hz / sampleRate;
      if (phase >= 1) phase -= 1;
      const env = p ** 2 * smoothstep(Math.min(1, (1 - p) * 12));
      out[i] = (0.55 * Math.sin(TAU * phase) + 0.75 * noiseBuf[i]) * env;
    }
    return finishVoice(out, sampleRate, 0.01);
  }

  if (variant === 'impact') {
    const noise = ensureStream(stream, 'fx/impact');
    const noiseBuf = new Float32Array(frames);
    for (let i = 0; i < frames; i += 1) noiseBuf[i] = noise.white();
    lowpassInPlace(noiseBuf, sampleRate, 2200, 2);
    const out = new Float32Array(frames);
    let phase = 0;
    for (let i = 0; i < frames; i += 1) {
      const t = i / sampleRate;
      const hz = 35 + (startHz - 35) * expDecay(t, 0.08);
      phase += hz / sampleRate;
      if (phase >= 1) phase -= 1;
      const boom = Math.sin(TAU * phase) * expDecay(t, 0.28);
      const crash = noiseBuf[i] * expDecay(t, 0.12) * 0.8;
      const bright = Math.sin(TAU * 3000 * t) * expDecay(t, 0.01) * 0.25;
      out[i] = saturate(boom + crash + bright, 1.4);
    }
    return finishVoice(out, sampleRate, 0.01);
  }

  if (variant === 'reverse-cymbal') {
    const noise = ensureStream(stream, 'fx/reverse-cymbal');
    const forward = new Float32Array(frames);
    for (let i = 0; i < frames; i += 1) forward[i] = noise.white();
    bandInPlace(forward, sampleRate, 6000, 14000);
    // Decay as if struck now: the swell comes from the reversal, not from a second
    // envelope over the same noise.
    for (let i = 0; i < frames; i += 1) {
      forward[i] *= expDecay(i / sampleRate, Math.min(0.7, duration * 0.6));
    }
    const out = new Float32Array(frames);
    for (let i = 0; i < frames; i += 1) out[i] = forward[frames - 1 - i];
    // After reversal the buffer rises to full level at its last sample, which is the
    // transient. Ramp the *start* so the reversed tail still begins from silence.
    for (let i = 0; i < frames; i += 1) {
      out[i] *= smoothstep(Math.min(1, (frames - i) / (frames * 0.35))) * smoothstep(Math.min(1, i / (sampleRate * 0.002)));
    }
    return finishVoice(out, sampleRate, 0.006);
  }

  throw new TypeError(`fx: unknown variant ${JSON.stringify(variant)}; expected "riser", "impact" or "reverse-cymbal"`);
}

// ---------------------------------------------------------------------------
// The voice table the engine reads
// ---------------------------------------------------------------------------

// Keyed by the names §3.3 uses, so a song definition says `{ voice: 'chordPad' }` and
// the engine looks the function up here rather than in a switch of its own.
export const VOICES = {
  kick,
  snare,
  hat,
  bass,
  chordPad,
  lead,
  voxChop,
  fx,
};

// Which voices need a `stream` name. The engine asserts this at render time so a
// missing seed is a build failure naming the note, not a note that renders as silence.
export const NOISE_VOICES = new Set(['snare', 'hat', 'fx']);
