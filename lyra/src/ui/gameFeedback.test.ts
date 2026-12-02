/**
 * The haptic wiring, read off disk — phase 9, milestone 6.
 *
 * `app/game.tsx`, `app/customization.tsx` and `src/feedback/haptics.ts` are all files a Node test
 * cannot import: the routes pull in React Native, Skia, expo-router and the asset registry, and the
 * device half imports `expo-haptics`, whose native module has no `tsx --test` implementation. So
 * this is the headless idiom `customizationScreen.test.ts`, `telemetryScreens.test.ts`,
 * `breakStar.test.ts` and `budget.test.ts` all use: read the source, strip the comments, assert
 * about the code that is actually there.
 *
 * A file beyond the milestone's declared list? No — it *is* the declared one; the plan names
 * `src/ui/gameFeedback.test.ts` as milestone 6's whole gate.
 *
 * # What it pins, and why each rots silently otherwise
 *
 * 1. **The five cues fire from seams that already existed, and the toggle is read in one place.**
 *    `app/game.tsx` calls `fireHaptic` **once**, from the one gated helper, and calls that helper
 *    three times — the note cue in the judgement effect, `healthCritical` in a health-keyed effect,
 *    `fullCombo` in the handoff. A second `fireHaptic` call site anywhere would be a route that
 *    consults `shouldFireHaptic` itself, and two readers of one setting can disagree.
 * 2. **Every fire site is inside a `useEffect` body.** This is the milestone's "no hot path" rule
 *    and `tapInstrumentation.test.ts`'s, applied to haptics: nothing may fire from `onSample`,
 *    from `input()`, or from a worklet. A haptic in the touch path would buzz per finger sample.
 * 3. **The note cue is read from the map, never re-derived.** `app/game.tsx` names no note-cue
 *    literal: `tapHit`, `flickTick` and `breakImpact` can only arrive through `hapticCueForNote`, so
 *    the miss/bad silence and the "judgement before type" order stay `cues.ts`'s single decision.
 * 4. **`haptics.ts` is the map, complete.** One `case` per cue in `HAPTIC_CUES`, a `never` default
 *    so a sixth cue is a `typecheck` failure, the four native calls the probe measured, one `try`,
 *    one `.catch` and one `console.warn` — and **no** import of the profile store or a route, so the
 *    toggle cannot be read twice and a decision cannot hide in the device half.
 * 5. **`expo-haptics` is named by exactly two files in `src/` and `app/`.** This is the assertion
 *    that makes the milestone's own sentence a fact: a *total* walk of both directories, by import
 *    specifier, with one written-down exemption for the phase-1 probe. A list written here would be
 *    a scan that only covers the files somebody remembered.
 * 6. **`app/customization.tsx`'s equip tick goes through the same module** — the milestone's "one
 *    importer" claim, checked on the one screen that used to make the call itself.
 *
 * # The guard on the guard
 *
 * Every scan asserts a **minimum stripped length** (or a minimum file count for the walk) before the
 * real claim, because a regex broken by a reformat otherwise passes vacuously over an empty or
 * half-read source. `shopScreen.test.ts` established the convention in this directory and
 * `telemetryScreens.test.ts` states it as a rule.
 *
 * # What this file cannot prove, and who proves it
 *
 * A source scan proves a call is **written**. It cannot prove the phone **hummed** — and haptics is
 * the one place in this app where that distinction has already bitten: `docs/device-testing.md`
 * §5.2 records all four probe attempts as `pass` alongside **one confirmed sensation across six
 * calls**, and `HapticsProbe.tsx`'s own header says "resolution is not sensation". Low Power Mode
 * makes all five cues silent without rejecting. So milestone 10's playthrough — §13's haptics row —
 * re-verifies each cue by hand and records the phone's Low Power state beside it. This file is
 * deliberately not shaped to imply otherwise: it asserts what is written, and says so here.
 *
 * Explicitly **not** asserted: that every non-test module in `src/feedback/` has an import.
 * `cues.ts` is import-free on purpose — `cues.test.ts` pins that with the `sus.ts` proof — and a
 * scan demanding one would contradict milestone 1's assertion.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { HAPTIC_CUES } from '@/feedback/cues';

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

/** A repository-relative path's source text, resolved from this module's URL. */
function read(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
}

/**
 * A file's live code: block comments, then line comments, removed.
 *
 * Load-bearing everywhere in this file. Every header involved *discusses* the strings these scans
 * assert about — `game.tsx` explains why no route imports `expo-haptics`, `haptics.ts` names all
 * four calls in a table, and `customization.tsx` describes the `.catch` it no longer has. A raw-text
 * scan would find the very strings it is checking for in the prose explaining them.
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
 * Every module specifier a source imports: `import … from 'x'`, a side-effect `import 'x'`, and a
 * CommonJS `require('x')`.
 *
 * **Specifiers, not raw text** — `save.test.ts` and `telemetryScreens.test.ts` make the same
 * distinction for the same reason: a header names the package it keeps out, and a text scan would
 * forbid explaining the boundary it is checking.
 */
function importedSpecifiers(source: string): readonly string[] {
  const specifiers: string[] = [];
  for (const match of source.matchAll(/(?:from|require\()\s*'([^']+)'/g)) {
    specifiers.push(match[1]);
  }
  for (const match of source.matchAll(/^\s*import\s+'([^']+)'/gm)) {
    specifiers.push(match[1]);
  }
  return specifiers;
}

/**
 * The `useEffect` body a character index sits in, as offsets — or `null` when it sits outside one.
 *
 * A brace-free slice on purpose: this file's effects close at the two-space indent with `  },` (a
 * dependency array follows on the same or the next line), and the only `  },` sequences inside an
 * effect body are the `});` of a call indented four spaces, which this does not match. The
 * alternative — a regex over the whole file — cannot answer "inside", which is the question here.
 */
function effectContaining(source: string, index: number): { start: number; end: number } | null {
  const start = source.lastIndexOf('useEffect(() => {', index);
  if (start === -1) return null;
  const end = source.indexOf('\n  },', start);
  if (end === -1) return null;
  if (index > end) return null;
  return { start, end };
}

const ROUTE = liveCodeOf(read('../../app/game.tsx'));
const CUSTOMIZATION = liveCodeOf(read('../../app/customization.tsx'));
const DEVICE_HALF = liveCodeOf(read('../feedback/haptics.ts'));

/* -------------------------------------------------------------------------- */
/* 1. app/game.tsx fires the cues through one gated helper                    */
/* -------------------------------------------------------------------------- */

describe('app/game.tsx fires the cue map, from effects, through one gate', () => {
  test('the stripped sources are substantial, so the scans below mean something', () => {
    assert.ok(ROUTE.length > 20_000, `app/game.tsx stripped to ${ROUTE.length} chars — stripper or path broken?`);
    assert.ok(
      CUSTOMIZATION.length > 6000,
      `app/customization.tsx stripped to ${CUSTOMIZATION.length} chars — stripper or path broken?`,
    );
    assert.ok(
      DEVICE_HALF.length > 900,
      `src/feedback/haptics.ts stripped to ${DEVICE_HALF.length} chars — stripper or path broken?`,
    );
    // The device half is deliberately mostly header: five one-line cases, one `never` default and a
    // twelve-line function. A floor proportional to that is the honest guard, and a *code* count is
    // checked too, so a truncation that kept only the prose still fails below.
    for (const line of ['export function fireHaptic(', 'function callFor(', 'const unreachable: never']) {
      assert.ok(DEVICE_HALF.includes(line), `src/feedback/haptics.ts lost its code: ${line}`);
    }
  });

  test('the route names the vocabulary and the device half, and neither is re-implemented', () => {
    for (const name of ['fireHaptic', 'hapticCueForNote', 'shouldFireHaptic', 'healthCriticalCrossed']) {
      assert.ok(ROUTE.includes(name), `app/game.tsx never names ${name}`);
    }
    for (const source of [
      `import { hapticCueForNote, healthCriticalCrossed, shouldFireHaptic, type HapticCue } from '@/feedback/cues';`,
      `import { fireHaptic } from '@/feedback/haptics';`,
    ]) {
      assert.ok(ROUTE.includes(source), `app/game.tsx does not import exactly: ${source}`);
    }
  });

  test('exactly one device call and one toggle read, both inside the gated helper', () => {
    // The plan's gate says "a `shouldFireHaptic` per `fireHaptic` call site". One helper is the
    // stronger shape and this is the assertion for it: neither name may appear a second time, and
    // both must sit inside `fireCue`'s body — so no call site can bypass the gate, and no call site
    // can read the setting for itself.
    const helperStart = ROUTE.indexOf('const fireCue = useCallback(');
    assert.notEqual(helperStart, -1, 'there is no `fireCue` helper, so the toggle has no single reader');
    const helperEnd = ROUTE.indexOf('useEffect(() => {', helperStart);
    assert.notEqual(helperEnd, -1, 'the helper has no following effect; the slice would be the whole file');

    for (const [name, pattern] of [
      ['fireHaptic', /fireHaptic\(/g],
      ['shouldFireHaptic', /shouldFireHaptic\(/g],
    ] as const) {
      const calls = ROUTE.match(pattern) ?? [];
      assert.equal(calls.length, 1, `app/game.tsx calls ${name} ${calls.length} times; it must be once, in the helper`);
      const at = ROUTE.indexOf(`${name}(`);
      assert.ok(
        at > helperStart && at < helperEnd,
        `${name} is called outside the gated helper — the toggle would not be consulted`,
      );
    }
  });

  test('the helper calls the map decision and not a local re-derivation', () => {
    // The setting is read from the profile store's aliased snapshot, at fire time, and the decision
    // is `cues.ts`'s. A local `=== true` here would be a second spelling of `shouldFireHaptic`.
    assert.ok(
      /shouldFireHaptic\(profileSnapshot\(\)\.settings\)/.test(ROUTE),
      'the gate does not go through shouldFireHaptic on the live settings',
    );
    assert.ok(!/settings\.haptics\s*===/.test(ROUTE), 'app/game.tsx re-implements the toggle test');
  });

  test('three fire sites, each inside a useEffect body', () => {
    const calls = ROUTE.match(/fireCue\(/g) ?? [];
    assert.equal(calls.length, 3, `app/game.tsx calls the gated helper ${calls.length} times, not 3`);

    let from = 0;
    for (let n = 0; n < calls.length; n += 1) {
      const at = ROUTE.indexOf('fireCue(', from);
      assert.notEqual(at, -1);

      const effect = effectContaining(ROUTE, at);
      assert.notEqual(effect, null, `fire site ${n + 1} is not inside a useEffect body`);

      // And it is not in the touch path: `onSample` is the one callback that runs per finger sample,
      // and a haptic there would buzz continuously. `tapInstrumentation.test.ts` slices the same
      // callback for the same class of reason.
      const sampleAt = ROUTE.indexOf('const onSample = useCallback(');
      assert.notEqual(sampleAt, -1);
      const sampleEnd = ROUTE.indexOf('\n  );', sampleAt);
      assert.notEqual(sampleEnd, -1);
      assert.ok(
        at < sampleAt || at > sampleEnd,
        'a haptic fires from onSample, the per-sample touch path',
      );

      from = at + 'fireCue('.length;
    }
  });

  test('the note cue is one call from the map; no route literal re-derives it', () => {
    // `hapticCueForNote` is the *only* source of the three note cues in this route. A literal
    // `'tapHit'`, `'flickTick'` or `'breakImpact'` here would be a second copy of the map — and the
    // obvious mistake is a second `breakImpact` in the break branch, which would buzz twice.
    const lookups = ROUTE.match(/hapticCueForNote\(/g) ?? [];
    assert.equal(lookups.length, 1, `the note cue is looked up ${lookups.length} times; one call covers tap, flick and break`);
    assert.ok(
      /fireCue\(hapticCueForNote\(judgedNote\.type, lastJudgement\)\)/.test(ROUTE),
      'the note cue is not fired from the map result',
    );

    for (const cue of ['tapHit', 'flickTick', 'breakImpact']) {
      assert.ok(!ROUTE.includes(`'${cue}'`), `app/game.tsx types the note cue '${cue}' out rather than reading the map`);
    }

    // The other two cues are not per-note, so they are named — exactly once each, which is also
    // what says the break does not get a second fire: `breakImpact` has no literal at all above.
    for (const cue of ['fullCombo', 'healthCritical']) {
      const named = ROUTE.match(new RegExp(`fireCue\\('${cue}'\\)`, 'g')) ?? [];
      assert.equal(named.length, 1, `app/game.tsx fires '${cue}' ${named.length} times; it is once per run`);
    }
  });

  test('the health crossing is decided by cues.ts, once', () => {
    const crossings = ROUTE.match(/healthCriticalCrossed\(/g) ?? [];
    assert.equal(crossings.length, 1, `the crossing is asked ${crossings.length} times; one place decides it`);
    assert.ok(
      /if \(healthCriticalCrossed\(previous, state\.health\)\) fireCue\('healthCritical'\)/.test(ROUTE),
      'the crossing is not what fires the warning',
    );
    // The effect is keyed on the primitive, not on the judgement index: health moves without a
    // note (a settled hold, a heal), and folding this into the judgement effect would miss those.
    assert.ok(/\}, \[state\.health, fireCue\]\)/.test(ROUTE), 'the warning is not keyed on state.health');
  });

  test('fullCombo fires for an all-perfect run too, after the reward is recorded', () => {
    // `stampFor` returns `allPerfect` when every note is Perfect — a strictly better result than
    // `fullCombo`. A success cue that fell silent on the better stamp is a bug a player notices, so
    // both are accepted, and `clear`/`failed` are not.
    assert.ok(/stamp === 'fullCombo' \|\| ended\.result\.stamp === 'allPerfect'/.test(ROUTE), 'allPerfect does not earn the success cue');
    assert.ok(!/stamp === 'clear'/.test(ROUTE), 'the plain clear stamp fires a success cue');

    const rewardAt = ROUTE.indexOf('recordReward(reward)');
    const cueAt = ROUTE.indexOf("fireCue('fullCombo')");
    assert.notEqual(rewardAt, -1, 'the handoff no longer records the reward');
    assert.notEqual(cueAt, -1, 'the handoff never fires a success cue');
    assert.ok(rewardAt < cueAt, 'the success cue fires before the award it celebrates');
  });

  test('the route touches no device module and no native call directly', () => {
    // The milestone's headline claim, scoped to this file (the directory-wide version is §3 below).
    assert.ok(!/from 'expo-haptics'/.test(ROUTE), 'app/game.tsx imports expo-haptics directly');
    assert.ok(!/require\('expo-haptics'\)/.test(ROUTE), 'app/game.tsx requires expo-haptics directly');
    assert.ok(!/Haptics\./.test(ROUTE), 'app/game.tsx calls the haptics namespace directly');
    const specifiers = importedSpecifiers(ROUTE);
    assert.deepEqual(
      specifiers.filter(specifier => specifier.includes('expo-haptics')),
      [],
      'app/game.tsx reaches expo-haptics through an import specifier',
    );
  });

  test('the header no longer claims haptics are absent', () => {
    // The stale sentence this milestone had to retire: "the half that remains is haptics". A header
    // that still said it would be the document lying in the direction `budget.test.ts` warns about.
    const source = read('../../app/game.tsx');
    assert.ok(!/the half that remains is haptics/.test(source), 'app/game.tsx still says haptics are absent');
    assert.ok(/Haptics\*\* \(phase 9, milestone 6\)/.test(source), 'the Settings section does not list Haptics as reaching a run');
  });
});

/* -------------------------------------------------------------------------- */
/* 2. src/feedback/haptics.ts is the map, complete, and holds no decision     */
/* -------------------------------------------------------------------------- */

describe('src/feedback/haptics.ts is the whole map and nothing else', () => {
  test('one case per cue, so a sixth cue cannot be added without one', () => {
    // Read against the live tuple rather than a copy of it: a milestone that widened `HAPTIC_CUES`
    // fails here at the same moment `typecheck` fails on the `never` default below.
    for (const cue of HAPTIC_CUES) {
      assert.ok(DEVICE_HALF.includes(`case '${cue}':`), `haptics.ts has no case for '${cue}'`);
    }
    const cases = DEVICE_HALF.match(/case '/g) ?? [];
    assert.equal(cases.length, HAPTIC_CUES.length, `haptics.ts has ${cases.length} cases for ${HAPTIC_CUES.length} cues`);
    assert.ok(/const unreachable: never = cue;/.test(DEVICE_HALF), 'the switch has no `never` default, so a sixth cue would typecheck');
  });

  test('the four calls are the ones the probe measured on a phone', () => {
    // `HapticsProbe.tsx`'s six measured calls, minus the heavy impact `cues.ts` records the game
    // never names. The enums are asserted by member, not by shape: `Light` for a tap and `Medium`
    // for a break is the description's own wording and the whole of the tuning.
    for (const call of [
      'Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)',
      'Haptics.selectionAsync()',
      'Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)',
      'Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)',
      'Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)',
    ]) {
      assert.ok(DEVICE_HALF.includes(call), `haptics.ts never makes the call ${call}`);
    }
    assert.ok(!/ImpactFeedbackStyle\.Heavy/.test(DEVICE_HALF), 'haptics.ts makes a heavy impact, which the game names nowhere');
    assert.ok(!/NotificationFeedbackType\.Error/.test(DEVICE_HALF), 'haptics.ts makes an error notification, which no cue earns');
  });

  test('failures are swallowed twice and warned once', () => {
    // A device with haptics off rejects; a native module can also throw synchronously, and from
    // inside a React effect that would take the run down. `HapticsProbe.tsx` records both outcomes
    // reaching the same catch, so both are handled here.
    //
    // The bug-fix pass added an optional `onFailure` observer for the diagnostics overlay, so the
    // rejection handler is now a block rather than a bare `warn` reference. The claim is unchanged
    // and is asserted as the two things that actually matter: both paths reach `warn`, and each
    // reaches it **once** — a failure that warned twice would double-log every dead buzz.
    assert.ok(/try \{/.test(DEVICE_HALF), 'haptics.ts has no try, so a synchronous throw would escape into the effect');
    assert.ok(/\.catch\(/.test(DEVICE_HALF), 'haptics.ts does not catch the rejected promise');
    const warns = DEVICE_HALF.match(/warn\(error\)/g) ?? [];
    assert.equal(warns.length, 2, `haptics.ts warns ${warns.length} times; the rejection path and the throw path, once each`);
    assert.ok(/console\.warn\('\[lyra\] haptic did not fire'/.test(DEVICE_HALF), 'the failure has no distinct warn line');
    assert.ok(/catch \(error: unknown\)/.test(DEVICE_HALF), 'the synchronous path is not caught');
    // The observer is called beside the warn, on both paths, so the overlay cannot miss a failure.
    const observed = DEVICE_HALF.match(/onFailure\?\.\(error\)/g) ?? [];
    assert.equal(observed.length, 2, `the failure observer is called ${observed.length} time(s); both paths must report`);
  });

  test('it imports the device and the vocabulary, and nothing else', () => {
    // The exact two specifiers, asserted as a set: a store import would be a second reader of the
    // player's toggle; a route import would be a decision. This is the one-file-deep boundary
    // `save.test.ts` and the telemetry split encode, applied to feedback.
    const specifiers = importedSpecifiers(DEVICE_HALF);
    assert.deepEqual(
      [...specifiers].sort(),
      ['./cues', 'expo-haptics'],
      `haptics.ts imports ${specifiers.join(', ')} — it must import only the cue names and the device`,
    );
    assert.ok(/import type \{ HapticCue \} from '\.\/cues'/.test(DEVICE_HALF), 'the cue type is not the only thing taken from cues.ts');
    assert.ok(!/state\/store|profileSnapshot|snapshot\(/.test(DEVICE_HALF), 'haptics.ts reads the settings, so the toggle has two readers');
  });
});

/* -------------------------------------------------------------------------- */
/* 3. expo-haptics is named by exactly two files                              */
/* -------------------------------------------------------------------------- */

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Every `.ts`/`.tsx` under `src/` and `app/`, as repository-relative paths, tests excluded. */
function sourceFiles(): readonly string[] {
  const files: string[] = [];
  const walk = (relative: string): void => {
    for (const entry of readdirSync(`${REPO_ROOT}${relative}`, { withFileTypes: true })) {
      const path = `${relative}${entry.name}${entry.isDirectory() ? '/' : ''}`;
      if (entry.isDirectory()) {
        walk(path);
      } else if ((entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) && !/\.test\.tsx?$/.test(entry.name)) {
        files.push(path);
      }
    }
  };
  walk('src/');
  walk('app/');
  return files.sort();
}

describe('no route and no module imports expo-haptics except the device half', () => {
  test('the walk sees the whole tree, so an empty or partial scan cannot pass', () => {
    const files = sourceFiles();
    assert.ok(files.length >= 90, `the walk found ${files.length} files; it is looking at the wrong place`);
    for (const expected of ['src/feedback/haptics.ts', 'src/feedback/cues.ts', 'app/game.tsx', 'app/customization.tsx']) {
      assert.ok(files.includes(expected), `the walk missed ${expected}`);
    }
    assert.ok(!files.some(file => file.endsWith('.test.ts')), 'the walk included a test file');
    assert.ok(statSync(`${REPO_ROOT}src/feedback/haptics.ts`).isFile());
  });

  test('exactly two files name the package, and one of them is the probe', () => {
    /*
     * The milestone's sentence, made **total**: a walk of both directories rather than a check of
     * the routes somebody listed. The import specifier is what is matched, not the word — every
     * header in this area explains the boundary by naming the package, and a text scan would forbid
     * explaining it (`save.test.ts`'s distinction).
     *
     * The one exemption is `src/spike/HapticsProbe.tsx`, phase 1's device harness: it is the file
     * that *made* the verdict this milestone tunes on top of, it is reachable only from
     * `app/spike/haptics.tsx`, and it is not a route a player plays. It is written down here rather
     * than scoped away by a top-level-only walk, because a scoped walk would silently stop covering
     * `app/spike/` the day somebody added a second harness there.
     */
    const ALLOWED = ['src/feedback/haptics.ts', 'src/spike/HapticsProbe.tsx'] as const;

    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      const specifiers = importedSpecifiers(liveCodeOf(read(`../../${file}`)));
      if (specifiers.some(specifier => specifier === 'expo-haptics')) offenders.push(file);
    }

    assert.deepEqual(offenders.sort(), [...ALLOWED].sort(), `expo-haptics is imported by ${offenders.join(', ') || 'nobody'}`);

    // And no route is among them — the claim the milestone states in words, asserted separately so
    // a failure names the right half of it.
    const routes = offenders.filter(file => file.startsWith('app/'));
    assert.deepEqual(routes, [], `a route imports expo-haptics directly: ${routes.join(', ')}`);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. app/customization.tsx goes through the same module                      */
/* -------------------------------------------------------------------------- */

describe('the Customization screen ticks through the one module', () => {
  test('its equip haptic is fireHaptic, gated, and it imports no device module', () => {
    assert.ok(/fireHaptic\('flickTick'\)/.test(CUSTOMIZATION), 'the equip tick does not go through the feedback module');
    assert.ok(/snapshot\(\)\.settings\.haptics/.test(CUSTOMIZATION), 'the tick is not gated on settings.haptics');
    assert.ok(
      /import \{ fireHaptic \} from '@\/feedback\/haptics'/.test(CUSTOMIZATION),
      'the screen does not import fireHaptic from the feedback module',
    );

    // Identical by construction rather than by a comment: `flickTick` maps to `selectionAsync()`,
    // so the conversion lost no sensation. The old call and its `.catch` are gone, not duplicated.
    assert.ok(!/Haptics\./.test(CUSTOMIZATION), 'app/customization.tsx still calls the namespace directly');
    assert.ok(!/from 'expo-haptics'/.test(CUSTOMIZATION), 'app/customization.tsx still imports expo-haptics');
    assert.ok(!/\.catch\(/.test(CUSTOMIZATION), 'the screen still handles the promise itself; that moved into haptics.ts');
  });
});
