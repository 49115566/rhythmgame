// Verifies that every native module this app declares matches the version Expo Go
// ships for this SDK. A hand-typed version that the installed Expo Go cannot load
// fails at launch on the device, so this check is the scaffold's safety net.
//
// Source of truth: node_modules/expo/bundledNativeModules.json
//
// Packages outside that file (`expo` itself, dev-only TypeScript packages) are
// skipped rather than judged — they have no bundled native pin to compare against.

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(projectRoot, 'package.json'));

function fail(message) {
  console.error(`check-deps: ${message}`);
  process.exit(1);
}

let bundled;
try {
  bundled = require('expo/bundledNativeModules.json');
} catch {
  fail('could not read node_modules/expo/bundledNativeModules.json — run `npm install` first.');
}

const pkg = JSON.parse(readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));
const declared = { ...pkg.dependencies, ...pkg.devDependencies };

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

// The bundled file only uses `~`, `^` and exact pins, so those three forms are the
// whole grammar. Anything else is reported loudly instead of quietly ignored.
function parseRange(range) {
  const raw = String(range).trim();
  const prefix = raw.startsWith('~') ? '~' : raw.startsWith('^') ? '^' : '';
  const body = prefix ? raw.slice(1) : raw;
  const match = VERSION.exec(body);
  if (!match) return null;
  return { prefix, parts: match.slice(1, 4).map(Number) };
}

function compare(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

function satisfies(installed, range) {
  const parsed = parseRange(range);
  if (!parsed) return null; // unrecognized range form
  const want = parsed.parts;
  if (compare(installed, want) < 0) return false;
  if (parsed.prefix === '') return compare(installed, want) === 0;
  if (parsed.prefix === '~') return installed[0] === want[0] && installed[1] === want[1];
  // caret: allow changes that semver calls non-breaking
  if (want[0] > 0) return installed[0] === want[0];
  if (want[1] > 0) return installed[0] === 0 && installed[1] === want[1];
  return installed[0] === 0 && installed[1] === 0 && installed[2] === want[2];
}

function installedVersion(name) {
  try {
    return require(`${name}/package.json`).version;
  } catch {
    return null;
  }
}

const problems = [];
const skipped = [];
let checked = 0;

for (const name of Object.keys(declared).sort()) {
  const pin = bundled[name];
  if (pin === undefined) {
    skipped.push(name);
    continue;
  }
  checked += 1;

  const pinParsed = parseRange(pin);
  if (!pinParsed) {
    problems.push(`${name}: bundled pin "${pin}" is in an unrecognized range form; extend check-deps.mjs`);
    console.error(`✗ ${name.padEnd(32)} bundled pin "${pin}" is not a ~, ^ or exact version`);
    continue;
  }

  const installed = installedVersion(name);
  if (installed === null) {
    problems.push(`${name}: declared in package.json but not installed (run \`npm install\`)`);
    console.error(`✗ ${name.padEnd(32)} bundled ${String(pin).padEnd(12)} not installed`);
    continue;
  }

  const parts = VERSION.exec(installed);
  if (!parts) {
    problems.push(`${name}: installed version "${installed}" is not a plain x.y.z version`);
    console.error(`✗ ${name.padEnd(32)} bundled ${String(pin).padEnd(12)} installed ${installed} (unparseable)`);
    continue;
  }

  const ok = satisfies(parts.slice(1, 4).map(Number), pin);
  if (ok === null) {
    problems.push(`${name}: bundled pin "${pin}" is in an unrecognized range form; extend check-deps.mjs`);
    console.error(`✗ ${name.padEnd(32)} bundled pin "${pin}" is not a ~, ^ or exact version`);
  } else if (ok) {
    console.log(`✓ ${name.padEnd(32)} bundled ${String(pin).padEnd(12)} installed ${installed}`);
  } else {
    problems.push(`${name}: installed ${installed} does not satisfy bundled pin ${pin}`);
    console.error(`✗ ${name.padEnd(32)} bundled ${String(pin).padEnd(12)} installed ${installed}`);
  }
}

if (skipped.length > 0) {
  console.log(`  skipped (no bundled native pin): ${skipped.join(', ')}`);
}

if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s) across ${checked} bundled module(s):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error('\nFix with `npx expo install --check` (or install the bundled version by hand), then re-run.');
  process.exit(1);
}

console.log(`\n${checked} bundled modules checked, 0 mismatch(es)`);
