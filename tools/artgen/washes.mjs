// Three menu background washes, 1600×1000, one per menu family.
//
// # What a wash is for
//
// §3.6 lists "menu background washes" among the rasters the build must generate, and the
// phase plan sizes them at 1600×1000 — the wireframe canvas — with the note "flat gradients,
// compress hard". They sit behind the menu *cards* (Home's DJ-disk carousel, Song Select's
// jacket grid, the Results/Rewards panels), so the brief is the same as a gameplay
// background's but stronger: the text and the cards are the picture, and the wash must be
// almost nothing.
//
// That gives one hard design rule and one cheap one:
//
//   1. **Low-frequency only.** Every shape here is at least 300 px across and blurred, so the
//      Laplacian energy stays near a bare gradient's. `MAX_BACKGROUND_HF` is the gate, and it
//      is the *backgrounds'* own ceiling rather than a new number — a wash has no more right
//      to compete with a card's text than a background has to compete with a note lane.
//   2. **Compress hard.** A wide ramp of five stops at 8 bits bands visibly over 1600 px, and
//      banding is exactly what a wash cannot afford. More stops is the fix; dither would add
//      the high-frequency energy rule 1 forbids.
//
// # Why three variants and why these three
//
// The milestone asks for "a few variants". Three, one per menu family, because the screens
// differ in what sits on top: Home has a round carousel (wants a centred pool), Song Select
// has a grid of squares (wants sky above and a lit floor below), and Results/Rewards has a
// tall card with a header (wants a diagonal that runs *with* the card, not across it).
//
// They are **not** song-tinted. Deliberately: the menu is where a song is chosen, so a wash
// in one song's hue would make the whole screen look like it belonged to that song, and Song
// Select would have to swap the wash on every scroll. `WASHES` in `palettes.mjs` names a
// neutral-ish pair per family from the base ramp's neighbours instead, which is a recorded
// choice rather than an omission.
//
// # Determinism
//
// One named stream per wash (`artgen/wash/<id>`), so adding a fourth variant cannot move a
// byte of these three. No `<text>`, no font, no clock; `render.mjs` asserts the first two at
// the point of shipping.

import {
  assertTextFree,
  circle,
  defs,
  glowFilter,
  group,
  linearGradient,
  maskFrom,
  mixHex,
  radialGradient,
  rect,
  serialise,
  svgDoc,
  withAlpha,
} from '../lib/svg.mjs';
import { BASE, WASHES, WASH_ORDER } from './palettes.mjs';
import { createArtStep, MAX_BACKGROUND_HF } from './render.mjs';

// The wireframe canvas, which is what the phase plan sizes these at.
export const WASH_WIDTH = 1600;
export const WASH_HEIGHT = 1000;

// A wash is the quietest raster in the pipeline, so its cap is tight: three of these plus the
// atlas, icons and textures have to fit the plan's remaining budget. Measured on the first
// render they came in at 60–90 KB each; the cap is the pathological-render guard (noise or a
// 16-bit slip), not a compression target.
const WASH_MAX_BYTES = 320 * 1024;

// ---------------------------------------------------------------------------
// Compositions
// ---------------------------------------------------------------------------

// A five-stop ramp between two ramp steps, with the wash's own hues mixed in at low opacity.
// The intermediate stops are the whole point: at 1600 px an 8-bit ramp between two close dark
// values shows its steps, and a wash that bands is worse than one that is flat.
function washRamp(from, to) {
  return [
    { offset: 0, color: from },
    { offset: 0.24, color: mixHex(from, to, 0.3) },
    { offset: 0.48, color: mixHex(from, to, 0.55) },
    { offset: 0.72, color: mixHex(from, to, 0.78) },
    { offset: 1, color: to },
  ];
}

// The field every variant shares: the base ramp, one wide radial wash, one huge soft pool,
// and a vignette that keeps the card area even. What differs per variant is where the pool
// sits, how wide it is, and which of the pair is warmer.
function composeWash(washId) {
  const wash = WASHES[washId];
  if (!wash) {
    throw new Error(`washes: ${JSON.stringify(washId)} is not in WASHES (known: ${WASH_ORDER.join(', ')})`);
  }

  // The variant differences, in one table rather than scattered through the geometry. `band`
  // is the part of the frame the wash's lightest stop occupies: a high band leaves the card
  // area darker, which is what Song Select wants.
  const layouts = {
    // Home: a centred pool, because the carousel is a circle in the middle of the screen.
    stage: { poolX: 0.5, poolY: 0.46, poolR: 0.62, rampFrom: BASE.void, rampTo: BASE.raise, angle: [0, 0.06, 1, 0.9] },
    // Song Select: the light low, so the cards sit in shade and the header reads.
    cards: { poolX: 0.42, poolY: 0.78, poolR: 0.7, rampFrom: BASE.deep, rampTo: BASE.void, angle: [0, 0.9, 1, 0.1] },
    // Results/Rewards: a diagonal with the light behind the card's header.
    results: {
      poolX: 0.58,
      poolY: 0.24,
      poolR: 0.56,
      rampFrom: BASE.void,
      rampTo: BASE.deep,
      angle: [0.1, 1, 0.9, 0],
    },
  };

  const layout = layouts[washId];
  if (!layout) throw new Error(`washes: no layout for ${washId}`);

  const vignette = maskFrom('vignette', { width: WASH_WIDTH, height: WASH_HEIGHT, cx: 0.5, cy: 0.5, r: 0.84 });
  const soften = glowFilter('soften', { stdDeviation: 150, merge: false, region: 1.4 });

  // The only non-gradient element: one enormous, very faint ring in the secondary hue. It is
  // what keeps three washes from looking like the same gradient in three colours, and at this
  // radius its edge is a 300-px-wide blur rather than a line, so it adds scale and no detail.
  const ringRadius = Math.min(WASH_WIDTH, WASH_HEIGHT) * (washId === 'cards' ? 0.62 : 0.48);
  const ring = circle(WASH_WIDTH * layout.poolX, WASH_HEIGHT * layout.poolY, ringRadius, {
    fill: 'none',
    stroke: wash.secondary,
    'stroke-width': 90,
    'stroke-opacity': 0.05,
  });

  const children = [
    defs([
      linearGradient(
        'field',
        washRamp(layout.rampFrom, layout.rampTo),
        { x1: layout.angle[0], y1: layout.angle[1], x2: layout.angle[2], y2: layout.angle[3] },
      ),
      radialGradient(
        'wash',
        [
          { offset: 0, color: wash.primary, opacity: 0.13 },
          { offset: 0.55, color: wash.primary, opacity: 0.045 },
          { offset: 1, color: wash.primary, opacity: 0 },
        ],
        { cx: layout.poolX, cy: layout.poolY, r: layout.poolR },
      ),
      radialGradient(
        'glow',
        [
          { offset: 0, color: wash.secondary, opacity: 0.09 },
          { offset: 0.62, color: wash.secondary, opacity: 0.02 },
          { offset: 1, color: wash.secondary, opacity: 0 },
        ],
        // Offset from the primary pool, so the field has a direction rather than a bullseye.
        { cx: 1 - layout.poolX * 0.6, cy: 1 - layout.poolY * 0.7, r: 0.7 },
      ),
      vignette,
      soften,
    ]),

    rect(0, 0, WASH_WIDTH, WASH_HEIGHT, { fill: BASE.void }),
    rect(0, 0, WASH_WIDTH, WASH_HEIGHT, { fill: 'url(#field)' }),
    rect(0, 0, WASH_WIDTH, WASH_HEIGHT, { fill: 'url(#wash)' }),
    rect(0, 0, WASH_WIDTH, WASH_HEIGHT, { fill: 'url(#glow)' }),

    // The ring, blurred as a group so its 90-px stroke becomes a 300-px falloff. The blur is
    // also why the group carries its opacity rather than the stroke: a blurred edge at 5% is
    // invisible, a sharp one is a line.
    group({ filter: 'url(#soften)', opacity: 0.55 }, [ring]),
    circle(WASH_WIDTH * layout.poolX, WASH_HEIGHT * layout.poolY, ringRadius * 0.52, {
      fill: 'none',
      stroke: wash.primary,
      'stroke-width': 60,
      'stroke-opacity': 0.035,
      filter: 'url(#soften)',
    }),

    // The vignette only darkens: applied to a flat near-black rect so the corners fall away
    // without fading the field to transparent.
    group({ mask: 'url(#vignette)' }, [
      rect(0, 0, WASH_WIDTH, WASH_HEIGHT, { fill: withAlpha(BASE.void, 0.6) }),
    ]),
  ];

  const svg = serialise(svgDoc({ width: WASH_WIDTH, height: WASH_HEIGHT }, children));
  return assertTextFree(svg, `wash/${washId}`);
}

// ---------------------------------------------------------------------------
// Expectations
//
// A wash is held to the backgrounds' quietness ceiling rather than a looser one of its own:
// the card text on top of it needs at least as much room as a note lane does. The mean band
// is narrow and dark — brighter than the base void so it does not read as a black screen,
// dark enough that white type sits on it without a panel.
// ---------------------------------------------------------------------------

const WASH_EXPECTATIONS = Object.freeze({
  width: WASH_WIDTH,
  height: WASH_HEIGHT,
  minMean: 0.035,
  maxMean: 0.14,
  minSd: 0.006,
  maxSd: 0.09,
  minColours: 128,
  maxHf: MAX_BACKGROUND_HF,
});

export function washSteps() {
  return WASH_ORDER.map(washId => {
    const wash = WASHES[washId];
    return createArtStep({
      id: `art/wash/${washId}`,
      kind: 'wash',
      outputPath: `img/washes/${washId}.png`,
      width: WASH_WIDTH,
      height: WASH_HEIGHT,
      maxBytes: WASH_MAX_BYTES,
      compose: () => composeWash(washId),
      expectations: WASH_EXPECTATIONS,
      // `family` rather than `label` or `name`: it names which menu the wash belongs behind,
      // which is the fact phase 3 needs and the one a reviewer would check. Avoids the
      // manifest's timestamp-key rule, which rejects `stamp`/`runtime`/`updated`.
      extraMeta: { family: washId, title: wash.title, primaryHue: wash.primary, secondaryHue: wash.secondary },
    });
  });
}
