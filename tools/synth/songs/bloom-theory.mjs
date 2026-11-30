// "Bloom Theory" — the future-bass song from §3.3.
//
//   150 BPM, 4/4, 32 bars, 51.20 s
//   intro 4 | A 8 | B 8 | BREAK 6 | OUTRO 6
//
// At 150 BPM `samplesPerBeat` is exactly 17,640, so every bar is 70,560 frames and the
// five section boundaries are exact integers (0 / 282,240 / 846,720 / 1,411,200 /
// 1,834,560 / 2,257,920). They are asserted below, like Neon Skyline's.
//
// The arrangement, and why each part is here — the brief is "supersaw chords, heavy
// sidechain pump, vocal-ish formant chops":
//
//   - The **supersaw** is the identity: `chordPad` with a wider detune (18 cents rather
//     than the J-pop stabs' 7) and every octave copy in, so three chord tones become
//     twelve beating saws. A supersaw is not a different oscillator from a saw stack; it
//     is the same one with more copies spread further apart, which is why this song
//     needed no engine change to get it.
//   - The **pump** is the genre's signature and it is the engine's existing `duck`: 10 dB
//     of dip at every beat with a 120 ms recovery, applied to the pad and the bass but
//     *not* the kick. Ducking the kick against itself would cancel the transient the
//     pump is supposed to be pumping against.
//   - The **vocal chops** are the one genuinely new voice (§3.3's "vocal-ish formant
//     chops"): `voxChop` puts a band-limited saw through three formant resonators, and
//     each chop names a vowel. Vowels cycle per bar so the phrase reads as words rather
//     than as one synth stabbing.
//   - The **sub bass** is `bass` with `subMix` near 1 and a low cutoff: in future bass
//     the low end is a sine holding the root while the pad moves above it.
//   - **BREAK** drops every drum for four bars: a filter sweep closes from 9 kHz to
//     400 Hz over the whole section while one sustained pad holds the chord, a reverse
//     cymbal and a riser announce the return, and an impact lands with the drums coming
//     back for the last two bars. §3.4's "identifiable break" is this: no backbeat, one
//     sweeping pad, and a hit that hands over to the outro.
//
// Everything is a pure function of the bar index and the section: no state, no clock,
// no `Math.random`, so two renders are byte-identical.

import { assert, assertEqual } from '../../lib/assert.mjs';

const ID = 'song/bloom-theory';

// Equal temperament from A4 = 440 Hz, stated per song so a definition reads on its own
// without importing the engine or another song's helper.
const NOTE_OFFSETS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function hz(name) {
  const match = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!match) throw new TypeError(`bloom-theory: ${JSON.stringify(name)} is not a note name like "C4" or "F#3"`);
  const [, letter, accidental, octave] = match;
  const semitone = NOTE_OFFSETS[letter] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0);
  const midi = (Number(octave) + 1) * 12 + semitone;
  return 440 * 2 ** ((midi - 69) / 12);
}

const BPM = 150;
const BEAT_SEC = 60 / BPM;
const BAR_SEC = BEAT_SEC * 4;

// I–V–vi–IV in Db major: the four-chord loop that most future bass is a variation on.
// Stated as three-note triads; `chordPad` adds the octave copy itself.
const PROGRESSION = [
  { root: 'Db2', chord: ['Db3', 'F3', 'Ab3'] },
  { root: 'Ab2', chord: ['Ab3', 'C4', 'Eb4'] },
  { root: 'Bb2', chord: ['Bb3', 'Db4', 'F4'] },
  { root: 'Gb2', chord: ['Gb3', 'Bb3', 'Db4'] },
];

// The chop phrase, in beats within one bar, as [beat, chordToneIndex, beats]. Six chops
// a bar on a syncopated grid with a hole on beat 2 — the hole is where the snare goes,
// which is what makes the phrase a groove rather than a machine gun.
const CHOP_RHYTHM = [
  [0, 0, 0.5],
  [0.75, 1, 0.25],
  [1.5, 2, 0.5],
  [2.5, 0, 0.5],
  [3, 1, 0.25],
  [3.5, 2, 0.5],
];

// Vowels cycle over the loop so a two-bar phrase says something rather than repeating
// one syllable. Indexing by bar keeps the choice a pure function of position.
const VOWELS = ['a', 'e', 'o', 'u'];

function voiceSpectrum() {
  return {
    // The kick stays dry and centred: it is the thing the pump is measured against.
    kick: { gain: 0.92, pan: 0 },
    snare: { gain: 0.6, pan: 0.03 },
    hat: { gain: 0.28, pan: 0.2 },
    // The sub sits under everything and is not widened.
    bass: { gain: 0.85, pan: 0 },
    // The supersaw is wide — that is half of what "supersaw" means.
    chordPad: { gain: 0.3, pan: -0.32 },
    // Chops sit a little right of the pad so the two wide elements do not stack.
    voxChop: { gain: 0.5, pan: 0.26 },
    fx: { gain: 0.55, pan: 0 },
  };
}

export const bloomTheory = {
  id: ID,
  title: 'Bloom Theory',
  artist: 'Lyra Sound',
  genre: 'future-bass',
  bpm: BPM,
  sampleRate: 44100,
  beatsPerBar: 4,

  sections: [
    {
      name: 'INTRO',
      bars: 4,
      fadeInBars: 0.5,
      // No kick yet, and the pad is quieter: the intro is the pad blooming open, which
      // is the song's title and its arrangement.
      gain: { kick: 0, snare: 0, bass: 0.6, chordPad: 0.75, voxChop: 0.5, hat: 0.5 },
    },
    {
      name: 'A',
      bars: 8,
      // The pump: 10 dB at every beat, recovering over 120 ms. Applied to the pad and
      // the sub, which is where a sidechain is audible; the drums are not ducked.
      duck: { voices: ['chordPad', 'bass', 'voxChop'], depthDb: 10, tauMs: 120, eachBeats: 1 },
      gain: { default: 1 },
    },
    {
      name: 'B',
      bars: 8,
      duck: { voices: ['chordPad', 'bass', 'voxChop'], depthDb: 11, tauMs: 110, eachBeats: 1 },
      // The drop: everything up, the pad brighter, the chops doubled an octave up.
      gain: { default: 1, chordPad: 1.2, voxChop: 1.15, bass: 0.95 },
    },
    {
      name: 'BREAK',
      bars: 6,
      // The filter sweep is the section: one closing low-pass over the pad and the chops
      // for all six bars, from open to nearly shut. The drums are out for four bars.
      tone: { voices: ['chordPad', 'voxChop', 'bass'], fromHz: 9000, toHz: 400 },
      fadeInBars: 0.5,
      gain: { kick: 0, snare: 0, hat: 0.12, bass: 0.65, chordPad: 0.8, voxChop: 0.55 },
    },
    {
      name: 'OUTRO',
      bars: 6,
      fadeOutBars: 3,
      gain: { hat: 0.45, chordPad: 0.85, voxChop: 0.7, bass: 0.8, snare: 0.5 },
    },
  ],

  voices: voiceSpectrum(),

  master: {
    targetPeakDbfs: -1.5,
    ceilingDbfs: -1.5,
    kneeDbfs: -6,
  },

  notes:
    'Future bass at 150 BPM. Wide-detuned supersaw through a 10 dB per-beat sidechain pump, ' +
    'formant-chopped vocal syllables on a syncopated 16th grid, sine sub on the root. ' +
    'BREAK drops the drums for four bars under a 9 kHz → 400 Hz sweep with one sustained pad.',

  arrangeBar(context) {
    const { sectionName, barInSection, emit } = context;

    const isIntro = sectionName === 'INTRO';
    const isA = sectionName === 'A';
    const isB = sectionName === 'B';
    const isBreak = sectionName === 'BREAK';
    const isOutro = sectionName === 'OUTRO';

    // BREAK's first four bars are the drop-out; the last two return the drums under the
    // impact, which is the "impact returns to the outro" §3.4 asks for.
    const breakDropout = isBreak && barInSection < 4;

    const chord = PROGRESSION[barInSection % PROGRESSION.length];
    const vowel = VOWELS[barInSection % VOWELS.length];

    // --- supersaw ----------------------------------------------------------
    if (isIntro) {
      // One long pad per two bars, opening: the intro's whole job is to arrive.
      if (barInSection % 2 === 0) {
        emit('chordPad', 0, {
          frequencies: chord.chord.map(hz),
          duration: 2 * BAR_SEC,
          detuneCents: 18,
          attack: 1.2,
          decayTau: 3.0,
          sustain: 0.7,
          cutoffHz: 1600,
          cutoffOctaves: 0.6,
          cutoffTau: 2.5,
          octaveMix: 0.5,
          drive: 1.05,
          gain: 0.8,
        });
      }
    } else if (isBreak) {
      // BREAK: one sustained pad for the first four bars, then per-bar for the return.
      // A sustained pad is what carries a drums-out section; short stabs would leave
      // holes the listener reads as a mistake.
      if (barInSection === 0) {
        emit('chordPad', 0, {
          frequencies: chord.chord.map(hz),
          duration: 4 * BAR_SEC,
          detuneCents: 22,
          attack: 0.9,
          decayTau: 4.0,
          sustain: 0.85,
          cutoffHz: 2200,
          cutoffOctaves: 0.4,
          cutoffTau: 3,
          octaveMix: 0.45,
          drive: 1.0,
          gain: 1.15,
        });
      } else if (barInSection >= 4) {
        emit('chordPad', 0, {
          frequencies: chord.chord.map(hz),
          duration: BAR_SEC * 0.95,
          detuneCents: 20,
          attack: 0.02,
          decayTau: 1.2,
          sustain: 0.6,
          cutoffHz: 2400,
          cutoffOctaves: 1.0,
          cutoffTau: 0.6,
          octaveMix: 0.5,
          drive: 1.15,
          gain: 1.1,
        });
      }
    } else {
      // A / B / OUTRO: two half-bar supersaw hits per bar. Long enough to beat against
      // itself (the detune is audible only on a sustained chord) and short enough that
      // the pump has something to pump.
      for (const beat of [0, 2]) {
        emit('chordPad', beat, {
          frequencies: chord.chord.map(hz),
          duration: isOutro ? BAR_SEC * 0.45 : BAR_SEC * 0.48,
          detuneCents: isB ? 22 : 18,
          attack: 0.012,
          decayTau: 0.55,
          sustain: 0.62,
          cutoffHz: isB ? 4200 : 3400,
          cutoffOctaves: 1.1,
          cutoffTau: 0.35,
          octaveMix: 0.55,
          drive: 1.15,
          gain: isB ? 1.05 : 0.9,
          pan: beat === 0 ? -0.34 : 0.3,
        });
      }
    }

    // --- vocal chops -------------------------------------------------------
    // The chop phrase is the song's lead line: no bell, no square, just vowels on chord
    // tones. In B it doubles an octave up on the phrase's first chop, which is the
    // chorus lift a future-bass drop gets instead of a key change.
    if (!isBreak && !isIntro) {
      for (const [beat, toneIndex, beats] of CHOP_RHYTHM) {
        // The outro keeps the first phrase only, so the fade has something to take.
        if (isOutro && barInSection > 2) continue;
        if (isOutro && barInSection === 2 && beat >= 2) continue;
        const noteName = chord.chord[toneIndex % chord.chord.length];
        emit('voxChop', beat, {
          frequency: hz(noteName),
          vowel: VOWELS[(barInSection + toneIndex) % VOWELS.length],
          duration: Math.max(0.1, beats * BEAT_SEC * 0.9),
          bandwidth: 90,
          vibratoCents: isB ? 14 : 8,
          vibratoHz: 5.5,
          attack: 0.006,
          decayTau: 0.11,
          sustain: 0,
          drive: 1.15,
          gain: isB ? 1 : 0.85,
        });
        if (isB && (beat === 0 || beat === 2.5)) {
          emit('voxChop', beat, {
            frequency: hz(noteName) * 2,
            vowel: 'i',
            duration: Math.max(0.08, beats * BEAT_SEC * 0.6),
            bandwidth: 110,
            vibratoCents: 0,
            attack: 0.004,
            decayTau: 0.07,
            sustain: 0,
            drive: 1.2,
            gain: 0.4,
            pan: 0.36,
          });
        }
      }
    }

    // BREAK's chops: sparse, one per bar, on the sustain rather than the rhythm, so the
    // section has a voice without a groove.
    if (isBreak && !breakDropout) {
      emit('voxChop', 0, {
        frequency: hz(chord.chord[1] ?? chord.chord[0]),
        vowel,
        duration: BAR_SEC * 0.8,
        bandwidth: 70,
        attack: 0.25,
        decayTau: 2.2,
        sustain: 0.5,
        drive: 1.0,
        gain: 0.7,
      });
    }

    // --- sub bass ----------------------------------------------------------
    if (!isBreak && !isIntro) {
      // Dotted-quarter roots: three per bar, on 1 / 2.5 / 3.5. Under a four-on-the-floor
      // kick that pattern reads as forward motion; under a half-time kick it is the
      // genre's skip.
      for (const beat of [0, 1.5, 2.5]) {
        if (isOutro && barInSection > 3) continue;
        emit('bass', beat, {
          frequency: hz(chord.root),
          duration: isOutro ? 0.3 : 0.4,
          attack: 0.008,
          decayTau: 0.3,
          sustain: 0.72,
          subMix: 1.0,
          sawMix: 0.18,
          cutoffHz: 320,
          cutoffOctaves: 0.7,
          cutoffTau: 0.2,
          drive: 1.25,
          gain: isB ? 1 : 0.9,
        });
      }
    }

    // Intro: the sub enters with the pad so the low end is there from the first bar.
    if (isIntro) {
      emit('bass', 0, {
        frequency: hz(chord.root),
        duration: BAR_SEC * 1.8,
        attack: 0.3,
        decayTau: 2.5,
        sustain: 0.6,
        subMix: 1.0,
        sawMix: 0.1,
        cutoffHz: 260,
        cutoffOctaves: 0.4,
        cutoffTau: 1.5,
        drive: 1.2,
        gain: 0.7,
      });
    }

    // BREAK: one long root per bar, so the drums-out section is not pitchless.
    if (isBreak) {
      emit('bass', 0, {
        frequency: hz(chord.root),
        duration: BAR_SEC * 0.9,
        attack: 0.05,
        decayTau: 1.6,
        sustain: 0.65,
        subMix: 1.0,
        sawMix: 0.2,
        cutoffHz: 300,
        cutoffOctaves: 0.6,
        cutoffTau: 0.8,
        drive: 1.2,
        gain: 0.8,
      });
    }

    // --- drums -------------------------------------------------------------
    if (isA || isB) {
      // Half-time: kick on 1 and 3, snare on 2 and 4. At 150 BPM a half-time backbeat is
      // what makes future bass feel slow under a fast tempo.
      for (const beat of [0, 2]) {
        emit('kick', beat, { duration: 0.42, gain: beat === 0 ? 1 : 0.92, startHz: 170, endHz: 44 });
      }
      if (isB) emit('kick', 3.5, { duration: 0.3, gain: 0.55 });

      for (const beat of [1, 3]) {
        emit('snare', beat, { duration: 0.3, gain: 1, toneHz: 200, noiseTau: 0.11 });
      }
      // A ghost snare on the "e" of 4 in B: the standard fill, quiet enough to read as
      // texture rather than as a second backbeat.
      if (isB) emit('snare', 3.75, { duration: 0.14, gain: 0.28, toneHz: 250, noiseTau: 0.04 });

      for (let eighth = 0; eighth < 8; eighth += 1) {
        const accent = eighth % 2 === 0;
        emit('hat', eighth / 2, {
          duration: accent ? 0.05 : 0.03,
          decayTau: accent ? 0.014 : 0.008,
          gain: accent ? 0.8 : 0.4,
          pan: accent ? 0.16 : 0.28,
        });
      }
    }

    // Intro and outro: hats only, so the sections have motion without a backbeat.
    if (isIntro || isOutro) {
      const startEighth = isIntro && barInSection === 0 ? 2 : 0;
      const stopEighth = isOutro && barInSection > 3 ? 4 : 8;
      for (let eighth = startEighth; eighth < stopEighth; eighth += 1) {
        emit('hat', eighth / 2, {
          duration: 0.04,
          decayTau: 0.011,
          gain: isIntro ? 0.3 : 0.42,
          pan: 0.24,
        });
      }
    }

    // BREAK's last two bars: kick on 1 and the "and" of 3, no snare, hats back.
    if (isBreak && !breakDropout) {
      emit('kick', 0, { duration: 0.4, gain: 0.9, startHz: 165, endHz: 44 });
      emit('kick', 2.5, { duration: 0.32, gain: 0.55 });
      for (let eighth = 0; eighth < 8; eighth += 1) {
        emit('hat', eighth / 2, { duration: 0.032, decayTau: 0.009, gain: 0.28, pan: 0.28 });
      }
    }

    // --- fx: the transitions ------------------------------------------------
    if (isA && barInSection === 0) {
      emit('fx', 0, { variant: 'reverse-cymbal', duration: 0.8, stream: `${ID}/fx/reverse-cymbal/A0`, gain: 0.5 });
    }
    if (isB && barInSection === 0) {
      // The drop's impact, on the downbeat that the riser has been aiming at.
      emit('fx', 0, { variant: 'impact', duration: 1.5, stream: `${ID}/fx/impact/B0`, gain: 0.72 });
    }
    if (isB && barInSection === 7) {
      emit('fx', 0, {
        variant: 'riser',
        duration: BAR_SEC,
        stream: `${ID}/fx/riser/B7`,
        fromHz: 400,
        toHz: 9000,
        startHz: 280,
        endHz: 1500,
        gain: 0.5,
      });
    }
    if (isBreak && barInSection === 2) {
      // A slow riser through the middle of the break, so the sweep has a partner.
      emit('fx', 0, {
        variant: 'riser',
        duration: 2 * BAR_SEC,
        stream: `${ID}/fx/riser/BREAK2`,
        fromHz: 250,
        toHz: 8000,
        startHz: 220,
        endHz: 1100,
        gain: 0.45,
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
      // The impact that returns to the outro: it lands on the bar the drums come back.
      emit('fx', 0, { variant: 'impact', duration: 1.4, stream: `${ID}/fx/impact/BREAK4`, gain: 0.7 });
    }
    if (isOutro && barInSection === 0) {
      emit('fx', 0, { variant: 'impact', duration: 1.6, stream: `${ID}/fx/impact/OUTRO0`, gain: 0.55 });
    }
  },
};

// The section arithmetic the plan states, asserted rather than trusted. A boundary that
// is off by a frame would put phase 4's BREAK window in the wrong bar, so a change here
// should be a deliberate edit rather than a drift.
export function assertBloomTheoryGeometry() {
  const beatsPerBar = bloomTheory.beatsPerBar;
  const samplesPerBeat = (bloomTheory.sampleRate * 60) / bloomTheory.bpm;
  const samplesPerBar = samplesPerBeat * beatsPerBar;

  assertEqual(samplesPerBeat, 17640, ID, 'samplesPerBeat (150 BPM must be an integer number of frames)');
  assert(Number.isInteger(samplesPerBar), ID, `samplesPerBar is ${samplesPerBar}, expected an integer`);

  const expectedBars = [4, 8, 8, 6, 6];
  assertEqual(
    bloomTheory.sections.map(section => section.bars).join(','),
    expectedBars.join(','),
    ID,
    'section bar counts (intro/A/B/BREAK/outro)',
  );

  const expectedBoundaries = [0, 282240, 846720, 1411200, 1834560, 2257920];
  const boundaries = [0];
  let bars = 0;
  for (const section of bloomTheory.sections) {
    bars += section.bars;
    boundaries.push(Math.round(bars * samplesPerBar));
  }
  assertEqual(boundaries.join(','), expectedBoundaries.join(','), ID, 'section sample boundaries');

  const lengthSamples = boundaries[boundaries.length - 1];
  return {
    lengthSamples,
    lengthMs: Math.round((lengthSamples / bloomTheory.sampleRate) * 1000 * 1000) / 1000,
    boundaries,
    totalBars: bars,
    samplesPerBar,
  };
}
