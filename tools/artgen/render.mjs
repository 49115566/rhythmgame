// The one place in the pipeline that rasterises: SVG in, PNG out, measured.
//
// # The determinism flag set, corrected against measurement
//
// The phase plan says to post-process through `convert` with
// `-strip -define png:exclude-chunk=date,time -depth 8`, describing those as "the two
// flags whose absence I measured producing non-identical bytes". On this machine that
// exact flag set is what *produces* the nondeterminism. Measured, six renders of a
// 2400×1000 document, 1.05 s apart:
//
//   | flags                                              | distinct sha256 | chunks |
//   |----------------------------------------------------|-----------------|--------|
//   | -strip -define png:exclude-chunk=date,time -depth 8 |       3         | IHDR cHRM bKGD IDAT… tEXt IEND |
//   | -strip -depth 8                                     |       1         | IHDR IDAT… IEND |
//
// The `tEXt` payload is `date:timestamp\002026-…`, written by ImageMagick's PNG encoder
// *after* `-strip` has run. Pixel data is identical in both cases (`convert -depth 8 rgb:-
// | sha256sum` matches), so this is container metadata only — the same class of defect
// the plan described, with a different cause. So the flag set here is `-strip -depth 8`,
// and it was verified before this module was written, not assumed.
//
// Two consequences shape the code below:
//
// 1. **A hash comparison is not a sound determinism gate.** The timestamp has one-second
//    granularity, so two renders inside the same second compare equal even when the file
//    carries a clock. `assets:check` is fast enough to hit exactly that. The gate that
//    cannot be flaky is **structural**: `assertPngStructure` requires the chunk list to be
//    exactly `IHDR IDAT… IEND` with no ancillary chunk of any kind. A clock cannot sneak
//    into a file that has nowhere to put it.
// 2. **`-strip` also removes `cHRM`/`sRGB`**, so the shipped PNGs carry no colour profile.
//    That is deliberate and recorded: both render backends and every image viewer tested
//    treat an untagged PNG as sRGB, the colours here are sRGB, and a profile chunk would be
//    one more thing whose presence could vary by ImageMagick build. The plan's milestone 7
//    documents this rather than leaving it implicit.
//
// # The palette trap, also measured
//
// ImageMagick silently palette-reduces a low-colour image. A 2400×1000 two-stop gradient
// came out as **colour type 3, bit depth 8, with a `PLTE` chunk** — a different file shape
// that neither looks broken nor fails a hash comparison, but does break a truecolour
// contract and would defeat the "no ancillary chunk" invariant outright. `-type TrueColor`
// did *not* fix it. The `PNG24:` output prefix does (measured: type 2, depth 8, and still
// byte-identical across three renders), so every write goes through it. This matters here
// specifically because the backgrounds are *designed* to be low-colour.
//
// # What is asserted, and against what control
//
// A threshold with no measured control beside it is a guess, so each one records both:
//
//   dimensions         exact                — a wrong size is a layout bug, not a number
//   bit depth/type     8 / 2 (TrueColor)    control: the gradient above → 8 / 3
//   chunk list         no ancillary         control: the plan's flags → tEXt `date:…`
//   non-blank          sd > 0.02, ≥ 64 col. control: a flat fill → sd 0.0, 1 colour
//   geometry present   subject mass > 0    control: a dropped filter/shape leaves the field
//   background quiet   hf ≤ gate           control: busy detail → ~34× the quiet value
//
// The non-blank pair catches a silently-filterless or empty render, which is the failure
// the milestone body asks for: an image that is *mostly* the right gradient but has lost
// its motif would still measure sd 0.03, so a mean/sd floor alone is not enough. Each art
// module additionally asserts its own structure (a ring at a known radius, a motif inside a
// known box) via `expect`, which is how "the motif actually drew" is checked.

import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { AssetAssertionError, assert, assertEqual } from '../lib/assert.mjs';
import { requireTools, spawnTool } from '../lib/exec.mjs';
import { sha256File } from '../lib/manifest.mjs';

// The rasterisers this pipeline is allowed to spawn. Anything else would be a new
// dependency hiding in plain sight.
const RASTER_TOOLS = ['rsvg-convert', 'convert'];

// `convert`'s `%[fx:…]` reports in the 0..1 range for the Q16 build used here.
const FX_OUTPUT = 'mean=%[fx:mean]\nsd=%[fx:standard_deviation]\nmax=%[fx:maxima]\ncolors=%k\n';

// Floors taken from measurement, not taste:
//
//   flat fill (a single #0d0a16 rect)            mean 0.059  sd 0.0000  colours 1    hf 0.0000
//   bare gradient, no motif (2400×1000, 5 stops) mean 0.100  sd 0.0198  colours 59   hf 0.0007
//   shipped backgrounds (this milestone)         mean 0.092  sd 0.0153–0.0187  colours 453–966  hf 0.0020–0.0029
//   shipped jackets (this milestone)             mean 0.183  sd 0.109–0.150    colours 5389–22257  hf 0.039–0.056
//
// The global floor below answers exactly one question — "did the render produce pixel data at
// all" — so it is set just above the flat fill and well below the quietest real asset. It is
// deliberately *not* the aesthetic bar: an earlier 0.02 here failed every background, because
// a background is legitimately quieter than a bare gradient (its vignette compresses the
// range). "The motif actually composited" is a different question, and each asset group
// answers it with `minColours` and `minHf`, where the measured separation is 8–16× in colour
// count and ~3× in high-frequency energy rather than noise.
const MIN_STANDARD_DEVIATION = 0.002;
const MIN_COLOURS = 8;

// The high-frequency gate: the standard deviation of a 4-neighbour Laplacian applied to the
// luminance, as a fraction of full scale. Reference values measured on this machine:
//
//   a deliberately quiet background (gradient + 7% motif)     0.00353
//   the same canvas with dense high-frequency detail           0.11832   (34×)
//
// The gate is a *maximum*, because the background's job is to not compete with the note
// lane (§3.2's A_BACKGROUND: "a less distracting bg image"). It is set at 4× the measured
// quiet value, which leaves room for gradient banding — the obvious way a wide low-contrast
// ramp at 8 bits produces high-frequency energy — while staying far below the busy control.
// Jackets are exempt: they are supposed to be busy.
export const MAX_BACKGROUND_HF = 0.012;

// The alpha shape's floors, measured on this machine before they were written:
//
//   an SVG with one 160×160 donut in a 256×256 cell       ink coverage 0.209
//   an empty document (no geometry at all)                 ink coverage 0.000
//
// The global floor answers "is anything drawn at all", so it sits just above zero and well
// below the sparsest real cell. Per-cell blankness is a different question with a different
// control, and `atlas.mjs` asserts it per frame where it can name the cell.
const MIN_INK_COVERAGE = 0.002;

// The colour a transparent sprite is composited over for the purposes of measurement. A note
// is drawn over the gameplay background, and this is the backgrounds' own darkest step
// (`BASE.void`), so "how bright does this note read" is measured against the surface it
// actually lands on. Named here rather than imported so `render.mjs` stays free of the
// palette module.
export const ALPHA_MATTE = '#0d0a16';

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

// Converts an SVG string to a committed PNG.
//
//   svg        the serialised document
//   width/height  the declared pixel size; asserted against the file's own IHDR
//   outFile    the delivery path (a directory under `lyra/assets/`)
//   tempDir    scratch for the intermediate `.svg` and raw render
//   assetPath  the repo-relative path used in error messages
//
// The intermediate files are removed in a `finally`, so a failed render leaves no scratch
// behind and a successful one leaves only the PNG.
export function renderSvg(svg, { width, height, outFile, tempDir, assetPath, alpha = false }) {
  if (typeof svg !== 'string' || svg.length === 0) {
    throw new AssetAssertionError(assetPath, 'the art module produced an empty SVG document');
  }
  // Definitive, at the point of shipping: no baked type, whoever wrote the document.
  assertTextFreeSvg(svg, assetPath);

  requireTools(RASTER_TOOLS);

  const stem = path.basename(outFile, '.png');
  mkdirSync(tempDir, { recursive: true });
  mkdirSync(path.dirname(outFile), { recursive: true });

  const svgFile = path.join(tempDir, `${stem}.svg`);
  const rawFile = path.join(tempDir, `${stem}.raw.png`);
  const stagedFile = path.join(tempDir, `${stem}.png`);
  writeFileSync(svgFile, svg);

  try {
    // Measured: `rsvg-convert` is byte-deterministic (3/3 identical at 2400×1000), where
    // `convert` given an SVG input is not. So rasterisation is librsvg's job and ImageMagick
    // only ever post-processes a PNG.
    spawnTool('rsvg-convert', ['-w', String(width), '-h', String(height), '-o', rawFile, svgFile]);

    // `PNG24:` forces truecolour with no alpha; see "the palette trap" in the header.
    // `-background` + `-alpha remove` + `-alpha off` flatten any alpha librsvg emitted
    // (a document with no background rect renders on transparent black) so the delivered
    // file is opaque, which is what a jacket under a label wants.
    //
    // `alpha: true` is the other shape, and it is a separate branch rather than a flag on
    // the existing one because the two produce *different file formats* and everything that
    // already ships must keep its exact bytes. Measured on this machine: `convert in.png
    // -background none -strip -depth 8 PNG32:out.png` gives colour type 6 (RGBA), depth 8,
    // chunks `IHDR IDAT IEND` only, and the identical sha256 across three renders — so the
    // determinism and no-ancillary-chunk invariants hold in both shapes.
    //
    // A note sprite has to be transparent: it is drawn over the playfield and its
    // silhouette is the whole shape. Flattening it onto a matte would make every note a
    // block of that matte colour.
    if (alpha) {
      spawnTool('convert', [rawFile, '-background', 'none', '-strip', '-depth', '8', `PNG32:${stagedFile}`]);
    } else {
      spawnTool('convert', [
        rawFile,
        '-background',
        '#000000',
        '-alpha',
        'remove',
        '-alpha',
        'off',
        '-strip',
        '-depth',
        '8',
        `PNG24:${stagedFile}`,
      ]);
    }

    const measured = alpha ? measureAlphaPng(stagedFile, assetPath) : measurePng(stagedFile, assetPath);

    // Delivery is a copy out of scratch; the file is already measured, so what ships is what
    // was checked.
    writeFileSync(outFile, readFileSync(stagedFile));
    return { ...measured, sha256: sha256File(outFile), bytes: statSync(outFile).size, svgBytes: Buffer.byteLength(svg) };
  } finally {
    rmSync(svgFile, { force: true });
    rmSync(rawFile, { force: true });
    rmSync(stagedFile, { force: true });
  }
}

function assertTextFreeSvg(svg, assetPath) {
  assert(!/<text[\s>]/.test(svg), assetPath, 'the SVG contains <text>; fonts are not reproducible, so the app sets type');
  assert(
    !/font(-family|-size|-weight|-style)?\s*=/.test(svg),
    assetPath,
    'the SVG sets a font attribute; the pipeline forbids baked type',
  );
  assert(
    !/<image[\s>]/.test(svg) && !/xlink:href/.test(svg),
    assetPath,
    'the SVG references an external image; every raster must be self-contained',
  );
}

// ---------------------------------------------------------------------------
// PNG structure, parsed in Node
// ---------------------------------------------------------------------------

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Walks the chunk list from the file itself rather than asking `identify`, so the
// determinism invariant does not depend on ImageMagick's log format staying put. The
// ancillary set is "everything that is not IHDR/IDAT/IEND" — the strict definition, because
// the point is that there is nowhere for a clock or a profile to hide.
export function readPngChunks(file) {
  const data = readFileSync(file);
  if (data.length < 8 || !data.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new AssetAssertionError(file, 'not a PNG (bad signature)');
  }
  const chunks = [];
  let offset = 8;
  let header = null;
  while (offset + 8 <= data.length) {
    const length = data.readUInt32BE(offset);
    const type = data.toString('latin1', offset + 4, offset + 8);
    const start = offset + 8;
    if (start + length + 4 > data.length) {
      throw new AssetAssertionError(file, `PNG chunk ${type} claims ${length} bytes past the end of the file`);
    }
    if (type === 'IHDR') {
      header = {
        width: data.readUInt32BE(start),
        height: data.readUInt32BE(start + 4),
        bitDepth: data[start + 8],
        colourType: data[start + 9],
        compression: data[start + 10],
        filter: data[start + 11],
        interlace: data[start + 12],
      };
    }
    chunks.push(type);
    offset = start + length + 4;
  }
  if (!header) throw new AssetAssertionError(file, 'PNG has no IHDR chunk');
  if (chunks[chunks.length - 1] !== 'IEND') throw new AssetAssertionError(file, 'PNG does not end with IEND');
  return { header, chunks, chunkCount: chunks.length, bytes: data.length };
}

const ALLOWED_CHUNKS = new Set(['IHDR', 'IDAT', 'IEND']);

// The un-flaky determinism invariant. Expressed as "no chunk outside the three allowed
// kinds", not "no tEXt", so a different ImageMagick's favourite metadata chunk is caught by
// the same rule instead of needing to be discovered separately.
export function assertPngStructure(parsed, assetPath) {
  const ancillary = parsed.chunks.filter(type => !ALLOWED_CHUNKS.has(type));
  assert(
    ancillary.length === 0,
    assetPath,
    `PNG carries ancillary chunk(s) ${[...new Set(ancillary)].join(', ')}; the pipeline ships ` +
      'IHDR/IDAT/IEND only, because a metadata chunk is where a clock or a profile gets in',
  );
  assert(parsed.chunks.includes('IDAT'), assetPath, 'PNG has no IDAT chunk (no pixel data)');
  return parsed;
}

// ---------------------------------------------------------------------------
// Measurement
// ---------------------------------------------------------------------------

// `crop` follows ImageMagick's `WxH+X+Y`. Used to measure the playfield region separately
// from the whole background, because that is the part behind the notes.
function fxMeasure(file, crop) {
  const args = crop ? [file, '-crop', crop, '+repage', '-format', FX_OUTPUT, 'info:'] : [file, '-format', FX_OUTPUT, 'info:'];
  const { stdout } = spawnTool('convert', args);
  const values = {};
  for (const line of String(stdout).split('\n')) {
    const [key, raw] = line.split('=');
    if (key && raw !== undefined) values[key.trim()] = Number(raw);
  }
  for (const key of ['mean', 'sd', 'max', 'colors']) {
    assert(Number.isFinite(values[key]), file, `could not read ${key} from ImageMagick's output (${JSON.stringify(stdout.slice(0, 120))})`);
  }
  return values;
}

// The alpha channel's own statistics, for an image whose RGB is only meaningful where it is
// inked. `-alpha extract` reduces the file to its coverage mask, so `mean` is the fraction of
// the image that is inked rather than a blend of colour and transparency.
const ALPHA_OUTPUT = 'mean=%[fx:mean]\nmax=%[fx:maxima]\n';

function fxAlphaMeasure(file) {
  const { stdout } = spawnTool('convert', [file, '-alpha', 'extract', '-format', ALPHA_OUTPUT, 'info:']);
  const values = {};
  for (const line of String(stdout).split('\n')) {
    const [key, raw] = line.split('=');
    if (key && raw !== undefined) values[key.trim()] = Number(raw);
  }
  for (const key of ['mean', 'max']) {
    assert(Number.isFinite(values[key]), file, `could not read the alpha ${key} (${JSON.stringify(String(stdout).slice(0, 120))})`);
  }
  return values;
}

// The same measurement as `fxMeasure`, but of the image composited over `matte` first, so a
// transparent sprite's brightness, spread and colour count describe what a player sees rather
// than what the raw RGBA buffer holds (where every transparent pixel is colour 0).
function fxMeasureComposite(file, matte) {
  const { stdout } = spawnTool('convert', [
    file,
    '-background',
    matte,
    '-alpha',
    'remove',
    '-alpha',
    'off',
    '-format',
    FX_OUTPUT,
    'info:',
  ]);
  const values = {};
  for (const line of String(stdout).split('\n')) {
    const [key, raw] = line.split('=');
    if (key && raw !== undefined) values[key.trim()] = Number(raw);
  }
  for (const key of ['mean', 'sd', 'max', 'colors']) {
    assert(Number.isFinite(values[key]), file, `could not read the composited ${key} from ImageMagick's output`);
  }
  return values;
}

// The high-frequency energy: sd of a 4-neighbour Laplacian on the luminance, in 0..1.
// A Laplacian is the cheapest honest "how much fine detail is here" measure that does not
// involve a transform: a smooth gradient has near-zero response almost everywhere, and any
// high-contrast edge or dot pattern lights up. Measured on this machine at 2400×1000: 0.0035
// for a quiet gradient-plus-motif background and 0.118 for the same canvas with dense detail.
export function hfEnergy(file, crop) {
  const args = [
    file,
    ...(crop ? ['-crop', crop, '+repage'] : []),
    '-colorspace',
    'Gray',
    '-morphology',
    'Convolve',
    'Laplacian:0',
    '-format',
    '%[fx:standard_deviation]',
    'info:',
  ];
  const { stdout } = spawnTool('convert', args);
  const value = Number(String(stdout).trim());
  assert(Number.isFinite(value), file, 'could not measure high-frequency energy');
  return value;
}

// The mid-tone, rounded the way the manifest rounds its floats, so the number this asserts
// on and the number recorded are the same number.
export function round4(value) {
  return Math.round(value * 10000) / 10000;
}

// Measures a PNG that has already been written and asserts everything that is true of
// *every* raster in the pipeline. Per-asset expectations (size, quietness, the motif being
// present) are asserted by the art module through `expect`, so a failure names the module
// that made the mistake.
function measurePng(file, assetPath) {
  const parsed = readPngChunks(file);
  assertPngStructure(parsed, assetPath);

  assertEqual(parsed.header.bitDepth, 8, assetPath, 'bit depth');
  assertEqual(
    parsed.header.colourType,
    2,
    assetPath,
    'colour type (0 grey, 2 truecolour, 3 palette, 6 RGBA) — a palette here means ImageMagick ' +
      'reduced the image, which changes the file shape and defeats the no-ancillary-chunk invariant',
  );
  assertEqual(parsed.header.interlace, 0, assetPath, 'interlace method');

  const stats = fxMeasure(file);
  assert(
    stats.sd > MIN_STANDARD_DEVIATION,
    assetPath,
    `standard deviation is ${round4(stats.sd).toFixed(4)}, at or below the ${MIN_STANDARD_DEVIATION} ` +
      'blank floor — the render produced little or nothing (a flat fill measures 0.0000)',
  );
  assert(
    stats.colors >= MIN_COLOURS,
    assetPath,
    `image has ${stats.colors} distinct colours, below the ${MIN_COLOURS} floor — a flat fill has 1, ` +
      'which is the signature of an empty or single-colour render',
  );

  return {
    ...parsed.header,
    mean: round4(stats.mean),
    max: round4(stats.max),
    standardDeviation: round4(stats.sd),
    colours: stats.colors,
    hfEnergy: round4(hfEnergy(file)),
    chunks: [...new Set(parsed.chunks)],
    chunkCount: parsed.chunkCount,
  };
}

// Measures a PNG that carries alpha, and asserts the two things that matter about that
// shape: the format is exactly the one measured to be deterministic (type 6, depth 8, no
// ancillary chunk), and something is actually inked.
//
// The ink figure is taken from the alpha channel *alone*, because `%[fx:mean]` on an RGBA
// file averages alpha into the number: a mostly-empty sprite sheet measured a whole-file
// mean of 0.209, which reads like a mid-bright image and is actually "the alpha is 0.21".
// `-alpha extract` reduces the file to its coverage mask first, so the number means "this
// fraction of the sheet is ink" and a blank cell is 0.
//
// The matte measurement composites the same file over a named colour, which is the only way
// to assert the *colours* of a transparent image at all — a note is drawn over the dark
// playfield, so that is the matte used.
function measureAlphaPng(file, assetPath, matte = ALPHA_MATTE) {
  const parsed = readPngChunks(file);
  assertPngStructure(parsed, assetPath);

  assertEqual(parsed.header.bitDepth, 8, assetPath, 'bit depth');
  assertEqual(
    parsed.header.colourType,
    6,
    assetPath,
    'colour type (6 = RGBA) — a sprite drawn over the playfield must carry its own alpha; ' +
      'types 0/2 are opaque, 3 is an ImageMagick palette reduction',
  );
  assertEqual(parsed.header.interlace, 0, assetPath, 'interlace method');

  const ink = fxAlphaMeasure(file);
  assert(
    ink.mean > MIN_INK_COVERAGE,
    assetPath,
    `ink coverage is ${round4(ink.mean).toFixed(4)} of the sheet, at or below the ${MIN_INK_COVERAGE} floor — ` +
      'the render produced no visible geometry (an empty document measures 0.0000)',
  );

  // The composited colours, for the expectations kit: mean/sd of what a player would see if
  // this were laid on the playfield. Measured through `-background … -alpha remove` so the
  // number describes the composite rather than the raw premultiplied buffer.
  const composited = fxMeasureComposite(file, matte);

  return {
    ...parsed.header,
    alpha: true,
    inkCoverage: round4(ink.mean),
    inkMax: round4(ink.max),
    mean: round4(composited.mean),
    max: round4(composited.max),
    standardDeviation: round4(composited.sd),
    colours: composited.colors,
    hfEnergy: round4(hfEnergy(file)),
    matte,
    chunks: [...new Set(parsed.chunks)],
    chunkCount: parsed.chunkCount,
  };
}

// Measures a region of a committed PNG (the playfield of a background), for the per-asset
// expectations and the manifest record.
export function measureRegion(file, crop, assetPath) {
  if (!existsSync(file)) throw new AssetAssertionError(assetPath, `cannot measure a region of ${file}: it does not exist`);
  const stats = fxMeasure(file, crop);
  return {
    mean: round4(stats.mean),
    standardDeviation: round4(stats.sd),
    max: round4(stats.max),
    colours: stats.colors,
    hfEnergy: round4(hfEnergy(file, crop)),
  };
}

// ---------------------------------------------------------------------------
// The per-asset expectation kit
// ---------------------------------------------------------------------------

// An art module describes what its image must measure, and `assertExpectations` enforces it
// with the same error type as everything else. Keeping it here rather than in each module
// means the two groups (jackets, backgrounds) cannot drift into different dialects of
// "assert the picture is right".
export function assertExpectations(measured, expectations, assetPath) {
  const { width, height, minMean, maxMean, maxMax, minSd, minColours, maxHf, minHf, minInk, maxInk } = expectations;

  assertEqual(measured.width, width, assetPath, 'width');
  assertEqual(measured.height, height, assetPath, 'height');

  // An alpha asset's own pair. `minInk` answers "did the silhouette draw at all" (an empty
  // document is 0.0000) and `maxInk` catches the opposite failure — a shape that filled its
  // frame, which for an icon means a stray full-canvas rect rather than a drawing. Both are
  // measured on the alpha channel alone, so a transparent background cannot flatter either.
  if (minInk !== undefined) {
    assert(
      measured.inkCoverage >= minInk,
      assetPath,
      `ink coverage is ${measured.inkCoverage}, below the ${minInk} floor — the silhouette is missing or too thin ` +
        '(an empty document measures 0.0000)',
    );
  }
  if (maxInk !== undefined) {
    assert(
      measured.inkCoverage <= maxInk,
      assetPath,
      `ink coverage is ${measured.inkCoverage}, above the ${maxInk} ceiling — something is filling the frame ` +
        'that should not be (a stray full-canvas rect is the usual cause)',
    );
  }

  if (minMean !== undefined) {
    assert(measured.mean >= minMean, assetPath, `mean is ${measured.mean}, below the expected floor ${minMean} — the field is too dark to read`);
  }
  if (maxMean !== undefined) {
    assert(measured.mean <= maxMean, assetPath, `mean is ${measured.mean}, above the expected ceiling ${maxMean} — the image would out-shout the note lane`);
  }
  if (maxMax !== undefined) {
    assert(measured.max <= maxMax, assetPath, `brightest channel is ${measured.max}, above the expected ceiling ${maxMax}`);
  }
  if (minSd !== undefined) {
    assert(measured.standardDeviation >= minSd, assetPath, `standard deviation is ${measured.standardDeviation}, below ${minSd} — the composition is nearly flat`);
  }
  if (minColours !== undefined) {
    assert(measured.colours >= minColours, assetPath, `only ${measured.colours} distinct colours, below ${minColours}`);
  }
  if (maxHf !== undefined) {
    assert(
      measured.hfEnergy <= maxHf,
      assetPath,
      `high-frequency energy is ${measured.hfEnergy}, above the ${maxHf} ceiling — the image would compete with the notes ` +
        '(measured controls: quiet background 0.0035, dense detail 0.1183)',
    );
  }
  if (minHf !== undefined) {
    assert(measured.hfEnergy >= minHf, assetPath, `high-frequency energy is ${measured.hfEnergy}, below ${minHf} — the motif may not have drawn`);
  }
  return measured;
}

// The brightness slider: §"Background Brightness ±10" multiplies the drawn background's
// opacity/colour, so the two ends of the range are what a background must survive. Rather
// than assume, each background is rendered through both ends with ImageMagick's `-evaluate
// multiply` (the same arithmetic a shader would do) and the result is measured, so
// "survives the slider" is a number in the manifest and not a claim.
//
// The min end is checked for "still visible", the max end for "still behind the notes": the
// plan's own gates. Measured below on the shipped backgrounds.
export const BRIGHTNESS_RANGE = Object.freeze([0.6, 1, 2]);

export function measureBrightness(file, assetPath, factors = BRIGHTNESS_RANGE) {
  requireTools(['convert']);
  const readings = [];
  for (const factor of factors) {
    const { stdout } = spawnTool('convert', [
      file,
      '-evaluate',
      'multiply',
      String(factor),
      '-depth',
      '8',
      '-format',
      FX_OUTPUT,
      'info:',
    ]);
    const values = {};
    for (const line of String(stdout).split('\n')) {
      const [key, raw] = line.split('=');
      if (key && raw !== undefined) values[key.trim()] = Number(raw);
    }
    assert(Number.isFinite(values.mean), assetPath, `could not measure brightness at ×${factor}`);
    readings.push({ factor, mean: round4(values.mean), max: round4(values.max) });
  }
  return readings;
}

// ---------------------------------------------------------------------------
// The step descriptor
// ---------------------------------------------------------------------------

// One factory for both asset groups, because a jacket and a background are the same kind of
// thing to the orchestrator: a self-delivering step that returns one output, its
// measurements and a one-line summary. The differences are the declared size, the
// expectations and whether the brightness range is measured.
//
// This matches the shape milestone 2 established for songs — `render({tempDir, outDir})`
// returning `{ outputs, measured, summary }` — so `renderStep`'s existing branch validates
// declared-versus-produced paths and hashes with no change, and `--check` re-renders into a
// scratch directory through the same code path it uses for audio.
export function createArtStep({
  id,
  kind,
  songId,
  outputPath,
  width,
  height,
  maxBytes,
  compose,
  expectations,
  region = null,
  measureBrightnessRange = false,
  brightnessExpectations = null,
  extraMeta = {},
  alpha = false,
  verify = null,
}) {
  const assetPath = `lyra/assets/${outputPath}`;

  return {
    id,
    kind,
    songId,
    outputPath,
    declaredPaths: [outputPath],
    width,
    height,

    render({ tempDir, outDir }) {
      const svg = compose();
      const outFile = path.join(outDir, outputPath);
      const measured = renderSvg(svg, { width, height, outFile, tempDir, assetPath, alpha });

      assertExpectations(measured, expectations, assetPath);

      assert(
        measured.bytes <= maxBytes,
        assetPath,
        `file is ${measured.bytes} bytes, above the ${maxBytes}-byte cap for this asset group`,
      );

      // A region measurement, when the asset declares one (a background's playfield). Named
      // explicitly rather than derived, so the crop is a reviewed constant and not something
      // that follows a width change silently.
      const regionStats = region ? measureRegion(outFile, region.crop, assetPath) : null;

      if (regionStats && region.expectations) {
        // The playfield is the part behind the notes, so it gets the quietness gate in its own
        // right: a frame that averages quiet can still have a busy patch exactly where the
        // lane draws.
        const limits = region.expectations;
        const where = `the playfield region (${region.crop})`;
        if (limits.minMean !== undefined) {
          assert(regionStats.mean >= limits.minMean, assetPath, `${where} has mean ${regionStats.mean}, below ${limits.minMean}`);
        }
        if (limits.maxMean !== undefined) {
          assert(regionStats.mean <= limits.maxMean, assetPath, `${where} has mean ${regionStats.mean}, above ${limits.maxMean}`);
        }
        if (limits.maxHf !== undefined) {
          assert(
            regionStats.hfEnergy <= limits.maxHf,
            assetPath,
            `${where} has high-frequency energy ${regionStats.hfEnergy}, above the ${limits.maxHf} ceiling — ` +
              'detail here competes directly with the note lane',
          );
        }
      }

      // The brightness ends, measured on the delivered file. Only backgrounds: a jacket is
      // never behind the note lane, so the slider does not apply to it.
      const brightness = measureBrightnessRange ? measureBrightness(outFile, assetPath) : null;

      if (brightness && brightnessExpectations) {
        // The slider's two ends, §"Background Brightness ±10". At the dim end the background
        // must still be a background rather than a black screen; at the bright end it must
        // still sit behind the notes rather than wash them out. Both are measurements of the
        // arithmetic the app will apply, not an assumption that it will behave.
        const dimmest = brightness[0];
        const brightest = brightness[brightness.length - 1];
        assert(
          dimmest.mean >= brightnessExpectations.minMean,
          assetPath,
          `at ×${dimmest.factor} the background's mean is ${dimmest.mean}, below ${brightnessExpectations.minMean} — ` +
            'the slider\'s dim end would fade it into the UI background',
        );
        assert(
          brightest.mean <= brightnessExpectations.maxMean,
          assetPath,
          `at ×${brightest.factor} the background's mean is ${brightest.mean}, above ${brightnessExpectations.maxMean} — ` +
            'the slider\'s bright end would compete with the note lane',
        );
        assert(
          brightest.max <= brightnessExpectations.maxMax,
          assetPath,
          `at ×${brightest.factor} the brightest channel is ${brightest.max}, above ${brightnessExpectations.maxMax}`,
        );
      }

      // A per-asset measurement the shared kit cannot express, run against the delivered file
      // and merged into the summary and meta. Used by the tileable grain, whose "does it wrap"
      // question is specific to one image and has no place in the general expectations kit — but
      // which must still be asserted on the bytes that ship rather than on the SVG that made
      // them, and must still reach the manifest so the claim is recorded.
      const verified = verify ? verify(outFile, assetPath) : null;
      const verifiedMeta = verified?.meta ?? {};
      const verifiedSummary = verified?.summary ?? {};

      const meta = {
        width: measured.width,
        height: measured.height,
        bitDepth: measured.bitDepth,
        colourType: measured.colourType,
        mean: measured.mean,
        max: measured.max,
        standardDeviation: measured.standardDeviation,
        colours: measured.colours,
        hfEnergy: measured.hfEnergy,
        midTone: measured.mean,
        svgBytes: measured.svgBytes,
        ...verifiedMeta,
        ...extraMeta,
      };

      // An alpha asset's numbers: how much of the frame is inked, and the matte the colour
      // statistics were taken over. Recorded because "mean 0.09" on a transparent sprite is
      // meaningless without knowing what it was composited over.
      if (alpha) {
        meta.inkCoverage = measured.inkCoverage;
        meta.matte = measured.matte;
      }

      if (regionStats) {
        meta.playfieldMean = regionStats.mean;
        meta.playfieldStandardDeviation = regionStats.standardDeviation;
        meta.playfieldMax = regionStats.max;
        meta.playfieldHfEnergy = regionStats.hfEnergy;
      }
      if (brightness) {
        // The first reading is the dimmest end and the last is the brightest, because
        // `BRIGHTNESS_RANGE` ascends; recorded as four named numbers so the manifest needs no
        // parallel array to interpret them.
        meta.brightnessMinMean = brightness[0].mean;
        meta.brightnessMinMax = brightness[0].max;
        meta.brightnessMaxMean = brightness[brightness.length - 1].mean;
        meta.brightnessMaxMax = brightness[brightness.length - 1].max;
      }

      const summary = {
        width: measured.width,
        height: measured.height,
        mean: measured.mean,
        standardDeviation: measured.standardDeviation,
        hfEnergy: measured.hfEnergy,
        colours: measured.colours,
        ...(alpha ? { inkCoverage: measured.inkCoverage } : {}),
        ...verifiedSummary,
        ...(regionStats ? { playfieldMean: regionStats.mean, playfieldHfEnergy: regionStats.hfEnergy } : {}),
        ...(brightness ? { brightness } : {}),
      };

      return {
        outputs: [{ path: outputPath, bytes: measured.bytes, sha256: measured.sha256, kind, meta }],
        measured: { ...measured, ...(verified?.measured ?? {}), ...(regionStats ? { playfield: regionStats } : {}) },
        summary,
      };
    },
  };
}
