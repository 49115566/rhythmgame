/**
 * The module store — phase 3, milestone 7.
 *
 * Four claims, and they are the four ways the pause menu and the results handoff can go
 * wrong: a per-frame publish must not wake a screen (so `publish` notifies only on a real
 * change), a second handoff must not overwrite the card the player is reading (so
 * `recordResult` keeps the first), a command must not run twice (so `take` consumes), and
 * a screen entered directly must be able to tell "no run" from "a run of zeroes" (so
 * `snapshot` is `null`, never a blank one).
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import { advanceTo, pause, start, type GameplayState } from '@/game/session';
import { LANE_ORDER, hitTargetCentre, laneById } from '@/game/geometry';
import type { NoteInstance } from '@/game/types';
import {
  beginRun,
  clear,
  clearResult,
  clearRun,
  issue,
  pending,
  publish,
  recordResult,
  recordReward,
  result,
  resultRun,
  reward,
  snapshot,
  subscribe,
  take,
} from '@/game/sessionStore';

/** A minimal run — the store reads only `config`, `status` and `health`. */
function run(overrides: Partial<Parameters<typeof start>[0]> = {}): GameplayState {
  return start({
    songId: 'neon-skyline',
    difficulty: 'expert',
    notes: [] as NoteInstance[],
    breakSection: null,
    ...overrides,
  });
}

/** One tap note, resolved the way `song.ts` resolves one. */
function note(index: number): NoteInstance {
  const lane = LANE_ORDER[index % LANE_ORDER.length];
  const geometry = laneById(lane);
  return {
    index,
    timeMs: 1000 + index * 400,
    lane,
    type: 'tap',
    geometry,
    target: hitTargetCentre(geometry),
  };
}

/** A card that is identifiable by its score, so "which one is stored" is answerable. */
function card(score: number) {
  return {
    songId: 'neon-skyline' as const,
    difficulty: 'expert' as const,
    score,
    accuracy: 1,
    grade: 'SS' as const,
    stamp: 'allPerfect' as const,
    judgementCounts: { perfect: 4, great: 0, good: 0, bad: 0, miss: 0 },
    maxCombo: 4,
    noteCount: 4,
    outcome: 'cleared' as const,
    finishedAtMs: 1,
  };
}

beforeEach(() => clear());

describe('publish', () => {
  test('notifies once for a real change, and not at all for a repeated frame', () => {
    let notifications = 0;
    const unsubscribe = subscribe(() => {
      notifications += 1;
    });

    const state = run();
    publish(state);
    assert.equal(notifications, 1);
    // The snapshot gained `reason` in phase 9, milestone 7 — the pause card's explanation of *why*
    // the run stopped, which this phase-3 assertion now carries as `null` because nothing has
    // paused it. The widening is that milestone's, and `reason` is described in `SessionSnapshot`'s
    // docstring: it travels with the run so a stale reason cannot outlive it via `clearRun`.
    assert.deepEqual(snapshot(), {
      songId: 'neon-skyline',
      difficulty: 'expert',
      status: 'countdown',
      health: 100,
      reason: null,
    });

    // The 60 Hz case: the same coarse view with a different `GameplayState` identity.
    // A new object per frame is exactly what the route produces, so this is the real
    // shape of the call, not a contrived one.
    publish({ ...state, songTimeMs: 16 });
    publish({ ...state, songTimeMs: 33 });
    assert.equal(notifications, 1, 'a per-frame publish must not wake a screen');

    unsubscribe();
  });

  test('notifies when the status changes, and when health crosses a whole point', () => {
    let notifications = 0;
    subscribe(() => {
      notifications += 1;
    });

    const state = run();
    publish(state);

    publish(pause(state));
    assert.equal(notifications, 2);
    assert.equal(snapshot()?.status, 'paused');

    publish({ ...state, health: 99.6 });
    assert.equal(notifications, 3, 'a rounded 100 → 100 is not a change');
    publish({ ...state, health: 99.4 });
    assert.equal(notifications, 4, '100 → 99 is');
    assert.equal(snapshot()?.health, 99);
  });

  test('the snapshot is the coarse view, never the run itself', () => {
    publish({ ...run(), songTimeMs: 1234, score: 999 });
    const published = snapshot();
    assert.ok(published !== null);
    assert.equal('songTimeMs' in published, false);
    assert.equal('score' in published, false);
  });
});

describe('recordResult', () => {
  test('keeps the first card and ignores later ones', () => {
    assert.equal(recordResult(card(100)), true, 'the first call is the handoff');
    assert.equal(recordResult(card(200)), false, 'a second handoff is not');
    assert.equal(result()?.score, 100, 'the card the player is reading is not overwritten');
  });

  test('a recorded card survives clearing the run, so /results can draw it', () => {
    recordResult(card(42));
    publish(run());
    clearRun();

    assert.equal(snapshot(), null, 'the run is gone');
    assert.equal(result()?.score, 42, 'the card is not');
  });

  test('a second run in one app session records its own card', () => {
    /*
     * The reported "the results screen only shows the results from the first song played since
     * app startup". The store's half of that is this round trip: the slot is cleared when a run
     * begins, so the next handoff is accepted rather than refused as a duplicate.
     *
     * Written before the fix because the store looked right: if this passes, the defect is in the
     * route wiring (a run that does not clear its own slot) rather than here, and the fix has to
     * make "first card of *this* run" true by construction instead of by mount order.
     */
    assert.equal(recordResult(card(100)), true, 'run one hands over');
    assert.equal(result()?.score, 100);

    clearResult();
    assert.equal(result(), null, 'a new run starts with an empty slot');

    assert.equal(recordResult(card(200)), true, 'run two hands over');
    assert.equal(result()?.score, 200, 'the second run’s card is the one Results draws');
  });

  test('a run token scopes the slot to one run, so a late handoff cannot land on the next', () => {
    /*
     * The robust fix for the same report: a run mints a token when it begins, and `recordResult`
     * takes that token. A handoff from a *previous* run — a late effect, a second navigation, a
     * card left from a run that never cleared — is refused because its token is stale, while the
     * current run's card is accepted whether or not anything cleared the slot in between.
     *
     * That is what makes "the first card of **this** run" true by construction rather than by the
     * order of two effects.
     */
    const first = beginRun();
    const second = beginRun();

    assert.equal(recordResult(card(100), first), false, 'a stale run’s handoff was accepted');
    assert.equal(result(), null, 'and it did not land in the slot');

    assert.equal(recordResult(card(200), second), true, 'the current run’s handoff is accepted');
    assert.equal(result()?.score, 200);

    assert.equal(recordResult(card(300), second), false, 'a second handoff from the same run is refused');
    assert.equal(result()?.score, 200, 'and does not overwrite the card being read');
  });

  test('the slot forgets its owner when the next run begins', () => {
    const token = beginRun();
    recordResult(card(7), token);
    assert.equal(resultRun(), token, 'the slot names the run its card belongs to');

    const next = beginRun();
    assert.notEqual(next, token, 'two runs must not share a token');
    assert.equal(result(), null, 'beginning a run retires the previous card');
    assert.equal(resultRun(), null, 'and the slot names no owner, because it holds no card');
  });
});

describe('the command slot', () => {
  test('a command is taken exactly once', () => {
    issue('restart');
    assert.equal(pending(), 'restart', 'it can be inspected without consuming it');

    assert.equal(take(), 'restart');
    assert.equal(take(), null, 'a second read finds nothing — the command cannot run twice');
    assert.equal(pending(), null);
  });

  test('an empty slot takes to null rather than throwing', () => {
    assert.equal(take(), null);
  });

  test('issuing again replaces an unconsumed command instead of queueing it', () => {
    issue('restart');
    issue('quit');
    assert.equal(take(), 'quit');
    assert.equal(take(), null, 'two taps mean the second command, not two commands');
  });

  test('issuing notifies subscribers', () => {
    let notifications = 0;
    subscribe(() => {
      notifications += 1;
    });
    issue('resume');
    assert.equal(notifications, 1);
  });
});

describe('clear and clearRun', () => {
  test('clearRun empties the run but leaves the card', () => {
    publish(run());
    recordResult(card(7));
    issue('quit');

    clearRun();
    assert.equal(snapshot(), null, '/pause must show its refusal, not a stale run');
    assert.equal(pending(), null, 'and a queued command does not outlive the run');
    assert.equal(result()?.score, 7);
  });

  test('clear empties everything', () => {
    publish(run());
    recordResult(card(7));
    issue('quit');

    clear();
    assert.equal(snapshot(), null);
    assert.equal(result(), null);
    assert.equal(pending(), null);
  });

  test('clear is idempotent and silent when there is nothing to clear', () => {
    let notifications = 0;
    subscribe(() => {
      notifications += 1;
    });
    clear();
    clear();
    assert.equal(notifications, 0);
  });
});

describe('a run that finishes', () => {
  test('the status reaches the snapshot when the reducer ends it', () => {
    // The store does not interpret the run: whatever `status` the reducer reaches is what
    // `/pause` sees. Playing → paused is the transition the menu is built on. The chart
    // needs a real note, or an empty one is vacuously "every note judged" and clears.
    const one = run({ notes: [note(0)] });
    const playing = advanceTo(one, 0);
    publish(playing);
    assert.equal(snapshot()?.status, 'playing');

    publish(pause(playing));
    assert.equal(snapshot()?.status, 'paused');
  });
});

/* -------------------------------------------------------------------------- */
/* The pause reason (phase 9, milestone 7)                                    */
/* -------------------------------------------------------------------------- */

describe('the pause reason travels with the run', () => {
  test('a publish carrying a reason reaches the snapshot and notifies once', () => {
    // The card's line comes from here, so the reason has to survive the coarse view. `publish` is
    // keyed on the run and the reason together: a *re-pause* of the same song at the same health
    // with a different cause is a change the card must redraw.
    let notifications = 0;
    subscribe(() => {
      notifications += 1;
    });

    const one = run({ notes: [note(0)] });
    const playing = advanceTo(one, 0);
    publish(playing);
    assert.equal(snapshot()?.reason, null, 'a playing run has no reason to give');

    publish(pause(playing), 'backgrounded');
    assert.equal(snapshot()?.status, 'paused');
    assert.equal(snapshot()?.reason, 'backgrounded');
    assert.equal(notifications, 2, 'the pause and its reason are one notification');
  });

  test('a repeated reason on a repeated frame does not notify', () => {
    // The 60 Hz rule still holds with the fifth field: the route publishes every frame with the
    // same reason, and the reason must not make each frame a change.
    const one = run({ notes: [note(0)] });
    const paused = pause(advanceTo(one, 0));
    publish(paused, 'interrupted');

    let notifications = 0;
    subscribe(() => {
      notifications += 1;
    });
    publish(paused, 'interrupted');
    publish({ ...paused, health: paused.health }, 'interrupted');
    assert.equal(notifications, 0);
  });

  test('a different reason while paused is a change', () => {
    const one = run({ notes: [note(0)] });
    const paused = pause(advanceTo(one, 0));
    publish(paused, 'interrupted');

    let notifications = 0;
    subscribe(() => {
      notifications += 1;
    });
    publish(paused, 'audio-stall');
    assert.equal(notifications, 1, 'a second cause for the same pause must redraw the card');
    assert.equal(snapshot()?.reason, 'audio-stall');
  });

  test('clearRun drops the reason with the run, so it cannot go stale', () => {
    // The whole reason the reason lives *in* the snapshot rather than beside it: `clearRun` replaces
    // the snapshot with `null`, so the next run cannot inherit this one's explanation.
    const one = run({ notes: [note(0)] });
    publish(pause(advanceTo(one, 0)), 'backgrounded');
    assert.equal(snapshot()?.reason, 'backgrounded');

    clearRun();
    assert.equal(snapshot(), null, 'the reason went with the run');

    publish(run());
    assert.equal(snapshot()?.reason, null, 'a new run starts with no reason');
  });
});

/* -------------------------------------------------------------------------- */
/* The reward slot (phase 7, milestone 3)                                     */
/* -------------------------------------------------------------------------- */

/** A `RunReward` that is identifiable by its level pair, so "which one is stored" is answerable. */
function paid(levelBefore: number) {
  return {
    coinsFromRun: 40,
    coinsFromMissions: 0,
    xpGained: 125,
    levelBefore,
    xpBefore: 450,
    levelAfter: levelBefore,
    xpAfter: 575,
    missionsCompleted: [],
  };
}

describe('the reward slot', () => {
  test('records the reward the run was paid, beside the card', () => {
    assert.equal(reward(), null, 'no run has been paid in a fresh session');

    recordResult(card(100));
    recordReward(paid(21));

    assert.equal(reward()?.levelBefore, 21);
    assert.equal(result()?.score, 100, 'the card is still there');
  });

  test('notifies once, so a screen showing coins wakes with the card', () => {
    let notifications = 0;
    subscribe(() => {
      notifications += 1;
    });
    recordReward(paid(21));
    assert.equal(notifications, 1);
  });

  test('a recorded reward survives clearing the run, so /rewards can draw it', () => {
    publish(run());
    recordResult(card(42));
    recordReward(paid(21));

    clearRun();
    assert.equal(snapshot(), null, 'the run is gone');
    assert.equal(reward()?.levelBefore, 21, 'the payout is not — Rewards is about to read it');
  });

  test('clear empties it with the card', () => {
    recordReward(paid(21));
    clear();
    assert.equal(reward(), null);
  });

  test('clear is silent when only a reward was held', () => {
    // `clear`'s `had` computation has to include the reward, or a test's `beforeEach` would leave
    // a slot behind and an empty clear would notify a subscriber that nothing changed.
    recordReward(paid(21));
    clear();

    let notifications = 0;
    subscribe(() => {
      notifications += 1;
    });
    clear();
    assert.equal(notifications, 0);
  });
});

describe('clearResult', () => {
  test('drops the card and the reward, and the next handoff records again', () => {
    recordResult(card(100));
    recordReward(paid(21));

    clearResult();
    assert.equal(result(), null, 'a second run must not find the first run’s card');
    assert.equal(reward(), null);

    assert.equal(recordResult(card(200)), true, 'so the next run is the handoff again');
    assert.equal(result()?.score, 200);
  });

  test('is silent when there is nothing to drop', () => {
    let notifications = 0;
    subscribe(() => {
      notifications += 1;
    });
    clearResult();
    clearResult();
    assert.equal(notifications, 0);
  });
});
