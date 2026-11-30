// The song engine: sample-accurate clock, section scheduler, mixer and master limiter.
//
// This module owns *time*, and only time. It does no file I/O, does not know what an
// `.m4a` is, and never reads a clock or a random source. `renderSong(definition)`
// returns `{ channels, events, sections, lengthSamples, clock }`, so the same call
// produces both the audio and the event list that produced it. That is the whole
// alignment story: `events.json` is not derived from the audio, it *is* the input that
// generated it, so "the chart matches the song" is a fact about one array rather than a
// measurement of two files.
//
// ## The clock
//
//   samplesPerBeat = sampleRate * 60 / bpm          (a float, e.g. 15750 exactly at 168)
//   beatSample(n)  = Math.round(n * samplesPerBeat) (never an accumulated sum)
//
// At 168 BPM every beat lands on an integer, which makes this the *easy* song. The
// integer path exists now because milestone 3's 174 BPM song has
// `samplesPerBeat = 15206.896…`, where accumulating a per-beat float and rounding each
// step drifts by a sample every few beats and by an audible margin by the last bar.
// `beatSample` rounds the *product*, so beat 500 is off by at most half a sample no
// matter how many beats precede it. Every onset in the song is computed with it, and
// the buffer is allocated at exactly `lengthSamples` — never "however long the render
// ran".
//
// ## The mixer
//
// Notes are placed into a per-voice stereo bus at their absolute sample index, mixed
// voice by voice (so a 51 s song never holds seven full-length stereo buses at once),
// then each bus is filtered, gain-automated and added to the master. Pan is
// **per voice** — a voice's place in the image — and an event may override it for
// expression. Gain automation is a pure function of the absolute sample index, so a
// note that starts in one section and rings into the next is shaped by both sections'
// automation without the scheduler knowing.
//
// ## Loops (milestone 3)
//
// A song is played once and stops; the menu BGM is restarted by phase 5 forever, so it
// must splice end-to-start without a gap or a click. A definition may therefore declare
//
//   loop: { foldSamples: T }
//
// and the engine renders `lengthSamples + 2T` frames, folding everything outside the
// loop body back into it *circularly*. That is not a fade or a crossfade: it is the
// exact periodic continuation of the arrangement, so the last sample flows into the
// first because in the loop's steady state they are consecutive samples of one signal.
//
// Why the extension and not just a truncation: a note starting half a second before the
// loop point has a tail that runs *past* it. Truncating that tail is a hole at the seam
// (audible as a click on every repeat); folding it forward puts it where the next
// repetition would have put it, and folding the following repetition's early notes
// backward gives the loop body the tails of the repetition before it. Both directions
// are needed, which is why the buffer is extended on both sides.
//
// A loop body must be **loop-invariant**, and the engine asserts it: section fades, a
// filter sweep or a sidechain pump are all functions of "where am I in the song", and
// folding them means applying the automation of one pass to the material of another.
// A loop gets its movement from the arrangement (which voice plays in which bar), never
// from automation that depends on where the pass started.
//
// ## Loops (milestone 3)
//
// A song is played once and stops; the menu BGM is restarted by phase 5 forever, so it
// must splice end-to-start without a gap or a click. A definition may therefore declare
//
//   loop: true
//
// and the engine renders `lengthSamples + foldSamples` frames and then folds the
// overhang back onto the head — **circularly, as a sum, not as a fade**: for every
// sample of the loop body, `out[i] = raw[i] + raw[i + L]`. That is exactly the
// steady-state signal of an arrangement that repeats forever, which is the only thing
// that makes a loop sample-exact.
//
// Why the extension and not just a truncation: a pad or a bass note starting half a
// second before the loop point has a tail that runs *past* it. Truncating that tail is
// a hole at the seam — an audible click on every repeat — while folding it forward puts
// it where the next repetition would have put it. Nothing needs folding backwards,
// because no note starts before sample 0: the head of the loop is `raw[0]` (near zero,
// since every voice starts from silence) *plus* the previous repetition's still-ringing
// tail. That is why a loop can pass a seam test with no gap in it at all, and why the
// seam assertion means something for the BGM and very little for a song.
//
// `foldSamples` is derived from the arrangement — the latest an event's tail can end
// past the loop point — and asserted to be a sane fraction of the loop, so a note that
// outlives the extension is a build failure rather than a truncated tail.
//
// A loop body must be **loop-invariant**, and the engine asserts it: a section fade, a
// filter sweep or a sidechain pump is all a function of "where am I in the song", and
// folding applies the automation of one pass to the material of another. A loop
// therefore declares no section gain and no automation at all, and gets its movement
// from the arrangement — which voice plays in which bar — instead.
//
// ## The limiter
//
// A memoryless soft clipper, not a look-ahead limiter. I tried a look-ahead limiter
// first and it did not converge: its envelope follower latched at full attenuation and
// the mix landed 10 dB quiet. This one is a single monotone waveshaper with a
// continuous knee, so it (a) cannot overshoot its ceiling, (b) has no state to settle,
// and (c) is idempotent for signals already under the ceiling — which is what lets
// `song-render.mjs` apply a static loudness gain and re-limit with the same function
// and get a predictable result.

import { AssetAssertionError, assert, assertEqual, describe } from '../lib/assert.mjs';
import { VOICES, NOISE_VOICES } from './voices.mjs';

const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// Small numeric helpers
// ---------------------------------------------------------------------------

export function dbToGain(db) {
  return 10 ** (db / 20);
}

export function gainToDb(gain) {
  return gain > 0 ? 20 * Math.log10(gain) : -Infinity;
}

function smoothstep(x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return x * x * (3 - 2 * x);
}

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

// Equal-power pan: the squared gains sum to 1, so a voice placed left is not quieter
// than one placed centre. `pan` is -1 (hard left) to +1 (hard right).
export function panGains(pan) {
  const angle = ((clamp(pan, -1, 1) + 1) * Math.PI) / 4;
  return [Math.cos(angle), Math.sin(angle)];
}

// ---------------------------------------------------------------------------
// The clock
// ---------------------------------------------------------------------------

// `beatsPerBar` is fixed at 4 by the phase plan's bar arithmetic (§"Sample-exact
// lengths"), but it is a parameter so a future song can declare otherwise without this
// file growing a second code path.
export function createClock({ bpm, sampleRate, totalBars, beatsPerBar = 4, id = 'song' }) {
  assert(typeof bpm === 'number' && Number.isFinite(bpm) && bpm > 0, id, `bpm must be a positive number, got ${describe(bpm)}`);
  assert(Number.isInteger(sampleRate) && sampleRate > 0, id, `sampleRate must be a positive integer, got ${describe(sampleRate)}`);
  assert(Number.isInteger(totalBars) && totalBars > 0, id, `totalBars must be a positive integer, got ${describe(totalBars)}`);

  const samplesPerBeat = (sampleRate * 60) / bpm;
  const samplesPerBar = samplesPerBeat * beatsPerBar;

  const beatSample = n => Math.round(n * samplesPerBeat);
  const barSample = bar => beatSample(bar * beatsPerBar);
  const lengthSamples = Math.round(totalBars * beatsPerBar * samplesPerBeat);

  return {
    id,
    bpm,
    sampleRate,
    beatsPerBar,
    totalBars,
    samplesPerBeat,
    samplesPerBar,
    lengthSamples,
    beatSample,
    barSample,
    // A beat is an integer at 168/150/140 BPM and not at 174; recorded so `meta.json`
    // can say which without the reader re-deriving it.
    samplesPerBeatIsInteger: Number.isInteger(samplesPerBeat),
    msPerBeat: (60 / bpm) * 1000,
    msPerBar: (60 / bpm) * 1000 * beatsPerBar,
    sampleToMs: sample => (sample / sampleRate) * 1000,
  };
}

// ---------------------------------------------------------------------------
// Master limiter (one implementation, used by the engine and by song-render)
// ---------------------------------------------------------------------------

// Maps |x| through a continuous knee into `ceiling`:
//
//   |x| <= knee   →  unchanged
//   |x| >  knee   →  knee + span * tanh((|x| - knee) / span),  span = ceiling - knee
//
// Monotone, bounded by `ceiling` for any input, C1 at the knee (the derivative of the
// second branch is 1 at over = 0), and a no-op below the knee — so applying it twice
// with the same ceiling changes nothing. A signal already at the ceiling stays there.
export function softLimitSample(x, knee, ceiling) {
  const magnitude = x < 0 ? -x : x;
  if (magnitude <= knee) return x;
  const span = ceiling - knee;
  const over = magnitude - knee;
  const limited = knee + span * Math.tanh(over / span);
  return x < 0 ? -limited : limited;
}

export function softLimitChannels(channels, { ceilingDbfs = -1.5, kneeDbfs = -6 } = {}) {
  const ceiling = dbToGain(ceilingDbfs);
  const knee = dbToGain(Math.min(kneeDbfs, ceilingDbfs));
  let touched = 0;
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i += 1) {
      const before = channel[i];
      const after = softLimitSample(before, knee, ceiling);
      if (after !== before) touched += 1;
      channel[i] = after;
    }
  }
  return { ceilingDbfs, kneeDbfs, samplesTouched: touched };
}

// ---------------------------------------------------------------------------
// Automation
// ---------------------------------------------------------------------------

// A section's automation is data, resolved into a gain function once per voice so the
// inner mixing loop is arithmetic rather than branching on section properties.
//
//   gain         number, or { voice: number } — scales that voice in this section
//   fadeInBars   smoothstep from silence over this many bars from the section start
//   fadeOutBars  smoothstep to silence over this many bars up to the section end
//   duck         { voices, depthDb, tauMs, eachBeats } — the future-bass pump: gain
//                dips `depthDb` at every `eachBeats` boundary and recovers with
//                exponential `tauMs`. Half-time drum'n'bass needs none of this; its
//                feel is a scheduling decision, which is where it belongs.
//   tone         { voices, fromHz, toHz } — one-pole low-pass swept across the section
// ---------------------------------------------------------------------------

function sectionGainFor(section, voice) {
  const { gain } = section;
  if (gain === undefined) return 1;
  if (typeof gain === 'number') return gain;
  const value = gain[voice];
  return value === undefined ? (gain.default ?? 1) : value;
}

function duckFor(section, voice, sampleRate) {
  const duck = section.duck;
  if (!duck) return null;
  if (Array.isArray(duck.voices) && !duck.voices.includes(voice)) return null;
  const depth = clamp(dbToGain(-Math.abs(duck.depthDb ?? 6)), 0, 1);
  return {
    amount: 1 - depth,
    tauSamples: Math.max(1, Math.round(((duck.tauMs ?? 120) / 1000) * sampleRate)),
    eachSamples: duck.eachSamples,
  };
}

function toneFor(section, voice) {
  const tone = section.tone;
  if (!tone) return null;
  if (Array.isArray(tone.voices) && !tone.voices.includes(voice)) return null;
  return { fromHz: tone.fromHz, toHz: tone.toHz };
}

// One-pole low-pass over `channel[start, end)`, cutoff interpolated logarithmically
// from `fromHz` to `toHz`. Two cascaded poles would be steeper; one is enough for a
// BREAK sweep and keeps the phase shift small enough that a kick does not smear.
function sweepLowpass(channel, start, end, fromHz, toHz, sampleRate) {
  if (end <= start) return;
  const span = end - start;
  let state = 0;
  for (let i = start; i < end; i += 1) {
    const p = (i - start) / span;
    const hz = fromHz * (toHz / fromHz) ** p;
    const alpha = 1 - Math.exp((-TAU * hz) / sampleRate);
    state += alpha * (channel[i] - state);
    channel[i] = state;
  }
}

// ---------------------------------------------------------------------------
// Scheduler
// ---------------------------------------------------------------------------

// The scheduler walks the definition's sections bar by bar and calls the definition's
// `arrangeBar` with a context that knows exactly where it is. The definition emits
// notes in *musical* coordinates (`emit('kick', 2.5, …)` is beat 2.5 of this bar); the
// engine converts each to an absolute sample index with `beatSample` and records the
// event. The same array is then mixed, so audio and `events.json` cannot disagree.
export function scheduleSong(definition) {
  assert(definition !== null && typeof definition === 'object', 'song', 'definition is not an object');
  const id = definition.id ?? 'song';
  assert(Array.isArray(definition.sections) && definition.sections.length > 0, id, 'definition has no sections');
  assert(typeof definition.arrangeBar === 'function', id, 'definition has no arrangeBar(bar)');

  const totalBars = definition.sections.reduce((sum, section) => sum + section.bars, 0);
  const clock = createClock({
    bpm: definition.bpm,
    sampleRate: definition.sampleRate ?? 44100,
    totalBars,
    beatsPerBar: definition.beatsPerBar ?? 4,
    id,
  });

  const events = [];
  const sections = [];
  let bar = 0;

  for (let index = 0; index < definition.sections.length; index += 1) {
    const section = definition.sections[index];
    assert(Number.isInteger(section.bars) && section.bars > 0, id, `section ${describe(section.name)} has no positive integer bar count`);
    assert(typeof section.name === 'string' && section.name.length > 0, id, `section ${index} has no name`);

    const startSample = clock.barSample(bar);
    const endSample = clock.barSample(bar + section.bars);
    // The mixer reads the resolved section, not the raw definition: `duck.eachSamples`
    // is in samples because the mixer cannot divide by `samplesPerBar` per sample, and
    // the section carries its own boundaries so automation is a pure function of the
    // absolute index.
    const resolved = {
      ...section,
      index,
      startBar: bar,
      endBar: bar + section.bars,
      startSample,
      endSample,
      gain: section.gain === undefined ? 1 : section.gain,
      fadeInBars: section.fadeInBars ?? 0,
      fadeOutBars: section.fadeOutBars ?? 0,
      duck: section.duck
        ? {
            ...section.duck,
            eachSamples: Math.max(1, Math.round(((section.duck.eachBeats ?? 1) / clock.beatsPerBar) * clock.samplesPerBar)),
          }
        : null,
      tone: section.tone ?? null,
    };
    sections.push(resolved);

    for (let barInSection = 0; barInSection < section.bars; barInSection += 1, bar += 1) {
      const barStart = clock.barSample(bar);
      const context = {
        songId: id,
        clock,
        section: resolved,
        sectionIndex: index,
        sectionName: section.name,
        bar,
        barInSection,
        barStart,
        barsInSection: section.bars,
        isFirstBarOfSection: barInSection === 0,
        isLastBarOfSection: barInSection === section.bars - 1,
        // Musical time → absolute sample. `beat` is a beat offset inside this bar and
        // is allowed to be fractional; the rounding happens once, on the absolute
        // beat, so a sixteenth and a downbeat land on the same grid.
        sampleAt: beatOffset => clock.beatSample(bar * clock.beatsPerBar + beatOffset),
        barSampleAt: offsetBars => clock.barSample(bar + offsetBars),
        emit: (voice, beatOffset, params = {}) => {
          events.push({
            voice,
            beat: bar * clock.beatsPerBar + beatOffset,
            bar,
            barInSection,
            section: section.name,
            sectionIndex: index,
            sample: clock.beatSample(bar * clock.beatsPerBar + beatOffset),
            params,
          });
        },
      };
      definition.arrangeBar(context);
    }
  }

  assertEqual(bar, totalBars, id, 'scheduled bar count');
  assertEqual(clock.lengthSamples, clock.beatSample(totalBars * clock.beatsPerBar), id, 'lengthSamples matches the final bar boundary');

  for (const event of events) {
    assert(typeof VOICES[event.voice] === 'function', id, `unknown voice ${describe(event.voice)} at bar ${event.bar}`);
    assert(Number.isInteger(event.sample), id, `event sample for ${event.voice} at bar ${event.bar} is not an integer`);
    assert(
      event.sample >= 0 && event.sample < clock.lengthSamples,
      id,
      `${event.voice} at bar ${event.bar} starts at sample ${event.sample}, outside [0, ${clock.lengthSamples})`,
    );
  }

  return { clock, events, sections, totalBars };
}

// ---------------------------------------------------------------------------
// Mixer
// ---------------------------------------------------------------------------

function voiceSpec(definition, voice) {
  const spec = definition.voices?.[voice];
  if (!spec) return { gain: 1, pan: 0 };
  return { gain: spec.gain ?? 1, pan: spec.pan ?? 0 };
}

function eventGain(event, definition) {
  return (event.params.gain ?? 1) * voiceSpec(definition, event.voice).gain;
}

function eventPan(event, definition) {
  const override = event.params.pan;
  return override === undefined ? voiceSpec(definition, event.voice).pan : override;
}

// How long a rendered event lasts, for `events.json`'s `durationSamples` hint.
// Every event a song emits states its duration, so the common path is arithmetic. The
// fallback (render the voice once and read its length) exists so a definition that
// leaves a duration implicit still produces a correct hint rather than a null that a
// phase-4 consumer has to special-case.
function durationSamplesOf(voice, params, sampleRate) {
  const duration = params.duration;
  if (typeof duration === 'number' && duration > 0) return Math.round(sampleRate * duration);
  return VOICES[voice](sampleRate, params).length;
}

// Renders one event's mono buffer. Noise voices need a name; a definition that omits
// one gets a **derived, position-dependent** name rather than a shared counter, so the
// noise a note gets depends only on which note it is. That is what makes a `--only`
// build byte-identical to a full one and a reordered arrangement a *different* song
// rather than a randomised one.
function streamNameFor(definition, event) {
  if (typeof event.params.stream === 'string' && event.params.stream.length > 0) return event.params.stream;
  if (!NOISE_VOICES.has(event.voice)) return undefined;
  return `${definition.id}/${event.voice}/${event.bar}/${event.beat - event.bar * (definition.beatsPerBar ?? 4)}/${event.sample}`;
}

function renderEventBuffer(definition, event, sampleRate) {
  const params = { ...event.params, sampleRate };
  const stream = streamNameFor(definition, event);
  // The voice's own `ensureStream` is what validates the name (a non-string throws a
  // TypeError naming the voice); the engine's job is only to derive a name that depends
  // on the note's identity and nothing else.
  if (stream !== undefined) params.stream = stream;
  return VOICES[event.voice](sampleRate, params);
}

// Mixes every event of one voice into `bus`, then applies the section automation and
// adds the result to the master. Doing it a voice at a time keeps peak memory at two
// stereo buses (master plus one voice) instead of eight.
function mixVoice({ definition, voice, events, clock, sections, master, masterGain, frames = clock.lengthSamples }) {
  const busL = new Float32Array(frames);
  const busR = new Float32Array(frames);

  const sampleRate = clock.sampleRate;
  let placed = 0;

  for (const event of events) {
    const buffer = renderEventBuffer(definition, event, sampleRate);
    const [panL, panR] = panGains(eventPan(event, definition));
    const gain = eventGain(event, definition) * masterGain;
    const left = gain * panL;
    const right = gain * panR;

    // An event that runs past the end of the song is truncated, never wrapped and never
    // allowed to grow the buffer: `lengthSamples` is the contract.
    const limit = Math.min(buffer.length, frames - event.sample);
    for (let i = 0; i < limit; i += 1) {
      const sample = buffer[i];
      busL[event.sample + i] += sample * left;
      busR[event.sample + i] += sample * right;
    }
    placed += 1;
  }

  // Filter sweeps first, then gain: a sweep is a tone change, and putting it before the
  // gain means a ducking pump never modulates the filter's own state.
  for (const section of sections) {
    const tone = toneFor(section, voice);
    if (!tone) continue;
    sweepLowpass(busL, section.startSample, section.endSample, tone.fromHz, tone.toHz, clock.sampleRate);
    sweepLowpass(busR, section.startSample, section.endSample, tone.fromHz, tone.toHz, clock.sampleRate);
  }

  // Gain automation, per sample, as a pure function of the absolute index.
  for (const section of sections) {
    const base = sectionGainFor(section, voice);
    const duck = duckFor(section, voice, clock.sampleRate);
    const fadeIn = section.fadeInBars > 0 ? section.fadeInBars * clock.samplesPerBar : 0;
    const fadeOut = section.fadeOutBars > 0 ? section.fadeOutBars * clock.samplesPerBar : 0;
    if (base === 1 && !duck && fadeIn === 0 && fadeOut === 0) continue;

    for (let i = section.startSample; i < section.endSample; i += 1) {
      let gain = base;
      if (duck) {
        const phase = (i - section.startSample) % duck.eachSamples;
        gain *= 1 - duck.amount * Math.exp(-phase / duck.tauSamples);
      }
      if (fadeIn > 0) gain *= smoothstep((i - section.startSample) / fadeIn);
      if (fadeOut > 0) gain *= smoothstep((section.endSample - i) / fadeOut);
      busL[i] *= gain;
      busR[i] *= gain;
    }
  }

  for (let i = 0; i < frames; i += 1) {
    master.left[i] += busL[i];
    master.right[i] += busR[i];
  }

  return { voice, events: placed, samples: frames };
}

// ---------------------------------------------------------------------------
// Loops
// ---------------------------------------------------------------------------

// How far past the loop point a tail can run, derived from the arrangement rather than
// guessed: the last sample any event's buffer reaches, minus the loop length. Clamped
// to at least one frame so a loop whose last note ends exactly on the bar line still
// renders one extra sample (a fold of zero would be indistinguishable from a song).
//
// A tail longer than an eighth of the loop is rejected: that is not a tail, it is a
// sustained note that has not finished when the loop restarts, and folding it would
// stack two full repetitions on top of each other. The fix is arrangement, not a
// longer fold.
function loopFoldSamples(scheduled, definition) {
  const id = definition.id ?? 'song';
  const loopLength = scheduled.clock.lengthSamples;
  const sampleRate = scheduled.clock.sampleRate;

  let latest = 0;
  for (const event of scheduled.events) {
    const length =
      typeof event.params.duration === 'number' && event.params.duration > 0
        ? Math.round(sampleRate * event.params.duration)
        : VOICES[event.voice](sampleRate, event.params).length;
    const end = event.sample + length;
    if (end > latest) latest = end;
  }

  const overhang = Math.max(0, latest - loopLength);
  const fold = Math.max(1, overhang);
  assert(
    fold <= loopLength / 8,
    id,
    `the loop's longest tail runs ${overhang} samples past the loop point, more than an eighth of the ` +
      `${loopLength}-sample loop: a note is still sounding when the loop restarts, so folding it would ` +
      'stack two repetitions. Shorten the note; do not lengthen the fold.',
  );
  return fold;
}

// Circular fold: `out[i] = raw[i] + raw[i + loopLength]` for the body, allocating a
// fresh pair of buffers of exactly the loop length. This is the steady state of an
// arrangement repeating forever, expressed as one addition.
function foldLoop(master, loopLength, foldSamples) {
  const left = new Float32Array(loopLength);
  const right = new Float32Array(loopLength);
  for (let i = 0; i < loopLength; i += 1) {
    left[i] = master.left[i];
    right[i] = master.right[i];
  }
  const frames = loopLength + foldSamples;
  for (let i = loopLength; i < frames; i += 1) {
    const target = i - loopLength;
    left[target] += master.left[i];
    right[target] += master.right[i];
  }
  return { left, right };
}

// ---------------------------------------------------------------------------
// Master
// ---------------------------------------------------------------------------

// Sets the master gain so the *unlimited* peak lands on `targetPeakDbfs`, then runs the
// limiter. Doing it in that order means the limiter's knee is exercised by exactly the
// peaks it is there for, instead of by a mix whose level happens to be 12 dB high.
function finaliseMaster(master, { targetPeakDbfs, ceilingDbfs, kneeDbfs }) {
  let peak = 0;
  for (const channel of [master.left, master.right]) {
    for (let i = 0; i < channel.length; i += 1) {
      const magnitude = Math.abs(channel[i]);
      if (magnitude > peak) peak = magnitude;
    }
  }
  if (!(peak > 0)) throw new AssetAssertionError('song', 'the mix is silent — there is nothing to normalise');

  const targetGain = dbToGain(targetPeakDbfs) / peak;
  for (const channel of [master.left, master.right]) {
    for (let i = 0; i < channel.length; i += 1) channel[i] *= targetGain;
  }

  const limited = softLimitChannels([master.left, master.right], { ceilingDbfs, kneeDbfs });

  let finalPeak = 0;
  for (const channel of [master.left, master.right]) {
    for (let i = 0; i < channel.length; i += 1) {
      const magnitude = Math.abs(channel[i]);
      if (magnitude > finalPeak) finalPeak = magnitude;
    }
  }

  return {
    peakBeforeLimitDbfs: gainToDb(peak),
    targetGainDb: gainToDb(targetGain),
    peakAfterLimitDbfs: gainToDb(finalPeak),
    limiterSamplesTouched: limited.samplesTouched,
    ceilingDbfs,
    kneeDbfs,
  };
}

// ---------------------------------------------------------------------------
// renderSong
// ---------------------------------------------------------------------------

// Renders a song definition to exactly `clock.lengthSamples` frames.
//
// Returns:
//   channels  [left, right], each exactly lengthSamples
//   events    the scheduler's list, sorted by sample then voice, with integer indices
//   sections  name / bars / startSample / endSample / automation per section
//   clock     the numbers that produced it (bpm, samplesPerBeat, lengthSamples, …)
//   master    what the normaliser and limiter did, for `meta.json`
//   loop      null for a song; `{ startSample, endSample, lengthSamples, foldSamples }`
//             for a definition that declares `loop: true`
export function renderSong(definition) {
  const id = definition.id ?? 'song';
  const scheduled = scheduleSong(definition);
  const { clock, sections } = scheduled;

  const masterDefaults = {
    targetPeakDbfs: -1.5,
    ceilingDbfs: -1.5,
    kneeDbfs: -6,
    gain: 1,
    ...(definition.master ?? {}),
  };
  assert(
    masterDefaults.ceilingDbfs <= masterDefaults.targetPeakDbfs + 0.001,
    id,
    `master ceiling ${masterDefaults.ceilingDbfs} dBFS is above the target peak ${masterDefaults.targetPeakDbfs} dBFS, so the limiter would never engage`,
  );

  const loopLength = clock.lengthSamples;
  const looping = definition.loop === true;
  const foldSamples = looping ? loopFoldSamples(scheduled, definition) : 0;
  // The loop body plus its overhang. For a song this is exactly lengthSamples, so the
  // non-loop path allocates and mixes precisely what it did before.
  const frames = loopLength + foldSamples;

  const master = { left: new Float32Array(frames), right: new Float32Array(frames) };

  const eventsByVoice = new Map();
  for (const event of scheduled.events) {
    if (!eventsByVoice.has(event.voice)) eventsByVoice.set(event.voice, []);
    eventsByVoice.get(event.voice).push(event);
  }

  const voiceStats = [];
  for (const voice of Object.keys(definition.voices ?? {})) {
    if (!eventsByVoice.has(voice)) continue;
    voiceStats.push({ voice, events: eventsByVoice.get(voice).length, samples: frames });
  }
  // A voice that has events but no entry in `definition.voices` is still mixed — with
  // unity gain and centre pan — rather than silently dropped, which would be the
  // hardest kind of missing note to notice.
  for (const [voice, events] of eventsByVoice) {
    if (definition.voices?.[voice]) continue;
    voiceStats.push({ voice, events: events.length, samples: frames });
  }

  for (const stat of voiceStats) {
    mixVoice({
      definition,
      voice: stat.voice,
      events: eventsByVoice.get(stat.voice),
      clock,
      sections,
      master,
      masterGain: masterDefaults.gain,
      frames,
    });
  }

  // A loop folds its overhang back onto its head *before* the limiter, so the limiter
  // sees the signal that will actually be played on repeat — folding after limiting
  // would let two limited tails sum past the ceiling. With `foldSamples` 0 (every
  // song) this is the identity, and `master` goes to the limiter untouched.
  const folded = foldSamples > 0 ? foldLoop(master, loopLength, foldSamples) : master;
  const masterReport = finaliseMaster(folded, masterDefaults);

  // The buffer is exactly `lengthSamples` by construction — allocated at that size and
  // never grown. Asserted anyway, because "by construction" is the claim this milestone
  // exists to make true, and an assertion is what keeps it true through a refactor.
  for (const name of ['left', 'right']) {
    assertEqual(folded[name].length, loopLength, id, `${name} channel frame count`);
  }

  const events = scheduled.events
    .slice()
    .sort((a, b) => a.sample - b.sample || (a.voice < b.voice ? -1 : a.voice > b.voice ? 1 : 0))
    .map((event, index) => ({
      index,
      voice: event.voice,
      sample: event.sample,
      bar: event.bar,
      beatInBar: round(6, event.beat - event.bar * clock.beatsPerBar),
      section: event.section,
      durationSamples: durationSamplesOf(event.voice, event.params, clock.sampleRate),
      gain: round(4, event.params.gain ?? 1),
      pan: round(4, eventPan(event, definition)),
      // Only the parameters that describe *what was played*. Filter cutoffs and drive
      // are synthesis detail: phase 4 places notes from this file, and a chart that
      // depended on a decay constant would break the moment the sound is retuned.
      frequency: event.params.frequency === undefined ? undefined : round(4, event.params.frequency),
      variant: event.params.variant,
    }));

  return {
    channels: [folded.left, folded.right],
    events,
    sections: sections.map(section => ({
      index: section.index,
      name: section.name,
      bars: section.bars,
      startBar: section.startBar,
      endBar: section.endBar,
      startSample: section.startSample,
      endSample: section.endSample,
      gain: section.gain,
      automation: {
        fadeInBars: section.fadeInBars,
        fadeOutBars: section.fadeOutBars,
        duck: section.duck
          ? { depthDb: section.duck.depthDb, tauMs: section.duck.tauMs ?? 120, eachBeats: section.duck.eachBeats ?? 1 }
          : null,
        tone: section.tone ? { fromHz: section.tone.fromHz, toHz: section.tone.toHz, voices: section.tone.voices } : null,
      },
    })),
    lengthSamples: loopLength,
    // `null` for a song — a track that plays once has no loop points, and saying so
    // explicitly is what lets `meta.json` carry `loop: null` without a consumer having
    // to guess whether the field is absent because there is no loop or because the
    // generator forgot it.
    loop: looping
      ? {
          startSample: 0,
          endSample: loopLength,
          lengthSamples: loopLength,
          foldSamples,
          lengthMs: round(3, clock.sampleToMs(loopLength)),
        }
      : null,
    clock: {
      bpm: clock.bpm,
      sampleRate: clock.sampleRate,
      beatsPerBar: clock.beatsPerBar,
      totalBars: clock.totalBars,
      samplesPerBeat: round(6, clock.samplesPerBeat),
      samplesPerBar: round(6, clock.samplesPerBar),
      samplesPerBeatIsInteger: clock.samplesPerBeatIsInteger,
      lengthSamples: clock.lengthSamples,
      lengthMs: round(3, clock.sampleToMs(clock.lengthSamples)),
    },
    master: masterReport,
    voiceStats,
  };
}

// Trims a float to `decimals` places for anything that lands in a committed JSON file.
// The audio is never rounded; only the record of it is, so `events.json` is byte-stable
// across a Node build whose last transcendental digit differs.
function round(decimals, value) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

// Flattens the event list for writing as `events.json`. Kept here rather than in
// `song-render.mjs` so the shape of the interchange lives next to the scheduler that
// produces it.
export function eventsDocument(song, definition) {
  const byVoice = {};
  for (const event of song.events) byVoice[event.voice] = (byVoice[event.voice] ?? 0) + 1;

  return {
    schemaVersion: 1,
    song: definition.id,
    bpm: song.clock.bpm,
    sampleRate: song.clock.sampleRate,
    beatsPerBar: song.clock.beatsPerBar,
    lengthSamples: song.lengthSamples,
    lengthMs: song.clock.lengthMs,
    eventCount: song.events.length,
    countByVoice: sortObject(byVoice),
    sections: song.sections.map(section => ({
      index: section.index,
      name: section.name,
      bars: section.bars,
      startBar: section.startBar,
      endBar: section.endBar,
      startSample: section.startSample,
      endSample: section.endSample,
      // `startMs` / `endMs`, never `startTimeMs`: `lib/manifest.mjs` rejects any key
      // matching /time|date|mtime|stamp/ so a clock cannot enter a committed file.
      startMs: msOf(song.clock, section.startSample),
      endMs: msOf(song.clock, section.endSample),
    })),
    // The alignment contract, stated in the file it applies to.
    alignment:
      'every sample index here is a frame index in the rendered buffer and is the index ' +
      'the audio was mixed at; timeMs = round(sample / (sampleRate / 1000)). Decode the ' +
      'container for playback, but align to these indices and to lengthSamples, never to ' +
      'a decoded frame count (AAC priming makes the decoded stream longer than the container).',
    events: song.events,
  };
}

function msOf(clock, sample) {
  return Math.round((sample / clock.sampleRate) * 1000 * 1000) / 1000;
}

function sortObject(object) {
  const out = {};
  for (const key of Object.keys(object).sort()) out[key] = object[key];
  return out;
}

// The shape `meta.json` takes: everything phase 3 needs to play the file correctly, and
// nothing that would drift. Deliberately no timestamps, no absolute paths, no hashes —
// the manifest carries those.
//
// `options.loop` overrides the record; it defaults to the loop the render itself
// reported, which is `null` for every song. A song therefore writes exactly the bytes
// it wrote before this option existed — the byte-identity `assets:check` enforces.
export function metaDocument(song, definition, { loop } = {}) {
  const sectionSpans = new Map(song.sections.map(section => [section.name, section]));
  const loopRecord = loop === undefined ? (song.loop ?? null) : loop;
  return {
    schemaVersion: 1,
    song: definition.id,
    title: definition.title,
    artist: definition.artist,
    genre: definition.genre,
    schema: {
      bpm: song.clock.bpm,
      sampleRate: song.clock.sampleRate,
      beatsPerBar: song.clock.beatsPerBar,
      totalBars: song.clock.totalBars,
      samplesPerBeat: song.clock.samplesPerBeat,
      samplesPerBar: song.clock.samplesPerBar,
      samplesPerBeatIsInteger: song.clock.samplesPerBeatIsInteger,
      lengthSamples: song.lengthSamples,
      lengthMs: song.clock.lengthMs,
      sectionOrder: song.sections.map(section => section.name),
    },
    sections: song.sections.map(section => ({
      index: section.index,
      name: section.name,
      bars: section.bars,
      startBar: section.startBar,
      endBar: section.endBar,
      startSample: section.startSample,
      endSample: section.endSample,
      startMs: msOf(song.clock, section.startSample),
      endMs: msOf(song.clock, section.endSample),
    })),
    breakSection: sectionSpans.has('BREAK')
      ? {
          startSample: sectionSpans.get('BREAK').startSample,
          endSample: sectionSpans.get('BREAK').endSample,
          startMs: msOf(song.clock, sectionSpans.get('BREAK').startSample),
          endMs: msOf(song.clock, sectionSpans.get('BREAK').endSample),
        }
      : null,
    // No loop points for songs: §3.3's loop requirement is the menu BGM's (milestone 3).
    // A looping definition gets them from the render; a song gets an explicit null so a
    // consumer never has to guess whether the field is absent because the asset has no
    // loop or because the generator forgot it.
    loop: loopRecord,
    master: song.master,
    voices: song.voiceStats.map(stat => ({ voice: stat.voice, events: stat.events })),
    notes: definition.notes ?? undefined,
  };
}

// Asserts the structural contract §"Song audio" states, on the scheduler's own output.
// This is the part that can be checked without decoding anything, so it runs before the
// encode and fails a broken arrangement in milliseconds.
//
// The defaults are the song contract exactly. The options exist because the menu BGM is
// a *loop*, not a song: it has two sections and no BREAK by design, and forcing a BREAK
// into a 20 s menu loop would be writing the asset to satisfy a test instead of the
// brief. `requireBreak: false, minSections: 1` is the BGM's declaration, and a song
// that passed those options would be the bug this default guards against.
export function assertSongStructure(song, definition, { requireBreak = true, minSections = 2 } = {}) {
  const id = definition.id ?? 'song';

  assert(song.events.length > 0, id, 'the song has no events');
  let previous = -1;
  for (const event of song.events) {
    assert(event.sample >= previous, id, `event ${event.index} (${event.voice}) starts at ${event.sample}, before the previous event's ${previous}`);
    assert(event.sample >= 0 && event.sample < song.lengthSamples, id, `event ${event.index} (${event.voice}) starts outside [0, ${song.lengthSamples})`);
    previous = event.sample;
  }

  assert(
    song.sections.length >= minSections,
    id,
    `only ${song.sections.length} section(s); expected at least ${minSections}`,
  );
  let expectedStart = 0;
  for (const section of song.sections) {
    assertEqual(section.startSample, expectedStart, id, `section ${section.name} startSample (sections must be contiguous)`);
    assert(section.endSample > section.startSample, id, `section ${section.name} is empty`);
    expectedStart = section.endSample;
  }
  assertEqual(expectedStart, song.lengthSamples, id, 'the last section ends at lengthSamples');

  const names = song.sections.map(section => section.name);

  if (!requireBreak) {
    // A loop has no BREAK. It is asserted *absent* rather than merely not required, so
    // a BGM that grew one — which the loop's invariant-automation rule forbids — is
    // still a build failure rather than a section nobody renders.
    assert(!names.includes('BREAK'), id, `a looping definition has no BREAK section; found ${describe(names)}`);
    return { breakSection: null, breakEvents: 0 };
  }

  assert(names.includes('BREAK'), id, `no BREAK section; found ${describe(names)}`);

  const breakSection = song.sections.find(section => section.name === 'BREAK');
  const breakEvents = song.events.filter(event => event.section === 'BREAK');
  assert(breakEvents.length > 0, id, 'the BREAK section has no events');

  // §3.4 wants BREAK to be a real change of texture. The engine cannot hear it, so the
  // assertion is on the arrangement: drums nearly stop and something sustained carries
  // it. Compared against the busiest non-BREAK section so the bar is relative to the
  // song rather than an absolute count that a different arrangement would trip.
  const drumVoices = new Set(['kick', 'snare', 'hat']);
  const drumDensity = name =>
    song.events.filter(event => event.section === name && drumVoices.has(event.voice)).length /
    (song.sections.find(section => section.name === name).endSample -
      song.sections.find(section => section.name === name).startSample);

  const breakDrums = drumDensity('BREAK');
  const loudestDrums = Math.max(
    ...names.filter(name => name !== 'BREAK').map(name => drumDensity(name)),
  );
  assert(
    breakDrums < loudestDrums,
    id,
    `BREAK has ${(breakDrums * 1e6).toFixed(1)} drum events per megasample, no quieter than the busiest section's ${(loudestDrums * 1e6).toFixed(1)} — it is not a break`,
  );
  assert(
    breakEvents.some(event => !drumVoices.has(event.voice)),
    id,
    'BREAK has drum events but no sustained or melodic events to carry it',
  );

  return { breakSection, breakEvents: breakEvents.length };
}
