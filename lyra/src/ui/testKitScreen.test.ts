/**
 * The Test Kit panel and its dispatch — phase 8, milestone 5's gate, in part.
 *
 * `app/settings.tsx` and `src/ui/TestKitPanel.tsx` are device files: the panel imports
 * `react-native`, `expo-router` and `@/ui/components`, whose `require()` of a `.png` throws at import
 * time and would take the whole suite down. So the proof is the established headless idiom —
 * `settingsScreen.test.ts`, `tapInstrumentation.test.ts`, `telemetryScreens.test.ts` — read the
 * sources, strip the comments, assert about the code that is actually there.
 *
 * # What this file covers, and what the milestone's other tests already prove
 *
 * The *rules* are `store.test.ts`'s: that a dispatch with no run is inert, that a completing tap
 * yields one `taskDone`, one timing and one SEQ request, that a second delivery completes nothing,
 * that `answerSeq` flips the entry without a second one, and that a session boundary clears the run.
 * Those are assertions about behaviour, and they run against the real module.
 *
 * What is left is the class of claim a source scan can make and nothing else can:
 *
 * 1. **The screen draws the panel, once.** A panel wired twice would be two store reads and two sets
 *    of start pills.
 * 2. **The four titles come from `KIT_TASKS`, never retyped.** The anti-drift claim
 *    `tapInstrumentation.test.ts` makes for `KIT_CONTROLS`: a second copy of "Set the note speed to
 *    12.0" is a second place to change the number.
 * 3. ***Start task* reaches `startKitTask`, and the store calls the pure `startTask` once.** A second
 *    `startTask(` call site would be a second thing that could install a run.
 * 4. **Every writer goes through `commit`,** so the dispatch cannot be bypassed. An append that
 *    skipped it would be an event no task could complete on.
 * 5. **No local timer.** The elapsed readout is the record's; a `setInterval` beside it would be a
 *    second, disagreeing measurement and the one thing on this panel that repaints at 60 Hz.
 * 6. **The rects are local declarations, not `menuLayout` keys** — decision 1 and decision 8.
 * 7. **The SUS entry pushes `/sus`** — knowingly unreachable until milestone 6, wired on the
 *    `home.tsx` precedent.
 *
 * # The guard on the guard
 *
 * Every scan asserts a **minimum** match count and a stripped-source length before the real claim.
 * A regex broken by a reformat would otherwise pass vacuously over an empty match, which is the
 * failure mode a source scan is most prone to.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { SETTINGS_LAYOUT } from './menuLayout';
import { KIT_TASKS } from '../telemetry/testKit';
import { TAP_CONTROLS } from '../telemetry/store';

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

function read(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
}

/**
 * A file's live code: block comments, then line comments, removed.
 *
 * Load-bearing here: the panel's header *discusses* `setInterval`, `setTimeout`, `Date.now()` and
 * "no local timer" while explaining why none is there, and `settings.tsx`'s quotes the invented-rect
 * rationale. A raw scan would find the very strings it asserts the absence of.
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

const SETTINGS = liveCodeOf(read('../../app/settings.tsx'));
const PANEL = liveCodeOf(read('./TestKitPanel.tsx'));
const STORE = liveCodeOf(read('../telemetry/store.ts'));

/* -------------------------------------------------------------------------- */
/* 1. The screen draws the panel                                              */
/* -------------------------------------------------------------------------- */

describe('the Settings screen draws the Test Kit panel, exactly once', () => {
  test('the stripped sources are substantial, so the scans below mean something', () => {
    assert.ok(SETTINGS.length > 6000, `app/settings.tsx stripped to ${SETTINGS.length} chars — stripper broken?`);
    assert.ok(PANEL.length > 6000, `TestKitPanel.tsx stripped to ${PANEL.length} chars — stripper broken?`);
  });

  test('the panel is imported and mounted once', () => {
    const imports = SETTINGS.match(/import \{[^}]*TestKitPanel[^}]*\} from '@\/ui\/TestKitPanel'/g) ?? [];
    assert.equal(imports.length, 1, `TestKitPanel is imported ${imports.length} time(s)`);

    const mounts = SETTINGS.match(/<TestKitPanel /g) ?? [];
    assert.equal(mounts.length, 1, `TestKitPanel is mounted ${mounts.length} time(s); it must be once`);
    assert.ok(/<TestKitPanel metrics=\{metrics\} \/>/.test(SETTINGS), 'the panel is not handed the stage metrics it converts with');
  });

  test('the ScrollView reaches the band, from the panel’s own height', () => {
    // One number: the band is the panel's, so a change there moves the scroll length with it rather
    // than leaving a rect below the fold. The pre-existing travel (the App card's top) stays.
    assert.ok(/const contentHeight =/.test(SETTINGS), 'the content height is no longer a named value');
    assert.ok(/metrics\.stageHeight \+ boxes\.appTop/.test(SETTINGS), 'the App card’s existing travel was dropped');
    assert.ok(
      /menuRect\(TEST_KIT_PANEL, canvas, scale\)\.height/.test(SETTINGS),
      'the content height does not grow by the Test Kit band',
    );
    assert.ok(/TEST_KIT_PANEL/.test(SETTINGS), 'the panel’s band is not named in the screen that extends the scroll');
  });

  test('rendering the panel does not add a second store read to app/settings.tsx', () => {
    // The reason the panel is a component at all: `settingsScreen.test.ts` asserts exactly one
    // `useSyncExternalStore` in this file, and that assertion is the single-writer rule.
    const reads = SETTINGS.match(/useSyncExternalStore\(/g) ?? [];
    assert.equal(reads.length, 1, `app/settings.tsx has ${reads.length} store reads; the panel must own its own`);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The words and the numbers come from the table                           */
/* -------------------------------------------------------------------------- */

describe('the panel draws KIT_TASKS rather than retyping it', () => {
  test('the four tasks are the table’s, and the panel names it', () => {
    assert.equal(KIT_TASKS.length, 4, `KIT_TASKS holds ${KIT_TASKS.length} tasks; the panel draws four`);
    assert.ok(/import \{[^}]*KIT_TASKS[^}]*\} from '@\/telemetry\/testKit'/.test(PANEL), 'KIT_TASKS is not imported');
    // A floor rather than an exact count: the panel sweeps the table twice, once for the rows'
    // geometry and once for the rows themselves, and both are legitimate. What must hold is that the
    // rows come from a sweep of the table rather than from four hand-written blocks.
    const sweeps = PANEL.match(/KIT_TASKS\.map\(/g) ?? [];
    assert.ok(sweeps.length >= 1, 'the panel never maps KIT_TASKS, so its four rows are hand-written');
    // And the row identity is the table's, so a renamed id moves the test ids with it.
    assert.ok(/key=\{task\.id\}/.test(PANEL), 'the rows are keyed by something other than the task id');
  });

  test('not one task title is a literal in the panel', () => {
    // The anti-retyping claim. A screen that wrote "Set the note speed to 12.0" itself would still
    // compile and would silently hold the old number the day `KIT_NOTES_SPEED_TARGET` moved.
    const retyped = KIT_TASKS.map(task => task.title).filter(title => PANEL.includes(title));
    assert.deepEqual(retyped, [], `the panel retypes task titles: ${retyped.join(' | ')}`);
  });

  test('not one instruction is a literal either', () => {
    const retyped = KIT_TASKS.map(task => task.instruction).filter(text => PANEL.includes(text));
    assert.deepEqual(retyped, [], `the panel retypes task instructions: ${retyped.join(' | ')}`);
  });

  test('the running row shows the task’s own instruction', () => {
    assert.ok(/task\.instruction/.test(PANEL), 'the running row does not read the instruction from the table');
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Start task, and the store’s one call site                               */
/* -------------------------------------------------------------------------- */

describe('Start task reaches the store, and the store calls the pure machine once', () => {
  test('the pill calls startKitTask', () => {
    const calls = PANEL.match(/startKitTask\(/g) ?? [];
    assert.ok(calls.length >= 1, 'the panel never calls startKitTask');
    assert.ok(/startKitTask\(taskId\)/.test(PANEL), 'startKitTask is not called with the row’s own task id');
  });

  test('the pill is labelled with the plan’s words', () => {
    assert.ok(/label="Start task"/.test(PANEL), 'the control is not labelled "Start task"');
  });

  test('store.ts calls the pure startTask exactly once', () => {
    // One call site is one thing that can install a run. A second would be reachable from a screen
    // and would bypass the `'already-running'` check the module is built around.
    const calls = STORE.match(/startTask\(/g) ?? [];
    assert.equal(calls.length, 1, `store.ts calls startTask ${calls.length} time(s); it must be once`);
  });

  test('a refusal is copy rather than a throw', () => {
    // `startKitTask` answers; the panel renders the answer. `throw` would take the Settings screen
    // down for a programmer's mistake, which is the failure `logSession.ts`'s warning-and-continue
    // discipline exists to avoid.
    assert.ok(/started: false/.test(STORE), 'store.ts does not model a refusal as a value');
    assert.ok(!/throw new /.test(STORE), 'store.ts throws');
    assert.ok(/outcome\.started/.test(PANEL), 'the panel does not branch on whether the start happened');
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Every writer goes through the dispatch                                  */
/* -------------------------------------------------------------------------- */

describe('the kit dispatch cannot be bypassed by a writer', () => {
  test('store.ts names observe and commit, and both exist', () => {
    assert.ok(/observe\(/.test(STORE), 'store.ts never hands an event to observe');
    const commits = STORE.match(/\bcommit\(/g) ?? [];
    // One declaration and at least two calls (appendNow and recordSurvey/recordRun).
    assert.ok(commits.length >= 3, `store.ts names commit ${commits.length} time(s); the write path is not the one path`);
  });

  test('every public writer routes through commit rather than mutate', () => {
    // `mutate` is the raw half; a public writer calling it directly would append an event no task
    // could complete on. The panel's timings would then be a log nothing ever finished.
    for (const writer of ['appendNow', 'recordSurvey', 'recordRun']) {
      const body = new RegExp(`function ${writer}\\([\\s\\S]{0,400}?\\bcommit\\(`).test(STORE);
      assert.ok(body, `${writer} does not go through commit`);
    }
  });

  test('the dispatch writes with mutate, never with commit', () => {
    // The other half: a dispatch that called `commit` would re-enter itself, and the re-entry would
    // complete the *next* task on the previous task's `taskDone`.
    const start = STORE.indexOf('function dispatchKit(');
    assert.notEqual(start, -1, 'dispatchKit is gone');
    const end = STORE.indexOf('\n}', start);
    assert.notEqual(end, -1, 'dispatchKit has no body terminator; the slice would be the whole file');
    const body = STORE.slice(start, end);
    assert.ok(body.length > 400, `dispatchKit stripped to ${body.length} chars — the slice is wrong`);
    assert.ok(/mutate\(/.test(body), 'the dispatch does not write the timing');
    assert.ok(!/\bcommit\(/.test(body), 'the dispatch writes through commit, so it can re-enter itself');
  });

  test('the run is cleared when a task completes, so the next one can start', () => {
    // Without this the panel is dead after one task: `startTask` refuses `'already-running'` while a
    // run is held.
    assert.ok(/activeRun = null;/.test(STORE), 'a completed task leaves its run in the slot');
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Nothing on this panel ticks                                             */
/* -------------------------------------------------------------------------- */

describe('the elapsed readout is the record’s, not a local timer', () => {
  test('the panel contains no timer and no clock read', () => {
    for (const forbidden of ['setInterval', 'setTimeout', 'requestAnimationFrame', 'Date.now', 'performance.now']) {
      assert.ok(!PANEL.includes(forbidden), `TestKitPanel.tsx uses ${forbidden}`);
    }
  });

  test('the numbers come from record.tasks, and the record is read', () => {
    assert.ok(/snapshot\(\)/.test(PANEL) || /useSyncExternalStore\(subscribe, snapshot/.test(PANEL), 'the panel does not read the record');
    assert.ok(/elapsedMs/.test(PANEL), 'the panel never reads elapsedMs');
    assert.ok(/record\?\.tasks|\brecord\?\.tasks\.find/.test(PANEL), 'the timings are not read from the record’s tasks');
    // The monotonic flag is rendered rather than swallowed: a `0.0s` for a backwards clock step
    // would be a confident wrong number.
    assert.ok(/clockWentBackwards/.test(PANEL), 'a backwards clock step would print as a confident duration');
  });

  test('the kit and the record are both read through the documented triple', () => {
    const reads = PANEL.match(/useSyncExternalStore\(subscribe, (snapshot|kitSnapshot), (snapshot|kitSnapshot)\)/g) ?? [];
    assert.equal(reads.length, 2, `${reads.length} store reads; the panel needs the record and the kit`);
  });
});

/* -------------------------------------------------------------------------- */
/* 6. The rects, and the band                                                 */
/* -------------------------------------------------------------------------- */

describe('the panel’s rects are local declarations, not layout-table keys', () => {
  test('the band is a declared constant', () => {
    const declaration = PANEL.match(/const TEST_KIT_\w+ = \{/g) ?? [];
    assert.ok(declaration.length >= 4, `only ${declaration.length} local rect declarations; the band is not a table`);
    assert.ok(/export const TEST_KIT_PANEL = \{/.test(PANEL), 'the band is not exported for the screen to measure');
  });

  test('no key of SETTINGS_LAYOUT names a kit rect', () => {
    // Decision 8: the layout audit's 117 rects are the wireframe's, and a Test Kit key there would
    // make 117 a lie about nine files. `menuLayout.test.ts`'s count stays put.
    const offenders = Object.keys(SETTINGS_LAYOUT).filter(key => /kit|testKit/i.test(key));
    assert.deepEqual(offenders, [], `menuLayout.ts gained a kit rect: ${offenders.join(', ')}`);
  });

  test('every rect goes through menuRect rather than a hand conversion', () => {
    const calls = PANEL.match(/menuRect\(/g) ?? [];
    assert.ok(calls.length >= 4, `only ${calls.length} menuRect calls; a rect is being converted by hand`);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. The SUS entry                                                           */
/* -------------------------------------------------------------------------- */

describe('the SUS entry is wired on the home.tsx precedent', () => {
  test('it pushes /sus', () => {
    assert.ok(/router\.push\('\/sus'\)/.test(PANEL), 'the SUS entry does not push /sus');
    assert.ok(/label="SUS questionnaire"/.test(PANEL), 'the SUS entry has no label naming the instrument');
    assert.ok(/from 'expo-router'/.test(PANEL), 'router is not imported');
  });

  test('it is a ghost pill, not a primary action', () => {
    // The panel already has start pills; a primary SUS entry would out-shout the task the tester is
    // meant to be doing. The panel therefore has no `variant="primary"` anywhere.
    assert.ok(/variant="ghost"/.test(PANEL), 'the panel draws nothing as a ghost pill');
    assert.ok(!/variant="primary"/.test(PANEL), 'the panel draws a primary action, which out-shouts the tasks');
  });
});

/* -------------------------------------------------------------------------- */
/* 8. Cancel — the abandoned-run signal                                       */
/* -------------------------------------------------------------------------- */

describe('a running task can be given up on', () => {
  test('the running row offers Cancel, and it reaches cancelKitTask', () => {
    // Milestone 4's `abandonRun` had no producer at all without this, and `'cancelled'` is the one
    // `REFUSAL_KINDS` member this phase adds — the UI-error signal. A tester who started the wrong
    // task could otherwise never start another without relaunching.
    assert.ok(/label="Cancel"/.test(PANEL), 'the running row has no Cancel');
    const calls = PANEL.match(/cancelKitTask\(/g) ?? [];
    assert.equal(calls.length, 1, `cancelKitTask is called ${calls.length} time(s); it must be once`);
  });

  test('Cancel and Start are mutually exclusive per row', () => {
    // Both drawn would offer a tester two contradictory actions on one task. The panel branches on
    // `running` for the cancel and on `!running && startable` for the start.
    assert.ok(/!running && startable/.test(PANEL), 'a start pill is drawn beside a cancel pill');
  });
});

/* -------------------------------------------------------------------------- */
/* 9. The controls are the kit’s, so they emit                                */
/* -------------------------------------------------------------------------- */

describe('the panel’s controls are the shared kit, so their taps are logged', () => {
  test('start, cancel and SUS are PillButtons', () => {
    // `PillButton` is the one component that already calls `noteControl`, so a start is a `tap` in
    // the log without a second instrumented seam here — the reason phase 8 instruments the kit.
    const pills = PANEL.match(/<PillButton/g) ?? [];
    assert.ok(pills.length >= 3, `only ${pills.length} PillButton(s); the controls are not the shared kit`);
    assert.ok(TAP_CONTROLS.pill === 'pill', 'the pill control name moved, so the log would not match');
    // And no raw Pressable, which would be an uninstrumented control on a measured screen.
    assert.ok(!/<Pressable/.test(PANEL), 'the panel uses a raw Pressable, whose press would not be logged');
  });
});
