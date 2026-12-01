// Bundle asset gate — phase 2, milestone 6.
//
// The milestone's claim is "every committed asset resolves inside a real Metro
// bundle". That claim is only worth making if it is *checked against the bundle*,
// because Metro registers an asset only for modules reachable from `expo-router/entry`:
// a registry nothing imports bundles to nothing and `expo export` still succeeds.
//
// So this script does the whole gate:
//
//   1. deletes `dist/` (an `expo export` reuses its output, so a stale bundle could
//      otherwise pass this check on the previous run's evidence);
//   2. runs `expo export --platform ios`;
//   3. asserts, against `dist/metadata.json`'s asset table, that every binary the
//      pipeline emits is present — **by sha256 of the file's bytes**, not by name.
//
// # Why hashes and not paths
//
// The asset table names entries by content hash (`assets/<md5-of-key>`) with an `ext`
// and nothing else, so source paths are not in it at all. Byte-hash equality is
// stronger than a path listing anyway: it proves the exact committed file landed, not
// a same-named lookalike.
//
// # Why the expectation comes from the manifest
//
// `lyra/assets/manifest.json` is the pipeline's own record of what it produces. Deriving
// the expected set from it means a new asset is covered automatically — and, because the
// check demands *presence*, an asset added to the pipeline but never `require()`d by
// `src/assets/registry.ts` fails here rather than on a device. That is the pairing with
// `Record<SongId, …>` that makes both halves real.
//
// # And the JSON
//
// `.json` outputs are asserted **absent** from the asset table, by design: `meta`,
// `events` and the atlas map are ES modules Metro inlines into the JS bundle, not
// runtime assets. Reading them as assets would need `expo-file-system`, which this
// milestone does not add. The check says so out loud so the absence is a documented
// decision rather than a mystery for whoever reads the asset table next.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import nodePath from 'node:path';

const root = nodePath.resolve(import.meta.dirname, '..');
const assetsDir = nodePath.join(root, 'assets');
const distDir = nodePath.join(root, 'dist');
const manifestPath = nodePath.join(assetsDir, 'manifest.json');

/** The phase-1 spike tone: a committed asset that is not a pipeline output. */
const EXTRA_BINARIES = ['audio/spike/spike-tone.m4a'];

const BINARY_EXTS = new Set(['.m4a', '.png']);
const MODULE_JSON_EXTS = new Set(['.json']);

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function fail(message) {
  console.error(`\n✗ bundle:check — ${message}`);
  process.exit(1);
}

// --- 1/2. Clean export -----------------------------------------------------

if (!existsSync(manifestPath)) {
  fail(`no ${nodePath.relative(root, manifestPath)}; run \`npm run assets:build\` first`);
}

console.log('› expo export --platform ios (clean dist/)');
rmSync(distDir, { recursive: true, force: true });
const exported = spawnSync(
  'npx',
  ['expo', 'export', '--platform', 'ios', '--output-dir', 'dist'],
  { cwd: root, stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8', env: { ...process.env, CI: '1' } },
);
if (exported.status !== 0) {
  console.error((exported.stderr ?? '').split('\n').slice(-25).join('\n'));
  fail(`expo export exited ${exported.status}`);
}

const metadataPath = nodePath.join(distDir, 'metadata.json');
if (!existsSync(metadataPath)) fail('expo export produced no dist/metadata.json');

// --- 3. The asset table ----------------------------------------------------

const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));
const table = metadata?.fileMetadata?.ios?.assets;
if (!Array.isArray(table)) fail('dist/metadata.json has no fileMetadata.ios.assets array');

// Index the bundle by content hash; keep the dist path for error messages.
const bundled = new Map();
for (const entry of table) {
  const file = nodePath.join(distDir, entry.path);
  if (!existsSync(file)) fail(`the asset table lists ${entry.path}, which is not on disk`);
  bundled.set(sha256(file), { path: entry.path, ext: entry.ext, bytes: statSync(file).size });
}

// --- 4. Every pipeline binary is in the bundle ----------------------------

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const outputs = (manifest.steps ?? []).flatMap(step => (step.outputs ?? []).map(output => output.path));

// Review figures are pipeline outputs but not app assets. `lyra/assets/review/` holds the
// waveform, spectrogram and contact-sheet images a person looks at when judging the art and
// audio (phase 2, milestone 7). Nothing `require()`s them — `src/assets/registry.ts` has no
// entry for them and should not: they are for a human's eyes, not for the game — so they are
// absent from the Metro asset table by design, and demanding their presence would fail this
// gate on an asset that is working as intended.
//
// This is the one exclusion in the file, and it is by path prefix rather than by hash, because
// the whole point of the rest of the check is that a *gameplay* asset cannot be forgotten here.
const REVIEW_PREFIX = 'review/';
const isReviewFigure = p => p.startsWith(REVIEW_PREFIX);

const appOutputs = outputs.filter(p => !isReviewFigure(p));
const reviewFigures = outputs.filter(isReviewFigure);

const expectedBinaries = [...appOutputs, ...EXTRA_BINARIES].filter(p => BINARY_EXTS.has(nodePath.extname(p)));
const expectedJson = appOutputs.filter(p => MODULE_JSON_EXTS.has(nodePath.extname(p)));

const missing = [];
const matched = new Set();
for (const rel of expectedBinaries) {
  const file = nodePath.join(assetsDir, rel);
  if (!existsSync(file)) fail(`${rel} is in the manifest but not on disk — the tree and manifest disagree`);
  const hash = sha256(file);
  if (bundled.has(hash)) {
    matched.add(bundled.get(hash).path);
  } else {
    missing.push(rel);
  }
}

// JSON modules must NOT be in the table (see the header).
const wronglyTabled = expectedJson.filter(p => {
  const file = nodePath.join(assetsDir, p);
  return existsSync(file) && bundled.has(sha256(file));
});

// --- 5. Everything left over must be third-party --------------------------

// The remainder should be Metro's own dependency assets (`expo-router`'s icons and the
// like). Hash every candidate under `node_modules/` so each leftover is explained, and
// an unexplained one — something bundled that this milestone did not account for — is
// reported rather than silently tolerated.
const thirdParty = new Set();
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = nodePath.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (BINARY_EXTS.has(nodePath.extname(entry.name))) thirdParty.add(sha256(full));
  }
}
walk(nodePath.join(root, 'node_modules'));

const unexplained = [...bundled.values()].filter(
  entry => !matched.has(entry.path) && !thirdParty.has(sha256(nodePath.join(distDir, entry.path))),
);

// --- Report ---------------------------------------------------------------

const byExt = {};
for (const entry of table) byExt[entry.ext] = (byExt[entry.ext] ?? 0) + 1;

const bundleBytes = (metadata.fileMetadata.ios.bundle && statSync(
  nodePath.join(distDir, metadata.fileMetadata.ios.bundle),
).size) || 0;
const assetBytes = [...bundled.values()].reduce((sum, entry) => sum + entry.bytes, 0);

console.log(`\nasset table: ${table.length} entries (${Object.entries(byExt).map(([e, n]) => `${n} ${e}`).join(', ')})`);
console.log(`bundle: ${(bundleBytes / 1024).toFixed(0)} KB JS · ${(assetBytes / 1024).toFixed(0)} KB assets`);
console.log(`pipeline binaries: ${expectedBinaries.length} expected, ${matched.size} present, ${missing.length} missing`);
console.log(`review figures excluded (not app assets): ${reviewFigures.length}`);
console.log(`leftovers: ${table.length - matched.size} entries, all third-party: ${unexplained.length === 0}`);

if (missing.length > 0) {
  console.error('\nMissing from the bundle (present on disk, not in the export):');
  for (const rel of missing) console.error(`  ✗ ${rel}`);
  fail(`${missing.length} asset(s) do not resolve in the Metro bundle`);
}

if (wronglyTabled.length > 0) {
  console.error('\nJSON in the asset table (should be inlined modules):');
  for (const rel of wronglyTabled) console.error(`  ✗ ${rel}`);
  fail(`${wronglyTabled.length} .json file(s) were bundled as assets`);
}

if (unexplained.length > 0) {
  console.error('\nBundled but unaccounted for:');
  for (const entry of unexplained) console.error(`  ? ${entry.path} (${entry.ext}, ${entry.bytes}B)`);
  fail(`${unexplained.length} bundled asset(s) are neither pipeline output nor dependency asset`);
}

console.log(`\n✓ every pipeline binary resolves in the bundle; ${expectedJson.length} .json modules inlined, none tabled`);
