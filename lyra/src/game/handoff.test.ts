/**
 * The results card's view model and §3.3's level table — phase 3, milestone 7;
 * `formatLevel` added in phase 5, milestone 8; `STAMP_ICONS` added in phase 7, milestone 4.
 *
 * `app/results.tsx` and `app/select.tsx` need a device to render, so everything they
 * *decide* lives in `handoff.ts` and is pinned here: the accuracy string's two decimals at
 * both edges, one stamp word per stamp, the five count rows in `JUDGEMENTS` order with
 * their zeroes, the medallion text for a chart header's level, and §3.3's table — which is
 * now the value `charts:check` validates every chart header against rather than the text
 * the screens print. Phase 7 adds the stamp's *raster*: one icon name per stamp, and `null`
 * for the one stamp that is a word.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  JUDGEMENT_LABELS,
  SONG_LEVELS,
  STAMP_ICONS,
  STAMP_WORDS,
  formatAccuracy,
  formatLevel,
  formatScore,
  judgementRows,
  resultCard,
  stampWordFor,
} from '@/game/handoff';
import { DIFFICULTY_IDS, ICON_NAMES, SONG_IDS } from '@/assets/types';
import { JUDGEMENTS, type GameplayResult, type GameplayStamp } from '@/game/types';

describe('formatAccuracy', () => {
  test('two decimals, always', () => {
    assert.equal(formatAccuracy(0.425), '42.50');
    assert.equal(formatAccuracy(0.975), '97.50');
    assert.equal(formatAccuracy(0.3333), '33.33');
  });

  test('the two edges: a flawless run and a run with nothing right', () => {
    assert.equal(formatAccuracy(1), '100.00');
    assert.equal(formatAccuracy(0), '0.00');
  });

  test('a number that is not a number prints as a number', () => {
    assert.equal(formatAccuracy(Number.NaN), '0.00');
    assert.equal(formatAccuracy(Number.POSITIVE_INFINITY), '0.00');
  });

  test('it is clamped, so a card can never print past 100 %', () => {
    assert.equal(formatAccuracy(1.4), '100.00');
    assert.equal(formatAccuracy(-0.2), '0.00');
  });
});

describe('formatScore', () => {
  test('groups in threes', () => {
    assert.equal(formatScore(1234000), '1,234,000');
    assert.equal(formatScore(0), '0');
  });

  test('a negative or non-finite score cannot print', () => {
    assert.equal(formatScore(-5), '0');
    assert.equal(formatScore(Number.NaN), '0');
  });
});

describe('the stamp words', () => {
  test('every stamp maps to its wireframe word', () => {
    assert.equal(stampWordFor('clear'), 'CLEAR');
    assert.equal(stampWordFor('fullCombo'), 'FULL COMBO');
    assert.equal(stampWordFor('allPerfect'), 'ALL PERFECT');
    assert.equal(stampWordFor('failed'), 'FAILED');
  });

  test('the map covers every stamp the contract can produce', () => {
    const stamps: GameplayStamp[] = ['clear', 'fullCombo', 'allPerfect', 'failed'];
    assert.deepEqual(Object.keys(STAMP_WORDS).sort(), [...stamps].sort());
    for (const stamp of stamps) assert.equal(typeof STAMP_WORDS[stamp], 'string');
  });
});

describe('the stamp icons', () => {
  /** Every stamp the contract can produce, listed once here the way the words test lists them. */
  const STAMPS: readonly GameplayStamp[] = ['clear', 'fullCombo', 'allPerfect', 'failed'];

  test('the map covers every stamp, and only the four', () => {
    // The same shape as the `STAMP_WORDS` header test: a map that lost a stamp, or gained one the
    // contract cannot produce, is a card drawing the wrong raster or none.
    assert.deepEqual(Object.keys(STAMP_ICONS).sort(), [...STAMPS].sort());
    for (const stamp of STAMPS) {
      assert.ok(stamp in STAMP_ICONS, `${stamp} has no entry in STAMP_ICONS`);
    }
  });

  test('failed is the only stamp with no raster', () => {
    // `failed` is a decision, not a gap: its stamp is the word `FAILED`, and a crossed-out `CLEAR`
    // PNG under it would be two claims about one run. Every other stamp must have a PNG, because a
    // `null` there would leave the `clear_stamp` rect empty.
    const withoutIcon = STAMPS.filter(stamp => STAMP_ICONS[stamp] === null);
    assert.deepEqual(withoutIcon, ['failed'], `the stamps with no icon are ${withoutIcon.join(', ')}, not just failed`);
  });

  test('every name in the map is a real icon, so a typo cannot be a blank space', () => {
    // The map holds `IconName`s, and `ICONS` is `Record<IconName, AssetModule>`, so a name that is
    // not in `ICON_NAMES` would be a `typecheck` failure *and* an undefined `require` at run time.
    // Checked here as well because this test runs in Node without the registry, and a name is
    // exactly the part a Node test can hold.
    for (const stamp of STAMPS) {
      const icon = STAMP_ICONS[stamp];
      if (icon === null) continue;
      assert.ok(
        (ICON_NAMES as readonly string[]).includes(icon),
        `${stamp} maps to "${icon}", which is not one of ICON_NAMES`,
      );
      assert.match(icon, /^stamp-/, `${stamp} maps to "${icon}", which is not a stamp raster`);
    }
  });
});

describe('judgementRows', () => {
  test('five rows, in JUDGEMENTS order, zeroes included', () => {
    const rows = judgementRows({ perfect: 3, great: 0, good: 1, bad: 0, miss: 2 });
    assert.deepEqual(
      rows.map(row => row.judgement),
      [...JUDGEMENTS],
    );
    assert.deepEqual(
      rows.map(row => row.count),
      [3, 0, 1, 0, 2],
      'a hidden zero would hide the evidence that the counts add up',
    );
  });

  test('every row is labelled', () => {
    for (const row of judgementRows({ perfect: 0, great: 0, good: 0, bad: 0, miss: 0 })) {
      assert.equal(row.label, JUDGEMENT_LABELS[row.judgement]);
      assert.ok(row.label.length > 0);
    }
  });

  test('the rows sum to the note count for a real card', () => {
    const rows = judgementRows({ perfect: 90, great: 10, good: 6, bad: 4, miss: 6 });
    assert.equal(
      rows.reduce((total, row) => total + row.count, 0),
      116,
    );
  });
});

describe('formatLevel', () => {
  test('a level with no suffix is the bare number', () => {
    assert.equal(formatLevel(15, undefined), '15');
    assert.equal(formatLevel(15), '15', 'an absent suffix is the same as an omitted argument');
  });

  test('a suffix is appended with no separator', () => {
    assert.equal(formatLevel(13, '+'), '13+');
    assert.equal(formatLevel(12, '+'), '12+');
  });

  test('an unsuffixed tier next to a suffixed one keeps its own number', () => {
    // The neighbour of a `+` tier is the case a shared suffix would break: Pixel Heart's
    // Expert is 12+ while its Hard is 9, so the two medallions must not print alike.
    assert.equal(formatLevel(9, undefined), '9');
    assert.equal(formatLevel(12, '+'), '12+');
    assert.notEqual(formatLevel(9, undefined), formatLevel(12, '+'));
  });
});

describe('§3.3’s levels, which the chart headers are validated against', () => {
  test('every song × difficulty has a level, and Neon Skyline Expert’s is 15', () => {
    for (const songId of SONG_IDS) {
      for (const difficulty of DIFFICULTY_IDS) {
        const level = SONG_LEVELS[songId][difficulty];
        assert.ok(level.length > 0, `${songId} / ${difficulty} has no level`);
        assert.match(level, /^\d+\+?$/, `${songId} / ${difficulty} is not a level number`);
      }
    }

    assert.equal(SONG_LEVELS['neon-skyline'].expert, '15');
  });

  test('the suffixed levels are the two §3.3 states', () => {
    assert.equal(SONG_LEVELS['bloom-theory'].expert, '13+');
    assert.equal(SONG_LEVELS['pixel-heart'].expert, '12+');
  });

  test('levels rise across the tiers for every song', () => {
    for (const songId of SONG_IDS) {
      const numbers = DIFFICULTY_IDS.map(difficulty => Number.parseInt(SONG_LEVELS[songId][difficulty], 10));
      for (let index = 1; index < numbers.length; index += 1) {
        assert.ok(
          numbers[index] > numbers[index - 1],
          `${songId}: ${DIFFICULTY_IDS[index]} must be harder than ${DIFFICULTY_IDS[index - 1]}`,
        );
      }
    }
  });

  test('the table is exactly the sixteen pairs', () => {
    assert.deepEqual(Object.keys(SONG_LEVELS).sort(), [...SONG_IDS].sort());
    for (const songId of SONG_IDS) {
      assert.deepEqual(Object.keys(SONG_LEVELS[songId]).sort(), [...DIFFICULTY_IDS].sort());
    }
  });
});

describe('resultCard', () => {
  const cleared: GameplayResult = {
    songId: 'neon-skyline',
    difficulty: 'expert',
    score: 1_234_000,
    accuracy: 0.9731,
    grade: 'S',
    stamp: 'fullCombo',
    judgementCounts: { perfect: 100, great: 10, good: 4, bad: 0, miss: 0 },
    maxCombo: 114,
    noteCount: 114,
    outcome: 'cleared',
    finishedAtMs: 1_700_000_000_000,
  };

  test('a cleared run: formatted numbers, a stamp word, and not failed', () => {
    const card = resultCard(cleared, 'Neon Skyline');
    assert.equal(card.title, 'Neon Skyline');
    assert.equal(card.score, '1,234,000');
    assert.equal(card.accuracy, '97.31');
    assert.equal(card.grade, 'S');
    assert.equal(card.stamp, 'FULL COMBO');
    assert.equal(card.maxCombo, '114');
    assert.equal(card.noteCount, 114);
    assert.equal(card.failed, false);
    assert.equal(card.rows.length, 5);
  });

  test('a failed run says so on the stamp and in the banner flag', () => {
    const failed: GameplayResult = {
      ...cleared,
      grade: 'F',
      stamp: 'failed',
      outcome: 'failed',
      score: 40_000,
      accuracy: 0.42,
    };

    const card = resultCard(failed, 'Neon Skyline');
    assert.equal(card.failed, true, 'the card draws a FAILED banner from this');
    assert.equal(card.stamp, 'FAILED');
    assert.equal(card.grade, 'F');
    assert.equal(card.score, '40,000');
    assert.equal(card.accuracy, '42.00');
  });

  test('the card reports the tier it was played on, not a default', () => {
    assert.equal(resultCard({ ...cleared, difficulty: 'easy' }, 'x').difficulty, 'easy');
  });
});
