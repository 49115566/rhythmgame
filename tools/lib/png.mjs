// A dependency-free PNG decoder, for measuring the bytes this pipeline ships.
//
// Why decode in Node rather than ask ImageMagick:
//
// The frame map in `note-skins.json` is a contract phase 3 draws from, so every rect in
// it has to be *measured* from the delivered file rather than predicted from the drawing
// code. The obvious tool for "where is the ink" is `convert -trim -format '%@'`, and it
// was measured on this machine before this module was written: on a synthetic 256×256
// cell whose ink began at x=16, y=96, `-alpha extract -trim -format '%@'` reported
// `224x64+0+0` — the *post-trim page*, not the source offset — and after a `-crop` the
// same trick reported `1x1+1+1`. Both are wrong in ways that look plausible, which is
// exactly the failure mode the milestone is trying to prevent: a wrong rect is invisible
// here and a gameplay bug three phases later.
//
// A ~60-line decoder (inflate + un-filter) implemented against RFC 2083 returned
// `224x64+16+96` on the same file, repeatably. It also reads the same bytes that ship,
// rather than a re-render of them, so the map cannot describe an image nobody has.
//
// Scope: 8-bit non-interlaced truecolour with and without alpha (colour types 2 and 6),
// which is every shape the pipeline produces — `render.mjs` asserts one of those two on
// the way out, so a file this module cannot read is already a build failure upstream.
// Anything else throws naming the colour type rather than silently mis-measuring.

import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

import { AssetAssertionError, assert } from './assert.mjs';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CHANNELS_BY_COLOUR_TYPE = { 2: 3, 6: 4 };

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

// Walks the chunk list, collecting IHDR and every IDAT. Returns raw parts so the caller
// can concat once; a large sprite sheet is split across many IDATs by some encoders.
function readChunks(data, label) {
  if (data.length < 8 || !data.subarray(0, 8).equals(SIGNATURE)) {
    throw new AssetAssertionError(label, 'not a PNG (bad signature)');
  }
  let offset = 8;
  let header = null;
  const idat = [];
  while (offset + 8 <= data.length) {
    const length = data.readUInt32BE(offset);
    const type = data.toString('latin1', offset + 4, offset + 8);
    const start = offset + 8;
    if (start + length + 4 > data.length) {
      throw new AssetAssertionError(label, `PNG chunk ${type} claims ${length} bytes past the end of the file`);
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
    } else if (type === 'IDAT') {
      idat.push(data.subarray(start, start + length));
    }
    offset = start + length + 4;
  }
  if (!header) throw new AssetAssertionError(label, 'PNG has no IHDR chunk');
  if (idat.length === 0) throw new AssetAssertionError(label, 'PNG has no IDAT chunk');
  return { header, idat };
}

// The un-filter pass from RFC 2083 §6. Each scanline carries a filter byte and is
// reconstructed from the byte to its left (the same channel of the previous pixel) and
// the byte above it. Getting `bpp` wrong here produces a blurred-looking decode rather
// than an error, so it is derived from the colour type and asserted.
function unfilter(raw, width, height, bpp, label) {
  const stride = width * bpp;
  const expected = (stride + 1) * height;
  if (raw.length < expected) {
    throw new AssetAssertionError(label, `IDAT inflates to ${raw.length} bytes, expected ${expected} for ${width}×${height}`);
  }
  const out = Buffer.alloc(stride * height);
  let pos = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[pos];
    pos += 1;
    const rowStart = y * stride;
    const prevStart = (y - 1) * stride;
    for (let x = 0; x < stride; x += 1) {
      const value = raw[pos + x];
      const a = x >= bpp ? out[rowStart + x - bpp] : 0;
      const b = y > 0 ? out[prevStart + x] : 0;
      const c = y > 0 && x >= bpp ? out[prevStart + x - bpp] : 0;
      let restored;
      switch (filter) {
        case 0:
          restored = value;
          break;
        case 1:
          restored = value + a;
          break;
        case 2:
          restored = value + b;
          break;
        case 3:
          restored = value + ((a + b) >> 1);
          break;
        case 4:
          restored = value + paeth(a, b, c);
          break;
        default:
          throw new AssetAssertionError(label, `scanline ${y} uses filter type ${filter}, which RFC 2083 does not define`);
      }
      out[rowStart + x] = restored & 0xff;
    }
    pos += stride;
  }
  return out;
}

// Decodes a PNG file (or buffer). `source` is a path or a Buffer; `label` is used in error
// messages and defaults to the path.
export function decodePng(source, label = typeof source === 'string' ? source : 'png') {
  const data = Buffer.isBuffer(source) ? source : readFileSync(source);
  const { header, idat } = readChunks(data, label);

  assert(header.interlace === 0, label, 'interlaced PNGs are not supported by this decoder');
  assert(header.bitDepth === 8, label, `bit depth is ${header.bitDepth}; this decoder reads 8-bit files only`);
  const channels = CHANNELS_BY_COLOUR_TYPE[header.colourType];
  assert(
    channels !== undefined,
    label,
    `colour type is ${header.colourType}; this decoder reads 2 (truecolour) and 6 (truecolour+alpha) only`,
  );

  const raw = inflateSync(Buffer.concat(idat));
  const pixels = unfilter(raw, header.width, header.height, channels, label);
  return {
    width: header.width,
    height: header.height,
    colourType: header.colourType,
    bitDepth: header.bitDepth,
    channels,
    hasAlpha: channels === 4,
    // Row-major, `channels` bytes per pixel. Exposed as bytes rather than a per-pixel array
    // because the measurements below walk millions of them and a 2.6 MB Buffer is the cheap
    // representation.
    pixels,
  };
}

// The alpha byte at a pixel, or 255 for an opaque image. Kept as one function so "an image
// with no alpha is fully inked" is stated once.
export function alphaAt(png, x, y) {
  if (!png.hasAlpha) return 255;
  return png.pixels[(y * png.width + x) * png.channels + 3];
}

// The whole image, for a measurement with no rect argument.
function wholeRect(png) {
  return { x: 0, y: 0, w: png.width, h: png.height };
}

// Clamps a requested rect to the image and returns it, so a caller that asks for a cell at
// the sheet's right edge gets a smaller rect instead of reading past the buffer.
function clampRect(png, rect) {
  const x = Math.max(0, Math.floor(rect.x));
  const y = Math.max(0, Math.floor(rect.y));
  const right = Math.min(png.width, Math.floor(rect.x + rect.w));
  const bottom = Math.min(png.height, Math.floor(rect.y + rect.h));
  return { x, y, w: Math.max(0, right - x), h: Math.max(0, bottom - y) };
}

// An ink mask: one byte per pixel, 1 where the pixel is at least `threshold` opaque.
//
// The mask is the only colour-independent description of a silhouette, which is what makes
// it the right control for §3.5's "visually distinct in play": recolouring a shape cannot
// change its mask (measured RMSE 0.000), while changing the shape moves it a lot (0.548
// between two different silhouettes at the same hue). See `maskRmse`.
export function inkMask(png, rect, threshold = 128) {
  const area = clampRect(png, rect ?? wholeRect(png));
  const mask = new Uint8Array(area.w * area.h);
  for (let y = 0; y < area.h; y += 1) {
    for (let x = 0; x < area.w; x += 1) {
      mask[y * area.w + x] = alphaAt(png, area.x + x, area.y + y) >= threshold ? 1 : 0;
    }
  }
  return { mask, ...area };
}

// The bounding box of the mask's set pixels, in absolute image coordinates, or `null` when
// nothing is set. This is the measurement the frame map is built from: a tight box around
// the ink, so an anchor expressed relative to the frame means something at every cell size.
export function inkBounds(png, rect, threshold = 128) {
  const area = clampRect(png, rect ?? wholeRect(png));
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;
  for (let y = 0; y < area.h; y += 1) {
    for (let x = 0; x < area.w; x += 1) {
      if (alphaAt(png, area.x + x, area.y + y) < threshold) continue;
      count += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (count === 0) return null;
  return {
    x: area.x + minX,
    y: area.y + minY,
    w: maxX - minX + 1,
    h: maxY - minY + 1,
    pixels: count,
  };
}

// The fraction of a rect's pixels that carry ink, 0..1.
export function inkCoverage(png, rect, threshold = 128) {
  const area = clampRect(png, rect ?? wholeRect(png));
  if (area.w === 0 || area.h === 0) return 0;
  let count = 0;
  for (let y = 0; y < area.h; y += 1) {
    for (let x = 0; x < area.w; x += 1) {
      if (alphaAt(png, area.x + x, area.y + y) >= threshold) count += 1;
    }
  }
  return count / (area.w * area.h);
}

// Per-column ink fraction across a rect. A nine-slice body must stretch along one axis
// without its cross-section changing, so this is how "the hold's stretch band is uniform"
// becomes a number: inside the band the column values are flat, outside it they are not.
export function columnCoverage(png, rect, threshold = 128) {
  const area = clampRect(png, rect ?? wholeRect(png));
  const columns = new Float64Array(area.w);
  for (let x = 0; x < area.w; x += 1) {
    let count = 0;
    for (let y = 0; y < area.h; y += 1) {
      if (alphaAt(png, area.x + x, area.y + y) >= threshold) count += 1;
    }
    columns[x] = area.h === 0 ? 0 : count / area.h;
  }
  return columns;
}

// Root-mean-square difference between two masks of the same shape, in 0..1. Two identical
// silhouettes give 0 however different their colours; the two shapes the milestone's own
// probe compared gave 0.548.
export function maskRmse(a, b) {
  if (a.mask.length !== b.mask.length) {
    throw new AssetAssertionError('maskRmse', `masks are ${a.mask.length} and ${b.mask.length} pixels`);
  }
  let sum = 0;
  for (let i = 0; i < a.mask.length; i += 1) {
    const delta = a.mask[i] - b.mask[i];
    sum += delta * delta;
  }
  return Math.sqrt(sum / a.mask.length);
}

// The mean hue of a rect's inked pixels, as a 0..1 HSL hue, or `null` when nothing is inked.
//
// Hue is the colour half of §3.5's "visually distinct in play"; the mask RMSE is the shape
// half. Reported as a bare hue fraction rather than in degrees so the threshold comparison
// does not depend on which convention (0–360 or 0–1) a caller assumed. Achromatic pixels are
// skipped: the white in a donut's inner ring must not drag the mean toward a meaningless hue.
export function meanHue(png, rect, threshold = 128, minSaturation = 0.15) {
  const area = clampRect(png, rect ?? wholeRect(png));
  let sumCos = 0;
  let sumSin = 0;
  let count = 0;
  for (let y = 0; y < area.h; y += 1) {
    for (let x = 0; x < area.w; x += 1) {
      if (alphaAt(png, area.x + x, area.y + y) < threshold) continue;
      const index = ((area.y + y) * png.width + (area.x + x)) * png.channels;
      const r = png.pixels[index] / 255;
      const g = png.pixels[index + 1] / 255;
      const b = png.pixels[index + 2] / 255;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const chroma = max - min;
      if (max === 0 || chroma / max < minSaturation) continue;
      let hue;
      if (max === r) hue = ((g - b) / chroma + 6) % 6;
      else if (max === g) hue = (b - r) / chroma + 2;
      else hue = (r - g) / chroma + 4;
      const angle = (hue / 6) * Math.PI * 2;
      // Accumulated as a vector, so the circular mean is right across the red wrap point —
      // averaging hue degrees arithmetically would put "red and magenta" at cyan.
      sumCos += Math.cos(angle);
      sumSin += Math.sin(angle);
      count += 1;
    }
  }
  if (count === 0) return null;
  const angle = Math.atan2(sumSin / count, sumCos / count);
  return ((angle / (Math.PI * 2)) % 1 + 1) % 1;
}

// The circular distance between two hues, in 0..0.5.
export function hueDistance(a, b) {
  const delta = Math.abs(a - b) % 1;
  return delta > 0.5 ? 1 - delta : delta;
}

// The hue of a `#rrggbb` string, in the same 0..1 units `meanHue` reports, so a threshold and
// a control can be compared without a second unit convention. Returns `null` for an achromatic
// colour, which has no hue to compare against.
export function hueOfHex(hex) {
  assert(typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex), 'png.hueOfHex', `expected #rrggbb, got ${JSON.stringify(hex)}`);
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  if (chroma === 0) return null;
  let hue;
  if (max === r) hue = ((g - b) / chroma + 6) % 6;
  else if (max === g) hue = (b - r) / chroma + 2;
  else hue = (r - g) / chroma + 4;
  return (((hue / 6) % 1) + 1) % 1;
}

// A rect's silhouette reduced to a `size`×`size` grid of mean alpha values, so two shapes of
// different frame sizes can be compared. Two rects of the same shape in different colours
// give the identical signature; two different silhouettes do not.
//
// Alpha (coverage) rather than a thresholded mask, because the question §3.5 asks is "does
// this read differently at speed", and a soft edge is part of what reads.
export function silhouetteSignature(png, rect, size = 64) {
  const area = clampRect(png, rect ?? wholeRect(png));
  const signature = new Float64Array(size * size);
  if (area.w === 0 || area.h === 0) return { signature, size };
  for (let gy = 0; gy < size; gy += 1) {
    const y0 = area.y + Math.floor((gy * area.h) / size);
    const y1 = area.y + Math.max(Math.floor(((gy + 1) * area.h) / size), y0 - area.y + 1);
    for (let gx = 0; gx < size; gx += 1) {
      const x0 = area.x + Math.floor((gx * area.w) / size);
      const x1 = area.x + Math.max(Math.floor(((gx + 1) * area.w) / size), x0 - area.x + 1);
      let sum = 0;
      let count = 0;
      for (let y = y0; y < Math.min(y1, area.y + area.h); y += 1) {
        for (let x = x0; x < Math.min(x1, area.x + area.w); x += 1) {
          sum += alphaAt(png, x, y) / 255;
          count += 1;
        }
      }
      signature[gy * size + gx] = count === 0 ? 0 : sum / count;
    }
  }
  return { signature, size };
}

// RMSE between two signatures of the same grid size, in 0..1.
export function signatureRmse(a, b) {
  if (a.size !== b.size) {
    throw new AssetAssertionError('signatureRmse', `signatures are ${a.size}² and ${b.size}²`);
  }
  let sum = 0;
  for (let i = 0; i < a.signature.length; i += 1) {
    const delta = a.signature[i] - b.signature[i];
    sum += delta * delta;
  }
  return Math.sqrt(sum / a.signature.length);
}

// Returns the same image with every inked pixel repainted in a single colour, keeping alpha.
// This is the control for "the distinctness measure is colour-blind": it takes a real cell,
// changes only its colour, and the signature pipeline must return the identical value.
export function recolourPng(png, hex) {
  const red = parseInt(hex.slice(1, 3), 16);
  const green = parseInt(hex.slice(3, 5), 16);
  const blue = parseInt(hex.slice(5, 7), 16);
  const pixels = Buffer.from(png.pixels);
  for (let index = 0; index < pixels.length; index += png.channels) {
    pixels[index] = red;
    pixels[index + 1] = green;
    pixels[index + 2] = blue;
    if (png.channels === 4) pixels[index + 3] = png.pixels[index + 3];
  }
  return { ...png, pixels };
}

// The mean absolute difference between every pair of horizontally adjacent columns, and the
// same for the wrap pair (last column against first). Tiling a texture means the wrap pair
// is as continuous as any interior pair; a texture that was drawn to a hard edge shows it
// here and nowhere else, because the seam only exists once the image repeats.
export function columnSeamStats(png, rect) {
  const area = clampRect(png, rect ?? wholeRect(png));
  const columnAt = x => {
    const values = new Uint8Array(area.h);
    for (let y = 0; y < area.h; y += 1) values[y] = alphaAt(png, area.x + x, area.y + y);
    return values;
  };
  const difference = (left, right) => {
    let sum = 0;
    for (let y = 0; y < left.length; y += 1) sum += Math.abs(left[y] - right[y]);
    return left.length === 0 ? 0 : sum / left.length;
  };
  const interior = [];
  let previous = columnAt(0);
  for (let x = 1; x < area.w; x += 1) {
    const current = columnAt(x);
    interior.push(difference(previous, current));
    previous = current;
  }
  const wrap = difference(columnAt(area.w - 1), columnAt(0));
  const sorted = interior.slice().sort((a, b) => a - b);
  const median = sorted.length === 0 ? 0 : sorted[Math.floor(sorted.length / 2)];
  return { wrap, median, max: sorted.length === 0 ? 0 : sorted[sorted.length - 1] };
}

// The same for rows, for a texture that must tile vertically as well.
export function rowSeamStats(png, rect) {
  const area = clampRect(png, rect ?? wholeRect(png));
  const rowAt = y => {
    const values = new Uint8Array(area.w);
    for (let x = 0; x < area.w; x += 1) values[x] = alphaAt(png, area.x + x, area.y + y);
    return values;
  };
  const difference = (a, b) => {
    let sum = 0;
    for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i] - b[i]);
    return a.length === 0 ? 0 : sum / a.length;
  };
  const interior = [];
  let previous = rowAt(0);
  for (let y = 1; y < area.h; y += 1) {
    const current = rowAt(y);
    interior.push(difference(previous, current));
    previous = current;
  }
  const wrap = difference(rowAt(area.h - 1), rowAt(0));
  const sorted = interior.slice().sort((a, b) => a - b);
  const median = sorted.length === 0 ? 0 : sorted[Math.floor(sorted.length / 2)];
  return { wrap, median, max: sorted.length === 0 ? 0 : sorted[sorted.length - 1] };
}

// Two axis-aligned rects intersect with positive area. Touching edges do not count: a
// neighbouring cell's frame starting exactly where this one ends is a clean grid, not an
// overlap.
export function rectsOverlap(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
