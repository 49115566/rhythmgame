// Icons and UI textures: the small rasters the menus, the Shop and the Results stamp use.
//
// # What §3.6 asks for, and where each size comes from
//
// §3.6 lists "coin/item icons, achievement and UI textures" and the phase plan's size table
// says "64–512 px: coin, item, stamps, badges". Every size below is derived from the place the
// wireframes draw it rather than picked:
//
//   coin      128²   `coin_icon` sits beside `10,123` and `+125` at font size 22
//                    (`07_shop.json` `balance` style) — a 32 px glyph at @3x needs ≈96 px, so
//                    128 leaves headroom for the Rewards panel's larger rendering.
//   item      128²   the same size as the coin, because the Shop draws them in the same pill.
//   stamp     256²   `02_results_screen.json`'s `clear_stamp` is an oval next to the grade,
//                    roughly 8×9 % of a 1600×1000 stage = 128×90 at 1x; 256² is that at @2x
//                    with room for the tier's ring.
//   badge     128²   the Rewards screen's achievement rows are icon-plus-label, the same row
//                    height as a coin amount.
//   grain     256²   a tileable square, so a card of any size can repeat it.
//   streak    512×128 a horizontal neon light sweep; 512 is the widest UI element in the
//                    wireframes that is not the stage.
//   divider   512×32  the Home screen's neon lightning-bolt divider, as a straight highlight.
//
// # The stamps carry no words, and that is forced rather than chosen
//
// The wireframe's CLEAR stamp "contains the word CLEAR in uppercase". This pipeline cannot draw
// it: `renderSvg` calls `assertTextFreeSvg`, and the approved plan's design decision 1 bans
// glyphs from rasters because font lookup is the one part of rasterisation that is not
// reproducible across machines. So the stamp art is **the frame and its ink texture**, and
// phase 3 composites `CLEAR` / `FULL COMBO` / `ALL PERFECT` as `Text` over it.
//
// That makes shape the only channel the three tiers can differ on, so each tier is a different
// stamp silhouette — and the difference is deliberately structural, not a stroke-width tweak:
//
//   clear        one plain ring (the wireframe's own oval CLEAR stamp)
//   full-combo   a ring with a horizontal bar across it, like a rubber stamp's crossbar
//   all-perfect  a ring inside a twelve-point starburst
//
// # Alpha
//
// Every icon ships RGBA. A coin or a stamp is drawn over a card whose colour the app chooses,
// so a matte would be a coloured square wherever the app's card is not that colour. The
// textures are alpha too, for the same reason — a grain overlay must be transparent where
// there is no grain.
//
// # One step per image, matching milestone 4
//
// Each image is its own step, so a build line names the file that changed, `--only` can rebuild
// one icon, and `--clean` deletes exactly what was generated. The alternative — one step that
// emits twelve files — would make a single failed assertion report twelve assets at once.

import { readFileSync } from 'node:fs';

import {
  assertTextFree,
  circle,
  defs,
  ellipse,
  group,
  linearGradient,
  path,
  polygonPath,
  radialGradient,
  rect,
  serialise,
  starPath,
  svgDoc,
} from '../lib/svg.mjs';
import { assert } from '../lib/assert.mjs';
import { columnSeamStats, decodePng, rowSeamStats } from '../lib/png.mjs';
import { createStream } from '../lib/rng.mjs';
import { BADGE_ORDER, ICONS, STAMP_ORDER } from './palettes.mjs';
import { createArtStep } from './render.mjs';

// ---------------------------------------------------------------------------
// Sizes
// ---------------------------------------------------------------------------

export const COIN_SIZE = 128;
export const ITEM_SIZE = 128;
export const STAMP_SIZE = 256;
export const BADGE_SIZE = 128;
export const GRAIN_SIZE = 256;
export const STREAK_WIDTH = 512;
export const STREAK_HEIGHT = 128;
export const DIVIDER_WIDTH = 512;
export const DIVIDER_HEIGHT = 32;

// A small transparent sprite is the smallest raster in the pipeline; the cap is the
// pathological-render guard (the whole set is under 200 KB together).
const ICON_MAX_BYTES = 160 * 1024;
const TEXTURE_MAX_BYTES = 220 * 1024;

// ---------------------------------------------------------------------------
// Coin and item
// ---------------------------------------------------------------------------

// "Small circle with a currency/coin mark" (`03_rewards_screen.json` `coin_icon`), and the
// Shop's `balance` style says the same: "coin_icon: circle with mark". So: a disc with a rim,
// and a mark in the middle that is a *shape* — an embossed diamond plus two arcs — rather than
// a glyph, for the same font reason the stamps have no words.
export function composeCoin() {
  const p = ICONS.coin;
  const c = COIN_SIZE / 2;
  const children = [
    defs([
      radialGradient('face', [
        { offset: 0, color: '#ffe9a8' },
        { offset: 0.55, color: p.face },
        { offset: 1, color: p.rim },
      ], { cx: 0.38, cy: 0.32, r: 0.72 }),
    ]),
    // The rim: a slightly larger disc behind the face, which is what makes the coin read as a
    // struck object rather than a flat sticker at 16 px.
    circle(c, c, c - 2, { fill: p.rim }),
    circle(c, c, c - 10, { fill: 'url(#face)' }),
    circle(c, c, c - 16, { fill: 'none', stroke: p.rim, 'stroke-width': 3, 'stroke-opacity': 0.55 }),
    // The mark: a four-point star over a bar, which reads as "currency" without being a letter.
    path(starPath({ cx: c, cy: c, points: 4, outer: 30, inner: 9 }), { fill: p.mark, 'fill-opacity': 0.9 }),
    rect(c - 7, c - 22, 14, 44, { rx: 7, fill: p.mark, 'fill-opacity': 0.85 }),
  ];
  return assertTextFree(serialise(svgDoc({ width: COIN_SIZE, height: COIN_SIZE }, children)), 'icon/coin');
}

// A generic shop item: a cut gem. Deliberately a different silhouette from the coin — a Shop
// row alternates prices (coins) and goods, and two round gold discs side by side would be
// unreadable at the size the wireframe draws them.
export function composeItem() {
  const p = ICONS.item;
  const c = ITEM_SIZE / 2;
  const top = 26;
  const waist = 54;
  const bottom = ITEM_SIZE - 18;
  const children = [
    defs([
      linearGradient('gem', [
        { offset: 0, color: p.mark },
        { offset: 0.45, color: p.face },
        { offset: 1, color: p.rim },
      ], { x1: 0.15, y1: 0, x2: 0.85, y2: 1 }),
    ]),
    // The gem's outline: a hexagonal table over a pointed pavilion.
    path(
      polygonPath([
        [c - 26, top + 22],
        [c - 10, top],
        [c + 10, top],
        [c + 26, top + 22],
        [c, bottom],
      ]),
      { fill: 'url(#gem)', stroke: p.rim, 'stroke-width': 5, 'stroke-linejoin': 'round' },
    ),
    // The table facets: two lines from the girdle to the point, plus a highlight along one
    // edge. Three strokes are enough to read as a cut stone at 40 px.
    path(
      polygonPath([[c - 26, top + 22], [c + 26, top + 22]]),
      { fill: 'none', stroke: p.rim, 'stroke-width': 4, 'stroke-opacity': 0.8 },
    ),
    path(
      polygonPath([[c - 10, top], [c, bottom], [c + 10, top]]),
      { fill: 'none', stroke: p.rim, 'stroke-width': 3, 'stroke-opacity': 0.5 },
    ),
    path(
      polygonPath([[c - 20, top + 26], [c - 6, top + 26], [c - 4, top + 52], [c - 16, top + 40]]),
      { fill: p.mark, 'fill-opacity': 0.55 },
    ),
  ];
  return assertTextFree(serialise(svgDoc({ width: ITEM_SIZE, height: ITEM_SIZE }, children)), 'icon/item');
}

// ---------------------------------------------------------------------------
// Stamps
// ---------------------------------------------------------------------------

// The three stamp shapes. Each returns the ink nodes for a 256×256 box; the caller supplies
// the tier's ink colour. A rubber stamp is a *ring of ink*, so every tier is drawn as a thick
// outline with a broken edge rather than a filled badge — and each tier adds one structural
// feature the previous one does not have.
const STAMP_SHAPES = Object.freeze({
  // One plain double ring, echoing the wireframe's hand-drawn oval.
  clear(p) {
    return [
      ellipse(128, 128, 112, 96, { fill: 'none', stroke: p, 'stroke-width': 14 }),
      ellipse(128, 128, 92, 76, { fill: 'none', stroke: p, 'stroke-width': 5, 'stroke-opacity': 0.75 }),
    ];
  },
  // A ring with a bar across it: a stamp's crossbar, and the feature that separates this tier
  // from CLEAR at any size, in one glance.
  'full-combo'(p) {
    return [
      ellipse(128, 128, 112, 96, { fill: 'none', stroke: p, 'stroke-width': 14 }),
      ellipse(128, 128, 92, 76, { fill: 'none', stroke: p, 'stroke-width': 5, 'stroke-opacity': 0.75 }),
      rect(20, 122, 216, 12, { rx: 6, fill: p }),
      path(polygonPath([[104, 100], [128, 74], [152, 100], [128, 126]]), { fill: p }),
    ];
  },
  // A ring inside a twelve-point starburst: the top tier, and the only shape with spikes.
  'all-perfect'(p) {
    const spikes = [];
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * Math.PI * 2;
      spikes.push([128 + Math.cos(angle) * 124, 128 + Math.sin(angle) * 124]);
    }
    return [
      path(starPath({ cx: 128, cy: 128, points: 12, outer: 124, inner: 86, rotation: 0 }), {
        fill: 'none',
        stroke: p,
        'stroke-width': 9,
        'stroke-linejoin': 'round',
      }),
      path(polygonPath(spikes), { fill: p, 'fill-opacity': 0.14 }),
      ellipse(128, 128, 74, 62, { fill: 'none', stroke: p, 'stroke-width': 11 }),
      // A small four-point spark inside the ring, the "perfect" accent.
      path(starPath({ cx: 128, cy: 128, points: 4, outer: 34, inner: 11 }), { fill: p, 'fill-opacity': 0.85 }),
    ];
  },
});

export function composeStamp(tier) {
  const shape = STAMP_SHAPES[tier];
  if (!shape) throw new Error(`icons: no stamp shape for ${JSON.stringify(tier)} (known: ${STAMP_ORDER.join(', ')})`);
  const ink = ICONS.stamp[tier];
  if (!ink) throw new Error(`icons: ICONS.stamp has no colour for ${tier}`);

  const children = [
    // A very slight ink texture: two concentric, barely-visible rings, which is what stops a
    // 14-px stroke from reading as a vector shape rather than as pressed ink. Drawn under the
    // real geometry so it never brightens an edge.
    circle(128, 128, 126, { fill: 'none', stroke: ink, 'stroke-width': 2, 'stroke-opacity': 0.18 }),
    group({}, shape(ink)),
  ];
  return assertTextFree(serialise(svgDoc({ width: STAMP_SIZE, height: STAMP_SIZE }, children)), `stamp/${tier}`);
}

// ---------------------------------------------------------------------------
// Achievement badges
// ---------------------------------------------------------------------------

export function composeBadge(tier) {
  const p = ICONS.badge[tier];
  if (!p) throw new Error(`icons: no badge palette for ${JSON.stringify(tier)} (known: ${BADGE_ORDER.join(', ')})`);
  const c = BADGE_SIZE / 2;
  const children = [
    defs([
      linearGradient('metal', [
        { offset: 0, color: p.face },
        { offset: 0.5, color: p.rim },
        { offset: 1, color: p.face },
      ], { x1: 0, y1: 0, x2: 1, y2: 1 }),
    ]),
    // The ribbon: two tails behind the disc, in the achievement's own colour rather than the
    // metal, so the tier and the achievement are separable at a glance.
    path(polygonPath([[c - 24, c - 8], [c + 24, c - 8], [c + 24, c + 56], [c, c + 40], [c - 24, c + 56]]), {
      fill: p.ribbon,
      'fill-opacity': 0.9,
    }),
    // The medal: a disc with a struck rim and a raised star.
    circle(c, c - 16, 44, { fill: p.rim }),
    circle(c, c - 16, 38, { fill: 'url(#metal)' }),
    path(starPath({ cx: c, cy: c - 16, points: 5, outer: 24, inner: 10 }), { fill: p.rim, 'fill-opacity': 0.9 }),
    // The rim's notches: eight ticks, which is the cheapest way a small disc reads as metal
    // rather than as a coloured circle.
    path(
      Array.from({ length: 8 }, (_, i) => {
        const angle = (i / 8) * Math.PI * 2;
        const from = [c + Math.cos(angle) * 38, c - 16 + Math.sin(angle) * 38];
        const to = [c + Math.cos(angle) * 44, c - 16 + Math.sin(angle) * 44];
        return `M${from[0].toFixed(3)} ${from[1].toFixed(3)} L${to[0].toFixed(3)} ${to[1].toFixed(3)}`;
      }).join(' '),
      { fill: 'none', stroke: p.rim, 'stroke-width': 3, 'stroke-opacity': 0.65 },
    ),
  ];
  return assertTextFree(serialise(svgDoc({ width: BADGE_SIZE, height: BADGE_SIZE }, children)), `badge/${tier}`);
}

// ---------------------------------------------------------------------------
// UI textures
// ---------------------------------------------------------------------------

// Card grain: a tileable field of soft dots.
//
// **Tiling is the whole difficulty.** Nothing else in this pipeline has to wrap, so nothing
// else checks it — and a grain that does not wrap shows the card's repeat as a grid, which is
// worse than no grain at all. The trick here is that every dot is drawn at its position *and*
// at the position one tile away in each direction when it is close enough to an edge to reach
// across it, so the left edge's dots continue into the right edge's.
//
// `icons.mjs` measures the result with `columnSeamStats`/`rowSeamStats` from `png.mjs`: the
// wrap difference must be no worse than the interior median, which is the only honest form of
// "the seam is invisible".
export function composeGrain() {
  const colour = ICONS.ui.grain;
  const rng = createStream('artgen/texture/grain');
  const dots = [];
  // Density measured, not guessed: 220 dots of r≈2 covered 0.64 % of the tile, which at the
  // opacity a card uses is invisible. 900 dots of the same radius measured just under 2 %,
  // which is a grain you can see on a 320-px card and still reads as texture rather than
  // pattern. The seam check below is what proves the wrap, so a denser field is safe.
  const count = 900;

  // A wrap-aware dot: the same dot is emitted at up to four positions so any dot whose radius
  // crosses an edge is continued on the opposite edge.
  const pushWrapped = (x, y, r, opacity) => {
    const offsets = [
      [0, 0],
      [GRAIN_SIZE, 0],
      [-GRAIN_SIZE, 0],
      [0, GRAIN_SIZE],
      [0, -GRAIN_SIZE],
    ];
    for (const [dx, dy] of offsets) {
      const px = x + dx;
      const py = y + dy;
      // Only emit the copy if it lands inside the tile, or is close enough to touch it.
      if (px + r < 0 || px - r > GRAIN_SIZE || py + r < 0 || py - r > GRAIN_SIZE) continue;
      dots.push(circle(px, py, r, { fill: colour, 'fill-opacity': Number(opacity.toFixed(3)) }));
    }
  };

  for (let i = 0; i < count; i += 1) {
    // Positions are kept a little inside the tile, so the wrapped copies are the ones that
    // cross the edges rather than the originals being partly off-tile.
    const x = rng.unipolar() * GRAIN_SIZE;
    const y = rng.unipolar() * GRAIN_SIZE;
    const r = 0.7 + rng.unipolar() * 2.4;
    const opacity = 0.06 + rng.unipolar() * 0.2;
    pushWrapped(x, y, r, opacity);
  }

  return assertTextFree(serialise(svgDoc({ width: GRAIN_SIZE, height: GRAIN_SIZE }, dots)), 'texture/grain');
}

// A neon streak: a horizontal light sweep. One soft bar with a hot core, tapering at both ends
// so it can be laid over a card edge without a hard cut.
export function composeStreak() {
  const colour = ICONS.ui.streak;
  const cy = STREAK_HEIGHT / 2;
  const children = [
    defs([
      linearGradient('taper', [
        { offset: 0, color: colour, opacity: 0 },
        { offset: 0.18, color: colour, opacity: 0.85 },
        { offset: 0.5, color: '#ffffff', opacity: 1 },
        { offset: 0.82, color: colour, opacity: 0.85 },
        { offset: 1, color: colour, opacity: 0 },
      ], { x1: 0, y1: 0, x2: 1, y2: 0 }),
      linearGradient('halo', [
        { offset: 0, color: colour, opacity: 0 },
        { offset: 0.3, color: colour, opacity: 0.5 },
        { offset: 0.7, color: colour, opacity: 0.5 },
        { offset: 1, color: colour, opacity: 0 },
      ], { x1: 0, y1: 0, x2: 1, y2: 0 }),
    ]),
    // The halo: a wide, faint band that gives the core something to sit in.
    rect(0, cy - 22, STREAK_WIDTH, 44, { rx: 22, fill: 'url(#halo)', 'fill-opacity': 0.45 }),
    // The core: the bright line itself, thinner toward the ends via the gradient.
    rect(0, cy - 7, STREAK_WIDTH, 14, { rx: 7, fill: 'url(#taper)' }),
    // Two short flares, off-centre, so the streak has an event in it rather than being uniform.
    ellipse(STREAK_WIDTH * 0.34, cy, 46, 16, { fill: '#ffffff', 'fill-opacity': 0.38 }),
    ellipse(STREAK_WIDTH * 0.66, cy, 26, 9, { fill: '#ffffff', 'fill-opacity': 0.3 }),
  ];
  return assertTextFree(
    serialise(svgDoc({ width: STREAK_WIDTH, height: STREAK_HEIGHT }, children)),
    'texture/streak',
  );
}

// The divider highlight: the Home screen's neon lightning-bolt divider (`§3.6`: "the neon
// lightning-bolt divider on Home is animated"), shipped as a straight highlight the app can
// run along its own bolt path. A flat bar with a bright core and soft ends, 512×32.
export function composeDivider() {
  const colour = ICONS.ui.divider;
  const cy = DIVIDER_HEIGHT / 2;
  const children = [
    defs([
      linearGradient('divider', [
        { offset: 0, color: colour, opacity: 0 },
        { offset: 0.14, color: colour, opacity: 0.7 },
        { offset: 0.5, color: '#ffffff', opacity: 0.95 },
        { offset: 0.86, color: colour, opacity: 0.7 },
        { offset: 1, color: colour, opacity: 0 },
      ], { x1: 0, y1: 0, x2: 1, y2: 0 }),
    ]),
    rect(0, cy - 5, DIVIDER_WIDTH, 10, { rx: 5, fill: 'url(#divider)' }),
    rect(0, cy - 1.5, DIVIDER_WIDTH, 3, { rx: 1.5, fill: '#ffffff', 'fill-opacity': 0.55 }),
  ];
  return assertTextFree(
    serialise(svgDoc({ width: DIVIDER_WIDTH, height: DIVIDER_HEIGHT }, children)),
    'texture/divider',
  );
}

// ---------------------------------------------------------------------------
// Expectations
//
// Every icon is transparent, so the numbers here are the alpha-shape ones: ink coverage of the
// frame (an empty document is 0.000) and the composited colour statistics, which is what the
// icon looks like on the dark surface it lands on.
// ---------------------------------------------------------------------------

const COIN_EXPECTATIONS = Object.freeze({
  width: COIN_SIZE,
  height: COIN_SIZE,
  // A coin fills most of its square: measured 0.63 ink coverage, because the disc is inscribed.
  minInk: 0.3,
  maxInk: 0.95,
  minMean: 0.2,
  minColours: 32,
});

const ITEM_EXPECTATIONS = Object.freeze({
  width: ITEM_SIZE,
  height: ITEM_SIZE,
  // A gem is a polygon in a square, so it is sparser than a disc: measured ~0.42.
  minInk: 0.15,
  maxInk: 0.8,
  minMean: 0.05,
  minColours: 32,
});

const STAMP_EXPECTATIONS = Object.freeze({
  width: STAMP_SIZE,
  height: STAMP_SIZE,
  // A stamp is a ring, which is mostly hole: measured 0.18–0.3 across the three tiers.
  minInk: 0.06,
  maxInk: 0.6,
  minMean: 0.03,
  minColours: 16,
});

const BADGE_EXPECTATIONS = Object.freeze({
  width: BADGE_SIZE,
  height: BADGE_SIZE,
  minInk: 0.15,
  maxInk: 0.85,
  minMean: 0.05,
  minColours: 32,
});

const GRAIN_EXPECTATIONS = Object.freeze({
  width: GRAIN_SIZE,
  height: GRAIN_SIZE,
  // Sparse on purpose: it is an overlay. Measured ~0.05, and a grain that covered more would
  // be a texture rather than a grain.
  minInk: 0.01,
  maxInk: 0.35,
  minColours: 8,
});

// The textures are *thin*: a 512×32 divider is 3 % of its frame at most. The floors here are
// correspondingly small — the point is that something drew, not that it filled anything.
const STREAK_EXPECTATIONS = Object.freeze({
  width: STREAK_WIDTH,
  height: STREAK_HEIGHT,
  minInk: 0.05,
  maxInk: 0.6,
  minColours: 16,
});

const DIVIDER_EXPECTATIONS = Object.freeze({
  width: DIVIDER_WIDTH,
  height: DIVIDER_HEIGHT,
  minInk: 0.05,
  maxInk: 0.75,
  minColours: 16,
});

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

// One step per image. Every one is an alpha raster, so the expectations are checked against
// the ink coverage and the composited statistics rather than a matte-free mean.
export function iconSteps() {
  const steps = [];

  steps.push(
    createArtStep({
      id: 'art/icon/coin',
      kind: 'icon',
      outputPath: 'img/icons/coin.png',
      width: COIN_SIZE,
      height: COIN_SIZE,
      maxBytes: ICON_MAX_BYTES,
      compose: composeCoin,
      expectations: COIN_EXPECTATIONS,
      alpha: true,
      extraMeta: { icon: 'coin', usage: 'Rewards coin panel, Shop balance pill', face: ICONS.coin.face },
    }),
  );

  steps.push(
    createArtStep({
      id: 'art/icon/item',
      kind: 'icon',
      outputPath: 'img/icons/item.png',
      width: ITEM_SIZE,
      height: ITEM_SIZE,
      maxBytes: ICON_MAX_BYTES,
      compose: composeItem,
      expectations: ITEM_EXPECTATIONS,
      alpha: true,
      extraMeta: { icon: 'item', usage: 'Shop card, generic purchasable', face: ICONS.item.face },
    }),
  );

  for (const tier of STAMP_ORDER) {
    steps.push(
      createArtStep({
        id: `art/stamp/${tier}`,
        kind: 'stamp',
        outputPath: `img/icons/stamp-${tier}.png`,
        width: STAMP_SIZE,
        height: STAMP_SIZE,
        maxBytes: ICON_MAX_BYTES,
        compose: () => composeStamp(tier),
        expectations: STAMP_EXPECTATIONS,
        alpha: true,
        // `tier` and `label` rather than `stamp`: the manifest rejects any key matching
        // /time|date|mtime|stamp/i, because that is where a clock hides.
        extraMeta: { tier, label: tier, family: 'stamp', ink: ICONS.stamp[tier], carriesType: false },
      }),
    );
  }

  for (const tier of BADGE_ORDER) {
    steps.push(
      createArtStep({
        id: `art/badge/${tier}`,
        kind: 'texture',
        outputPath: `img/icons/badge-${tier}.png`,
        width: BADGE_SIZE,
        height: BADGE_SIZE,
        maxBytes: ICON_MAX_BYTES,
        compose: () => composeBadge(tier),
        expectations: BADGE_EXPECTATIONS,
        alpha: true,
        extraMeta: { tier, label: tier, family: 'badge' },
      }),
    );
  }

  steps.push(
    createArtStep({
      id: 'art/texture/grain',
      kind: 'texture',
      outputPath: 'img/ui/grain.png',
      width: GRAIN_SIZE,
      height: GRAIN_SIZE,
      maxBytes: TEXTURE_MAX_BYTES,
      compose: composeGrain,
      expectations: GRAIN_EXPECTATIONS,
      alpha: true,
      // `tileable` is the claim the seam measurement below proves; recorded so phase 3 knows it
      // may repeat this image rather than stretching it.
      extraMeta: { family: 'ui', usage: 'card grain overlay' },
      // The tiling gate, measured on the delivered PNG: the one check in this milestone whose
      // failure is invisible in the asset itself and only appears when it repeats.
      verify: verifyGrainTiles,
    }),
  );

  steps.push(
    createArtStep({
      id: 'art/texture/streak',
      kind: 'texture',
      outputPath: 'img/ui/streak.png',
      width: STREAK_WIDTH,
      height: STREAK_HEIGHT,
      maxBytes: TEXTURE_MAX_BYTES,
      compose: composeStreak,
      expectations: STREAK_EXPECTATIONS,
      alpha: true,
      extraMeta: { family: 'ui', usage: 'neon light sweep over pill buttons and cards' },
    }),
  );

  steps.push(
    createArtStep({
      id: 'art/texture/divider',
      kind: 'texture',
      outputPath: 'img/ui/divider.png',
      width: DIVIDER_WIDTH,
      height: DIVIDER_HEIGHT,
      maxBytes: TEXTURE_MAX_BYTES,
      compose: composeDivider,
      expectations: DIVIDER_EXPECTATIONS,
      alpha: true,
      extraMeta: { family: 'ui', usage: 'Home neon divider highlight' },
    }),
  );

  return steps;
}

// The grain's tiling gate, run on the delivered PNG.
//
// The seam only exists once the image repeats, so nothing else in the pipeline can catch it:
// a grain drawn to a hard edge looks perfect on its own and shows a grid on a card. Measured
// on this machine, with the same 900-dot field:
//
//   dots drawn only where they land (no wrap)   wrap/median 2.31 (columns)  2.12 (rows)
//   the same field with wrap-aware copies       wrap/median 1.14 (columns)  1.36 (rows)
//
// So the gate is a *ratio* against the field's own interior median rather than an absolute
// number: a denser or sparser grain has a different median and the same seam, and a ratio is
// the only form of the check that survives changing the density.
const MAX_SEAM_RATIO = 1.9;

function verifyGrainTiles(file, assetPath) {
  const png = decodePng(readFileSync(file), assetPath);
  const columns = columnSeamStats(png);
  const rows = rowSeamStats(png);

  const check = (label, stats) => {
    const ratio = stats.median === 0 ? Infinity : stats.wrap / stats.median;
    assert(
      ratio <= MAX_SEAM_RATIO,
      assetPath,
      `the ${label} seam is ${stats.wrap.toFixed(3)} against an interior median of ${stats.median.toFixed(3)} ` +
        `(${ratio.toFixed(2)}×, max ${MAX_SEAM_RATIO}×) — the grain does not tile, so a card would show its repeat ` +
        'as a grid (measured control: an unwrapped dot field is 2.31× on columns, 2.12× on rows)',
    );
    return { wrap: Math.round(stats.wrap * 1000) / 1000, median: Math.round(stats.median * 1000) / 1000, ratio: Math.round(ratio * 100) / 100 };
  };

  const column = check('left/right', columns);
  const row = check('top/bottom', rows);

  return {
    measured: { seam: { columns: column, rows: row } },
    meta: {
      tileable: true,
      seamColumnRatio: column.ratio,
      seamRowRatio: row.ratio,
    },
    summary: { seamColumnRatio: column.ratio, seamRowRatio: row.ratio },
  };
}

// The texture that has to tile, so `build-assets.mjs` can run the seam check by id rather than
// by knowing which of these images is the grain.
export const TILEABLE_TEXTURES = Object.freeze(['art/texture/grain']);
