// Four jackets, 1600×1600, one per song.
//
// A jacket is square album art. It sits under a label on Song Select (`preview_jacket` in
// `04_song_select.json`) and behind the results screen, so it may be as busy as it likes —
// unlike the backgrounds, whose job is to stay out of the way.
//
// # Composition
//
// All four share a structure, so the set reads as one product rather than four unrelated
// pictures:
//
//   1. a near-black field in the song's base ramp;
//   2. one wide radial haze in the primary accent, well below full opacity, which gives the
//      square a light source and a direction;
//   3. the song's motif, drawn from seeded geometry in the accent pair;
//   4. a bloom over the motif's brightest element via `feGaussianBlur` + `feMerge`;
//   5. an edge mask, so the image fades toward its border instead of ending in a cut;
//   6. a seeded grain overlay at low opacity, which keeps the large flat fields from
//      banding at 8 bits.
//
// The motifs are what makes them four jackets and not one jacket in four colours:
//
//   neon-skyline   the wireframe's own doodle — crescent moon, small star, cloud bank —
//                  on the first song, the one the engine, the wireframe and the phase-1
//                  spike all use as their example (see `DOODLE_SONG` in `palettes.mjs`)
//   bloom-theory   offset concentric petal arcs radiating from a low centre: a supersaw
//                  bloom, wide and soft
//   overclock      concentric speed rings with chevron ticks and circuit traces on a
//                  radial grid: hard edges and motion, for the fastest song
//   pixel-heart    stepped 8-bit block runs on a coarse grid forming a heart: chiptune
//
// # Determinism
//
// Every coordinate is a pure function of the song's seed stream and its palette. One named
// stream per jacket (`artgen/jacket/<songId>`), following milestone 1's rule that a stream is
// addressed by name and never by a shared counter — so adding a fifth jacket, or reordering
// these four, cannot move a byte of the existing four.
//
// No `<text>`, no font, no `Math.random`, no clock. `render.mjs` asserts the first two at the
// point of shipping and `svg.assertTextFree` asserts them here, where a mistake is made.

import { createStream } from '../lib/rng.mjs';
import {
  assertTextFree,
  circle,
  cloudPath,
  crescentPath,
  chevronChain,
  defs,
  glowFilter,
  group,
  linearGradient,
  maskFrom,
  noiseOverlay,
  path,
  polygonPath,
  radialGradient,
  rect,
  serialise,
  starPath,
  svgDoc,
  tickRing,
  mixHex,
  arcPath,
  blockRunsPath,
} from '../lib/svg.mjs';
import { BASE, DOODLE_SONG, SONGS, SONG_ORDER, dimAccent, songById } from './palettes.mjs';
import { createArtStep } from './render.mjs';

// §"Jackets | PNG (24-bit, -depth 8) | 1600 × 1600": the plan states the size, so it is a
// constant here and is asserted against the PNG's own IHDR.
export const JACKET_SIZE = 1600;

// The plan budgeted ~555 KB for a 1600×1600 full-colour PNG. The cap is generous against
// that because the real value is measured and recorded in the manifest; its job is to catch
// a pathological render (noise over the whole square, or a 16-bit slip), not to force a
// particular composition.
const JACKET_MAX_BYTES = 900 * 1024;

const CENTRE = JACKET_SIZE / 2;

// ---------------------------------------------------------------------------
// Motifs
//
// Each returns `{ nodes, bloom, mass }`:
//   nodes  the geometry, in the accent pair
//   bloom  a node whose bright element is drawn again through the glow filter
//   mass   a rough count of drawn elements, for the "the motif actually drew" assertion
// ---------------------------------------------------------------------------

// The wireframe doodle: a crescent moon, a small four-point star, and a cloud-like band
// low in the frame. `04_song_select.json`'s `preview_jacket` describes exactly this
// ("a crescent moon with a small star and a cloud-like lower shape"), so the jacket that
// carries it is the one that ties the raster set to the wireframe.
function moonCloudMotif(rng, palette) {
  const [primary, secondary] = palette.jacketAccent;
  const nodes = [];

  // The moon, up and left of centre so the star has room to its right. The crescent is two
  // discs under `fill-rule="evenodd"`; see `crescentPath` for why the naive two-arc version
  // degenerates.
  const moon = { cx: CENTRE - 210, cy: CENTRE - 190, r: 300 };
  const crescent = crescentPath({ ...moon, depth: 0.54, rotation: -0.35, innerScale: 0.92 });
  nodes.push(
    path(crescent, {
      'fill-rule': 'evenodd',
      fill: `url(#moon-fill)`,
    }),
  );

  // An inner rim on the crescent's lit edge, which is what stops the moon reading as a flat
  // blob at small sizes.
  nodes.push(
    circle(moon.cx, moon.cy, moon.r - 3, {
      fill: 'none',
      stroke: secondary,
      'stroke-width': 5,
      'stroke-opacity': 0.5,
    }),
  );

  // The small star: four points, a tight inner radius, sitting in the moon's opening. A
  // four-point sparkle is the shape a wireframe doodle draws when it means "star".
  const starCx = moon.cx + 330;
  const starCy = moon.cy + 120;
  const star = starPath({ cx: starCx, cy: starCy, points: 4, outer: 92, inner: 20, rotation: Math.PI / 8 });
  nodes.push(path(star, { fill: primary }));

  // Two smaller echoes of the star, seeded rather than placed by taste, so the corner does
  // not look arranged by hand.
  for (let i = 0; i < 2; i += 1) {
    const echoX = starCx + (rng.unipolar() - 0.5) * 420;
    const echoY = starCy + (rng.unipolar() - 0.5) * 380;
    const outer = 26 + rng.unipolar() * 34;
    nodes.push(
      path(starPath({ cx: echoX, cy: echoY, points: 4, outer, inner: outer * 0.26, rotation: rng.unipolar() }), {
        fill: secondary,
        'fill-opacity': 0.75,
      }),
    );
  }

  // The cloud bank low in the frame: the doodle's "cloud-like lower shape". Two overlapping
  // clouds, the back one dimmer, which reads as depth without adding detail.
  const cloudWidth = JACKET_SIZE * 0.78;
  nodes.push(
    path(cloudPath({ cx: CENTRE + 60, cy: CENTRE + 470, width: cloudWidth * 0.86, bumps: 3, rise: 0.5 }), {
      fill: dimAccent(secondary, 0.72),
      'fill-opacity': 0.5,
    }),
  );
  nodes.push(
    path(cloudPath({ cx: CENTRE - 40, cy: CENTRE + 560, width: cloudWidth, bumps: 4, rise: 0.44 }), {
      fill: dimAccent(primary, 0.6),
      'fill-opacity': 0.62,
    }),
  );

  // A faint horizon line under the clouds, so the bottom of the square has an edge rather
  // than a soft nothing.
  nodes.push(
    path(polygonPath([[0, CENTRE + 640], [JACKET_SIZE, CENTRE + 640], [JACKET_SIZE, JACKET_SIZE], [0, JACKET_SIZE]]), {
      fill: BASE.void,
      'fill-opacity': 0.55,
    }),
  );

  return { nodes, bloom: path(star, { fill: primary }), mass: nodes.length };
}

// A supersaw bloom: arcs radiating from a low centre, each ring offset by a seeded angle so
// the petals overlap unevenly. Arcs rather than full circles, because a full ring reads as a
// target and a set of arcs reads as a flower opening.
function petalBloomMotif(rng, palette) {
  const [primary, secondary] = palette.jacketAccent;
  const nodes = [];
  const originY = CENTRE + 300;

  const rings = 7;
  for (let ring = 0; ring < rings; ring += 1) {
    const r = 240 + ring * 165;
    const arcs = 5 + Math.floor(rng.unipolar() * 3);
    const rotation = rng.unipolar() * Math.PI * 2;
    const colour = ring % 2 === 0 ? primary : secondary;
    const opacity = 0.92 - ring * 0.1;
    for (let i = 0; i < arcs; i += 1) {
      const start = rotation + (i / arcs) * Math.PI * 2;
      // A petal is an arc spanning most of its slot, with the gap at a seeded place, so the
      // bloom has irregular openings rather than a regular comb.
      const span = (Math.PI * 2) / arcs * (0.44 + rng.unipolar() * 0.3);
      nodes.push(
        path(arcPath({ cx: CENTRE, cy: originY, r, from: start, to: start + span }), {
          fill: 'none',
          stroke: colour,
          'stroke-width': Math.max(4, 26 - ring * 2.6),
          'stroke-linecap': 'round',
          'stroke-opacity': Math.max(0.14, opacity - 0.25),
        }),
      );
    }
  }

  // The bloom's core: a soft disc where every petal originates, which is what makes the
  // centre read as a source rather than a gap.
  nodes.push(circle(CENTRE, originY, 150, { fill: `url(#core-fill)` }));
  nodes.push(circle(CENTRE, originY, 62, { fill: primary, 'fill-opacity': 0.92 }));

  return {
    nodes,
    bloom: circle(CENTRE, originY, 150, { fill: secondary, 'fill-opacity': 0.55 }),
    mass: nodes.length,
  };
}

// Speed rings: concentric circles at seeded radii, broken into dashes by an arc pattern, with
// chevron ticks marching outward and a few circuit traces on a radial grid. Hard corners and
// implied rotation, for the drum'n'bass song.
function speedRingsMotif(rng, palette) {
  const [primary, secondary] = palette.jacketAccent;
  const nodes = [];
  const cx = CENTRE;
  const cy = CENTRE;

  const rings = 9;
  for (let ring = 1; ring <= rings; ring += 1) {
    const r = 130 + ring * 72 + rng.unipolar() * 18;
    const colour = ring % 2 === 1 ? secondary : primary;
    nodes.push(
      circle(cx, cy, r, {
        fill: 'none',
        stroke: colour,
        'stroke-width': Math.max(3, 16 - ring),
        'stroke-opacity': Math.max(0.16, 0.82 - ring * 0.07),
      }),
    );
  }

  // Chevron ticks on the two diagonals: the "speed" half of the motif. Placed at four clock
  // positions so the rotation reads from any crop.
  for (let i = 0; i < 4; i += 1) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const reach = 560 + rng.unipolar() * 120;
    const x = cx + Math.cos(angle) * reach;
    const y = cy + Math.sin(angle) * reach;
    nodes.push(
      path(chevronChain({ x, y, count: 3, spacing: 66, length: 46, spread: 30, direction: angle }), {
        fill: 'none',
        stroke: primary,
        'stroke-width': 9,
        'stroke-linecap': 'square',
        'stroke-opacity': 0.85,
      }),
    );
  }

  // Radial ticks in the outer band: a dial, which is what "overclock" looks like.
  nodes.push(
    path(tickRing({ cx, cy, r: 690, count: 48, length: 34 }), {
      fill: 'none',
      stroke: secondary,
      'stroke-width': 6,
      'stroke-opacity': 0.5,
    }),
  );

  // Circuit traces: an L-shaped run out to a seeded radius, with a solder pad at the end.
  for (let i = 0; i < 6; i += 1) {
    const angle = rng.unipolar() * Math.PI * 2;
    const radius = 300 + rng.unipolar() * 340;
    const from = [cx + Math.cos(angle) * 210, cy + Math.sin(angle) * 210];
    const mid = [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * 210];
    const to = [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
    nodes.push(
      path(`M${from[0].toFixed(3)} ${from[1].toFixed(3)} L${mid[0].toFixed(3)} ${mid[1].toFixed(3)} L${to[0].toFixed(3)} ${to[1].toFixed(3)}`, {
        fill: 'none',
        stroke: secondary,
        'stroke-width': 5,
        'stroke-opacity': 0.62,
      }),
    );
    nodes.push(circle(to[0], to[1], 11, { fill: primary, 'fill-opacity': 0.9 }));
  }

  return {
    nodes,
    bloom: circle(cx, cy, 300, { fill: primary, 'fill-opacity': 0.34 }),
    mass: nodes.length,
  };
}

// An 8-bit heart, built from horizontal block runs on a coarse grid. The silhouette is a
// heart because the song is called Pixel Heart; the blocks because chiptune.
function blockHeartMotif(rng, palette) {
  const [primary, secondary] = palette.jacketAccent;
  const cell = 46;
  const gridOriginX = CENTRE - cell * 8;
  const gridOriginY = CENTRE - cell * 7;

  // A heart as rows of runs, in grid units: the classic 16-wide block heart. Written out
  // rather than sampled from a curve, because a resampled curve would not be blocky, and
  // blockiness is the whole point.
  const rows = [
    [3, 4], [10, 4],
    [1, 6], [9, 6],
    [0, 16],
    [0, 16],
    [1, 14],
    [2, 12],
    [3, 10],
    [4, 8],
    [5, 6],
    [6, 4],
    [7, 2],
  ];
  const runs = rows.map(([x, w], y) => ({ x, y, w }));

  const nodes = [];
  // The heart body in the primary, offset one cell down-right in the secondary, which gives
  // it a chunky drop shadow rather than an outline.
  nodes.push(
    path(blockRunsPath({ runs: runs.map(run => ({ ...run, x: run.x + 0.18, y: run.y + 0.18 })), cell, x: gridOriginX, y: gridOriginY }), {
      fill: dimAccent(secondary, 0.5),
      'fill-rule': 'evenodd',
    }),
  );
  nodes.push(
    path(blockRunsPath({ runs, cell, x: gridOriginX, y: gridOriginY }), {
      fill: `url(#heart-fill)`,
      'fill-rule': 'evenodd',
    }),
  );

  // A one-cell highlight on the upper-left lobe: the pixel-art convention for a lit surface,
  // and the element the bloom sits on.
  const highlight = [
    { x: 2, y: 1, w: 2 },
    { x: 1, y: 2, w: 2 },
    { x: 1, y: 3, w: 1 },
  ];
  nodes.push(
    path(blockRunsPath({ runs: highlight, cell, x: gridOriginX, y: gridOriginY }), {
      fill: secondary,
      'fill-opacity': 0.95,
    }),
  );

  // Scattered blocks around the heart, on the same grid so they read as part of the same
  // picture rather than as dust.
  const cells = 5;
  for (let i = 0; i < cells; i += 1) {
    const gx = Math.floor(rng.unipolar() * 22) - 3;
    const gy = Math.floor(rng.unipolar() * 20) - 3;
    // Keep the scatter off the heart itself, so the silhouette stays legible.
    const insideHeart = gy >= 0 && gy < rows.length && gx >= rows[gy][0] && gx < rows[gy][0] + rows[gy][1];
    if (insideHeart) continue;
    nodes.push(
      rect(gridOriginX + gx * cell, gridOriginY + gy * cell, cell, cell, {
        fill: i % 2 === 0 ? primary : secondary,
        'fill-opacity': 0.2 + rng.unipolar() * 0.25,
      }),
    );
  }

  return {
    nodes,
    bloom: path(blockRunsPath({ runs, cell, x: gridOriginX, y: gridOriginY }), { fill: primary, 'fill-opacity': 0.4 }),
    mass: nodes.length,
  };
}

const MOTIFS = Object.freeze({
  'moon-cloud': moonCloudMotif,
  'petal-bloom': petalBloomMotif,
  'speed-rings': speedRingsMotif,
  'block-heart': blockHeartMotif,
});

// ---------------------------------------------------------------------------
// Composition
// ---------------------------------------------------------------------------

export function composeJacket(songId) {
  const palette = songById(songId);
  const motifFn = MOTIFS[palette.motif];
  if (!motifFn) {
    throw new Error(`jackets: ${songId} declares motif ${JSON.stringify(palette.motif)}, which no motif function implements`);
  }

  // The named stream: a pure function of the song id. Reordering or adding jacket steps
  // cannot change this jacket's geometry.
  const rng = createStream(`artgen/jacket/${songId}`);
  const [primary, secondary] = palette.jacketAccent;

  const motif = motifFn(rng, palette);
  if (motif.mass < 4) {
    throw new Error(`jackets: the ${palette.motif} motif for ${songId} drew only ${motif.mass} elements`);
  }

  const glow = glowFilter('bloom', { stdDeviation: 46 });
  const tightGlow = glowFilter('bloom-tight', { stdDeviation: 16 });
  const edgeMask = maskFrom('edge', { width: JACKET_SIZE, height: JACKET_SIZE, r: 0.62 });
  const grain = noiseOverlay({
    id: 'grain',
    cell: 9,
    width: 180,
    height: 180,
    opacity: 0.05,
    color: mixHex(BASE.sheen, primary, 0.5),
  });

  const children = [
    defs([
      // The field: a diagonal ramp through the song's own dark ramp, so the square has a
      // direction before anything is drawn on it.
      linearGradient('field', [
        { offset: 0, color: BASE.void },
        { offset: 0.55, color: palette.bgMid },
        { offset: 1, color: palette.bgEdge },
      ], { x1: 0, y1: 0.08, x2: 0.92, y2: 1 }),
      // The haze: a wide radial wash in the primary, brightest a little above centre.
      radialGradient('haze', [
        { offset: 0, color: primary, opacity: 0.4 },
        { offset: 0.45, color: primary, opacity: 0.14 },
        { offset: 1, color: primary, opacity: 0 },
      ], { cx: 0.5, cy: 0.42, r: 0.66 }),
      // Motif fills. Each motif uses the ids it needs; a gradient that nothing references
      // costs a few bytes and keeps the motif functions free of palette plumbing.
      linearGradient('moon-fill', [
        { offset: 0, color: primary },
        { offset: 0.6, color: mixHex(primary, secondary, 0.45) },
        { offset: 1, color: secondary },
      ], { x1: 0, y1: 0, x2: 1, y2: 0.7 }),
      radialGradient('core-fill', [
        { offset: 0, color: secondary, opacity: 0.9 },
        { offset: 0.5, color: primary, opacity: 0.45 },
        { offset: 1, color: primary, opacity: 0 },
      ], { cx: 0.5, cy: 0.5, r: 0.5 }),
      linearGradient('heart-fill', [
        { offset: 0, color: primary },
        { offset: 1, color: mixHex(primary, secondary, 0.55) },
      ], { x1: 0, y1: 0, x2: 0.4, y2: 1 }),
      glow,
      tightGlow,
      edgeMask,
      grain.definition,
    ]),

    rect(0, 0, JACKET_SIZE, JACKET_SIZE, { fill: BASE.void }),
    rect(0, 0, JACKET_SIZE, JACKET_SIZE, { fill: 'url(#field)' }),
    rect(0, 0, JACKET_SIZE, JACKET_SIZE, { fill: 'url(#haze)' }),

    // The bloom sits under the motif so the geometry stays crisp over its own glow. Two
    // radii: a wide one for the atmosphere, a tight one for the edge highlight.
    group({ filter: 'url(#bloom)', opacity: 0.85 }, [motif.bloom]),
    group({ filter: 'url(#bloom-tight)', opacity: 0.7 }, [motif.bloom]),

    group({ mask: 'url(#edge)' }, motif.nodes),

    // Grain last, over everything, at a low opacity. On a jacket this is texture; it is
    // never used on a background above the measured quietness gate.
    rect(0, 0, JACKET_SIZE, JACKET_SIZE, {
      fill: grain.fill,
      opacity: grain.opacity,
    }),

    // A thin inner border in the secondary, which frames the square the way the wireframe's
    // "square with thin outline" frames its placeholder.
    rect(26, 26, JACKET_SIZE - 52, JACKET_SIZE - 52, {
      fill: 'none',
      stroke: secondary,
      'stroke-width': 3,
      'stroke-opacity': 0.34,
    }),
  ];

  return assertTextFree(serialise(svgDoc({ width: JACKET_SIZE, height: JACKET_SIZE }, children)), `jacket/${songId}`);
}

// ---------------------------------------------------------------------------
// Expectations
//
// Measured on the seven-step probe before these were written: a jacket of this shape
// measured mean 0.19, sd 0.152 and ~4.8k colours. The gates sit well outside that so a
// legitimate restyle does not fail the build, while an empty or single-colour render does.
// ---------------------------------------------------------------------------

const JACKET_EXPECTATIONS = Object.freeze({
  width: JACKET_SIZE,
  height: JACKET_SIZE,
  // A jacket must have visible colour and a visible bright element; it must also not be a
  // near-white square, which would be a broken palette rather than art.
  minMean: 0.05,
  maxMean: 0.55,
  minSd: 0.05,
  minColours: 512,
  // Jackets are exempt from the background quietness gate by design. The floor only asserts
  // that *something* has detail — the faintest possible motif would be near a flat ramp.
  minHf: 0.002,
});

export function jacketSteps() {
  return SONG_ORDER.map(songId => {
    const palette = SONGS[songId];
    return createArtStep({
      id: `art/jacket/${songId}`,
      kind: 'jacket',
      songId,
      outputPath: `img/jackets/${songId}.png`,
      width: JACKET_SIZE,
      height: JACKET_SIZE,
      maxBytes: JACKET_MAX_BYTES,
      compose: () => composeJacket(songId),
      expectations: JACKET_EXPECTATIONS,
      extraMeta: {
        song: songId,
        title: palette.title,
        genre: palette.genre,
        motif: palette.motif,
        accentPrimary: palette.jacketAccent[0],
        accentSecondary: palette.jacketAccent[1],
        // Recorded so the milestone-7 pipeline doc can say which librsvg drew the whole set,
        // and so a difference between machines is attributable rather than mysterious.
        renderer: 'rsvg-convert',
        // The wireframe's own doodle is on one jacket on purpose; naming it in the record
        // means a later reader does not have to rediscover the convention.
        wireframeDoodle: songId === DOODLE_SONG,
      },
    });
  });
}

export { JACKET_EXPECTATIONS, MOTIFS };
