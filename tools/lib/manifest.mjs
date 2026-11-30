// The manifest: the committed record of what the pipeline produces.
//
// Shape (the phase plan fixes it):
//
//   { schemaVersion, generator: { name, version },
//     steps: [{ id, outputs: [{ path, bytes, sha256, kind, meta }] }] }
//
// Three properties make it useful rather than decorative, and each is asserted here so
// a hand edit cannot slip past `assets:check`:
//
//   Sorted      — steps by id, outputs by path. A stable order means two builds serialise
//                 the same bytes, which is what makes the manifest itself comparable.
//   Pathless    — POSIX-relative paths under `lyra/assets/`, never absolute and never
//                 containing `..`. An absolute path would leak one machine's worktree
//                 into a committed file.
//   Timeless    — no timestamp, date, mtime or "generated at" key anywhere. A clock
//                 read is the single easiest way to make a rebuild differ, so the shape
//                 forbids it rather than trusting each generator to remember.
//
// Floats are rounded to a fixed precision before writing. A derived value like a
// spectral centroid or a decay constant can differ in its last decimal between Node
// builds whose transcendentals round differently; rounding the *record* keeps the
// manifest byte-stable while leaving the audio assertions free to be exact.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { AssetAssertionError, assert, assertOneOf } from './assert.mjs';

export const SCHEMA_VERSION = 1;
export const GENERATOR_NAME = 'lyra-asset-pipeline';
// Bumped by hand when a step's *output bytes* change shape (not when a step is added —
// the manifest's step list already records that). Milestone 1 starts the series.
export const GENERATOR_VERSION = '0.1.0';

// §"Formats, dimensions and a size budget": the whole `lyra/assets/` tree stays under
// 15 MB. Enforced here because the manifest is the only place that knows every output.
export const MAX_TOTAL_BYTES = 15 * 1024 * 1024;

// Meta floats are recorded to 4 decimals. A spectral centroid in Hz rounded to 0.1 Hz
// and a decay constant in ms rounded to 0.01 ms are both far finer than anything a
// listener or an assertion can distinguish, and coarse enough to absorb a last-digit
// transcendental difference.
export const META_DECIMALS = 4;

const TIMESTAMP_KEY = /time|date|mtime|stamp/i;

export function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

export function sha256Buffer(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

// Rounds every non-integer number in `value` to `META_DECIMALS`, leaving integers,
// strings, booleans, null and arrays/objects as they are. Applied to `meta` on the way
// in, and to a whole manifest on the way out, so a manifest read from disk and a
// manifest built in memory normalise to the same bytes.
export function canonicalise(value) {
  if (Array.isArray(value)) return value.map(canonicalise);
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && Number.isFinite(value) && !Number.isInteger(value)) {
      const factor = 10 ** META_DECIMALS;
      const rounded = Math.round(value * factor) / factor;
      // `-0` serialises as `0` in JSON but compares as distinct in some editors; fold it.
      return rounded === 0 ? 0 : rounded;
    }
    return value;
  }
  if (value instanceof Float32Array || value instanceof Float64Array) {
    return Array.from(value, canonicalise);
  }
  const out = {};
  for (const [key, inner] of Object.entries(value)) out[key] = canonicalise(inner);
  return out;
}

export function serialiseManifest(manifest) {
  return `${JSON.stringify(canonicalise(manifest), null, 2)}\n`;
}

// `steps` here are the orchestrator's step objects; only the declared, delivered
// properties are recorded — `render` and the assertion bands stay in code.
export function buildManifest({ steps, outputsByStep }) {
  const entries = steps.map(step => {
    const outputs = outputsByStep(step).map(output => ({
      path: output.path,
      bytes: output.bytes,
      sha256: output.sha256,
      kind: output.kind,
      meta: canonicalise(output.meta),
    }));
    outputs.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    if (outputs.length === 0) {
      throw new AssetAssertionError(step.id, 'step declares no outputs');
    }
    return { id: step.id, outputs };
  });

  entries.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    generator: { name: GENERATOR_NAME, version: GENERATOR_VERSION },
    steps: entries,
  };
  assertManifest(manifest);
  return manifest;
}

export function writeManifest(file, manifest) {
  const text = serialiseManifest(manifest);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
  return { file, bytes: Buffer.byteLength(text) };
}

export function readManifest(file) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new AssetAssertionError(file, 'manifest is missing — run `npm run assets:build` first');
    }
    throw error;
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new AssetAssertionError(file, `manifest is not valid JSON (${error.message})`);
  }
  assertManifest(parsed, file);
  return parsed;
}

// Returns the manifest's canonical text without the trailing newline differences that
// an editor might introduce, for byte comparison against what a build would write.
export function canonicalManifestText(manifest) {
  return serialiseManifest(manifest);
}

function checkPath(value, manifestPath, where) {
  assert(typeof value === 'string' && value.length > 0, manifestPath, `${where} path is not a string`);
  assert(!value.startsWith('/') && !/^[A-Za-z]:[\\/]/.test(value), manifestPath, `${where} path "${value}" is absolute`);
  assert(!value.includes('\\'), manifestPath, `${where} path "${value}" uses a backslash separator`);
  for (const segment of value.split('/')) {
    assert(segment !== '..', manifestPath, `${where} path "${value}" escapes the asset root`);
    assert(segment !== '' && segment !== '.', manifestPath, `${where} path "${value}" is not normalised`);
  }
}

// Walks every key so a generator that adds `generatedAt` or `fileMtime` fails the build
// rather than committing a rebuild that never compares equal again.
function checkKeys(value, manifestPath, where) {
  if (Array.isArray(value)) {
    value.forEach((inner, index) => checkKeys(inner, manifestPath, `${where}[${index}]`));
    return;
  }
  if (value === null || typeof value !== 'object') return;
  for (const [key, inner] of Object.entries(value)) {
    assert(
      !TIMESTAMP_KEY.test(key),
      manifestPath,
      `${where}.${key} looks like a timestamp key; the manifest must be clock-free`,
    );
    checkKeys(inner, manifestPath, `${where}.${key}`);
  }
}

export function manifestTotalBytes(manifest) {
  let total = 0;
  for (const step of manifest.steps) for (const output of step.outputs) total += output.bytes;
  return total;
}

// The full structural contract. Throws `AssetAssertionError` naming the manifest and a
// reason, so `assets:check` reports a finding rather than a stack trace.
export function assertManifest(manifest, manifestPath = 'lyra/assets/manifest.json') {
  assert(manifest !== null && typeof manifest === 'object', manifestPath, 'manifest is not an object');
  assertOneOf(manifest.schemaVersion, [SCHEMA_VERSION], manifestPath, 'schemaVersion');
  assert(manifest.generator && typeof manifest.generator === 'object', manifestPath, 'generator is missing');
  assert(typeof manifest.generator.name === 'string' && manifest.generator.name.length > 0, manifestPath, 'generator.name is missing');
  assert(typeof manifest.generator.version === 'string' && manifest.generator.version.length > 0, manifestPath, 'generator.version is missing');
  assert(Array.isArray(manifest.steps) && manifest.steps.length > 0, manifestPath, 'steps is empty');

  checkKeys(manifest, manifestPath, 'manifest');

  const seenIds = new Set();
  const seenPaths = new Set();
  let previousId = null;

  for (const step of manifest.steps) {
    assert(typeof step.id === 'string' && step.id.length > 0, manifestPath, 'a step has no id');
    assert(!seenIds.has(step.id), manifestPath, `step id "${step.id}" appears twice`);
    seenIds.add(step.id);

    assert(previousId === null || previousId < step.id, manifestPath, `steps are not sorted by id ("${previousId}" before "${step.id}")`);
    previousId = step.id;

    assert(Array.isArray(step.outputs) && step.outputs.length > 0, manifestPath, `step "${step.id}" has no outputs`);
    let previousPath = null;
    for (const output of step.outputs) {
      checkPath(output.path, manifestPath, `step "${step.id}"`);
      assert(!seenPaths.has(output.path), manifestPath, `output path "${output.path}" is declared twice`);
      seenPaths.add(output.path);

      assert(
        previousPath === null || previousPath < output.path,
        manifestPath,
        `outputs of step "${step.id}" are not sorted by path ("${previousPath}" before "${output.path}")`,
      );
      previousPath = output.path;

      assert(Number.isInteger(output.bytes) && output.bytes > 0, manifestPath, `output "${output.path}" has no positive byte count`);
      assert(typeof output.sha256 === 'string' && /^[0-9a-f]{64}$/.test(output.sha256), manifestPath, `output "${output.path}" has no sha256`);
      assert(typeof output.kind === 'string' && output.kind.length > 0, manifestPath, `output "${output.path}" has no kind`);
      assert(output.meta !== null && typeof output.meta === 'object', manifestPath, `output "${output.path}" has no meta`);
      // A meta object that echoes the path or the hash would drift; the output record
      // already carries both, and duplication is how the two get out of step.
      assert(!('path' in output.meta), manifestPath, `output "${output.path}" repeats its path in meta`);
      assert(!('sha256' in output.meta), manifestPath, `output "${output.path}" repeats its hash in meta`);
    }
  }

  const total = manifestTotalBytes(manifest);
  assert(total <= MAX_TOTAL_BYTES, manifestPath, `total output size ${total} bytes exceeds the ${MAX_TOTAL_BYTES}-byte budget`);
  return manifest;
}

// Looks up one output record by step id, for the build's own post-encode assertions.
export function findStep(manifest, id) {
  return manifest.steps.find(step => step.id === id);
}
