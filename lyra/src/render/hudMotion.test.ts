/**
 * The HUD's three motions — phase 9, milestone 4.
 *
 * `hudMotion.ts` is pure and `Hud.tsx` cannot be imported by a Node test (React Native throws at
 * import time), so this file is the milestone's whole machine-checkable surface. What it can
 * honestly prove is the class of thing that is invisible in a diff and obvious on a phone:
 *
 * 1. **The three decisions are tables, not intentions.** A combo *reset* does not punch, a repeated
 *    judgement does not pop, healing does not shake — and the positive case of each still fires. The
 *    `0 → 1` punch and the `undefined → 0` pop are called out individually because they are the two
 *    cases a stale ref or an over-strict guard would silently swallow.
 * 2. **The constants are facts.** Each asserted against its literal *and* against being a positive
 *    finite number, with the ordering facts worth pinning stated as arithmetic: the pop is smaller
 *    than the punch, and all three durations fit inside one beat at 168 BPM.
 * 3. **`Hud.tsx` takes its cues from this module rather than re-deriving them.** Nothing can import
 *    the component, so the wiring is checked as text — each decider called, each constant used, the
 *    three motions actually driven by Reanimated, and the HUD still deciding nothing about the run.
 *
 * The scans below strip comments first with the `bursts.test.ts` stripper: both files' headers
 * *discuss* the very strings asserted absent, so a raw scan would find them in prose.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import {
  COMBO_PUNCH_MS,
  COMBO_PUNCH_SCALE,
  HEALTH_SHAKE_MS,
  HEALTH_SHAKE_PX,
  JUDGEMENT_POP_MS,
  JUDGEMENT_POP_SCALE,
  popCueFor,
  punchCueFor,
  shakeCueFor,
} from '@/render/hudMotion';

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

const MODULE_SOURCE = readFileSync(fileURLToPath(new URL('./hudMotion.ts', import.meta.url)), 'utf8');
const HUD_SOURCE = readFileSync(fileURLToPath(new URL('./Hud.tsx', import.meta.url)), 'utf8');

/** A module's live code: block comments, then line comments, removed. */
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

/** The same specifier grammar `cues.test.ts` uses, so the scans agree. */
function importSpecifiersOf(source: string): readonly string[] {
  const specifiers: string[] = [];
  for (const match of source.matchAll(/(?:from|require\()\s*'([^']+)'/g)) specifiers.push(match[1]);
  for (const match of source.matchAll(/^\s*import\s+'([^']+)'/gm)) specifiers.push(match[1]);
  return specifiers;
}

const MODULE_CODE = liveCodeOf(MODULE_SOURCE);
const HUD_CODE = liveCodeOf(HUD_SOURCE);

/** One beat at 168 BPM — the tempo `bursts.ts` reasons from, ms. */
const BEAT_MS = 60_000 / 168;

/* -------------------------------------------------------------------------- */
/* 1. The module stays import-free                                            */
/* -------------------------------------------------------------------------- */

describe('hudMotion.ts loads under `tsx --test` and so can be tested at all', () => {
  test('the stripped module still holds six constants and three decisions', () => {
    // A **structural** guard rather than a character count, and that is a deliberate difference from
    // `bursts.test.ts` and `breakStar.test.ts`. Those modules are mostly arithmetic, so a stripped
    // length is a fair proxy for "the stripper did not eat the file"; this one is mostly prose by
    // design — every constant carries its reason — so its live code is under 1 kB and a length
    // threshold would only measure how much has been written down. What must be true is that the
    // scan below has something to scan: six exported constants and three exported decisions, which
    // is exactly the milestone's vocabulary.
    assert.ok(MODULE_CODE.length > 500, `hudMotion.ts stripped to ${MODULE_CODE.length} chars — stripper broken?`);
    const constants = MODULE_CODE.match(/export const /g) ?? [];
    const decisions = MODULE_CODE.match(/export function /g) ?? [];
    assert.equal(constants.length, 6, `${constants.length} exported constants, expected 6`);
    assert.equal(decisions.length, 3, `${decisions.length} exported functions, expected 3`);
  });

  test('there is not one import statement, and not one import specifier', () => {
    // This is the module's entire reason to exist. `theme.ts#motion` is where a token with a caller
    // would otherwise go, and it is unreachable from a Node test because of one `Platform` import —
    // so the first time a constant here is "moved for tidiness" into a file that imports
    // `react-native`, this test is what fails instead of the coverage quietly disappearing.
    assert.deepEqual(importSpecifiersOf(MODULE_CODE), [], 'hudMotion.ts gained an import');
    assert.ok(!/\bfrom\s+'/.test(MODULE_CODE), 'hudMotion.ts has a `from` specifier the scan above missed');
  });

  test('it names none of the runtime the HUD itself needs', () => {
    for (const banned of ['react-native', 'react-native-reanimated', 'react-native-worklets', 'expo-', '@shopify']) {
      assert.ok(!MODULE_CODE.includes(banned), `hudMotion.ts mentions ${banned} outside a comment`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The constants, asserted so a change has to be deliberate                */
/* -------------------------------------------------------------------------- */

describe('the constants are facts with reasons, not defaults', () => {
  test('the six amplitudes and durations are the numbers the plan names', () => {
    // The literal assertion is the one that makes halving a duration a change to a test whose name
    // says what it measures rather than a one-character diff.
    assert.equal(COMBO_PUNCH_SCALE, 1.18);
    assert.equal(COMBO_PUNCH_MS, 140);
    assert.equal(JUDGEMENT_POP_SCALE, 1.12);
    assert.equal(JUDGEMENT_POP_MS, 160);
    assert.equal(HEALTH_SHAKE_PX, 3);
    assert.equal(HEALTH_SHAKE_MS, 220);
  });

  test('every one is a positive finite number', () => {
    // `rests.ts`' line, applied here: a zero-duration animation is a silently missing one, and a
    // `NaN` amplitude is a `NaN` transform, which React Native draws as nothing at all.
    const constants: Readonly<Record<string, number>> = {
      COMBO_PUNCH_SCALE,
      COMBO_PUNCH_MS,
      JUDGEMENT_POP_SCALE,
      JUDGEMENT_POP_MS,
      HEALTH_SHAKE_PX,
      HEALTH_SHAKE_MS,
    };
    for (const [name, value] of Object.entries(constants)) {
      assert.ok(Number.isFinite(value), `${name} is ${value}`);
      assert.ok(value > 0, `${name} is ${value}, which animates nothing`);
    }
  });

  test('both scales grow the drawing and neither is a jump cut', () => {
    // Above 1 is the definition of a punch — a scale at or below 1 shrinks, which reads as a flinch.
    for (const [name, scale] of [
      ['COMBO_PUNCH_SCALE', COMBO_PUNCH_SCALE],
      ['JUDGEMENT_POP_SCALE', JUDGEMENT_POP_SCALE],
    ] as const) {
      assert.ok(scale > 1, `${name} is ${scale}, so the motion shrinks`);
      assert.ok(scale < 1.5, `${name} is ${scale}, which is a redraw rather than a pop`);
    }
  });

  test('the combo punch is louder than the judgement pop, because its type is smaller', () => {
    // The ordering is the reason both constants exist rather than one shared scale: the combo digit
    // is drawn in a 28 design px box and the judgement word in a 60 px one, so equal *motions* are
    // unequal *numbers*. Reversing these would make the smaller text the quieter cue.
    assert.ok(
      JUDGEMENT_POP_SCALE < COMBO_PUNCH_SCALE,
      `the pop is ${JUDGEMENT_POP_SCALE} and the punch ${COMBO_PUNCH_SCALE} — the smaller type is now the quieter cue`,
    );
  });

  test('all three motions finish inside one beat at 168 BPM', () => {
    // 168 BPM → 60_000 / 168 = 357.14 ms per beat. A motion still running when the next note is
    // judged reads as lag rather than as feedback, so one beat is the budget for all three.
    assert.ok(COMBO_PUNCH_MS < BEAT_MS, `${COMBO_PUNCH_MS} ms is a whole beat or more at 168 BPM`);
    assert.ok(JUDGEMENT_POP_MS < BEAT_MS, `${JUDGEMENT_POP_MS} ms is a whole beat or more at 168 BPM`);
    assert.ok(HEALTH_SHAKE_MS < BEAT_MS, `${HEALTH_SHAKE_MS} ms is a whole beat or more at 168 BPM`);
  });

  test('the punch and the pop are over before the burst they ride beside has faded', () => {
    // `BURST_LIFETIME_MS` is 420 and is milestone 2's, so it is stated here as the number that
    // module pins rather than imported: the two motions are feedback for the same judgement, and a
    // scale still settling while the ring is still expanding splits one event into two.
    const burstLifetimeMs = 420;
    assert.ok(COMBO_PUNCH_MS < burstLifetimeMs, `the punch outlives the burst`);
    assert.ok(JUDGEMENT_POP_MS < burstLifetimeMs, `the pop outlives the burst`);
  });

  test('the shake is the longest, because a miss is the feedback that must survive a dense passage', () => {
    // The ordering itself is the claim: a `miss` is −8 health and the only cue that fires on
    // something the player got wrong, so it gets more time than either celebratory motion.
    assert.ok(HEALTH_SHAKE_MS > COMBO_PUNCH_MS, 'the shake is shorter than the punch');
    assert.ok(HEALTH_SHAKE_MS > JUDGEMENT_POP_MS, 'the shake is shorter than the pop');
  });

  test('the shake is a nudge on a bar twenty times wider than it', () => {
    // The bar's box is {38,83,24,4} — 384 design px wide. A shake in stage px (see the module
    // header) is safe while it stays a fraction of that: large enough to be seen out of the corner
    // of the eye, small enough that it cannot be mistaken for the fill having moved.
    const barWidthDesignPx = 384;
    assert.ok(HEALTH_SHAKE_PX >= 1, `${HEALTH_SHAKE_PX} stage px is a sub-pixel shimmer, not a shake`);
    assert.ok(HEALTH_SHAKE_PX <= barWidthDesignPx / 20, `${HEALTH_SHAKE_PX} px is a bar-width step, not a nudge`);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The combo punch                                                         */
/* -------------------------------------------------------------------------- */

describe('punchCueFor fires on a strict increase and nothing else', () => {
  test('a growing combo punches', () => {
    assert.equal(punchCueFor(0, 1), true, 'the first note of a run did not punch');
    assert.equal(punchCueFor(1, 2), true);
    assert.equal(punchCueFor(41, 42), true);
  });

  test('0 → 1 punches — the case a stale ref swallows', () => {
    // This is the reference-order bug in its shortest form. If the previous-combo ref were advanced
    // only when the decider returns true, a `40 → 0` miss would leave it at 40 and this pair would
    // compare 40 against 1 and never punch again for the rest of the run.
    assert.equal(punchCueFor(0, 1), true);
    assert.equal(punchCueFor(40, 0), false, 'a reset to zero punched');
    // Both halves in sequence, as the ref sees them: the decrease advances the ref and punches
    // nothing, and the very next increase punches.
    assert.equal(punchCueFor(0, 1), true);
  });

  test('a miss that resets the combo does not punch', () => {
    assert.equal(punchCueFor(40, 0), false, 'the HUD celebrated a mistake');
    assert.equal(punchCueFor(1, 0), false);
    assert.equal(punchCueFor(500, 12), false, 'a partial decrease punched');
  });

  test('an unchanged combo does not punch', () => {
    // The common case: `Hud` re-renders every frame and the combo is unchanged on almost all of them.
    for (const combo of [0, 1, 7, 40, 999]) {
      assert.equal(punchCueFor(combo, combo), false, `${combo} → ${combo} punched`);
    }
  });

  test('a large jump punches exactly once — the decision is boolean, not a count', () => {
    assert.equal(punchCueFor(0, 99), true);
    assert.equal(punchCueFor(1, 1000), true);
  });

  test('a stalled or nonsense combo refuses rather than comparing', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.equal(punchCueFor(bad, 1), false, `${bad} as the previous combo punched`);
      assert.equal(punchCueFor(0, bad), false, `${bad} as the next combo punched`);
      assert.equal(punchCueFor(bad, bad), false);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The judgement pop                                                       */
/* -------------------------------------------------------------------------- */

describe('popCueFor fires on a new judgement key and nothing else', () => {
  test('nothing has been judged: no pop', () => {
    // The state the run starts in, and the state after a restart's remount. Popping here would
    // animate a word that is not on screen.
    assert.equal(popCueFor(undefined, undefined), false);
  });

  test('the first judgement pops', () => {
    // The first note of a run has no predecessor and still deserves its pop.
    assert.equal(popCueFor(undefined, 0), true, 'the first judgement of a run did not pop');
    assert.equal(popCueFor(undefined, 3), true);
  });

  test('a new key pops — including two consecutive Perfects', () => {
    // The reason the prop is a key and not the word: two consecutive `Perfect`s are one string, so an
    // effect keyed on the text would fire once and sit still for the rest of a perfect run. The note
    // index differs, so the pop fires for each.
    assert.equal(popCueFor(1, 2), true);
    assert.equal(popCueFor(1, 2), true, 'two consecutive Perfects: different keys, identical word');
    assert.equal(popCueFor(0, 1), true);
    assert.equal(popCueFor(7, 8), true);
  });

  test('the same key does not pop — a re-render is not a judgement', () => {
    // `Hud` re-renders ~60 times a second, so this is the overwhelmingly common case.
    for (const key of [0, 1, 2, 207]) {
      assert.equal(popCueFor(key, key), false, `key ${key} re-popped on a re-render`);
    }
  });

  test('a key going backwards still pops — a restart is a new judgement too', () => {
    // `lastJudgedIndex` is per run and a `generation` remount resets it; the effect keyed on it must
    // treat `5 → 0` as a judgement rather than as "already seen".
    assert.equal(popCueFor(5, 0), true);
  });

  test('the full matrix over the values a run actually produces', () => {
    const keys: readonly (number | undefined)[] = [undefined, 0, 1, 2];
    const expected = (previous: number | undefined, next: number | undefined) =>
      next !== undefined && next !== previous;
    for (const previous of keys) {
      for (const next of keys) {
        assert.equal(
          popCueFor(previous, next),
          expected(previous, next),
          `${String(previous)} → ${String(next)} disagrees with "a different, defined key"`,
        );
      }
    }
  });

  test('a non-finite key refuses on either side', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.equal(popCueFor(bad, 3), false, `${bad} as the previous key popped`);
      assert.equal(popCueFor(3, bad), false, `${bad} as the next key popped`);
      assert.equal(popCueFor(undefined, bad), false);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The health shake                                                        */
/* -------------------------------------------------------------------------- */

describe('shakeCueFor fires on a strict decrease and nothing else', () => {
  test('a fall shakes', () => {
    // A `miss` is −8 from `tuning.ts#HEALTH_DELTA`, clamped 0–100.
    assert.equal(shakeCueFor(100, 92), true);
    assert.equal(shakeCueFor(92, 84), true);
    assert.equal(shakeCueFor(8, 0), true, 'a depletion to zero did not shake');
    assert.equal(shakeCueFor(0.5, 0), true);
  });

  test('healing never shakes, including a heal to full', () => {
    // Health moves constantly in both directions — `perfect` is +1.5 — so shaking on an increase
    // would shake on most notes of a clean run and come to mean nothing.
    assert.equal(shakeCueFor(12, 100), false, 'a heal to full shook the bar');
    assert.equal(shakeCueFor(98.5, 100), false);
    assert.equal(shakeCueFor(0, 1.5), false);
  });

  test('an unchanged health does not shake', () => {
    // The clamp case: a `+1.5` at 100 leaves the value at 100, which is not a change at all.
    for (const health of [0, 12, 50, 92.5, 100]) {
      assert.equal(shakeCueFor(health, health), false, `${health} → ${health} shook`);
    }
  });

  test('landing exactly on a round value shakes, because the comparison is about direction', () => {
    // There is no threshold here: `tuning.ts`'s critical threshold is `cues.ts`'s business (the
    // haptic cue), and a shake on crossing it would be a second, quieter threshold rule.
    assert.equal(shakeCueFor(50, 49), true);
    assert.equal(shakeCueFor(25, 24), true);
    assert.equal(shakeCueFor(24.5, 24), true);
    assert.equal(shakeCueFor(24, 24.5), false);
  });

  test('a stalled or nonsense health refuses', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.equal(shakeCueFor(bad, 50), false, `${bad} as the previous health shook`);
      assert.equal(shakeCueFor(100, bad), false, `${bad} as the next health shook`);
      assert.equal(shakeCueFor(bad, bad), false);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 6. The guard on the guard: Hud.tsx as text                                 */
/* -------------------------------------------------------------------------- */

describe('Hud.tsx takes its cues from hudMotion.ts rather than re-deriving them', () => {
  test('the stripped component is substantial, so the scans below mean something', () => {
    assert.ok(HUD_CODE.length > 8000, `Hud.tsx stripped to ${HUD_CODE.length} chars — stripper broken?`);
  });

  test('it imports the module', () => {
    assert.ok(HUD_CODE.includes(`from '@/render/hudMotion'`), 'Hud.tsx does not import hudMotion');
  });

  test('each of the three decisions is called, individually and in total', () => {
    // A sum alone would let one decider be dropped and another called twice; the minimum of three is
    // the plan's own gate, and it is asserted per-name as well so a replacement cannot hide.
    for (const decider of ['punchCueFor(', 'popCueFor(', 'shakeCueFor(']) {
      assert.ok(
        HUD_CODE.includes(decider),
        `Hud.tsx never calls ${decider}…) — the decision has drifted back into the component`,
      );
    }
    const callSites = HUD_CODE.match(/punchCueFor\(|popCueFor\(|shakeCueFor\(/g) ?? [];
    assert.ok(callSites.length >= 3, `${callSites.length} decider call sites, expected at least 3`);
  });

  test('all six constants are read from the module, none inlined as a literal', () => {
    // Inlining 140 as a `duration:` would be a number no test could reach, which is the whole thing
    // `hudMotion.ts` exists to prevent.
    for (const constant of [
      'COMBO_PUNCH_SCALE',
      'COMBO_PUNCH_MS',
      'JUDGEMENT_POP_SCALE',
      'JUDGEMENT_POP_MS',
      'HEALTH_SHAKE_PX',
      'HEALTH_SHAKE_MS',
    ]) {
      assert.ok(HUD_CODE.includes(constant), `Hud.tsx never reads ${constant}`);
    }
  });

  test('the three motions are actually driven by Reanimated', () => {
    // Three shared values, each written with `withTiming`, each read by an animated style. Anything
    // fewer is a decision with no motion attached.
    for (const [name, minimum] of [
      ['useSharedValue(', 3],
      ['withTiming(', 3],
      ['useAnimatedStyle(', 3],
    ] as const) {
      const count = (HUD_CODE.match(new RegExp(name.replace('(', '\\('), 'g')) ?? []).length;
      assert.ok(count >= minimum, `${count} × ${name}…), expected at least ${minimum}`);
    }
  });

  test('the judgement pop is keyed on the prop, not on the word', () => {
    // The prop exists so the pop can fire twice for two `Perfect`s. A component that read
    // `judgement` into its key would compile and would pop once per perfect run.
    assert.ok(HUD_CODE.includes('judgementKey'), 'Hud.tsx does not read the judgementKey prop');
  });

  test('a stale shared value is never written on a false decision', () => {
    // The other half of the reference-order rule: every write to a motion shared value must be
    // inside a `!`-guarded early return. Asserted as text because the ordering is what a reviewer
    // cannot see in a diff.
    assert.ok(
      /if \(!punchCueFor\(/.test(HUD_CODE) && /if \(!popCueFor\(/.test(HUD_CODE) && /if \(!shakeCueFor\(/.test(HUD_CODE),
      'a motion effect writes its shared value without guarding on the decision first',
    );
  });

  test('the HUD is handed values and decides nothing about the run', () => {
    // The HUD's contract from phase 3: it renders what it is given. A run-state field, a burst table
    // or a telemetry handle reaching into it would make the component a second owner of run state —
    // the failure `judgementKey` exists to avoid as a *prop*. `lastJudgedIndex` is banned by name as
    // well as `state.`: the prop is `judgementKey` precisely so the HUD never learns the session's
    // own field name. The diagnostics *props* are legitimate and are not what this scans for.
    for (const banned of ['state.', 'lastJudgedIndex', 'bursts', 'breakStar', 'telemetry']) {
      assert.ok(!HUD_CODE.includes(banned), `Hud.tsx's live code mentions ${banned}`);
    }
  });
});
