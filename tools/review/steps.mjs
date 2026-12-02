// The review packet's steps, in the same shape every other step has.
//
// # What a review step is
//
// A `declaredPaths` list plus a self-delivering `render({ tempDir, outDir })`, exactly like a
// song or a jacket. That means `renderStep`'s existing branch validates declared-versus-
// produced paths and hashes with no orchestrator change, `--check` re-renders into a scratch
// directory through the same code path it uses for audio, and `--clean` deletes exactly what
// was generated — which is the whole reason the packet joins the pipeline instead of being a
// script beside it.
//
// # Where a figure's input comes from, and why it is the committed tree
//
// A waveform is drawn from a song's audio, so a review step depends on another step's output.
// It reads that input from `lyra/assets/` — the **committed** tree — rather than from
// `outDir`. Two reasons, and the second is the important one:
//
//  1. In `--check` mode every step renders into its own scratch directory, so `outDir` does
//     not contain the song. Reading `outDir` would make a check of a review step impossible
//     without inventing a shared scratch root.
//  2. The audio's own bytes are already byte-compared against the manifest by their own step.
//     So the figure is a pure function of an input whose identity is separately proven, and
//     "the figure reproduces" plus "the audio reproduces" is a complete claim. Reading the
//     scratch re-render instead would entangle the two failures: a changed song and a changed
//     waveform would report as one.
//
// The cost is that `--only review/song/...` reads whatever audio is currently on disk. That is
// the honest behaviour, and `--review-check`'s freshness assertion is what catches a packet
// built against audio that has since moved.
//
// # Kinds
//
// `review-waveform`, `review-spectrum`, `review-sheet`. The `review-` prefix is load-bearing:
// the packet's own coverage rule ("every manifest output except the evidence itself") selects
// on it, so a review figure is never asked to carry a verdict about itself.
//
// # Meta keys
//
// `assertManifest`'s `checkKeys` rejects any meta key matching `/time|date|mtime|stamp/i`,
// because that is where a clock hides. So no `renderedAt`, no `stampCount`. Nothing here needs
// one: a figure is identified by its path and described by its measurements.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { assert } from '../lib/assert.mjs';
import { SONG_ORDER } from '../artgen/palettes.mjs';
import { sha256File } from '../lib/manifest.mjs';
import {
  REVIEW_MATTE,
  assertFigureDrawn,
  renderAtlasSheet,
  renderSheet,
  renderSpectrum,
  renderWaveform,
} from './render.mjs';

// The audio the packet covers, in listening order: the four songs, then the menu loop. The loop
// is included because `asset-review.md` asks a person to play it five times in a row and listen
// for the seam — and a seam is much easier to see in a waveform than to describe in words.
export const REVIEW_AUDIO = Object.freeze([
  { id: 'neon-skyline', source: 'audio/songs/neon-skyline.m4a', label: 'Neon Skyline', colour: '#ff2d78' },
  { id: 'bloom-theory', source: 'audio/songs/bloom-theory.m4a', label: 'Bloom Theory', colour: '#a66bff' },
  { id: 'overclock', source: 'audio/songs/overclock.m4a', label: 'Overclock', colour: '#9dff3d' },
  { id: 'pixel-heart', source: 'audio/songs/pixel-heart.m4a', label: 'Pixel Heart', colour: '#ff4d9d' },
  { id: 'menu-loop', source: 'audio/menu/menu-loop.m4a', label: 'Menu BGM loop', colour: '#35e0d0' },
]);

// The icon sheet's contents, in the order a reviewer should look at them: the two currency
// items, then the three stamps escalating (Results picks one of these), then the three badges.
// Named explicitly rather than globbed, so a new icon does not silently join a sheet nobody
// re-read.
export const REVIEW_ICONS = Object.freeze([
  'img/icons/coin.png',
  'img/icons/item.png',
  'img/icons/stamp-clear.png',
  'img/icons/stamp-full-combo.png',
  'img/icons/stamp-all-perfect.png',
  'img/icons/badge-bronze.png',
  'img/icons/badge-silver.png',
  'img/icons/badge-gold.png',
]);

// Song order, asserted against the palette so the packet cannot quietly cover three songs.
assert(
  REVIEW_AUDIO.filter(entry => SONG_ORDER.includes(entry.id)).length === SONG_ORDER.length,
  'tools/review/steps.mjs',
  `the review packet covers ${REVIEW_AUDIO.filter(entry => SONG_ORDER.includes(entry.id)).length} of the ` +
    `${SONG_ORDER.length} songs in SONG_ORDER — a packet that skips a song asks a person to judge an incomplete set`,
);

// One self-delivering step. `render` writes its single output into `outDir` and returns the
// output record plus the summary the build prints.
//
// `meta` may be an object or a function of the measured figure. The atlas sheet needs the
// second form: its grid (rows, columns, cell size) is a property of the sheet it just cropped,
// and declaring it here meant a hand-written `rows: 2` that went stale the moment the atlas
// gained two rows — a false claim in the manifest, about an asset whose whole point is that
// nothing about it is hand-maintained.
function figureStep({ id, kind, outputPath, assetPath, meta, draw, summary }) {
  return {
    id,
    kind,
    outputPath,
    declaredPaths: [outputPath],

    render({ tempDir, outDir }) {
      const outFile = path.join(outDir, outputPath);
      const measured = draw({ outFile, tempDir, assetPath });

      // The readability gate, on the delivered bytes: a figure that is a flat field is a broken
      // figure. Measured here rather than inside each `draw` so every figure kind is gated by
      // one call, and so the numbers reach the manifest.
      const drawn = assertFigureDrawn(outFile, assetPath);

      // Delivery is already in `outDir`; the hash is taken from the delivered file so what the
      // manifest records is what is on disk, not what the renderer believed it wrote.
      const sha256 = sha256File(outFile);
      assert(
        sha256 === measured.sha256,
        assetPath,
        'the figure on disk does not hash to what the renderer reported — something rewrote it between measure and delivery',
      );

      return {
        outputs: [
          {
            path: outputPath,
            bytes: measured.bytes,
            sha256,
            kind,
            meta: {
              width: measured.width,
              height: measured.height,
              bitDepth: measured.bitDepth,
              colourType: measured.colourType,
              mean: drawn.mean,
              standardDeviation: drawn.standardDeviation,
              matte: REVIEW_MATTE,
              ...(typeof meta === 'function' ? meta(measured) : meta),
            },
          },
        ],
        measured: { ...measured, ...drawn },
        // `mean` and `standardDeviation` are what the build's print branch keys on to recognise a
        // raster (it tests for a width and a mean, not for a kind), so they must be in the summary.
        summary: { ...summary, ...measured, ...drawn },
      };
    },
  };
}

// The whole packet: five waveforms, five spectrograms, four contact sheets.
export function reviewSteps() {
  const steps = [];

  for (const entry of REVIEW_AUDIO) {
    steps.push(
      figureStep({
        id: `review/audio/${entry.id}/waveform`,
        kind: 'review-waveform',
        outputPath: `review/waveform-${entry.id}.png`,
        assetPath: `lyra/assets/review/waveform-${entry.id}.png`,
        meta: {
          figure: 'waveform',
          audio: entry.source,
          title: entry.label,
          // Recorded so a reader of the manifest knows the picture is a whole-file view rather
          // than a window: a waveform cropped to 30 s would look like a complete song.
          scope: 'whole file',
        },
        // Inputs are read out of the committed tree; see this file's header for why.
        draw: ({ outFile, tempDir, assetPath }) =>
          renderWaveform({
            audioFile: assetFile(entry.source),
            outFile,
            tempDir,
            assetPath,
            colour: entry.colour,
          }),
        summary: { title: entry.label },
      }),
    );

    steps.push(
      figureStep({
        id: `review/audio/${entry.id}/spectrum`,
        kind: 'review-spectrum',
        outputPath: `review/spectrum-${entry.id}.png`,
        assetPath: `lyra/assets/review/spectrum-${entry.id}.png`,
        meta: {
          figure: 'spectrum',
          audio: entry.source,
          title: entry.label,
          scale: 'log',
          legend: false,
          // The dB scale the picture does not draw. `legend=0` for the two measured reasons in
          // `render.mjs`, so the reading is stated here and in `review.md` instead.
          note: 'log frequency axis, lowest band at the bottom; colour is level in dB, quiet dark to loud bright',
        },
        draw: ({ outFile, tempDir, assetPath }) =>
          renderSpectrum({
            audioFile: assetFile(entry.source),
            outFile,
            tempDir,
            assetPath,
          }),
        summary: { title: entry.label },
      }),
    );
  }

  // The four contact sheets. Each names its inputs so the sheet is a reviewed list rather than a
  // directory listing — "the four jackets" is a claim about which four.
  steps.push(
    figureStep({
      id: 'review/sheet/jackets',
      kind: 'review-sheet',
      outputPath: 'review/sheet-jackets.png',
      assetPath: 'lyra/assets/review/sheet-jackets.png',
      meta: { figure: 'sheet', label: 'jackets', tileCount: SONG_ORDER.length, order: 'SONG_ORDER' },
      draw: ({ outFile, tempDir, assetPath }) =>
        renderSheet({
          label: 'jackets',
          inputs: SONG_ORDER.map(song => assetFile(`img/jackets/${song}.png`)),
          outFile,
          tempDir,
          assetPath,
        }),
      summary: { title: 'four jackets' },
    }),
  );

  steps.push(
    figureStep({
      id: 'review/sheet/backgrounds',
      kind: 'review-sheet',
      outputPath: 'review/sheet-backgrounds.png',
      assetPath: 'lyra/assets/review/sheet-backgrounds.png',
      meta: { figure: 'sheet', label: 'backgrounds', tileCount: SONG_ORDER.length, order: 'SONG_ORDER' },
      draw: ({ outFile, tempDir, assetPath }) =>
        renderSheet({
          label: 'backgrounds',
          inputs: SONG_ORDER.map(song => assetFile(`img/bg/${song}.png`)),
          outFile,
          tempDir,
          assetPath,
        }),
      summary: { title: 'four backgrounds' },
    }),
  );

  steps.push(
    figureStep({
      id: 'review/sheet/atlas',
      kind: 'review-sheet',
      outputPath: 'review/sheet-atlas.png',
      assetPath: 'lyra/assets/review/sheet-atlas.png',
      meta: measured => ({
        figure: 'sheet',
        label: 'atlas',
        // Taken from the crop, not typed: `renderAtlasSheet` measures these off the map it read
        // and the rows it actually cropped, so the manifest cannot claim a grid the figure does
        // not show.
        rows: measured.rows,
        columns: measured.columns,
        cellSize: measured.cellSize,
      }),
      draw: ({ outFile, tempDir, assetPath }) =>
        renderAtlasSheet({
          atlasFile: assetFile('img/atlas/note-skins.png'),
          mapFile: assetFile('img/atlas/note-skins.json'),
          outFile,
          tempDir,
          assetPath,
        }),
      summary: { title: 'note atlas, one row per skin' },
    }),
  );

  steps.push(
    figureStep({
      id: 'review/sheet/icons',
      kind: 'review-sheet',
      outputPath: 'review/sheet-icons.png',
      assetPath: 'lyra/assets/review/sheet-icons.png',
      meta: { figure: 'sheet', label: 'icons', tileCount: REVIEW_ICONS.length },
      draw: ({ outFile, tempDir, assetPath }) =>
        renderSheet({
          label: 'icons',
          inputs: REVIEW_ICONS.map(icon => assetFile(icon)),
          outFile,
          tempDir,
          assetPath,
        }),
      summary: { title: 'coin, item, three stamps, three badges' },
    }),
  );

  return steps;
}

// A committed asset, resolved from *this module's own location* and never from the caller's
// output directory. That distinction is the whole point: during `--check` a step renders into a
// scratch directory, so resolving an input relative to `outDir` would look for the song inside
// the scratch tree, where it does not exist. The decision this file's header defends is "a
// figure's input is the committed tree", and computing the path from `import.meta.url` is what
// makes that true in both modes rather than only during a build.
const ASSETS_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../lyra/assets');

function assetFile(relative) {
  return path.join(ASSETS_ROOT, relative);
}

// Reads a JSON output from the committed tree, for the row builder. Kept here so the same
// root-resolution rule is stated once.
export function readAssetJson(relative) {
  return JSON.parse(readFileSync(assetFile(relative), 'utf8'));
}
