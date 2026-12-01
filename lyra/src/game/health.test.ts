/**
 * The health bar's arithmetic — phase 3, milestone 4.
 *
 * Three properties, all from the plan: each judgement's delta, the floor at 0 and the
 * cap at 100, and `depleted` reported by the same call that applies the delta so the
 * failure trigger and the arithmetic cannot disagree.
 *
 * The delta values are asserted *here* rather than only through `tuning.ts` because
 * they are the milestone's stated numbers; a tuning pass that changes one has to change
 * this test, which is the prompt to record the change in `docs/gameplay-tuning.md`
 * (milestone 8). Where a test could be written against the constant it is written
 * against the literal instead, for exactly that reason.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { applyHealth, healthFraction, initialHealth, isDepleted } from '@/game/health';
import { HEALTH_DELTA, HEALTH_MAX, HEALTH_MIN } from '@/game/tuning';
import { JUDGEMENTS } from '@/game/types';

describe('health deltas are the milestone’s numbers', () => {
  test('full, empty and the judged deltas', () => {
    assert.equal(initialHealth(), 100);
    assert.equal(HEALTH_MIN, 0);
    assert.equal(HEALTH_MAX, 100);

    assert.deepEqual(HEALTH_DELTA, {
      perfect: 1.5,
      great: 1,
      good: 0.5,
      bad: -4,
      miss: -8,
    });
  });

  test('every judgement moves the bar by its own delta, from a mid value', () => {
    // 50 is far from both bounds, so no delta clamps and each one is exactly itself.
    for (const judgement of JUDGEMENTS) {
      const applied = applyHealth(50, judgement);
      assert.equal(applied.health, 50 + HEALTH_DELTA[judgement], judgement);
      assert.equal(applied.applied, HEALTH_DELTA[judgement], judgement);
      assert.equal(applied.depleted, false, judgement);
    }
  });

  test('a hit raises the bar and a miss lowers it, as the wireframe says', () => {
    assert.ok(applyHealth(40, 'perfect').health > 40);
    assert.ok(applyHealth(40, 'miss').health < 40);
  });
});

describe('the floor, and depletion at exactly zero', () => {
  test('thirteen misses from full reach exactly zero, and the thirteenth is the one that depletes', () => {
    let health = initialHealth();
    let depletedAt: number | undefined;

    for (let index = 1; index <= 13; index += 1) {
      const applied = applyHealth(health, 'miss');
      health = applied.health;
      // Twelve misses land on 4; the thirteenth would be −4 and is clamped to 0.
      assert.equal(health, Math.max(0, 100 - 8 * index), `after ${index} misses`);
      if (applied.depleted) depletedAt = index;
      else assert.equal(depletedAt, undefined, `depleted early, at miss ${index}`);
    }

    assert.equal(health, 0);
    assert.equal(depletedAt, 13);
  });

  test('twelve misses leave 4 and do not deplete', () => {
    let health = initialHealth();
    for (let index = 0; index < 12; index += 1) health = applyHealth(health, 'miss').health;
    assert.equal(health, 4);

    const last = applyHealth(health, 'miss');
    assert.equal(last.health, 0);
    assert.equal(last.applied, -4, 'clamped, not −8: the bar cannot go below zero');
    assert.equal(last.depleted, true);
  });

  test('the bar never goes below zero, however hard it is pushed', () => {
    const applied = applyHealth(1, 'miss');
    assert.equal(applied.health, 0);
    assert.ok(applied.health >= 0);

    // Once at the floor, further misses leave it there and apply nothing.
    const again = applyHealth(applied.health, 'miss');
    assert.equal(again.health, 0);
    assert.equal(again.applied, 0);
    assert.equal(again.depleted, true);
  });

  test('isDepleted is true at exactly zero and below, false above it', () => {
    assert.equal(isDepleted(0), true);
    assert.equal(isDepleted(-12), true);
    assert.equal(isDepleted(0.5), false);
    assert.equal(isDepleted(100), false);
  });
});

describe('the cap', () => {
  test('a hit at full applies nothing and stays full', () => {
    const applied = applyHealth(HEALTH_MAX, 'perfect');
    assert.equal(applied.health, 100);
    assert.equal(applied.applied, 0);
    assert.equal(applied.depleted, false);
  });

  test('a hit near the cap clamps rather than overflowing the bar', () => {
    const applied = applyHealth(99, 'perfect');
    assert.equal(applied.health, 100);
    assert.equal(applied.applied, 1, 'applied is the clamped amount, not the delta');
  });

  test('a long flawless section cannot exceed 100', () => {
    let health = initialHealth();
    for (let index = 0; index < 50; index += 1) health = applyHealth(health, 'perfect').health;
    assert.equal(health, 100);
  });
});

describe('healthFraction', () => {
  test('maps the bar onto 0–1 and clamps out-of-range input', () => {
    assert.equal(healthFraction(100), 1);
    assert.equal(healthFraction(0), 0);
    assert.equal(healthFraction(25), 0.25);
    assert.equal(healthFraction(-10), 0);
    assert.equal(healthFraction(140), 1);
  });
});
