// Four gameplay backgrounds, 2400×1000, one per song.
//
// # Why these are almost boring, on purpose
//
// §3.2's `A_BACKGROUND` annotation on the gameplay wireframe reads "Background can play the
// song's mv (if applicable) or a less distracting bg image (can be toggled)", and the
// milestone body repeats it: dark, low contrast, a wide gradient plus a faint motif, no
// high-frequency detail that would compete with the notes.
//
// The gameplay screen draws a note lane over the middle of this image, and a player reading
// four lanes at 174 BPM cannot afford a busy field behind them. So a background is:
//
//   1. one wide multi-stop gradient through the song's dark ramp — the whole frame, no
//      visible bands if the stops are far enough apart in value;
//   2. one very low-amplitude radial wash in the song's hue, for a sense of place;
//   3. a faint motif at ≤8% opacity, large and slow, drawn from the same vocabulary as the
//      jacket but never at jacket contrast;
//   4. a vignette mask that darkens the corners, which also keeps a phone's rounded corners
//      from cropping a bright patch;
//   5. nothing else. No stars, no grain in the playfield.
//
// # The size and the crop
//
// 2400×1000 is the plan's size: the 1600×1000 stage (§ the wireframe canvas) plus 400 px of
// bleed on each side, so a parallax or a wider device never shows an edge. The playfield is
// 46%×68% of the *stage* (`playfield.bounds_pct` 27/14/46/68 in `01_gameplay_screen.json`),
// which in this bleed canvas is a 736×680 rectangle at x = 400 + 0.27×1600 = 832, y = 140.
// That rectangle is measured separately from the whole image, because it is the part behind
// the notes and the only part that has to pass the quietness gate.
//
// # The brightness slider
//
// §"Background Brightness ±10" multiplies the drawn background. Both ends are rendered and
// measured through `render.mjs`'s `measureBrightness`, so "survives the slider" is a pair of
// numbers in the manifest rather than a hope: at the dim end it must not become a black
// screen, at the bright end it must stay well under the note lane's contrast.

import { createStream } from '../lib/rng.mjs';
import {
  arcPath,
  assertTextFree,
  blockRunsPath,
  circle,
  cloudPath,
  crescentPath,
  defs,
  glowFilter,
  group,
  linearGradient,
  maskFrom,
  mixHex,
  path,
  radialGradient,
  rect,
  serialise,
  starPath,
  svgDoc,
  tickRing,
  withAlpha,
} from '../lib/svg.mjs';
import { BASE, SONGS, SONG_ORDER, dimAccent, songById, songRamp } from './palettes.mjs';
import { createArtStep, MAX_BACKGROUND_HF } from './render.mjs';

export const BACKGROUND_WIDTH = 2400;
export const BACKGROUND_HEIGHT = 1000;

// The stage is 1600×1000 and centred, so the bleed is 400 px per side.
const BLEED = (BACKGROUND_WIDTH - 1600) / 2;

// §3.2 `playfield.bounds_pct`: x 27, y 14, w 46, h 68 of a 1600×1000 stage, then offset by
// the bleed. Derived from those percentages rather than hard-coded, so a note in the
// wireframe and a number in this file cannot drift apart silently.
export const PLAYFIELD = Object.freeze({
  x: Math.round(BLEED + 0.27 * 1600),
  y: Math.round(0.14 * 1000),
  width: Math.round(0.46 * 1600),
  height: Math.round(0.68 * 1000),
});

const PLAYFIELD_CROP = `${PLAYFIELD.width}x${PLAYFIELD.height}+${PLAYFIELD.x}+${PLAYFIELD.y}`;

// The plan's budget for a 2400×1000 PNG was ~496 KB; the cap is the pathological-render
// guard, not a compression target (a quiet gradient compresses very well, measured ~170 KB).
const BACKGROUND_MAX_BYTES = 760 * 1024;

// The two ends of the slider. §"Background Brightness ±10" is a ten-step range either way;
// the app's mapping from step to factor is phase 3's, so these are the plan's stated ends
// (×0.6 dim, ×2.0 bright) rather than a guess at the exact curve.
const BRIGHTNESS_EXPECTATIONS = Object.freeze({
  // At ×0.6 the field must still read as a background: measured mean stays above 0.05 for
  // every shipped background. A flat black would be 0.0.
  minMean: 0.03,
  // At ×2.0 the field must stay behind the notes: the plan's gates are mean ≤ 0.25 and
  // brightest channel ≤ 0.55.
  maxMean: 0.25,
  maxMax: 0.55,
});

// ---------------------------------------------------------------------------
// Motifs
//
// Same vocabulary as the jackets, at a fraction of the contrast. Every motif takes the
// canvas size and draws large, slow shapes: a background's detail budget is spent on scale,
// not on count, because scale costs nothing in high-frequency energy.
// ---------------------------------------------------------------------------

// The doodle's crescent and cloud, at background scale and very low opacity, echoing the
// jacket that carries the same motif.
function moonCloudBg(rng, palette, width, height) {
  const [primary, secondary] = palette.jacketAccent;
  const nodes = [];

  // The moon, low and right of centre — off the playfield's middle, so the glow sits behind
  // the lane's edge rather than under its centre.
  const moonX = width * 0.66;
  const moonY = height * 0.52;
  const moonR = height * 0.44;
  nodes.push(
    path(crescentPath({ cx: moonX, cy: moonY, r: moonR, depth: 0.6, rotation: 0.4, innerScale: 0.9 }), {
      'fill-rule': 'evenodd',
      fill: primary,
      'fill-opacity': 0.06,
    }),
  );

  const star = { cx: moonX - moonR * 0.72, cy: moonY - moonR * 0.5 };
  nodes.push(
    path(starPath({ cx: star.cx, cy: star.cy, points: 4, outer: height * 0.1, inner: height * 0.022, rotation: 0 }), {
      fill: secondary,
      'fill-opacity': 0.09,
    }),
  );

  // A long cloud bank along the bottom third, wide enough to read as a horizon.
  nodes.push(
    path(cloudPath({ cx: width * 0.44, cy: height * 0.86, width: width * 0.62, bumps: 4, rise: 0.3 }), {
      fill: dimAccent(secondary, 0.35),
      'fill-opacity': 0.075,
    }),
  );
  nodes.push(
    path(cloudPath({ cx: width * 0.72, cy: height * 0.94, width: width * 0.52, bumps: 3, rise: 0.26 }), {
      fill: dimAccent(primary, 0.3),
      'fill-opacity': 0.06,
    }),
  );

  return nodes;
}

// The supersaw bloom as a set of enormous, very faint arcs.
function petalBloomBg(rng, palette, width, height) {
  const [primary, secondary] = palette.jacketAccent;
  const nodes = [];
  const originX = width * 0.5;
  const originY = height * 1.06;

  for (let ring = 0; ring < 5; ring += 1) {
    const radius = height * (0.3 + ring * 0.28);
    const arcs = 4 + ring;
    const rotation = rng.unipolar() * Math.PI;
    const colour = ring % 2 === 0 ? primary : secondary;
    for (let i = 0; i < arcs; i += 1) {
      const start = rotation + (i / arcs) * Math.PI * 2;
      const span = (Math.PI * 2) / arcs * (0.4 + rng.unipolar() * 0.25);
      nodes.push(
        path(arcPath({ cx: originX, cy: originY, r: radius, from: start, to: start + span }), {
          fill: 'none',
          stroke: colour,
          'stroke-width': 26 - ring * 4,
          'stroke-linecap': 'round',
          'stroke-opacity': 0.055 - ring * 0.006,
        }),
      );
    }
  }
  return nodes;
}

// The speed rings as a few wide, faint concentric circles with a sparse tick band — the
// dial reads as motion without putting detail in front of the lane.
function speedRingsBg(rng, palette, width, height) {
  const [primary, secondary] = palette.jacketAccent;
  const nodes = [];
  const cx = width * 0.76;
  const cy = height * 0.46;

  for (let ring = 1; ring <= 5; ring += 1) {
    nodes.push(
      circle(cx, cy, height * (0.18 + ring * 0.16), {
        fill: 'none',
        stroke: ring % 2 === 0 ? secondary : primary,
        'stroke-width': 22 - ring * 2.5,
        'stroke-opacity': 0.055,
      }),
    );
  }
  nodes.push(
    path(tickRing({ cx, cy, r: height * 0.92, count: 36, length: 48 }), {
      fill: 'none',
      stroke: secondary,
      'stroke-width': 10,
      'stroke-opacity': 0.045,
    }),
  );
  return nodes;
}

// The block heart, scaled up onto a coarse grid and flattened to one faint tone.
function blockHeartBg(rng, palette, width, height) {
  const [primary, secondary] = palette.jacketAccent;
  const cell = 62;
  const rows = [
    [3, 4], [10, 4], [1, 6], [9, 6], [0, 16], [0, 16],
    [1, 14], [2, 12], [3, 10], [4, 8], [5, 6], [6, 4], [7, 2],
  ];
  const runs = rows.map(([x, w], y) => ({ x, y, w }));
  const originX = width * 0.78 - (cell * 16) / 2;
  const originY = height * 0.5 - (cell * rows.length) / 2;

  return [
    path(blockRunsPath({ runs, cell, x: originX, y: originY }), {
      fill: primary,
      'fill-opacity': 0.055,
      'fill-rule': 'evenodd',
    }),
    path(blockRunsPath({ runs: runs.map(run => ({ ...run, x: run.x + 1, y: run.y + 1 })), cell, x: originX, y: originY }), {
      fill: secondary,
      'fill-opacity': 0.04,
    }),
  ];
}

const MOTIFS = Object.freeze({
  'moon-cloud': moonCloudBg,
  'petal-bloom': petalBloomBg,
  'speed-rings': speedRingsBg,
  'block-heart': blockHeartBg,
});

// ---------------------------------------------------------------------------
// Composition
// ---------------------------------------------------------------------------

export function composeBackground(songId) {
  const palette = songById(songId);
  const motifFn = MOTIFS[palette.motif];
  if (!motifFn) {
    throw new Error(`backgrounds: ${songId} declares motif ${JSON.stringify(palette.motif)}, which no motif function implements`);
  }

  const rng = createStream(`artgen/background/${songId}`);
  const ramp = songRamp(songId);

  // A five-stop ramp through the three base steps, with the song's own two tones inserted.
  // Five stops rather than three because the canvas is 2400 px wide: at 8 bits a two-stop
  // ramp over that distance bands visibly, and the measured fix that does not add
  // high-frequency energy is more stops, not a dither.
  const stops = [
    { offset: 0, color: ramp[0] },
    { offset: 0.26, color: mixHex(ramp[0], ramp[1], 0.82) },
    { offset: 0.52, color: ramp[1] },
    { offset: 0.78, color: mixHex(ramp[1], ramp[2], 0.86) },
    { offset: 1, color: ramp[2] },
  ];

  const vignette = maskFrom('vignette', {
    width: BACKGROUND_WIDTH,
    height: BACKGROUND_HEIGHT,
    cx: 0.5,
    cy: 0.5,
    // Wide, so the falloff happens in the outer fifth of the frame and the playfield is
    // untouched by it.
    r: 0.78,
  });

  const motif = motifFn(rng, palette, BACKGROUND_WIDTH, BACKGROUND_HEIGHT);
  if (motif.length < 2) {
    throw new Error(`backgrounds: the ${palette.motif} motif for ${songId} drew only ${motif.length} elements`);
  }

  const wash = glowFilter('wash', { stdDeviation: 120, merge: false, region: 1 });

  const children = [
    defs([
      linearGradient('field', stops, { x1: 0, y1: 0.1, x2: 1, y2: 0.9 }),
      // The wash: the song's secondary hue, very wide, centred on the playfield so the lane
      // sits on the light rather than beside it.
      radialGradient('wash', [
        { offset: 0, color: palette.wash, opacity: 0.14 },
        { offset: 0.55, color: palette.wash, opacity: 0.05 },
        { offset: 1, color: palette.wash, opacity: 0 },
      ], { cx: 0.5, cy: 0.5, r: 0.62 }),
      // A second, tighter pool in the primary, at the playfield's centre. This is the only
      // thing in the image that has a direction, and it is what makes the lane's vanishing
      // point feel lit.
      radialGradient('pool', [
        { offset: 0, color: palette.glow, opacity: 0.13 },
        { offset: 0.6, color: palette.glow, opacity: 0.035 },
        { offset: 1, color: palette.glow, opacity: 0 },
      ], { cx: 0.5, cy: 0.46, r: 0.34 }),
      vignette,
      wash,
    ]),

    rect(0, 0, BACKGROUND_WIDTH, BACKGROUND_HEIGHT, { fill: BASE.void }),
    rect(0, 0, BACKGROUND_WIDTH, BACKGROUND_HEIGHT, { fill: 'url(#field)' }),
    rect(0, 0, BACKGROUND_WIDTH, BACKGROUND_HEIGHT, { fill: 'url(#wash)' }),

    // The motif, drawn at its own low opacities and then blurred once as a group — a blur on
    // a group is cheaper than on each shape and, more importantly, removes the hard edges
    // that a stroke would otherwise contribute to the high-frequency measurement.
    group({ filter: 'url(#wash)', opacity: 0.9 }, motif),

    rect(0, 0, BACKGROUND_WIDTH, BACKGROUND_HEIGHT, { fill: 'url(#pool)' }),

    // The vignette darkens the corners without touching the centre. Applied to a flat dark
    // rect so it multiplies the field down at the edges rather than fading the image to
    // transparent.
    group({ mask: 'url(#vignette)' }, [
      rect(0, 0, BACKGROUND_WIDTH, BACKGROUND_HEIGHT, { fill: withAlpha(BASE.void, 0.55) }),
    ]),
  ];

  return assertTextFree(
    serialise(svgDoc({ width: BACKGROUND_WIDTH, height: BACKGROUND_HEIGHT }, children)),
    `background/${songId}`,
  );
}

// ---------------------------------------------------------------------------
// Expectations
//
// Measured on the probe: a background of this shape read mean 0.107, sd 0.027, 1496 colours
// and a Laplacian sd of 0.0035 for the whole frame. The gates are set from those numbers:
// the quietness ceiling is ~3.4× the measured value (room for gradient banding) and still an
// order of magnitude below the 0.118 dense-detail control, and the sd floor is above a flat
// fill's 0.000.
// ---------------------------------------------------------------------------

const BACKGROUND_EXPECTATIONS = Object.freeze({
  width: BACKGROUND_WIDTH,
  height: BACKGROUND_HEIGHT,
  // Dark and low contrast: this is the whole design brief, so it is a gate and not a note.
  minMean: 0.04,
  maxMean: 0.2,
  minSd: 0.012,
  maxSd: 0.12,
  minColours: 256,
  maxHf: MAX_BACKGROUND_HF,
});

// The playfield is quieter than the frame: it has the wash's centre and the motif's largest
// shape, but no vignette edge and no bleed.
const PLAYFIELD_EXPECTATIONS = Object.freeze({
  minMean: 0.04,
  maxMean: 0.2,
  maxHf: MAX_BACKGROUND_HF,
});

export function backgroundSteps() {
  return SONG_ORDER.map(songId => {
    const palette = SONGS[songId];
    return createArtStep({
      id: `art/bg/${songId}`,
      kind: 'background',
      songId,
      outputPath: `img/bg/${songId}.png`,
      width: BACKGROUND_WIDTH,
      height: BACKGROUND_HEIGHT,
      maxBytes: BACKGROUND_MAX_BYTES,
      compose: () => composeBackground(songId),
      expectations: BACKGROUND_EXPECTATIONS,
      region: { crop: PLAYFIELD_CROP, expectations: PLAYFIELD_EXPECTATIONS },
      measureBrightnessRange: true,
      brightnessExpectations: BRIGHTNESS_EXPECTATIONS,
      extraMeta: {
        song: songId,
        title: palette.title,
        genre: palette.genre,
        motif: palette.motif,
        stageWidth: 1600,
        stageHeight: 1000,
        bleedPx: BLEED,
        playfieldX: PLAYFIELD.x,
        playfieldY: PLAYFIELD.y,
        playfieldWidth: PLAYFIELD.width,
        playfieldHeight: PLAYFIELD.height,
        hfGate: MAX_BACKGROUND_HF,
        renderer: 'rsvg-convert',
      },
    });
  });
}

export { BACKGROUND_EXPECTATIONS, PLAYFIELD_EXPECTATIONS, PLAYFIELD_CROP, BRIGHTNESS_EXPECTATIONS };
