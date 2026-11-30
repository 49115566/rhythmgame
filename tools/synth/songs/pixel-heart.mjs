// "Pixel Heart" — the chiptune song from §3.3.
//
//   140 BPM, 4/4, 28 bars, 48.00 s
//   intro 4 | A 8 | B 8 | BREAK 4 | OUTRO 4
//
// At 140 BPM `samplesPerBeat` is exactly 18,900, so every bar is 75,600 frames and the
// five section boundaries are exact integers (0 / 302,400 / 907,200 / 1,512,000 /
// 1,814,400 / 2,116,800). Asserted below, like the other songs'.
//
// The arrangement, and why each part is here — the brief is "square and triangle leads,
// noise drums":
//
//   - The **square lead** is the melody: `lead/square`, additive odd harmonics, on the
//     hook. A chiptune lead is a pulse wave, and the square is pulse at 50% duty — the
//     brightness is the whole character.
//   - The **triangle lead** is `lead/triangle` (the second new voice capability): odd
//     harmonics at 1/h², which is the NES's triangle channel — soft, hollow, and the
//     counter-voice under a square melody. A square on square is one voice; square plus
//     triangle is a two-channel chip tune.
//   - The **noise drums** are `snare` and `hat` with narrow bands and short decays: a
//     chip's noise channel is a single LFSR, so its "snare" is a noise burst with almost
//     no tuned body and its "hat" is a very short high burst. `kick` stays, but short
//     and clicky — a chip kick is a noise-and-pitch blip, not a 150 ms boom.
//   - The **thump** is `bass` with `sawMix` high and a bright cutoff: chiptune bass is a
//     pulse channel playing a saw-ish thump, not a sine sub.
//   - **BREAK** drops the drums for three bars: a filter sweep closes on the square and
//     triangle leads with one sustained triangle holding the chord, an impact lands on
//     the fourth bar with the drums back, handing over to the outro. §3.4's break.
//
// Everything is a pure function of the bar index and the section: no state, no clock,
// no `Math.random`, so two renders are byte-identical.

import { assert, assertEqual } from '../../lib/assert.mjs';

const ID = 'song/pixel-heart';

const NOTE_OFFSETS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function hz(name) {
  const match = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!match) throw new TypeError(`pixel-heart: ${JSON.stringify(name)} is not a note name like "C4" or "F#3"`);
  const [, letter, accidental, octave] = match;
  const semitone = NOTE_OFFSETS[letter] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0);
  const midi = (Number(octave) + 1) * 12 + semitone;
  return 440 * 2 ** ((midi - 69) / 12);
}

const BPM = 140;
const BEAT_SEC = 60 / BPM;
const BAR_SEC = BEAT_SEC * 4;

// C major with a borrowed bVI, which is the tonal colour most upbeat chiptune uses: a
// bright I–V–vi–IV loop with one Ab chord in the B section to lift the second half.
const PROGRESSION = [
  { root: 'C2', chord: ['C4', 'E4', 'G4'] },
  { root: 'G2', chord: ['G3', 'B3', 'D4'] },
  { root: 'A2', chord: ['A3', 'C4', 'E4'] },
  { root: 'F2', chord: ['F3', 'A3', 'C4'] },
];

const BRIDGE = [
  { root: 'Ab2', chord: ['Ab3', 'C4', 'Eb4'] },
  { root: 'Eb2', chord: ['Eb3', 'G3', 'Bb3'] },
  { root: 'F2', chord: ['F3', 'A3', 'C4'] },
  { root: 'G2', chord: ['G3', 'B3', 'D4'] },
];

// The hook, as [beatInPhrase, noteName, durationBeats] over a two-bar phrase. Stepwise
// with a leap on the third beat: chiptune melodies are singable because they are short
// and syllabic, the same reason a NES overworld theme sticks.
const HOOK = [
  [0, 'G4', 0.5],
  [0.5, 'A4', 0.5],
  [1, 'C5', 1],
  [2, 'E5', 0.5],
  [2.5, 'D5', 0.5],
  [3, 'C5', 0.5],
  [3.5, 'A4', 0.5],
  [4, 'G4', 0.5],
  [4.5, 'A4', 0.5],
  [5, 'C5', 1.5],
  [6.5, 'D5', 0.5],
  [7, 'E5', 1],
];

// The triangle's counter-line, a third/sixth below the hook. Stated separately rather
// than derived, because a "harmonise by subtracting degrees" function would put it in
// the wrong octave half the time and the point is that two channels agree.
const COUNTER = [
  [0, 'E4', 1],
  [1, 'G4', 1],
  [2, 'C5', 1],
  [3, 'G4', 1],
  [4, 'E4', 1],
  [5, 'G4', 1.5],
  [6.5, 'A4', 0.5],
  [7, 'G4', 1],
];

function voiceSpectrum() {
  return {
    // A chip kick is short and clicky; it stays quiet because the melody carries.
    kick: { gain: 0.8, pan: 0 },
    snare: { gain: 0.5, pan: 0.05 },
    hat: { gain: 0.24, pan: 0.22 },
    bass: { gain: 0.7, pan: 0 },
    // Two leads, panned apart: the two channels of a chip tune.
    lead: { gain: 0.38, pan: 0.14 },
    chordPad: { gain: 0.22, pan: -0.26 },
    fx: { gain: 0.5, pan: 0 },
  };
}

export const pixelHeart = {
  id: ID,
  title: 'Pixel Heart',
  artist: 'Lyra Sound',
  genre: 'chiptune',
  bpm: BPM,
  sampleRate: 44100,
  beatsPerBar: 4,

  sections: [
    {
      name: 'INTRO',
      bars: 4,
      fadeInBars: 0.5,
      // The triangle alone states the counter-line, then the square arrives in A. Two
      // channels entering one at a time is how a chip tune builds without a riser.
      gain: { kick: 0, snare: 0, hat: 0.5, bass: 0.5, chordPad: 0.6 },
    },
    {
      name: 'A',
      bars: 8,
      gain: { default: 1 },
    },
    {
      name: 'B',
      bars: 8,
      // The bridge progression, both leads, and the hook an octave up on the last bar.
      gain: { default: 1, lead: 1.1, bass: 1.05 },
    },
    {
      name: 'BREAK',
      bars: 4,
      // The filter sweep is the section: a closing low-pass over both leads and the pad
      // for all four bars, drums out for the first three.
      tone: { voices: ['lead', 'chordPad', 'bass'], fromHz: 7000, toHz: 700 },
      fadeInBars: 0.5,
      gain: { kick: 0, snare: 0, hat: 0.1, bass: 0.7, lead: 0.75, chordPad: 0.75 },
    },
    {
      name: 'OUTRO',
      bars: 4,
      fadeOutBars: 2,
      gain: { hat: 0.45, lead: 0.85, bass: 0.75, snare: 0.45, kick: 0.7 },
    },
  ],

  voices: voiceSpectrum(),

  master: {
    targetPeakDbfs: -1.5,
    ceilingDbfs: -1.5,
    kneeDbfs: -6,
  },

  notes:
    'Chiptune at 140 BPM. Square lead on the hook with a triangle counter-line a third below, ' +
    'noise drums (short snare body, very short hats), pulse-ish bass thump. BREAK drops the ' +
    'drums for three bars under a 7 kHz → 700 Hz sweep with a sustained triangle, then an ' +
    'impact returns to the outro.',

  arrangeBar(context) {
    const { sectionName, barInSection, emit } = context;

    const isIntro = sectionName === 'INTRO';
    const isA = sectionName === 'A';
    const isB = sectionName === 'B';
    const isBreak = sectionName === 'BREAK';
    const isOutro = sectionName === 'OUTRO';

    const breakDropout = isBreak && barInSection < 3;

    const progression = isB ? BRIDGE : PROGRESSION;
    const chord = progression[barInSection % progression.length];

    // --- square lead: the hook ---------------------------------------------
    if (isA || isB) {
      const phraseBar = barInSection % 2;
      for (const [beatInPhrase, noteName, beats] of HOOK) {
        const beat = beatInPhrase - phraseBar * 4;
        if (beat < 0 || beat >= 4) continue;
        // The last bar of B takes the hook up an octave: the chip equivalent of a
        // chorus lift, and it costs one multiplication.
        const octave = isB && barInSection === 7 ? 2 : 1;
        emit('lead', beat, {
          frequency: hz(noteName) * octave,
          variant: 'square',
          duration: Math.max(0.06, beats * BEAT_SEC * 0.85),
          attack: 0.0015,
          decayTau: 0.14,
          sustain: 0.45,
          maxHarmonic: 11,
          drive: 1.1,
          gain: isB ? 1 : 0.9,
        });
      }
    }

    // --- triangle lead: the counter-line ------------------------------------
    if (!isBreak && !isIntro) {
      const phraseBar = barInSection % 2;
      for (const [beatInPhrase, noteName, beats] of COUNTER) {
        const beat = beatInPhrase - phraseBar * 4;
        if (beat < 0 || beat >= 4) continue;
        if (isOutro && barInSection > 1) continue;
        emit('lead', beat, {
          frequency: hz(noteName),
          variant: 'triangle',
          duration: Math.max(0.06, beats * BEAT_SEC * 0.9),
          attack: 0.003,
          decayTau: 0.22,
          sustain: 0.5,
          maxHarmonic: 15,
          drive: 1.0,
          gain: 0.75,
          pan: -0.2,
        });
      }
    }

    // Intro: the triangle states the counter-line alone for the first two bars, then the
    // square joins quietly in the last two.
    if (isIntro) {
      const phraseBar = barInSection % 2;
      for (const [beatInPhrase, noteName, beats] of COUNTER) {
        const beat = beatInPhrase - phraseBar * 4;
        if (beat < 0 || beat >= 4) continue;
        emit('lead', beat, {
          frequency: hz(noteName),
          variant: 'triangle',
          duration: Math.max(0.08, beats * BEAT_SEC * 0.95),
          attack: 0.01,
          decayTau: 0.35,
          sustain: 0.55,
          maxHarmonic: 15,
          drive: 1.0,
          gain: barInSection < 2 ? 0.7 : 0.55,
          pan: -0.2,
        });
      }
      if (barInSection >= 2) {
        for (const [beatInPhrase, noteName, beats] of HOOK) {
          const beat = beatInPhrase - (barInSection - 2) * 4;
          if (beat < 0 || beat >= 4) continue;
          emit('lead', beat, {
            frequency: hz(noteName),
            variant: 'square',
            duration: Math.max(0.06, beats * BEAT_SEC * 0.8),
            attack: 0.002,
            decayTau: 0.12,
            sustain: 0.4,
            maxHarmonic: 9,
            drive: 1.1,
            gain: 0.45,
          });
        }
      }
    }

    // BREAK: one sustained triangle over the whole section, which is the voice that
    // carries a drums-out break in a chip tune — there is no pad channel to lean on.
    if (isBreak) {
      emit('lead', 0, {
        frequency: hz(chord.chord[2] ?? chord.chord[0]) * 2,
        variant: 'triangle',
        duration: BAR_SEC * 0.98,
        attack: 0.12,
        decayTau: 2.0,
        sustain: 0.7,
        maxHarmonic: 15,
        drive: 1.0,
        gain: 0.85,
        pan: -0.1,
      });
      // A sparse square echo of the hook's first two notes in the last bar, so the
      // section has a melodic statement rather than only a drone.
      if (barInSection === 3) {
        emit('lead', 0, {
          frequency: hz('G4'),
          variant: 'square',
          duration: BEAT_SEC * 0.9,
          attack: 0.002,
          decayTau: 0.2,
          sustain: 0.4,
          maxHarmonic: 9,
          drive: 1.1,
          gain: 0.6,
        });
        emit('lead', 1, {
          frequency: hz('C5'),
          variant: 'square',
          duration: BEAT_SEC * 0.9,
          attack: 0.002,
          decayTau: 0.2,
          sustain: 0.4,
          maxHarmonic: 9,
          drive: 1.1,
          gain: 0.6,
        });
      }
    }

    // --- pad: a quiet sustained chord -------------------------------
    // Held for two bars at a time so the leads have a key centre under them without a
    // third melodic voice competing.
    if (barInSection % 2 === 0) {
      emit('chordPad', 0, {
        frequencies: chord.chord.map(hz),
        duration: 2 * BAR_SEC * 0.98,
        detuneCents: 4,
        attack: isBreak ? 0.6 : 0.08,
        decayTau: isBreak ? 2.8 : 1.2,
        sustain: isBreak ? 0.8 : 0.45,
        cutoffHz: isBreak ? 1400 : 2600,
        cutoffOctaves: 0.3,
        cutoffTau: 1.5,
        octaveMix: 0.25,
        drive: 1.0,
        gain: isBreak ? 0.9 : 0.6,
      });
    }

    // --- bass: the pulse thump ---------------------------------------------
    if (!isBreak && !isIntro) {
      // 8ths, alternating root and octave: a chip's bass channel has one pitch at a time
      // and this is the pattern every chip tune uses on it.
      for (let eighth = 0; eighth < 8; eighth += 1) {
        if (isOutro && barInSection >= 2 && eighth >= 4) continue;
        emit('bass', eighth / 2, {
          frequency: eighth % 2 === 0 ? hz(chord.root) : hz(chord.root) * 2,
          duration: 0.09,
          attack: 0.002,
          decayTau: 0.06,
          sustain: 0.35,
          subMix: 0.35,
          sawMix: 1.0,
          cutoffHz: 1400,
          cutoffOctaves: 0.9,
          cutoffTau: 0.04,
          drive: 1.3,
          gain: eighth % 2 === 0 ? 0.95 : 0.7,
        });
      }
    }

    if (isBreak) {
      emit('bass', 0, {
        frequency: hz(chord.root),
        duration: BAR_SEC * 0.9,
        attack: 0.03,
        decayTau: 1.4,
        sustain: 0.6,
        subMix: 0.5,
        sawMix: 0.9,
        cutoffHz: 700,
        cutoffOctaves: 0.4,
        cutoffTau: 0.6,
        drive: 1.2,
        gain: 0.8,
      });
    }

    if (isIntro) {
      for (let beat = 0; beat < 4; beat += 1) {
        emit('bass', beat, {
          frequency: hz(chord.root),
          duration: BEAT_SEC * 0.5,
          attack: 0.004,
          decayTau: 0.2,
          sustain: 0.4,
          subMix: 0.4,
          sawMix: 0.9,
          cutoffHz: 900,
          cutoffOctaves: 0.5,
          cutoffTau: 0.1,
          drive: 1.2,
          gain: 0.5,
        });
      }
    }

    // --- noise drums -------------------------------------------------------
    if (isA || isB || isOutro) {
      const outroThin = isOutro && barInSection >= 2;
      for (const beat of [0, 2]) {
        emit('kick', beat, {
          // A chip kick: high start, very fast pitch drop, short decay. This is a noise
          // blip with a pitch, not a 150 ms boom.
          duration: 0.14,
          startHz: 220,
          endHz: 70,
          pitchTau: 0.012,
          decayTau: 0.06,
          clickMix: 0.4,
          clickHz: 1800,
          clickTau: 0.003,
          drive: 2.0,
          gain: outroThin ? 0.6 : 0.95,
        });
      }
      if (!outroThin) {
        // The backbeat is on 1 and 3 (a chip's noise channel is sparse): a short noise
        // burst with almost no tuned body.
        for (const beat of [1, 3]) {
          emit('snare', beat, {
            duration: 0.1,
            toneHz: 300,
            toneMix: 0.12,
            toneTau: 0.02,
            noiseMix: 1.0,
            noiseTau: 0.045,
            noiseLowHz: 900,
            noiseHighHz: 9000,
            gain: 0.9,
          });
        }
        if (isB) emit('snare', 3.5, { duration: 0.06, toneMix: 0.08, noiseTau: 0.02, gain: 0.35 });
      }
      for (let sixteenth = 0; sixteenth < 16; sixteenth += 1) {
        if (outroThin && sixteenth >= 8) continue;
        const accent = sixteenth % 4 === 0;
        emit('hat', sixteenth / 4, {
          duration: accent ? 0.022 : 0.014,
          decayTau: accent ? 0.006 : 0.003,
          lowHz: 8000,
          highHz: 17000,
          toneMix: 0.1,
          gain: accent ? 0.7 : 0.32,
          pan: accent ? 0.18 : 0.3,
        });
      }
    }

    // Intro: 8th hats only, entering after a bar.
    if (isIntro) {
      for (let eighth = barInSection === 0 ? 4 : 0; eighth < 8; eighth += 1) {
        emit('hat', eighth / 2, {
          duration: 0.016,
          decayTau: 0.004,
          lowHz: 8000,
          highHz: 17000,
          toneMix: 0.1,
          gain: 0.3,
          pan: 0.26,
        });
      }
    }

    // BREAK's last bar: kick on 1, hats back, no snare — the return under the impact.
    if (isBreak && !breakDropout) {
      emit('kick', 0, { duration: 0.14, startHz: 220, endHz: 70, pitchTau: 0.012, decayTau: 0.06, drive: 2.0, gain: 0.9 });
      for (let sixteenth = 0; sixteenth < 16; sixteenth += 2) {
        emit('hat', sixteenth / 4, {
          duration: 0.016,
          decayTau: 0.004,
          lowHz: 8000,
          highHz: 17000,
          toneMix: 0.1,
          gain: 0.28,
          pan: 0.28,
        });
      }
    }

    // --- fx: the transitions ------------------------------------------------
    if (isA && barInSection === 0) {
      emit('fx', 0, { variant: 'reverse-cymbal', duration: 0.6, stream: `${ID}/fx/reverse-cymbal/A0`, gain: 0.45 });
    }
    if (isB && barInSection === 0) {
      emit('fx', 0, { variant: 'impact', duration: 1.1, stream: `${ID}/fx/impact/B0`, gain: 0.62 });
    }
    if (isB && barInSection === 7) {
      emit('fx', 0, {
        variant: 'riser',
        duration: BAR_SEC,
        stream: `${ID}/fx/riser/B7`,
        fromHz: 300,
        toHz: 8000,
        startHz: 240,
        endHz: 1200,
        gain: 0.45,
      });
    }
    if (isBreak && barInSection === 2) {
      emit('fx', 0, {
        variant: 'reverse-cymbal',
        duration: BAR_SEC * 0.9,
        stream: `${ID}/fx/reverse-cymbal/BREAK2`,
        gain: 0.45,
      });
    }
    if (isBreak && barInSection === 3) {
      // The impact that returns to the outro: it lands on the bar the drums come back.
      emit('fx', 0, { variant: 'impact', duration: 1.2, stream: `${ID}/fx/impact/BREAK3`, gain: 0.65 });
    }
    if (isOutro && barInSection === 0) {
      emit('fx', 0, { variant: 'impact', duration: 1.3, stream: `${ID}/fx/impact/OUTRO0`, gain: 0.45 });
    }
  },
};

// The section arithmetic the plan states, asserted rather than trusted.
export function assertPixelHeartGeometry() {
  const beatsPerBar = pixelHeart.beatsPerBar;
  const samplesPerBeat = (pixelHeart.sampleRate * 60) / pixelHeart.bpm;
  const samplesPerBar = samplesPerBeat * beatsPerBar;

  assertEqual(samplesPerBeat, 18900, ID, 'samplesPerBeat (140 BPM must be an integer number of frames)');
  assert(Number.isInteger(samplesPerBar), ID, `samplesPerBar is ${samplesPerBar}, expected an integer`);

  const expectedBars = [4, 8, 8, 4, 4];
  assertEqual(
    pixelHeart.sections.map(section => section.bars).join(','),
    expectedBars.join(','),
    ID,
    'section bar counts (intro/A/B/BREAK/outro)',
  );

  const expectedBoundaries = [0, 302400, 907200, 1512000, 1814400, 2116800];
  const boundaries = [0];
  let bars = 0;
  for (const section of pixelHeart.sections) {
    bars += section.bars;
    boundaries.push(Math.round(bars * samplesPerBar));
  }
  assertEqual(boundaries.join(','), expectedBoundaries.join(','), ID, 'section sample boundaries');

  const lengthSamples = boundaries[boundaries.length - 1];
  return {
    lengthSamples,
    lengthMs: Math.round((lengthSamples / pixelHeart.sampleRate) * 1000 * 1000) / 1000,
    boundaries,
    totalBars: bars,
    samplesPerBar,
  };
}
