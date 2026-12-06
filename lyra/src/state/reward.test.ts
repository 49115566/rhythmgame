/**
 * The reward arithmetic — phase 7, milestone 2.
 *
 * This file is the milestone's gate, and it pins **shapes rather than magic numbers**: that coins
 * never go down as a grade goes up, that every `(grade, stamp)` pair pays a whole number of coins,
 * that a failed run pays nothing whatever its other fields say, and that the XP bar's stages cover
 * the four cases `profile.ts#levelProgress`'s clamp makes necessary. The numbers themselves are
 * `reward.ts`'s `Tuning choice:` and are only re-stated here where a *relative* claim needs them.
 *
 * The claims a screenshot cannot make, and which are therefore here:
 *
 * - a cleared run graded `F` pays **0 coins and some XP** — legal, and the one case a naive reading
 *   of "zero exactly when the run failed" gets wrong;
 * - a card whose `grade`/`stamp` disagree with its `outcome` cannot pay, because both functions gate
 *   on `outcome`;
 * - a run that lands exactly on a level boundary emits **no** trailing `0 → 0` stage, which is the
 *   difference between a bar that finishes full and one that blinks empty;
 * - `applyXp` returns an integer XP strictly inside the span, including when the profile it is given
 *   already sits past the span;
 * - nothing mutates its input.
 *
 * `missions.test.ts` scans `src/state/` for the mission reducer's name and `store.test.ts` scans the
 * same directory for React and storage imports, so this file does not need to re-assert the phase
 * boundary — it only has to stay out of the way of both.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  COINS_BY_GRADE,
  COINS_FULL_COMBO_BONUS,
  XP_ACCURACY_SPAN,
  XP_BASE,
  XP_STAMP_BONUS,
  applyXp,
  coinsFor,
  formatXpGain,
  missionEventFor,
  runRewardFor,
  xpBarStages,
  xpFor,
} from '@/state/reward';
import { LEVEL_XP_SPAN } from '@/state/profile';
import type { GameplayResult, GameplayStamp } from '@/game/types';
import type { JudgementCounts } from '@/game/scoring';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The seven letters, worst to best, **declared here rather than exported by `reward.ts`**.
 *
 * `COINS_BY_GRADE` is a `Record` and a `Record` has no order, so monotonicity is a claim about an
 * order some caller chooses. Exporting an order from `reward.ts` would be a token with no app
 * caller (the rule `theme.ts` states about itself); declaring it in the test and asserting it
 * covers the record's keys gives the same proof without the export. `handoff.ts`'s grade ladder is
 * display order, which is why it is not imported either.
 */
const GRADE_ORDER = ['F', 'D', 'C', 'B', 'A', 'S', 'SS'] as const;

/** The four stamps, in `scoring.ts#stampFor`'s precedence order after `failed` is peeled off. */
const STAMP_ORDER = ['failed', 'clear', 'fullCombo', 'allPerfect'] as const;

/** A mid-tier tally whose five counts sum to `noteCount`, so a fixture cannot fail the invariant. */
const DEFAULT_COUNTS: JudgementCounts = {
  perfect: 400,
  great: 50,
  good: 30,
  bad: 15,
  miss: 5,
};

function sumCounts(counts: JudgementCounts): number {
  return counts.perfect + counts.great + counts.good + counts.bad + counts.miss;
}

/**
 * A finished run's card: an A-graded clear by default, with whatever the test wants changed.
 *
 * `noteCount` is derived from the counts unless it is given, so every default fixture satisfies
 * "the five counts sum to `noteCount`" — the invariant `types.ts#GameplayResult` states and
 * `session.result()` throws without. A test that *wants* the invariant broken (a card from a
 * buggy producer) says so by passing both fields.
 */
function card(overrides: Partial<GameplayResult> = {}): GameplayResult {
  const judgementCounts: JudgementCounts = { ...(overrides.judgementCounts ?? DEFAULT_COUNTS) };
  const noteCount = overrides.noteCount ?? sumCounts(judgementCounts);
  return {
    songId: 'neon-skyline',
    difficulty: 'expert',
    score: 912340,
    accuracy: 0.942,
    grade: 'A',
    stamp: 'clear',
    maxCombo: 210,
    outcome: 'cleared',
    finishedAtMs: 1_700_000_000_000,
    ...overrides,
    judgementCounts,
    noteCount,
  };
}

/** A failed run: the health bar emptied, so nothing is worth anything. */
function failedCard(overrides: Partial<GameplayResult> = {}): GameplayResult {
  return card({
    outcome: 'failed',
    grade: 'F',
    stamp: 'failed',
    accuracy: 0.62,
    ...overrides,
  });
}

/* -------------------------------------------------------------------------- */
/* The table                                                                  */
/* -------------------------------------------------------------------------- */

describe('the award table', () => {
  test('is named, exported and pinned — a tuning pass is a visible one-file diff', () => {
    assert.equal(XP_BASE, 20);
    assert.equal(XP_ACCURACY_SPAN, 120);
    assert.equal(COINS_FULL_COMBO_BONUS, 5);
    assert.deepEqual(COINS_BY_GRADE, { SS: 60, S: 50, A: 40, B: 30, C: 20, D: 10, F: 0 });
    assert.deepEqual(XP_STAMP_BONUS, { clear: 0, fullCombo: 40, allPerfect: 80, failed: 0 });
  });

  test('the grade order the monotonicity test uses covers every grade the table pays', () => {
    // Without this, a grade added to `COINS_BY_GRADE` and forgotten in `GRADE_ORDER` would make the
    // monotonicity walk silently narrower than the table it is meant to prove.
    assert.deepEqual([...GRADE_ORDER].sort(), Object.keys(COINS_BY_GRADE).sort());
  });

  test('the stamp order covers every stamp the table prices', () => {
    assert.deepEqual([...STAMP_ORDER].sort(), Object.keys(XP_STAMP_BONUS).sort());
  });

  test('a level is long enough that a run crossing one is a real event', () => {
    // 1,000 XP against a flawless run's 220: a bar that filled in one run would make `xpBarStages`
    // unreachable in play, and one that took fifty would make the Rewards screen look frozen.
    assert.ok(LEVEL_XP_SPAN > XP_BASE + XP_ACCURACY_SPAN + XP_STAMP_BONUS.allPerfect);
  });
});

/* -------------------------------------------------------------------------- */
/* coinsFor                                                                   */
/* -------------------------------------------------------------------------- */

describe('coinsFor', () => {
  test('is monotone non-decreasing in grade', () => {
    for (let index = 1; index < GRADE_ORDER.length; index += 1) {
      const lower = GRADE_ORDER[index - 1];
      const higher = GRADE_ORDER[index];
      const lowerCoins = coinsFor(card({ grade: lower }));
      const higherCoins = coinsFor(card({ grade: higher }));
      assert.ok(
        higherCoins >= lowerCoins,
        `${higher} pays ${higherCoins} but ${lower} pays ${lowerCoins}`,
      );
    }
  });

  test('a full combo is never worth less than the same grade without one', () => {
    for (const grade of GRADE_ORDER) {
      const plain = coinsFor(card({ grade, stamp: 'clear' }));
      assert.ok(coinsFor(card({ grade, stamp: 'fullCombo' })) >= plain, `${grade}: full combo`);
      // `stampFor` never says `allPerfect` without also being a full combo, so it pays at least as
      // much — the run that hit every note perfectly is the better one.
      assert.ok(coinsFor(card({ grade, stamp: 'allPerfect' })) >= plain, `${grade}: all perfect`);
    }
  });

  test('every (grade, stamp) pair is a whole number of coins, and non-negative', () => {
    for (const grade of GRADE_ORDER) {
      for (const stamp of STAMP_ORDER) {
        const coins = coinsFor(card({ grade, stamp }));
        assert.ok(Number.isInteger(coins), `${grade}/${stamp} paid ${coins}`);
        assert.ok(coins >= 0, `${grade}/${stamp} paid ${coins}`);
      }
    }
  });

  test('a failed run pays nothing, whatever its other fields claim', () => {
    assert.equal(coinsFor(failedCard()), 0);

    // The lying card: every field but `outcome` says "flawless". Gating on `outcome` is what makes
    // this 0, and it is why the gate is not written as `grade !== 'F'`.
    const liar = failedCard({ grade: 'SS', stamp: 'allPerfect', accuracy: 1 });
    assert.equal(coinsFor(liar), 0, 'a card whose fields disagree paid out');
  });

  test('a quit pays nothing — `quit` is an outcome though it never produces a card', () => {
    assert.equal(coinsFor(card({ outcome: 'quit', grade: 'SS', stamp: 'allPerfect' })), 0);
  });

  test('a cleared run graded F pays no coins — it cleared, but there is no grade to pay for', () => {
    /*
     * **No session produces this card any more.** Since the grading rework the ladder's floor is
     * `D ≥ 0`, so a cleared run grades at least `D` and only a failed run is `F`. The pair is built
     * by hand here on purpose: `coinsFor` is total over `GameplayResult`, and a total function's
     * unreachable inputs are still worth pinning — this is the assertion that would catch the gate
     * being rewritten as `grade !== 'F'` and then paying a card whose outcome says otherwise.
     */
    const lowAccuracyClear = card({ outcome: 'cleared', grade: 'F', stamp: 'clear', accuracy: 0.65 });
    assert.equal(coinsFor(lowAccuracyClear), 0);
  });
});

/* -------------------------------------------------------------------------- */
/* xpFor                                                                      */
/* -------------------------------------------------------------------------- */

describe('xpFor', () => {
  test('a flawless run pays base + span + the all-perfect bonus', () => {
    const flawless = card({ grade: 'SS', stamp: 'allPerfect', accuracy: 1 });
    assert.equal(xpFor(flawless), XP_BASE + XP_ACCURACY_SPAN + XP_STAMP_BONUS.allPerfect);
  });

  test('a mid-A clear lands near the wireframe’s +125', () => {
    // `03_rewards_screen.json` prints `+125` as a sketch value; this is the one anchor between the
    // table and the spec, and it is a *near*, not an equality — the number is a tuning choice.
    const gain = xpFor(card({ grade: 'A', stamp: 'clear', accuracy: 0.86 }));
    assert.ok(gain > 100 && gain < 140, `mid-A clear paid ${gain}`);
  });

  test('is always a whole number', () => {
    for (const accuracy of [0, 0.1, 0.333, 0.7, 0.942, 1]) {
      for (const stamp of STAMP_ORDER) {
        const gain = xpFor(card({ accuracy, stamp }));
        assert.ok(Number.isInteger(gain), `accuracy ${accuracy}/${stamp} paid ${gain}`);
      }
    }
  });

  test('the double-rounding trap: one rounding, so the label and the stored XP agree', () => {
    // `20 + 120 × 0.945` is 133.4 — a `Math.round` per term would pay 134 — and a fractional XP
    // would make `xpBarStages` animate to a value no screen prints.
    assert.equal(xpFor(card({ accuracy: 0.945, stamp: 'clear' })), 133);
  });

  test('is zero for a failed run, and for the card whose grade field lies', () => {
    assert.equal(xpFor(failedCard()), 0);
    assert.equal(xpFor(failedCard({ grade: 'SS', stamp: 'allPerfect', accuracy: 1 })), 0);
    assert.equal(xpFor(card({ outcome: 'quit', accuracy: 1, stamp: 'allPerfect' })), 0);
  });

  test('a cleared run graded F still earns XP — it finished the song', () => {
    /*
     * Like `coinsFor`'s counterpart above: a hand-built card no session produces any more, kept
     * because `xpFor` is total over `GameplayResult`. XP is gated on the *outcome* rather than the
     * grade, so a run that finished the song is paid for finishing it even by a card the ladder can
     * no longer emit.
     */
    const gain = xpFor(card({ outcome: 'cleared', grade: 'F', accuracy: 0.65 }));
    assert.ok(gain > 0, 'a cleared run paid no XP at all');
    assert.ok(Number.isInteger(gain));
  });

  test('clamps a damaged accuracy rather than paying for it', () => {
    const span = XP_ACCURACY_SPAN;
    // Past 1 is clamped to a flawless run, not paid twice.
    assert.equal(xpFor(card({ accuracy: 4, stamp: 'clear' })), XP_BASE + span);
    // Negative and non-finite read as 0 — the `handoff.ts#formatAccuracy` guard idiom.
    assert.equal(xpFor(card({ accuracy: -1, stamp: 'clear' })), XP_BASE);
    assert.equal(xpFor(card({ accuracy: Number.NaN, stamp: 'clear' })), XP_BASE);
    assert.equal(xpFor(card({ accuracy: Number.POSITIVE_INFINITY, stamp: 'clear' })), XP_BASE);
  });
});

/* -------------------------------------------------------------------------- */
/* missionEventFor                                                            */
/* -------------------------------------------------------------------------- */

describe('missionEventFor', () => {
  test('notes hit is every judgement that is not a miss', () => {
    // A miss-heavy card: 10 perfect, 20 bad, 70 miss out of 100 notes. `missions.ts` defines notes
    // *hit* as "every judgement except a miss", so 30 — not `noteCount`, and not `maxCombo`.
    const missHeavy = card({
      judgementCounts: { perfect: 10, great: 0, good: 0, bad: 20, miss: 70 },
    });
    assert.equal(missHeavy.noteCount, 100);
    assert.equal(missionEventFor(missHeavy).notesHit, 30);
  });

  test('a clean run hits every note', () => {
    const clean = card({ judgementCounts: { perfect: 300, great: 0, good: 0, bad: 0, miss: 0 } });
    assert.equal(missionEventFor(clean).notesHit, 300);
  });

  test('the coins a run contributes are its own, not a mission payout', () => {
    const clear = card({ grade: 'S', stamp: 'clear' });
    assert.equal(missionEventFor(clear).coinsEarned, coinsFor(clear));
    assert.equal(missionEventFor(failedCard()).coinsEarned, 0);
  });

  test('cleared is the card’s outcome, not its grade', () => {
    assert.equal(missionEventFor(card({ outcome: 'cleared', grade: 'F' })).cleared, true);
    assert.equal(missionEventFor(card({ outcome: 'failed', grade: 'SS' })).cleared, false);
    assert.equal(missionEventFor(card({ outcome: 'quit', grade: 'SS' })).cleared, false);
  });

  test('a card that under-reports its note count contributes nothing negative', () => {
    // The contract says the counts sum to `noteCount`; a card from a buggy producer that misses it
    // must not run the mission counter backwards.
    const broken = card({
      judgementCounts: { perfect: 5, great: 0, good: 0, bad: 0, miss: 90 },
      noteCount: 50,
    });
    assert.equal(missionEventFor(broken).notesHit, 0);
  });
});

/* -------------------------------------------------------------------------- */
/* applyXp                                                                    */
/* -------------------------------------------------------------------------- */

describe('applyXp', () => {
  test('no crossing: the XP is added to the bar', () => {
    assert.deepEqual(applyXp(21, 450, 100), { levelAfter: 21, xpAfter: 550 });
  });

  test('exactly to the boundary: the level rises and the carry is zero', () => {
    assert.deepEqual(applyXp(21, 900, 100), { levelAfter: 22, xpAfter: 0 });
  });

  test('one level with a carry', () => {
    assert.deepEqual(applyXp(21, 950, 200), { levelAfter: 22, xpAfter: 150 });
  });

  test('two levels at once', () => {
    // 900 + 1,200 = 2,100 → one full span and 100 into the second level.
    assert.deepEqual(applyXp(21, 900, 1200), { levelAfter: 23, xpAfter: 100 });
  });

  test('the result is always an integer strictly inside the span', () => {
    for (const xp of [0, 1, 450, 999]) {
      for (const gained of [0, 1, 120, 1000, 5000]) {
        const { xpAfter } = applyXp(21, xp, gained);
        assert.ok(Number.isInteger(xpAfter), `${xp}+${gained} → ${xpAfter}`);
        assert.ok(xpAfter >= 0 && xpAfter < LEVEL_XP_SPAN, `${xp}+${gained} → ${xpAfter}`);
      }
    }
  });

  test('a profile already past the span is normalised into levels', () => {
    // A profile from an older build, or a second call on the same value: the bar must not start
    // over-full, because `levelProgress` would clamp it to 1 and hide the level it earned.
    assert.deepEqual(applyXp(21, 1450, 0), { levelAfter: 22, xpAfter: 450 });
    assert.deepEqual(applyXp(21, 2450, 0), { levelAfter: 23, xpAfter: 450 });
  });

  test('a gain that is not a positive finite number awards nothing', () => {
    assert.deepEqual(applyXp(21, 450, 0), { levelAfter: 21, xpAfter: 450 });
    assert.deepEqual(applyXp(21, 450, -100), { levelAfter: 21, xpAfter: 450 });
    assert.deepEqual(applyXp(21, 450, Number.NaN), { levelAfter: 21, xpAfter: 450 });
    assert.deepEqual(applyXp(21, 450, Number.POSITIVE_INFINITY), { levelAfter: 21, xpAfter: 450 });
  });

  test('a non-finite level or XP reads as zero rather than poisoning the profile', () => {
    assert.deepEqual(applyXp(Number.NaN, 450, 100), { levelAfter: 0, xpAfter: 550 });
    assert.deepEqual(applyXp(21, Number.NaN, 100), { levelAfter: 21, xpAfter: 100 });
  });
});

/* -------------------------------------------------------------------------- */
/* xpBarStages                                                                */
/* -------------------------------------------------------------------------- */

describe('xpBarStages', () => {
  test('no level-up: one stage across the bar', () => {
    const stages = xpBarStages({
      levelBefore: 21,
      xpBefore: 450,
      xpGained: 100,
      levelAfter: 21,
      xpAfter: 550,
    });
    assert.deepEqual(stages, [{ from: 0.45, to: 0.55, level: 21 }]);
  });

  test('one level with a carry: fill to full, then start the new level', () => {
    const stages = xpBarStages({
      levelBefore: 21,
      xpBefore: 950,
      xpGained: 200,
      levelAfter: 22,
      xpAfter: 150,
    });
    assert.deepEqual(stages, [
      { from: 0.95, to: 1, level: 21 },
      { from: 0, to: 0.15, level: 22 },
    ]);
  });

  test('landing exactly on the boundary emits no trailing 0 → 0 stage', () => {
    const stages = xpBarStages({
      levelBefore: 21,
      xpBefore: 900,
      xpGained: 100,
      levelAfter: 22,
      xpAfter: 0,
    });
    assert.deepEqual(stages, [{ from: 0.9, to: 1, level: 21 }]);
  });

  test('two levels at once: a full stage per level crossed, then the carry', () => {
    const stages = xpBarStages({
      levelBefore: 21,
      xpBefore: 900,
      xpGained: 1200,
      levelAfter: 23,
      xpAfter: 100,
    });
    assert.deepEqual(stages, [
      { from: 0.9, to: 1, level: 21 },
      { from: 0, to: 1, level: 22 },
      { from: 0, to: 0.1, level: 23 },
    ]);
  });

  test('every stage is inside 0–1, the same clamp `levelProgress` makes', () => {
    const stages = xpBarStages({
      levelBefore: 21,
      xpBefore: 4000,
      xpGained: 5000,
      levelAfter: 27,
      xpAfter: -300,
    });
    assert.ok(stages.length > 0);
    for (const stage of stages) {
      assert.ok(stage.from >= 0 && stage.from <= 1, `from ${stage.from}`);
      assert.ok(stage.to >= 0 && stage.to <= 1, `to ${stage.to}`);
    }
  });

  test('a run of a whole span and no carry walks one level and stops full', () => {
    const stages = xpBarStages({
      levelBefore: 21,
      xpBefore: 0,
      xpGained: LEVEL_XP_SPAN,
      levelAfter: 22,
      xpAfter: 0,
    });
    assert.deepEqual(stages, [{ from: 0, to: 1, level: 21 }]);
  });
});

/* -------------------------------------------------------------------------- */
/* formatXpGain                                                               */
/* -------------------------------------------------------------------------- */

describe('formatXpGain', () => {
  test('the wireframe’s shape: a plus and a whole number', () => {
    assert.equal(formatXpGain({ xpGained: 125 }), '+125');
    assert.equal(formatXpGain({ xpGained: 220 }), '+220');
  });

  test('a failed run prints +0 — not +0.00, not +NaN', () => {
    assert.equal(formatXpGain({ xpGained: xpFor(failedCard()) }), '+0');
    assert.equal(formatXpGain({ xpGained: 0 }), '+0');
  });

  test('a damaged number prints as +0 rather than as a word on a card', () => {
    assert.equal(formatXpGain({ xpGained: Number.NaN }), '+0');
    assert.equal(formatXpGain({ xpGained: Number.POSITIVE_INFINITY }), '+0');
    assert.equal(formatXpGain({ xpGained: -40 }), '+0');
  });
});

/* -------------------------------------------------------------------------- */
/* runRewardFor                                                               */
/* -------------------------------------------------------------------------- */

describe('runRewardFor', () => {
  test('fills the run’s half and states the mission half as empty', () => {
    const reward = runRewardFor(card(), 21, 450);
    assert.equal(reward.coinsFromRun, coinsFor(card()));
    assert.equal(reward.xpGained, xpFor(card()));
    assert.equal(reward.levelBefore, 21);
    assert.equal(reward.xpBefore, 450);
    assert.deepEqual(applyXp(21, 450, reward.xpGained), {
      levelAfter: reward.levelAfter,
      xpAfter: reward.xpAfter,
    });
    // The caller that pays fills these; this module never invents a mission payout.
    assert.equal(reward.coinsFromMissions, 0);
    assert.deepEqual(reward.missionsCompleted, []);
  });

  test('its stages and its label compose, which is what the Rewards screen reads', () => {
    const reward = runRewardFor(card({ accuracy: 0.945, stamp: 'clear' }), 21, 450);
    assert.deepEqual(xpBarStages(reward), [
      { from: 0.45, to: 0.583, level: 21 },
    ]);
    assert.equal(formatXpGain(reward), `+${reward.xpGained}`);
  });

  test('a failed run is a reward of nothing that still names the profile it left alone', () => {
    const reward = runRewardFor(failedCard(), 21, 450);
    assert.equal(reward.coinsFromRun, 0);
    assert.equal(reward.xpGained, 0);
    assert.equal(reward.levelAfter, 21);
    assert.equal(reward.xpAfter, 450);
    assert.deepEqual(xpBarStages(reward), [{ from: 0.45, to: 0.45, level: 21 }]);
    assert.equal(formatXpGain(reward), '+0');
  });

  test('a dirty profile is normalised before the gain, so the bar cannot start over-full', () => {
    const reward = runRewardFor(card(), 21, 1450);
    assert.equal(reward.levelBefore, 22);
    assert.equal(reward.xpBefore, 450);
    for (const stage of xpBarStages(reward)) {
      assert.ok(stage.from <= 1 && stage.to <= 1);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Purity                                                                     */
/* -------------------------------------------------------------------------- */

describe('purity', () => {
  test('no function mutates its input', () => {
    const input = card();
    const snapshot = JSON.stringify(input);
    coinsFor(input);
    xpFor(input);
    missionEventFor(input);
    runRewardFor(input, 21, 450);
    assert.equal(JSON.stringify(input), snapshot, 'a reward function mutated its card');
    assert.deepEqual(input, card(), 'the card changed');

    const frozen = card();
    Object.freeze(frozen.judgementCounts);
    Object.freeze(frozen);
    // A function that wrote to its input would throw here rather than at a screen.
    assert.doesNotThrow(() => {
      coinsFor(frozen);
      xpFor(frozen);
      missionEventFor(frozen);
      runRewardFor(frozen, 21, 450);
    });
  });

  test('two calls on the same card agree — the reward is a function of the card alone', () => {
    const input = card();
    assert.deepEqual(runRewardFor(input, 21, 450), runRewardFor(input, 21, 450));
  });
});
