#!/usr/bin/env node
// Keeps `lyra/src/render/songPalette.ts` honest against `tools/artgen/palettes.mjs`.
//
// # Why a copy exists at all
//
// `tools/artgen/palettes.mjs` is the project's single source of truth for colour (§3.6, and
// its own header says so), but the app cannot import it: it lives outside the Metro root and
// is a Node ESM module that pulls `../lib/svg.mjs` into its graph. So the two tokens gameplay
// draws with — each song's `glow` and `wash` — are copied into the app, and this script is
// what makes that copy safe. **A copy is fine when a machine checks it**; that is the same
// rule `assets:check` applies to the committed art bytes and `charts:placeholder:check` to the
// committed charts.
//
// # What it checks
//
//   1. the mirror defines exactly the songs `SONG_ORDER` — no missing song, no extra one;
//   2. every mirrored `glow` and `wash` is **string-identical** to upstream (case included);
//   3. every value is `#rrggbb` — a typo here would otherwise reach Skia as a colour it cannot
//      parse, which paints black or nothing rather than failing;
//   4. every song's `glow` differs from its `wash`, because the rail gradient and the diamond's
//      gradient interpolate between the two and a single colour repeated is an invisible
//      gradient — a real design mistake that is otherwise silent.
//
// # Exit codes
//
//   0  the mirror matches upstream
//   1  drift (a value, a song set, or a malformed hex)
//   2  the script could not read what it compares — a missing file, or a mirror Node cannot
//      load. 2 is deliberately separate from 1: "the copy is wrong" and "I could not look"
//      are different answers, and a build log that conflates them sends the next reader to
//      the wrong file.
//
// # The `.ts` import, and its one constraint
//
// Node 22.6+ strips types, so this script imports the mirror directly rather than parsing it
// with a regex — a regex over TypeScript is the kind of second definition this repository
// keeps replacing. That works **only** while `songPalette.ts` has no *value* import of an
// `@/…` alias: `@/` is a tsconfig `paths` entry that Metro and `tsx` resolve, and Node does
// not. If Node cannot load the mirror this script exits 2 naming that constraint rather than
// reporting a palette mismatch it never actually saw.
//
// Run with `--self-test` to prove the checker can fail: it perturbs an in-memory copy through
// each failure mode and asserts each one is refused.

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const upstreamPath = path.resolve(projectRoot, '..', 'tools/artgen/palettes.mjs');
const mirrorPath = path.join(projectRoot, 'src/render/songPalette.ts');

/** The two tokens gameplay draws with, and the only ones mirrored. */
const TOKENS = ['glow', 'wash'];

const HEX = /^#[0-9a-fA-F]{6}$/;

function fail(message) {
  console.error(`check-palette: ${message}`);
  process.exit(1);
}

function cannotRead(message) {
  console.error(`check-palette: ${message}`);
  process.exit(2);
}

/* -------------------------------------------------------------------------- */
/* The comparison, as a pure function so the self-test can drive it           */
/* -------------------------------------------------------------------------- */

/**
 * Every difference between the mirrored palette and upstream.
 *
 * Pure and synchronous: it takes the two already-loaded modules rather than importing them,
 * which is what lets `--self-test` feed it deliberately broken copies. Each return value is a
 * one-line finding naming the song and the token, so a failure in CI says which colour moved.
 *
 * @param {{SONGS: Record<string, {glow: string, wash: string}>, SONG_ORDER: readonly string[]}} upstream
 * @param {{SONG_PALETTE: Record<string, {glow: string, wash: string}>}} mirror
 * @returns {string[]} empty when the mirror matches
 */
export function diffPalette(upstream, mirror) {
  const findings = [];

  const order = upstream.SONG_ORDER;
  const mirrorIds = Object.keys(mirror.SONG_PALETTE);

  for (const songId of order) {
    if (!Object.prototype.hasOwnProperty.call(mirror.SONG_PALETTE, songId)) {
      findings.push(`${songId}: missing from songPalette.ts (upstream SONG_ORDER lists it)`);
    }
  }
  for (const songId of mirrorIds) {
    if (!order.includes(songId)) {
      findings.push(`${songId}: in songPalette.ts but not in upstream SONG_ORDER`);
    }
  }

  for (const songId of mirrorIds) {
    const mirrored = mirror.SONG_PALETTE[songId];
    const source = upstream.SONGS[songId];

    if (source === undefined) {
      // Already reported above as an extra song; comparing against it would be a second
      // finding for one mistake.
      continue;
    }
    if (mirrored === null || typeof mirrored !== 'object') {
      findings.push(`${songId}: the mirror's entry is ${JSON.stringify(mirrored)}, not an object`);
      continue;
    }

    for (const token of TOKENS) {
      const value = mirrored[token];
      if (typeof value !== 'string' || !HEX.test(value)) {
        findings.push(`${songId}.${token}: ${JSON.stringify(value)} is not a #rrggbb colour`);
      }
      if (value !== source[token]) {
        findings.push(`${songId}.${token}: the mirror has ${JSON.stringify(value)}, upstream has ${JSON.stringify(source[token])}`);
      }
    }

    if (mirrored.glow === mirrored.wash) {
      findings.push(`${songId}: glow and wash are the same colour (${String(mirrored.glow)}) — the gradients would be flat`);
    }
  }

  return findings;
}

/* -------------------------------------------------------------------------- */
/* Loading                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Import a module by absolute path, turning any load failure into the exit-2 message.
 *
 * `pathToFileURL` rather than the bare path: a Windows path is not a valid ESM specifier, and
 * this script is run from `npm` on whatever machine has the worktree.
 */
async function load(file, what) {
  try {
    return await import(pathToFileURL(file).href);
  } catch (error) {
    if (what === 'mirror') {
      cannotRead(
        `could not load ${path.relative(projectRoot, file)}: ${error.message}\n` +
          '  If the message is about resolving an import, the mirror has gained a value import of an\n' +
          '  `@/…` alias — Node cannot resolve a tsconfig `paths` entry. Keep songPalette.ts a pure\n' +
          '  data module with type-only imports and this script can load it again.',
      );
    }
    cannotRead(`could not load ${path.relative(projectRoot, file)}: ${error.message}`);
  }
  // Unreachable: `cannotRead` exits. Present so the return type is a module, not undefined.
  throw new Error('unreachable');
}

/* -------------------------------------------------------------------------- */
/* Self-test — the checker's own verdict is checkable                         */
/* -------------------------------------------------------------------------- */

/**
 * A copy of the real upstream table, deep enough that a perturbation cannot leak between cases.
 *
 * Built from the committed values rather than from a hand-written fixture: a self-test that
 * compares two fabricated tables proves the comparison function runs, not that it would catch
 * a real drift.
 */
function cloneUpstream(upstream) {
  const songs = {};
  for (const songId of upstream.SONG_ORDER) {
    const song = upstream.SONGS[songId];
    songs[songId] = { glow: song.glow, wash: song.wash };
  }
  return { songs, order: [...upstream.SONG_ORDER] };
}

/**
 * Perturb an in-memory copy per failure mode and assert each is refused.
 *
 * The cases are the *reasons the gate exists*, one each: a drifted hex, a missing song, an
 * extra song, a malformed hex, and a song whose two colours collapsed onto one. A sixth case
 * asserts the unperturbed copy passes — otherwise "everything is refused" would read as a
 * working gate while a green run was impossible.
 */
function selfTest(upstream) {
  const real = {
    SONGS: upstream.SONGS,
    SONG_ORDER: upstream.SONG_ORDER,
  };
  const realMirror = {
    SONG_PALETTE: Object.fromEntries(
      upstream.SONG_ORDER.map(songId => [
        songId,
        { glow: upstream.SONGS[songId].glow, wash: upstream.SONGS[songId].wash },
      ]),
    ),
  };

  const cases = [];

  // 0. The unperturbed copy, built from upstream's own values, must pass — otherwise
  //    "everything is refused" would read as a working gate while a green run was impossible.
  cases.push(['the committed palette passes', diffPalette(real, realMirror), false]);

  // 1. A drifted value: one hex digit different, as a hand-copy would produce.
  const drifted = cloneUpstream(upstream);
  const firstSong = drifted.order[0];
  drifted.songs[firstSong].glow = '#123456';
  cases.push([
    'a drifted glow is refused',
    diffPalette({ SONGS: drifted.songs, SONG_ORDER: drifted.order }, realMirror),
    true,
  ]);

  // 2. A missing song: the mirror has fewer entries than upstream.
  const missing = { ...realMirror.SONG_PALETTE };
  delete missing[firstSong];
  cases.push([
    'a missing song is refused',
    diffPalette(real, { SONG_PALETTE: missing }),
    true,
  ]);

  // 3. An extra song: the mirror painted a song upstream does not have.
  const extra = { ...realMirror.SONG_PALETTE, 'ghost-song': { glow: '#ffffff', wash: '#000000' } };
  cases.push([
    'an extra song is refused',
    diffPalette(real, { SONG_PALETTE: extra }),
    true,
  ]);

  // 4. A malformed hex: three digits, an uppercase RGB, a named colour. Upstream's own
  //    `assertPaletteTokens` would refuse these first; the mirror has no such guard, which
  //    is exactly why the check has to carry this rule itself.
  const malformed = {
    ...realMirror.SONG_PALETTE,
    [firstSong]: { glow: '#f00', wash: realMirror.SONG_PALETTE[firstSong].wash },
  };
  cases.push([
    'a malformed hex is refused',
    diffPalette(real, { SONG_PALETTE: malformed }),
    true,
  ]);

  // 5. A collapsed gradient: glow equals wash, so every gradient interpolates to itself.
  const flat = {
    ...realMirror.SONG_PALETTE,
    [firstSong]: {
      glow: realMirror.SONG_PALETTE[firstSong].wash,
      wash: realMirror.SONG_PALETTE[firstSong].wash,
    },
  };
  cases.push([
    'a glow equal to its wash is refused',
    diffPalette(real, { SONG_PALETTE: flat }),
    true,
  ]);

  let failed = false;
  for (const [name, findings, shouldFail] of cases) {
    const didFail = findings.length > 0;
    const ok = didFail === shouldFail;
    if (ok) {
      console.log(`  ok   ${name}`);
    } else {
      failed = true;
      console.log(`  FAIL ${name}`);
      for (const finding of findings) console.log(`         ${finding}`);
      if (findings.length === 0) console.log('         (no findings were produced)');
    }
  }
  return failed ? 1 : 0;
}

/* -------------------------------------------------------------------------- */
/* CLI                                                                        */
/* -------------------------------------------------------------------------- */

async function main(argv) {
  // Upstream loads first and on purpose: its `assertPaletteTokens()` runs at module load, so a
  // malformed upstream hex fails *there*, naming the song and the token, before this script
  // could report it as a mirror mismatch.
  const upstream = await load(upstreamPath, 'upstream');

  if (argv.includes('--self-test')) return selfTest(upstream);

  const mirror = await load(mirrorPath, 'mirror');
  const findings = diffPalette(upstream, mirror);

  if (findings.length === 0) {
    console.log(
      `check-palette: ${mirrorPath.replace(`${projectRoot}${path.sep}`, '')} matches ` +
        `tools/artgen/palettes.mjs for ${upstream.SONG_ORDER.length} songs × ${TOKENS.join('/')}.`,
    );
    return 0;
  }

  console.error(`check-palette: songPalette.ts has drifted from tools/artgen/palettes.mjs (${findings.length} finding(s)):`);
  for (const finding of findings) console.error(`  - ${finding}`);
  console.error('\nUpstream is the source of truth: copy the value from `SONGS[*]` in tools/artgen/palettes.mjs.');
  return 1;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const code = await main(process.argv.slice(2));
  process.exit(code);
}
