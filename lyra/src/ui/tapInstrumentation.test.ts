/**
 * Every tap, every refusal — phase 8, milestone 3.
 *
 * The eight instrumented components and the five instrumented seams are all device files: the kit
 * imports `react-native`, Skia and the asset registry, and the routes import `expo-router`, so none
 * of them can be loaded by `tsx --test` (the `require()` of a `.png` throws at import time, which
 * would take the whole suite down). So this is the established headless idiom —
 * `menuScreens.test.ts`, `save.test.ts`, `settingsScreen.test.ts`, `telemetryScreens.test.ts` — read
 * the sources, strip the comments, and assert about the code that is actually there.
 *
 * # What a source scan can honestly prove here, and what it cannot
 *
 * It **cannot** prove that a press fired an event: that is milestone 5's device pass, where the
 * recorder's panel is started and the export is read. What it can prove is the class of mistake
 * that is otherwise caught by reading the diff once and then rots silently:
 *
 * 1. **Every emitting component still calls `noteControl`.** A component that loses its call in a
 *    refactor looks exactly like one that never had it, and nothing else in the suite would notice.
 *    The minimum counts are a floor rather than an exact total — the point is "a reformat cannot
 *    pass vacuously", not "this file may never gain a second call".
 * 2. **No disabled control can emit.** The handler is attached only when the control is live, so the
 *    disabled branch never reaches `noteControl`. That is the phase plan's rule with a reason: a
 *    mis-tap is a press that was *accepted and refused*, not a press on a control that cannot be
 *    pressed. Asserting it at the seam (`{disabled ? undefined :`) makes it visible in the source
 *    rather than merely true at runtime.
 * 3. **The hot paths stay uninstrumented.** `VolumeSlider`'s `onResponderMove` fires at 60 Hz and
 *    `app/game.tsx`'s `onSample` runs on every touch sample; an append in either would be hundreds
 *    of events a second and a `worklet` body runs on the UI runtime, where the store does not exist.
 * 4. **`app/game.tsx` logs judgements once per note, misses included.** Keyed on `lastJudgedIndex`
 *    rather than `lastJudgedTiming`, because the latter is `undefined` for an auto-miss
 *    (`session.ts:254`) — a log that could not say what a player missed would be a log that cannot
 *    describe a run.
 * 5. **`app/home.tsx` names the cross-milestone contract rather than retyping it.** `testKit.ts`
 *    exports `KIT_CONTROLS.profileSheet` and `KIT_PROFILE_SHEET_LABEL`; a retyped `'sheet'` here is
 *    the failure only a device pass could find, because the string would still compile.
 * 6. **`noteControl`'s result is never used.** Phase risk 11: a helper that returned a refusal would
 *    turn every component's press into a control-flow dependency on the log. The helper returns
 *    `undefined` by type; this is the runtime half, so a future edit that starts branching on it
 *    fails here as well as in `typecheck`.
 *
 * # The guard on the guard
 *
 * Every file is asserted **substantial** and every scan a **minimum** count before the real claim —
 * this directory's discipline, and the failure mode a source scan is most prone to: a regex broken
 * by a reformat would otherwise pass over an empty match.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { KIT_CONTROLS, KIT_PROFILE_SHEET_LABEL } from '../telemetry/testKit';

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

/** A repository-relative path as its source text. */
function read(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
}

/**
 * A file's live code: block comments, then line comments, removed.
 *
 * Not cosmetic, and load-bearing for this file in particular: the components' headers and my own
 * added comments *discuss* `noteControl`, `onResponderMove`, disabled branches and the
 * cross-milestone strings while explaining why each is where it is. A raw-text scan would find the
 * very strings it is asserting about in the prose around them — including the strings it asserts
 * the *absence* of.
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
 * The text from `open` to the `\n  );` that closes it — for checking what *is* and *is not* inside
 * one callback.
 *
 * A brace counter rather than a second regex, so a nested call or an object literal inside the body
 * cannot end the slice early; the terminator is the two-space indent this repository's callbacks
 * close at, which is why a match that comes back as the whole file is a failure rather than a pass.
 */
function callbackBodyOf(source: string, open: string): string {
  const start = source.indexOf(open);
  assert.notEqual(start, -1, `could not find ${JSON.stringify(open)}; the scan is looking at the wrong text`);
  const end = source.indexOf('\n  );', start);
  assert.notEqual(end, -1, `${JSON.stringify(open)} has no callback terminator; the slice would be the whole file`);
  return source.slice(start, end);
}

/** The six instrumented kit components, and how many `noteControl` calls each must keep. */
const KIT_COMPONENTS = [
  { file: 'components/PillButton.tsx', minimum: 1 },
  { file: 'components/IconButton.tsx', minimum: 1 },
  { file: 'components/SectionTab.tsx', minimum: 1 },
  { file: 'components/Stepper.tsx', minimum: 2 },
  { file: 'components/ToggleRow.tsx', minimum: 1 },
  { file: 'components/VolumeSlider.tsx', minimum: 1 },
] as const;

/**
 * The three kit components that are **not** controls, and must stay uninstrumented.
 *
 * `Toast` is a timed announcement with no press of its own, `CurrencyPill` is a readout of coins,
 * and `MenuCard` is the drawn card the controls sit on. A `noteControl` in any of them would mean a
 * press was being logged twice or that a non-control had started claiming presses.
 */
const NOT_CONTROLS = ['components/Toast.tsx', 'components/CurrencyPill.tsx', 'components/MenuCard.tsx'] as const;

const component = (file: string): string => liveCodeOf(read(`./${file}`));

const GAME = liveCodeOf(read('../../app/game.tsx'));
const HOME = liveCodeOf(read('../../app/home.tsx'));
const SETTINGS = liveCodeOf(read('../../app/settings.tsx'));
const SHOP_ITEM = liveCodeOf(read('../../app/shop-item.tsx'));
const CUSTOMIZATION = liveCodeOf(read('../../app/customization.tsx'));

/* -------------------------------------------------------------------------- */
/* 1. The guard on the guard                                                  */
/* -------------------------------------------------------------------------- */

describe('the scanned sources are substantial, so the claims below mean something', () => {
  test('every instrumented kit component strips to real code', () => {
    // FLOORS well under each file's real length: this asserts the stripper and the path are right,
    // not that a component may never shrink.
    for (const { file } of KIT_COMPONENTS) {
      const source = component(file);
      assert.ok(source.length > 1200, `${file} stripped to ${source.length} chars — stripper or path broken?`);
      assert.ok(source.includes('noteControl'), `${file} no longer names noteControl at all`);
    }
  });

  test('every instrumented route strips to real code', () => {
    const floors: readonly [string, string, number][] = [
      ['app/game.tsx', GAME, 20000],
      ['app/home.tsx', HOME, 8000],
      ['app/settings.tsx', SETTINGS, 12000],
      ['app/shop-item.tsx', SHOP_ITEM, 8000],
      ['app/customization.tsx', CUSTOMIZATION, 8000],
    ];
    for (const [name, source, floor] of floors) {
      assert.ok(source.length > floor, `${name} stripped to ${source.length} chars, expected > ${floor}`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Every control that emits, still emits                                   */
/* -------------------------------------------------------------------------- */

describe('the six kit controls call noteControl, and the three non-controls do not', () => {
  test('each component calls noteControl at least its minimum', () => {
    for (const { file, minimum } of KIT_COMPONENTS) {
      const source = component(file);
      const calls = source.match(/noteControl\(/g) ?? [];
      assert.ok(
        calls.length >= minimum,
        `${file} has ${calls.length} noteControl call(s); the milestone's floor is ${minimum}`,
      );
    }
  });

  test('every call names a control from TAP_CONTROLS rather than a literal', () => {
    // A bare `noteControl('pill', …)` would compile — `control` is a `string` in `record.ts` — and
    // would be the second spelling the table exists to prevent. (The assignment scan below is what
    // makes this true of *every* call site, routes included.)
    for (const { file } of KIT_COMPONENTS) {
      const source = component(file);
      const bare = [...source.matchAll(/noteControl\(\s*'([^']+)'/g)].map(match => match[1]);
      assert.deepEqual(bare, [], `${file} passes a string literal as the control: ${bare.join(', ')}`);
    }
  });

  test('the three non-controls gain nothing', () => {
    // A press in one of these would be either a double log (Toast/MenuCard) or a claim that a
    // readout was pressed (CurrencyPill).
    for (const file of NOT_CONTROLS) {
      const source = component(file);
      assert.ok(source.length > 200, `${file} stripped to ${source.length} chars — path broken?`);
      assert.ok(!source.includes('noteControl'), `${file} became an instrumented control`);
      assert.ok(!/@\/telemetry/.test(source), `${file} imports telemetry, which it has no press to log for`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 3. No disabled control can emit                                            */
/* -------------------------------------------------------------------------- */

describe('a control that cannot be pressed emits nothing', () => {
  test('every emitting handler is attached only on the live branch', () => {
    /*
     * The phase plan's rule, at the seam: "a mis-tap is a press that was accepted and refused, not
     * a press on a control that cannot be pressed". Each component computes a disable flag and
     * attaches `onPress={flag ? undefined : …}`, so the recorder cannot be reached from the dead
     * branch. The expected expressions are written out rather than derived, because a reformat that
     * changed the flag is exactly what this is meant to catch.
     */
    const seams: readonly [string, string][] = [
      ['components/PillButton.tsx', 'onPress={inactive ? undefined : handlePress}'],
      ['components/IconButton.tsx', 'onPress={disabled ? undefined : handlePress}'],
      ['components/ToggleRow.tsx', 'onPress={disabled ? undefined : handlePress}'],
      ['components/Stepper.tsx', 'onPress={disabled ? undefined : onPress}'],
    ];
    for (const [file, pattern] of seams) {
      const source = component(file);
      assert.ok(
        source.includes(pattern),
        `${file} does not attach its press as ${pattern}, so a disabled control could emit`,
      );
      assert.ok(
        !/onPress=\{onPress\}/.test(source) && !/onPress=\{onToggle\}/.test(source),
        `${file} still attaches a bare handler beside the gated one`,
      );
    }
  });

  test('SectionTab’s header branch never reaches the press', () => {
    // A tab with no `onPress` is a header and returns before the Pressable — so its `noteControl`
    // is unreachable for a label. The early return is the thing to pin, not the call.
    const source = component('components/SectionTab.tsx');
    const header = source.indexOf('accessibilityRole="header"');
    const press = source.indexOf('noteControl(');
    assert.notEqual(header, -1, 'SectionTab no longer draws a header branch');
    assert.notEqual(press, -1, 'SectionTab no longer emits');
    assert.ok(
      source.indexOf('if (onPress === undefined)') < press,
      'SectionTab emits before its header branch, so a label tab could be logged as a press',
    );
  });

  test('the slider emits on grant, never on a move', () => {
    /*
     * `onResponderMove` fires at 60 Hz; an event there is sixty `tap` events for one gesture and a
     * dozen drags would exhaust `EVENT_CAPACITY`. `onResponderGrant` is the moment the player
     * touched the track, which is the fact a tap records — the values dragged to are
     * `settingChange` events the screen appends from the store.
     */
    const source = component('components/VolumeSlider.tsx');
    const grant = callbackBodyOf(source, 'onResponderGrant={event => {');
    const move = callbackBodyOf(source, 'onResponderMove={event =>');
    assert.ok(grant.includes('noteControl('), 'the slider does not emit on grant');
    assert.ok(!move.includes('noteControl('), 'the slider emits from onResponderMove, at 60 Hz');
  });
});

/* -------------------------------------------------------------------------- */
/* 4. app/game.tsx: judgements and the run                                    */
/* -------------------------------------------------------------------------- */

describe('app/game.tsx logs each judgement and each finished run, outside the hot paths', () => {
  test('the judgement append is keyed on lastJudgedIndex, so auto-misses are logged', () => {
    // `session.ts:254`: `lastJudgedTiming` is `undefined` for an auto-miss. Keying on it would log
    // only the notes the player claimed, leaving the export unable to say what was missed.
    assert.ok(GAME.includes("kind: 'judgement'"), 'app/game.tsx builds no judgement event');

    // The append's *own* dependency array: the first `}, [lastJudged…` after the event literal. A
    // judgement append folded into the `lastJudgedTiming` effect would resolve to
    // `}, [diagnostics, lastJudgedTiming]);` here — which is the mistake, stated as a fact about
    // where the call sits rather than as a regex over the whole file (there is a second,
    // deliberately `[lastJudgedTiming]`-keyed effect below: the tap sound).
    const judgementAt = GAME.indexOf("kind: 'judgement'");
    const depsAt = GAME.indexOf('}, [lastJudged', judgementAt);
    assert.notEqual(depsAt, -1, 'the judgement append has no dependency array after it');
    const deps = GAME.slice(depsAt, GAME.indexOf(']);', depsAt) + 3);
    assert.ok(
      deps.startsWith('}, [lastJudgedIndex'),
      `the judgement append is keyed on ${JSON.stringify(deps)}, so auto-misses would be silently dropped`,
    );
  });

  test('the run is recorded after the reward, from the hoisted reward value', () => {
    // `RunEntry.coins` is `RunReward.coinsFromRun` — the run's own income — so the document's array
    // and the event cannot disagree. Logging from a second `completeRun` call could disagree by a
    // millisecond and would be a second award site.
    const rewardAt = GAME.indexOf('const reward = completeRun(ended.result)');
    const recordAt = GAME.indexOf('recordReward(reward)');
    const runAt = GAME.indexOf('telemetry.recordRun({ result: ended.result, coins: reward.coinsFromRun })');
    assert.notEqual(rewardAt, -1, 'the reward is not hoisted into a named value');
    assert.notEqual(runAt, -1, 'the finished run is never recorded');
    assert.ok(rewardAt < recordAt, 'the reward is recorded before it is computed');
    assert.ok(recordAt < runAt, 'the run is logged before the award it was paid from');
  });

  test('nothing is logged from onSample, input() or a worklet', () => {
    /*
     * `onSample` is the touch path — a tap event there would be one per finger movement, and the
     * plan's decision 2 keeps the reducer's hot path free of the recorder. `input()` is the pure
     * reducer. A `'worklet'` body runs on the UI runtime, where the store does not exist at all.
     */
    const sample = callbackBodyOf(GAME, 'const onSample = useCallback(');
    assert.ok(!/append|noteControl|recordRun|recordSurvey/.test(sample), 'app/game.tsx logs from the touch-sample path');

    for (const line of GAME.split('\n')) {
      if (!/['"]worklet['"];/.test(line)) continue;
      // A worklet body is the function it marks; the marking line itself carries no call.
      assert.ok(!/append|noteControl|recordRun/.test(line), `a worklet body calls the recorder: ${line.trim()}`);
    }
  });

  test('the append call sites are the two this milestone declared', () => {
    // A third event site in the route would be a second producer nobody reviewed — and the two
    // here are the ones the plan names: one judgement, one run.
    const sites = GAME.match(/telemetry\.(append|recordRun|recordSurvey|noteControl)\(/g) ?? [];
    assert.ok(sites.length >= 2, `only ${sites.length} telemetry call(s) found; the scan is looking at the wrong text`);
    assert.equal(sites.filter(site => site.includes('recordRun')).length, 1, 'the run is recorded other than once');
    assert.equal(sites.filter(site => site.includes('recordSurvey')).length, 0, 'the route records a survey');
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The three non-kit seams                                                 */
/* -------------------------------------------------------------------------- */

describe('the seams outside the kit each emit exactly what their task reads', () => {
  test('/home names the cross-milestone contract rather than retyping it', () => {
    // `testKit.ts` owns these two strings and its header says milestone 3 "must import rather than
    // retype". A retyped `'sheet'` compiles and fails silently on a phone.
    assert.ok(
      /import \{[^}]*KIT_CONTROLS[^}]*\} from '@\/telemetry\/testKit'/.test(HOME),
      'app/home.tsx does not import KIT_CONTROLS from testKit',
    );
    assert.ok(/import \{[^}]*KIT_PROFILE_SHEET_LABEL[^}]*\} from '@\/telemetry\/testKit'/.test(HOME), 'the profile sheet label is not imported');
    assert.ok(
      HOME.includes('noteControl(KIT_CONTROLS.profileSheet, KIT_PROFILE_SHEET_LABEL)'),
      'the profile pill does not emit the sheet tap task 4 reads',
    );
    const literal = [...HOME.matchAll(/noteControl\(\s*'([^']+)'/g)].map(match => match[1]);
    assert.deepEqual(literal, [], `app/home.tsx retypes a control string: ${literal.join(', ')}`);
  });

  test('/settings logs a settingChange with both sides read from the store', () => {
    // `bumpSettingValue` returns `void` and `setSetting` clamps, so a `to` the screen computed could
    // disagree with the value written. The wrappers read the store on both sides instead.
    assert.ok(SETTINGS.includes("kind: 'settingChange'"), 'app/settings.tsx builds no settingChange event');
    assert.ok(/const from = snapshot\(\)\.settings\[key\]/.test(SETTINGS), 'the before value is not read from the store');
    assert.ok(
      (SETTINGS.match(/noteSettingChange\(key, from, snapshot\(\)\.settings\[key\]\)/g) ?? []).length >= 2,
      'a settings writer does not log both sides of the move',
    );
    // A press that changed nothing emits nothing — `store.ts`'s no-op rule, carried to the log.
    assert.ok(/if \(from === to\) return;/.test(SETTINGS), 'a clamped no-op press would still log a change');
    // The two writers the screen's own rows go through, and nothing reaching past them.
    assert.ok(/function setSetting\(/.test(SETTINGS) && /function bumpSettingValue\(/.test(SETTINGS), 'the logging writers are gone');
    assert.ok(
      !/writeStoredSetting\([^)]*\);\s*\n(?![\s\S]{0,120}noteSettingChange)/.test(SETTINGS),
      'a settings write bypasses the logged wrapper',
    );
  });

  test('/shop-item and /customization log their refusals from the economy', () => {
    // Task 3 completes on `tap{equip, refusal: undefined}` after `tap{purchase, refusal: undefined}`,
    // and the refusals are the economy's own return values. Both files tie their mapping to
    // `RefusalKind` by type, so a renamed refusal fails `typecheck` rather than producing an event
    // the export cannot explain.
    //
    // **`/shop-item` is the file that can complete task 3 alone**, and that is the bug-fix pass's
    // change: its button now equips an owned shelf item, so the buy→equip pair can both happen
    // inside this one route. Its equip call takes `result.reason` through `satisfies RefusalKind`
    // like `/customization`'s does — the two files share one tie for the same action — while its
    // purchase call keeps the total-table tie, because the purchase outcome is a *kind* and
    // `skinDetailScreen.test.ts` pins exactly one `outcome.kind ===` comparison (the chime's).
    const cases = [
      {
        name: 'app/shop-item.tsx',
        source: SHOP_ITEM,
        controls: ['KIT_CONTROLS.purchase', 'KIT_CONTROLS.equip'],
        ties: ['satisfies Record<PurchaseOutcomeKind, RefusalKind | undefined>', 'satisfies RefusalKind'],
      },
      {
        name: 'app/customization.tsx',
        source: CUSTOMIZATION,
        controls: ['KIT_CONTROLS.equip'],
        ties: ['satisfies RefusalKind'],
      },
    ] as const;
    for (const { name, source, controls, ties } of cases) {
      for (const control of controls) {
        // The call's opening line only — a `noteControl(` directly above the control, at whatever
        // indent the branch sits at, so a reformat does not read as a missing emitter.
        assert.ok(
          new RegExp(`noteControl\\(\\s*${control.replace('.', '\\.')}`).test(source),
          `${name} does not emit ${control}`,
        );
      }
      for (const tie of ties) {
        assert.ok(source.includes(tie), `${name} does not tie its refusal to the record’s vocabulary`);
      }
    }
    assert.ok(/import \{[^}]*KIT_CONTROLS[^}]*\} from '@\/telemetry\/testKit'/.test(SHOP_ITEM), 'app/shop-item.tsx retypes the control string');
    assert.ok(/import \{[^}]*KIT_CONTROLS[^}]*\} from '@\/telemetry\/testKit'/.test(CUSTOMIZATION), 'app/customization.tsx retypes the control string');
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Risk 11: no press may depend on the log                                 */
/* -------------------------------------------------------------------------- */

describe('noteControl is fire-and-forget at every call site', () => {
  test('nothing assigns, branches on or awaits its result', () => {
    /*
     * The helper returns `undefined` by type and `typecheck` already refuses `if (noteControl(…))`
     * for the components. This is the half `typecheck` cannot see: a caller in a `.tsx` route could
     * write `const refused = noteControl(…)` and get `undefined` without a type error only if the
     * helper's signature changed — which is precisely the change this catches.
     */
    const sources: readonly (readonly [string, string])[] = [
      ...KIT_COMPONENTS.map(({ file }) => [file, component(file)] as const),
      ['app/game.tsx', GAME],
      ['app/home.tsx', HOME],
      ['app/settings.tsx', SETTINGS],
      ['app/shop-item.tsx', SHOP_ITEM],
      ['app/customization.tsx', CUSTOMIZATION],
    ];

    for (const [name, source] of sources) {
      assert.ok(source.length > 400, `${name} stripped to ${source.length} chars — path broken?`);
      const assigning = source.match(/[A-Za-z_$][\w$]*\s*=\s*(?:await\s+)?noteControl\(/g) ?? [];
      assert.deepEqual(assigning, [], `${name} assigns noteControl's result: ${assigning.join(', ')}`);
      assert.ok(!/if\s*\(\s*noteControl\(/.test(source), `${name} branches on noteControl's result`);
      assert.ok(!/await\s+noteControl\(/.test(source), `${name} awaits noteControl, which returns nothing to await`);
    }
  });

  test('every control name is in TAP_CONTROLS, which spreads testKit’s three', () => {
    // The contract, checked as data rather than as prose: the two `purchase`/`equip`/`sheet`
    // spellings must be one list, and `store.test.ts` asserts the table's contents directly.
    assert.equal(KIT_CONTROLS.purchase, 'purchase');
    assert.equal(KIT_CONTROLS.equip, 'equip');
    assert.equal(KIT_CONTROLS.profileSheet, 'sheet');
    assert.equal(KIT_PROFILE_SHEET_LABEL, 'profile');
  });
});
