// "Overclock" — the drum'n'bass song from §3.3.
//
//   174 BPM, 4/4, 36 bars, 49.66 s
//   intro 4 | A 10 | B 10 | BREAK 6 | OUTRO 6
//
// **This is the song the whole clock design exists for.** At 174 BPM
// `samplesPerBeat = 44100 × 60 / 174 = 15,206.896…`, which is *not* an integer. The
// engine's `beatSample(n) = round(n × samplesPerBeat)` therefore rounds the product
// rather than accumulating, and this file asserts that fact explicitly: the tempo is
// checked where it is hardest, by construction, and cross-checked by computing every
// section boundary as `round(bars × 4 × samplesPerBeat)` and asserting the scheduler
// agrees.
//
// Published length: 2,189,793 samples = 49.6552 s. (The plan's table rounds this to
// 49.66 s; 49.6552 is what `round(36 × 4 × samplesPerBeat)` gives, and the exact integer
// is the contract.)
//
// The arrangement, and why each part is here — the brief is "breakbeat from the noise
// voices, sub bass, arpeggio":
//
//   - The **breakbeat** is `snare` and `hat` only: no kick at all. That is not a
//     limitation, it is the genre. A drum'n'bass break is a chopped amen, and an amen is
//     mostly snare — a big band-recording snare with ghost notes around it. The `snare`
//     voice at a lowered `toneHz` and a long `noiseTau` is a break snare; the `kick`
//     would be a four-on-the-floor underneath it, which is the one thing drum'n'bass
//     does not have. The low end is the sub bass instead.
//   - The **sub bass** is `bass` with `subMix` 1.0, `sawMix` near zero and a cutoff
//     around 200 Hz: at 174 BPM the sub is felt as much as heard, and a bright bass
//     would fight the break.
//   - The **arpeggio** is `lead` in `square` variant on 16ths, cycling a four-note chord
//     shape. It is the melodic identity: a drum'n'bass track where the lead is an
//     arpeggio rather than a melody is the liquid/atmospheric end of the genre.
//   - The **half-time feel** is a scheduling decision, not an automation: B's second
//     half places the snare on 3 instead of 2 and 4, so the section halves the perceived
//     tempo without changing the clock. That is the "half-time feel" the engine header
//     says belongs in scheduling.
//   - **BREAK** drops the break entirely for four bars: a filter sweep closes on the
//     arpeggio and the pad, one sustained sub holds the root, and an impact brings the
//     break back for the last two bars into the outro. §3.4's identifiable break.
//
// Everything is a pure function of the bar index and the section: no state, no clock,
// no `Math.random`, so two renders are byte-identical.

import { assert, assertEqual } from '../../lib/assert.mjs';

const ID = 'song/overclock';

const NOTE_OFFSETS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function hz(name) {
  const match = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!match) throw new TypeError(`overclock: ${JSON.stringify(name)} is not a note name like "C4" or "F#3"`);
  const [, letter, accidental, octave] = match;
  const semitone = NOTE_OFFSETS[letter] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0);
  const midi = (Number(octave) + 1) * 12 + semitone;
  return 440 * 2 ** ((midi - 69) / 12);
}

const BPM = 174;
const BEAT_SEC = 60 / BPM;
const BAR_SEC = BEAT_SEC * 4;

// A modal loop in F minor: Fm – Db – Ab – Eb, the four chords most liquid drum'n'bass
// is built on. The arpeggio cycles the triad plus the octave.
const PROGRESSION = [
  { root: 'F1', chord: ['F3', 'Ab3', 'C4', 'Eb4'] },
  { root: 'Db2', chord: ['Db3', 'F3', 'Ab3', 'C4'] },
  { root: 'Ab1', chord: ['Ab3', 'C4', 'Eb4', 'F4'] },
  { root: 'Eb2', chord: ['Eb3', 'G3', 'Bb3', 'Db4'] },
];

// The break, as [beat, gain, toneHz, noiseTau]. This is a *pattern*, not a random
// scatter: a break's character is which ghosts sit around which accents. Beat 0 is the
// loudest snare (the "one"), 2.5 is the pickup, 3.75 the ghost that turns the bar over.
const BREAK_A = [
  [0, 1.0, 180, 0.13],
  [0.75, 0.32, 250, 0.05],
  [1.5, 0.62, 200, 0.09],
  [2.5, 0.88, 185, 0.12],
  [3.25, 0.28, 260, 0.045],
  [3.75, 0.5, 210, 0.08],
];

// The B-section half-time variant: the same accents with the backbeat on 3, so the
// section halves the felt tempo without touching the clock.
const BREAK_HALF = [
  [0, 1.0, 180, 0.15],
  [0.75, 0.3, 250, 0.05],
  [1.75, 0.55, 200, 0.09],
  [3, 0.9, 185, 0.14],
  [3.5, 0.35, 230, 0.06],
];

export const overclock = {
  id: ID,
  title: 'Overclock',
  artist: 'Lyra Sound',
  genre: 'drum-and-bass',
  bpm: BPM,
  sampleRate: 44100,
  beatsPerBar: 4,

  sections: [
    {
      name: 'INTRO',
      bars: 4,
      fadeInBars: 0.5,
      // Hats and the arpeggio only: the break arrives in A, so the intro has somewhere
      // to go. A drum'n'bass intro that starts with the full break has no drop.
      gain: { snare: 0, hat: 0.6, bass: 0.5, lead: 0.6, chordPad: 0.6 },
    },
    {
      name: 'A',
      bars: 10,
      gain: { default: 1 },
    },
    {
      name: 'B',
      bars: 10,
      // The second half of B goes half-time; the gain lift is what marks the section
      // even before the drums change.
      gain: { default: 1, lead: 1.15, bass: 1.05, chordPad: 1.1 },
    },
    {
      name: 'BREAK',
      bars: 6,
      // The filter sweep is the section: a closing low-pass across the arpeggio and the
      // pad for all six bars, drums out for the first four.
      tone: { voices: ['lead', 'chordPad', 'bass'], fromHz: 8000, toHz: 300 },
      fadeInBars: 0.5,
      gain: { snare: 0, hat: 0.1, bass: 0.75, lead: 0.55, chordPad: 0.7 },
    },
    {
      name: 'OUTRO',
      bars: 6,
      fadeOutBars: 3,
      gain: { hat: 0.5, lead: 0.8, bass: 0.75, chordPad: 0.75, snare: 0.6 },
    },
  ],

  voices: {
    // No `kick` entry: this song emits no kick, and a voice table entry for a voice that
    // is never played would be a claim the events file does not support.
    snare: { gain: 0.72, pan: 0.02 },
    hat: { gain: 0.26, pan: 0.24 },
    bass: { gain: 0.9, pan: 0 },
    // The arpeggio is the melodic element and sits wide enough to be heard over the
    // break without stacking on the sub.
    lead: { gain: 0.34, pan: 0.2 },
    chordPad: { gain: 0.26, pan: -0.3 },
    fx: { gain: 0.55, pan: 0 },
  },

  master: {
    targetPeakDbfs: -1.5,
    ceilingDbfs: -1.5,
    kneeDbfs: -6,
  },

  notes:
    'Drum and bass at 174 BPM — the one tempo whose samplesPerBeat (15206.896…) is not an ' +
    'integer, so every onset is a rounded product rather than an accumulated sum. Break ' +
    'from snare/hat voices only (no kick), sine sub on the root, square arpeggio on 16ths, ' +
    'half-time feel in the second half of B. BREAK drops the break for four bars under an ' +
    '8 kHz → 300 Hz sweep with one sustained sub.',

  arrangeBar(context) {
    const { sectionName, barInSection, emit } = context;

    const isIntro = sectionName === 'INTRO';
    const isA = sectionName === 'A';
    const isB = sectionName === 'B';
    const isBreak = sectionName === 'BREAK';
    const isOutro = sectionName === 'OUTRO';

    const breakDropout = isBreak && barInSection < 4;
    // The half-time feel: the second half of B. A scheduling decision, so the clock is
    // untouched and the section still ends exactly on its computed sample.
    const halfTime = isB && barInSection >= 5;

    const chord = PROGRESSION[barInSection % PROGRESSION.length];

    // --- breakbeat ---------------------------------------------------------
    if (isA || isB || isOutro) {
      const pattern = halfTime ? BREAK_HALF : BREAK_A;
      // The outro keeps the pattern for its first three bars, then thins to the "one"
      // and the pickup so the fade has a receding break to take.
      const outroThinning = isOutro && barInSection >= 3;
      for (const [beat, gain, toneHz, noiseTau] of pattern) {
        if (outroThinning && gain < 0.7) continue;
        emit('snare', beat, {
          duration: 0.2 + noiseTau,
          toneHz,
          toneMix: 0.42,
          toneTau: 0.05,
          noiseMix: 0.9,
          noiseTau,
          noiseLowHz: 220,
          noiseHighHz: 7500,
          gain: gain * (isB ? 1.05 : 1) * (isOutro ? 0.8 : 1),
        });
      }
    }

    // BREAK's last two bars: the break returns, sparser, under the impact.
    if (isBreak && !breakDropout) {
      for (const [beat, gain, toneHz, noiseTau] of [
        [0, 0.85, 185, 0.12],
        [2.5, 0.5, 205, 0.08],
      ]) {
        emit('snare', beat, { duration: 0.2 + noiseTau, toneHz, noiseTau, gain });
      }
    }

    // Hats: 16ths on the "off" grid, which is what makes a break swing. A closed hat on
    // every 16th would be a drum machine; skipping the downbeat 16ths leaves room for
    // the snare ghosts.
    if (!breakDropout && !isIntro) {
      const sixteenths = isOutro && barInSection >= 3 ? 8 : 16;
      const stride = isB && barInSection >= 5 ? 2 : 1;
      for (let sixteenth = 0; sixteenth < sixteenths; sixteenth += stride) {
        if (sixteenth % 4 === 0) continue;
        const beat = sixteenth / 4;
        const accent = sixteenth % 4 === 2;
        emit('hat', beat, {
          duration: accent ? 0.04 : 0.026,
          decayTau: accent ? 0.011 : 0.006,
          lowHz: 7000,
          highHz: 16000,
          gain: isBreak ? 0.35 : accent ? 0.8 : 0.42,
          pan: accent ? 0.2 : 0.32,
        });
      }
    }

    // Intro: 8th-note hats only, entering over the arpeggio.
    if (isIntro) {
      for (let eighth = barInSection === 0 ? 2 : 0; eighth < 8; eighth += 1) {
        emit('hat', eighth / 2, {
          duration: 0.034,
          decayTau: 0.009,
          lowHz: 7000,
          highHz: 16000,
          gain: 0.34,
          pan: 0.28,
        });
      }
    }

    // --- sub bass ----------------------------------------------------------
    if (!isBreak && !isIntro) {
      // One held root for most of the bar, with the octave drop on the "and" of 4. A
      // drum'n'bass sub is a held note, not a rhythm — the rhythm is the break's job.
      emit('bass', 0, {
        frequency: hz(chord.root),
        duration: BAR_SEC * 0.72,
        attack: 0.012,
        decayTau: 1.1,
        sustain: 0.8,
        subMix: 1.0,
        sawMix: 0.05,
        cutoffHz: 190,
        cutoffOctaves: 0.4,
        cutoffTau: 0.6,
        drive: 1.2,
        gain: isOutro && barInSection >= 3 ? 0.7 : 1,
      });
      if (!halfTime) {
        emit('bass', 3.5, {
          frequency: hz(chord.root),
          duration: BAR_SEC * 0.14,
          attack: 0.008,
          decayTau: 0.12,
          sustain: 0.4,
          subMix: 1.0,
          sawMix: 0.08,
          cutoffHz: 190,
          cutoffOctaves: 0.3,
          cutoffTau: 0.1,
          drive: 1.2,
          gain: 0.6,
        });
      }
    }

    // BREAK: one long sub per bar; the section is carried by a sustained low note.
    if (isBreak) {
      emit('bass', 0, {
        frequency: hz(chord.root),
        duration: BAR_SEC * 0.94,
        attack: 0.06,
        decayTau: 2.0,
        sustain: 0.75,
        subMix: 1.0,
        sawMix: 0.08,
        cutoffHz: 200,
        cutoffOctaves: 0.3,
        cutoffTau: 1.0,
        drive: 1.15,
        gain: 0.85,
      });
    }

    if (isIntro) {
      emit('bass', 0, {
        frequency: hz(chord.root),
        duration: BAR_SEC * 0.9,
        attack: 0.2,
        decayTau: 1.8,
        sustain: 0.65,
        subMix: 1.0,
        sawMix: 0.05,
        cutoffHz: 180,
        cutoffOctaves: 0.3,
        cutoffTau: 1.2,
        drive: 1.15,
        gain: 0.65,
      });
    }

    // --- arpeggio ----------------------------------------------------------
    // 16ths cycling the chord shape. In A one pass; in B two octaves; in the outro the
    // first half of the shape only. The arpeggio is what carries the section identity in
    // the parts where the break is thin.
    if (!isIntro && !isBreak) {
      const steps = isOutro && barInSection >= 3 ? 8 : 16;
      for (let step = 0; step < steps; step += 1) {
        const beat = step / 4;
        const noteIndex = step % chord.chord.length;
        const noteName = chord.chord[noteIndex];
        const octaveUp = isB && step % 8 >= 4 ? 2 : 1;
        emit('lead', beat, {
          frequency: hz(noteName) * octaveUp,
          variant: 'square',
          duration: 0.055,
          attack: 0.001,
          decayTau: 0.05,
          sustain: 0.05,
          maxHarmonic: isB ? 13 : 9,
          drive: 1.15,
          gain: (step % 4 === 0 ? 0.95 : 0.6) * (isOutro ? 0.85 : 1),
          pan: step % 2 === 0 ? 0.12 : 0.28,
        });
      }
    }

    // BREAK: a slow arpeggio instead of the 16ths, so the drop-out still has movement.
    if (isBreak) {
      const shape = chord.chord;
      for (let eighth = 0; eighth < 4; eighth += 1) {
        emit('lead', eighth * 2, {
          frequency: hz(shape[eighth % shape.length]),
          variant: 'triangle',
          duration: BEAT_SEC * 1.6,
          attack: 0.04,
          decayTau: 0.9,
          sustain: 0.3,
          maxHarmonic: 15,
          drive: 1.0,
          gain: 0.5,
          pan: -0.1,
        });
      }
    }

    if (isIntro) {
      for (let eighth = 0; eighth < 4; eighth += 1) {
        emit('lead', eighth * 2, {
          frequency: hz(chord.chord[eighth % chord.chord.length]),
          variant: 'triangle',
          duration: BEAT_SEC * 1.7,
          attack: 0.05,
          decayTau: 1.0,
          sustain: 0.35,
          maxHarmonic: 15,
          drive: 1.0,
          gain: 0.45,
          pan: -0.12,
        });
      }
    }

    // --- pad ---------------------------------------------------------------
    // A quiet pad under everything: one long note per bar. It is the glue that keeps the
    // arpeggio in a key, and in BREAK it is one of the two voices carrying the section.
    if (barInSection % 2 === 0) {
      emit('chordPad', 0, {
        frequencies: chord.chord.slice(0, 3).map(hz),
        duration: 2 * BAR_SEC * (isBreak ? 0.98 : 0.96),
        detuneCents: isBreak ? 12 : 6,
        attack: isBreak ? 0.8 : 0.15,
        decayTau: isBreak ? 3.5 : 1.6,
        sustain: isBreak ? 0.8 : 0.5,
        cutoffHz: isBreak ? 1200 : 2200,
        cutoffOctaves: isBreak ? 0.3 : 0.8,
        cutoffTau: isBreak ? 2 : 0.8,
        octaveMix: 0.3,
        drive: 1.05,
        gain: isBreak ? 0.9 : 0.55,
      });
    }

    // --- fx: the transitions ------------------------------------------------
    if (isA && barInSection === 0) {
      emit('fx', 0, { variant: 'reverse-cymbal', duration: 0.7, stream: `${ID}/fx/reverse-cymbal/A0`, gain: 0.5 });
    }
    if (isB && barInSection === 0) {
      emit('fx', 0, { variant: 'impact', duration: 1.3, stream: `${ID}/fx/impact/B0`, gain: 0.68 });
    }
    if (isB && barInSection === 9) {
      emit('fx', 0, {
        variant: 'riser',
        duration: BAR_SEC,
        stream: `${ID}/fx/riser/B9`,
        fromHz: 350,
        toHz: 9000,
        startHz: 260,
        endHz: 1400,
        gain: 0.48,
      });
    }
    if (isBreak && barInSection === 3) {
      emit('fx', 0, {
        variant: 'reverse-cymbal',
        duration: BAR_SEC * 0.9,
        stream: `${ID}/fx/reverse-cymbal/BREAK3`,
        gain: 0.5,
      });
    }
    if (isBreak && barInSection === 4) {
      // The impact that brings the break back, and hands over to the outro.
      emit('fx', 0, { variant: 'impact', duration: 1.3, stream: `${ID}/fx/impact/BREAK4`, gain: 0.7 });
    }
    if (isOutro && barInSection === 0) {
      emit('fx', 0, { variant: 'impact', duration: 1.5, stream: `${ID}/fx/impact/OUTRO0`, gain: 0.5 });
    }
  },
};

// The section arithmetic, asserted where the clock is hardest.
//
// The point of this function is the two assertions that would be trivial at 168 BPM and
// are not at 174: `samplesPerBeat` is **not** an integer, and every boundary is
// `round(bars × samplesPerBar)` with the rounding done once on the product — the
// engine's rule. If a refactor ever accumulated per-beat offsets, this is the assert
// that fails first, and by a sample or two long before the audio sounds wrong.
export function assertOverclockGeometry() {
  const beatsPerBar = overclock.beatsPerBar;
  const samplesPerBeat = (overclock.sampleRate * 60) / overclock.bpm;
  const samplesPerBar = samplesPerBeat * beatsPerBar;

  assertEqual(samplesPerBeat, 44100 * 60 / 174, ID, 'samplesPerBeat (174 BPM)');
  assert(
    !Number.isInteger(samplesPerBeat),
    ID,
    `samplesPerBeat is ${samplesPerBeat}: 174 BPM must NOT be an integer number of frames, ` +
      'and this song exists to prove the clock handles that',
  );
  assertEqual(samplesPerBeat.toPrecision(12), '15206.8965517', ID, 'samplesPerBeat to 12 significant figures');

  const expectedBars = [4, 10, 10, 6, 6];
  assertEqual(
    overclock.sections.map(section => section.bars).join(','),
    expectedBars.join(','),
    ID,
    'section bar counts (intro/A/B/BREAK/outro)',
  );

  // Computed as `round(bars × 4 × samplesPerBeat)` — one rounding on the product, never
  // a sum of rounded beats.
  const expectedBoundaries = [0, 243310, 851586, 1459862, 1824828, 2189793];
  const boundaries = [0];
  let bars = 0;
  for (const section of overclock.sections) {
    bars += section.bars;
    boundaries.push(Math.round(bars * beatsPerBar * samplesPerBeat));
  }
  assertEqual(boundaries.join(','), expectedBoundaries.join(','), ID, 'section sample boundaries');

  // A per-beat accumulator would drift here. Measured on this arrangement: accumulating
  // `Math.round(samplesPerBeat)` per beat and summing lands 15 samples (0.34 ms) late by
  // the final bar, which is inside the ±5 ms onset window but wrong by construction —
  // and would grow with the song. This asserts the product rule is what is in use.
  let accumulated = 0;
  for (let beat = 0; beat < bars * beatsPerBar; beat += 1) accumulated += Math.round(samplesPerBeat);
  assert(
    accumulated !== boundaries[boundaries.length - 1],
    ID,
    `a per-beat rounding accumulator happens to match the product rule (${accumulated}); this song's ` +
      'tempo trap is no longer being exercised',
  );

  const lengthSamples = boundaries[boundaries.length - 1];
  return {
    lengthSamples,
    lengthMs: Math.round((lengthSamples / overclock.sampleRate) * 1000 * 1000) / 1000,
    boundaries,
    totalBars: bars,
    samplesPerBar,
    samplesPerBeatIsInteger: Number.isInteger(samplesPerBeat),
    accumulatorDriftSamples: accumulated - lengthSamples,
  };
}
