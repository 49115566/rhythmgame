#!/usr/bin/env node
// The mascot's hands at the size they are actually drawn, as pixels.
//
// The thumbs-up "read as being flipped off" and the wave's peace sign was "really strange",
// and both were drawn at 4× in a path editor and reviewed there. That is the failure this
// script exists to prevent: at Results the whole hand is about 13 dp across, and a judgement
// made at any larger size is a judgement about a picture the player never sees.
//
// So this renders each hand through the project's own SVG builder and `rsvg-convert` at the
// *scales the app uses*:
//
//   results   0.294   `MASCOT_LAYOUT.results.mascot` — the thumbs-up's only home
//   home      0.390   the Home slot, where the wave is drawn
//   zoom      4.000   reference only; never judge the gesture from this row
//
// Each view is written to `assets/review/hand-<pose>-<scale>.png` and then decoded again, so
// the table below reports measured pixels rather than the numbers the script asked for. A
// hand that renders empty, or whose ink does not separate from the stage, shows up as a
// coverage figure rather than as an opinion.
//
// Nothing here decides whether the gesture *reads* — that is a person's call, at these sizes,
// and `docs/device-testing.md` §13.10 step 5 asks for it on a phone. This script only makes
// the small-size look possible without one.
//
//   node scripts/hand-contact-sheet.mjs [--out <dir>]

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { path as svgPath, svgDoc, serialise } from '../../tools/lib/svg.mjs';
import { spawnTool, requireTools } from '../../tools/lib/exec.mjs';
import { decodePng } from '../../tools/lib/png.mjs';
import {
  FOREARM_PATH,
  FOREARM_WIDTH,
  HAND_OUTLINE_WIDTH,
  HAND_SHOULDER,
  HAND_WRIST,
  raisedHand,
} from '../src/render/characters/hand.ts';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The stage the characters stand on — `@/ui/theme`'s `colors.background`. Passed to the
// rasteriser as an explicit backdrop so the PNGs are what the player sees rather than
// transparent images that look fine on a white previewer and vanish on the phone.
const STAGE = '#0B0B12';

// The two skin/outline hexes from `CHARACTER_PALETTE`, restated: this script is outside the
// app's module graph and importing `palette.ts` would drag a second module through Node's
// type stripping for two strings. `palette.ts` is the owner; a drift here is a cosmetic
// difference in a review image, not a shipping one.
const SKIN = '#F3D3BE';
const OUTLINE = '#E8E6F2';

/** The scales to render, and the name each is filed under. */
const SCALES = [
  { name: 'results', scale: 0.294, note: 'Results — the thumbs-up’s only size' },
  { name: 'home', scale: 0.39, note: 'Home — the wave’s size' },
  { name: 'zoom', scale: 4, note: 'reference only — do not judge the gesture from this' },
];

/** The stage visible around the hand in every view, design px. See {@link handBounds}. */
const FRAME_MARGIN = 10;

/** A hand's design-px bounding box, padded by the outline's half-width and a margin of stage. */
function handBounds(hand) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  // The margin is stage, not ink: a hand cropped to its own silhouette measures 100 % coverage
  // and says nothing. A few px of dark stage on every side is what makes "does the hand read
  // against the stage at this size" measurable at all.
  const pad = HAND_OUTLINE_WIDTH / 2 + FRAME_MARGIN;

  for (const part of hand.silhouette) {
    for (const span of part.spans) {
      for (const point of [span.start, span.end, span.control, span.apogee]) {
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
      }
    }
  }

  // The forearm's last stretch, so the hand is shown joined to the arm it hangs from — a palm
  // floating in its own frame is exactly the picture that hid the old hand's problems.
  for (const point of [{ x: HAND_WRIST.x, y: HAND_WRIST.y }, { x: HAND_WRIST.x + 22, y: HAND_WRIST.y + 30 }]) {
    minX = Math.min(minX, point.x - FOREARM_WIDTH / 2);
    minY = Math.min(minY, point.y - FOREARM_WIDTH / 2);
    maxX = Math.max(maxX, point.x + FOREARM_WIDTH / 2);
    maxY = Math.max(maxY, point.y + FOREARM_WIDTH / 2);
  }

  return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
}

/** One hand, drawn the way `Mascot.tsx` draws it: forearm stroke, then each part filled and outlined. */
function handSvg(hand, bounds) {
  const children = [
    svgPath(FOREARM_PATH, {
      fill: 'none',
      stroke: SKIN,
      'stroke-width': FOREARM_WIDTH,
      'stroke-linecap': 'round',
    }),
  ];

  for (const part of hand.silhouette) {
    children.push(svgPath(part.path, { fill: SKIN }));
    children.push(
      svgPath(part.path, {
        fill: 'none',
        stroke: OUTLINE,
        'stroke-width': HAND_OUTLINE_WIDTH,
        'stroke-linejoin': 'round',
      }),
    );
  }

  return serialise(
    svgDoc(
      { width: bounds.w, height: bounds.h, viewBox: `${bounds.x} ${bounds.y} ${bounds.w} ${bounds.h}` },
      children,
    ),
  );
}

/**
 * Classify one pixel of a rendered view, from its colour rather than its alpha.
 *
 * The backdrop is opaque — that is the point of `--background-color` — so an alpha mask reads
 * 100 % coverage on every view and measures nothing. The three classes are the three things the
 * drawing is made of: the stage, the skin, and the outline.
 */
function classifyPixel(png, x, y) {
  const offset = (y * png.width + x) * png.channels;
  const r = png.pixels[offset];
  const g = png.pixels[offset + 1];
  const b = png.pixels[offset + 2];

  const stage = Math.abs(r - 0x0b) + Math.abs(g - 0x0b) + Math.abs(b - 0x12);
  if (stage < 40) return 'stage';

  // The outline is the near-white of `CHARACTER_PALETTE.outline`, the skin the warm peach. The
  // discriminator is blue against red: the skin's red leads its blue by ~53, the outline's two
  // are within a few points of each other.
  return r - b > 30 ? 'skin' : 'outline';
}

/** Counts of the three classes, and the connected regions of skin at 4-connectivity. */
function measure(png) {
  const counts = { stage: 0, skin: 0, outline: 0 };
  const skin = new Uint8Array(png.width * png.height);

  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const kind = classifyPixel(png, x, y);
      counts[kind] += 1;
      if (kind === 'skin') skin[y * png.width + x] = 1;
    }
  }

  // Flood fill the skin pixels, so "the thumb is a separate shape from the fist" becomes a count
  // rather than a guess: one region means the outline closed up and the two merged, which is
  // exactly the failure a thin outline has at Results' scale.
  const seen = new Uint8Array(skin.length);
  let regions = 0;
  const stack = [];
  for (let start = 0; start < skin.length; start += 1) {
    if (skin[start] === 0 || seen[start] === 1) continue;
    regions += 1;
    stack.push(start);
    seen[start] = 1;
    while (stack.length > 0) {
      const index = stack.pop();
      const x = index % png.width;
      const y = (index - x) / png.width;
      const neighbours = [
        x > 0 ? index - 1 : -1,
        x < png.width - 1 ? index + 1 : -1,
        y > 0 ? index - png.width : -1,
        y < png.height - 1 ? index + png.width : -1,
      ];
      for (const next of neighbours) {
        if (next < 0 || skin[next] === 0 || seen[next] === 1) continue;
        seen[next] = 1;
        stack.push(next);
      }
    }
  }

  const inkPixels = counts.skin + counts.outline;
  return {
    regions,
    inkShare: inkPixels / (png.width * png.height),
    outlineShare: counts.outline / Math.max(1, inkPixels),
  };
}

function parseOut(argv) {
  const index = argv.indexOf('--out');
  if (index === -1) return path.join(projectRoot, 'assets', 'review');
  const value = argv[index + 1];
  if (!value) {
    console.error('hand-contact-sheet: --out needs a directory');
    process.exit(2);
  }
  return path.resolve(value);
}

function main() {
  requireTools(['rsvg-convert']);

  const outDir = parseOut(process.argv.slice(2));
  mkdirSync(outDir, { recursive: true });

  const rows = [];

  for (const pose of ['thumbs-up', 'idle']) {
    const hand = raisedHand(pose);
    const bounds = handBounds(hand);
    const svg = handSvg(hand, bounds);

    for (const { name, scale, note } of SCALES) {
      const width = Math.max(1, Math.round(bounds.w * scale));
      const height = Math.max(1, Math.round(bounds.h * scale));
      const svgFile = path.join(outDir, `hand-${pose}-${name}.svg`);
      const pngFile = path.join(outDir, `hand-${pose}-${name}.png`);

      writeFileSync(svgFile, svg);
      spawnTool('rsvg-convert', [
        '-w', String(width),
        '-h', String(height),
        '--background-color', STAGE,
        '--format', 'png',
        '--output', pngFile,
        svgFile,
      ]);

      const png = decodePng(pngFile);
      const measured = measure(png);

      rows.push({
        pose,
        view: name,
        note,
        scale,
        size: `${png.width}×${png.height}`,
        regions: measured.regions,
        ink: `${(measured.inkShare * 100).toFixed(1)}%`,
        outline: `${(measured.outlineShare * 100).toFixed(0)}%`,
        file: path.relative(projectRoot, pngFile),
      });
    }
  }

  const widths = {
    pose: Math.max(...rows.map(row => row.pose.length), 4),
    view: Math.max(...rows.map(row => row.view.length), 4),
    scale: 8,
    size: Math.max(...rows.map(row => row.size.length), 4),
    regions: 7,
    ink: Math.max(...rows.map(row => row.ink.length), 3),
    outline: 7,
  };

  console.log(
    [
      'pose'.padEnd(widths.pose),
      'view'.padEnd(widths.view),
      'scale'.padStart(widths.scale),
      'px'.padEnd(widths.size),
      'regions'.padStart(widths.regions),
      'ink'.padStart(widths.ink),
      'outline'.padStart(widths.outline),
      'file',
    ].join('  '),
  );

  for (const row of rows) {
    console.log(
      [
        row.pose.padEnd(widths.pose),
        row.view.padEnd(widths.view),
        row.scale.toFixed(3).padStart(widths.scale),
        row.size.padEnd(widths.size),
        String(row.regions).padStart(widths.regions),
        row.ink.padStart(widths.ink),
        row.outline.padStart(widths.outline),
        row.file,
      ].join('  '),
    );
  }

  console.log('\nRead the `results` rows at 1× — that is the size the player sees. The `zoom` rows are reference.\n');
  console.log(`  The wave turns each hand ±9° about (${HAND_SHOULDER.x}, ${HAND_SHOULDER.y}); the head is painted over it.\n`);

  /*
   * `regions` at 4-connectivity is the one number here that is a *correctness* check rather than
   * a description.
   *
   * The drawing is a forearm plus each silhouette part, each separated from the next by its own
   * outline pass, so a correct render has at least `silhouette parts + 1` disjoint skin regions:
   * the arm, the mass, and the digit. One fewer means an outline has been swallowed by
   * anti-aliasing and two parts have merged into one shape — exactly the failure the old
   * stroke-drawn hand had, where the thumb became part of the ball at 10 dp and stopped reading
   * as a thumb at all.
   */
  for (const pose of ['thumbs-up', 'idle']) {
    const parts = raisedHand(pose).silhouette.length;
    const expected = parts + 1;
    for (const row of rows.filter(entry => entry.pose === pose && entry.regions < expected)) {
      console.error(
        `hand-contact-sheet: ${pose} at ${row.view} (${row.size}) has ${row.regions} skin regions, expected at least ` +
          `${expected} — an outline has merged with the part it was separating`,
      );
      process.exitCode = 1;
    }
  }

  // A hand that rendered with no ink is a broken document, not an art call, so the script fails
  // rather than printing a row of zeroes for someone to notice later.
  const empty = rows.filter(row => Number.parseFloat(row.ink) < 20);
  if (empty.length > 0) {
    console.error(`hand-contact-sheet: ${empty.length} view(s) are under 20 % ink — the document or the backdrop is wrong`);
    process.exitCode = 1;
  }
}

void 0;
main();
