/**
 * The SUS instrument's gate — phase 8, milestone 6.
 *
 * The formula is the one thing in this phase whose wrongness is invisible: a reversed parity rule
 * produces a plausible-looking number in the right range, every time, for every tester. So this file
 * pins the arithmetic against fixtures whose right answers are known independently, and — more
 * importantly — against the **only** fixtures that can catch a reversed rule.
 *
 * # The phase plan's two worked examples are wrong, and this file is where that is recorded
 *
 * Decision 6 of the approved plan says "all-1s and all-5s are the two extremes" and that a straight-3s
 * set "is the one value that catches a reversal applied backwards". Both claims are false, and a test
 * written from the plan's prose would pin two numbers that mean nothing:
 *
 * 1. **All-1s scores 50, not 0.** Five positive items at 1 contribute `1 − 1 = 0` each and five
 *    negative items at 1 contribute `5 − 1 = 4` each, so raw is 20 and the score is 50. All-5s is
 *    also 50, mirrored. A **constant** answer set always scores 50, because the two polarity rules
 *    merely swap which half of the instrument contributes — that is a property worth pinning, and it
 *    is pinned below, but it is not a boundary.
 * 2. **A constant set cannot catch a reversed parity rule.** Swapping which parity gets `score − 1`
 *    leaves every constant set at 20, so straight-3s pins nothing at all about parity. It is a good
 *    symmetry fixture and a useless parity fixture.
 *
 * The real extremes are **odd 5 / even 1 → raw 40 → 100** and its mirror **odd 1 / even 5 → 0 → 0**.
 * The real parity trap is the per-item sweep: from an all-3s baseline of raw 20, moving item *k* to 5
 * must give **22 for odd k and 18 for even k**, and moving it to 1 the mirror. A reversed rule gives
 * 18 where 22 is required and vice versa, on every single item — so the sweep fails ten times, not
 * once, and it fails on the first one.
 *
 * The approved plan is not edited. This comment and `sus.ts`'s header are the correction, in the two
 * places the next reader looks.
 *
 * # What else is pinned, and why each rots silently
 *
 * - **Ten items, ids in order, alternating polarity read off the table** rather than re-derived: a
 *   table with two positives in a row, or two statements swapped, scores a real tester wrongly and
 *   looks perfectly healthy.
 * - **The gate and the arithmetic agree** (`isComplete(x) === (scoreSus(x) !== null)`) on every
 *   fixture. A screen gates its Submit button on the first and shows the number from the second, so a
 *   disagreement is a button that submits `null`.
 * - **A half-filled set is `null`** for nine answers, eleven, a `null` hole, an `undefined` hole, `0`,
 *   `6`, `2.5`, `-1`, `'4'` and a non-array. `null` specifically: not a partial sum, not a zero.
 * - **Every visited raw sum is an integer in 0–40 and `score === raw * 2.5` exactly.** Every multiple
 *   of 0.25 is exact in binary floating point, so this is an equality and not a tolerance, and it is
 *   what lets a screen treat the score as a number rather than a string.
 * - **`formatSus` takes the score, not the raw**: `formatSus(40)` is `'40.0'` and `formatSus(100)` is
 *   `'100.0'`. One decimal place always, so a column aligns and a whole number still reads as a score.
 * - **The module imports nothing and reads no clock.** `record.test.ts` makes the same argument: this
 *   file loading `./sus` at all is the runtime proof, and the source scan at the end is the written
 *   one, so a later "just one `Date.now()` for convenience" is caught. `answeredAtMs` belongs to the
 *   screen, which is the only thing in this milestone with a clock.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import {
  SUS_ITEMS,
  SUS_MAX,
  SUS_MIN,
  SUS_POINTS,
  SUS_RAW_MAX,
  SUS_SCORE_FACTOR,
  SUS_SCORE_MAX,
  formatSus,
  isComplete,
  scoreSus,
  type SusAnswers,
  type SusPoint,
  type SusScore,
} from './sus';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/** The id of the item at `index`, so a failure message names the statement rather than a number. */
function idOf(index: number): string {
  return SUS_ITEMS[index].id;
}

/**
 * Ask the runtime gate about a value no typed caller could write.
 *
 * The cast is the point of `SusAnswerInput`: `0`, `6`, `2.5`, `'4'` and a non-array all arrive as
 * `unknown` here, and refusing them is the gate's job rather than the compiler's. Two helpers keep
 * the cast in one place instead of one per fixture.
 */
function gateOf(value: unknown): boolean {
  return isComplete(value as readonly unknown[]);
}

/** Score a value no typed caller could write — `gateOf`'s arithmetic twin. */
function scoreOf(value: unknown): SusScore | null {
  return scoreSus(value as readonly unknown[]);
}

/** An answer set with every item on the same point. */
function constant(point: SusPoint): SusPoint[] {
  return SUS_ITEMS.map(() => point);
}

/**
 * Odd-numbered items (1, 3, 5, 7, 9) on `odd`, even-numbered items on `even`.
 *
 * "Odd" is the **one-based** numbering a researcher reads and the ids use — so `SUS_ITEMS[0]` is
 * item 1 and takes `odd`. The helper exists so the two extremes are readable as the sentence they
 * are: "every positive item agreed with, every negative item disagreed with".
 */
function alternating(odd: SusPoint, even: SusPoint): SusPoint[] {
  return SUS_ITEMS.map((_, index) => (index % 2 === 0 ? odd : even));
}

/** An answer set with one item moved off a baseline, everything else at it. */
function withItemAt(index: number, point: SusPoint, baseline: SusPoint = 3): SusPoint[] {
  const answers = constant(baseline);
  answers[index] = point;
  return answers;
}

/**
 * Every fixture this file scores, so the cross-cutting claims (range, exactness, gate agreement) can
 * be asserted over the whole set rather than restated per case.
 */
const SCORED_FIXTURES: readonly { readonly name: string; readonly answers: SusAnswers }[] = [
  { name: 'best case — odd 5, even 1', answers: alternating(5, 1) },
  { name: 'worst case — odd 1, even 5', answers: alternating(1, 5) },
  { name: 'all-1s', answers: constant(1) },
  { name: 'all-3s', answers: constant(3) },
  { name: 'all-5s', answers: constant(5) },
  ...SUS_ITEMS.map((item, index) => ({
    name: `${item.id} at 5, rest at 3`,
    answers: withItemAt(index, 5),
  })),
  ...SUS_ITEMS.map((item, index) => ({
    name: `${item.id} at 1, rest at 3`,
    answers: withItemAt(index, 1),
  })),
];

/**
 * Everything the gate must refuse, each with the reason it is not an answer set.
 *
 * The `unknown` arrays are deliberate: `isComplete` is the **runtime** gate, so the three cases a
 * TypeScript-typed caller cannot even write (`0`, `6`, `2.5`, `'4'`) still have to be answered
 * correctly at runtime — a value off the wire, a stale stored response or a test's own typo arrives
 * as `number`, not as `SusPoint`.
 */
const INCOMPLETE_FIXTURES: readonly { readonly name: string; readonly answers: unknown }[] = [
  { name: 'nine answers', answers: constant(3).slice(0, 9) },
  { name: 'eleven answers', answers: [...constant(3), 3] },
  { name: 'a null hole', answers: [...constant(3).slice(0, 9), null] },
  { name: 'an undefined hole', answers: [...constant(3).slice(0, 9), undefined] },
  { name: 'a hole in the middle', answers: [3, 3, 3, 3, null, 3, 3, 3, 3, 3] },
  { name: 'a zero', answers: [...constant(3).slice(0, 9), 0] },
  { name: 'a six', answers: [...constant(3).slice(0, 9), 6] },
  { name: 'a 2.5', answers: [...constant(3).slice(0, 9), 2.5] },
  { name: 'a negative point', answers: [...constant(3).slice(0, 9), -1] },
  { name: 'a numeric string', answers: [...constant(3).slice(0, 9), '4'] },
  { name: 'an empty array', answers: [] },
  { name: 'null', answers: null },
  { name: 'undefined', answers: undefined },
  { name: 'not an array at all', answers: { 0: 3, length: 10 } },
  { name: 'a longer array of junk', answers: Array.from({ length: 10 }, () => NaN) },
];

/* -------------------------------------------------------------------------- */
/* 1. The item table                                                          */
/* -------------------------------------------------------------------------- */

describe('the instrument is ten statements, alternating, in the published order', () => {
  test('there are exactly ten items', () => {
    assert.equal(SUS_ITEMS.length, 10);
  });

  test('the five points are 1–5, and SUS_MIN/SUS_MAX agree with them', () => {
    assert.deepEqual([...SUS_POINTS], [1, 2, 3, 4, 5]);
    assert.equal(SUS_MIN, SUS_POINTS[0]);
    assert.equal(SUS_MAX, SUS_POINTS[SUS_POINTS.length - 1]);
  });

  test('the ids are sus-1 … sus-10 in the numbering a researcher reads', () => {
    assert.deepEqual(
      SUS_ITEMS.map(item => item.id),
      SUS_ITEMS.map((_, index) => `sus-${index + 1}`),
    );
  });

  test('the ids and the statements are unique', () => {
    assert.equal(new Set(SUS_ITEMS.map(item => item.id)).size, SUS_ITEMS.length);
    assert.equal(new Set(SUS_ITEMS.map(item => item.text)).size, SUS_ITEMS.length);
  });

  test('every statement has text, and no statement is a placeholder', () => {
    for (const item of SUS_ITEMS) {
      assert.ok(item.text.trim().length > 10, `${item.id} has no statement`);
      assert.ok(!/[[\]<>{}]/.test(item.text), `${item.id} contains a bracketed placeholder`);
      assert.ok(/system/i.test(item.text), `${item.id} is not one of Brooke's statements ("system" is absent)`);
    }
  });

  /*
   * Read off the table, not re-derived from the index. The scoring switches on `polarity`, so *this*
   * is the assertion that makes the table's order meaningful: if the alternation is wrong here, the
   * instrument is wrong in exactly the way a tester would never notice.
   */
  test('polarity alternates positive-first, and it is declared per item', () => {
    SUS_ITEMS.forEach((item, index) => {
      const expected = index % 2 === 0 ? 'positive' : 'negative';
      assert.equal(
        item.polarity,
        expected,
        `${item.id} is declared ${item.polarity} but item ${index + 1} must be ${expected}`,
      );
    });
    assert.equal(SUS_ITEMS.filter(item => item.polarity === 'positive').length, 5);
    assert.equal(SUS_ITEMS.filter(item => item.polarity === 'negative').length, 5);
  });

  test('the derived bounds are 40 raw / 100 scored, from the table and the points', () => {
    assert.equal(SUS_RAW_MAX, 40);
    assert.equal(SUS_SCORE_FACTOR, 2.5);
    assert.equal(SUS_SCORE_MAX, 100);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The two extremes, which the plan mis-states                              */
/* -------------------------------------------------------------------------- */

describe('the extremes are odd-5/even-1 and its mirror, not constant sets', () => {
  test('odd 5 / even 1 is the best case: raw 40, score 100', () => {
    const scored = scoreSus(alternating(5, 1));
    assert.deepEqual(scored, { raw: 40, score: 100 });
  });

  test('odd 1 / even 5 is the worst case: raw 0, score 0', () => {
    const scored = scoreSus(alternating(1, 5));
    assert.deepEqual(scored, { raw: 0, score: 0 });
  });

  /*
   * The plan's claim, corrected and kept as a fixture: a constant answer set scores 50 by
   * construction, whatever the constant is. That is a *symmetry* property — the two polarity rules
   * swap which half contributes — and it is the reason a constant set cannot detect a reversed rule.
   */
  test('every constant answer set scores exactly 50 — all-1s and all-5s included', () => {
    for (const point of SUS_POINTS) {
      const scored = scoreSus(constant(point));
      assert.deepEqual(scored, { raw: 20, score: 50 }, `all-${point}s did not score 50`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Parity, per item — the assertion a reversed rule fails                  */
/* -------------------------------------------------------------------------- */

describe('polarity is applied to the item it is declared on', () => {
  test('the all-3s baseline is raw 20', () => {
    assert.deepEqual(scoreSus(constant(3)), { raw: 20, score: 50 });
  });

  test('moving odd item k to 5 adds 2 and moving an even item k to 5 subtracts 2', () => {
    SUS_ITEMS.forEach((item, index) => {
      const scored = scoreSus(withItemAt(index, 5));
      const expected = index % 2 === 0 ? 22 : 18;
      assert.equal(
        scored?.raw,
        expected,
        `${item.id} (${item.polarity}) at 5 gave raw ${scored?.raw}, expected ${expected}`,
      );
    });
  });

  test('moving odd item k to 1 subtracts 2, and moving an even item k to 1 adds 2', () => {
    SUS_ITEMS.forEach((item, index) => {
      const scored = scoreSus(withItemAt(index, 1));
      const expected = index % 2 === 0 ? 18 : 22;
      assert.equal(
        scored?.raw,
        expected,
        `${item.id} (${item.polarity}) at 1 gave raw ${scored?.raw}, expected ${expected}`,
      );
    });
  });

  /*
   * The property the two sweeps above are instances of, stated once so a future eleven-item table is
   * still covered. A positive item at p contributes `p − 1`; a negative one at p contributes `5 − p`.
   * Summing by hand and comparing to `scoreSus` is the whole formula, checked independently of the
   * loop inside the module.
   */
  test('the score equals the formula applied by hand to every fixture', () => {
    for (const { name, answers } of SCORED_FIXTURES) {
      const byHand = answers.reduce(
        (sum, point, index) =>
          sum + (SUS_ITEMS[index].polarity === 'positive' ? point - SUS_MIN : SUS_MAX - point),
        0,
      );
      assert.deepEqual(
        scoreSus(answers),
        { raw: byHand, score: byHand * 2.5 },
        `${name} disagrees with the formula by hand`,
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 4. A half-filled set has no score at all                                   */
/* -------------------------------------------------------------------------- */

describe('an incomplete answer set is null, never a partial number', () => {
  for (const { name, answers } of INCOMPLETE_FIXTURES) {
    test(`${name} scores null and fails the gate`, () => {
      // The helpers' casts are the point of `SusAnswerInput`: a runtime gate has to be asked about
      // values no typed caller could write.
      assert.equal(scoreOf(answers), null);
      assert.equal(gateOf(answers), false);
    });
  }

  test('a complete set is accepted, so the refusals above are not the gate saying no to everything', () => {
    assert.equal(isComplete(constant(3)), true);
    assert.deepEqual(scoreSus(constant(3)), { raw: 20, score: 50 });
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The gate and the number are the same question                           */
/* -------------------------------------------------------------------------- */

describe('isComplete and scoreSus agree on every fixture', () => {
  test('complete fixtures: the gate says yes and a number comes back', () => {
    for (const { name, answers } of SCORED_FIXTURES) {
      assert.equal(isComplete(answers), true, `${name} was refused by the gate`);
      assert.notEqual(scoreSus(answers), null, `${name} produced no score`);
    }
  });

  test('incomplete fixtures: the gate says no and no number comes back', () => {
    for (const { name, answers } of INCOMPLETE_FIXTURES) {
      assert.equal(
        gateOf(answers),
        scoreOf(answers) !== null,
        `${name}: the gate and the score disagree`,
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Range, and exactness                                                    */
/* -------------------------------------------------------------------------- */

describe('every score is an in-range integer raw sum scaled exactly', () => {
  test('raw is an integer in 0–40 and the score is exactly raw × 2.5', () => {
    for (const { name, answers } of SCORED_FIXTURES) {
      const scored = scoreSus(answers);
      assert.ok(scored !== null, `${name} produced no score`);
      assert.ok(Number.isInteger(scored.raw), `${name}: raw ${scored.raw} is not an integer`);
      assert.ok(scored.raw >= 0 && scored.raw <= SUS_RAW_MAX, `${name}: raw ${scored.raw} is out of range`);
      // Exact equality, not a tolerance: every multiple of 0.25 is representable in binary.
      assert.equal(scored.score, scored.raw * SUS_SCORE_FACTOR, `${name}: score is not exactly raw × 2.5`);
      assert.ok(scored.score >= 0 && scored.score <= SUS_SCORE_MAX, `${name}: score ${scored.score} is out of range`);
    }
  });

  test('a one-point move never takes the raw sum outside the scale', () => {
    // The sweep, walked in full: every item at every point, one at a time, over the all-3s baseline.
    for (let index = 0; index < SUS_ITEMS.length; index += 1) {
      for (const point of SUS_POINTS) {
        const scored = scoreSus(withItemAt(index, point));
        assert.ok(scored !== null);
        assert.ok(
          scored.raw >= 0 && scored.raw <= SUS_RAW_MAX,
          `${idOf(index)} at ${point} gave raw ${scored.raw}`,
        );
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 7. The number as it is shown                                               */
/* -------------------------------------------------------------------------- */

describe('formatSus prints the score with one decimal and no unit', () => {
  test('the four reported forms', () => {
    assert.equal(formatSus(0), '0.0');
    assert.equal(formatSus(50), '50.0');
    assert.equal(formatSus(72.5), '72.5');
    assert.equal(formatSus(100), '100.0');
  });

  test('it takes the score, not the raw sum', () => {
    // The trap this pins: `formatSus(40)` is a raw sum being shown as if it were a score.
    assert.equal(formatSus(40), '40.0');
    assert.notEqual(formatSus(40), formatSus(SUS_SCORE_MAX));
  });

  test('a half point is one decimal, not rounded away', () => {
    assert.equal(formatSus(72.5), '72.5');
    assert.equal(formatSus(67.5), '67.5');
  });

  test('every fixture formats to one decimal place', () => {
    for (const { name, answers } of SCORED_FIXTURES) {
      const scored = scoreSus(answers);
      assert.ok(scored !== null);
      assert.match(formatSus(scored.score), /^\d{1,3}\.\d$/, `${name} formatted oddly`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 8. The module stays pure                                                   */
/* -------------------------------------------------------------------------- */

describe('sus.ts imports nothing and reads no clock', () => {
  const SOURCE = readFileSync(fileURLToPath(new URL('./sus.ts', import.meta.url)), 'utf8');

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

  const CODE = liveCodeOf(SOURCE);

  test('the stripped source is substantial, so the scans below mean something', () => {
    assert.ok(CODE.length > 1200, `sus.ts stripped to ${CODE.length} chars — stripper broken?`);
  });

  test('there is not one value import, and the one type import names the record', () => {
    // Phase 9 milestone 1 sharpened this from "not one `import` line", which was a proxy for the real
    // prohibition. That proxy collided head-on with `telemetryScreens.test.ts`, which requires every
    // non-test module in `src/telemetry/` to parse to at least one import specifier — two opposite
    // assertions about one file, both green at the time. The prohibition this test exists for is that
    // no *device, clock or React* reached the formula, and a type-only import is erased before
    // anything loads, so it is not the thing being forbidden. What remains asserted here is stronger
    // than "no imports at all": every import is type-only, and the only module it may name is the
    // record whose field `SUS_POINTS` is tied to.
    const imports = CODE.match(/^\s*import\b[^\n]*$/gm) ?? [];
    const valueImports = imports.filter(line => !/^\s*import\s+type\b/.test(line));
    assert.deepEqual(valueImports, [], `sus.ts has a value import: ${valueImports.join(' | ')}`);

    // At least one, so this scan cannot pass vacuously over a file the reader failed to parse — the
    // minimum-count discipline the rest of the suite uses, and the half `telemetryScreens.test.ts`
    // checks from its own side.
    assert.ok(imports.length >= 1, 'sus.ts parsed to zero imports; this scan is reading nothing');

    const named = [...CODE.matchAll(/^\s*import\s+type\s+[^;]*?from\s+'([^']+)'/gm)].map(match => match[1]);
    assert.deepEqual(named, ['./record'], `sus.ts imports types from ${named.join(', ')}`);
  });

  test('no clock, no device, no React', () => {
    for (const forbidden of ['Date.now', 'performance.now', 'new Date', 'react', 'expo-', 'react-native']) {
      assert.ok(!CODE.includes(forbidden), `sus.ts mentions ${forbidden}`);
    }
  });

  test('2.5 appears once, as the exported factor, rather than as a literal in the arithmetic', () => {
    const twos = CODE.match(/2\.5/g) ?? [];
    assert.equal(twos.length, 1, `sus.ts writes 2.5 ${twos.length} times`);
  });
});
