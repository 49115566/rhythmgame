#!/usr/bin/env node
// Milestone 9's closing gate, made machine-checkable.
//
// `docs/gameplay-tuning.md` is filled from a device session, and the plan is explicit
// that the phase must not be closed on a person's word. This script is the reading of
// that sentence that can actually be computed.
//
// Phase 4's milestone 7 tightens it in one way, and the tightening is the point of that
// milestone: a missed criterion now has to end in a **named rung**, not in `not chosen`.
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
//   2. §3.2 status interval — **every** data row's six measurement cells carry a number
//      or a stated absence;
//   3. §3.3 anchor error — the same, five cells per row;
//   4. §3.5 judgement timing / §5 calibration — numbers when the criterion was **met**;
//      when it was **not met**, *either* a stated reason (`not measured — …`) *or* the
//      figures (a failed clock stops the session at Route A — plan §2.4 — but phase 4
//      runs Route B anyway, so "missed clock *and* gameplay figures" is a real and
//      expected shape, and a rule that rejected it could only be satisfied by
//      overwriting a measurement);
//   5. §4 — one row per gesture, with a verdict and its evidence;
//   6. §8 — met / not met against both bounds, and a phase verdict with figures;
//   7. §9 — a **named rung**: `not applicable — the criterion was met`, or rung (a), (b)
//      or (c). `not chosen` is **no longer acceptable**; naming the rung is what closes
//      this phase, so leaving it owed is exactly the state the gate must refuse.
//
// Rules 2 and 3 read **every** data row, not just the first: §3's own rule is that a
// second attempt gets its own row rather than replacing the first, so scoring only
// `slice(1)[0]` would leave the newest measurement checked by nothing but rule 1's
// placeholder scan. They score the **last** six (five) cells of a row, so a leading label
// column (`attempt 2 · segment 1 · 100 ms`) contributes no digits of its own, and an
// absence the block cannot supply — the compare block prints `count · mean · p50 · p95 ·
// max` and **no `min`** — has to be *stated* to count.
//
// # What "exit 0" means
//
// It means **the document is complete and honest**, not that the phase is green. The plan
// says a missed criterion ends the phase ungreen *while* the document records it, so a
// gate that refused to close on `not met` would be unsatisfiable exactly when honesty
// mattered most. `main` prints the phase verdict beside the result, so exit 0 with
// `not met` reads as "recorded, and the phase is ungreen".
//
// What changed in phase 4 is the *other* half of that sentence: `not met` no longer
// excused an unnamed rung. Exit 0 with `not met` now also means "and the ladder was
// decided", which is why a document reading `not chosen` fails here.
//
// # Exit codes
//
//   0  the gate is closed (the session is recorded)
//   1  the gate is open (the document still has unfilled cells, or no named rung) — the
//      honest failure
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

/**
 * Every gesture the game judges or recognises, one row each in §4.
 *
 * These are the five note types of schema v3, in the order `diagnostics.ts#NOTE_TYPES` prints them
 * — `tap`, `flick`, `laneChange`, `hold`, `break` — so the table's rows can be read straight down
 * against a session's report. `break` is the one whose target is not a corner: it is drawn at the
 * playfield centre.
 *
 * The retired sixth entry, `rowswipe`, is gone with the row-count model it belonged to: in v3 an
 * up/down swipe changes the lane set through the same `laneChange` arc the note type names, so it
 * has no separate success or failure a session could report.
 */
const GESTURES = ['tap', 'hold', 'flick', 'laneChange', 'break'];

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
 * Does a short cell name a ladder rung, rather than merely contain one of the letters?
 *
 * The obvious test — `/\b(a|b|c)\b/` — is not good enough, and the failure is not
 * hypothetical: the phase-3 document's real §9 cell reads
 *
 *     not chosen — plan decision 2 makes this a person's call, and it needs …
 *
 * and that alternation matches the indefinite article in "a person's call". A gate built
 * on it accepts precisely the document this phase exists to reject, while its own
 * self-test (whose fixture used the **bare** token) still fails and looks green. So the
 * token has to be recognisable as a rung:
 *
 * - parenthesised anywhere — `(b)`, `rung (b) — the looping-buffer metronome`;
 * - `rung a` / `rung b` / `rung c`;
 * - a leading letter followed by punctuation or the end of the cell — `b — …`, `b.`, `b`,
 *   and **not** `a person's call`, because a letter is only a rung when a word does not
 *   follow it.
 *
 * @param {string} cell
 * @returns {boolean}
 */
function namesRung(cell) {
  const text = clean(cell);
  if (/\([abc]\)/i.test(text)) return true;
  if (/\brung\s+[abc]\b/i.test(text)) return true;
  if (/^[abc](?:\s*[)—:.\-]|$)/i.test(text)) return true;
  return false;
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

  /* The phase verdict and the absence vocabulary, read once for rules 2–7. --
   *
   * `^met\b`, not `^met$`: the cell must still **begin** with `met` / `not met` — that is
   * what stops prose with "met" buried in it from counting — but a clause after the
   * verdict (`met (Route A)`) no longer flips three rules at once by being read as "not
   * met". Rule 7 used to recompute this locally, which is how two readings of one cell
   * could disagree; there is now one.
   */
  const criterion = rowsByFirstCell(firstTable(sections.get('8')));
  const phaseKey = [...criterion.keys()].find(candidate => candidate.includes('criterion, this phase'));
  const phaseCell = clean(criterion.get(phaseKey ?? '')?.[0] ?? '');
  const phaseMet = /^met\b/i.test(phaseCell);
  /** A cell that explains an absence rather than hiding it. */
  const explains = cell => /\b(not measured|not run|not supplied|unchanged|no data)\b/i.test(clean(cell));

  /* 2 and 3. The two distributions — every row, last N cells. -------------
   *
   * A cell counts when it carries exactly one number **or** states the absence in the
   * `explains` vocabulary. The tolerance is not a papering-over: the compare block does
   * not print a `min`, so attempts 2 and 3's `Min` cell can only be a stated absence
   * unless the route is changed to print one — and stating it is the honest form.
   */
  const checkDistribution = (sectionNumber, wanted, label) => {
    const dataRows = firstTable(sections.get(sectionNumber))?.slice(1) ?? [];
    if (dataRows.length === 0) {
      failures.push(`${sectionNumber}: the ${label} table is missing its data row`);
      return;
    }
    for (const row of dataRows) {
      const measured = row.slice(-wanted);
      const numeric = measured.filter(cell => numbersIn(cell).length === 1).length;
      const stated = measured.filter(explains).length;
      if (numeric + stated < wanted) {
        failures.push(
          `${sectionNumber}: row "${clean(row[0])}" carries ${numeric} of ${wanted} figures ` +
            `(${stated} stated absence(s))`,
        );
      }
    }
  };

  checkDistribution('3.2', 6, 'status-interval');
  checkDistribution('3.3', 5, 'anchor-error');

  /* 4. Judgement timing — numbers when the clock allowed them, or a stated reason. --
   *
   * The order of §2.4 is deliberate: Route A measures the clock first, and if it misses
   * the criterion the session stops before gameplay. So when §8 says `not met`, the
   * gameplay numbers *may* not exist, and demanding them would make the gate unsatisfiable
   * in precisely the case the phase is designed to report. What is demanded is that the
   * absence is *stated* — **or** that the figures are there, because phase 4 runs Route B
   * regardless of the clock's verdict and a missed clock beside real gameplay numbers is
   * the expected shape of this phase. Rejecting the figures could only be fixed by
   * overwriting a measurement with "not measured", which is the one dishonesty the
   * document forbids.
   */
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
      failures.push(`3.5: "${key}" has neither a figure nor a stated absence (the criterion was not met)`);
    }
  }

  /* 5. One row per gesture, with a verdict and its evidence. -------------- */
  const gestures = rowsByFirstCell(firstTable(sections.get('4')));
  for (const gesture of GESTURES) {
    // `rowsByFirstCell` lowercases its keys, so a camel-cased name (`laneChange`) has to be looked
    // up in its lowered form or the gate reports a missing row for a row the document has.
    const row = gestures.get(gesture.toLowerCase());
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

  /* 6. The calibration recommendation. -----------------------------------
   *
   * Mirror of rule 4's shape rather than its old one-sided branch. Under a missed
   * criterion the old rule demanded an explaining cell in *every* pass and would reject a
   * §5 that carries real figures — the expected outcome of this phase — leaving
   * "overwrite the measurement" as the only way to a green gate.
   */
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
    } else {
      const hasFigure = cells.some(cell => numbersIn(cell).length > 0);
      if (!hasFigure && !cells.some(explains)) {
        failures.push(`5: "${key}" has neither a figure nor a stated absence (the criterion was not met)`);
      }
    }
  }

  /* 7. The retirement criterion. -----------------------------------------
   *
   * `criterion`, `phaseKey` and `phaseMet` were read above rule 2, which needs the verdict
   * to know whether gameplay numbers should exist at all.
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

  /* 8. The ladder — a named rung, or `not applicable` when the criterion was met. ----
   *
   * `not chosen` is refused **explicitly and first**, so the message says what to do
   * rather than "no rung found". Naming the rung is this phase's whole deliverable; a gate
   * that accepted "the decision is owed" would close the phase on an open question, which
   * is what phase 3 did and what phase 4 exists to correct.
   */
  const ladder = rowsByFirstCell(firstTable(sections.get('9')));
  const rungKey = [...ladder.keys()].find(candidate => candidate.includes('which rung'));
  if (rungKey === undefined) {
    failures.push('9: no row for the rung chosen');
  } else {
    const chosen = clean(ladder.get(rungKey)[0] ?? '');
    if (phaseMet) {
      if (!/not applicable/i.test(chosen)) {
        failures.push('9: the criterion was met, so the rung should read "not applicable"');
      }
    } else if (/\bnot chosen\b/i.test(chosen)) {
      failures.push(
        '9: the rung is "not chosen" — that is no longer an acceptable answer; name rung (a), (b) or (c)',
      );
    } else if (!namesRung(chosen)) {
      failures.push(
        `9: the criterion was missed and no rung (a, b or c) was named ("${chosen}")`,
      );
    } else {
      // A named rung still has to say what forced it: a rung with no figures beside it is
      // a preference, not a reading of this session.
      const whyKey = [...ladder.keys()].find(candidate => candidate.includes('why'));
      const why = clean(ladder.get(whyKey ?? '')?.[0] ?? '');
      if (whyKey === undefined || numbersIn(why).length < 2) {
        failures.push('9: a rung is named, so the "Why" row must carry the figures that forced it');
      }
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
 * The modes exist to prove **both directions** of every rule this milestone changed, in
 * the shape the real document has rather than in a convenient simplification:
 *
 * - `met` — a Route A that met the criterion plus a full gameplay session — passes, with
 *   §9 reading `not applicable`;
 * - `open` — nothing measured — fails;
 * - `missed` — a missed criterion, Route B not run, gameplay rows honestly absent, and a
 *   **named** rung — passes: that is the shape the gate must still be able to close;
 * - `named-rung` — a missed criterion **and** a gameplay pass, with figures in §3.5/§5 and
 *   rung (b) in §9 — passes: the phase-4 outcome, and the case rule 6's old one-sided
 *   branch would have failed for having measurements in it;
 * - `not-chosen` — rung left owed, in the document's **real prose shape** (`not chosen —
 *   plan decision 2 makes this a person's call`) — **fails**. The bare token would fail
 *   even a broken checker's regex-negation and prove nothing; this is the cell that made
 *   the old gate pass, so it is the cell the new gate is tested against;
 * - `missed-unexplained` — a missing gameplay figure with no stated reason — fails;
 * - `second-row-blank` — a second attempt appended as its own row with an unstated gap —
 *   fails: proves rules 2/3 read every row, not just the first.
 */
function fixture(mode) {
  const open = mode === 'open';
  const met = mode === 'met';
  /** Every mode but `met`/`open` is a missed criterion. */
  const unmet = !open && !met;
  /** The phase-4 shape: the clock missed *and* Route B ran anyway. */
  const gameplay = mode === 'named-rung';
  const unexplained = mode === 'missed-unexplained';
  const notChosen = mode === 'not-chosen';
  const secondRowBlank = mode === 'second-row-blank';

  /** A measured value, or what this mode says instead of one. */
  const cell = (real, missedText) => (open ? 'TBD' : met ? real : missedText);

  /** A gameplay figure: present in `met` and in `named-rung`, absent elsewhere. */
  const gameplayCell = real => (open || (unmet && !gameplay) ? (open ? 'TBD' : 'not measured — Route B not run (§8)') : real);

  const notMeasured = 'not measured — Route B not run (§8)';
  /** `| verdict | evidence | note |` for one gesture row. */
  const gesture = (verdict, evidence, note) =>
    [cell(verdict, 'NOT-RUN'), gameplayCell(evidence), gameplayCell(note)].join(' | ');

  /** The §9 rung cell, in the shape the real document uses. */
  const rungCell = open
    ? 'TBD'
    : met
      ? 'not applicable — the criterion was met'
      : notChosen
        ? "not chosen — plan decision 2 makes this a person's call, and it needs the planning turn"
        : '(b) — the looping-buffer metronome, because rung (a) is exhausted';

  const whyCell = open ? 'TBD' : met ? 'p95 9.80, max 21.40' : 'p95 22.25 ms against 12, max 141.12 against 30';

  // A leading label column, so the row's own digits must not count as measurements.
  const secondRow = secondRowBlank
    ? '\n| attempt 2 · segment 1 · 100 ms | 461 | 100.01 | 104.90 | 115.67 |  | 145.99 |'
    : '';

  return `
# Gameplay tuning — fixture

## 3. Measurement table

### 3.2 Status interval · ms

| Count | Mean | p50 | p95 | Min | Max |
|---|---|---|---|---|---|
| ${cell('3021', '461')} | ${cell('32.61', '100.01')} | ${cell('32.40', '104.90')} | ${cell('34.10', '115.67')} | ${cell('30.02', '14.25')} | ${cell('61.30', '145.99')} |${secondRow}

### 3.3 Anchor error · |ms|

| Count | p50 | p95 | Max | Mean signed |
|---|---|---|---|---|
| ${cell('3021', '461')} | ${cell('4.20', '7.84')} | ${cell('9.80', '22.25')} | ${cell('21.40', '141.12')} | ${cell('-1.20', '-0.68')} |

### 3.5 Judgement timing · the player's bias

| Fact | Value |
|---|---|
| Notes judged by an input (the delta's sample size) | ${unexplained ? 'the same as the gesture table' : gameplayCell('112')} |
| **Mean signed delta** | ${gameplayCell('+6.30 ms')} |
| Delta scatter p50 / p95 / max · \\|ms\\| | ${gameplayCell('5.10 / 12.40 / 24.90')} |
| Late inputs | ${gameplayCell('0')} |
| Frame rate with the overlay open · fps | ${gameplayCell('59.8')} |

## 4. Per-gesture table

| Gesture | Notes in chart | Verdict | Evidence from the report | Note |
|---|---|---|---|---|
| \`tap\` | 50 | ${gesture('PASS', 'judged 48 · mean Δ +6.10 ms', 'clean')} |
| \`hold\` | 10 | ${gesture('PASS', 'judged 10 · mean Δ +5.90 ms', 'clean')} |
| \`flick\` | 20 | ${gesture('FAIL', 'judged 12 · mean Δ +18.20 ms', 'late')} |
| \`laneChange\` | 4 | ${gesture('PASS', 'judged 28 · mean Δ +6.40 ms', 'clean')} |
| \`break\` | 6 | ${gesture('PASS', 'judged 6 · mean Δ +6.00 ms', 'clean')} |

## 5. Calibration result

| Fact | Pass 1 | Pass 2 |
|---|---|---|
| Taps accepted | ${gameplayCell('84')} | ${gameplayCell('82')} |
| **Mean signed delta · ms** | ${gameplayCell('+6.3')} | ${gameplayCell('+6.1')} |
| **Recommended \`offsetMs\`** (mean to 0.1) | ${gameplayCell('6.3')} | ${gameplayCell('6.1')} |

## 8. The retirement criterion

| Question | Answer |
|---|---|
| p95 measured (§3.3) | ${cell('9.80 ms', '22.25 ms')} |
| max measured (§3.3) | ${cell('21.40 ms', '141.12 ms')} |
| Against \`p95 ≤ 12 ms\` | ${cell('met', 'not met')} |
| Against \`max ≤ 30 ms\` | ${cell('met', 'not met')} |
| **Criterion, this session** | ${cell('met', 'not met')} |
| **Criterion, this phase** | ${open ? '**not recorded**' : met ? 'met' : 'not met'} |

> Phase verdict: ${open ? '**not recorded**' : met ? '**met**' : '**not met**'} — figures: ${open ? 'TBD / TBD' : met ? '9.80 / 21.40' : '22.25 / 141.12'} (p95 / max, ms)

## 9. If the criterion was not met — the fallback ladder

| Question | Answer |
|---|---|
| Which rung was chosen | ${rungCell} |
| Why (the figures that forced it) | ${whyCell} |
`;
}

function selfTest() {
  const results = [];

  /*
   * Every direction prints its own line, and the two this milestone added are named so a
   * reader can see both halves of the change in one run: a **named rung passes** and
   * `not chosen` **fails**. A checker whose only evidence is that it passed is not
   * evidence.
   */
  const closed = checkTuningDoc(fixture('met'));
  results.push(['a filled document with a met criterion passes', closed.length === 0, closed]);

  const open = checkTuningDoc(fixture('open'));
  results.push(['an unfilled document fails', open.length > 0, open]);

  // The phase-3 shape: the criterion was missed, Route B never ran, the gameplay numbers
  // do not exist — and the rung is now named. Honest and complete, so it must pass.
  const missed = checkTuningDoc(fixture('missed'));
  results.push(['a recorded "not met" with a named rung and no gameplay numbers passes', missed.length === 0, missed]);

  // The phase-4 shape, and the one rule 6's old branch rejected: the clock missed **and**
  // Route B ran, so §3.5 and §5 carry real figures. Rung (b) named. It must pass.
  const namedRung = checkTuningDoc(fixture('named-rung'));
  results.push(['a named rung (b) with gameplay figures beside a missed criterion passes', namedRung.length === 0, namedRung]);

  // The direction this milestone exists for: `not chosen`, in the prose shape the real
  // document carries, must now FAIL. Built from the document's own cell rather than the
  // bare token, because the bare token fails for a reason unrelated to the bug.
  const notChosen = checkTuningDoc(fixture('not-chosen'));
  results.push(['"not chosen" in the document\u2019s prose shape now fails', notChosen.length > 0, notChosen]);

  // ...but the absence has to be *stated*, not merely blank.
  const unexplained = checkTuningDoc(fixture('missed-unexplained'));
  results.push(['a missing gameplay figure with no stated reason fails', unexplained.length > 0, unexplained]);

  // Rules 2 and 3 read every data row, so a second attempt cannot hide a gap behind a
  // filled first row.
  const secondRow = checkTuningDoc(fixture('second-row-blank'));
  results.push(['a second attempt row with an unstated gap fails', secondRow.length > 0, secondRow]);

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

  // The phase verdict beside the exit code, always — exit 0 means "complete and honest",
  // never "green". Read them together or the exit code lies.
  const sections = parseSections(markdown);
  const criterion = rowsByFirstCell(firstTable(sections.get('8')));
  const phaseKey = [...criterion.keys()].find(candidate => candidate.includes('criterion, this phase'));
  const phaseCell = clean(criterion.get(phaseKey ?? '')?.[0] ?? '');
  const ladder = rowsByFirstCell(firstTable(sections.get('9')));
  const rungKey = [...ladder.keys()].find(candidate => candidate.includes('which rung'));
  const rungCell = clean(ladder.get(rungKey ?? '')?.[0] ?? '');
  const verdict = `criterion, this phase: ${phaseCell === '' ? 'not recorded' : phaseCell} · rung: ${
    rungCell === '' ? 'not recorded' : rungCell
  }`;

  if (failures.length === 0) {
    console.log(`check-tuning-doc: ${path.relative(process.cwd(), file)} is complete — the gate is closed.`);
    console.log(`  phase verdict — ${verdict}`);
    return 0;
  }

  console.error(`check-tuning-doc: ${path.relative(process.cwd(), file)} is INCOMPLETE (${failures.length} finding(s)).`);
  console.error('The phase cannot be called complete until these are filled:');
  for (const failure of failures) console.error(`  - ${failure}`);
  console.error(`  phase verdict — ${verdict}`);
  return 1;
}

// Importable for the self-test and for a future test; a plain script when run directly.
if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
