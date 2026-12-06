/**
 * Score, accuracy, grade and stamp — phase 3, milestone 4.
 *
 * Every grade boundary below is written as hand-picked counts whose weighted sum is an
 * exact multiple of the threshold, so the assertion is about the rule and not about
 * float representation. That is the point of the test, not an inconvenience: before
 * `gradeFor` cross-multiplied integers, `(199 / 200) * 100 >= 99.5` was a comparison
 * that happened to be true on this machine.
 *
 * The expected values are *literal numbers* where they are the milestone's
 * (`99.5` → `SS`, `70` → `D`) even though `tuning.ts` also holds them. A tuning pass
 * that moves a threshold then has to move a test, which is the intended prompt — the
 * alternative is a test that agrees with whatever the constant says.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  accuracyFor,
  comboMultiplierTenths,
  emptyJudgementCounts,
  gradeFor,
  judgementCountTotal,
  noteScore,
  stampFor,
  withJudgement,
} from '@/game/scoring';
import { BREAK_MULTIPLIER_TENTHS, COMBO_LADDER } from '@/game/tuning';
import type { JudgementCounts } from '@/game/scoring';
import type { Judgement } from '@/game/types';

/** A counts record from a partial one, filling the rest with zero. */
function counts(partial: Partial<JudgementCounts>): JudgementCounts {
  return { ...emptyJudgementCounts(), ...partial };
}

describe('the combo multiplier ladder', () => {
  test('is flat to 1.0 for the first ten notes, then steps at each boundary', () => {
    // The boundaries, both sides of each: an off-by-one here is a visible score change.
    const expectations: [number, number][] = [
      [0, 10],
      [1, 10],
      [9, 10],
      [10, 11],
      [24, 11],
      [25, 12],
      [49, 12],
      [50, 13],
      [99, 13],
      [100, 15],
      [1000, 15],
    ];
    for (const [combo, tenths] of expectations) {
      assert.equal(comboMultiplierTenths(combo), tenths, `combo ${combo}`);
    }
  });

  test('never decreases as the combo grows, and starts at 1.0', () => {
    let previous = comboMultiplierTenths(0);
    assert.equal(previous, 10, 'a multiplier of 1.0 at combo 0 — the score is not scaled down');
    for (let combo = 1; combo <= 300; combo += 1) {
      const current = comboMultiplierTenths(combo);
      assert.ok(current >= previous, `dropped at combo ${combo}`);
      previous = current;
    }
  });

  test('the ladder is ascending in minCombo, which the lookup depends on', () => {
    for (let index = 1; index < COMBO_LADDER.length; index += 1) {
      assert.ok(COMBO_LADDER[index].minCombo > COMBO_LADDER[index - 1].minCombo);
      assert.ok(COMBO_LADDER[index].tenths >= COMBO_LADDER[index - 1].tenths);
    }
  });
});

describe('per-note score', () => {
  test('base × combo × break, and always an integer', () => {
    assert.equal(noteScore('perfect', 0, false), 10000);
    assert.equal(noteScore('great', 0, false), 7000);
    assert.equal(noteScore('good', 0, false), 4000);
    assert.equal(noteScore('bad', 0, false), 1000);

    // Combo 10 → 1.1: the case that would be 7700.000000000001 as `7000 * 1.1`.
    assert.equal(noteScore('great', 10, false), 7700);
    assert.equal(noteScore('perfect', 10, false), 11000);
    assert.equal(noteScore('perfect', 25, false), 12000);
    assert.equal(noteScore('perfect', 50, false), 13000);
    assert.equal(noteScore('perfect', 100, false), 15000);
  });

  test('a break note scores double the same note on a lane', () => {
    assert.equal(BREAK_MULTIPLIER_TENTHS, 20);
    assert.equal(noteScore('perfect', 0, true), 2 * noteScore('perfect', 0, false));
    assert.equal(noteScore('perfect', 100, true), 2 * noteScore('perfect', 100, false));
    assert.equal(noteScore('bad', 50, true), 2 * noteScore('bad', 50, false));
  });

  test('a miss scores nothing at any combo, on a break or not', () => {
    for (const combo of [0, 10, 100]) {
      assert.equal(noteScore('miss', combo, false), 0);
      assert.equal(noteScore('miss', combo, true), 0);
    }
  });

  test('a bad still scores, because it breaks combo rather than erasing the note', () => {
    assert.ok(noteScore('bad', 0, false) > 0);
  });

  test('every score is a non-negative integer for a wide sweep of inputs', () => {
    const judgements: Judgement[] = ['perfect', 'great', 'good', 'bad', 'miss'];
    for (const judgement of judgements) {
      for (let combo = 0; combo <= 200; combo += 7) {
        for (const isBreak of [false, true]) {
          const score = noteScore(judgement, combo, isBreak);
          assert.ok(Number.isInteger(score), `${judgement} @ ${combo}`);
          assert.ok(score >= 0, `${judgement} @ ${combo}`);
        }
      }
    }
  });
});

describe('accuracy', () => {
  test('is 0–1, not a percentage', () => {
    assert.equal(accuracyFor(counts({ perfect: 1 })), 1);
    assert.equal(accuracyFor(counts({ miss: 1 })), 0);
    assert.equal(accuracyFor(counts({ perfect: 1, miss: 1 })), 0.5);
  });

  test('matches a hand-computed value for a small fixed chart', () => {
    // 3 Perfect, 2 Great, 1 Good, 1 Bad, 1 Miss — eight notes.
    // weighted = 30 + 14 + 4 + 1 + 0 = 49 out of a possible 80.
    const record = counts({ perfect: 3, great: 2, good: 1, bad: 1, miss: 1 });
    assert.equal(judgementCountTotal(record), 8);
    assert.equal(accuracyFor(record), 49 / 80);
    assert.equal(accuracyFor(record), 0.6125);
  });

  test('the perfect-play accuracy is exactly 1 and the all-miss accuracy exactly 0', () => {
    assert.equal(accuracyFor(counts({ perfect: 37 })), 1);
    assert.equal(accuracyFor(counts({ miss: 37 })), 0);
  });

  test('an empty record reports 0 rather than NaN', () => {
    assert.equal(accuracyFor(emptyJudgementCounts()), 0);
    assert.ok(Number.isFinite(accuracyFor(emptyJudgementCounts())));
  });
});

describe('grade at its exact boundaries', () => {
  // Each row's counts have a weighted accuracy exactly on the threshold, chosen so the
  // arithmetic is integral: e.g. 1990 / (10 × 200) = 0.995 exactly, by construction. The
  // literal percentage is written into each row's name so a reader can check the
  // arithmetic without running anything.
  //
  // The ladder since phase 10: `SS 99.5, S 92, A 72, B 55, C 35, D 0`. `S`–`D` moved
  // down — see `tuning.ts#GRADE_THRESHOLDS_TENTHS` for the anchor (the wireframe's own
  // results card) and the measurement that forced it. `SS` is unmoved.
  const rows: { grade: string; record: JudgementCounts; note: string }[] = [
    { grade: 'SS', record: counts({ perfect: 199, miss: 1 }), note: 'SS exactly — 199P+1M of 200 = 99.5 %' },
    { grade: 'S', record: counts({ perfect: 497, miss: 3 }), note: 'one below SS — 497P+3M of 500 = 99.4 %' },
    { grade: 'S', record: counts({ perfect: 23, miss: 2 }), note: 'S exactly — 23P+2M of 25 = 92.0 %' },
    { grade: 'A', record: counts({ perfect: 91, miss: 9 }), note: 'one below S — 91P+9M of 100 = 91.0 %' },
    { grade: 'A', record: counts({ perfect: 18, miss: 7 }), note: 'A exactly — 18P+7M of 25 = 72.0 %' },
    { grade: 'B', record: counts({ perfect: 71, miss: 29 }), note: 'one below A — 71P+29M of 100 = 71.0 %' },
    { grade: 'B', record: counts({ perfect: 11, miss: 9 }), note: 'B exactly — 11P+9M of 20 = 55.0 %' },
    { grade: 'C', record: counts({ perfect: 54, miss: 46 }), note: 'one below B — 54P+46M of 100 = 54.0 %' },
    { grade: 'C', record: counts({ perfect: 7, miss: 13 }), note: 'C exactly — 7P+13M of 20 = 35.0 %' },
    { grade: 'D', record: counts({ perfect: 34, miss: 66 }), note: 'one below C — 34P+66M of 100 = 34.0 %' },
    { grade: 'D', record: counts({ miss: 1 }), note: 'the D floor — 1M of 1 = 0.0 %' },
    { grade: 'D', record: counts({ bad: 10 }), note: 'the D floor with only Bad hits — 10B of 10 = 10.0 %' },
  ];

  for (const row of rows) {
    test(`${row.note} → ${row.grade}`, () => {
      assert.equal(gradeFor(row.record, false), row.grade);
    });
  }

  test('mixed tiers reach the threshold too — the weights add, not just Perfects', () => {
    // 90 Perfect + 10 Great of 100: (900 + 70) / 1000 = 0.97 → S.
    assert.equal(gradeFor(counts({ perfect: 90, great: 10 }), false), 'S');
    // 50 Perfect + 50 Good of 100: (500 + 200) / 1000 = 0.70 → B (A is 72 %).
    assert.equal(gradeFor(counts({ perfect: 50, good: 50 }), false), 'B');
    // A full combo of Greats — no Miss, no Bad — is not a near-failure any more.
    // 100 Great of 100: 700 / 1000 = 0.70 → B.
    assert.equal(gradeFor(counts({ great: 100 }), false), 'B');
    // 100 Bad of 100: 100 / 1000 = 0.10 → D, the floor. It cleared; it did not fail.
    assert.equal(gradeFor(counts({ bad: 100 }), false), 'D');
  });

  test('a flawless run is SS', () => {
    assert.equal(gradeFor(counts({ perfect: 116 }), false), 'SS');
  });

  test('a failure is F regardless of accuracy', () => {
    // A perfect-looking card that died: every note but the last was Perfect.
    assert.equal(gradeFor(counts({ perfect: 199, miss: 1 }), true), 'F');
    assert.equal(gradeFor(counts({ perfect: 3 }), true), 'F');
    assert.equal(gradeFor(counts({ perfect: 3000 }), true), 'F');
  });

  test('an empty record is F, not SS', () => {
    assert.equal(gradeFor(emptyJudgementCounts(), false), 'F');
  });
});

describe('a cleared run can never be graded F', () => {
  /*
   * The invariant phase 10 exists to establish: **`F` means the run failed, and nothing
   * else.** `D` sits at 0 %, so `100 × weighted >= 0 × total` holds for every record with
   * at least one judged note and the ladder can never fall through to the failure letter.
   *
   * The sweep is exhaustive over a fixed note count rather than sampled, because the
   * property is about *every* shape: it enumerates every way 24 judgements can be spread
   * over the five tiers (that is C(28,4) = 20,475 records) and asserts none of them is
   * `F`. It is small enough to run exhaustively and wide enough to cover every reachable
   * mix — including "all Miss", the worst card a completed chart can produce.
   *
   * This test exists to stop a future tuning pass from re-introducing a reachable `F` by
   * lifting `D` above zero. It was verified red by setting `D: 700` and watching it fail.
   */
  test('every judgement mix over 24 notes grades at least D', () => {
    const noteCount = 24;
    // `miss` is the remainder, so the four loops below enumerate every split of 24.
    for (let perfect = 0; perfect <= noteCount; perfect += 1) {
      for (let great = 0; perfect + great <= noteCount; great += 1) {
        for (let good = 0; perfect + great + good <= noteCount; good += 1) {
          for (let bad = 0; perfect + great + good + bad <= noteCount; bad += 1) {
            const miss = noteCount - perfect - great - good - bad;
            const record = counts({ perfect, great, good, bad, miss });
            assert.equal(judgementCountTotal(record), noteCount);
            assert.notEqual(
              gradeFor(record, false),
              'F',
              `${perfect}P/${great}Gt/${good}Gd/${bad}B/${miss}M graded F after clearing`,
            );
          }
        }
      }
    }
  });

  test('the wireframe’s own results card is an A — the ladder’s anchor', () => {
    /*
     * `wireframe_notes_and_annotations.md:62` records the Results screen's visible copy:
     *
     *     Perfect 152   Good 27   Bad 15   Miss 30   GRADE A
     *
     * Weighted: 152×10 + 27×4 + 15×1 + 30×0 = 1643 of a possible 2240 → 73.35 %. The
     * design record's own example of an `A` is pinned here so the table cannot drift away
     * from it silently; it graded `D` before phase 10, which is the defect this fixes.
     */
    const wireframeCard = counts({ perfect: 152, good: 27, bad: 15, miss: 30 });
    assert.equal(accuracyFor(wireframeCard), 1643 / 2240);
    assert.equal(gradeFor(wireframeCard, false), 'A');
  });
});

describe('the stamp', () => {
  test('every note Perfect is allPerfect', () => {
    assert.equal(stampFor(counts({ perfect: 50 }), false), 'allPerfect');
  });

  test('a hit chain with no Miss and no Bad is fullCombo', () => {
    assert.equal(stampFor(counts({ perfect: 30, great: 10, good: 5 }), false), 'fullCombo');
  });

  test('a Bad breaks the full combo stamp', () => {
    assert.equal(stampFor(counts({ perfect: 30, bad: 1 }), false), 'clear');
  });

  test('a Miss breaks the full combo stamp', () => {
    assert.equal(stampFor(counts({ perfect: 30, miss: 1 }), false), 'clear');
  });

  test('failed takes precedence over every other stamp', () => {
    assert.equal(stampFor(counts({ perfect: 50 }), true), 'failed');
    assert.equal(stampFor(counts({ perfect: 50, good: 2 }), true), 'failed');
    assert.equal(stampFor(counts({ perfect: 50, miss: 2 }), true), 'failed');
  });

  test('allPerfect is preferred to fullCombo when both are true', () => {
    // Every note Perfect is also no-Miss-no-Bad; the stronger claim wins.
    assert.equal(stampFor(counts({ perfect: 10 }), false), 'allPerfect');
  });
});

describe('count records', () => {
  test('an empty record has all five tiers at zero', () => {
    const record = emptyJudgementCounts();
    assert.deepEqual(record, { perfect: 0, great: 0, good: 0, bad: 0, miss: 0 });
    assert.equal(judgementCountTotal(record), 0);
  });

  test('withJudgement adds one and never mutates its input', () => {
    const before = emptyJudgementCounts();
    const after = withJudgement(before, 'great');
    assert.equal(after.great, 1);
    assert.equal(before.great, 0);
    assert.equal(judgementCountTotal(after), 1);
  });
});
