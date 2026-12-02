/**
 * The SEQ modal — phase 8, milestone 5's gate, in part.
 *
 * `app/seq.tsx` cannot be imported by a Node test: it imports `react-native`, `expo-router` and
 * `@/ui/components`, whose `require()` of a `.png` throws at import time and would take the whole
 * suite down at **load**. So this is the established headless idiom — `settingsScreen.test.ts`,
 * `skinDetailScreen.test.ts`, `testKitScreen.test.ts` — read the source, strip the comments, assert
 * about the code that is actually there.
 *
 * # What a source scan can honestly prove here, and what it cannot
 *
 * It **cannot** prove the modal appears over the right screen or that an answer reaches the record:
 * that is milestone 8's device pass. The *behaviour* of `answerSeq` is `store.test.ts`'s and runs
 * against the real module. What is left is the class of mistake that ships and looks correct:
 *
 * 1. **Seven answers from `SEQ_POINTS`, never a literal.** The range is `seq.ts`'s one decision; a
 *    screen that wrote its own `[1,2,3,4,5,6,7]` would silently disagree the day it changed.
 * 2. **No dismiss that skips the answer.** Decision 7's whole claim, and the one thing about this
 *    screen a reader cannot verify by looking at it: the scrim is a `View`, there is no Cancel, and
 *    the only `Close` sits inside the refusal component — asserted by **slicing**, the way
 *    `tapInstrumentation.test.ts#callbackBodyOf` pins a callback.
 * 3. **It writes through the store, naming the task.** `answerSeq(taskId, point)`, so a response
 *    cannot land against a task the modal was not asked about.
 * 4. **It leaves by `back()`, never `push`.** A `push` here would stack a second modal over the
 *    screen the question interrupted.
 * 5. **It is registered as the third `transparentModal`, with `gestureEnabled: false`.** The
 *    registration is what makes the screen underneath stay mounted; the flag is what makes a swipe
 *    unable to discard a response.
 * 6. **It is not a `DesignStage`**, whose opaque root would hide the screen it interrupts.
 *
 * # The guard on the guard
 *
 * Every scan asserts a **minimum** match count and a stripped-source length before the real claim —
 * this directory's discipline, and the failure mode a source scan is most prone to: a regex broken
 * by a reformat would otherwise pass over an empty match.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { SEQ_ANCHORS, SEQ_MAX, SEQ_MIN, SEQ_POINTS, SEQ_PROMPT, isSeqPoint } from '../telemetry/seq';

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

function read(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
}

/**
 * A file's live code: block comments, then line comments, removed.
 *
 * Load-bearing: this screen's header *discusses* `Close`, "no Cancel" and `router.push` while
 * explaining why each is absent or present, so a raw scan would find the very strings it asserts the
 * absence of, inside the explanation of their absence.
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

/**
 * The text from `open` to the `\n}` that closes it — for checking what is and is not inside one
 * component. A slice rather than a regex, so a nested brace cannot end it early.
 */
function componentBodyOf(source: string, open: string): string {
  const start = source.indexOf(open);
  assert.notEqual(start, -1, `could not find ${JSON.stringify(open)}; the scan is looking at the wrong text`);
  const end = source.indexOf('\n}', start);
  assert.notEqual(end, -1, `${JSON.stringify(open)} has no terminator; the slice would be the whole file`);
  const body = source.slice(start, end);
  assert.ok(body.length > 100, `${JSON.stringify(open)} sliced to ${body.length} chars; the terminator is wrong`);
  return body;
}

const SCREEN = liveCodeOf(read('../../app/seq.tsx'));
const LAYOUT = liveCodeOf(read('../../app/_layout.tsx'));

/* -------------------------------------------------------------------------- */
/* 1. The instrument is `seq.ts`'s                                            */
/* -------------------------------------------------------------------------- */

describe('the module the screen draws from is the standard instrument', () => {
  test('the stripped screen is substantial, so the scans below mean something', () => {
    assert.ok(SCREEN.length > 4000, `app/seq.tsx stripped to ${SCREEN.length} chars — stripper broken?`);
  });

  test('exactly seven points, and the range is the module’s', () => {
    assert.equal(SEQ_POINTS.length, 7, `SEQ_POINTS holds ${SEQ_POINTS.length} points; the SEQ has seven`);
    assert.deepEqual([...SEQ_POINTS], [1, 2, 3, 4, 5, 6, 7]);
    assert.equal(SEQ_MIN, 1);
    assert.equal(SEQ_MAX, 7);

    // The predicate and the tuple agree, which is what keeps `answerSeq`'s guard honest.
    for (const point of SEQ_POINTS) assert.ok(isSeqPoint(point), `${point} is not recognised as a point`);
    assert.equal(isSeqPoint(0), false);
    assert.equal(isSeqPoint(8), false);
    assert.equal(isSeqPoint(3.5), false);
  });

  test('every point has a word, and higher means easier', () => {
    // The one thing a reader can get backwards. 1 is "Very hard" and 7 "Very easy", so a mean of 5.9
    // is a task felt easy — an inverted scale would silently reverse every response in the export.
    for (const point of SEQ_POINTS) {
      const word = SEQ_ANCHORS[point];
      assert.equal(typeof word, 'string');
      assert.ok(word.length > 0, `point ${point} has no word`);
    }
    assert.equal(SEQ_ANCHORS[SEQ_MIN], 'Very hard');
    assert.equal(SEQ_ANCHORS[SEQ_MAX], 'Very easy');
    const distinct = new Set(SEQ_POINTS.map(point => SEQ_ANCHORS[point]));
    assert.equal(distinct.size, 7, 'two points share a word, so the scale is not seven-step');
  });

  test('the question is the standard instrument’s', () => {
    assert.equal(SEQ_PROMPT, 'Overall, how easy was that task?');
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Seven controls, from the array                                          */
/* -------------------------------------------------------------------------- */

describe('the screen draws seven answers from SEQ_POINTS', () => {
  test('SEQ_POINTS drives the pills, and there is no literal range', () => {
    assert.ok(/import \{[^}]*SEQ_POINTS[^}]*\} from '@\/telemetry\/seq'/.test(SCREEN), 'SEQ_POINTS is not imported');
    const sweeps = SCREEN.match(/SEQ_POINTS\.map\(/g) ?? [];
    assert.equal(sweeps.length, 2, `${sweeps.length} SEQ_POINTS.map( calls; the pills and their words are one sweep each`);

    // The literal that must never appear: a hand-written range would compile and drift.
    assert.ok(!/\[\s*1\s*,\s*2\s*,\s*3\s*,\s*4\s*,\s*5\s*,\s*6\s*,\s*7\s*\]/.test(SCREEN), 'the screen writes its own point range');
  });

  test('each pill is labelled with its point and is the shared kit’s', () => {
    assert.ok(/label=\{`\$\{point\}`\}/.test(SCREEN), 'a pill’s label is not its point');
    const pills = SCREEN.match(/<PillButton/g) ?? [];
    assert.ok(pills.length >= 2, `only ${pills.length} PillButton(s); the answers are not the shared kit`);
    assert.ok(/testID=\{`seq-point-\$\{point\}`\}/.test(SCREEN), 'the pills have no per-point test id');
  });

  test('the words are drawn beneath the pills, from SEQ_ANCHORS', () => {
    // The readable half of the scale: a tester must be able to answer without knowing 7 is easiest,
    // and a PillButton's height-derived type will not hold "1 — Very hard".
    assert.ok(/SEQ_ANCHORS\[point\]/.test(SCREEN), 'the scale’s words are not drawn from the table');
    assert.ok(/SEQ_SCALE_HINT/.test(SCREEN), 'the screen never states the scale’s direction');
  });
});

/* -------------------------------------------------------------------------- */
/* 3. No path out that skips the answer                                       */
/* -------------------------------------------------------------------------- */

describe('the question cannot be dismissed without an answer', () => {
  test('the scrim is a View, not a pressable', () => {
    // A pressable scrim would be a tap that discards a response — the one thing decision 7 forbids.
    assert.ok(/<View style=\{styles\.scrim\} testID="seq-scrim">/.test(SCREEN), 'the scrim is not a plain View');
    const scrimStart = SCREEN.indexOf('styles.scrim');
    const scrimBody = SCREEN.slice(scrimStart, SCREEN.indexOf('},', scrimStart));
    assert.ok(scrimBody.length > 20, 'the scrim slice is empty; the scan is looking at the wrong text');
    assert.ok(!/onPress/.test(SCREEN.slice(0, SCREEN.indexOf('testID="seq-card"'))), 'something above the card takes a press');
  });

  test('the question card has no Cancel and no Close', () => {
    // Sliced rather than searched, and sliced to the **next component** rather than to the next
    // `\n}`: the card is the last JSX in `SeqRoute`, so the text between its opening tag and
    // `function SeqRefusal(` is the card plus the few closing lines of the route — and the refusal
    // component, which *does* have a Close and should, is outside the slice. With no question to put
    // there is nothing a Close could skip; the claim here is about the card that asks the question.
    const start = SCREEN.indexOf('testID="seq-card"');
    assert.notEqual(start, -1, 'the question card is gone; the scan is looking at the wrong text');
    const end = SCREEN.indexOf('function SeqRefusal(');
    assert.notEqual(end, -1, 'the refusal component is gone, so the slice has no end');
    assert.ok(end > start, 'the refusal is defined before the card; the slice is empty');

    const card = SCREEN.slice(start, end);
    assert.ok(card.length > 800, `the question card sliced to ${card.length} chars; the slice is wrong`);
    assert.ok(/seq-point-/.test(card), 'the slice does not contain the answer pills, so it is not the card');
    assert.ok(!/label="Cancel"/.test(card), 'the question card offers a Cancel');
    assert.ok(!/label="Close"/.test(card), 'the question card offers a Close');
    assert.ok(!/onPress=\{\(\) => router\.back\(\)\}/.test(card), 'the question card can be dismissed without answering');
  });

  test('the only Close in the file is inside the refusal component', () => {
    const refusal = componentBodyOf(SCREEN, 'function SeqRefusal(');
    assert.ok(refusal.length > 400, `SeqRefusal sliced to ${refusal.length} chars; the terminator is wrong`);
    assert.ok(/label="Close"/.test(refusal), 'the refusal cannot be dismissed, which would strand a deep link');

    // And the whole file's one `Close` really is the refusal's.
    const closes = SCREEN.match(/label="Close"/g) ?? [];
    assert.equal(closes.length, 1, `${closes.length} Close controls; the refusal’s is the only one`);
  });

  test('the refusal closes by back(), with the deep-link fallback', () => {
    // `shop-item.tsx`'s pattern: a route reached by deep link has no history to pop.
    const refusal = componentBodyOf(SCREEN, 'function SeqRefusal(');
    assert.ok(/router\.canGoBack\(\)/.test(refusal), 'the refusal does not check for history before popping');
    assert.ok(/router\.back\(\)/.test(refusal), 'the refusal does not pop');
    assert.ok(/router\.replace\('\/home'\)/.test(refusal), 'the refusal has no fallback for a deep link');
  });

  test('the layout disables the dismiss gesture for /seq', () => {
    // A swipe-dismissed SEQ leaves `awaiting-seq` with no response — a deleted data point.
    const start = LAYOUT.indexOf('name="seq"');
    assert.notEqual(start, -1, 'the layout does not register the seq screen');
    const block = LAYOUT.slice(start, LAYOUT.indexOf('/>', start));
    assert.ok(block.length > 40, `the seq registration sliced to ${block.length} chars; the scan is wrong`);
    assert.ok(/gestureEnabled: false/.test(block), '/seq can be swipe-dismissed, discarding the answer');
    assert.ok(/presentation: 'transparentModal'/.test(block), '/seq is not a transparentModal');
    assert.ok(/animation: 'fade'/.test(block), '/seq does not fade like the other two modals');
    assert.ok(/headerShown: false/.test(block), '/seq draws a header');
  });
});

/* --------------------------------------------------------------------------- */
/* 4. The write, and the way out                                              */
/* --------------------------------------------------------------------------- */

describe('the answer is written through the store and the modal pops', () => {
  test('answerSeq names the task and the point', () => {
    assert.ok(/import \{[^}]*answerSeq[^}]*\} from '@\/telemetry\/store'/.test(SCREEN), 'answerSeq is not imported');
    const calls = SCREEN.match(/answerSeq\(/g) ?? [];
    assert.equal(calls.length, 1, `${calls.length} answerSeq calls; the write happens in exactly one place`);
    assert.ok(/answerSeq\(taskId, point\)/.test(SCREEN), 'the write does not name the task and the point');
  });

  test('the task comes from the record, not a route param', () => {
    // Decision 7's force-quit property: the open task is findable from the record alone, so a
    // relaunch can ask again. A param would be a snapshot frozen at navigation time.
    assert.ok(/outcome === 'awaiting-seq'/.test(SCREEN), 'the modal does not look for the task awaiting a SEQ');
    assert.ok(/useSyncExternalStore\(subscribe, snapshot, snapshot\)/.test(SCREEN), 'the record is not read');
    assert.ok(!/useLocalSearchParams/.test(SCREEN), 'the modal reads a route param, so it cannot survive a relaunch');
  });

  test('it pops, and never pushes', () => {
    assert.ok(/router\.back\(\)/.test(SCREEN), 'the modal does not pop after answering');
    assert.ok(!/router\.push\(/.test(SCREEN), 'the modal pushes a route');
  });

  test('answering comes before leaving', () => {
    // The other order would pop the modal with the write still pending — and a session boundary in
    // between would drop it, leaving `awaiting-seq` for an answer the tester actually gave.
    const answerAt = SCREEN.indexOf('answerSeq(taskId, point)');
    const backAt = SCREEN.indexOf('router.back()', answerAt);
    assert.notEqual(answerAt, -1, 'the answer is never written');
    assert.notEqual(backAt, -1, 'the modal does not pop after answering');
    assert.ok(answerAt < backAt, 'the modal pops before it records the answer');
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The screen stays out of the design stage and out of audio                */
/* -------------------------------------------------------------------------- */

describe('the modal is transparent, silent, and not a DesignStage', () => {
  test('it computes its own stage metrics rather than using DesignStage', () => {
    // `DesignStage`'s root is an opaque letterbox, which would hide the screen the SEQ interrupts —
    // the reason `pause.tsx` and `shop-item.tsx` both say the same.
    assert.ok(!/DesignStage/.test(SCREEN), 'the SEQ draws a DesignStage, which would hide the screen underneath');
    assert.ok(/computeStageRect\(/.test(SCREEN), 'the modal does not compute its own metrics');
    assert.ok(/useWindowDimensions\(\)/.test(SCREEN) && /useSafeAreaInsets\(\)/.test(SCREEN), 'the metrics are not the stage’s own');
  });

  test('no audio owner, and no haptics', () => {
    // Decision 11: `/seq` is silent. `MenuBgmHost` is outside the stack and `MENU_BGM_ROUTES` gains
    // no route this phase, so a player here would fight the loop rather than duck it.
    assert.ok(!/createAudioPlayer/.test(SCREEN), 'the SEQ creates an audio player');
    assert.ok(!/setAudioModeAsync/.test(SCREEN), 'the SEQ sets an audio mode');
    assert.ok(!/Haptics\./.test(SCREEN), 'the SEQ fires a haptic');
    assert.ok(!/menuBgm/.test(SCREEN), 'the SEQ reaches into the menu music');
  });
});
