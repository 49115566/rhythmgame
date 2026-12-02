#!/usr/bin/env node
// Milestone 8's closing gate: `docs/telemetry-schema.md` against the code that writes the export.
//
// The schema document is prose, and prose about a format rots the moment a field moves. Phase 8's
// risk 14 says so in as many words — a phase that writes the document by hand once and never re-runs
// anything ships a schema describing last week's build — so the document is checked by
// **comparison against the builder**, not by a promise. This script builds a maximal export document
// from the real modules, walks every key path in it, and requires that
//
//   1. every key path the code writes is named in the document's field tables; and
//   2. every key path the document names is one the code actually writes.
//
// Both directions matter and neither is redundant: (1) is the field that was added and not
// documented, (2) is the field that was documented, removed, and left in the prose. A gate with only
// one of them passes a document that is half wrong.
//
// # Which text the gate reads, and why not the file
//
// `check-tuning-doc.mjs`'s header spends a paragraph on the trap: a whole-file search for a token
// cannot be satisfied, because the document has to *explain* what it checks. The same is true here
// twice over — this script's own subject is a document full of field names, and a recorded
// session's numbers sit beside them. So the gate never searches the file's prose. It reads the
// **tables whose first column header says what they are**:
//
//   | Field |  every row names one or more backticked key paths — the field tables
//   | Token |  a quoted constant and its value
//   | Kind |  the ten event kinds
//   | Refusal |  the six refusals
//   | Task id |  the four Test Kit tasks and their target screens
//   | Item |  the ten SUS statements, with their polarity
//   | Point |  the seven SEQ points, with their words
//
// A table is designated by its own header, so a line range cannot drift out from under the gate and
// prose that mentions `events[].timingMs` neither satisfies nor fails anything. That is the "read
// table cells, not the file" rule, made mechanical.
//
// # The key-path notation, and why it is exact rather than a substring
//
// A path is `counts.events`, `events[].kind`, `runs[].result.judgementCounts.perfect`. `[]` marks
// one array level, so a union member's fields appear once each rather than once per element.
//
// **Matching is exact, never `includes`.** `atMs` is a substring of `startedAtMs` and of
// `exportedAtMs`; a gate built on `includes` would accept a document that documents `atMs` and never
// mentions either of the other two — unfalsifiable in exactly the way that matters, because the
// fields that differ by a prefix are the ones a reader confuses. This is `check-tuning-doc.mjs`'s
// `namesRung` lesson (a rung letter must not be matched inside a word) applied to identifiers.
//
// A row may name **several** paths when two locations hold the same object — `run`'s event carries
// the same `RunEntry` the document's `runs` array does (`record.ts` declares it once and reuses it
// there for that reason), so `events[].result.score` and `runs[].result.score` share a row rather
// than being documented twice with two chances to disagree.
//
// # The maximal document, and why the optional fields are the point
//
// The gate builds a record holding **one event of each of the ten kinds with every optional field
// present** — a tap with a `refusal`, a judgement with a `timingMs`, an abandoned task with a
// `reason` — because an optional field is invisible in a convenient example. A builder that
// skipped them would report `refusal`, `timingMs` and `reason` as "documented but never written",
// which is the reverse-direction failure this script exists to catch, produced by the script itself.
// `buildExport` is called through its real signature: no fixture invents the document's shape.
//
// # What is asserted beyond the field walk
//
// The quoted constants, because a document that says `EVENT_CAPACITY` is 4 000 when the code says
// 5 000 is worse than one that omits it. Each is read out of the code, not restated here: the two
// schema versions, the capacity, the member counts, the SUS instrument (ten items, 1–5, raw 0–40,
// ×2.5, score 0–100), the SEQ range and its prompt, and the ten SUS statements **verbatim** — the
// last because the SUS is only comparable to published norms if it is administered unmodified, and a
// reworded statement in the document would be a claim about the instrument that the code
// contradicts.
//
// # Exit codes
//
//   0  the document matches the code
//   1  the document and the code disagree — the honest failure, and also what a **missing**
//      document gets: "the document is not there" is the document being wrong, which is the state
//      this gate exists to refuse, not the gate being unable to look
//   2  the gate could not look: a module would not load, or the file exists but cannot be read.
//      Kept distinct from 1 for `check-palette-sync.mjs`'s reason — "the document is wrong" and "I
//      could not read the document" send a reader to two different files, and a log that conflates
//      them sends them to the wrong one
//
// It is deliberately **not** part of `doc:check`, which is phase 4's document and stays red for
// phase 4's reason, and not part of `npm test`, which means "the code". This script means "the
// document".
//
// Run with `--self-test` to prove the gate can fail: it mutates the **real** document in memory
// through each failure mode and asserts each one is refused, and asserts the real document passes.
// A hand-written fixture would be a second document to keep in step — the trap the phase-4 script's
// own fixture comments name — so the mutations are applied to the shipped text.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultDoc = path.join(projectRoot, 'docs/telemetry-schema.md');

/* -------------------------------------------------------------------------- */
/* Parsing the document                                                       */
/* -------------------------------------------------------------------------- */

/** Markdown stripped from a cell: emphasis, code ticks, `<br>`, and runs of whitespace collapsed. */
function clean(cell) {
  return cell
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The backticked tokens in a cell, in order. The field tables write key paths this way. */
function tokensIn(cell) {
  return [...cell.matchAll(/`([^`]+)`/g)].map(match => match[1].trim()).filter(token => token !== '');
}

/** Split a table row on **unescaped** pipes. `\|ms\|` is cell content, not a column break. */
function splitRow(trimmed) {
  const inner = trimmed.slice(1, -1);
  const cells = [];
  let cell = '';
  for (let index = 0; index < inner.length; index += 1) {
    const char = inner[index];
    if (char === '\\' && inner[index + 1] === '|') {
      cell += '|';
      index += 1;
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
 * Every table in the document, with the heading it sits under.
 *
 * A table is a run of contiguous `|`-delimited lines: the first is the header, a separator row is
 * skipped, and every later row is a data row. The heading is carried so a finding can say *where* in
 * the document the problem is rather than only what it is.
 *
 * @param {string} markdown
 * @returns {{heading: string, header: string[], rows: string[][]}[]}
 */
export function parseTables(markdown) {
  const tables = [];
  let heading = '';
  let rows = null;

  const flush = () => {
    if (rows !== null && rows.length > 0) {
      const [header, ...rest] = rows;
      tables.push({ heading, header, rows: rest });
    }
    rows = null;
  };

  for (const line of markdown.split('\n')) {
    const headingMatch = /^#{1,6}\s+(.*)$/.exec(line);
    if (headingMatch !== null) {
      flush();
      heading = headingMatch[1].trim();
      continue;
    }

    const trimmed = line.trim();
    const isRow = trimmed.startsWith('|') && trimmed.length > 1 && trimmed.endsWith('|');
    if (isRow) {
      const cells = splitRow(trimmed);
      if (cells.every(cell => /^:?-{1,}:?$/.test(cell))) continue;
      if (rows === null) rows = [];
      rows.push(cells);
      continue;
    }

    flush();
  }
  flush();

  return tables;
}

/** The tables whose first column header is `name`, case- and markdown-insensitive. */
function tablesHeaded(tables, name) {
  return tables.filter(table => clean(table.header[0]).toLowerCase() === name);
}

/* -------------------------------------------------------------------------- */
/* The code's key paths                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Every key path in a JSON-shaped value.
 *
 * An object contributes its own path and then its children's; an array contributes `[]` to the
 * prefix and then its elements' paths, unioned across elements — so a discriminated union's members
 * each appear once rather than once per element, which is what makes a document row per *field*
 * rather than a row per *event*.
 *
 * @param {unknown} value
 * @param {string} [prefix]
 * @returns {Set<string>}
 */
export function keyPaths(value, prefix = '') {
  const paths = new Set();

  if (Array.isArray(value)) {
    for (const item of value) {
      for (const path of keyPaths(item, `${prefix}[]`)) paths.add(path);
    }
    return paths;
  }

  if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const here = prefix === '' ? key : `${prefix}.${key}`;
      paths.add(here);
      for (const path of keyPaths(child, here)) paths.add(here === path ? here : path);
    }
  }

  return paths;
}

/* -------------------------------------------------------------------------- */
/* The maximal document                                                       */
/* -------------------------------------------------------------------------- */

/** A finished run's result card, with every judgement tier present — `judgementCounts` is a map. */
function aResult() {
  return {
    songId: 'overclock',
    difficulty: 'expert',
    score: 987_654,
    accuracy: 0.987,
    grade: 'S',
    stamp: 'fullCombo',
    judgementCounts: { perfect: 190, great: 10, good: 4, bad: 2, miss: 1 },
    maxCombo: 198,
    noteCount: 207,
    outcome: 'cleared',
    finishedAtMs: 1_700_000_000_000,
  };
}

/** The three fields every event carries, at one plausible moment. */
function base(atMs) {
  return { atMs, wallMs: 1_700_000_000_000 + atMs, screen: '/settings' };
}

/**
 * A record holding one event of **every** kind, with every optional field present.
 *
 * `tap` appears twice — once accepted, once refused — because `refusal` is the field whose absence
 * on an accepted press is a rule (`record.ts`'s header), and a single example cannot show both
 * halves. `survey` likewise appears twice, once per `surveyKind`.
 */
function aMaximalRecord() {
  const result = aResult();
  const events = [
    { ...base(10), kind: 'screenView', pathname: '/settings' },
    { ...base(20), kind: 'tap', control: 'pill', label: 'Start task' },
    { ...base(30), kind: 'tap', control: 'purchase', label: 'Pastel', refusal: 'insufficient' },
    { ...base(40), kind: 'settingChange', key: 'noteSpeed', from: 11, to: 12 },
    {
      ...base(50),
      kind: 'judgement',
      songId: 'overclock',
      difficulty: 'expert',
      noteIndex: 3,
      judgement: 'perfect',
      timingMs: -12,
    },
    { ...base(60), kind: 'run', result, coins: 320 },
    { ...base(70), kind: 'taskStart', taskId: 'play-a-song' },
    { ...base(80), kind: 'taskDone', taskId: 'play-a-song' },
    { ...base(90), kind: 'taskAbandoned', taskId: 'note-speed', reason: 'cancelled' },
    {
      ...base(100),
      kind: 'survey',
      survey: {
        surveyKind: 'sus',
        answers: [4, 2, 5, 1, 4, 2, 5, 2, 4, 1],
        raw: 30,
        score: 75,
        answeredAtMs: 1_700_000_000_100,
      },
    },
    {
      ...base(110),
      kind: 'survey',
      survey: { surveyKind: 'seq', taskId: 'play-a-song', answer: 6, answeredAtMs: 1_700_000_000_110 },
    },
    {
      ...base(120),
      kind: 'export',
      fileName: 'lyra-m3k9x2-20261202-101500.json',
      characters: 24_000,
      itemCount: 12,
    },
  ];

  return {
    schemaVersion: 1,
    sessionId: 'm3k9x2',
    startedAtMs: 1_700_000_000_000,
    events,
    tasks: [
      {
        taskId: 'play-a-song',
        startedAtMs: 70,
        completedAtMs: 60,
        elapsedMs: 0,
        elapsedWallMs: 0,
        clockWentBackwards: true,
        outcome: 'answered',
      },
      {
        taskId: 'note-speed',
        startedAtMs: 90,
        completedAtMs: 90,
        elapsedMs: 0,
        elapsedWallMs: 0,
        clockWentBackwards: false,
        outcome: 'abandoned',
        reason: 'cancelled',
      },
    ],
    surveys: [
      {
        surveyKind: 'sus',
        answers: [4, 2, 5, 1, 4, 2, 5, 2, 4, 1],
        raw: 30,
        score: 75,
        answeredAtMs: 1_700_000_000_100,
      },
      { surveyKind: 'seq', taskId: 'play-a-song', answer: 6, answeredAtMs: 1_700_000_000_110 },
    ],
    runs: [{ result, coins: 320 }],
    droppedEvents: 3,
  };
}

/**
 * The document the gate walks: `buildExport` over the maximal record, with fully-populated facts.
 *
 * Two facts are `null` on purpose — `osBuildId` and the app's `sdkVersion` — because `null` is a
 * value the types allow (`deviceFacts.ts`: a simulator has no build id) and it must not look like a
 * missing field to a reader or a walker.
 *
 * @param {{payload: {buildExport: Function}}} modules
 */
export function buildMaximalDocument(modules) {
  return modules.payload.buildExport({
    record: aMaximalRecord(),
    facts: {
      modelName: 'iPhone XS Max',
      modelId: 'iPhone11,2',
      osVersion: '18.1',
      osBuildId: null,
      sdkVersion: '58.0.0',
      expoVersion: '58.0.9',
      executionEnvironment: 'storeClient',
      isDevice: true,
    },
    appFacts: { name: 'Lyra', version: '0.1.0', sdkVersion: null },
    exportedAtMs: 1_700_000_000_120,
  });
}

/**
 * What the document must agree with: the paths, the constants, and the vocabularies, all read out of
 * the modules rather than restated.
 *
 * A function of the loaded modules so `--self-test` can drive the comparison without a second
 * import, and so no number in this script is a second opinion about a number in the code.
 */
export function describeCode(modules) {
  const { payload, record, kit, sus, seq } = modules;

  return {
    paths: keyPaths(buildMaximalDocument(modules)),
    // For the tuple constants the quoted value is the **member count** — the document says so in the
    // table's own header, since `EVENT_KINDS` has no single value a reader could quote.
    constants: {
      EVENT_CAPACITY: String(record.EVENT_CAPACITY),
      TELEMETRY_SCHEMA_VERSION: String(record.TELEMETRY_SCHEMA_VERSION),
      EXPORT_SCHEMA_VERSION: String(payload.EXPORT_SCHEMA_VERSION),
      EVENT_KINDS: String(record.EVENT_KINDS.length),
      REFUSAL_KINDS: String(record.REFUSAL_KINDS.length),
      KIT_TASKS: String(kit.KIT_TASKS.length),
      SUS_ITEMS: String(sus.SUS_ITEMS.length),
      SUS_MIN: String(sus.SUS_MIN),
      SUS_MAX: String(sus.SUS_MAX),
      SUS_RAW_MAX: String(sus.SUS_RAW_MAX),
      SUS_SCORE_FACTOR: String(sus.SUS_SCORE_FACTOR),
      SUS_SCORE_MAX: String(sus.SUS_SCORE_MAX),
      SEQ_MIN: String(seq.SEQ_MIN),
      SEQ_MAX: String(seq.SEQ_MAX),
      SEQ_PROMPT: seq.SEQ_PROMPT,
    },
    kinds: [...record.EVENT_KINDS],
    refusals: [...record.REFUSAL_KINDS],
    tasks: kit.KIT_TASKS.map(task => ({ id: task.id, target: task.target })),
    susItems: sus.SUS_ITEMS.map(item => ({ id: item.id, text: item.text, polarity: item.polarity })),
    seqPoints: seq.SEQ_POINTS.map(point => ({ point, word: seq.SEQ_ANCHORS[point] })),
  };
}

/* -------------------------------------------------------------------------- */
/* The comparison                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Every disagreement between the document and the code, as one-line findings.
 *
 * Pure and synchronous — it takes the already-parsed markdown and the already-described code, which
 * is what lets `--self-test` feed it a mutated copy of the real document.
 *
 * @param {string} markdown
 * @param {ReturnType<typeof describeCode>} code
 * @returns {string[]} empty when the document matches the code
 */
export function checkSchemaDoc(markdown, code) {
  const findings = [];
  const tables = parseTables(markdown);

  /** The tables a rule needs, complaining once when one is absent. */
  const wanted = (header, label) => {
    const found = tablesHeaded(tables, header);
    if (found.length === 0) {
      findings.push(
        `no ${label} table: nothing in the document has a first column headed "${label}", so the gate has nothing to read`,
      );
    }
    return found;
  };

  /* 1. The field tables, both directions. ---------------------------------
   *
   * Forward: every path the builder writes is named. Reverse: every path named is written. A
   * `fieldRows` minimum guards the scan itself — a document whose field tables were reformatted
   * into prose would otherwise pass every reverse check by naming nothing.
   */
  const documented = new Set();
  let fieldRows = 0;
  for (const table of wanted('field', 'Field')) {
    for (const row of table.rows) {
      fieldRows += 1;
      const tokens = tokensIn(row[0]);
      if (tokens.length === 0) {
        findings.push(`${table.heading}: the row "${clean(row[0])}" names no backticked key path`);
        continue;
      }
      for (const token of tokens) {
        documented.add(token);
        if (!code.paths.has(token)) {
          findings.push(
            `${table.heading}: the document names \`${token}\`, which the export never writes`,
          );
        }
      }
    }
  }
  // Fifty is well under the real count (well over a hundred) and well above any one object's field
  // count, so it catches a scan reading the wrong text without becoming a number to maintain.
  if (fieldRows < 50) {
    findings.push(`only ${fieldRows} field row(s) were found; the field tables are missing or the scan is reading the wrong text`);
  }
  for (const path of [...code.paths].sort()) {
    if (!documented.has(path)) {
      findings.push(`the document does not name \`${path}\`, which the export writes`);
    }
  }

  /* 2. The constants, as quoted. ------------------------------------------
   *
   * Exact string equality after markdown is stripped, which is why every value cell in the document
   * is a bare number or the prompt in ticks. A count is quoted as a count; the table's header says
   * so, so a reader is not left wondering what `EVENT_KINDS | 10` means.
   */
  const quoted = new Map();
  for (const table of wanted('token', 'Token')) {
    for (const row of table.rows) {
      const name = tokensIn(row[0])[0];
      if (name === undefined) {
        findings.push(`${table.heading}: the row "${clean(row[0])}" names no backticked token`);
        continue;
      }
      quoted.set(name, clean(row[1] ?? ''));
    }
  }
  for (const [name, value] of Object.entries(code.constants)) {
    if (!quoted.has(name)) {
      findings.push(`the constant table does not quote \`${name}\``);
      continue;
    }
    if (quoted.get(name) !== String(value)) {
      findings.push(
        `the constant table quotes \`${name}\` as ${JSON.stringify(quoted.get(name))}; the code says ${JSON.stringify(String(value))}`,
      );
    }
  }
  for (const name of quoted.keys()) {
    if (!Object.prototype.hasOwnProperty.call(code.constants, name)) {
      findings.push(`the constant table quotes \`${name}\`, which is not a constant this gate checks`);
    }
  }

  /* 3. The vocabularies, as sets. -----------------------------------------
   *
   * A missing member is a kind the document forgot; an extra one is a kind the code does not emit,
   * which is the more dangerous of the two because a researcher would go looking for it in the file.
   */
  const setFrom = (header, label) => {
    const found = new Set();
    for (const table of wanted(header, label)) {
      for (const row of table.rows) {
        const tokens = tokensIn(row[0]);
        if (tokens.length === 0) {
          findings.push(`${table.heading}: the row "${clean(row[0])}" names no backticked ${label.toLowerCase()}`);
          continue;
        }
        for (const token of tokens) found.add(token);
      }
    }
    return found;
  };

  const compareSet = (header, label, wanted_) => {
    const found = setFrom(header, label);
    for (const member of wanted_) {
      if (!found.has(member)) findings.push(`the ${label} table does not name \`${member}\``);
    }
    for (const member of found) {
      if (!wanted_.includes(member)) {
        findings.push(`the ${label} table names \`${member}\`, which is not one of the code's ${label.toLowerCase()}s`);
      }
    }
  };

  compareSet('kind', 'Kind', code.kinds);
  compareSet('refusal', 'Refusal', code.refusals);

  /* 4. The four tasks, by id and target. ----------------------------------
   *
   * The completion condition itself is prose the gate cannot read — a sentence, not a value — and
   * saying so is the honest form. The id and the target screen are values, so they are compared.
   */
  const taskRows = [];
  for (const table of wanted('task id', 'Task id')) {
    for (const row of table.rows) taskRows.push(row);
  }
  if (taskRows.length !== code.tasks.length) {
    findings.push(
      `the Task id table has ${taskRows.length} row(s); the Test Kit defines ${code.tasks.length}`,
    );
  }
  for (const task of code.tasks) {
    const row = taskRows.find(candidate => clean(candidate[0]) === task.id);
    if (row === undefined) {
      findings.push(`the Task id table does not name \`${task.id}\``);
      continue;
    }
    if (clean(row[1]) !== task.target) {
      findings.push(
        `the Task id table gives \`${task.id}\` the target ${JSON.stringify(clean(row[1]))}; KIT_TASKS says ${JSON.stringify(task.target)}`,
      );
    }
  }

  /* 5. The SUS, statement by statement. -----------------------------------
   *
   * Verbatim, because the instrument is only comparable to published norms if it is administered
   * unmodified: a document that paraphrases a statement describes a different questionnaire.
   */
  const susRows = [];
  for (const table of wanted('item', 'Item')) {
    for (const row of table.rows) susRows.push(row);
  }
  if (susRows.length !== code.susItems.length) {
    findings.push(
      `the Item table has ${susRows.length} row(s); \`SUS_ITEMS\` has ${code.susItems.length}`,
    );
  } else {
    for (const [index, item] of code.susItems.entries()) {
      const row = susRows[index];
      const number = clean(row[0]);
      if (number !== String(index + 1)) {
        findings.push(`the Item table's row ${index + 1} is numbered ${JSON.stringify(number)}`);
      }
      if (clean(row[1]) !== item.text) {
        findings.push(
          `the Item table's statement ${index + 1} is not \`SUS_ITEMS\`'s: the document says ${JSON.stringify(clean(row[1] ?? ''))}`,
        );
      }
      if (clean(row[2] ?? '') !== item.polarity) {
        findings.push(
          `the Item table gives statement ${index + 1} the polarity ${JSON.stringify(clean(row[2] ?? ''))}; the code says ${JSON.stringify(item.polarity)}`,
        );
      }
    }
  }

  /* 6. The SEQ, point by point. ------------------------------------------
   *
   * The words are the direction: 1 is "Very hard" and 7 is "Very easy", and a document that swapped
   * them would invert every response a researcher reads.
   */
  const seqRows = [];
  for (const table of wanted('point', 'Point')) {
    for (const row of table.rows) seqRows.push(row);
  }
  if (seqRows.length !== code.seqPoints.length) {
    findings.push(`the Point table has ${seqRows.length} row(s); the SEQ has ${code.seqPoints.length}`);
  }
  for (const { point, word } of code.seqPoints) {
    const row = seqRows.find(candidate => clean(candidate[0]) === String(point));
    if (row === undefined) {
      findings.push(`the Point table does not name point ${point}`);
      continue;
    }
    if (clean(row[1]) !== word) {
      findings.push(
        `the Point table gives ${point} the word ${JSON.stringify(clean(row[1] ?? ''))}; \`SEQ_ANCHORS\` says ${JSON.stringify(word)}`,
      );
    }
  }

  return findings;
}

/* -------------------------------------------------------------------------- */
/* Loading                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The five modules the export is built from, by absolute path.
 *
 * Dynamic `import` rather than five top-level static ones so a load failure becomes exit 2 with a
 * message instead of a stack trace and a code 1 — `check-palette-sync.mjs`'s reason. `shareExport.ts`
 * is deliberately **not** in this list: it imports `expo-file-system` and `expo-sharing`, which Node
 * cannot load, and the builder is the pure half.
 *
 * The `.ts` extension is required and is the one constraint: Node strips types, so it imports these
 * files directly rather than parsing them with a regex, and `@/…` aliases have to stay out of their
 * *value* import graph. All five modules import types only, which is what makes this work.
 */
async function loadModules() {
  const load = name => import(pathToFileURL(path.join(projectRoot, 'src/telemetry', name)).href);
  const [record, payload, kit, sus, seq] = await Promise.all([
    load('record.ts'),
    load('exportPayload.ts'),
    load('testKit.ts'),
    load('sus.ts'),
    load('seq.ts'),
  ]);
  return { record, payload, kit, sus, seq };
}

/* -------------------------------------------------------------------------- */
/* Self-test — the gate's own verdict, made checkable                         */
/* -------------------------------------------------------------------------- */

/**
 * Mutate the real document in memory and assert each mutation is refused.
 *
 * Four failure modes, one per rule, plus the clean pass:
 *
 * - a field row removed — the forward direction (a field the code writes, undocumented);
 * - a bogus field row added — the reverse direction (a field documented, never written);
 * - a SUS statement reworded — the instrument's verbatim rule;
 * - a constant changed — the quoted-constant rule.
 *
 * A checker whose only evidence is that it passed is not evidence, so every direction prints its
 * own line. `--self-test` needs the real document on disk and exits 1 without it, which is the same
 * answer the ordinary run gives: no document, no gate.
 */
function selfTest() {
  let markdown;
  try {
    markdown = readFileSync(defaultDoc, 'utf8');
  } catch (error) {
    console.error(`check-telemetry-schema: cannot read ${path.relative(projectRoot, defaultDoc)} (${error.code ?? error.message})`);
    return 1;
  }

  return (async () => {
    const code = describeCode(await loadModules());
    const results = [];

    const clean_ = checkSchemaDoc(markdown, code);
    results.push(['the shipped document matches the code', clean_.length === 0, clean_]);

    // A row removed. Targeted at the top-level table's own row rather than at the string
    // `exportedAtMs`, which also appears in prose — removing a prose mention would prove nothing.
    const withoutRow = markdown
      .split('\n')
      .filter(line => !/^\|\s*`exportedAtMs`/.test(line))
      .join('\n');
    const removed = checkSchemaDoc(withoutRow, code);
    results.push(['a field row removed is refused', removed.length > 0, removed]);

    // A bogus row added, in the same table.
    const withBogus = markdown.replace(
      /^(\|\s*`droppedEvents`)/m,
      '| `droppedEventCount` | number | a field the code does not write |\n$1',
    );
    const bogus = checkSchemaDoc(withBogus, code);
    results.push(['a field the code never writes is refused', bogus.length > 0, bogus]);

    // A constant changed by one.
    const wrongConstant = markdown.replace(
      /^(\| `EVENT_CAPACITY` \| )`5000`/m,
      '$1`4000`',
    );
    const constant = checkSchemaDoc(wrongConstant, code);
    results.push([
      'a constant that disagrees with the code is refused',
      wrongConstant !== markdown && constant.length > 0,
      constant,
    ]);

    // A statement paraphrased, which is the one edit a reviewer would most easily miss.
    const reworded = markdown.replace('I thought the system was easy to use.', 'I thought Lyra was easy to use.');
    const words = checkSchemaDoc(reworded, code);
    results.push([
      'a SUS statement that is not Brooke\u2019s is refused',
      reworded !== markdown && words.length > 0,
      words,
    ]);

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
  })();
}

/* -------------------------------------------------------------------------- */
/* CLI                                                                        */
/* -------------------------------------------------------------------------- */

async function main(argv) {
  if (argv.includes('--self-test')) return selfTest();

  const flag = argv.indexOf('--doc');
  const file = flag === -1 ? defaultDoc : path.resolve(argv[flag + 1]);

  let markdown;
  try {
    markdown = readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      // A missing document is the document being wrong — this gate's whole subject — so it reads as
      // the honest failure (1) rather than as "the gate could not look" (2). See the header.
      console.error(`check-telemetry-schema: ${path.relative(projectRoot, file)} does not exist`);
      console.error('  The schema document is what this gate reads; write it (docs/telemetry-schema.md).');
      return 1;
    }
    console.error(`check-telemetry-schema: cannot read ${path.relative(projectRoot, file)} (${error.code ?? error.message})`);
    return 2;
  }

  let code;
  try {
    code = describeCode(await loadModules());
  } catch (error) {
    console.error(`check-telemetry-schema: the export builder would not load: ${error.message}`);
    console.error('  This is exit 2, not a schema mismatch: the five modules must stay loadable under bare node.');
    return 2;
  }

  const findings = checkSchemaDoc(markdown, code);
  if (findings.length === 0) {
    console.log(
      `check-telemetry-schema: ok — ${code.paths.size} key paths, ${code.kinds.length} kinds, ` +
        `${code.refusals.length} refusals, ${code.tasks.length} tasks, ${code.susItems.length} SUS items, ` +
        `${code.seqPoints.length} SEQ points.`,
    );
    return 0;
  }

  console.error(`check-telemetry-schema: ${findings.length} finding(s) in ${path.relative(projectRoot, file)}`);
  for (const finding of findings) console.error(`  ${finding}`);
  return 1;
}

// Run only when executed, so the exports above are drivable from a one-liner (this file's own
// `keyPaths` and `describeCode` are how the document's field list was generated).
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(
    code => {
      process.exitCode = code;
    },
    error => {
      console.error(`check-telemetry-schema: ${error.stack ?? error.message}`);
      process.exitCode = 2;
    },
  );
}
