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
// Note skins
// ---------------------------------------------------------------------------

// The note-design legend on `wireframes/01_gameplay_screen.json` is a third colour
// vocabulary, separate from the base ramp and the difficulty hues, and it is *specified*:
//
//   tap   "Concentric red/white circle (donut)"          outer_ring red, inner_ring white, centre red
//   flick "Teal/cyan ring with a small white arrow"      ring teal, inner white, arrow white
//   slide "A vertical chain of gold/amber upward chevrons ending in a gold star"
//   hold  "Purple rounded pill/capsule with a white star at its right end"
//   break "Large outlined star … with a small rainbow star inside"
//
// and `A_DEFAULT_SKIN` groups those five as "Default skin; more can be unlocked". So the
// legend's colours are a UI contract in the same way the difficulty hues are, and they live
// here for the same reason: one vocabulary, asserted at module load, rather than a fourth
// hex table inside `atlas.mjs`.
//
// **The third column is no longer the legend's `slide`.** Schema v3 renamed the note type to
// `laneChange` and phase 4 milestone 1 replaced its drawing with the lane-change marker: an
// arrow that points along the arc, §6's quadratic Bézier, rather than a chevron chain that
// points the way a slide did. So the `slide` line above is the *history* of this column's
// colours, not a quotation of the art: the marker's own words are `trail` (the swept part
// behind the head) and `head` (the leading edge), and only Default's two values still happen to
// be the legend's gold. The other three skins keep the hues this column already had, because
// the atlas's distinctness gate measures them; what changes is what the art *is*.
//
// §3.5 requires a second skin — "Primary", three-colour, "visually distinct in play, so the
// Shop has a visible payoff". Its palette is this project's choice (the wireframes name the
// skin and its SOLD price, not its colours), taken as the plainest possible reading of
// "three-colour primary": red, yellow, blue, distributed so that no note type in the two
// skins shares a dominant hue. Distinctness in *shape* as well as hue is what `atlas.mjs`
// measures; the hexes here only make the hue half possible.
//
// A skin is keyed by the id the Shop will use, and each note type names every colour it
// draws with, so an art function never reaches for a colour that is not in the vocabulary.
export const NOTE_SKINS = Object.freeze({
  default: Object.freeze({
    id: 'default',
    title: 'Default',
    // `wireframe_notes_and_annotations.md`: "Default skin; more can be unlocked".
    unlocked: true,
    tap: Object.freeze({ ring: '#ff3b52', inner: '#fff6f9', core: '#ff3b52' }),
    flick: Object.freeze({ ring: '#2fe0d2', inner: '#fff6f9', arrow: '#fff6f9' }),
    // The marker's two names, and the order matters: `trail` first is what the distinctness
    // assertion at the bottom of this file compares (`Object.keys(...)[0]`), so the four skins'
    // trails must stay four different colours. Both Default values are the legend's gold, so
    // this column's mean hue is exactly the gold one it always was.
    laneChange: Object.freeze({ trail: '#ffc23d', head: '#ffc23d' }),
    hold: Object.freeze({ body: '#a66bff', cap: '#fff6f9', shade: '#7a45c8' }),
    break: Object.freeze({
      outline: '#f2f0f7',
      // The legend's "multicolor (rainbow) fill". Five bands, in spectral order, because the
      // star is small and a rainbow that is not ordered reads as confetti.
      inner: Object.freeze(['#ff3b52', '#ffc23d', '#4ce07a', '#35b8ff', '#a66bff']),
    }),
  }),
  primary: Object.freeze({
    id: 'primary',
    title: 'Primary',
    // SOLD in the Shop as drawn (`07_shop.json`), so phase 3 flips this after a purchase;
    // the flag is recorded here so the art and the economy agree about which skin is free.
    unlocked: false,
    // The three colours are distributed so that no note type keeps the dominant hue it has in
    // the Default skin — a tap goes red→yellow, a flick teal→red, the lane-change marker gold→blue,
    // a hold purple→red. That is the hue half of §3.5's distinctness; the shape half is measured
    // in `atlas.mjs`.
    //
    // The marker is **blue-dominant**: its two colours are far apart on the wheel (blue 0.619,
    // red 0.982), so their ink *ratio* decides the column's mean hue, and the hue gate compares
    // that mean against Pastel's 0.917. A red-majority marker would land within the 0.06 floor of
    // Pastel's; a blue one carrying 58 % of the chromatic ink measures 0.747, which is the value
    // this column had before the redraw. `primaryLaneChange` in `atlas.mjs` is drawn to that
    // ratio and the build prints the measured mean on every run.
    tap: Object.freeze({ ring: '#ffd23f', inner: '#2f6bff', core: '#ffd23f' }),
    flick: Object.freeze({ ring: '#e8253a', inner: '#ffd23f', arrow: '#ffd23f' }),
    laneChange: Object.freeze({ trail: '#2f6bff', head: '#e8253a' }),
    hold: Object.freeze({ body: '#e8253a', cap: '#ffd23f', shade: '#b0182c' }),
    break: Object.freeze({
      outline: '#f4f6ff',
      // Three colours rather than five: §3.5 calls this skin "three-colour", so the break's
      // inner star repeats the skin's own three instead of the default skin's spectrum.
      inner: Object.freeze(['#e8253a', '#ffd23f', '#2f6bff']),
    }),
  }),
  // Pastel and Tropical are the two skins `wireframes/07_shop.json` prices (5,000 each, both
  // `state: "available"`), and `10_customization_menu.json` draws all four skins with Default
  // selected. Neither wireframe names their colours — the sketch is graphite on white and its
  // `preview_doodle`s are "abstract shell/leaf-like scribble" (Pastel) and "leaf/flower sketch"
  // (Tropical) — so the palettes are this project's reading of those two words, exactly as
  // Primary's three colours were.
  //
  // Both are placed on the *hue circle* rather than picked by eye, because `atlas.mjs` gates
  // every pair of skins on hue distance (≥ 0.06 of the circle, ≈22°) as well as on silhouette.
  // The four taps therefore sit at roughly 353° (Default), 47° (Primary), 171° (Pastel) and
  // 272° (Tropical) — four anchors spread over the circle, so no pair is closer than 80°. The
  // other note types were placed the same way, one at a time, against the three that already
  // existed; the measured means are printed by every `assets:build` rather than restated here.
  //
  // Both are `unlocked: false`: they are bought, and `playfield.test.ts` requires exactly one
  // unlocked skin to be the one gameplay draws.
  pastel: Object.freeze({
    id: 'pastel',
    // The Shop's own spelling of the name (`07_shop.json` `items[0].name`), so the art's title
    // and the card's label are one string and cannot drift into two.
    title: 'Pastel',
    unlocked: false,
    // Soft and low-chroma, but deliberately *not* below the saturation floor `png.mjs#meanHue`
    // skips (0.15): a note wheeled all the way down to near-white measures no hue at all, and a
    // skin that measures no hue cannot prove it is distinct. Every colour here keeps ~0.3–0.5
    // chroma, which is what reads as "pastel" against a near-black playfield.
    tap: Object.freeze({ ring: '#7fe3d4', inner: '#e8fbf6', core: '#4fc9b8' }),
    flick: Object.freeze({ ring: '#a3e07a', inner: '#eefbe2', arrow: '#eefbe2' }),
    // The two pinks are 0.001 apart on the wheel, so this column's mean hue is the soft pink it
    // always was whatever the marker's trail/head split — which is why `pastelLaneChange` can
    // spend its ink on shape instead of on keeping a hue ratio.
    laneChange: Object.freeze({ trail: '#f79ac8', head: '#e56ba8' }),
    hold: Object.freeze({ body: '#7fd6e0', cap: '#f2fdff', shade: '#4fb6c4' }),
    break: Object.freeze({
      outline: '#fdf4fa',
      // Two bands, both on the pink/violet side of the circle: the break is the one note whose
      // fill is a gradient, and a wide spread would make its *mean* hue a number nobody can
      // point at on the wheel, which is what the hue gate compares.
      inner: Object.freeze(['#f7a8d8', '#c9a7f2']),
    }),
  }),
  tropical: Object.freeze({
    id: 'tropical',
    title: 'Tropical',
    unlocked: false,
    // The opposite brief: saturated and high-contrast, violet against gold against teal against
    // palm green, so the skin reads at speed on a small screen where a low-chroma skin would not.
    tap: Object.freeze({ ring: '#b45cff', inner: '#e9d4ff', core: '#8b2be0' }),
    flick: Object.freeze({ ring: '#ffc23d', inner: '#e08a1e', arrow: '#e08a1e' }),
    // Teal against a slightly darker teal (0.001 apart), so this column's hue is the saturated
    // cyan it always was; the marker's shape carries the distinction from the other three skins.
    laneChange: Object.freeze({ trail: '#2fe0d2', head: '#0fb8a8' }),
    hold: Object.freeze({ body: '#3ddc84', cap: '#f0fff4', shade: '#1f9e58' }),
    break: Object.freeze({
      outline: '#f2fff0',
      // Lime into spring green: adjacent on the circle, so the gradient reads as one ripe colour
      // rather than confetti, and its mean lands where the hue gate can measure it.
      inner: Object.freeze(['#c8f04a', '#a8e878']),
    }),
  }),
});

// The order the atlas lays skins out in rows, and the order the Shop lists them. This order is
// also `lyra/src/assets/types.ts#SKIN_IDS`, and the two must be identical: the frame map's rows
// are validated against `SKIN_IDS` at app start, so a swapped pair fails as an overflow rather
// than as a difference of opinion. Default first because it is the one unlocked skin.
export const NOTE_SKIN_ORDER = Object.freeze(['default', 'primary', 'pastel', 'tropical']);

// The five note types, in the legend's own order, which is also the atlas's column order.
export const NOTE_TYPES = Object.freeze(['tap', 'flick', 'laneChange', 'hold', 'break']);

// ---------------------------------------------------------------------------
// Menu washes
// ---------------------------------------------------------------------------

// §3.6 asks for "menu background washes" behind the menu cards, and the phase plan sizes them
// at 1600×1000 so they "compress hard". Three variants, one per menu family rather than one
// per song: the menu is where the player chooses a song, so tinting the wash with one song's
// hue would make the screen look like it belonged to that song. All three draw from the base
// ramp so a card on top of any of them reads at the same contrast.
export const WASHES = Object.freeze({
  // Behind the home menu's DJ-disk carousel: the roundest, most centred field.
  stage: Object.freeze({ title: 'Stage', primary: '#35e0d0', secondary: '#a66bff', centre: 0.5 }),
  // Behind the song-select card grid: weighted low-left so the cards have a sky above them.
  cards: Object.freeze({ title: 'Cards', primary: '#ff2d78', secondary: '#3f7dff', centre: 0.38 }),
  // Behind the results and rewards cards: a warm-then-cool diagonal, quietest of the three.
  results: Object.freeze({ title: 'Results', primary: '#ffc23d', secondary: '#5ce1e6', centre: 0.62 }),
});

export const WASH_ORDER = Object.freeze(['stage', 'cards', 'results']);

// ---------------------------------------------------------------------------
// Icons and UI textures
// ---------------------------------------------------------------------------

// The icon set §3.6 names: "coin/item icons, achievement and UI textures". Same reason as the
// note skins for living here — one hex table, asserted at load, so an icon cannot be drawn in
// a colour that appears nowhere else in the product.
//
//   coin   the wireframe's `coin_icon`: "small circle with a currency/coin mark", drawn next to
//          `10,123` on Rewards and in the Shop's balance pill. Gold, because that is what the
//          three wireframes that mention it all imply by calling it a coin.
//   item   a generic shop item, for the Shop's cards before there is specific art for what is
//          being sold. A cut gem, so it does not read as a coin.
//   stamp  the three Results stamps. `02_results_screen.json` says the CLEAR stamp is "outlined
//          more heavily, like a rubber stamp", and `A_STAMP` names the set. The colours are the
//          *ink*, so each tier reads as a different coloured stamp as well as a different shape.
//   badge  achievement badges in three metal tiers. Deliberately not the difficulty hues: a
//          badge is a trophy, and reusing the difficulty palette would say "this achievement is
//          Expert", which is a different claim.
//   ui     the surface textures: card grain, a neon streak and a divider highlight.
export const ICONS = Object.freeze({
  coin: Object.freeze({ face: '#ffc23d', rim: '#b8790a', mark: '#fff6d6' }),
  item: Object.freeze({ face: '#35e0d0', rim: '#16776f', mark: '#eafdfb' }),
  stamp: Object.freeze({
    // One ink colour per tier, in the order the Results screen escalates through them.
    clear: '#ff2d78',
    'full-combo': '#a66bff',
    'all-perfect': '#ffc23d',
  }),
  badge: Object.freeze({
    bronze: Object.freeze({ face: '#c98a4b', rim: '#8a5423', ribbon: '#ff2d78' }),
    silver: Object.freeze({ face: '#c9d3e0', rim: '#7d8b9c', ribbon: '#3fa9ff' }),
    gold: Object.freeze({ face: '#ffc23d', rim: '#b8790a', ribbon: '#a66bff' }),
  }),
  ui: Object.freeze({
    // Grain is drawn white and multiplied down by its own opacity: a card can tint any grain
    // to its own surface, so the texture ships neutral rather than pre-coloured.
    grain: '#ffffff',
    streak: '#35e0d0',
    divider: '#9dff3d',
  }),
});

// The order the stamps escalate in, which is also the order the Results screen picks one.
export const STAMP_ORDER = Object.freeze(['clear', 'full-combo', 'all-perfect']);

// The badge tiers, lowest first.
export const BADGE_ORDER = Object.freeze(['bronze', 'silver', 'gold']);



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

  // The note skins: every note type present in both skins, every colour a real hex, and the
  // two skins distinguishable by hue rather than only by shape. A missing note type here
  // would show up in the atlas as a blank cell, which the atlas also catches — but naming it
  // as a palette mistake points at the file that actually made it.
  for (const skinId of NOTE_SKIN_ORDER) {
    const skin = NOTE_SKINS[skinId];
    if (!skin) throw new Error(`palettes: NOTE_SKIN_ORDER names ${skinId} but NOTE_SKINS has no entry`);
    if (skin.id !== skinId) throw new Error(`palettes: NOTE_SKINS.${skinId}.id is ${JSON.stringify(skin.id)}`);
    for (const noteType of NOTE_TYPES) {
      const token = skin[noteType];
      if (!token || typeof token !== 'object') {
        throw new Error(`palettes: skin ${skinId} has no colours for note type ${noteType}`);
      }
      for (const [field, value] of Object.entries(token)) {
        if (Array.isArray(value)) {
          if (value.length < 2) throw new Error(`palettes: ${skinId}.${noteType}.${field} needs at least two bands`);
          value.forEach((colour, index) => assertHex(colour, `NOTE_SKINS.${skinId}.${noteType}.${field}[${index}]`));
        } else {
          assertHex(value, `NOTE_SKINS.${skinId}.${noteType}.${field}`);
        }
      }
    }
  }

  // A skin in NOTE_SKINS that nobody lists in NOTE_SKIN_ORDER would never be rendered.
  const listedSkins = new Set(NOTE_SKIN_ORDER);
  for (const skinId of Object.keys(NOTE_SKINS)) {
    if (!listedSkins.has(skinId)) throw new Error(`palettes: NOTE_SKINS has ${skinId} but NOTE_SKIN_ORDER does not list it`);
  }

  // The tap is the note the player taps most, so it is the one no two skins may share a hue on.
  // This is the cheap half of §3.5's "visually distinct in play"; the expensive half is the
  // measured pairwise comparison in `atlas.mjs`.
  //
  // Pairwise over `NOTE_SKIN_ORDER` rather than `default`-vs-`primary`, because that hard-coded
  // pair is exactly how a skin added later would slip past this check without a word: it was
  // written when there were two skins and named both, so with four it would have compared the
  // two *old* ones and passed.
  for (let i = 0; i < NOTE_SKIN_ORDER.length; i += 1) {
    for (let j = i + 1; j < NOTE_SKIN_ORDER.length; j += 1) {
      const a = NOTE_SKINS[NOTE_SKIN_ORDER[i]];
      const b = NOTE_SKINS[NOTE_SKIN_ORDER[j]];
      for (const noteType of NOTE_TYPES) {
        // Every note type, not only the tap: two skins whose taps differ but whose holds match
        // are one skin with a swapped opening note, and the measured gate would still catch that
        // — but naming it here points at the palette file instead of at a silhouette.
        const field = noteType === 'break' ? 'outline' : Object.keys(a[noteType])[0];
        if (a[noteType][field] === b[noteType][field]) {
          throw new Error(
            `palettes: skins ${a.id} and ${b.id} draw the ${noteType} note in the same ${field} ` +
              `colour (${a[noteType][field]}) — §3.5 needs every pair of skins told apart in play`,
          );
        }
      }
    }
  }

  for (const washId of WASH_ORDER) {
    const wash = WASHES[washId];
    if (!wash) throw new Error(`palettes: WASH_ORDER names ${washId} but WASHES has no entry`);
    assertHex(wash.primary, `WASHES.${washId}.primary`);
    assertHex(wash.secondary, `WASHES.${washId}.secondary`);
    if (!(wash.centre > 0 && wash.centre < 1)) {
      throw new Error(`palettes: WASHES.${washId}.centre must be a fraction in (0, 1), got ${wash.centre}`);
    }
  }
  const listedWashes = new Set(WASH_ORDER);
  for (const washId of Object.keys(WASHES)) {
    if (!listedWashes.has(washId)) throw new Error(`palettes: WASHES has ${washId} but WASH_ORDER does not list it`);
  }

  if (!SONG_ORDER.includes(DOODLE_SONG)) {
    throw new Error(`palettes: DOODLE_SONG ${DOODLE_SONG} is not in SONG_ORDER`);
  }
  return true;
}

assertPaletteTokens();
