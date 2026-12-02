/**
 * The SUS questionnaire — phase 8, milestone 6's screen, and the regression that made it necessary.
 *
 * `app/sus.tsx` cannot be imported by a Node test: it imports `react-native`, `expo-router` and
 * `@/ui/components`, whose `require()` of a `.png` throws at import time and would take the whole
 * suite down at **load**. So this is the established headless idiom — `seqScreen.test.ts`,
 * `settingsScreen.test.ts`, `testKitScreen.test.ts` — read the source, strip the comments, assert
 * about the code that is actually there.
 *
 * # The bug this file exists for is not a style question
 *
 * `src/ui/TestKitPanel.tsx` has pushed `/sus` since phase 8's milestone 5 and **no route file
 * existed to receive it**. Expo Router resolved the push to its built-in unmatched-route screen and
 * the tester was ejected to `/`; `docs/device-testing.md` §11.5 records the press and the bounce as
 * `events[166]` plus a `screenView` of `/` 1 896 ms later. Milestone 6 landed the instrument
 * (`src/telemetry/sus.ts`) and its formula, and not the screen.
 *
 * Every other test in this directory reads one file and asserts what it says. **None of them could
 * have caught this**, because each is satisfied by a file that exists. So the first section below
 * is a *whole-app* check: every `router.push`/`replace` with a literal target, anywhere a player can
 * reach it, must resolve to a route file on disk. That is the class of defect, not this instance of
 * it — a future `/achievements` pill pushing a screen nobody wrote fails here on the day it lands.
 *
 * # What this file can and cannot prove
 *
 * It **cannot** prove the grid fits a phone, that the pills are reachable with a thumb, or that a
 * submitted response reaches the exported file. Those are the device pass §11.5 and §13.14 owe.
 * What is left is the class of mistake that ships and looks correct:
 *
 * 1. **Ten rows from `SUS_ITEMS` and five columns from `SUS_POINTS`, never a literal.** A screen
 *    that wrote its own `[1,2,3,4,5]` or its own ten statements would silently disagree with the
 *    instrument the day it changed — `seqScreen.test.ts`'s rule, at ten rows instead of seven.
 * 2. **No half-submit.** The gate is `isComplete` and the *only* write is `submitSus`, which asks
 *    the instrument's own gate; the score printed is `formatSus`'s and never `raw × 2.5` re-derived
 *    in the screen.
 * 3. **One write, one clock.** Exactly one `submitSus(` call, and no clock read in the file — the
 *    timestamp is the store's seam, not a third `Date.now()`.
 * 4. **It leaves by popping, never by pushing**, with the deep-link fallback.
 * 5. **It stays out of the device layer**: no `expo-file-system`, no `@/persistence/*`, no
 *    `@/telemetry/logSession` — `telemetryScreens.test.ts`'s rule, asserted from this side too.
 * 6. **It adds no `<Stack.Screen>`**, because a file route needs none and the layout's five
 *    registrations are asserted exactly by `telemetryScreens.test.ts`.
 *
 * # The guard on the guard
 *
 * Every scan asserts a **minimum** match count and a stripped-source length before the real claim.
 * A regex broken by a reformat would otherwise pass over an empty match, which is the failure mode
 * a source scan is most prone to.
 */

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { SUS_ITEMS, SUS_POINTS, SUS_RAW_MAX, SUS_SCALE_HINT, formatSus, scoreSus } from '../telemetry/sus';

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

const APP_DIRECTORY = fileURLToPath(new URL('../../app/', import.meta.url));

function read(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
}

/**
 * A file's live code: block comments, then line comments, removed.
 *
 * Load-bearing, and more so here than anywhere: this screen's header *discusses* `/sus` not existing
 * for a whole phase, `router.push`, `<Stack.Screen>` and `Date.now` while explaining why each is
 * absent. A raw scan would find the very strings it asserts the absence of, inside the explanation
 * of their absence.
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

/** Every top-level `.tsx` in `app/`, which is the set of route files a push can land on. */
function routeFiles(): string[] {
  return readdirSync(APP_DIRECTORY, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.tsx'))
    .map(entry => entry.name)
    .sort();
}

const SCREEN = liveCodeOf(read('../../app/sus.tsx'));
const LAYOUT = liveCodeOf(read('../../app/_layout.tsx'));
const PANEL = liveCodeOf(read('../ui/TestKitPanel.tsx'));

/* -------------------------------------------------------------------------- */
/* 0. The route exists, and every push a player can reach lands on one        */
/* -------------------------------------------------------------------------- */

describe('the push that was dead now resolves to a route file', () => {
  test('the stripped screen is substantial, so the scans below mean something', () => {
    assert.ok(SCREEN.length > 4000, `app/sus.tsx stripped to ${SCREEN.length} chars — stripper broken?`);
  });

  test('app/sus.tsx exists and serves /sus', () => {
    // The one assertion the old suite could not make, because every one of its scans was satisfied
    // by reading a file it had been handed.
    assert.ok(routeFiles().includes('sus.tsx'), 'app/sus.tsx does not exist; the SUS pill has no route');
  });

  test('the Test Kit panel’s push target is the route file’s own path', () => {
    // The two halves that disagreed for a whole phase, asserted against each other rather than
    // separately: the panel's literal and the file on disk.
    const target = /router\.push\('([^']+)'\)/.exec(PANEL);
    assert.ok(target !== null, 'TestKitPanel no longer pushes a literal route; the scan is looking at the wrong text');
    const path = target[1];
    assert.equal(path, '/sus', `the SUS entry pushes ${path}; the screen is at /sus`);
    assert.ok(existsSync(`${APP_DIRECTORY}sus.tsx`), 'the SUS entry pushes /sus but app/sus.tsx is missing');
  });

  test('every literal push or replace in the app resolves to a route file', () => {
    /*
     * The whole-app regression. Sources are the three a screen can reach: `app/` (every route),
     * `src/ui/` (the panel, the kit) and `src/telemetry/` (the host that pushes `/seq`).
     *
     * Literal targets only — `router.push(SEQ_PATH)` and `router.push(destination.route)` are
     * variables, and a scan that resolved those would have to run the module. The minimum-count
     * guard below is what stops "no literals found" from being a pass.
     */
    const sources: { path: string; code: string }[] = [];
    for (const file of routeFiles()) {
      sources.push({ path: `app/${file}`, code: liveCodeOf(read(`../../app/${file}`)) });
    }
    for (const directory of ['../ui/', '../telemetry/'] as const) {
      const absolute = fileURLToPath(new URL(directory, import.meta.url));
      for (const file of readdirSync(absolute).filter(name => name.endsWith('.tsx')).sort()) {
        sources.push({ path: `${directory}${file}`, code: liveCodeOf(read(`${directory}${file}`)) });
      }
    }
    // 14 route files, the two `.tsx` files in `src/ui/` and the one in `src/telemetry/` — counted
    // rather than sized loosely, so a walk that silently stopped covering a directory fails here.
    assert.ok(sources.length >= 16, `only ${sources.length} sources scanned; the walk is looking at the wrong place`);

    // `router.push('/x')` and `router.replace(\`/x?a=b\`)`, capturing the path and nothing after it.
    const CALL = /router\.(?:push|replace)\(\s*['"`](\/[^'"`?$]*)['"`]/g;
    const targets: { path: string; target: string }[] = [];
    for (const { path, code } of sources) {
      for (const match of code.matchAll(CALL)) targets.push({ path, target: match[1] });
    }

    assert.ok(targets.length >= 8, `only ${targets.length} literal navigation targets found; the regex is stale`);

    for (const { path, target } of targets) {
      const stem = target === '/' ? 'index' : target.replace(/^\//, '');
      assert.ok(
        existsSync(`${APP_DIRECTORY}${stem}.tsx`),
        `${path} navigates to ${target}, and app/${stem}.tsx does not exist — Expo Router resolves that to its not-found screen`,
      );
    }
  });

  test('the layout is not asked to declare the route', () => {
    /*
     * A file route is a route without a `<Stack.Screen>` entry; it takes `screenOptions`' default
     * `slide_from_right`, which is what a pushed questionnaire wants. Adding one would also break
     * `telemetryScreens.test.ts`'s exact-name assertion, and `docs/device-testing.md` §11.5 used to
     * claim the opposite — this is where that correction is pinned.
     */
    assert.ok(!/name="sus"/.test(LAYOUT), 'the layout declares a sus screen, which a file route does not need');
    const names = [...LAYOUT.matchAll(/<Stack\.Screen\s+name="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(
      names.slice().sort(),
      ['game', 'index', 'pause', 'seq', 'shop-item'],
      `the layout declares ${JSON.stringify(names)}; this screen adds no registration`,
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 1. The instrument is `sus.ts`'s                                            */
/* -------------------------------------------------------------------------- */

describe('the screen draws the standard instrument, not a copy of it', () => {
  test('ten items and five points, from the module', () => {
    assert.equal(SUS_ITEMS.length, 10, `SUS_ITEMS holds ${SUS_ITEMS.length}; the instrument has ten`);
    assert.deepEqual([...SUS_POINTS], [1, 2, 3, 4, 5]);

    assert.ok(/import \{[^}]*SUS_ITEMS[^}]*\} from '@\/telemetry\/sus'/.test(SCREEN), 'SUS_ITEMS is not imported');
    assert.ok(/import \{[^}]*SUS_POINTS[^}]*\} from '@\/telemetry\/sus'/.test(SCREEN), 'SUS_POINTS is not imported');

    // The two literals that must never appear: a hand-written range or item list would compile,
    // render, and drift silently the day the instrument changed.
    assert.ok(!/\[\s*1\s*,\s*2\s*,\s*3\s*,\s*4\s*,\s*5\s*\]/.test(SCREEN), 'the screen writes its own point range');
    assert.ok(!/I think that I would like to use/.test(SCREEN), 'the screen quotes a statement instead of mapping the table');
  });

  test('the rows and the columns are sweeps over the tables', () => {
    // Two sweeps of `SUS_ITEMS`, each doing one job: `SUS_ITEMS.map(() => null)` sizes the answer
    // set, and `SUS_ITEMS.map((item, index) => …)` draws the ten rows. A third would be a second
    // place the item list is walked.
    const rows = SCREEN.match(/SUS_ITEMS\.map\(/g) ?? [];
    assert.equal(rows.length, 2, `${rows.length} SUS_ITEMS.map( calls; the answer set and the ten rows are one sweep each`);

    const columns = SCREEN.match(/SUS_POINTS\.map\(/g) ?? [];
    assert.equal(columns.length, 2, `${columns.length} SUS_POINTS.map( calls; one sweep of answer columns and one of their words`);

    // The answer set is built from the table too, so an eleventh statement cannot leave a row that
    // can never be answered.
    assert.ok(/SUS_ITEMS\.map\(\(\) => null\)/.test(SCREEN), 'the answer set is a fixed length rather than the item count');
  });

  test('each answer is a PillButton carrying its row and point', () => {
    assert.ok(/<PillButton/.test(SCREEN), 'the answers are not the shared kit');
    assert.ok(/testID=\{`sus-point-\$\{item\.id\}-\$\{point\}`\}/.test(SCREEN), 'the answer pills have no per-row, per-point test id');
    // A raw Pressable would be an uninstrumented control on a screen whose presses are the record.
    assert.ok(!/<Pressable/.test(SCREEN), 'the screen draws a raw Pressable, whose press would not be logged');
  });

  test('the chosen point is `selected`, not a `primary` variant', () => {
    /*
     * `variant: 'primary'` is documented as *the* lit action on a screen, and `testKitScreen.test.ts`
     * asserts the Test Kit panel draws none for exactly that reason. A ten-row questionnaire that
     * expressed "chosen" as `primary` would draw ten primaries, so the word would stop meaning
     * anything — and it would have announced nothing at all, because the variant carries no state.
     */
    assert.ok(/selected=\{answers\[index\] === point\}/.test(SCREEN), 'the chosen point is not marked `selected`');
    assert.ok(!/variant=\{/.test(SCREEN), 'the screen varies a pill’s variant, which is a per-screen role rather than a per-answer state');
    assert.ok(!/variant="primary"/.test(SCREEN), 'the screen draws a primary action, in a grid of fifty pills');
  });

  test('the point words are the table’s, and the direction is stated once', () => {
    assert.ok(/SUS_ANCHORS\[point\]/.test(SCREEN), 'the legend does not draw its words from the table');
    assert.ok(/SUS_SCALE_HINT/.test(SCREEN), 'the screen never states the scale’s direction');
    // The hint is derived from the anchors, so a reworded endpoint moves the sentence with it.
    assert.ok(SUS_SCALE_HINT.includes('1') && SUS_SCALE_HINT.includes('5'), `SUS_SCALE_HINT is "${SUS_SCALE_HINT}"`);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. No half-submit                                                          */
/* -------------------------------------------------------------------------- */

describe('the questionnaire cannot half-submit, and cannot double-submit', () => {
  test('the Submit pill is gated on isComplete', () => {
    assert.ok(/isComplete/.test(SCREEN), 'isComplete is not imported or called');
    // Sliced from the pill to its `/>`, so the assertion is about *that* control rather than about
    // any `disabled` in the file.
    const start = SCREEN.indexOf('testID="sus-submit"');
    assert.notEqual(start, -1, 'the Submit pill is gone; the scan is looking at the wrong text');
    const open = SCREEN.lastIndexOf('<PillButton', start);
    assert.notEqual(open, -1, 'the Submit pill is not a PillButton');
    const tag = SCREEN.slice(open, start);
    assert.ok(tag.length > 80, `the Submit tag sliced to ${tag.length} chars; the slice is wrong`);
    assert.ok(/disabled=\{!complete\}/.test(tag), 'Submit is not disabled while the questionnaire is incomplete');
    assert.ok(/onPress=\{submit\}/.test(tag), 'Submit does not run the one write');
  });

  test('the gate is the instrument’s, and the number shown is the instrument’s', () => {
    assert.ok(/const complete = isComplete\(answers\)/.test(SCREEN), 'the gate is not isComplete over the answer set');
    assert.ok(/scoreSus\(answers\)/.test(SCREEN), 'the screen does not ask the instrument for the score');
    assert.ok(/formatSus\(submitted\.score\)/.test(SCREEN), 'the printed score is not formatSus’s');

    // The arithmetic belongs to `sus.ts`; a screen that re-derived it could disagree with the export.
    assert.ok(!/2\.5/.test(SCREEN), 'the screen writes the 2.5 factor itself');
    assert.ok(!/\*\s*SUS_SCORE_FACTOR/.test(SCREEN), 'the screen applies the scale factor itself');
    // And the raw maximum is the instrument's, not a literal 40.
    assert.ok(/SUS_RAW_MAX/.test(SCREEN), 'the raw readout uses a literal maximum');
  });

  test('the gate and the write agree, on the fixtures that can catch a drift', () => {
    // `isComplete` gates the button and `scoreSus` produces the number; the screen calls both on one
    // answer set, so the two must never disagree. This is the same claim `sus.test.ts` makes, asked
    // here from the screen's side because the screen is what pairs them.
    assert.ok(scoreSus(SUS_ITEMS.map(() => 3)) !== null, 'a complete set of 3s scored null');

    // A half-filled set is the screen's real state: nine answers and one `null`.
    const halfFilled = SUS_ITEMS.map((_, index) => (index === 0 ? null : 3));
    assert.equal(scoreSus(halfFilled), null, 'the instrument scored a half-filled set');
  });

  test('submitting writes once and then shows the score, so a second press cannot write twice', () => {
    const writes = SCREEN.match(/submitSus\(/g) ?? [];
    assert.equal(writes.length, 1, `${writes.length} submitSus calls; the response is written in exactly one place`);
    assert.ok(/submitSus\(answers\)/.test(SCREEN), 'the write does not pass the answer set');

    // The early return before the write, and the `submitted` state the confirmation reads: the
    // store has no idempotency for this path, so this flag is the only double-press guard there is.
    assert.ok(/if \(submitted !== null\) return;/.test(SCREEN), 'submit() has no early return, so two taps can write twice');
    assert.ok(/setSubmitted\(scored\)/.test(SCREEN), 'the score is never shown, or is not the one scored');

    // And nothing is claimed when the write is refused — the phase plan's honesty rule.
    const submitBody = SCREEN.slice(SCREEN.indexOf('const submit = useCallback('), SCREEN.indexOf('const finish = useCallback('));
    assert.ok(submitBody.length > 100, 'the submit callback sliced to nothing');
    const writeAt = submitBody.indexOf('submitSus(answers)');
    const showAt = submitBody.indexOf('setSubmitted(');
    assert.ok(writeAt !== -1 && showAt !== -1, 'the callback does not both write and show');
    assert.ok(writeAt < showAt, 'the score is shown before the response is recorded');
    assert.ok(/if \(!submitSus\(answers\)\) return;/.test(SCREEN), 'a refused write still falls through to showing a score');
  });

  test('the submitted score is the one the instrument computed for those answers', () => {
    // A worked example pinned at the screen's boundary: the value the card prints is `formatSus` of
    // the score for the answers given, not a number the screen knows how to build.
    const answers = SUS_ITEMS.map((_, index) => (index % 2 === 0 ? 5 : 1));
    const scored = scoreSus(answers);
    assert.ok(scored !== null);
    assert.equal(scored.raw, SUS_RAW_MAX, 'the best-case set is not the raw maximum');
    assert.equal(scored.score, 100);
    assert.equal(formatSus(scored.score), '100.0', 'the printed form of the best case is not the reported one');
  });
});

/* -------------------------------------------------------------------------- */
/* 3. One clock, one device boundary                                          */
/* -------------------------------------------------------------------------- */

describe('the screen reads no clock and reaches no device', () => {
  test('it does not read a clock of its own', () => {
    // `answeredAtMs` is `store.ts#submitSus`'s `stamp().wallMs`. A third clock read here would be a
    // timestamp no test can inject, and a second place the clocks could disagree.
    for (const forbidden of ['Date.now', 'performance.now', 'new Date']) {
      assert.ok(!SCREEN.includes(forbidden), `the screen reads a clock: ${forbidden}`);
    }
  });

  test('it imports nothing from the device layer', () => {
    for (const forbidden of ['expo-file-system', '@/persistence', '@/telemetry/logSession', 'async-storage']) {
      assert.ok(!SCREEN.includes(forbidden), `the screen reaches the device layer: ${forbidden}`);
    }
  });

  test('it is silent, like /seq', () => {
    // Decision 11: no audio, no haptics, no menuBgm registration on a survey screen.
    for (const forbidden of ['expo-haptics', '@/audio', 'expo-audio']) {
      assert.ok(!SCREEN.includes(forbidden), `the screen has audio or haptics: ${forbidden}`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The way out                                                             */
/* -------------------------------------------------------------------------- */

describe('it leaves by popping, and never pushes', () => {
  test('Done pops, with the deep-link fallback', () => {
    assert.ok(/router\.canGoBack\(\)/.test(SCREEN), 'the exit does not check for history before popping');
    assert.ok(/router\.back\(\)/.test(SCREEN), 'the exit does not pop');
    assert.ok(/router\.replace\('\/settings'\)/.test(SCREEN), 'the exit has no fallback for a deep link');
    assert.ok(!/router\.push\(/.test(SCREEN), 'the screen pushes a route');
  });

  test('the write happens before the exit can be reached', () => {
    // Submit and Done are different controls, so the order is structural rather than sequential: a
    // tester cannot press Done before submitting because it does not exist until submission swaps
    // the questionnaire for the card.
    assert.ok(/submitted === null\s*\?\s*SUS_ITEMS\.map/.test(SCREEN), 'the rows are not gated on the submitted state');
    assert.ok(/submitted === null \? \(/.test(SCREEN), 'the footer is not gated on the submitted state');

    const doneAt = SCREEN.indexOf('testID="sus-done"');
    const cardAt = SCREEN.indexOf('testID="sus-confirmation"');
    assert.notEqual(doneAt, -1, 'the confirmation has no Done pill');
    assert.notEqual(cardAt, -1, 'the confirmation card is gone');
    assert.ok(cardAt < doneAt, 'Done is outside the confirmation card');
  });
});
