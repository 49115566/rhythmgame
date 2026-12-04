/**
 * The feedback vocabulary, walked — phase 9, milestone 1.
 *
 * `cues.ts` is small enough to read in one sitting and important enough that "I read it" is not a
 * proof: the two unions it mirrors live in other files, the two silent judgements are a rule about
 * *symmetry* across the whole product, and the crossing is arithmetic whose boundary is exactly the
 * kind of thing a plausible-looking implementation gets wrong. So this file walks all of it.
 *
 * # What is asserted, and why each one rots silently
 *
 * 1. **`cues.ts` has no import at all** — zero import specifiers, in stripped live code, with a
 *    minimum length first so the scan cannot pass over a source it failed to read. That is the
 *    module's whole reason to exist (`cues.test.ts` loading it *is* the runtime half of the proof),
 *    and it is the `sus.ts` proof made deliberate rather than inherited. A convenience import of
 *    `expo-haptics` would turn the map into the file no Node test could reach.
 * 2. **The two restated tuples are the live ones.** Import-freedom costs a second spelling of
 *    `NOTE_TYPES` and `JUDGEMENTS`, so both are held `deepEqual` to the imported originals. Without
 *    this, adding a sixth note type leaves it silently buzzing as `tapHit`, and no other test in the
 *    repository would notice.
 * 3. **The full 5 × 5 product, cell by cell.** `miss` and `bad` are `null` for all five types — its
 *    own assertion, because that symmetry is the rule and a single missed cell is the bug — and the
 *    remaining fifteen cells are stated explicitly, so "everything defaults to `tapHit`" fails on
 *    four of them rather than passing.
 * 4. **Reachability.** The cues the note map can emit, plus exactly the two non-note cues, are the
 *    whole of `HAPTIC_CUES`. A sixth cue added to the tuple without a case fails here; one of the two
 *    non-note cues quietly disappearing fails here too, because `fullCombo` and `healthCritical` have
 *    no input in this module by design (they fire from milestone 6's handoff and crossing).
 * 5. **The crossing, as a table.** Up, down, a large jump clear past the line, no movement, landing
 *    exactly on it, one step under it, and a non-finite value in each of the three arguments. Only
 *    one of the four plausible comparison pairs fires on arrival at the line, and the table says
 *    which.
 * 6. **The gain map at its ends, its default, and its out-of-range values.** `0`, `73`, `100`, `−5`,
 *    `250`, `NaN`, `Infinity`, with `73 / 100` asserted rather than `0.73`, and monotone
 *    non-decreasing across the slider's whole range — a gain that dipped mid-slider would be audible
 *    and would look like a volume bug.
 * 7. **The toggle reads strictly.** `undefined`, `'yes'` and `1` must not fire haptics, and the
 *    parameter is `unknown` so the test can say so without a cast in its path.
 *
 * # The guard on the guard
 *
 * Every scan asserts a minimum first: the stripped source's length, the product's cell count, the
 * tuple lengths, the number of reachable cues. A regex broken by a reformat, or a loop over an empty
 * tuple, then fails loudly instead of passing vacuously — the discipline `menuScreens.test.ts` and
 * `sus.test.ts` established.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { NOTE_TYPES } from '@/assets/types';
import { JUDGEMENTS } from '@/game/types';

import {
  HAPTIC_CUES,
  HAPTIC_JUDGEMENTS,
  HAPTIC_NOTE_TYPES,
  HEALTH_CRITICAL_THRESHOLD,
  hapticCueForNote,
  healthCriticalCrossed,
  sfxGainFor,
  shouldFireHaptic,
  type HapticCue,
  type HapticJudgement,
  type HapticNoteType,
} from './cues';

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

const SOURCE = readFileSync(fileURLToPath(new URL('./cues.ts', import.meta.url)), 'utf8');

/** The module's live code: block comments, then line comments, removed. */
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

/** The same specifier grammar `telemetryScreens.test.ts` uses, so the two scans agree. */
function importSpecifiersOf(source: string): readonly string[] {
  const specifiers: string[] = [];
  for (const match of source.matchAll(/(?:from|require\()\s*'([^']+)'/g)) specifiers.push(match[1]);
  for (const match of source.matchAll(/^\s*import\s+'([^']+)'/gm)) specifiers.push(match[1]);
  return specifiers;
}

const CODE = liveCodeOf(SOURCE);

/* -------------------------------------------------------------------------- */
/* 1. The module stays import-free                                            */
/* -------------------------------------------------------------------------- */

describe('cues.ts imports nothing and reads no device', () => {
  test('the stripped source is substantial, so the scans below mean something', () => {
    assert.ok(CODE.length > 1500, `cues.ts stripped to ${CODE.length} chars — stripper broken?`);
  });

  test('there is not one import statement, and not one import specifier', () => {
    // Both halves: the statement scan catches `import`/`export … from`, the specifier scan catches
    // `require('react-native')` and a re-export that the first regex would see as an `export` line.
    // The judgement is recorded in the failure message rather than the assertion, because a future
    // turn reading only the diff needs to know *why* this is not negotiable.
    const statements = CODE.match(/^\s*(?:import|export)\b[^\n]*\bfrom\b/gm) ?? [];
    assert.deepEqual(statements, [], `cues.ts has an import/export-from line: ${statements.join(' | ')}`);
    const specifiers = importSpecifiersOf(CODE);
    assert.deepEqual(
      specifiers,
      [],
      `cues.ts names ${specifiers.join(', ')} — the map must be Node-loadable, and milestone 6's haptics.ts is the only importer of expo-haptics`,
    );
  });

  test('no clock, no randomness, no React, no device package', () => {
    for (const forbidden of ['Date', 'performance', 'Math.random', 'react', 'expo-']) {
      assert.ok(!CODE.includes(forbidden), `cues.ts mentions ${forbidden}`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The vocabulary                                                          */
/* -------------------------------------------------------------------------- */

describe('HAPTIC_CUES is §3.6’s five, in order', () => {
  test('it is five names, frozen, and exactly the documented tuple', () => {
    // The count first: a set-equality below would be satisfied by a shorter tuple only by an
    // accident of the other side, and `5` is the number the description fixes.
    assert.equal(HAPTIC_CUES.length, 5, `HAPTIC_CUES has ${HAPTIC_CUES.length} entries, not 5`);
    assert.ok(Object.isFrozen(HAPTIC_CUES), 'HAPTIC_CUES is not frozen');
    assert.deepEqual([...HAPTIC_CUES], [
      'tapHit',
      'flickTick',
      'breakImpact',
      'fullCombo',
      'healthCritical',
    ]);
  });

  test('the names are unique — a duplicate would collapse the reachability check below', () => {
    assert.equal(new Set(HAPTIC_CUES).size, HAPTIC_CUES.length, 'HAPTIC_CUES repeats a name');
  });

  test('every cue is a non-empty string', () => {
    for (const cue of HAPTIC_CUES) {
      assert.equal(typeof cue, 'string');
      assert.ok(cue.length > 0);
    }
  });
});

describe('the two mirrored tuples are held equal to the live ones', () => {
  // The price of import-freedom, paid by a test rather than by a comment. If either of these fails,
  // `cues.ts` is a stale second spelling and the cue map is quietly wrong for the new member.
  test('HAPTIC_NOTE_TYPES is @/assets/types#NOTE_TYPES', () => {
    assert.ok(HAPTIC_NOTE_TYPES.length >= 5, `HAPTIC_NOTE_TYPES has ${HAPTIC_NOTE_TYPES.length} entries`);
    assert.deepEqual([...HAPTIC_NOTE_TYPES], [...NOTE_TYPES]);
    assert.ok(Object.isFrozen(HAPTIC_NOTE_TYPES));
  });

  test('HAPTIC_JUDGEMENTS is @/game/types#JUDGEMENTS', () => {
    assert.ok(HAPTIC_JUDGEMENTS.length >= 5, `HAPTIC_JUDGEMENTS has ${HAPTIC_JUDGEMENTS.length} entries`);
    assert.deepEqual([...HAPTIC_JUDGEMENTS], [...JUDGEMENTS]);
    assert.ok(Object.isFrozen(HAPTIC_JUDGEMENTS));
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The note map, over the whole product                                    */
/* -------------------------------------------------------------------------- */

/**
 * Every cell of the 5 × 5 product, written out.
 *
 * Explicit rather than derived from the implementation, because a table that recomputed
 * `hapticCueForNote` to fill itself would assert nothing. Reading down a column is the "defaults to
 * `tapHit`" bug; reading across a row is the silent-judgement bug.
 */
const EXPECTED: Record<HapticNoteType, Record<HapticJudgement, HapticCue | null>> = {
  tap: { perfect: 'tapHit', great: 'tapHit', good: 'tapHit', bad: null, miss: null },
  flick: { perfect: 'flickTick', great: 'flickTick', good: 'flickTick', bad: null, miss: null },
  laneChange: { perfect: 'tapHit', great: 'tapHit', good: 'tapHit', bad: null, miss: null },
  hold: { perfect: 'tapHit', great: 'tapHit', good: 'tapHit', bad: null, miss: null },
  break: { perfect: 'breakImpact', great: 'breakImpact', good: 'breakImpact', bad: null, miss: null },
};

describe('hapticCueForNote', () => {
  test('the table covers the whole product — five types by five judgements', () => {
    // The non-vacuity guard for the walk below: a table with a missing row would make the loop skip
    // it silently, and the walk would still report success.
    const rows = Object.keys(EXPECTED);
    assert.equal(rows.length, HAPTIC_NOTE_TYPES.length, 'the expected table is missing a note type');
    for (const type of HAPTIC_NOTE_TYPES) {
      assert.ok(Object.hasOwn(EXPECTED, type), `${type} has no expected row`);
      assert.equal(Object.keys(EXPECTED[type]).length, HAPTIC_JUDGEMENTS.length, `${type}: row is short`);
    }
  });

  test('every cell of the 5 × 5 product is what the table says', () => {
    let cells = 0;
    for (const type of HAPTIC_NOTE_TYPES) {
      for (const judgement of HAPTIC_JUDGEMENTS) {
        const expected = EXPECTED[type][judgement];
        assert.equal(
          hapticCueForNote(type, judgement),
          expected,
          `${type} × ${judgement} gave ${String(hapticCueForNote(type, judgement))}, expected ${String(expected)}`,
        );
        cells += 1;
      }
    }
    assert.equal(cells, 25, `the walk visited ${cells} cells, not 25`);
  });

  test('a miss is silent for all five note types', () => {
    // Its own assertion because it is its own rule (§5.1: a haptic is never the only feedback for a
    // hit, so an unhit note gets none). A row-by-row loop reports one failure; this reports the rule.
    for (const type of HAPTIC_NOTE_TYPES) {
      assert.equal(hapticCueForNote(type, 'miss'), null, `a missed ${type} buzzed`);
    }
  });

  test('a bad is silent for all five note types', () => {
    // A hit the player would rather not have made, and the judgement the health bar penalises: a buzz
    // here would read as the damage warning and compete with `healthCritical`.
    for (const type of HAPTIC_NOTE_TYPES) {
      assert.equal(hapticCueForNote(type, 'bad'), null, `a bad ${type} buzzed`);
    }
  });

  test('the judgement is read before the type — a missed break is silent, not breakImpact', () => {
    // The one-character reorder this pins: type first, and a missed break thuds.
    assert.equal(hapticCueForNote('break', 'miss'), null);
    assert.equal(hapticCueForNote('break', 'bad'), null);
    assert.equal(hapticCueForNote('break', 'good'), 'breakImpact');
  });

  test('only the two special note types change the cue', () => {
    // `tap`, `laneChange` and `hold` share the light impact: the description names one "light impact
    // per tap hit", not one per contact shape. For a `laneChange` this row is its *release's*
    // judgement — the press opens the arc and scores nothing, and the verdict is graded against the
    // authored end — so `tapHit` here is the light impact a performed release earns, which is the
    // retired slide's slot, not a head cue the arc does not have. A release that does not happen is
    // a `miss` and silent (see the miss and bad cases above), which is the map's general rule.
    for (const type of ['tap', 'laneChange', 'hold'] as const) {
      for (const judgement of ['perfect', 'great', 'good'] as const) {
        assert.equal(hapticCueForNote(type, judgement), 'tapHit');
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Reachability                                                            */
/* -------------------------------------------------------------------------- */

describe('every cue is reachable, and no cue is unreachable', () => {
  test('the note cues plus the two non-note cues are exactly HAPTIC_CUES', () => {
    // The two non-note cues have no input in this module by design: `fullCombo` fires from milestone
    // 6's run handoff, `healthCritical` from the crossing. Naming them here is what makes this a
    // completeness check rather than a count of what the loop happens to produce.
    const NON_NOTE_CUES: readonly HapticCue[] = ['fullCombo', 'healthCritical'];

    const emitted = new Set<HapticCue>();
    for (const type of HAPTIC_NOTE_TYPES) {
      for (const judgement of HAPTIC_JUDGEMENTS) {
        const cue = hapticCueForNote(type, judgement);
        if (cue !== null) emitted.add(cue);
      }
    }
    assert.ok(emitted.size >= 3, `the note map emitted only ${emitted.size} cues — walk broken?`);

    const reachable = [...emitted, ...NON_NOTE_CUES].sort();
    const declared = [...HAPTIC_CUES].sort();
    assert.deepEqual(reachable, declared, 'a cue is declared but unreachable, or reachable but undeclared');

    // And each one has at least one input, stated per cue so a failure names the cue rather than the
    // tuple: a sixth cue added to `HAPTIC_CUES` alone fails on that cue's own line.
    const reachableSet = new Set<HapticCue>(reachable);
    for (const cue of HAPTIC_CUES) {
      assert.ok(reachableSet.has(cue), `${cue} is declared but no input can produce it`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The health-critical crossing                                            */
/* -------------------------------------------------------------------------- */

describe('healthCriticalCrossed', () => {
  const T = HEALTH_CRITICAL_THRESHOLD;

  test('the threshold is a finite number strictly inside the bar’s range', () => {
    // `(0, 100)` rather than `[0, 100]`: a threshold of 0 could never be crossed downward (0 is the
    // floor, and `previous > 0` is already the whole story), and 100 would fire on the first hit of
    // a healthy run.
    assert.ok(Number.isFinite(T), `HEALTH_CRITICAL_THRESHOLD is ${T}`);
    assert.ok(T > 0 && T < 100, `HEALTH_CRITICAL_THRESHOLD is ${T}, outside (0, 100)`);
  });

  test('it fires when the bar goes from above the line to at it', () => {
    assert.equal(healthCriticalCrossed(30, T, T), true);
    assert.equal(healthCriticalCrossed(T + 0.5, T, T), true);
  });

  test('it fires when the bar goes from above the line to below it', () => {
    assert.equal(healthCriticalCrossed(30, 20, T), true);
  });

  test('it fires when one hit carries the bar clear past the line', () => {
    // A `−8` miss from 30 lands at 22; a run can skip past 25 entirely, and that is still a crossing.
    assert.equal(healthCriticalCrossed(30, 22, T), true);
    assert.equal(healthCriticalCrossed(100, 0, T), true);
  });

  test('it does not fire when the bar rises', () => {
    assert.equal(healthCriticalCrossed(10, 30, T), false);
    assert.equal(healthCriticalCrossed(T, T + 1, T), false);
  });

  test('it does not fire when the bar does not move', () => {
    assert.equal(healthCriticalCrossed(50, 50, T), false);
    assert.equal(healthCriticalCrossed(T, T, T), false);
  });

  test('it does not fire when the bar was already at or below the line', () => {
    // The crossing already happened; a second call with `previous === T` is not a new warning, and a
    // bar that sits at 10 must not warn on every subsequent tick — which is the failure a `next <= T`
    // check without the `previous >` half produces.
    assert.equal(healthCriticalCrossed(T, T - 1, T), false);
    assert.equal(healthCriticalCrossed(10, 9, T), false);
    assert.equal(healthCriticalCrossed(0, 0, T), false);
  });

  test('it fires on reaching the line exactly, which is why `>=`/`<` is wrong', () => {
    // `T → T` is covered above as "no movement"; this is the arrival: from above, to exactly T.
    assert.equal(healthCriticalCrossed(T + 1, T, T), true);
    // And one tick later is not a second crossing.
    assert.equal(healthCriticalCrossed(T, T - 0.001, T), false);
  });

  test('a non-finite value in any argument reads as no crossing', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.equal(healthCriticalCrossed(bad, 20, T), false, `previous ${bad}`);
      assert.equal(healthCriticalCrossed(30, bad, T), false, `next ${bad}`);
      assert.equal(healthCriticalCrossed(30, 20, bad), false, `threshold ${bad}`);
    }
    // The one a bare comparison would get wrong in the *fire* direction: `-Infinity <= 25` is true.
    assert.equal(healthCriticalCrossed(Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, T), false);
  });

  test('the threshold argument defaults to HEALTH_CRITICAL_THRESHOLD', () => {
    assert.equal(healthCriticalCrossed(T + 1, T), true);
    assert.equal(healthCriticalCrossed(T + 1, T + 2), false);
    // A default that drifted from the constant would show up as one of these two disagreeing.
    assert.equal(healthCriticalCrossed(T + 1, T), healthCriticalCrossed(T + 1, T, T));
  });
});

/* -------------------------------------------------------------------------- */
/* 6. The SFX gain                                                            */
/* -------------------------------------------------------------------------- */

describe('sfxGainFor', () => {
  test('the slider’s values map onto [0, 1]', () => {
    assert.equal(sfxGainFor({ sfxVolume: 0 }), 0);
    // The default is 73 — §3.5 and `09_settings.json` — so `0.73` is what a player hears on first
    // launch. Written as a division rather than `0.73` so the rule is the assertion.
    assert.equal(sfxGainFor({ sfxVolume: 73 }), 73 / 100);
    assert.equal(sfxGainFor({ sfxVolume: 100 }), 1);
  });

  test('out-of-range values clamp rather than extrapolate', () => {
    // A gain outside [0, 1] is a volume the player has no control over; `-5` must not invert the
    // phase and `250` must not be louder than the slider's maximum.
    assert.equal(sfxGainFor({ sfxVolume: -5 }), 0);
    assert.equal(sfxGainFor({ sfxVolume: 250 }), 1);
    assert.equal(sfxGainFor({ sfxVolume: 0.5 }), 0.005);
  });

  test('a non-finite volume reads as silence, not as a blast', () => {
    assert.equal(sfxGainFor({ sfxVolume: Number.NaN }), 0);
    assert.equal(sfxGainFor({ sfxVolume: Number.POSITIVE_INFINITY }), 0);
    assert.equal(sfxGainFor({ sfxVolume: Number.NEGATIVE_INFINITY }), 0);
  });

  test('the gain is monotone non-decreasing across the slider’s whole range', () => {
    // A dip mid-slider would be audible ("turning it up made it quieter") and would look like a
    // volume bug rather than a mapping one.
    let previous = -1;
    let steps = 0;
    for (let volume = 0; volume <= 100; volume += 1) {
      const gain = sfxGainFor({ sfxVolume: volume });
      assert.ok(gain >= previous, `gain fell at volume ${volume}: ${gain} < ${previous}`);
      assert.ok(gain >= 0 && gain <= 1, `gain ${gain} at volume ${volume} is outside [0, 1]`);
      previous = gain;
      steps += 1;
    }
    assert.equal(steps, 101, `the sweep visited ${steps} volumes, not 101`);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. The toggle                                                              */
/* -------------------------------------------------------------------------- */

describe('shouldFireHaptic', () => {
  test('the toggle is read strictly — only `true` fires', () => {
    assert.equal(shouldFireHaptic({ haptics: true }), true);
    assert.equal(shouldFireHaptic({ haptics: false }), false);
  });

  test('a truthy value from a parsed save does not fire haptics the player switched off', () => {
    // The parameter type is `unknown` precisely so these need no cast: the value arrives from disk,
    // where an older or hand-edited file can hold anything. `Boolean(...)` would fire on all of them.
    assert.equal(shouldFireHaptic({ haptics: 'yes' }), false);
    assert.equal(shouldFireHaptic({ haptics: 1 }), false);
    assert.equal(shouldFireHaptic({ haptics: null }), false);
    assert.equal(shouldFireHaptic({ haptics: undefined }), false);
    assert.equal(shouldFireHaptic({ haptics: {} }), false);
    assert.equal(shouldFireHaptic({}), false);
  });
});
