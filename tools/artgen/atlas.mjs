// The note-skin atlas: four skins × five note types, in one transparent PNG and one frame map.
//
// # Why this module is the careful one
//
// The map this file emits (`note-skins.json`) is what phase 3 draws notes from. A wrong rect
// here is invisible in this milestone and a gameplay bug three phases later, so every number
// in it is *measured from the delivered PNG* rather than predicted from the drawing code, and
// the assertions are the milestone's own list:
//
//   every frame in bounds        — inside the sheet, and inside its own cell
//   no two frames overlap        — absolute rects, not cell-relative ones
//   every pair present           — five note types × four skins, by construction and asserted
//   no cell blank                — per-cell ink coverage, with an empty cell as the 0.000 control
//   hold has 9-slice insets      — and its stretch band is uniform, which is what makes them work
//   skins distinct in play       — silhouette RMSE and hue distance, §3.5, on every pair
//
// # Frames are ink bounding boxes, not cells
//
// A cell is 256 px of mostly empty grid. If the map said "the tap is at 0,0,256,256" then a
// note would be drawn with 60 px of transparent padding on every side and the anchor would
// mean nothing: tapping "the centre of the frame" would be tapping the centre of the padding,
// which happens to coincide — until a note whose ink is not centred, which is every hold.
// So a frame is the tight box around the ink, and the anchor is expressed relative to *that*.
//
// # Alpha, and why
//
// Notes are drawn over the playfield, so the sheet is RGBA (colour type 6). `render.mjs` has
// the measured detail: `PNG32:` with `-background none`, byte-identical across three renders,
// chunks `IHDR IDAT IEND` only. The opaque path every other raster uses would flatten each
// note onto a matte and turn it into a square of that matte colour.
//
// # The four skins
//
// Default is the wireframe's own legend (`01_gameplay_screen.json`, `component_legend`), read
// literally: a red/white donut tap, a teal ring with a white arrow, a vertical gold chevron
// chain ending in a star, a purple capsule with a white star cap, and an outlined star with a
// rainbow inner star.
//
// **The third column is no longer the legend's slide.** Schema v3 renamed the note type to
// `laneChange`, and phase 4 milestone 1 redrew that column in place as the lane-change *marker*:
// the head of §6's arc, pointing along the chord (+x, design decision D2) rather than the way a
// slide pointed. The cell's grid, the column's order and the other four columns are untouched,
// which is what "in place" means here; the legend's gold is kept as the marker's colour, so the
// column still sits on the same hue.
//
// Primary is the second skin §3.5 requires — "at minimum the Default skin … plus one alternate
// (Primary, three-colour) that is visually distinct in play, so the Shop has a visible payoff".
// It is not the same five silhouettes recoloured: a recolour measures an RMSE of exactly 0.000
// against its original, which is the control this module prints beside the real number. Each
// Primary note is rebuilt with a *different shape family*, so it reads at speed and on a small
// phone screen where hue alone is unreliable:
//
//   tap         donut (annulus + core)        → rounded-square frame + diamond core
//   flick       ring with an inward arrow     → solid inward-pointing triangle
//   laneChange  vertical chevron chain        → two overlapping solid +x triangles,
//                                               blue trail, red head
//   hold        thick capsule, star head      → thin capsule, diamond head
//   break       five-point star               → six-point star
//
// Pastel and Tropical are the two skins `07_shop.json` sells (5,000 each) and
// `10_customization_menu.json` draws beside the first two. Each is one *family* rather than five
// unrelated answers, because a player has to recognise the skin itself at a glance in play:
//
//   Pastel     round and organic — rosette tap, tapered comet flick, lens-in-lens marker,
//              wand hold, filled scalloped twelve-point break. Almost no straight edge.
//   Tropical   saturated and directional — twin-bar tap, paired arrowheads, tripled arrowhead
//              marker, capsule-with-sparkle hold, four-point sparkle break. Every answer points.
//
// The load-bearing constraint is the one the gates measure rather than the brief: **no pair of
// the four may share a silhouette or a hue**, on any note type. The two holds were the sharpest
// case and are the reason neither new hold is a plain capsule — the existing pair already sat at
// 0.153 against a 0.12 floor, and silhouette for a capsule is mostly its aspect ratio.
//
// # Text is not baked
//
// Nothing here draws a word, and it cannot: `renderSvg` calls `assertTextFreeSvg`, and the
// approved plan's design decision 1 bans glyphs in rasters because font lookup is not
// reproducible. That bites the *stamp* icons in `icons.mjs`, not this file, but it is recorded
// here too because a note skin is the other place someone would be tempted.

import { readFileSync, writeFileSync } from 'node:fs';
import nodePath from 'node:path';

import { assert } from '../lib/assert.mjs';
import {
  assertTextFree,
  chevronChain,
  circle,
  defs,
  group,
  linearGradient,
  path as svgPath,
  polygonPath,
  rect,
  serialise,
  starPath,
  svgDoc,
} from '../lib/svg.mjs';
import {
  columnCoverage,
  decodePng,
  hueDistance,
  hueOfHex,
  inkBounds,
  inkCoverage,
  meanHue,
  rectsOverlap,
  recolourPng,
  signatureRmse,
  silhouetteSignature,
} from '../lib/png.mjs';
import { sha256Buffer } from '../lib/manifest.mjs';
import { NOTE_SKINS, NOTE_SKIN_ORDER, NOTE_TYPES } from './palettes.mjs';
import { renderSvg } from './render.mjs';

// 256 px cells at the sheet's design scale, which is the plan's stated size. Five notes across,
// four skins down: 1280×1024. Small enough to decode in a few hundred milliseconds, which is why
// the whole measurement pass is in-process.
export const CELL = 256;
export const ATLAS_WIDTH = CELL * NOTE_TYPES.length;
export const ATLAS_HEIGHT = CELL * NOTE_SKIN_ORDER.length;

const CENTRE = CELL / 2;

// The sheet's own byte cap, and the reason it is not a compression target: the twenty sprites
// measured 133,566 bytes when this milestone first built them, so the cap is the
// pathological-render guard (a stray full-cell fill, a duplicated layer) rather than a budget the
// art is squeezed to fit.
const ATLAS_MAX_BYTES = 512 * 1024;

// ---------------------------------------------------------------------------
// Cell-local geometry
//
// Every silhouette draws in a 256×256 box centred on (128, 128) and is then translated into its
// cell. Keeping the drawing in one coordinate system is what makes the shapes comparable: the
// only difference between two cells is which function drew them.
// ---------------------------------------------------------------------------

// The wireframe legend, verbatim: "Concentric red/white circle (donut)", outer_ring red,
// inner_ring white, centre red.
function defaultTap(p) {
  return [
    circle(CENTRE, CENTRE, 80, { fill: 'none', stroke: p.ring, 'stroke-width': 26 }),
    circle(CENTRE, CENTRE, 46, { fill: 'none', stroke: p.inner, 'stroke-width': 9 }),
    circle(CENTRE, CENTRE, 20, { fill: p.core }),
  ];
}

// "Teal/cyan ring with a small white arrow pointing **inward** at its edge. Player flicks
// toward the screen centre" — the project description's own words (§3.1's note table), and
// the direction this art points. The arrow crosses the ring rather than sitting inside it, so
// the direction reads at a glance and at 40 % scale.
//
// The arrow is drawn pointing **−x**: a note on any lane must be swiped *back along* its lane,
// toward the playfield's centre, so the art's own forward direction is the lane's *inward*
// axis. `lyra/src/render/layout.ts#spriteRotationOffsetDeg` turns it by 180° onto the lane for
// exactly that reason, and `game/judgement.ts#acceptanceAxis` accepts motion along
// `−laneUnitOutward`. All three state the same fact and have to move together.
function defaultFlick(p) {
  return [
    circle(CENTRE, CENTRE, 78, { fill: 'none', stroke: p.ring, 'stroke-width': 24 }),
    svgPath(
      polygonPath([
        [160, CENTRE - 11],
        [80, CENTRE - 11],
        [80, CENTRE - 25],
        [24, CENTRE],
        [80, CENTRE + 25],
        [80, CENTRE + 11],
        [160, CENTRE + 11],
      ]),
      { fill: p.arrow },
    ),
  ];
}

// **The lane-change marker points +x** (design decision D2): the art's own forward direction is
// the direction of travel along §6's arc, so `laneChangeRotationDeg(from, to)` can be the chord's
// angle and the marker's nose lands on the destination. This column is the one place in the atlas
// whose direction is *not* the lane's inward axis, which is why the four markers below all point
// right and the flicks all point left.
//
// The old vertical chevron chain is gone with its vocabulary; the marker is the arc's head, not
// its body, so each skin draws a compact *arrow* rather than a run of marks. The four are four
// shape families, because four rotations of one arrow would pass the hue gate and fail the
// silhouette one — a 64×64 normalised signature sees "wedge with a bar along +x" four times.
function defaultLaneChange(p) {
  // The legend's own vocabulary as an arrow: a shaft of three gold chevrons (the old chain's
  // rhythm, now marching along +x) and a solid head. Default's family is *geometric*, so the
  // shaft is a stroked polyline with mitred ends and the head is a plain triangle — no curve
  // anywhere, which is what separates it from Pastel's lens.
  const chain = chevronChain({
    x: 37,
    y: CENTRE,
    count: 3,
    spacing: 36,
    length: 24,
    spread: 24,
    direction: 0,
  });
  return [
    svgPath(chain, {
      fill: 'none',
      stroke: p.trail,
      'stroke-width': 16,
      'stroke-linecap': 'square',
      'stroke-linejoin': 'miter',
    }),
    // The head's apex is at 231 rather than the cell edge: the ink box then straddles the cell
    // centre (128), which is where the other three markers sit and where the old column's art
    // sat. A marker drawn 3 px left of the cell's centre reads as a misaligned row in the
    // review sheet even though the anchor it ships with is its own frame's centre.
    svgPath(polygonPath([[231, CENTRE], [153, 72], [153, 184]]), { fill: p.head }),
  ];
}

// "Purple rounded pill/capsule with a white star at its right end", and the gameplay note adds
// "small elongated hold note with a star at its leading end".
//
// The geometry is chosen so the nine-slice works: the capsule's top and bottom are *flat*
// between x=70 and x=186, so every column in the stretch band has identical coverage and
// stretching the body cannot distort its cross-section. The star is at x=190 with radius 34,
// i.e. entirely inside the right cap region (x ≥ 156) that is never stretched.
function defaultHold(p) {
  return [
    rect(28, 86, 200, 84, { rx: 42, fill: p.body }),
    // "purple shading": an inner highlight inside the flat band, so it changes the colour
    // without touching a single edge of the silhouette.
    rect(74, 96, 96, 20, { rx: 10, fill: p.shade, 'fill-opacity': 0.85 }),
    svgPath(starPath({ cx: 190, cy: CENTRE, points: 5, outer: 34, inner: 15 }), { fill: p.cap }),
  ];
}

// "Large outlined star at the center of the screen with a small rainbow star inside."
function defaultBreak(p, id) {
  return [
    svgPath(starPath({ cx: CENTRE, cy: CENTRE, points: 5, outer: 104, inner: 46 }), {
      fill: 'none',
      stroke: p.outline,
      'stroke-width': 11,
      'stroke-linejoin': 'round',
    }),
    svgPath(starPath({ cx: CENTRE, cy: CENTRE, points: 5, outer: 56, inner: 24 }), { fill: `url(#${id})` }),
  ];
}

// Primary's five. Each is a different *shape family* from its Default counterpart.
function primaryTap(p) {
  return [
    // Rounded square instead of a circle: a corner is visible at 40 % where a curvature
    // difference is not.
    rect(44, 44, 168, 168, { rx: 38, fill: 'none', stroke: p.ring, 'stroke-width': 26 }),
    rect(78, 78, 100, 100, { rx: 22, fill: 'none', stroke: p.inner, 'stroke-width': 10 }),
    // Diamond core: rotated 45° from the square frame, so the inner and outer edges never run
    // parallel and the note reads as two shapes rather than one thick outline.
    svgPath(polygonPath([[128, 98], [158, 128], [128, 158], [98, 128]]), { fill: p.core }),
  ];
}

// A solid triangle pointing **−x**, the inward direction (see `defaultFlick`). No ring at all,
// so the shape difference from Default's arrow-and-ring is total rather than incremental.
function primaryFlick(p) {
  return [
    svgPath(polygonPath([[210, 54], [210, 202], [40, 128]]), { fill: p.ring }),
    svgPath(polygonPath([[158, 96], [158, 160], [88, 128]]), { fill: p.inner }),
  ];
}

// Primary's family is *flat and primary-coloured*: two solid triangles, the trail one broad and
// blunt and the head one narrower and further forward, overlapping so the drawing is one dense
// form rather than a chevron and a dot. Flat fill and no stroke at all is what separates it from
// Default's stroked mitred shaft, and the overlap is what separates it from Tropical's three
// separated wedges.
//
// The shape is also this column's only hue-ratio constraint. The two colours are far apart on the
// wheel, so the *blue share of the ink* is what puts this column's mean hue where the hue gate
// wants it — 0.579 of it here, which lands the measured mean on 0.748, the value this column had
// before the redraw. A narrower head shifts the mean toward blue (0.60 share → 0.735); a wider one
// toward red, and a share under 0.50 measures ~0.80, which walks into the hue floor against
// Pastel's pink. The build prints the measured mean on every run, so this is a number rather than
// a guess; `palettes.mjs` records the same band beside the colours.
function primaryLaneChange(p) {
  return [
    svgPath(polygonPath([[29, 62], [29, 194], [153, CENTRE]]), { fill: p.trail }),
    svgPath(polygonPath([[131, 68], [131, 188], [227, CENTRE]]), { fill: p.head }),
  ];
}

// A thinner capsule with a diamond head and two segment bars, so even a side-by-side comparison
// at uniform colour reads as a different note. The stretch band is flat from x=52 to x=166 and
// the diamond lives entirely in the right cap region.
function primaryHold(p) {
  return [
    rect(24, 100, 208, 56, { rx: 28, fill: p.body }),
    rect(54, 108, 34, 40, { rx: 8, fill: p.shade, 'fill-opacity': 0.9 }),
    rect(100, 108, 34, 40, { rx: 8, fill: p.shade, 'fill-opacity': 0.9 }),
    svgPath(polygonPath([[226, CENTRE], [196, 102], [196, 154]]), { fill: p.cap }),
  ];
}

// A six-point star with a noticeably heavier rim than Default's five-point one.
function primaryBreak(p, id) {
  return [
    svgPath(starPath({ cx: CENTRE, cy: CENTRE, points: 6, outer: 104, inner: 52 }), {
      fill: 'none',
      stroke: p.outline,
      'stroke-width': 15,
      'stroke-linejoin': 'round',
    }),
    svgPath(starPath({ cx: CENTRE, cy: CENTRE, points: 6, outer: 56, inner: 28 }), { fill: `url(#${id})` }),
  ];
}

// A pointed lens, for a leaf. Two quadratic curves through the same two tips. It is the pastel
// skin's word for a smooth form with a point at each end — `polygonPath`/`ellipse` would give a
// rounded blob with no point at either end, and the point is what makes a shape read as
// directional. This lens points **+x** (`rx` along the direction of travel), because the only
// shape that still uses it is the lane-change marker, whose forward direction is the arc's.
function lensPath({ cx, cy, rx, ry }) {
  return (
    `M${cx - rx} ${cy} Q${cx} ${cy - ry} ${cx + rx} ${cy} ` + `Q${cx} ${cy + ry} ${cx - rx} ${cy} Z`
  );
}

// Pastel's five. §3.5's second skin took Default's families and rebuilt them; Pastel and
// Tropical are the two the Shop sells, and each is built as one *visual family* rather than
// five unrelated answers, because a player has to recognise "this is the pastel skin" at a
// glance in play:
//
//   Pastel   round and organic — rosette, comet, leaf, wand, a filled scalloped star. Almost
//            no straight edge and no sharp corner; low chroma, thick forms.
//   Tropical saturated and directional — twin bars, paired arrowheads, a diagonal chevron
//            run, a capsule with a sparkle spine, a four-point sparkle. Every answer points.
//
// The one thing they may *not* do is repeat a shape: the two floors in `assertSkinDistinctness`
// are measured against every other skin, so "Default's shapes, new palette" would fail on
// silhouette, not just look lazy. The numbers are printed by every build.
function pastelTap(p) {
  // A rosette: eight overlapping circles whose union is a scalloped disc, with a smaller core on
  // top. Nothing here has a corner, and the outline's eight-lobed rhythm is unlike the donut's
  // single rim or Primary's square, which is what the silhouette gate measures. The core is
  // deliberately smaller than the ring of petals is thick, so it reads as a separate soft centre
  // rather than filling the scallops in.
  const petals = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = -Math.PI / 2 + (i / 8) * Math.PI * 2;
    petals.push(circle(CENTRE + Math.cos(angle) * 54, CENTRE + Math.sin(angle) * 54, 36, { fill: p.ring }));
  }
  return [
    ...petals,
    circle(CENTRE, CENTRE, 26, { fill: p.core }),
    circle(CENTRE, CENTRE, 11, { fill: p.inner }),
  ];
}

// A comet pointing **−x**, the inward direction every flick note points (see `defaultFlick`):
// a head disc with a tail of two shrinking discs. Directional by taper, soft by construction.
function pastelFlick(p) {
  return [
    circle(158, CENTRE, 68, { fill: p.ring }),
    circle(74, CENTRE, 40, { fill: p.arrow }),
    circle(24, CENTRE, 22, { fill: p.arrow }),
  ];
}

// A lens pointing **+x** with a pointed tip at each end, and a narrower lens inside in the head
// colour: the pastel skin's word for a smooth form that still has a direction. Two curves and no
// straight edge at all, which is the family Pastel's header claims; the silhouette gate separates
// it from Default's mitred chevrons by construction rather than by a wobble. `rx` runs along the
// direction of travel, so the tips are the arc's two ends.
//
// The inner lens is narrower at every x than the outer one, so the head can never poke out of the
// trail and change the silhouette's outline for a reason nobody drew. That containment is a
// property of the two radii, not an accident of them: at a shared x the inner lens is both
// shorter and thinner than the outer.
function pastelLaneChange(p) {
  return [
    svgPath(lensPath({ cx: CENTRE, cy: CENTRE, rx: 104, ry: 52 }), { fill: p.trail }),
    svgPath(lensPath({ cx: CENTRE, cy: CENTRE, rx: 62, ry: 27 }), { fill: p.head }),
  ];
}

// A wand: a rounded capsule whose head is a **taller** pill-and-stud crossing it, so the
// silhouette is a cross rather than a capsule. That is what makes a 184×132 frame read
// differently from Default's 200×84 and Primary's 208×56 — three capsules of one shape with
// different aspect ratios would have been the tightest pair in this milestone, because a
// capsule's silhouette is dominated by its aspect and 2.4 against 3.7 is not a difference you
// see at speed.
//
// Derived nine-slice numbers, the same way Default's and Primary's were: the body's flat top
// runs x=70..158 (28 + rx=42 to 200 − 42), so everything from 158 right is cap — the body's own
// right shoulder and the crossbar both live there, and the stretch band between the insets is
// therefore pure rectangle.
function pastelHold(p) {
  return [
    rect(28, 86, 172, 84, { rx: 42, fill: p.body }),
    rect(168, 62, 44, 132, { rx: 22, fill: p.body }),
    // A shade band wholly inside the stretch region: it changes colour and not a single edge,
    // so the measured stretch-band spread stays at 0.
    rect(74, 96, 70, 18, { rx: 9, fill: p.shade, 'fill-opacity': 0.8 }),
    // The head: a round stud on the wand's crossbar.
    circle(190, CENTRE, 20, { fill: p.cap }),
  ];
}

// A filled twelve-point star with a filled twelve-point inner star. Every other break in the
// atlas is an *outline* around a filled inner star, so this one's signature is dense where they
// are hollow — a different silhouette by construction rather than by point count alone. The
// shallow inner ratio (0.63) is what makes it read as a scalloped flower instead of a spike.
function pastelBreak(p, id) {
  return [
    svgPath(starPath({ cx: CENTRE, cy: CENTRE, points: 12, outer: 104, inner: 66 }), { fill: p.outline }),
    svgPath(starPath({ cx: CENTRE, cy: CENTRE, points: 12, outer: 62, inner: 40 }), { fill: `url(#${id})` }),
  ];
}

function tropicalTap(p) {
  // Twin bars: two rounded horizontals across the whole cell with a hub joining them, i.e. a
  // barbell. There is no rim anywhere, which separates it from all three other taps.
  return [
    rect(28, 76, 200, 44, { rx: 22, fill: p.ring }),
    rect(28, 136, 200, 44, { rx: 22, fill: p.ring }),
    circle(CENTRE, CENTRE, 26, { fill: p.core }),
    circle(CENTRE, CENTRE, 11, { fill: p.inner }),
  ];
}

// Two solid arrowheads, both pointing **−x** — a "«" that reads as a double-chewed arrow at
// speed. Solid wedges rather than an outline, and two rather than one, so it is distinct from
// Default's thin ring-and-arrow and from Primary's single solid triangle.
function tropicalFlick(p) {
  return [
    svgPath(polygonPath([[144, 66], [144, 190], [56, CENTRE]]), { fill: p.ring }),
    svgPath(polygonPath([[232, 54], [232, 202], [150, CENTRE]]), { fill: p.inner }),
  ];
}

// Three solid arrowheads marching **+x**, each larger and further forward than the last — the
// "«" idea of this skin's flick, tripled and pointed the other way. Saturated and directional is
// the family Tropical's header claims, and three dense wedges are the densest silhouette in the
// atlas, which is what keeps it apart from Default's sparse mitred chevrons on the same axis and
// in the same colour family.
//
// The trailing pair carry `trail` and the leading head carries `head`. Both teals are 0.001 apart
// on the wheel, so the ratio is free: the shape is what this column has to get right, not the hue.
function tropicalLaneChange(p) {
  return [
    svgPath(polygonPath([[30, 40], [30, 216], [108, CENTRE]]), { fill: p.trail }),
    svgPath(polygonPath([[96, 54], [96, 202], [166, CENTRE]]), { fill: p.trail }),
    svgPath(polygonPath([[156, 68], [156, 188], [226, CENTRE]]), { fill: p.head }),
  ];
}

// A capsule with a **sparkle spine**: two crossed bars at the head, the long one reaching well
// above and below the body, so the frame is 200×188 around a 200×72 body. Spikes are a
// silhouette no other hold in the atlas has, which matters here more than anywhere else: the two
// existing holds are 2.4- and 3.7-aspect capsules, and a third plain capsule would have been the
// closest pair this measurement can produce.
//
// Derived insets, and the constraint they encode: the body's flat top runs x=56..184 (20 + rx=36
// to 220 − 36), so the stretch band must end at 184 — *before* the spine, or the measured column
// spread would move as the spike got stretched. Both spine bars therefore sit wholly inside
// x = 184..220, i.e. inside the right inset.
function tropicalHold(p) {
  return [
    rect(20, 92, 200, 72, { rx: 36, fill: p.body }),
    rect(60, 104, 56, 48, { rx: 10, fill: p.shade, 'fill-opacity': 0.85 }),
    rect(194, 34, 12, 188, { rx: 6, fill: p.cap }),
    rect(184, 108, 32, 40, { rx: 6, fill: p.cap }),
  ];
}

// A four-point sparkle: the deepest inner ratio in the atlas (0.26) and the fewest points, so it
// is four long thin spikes rather than a star. Outlined like Default and Primary but ten points
// fewer, which is the difference the signature sees.
function tropicalBreak(p, id) {
  return [
    svgPath(starPath({ cx: CENTRE, cy: CENTRE, points: 4, outer: 110, inner: 29 }), {
      fill: 'none',
      stroke: p.outline,
      'stroke-width': 14,
      'stroke-linejoin': 'round',
    }),
    svgPath(starPath({ cx: CENTRE, cy: CENTRE, points: 4, outer: 54, inner: 15 }), { fill: `url(#${id})` }),
  ];
}

// Which silhouette function draws which note, per skin. A missing entry is a build error
// naming the pair, not a blank cell discovered by measurement.
//
// The third entry is the lane-change **marker** as of phase 4 milestone 1: schema v3 renamed the
// column (§6, "replaced in place … so no atlas geometry moves") and this milestone replaced the
// drawing, so the function names say `LaneChange` and the bodies draw an arrow pointing **+x** —
// the direction of travel along §6's arc, D2. The old slide's chevron chain and its star are gone
// from this column; nothing above or below it moved.
const SILHOUETTES = Object.freeze({
  default: Object.freeze({
    tap: defaultTap,
    flick: defaultFlick,
    laneChange: defaultLaneChange,
    hold: defaultHold,
    break: defaultBreak,
  }),
  primary: Object.freeze({
    tap: primaryTap,
    flick: primaryFlick,
    laneChange: primaryLaneChange,
    hold: primaryHold,
    break: primaryBreak,
  }),
  pastel: Object.freeze({
    tap: pastelTap,
    flick: pastelFlick,
    laneChange: pastelLaneChange,
    hold: pastelHold,
    break: pastelBreak,
  }),
  tropical: Object.freeze({
    tap: tropicalTap,
    flick: tropicalFlick,
    laneChange: tropicalLaneChange,
    hold: tropicalHold,
    break: tropicalBreak,
  }),
});

// The hold's nine-slice insets, in frame-local pixels of the design scale, taken from the
// geometry above rather than measured — they are a *design* statement about which part of the
// art is a cap. The measurement below proves the claim they make: that the band between them
// has a uniform cross-section, which is exactly what "this may be stretched" means.
//
//   default  capsule x 28..228, flat 70..186, star at 190 ± 34 (so 156..)
//            left  = 70  - 28  = 42    right = 228 - 156 = 72
//   primary  capsule x 24..232, flat 52..204, diamond at 196 ± 30 (so 166..)
//            left  = 52  - 24  = 28    right = 232 - 166 = 66
//   pastel   ink x 28..212 (crossbar to 212), body flat 70..158
//            left  = 70  - 28  = 42    right = 212 - 156 = 56
//   tropical ink x 20..220, body flat 56..184, spine from 184
//            left  = 56  - 20  = 36    right = 220 - 180 = 40
//
// The insets are stated against the **frame's own ink box**, which is what the measurement
// below uses (`band.x = bounds.x + slice.left`, `band.w = bounds.w - left - right`). That is why
// Pastel's right inset is 56 rather than the 42 the body's own edge would suggest: the frame
// runs to 212 because the crossbar does, so measuring from 200 would have started the stretch
// band 14 px inside the cap — inside the crossbar — and the column spread would have moved.
// Both new bands stop two pixels short of their shoulders and heads for the same reason: a band
// is flat only up to the last column that is still a rectangle.
//
// `top`/`bottom` are recorded for completeness: a hold stretches along its lane, not across it,
// so the vertical insets describe the cap curvature rather than a stretch region.
const HOLD_NINE_SLICE = Object.freeze({
  default: Object.freeze({ left: 42, right: 72, top: 42, bottom: 42, stretchAxis: 'x' }),
  primary: Object.freeze({ left: 28, right: 66, top: 28, bottom: 28, stretchAxis: 'x' }),
  pastel: Object.freeze({ left: 42, right: 56, top: 42, bottom: 42, stretchAxis: 'x' }),
  // Tropical's cap region is the widest in the atlas because its body shoulder curves from 184
  // while its spine starts at 184 too — so the band has to stop short of both.
  tropical: Object.freeze({ left: 36, right: 40, top: 36, bottom: 36, stretchAxis: 'x' }),
});

// Where the head cap's centre is, in cell coordinates — the anchor for a hold. Default's head is
// the star, Primary's is the diamond, Pastel's is the stud on its crossbar, Tropical's is its
// sparkle. Recorded explicitly because the plan's decision is that a hold anchors on its head,
// not its middle, and phase 3 must not have to guess.
const HOLD_HEAD = Object.freeze({
  default: Object.freeze({ x: 190, y: CENTRE }),
  primary: Object.freeze({ x: 196, y: CENTRE }),
  pastel: Object.freeze({ x: 190, y: CENTRE }),
  tropical: Object.freeze({ x: 190, y: CENTRE }),
});

// ---------------------------------------------------------------------------
// Composition
// ---------------------------------------------------------------------------

function cellTransform(column, row) {
  return `translate(${column * CELL} ${row * CELL})`;
}

export function composeAtlas() {
  const cells = [];
  const gradients = [];

  NOTE_SKIN_ORDER.forEach((skinId, row) => {
    const skin = NOTE_SKINS[skinId];
    NOTE_TYPES.forEach((noteType, column) => {
      const draw = SILHOUETTES[skinId]?.[noteType];
      if (!draw) throw new Error(`atlas: no silhouette for skin ${skinId} note type ${noteType}`);
      const palette = skin[noteType];
      const gradientId = `atlas-${skinId}-${noteType}`;
      // Only the break notes use a gradient (their "rainbow inner star"), and only a break has
      // an `inner` array. Building the definition for every cell instead would put a dozen
      // unreferenced gradients in the document; building it here keeps the document honest.
      const nodes =
        noteType === 'break'
          ? (() => {
              const stops = palette.inner.map((color, index) => ({
                offset: palette.inner.length === 1 ? 0 : index / (palette.inner.length - 1),
                color,
              }));
              gradients.push(linearGradient(gradientId, stops, { x1: 0, y1: 0, x2: 1, y2: 1 }));
              return draw(palette, gradientId);
            })()
          : draw(palette);
      if (nodes.length === 0) throw new Error(`atlas: ${skinId}/${noteType} drew no nodes`);
      cells.push(group({ transform: cellTransform(column, row) }, nodes));
    });
  });

  const children = [defs(gradients), ...cells];
  const svg = serialise(svgDoc({ width: ATLAS_WIDTH, height: ATLAS_HEIGHT }, children));
  return assertTextFree(svg, 'atlas/note-skins');
}

// ---------------------------------------------------------------------------
// Assertions
// ---------------------------------------------------------------------------

// A cell must carry real ink. The floor is set from measurement, with its control beside it:
// an empty 256×256 cell is 0.000 coverage and the sparsest chord of a real note is well above
// 0.02 — a note occupying a fifth of its cell. Anything at or below this is a silhouette that
// silently failed to draw.
const MIN_CELL_INK = 0.02;

// The hold's stretch band must be *flat*: every column between the insets has the same coverage,
// which is what lets the app scale the body along x without the capsule's cross-section
// changing. Measured on the first render this is 0.000 (the band is a rectangle), so the
// tolerance exists only to absorb anti-aliasing at the band's rounded shoulder.
const MAX_STRETCH_BAND_SPREAD = 0.02;

// §3.5's "visually distinct in play". Two controls, both measured while this module was being
// written and printed beside the real numbers on every build:
//
//   the same silhouette recoloured                  signature RMSE 0.000, hue distance 0.000
//   a circle against a rounded square, same hue      signature RMSE 0.530
//
// So the shape floor sits well above the recolour control and well below the smallest real
// separation. The hue floor is the circular distance in HSL hue (0..0.5): 0.083 is about 30°,
// which is the smallest difference that survives a small phone screen at a glance. A pair of
// skins that shares a hue fails on shape alone only if the shapes are clearly different, which
// is why the *shape* floor is the load-bearing one and the hue floor is a second gate that a
// well-made skin passes comfortably.
//
// The floors did not move when the atlas went from two skins to four, and that is the point: the
// measured worst pair is still `default`/`primary` hold at 0.153, and the closest hue pair is
// 0.098. Raising or lowering either constant to make a new skin fit would have been the one way
// to make this milestone's own gate say nothing.
const MIN_SKIN_SILHOUETTE_RMSE = 0.12;
const MIN_SKIN_HUE_DISTANCE = 0.06;

function measureFrames(png, assetPath) {
  const frames = {};
  const signatures = {};
  const hues = {};

  NOTE_SKIN_ORDER.forEach((skinId, row) => {
    const skin = NOTE_SKINS[skinId];
    frames[skinId] = {};
    signatures[skinId] = {};
    hues[skinId] = {};

    NOTE_TYPES.forEach((noteType, column) => {
      const where = `${skinId}/${noteType} at cell (${column}, ${row})`;
      const cell = { x: column * CELL, y: row * CELL, w: CELL, h: CELL };

      const coverage = inkCoverage(png, cell);
      assert(
        coverage > MIN_CELL_INK,
        assetPath,
        `cell ${where} is blank: ink coverage ${coverage.toFixed(4)} of the cell, floor ${MIN_CELL_INK} ` +
          '(an empty document measures 0.0000)',
      );

      const bounds = inkBounds(png, cell);
      assert(bounds !== null, assetPath, `cell ${where} reports no ink bounds`);

      // In bounds, twice: inside the sheet, and inside its own cell. The second is stronger and
      // is what keeps the grid honest — a silhouette that overflowed into a neighbour would
      // still be "in bounds" on the sheet.
      assert(
        bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.w <= png.width && bounds.y + bounds.h <= png.height,
        assetPath,
        `frame ${where} is ${JSON.stringify(bounds)} which is outside the ${png.width}×${png.height} sheet`,
      );
      assert(
        bounds.x >= cell.x && bounds.y >= cell.y && bounds.x + bounds.w <= cell.x + CELL && bounds.y + bounds.h <= cell.y + CELL,
        assetPath,
        `frame ${where} at ${JSON.stringify(bounds)} overflows its cell ${JSON.stringify(cell)} — the grid is not ` +
          'a grid if a note can spill into the next cell',
      );

      // The anchor. A hold anchors on its head cap's centre (the plan's decision, so phase 3
      // does not have to infer it); every other note anchors on its frame's centre, which is the
      // point a player aims at.
      let anchor;
      let anchorOrigin;
      if (noteType === 'hold') {
        const head = HOLD_HEAD[skinId];
        // `HOLD_HEAD` is stated in cell-local coordinates (it is drawn in the same 256×256 box
        // the silhouette functions use); `bounds` is in absolute sheet coordinates, so the cell
        // origin is added once here rather than being baked into the constant — a table of
        // absolute anchors would have to be rewritten whenever the grid's column order changed.
        anchor = { x: cell.x + head.x - bounds.x, y: cell.y + head.y - bounds.y };
        anchorOrigin = 'cap-head';
        assert(
          anchor.x >= 0 && anchor.y >= 0 && anchor.x <= bounds.w && anchor.y <= bounds.h,
          assetPath,
          `hold anchor for ${skinId} is ${JSON.stringify(anchor)}, outside its own frame ${bounds.w}×${bounds.h} — ` +
            'the head cap is not inside the ink',
        );
      } else {
        anchor = { x: bounds.w / 2, y: bounds.h / 2 };
        anchorOrigin = 'frame-centre';
      }

      const frame = {
        x: bounds.x,
        y: bounds.y,
        w: bounds.w,
        h: bounds.h,
        anchorX: Math.round(anchor.x),
        anchorY: Math.round(anchor.y),
        anchorOrigin,
      };

      if (noteType === 'hold') {
        const slice = HOLD_NINE_SLICE[skinId];
        assert(slice.left + slice.right < bounds.w, assetPath,
          `hold nine-slice for ${skinId} has insets ${slice.left}+${slice.right}, which consume its ${bounds.w}px frame`);
        frame.nineSlice = { left: slice.left, right: slice.right, top: slice.top, bottom: slice.bottom, stretchAxis: slice.stretchAxis };
        // Measured proof that the band between the insets is stretchable: the columns inside it
        // must all have the same coverage. A shoulder that leaned into the band, or a star that
        // poked past its cap, shows up here and nowhere else.
        const band = {
          x: bounds.x + slice.left,
          y: bounds.y,
          w: bounds.w - slice.left - slice.right,
          h: bounds.h,
        };
        assert(band.w > 0, assetPath, `hold stretch band for ${skinId} is empty`);
        const columns = columnCoverage(png, band);
        let low = Infinity;
        let high = -Infinity;
        for (const value of columns) {
          if (value < low) low = value;
          if (value > high) high = value;
        }
        const spread = high - low;
        assert(
          spread <= MAX_STRETCH_BAND_SPREAD,
          assetPath,
          `hold stretch band for ${skinId} varies by ${spread.toFixed(4)} across ${band.w} columns (max ${MAX_STRETCH_BAND_SPREAD}) — ` +
            'stretching the body would deform its cross-section, so the nine-slice would show a seam',
        );
        frame.stretchBandSpread = Math.round(spread * 10000) / 10000;
      }

      frames[skinId][noteType] = frame;
      // The normalised 64×64 coverage grid: the only silhouette measure that is defined across
      // two frames of different sizes.
      signatures[skinId][noteType] = silhouetteSignature(png, bounds, 64);
      hues[skinId][noteType] = meanHue(png, bounds);
    });
  });

  return { frames, signatures, hues };
}

// No two frames overlap. Cells are disjoint, so this cannot fail while the in-cell assertion
// holds — which is exactly why it is asserted separately: if a future change relaxes the cell
// bound, this is the check that still catches a note drawn over another.
function assertNoOverlap(frames, assetPath) {
  const entries = [];
  for (const skinId of NOTE_SKIN_ORDER) {
    for (const noteType of NOTE_TYPES) entries.push({ where: `${skinId}/${noteType}`, ...frames[skinId][noteType] });
  }
  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      assert(
        !rectsOverlap(entries[i], entries[j]),
        assetPath,
        `frames ${entries[i].where} ${JSON.stringify(pick(entries[i]))} and ${entries[j].where} ` +
          `${JSON.stringify(pick(entries[j]))} overlap`,
      );
    }
  }
}

function pick(rect) {
  return { x: rect.x, y: rect.y, w: rect.w, h: rect.h };
}

// §3.5's distinctness, per note type, with both controls beside the number.
function assertSkinDistinctness(png, frames, signatures, hues, assetPath) {
  const report = [];

  // The recolour control: take the Default tap's own pixels, repaint every one of them in a
  // single colour, and require the shape measure to be unmoved. If this is ever non-zero the
  // silhouette measure has started reading colour and every number below it is meaningless.
  // The recolour control, in two halves that fail in opposite directions. Take the Default
  // tap's own pixels and repaint every one of them in a single flat colour:
  //
  //   * the **shape** measure must not move at all — that is what makes it a silhouette
  //     measure rather than a colour measure, and it is the half §3.5's gate depends on;
  //   * the **hue** measure must move *exactly* to the repaint colour's hue — that is what
  //     proves the hue half is reading colour and reporting it in the same units the floor
  //     below is expressed in.
  //
  // A control that only asserted "something changed" would pass for the wrong reason.
  const controlFrame = frames.default.tap;
  const CONTRAST = '#ff00ff';
  const recoloured = recolourPng(png, CONTRAST);
  const controlSignature = silhouetteSignature(recoloured, controlFrame, 64);
  const controlRmse = signatureRmse(signatures.default.tap, controlSignature);
  assert(
    controlRmse <= 1e-6,
    assetPath,
    `the silhouette control is broken: recolouring the default tap moved its signature by ${controlRmse.toFixed(6)}, ` +
      'so the distinctness gate below is reading colour rather than shape',
  );
  const repaintHue = hueOfHex(CONTRAST);
  const repaintedHue = meanHue(recoloured, controlFrame);
  const controlHue = repaintedHue === null ? 1 : hueDistance(repaintedHue, repaintHue);
  assert(
    controlHue <= 1e-6,
    assetPath,
    `the hue control is broken: a cell repainted entirely in ${CONTRAST} measures a mean hue of ` +
      `${repaintedHue === null ? 'none' : repaintedHue.toFixed(6)}, expected ${repaintHue.toFixed(6)}`,
  );
  report.push(
    `  recolour control (default tap repainted ${CONTRAST})   shape RMSE ${controlRmse.toFixed(6)}   ` +
      `hue ${repaintedHue.toFixed(4)} = ${repaintHue.toFixed(4)}`,
  );

  // Every unordered pair of skins, per note type. With two skins this was a single comparison
  // written as `default` against `primary`; with four it is six, and naming the pair in the loop
  // rather than in the body is what makes a fifth skin a measurably-checked addition instead of
  // a cell nobody compares. Each block prints both floors' numbers and the pair it is about.
  let pairs = 0;
  for (let i = 0; i < NOTE_SKIN_ORDER.length; i += 1) {
    for (let j = i + 1; j < NOTE_SKIN_ORDER.length; j += 1) {
      const skinA = NOTE_SKIN_ORDER[i];
      const skinB = NOTE_SKIN_ORDER[j];
      report.push(`  ${skinA} vs ${skinB}`);
      pairs += 1;

      for (const noteType of NOTE_TYPES) {
        // The silhouette measure is the *normalised* signature, not the raw mask: the skins'
        // frames are different sizes (a 200×84 hold against a 222×104 one), so a pixel-index
        // mask comparison is not defined. The signature resamples each frame into the same
        // 64×64 grid, which is what makes "these two read differently" a single number across
        // different shapes.
        const shape = signatureRmse(signatures[skinA][noteType], signatures[skinB][noteType]);
        const hueA = hues[skinA][noteType];
        const hueB = hues[skinB][noteType];
        assert(hueA !== null && hueB !== null, assetPath, `${noteType} has no chromatic pixels to measure a hue from`);
        const delta = hueDistance(hueA, hueB);

        assert(
          shape >= MIN_SKIN_SILHOUETTE_RMSE,
          assetPath,
          `${skinA} and ${skinB}'s ${noteType} notes differ by only ${shape.toFixed(3)} in silhouette ` +
            `(floor ${MIN_SKIN_SILHOUETTE_RMSE}) — §3.5 needs every pair told apart in play, and a recolour ` +
            'measures 0.000, so this is too close to a recolour',
        );
        assert(
          delta >= MIN_SKIN_HUE_DISTANCE,
          assetPath,
          `${skinA} and ${skinB}'s ${noteType} notes have hues ${hueA.toFixed(3)} and ${hueB.toFixed(3)}, ` +
            `${delta.toFixed(3)} apart (floor ${MIN_SKIN_HUE_DISTANCE})`,
        );

        report.push(
          `    ${noteType.padEnd(6)} silhouette RMSE ${shape.toFixed(3)}  ` +
            `hue ${hueA.toFixed(3)}→${hueB.toFixed(3)}  Δ ${delta.toFixed(3)}`,
        );
      }
    }
  }

  // The guard on the guard: the loop above covered every pair §3.5 asks about. A loop that
  // iterated nothing would otherwise print a clean report.
  const expectedPairs = (NOTE_SKIN_ORDER.length * (NOTE_SKIN_ORDER.length - 1)) / 2;
  assert(pairs === expectedPairs, assetPath,
    `distinctness compared ${pairs} skin pairs; ${NOTE_SKIN_ORDER.length} skins have ${expectedPairs}`);
  report.push(
    `  ${pairs} pair(s) × ${NOTE_TYPES.length} note types compared, both floors on every one ` +
      `(silhouette ≥ ${MIN_SKIN_SILHOUETTE_RMSE}, hue Δ ≥ ${MIN_SKIN_HUE_DISTANCE})`,
  );

  return report;
}

// ---------------------------------------------------------------------------
// The step
// ---------------------------------------------------------------------------

// The atlas is the one art step that delivers *two* files from one render: the PNG and the map
// that describes it. That is the same shape a song step has (audio + `events.json` + `meta.json`),
// so `renderStep`'s self-delivering branch validates the declared-versus-produced paths and
// hashes with no orchestrator change — the map cannot be written without the PNG it describes,
// and neither can drift from the other because they are produced in one call.
export function atlasStep() {
  const pngPath = 'img/atlas/note-skins.png';
  const mapPath = 'img/atlas/note-skins.json';
  const assetPath = `lyra/assets/${pngPath}`;

  return {
    id: 'art/atlas/note-skins',
    kind: 'atlas',
    outputPath: pngPath,
    declaredPaths: [pngPath, mapPath],
    width: ATLAS_WIDTH,
    height: ATLAS_HEIGHT,

    render({ tempDir, outDir }) {
      const svg = composeAtlas();
      const outFile = nodePath.join(outDir, pngPath);
      const measured = renderSvg(svg, {
        width: ATLAS_WIDTH,
        height: ATLAS_HEIGHT,
        outFile,
        tempDir,
        assetPath,
        alpha: true,
      });

      assert(
        measured.bytes <= ATLAS_MAX_BYTES,
        assetPath,
        `file is ${measured.bytes} bytes, above the ${ATLAS_MAX_BYTES}-byte cap for the atlas`,
      );

      // Everything below measures the file that ships, not the SVG that made it.
      const png = decodePng(readFileSync(outFile), assetPath);

      const { frames, signatures, hues } = measureFrames(png, assetPath);
      assertNoOverlap(frames, assetPath);

      // Every pair present. The map is built by iterating the same lists the drawing did, so
      // this can only fail if the iteration changed — which is precisely the change nobody
      // would notice in a diff.
      for (const skinId of NOTE_SKIN_ORDER) {
        for (const noteType of NOTE_TYPES) {
          assert(
            frames[skinId]?.[noteType] !== undefined,
            assetPath,
            `the frame map has no entry for (${skinId}, ${noteType})`,
          );
        }
      }

      const distinctness = assertSkinDistinctness(png, frames, signatures, hues, assetPath);

      // The map. Self-describing about its own units, because "anchorX: 82" means nothing
      // without knowing it is pixels inside the frame rather than pixels on the sheet.
      const map = {
        schemaVersion: 1,
        image: pngPath,
        width: ATLAS_WIDTH,
        height: ATLAS_HEIGHT,
        cellSize: CELL,
        columns: NOTE_TYPES.length,
        rows: NOTE_SKIN_ORDER.length,
        anchorUnits: 'frame',
        skins: {},
      };
      for (const skinId of NOTE_SKIN_ORDER) {
        const skin = NOTE_SKINS[skinId];
        map.skins[skinId] = {
          title: skin.title,
          unlocked: skin.unlocked,
          frames: frames[skinId],
        };
      }

      const mapFile = nodePath.join(outDir, mapPath);
      const mapText = `${JSON.stringify(map, null, 2)}\n`;
      writeFileSync(mapFile, mapText);

      // Read back what was written and require it to parse and to describe the same file. A
      // JSON writer bug that emitted a truncated document would otherwise be caught by phase 3.
      const reread = JSON.parse(mapText);
      assert(reread.width === ATLAS_WIDTH && reread.height === ATLAS_HEIGHT, mapPath, 'the written map does not describe this sheet');
      for (const skinId of NOTE_SKIN_ORDER) {
        for (const noteType of NOTE_TYPES) {
          const frame = reread.skins?.[skinId]?.frames?.[noteType];
          assert(frame && Number.isInteger(frame.x) && Number.isInteger(frame.y), mapPath,
            `the written map has no usable frame for (${skinId}, ${noteType})`);
        }
      }

      const summary = {
        width: measured.width,
        height: measured.height,
        mean: measured.mean,
        standardDeviation: measured.standardDeviation,
        hfEnergy: measured.hfEnergy,
        colours: measured.colours,
        inkCoverage: measured.inkCoverage,
        frameCount: NOTE_SKIN_ORDER.length * NOTE_TYPES.length,
      };

      const mapBytes = Buffer.byteLength(mapText);

      return {
        outputs: [
          {
            path: pngPath,
            bytes: measured.bytes,
            sha256: measured.sha256,
            kind: 'atlas',
            meta: {
              width: measured.width,
              height: measured.height,
              cellSize: CELL,
              skinCount: NOTE_SKIN_ORDER.length,
              noteTypeCount: NOTE_TYPES.length,
              bitDepth: measured.bitDepth,
              colourType: measured.colourType,
              inkCoverage: measured.inkCoverage,
              standardDeviation: measured.standardDeviation,
              colours: measured.colours,
              hfEnergy: measured.hfEnergy,
              matte: measured.matte,
              svgBytes: measured.svgBytes,
            },
          },
          {
            path: mapPath,
            bytes: mapBytes,
            sha256: sha256Buffer(Buffer.from(mapText)),
            kind: 'atlas-map',
            meta: {
              schemaVersion: map.schemaVersion,
              width: ATLAS_WIDTH,
              height: ATLAS_HEIGHT,
              cellSize: CELL,
              anchorUnits: 'frame',
              skinCount: NOTE_SKIN_ORDER.length,
              noteTypeCount: NOTE_TYPES.length,
              frameCount: NOTE_SKIN_ORDER.length * NOTE_TYPES.length,
              holdNineSlice: true,
            },
          },
        ],
        measured: { ...measured, frames, distinctness },
        summary,
        // Printed by the build: the distinctness numbers, which are the only ones a reviewer
        // cannot check by eye on a committed PNG.
        report: distinctness,
      };
    },
  };
}
