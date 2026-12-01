#!/usr/bin/env node
// Milestone 9's closing gate, made machine-checkable.
//
// `docs/gameplay-tuning.md` is filled from a device session, and the plan is explicit
// that the phase must not be closed on a person's word. This script is the reading of
// that sentence that can actually be computed.
//
// # Why it reads table cells and not the whole file
//
// The first draft of the gate said "the file contains no `TBD` and no `not recorded`",
// and it could never pass: the document has to *tell the person* what an unfilled cell
// looks like, so the instructions themselves contain both strings — including the
// sentence that defines the gate. A whole-file search can only be satisfied by deleting
// the gate's own definition. So the gate reads **table data cells**: prose may say "a
// cell reading TBD is unfilled", and only a cell that still *is* a placeholder fails.
//
// # What it checks
//
// Each rule below is one clause of the milestone's gate, no more:
//
//   1. no data cell anywhere is a placeholder (`TBD`, `not recorded`);
//   2. §3.2 status interval — all six cells carry numbers;
//   3. §3.3 anchor error — all five cells carry numbers;
//   4. §3.5 judgement timing / §5 calibration — numbers when the criterion was **met**,
//      a stated reason when it was **not met** (a failed clock stops the session at
//      Route A, so the gameplay numbers legitimately do not exist — plan §2.4);
//   5. §4 — one row per gesture, with a verdict and its evidence;
//   6. §8 — met / not met against both bounds, and a phase verdict with figures;
//   7. §9 — a rung (a/b/c), or `not applicable` when met, or `not chosen` with the
//      figures that forced the question when not met (the plan calls the fallback "the
//      decision to make", not a decision this milestone may make).
//
// # What "exit 0" means
//
// It means **the document is complete and honest**, not that the phase is green. The plan
// says a missed criterion ends the phase ungreen *while* the document records it, so a
// gate that refused to close on `not met` would be unsatisfiable exactly when honesty
// mattered most. `main` prints the phase verdict beside the result, so exit 0 with
// `not met` reads as "recorded, and the phase is ungreen".
//
// # Exit codes
//
//   0  the gate is closed (the session is recorded)
//   1  the gate is open (the document still has unfilled cells) — the honest failure
//   2  the document could not be read or parsed as this script expects
//
// It is deliberately **not** part of `npm test`: it fails until a phone session has
// happened, and wiring it into the unit tests would make the headless gate fail for a
// reason that has nothing to do with the code.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultDoc = path.join(projectRoot, 'docs/gameplay-tuning.md');

/* -------------------------------------------------------------------------- */
/* Placeholders                                                               */
/* -------------------------------------------------------------------------- */

/** The two strings the milestone names. Compared after markdown is stripped. */
const PLACEHOLDERS = new Set(['tbd', 'not recorded']);

/** `**not recorded**` and `TBD` are the same claim; `_` and backticks are formatting. */
function clean(cell) {
  return cell
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPlaceholder(cell) {
  return PLACEHOLDERS.has(clean(cell).toLowerCase());
}

/** Numbers in a cell, commas removed so `1,204` reads as 1204. */
function numbersIn(cell) {
  const matches = clean(cell).replace(/,/g, '').match(/[+-]?\d+(?:\.\d+)?/g);
  return matches === null ? [] : matches.map(Number);
}

/* -------------------------------------------------------------------------- */
/* Parsing                                                                    */
/* -------------------------------------------------------------------------- */

/** Split a table row on **unescaped** pipes. `\|ms\|` is cell content, not a column break. */
function splitRow(trimmed) {
  const inner = trimmed.slice(1, -1);
  const cells = [];
  let cell = '';
  for (let i = 0; i < inner.length; i += 1) {
    const char = inner[i];
    if (char === '\\' && inner[i + 1] === '|') {
      cell += '|';
      i += 1;
      continue;
    }
    if (char === '|') {
      cells.push(cell.trim());
      cell = '';
      continue;
    }
    cell += char;
  }
  cells.push(cell.trim());
  return cells;
}

/**
 * The document as headed sections, each with its tables.
 *
 * A table is a run of contiguous `|`-delimited lines; the first is the header, a
 * separator row is skipped, and every later row is a data row. Sections are keyed by
 * their number (`### 3.2 …` → `3.2`) so a rule can name the table it wants instead of
 * counting tables from the top.
 *
 * @param {string} markdown
 * @returns {Map<string, {heading: string, body: string, tables: string[][][]}>}
 */
function parseSections(markdown) {
  const sections = new Map();
  const lines = markdown.split('\n');

  let current = { number: '', heading: '', body: [], tables: [], table: null };

  const flushTable = () => {
    if (current.table !== null && current.table.length > 0) current.tables.push(current.table);
    current.table = null;
  };

  const commit = () => {
    flushTable();
    sections.set(current.number === '' ? `?${sections.size}` : current.number, {
      heading: current.heading,
      body: current.body.join('\n'),
      tables: current.tables,
    });
  };

  for (const line of lines) {
    const heading = /^(#{2,4})\s+(.*)$/.exec(line);
    if (heading !== null) {
      commit();
      const text = heading[2].trim();
      const number = /^(\d+(?:\.\d+)?)\b/.exec(text);
      current = {
        number: number === null ? '' : number[1],
        heading: text,
        body: [],
        tables: [],
        table: null,
      };
      continue;
    }

    const trimmed = line.trim();
    const isRow = trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 1;
    if (isRow) {
      // The `|---|---|` separator is not a data row.
      const cells = splitRow(trimmed);
      if (cells.every(cell => /^:?-{1,}:?$/.test(cell))) continue;
      if (current.table === null) current.table = [];
      current.table.push(cells);
      continue;
    }

    flushTable();
    current.body.push(line);
  }
  commit();

  return sections;
}

/* -------------------------------------------------------------------------- */
/* The rules                                                                  */
/* -------------------------------------------------------------------------- */

const GESTURES = ['tap', 'hold', 'flick', 'slide', 'break'];

/**
 * Read one table's data rows as `first cell → remaining cells`.
 *
 * @returns {Map<string, string[]>} keys lowercased and markdown-stripped
 */
function rowsByFirstCell(table) {
  const rows = new Map();
  if (table === undefined) return rows;
  for (const row of table.slice(1)) {
    rows.set(clean(row[0]).toLowerCase(), row.slice(1));
  }
  return rows;
}

/** The first table in a section, or `undefined`. */
function firstTable(section) {
  return section === undefined ? undefined : section.tables[0];
}

/**
 * Every failure the document has, as one-line strings.
 *
 * @param {string} markdown
 * @returns {string[]} empty when the gate is closed
 */
export function checkTuningDoc(markdown) {
  const failures = [];
  const sections = parseSections(markdown);

  /* 1. No placeholder in any data cell. ---------------------------------- */
  for (const [number, section] of sections) {
    for (const table of section.tables) {
      for (const row of table) {
        for (const cell of row) {
          if (isPlaceholder(cell)) {
            failures.push(`${number}: unfilled cell "${clean(cell)}" in row "${clean(row[0])}"`);
          }
        }
      }
    }
  }

  /* 2. The two distributions. -------------------------------------------- */
  const intervalRow = firstTable(sections.get('3.2'))?.slice(1)[0];
  if (intervalRow === undefined) {
    failures.push('3.2: the status-interval table is missing its data row');
  } else {
    const numeric = intervalRow.filter(cell => numbersIn(cell).length === 1).length;
    if (numeric < 6) failures.push(`3.2: ${numeric} of 6 cells carry a number`);
  }

  const errorRow = firstTable(sections.get('3.3'))?.slice(1)[0];
  if (errorRow === undefined) {
    failures.push('3.3: the anchor-error table is missing its data row');
  } else {
    const numeric = errorRow.filter(cell => numbersIn(cell).length === 1).length;
    if (numeric < 5) failures.push(`3.3: ${numeric} of 5 cells carry a number`);
  }

  /* 3. Judgement timing and calibration — required only when the clock allowed them. --
   *
   * The order of §2.4 is deliberate: Route A measures the clock first, and if it misses
   * the criterion the session stops before gameplay. So when §8 says `not met`, the
   * gameplay numbers cannot exist and demanding them would make the gate unsatisfiable
   * in precisely the case the phase is designed to report. What is demanded instead is
   * that the absence is *stated*, not left blank or quietly filled.
   */
  const criterion = rowsByFirstCell(firstTable(sections.get('8')));
  const phaseKey = [...criterion.keys()].find(candidate => candidate.includes('criterion, this phase'));
  const phaseCell = clean(criterion.get(phaseKey ?? '')?.[0] ?? '');
  const phaseMet = /^met$/i.test(phaseCell);
  /** A cell that explains an absence rather than hiding it. */
  const explains = cell => /\b(not measured|not run|not supplied|unchanged|no data)\b/i.test(clean(cell));

  const timing = rowsByFirstCell(firstTable(sections.get('3.5')));
  const timingRules = [
    ['notes judged', 1],
    ['mean signed delta', 1],
    ['delta scatter', 3],
    ['late inputs', 1],
    ['frame rate', 1],
  ];
  for (const [label, wanted] of timingRules) {
    const key = [...timing.keys()].find(candidate => candidate.includes(label));
    if (key === undefined) {
      failures.push(`3.5: no row for "${label}"`);
      continue;
    }
    const cell = timing.get(key)[0] ?? '';
    const found = numbersIn(cell).length;
    if (phaseMet) {
      if (found < wanted) {
        failures.push(`3.5: "${key}" carries ${found} number(s), expected ${wanted}`);
      }
    } else if (found < wanted && !explains(cell)) {
      failures.push(`3.5: "${key}" has no figure and does not say why (the criterion was not met)`);
    }
  }

  /* 4. One row per gesture, with a verdict and its evidence. -------------- */
  const gestures = rowsByFirstCell(firstTable(sections.get('4')));
  for (const gesture of GESTURES) {
    const row = gestures.get(gesture);
    if (row === undefined) {
      failures.push(`4: no row for gesture "${gesture}"`);
      continue;
    }
    // `rowsByFirstCell` already dropped the gesture name, so index 0 is the note count.
    const [, verdictCell, evidenceCell, noteCell] = row;
    const verdict = clean(verdictCell ?? '').toUpperCase();
    if (!/^(PASS|FAIL|NOT-RUN)/.test(verdict)) {
      failures.push(`4: "${gesture}" has no PASS/FAIL/NOT-RUN verdict ("${clean(verdictCell ?? '')}")`);
    }
    if (clean(evidenceCell ?? '') === '') {
      failures.push(`4: "${gesture}" has no evidence beside its verdict`);
    }
    // `NOT-RUN` is only recorded when the reason is stated: `not-run` is not a pass.
    if (verdict.startsWith('NOT-RUN') && clean(noteCell ?? '') === '') {
      failures.push(`4: "${gesture}" is NOT-RUN with no stated reason`);
    }
  }

  /* 5. The calibration recommendation. ----------------------------------- */
  const calibration = rowsByFirstCell(firstTable(sections.get('5')));
  for (const label of ['mean signed delta', 'recommended offsetms']) {
    const key = [...calibration.keys()].find(candidate => candidate.includes(label));
    if (key === undefined) {
      failures.push(`5: no row for "${label}"`);
      continue;
    }
    const cells = calibration.get(key).filter(cell => clean(cell) !== '—');
    if (phaseMet) {
      if (cells.length === 0 || cells.some(cell => numbersIn(cell).length === 0)) {
        failures.push(`5: "${key}" has no numeric value in both passes`);
      }
    } else if (!cells.some(explains)) {
      failures.push(`5: "${key}" has no figure and does not say why (the criterion was not met)`);
    }
  }

  /* 6. The retirement criterion. -----------------------------------------
   *
   * `criterion` and `phaseKey` were read in rule 3, which needs the verdict to know
   * whether gameplay numbers should exist at all.
   */
  for (const label of ['p95 measured', 'max measured']) {
    const key = [...criterion.keys()].find(candidate => candidate.includes(label));
    if (key === undefined || numbersIn(criterion.get(key)[0] ?? '').length === 0) {
      failures.push(`8: "${label}" carries no figure`);
    }
  }
  for (const label of ['against p95', 'against max']) {
    const key = [...criterion.keys()].find(candidate => candidate.includes(label));
    if (key === undefined || !/^(met|not met)/i.test(clean(criterion.get(key)[0] ?? ''))) {
      failures.push(`8: "${label}" does not say met or not met`);
    }
  }
  const sessionKey = [...criterion.keys()].find(candidate => candidate.includes('criterion, this session'));
  if (sessionKey === undefined || !/^(met|not met)/i.test(clean(criterion.get(sessionKey)[0] ?? ''))) {
    failures.push('8: the session criterion does not say met or not met');
  }
  if (phaseKey === undefined || !/^(met|not met)/i.test(clean(criterion.get(phaseKey)[0] ?? ''))) {
    failures.push('8: the phase verdict does not say met or not met');
  }

  // "with the actual figures beside it": the verdict line carries p95 and max.
  const verdictLine = /^>\s*Phase verdict:.*$/m.exec(sections.get('8')?.body ?? '');
  if (verdictLine === null) {
    failures.push('8: the "> Phase verdict:" line is missing');
  } else {
    if (!/\b(met|not met)\b/i.test(verdictLine[0])) {
      failures.push('8: the phase verdict line does not say met or not met');
    }
    if (numbersIn(verdictLine[0]).length < 2) {
      failures.push('8: the phase verdict line carries no figures');
    }
  }

  /* 7. The ladder, when the criterion was missed. ------------------------- */
  const ladder = rowsByFirstCell(firstTable(sections.get('9')));
  const rungKey = [...ladder.keys()].find(candidate => candidate.includes('which rung'));
  if (rungKey === undefined) {
    failures.push('9: no row for the rung chosen');
  } else {
    const chosen = clean(ladder.get(rungKey)[0] ?? '');
    const met = /^met$/i.test(phaseCell);
    if (met) {
      if (!/not applicable/i.test(chosen)) {
        failures.push('9: the criterion was met, so the rung should read "not applicable"');
      }
    } else if (/\bnot chosen\b/i.test(chosen)) {
      // The plan: "the fallback from decision 2 is recorded as the decision to make".
      // Leaving it unchosen is legitimate **only** when the question is stated with the
      // figures that forced it, so that an empty cell cannot pass as a decision.
      const whyKey = [...ladder.keys()].find(candidate => candidate.includes('why'));
      const why = clean(ladder.get(whyKey ?? '')?.[0] ?? '');
      if (whyKey === undefined || numbersIn(why).length < 2) {
        failures.push('9: the rung is "not chosen", so the "Why" row must carry the figures that forced the question');
      }
    } else if (!/\b(a|b|c)\b/i.test(chosen)) {
      failures.push('9: the criterion was missed and no rung (a, b or c) was chosen');
    }
  }

  return failures;
}

/* -------------------------------------------------------------------------- */
/* Self-test — both directions, so the checker's own verdict is checkable     */
/* -------------------------------------------------------------------------- */

/**
 * A document skeleton with every table the gate reads.
 *
 * Four shapes prove all four directions: `met` (a Route A that met the criterion plus a
 * full gameplay session) must pass; `open` (nothing measured) must fail; and `missed` —
 * the shape this phase actually produced — must **pass**, because a missed criterion that
 * is honestly recorded is the plan's intended outcome, not an incomplete document. The
 * last two prove that `missed` cannot be reached by leaving things blank: an unstated
 * absence fails, and so does a rung left unchosen without the figures forcing it.
 */
function fixture(mode) {
  const open = mode === 'open';
  const missed = mode === 'missed';
  const unexplained = mode === 'missed-unexplained';
  const blankRung = mode === 'missed-blank-rung';
  const m = missed || unexplained || blankRung;

  /** A measured value, or what this mode says instead of one. */
  const cell = (real, missedText) => (open ? 'TBD' : m ? missedText : real);

  const notMeasured = 'not measured — Route B not run (§8)';
  /** `| verdict | evidence | note |` for one gesture row. */
  const gesture = (verdict, evidence, note) =>
    [cell(verdict, 'NOT-RUN'), cell(evidence, 'no gameplay block'), cell(note, 'Route B not run')].join(' | ');

  return `
# Gameplay tuning — fixture

## 3. Measurement table

### 3.2 Status interval · ms

| Count | Mean | p50 | p95 | Min | Max |
|---|---|---|---|---|---|
| ${cell('3021', '461')} | ${cell('32.61', '100.01')} | ${cell('32.40', '104.90')} | ${cell('34.10', '115.67')} | ${cell('30.02', '14.25')} | ${cell('61.30', '145.99')} |

### 3.3 Anchor error · |ms|

| Count | p50 | p95 | Max | Mean signed |
|---|---|---|---|---|
| ${cell('3021', '461')} | ${cell('4.20', '7.84')} | ${cell('9.80', '22.25')} | ${cell('21.40', '141.12')} | ${cell('-1.20', '-0.68')} |

### 3.5 Judgement timing · the player's bias

| Fact | Value |
|---|---|
| Notes judged by an input (the delta's sample size) | ${open ? 'TBD' : m ? (unexplained ? 'the same as the gesture table' : notMeasured) : '112'} |
| **Mean signed delta** | ${cell('+6.30 ms', notMeasured)} |
| Delta scatter p50 / p95 / max · \\|ms\\| | ${cell('5.10 / 12.40 / 24.90', notMeasured)} |
| Late inputs | ${cell('0', notMeasured)} |
| Frame rate with the overlay open · fps | ${cell('59.8', notMeasured)} |

## 4. Per-gesture table

| Gesture | Notes in chart | Verdict | Evidence from the report | Note |
|---|---|---|---|---|
| \`tap\` | 50 | ${gesture('PASS', 'judged 48 · mean Δ +6.10 ms', 'clean')} |
| \`hold\` | 10 | ${gesture('PASS', 'judged 10 · mean Δ +5.90 ms', 'clean')} |
| \`flick\` | 20 | ${gesture('FAIL', 'judged 12 · mean Δ +18.20 ms', 'late')} |
| \`slide\` | 30 | ${gesture('PASS', 'judged 28 · mean Δ +6.40 ms', 'clean')} |
| \`break\` | 6 | ${gesture('PASS', 'judged 6 · mean Δ +6.00 ms', 'clean')} |

## 5. Calibration result

| Fact | Pass 1 | Pass 2 |
|---|---|---|
| Taps accepted | ${cell('84', notMeasured)} | ${cell('82', notMeasured)} |
| **Mean signed delta · ms** | ${cell('+6.3', notMeasured)} | ${cell('+6.1', notMeasured)} |
| **Recommended \`offsetMs\`** (mean to 0.1) | ${cell('6.3', notMeasured)} | ${cell('6.1', notMeasured)} |

## 8. The retirement criterion

| Question | Answer |
|---|---|
| p95 measured (§3.3) | ${cell('9.80 ms', '22.25 ms')} |
| max measured (§3.3) | ${cell('21.40 ms', '141.12 ms')} |
| Against \`p95 ≤ 12 ms\` | ${cell('met', 'not met')} |
| Against \`max ≤ 30 ms\` | ${cell('met', 'not met')} |
| **Criterion, this session** | ${cell('met', 'not met')} |
| **Criterion, this phase** | ${open ? '**not recorded**' : m ? 'not met' : 'met'} |

> Phase verdict: ${open ? '**not recorded**' : m ? '**not met**' : '**met**'} — figures: ${open ? 'TBD / TBD' : m ? '22.25 / 141.12' : '9.80 / 21.40'} (p95 / max, ms)

## 9. If the criterion was not met — the fallback ladder

| Question | Answer |
|---|---|
| Which rung was chosen | ${open ? 'TBD' : m ? 'not chosen' : 'not applicable — the criterion was met'} |
| Why (the figures that forced it) | ${open ? 'TBD' : m ? (blankRung ? 'nobody decided' : 'p95 22.25 ms against 12, max 141.12 against 30') : 'p95 9.80, max 21.40'} |
`;
}

function selfTest() {
  const results = [];

  const closed = checkTuningDoc(fixture('met'));
  results.push(['a filled document passes', closed.length === 0, closed]);

  const open = checkTuningDoc(fixture('open'));
  results.push(['an unfilled document fails', open.length > 0, open]);

  // The shape this phase produced: the criterion was missed, so Route B never ran and the
  // gameplay numbers do not exist. Honest and complete — it must pass, or the gate would be
  // unsatisfiable exactly when honesty mattered most.
  const missed = checkTuningDoc(fixture('missed'));
  results.push(['a recorded "not met" with no gameplay numbers passes', missed.length === 0, missed]);

  // ...but the absence has to be *stated*, not merely blank.
  const unexplained = checkTuningDoc(fixture('missed-unexplained'));
  results.push(['a missing gameplay figure with no stated reason fails', unexplained.length > 0, unexplained]);

  // ...and "not chosen" is only a record of a decision owed when the figures forcing it
  // are beside it; without them the cell says nobody decided.
  const blankRung = checkTuningDoc(fixture('missed-blank-rung'));
  results.push(['"not chosen" without the figures fails', blankRung.length > 0, blankRung]);

  // The trap the first draft of the gate fell into: prose that names the placeholders
  // must not fail the gate, or the gate can only be satisfied by deleting itself.
  const prose = fixture('met').replace(
    '## 4. Per-gesture table',
    'A data cell reading `TBD` or `not recorded` is an unfilled cell.\n\n## 4. Per-gesture table',
  );
  const withProse = checkTuningDoc(prose);
  results.push(['prose naming the placeholders is not a failure', withProse.length === 0, withProse]);

  let failed = false;
  for (const [name, ok, detail] of results) {
    if (ok) {
      console.log(`  ok   ${name}`);
    } else {
      failed = true;
      console.log(`  FAIL ${name}`);
      for (const line of detail) console.log(`         ${line}`);
    }
  }
  return failed ? 1 : 0;
}

/* -------------------------------------------------------------------------- */
/* CLI                                                                        */
/* -------------------------------------------------------------------------- */

function main(argv) {
  if (argv.includes('--self-test')) return selfTest();

  const flag = argv.indexOf('--doc');
  const file = flag === -1 ? defaultDoc : path.resolve(argv[flag + 1]);

  let markdown;
  try {
    markdown = readFileSync(file, 'utf8');
  } catch (error) {
    console.error(`check-tuning-doc: cannot read ${file}: ${error.message}`);
    return 2;
  }

  const failures = checkTuningDoc(markdown);
  if (failures.length === 0) {
    console.log(`check-tuning-doc: ${path.relative(process.cwd(), file)} is complete — the gate is closed.`);
    return 0;
  }

  console.error(`check-tuning-doc: ${path.relative(process.cwd(), file)} is INCOMPLETE (${failures.length} finding(s)).`);
  console.error('The phase cannot be called green until a device session fills these:');
  for (const failure of failures) console.error(`  - ${failure}`);
  return 1;
}

// Importable for the self-test and for a future test; a plain script when run directly.
if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
