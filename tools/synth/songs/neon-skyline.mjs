// "Neon Skyline" — the J-pop song from §3.3.
//
//   168 BPM, 4/4, 36 bars, 51.43 s
//   intro 6 | A 10 | B 10 | BREAK 6 | outro 4
//
// At 168 BPM `samplesPerBeat` is exactly 15750, so every bar is 63,000 frames and the
// five section boundaries are exact integers (0 / 378,000 / 1,008,000 / 1,638,000 /
// 2,016,000 / 2,268,000). They are asserted below rather than trusted: this is the
// song the other three will be measured against, and a boundary that is off by a frame
// would put a chart's BREAK window in the wrong bar.
//
// The arrangement, and why each part is here:
//
//   - The **stab** is the song's identity: a three- or four-note saw chord at 15% duty,
//     struck on the off-beats of a syncopated 16th grid, with a filter that shuts over
//     60 ms. §3.3 asks for "bright guitar-ish stabs"; a guitar's scratch is a *short*
//     wide chord, so the voice's sustain and decay are what matter, not the waveform.
//   - The **bell lead** carries the melody: `lead` in `bell` variant (2-op FM, the
//     inharmonic 2.76 ratio) so it sounds struck, and a `square` variant doubling the
//     hook an octave up in the B section for the J-pop chorus lift.
//   - The **drums** are four-on-the-floor with a snare on 2 and 4 and 8th-note hats,
//     which is the J-pop/rock default; the intro and the outro pull the kick out so the
//     sections are audibly different rather than a loop with a melody on top.
//   - **BREAK** drops the drums to nothing for the first four bars — a filter sweep on
//     the pad, a reverse cymbal into bar 33, then an impact and the drums back for the
//     last two bars, which is the "impact returns to the outro" §3.4 asks for.
//   - The **root motion** is a 4-bar loop (F–G–Em–Am in the verse, C–G–Am–F in the
//     chorus) so the song has a key centre and a chorus that lifts, rather than one
//     chord with a tempo.
//
// Everything is a pure function of the bar index and the section: no state, no clock,
// no `Math.random`. Two renders are byte-identical, which `assets:check` proves.

import { assert, assertEqual } from '../../lib/assert.mjs';

const ID = 'song/neon-skyline';

// Equal temperament from A4 = 440 Hz. Written as a function so a chord can be stated as
// note names and the arithmetic is visible, rather than as a table of decimals nobody
// can check by eye.
const NOTE_OFFSETS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function hz(name) {
  const match = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!match) throw new TypeError(`neon-skyline: ${JSON.stringify(name)} is not a note name like "C4" or "F#3"`);
  const [, letter, accidental, octave] = match;
  const semitone = NOTE_OFFSETS[letter] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0);
  const midi = (Number(octave) + 1) * 12 + semitone;
  return 440 * 2 ** ((midi - 69) / 12);
}

// The four-bar progressions. Voicings are stated as triads in a comfortable register and
// the pad voice adds the octave itself, so the numbers stay three per chord.
const VERSE = [
  { root: 'F2', chord: ['F3', 'A3', 'C4'] },
  { root: 'G2', chord: ['G3', 'B3', 'D4'] },
  { root: 'E2', chord: ['E3', 'G3', 'B3'] },
  { root: 'A2', chord: ['A3', 'C4', 'E4'] },
];

const CHORUS = [
  { root: 'C3', chord: ['C4', 'E4', 'G4'] },
  { root: 'G2', chord: ['G3', 'B3', 'D4'] },
  { root: 'A2', chord: ['A3', 'C4', 'E4'] },
  { root: 'F2', chord: ['F3', 'A3', 'C4'] },
];

// The hook, in beats within a 2-bar phrase: [beatInPhrase, noteName, durationBeats].
// Two bars per phrase is what makes it singable; a four-bar line at this tempo would
// outlast the section changes.
const HOOK = [
  [0, 'C5', 0.5],
  [0.5, 'D5', 0.5],
  [1, 'E5', 1],
  [2, 'G5', 0.5],
  [2.5, 'E5', 0.5],
  [3, 'D5', 1],
  [4, 'C5', 0.5],
  [4.5, 'D5', 0.5],
  [5, 'E5', 1.5],
  [6.5, 'G5', 0.5],
  [7, 'A5', 1],
];

// A four-note stab grid on a syncopated 16th subdivision: the "and" of 1, the "e" of 2,
// the "and" of 3. Struck three times a bar rather than four, so the bar has a hole in it
// for the snare — which is the whole difference between a J-pop scratch and a metronome.
const STAB_BEATS = [0.75, 1.5, 2.75, 3.25];

function chordAt(progression, barInLoop) {
  return progression[barInLoop % progression.length];
}

function voiceSpectrum() {
  return {
    // `pan` is a voice's place in the image; the engine applies it per note. Drums stay
    // near the centre because the kick and snare carry the beat, and the stabs sit wide
    // so four bars of the same chord do not collapse to a point.
    kick: { gain: 0.95, pan: 0 },
    snare: { gain: 0.62, pan: 0.04 },
    hat: { gain: 0.3, pan: 0.22 },
    bass: { gain: 0.78, pan: 0 },
    chordPad: { gain: 0.34, pan: -0.3 },
    lead: { gain: 0.4, pan: 0.16 },
    fx: { gain: 0.6, pan: 0 },
  };
}

export const neonSkyline = {
  id: ID,
  title: 'Neon Skyline',
  artist: 'Lyra Sound',
  genre: 'j-pop',
  bpm: 168,
  sampleRate: 44100,
  beatsPerBar: 4,

  sections: [
    {
      name: 'INTRO',
      bars: 6,
      // A short fade in over the first bar so the song does not start on a transient at
      // sample 0 (a click at the seam is what makes a loop unsafe later).
      fadeInBars: 1,
      gain: { kick: 0.0, bass: 0.55, chordPad: 0.7, lead: 0.55, hat: 0.75 },
    },
    {
      name: 'A',
      bars: 10,
      gain: { default: 1 },
    },
    {
      name: 'B',
      bars: 10,
      gain: { default: 1, chordPad: 1.15, lead: 1.1 },
    },
    {
      name: 'BREAK',
      bars: 6,
      // The filter sweep and the drop-out are the section: everything goes through a
      // closing low-pass for four bars, then opens back up for the impact.
      fadeInBars: 0.5,
      tone: { voices: ['chordPad', 'lead', 'bass'], fromHz: 7000, toHz: 320 },
      gain: { kick: 0, snare: 0, hat: 0.18, bass: 0.7, chordPad: 0.5, lead: 0.0 },
    },
    {
      name: 'OUTRO',
      bars: 4,
      fadeOutBars: 2,
      gain: { hat: 0.55, lead: 0.8 },
    },
  ],

  voices: voiceSpectrum(),

  master: {
    // The engine normalises the unlimited mix to this peak, then limits to the ceiling.
    // −1.5 dBFS pre-encode leaves room for the encoder's measured +0.6…+0.9 dB
    // overshoot, and `song-render.mjs` re-measures the *encoded* file to prove it.
    targetPeakDbfs: -1.5,
    ceilingDbfs: -1.5,
    kneeDbfs: -6,
  },

  notes:
    'J-pop at 168 BPM. Stabs on a syncopated 16th grid, bell lead on the hook, ' +
    'four-on-the-floor in A and B, drums out for the first four bars of BREAK.',

  arrangeBar(context) {
    const { sectionName, barInSection, emit } = context;

    // Bar numbering within each section, so a progression can be stated per section
    // rather than per absolute bar.
    const isIntro = sectionName === 'INTRO';
    const isA = sectionName === 'A';
    const isB = sectionName === 'B';
    const isBreak = sectionName === 'BREAK';
    const isOutro = sectionName === 'OUTRO';

    // The break's first four bars are the drop-out; the last two bring the drums back.
    const breakDropout = isBreak && barInSection < 4;

    // --- pad / stabs -------------------------------------------------------
    const progression = isB || isOutro ? CHORUS : VERSE;
    const chord = chordAt(progression, barInSection);

    if (isIntro) {
      // A sustained pad only: the stabs arrive in A, so the intro has somewhere to go.
      if (barInSection === 0) {
        emit('chordPad', 0, {
          frequencies: chord.chord.map(hz),
          duration: 6 * (60 / 168) * 4,
          attack: 0.6,
          decayTau: 3.0,
          sustain: 0.55,
          cutoffHz: 1400,
          cutoffOctaves: 0.3,
          cutoffTau: 2,
          drive: 1.0,
          gain: 0.7,
        });
      }
    } else if (!isBreak) {
      // Two stabs per half-bar across the grid, voiced from the chord.
      for (const beat of STAB_BEATS) {
        emit('chordPad', beat, {
          frequencies: chord.chord.map(hz),
          duration: isOutro ? 0.2 : 0.16,
          attack: 0.003,
          decayTau: isOutro ? 0.08 : 0.05,
          sustain: 0.08,
          cutoffHz: isB ? 3600 : 2800,
          cutoffOctaves: 2.2,
          cutoffTau: 0.06,
          drive: 1.25,
          gain: isB ? 0.95 : 0.8,
          pan: beat < 2 ? -0.38 : 0.34,
        });
      }
    } else {
      // BREAK: a pad that lasts the whole section, so the drop-out has a body.
      if (barInSection === 0) {
        emit('chordPad', 0, {
          frequencies: chord.chord.map(hz),
          duration: 4 * (60 / 168) * 4,
          attack: 0.8,
          decayTau: 2.5,
          sustain: 0.6,
          cutoffHz: 900,
          cutoffOctaves: 0.5,
          cutoffTau: 2,
          drive: 1.0,
          gain: 1.2,
        });
      }
    }

    // --- bass --------------------------------------------------------------
    if (!isBreak || breakDropout) {
      // 8th-note pumping root, with the octave on the off-beats of 3 and 4 — the
      // "push" that makes 168 BPM feel fast without being busy.
      const pattern = [
        [0, 1],
        [0.5, 1],
        [1, 1],
        [1.5, 1],
        [2, 1],
        [2.5, 2],
        [3, 1],
        [3.5, 2],
      ];
      for (const [beat, octave] of pattern) {
        if (isIntro && barInSection < 2) continue;
        if (isBreak && barInSection > 3 && beat > 2.5) continue;
        emit('bass', beat, {
          frequency: octave === 2 ? hz(chord.root) * 2 : hz(chord.root),
          duration: isOutro ? 0.22 : 0.16,
          attack: 0.004,
          decayTau: 0.09,
          sustain: 0.5,
          cutoffHz: 1100,
          cutoffOctaves: 1.6,
          cutoffTau: 0.05,
          gain: 0.9,
        });
      }
    } else if (isBreak && !breakDropout) {
      // The last two bars of BREAK: one long root per bar under the returning drums.
      emit('bass', 0, {
        frequency: hz(chord.root),
        duration: 4 * (60 / 168),
        attack: 0.01,
        decayTau: 1.2,
        sustain: 0.7,
        cutoffHz: 700,
        cutoffOctaves: 0.8,
        cutoffTau: 0.5,
        gain: 0.95,
      });
    }

    // --- drums -------------------------------------------------------------
    if (!isIntro && !breakDropout && !isBreak) {
      for (const beat of [0, 1, 2, 3]) {
        // Four-on-the-floor with a lift: the "and" of 3 gets a second kick in B only.
        emit('kick', beat, { duration: 0.35, gain: beat === 0 ? 1 : 0.86 });
      }
      if (isB) emit('kick', 3.5, { duration: 0.3, gain: 0.6 });

      for (const beat of [1, 3]) {
        emit('snare', beat, { duration: 0.24, gain: 1, toneHz: 195 });
      }
      // A ghost snare on the "e" of 4 in the chorus: the standard J-pop fill, quiet
      // enough that it reads as texture rather than as a second backbeat.
      if (isB) emit('snare', 3.75, { duration: 0.12, gain: 0.3, toneHz: 240, noiseTau: 0.04 });

      for (let eighth = 0; eighth < 8; eighth += 1) {
        // Accent the downbeats, thin the off-beats: a flat 8th-note hat sounds
        // programmed, an accented one sounds played.
        const beat = eighth / 2;
        const accent = eighth % 2 === 0;
        emit('hat', beat, {
          duration: accent ? 0.045 : 0.03,
          decayTau: accent ? 0.012 : 0.007,
          gain: accent ? 0.85 : 0.45,
          pan: accent ? 0.18 : 0.3,
        });
      }
    }

    // Intro and outro: hats only, so the sections have momentum without a backbeat.
    if (isIntro || isOutro) {
      const startEighth = isIntro && barInSection === 0 ? 4 : 0;
      for (let eighth = startEighth; eighth < 8; eighth += 1) {
        emit('hat', eighth / 2, {
          duration: 0.035,
          decayTau: 0.009,
          gain: isIntro ? 0.35 : 0.5,
          pan: 0.26,
        });
      }
    }

    // BREAK's last two bars: kick on 1 and the "and" of 2, no snare, hats back in.
    if (isBreak && !breakDropout) {
      emit('kick', 0, { duration: 0.35, gain: 0.9 });
      emit('kick', 1.5, { duration: 0.3, gain: 0.55 });
      for (let eighth = 0; eighth < 8; eighth += 1) {
        emit('hat', eighth / 2, { duration: 0.03, decayTau: 0.008, gain: 0.3, pan: 0.28 });
      }
    }

    // --- lead: the hook across A and B, its echo in the outro ---------------
    if (isA || isB) {
      const phraseBar = barInSection % 2;
      for (const [beatInPhrase, noteName, beats] of HOOK) {
        const beat = beatInPhrase - phraseBar * 4;
        if (beat >= 0 && beat < 4) {
          emit('lead', beat, {
            frequency: hz(noteName),
            variant: 'bell',
            duration: Math.max(0.12, beats * (60 / 168)),
            attack: 0.002,
            decayTau: 0.3,
            sustain: 0.05,
            fmIndex: 1.9,
            fmRatio: 2.76,
            gain: isB ? 1 : 0.85,
          });
          // The chorus doubles the hook an octave up on a square wave. Additive odd
          // harmonics up to Nyquist, so it is bright without aliasing at this pitch.
          if (isB && (beatInPhrase === 0 || beatInPhrase === 5)) {
            emit('lead', beat, {
              frequency: hz(noteName) * 2,
              variant: 'square',
              duration: beats * (60 / 168),
              attack: 0.004,
              decayTau: 0.4,
              sustain: 0.15,
              maxHarmonic: 9,
              gain: 0.35,
              pan: 0.3,
            });
          }
        }
      }
    }

    if (isOutro && barInSection === 0) {
      // One last statement of the hook's first phrase, then the fade takes it.
      for (const [beat, noteName, beats] of HOOK.slice(0, 6)) {
        emit('lead', beat, {
          frequency: hz(noteName),
          variant: 'bell',
          duration: beats * (60 / 168),
          decayTau: 0.5,
          gain: 0.9,
        });
      }
    }

    // --- fx: the transitions ------------------------------------------------
    if (isA && barInSection === 0) {
      // A reverse cymbal into the first chorus, so the section change is announced.
      emit('fx', 0, { variant: 'reverse-cymbal', duration: 0.9, stream: `${ID}/fx/reverse-cymbal/A${barInSection}`, gain: 0.55 });
    }
    if (isB && barInSection === 0) {
      // The crash that lands on the chorus downbeat, plus a riser through the last bar
      // of A leading into it.
      emit('fx', 0, { variant: 'impact', duration: 1.4, stream: `${ID}/fx/impact/B0`, gain: 0.7 });
    }
    if (isB && barInSection === 9) {
      emit('fx', 0, { variant: 'riser', duration: (60 / 168) * 4, stream: `${ID}/fx/riser/B9`, fromHz: 400, toHz: 9000, startHz: 300, endHz: 1400, gain: 0.55 });
    }
    if (isBreak && barInSection === 4) {
      // Into the return: a reverse cymbal ending exactly on the section's last two bars.
      emit('fx', 0, { variant: 'reverse-cymbal', duration: 0.8, stream: `${ID}/fx/reverse-cymbal/BREAK4`, gain: 0.5 });
    }
    if (isBreak && barInSection === 3) {
      emit('fx', 0, { variant: 'riser', duration: (60 / 168) * 4, stream: `${ID}/fx/riser/BREAK3`, fromHz: 300, toHz: 8000, startHz: 250, endHz: 1200, gain: 0.5 });
    }
    if (isBreak && barInSection === 4 && breakDropout === false) {
      emit('fx', 0, { variant: 'impact', duration: 1.2, stream: `${ID}/fx/impact/BREAK4`, gain: 0.65 });
    }
    if (isOutro && barInSection === 0) {
      emit('fx', 0, { variant: 'impact', duration: 1.6, stream: `${ID}/fx/impact/OUTRO0`, gain: 0.6 });
    }
  },
};

// The section arithmetic the plan states, asserted rather than trusted. If any of these
// move, `meta.json` and `events.json` move with them, and phase 4's BREAK window moves
// too — so a change here should be a deliberate edit, not a drift.
export function assertNeonSkylineGeometry() {
  const beatsPerBar = neonSkyline.beatsPerBar;
  const samplesPerBeat = (neonSkyline.sampleRate * 60) / neonSkyline.bpm;
  const samplesPerBar = samplesPerBeat * beatsPerBar;

  assertEqual(samplesPerBeat, 15750, ID, 'samplesPerBeat (168 BPM must be an integer number of frames)');
  assert(
    Number.isInteger(samplesPerBar),
    ID,
    `samplesPerBar is ${samplesPerBar}, expected an integer`,
  );

  const expectedBars = [6, 10, 10, 6, 4];
  assertEqual(
    neonSkyline.sections.map(section => section.bars).join(','),
    expectedBars.join(','),
    ID,
    'section bar counts (intro/A/B/BREAK/outro)',
  );

  const expectedBoundaries = [0, 378000, 1008000, 1638000, 2016000, 2268000];
  const boundaries = [0];
  let bars = 0;
  for (const section of neonSkyline.sections) {
    bars += section.bars;
    boundaries.push(Math.round(bars * samplesPerBar));
  }
  assertEqual(boundaries.join(','), expectedBoundaries.join(','), ID, 'section sample boundaries');

  const lengthSamples = boundaries[boundaries.length - 1];
  return {
    lengthSamples,
    lengthMs: Math.round((lengthSamples / neonSkyline.sampleRate) * 1000 * 1000) / 1000,
    boundaries,
    totalBars: bars,
    samplesPerBar,
  };
}
