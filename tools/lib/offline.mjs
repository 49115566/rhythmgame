// The offline guard: what `build-assets.mjs --offline` proves, and what it does not.
//
// # Why this file exists
//
// The phase plan's milestone 7 asks for an offline proof. The obvious one — run the build
// inside a network namespace — was measured on this machine and is refused:
//
//   $ unshare -rn true
//   unshare: unshare failed: write failed /proc/self/uid_map: Operation not permitted
//
// So the plan's substitute is two machine-checkable halves plus one honest caveat:
//
//   (a) this module — a static scan of every `tools/**/*.mjs` file;
//   (b) the orchestrator asserting `lyra/node_modules/` is absent while the build runs,
//       which proves the pipeline depends on no package and therefore no registry;
//   (c) a numbered one-minute proof for a person, in `lyra/docs/asset-pipeline.md`:
//       fresh clone, Wi-Fi off, build, compare. This file cannot make that claim and does
//       not try to.
//
// # Why the plan's own keyword list would have failed on day one
//
// The plan says the scan looks for "fetch, http, https, net, dns, tls imports/uses and fails
// on a hit". A substring scan for `http` hits this line, which is in the repository today and
// which nothing can or should remove:
//
//   tools/lib/svg.mjs:155      xmlns: 'http://www.w3.org/2000/svg',
//
// That is an XML namespace identifier, not a network call — it is the string that makes
// `rsvg-convert` parse the document as SVG. So the plan's list is not implementable as
// written, and the two gates below replace it. That line is kept as the **negative
// control**: the scan must report it as clean, and if the scan ever reports it, the scan is
// wrong rather than the code.
//
// # Gate 1 — the specifier allowlist (primary)
//
// Walk every `.mjs` under `tools/` and extract every module specifier: `import … from '…'`,
// `export … from '…'`, a bare `import '…'`, `import('…')` and `require('…')`. Each one must
// be either
//
//   * a relative path (`./`, `../`), which can only reach a file inside the repository, or
//   * a builtin on the allowlist below.
//
// Anything else fails, naming the file, the line and the specifier. This is strictly stronger
// than a word scan: `node:http`, `node:https`, `node:net`, `node:dns` and `node:tls` are all
// *specifiers*, so they are caught structurally, along with any npm package name (`undici`,
// `node-fetch`, `axios`, `ws`) that a word scan would have to know about in advance. A
// package that is not a listed builtin cannot be imported at all.
//
// The allowlist is deliberately short and static. Adding a builtin is a deliberate edit to
// this file, which is the point: the question "may the pipeline reach this?" should be
// answered by a person once, not re-derived by a regex.
//
// # Gate 2 — the identifier scan (secondary)
//
// With comments, string bodies and regex bodies blanked out, look for the network
// *identifiers* that a property access or a `globalThis` lookup could reach without an
// import: `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `undici`. This catches a call
// that never declares a dependency.
//
// This gate is secondary because a module specifier *is* a string literal, so a scan that
// blanks strings cannot see an import at all. Gate 1 reads the string literals; gate 2 reads
// everything else. Each covers the other's blind spot and neither alone is a proof.
//
// # The scanner, and why it is not a regex
//
// Both gates depend on knowing whether a given match is *code*, and the first draft of this
// file proved how much that matters: it scanned with strings preserved (so specifiers were
// visible) and immediately reported two findings **in its own source** — the template
// literals holding gate 1's own patterns contain the words `import` and `from`, so the scan
// read its own regex source as an import. The fix is not a cleverer pattern; it is one
// length-preserving pass that knows, for every character, whether it is code:
//
//   line comment      blanked, newlines kept
//   block comment     blanked, newlines kept
//   string body       blanked, delimiters kept, escapes skipped
//   template body     blanked, `${ … }` re-enters code, so a call inside an interpolation
//                     is still seen — treating the whole template as opaque would hide
//                     exactly the kind of code a scan exists to find
//   regex body        blanked, delimiters kept (see `isRegexStart` for the division
//                     disambiguation, which is a heuristic and is documented as one)
//
// Blanking rather than deleting keeps every offset in place, so a finding's line number is a
// line number in the source and the specifier pass can look a quote's *content* up by the
// quote's own offset. That is what lets one pass serve both gates without either one having
// to re-lex the file.
//
// # What neither gate can prove
//
// `node:child_process` is on the allowlist — the pipeline must run ffmpeg — so a shelled-out
// `curl` would pass both gates. That is not what this guard claims to cover: the claim is
// "the pipeline's own source names no network dependency and the build completes with no
// packages installed", which is what (a) and (b) together measure. The full claim needs the
// fresh-clone-with-Wi-Fi-off run, and the documentation says so.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

import { AssetAssertionError } from './assert.mjs';

// The builtins the pipeline may name. Each one is here because a shipped module uses it:
//
//   fs, path              every generator reads and writes files
//   url                   `fileURLToPath`, to resolve paths from the module, not the cwd
//   crypto                sha256 of delivered bytes
//   zlib                  `inflateSync` in the dependency-free PNG decoder
//   child_process         spawnSync for ffmpeg / ffprobe / rsvg-convert / convert / montage
//
// `http`, `https`, `net`, `dns`, `tls` and `dgram` are absent on purpose, and so is every
// other builtin. A module that wants one says so here first.
export const ALLOWED_BUILTINS = Object.freeze([
  'child_process',
  'crypto',
  'fs',
  'path',
  'url',
  'zlib',
]);

// The identifiers a network call can reach without an import. Matched as whole words on the
// masked source, so a mention in a comment, a doc block, a string or a regex is not a finding.
export const FORBIDDEN_IDENTIFIERS = Object.freeze([
  'XMLHttpRequest',
  'fetch',
  'sendBeacon',
  'undici',
  'WebSocket',
]);

// The documented negative control: `tools/lib/svg.mjs` carries this exact XML namespace
// string. The scan is required to be blind to it — it is a string body, and it is not a
// module specifier. If a scan ever reports it, the scan is wrong rather than the code.
export const NAMESPACE_CONTROL = Object.freeze({
  file: 'tools/lib/svg.mjs',
  contains: "xmlns: 'http://www.w3.org/2000/svg'",
});

// ---------------------------------------------------------------------------
// The scanner
// ---------------------------------------------------------------------------

// A `/` begins a regex literal when the previous significant token cannot end an operand.
// This is the classic JavaScript ambiguity and there is no exact answer without a full
// parser, so the rule is the usual one: after an operator, an opener, a separator or one of
// the keywords below, `/` opens a regex; after an identifier, a number, a `)` or a `]`, it is
// division. The only construct that can confuse it is a division whose left operand ends in
// a keyword-shaped identifier (`return / 2`), which does not occur in this tree — and the
// consequence of getting it wrong is a mis-blanked region, not a missed import, because
// specifiers come from string literals.
const REGEX_PRECEDING_CHARS = new Set([
  '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '~', '^', '<', '>',
]);
const REGEX_PRECEDING_WORDS = new Set([
  'await', 'case', 'delete', 'do', 'else', 'in', 'instanceof', 'new', 'of', 'return', 'throw',
  'typeof', 'void', 'yield',
]);

const QUOTES = new Set(["'", '"']);

// Scans `source` once and returns:
//
//   mask     the same length as `source`, with every comment body, string body, template body
//            and regex body replaced by spaces. Newlines are preserved verbatim so an offset
//            can be turned into a line number against either text.
//   strings  one entry per string or substitution-free template literal: its opening-quote
//            offset, its closing-quote offset and its decoded-free raw content. Keyed by the
//            opening offset in `byOpen`.
//
// "Raw content" means escapes are *not* interpreted: a specifier is a path, and a JSON-style
// escape in a path is not a thing this pipeline does. A `\` in a specifier would therefore
// read as a backslash, which `classifySpecifier` rejects — the safe direction.
export function scanSource(source) {
  const mask = new Array(source.length);
  const strings = [];
  const stack = [{ kind: 'code' }];
  let i = 0;

  // The previous significant character/word in *code*, for `isRegexStart`.
  let previousChar = '';
  let previousWord = '';

  const top = () => stack[stack.length - 1];

  const maskThrough = (from, to) => {
    for (let k = from; k < to && k < source.length; k += 1) {
      mask[k] = source[k] === '\n' ? '\n' : ' ';
    }
  };

  const noteCode = ch => {
    if (/\s/.test(ch)) return;
    if (/[A-Za-z0-9_$]/.test(ch)) {
      previousWord = /[A-Za-z0-9_$]/.test(previousChar) ? previousWord + ch : ch;
    } else {
      previousWord = '';
    }
    previousChar = ch;
  };

  const isRegexStart = () => {
    if (previousChar === '') return true;
    if (REGEX_PRECEDING_WORDS.has(previousWord)) return true;
    return REGEX_PRECEDING_CHARS.has(previousChar);
  };

  while (i < source.length) {
    const state = top();
    const ch = source[i];
    const next = source[i + 1];

    if (state.kind === 'code') {
      // A `${ … }` substitution is a code frame again, so its closing `}` has to hand control
      // back to the template that opened it. Missing this was a real bug in the first draft:
      // the frame was never popped, so everything after the first substitution in a file was
      // lexed as if it were inside the template — which both hid real code and invented
      // findings. The brace depth is per-frame because a nested object literal
      // (`${{ a: 1 }.a}`) contains `}`s of its own.
      if (state.substitution) {
        if (ch === '{') {
          state.braceDepth += 1;
          mask[i] = ch;
          noteCode(ch);
          i += 1;
          continue;
        }
        if (ch === '}') {
          if (state.braceDepth === 0) {
            stack.pop();
            state.template.segmentStart = i + 1;
            mask[i] = ch;
            previousChar = '}';
            previousWord = '';
            i += 1;
            continue;
          }
          state.braceDepth -= 1;
          mask[i] = ch;
          noteCode(ch);
          i += 1;
          continue;
        }
      }

      if (ch === '/' && next === '/') {
        stack.push({ kind: 'lineComment' });
        maskThrough(i, i + 2);
        i += 2;
        continue;
      }
      if (ch === '/' && next === '*') {
        stack.push({ kind: 'blockComment' });
        maskThrough(i, i + 2);
        i += 2;
        continue;
      }
      if (ch === '/' && isRegexStart()) {
        stack.push({ kind: 'regex' });
        mask[i] = '/';
        i += 1;
        continue;
      }
      if (QUOTES.has(ch)) {
        stack.push({ kind: 'string', open: i, close: i, quote: ch });
        mask[i] = ch;
        i += 1;
        continue;
      }
      if (ch === '`') {
        stack.push({ kind: 'template', open: i, close: i, parts: [], segmentStart: i + 1 });
        mask[i] = ch;
        i += 1;
        continue;
      }
      mask[i] = ch;
      noteCode(ch);
      i += 1;
      continue;
    }

    if (state.kind === 'lineComment') {
      if (ch === '\n') {
        stack.pop();
        mask[i] = '\n';
        i += 1;
        continue;
      }
      maskThrough(i, i + 1);
      i += 1;
      continue;
    }

    if (state.kind === 'blockComment') {
      if (ch === '*' && next === '/') {
        stack.pop();
        maskThrough(i, i + 2);
        i += 2;
        continue;
      }
      maskThrough(i, i + 1);
      i += 1;
      continue;
    }

    if (state.kind === 'regex') {
      if (ch === '\\') {
        maskThrough(i, i + 2);
        i += 2;
        continue;
      }
      if (ch === '[') {
        // A character class: `]` closes it, and a `/` inside it does not end the literal.
        let k = i + 1;
        while (k < source.length && source[k] !== ']') {
          if (source[k] === '\\') k += 1;
          k += 1;
        }
        maskThrough(i, k + 1);
        i = k + 1;
        continue;
      }
      if (ch === '/') {
        stack.pop();
        mask[i] = '/';
        previousChar = '/';
        previousWord = '';
        i += 1;
        continue;
      }
      if (ch === '\n') {
        // An unterminated regex is a syntax error; do not eat the rest of the file for it.
        stack.pop();
        mask[i] = '\n';
        i += 1;
        continue;
      }
      maskThrough(i, i + 1);
      i += 1;
      continue;
    }

    if (state.kind === 'string') {
      if (ch === '\\') {
        maskThrough(i, i + 2);
        i += 2;
        continue;
      }
      if (ch === state.quote) {
        state.close = i;
        mask[i] = ch;
        strings.push({
          open: state.open,
          close: i,
          quote: state.quote,
          content: source.slice(state.open + 1, i),
        });
        stack.pop();
        previousChar = ch;
        previousWord = '';
        i += 1;
        continue;
      }
      if (ch === '\n') {
        // An unterminated string is a syntax error the runtime will report; the scanner must
        // not swallow the rest of the file chasing it.
        stack.pop();
        mask[i] = '\n';
        i += 1;
        continue;
      }
      maskThrough(i, i + 1);
      i += 1;
      continue;
    }

    // template
    if (ch === '\\') {
      maskThrough(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '`') {
      state.close = i;
      state.parts.push(source.slice(state.segmentStart, i));
      mask[i] = '`';
      // A template with no substitution is a string literal for the purposes of gate 1: a
      // specifier written in backticks is still a specifier. One with a substitution is not,
      // and is deliberately not recorded — its content is dynamic and no static scan can
      // evaluate it.
      if (state.parts.length === 1) {
        strings.push({ open: state.open, close: i, quote: '`', content: state.parts[0] });
      }
      stack.pop();
      previousChar = '`';
      previousWord = '';
      i += 1;
      continue;
    }
    if (ch === '$' && next === '{') {
      state.parts.push(source.slice(state.segmentStart, i));
      // A marker so the closing `}` of the substitution can resume the template. The
      // substitution's own braces are counted in `braceDepth`.
      stack.push({ kind: 'code', substitution: true, braceDepth: 0, template: state });
      mask[i] = '$';
      mask[i + 1] = '{';
      previousChar = '{';
      previousWord = '';
      i += 2;
      continue;
    }
    if (ch === '\n') {
      // A newline inside a template is content, but it is also a line in the source, so it is
      // preserved in the mask; the template body is not otherwise copied.
      mask[i] = '\n';
      i += 1;
      continue;
    }
    maskThrough(i, i + 1);
    i += 1;

    // Patching the substitution close is handled at the top of the loop, where `state` is the
    // code frame; see the `state.substitution` branch below.
    continue;
  }

  return {
    mask: mask.join(''),
    strings,
    byOpen: new Map(strings.map(entry => [entry.open, entry])),
  };
}

// ---------------------------------------------------------------------------
// Gate 1 — module specifiers
// ---------------------------------------------------------------------------

// 1-based line for a character offset in text whose newlines match the source's.
export function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

const KEYWORDS = /\b(import|export|from|require)\b/g;

// Skips whitespace in the mask from `index` and returns the offset of the next character.
function skipSpace(mask, index) {
  let j = index;
  while (j < mask.length && /\s/.test(mask[j])) j += 1;
  return j;
}

// The string literal whose delimiter sits at `index`, or null.
function literalAt(scan, index) {
  return scan.byOpen.get(index) ?? null;
}

// Every module specifier in a source, with the line and the syntactic form it took.
//
// The keyword positions come from the masked text (so a keyword inside a comment or a string
// is invisible), and the *specifier itself* comes from the recorded literal (so the string
// body, which is blank in the mask, is available). That split is what makes one pass serve
// both gates.
export function findSpecifiers(source) {
  const scan = typeof source === 'string' ? scanSource(source) : source;
  const { mask } = scan;
  const found = [];
  const seen = new Set();

  const record = (specifier, index, form) => {
    const line = lineAt(mask, index);
    const key = `${line}:${form}:${specifier}`;
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ specifier, line, form });
  };

  KEYWORDS.lastIndex = 0;
  let match;
  while ((match = KEYWORDS.exec(mask)) !== null) {
    const word = match[1];
    const start = match.index;
    const end = start + word.length;

    // A property named `import` or `require` (`loader.require('x')`) is a method call, not a
    // module edge. The same looks-back skips a keyword that is really part of a longer
    // identifier, which `\b` already prevents, so this is only about the dot.
    let back = start - 1;
    while (back >= 0 && /\s/.test(mask[back])) back -= 1;
    if (mask[back] === '.') continue;

    if (word === 'from') {
      const j = skipSpace(mask, end);
      const literal = literalAt(scan, j);
      if (literal) record(literal.content, start, "import/export … from");
      continue;
    }

    if (word === 'import') {
      const j = skipSpace(mask, end);
      if (mask[j] === '(') {
        const k = skipSpace(mask, j + 1);
        const literal = literalAt(scan, k);
        if (literal) record(literal.content, start, 'dynamic import()');
        continue;
      }
      const literal = literalAt(scan, j);
      if (literal) record(literal.content, start, 'bare import');
      continue;
    }

    if (word === 'require') {
      const j = skipSpace(mask, end);
      if (mask[j] !== '(') continue;
      const k = skipSpace(mask, j + 1);
      const literal = literalAt(scan, k);
      if (literal) record(literal.content, start, 'require()');
      continue;
    }

    // `export` only carries a specifier through the `from` branch above.
  }

  found.sort((a, b) => (a.line - b.line) || (a.specifier < b.specifier ? -1 : a.specifier > b.specifier ? 1 : 0));
  return found;
}

// Is `specifier` something this pipeline may import?
//
// Returns `{ ok, kind }`. A relative specifier is fine wherever it points: it resolves to a
// file inside the repository, and `listModules` walks the whole of `tools/` anyway, so every
// module the pipeline loads is scanned as a module of its own.
export function classifySpecifier(specifier) {
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    return { ok: true, kind: 'relative', reason: null };
  }
  const bare = specifier.startsWith('node:') ? specifier.slice('node:'.length) : specifier;
  if (ALLOWED_BUILTINS.includes(bare)) {
    return { ok: true, kind: 'builtin', builtin: bare, reason: null };
  }
  if (specifier.startsWith('node:')) {
    return {
      ok: false,
      kind: 'builtin-not-allowed',
      reason:
        `is the builtin "${specifier}", which is not on the allowlist (${ALLOWED_BUILTINS.join(', ')}) — ` +
        'the pipeline does not reach networks, and adding it here is the deliberate decision that says otherwise',
    };
  }
  return {
    ok: false,
    kind: 'package',
    reason:
      `is the bare specifier "${specifier}" — the pipeline runs with no node_modules, so it cannot import a ` +
      'package; only relative paths and the allowlisted builtins are permitted',
  };
}

// ---------------------------------------------------------------------------
// Gate 2 — network identifiers
// ---------------------------------------------------------------------------

// Identifiers reachable from a global, with no import to catch. Run on the masked source, so a
// mention in a comment, a doc block, a string or a regex is not a finding — which is what the
// namespace control requires.
export function findIdentifiers(source) {
  const scan = typeof source === 'string' ? scanSource(source) : source;
  const { mask } = scan;
  const found = [];
  for (const identifier of FORBIDDEN_IDENTIFIERS) {
    // `\b` on both sides keeps `fetchSomething` and `prefetchCount` out; a property access
    // (`globalThis.fetch`) still matches, which is the case that matters.
    const pattern = new RegExp(`\\b${identifier}\\b`, 'g');
    let match;
    while ((match = pattern.exec(mask)) !== null) {
      found.push({ identifier, line: lineAt(mask, match.index) });
    }
  }
  found.sort((a, b) => (a.line - b.line) || (a.identifier < b.identifier ? -1 : 1));
  return found;
}

// ---------------------------------------------------------------------------
// The tree
// ---------------------------------------------------------------------------

// Every `.mjs` under `tools/`, recursively, sorted. `readdirSync` rather than a glob, because
// the plan's own verification block ran `for f in ../tools/**/*.mjs` under `sh`, where
// `globstar` is off: that expansion silently omits `tools/build-assets.mjs` and every
// `tools/synth/songs/*.mjs`, which is the exact class of false pass this guard exists to
// prevent. (Measured on this machine: `echo tools/**/*.mjs` lists neither.)
export function listModules(root) {
  const files = [];
  const walk = dir => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') continue;
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.mjs')) {
        files.push(full);
      }
    }
  };
  walk(root);
  return files;
}

// Scans one file, returning its findings and what it legitimately used, so the report can
// print what *was* imported rather than only that nothing bad was.
export function scanFile(file, { root } = {}) {
  const source = readFileSync(file, 'utf8');
  const display = root ? path.relative(root, file).split(path.sep).join('/') : file;
  const scan = scanSource(source);

  const findings = [];
  const builtinsUsed = new Set();
  let relativeCount = 0;

  for (const { specifier, line, form } of findSpecifiers(scan)) {
    const verdict = classifySpecifier(specifier);
    if (!verdict.ok) {
      findings.push({ file: display, line, kind: 'specifier', specifier, message: `${form} ${verdict.reason}` });
      continue;
    }
    if (verdict.kind === 'builtin') builtinsUsed.add(verdict.builtin);
    else relativeCount += 1;
  }

  for (const { identifier, line } of findIdentifiers(scan)) {
    findings.push({
      file: display,
      line,
      kind: 'identifier',
      specifier: identifier,
      message:
        `uses "${identifier}" without importing it — it is reachable from a global, so no allowlist would catch ` +
        'it; the pipeline must make no network call',
    });
  }

  return { file: display, findings, builtinsUsed: [...builtinsUsed].sort(), relativeCount };
}

// The whole tree. Returns a report the orchestrator prints and asserts on; it does not throw,
// so a caller can print the detail before failing.
export function scanTree(toolsDir, { root = path.dirname(toolsDir) } = {}) {
  const files = listModules(toolsDir);
  if (files.length === 0) {
    throw new AssetAssertionError(
      path.relative(root, toolsDir) || toolsDir,
      'no .mjs modules were found — a scan of an empty tree passes for the wrong reason',
    );
  }

  const findings = [];
  const builtinsUsed = new Set();
  let relativeCount = 0;
  for (const file of files) {
    const result = scanFile(file, { root });
    findings.push(...result.findings);
    for (const builtin of result.builtinsUsed) builtinsUsed.add(builtin);
    relativeCount += result.relativeCount;
  }

  return {
    fileCount: files.length,
    files: files.map(file => path.relative(root, file).split(path.sep).join('/')),
    findings,
    builtinsUsed: [...builtinsUsed].sort(),
    relativeCount,
  };
}

// The two-gate verdict. Throws on any finding, naming every one, because a scan that printed
// thirty lines and exited 0 would be a warning wearing a gate's clothes.
export function assertOfflineScan(report) {
  if (report.findings.length === 0) return report;

  const lines = report.findings.map(finding => `  ${finding.file}:${finding.line}  ${finding.message}`);
  throw new AssetAssertionError(
    'tools/',
    `${report.findings.length} offline finding(s) across ${report.fileCount} module(s):\n${lines.join('\n')}`,
  );
}

// ---------------------------------------------------------------------------
// Half (b): no packages
// ---------------------------------------------------------------------------

// The pipeline's second offline claim, and the one that is checkable without a network
// namespace: the build completes with `lyra/node_modules/` absent. If the pipeline imported a
// package, this run would not start at all.
//
// Returns `true` when the directory is absent. A `node_modules/` that is present but empty is
// still an npm install's ghost, and the claim is "this build needed none".
export function nodeModulesAbsent(modulesDir) {
  try {
    return !statSync(modulesDir).isDirectory();
  } catch (error) {
    if (error.code === 'ENOENT') return true;
    throw error;
  }
}

// What the guard proves and what it does not, printed with the report so a reader of a build
// log cannot come away with the stronger claim. A substitute and a caveat, not a proof.
export const OFFLINE_CLAIM = Object.freeze({
  proves: [
    'no module under tools/ imports anything but a relative path or an allowlisted builtin',
    'no module under tools/ reaches fetch, XMLHttpRequest, WebSocket, sendBeacon or undici',
    'the build completes with lyra/node_modules/ absent, so it needs no package and no registry',
  ],
  doesNotProve: [
    'that no process made a network call: ffmpeg, rsvg-convert and ImageMagick are spawned and are not scanned',
    'that a network namespace could not reach a socket — unshare -rn is refused in this sandbox (Operation not permitted)',
  ],
  humanProof: 'the numbered one-minute fresh-clone-with-Wi-Fi-off procedure in lyra/docs/asset-pipeline.md',
});
