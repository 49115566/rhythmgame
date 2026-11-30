// The menu BGM loop from §3.3: ~20 s, gentle, tempo-stable, with **declared loop
// points** so phase 5 can restart it without a gap.
//
//   84 BPM, 4/4, 7 bars, 882,000 samples = exactly 20.000 s
//   A 4 bars | B 3 bars
//
// ## Why 84 BPM and 7 bars
//
// `samplesPerBeat = 44100 × 60 / 84 = 31,500` exactly, so a bar is 126,000 frames and
// the loop point is an integer with no rounding anywhere. A loop whose length is a
// rounded float accumulates a phase error on every repetition, and after twenty minutes
// in a menu that is a seam that no longer joins. The alternative (96 BPM, 8 bars) also
// gives exactly 882,000 samples but `samplesPerBeat` is 27,562.5, which is why it is not
// the choice.
//
// Seven bars rather than eight: an odd bar count means the phrase turns over at a
// different point on each repeat, so a loop that is only 20 s long does not announce its
// length. Two sections (4 + 3) give it somewhere to move without a BREAK — a menu loop
// with a dramatic drop in it would be a worse menu.
//
// ## This is a loop, not a song
//
// `loop: true` makes the engine fold each note's overhang past the loop point back onto
// the head, which is the exact steady state of an arrangement that repeats forever. Two
// consequences shape the arrangement:
//
//   - **No section automation.** The engine asserts a loop body is loop-invariant, so
//     there is no `gain`, no `fadeInBars`/`fadeOutBars`, no `duck` and no `tone` here.
//     A fade in a loop either repeats (a dip every 20 s) or only happens once (a hole on
//     repeat), and both are wrong. All the movement comes from which voice plays in
//     which bar, and from per-note gain.
//   - **The last bar must ring into the first.** A loop that fades to silence and
//     restarts has a hole at the seam — the thing the seam assertion exists to catch.
//     The B section's final pad is 3.2 s long under a 2.857 s bar, so it is still
//     sounding when the loop point passes and the fold carries it into the head.
//
// ## Gentle
//
// "Gentle" is density and timbre, not level: three soft timbres, a sparse melody, a
// quiet hat on two bars of seven, and nothing above 4 kHz except the hats. The loudness
// target is the pipeline's uniform −14 LUFS, on purpose — an integrated loudness that
// differs between assets is a bug a player cannot fix by turning anything down, and
// phase 5 owns playback volume.

import { assert, assertEqual } from '../lib/assert.mjs';

const ID = 'bgm/menu-loop';

const NOTE_OFFSETS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function hz(name) {
  const match = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!match) throw new TypeError(`menu-bgm: ${JSON.stringify(name)} is not a note name like "C4" or "F#3"`);
  const [, letter, accidental, octave] = match;
  const semitone = NOTE_OFFSETS[letter] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0);
  const midi = (Number(octave) + 1) * 12 + semitone;
  return 440 * 2 ** ((midi - 69) / 12);
}

const BPM = 84;
const BEAT_SEC = 60 / BPM;
const BAR_SEC = BEAT_SEC * 4;

// Two chords per section, held two bars each: Fmaj7 → Cmaj7 → Am7 → Dm7 is a soft
// cycle with no dominant, which is the harmonic reason a menu loop can repeat without
// sounding like it is waiting for something.
const A_CHORDS = [
  { root: 'F2', chord: ['F3', 'A3', 'C4', 'E4'] },
  { root: 'C2', chord: ['C3', 'E3', 'G3', 'B3'] },
];

const B_CHORDS = [
  { root: 'A2', chord: ['A3', 'C4', 'E4', 'G4'] },
  { root: 'D3', chord: ['D3', 'F3', 'A3', 'C4'] },
];

// A short, quiet melody: five notes over the seven bars, no rhythm to speak of. A menu
// loop's lead has to be forgettable in the right way — present enough that the loop is
// music, sparse enough that it does not compete with the buttons.
const MELODY = [
  [0, 'E5', 1.5],
  [2, 'C5', 1],
  [4, 'A4', 2],
  [8, 'G4', 1.5],
  [10, 'A4', 2],
  [16, 'C5', 1.5],
  [18, 'G4', 1],
  [22, 'E4', 2],
];

export const menuBgm = {
  id: ID,
  title: 'Lyra Menu Loop',
  artist: 'Lyra Sound',
  genre: 'menu',
  bpm: BPM,
  sampleRate: 44100,
  beatsPerBar: 4,

  // The loop declaration the engine reads. `true` is the whole contract: the fold
  // distance is derived from the arrangement, not declared, so a longer pad cannot
  // silently outrun a hand-written number.
  loop: true,

  sections: [
    // No `gain` and no fades: see the header. `bars` is what makes these sections.
    { name: 'A', bars: 4 },
    { name: 'B', bars: 3 },
  ],

  voices: {
    // Everything soft. These gains are the "gentle": a pad at 0.3 of a song pad's level,
    // a hat that is a texture rather than a timekeeper.
    chordPad: { gain: 0.5, pan: -0.22 },
    bass: { gain: 0.55, pan: 0 },
    lead: { gain: 0.3, pan: 0.18 },
    hat: { gain: 0.16, pan: 0.26 },
    kick: { gain: 0.34, pan: 0 },
  },

  master: {
    targetPeakDbfs: -1.5,
    ceilingDbfs: -1.5,
    kneeDbfs: -6,
  },

  notes:
    'Menu BGM loop at 84 BPM: 7 bars (4 + 3), 882,000 samples = exactly 20.000 s, so every ' +
    'beat and the loop point are integer frames. Gentle sustained chords, a sparse triangle ' +
    'melody, one quiet kick per bar in A and none in B, soft hats on two bars. No section ' +
    'automation: a loop has to be loop-invariant, and its movement comes from the arrangement.',

  arrangeBar(context) {
    const { sectionName, barInSection, emit, bar } = context;
    const isA = sectionName === 'A';

    // The chord changes every two bars, continuing across the section boundary so the
    // 7-bar loop is one phrase rather than 4 + 3.
    const chordIndex = Math.floor(bar / 2);
    const chord = isA ? A_CHORDS[chordIndex % A_CHORDS.length] : B_CHORDS[chordIndex % B_CHORDS.length];

    // --- pad: the bed -------------------------------------------------------
    // One pad every two bars. The final one is deliberately longer than its bar so it
    // rings past the loop point and the fold makes the seam continuous; every other pad
    // ends before its own boundary.
    if (barInSection % 2 === 0) {
      const isLastBar = bar === 6;
      emit('chordPad', 0, {
        frequencies: chord.chord.map(hz),
        duration: isLastBar ? 3.2 : 2 * BAR_SEC * 0.97,
        detuneCents: isLastBar ? 6 : 4,
        attack: isLastBar ? 0.5 : 0.25,
        decayTau: 2.4,
        sustain: 0.72,
        cutoffHz: 1800,
        cutoffOctaves: 0.25,
        cutoffTau: 1.5,
        octaveMix: 0.22,
        drive: 1.0,
        gain: 0.9,
      });
    }

    // --- bass: one soft root per bar ---------------------------------------
    emit('bass', 0, {
      frequency: hz(chord.root),
      duration: BAR_SEC * (bar === 6 ? 1.1 : 0.85),
      attack: 0.02,
      decayTau: 0.9,
      sustain: 0.6,
      subMix: 0.75,
      sawMix: 0.25,
      cutoffHz: 420,
      cutoffOctaves: 0.35,
      cutoffTau: 0.5,
      drive: 1.05,
      gain: 0.75,
    });

    // --- melody: a triangle, sparse ----------------------------------------
    for (const [beatInLoop, noteName, beats] of MELODY) {
      const beatInBar = beatInLoop - bar * 4;
      if (beatInBar < 0 || beatInBar >= 4) continue;
      emit('lead', beatInBar, {
        frequency: hz(noteName),
        variant: 'triangle',
        duration: Math.max(0.5, beats * BEAT_SEC * 0.95),
        attack: 0.03,
        decayTau: 0.7,
        sustain: 0.45,
        maxHarmonic: 15,
        drive: 1.0,
        gain: 0.85,
      });
    }

    // --- soft pulse --------------------------------------------------------
    // One quiet kick on the downbeat of A's bars, none in B: the loop has a pulse in its
    // first half and breathes in its second, which is where the "movement" comes from in
    // place of section automation.
    if (isA && barInSection !== 1) {
      emit('kick', 0, {
        duration: 0.22,
        startHz: 120,
        endHz: 55,
        pitchTau: 0.02,
        decayTau: 0.1,
        clickMix: 0.12,
        clickHz: 900,
        clickTau: 0.003,
        drive: 1.3,
        gain: 0.55,
      });
    }

    // Hats on two bars of seven (the first of A and the first of B), very quiet.
    if (barInSection === 0) {
      for (let eighth = 0; eighth < 8; eighth += 2) {
        emit('hat', eighth / 2, {
          duration: 0.03,
          decayTau: 0.008,
          lowHz: 7000,
          highHz: 14000,
          toneMix: 0.1,
          gain: 0.32,
          pan: 0.26,
        });
      }
    }
  },
};

// The loop arithmetic, asserted rather than trusted: an integer `samplesPerBeat`, an
// integer bar, and a loop length of exactly 20.000 s. Also asserted: the loop length is
// 7 bars, so the loop point is a **bar boundary** — a loop that ends mid-bar restarts
// into the middle of a phrase and the seam is musically wrong even when it is
// sample-continuous.
export function assertMenuBgmGeometry() {
  const beatsPerBar = menuBgm.beatsPerBar;
  const samplesPerBeat = (menuBgm.sampleRate * 60) / menuBgm.bpm;
  const samplesPerBar = samplesPerBeat * beatsPerBar;

  assertEqual(samplesPerBeat, 31500, ID, 'samplesPerBeat (84 BPM must be an integer number of frames)');
  assert(Number.isInteger(samplesPerBar), ID, `samplesPerBar is ${samplesPerBar}, expected an integer`);
  assertEqual(menuBgm.loop, true, ID, 'the menu BGM must declare loop: true');

  const expectedBars = [4, 3];
  assertEqual(
    menuBgm.sections.map(section => section.bars).join(','),
    expectedBars.join(','),
    ID,
    'section bar counts (A/B)',
  );

  // A loop body with automation would not be loop-invariant. Asserted here as well as in
  // the engine so the definition fails on its own terms, with a message that says which
  // section is at fault.
  for (const section of menuBgm.sections) {
    assert(section.gain === undefined, ID, `section ${section.name} declares gain; a loop body must be loop-invariant`);
    assert(section.fadeInBars === undefined, ID, `section ${section.name} declares fadeInBars; a loop cannot fade in`);
    assert(section.fadeOutBars === undefined, ID, `section ${section.name} declares fadeOutBars; a loop cannot fade out`);
    assert(section.duck === undefined, ID, `section ${section.name} declares duck; a loop cannot pump`);
    assert(section.tone === undefined, ID, `section ${section.name} declares tone; a loop cannot sweep`);
  }

  const totalBars = menuBgm.sections.reduce((sum, section) => sum + section.bars, 0);
  assertEqual(totalBars, 7, ID, 'the loop is 7 bars');

  const boundaries = [0];
  let bars = 0;
  for (const section of menuBgm.sections) {
    bars += section.bars;
    boundaries.push(Math.round(bars * samplesPerBar));
  }
  // 7 bars × 126,000 = 882,000 exactly, and 882,000 / 44,100 = 20.000 s exactly.
  assertEqual(boundaries.join(','), [0, 504000, 882000].join(','), ID, 'section sample boundaries');
  const lengthSamples = boundaries[boundaries.length - 1];
  assertEqual(lengthSamples, 882000, ID, 'loop length in samples (exactly 20.000 s at 44.1 kHz)');

  return {
    lengthSamples,
    lengthMs: (lengthSamples / menuBgm.sampleRate) * 1000,
    boundaries,
    totalBars,
    samplesPerBar,
  };
}
