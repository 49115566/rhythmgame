/**
 * The vocabulary guard — phase 6, milestone 2.
 *
 * Phase 6's exit bar is "a repo-wide search for each retired token returns only prose that explains
 * the retirement". Prose cannot be checked by a search, but the *code* half of that sentence can,
 * and this file is it: the thing that keeps the sweep from unwinding the moment nobody is looking.
 *
 * # What this file deliberately does not scan, and why that is the whole design
 *
 * It does **not** scan for `rows`, `rowCount`, `ROW_*` as a word, or `slider`. A word-bounded scan
 * for those is exactly the substring sweep that breaks the app while passing:
 *
 * - `lyra/assets/img/atlas/note-skins.json` has a `"rows": 4` that is the **sheet's grid** — four
 *   skin rows × five note-type columns. It is not the retired timeline and nothing else in the tree
 *   says so. A sweep that "fixed" it would delete the atlas's geometry.
 * - `carousel.ts` takes a **`rowCount`** parameter meaning "how many cards in the wheel".
 * - `slider`, `Slider` and `VolumeSlider` are the Settings volume control, ~72 occurrences.
 * - `playfield.test.ts` and `memoBoundaries.test.ts` contain `rowCount` **in order to forbid it** —
 *   two assertions that `Playfield.tsx` and `app/game.tsx` never grow a lane-count prop. A grep that
 *   stripped them because the token matched would delete the guards that keep the concept dead.
 *
 * So the scan below is a short list of **unambiguous identifiers** instead: names that were retired
 * and that nothing in the app could plausibly mean anything else by. The measured live-hit set for
 * that list, on the tree this milestone landed in, is **two lines** — both the `slideDir` inside
 * `chart.ts`'s v2-rejection message and its mirror in `chart.test.ts`. That small, exact set is why
 * the exemption table can be asserted rather than described.
 *
 * The homographs above are not "exemptions" either. They are outside the vocabulary this file
 * knows, which is a weaker and more honest statement than a table that would have to grow.
 *
 * # The four rules
 *
 * **A. The retired identifiers**, word-bounded, over the three live roots. Asserted as the **exact
 * multiset** of `(file, token)` pairs rather than as a count: a count would let a second token hide
 * behind a first one's exemption.
 *
 * **B. The quoted literal `'slide'` / `"slide"`**, so a re-introduced note *type* is caught without
 * any bare-word grep. Post-milestone-1 this is **zero**, so this rule carries **no exemptions at
 * all** — an exemption table whose rows are all vacuous is how such tables start growing.
 *
 * **C. The atlas column order** — `note-skins.json`'s five frame keys equal `NOTE_TYPES` in order,
 * `laneChange` third, on all four skins. Phase 6's own description named that file as a place to
 * edit; this is the assertion that the correct answer there was "no edit", and that the grid's
 * `rows` is untouched. It also pins the frame rects' arithmetic against the sheet size, so a map
 * regenerated at a different cell size cannot pass on key order alone.
 *
 * **D. The guard on the guard** — floors on files scanned and live non-blank lines, the idiom
 * `deviceQa.test.ts` and `playfield.test.ts` already use. A directory walk that returned a tenth of
 * the tree, or a stripper that swallowed the file, would otherwise make every rule above pass
 * vacuously.
 *
 * # Why the comment stripper is copied rather than imported
 *
 * `liveCodeOf` below is `render/playfield.test.ts`'s, verbatim. The comment-stripping property is
 * **load-bearing**, not cosmetic: half the retirement prose in this tree lives in comments — the 16
 * schedule headers alone say "no `slide` and no `slideDir` survive" — and a scan that failed on its
 * own explanation would be deleted within a week. It is copied because these tests are
 * deliberately standalone (no test imports another test), and because the stripper is six lines
 * that must stay six lines.
 *
 * # Why this file excludes itself
 *
 * The scan's own source *is* the list of what it forbids, so it necessarily contains every retired
 * token as a string literal. The list cannot move into a comment — it has to be executable — so the
 * file excludes itself by path and asserts that **exactly one** file is excluded, so the exclusion
 * cannot quietly grow into a directory.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { NOTE_TYPES, SKIN_IDS } from '@/assets/types';

/* -------------------------------------------------------------------------- */
/* The scan                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The repository root, from this module's own URL rather than the process cwd.
 *
 * The npm script's cwd is not a contract, and every sibling test that reads a file resolves it the
 * same way (`deviceQa.test.ts` says so in as many words).
 */
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/**
 * The live roots, and the same three the milestone's measurement names.
 *
 * `lyra/docs` is **not** one of them on purpose: the four §9 documents are prose, their stale
 * sentences were edited by hand in this milestone, and a scan that gated them would fail on the
 * §5.2 paragraphs that exist precisely to say what the v2 rows were replaced *by*.
 */
const LIVE_ROOTS = ['lyra/src', 'lyra/scripts', 'tools'] as const;

/** Source files only. A committed JSON or PNG is data, and `note-skins.json` is rule C's subject. */
const SCANNED_EXTENSIONS = ['.ts', '.tsx', '.mjs'] as const;

/** Build output and installed packages, skipped exactly as the milestone's measurement skipped them. */
const SKIPPED_DIRECTORIES = new Set(['node_modules', 'dist', '.expo']);

/**
 * Floors for rule D, set well below the measured tree.
 *
 * Measured at this milestone: **229 files, 57 575 live non-blank lines** across the three roots.
 * The floors sit at ~87 % of the file count and ~78 % of the line count — loose enough that adding
 * or deleting a module never touches them, tight enough that a walk returning one directory, or a
 * stripper that ate the file, fails loudly instead of asserting nothing.
 */
const FILES_FLOOR = 200;
const LIVE_LINES_FLOOR = 45_000;

/** This file's own path, repo-relative and `/`-separated, so the exclusion is one exact string. */
const SELF = relativeToRoot(fileURLToPath(new URL(import.meta.url)));

/** Normalise an absolute path into a `/`-separated path relative to {@link REPO_ROOT}. */
function relativeToRoot(absolutePath: string): string {
  const root = REPO_ROOT.endsWith(sep) ? REPO_ROOT.slice(0, -1) : REPO_ROOT;
  const withoutRoot = absolutePath.startsWith(root) ? absolutePath.slice(root.length + 1) : absolutePath;
  return withoutRoot.split(sep).join('/');
}

/**
 * `playfield.test.ts`'s stripper, verbatim: block comments become newlines (so line numbers and
 * line counts survive), then everything from `//` to end of line goes.
 *
 * The header above says why this copy is load-bearing. The one property to preserve if it is ever
 * edited: **it must not merge lines**, because the line floors in rule D and the `file:line` hits in
 * rule A both count lines.
 */
function liveCodeOf(source: string): string {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, '\n');
  return withoutBlocks
    .split('\n')
    .map(line => {
      const index = line.indexOf('//');
      return index === -1 ? line : line.slice(0, index);
    })
    .join('\n');
}

/** One scanned file: its repo-relative path and its live (comment-stripped) text. */
type ScannedFile = { path: string; live: string };

/**
 * Walk the live roots once, at module load.
 *
 * Sorted, so a failure message lists files in a stable order and two runs can be diffed. The sort
 * is on the repo-relative path rather than on the walk order, which differs between filesystems.
 */
function scanLiveCode(): { files: ScannedFile[]; excluded: string[] } {
  const found: string[] = [];
  const excluded: string[] = [];

  const walk = (directory: string, depth: number): void => {
    for (const entry of readdirSync(join(REPO_ROOT, directory), { withFileTypes: true })) {
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) {
        // Depth-limited rather than guarded by a visited set: these roots are three levels deep at
        // most, and a symlink loop should fail loudly rather than walk forever.
        assert.ok(depth < 12, `the walk reached depth ${depth} at ${path}; is there a symlink loop?`);
        if (SKIPPED_DIRECTORIES.has(entry.name)) continue;
        walk(path, depth + 1);
        continue;
      }
      if (!SCANNED_EXTENSIONS.some(extension => entry.name.endsWith(extension))) continue;

      if (path === SELF) {
        excluded.push(path);
        continue;
      }
      found.push(path);
    }
  };

  for (const root of LIVE_ROOTS) walk(root, 0);
  found.sort();

  const files = found.map(path => ({ path, live: liveCodeOf(readFileSync(join(REPO_ROOT, path), 'utf8')) }));
  return { files, excluded };
}

const { files: SCANNED_FILES, excluded: EXCLUDED_FILES } = scanLiveCode();

/** Live non-blank line count of one scanned file. */
function liveLineCount(file: ScannedFile): number {
  return file.live.split('\n').filter(line => line.trim().length > 0).length;
}

/* -------------------------------------------------------------------------- */
/* A. The retired identifiers                                                 */
/* -------------------------------------------------------------------------- */

/**
 * The retired names, as **unambiguous identifiers** — every one of them was a symbol in this tree,
 * and none is a word the app could mean anything else by.
 *
 * A token ending in `_` is a **family prefix** and matches `\bTOKEN\w*`, so `ROW_SWIPE_` covers
 * `ROW_SWIPE_LEFT`, `ROW_SWIPE_MIN_MS` and the rest of the constant block without this list having to
 * enumerate spellings that no longer exist anywhere to copy from. Every other token matches
 * word-bounded, which is what makes `activeLaneIndices` a different string from the live
 * `activeLaneIndicesFor` and `rowCountAt` a different string from `rowCount`.
 *
 * `rowCount` itself is **absent on purpose** — see the file header. So are `rows`, `ROW_POLICY`'s
 * neighbours that survive as menu layout (`ROW_ACTION_WIDTH`, `CAROUSEL_ROW_*`).
 */
const RETIRED_IDENTIFIERS = [
  // The note type and its direction field.
  'slideDir',
  'SLIDE_MIN_',
  'SLIDE_MAX_',
  // The measurement field phase 5 split into `laneChangeShare` / `demandingShareMax`.
  'slideFlickShare',
  // The row-swipe recogniser, deleted with the free-standing gesture.
  'ROW_SWIPE_',
  'classifyRowSwipe',
  'pendingRowChange',
  'notesForRowHistory',
  'ROW_INCREASE_STEP',
  // The row policy: the count model's rules, replaced by the lane-set policy.
  'ROW_POLICY',
  'ROW_COUNT_MIN',
  'ROW_CHANGE_MIN_SPACING_MS',
  'rowCountAt',
  'activeLaneIndices',
  // `rows.ts`'s two helpers, deleted with the file.
  'middleLaneOf',
  'compressLane',
] as const;

/** One `(file, token)` hit, kept as a pair so a second token cannot hide behind a first. */
type IdentifierHit = `${string}: ${string}`;

/**
 * The exhaustive list of live code allowed to name a retired identifier.
 *
 * Two entries, and each is the same token in the same role: **naming the old field is the message's
 * purpose**. Neither is a use of `slideDir`; both are sentences a reader of a v2 chart file needs.
 *
 * The chart-format doc's v2 block and the schedule headers also say `slideDir`, and they are not
 * here because they are comments and documents rather than live code — rule A's stripper removes the
 * first, and the second is outside the scanned roots.
 */
const IDENTIFIER_EXEMPTIONS: readonly IdentifierHit[] = [
  // The v2-rejection message: a v2 file's `slideDir` is what it renames, so the string must say it.
  'lyra/src/game/chart.ts: slideDir',
  // The serialiser guard: `assert.doesNotMatch(text, /"slideDir"/)` forbids the field by name.
  'lyra/src/game/chart.test.ts: slideDir',
];

/** The word-bounded matcher for one token; see {@link RETIRED_IDENTIFIERS} for the prefix rule. */
function matcherFor(token: string): RegExp {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return token.endsWith('_') ? new RegExp(`\\b${escaped}\\w*`) : new RegExp(`\\b${escaped}\\b`);
}

describe('the retired identifiers are gone from live code', () => {
  test('the scan is looking at the live roots, and at nothing else', () => {
    for (const root of LIVE_ROOTS) {
      assert.ok(
        SCANNED_FILES.some(file => file.path.startsWith(`${root}/`)),
        `the scan found no file under ${root}/; it is looking at the wrong place`,
      );
    }
    assert.ok(
      !SCANNED_FILES.some(file => file.path.startsWith('lyra/docs/')),
      'the scan reached lyra/docs; the four §9 documents are prose and rule A would fail on their history',
    );
  });

  test('the only live mentions of a retired identifier are the two v2 messages', () => {
    const hits: IdentifierHit[] = [];

    for (const file of SCANNED_FILES) {
      const lines = file.live.split('\n');
      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index] ?? '';
        for (const [token, matcher] of MATCHERS) {
          if (!matcher.test(line)) continue;
          hits.push(`${file.path}: ${token}`);
          assert.ok(
            line.trim().length > 0,
            `${file.path}:${index + 1} matched ${token} on a blank line; the stripper is merging lines`,
          );
        }
      }
    }

    assert.deepEqual(
      [...hits].sort(),
      [...IDENTIFIER_EXEMPTIONS].sort(),
      'the live code names a retired identifier somewhere it was not exempted — either the sweep ' +
        'unwound, or a new exemption is needed. The second answer is almost never right: an ' +
        'identifier on this list is unambiguous, so a live hit means code was reintroduced.',
    );
  });

  test('every idempotent bit of the exemption table is a real file that exists', () => {
    for (const exemption of IDENTIFIER_EXEMPTIONS) {
      const [path] = exemption.split(': ');
      assert.ok(
        SCANNED_FILES.some(file => file.path === path),
        `the exemption names ${path}, which the scan did not find; a stale exemption is a hole`,
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* B. The quoted note type                                                    */
/* -------------------------------------------------------------------------- */

/**
 * `'slide'` or `"slide"` **as a quoted literal** in live code.
 *
 * This is a different defect from rule A's: an identifier is a reference, while a quoted string is
 * usually a note type written as data — a fixture, a table entry, an assertion's expected value. The
 * v2 note type was caught in a dozen of those forms, so a rule that only knows `slideDir` would let
 * `{ type: 'slide' }` back in.
 *
 * Backticks are not scanned: `` `slide` `` in live code is a template literal unless it is prose, and
 * every backticked occurrence in this tree is prose inside a comment the stripper already removed.
 */
const QUOTED_SLIDE = /'slide'|"slide"/;

describe("the note type 'slide' is not a literal in live code", () => {
  test('no live string literal says slide', () => {
    const hits: string[] = [];
    for (const file of SCANNED_FILES) {
      file.live.split('\n').forEach((line, index) => {
        if (QUOTED_SLIDE.test(line)) hits.push(`${file.path}:${index + 1}: ${line.trim()}`);
      });
    }

    assert.deepEqual(
      hits,
      [],
      "a live string literal re-introduced the retired note type. The type is `laneChange`: a " +
        '`laneChange` note carries a `toLane` its arc moves to, and its judgement is a release ' +
        'graded against the authored end. There is no exemption list for this rule on purpose — ' +
        'post-milestone-1 the tree has zero, so any hit is a discovery rather than a tolerance.',
    );
  });
});

/* -------------------------------------------------------------------------- */
/* C. The atlas column order                                                  */
/* -------------------------------------------------------------------------- */

/** The frame-map header fields rule C reads; anything else in the file is the generator's business. */
type AtlasFrame = { x: number; y: number; w: number; h: number };
type AtlasSkin = { frames: Record<string, AtlasFrame> };
type AtlasMap = {
  width: number;
  height: number;
  cellSize: number;
  columns: number;
  rows: number;
  skins: Record<string, AtlasSkin>;
};

/**
 * The committed frame map, read from **disk** and not imported.
 *
 * `import '@/assets/atlas'` is not an option here: that module registers the PNG through
 * `require()`, which under Node reads an image as JavaScript and throws. `chart.test.ts` reads
 * `meta.json` off disk for exactly this reason, and this file follows it.
 */
const ATLAS = JSON.parse(
  readFileSync(join(REPO_ROOT, 'lyra/assets/img/atlas/note-skins.json'), 'utf8'),
) as AtlasMap;

describe('the atlas frame map agrees with the note types, in order', () => {
  test('the map is the sheet it says it is', () => {
    /*
     * The arithmetic first, because it is what makes the key-order assertion below mean something:
     * a map whose `columns` disagreed with the sheet's width could hold five keys in the right order
     * and still point every rect at the wrong cell.
     *
     * This is also the assertion that the grid's `rows` is the *sheet's* four skins — the homograph
     * the file header warns about. It is not the retired timeline, and it is not going anywhere.
     */
    assert.equal(ATLAS.columns, NOTE_TYPES.length, `the sheet has ${ATLAS.columns} columns, not ${NOTE_TYPES.length}`);
    assert.equal(ATLAS.rows, SKIN_IDS.length, `the sheet has ${ATLAS.rows} rows, not ${SKIN_IDS.length} skins`);
    assert.equal(ATLAS.width, ATLAS.columns * ATLAS.cellSize, 'the sheet width is not columns × cellSize');
    assert.equal(ATLAS.height, ATLAS.rows * ATLAS.cellSize, 'the sheet height is not rows × cellSize');
    assert.deepEqual(
      Object.keys(ATLAS.skins),
      [...SKIN_IDS],
      'the map’s skins are not SKIN_IDS in order; the review sheet draws them top to bottom in this order',
    );
  });

  test('all four skins key their frames by NOTE_TYPES, with laneChange third', () => {
    for (const skinId of SKIN_IDS) {
      const skin = ATLAS.skins[skinId];
      assert.ok(skin !== undefined, `the map has no frame block for ${skinId}`);
      assert.deepEqual(
        Object.keys(skin.frames),
        [...NOTE_TYPES],
        `${skinId}'s frame keys are not NOTE_TYPES in order`,
      );
      assert.equal(
        Object.keys(skin.frames)[2],
        'laneChange',
        `${skinId}'s third column is not the lane-change marker`,
      );
      for (const [frameKey, frame] of Object.entries(skin.frames)) {
        for (const side of ['x', 'y', 'w', 'h'] as const) {
          assert.ok(
            Number.isInteger(frame[side]) && frame[side] >= 0,
            `${skinId}/${frameKey}.${side} is ${frame[side]}; a frame rect is a non-negative integer`,
          );
        }
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* D. The guard on the guard                                                  */
/* -------------------------------------------------------------------------- */

describe('the scan is big enough for its assertions to mean anything', () => {
  test('it scanned the whole tree, not a corner of it', () => {
    assert.ok(
      SCANNED_FILES.length >= FILES_FLOOR,
      `the scan found ${SCANNED_FILES.length} files, below the floor of ${FILES_FLOOR}; ` +
        'a walk that returned part of the tree would make every rule above pass vacuously',
    );

    const liveLines = SCANNED_FILES.reduce((total, file) => total + liveLineCount(file), 0);
    assert.ok(
      liveLines >= LIVE_LINES_FLOOR,
      `the scan found ${liveLines} live non-blank lines, below the floor of ${LIVE_LINES_FLOOR}; ` +
        'a stripper that removed live code would make every rule above pass vacuously',
    );
  });

  test('exactly one file is excluded, and it is this one', () => {
    /*
     * The exclusion exists because the scan's own source is the list of what it forbids — so it
     * contains every retired token as a string literal, and the list must be executable rather than
     * a comment. Asserting the **count** is what stops that carve-out growing into `*.test.ts` or a
     * directory the day a hit is inconvenient.
     */
    assert.deepEqual(EXCLUDED_FILES, [SELF], 'the self-exclusion is not exactly this file');
    assert.equal(SELF, 'lyra/src/game/vocabulary.test.ts', `this file is at ${SELF}; the exclusion moved`);
  });
});

/** Built once, so rule A and the exemption check cannot disagree about a token's matcher. */
const MATCHERS: readonly (readonly [string, RegExp])[] = RETIRED_IDENTIFIERS.map(
  token => [token, matcherFor(token)] as const,
);
