/**
 * The full playthrough script, read off disk — phase 9, milestone 10.
 *
 * `docs/device-testing.md` §13 is the phase's closing deliverable: every flow, every route, in
 * order, with a pass condition and a recording block. Prose cannot be *verified*, but its
 * **completeness** can be, and completeness is the claim the milestone actually makes ("every flow,
 * every route"). This file is that claim, expressed as the one thing a diff cannot show: a route
 * that `app/` gained and §13 never learned about, a song or a tier the script forgot, an edge case
 * the description names and the walk skips, a recording cell left blank.
 *
 * # Why this needs a test rather than an eyeball
 *
 * §13 is the longest section in a 1 400-line document and it is meant to grow every phase. The
 * failure it guards against is not a wrong sentence — it is a *missing step*: a new route with no
 * procedure, a fifth song, a difficulty tier nobody walks. Each of those reads as complete from a
 * diff of the section's headings, and none of them is noticed by a reviewer scrolling once.
 * `budget.test.ts` and `schemaDoc.test.ts` exist for the same reason one milestone earlier, and
 * `wireframeMapping.test.ts` before them.
 *
 * # What is asserted, in the order the file asserts it
 *
 * 1. **The document is substantial** before anything is read out of it, so a truncated file cannot
 *    pass the section searches below (`schemaDoc.test.ts`'s first assertion, and `menuScreens.test.ts`
 *    before it).
 * 2. **The heading exists, names phase 9, and §13 is present exactly once.** Number *and*
 *    phase name, because either alone is ambiguous — a §13 titled "the playthrough" could be any
 *    phase's. Exactly once, because a duplicated §13 is two records of one walk and the section
 *    slice below would read only the first. What *follows* §13 is admitted rather than forbidden:
 *    §10, §11 and §12 were each appended after what was then the last section, so phase 7's own
 *    checklist is §14 and the rule that §13 is the end of the document became a rule that the
 *    section after it is this run's — dated, and every verdict `NOT-RUN` (group 8).
 * 3. **Every player route in `app/` is named in §13, in backticks.** Enumerated from disk, not from
 *    a list written here: `telemetryScreens.test.ts`'s total-scan idiom, so a route added tomorrow
 *    is covered the day it lands. Backticks rather than a bare mention, so a route named in passing
 *    in a sentence about navigation does not satisfy a check that is supposed to prove a *step*.
 * 4. **The two device harnesses are named too, but they are not part of the ordered walk.** They are
 *    instruments rather than flows and the walk does not visit them in sequence, but Home's `DiagLink`
 *    band reaches them and a tester will press them — a scan that reported full coverage while the
 *    band was unwalked would be worse than no scan.
 * 5. **Four songs and four difficulties**, imported from `@/assets/types` rather than retyped.
 *    `schemaDoc.test.ts`'s `KIT_TASKS` rule: a test that spelled `'neon-skyline'` itself would be a
 *    second copy of the vocabulary and would not notice a song being renamed.
 * 6. **The four named edge cases** from the description, by name and case-insensitively.
 * 7. **The recording block is a block, and it has no unfilled cell.** `check-tuning-doc.mjs`'s
 *    table-cell rule, reimplemented here over this section only — see "Why a copy" below.
 * 8. **The section says whether the session ran**, so a reader cannot infer a completed phase from an
 *    empty table, and the three phase-9 items this build does not have are named rather than written
 *    around.
 * 9. **The section that follows §13 is this run's checklist, and it is honest about not having run.**
 *    §14 exists, names its subject (the lane mechanic) and the phase it belongs to, is **dated**,
 *    carries the seven items the description lists, and every verdict in it reads `NOT-RUN` with its
 *    reason in the same row. This is what replaced "§13 is the last numbered section": the walk is
 *    the last thing a *tester* does, not the last thing the document records, and an append that
 *    says `NOT-RUN` and when is a record rather than an unfinished section.
 * 10. **`wireframe-mapping.md` still has ten rows**, re-read *after* this milestone edited that
 *    document. `budget.test.ts` repeats its predecessors' contracts after editing their file for this
 *    reason: a scan that only ever ran before the edit would miss a regression made by it.
 *
 * # What this file cannot prove, and this is the honest half
 *
 * **That anybody played the game.** Every assertion here holds just as well over a section that was
 * written and never walked. What distinguishes a script from a record is the recording block's
 * honesty vocabulary (group 8), and even that is words rather than evidence: a section that says
 * `NOT MEASURED` is honest only because a person chose not to invent a figure, which is not
 * something a regex can check. The milestone's real gate — "the playthrough ran, with its figures
 * recorded" — is therefore a person with a phone, and this file says so rather than implying
 * otherwise.
 *
 * Nor does it assert any *figure*: no grade, no timing, no frame rate. `schemaDoc.test.ts` refuses
 * to test what a document has not measured, and demanding a number here would be the pressure to
 * invent one. §12.5 of the same document puts it plainly for its own section, and the rule does not
 * weaken because the section is longer.
 *
 * # Why a copy of the cell rule rather than a call to it
 *
 * `scripts/check-tuning-doc.mjs` exports `checkTuningDoc(markdown)`, and it is deliberately not
 * called from here: its rules 2–7 are keyed to `docs/gameplay-tuning.md`'s section numbers and its
 * §8 criterion table, so pointed at this document it would report findings about sections that are
 * not supposed to exist here. What does transfer is the two small pieces this file reimplements —
 * `clean()` (strip markdown, collapse whitespace) and the placeholder set `{tbd, not recorded}` —
 * and the header of the original records why that split is the right one. One rule is added that the
 * original does not need: **no empty data cell**, because an empty cell is the shape a careless fill
 * leaves behind and §12 of the same document shows what an honest absence looks like instead.
 *
 * Both documents are read through `import.meta.url`, not the process cwd — the npm script's cwd is
 * not a contract, and every sibling test here reads its document the same way.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { DIFFICULTY_IDS, SONG_IDS } from '@/assets/types';

/* -------------------------------------------------------------------------- */
/* Reading the two documents                                                  */
/* -------------------------------------------------------------------------- */

/** `docs/device-testing.md`, resolved from this module's URL. */
const DEVICE_DOC = readFileSync(fileURLToPath(new URL('../../docs/device-testing.md', import.meta.url)), 'utf8');

/** `docs/wireframe-mapping.md`, resolved the same way. */
const WIREFRAME_DOC = readFileSync(fileURLToPath(new URL('../../docs/wireframe-mapping.md', import.meta.url)), 'utf8');

/**
 * `## 13.` up to the next `## <digit>` heading, or `''` when the section is missing.
 *
 * Sliced rather than searched globally: a document-wide `includes('/settings')` would pass a §13
 * that never mentions Settings, because eleven sections above it do. §13 is last today, so the
 * slice normally runs to the end of the file — the boundary search is what keeps that from being an
 * assumption.
 */
function section13Of(markdown: string): string {
  const start = markdown.indexOf('\n## 13.');
  if (start === -1) return '';
  const body = markdown.slice(start);
  const next = body.slice(1).search(/\n## \d/);
  return next === -1 ? body : body.slice(0, next + 1);
}

const SECTION = section13Of(DEVICE_DOC);

/**
 * `## 14.` up to the next `## <digit>` heading, or `''` when the section is missing.
 *
 * The same slice as `section13Of`, for the section phase 7 appended after the walk. Sliced rather
 * than searched globally for the same reason: a document-wide test for `NOT-RUN` would pass a §14
 * that never carried a checklist, because §11, §12 and §13 all use the word.
 */
function section14Of(markdown: string): string {
  const start = markdown.indexOf('\n## 14.');
  if (start === -1) return '';
  const body = markdown.slice(start);
  const next = body.slice(1).search(/\n## \d/);
  return next === -1 ? body : body.slice(0, next + 1);
}

const LANE_SECTION = section14Of(DEVICE_DOC);

/* -------------------------------------------------------------------------- */
/* The routes, enumerated from disk                                           */
/* -------------------------------------------------------------------------- */

/** `lyra/app/`, resolved from this module's URL. */
const APP_DIRECTORY = new URL('../../app/', import.meta.url);

/**
 * The one top-level file in `app/` that is not a route, and why.
 *
 * `_layout.tsx` is the `<Stack>` that declares the other screens; it is reached by existing, not by
 * navigating to it. Requiring a step for it in §13 would force a meaningless instruction ("now visit
 * the layout"), and ignoring it silently would let the next non-route file be ignored too. So it is
 * a **single name in a single place**, with its reason asserted below — `telemetryScreens.test.ts`'s
 * `DEVICE_EXCEPTIONS` shape.
 */
const NON_ROUTE_FILES = [
  {
    file: '_layout.tsx',
    why: 'the Stack that declares the routes, so it exists rather than being reached',
  },
] as const;

/** One file in `app/`, and the route path a player reaches it by. */
type RouteFile = { file: string; route: string };

/** The route a top-level `app/` file serves: `index` is `/`, everything else is `/<name>`. */
function routeFor(file: string): string {
  const stem = file.replace(/\.tsx?$/, '');
  return stem === 'index' ? '/' : `/${stem}`;
}

/**
 * Every player route, read off disk.
 *
 * Top-level files only, `.ts`/`.tsx` only — the idiom `telemetryScreens.test.ts:259` established
 * for the same directory.
 */
function playerRoutes(): RouteFile[] {
  const exempt: readonly string[] = NON_ROUTE_FILES.map(entry => entry.file);
  return readdirSync(APP_DIRECTORY, { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.tsx?$/.test(entry.name))
    .map(entry => entry.name)
    .filter(name => !exempt.includes(name))
    .sort()
    .map(file => ({ file, route: routeFor(file) }));
}

/** The harness screens under `app/dev/` and `app/spike/`, as the paths Home's band reaches. */
function harnessRoutes(): string[] {
  const root = APP_DIRECTORY;
  const paths: string[] = [];
  for (const dir of readdirSync(root, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    for (const entry of readdirSync(new URL(`${dir.name}/`, root), { withFileTypes: true })) {
      if (!entry.isFile() || !/\.tsx?$/.test(entry.name)) continue;
      const stem = entry.name.replace(/\.tsx?$/, '');
      paths.push(stem === 'index' ? `/${dir.name}` : `/${dir.name}/${stem}`);
    }
  }
  return paths.sort();
}

const ROUTES = playerRoutes();
const HARNESS_ROUTES = harnessRoutes();

/* -------------------------------------------------------------------------- */
/* 1. The document, before anything is read out of it                         */
/* -------------------------------------------------------------------------- */

describe('device-testing.md is a document, so the section search means something', () => {
  test('it is long enough to be the device record', () => {
    // A guard on the guard, first, in this repository's idiom — and the same floor `budget.test.ts`
    // and `schemaDoc.test.ts` use, so the three cannot drift apart in what "substantial" means.
    assert.ok(
      DEVICE_DOC.length > 20_000,
      `docs/device-testing.md is ${DEVICE_DOC.length} chars — too short to be the device record`,
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The heading, and its position in the document                           */
/* -------------------------------------------------------------------------- */

describe('the playthrough is §13, it names phase 9, and it appears once', () => {
  test('there is an "## 13." heading naming phase 9', () => {
    const heading = /^## 13\.\s+(.*)$/m.exec(DEVICE_DOC);
    // `assert.ok` rather than `assert.notEqual`: an `assert` statement narrows the type, a call does
    // not, and `strict` is on — so this is the form that both fails the test and typechecks.
    assert.ok(heading !== null, 'docs/device-testing.md has no "## 13." heading');
    assert.ok(/phase 9/i.test(heading[1]), `§13's heading is "${heading[1]}"; it must name phase 9`);
  });

  test('§13 appears exactly once', () => {
    /*
     * This test used to assert that §13 was the **last** numbered section, on the reasoning that "a
     * section appended after the full walk is a section that reads as unfinished". Phase 7 is the
     * counter-example that reasoning did not anticipate: the walk is the *last thing a tester does*,
     * not the last thing the document records, and every append before this one (§10 phase 7, §11
     * phase 8, §12 phase 9) had the same shape. The rule now keeps the half that was load-bearing —
     * a duplicated §13 is two records of one walk, and `section13Of` would read only the first — and
     * the section that follows it is checked by group 8 below instead of being forbidden.
     */
    const numbers = [...DEVICE_DOC.matchAll(/^## (\d+)\./gm)].map(match => Number(match[1]));
    assert.ok(numbers.length >= 13, `the document has ${numbers.length} numbered sections; §13 is missing`);
    assert.equal(numbers.filter(number => number === 13).length, 1, '§13 appears more than once');
  });

  test('the section is long enough to be a script rather than a summary', () => {
    // A floor on the *slice*, not on the file: a stub section inside a long document is exactly the
    // shape this assertion exists to reject.
    assert.ok(SECTION.length > 12_000, `§13 is only ${SECTION.length} chars — too short to be every flow`);
  });

  test('it has a recording subsection, and a failure table', () => {
    // Named by their own words rather than by number, so renumbering a subsection is not a failure
    // while deleting one is.
    assert.ok(
      /^### 13\.\d+ The recording$/m.test(DEVICE_DOC),
      '§13 has no "The recording" subsection, so a reader cannot tell what the session produced',
    );
    assert.ok(
      /^### 13\.\d+ What a failure looks like$/m.test(DEVICE_DOC),
      '§13 has no "What a failure looks like" subsection — the failures have no next step',
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Every route a player can reach                                          */
/* -------------------------------------------------------------------------- */

describe('every route in app/ is walked by name', () => {
  test('the scan found the routes it thinks it found', () => {
    // The guard on the guard. A directory walk that returned four files would make every loop below
    // a quarter of the claim and still pass.
    assert.ok(
      ROUTES.length >= 12,
      `only ${ROUTES.length} player routes found (${ROUTES.map(entry => entry.route).join(', ')}); the scan is looking at the wrong place`,
    );
    assert.ok(ROUTES.some(entry => entry.route === '/'), 'the scan found no index route');
    assert.ok(ROUTES.some(entry => entry.route === '/game'), 'the scan found no gameplay route');
  });

  test('the subdirectories are exactly the two documented harnesses', () => {
    /*
     * `app/dev/` and `app/spike/` are instruments with their own step in §13. A **third** directory
     * would escape the top-level scan silently — its routes would be players' routes that no section
     * walks — so the set is asserted rather than filtered around. Adding one means adding it here and
     * giving it a step, which is the same rule the routes themselves are held to.
     */
    const directories = readdirSync(APP_DIRECTORY, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort();
    assert.deepEqual(
      directories,
      ['dev', 'spike'],
      `app/ gained route directories this scan does not walk: ${directories.join(', ')}`,
    );
  });

  test('the exemption list is one name, it is needed, and it is the Stack', () => {
    // A non-vacuity assertion on the exemption, `telemetryScreens.test.ts`'s device-exception habit:
    // an entry that lingers after the file is deleted would silently unguard a real route.
    assert.equal(NON_ROUTE_FILES.length, 1, 'the route scan exempts more than one file');
    const files = readdirSync(APP_DIRECTORY, { withFileTypes: true })
      .filter(entry => entry.isFile() && /\.tsx?$/.test(entry.name))
      .map(entry => entry.name);
    assert.ok(files.includes(NON_ROUTE_FILES[0].file), `${NON_ROUTE_FILES[0].file} no longer exists; the exemption is stale`);
    assert.ok(NON_ROUTE_FILES[0].why.length > 20, 'the exemption carries no recorded reason');
  });

  test('every player route appears in §13 in backticks', () => {
    // Backticks, so a route named in passing in prose about navigation does not count. The message
    // says what to do, because this fails on a *future* route and that will look like this
    // milestone's fault.
    for (const { file, route } of ROUTES) {
      assert.ok(
        SECTION.includes(`\`${route}\``),
        `app/${file} serves ${route}, which §13 never walks — add a step for \`${route}\` to §13`,
      );
    }
  });

  test('the harness screens are named too, though they are not flows', () => {
    /*
     * Home's `DiagLink` band reaches `/dev/clock`, `/dev/characters` and `/spike`, and each spike
     * probe has its own path. A tester follows the band. These are **instruments**, so they get
     * their own subsection rather than a place in the ordered walk — but they are derived from disk
     * like the routes, so a new harness screen cannot land unwalked.
     */
    assert.ok(HARNESS_ROUTES.length >= 3, `only ${HARNESS_ROUTES.length} harness screens found; the scan is looking at the wrong place`);
    for (const path of HARNESS_ROUTES) {
      assert.ok(SECTION.includes(`\`${path}\``), `the harness screen ${path} is not named in §13`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Four songs, four difficulties, imported rather than retyped              */
/* -------------------------------------------------------------------------- */

describe('the walk covers the shipped songs and every difficulty', () => {
  test('SONG_IDS and DIFFICULTY_IDS are the four and the four', () => {
    // Guard on the guard, and the same shape `cues.test.ts` uses on its own union: a song removed
    // from the product changes this number deliberately rather than quietly shrinking the walk.
    assert.equal(SONG_IDS.length, 4, `SONG_IDS holds ${SONG_IDS.length} songs; the phase ships four`);
    assert.equal(DIFFICULTY_IDS.length, 4, `DIFFICULTY_IDS holds ${DIFFICULTY_IDS.length} tiers; the phase ships four`);
  });

  test('every song id is named in §13, in backticks', () => {
    for (const song of SONG_IDS) {
      assert.ok(SECTION.includes(`\`${song}\``), `§13 never names the song \`${song}\`, so Select is not walked over all four`);
    }
  });

  test('every difficulty is named in §13', () => {
    // Case-insensitive and unquoted: the tiers are words a tester reads on the medallions ("Expert"),
    // not identifiers, and demanding a code span would be demanding a style rather than a step.
    for (const difficulty of DIFFICULTY_IDS) {
      assert.ok(
        new RegExp(`\\b${difficulty}\\b`, 'i').test(SECTION),
        `§13 never names the ${difficulty} tier, so not every difficulty is reached`,
      );
    }
  });

  test('§13 records which note types each run can actually contain', () => {
    /*
     * The finding this milestone had to handle: every `.easy.json` chart carries `tap`, `hold`, `break`
     * and one `laneChange` — four of the five — while every Normal, Hard and Expert chart carries all
     * five. So "all five note types" is a pass condition the **Expert** run can meet and the **Easy**
     * run cannot — written the other way it would become a bug report against a chart that is behaving
     * correctly. The section therefore has to name `flick`, the one type Easy lacks, and `laneChange`,
     * the type that separates the old three-type prose from the current four.
     *
     * `laneChange` is spelled as the identifier here because that is what §13.7/§13.8 now say; a
     * document that wrote "lane change" with a space would fail this assertion rather than pass it,
     * which is the point — the two names in this list are the two the section's counts turn on.
     */
    for (const noteType of ['flick', 'laneChange']) {
      assert.ok(
        new RegExp(`\\b${noteType}\\b`, 'i').test(SECTION),
        `§13 never names a ${noteType}, so the all-five-note-types condition has no subject`,
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The four edge cases the description names                               */
/* -------------------------------------------------------------------------- */

describe('the four named edge cases are walked', () => {
  test('backgrounding, interruptions, insufficient coins and sold-out items', () => {
    /*
     * Substrings rather than whole words, because §13 legitimately spells them "backgrounded",
     * "interruption", "insufficient coins" and "sold-out" — and a scan that insisted on one
     * inflection would be a scan of the wording rather than of the coverage.
     */
    for (const needle of ['background', 'interrupt', 'insufficient', 'sold out']) {
      assert.ok(
        SECTION.toLowerCase().includes(needle),
        `§13 never walks the "${needle}" edge case the description names`,
      );
    }
    // And the two economy refusals are walked as a *sequence* rather than as a mention: the Shop
    // step is where a balance can be spent down on purpose.
    assert.ok(/\bsold[- ]out\b/i.test(SECTION), '§13 never describes a sold-out card');
  });
});

/* -------------------------------------------------------------------------- */
/* 6. The recording block: a block, with no unfilled cell                      */
/* -------------------------------------------------------------------------- */

/** `**not recorded**` and `TBD` are the same claim; `_` and backticks are formatting. */
function clean(cell: string): string {
  return cell
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The two strings `check-tuning-doc.mjs` refuses in a data cell. */
const PLACEHOLDERS = new Set(['tbd', 'not recorded']);

/** Split a table row on unescaped pipes — `\|ms\|` is cell content, not a column break. */
function splitRow(trimmed: string): string[] {
  const inner = trimmed.slice(1, -1);
  const cells: string[] = [];
  let cell = '';
  for (let index = 0; index < inner.length; index += 1) {
    const char = inner[index];
    if (char === '\\' && inner[index + 1] === '|') {
      cell += '|';
      index += 1;
      continue;
    }
    if (char === '|') {
      cells.push(cell);
      cell = '';
      continue;
    }
    cell += char;
  }
  cells.push(cell);
  return cells.map(part => part.trim());
}

/** Every table in a markdown slice, as rows of cells, with separator rows dropped. */
function tablesIn(markdown: string): string[][][] {
  const tables: string[][][] = [];
  let current: string[][] = [];
  for (const line of markdown.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 1) {
      const cells = splitRow(trimmed);
      // A separator row is `| --- | :-: |`; it carries no data and no header.
      if (cells.every(cell => /^:?-{2,}:?$/.test(cell))) continue;
      current.push(cells);
      continue;
    }
    if (current.length > 0) {
      tables.push(current);
      current = [];
    }
  }
  if (current.length > 0) tables.push(current);
  return tables;
}

const SECTION_TABLES = tablesIn(SECTION);

/** Every table in §14, for the cell and verdict rules of group 8. */
const LANE_TABLES = tablesIn(LANE_SECTION);

describe('the recording block is a block and it does not lie about itself', () => {
  test('§13 carries tables at all, so the cell rule below is not vacuous', () => {
    // A section with no tables would pass a rule about the cells of its tables. Three is a floor
    // below the real count: the harness list, the failure table and the recording block at least.
    assert.ok(
      SECTION_TABLES.length >= 3,
      `§13 has ${SECTION_TABLES.length} table(s); the recording block and the failure table are both tables`,
    );
    for (const table of SECTION_TABLES) {
      assert.ok(table.length >= 2, 'a table in §13 has no data row');
      assert.ok(table[0].length >= 2, 'a table in §13 has one column, so it is not a block');
    }
  });

  test('no data cell in §13 is empty, TBD or "not recorded"', () => {
    /*
     * `check-tuning-doc.mjs`'s rule 1, narrowed to this section and given one extra arm. The
     * original bans `TBD` and `not recorded` because the document has to *define* those words, so a
     * whole-file search can only be satisfied by deleting the definition; here the ban is on cells,
     * and prose may say whatever it needs to.
     *
     * The extra arm is the blank: §12 of this same document shows what an honest absence looks like
     * (`NOT MEASURED — device session required`), and an empty cell is what a careless fill leaves
     * behind. A stated absence passes; a hole does not.
     */
    const failures: string[] = [];
    for (const [tableIndex, table] of SECTION_TABLES.entries()) {
      for (const row of table) {
        for (const cell of row) {
          const text = clean(cell);
          if (text.length === 0) {
            failures.push(`table ${tableIndex + 1}, row "${clean(row[0])}": an empty cell`);
            continue;
          }
          if (PLACEHOLDERS.has(text.toLowerCase())) {
            failures.push(`table ${tableIndex + 1}, row "${clean(row[0])}": placeholder "${text}"`);
          }
        }
      }
    }
    assert.deepEqual(failures, [], `§13 has unfilled recording cells:\n  ${failures.join('\n  ')}`);
  });

  test('the recording block states what it did instead of leaving a hole', () => {
    // The honesty vocabulary, not a figure: §12's precedent, and §11.9's rule before it. A block
    // that says NOT MEASURED is a record of a session that did not happen; a block full of plausible
    // numbers nobody took is the most damaging thing this section could contain.
    assert.ok(/NOT MEASURED/.test(SECTION), '§13 never marks an unfilled reading NOT MEASURED');
    assert.ok(
      /\b(not run|ran on|device session required)\b/i.test(SECTION),
      '§13 does not say whether the playthrough was run or is owed',
    );
    // And the date, so a future reader can tell how old the absence is.
    assert.ok(/\b20\d\d-\d\d-\d\d\b/.test(SECTION), '§13 is not dated');
  });

  test('the recording block cites §12 for the frame rate rather than restating it', () => {
    // Two places holding one measurement will disagree; this is the `sfxGainFor` rule applied to a
    // document. §12 owns the frame rate, and §13's closing figures point at it.
    assert.ok(/§12/.test(SECTION), '§13 does not reference §12, so the frame rate has two owners or none');
  });
});

/* -------------------------------------------------------------------------- */
/* 7. The three items this build does not have are named, not written around   */
/* -------------------------------------------------------------------------- */

describe('the walk records what is absent rather than assuming it is there', () => {
  test('the haptics step exists and is walkable even though gameplay fires none', () => {
    assert.ok(/haptic/i.test(SECTION), '§13 never walks the haptics cues');
    // The settings read-once rule makes a mid-run toggle inert, and a tester will be surprised by
    // it. The step has to say so, or the surprise is reported as a bug.
    assert.ok(
      /read once|read-once/i.test(SECTION),
      '§13 does not say that the haptics and SFX settings are read once per run',
    );
  });

  test('the VoiceOver pass is asked for, and its limit is stated', () => {
    assert.ok(/VoiceOver/.test(SECTION), '§13 never asks for a VoiceOver pass on one flow');
    assert.ok(
      /\b(unmet|not proved|only evidence|one flow)\b/i.test(SECTION),
      '§13 does not say what one VoiceOver pass does and does not prove',
    );
  });

  test('the SUS questionnaire is a step, not a skipped button', () => {
    // `app/sus.tsx` did not exist when this section was written (§11.5 records the dead press the
    // 2026-12-02 session hit). It exists now, so the walk must instruct a tester through it rather
    // than recording a bounce — a step that still says "this press is dead" would be the document
    // lying about the build, which is the one thing §13's own rules forbid.
    assert.ok(/SUS/.test(SECTION), '§13 never walks the SUS entry, which a tester will press');
    assert.ok(/`\/sus`/.test(SECTION), '§13 does not name the /sus route it walks');
    assert.ok(
      !/this press is\s*\n?\s*dead/i.test(SECTION),
      '§13 still calls the SUS press dead, and app/sus.tsx exists',
    );
    // The hand-score cross-check is the half of the step that catches a screen printing a number no
    // entry backs, so it has to survive as an instruction rather than as a note about a past gap.
    assert.ok(/hand-sco(re|ring)/i.test(SECTION), '§13 no longer asks for the SUS to be hand-scored');
  });

  test('the three phase-9 items this build lacks are named by milestone', () => {
    /*
     * The hard part of this milestone, asserted so it cannot be quietly rewritten: at this commit
     * gameplay fires no haptics (milestone 6), nothing pauses a run on backgrounding (milestone 7),
     * and no accessibility audit exists (milestone 8). §13 walks all three anyway and records them
     * as **unmet — not this milestone's to close**. A later build that lands 6, 7 or 8 will make
     * this assertion fail, and that is correct: the record has to change when the code does.
     */
    for (const milestone of ['milestone 6', 'milestone 7', 'milestone 8']) {
      assert.ok(
        SECTION.toLowerCase().includes(milestone),
        `§13 does not name ${milestone}, whose absence it walks`,
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 8. The section this milestone appended after the walk                      */
/* -------------------------------------------------------------------------- */

describe('§14 is this run’s checklist, and it is honest about not having run', () => {
  test('there is an "## 14." heading, it names the lane mechanic, and it says which phase 7', () => {
    /*
     * The heading has to disambiguate: `docs/device-testing.md` §10 is *the other* phase 7
     * ("Persistence across restarts"), so a bare "phase 7" here would land a reader on the wrong
     * section. The subject and the phase are asserted separately because either alone is ambiguous.
     */
    const heading = /^## 14\.\s+(.*)$/m.exec(DEVICE_DOC);
    assert.ok(heading !== null, 'docs/device-testing.md has no "## 14." heading');
    assert.ok(/lane/i.test(heading[1]), `§14's heading is "${heading[1]}"; it must name the lane mechanic`);
    assert.ok(/phase 7/i.test(heading[1]), `§14's heading is "${heading[1]}"; it must name its phase`);
    assert.ok(
      /§10/.test(LANE_SECTION),
      '§14 does not say §10 is the other, earlier phase 7 — two sections of one document belong to a phase 7',
    );
  });

  test('it is dated, so a reader can tell how old the absence is', () => {
    assert.ok(/\b20\d\d-\d\d-\d\d\b/.test(LANE_SECTION), '§14 is not dated');
  });

  test('it carries the seven items from the description, one row each', () => {
    /*
     * The description lists exactly seven on-device checks for the lane mechanic. They are asserted
     * by phrase rather than by row number, so reordering the checklist is not a failure while
     * deleting an item is — `device-testing.md` §13's own habit for its subsections.
     */
    const checklist = LANE_TABLES.find(table => table[0].some(cell => /verdict/i.test(cell)));
    assert.ok(checklist !== undefined, '§14 has no checklist table with a Verdict column');
    assert.equal(
      checklist.length - 1,
      7,
      `§14's checklist has ${checklist.length - 1} item(s); the description names seven`,
    );
    const text = LANE_SECTION.toLowerCase();
    for (const [item, needle] of [
      ['the hold fill reaching the tail', /hold/],
      ['the arc readable against the lane targets', /arc/],
      ['the ghost endpoint', /ghost/],
      ['the lane opening and closing on the beat', /beat/],
      ['the fold after a missed arc', /fold/],
      ['haptics on a hit and a miss', /haptic/],
      ['no frame drops from the arc drawing', /frame ?(drop|rate)|stutter/],
    ] as const) {
      assert.ok(needle.test(text), `§14 never names ${item}`);
    }
  });

  test('every verdict is NOT-RUN with its reason in the same row', () => {
    /*
     * The description's word for a checklist item nobody attempted, and the reason is required
     * beside it: `NOT-RUN` alone is a shrug, `NOT-RUN — no device in this environment` is a record.
     * Every table in the section, not just the checklist, because §14.4's recording block carries
     * the same vocabulary.
     */
    const failures: string[] = [];
    for (const [tableIndex, table] of LANE_TABLES.entries()) {
      for (const row of table.slice(1)) {
        const verdict = clean(row[row.length - 1]);
        if (!/^NOT-RUN\b/.test(verdict)) {
          failures.push(`table ${tableIndex + 1}, row "${clean(row[0])}": verdict "${verdict}"`);
        } else if (verdict.length <= 'NOT-RUN'.length + 3) {
          failures.push(`table ${tableIndex + 1}, row "${clean(row[0])}": NOT-RUN with no reason beside it`);
        }
      }
    }
    assert.deepEqual(failures, [], `§14 has a verdict that is not NOT-RUN with a reason:\n  ${failures.join('\n  ')}`);
  });

  test('no data cell is empty, TBD or "not recorded"', () => {
    // `check-tuning-doc.mjs`'s rule 1 over this section, exactly as group 6 applies it to §13. An
    // empty cell is what a careless fill leaves; a stated absence passes.
    const failures: string[] = [];
    for (const [tableIndex, table] of LANE_TABLES.entries()) {
      for (const row of table) {
        for (const cell of row) {
          const text = clean(cell);
          if (text.length === 0) {
            failures.push(`table ${tableIndex + 1}, row "${clean(row[0])}": an empty cell`);
            continue;
          }
          if (PLACEHOLDERS.has(text.toLowerCase())) {
            failures.push(`table ${tableIndex + 1}, row "${clean(row[0])}": placeholder "${text}"`);
          }
        }
      }
    }
    assert.deepEqual(failures, [], `§14 has unfilled cells:\n  ${failures.join('\n  ')}`);
  });

  test('it cites §12 for the frame rate, and invents no rate of its own', () => {
    /*
     * Two places holding one measurement will disagree — §13's rule, applied to the section that
     * asks about drawing cost. §12 owns the frame rate; item 7 points there. And a number like
     * "60 fps" in a section nobody ran is the exact thing §12.5 refuses to invent, so the absence is
     * asserted rather than trusted.
     */
    assert.ok(/§12/.test(LANE_SECTION), '§14 does not reference §12, so the frame rate has two owners or none');
    assert.ok(
      !/\b\d+(?:\.\d+)?\s*fps\b/i.test(LANE_SECTION),
      '§14 quotes a frame rate it cannot have measured — no session held this section',
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 9. The document this milestone also edited, re-read afterwards             */
/* -------------------------------------------------------------------------- */

describe('wireframe-mapping.md is still ten rows after this milestone’s edit', () => {
  test('the screens table still has ten route rows', () => {
    /*
     * The same assertion `wireframeMapping.test.ts` makes, repeated **after** the edit this
     * milestone made to that document. A scan that only ever ran before the edit would not notice a
     * regression made by it — `budget.test.ts` repeats its predecessors' contracts for exactly this
     * reason. Phase 9 adds no screen and no wireframe rect, so the number does not move.
     */
    const screens = WIREFRAME_DOC.indexOf('## Screens');
    assert.notEqual(screens, -1, 'wireframe-mapping.md has no "## Screens" section');
    const tail = WIREFRAME_DOC.slice(screens);
    const tableEnd = tail.indexOf('\n---');
    const table = tableEnd === -1 ? tail : tail.slice(0, tableEnd);
    const rows = table.match(/^\| [^|]+ \| `\//gm) ?? [];
    assert.equal(rows.length, 10, `the screens table has ${rows.length} route row(s), not 10`);
  });

  test('the HUD composition note is still there, and now says what was done', () => {
    // The paragraph this milestone extended in place rather than adding a tenth note: the needle
    // `wireframeMapping.test.ts` asserts is unchanged, and the sentence that says phase 9 *did*
    // something follows it.
    const notes = WIREFRAME_DOC.slice(WIREFRAME_DOC.indexOf('## Cross-cutting notes'));
    assert.ok(notes.includes('HUD composition'), 'the HUD composition note is gone');
    assert.ok(
      /hudMotion/.test(notes),
      'the HUD composition note does not name the module that took the decisions',
    );
    assert.equal(
      (notes.match(/^### The HUD composition/gm) ?? []).length,
      1,
      'the HUD composition note was duplicated rather than extended in place',
    );
  });
});
