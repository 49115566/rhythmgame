// The neon palette: the project's single source of truth for colour.
//
// Two things live here, and they have different provenance:
//
// 1. **The base ramp and the per-song schemes** are a design decision made in this
//    pipeline. The wireframes are graphite-on-white and contain no hex values at all
//    (grepped: zero `#rrggbb` matches in `wireframes/`), so nothing can be derived — the
//    jacket, background and gameplay ambience for a song all read from the same token
//    here, which is what makes them agree.
//
// 2. **The difficulty colours** are named in the wireframe notes and must not drift from
//    them. `wireframe_notes_and_annotations.md` line 98 records the key verbatim:
//
//        Difficulty Colors — Easy (purple), Normal (teal/blue), Hard (orange/brown),
//        Expert (red/pink)
//
//    and line 225 repeats it ("Easy = purple, Normal = teal/blue, Hard = orange/brown,
//    Expert = red/pink"). The hexes below are this project's choice of those four named
//    hues; they appear on Song Select medallions (phase 5) and in the note legend, so a
//    change here is a change to a UI contract, not just to art.
//
// Everything is frozen and asserted. A palette typo that reached the renderer would draw
// `fill="undefined"`, which librsvg paints as black — a silent failure that reads as a
// deliberate dark design. `assertPaletteTokens` turns that into a build error naming the
// song and the token.

import { assertHex, mixHex } from '../lib/svg.mjs';

// ---------------------------------------------------------------------------
// Base
// ---------------------------------------------------------------------------

// A near-black ramp in three steps, cool-violet rather than neutral grey so the neon
// accents sit on a coloured ground and the whole set reads as one product. Measured on
// this ramp at 2400×1000: mean 0.107, max 0.263 at 8 bits — dark enough that a note lane
// reads over it, bright enough that a pure-black screen does not look broken.
export const BASE = Object.freeze({
  // The darkest step: the outer field of every image.
  void: '#0d0a16',
  // The middle step: the body of a jacket and the near end of a background gradient.
  deep: '#150d22',
  // The lightest step: the far end of a background gradient, still under 0.13 luma.
  raise: '#20122e',
  // Not part of the near-black ramp: the value a bloom or a rim light is mixed toward.
  // Kept out of the ramp so "how bright may a background get" has one answer.
  sheen: '#3a2350',
});

// The order the three ramp stops are used in a background gradient, dark to light.
export const BASE_RAMP = Object.freeze([BASE.void, BASE.deep, BASE.raise]);

// ---------------------------------------------------------------------------
// Difficulty
// ---------------------------------------------------------------------------

// §3.6 and the wireframe key. `name` is the wireframe's own word for the hue, kept beside
// the hex so a later phase can show that the two still match; `accent` is the saturated
// value for a medallion border or a note tint; `soft` is the same hue mixed toward the
// base, for fills that must sit behind text.
export const DIFFICULTY = Object.freeze({
  easy: Object.freeze({ name: 'purple', accent: '#a66bff', soft: '#4c2f7a' }),
  normal: Object.freeze({ name: 'teal/blue', accent: '#35e0d0', alt: '#3fa9ff', soft: '#1f6f76' }),
  hard: Object.freeze({ name: 'orange/brown', accent: '#ff8a3d', soft: '#7a4620' }),
  expert: Object.freeze({ name: 'red/pink', accent: '#ff2d78', soft: '#7a1f45' }),
});

// The order the difficulty legend and the Song Select medallions use, easiest first.
export const DIFFICULTY_ORDER = Object.freeze(['easy', 'normal', 'hard', 'expert']);

// ---------------------------------------------------------------------------
// Songs
// ---------------------------------------------------------------------------

// One entry per song, keyed by the song id the synth already uses (`tools/synth/songs/*`,
// and the `id` inside each song's `meta.json`). Keeping the key identical to the synth's
// means a jacket cannot be attached to the wrong song by a typo in a second vocabulary.
//
//   jacketAccent  the pair the jacket's motif and haze are drawn in: [primary, secondary]
//   bgMid         the middle stop of the background gradient — the song's hue, very dark
//   bgEdge        the far stop of the background gradient
//   glow          the bloom colour, usually the primary accent
//   wash          a low-amplitude radial wash colour for the background
//   motif         the generator's motif key (see `jackets.mjs`)
//   genre         the synth's genre string, copied here so the art module can print it
//
// All four sit far apart in hue on purpose: a player scrolling Song Select should be able
// to tell the songs apart by colour alone, and the four jackets hang side by side in the
// milestone-7 contact sheet.
export const SONGS = Object.freeze({
  'neon-skyline': Object.freeze({
    title: 'Neon Skyline',
    genre: 'j-pop',
    // Magenta sky over a cyan city: the brightest of the four, because it is the song the
    // engine and the wireframe both use as the example.
    jacketAccent: Object.freeze(['#ff2d78', '#35e0d0']),
    bgMid: '#1a0e28',
    bgEdge: '#221436',
    glow: '#ff2d78',
    wash: '#35e0d0',
    motif: 'moon-cloud',
  }),
  'bloom-theory': Object.freeze({
    title: 'Bloom Theory',
    genre: 'future-bass',
    // Violet and aqua: soft and wide, to match a supersaw bloom rather than a skyline.
    jacketAccent: Object.freeze(['#a66bff', '#5ce1e6']),
    bgMid: '#170e2a',
    bgEdge: '#1d1438',
    glow: '#a66bff',
    wash: '#5ce1e6',
    motif: 'petal-bloom',
  }),
  overclock: Object.freeze({
    title: 'Overclock',
    genre: 'drum-and-bass',
    // Acid green and electric blue: the hard-edged pair, for the fastest song.
    jacketAccent: Object.freeze(['#9dff3d', '#3f7dff']),
    bgMid: '#0e1520',
    bgEdge: '#132234',
    glow: '#9dff3d',
    wash: '#3f7dff',
    motif: 'speed-rings',
  }),
  'pixel-heart': Object.freeze({
    title: 'Pixel Heart',
    genre: 'chiptune',
    // Hot pink and amber: the two colours an 8-bit palette reaches for first.
    jacketAccent: Object.freeze(['#ff4d9d', '#ffc23d']),
    bgMid: '#1e0f1c',
    bgEdge: '#2a1424',
    glow: '#ff4d9d',
    wash: '#ffc23d',
    motif: 'block-heart',
  }),
});

// The order songs appear in the build output and, later, on Song Select.
export const SONG_ORDER = Object.freeze(['neon-skyline', 'bloom-theory', 'overclock', 'pixel-heart']);

// The song whose jacket carries the wireframe's own doodle. The milestone says one of the
// four must use `04_song_select.json`'s `preview_jacket` motif ("a crescent moon with a
// small star and a cloud-like lower shape") so the art reads as the same product; the
// first song is the one the plan put it on, because it is the song the engine, the
// wireframe and the phase-1 spike all use as their example.
export const DOODLE_SONG = 'neon-skyline';

// ---------------------------------------------------------------------------
// Derived tokens
// ---------------------------------------------------------------------------

// A song's ramp, dark to light, for a gradient. Derived rather than listed: three hand-
// written hexes per song is three chances for one of them to drift from the base ramp.
export function songRamp(songId) {
  const song = songById(songId);
  return [BASE.void, song.bgMid, song.bgEdge];
}

// The accent mixed toward the base — a fill that must not out-shout the note lane.
export function dimAccent(hex, amount = 0.55) {
  return mixHex(BASE.void, hex, 1 - amount);
}

export function songById(songId) {
  const song = SONGS[songId];
  if (!song) {
    throw new Error(`palettes: no scheme for song ${JSON.stringify(songId)}; known: ${SONG_ORDER.join(', ')}`);
  }
  return song;
}

// ---------------------------------------------------------------------------
// Assertions
// ---------------------------------------------------------------------------

const HEX_FIELDS = ['bgMid', 'bgEdge', 'glow', 'wash'];

// Runs at module load, so a palette typo fails before any SVG is built. It is cheap
// (four songs × nine values) and it is the only place that can say "the bloom-theory
// background edge is not a colour" rather than "the renderer exited 1".
export function assertPaletteTokens() {
  for (const [key, colour] of Object.entries(BASE)) assertHex(colour, `BASE.${key}`);

  for (const difficulty of DIFFICULTY_ORDER) {
    const token = DIFFICULTY[difficulty];
    if (!token) throw new Error(`palettes: difficulty ${difficulty} has no token`);
    assertHex(token.accent, `DIFFICULTY.${difficulty}.accent`);
    assertHex(token.soft, `DIFFICULTY.${difficulty}.soft`);
    if (typeof token.name !== 'string' || token.name.length === 0) {
      throw new Error(`palettes: difficulty ${difficulty} has no wireframe colour name`);
    }
  }

  for (const songId of SONG_ORDER) {
    const song = SONGS[songId];
    if (!song) throw new Error(`palettes: SONG_ORDER names ${songId} but SONGS has no entry`);
    for (const field of HEX_FIELDS) assertHex(song[field], `SONGS.${songId}.${field}`);
    assertHex(song.jacketAccent[0], `SONGS.${songId}.jacketAccent[0]`);
    assertHex(song.jacketAccent[1], `SONGS.${songId}.jacketAccent[1]`);
    if (song.jacketAccent[0] === song.jacketAccent[1]) {
      throw new Error(`palettes: SONGS.${songId}.jacketAccent is a single colour repeated`);
    }
    if (typeof song.motif !== 'string' || song.motif.length === 0) {
      throw new Error(`palettes: SONGS.${songId} has no motif key`);
    }
  }

  // A song in SONGS that nobody lists in SONG_ORDER would never be rendered, silently.
  const listed = new Set(SONG_ORDER);
  for (const songId of Object.keys(SONGS)) {
    if (!listed.has(songId)) throw new Error(`palettes: SONGS has ${songId} but SONG_ORDER does not list it`);
  }

  if (!SONG_ORDER.includes(DOODLE_SONG)) {
    throw new Error(`palettes: DOODLE_SONG ${DOODLE_SONG} is not in SONG_ORDER`);
  }
  return true;
}

assertPaletteTokens();
