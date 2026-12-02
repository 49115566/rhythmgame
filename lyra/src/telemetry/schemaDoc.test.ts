/**
 * The schema document and the session record, read off disk — phase 8, milestone 8.
 *
 * `docs/telemetry-schema.md` is checked field by field by `npm run telemetry:check`
 * (`scripts/check-telemetry-schema.mjs`), which builds the maximal export from the real builder and
 * compares both directions. **This file deliberately does not repeat that work**, and the split is
 * the point: the script is a Node one-liner a person runs when they change the format, while this
 * file is part of `npm test` and therefore part of the headless gate. What belongs here is the class
 * of claim the script cannot make — claims about *prose and presence* rather than about key paths.
 *
 * Four things, and each rots in a way nothing else would catch:
 *
 * 1. **The document is substantial.** The gate reads only the tables it designates, so a document
 *    truncated to its tables would still pass it. A length guard first is `menuScreens.test.ts`'s
 *    discipline — the assertions below are worth nothing over an empty file — and it is the only
 *    assertion in this file that is about the document's *existence* rather than its content.
 * 2. **It names all four task ids**, imported from `KIT_TASKS` rather than retyped here. A test that
 *    spelled `'play-a-song'` itself would be a second copy of the id, which is the failure
 *    `testKit.ts`'s header spends a paragraph on for `KIT_CONTROLS`: the strings exist once and
 *    everything downstream imports them. This assertion survives a task being renamed, and fails
 *    when the document does not follow.
 * 3. **Both survey kinds and `droppedEvents` are named.** The two instruments and the truncation
 *    counter are the four things a researcher reads first, and they are words in prose the gate's
 *    key-path walk reaches only as `surveys[].surveyKind` — a reader searching the file for `sus`
 *    or for `droppedEvents` should find a section about it.
 * 4. **`docs/device-testing.md` has an `## 11` section whose heading names phase 8.** This is the
 *    one claim that ties the two documents together: the schema describes the file, §11 is where the
 *    one full session that produced such a file is run and recorded.
 *
 * # What this file does not assert, and the honest reason
 *
 * **It does not assert that §11's figures are real.** A test can check that a section exists and
 * that it carries a record block; it cannot check that a stopwatch was used. §11 says in its own
 * words which figures the session produced and which it did not, because the single most damaging
 * thing this milestone can produce is a plausible-looking timing nobody measured — and a test that
 * asserted "the record block has numbers in it" would be exactly the pressure to invent them.
 *
 * Nor does it assert that the document's *sentences* are true. `wireframeMapping.test.ts`'s header
 * makes the same admission about its own prose; the schema document's truth is the gate's subject
 * and a review question, in that order.
 *
 * Both documents are read through `import.meta.url`, not the process cwd: the npm script's cwd is not
 * a contract, and `wireframeMapping.test.ts` reads its document the same way.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { KIT_TASKS } from './testKit';

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

/** `docs/telemetry-schema.md`, resolved from this module's URL. */
const SCHEMA_URL = new URL('../../docs/telemetry-schema.md', import.meta.url);

/** `docs/device-testing.md`, resolved the same way. */
const DEVICE_DOC_URL = new URL('../../docs/device-testing.md', import.meta.url);

/** `package.json`, for the wiring assertion at the foot of this file. */
const PACKAGE_URL = new URL('../../package.json', import.meta.url);

function readText(url: URL): string {
  return readFileSync(fileURLToPath(url), 'utf8');
}

const SCHEMA = readText(SCHEMA_URL);
const DEVICE_DOC = readText(DEVICE_DOC_URL);

/**
 * The `## 11` section of a document, from its heading to the next `## ` at the same level.
 *
 * Sliced rather than searched globally: a document-wide `includes('phase 8')` would pass a heading
 * that names phase 7, because the sections above it do. `wireframeMapping.test.ts` slices its
 * sections for exactly this reason.
 */
function section11Of(markdown: string): string {
  const start = markdown.indexOf('\n## 11');
  if (start === -1) return '';
  const body = markdown.slice(start);
  const next = body.slice(1).search(/\n## \d/);
  return next === -1 ? body : body.slice(0, next + 1);
}

/* -------------------------------------------------------------------------- */
/* 1. The schema document is substantial, before anything is read out of it   */
/* -------------------------------------------------------------------------- */

describe('the schema document is a document', () => {
  test('it is long enough to be a schema, so the scans below mean something', () => {
    // A guard on the guard, first, in this repository's idiom. The gate reads tables it designates
    // by header, so a file containing only those tables would pass it; this number is well below the
    // real length (over forty kilobytes) and well above a stub, so it catches a truncated or
    // mistakenly emptied file without becoming a number to maintain.
    assert.ok(
      SCHEMA.length > 20_000,
      `docs/telemetry-schema.md is ${SCHEMA.length} chars — too short to be the schema document`,
    );
  });

  test('it has the sections a reader arrives looking for', () => {
    // Named by their own words rather than by number, so renumbering a section is not a failure
    // while deleting one is. Each is a heading, not a mention: `## ` or `### ` at the line start.
    for (const heading of [
      'exportSchemaVersion',
      'The top-level document',
      'The events',
      'The tasks',
      'The surveys',
      'The runs',
      'refusals',
      'A worked example',
    ]) {
      assert.ok(
        new RegExp(`^#{2,3} .*${heading}`, 'm').test(SCHEMA),
        `the schema document has no heading mentioning "${heading}"`,
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The four tasks, by the ids the code owns                                */
/* -------------------------------------------------------------------------- */

describe('the schema document names the Test Kit it describes', () => {
  test('every task id in KIT_TASKS appears, imported rather than retyped', () => {
    // `KIT_TASKS` is the one place the four ids exist. Reading them here means a renamed task fails
    // this test until the document follows, and it means this file cannot drift into being a second
    // copy of the vocabulary — the `KIT_CONTROLS` rule from `testKit.ts`'s header, applied to prose.
    assert.equal(KIT_TASKS.length, 4, `KIT_TASKS holds ${KIT_TASKS.length} tasks; this test expects four`);
    for (const task of KIT_TASKS) {
      assert.ok(
        SCHEMA.includes(`\`${task.id}\``),
        `the schema document does not name the task id \`${task.id}\` in backticks`,
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Both instruments and the truncation counter                             */
/* -------------------------------------------------------------------------- */

describe('the schema document names what the export carries', () => {
  test('both survey kinds are named as values', () => {
    // `record.ts` discriminates `SurveyEntry` on `surveyKind` with exactly these two values, and a
    // researcher looks the file up by the word. Asserted as quoted values rather than as substrings
    // of prose, so "SUS" in a sentence about norms does not satisfy it.
    for (const kind of ['sus', 'seq']) {
      assert.ok(
        new RegExp(`\`${kind}\`|"${kind}"`).test(SCHEMA),
        `the schema document never names the survey kind \`${kind}\``,
      );
    }
  });

  test('the truncation counter and the cap are named together', () => {
    // The pair is the claim: `droppedEvents` alone is a field, and `EVENT_CAPACITY` alone is a
    // number. A reader who finds one without the other cannot tell what "3 events were dropped" was
    // measured against, which is the whole reason `record.ts` exports the capacity by name.
    assert.ok(SCHEMA.includes('droppedEvents'), 'the schema document does not name droppedEvents');
    assert.ok(SCHEMA.includes('EVENT_CAPACITY'), 'the schema document does not name EVENT_CAPACITY');
  });

  test('the measured record size is quoted as measured, with a date', () => {
    // `record.ts:31–41` requires the document to quote `record.test.ts`'s measurement rather than
    // the phase plan's guessed "few hundred kilobytes". It ages, so it is quoted with the date and
    // the shape it was taken from: the assertion is that both a figure and a date are present, not
    // that the figure is still 852 — the test that owns the number is `record.test.ts`, and its
    // assertion is a range precisely so a changed judgement shape moves the number honestly.
    assert.ok(/\b852\b/.test(SCHEMA), 'the schema document does not quote the measured 852 KB');
    assert.ok(/\b20\d\d-\d\d-\d\d\b/.test(SCHEMA), 'the measured size is quoted without the date it was taken');
  });

  test('the worked example is labelled as constructed, not captured', () => {
    // The plan asks for "a worked one-page example of a real (small) export", and no phone file
    // existed when the document was written. The example is therefore built by the shipped builder
    // and **says so**, so a reader cannot mistake a synthetic record for the session real figures
    // live in. That distinction is prose, so the test can only check the label is there — which is
    // this file's stated limit, and still worth pinning: an unlabelled example is the shape that
    // gets quoted in a report as though it were data.
    assert.ok(
      /constructed by the shipped builder/i.test(SCHEMA),
      'the worked example is not labelled as constructed by the builder',
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The session record, and the tie between the two documents               */
/* -------------------------------------------------------------------------- */

describe('the device script has the section that runs and records the session', () => {
  test('device-testing.md is substantial, so the section search below means something', () => {
    assert.ok(
      DEVICE_DOC.length > 20_000,
      `docs/device-testing.md is ${DEVICE_DOC.length} chars — the section search is looking at the wrong file`,
    );
  });

  test('it has an "## 11" heading naming phase 8', () => {
    // The heading is the tie: §1–§9 are the device record of earlier phases, §10 is phase 7's and
    // §11 is this phase's. Written as a number **and** a phase name, because either alone is
    // ambiguous — a §11 titled "the session" could be any phase's.
    const heading = /^## 11\.\s+(.*)$/m.exec(DEVICE_DOC);
    // `assert.ok` rather than `assert.notEqual`: an `assert` statement narrows the type, a call does
    // not, and `strict` is on — so this is the form that both fails the test and typechecks.
    assert.ok(heading !== null, 'docs/device-testing.md has no "## 11." heading');
    assert.ok(
      /phase 8/i.test(heading[1]),
      `§11's heading is "${heading[1]}"; it must name phase 8`,
    );
  });

  test('§11 asks for the four tasks, the SEQ and the SUS, in that shape', () => {
    // The section has to *instruct*, not merely record: these are the words a tester follows. Each
    // needle is a step the plan requires, and the minimum count on the section's own text stops a
    // section that lost half its steps from passing on a mention elsewhere in the document.
    const section = section11Of(DEVICE_DOC);
    assert.ok(section.length > 2_000, `§11 is only ${section.length} chars — too short to be a script`);
    for (const needle of ['Start task', 'SEQ', 'SUS', 'export']) {
      assert.ok(section.includes(needle), `§11 never mentions "${needle}"`);
    }
    // And the four task ids, from the one table that defines them — the script is ordered by them.
    for (const task of KIT_TASKS) {
      assert.ok(
        section.includes(task.id),
        `§11 does not name the task \`${task.id}\`, so the script is not in the kit's order`,
      );
    }
  });

  test('§11 says what was measured and what was not, rather than implying either', () => {
    // This is the assertion the milestone's own risk statement asks for: §11 must not read in the
    // future tense after being run, nor in the past tense before it is. The section therefore
    // carries an explicit record block that names the session's state — and the test pins the
    // block's existence and its honesty vocabulary, not its figures.
    const section = section11Of(DEVICE_DOC);
    assert.ok(
      /### 11\.\d+ What was recorded/.test(section),
      '§11 has no "What was recorded" subsection, so a reader cannot tell whether the session ran',
    );
    assert.ok(
      /\b(not run|not yet run|no gate was run|ran on)\b/i.test(section),
      '§11 does not state whether the session was run',
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The gate is wired, so the document cannot be left unguarded             */
/* -------------------------------------------------------------------------- */

describe('the schema gate is a script somebody can run', () => {
  test('package.json defines telemetry:check pointing at the checker', () => {
    // The one assertion that protects the protection. `telemetry:check` is deliberately not part of
    // `doc:check` (phase 4's document, which stays red) and not part of `npm test` (which means "the
    // code"); it is a third command, and a third command is exactly the kind that gets deleted in a
    // tidy-up because nothing fails when it goes. This is what fails.
    const scripts = (JSON.parse(readText(PACKAGE_URL)) as { scripts: Record<string, string> }).scripts;
    assert.equal(
      scripts['telemetry:check'],
      'node scripts/check-telemetry-schema.mjs',
      'npm run telemetry:check does not run scripts/check-telemetry-schema.mjs',
    );
  });
});
