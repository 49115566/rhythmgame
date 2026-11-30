// Process helpers for the raster tools (`rsvg-convert`, `convert`).
//
// This is deliberately a small parallel of `lib/ffmpeg.mjs` rather than a refactor of it.
// `ffmpeg.mjs` owns the audio bytes: every song and SFX in the repository was produced
// through it, so changing how it spawns would put those bytes at risk for no gain.
// Duplicating forty lines of argument-array discipline is the cheaper trade, and a
// milestone that must prove "audio did not move" is the wrong moment to touch the module
// that produces audio.
//
// The style follows the same rules as `ffmpeg.mjs` and `lyra/scripts/gen-spike-tone.mjs`:
//
//   - arguments are an array, never a shell string, so nothing needs quoting to be correct;
//   - a preflight names a missing binary as "install …" instead of leaking `ENOENT`;
//   - every call carries a timeout, because a wedged rasteriser must fail the build rather
//     than hang the terminal;
//   - the command is printable from the same array, so the documentation quotes what ran.

import { spawnSync } from 'node:child_process';
import path from 'node:path';

const MAX_BUFFER = 16 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 120_000;

// Per-tool install hints. A single generic hint would tell someone to install ffmpeg when
// what is missing is librsvg, and the two live in different packages.
const INSTALL_HINTS = {
  'rsvg-convert': 'install librsvg (brew install librsvg / apt install librsvg2-bin) and re-run',
  convert: 'install ImageMagick (brew install imagemagick / apt install imagemagick) and re-run',
  identify: 'install ImageMagick (brew install imagemagick / apt install imagemagick) and re-run',
};

function installHint(tool) {
  return INSTALL_HINTS[tool] ?? `install ${tool} and re-run`;
}

// Preflight, once per process, for whichever binaries the caller needs. A missing tool is
// an environment failure rather than a finding about an asset, so this throws a plain
// `Error`: the orchestrator reports environment failures differently from assertion
// failures on purpose.
const preflighted = new Set();

export function requireTools(tools) {
  const missing = [];
  for (const tool of tools) {
    if (preflighted.has(tool)) continue;
    const probe = spawnSync(tool, ['--version'], {
      encoding: 'utf8',
      timeout: 30_000,
      maxBuffer: MAX_BUFFER,
    });
    // ImageMagick's `convert` exits 0 on `--version` but prints its banner; `rsvg-convert`
    // accepts both `-version` and `--version`. A non-zero status or a spawn error is what
    // matters, not the text.
    if (probe.error || probe.status !== 0) {
      missing.push(tool);
      continue;
    }
    preflighted.add(tool);
  }
  if (missing.length > 0) {
    const hints = [...new Set(missing.map(installHint))].join('; ');
    throw new Error(`${missing.join(' and ')} not available — ${hints}.`);
  }
}

// Mirrors the quoting in `ffmpeg.mjs` so a printed command can be pasted verbatim.
export function shellQuote(arg) {
  return /^[A-Za-z0-9_./=+:-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`;
}

// `cwd` only affects how paths are printed; a path outside it stays absolute rather than
// becoming a `../../..` chain that is no more portable and much harder to read.
export function printableCommand(tool, args, cwd) {
  const shown = args.map(arg => {
    if (!cwd || typeof arg !== 'string' || !path.isAbsolute(arg)) return arg;
    const relative = path.relative(cwd, arg);
    return relative !== '' && !relative.startsWith('..') ? relative : arg;
  });
  return [tool, ...shown.map(shellQuote)].join(' ');
}

// Runs a tool and returns `{ stdout, stderr, status, command }`. Throws on a spawn error
// or a non-zero exit, quoting the tool's own stderr, because librsvg and ImageMagick both
// report the actual reason there ("unable to load", "no decode delegate").
export function spawnTool(tool, args, { cwd, timeoutMs = DEFAULT_TIMEOUT_MS, encoding = 'utf8' } = {}) {
  const result = spawnSync(tool, args, {
    timeout: timeoutMs,
    maxBuffer: MAX_BUFFER,
    cwd,
    encoding,
  });
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      throw new Error(`${tool} not available — ${installHint(tool)}.`);
    }
    if (result.error.code === 'ETIMEDOUT') {
      throw new Error(`${tool} timed out after ${timeoutMs} ms (${printableCommand(tool, args, cwd)})`);
    }
    throw new Error(`could not run ${tool}: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    throw new Error(`${tool} exited ${result.status}${stderr ? `\n${stderr}` : ''}`);
  }
  return {
    stdout: result.stdout,
    stderr: result.stderr,
    status: result.status,
    command: printableCommand(tool, args, cwd),
  };
}

// `spawnTool` for a call whose stdout is binary (a raw pixel dump, not text).
export function spawnToolBinary(tool, args, options = {}) {
  return spawnTool(tool, args, { ...options, encoding: 'buffer' });
}
