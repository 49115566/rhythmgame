// The review packet's renderer: waveform, spectrogram and contact sheet, all measured.
//
// # What this produces, and for whom
//
// The phase plan's last act is "listen to and look at the output". A person cannot listen to
// an `.m4a` in a build log, and cannot see four jackets side by side by opening four files, so
// this module turns the shipped bytes into something a reviewer can actually take in:
//
//   per song   a `showwavespic` waveform — where the energy is, where the BREAK is, whether
//              the seams are clean at a glance
//   per song   a `showspectrumpic` spectrogram — the spectrum over time, which is what shows
//              a section that is a copy of the one before it, and is the only way to see the
//              four genres actually differ rather than merely measuring differently
//   four times one `montage` contact sheet — jackets, backgrounds, the atlas, the icons
//
// # The determinism finding that shaped this file
//
// ffmpeg's own PNG output is not the pipeline's PNG shape. Measured on this machine, twice per
// figure, 1.1 s apart:
//
//   | figure                 | ffmpeg's chunks             | byte-stable |
//   |------------------------|-----------------------------|-------------|
//   | showwavespic           | IHDR tRNS IDAT IEND         | yes         |
//   | showspectrumpic        | IHDR pHYs IDAT×N IEND       | yes         |
//   | montage (2×2 jackets)  | IHDR cHRM bKGD IDAT IEND    | yes         |
//
// So the bytes are stable but each tool emits ancillary chunks, and `assertPngStructure` in
// `artgen/render.mjs` requires `IHDR IDAT… IEND` and nothing else. Routing every figure through
// `convert … -background … -alpha remove -alpha off -strip -depth 8 PNG24:` re-normalises it:
// measured after that pass, all three are `IHDR IDAT IEND` and still byte-identical across
// runs. The `-alpha remove` is what clears `tRNS` (the waveform is drawn with a transparent
// background) and the `PNG24:` prefix is what keeps ImageMagick from palette-reducing a
// low-colour sheet — the same trap `render.mjs` documents.
//
// That is why nothing here writes ffmpeg's or montage's output directly: the first pass goes to
// a scratch file and the second pass delivers.
//
// # `legend=0`, deliberately
//
// `showspectrumpic` can draw a dB scale with `legend=1`, and the phase plan's first sketch
// wanted it. It is off for two measured reasons: the legend bakes type through ffmpeg's own
// font lookup, which is the same environment-dependent cliff this pipeline bans from every
// raster, and it costs ~200 KB per figure (675 KB at 1024×512 with the legend against 477 KB
// without, measured). The scale is stated in the table in `review.md` instead, where a person
// reads it beside the picture.

import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { AssetAssertionError, assert, assertEqual } from '../lib/assert.mjs';
import { requireTools, spawnTool } from '../lib/exec.mjs';
import { sha256File } from '../lib/manifest.mjs';
import { decodePng } from '../lib/png.mjs';
import { assertPngStructure, readPngChunks } from '../artgen/render.mjs';

// The tools a review figure needs. `montage` is ImageMagick's, like `convert`, but it is a
// separate binary and gets its own preflight entry — a machine with `convert` and no
// `montage` should say so by name.
export const REVIEW_TOOLS = Object.freeze(['ffmpeg', 'convert', 'montage']);

// The figure sizes, chosen against the plan's 15 MB budget rather than for looks.
//
// Measured per figure at these sizes on this machine, after normalisation:
//
//   waveform      1200×320   7.5 KB   (a waveform is mostly flat background; it compresses hard)
//   spectrogram    800×256  303 KB   (measured 245 KB at 640×256, 301 KB at 720×288, 564 KB at 960×400)
//   jackets sheet  760×760  332 KB   at 300 px tiles, 374 KB at 320, 2.7 MB at full 1600 px
//   backgrounds    1130×506 251 KB   at 560×233 tiles
//   atlas sheet   1280×1024 133 KB   (four 1280×256 skin rows, so each skin is one row)
//   icons sheet    568×288   75 KB   at 128×128 tiles
//
// Five spectrograms is the budget risk: at 800×256 the five cost ~1.5 MB, which is the largest
// single line item in the packet and still leaves the tree under budget. The plan's own sketch
// (1024×512 with a legend) would have cost ~3.3 MB for the spectrograms alone.
export const WAVEFORM = Object.freeze({ width: 1200, height: 320 });
export const SPECTRUM = Object.freeze({ width: 800, height: 256 });
export const SHEET_GEOMETRY = Object.freeze({
  jackets: { tile: '300x300+6+6', columns: 2 },
  backgrounds: { tile: '560x233+5+5', columns: 2 },
  atlas: null,
  icons: { tile: '128x128+8+8', columns: 4 },
});

// The matte every figure is flattened onto. It is the palette's `BASE.void`, the same value
// `render.mjs#ALPHA_MATTE` composites a note over, so the review packet and the game present
// the art against the same ground.
export const REVIEW_MATTE = '#0d0a16';

// A sheet's byte cap. Its job is to catch a pathological render — a full-size jacket sheet is
// 2.7 MB — not to force a composition, and the manifest's total is the real budget gate.
const SHEET_MAX_BYTES = 900 * 1024;

// ---------------------------------------------------------------------------
// The normalising pass
// ---------------------------------------------------------------------------

// One place for the flag set, so a waveform and a contact sheet cannot drift into different
// PNG shapes. `-alpha remove -alpha off` flattens transparency (which is what clears `tRNS`),
// `-strip` drops profiles and comments, `PNG24:` forces truecolour with no alpha.
function normalise(rawFile, outFile) {
  mkdirSync(path.dirname(outFile), { recursive: true });
  spawnTool('convert', [
    rawFile,
    '-background',
    REVIEW_MATTE,
    '-alpha',
    'remove',
    '-alpha',
    'off',
    '-strip',
    '-depth',
    '8',
    `PNG24:${outFile}`,
  ]);
}

// Measures a delivered figure: structure (the pipeline invariant), dimensions, bytes and hash.
// The dimensions are asserted by the caller against what it asked for, because "the picture is
// the size I requested" is the one thing a figure can silently get wrong.
function measureFigure(file, assetPath) {
  const parsed = readPngChunks(file);
  assertPngStructure(parsed, assetPath);
  assertEqual(parsed.header.bitDepth, 8, assetPath, 'bit depth');
  assertEqual(
    parsed.header.colourType,
    2,
    assetPath,
    'colour type (0 grey, 2 truecolour, 3 palette, 6 RGBA) — a review figure is an opaque PNG, and a ' +
      'palette here means ImageMagick reduced it',
  );
  const bytes = statSync(file).size;
  assert(
    bytes <= SHEET_MAX_BYTES,
    assetPath,
    `figure is ${bytes} bytes, above the ${SHEET_MAX_BYTES}-byte cap — a full-size montage (2.7 MB) is ` +
      'the failure this catches; shrink the tiles rather than raising the cap without measuring',
  );
  return {
    width: parsed.header.width,
    height: parsed.header.height,
    bitDepth: parsed.header.bitDepth,
    colourType: parsed.header.colourType,
    chunks: [...new Set(parsed.chunks)],
    bytes,
    sha256: sha256File(file),
  };
}

// ---------------------------------------------------------------------------
// The audio figures
// ---------------------------------------------------------------------------

// A song's waveform. `split_channels=0` mixes to one trace rather than two, which halves the
// ink and reads better at 320 px tall; the colour is the neon accent so the five figures are
// distinguishable side by side.
export function renderWaveform({ audioFile, outFile, tempDir, assetPath, colour = '#35e0d0' }) {
  requireTools(REVIEW_TOOLS);
  mkdirSync(tempDir, { recursive: true });
  const rawFile = path.join(tempDir, `${path.basename(outFile, '.png')}-wave-raw.png`);

  try {
    spawnTool('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-y',
      '-i',
      audioFile,
      '-filter_complex',
      `showwavespic=s=${WAVEFORM.width}x${WAVEFORM.height}:split_channels=0:colors=${colour}`,
      '-frames:v',
      '1',
      rawFile,
    ]);
    normalise(rawFile, outFile);
    const measured = measureFigure(outFile, assetPath);
    assertEqual(measured.width, WAVEFORM.width, assetPath, 'waveform width');
    assertEqual(measured.height, WAVEFORM.height, assetPath, 'waveform height');
    return { ...measured, figure: 'waveform', source: audioFile };
  } finally {
    rmSync(rawFile, { force: true });
  }
}

// A song's spectrogram. `scale=log` because a linear frequency axis puts everything below 1 kHz
// in the bottom eighth of the picture, which is where the kick and the bass live — the two
// things a listener checks first. No legend: see this file's header.
export function renderSpectrum({ audioFile, outFile, tempDir, assetPath }) {
  requireTools(REVIEW_TOOLS);
  mkdirSync(tempDir, { recursive: true });
  const rawFile = path.join(tempDir, `${path.basename(outFile, '.png')}-spec-raw.png`);

  try {
    spawnTool('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-y',
      '-i',
      audioFile,
      '-filter_complex',
      `showspectrumpic=s=${SPECTRUM.width}x${SPECTRUM.height}:legend=0:scale=log`,
      '-frames:v',
      '1',
      rawFile,
    ]);
    normalise(rawFile, outFile);
    const measured = measureFigure(outFile, assetPath);
    assertEqual(measured.width, SPECTRUM.width, assetPath, 'spectrogram width');
    assertEqual(measured.height, SPECTRUM.height, assetPath, 'spectrogram height');
    return { ...measured, figure: 'spectrum', source: audioFile, scale: 'log', legend: false };
  } finally {
    rmSync(rawFile, { force: true });
  }
}

// ---------------------------------------------------------------------------
// The contact sheets
// ---------------------------------------------------------------------------

// A montage sheet. Each input is passed as-is and the geometry decides the tile, so the sheet's
// own size is measured rather than predicted — `montage` rounds a tile against the aspect of
// its sources, and predicting it would be a second source of truth.
export function renderSheet({ label, inputs, outFile, tempDir, assetPath }) {
  requireTools(REVIEW_TOOLS);
  if (!Array.isArray(inputs) || inputs.length === 0) {
    throw new AssetAssertionError(assetPath, 'a contact sheet needs at least one image');
  }
  mkdirSync(tempDir, { recursive: true });
  const rawFile = path.join(tempDir, `${path.basename(outFile, '.png')}-sheet-raw.png`);

  const geometry = SHEET_GEOMETRY[label];
  const tile = geometry ? ['-tile', `${geometry.columns}x${Math.ceil(inputs.length / geometry.columns)}`, '-geometry', geometry.tile] : [];

  try {
    spawnTool('montage', [
      ...inputs,
      ...tile,
      '-background',
      REVIEW_MATTE,
      '-strip',
      '-depth',
      '8',
      `PNG24:${rawFile}`,
    ]);
    normalise(rawFile, outFile);
    const measured = measureFigure(outFile, assetPath);
    return {
      ...measured,
      figure: 'sheet',
      label,
      tileCount: inputs.length,
      sources: inputs.map(input => path.basename(input)),
      geometry: geometry ? geometry.tile : null,
    };
  } finally {
    rmSync(rawFile, { force: true });
  }
}

// The atlas is the one sheet that is cropped rather than tiled, and the crop direction is a
// measured fact rather than a reading of the layout code: `note-skins.json` says `columns: 5,
// rows: 4`, and the sheet is 1280×1024 with 256 px cells, so a **skin is one 1280×256 row** — not
// a 320×1024 column. Asserting the row geometry here means a crop that showed half of each skin
// fails instead of shipping a misleading picture. Nothing about the grid is typed into this
// function: rows, columns and the cell size all come off the map, so the fourth skin made the
// figure taller without a second edit.
export function renderAtlasSheet({ atlasFile, mapFile, outFile, tempDir, assetPath }) {
  requireTools(REVIEW_TOOLS);
  const map = JSON.parse(readFileSync(mapFile, 'utf8'));
  assertEqual(map.cellSize, 256, assetPath, 'atlas cell size');
  assert(map.rows >= 1 && map.columns >= 1, assetPath, 'the atlas map declares no grid');

  const sheetWidth = map.cellSize * map.columns;
  const rowHeight = map.cellSize;
  assertEqual(sheetWidth, map.width, assetPath, 'atlas width is cellSize × columns');
  assertEqual(rowHeight * map.rows, map.height, assetPath, 'atlas height is cellSize × rows');

  mkdirSync(tempDir, { recursive: true });
  const rows = [];
  try {
    for (let row = 0; row < map.rows; row += 1) {
      const rowFile = path.join(tempDir, `${path.basename(outFile, '.png')}-row${row}.png`);
      // Crop first, flat afterwards: the atlas is RGBA and cropping an alpha image then
      // flattening it keeps the transparency handled in one place.
      spawnTool('convert', [
        atlasFile,
        '-crop',
        `${sheetWidth}x${rowHeight}+0+${row * rowHeight}`,
        '+repage',
        '-background',
        REVIEW_MATTE,
        '-alpha',
        'remove',
        '-alpha',
        'off',
        '-strip',
        '-depth',
        '8',
        `PNG24:${rowFile}`,
      ]);
      rows.push(rowFile);
    }

    const rawFile = path.join(tempDir, `${path.basename(outFile, '.png')}-sheet-raw.png`);
    spawnTool('montage', [
      ...rows,
      '-tile',
      `1x${rows.length}`,
      '-geometry',
      '+0+0',
      '-background',
      REVIEW_MATTE,
      '-strip',
      '-depth',
      '8',
      `PNG24:${rawFile}`,
    ]);
    normalise(rawFile, outFile);
    rmSync(rawFile, { force: true });

    const measured = measureFigure(outFile, assetPath);
    assertEqual(measured.width, sheetWidth, assetPath, 'atlas sheet width');
    assertEqual(measured.height, map.height, assetPath, 'atlas sheet height');
    // The sheet is the atlas itself, flattened — so its pixel count must be the atlas's, and a
    // crop that took one column instead of one row cannot pass this.
    assertEqual(measured.width * measured.height, map.width * map.height, assetPath, 'atlas sheet area');
    return {
      ...measured,
      figure: 'sheet',
      label: 'atlas',
      tileCount: map.rows,
      rows: map.rows,
      columns: map.columns,
      cellSize: map.cellSize,
      skinOrder: Object.keys(map.skins),
    };
  } finally {
    for (const rowFile of rows) rmSync(rowFile, { force: true });
  }
}

// ---------------------------------------------------------------------------
// A figure is a PNG somebody will look at, so it must be readable
// ---------------------------------------------------------------------------

// A figure that is a flat field is a broken figure: ffmpeg failed silently, or the montage got
// one tile instead of four. The measurement is the canvas's own mean and standard deviation,
// taken from the decoded bytes rather than from ImageMagick's statistics, so the check reads the
// file that ships.
//
// The floors are low on purpose. A waveform on a dark ground is legitimately quiet — measured
// mean 0.055, sd 0.075 at 1200×320 — and the question here is only "did anything draw".
export const MIN_FIGURE_SD = 0.01;

export function assertFigureDrawn(file, assetPath) {
  const png = decodePng(readFileSync(file), assetPath);
  const stride = png.channels;
  let sum = 0;
  let sumSquares = 0;
  const count = png.width * png.height;
  for (let i = 0; i < count; i += 1) {
    const offset = i * stride;
    // Luminance, not the mean of the three channels: a figure is read for its dark/light
    // structure, and a blue trace on black has a low channel mean and a normal luminance spread.
    const value = (0.2126 * png.pixels[offset] + 0.7152 * png.pixels[offset + 1] + 0.0722 * png.pixels[offset + 2]) / 255;
    sum += value;
    sumSquares += value * value;
  }
  const mean = sum / count;
  const variance = Math.max(0, sumSquares / count - mean * mean);
  const sd = Math.sqrt(variance);
  assert(
    sd >= MIN_FIGURE_SD,
    assetPath,
    `figure standard deviation is ${sd.toFixed(4)}, below the ${MIN_FIGURE_SD} floor — it is a flat field, ` +
      'so the render produced nothing to look at (a blank canvas measures 0.0000)',
  );
  return { mean: Math.round(mean * 10000) / 10000, standardDeviation: Math.round(sd * 10000) / 10000 };
}

// Writes a figure into the tree. Kept here rather than in the step so the "render, measure,
// then deliver" order is the same for every figure kind.
export function deliverFigure({ file, assetPath, measure }) {
  const drawn = assertFigureDrawn(file, assetPath);
  const bytes = statSync(file).size;
  return {
    path: assetPath,
    bytes,
    sha256: sha256File(file),
    ...measure,
    ...drawn,
  };
}
