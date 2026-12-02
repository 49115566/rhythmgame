/**
 * The three daily missions — phase 6, milestone 2.
 *
 * One file beyond the milestone's declared list, on the precedent `sessionStore.ts`, `handoff.ts`
 * and `countdown.ts` set: `advanceFrom` is the only piece of logic in the six state modules with no
 * other test, and shipping an untested seam for phase 7 to redefine is worse than one extra file.
 *
 * The claims: the first-launch set has **exactly one** mission checked and it is the one named
 * constant (not a bare `1` buried in a function); `advanceFrom` is pure; it clamps at the target, so
 * a completed mission cannot draw `3 / 2`; and it never un-completes a mission, which is what keeps
 * phase 7's coin award from firing twice.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  MISSION_CATALOGUE,
  MISSION_CHECKED_AT_FIRST_LAUNCH,
  MISSION_IDS,
  advanceFrom,
  completedCount,
  initialMissions,
  type MissionProgressEvent,
  type MissionState,
} from '@/state/missions';

/** An event that moves nothing — the baseline every partial event is a delta from. */
const NOTHING: MissionProgressEvent = { cleared: false, notesHit: 0, coinsEarned: 0 };

function mission(missions: readonly MissionState[], id: string): MissionState {
  const found = missions.find(candidate => candidate.id === id);
  assert.ok(found !== undefined, `no mission ${id}`);
  return found;
}

/* -------------------------------------------------------------------------- */
/* The first-launch set                                                       */
/* -------------------------------------------------------------------------- */

describe('the first-launch missions', () => {
  test('three missions, in §3.5’s order and with its texts', () => {
    const missions = initialMissions();
    assert.equal(missions.length, 3);
    assert.deepEqual(
      missions.map(m => m.id),
      [...MISSION_IDS],
    );
    assert.deepEqual(
      missions.map(m => m.label),
      ['Clear 2 songs', 'Hit 1,000 notes', 'Earn 500 coins'],
    );
    assert.deepEqual(
      missions.map(m => m.target),
      [2, 1000, 500],
    );
  });

  test('exactly one is checked, and it is the named one', () => {
    const missions = initialMissions();
    assert.equal(completedCount(missions), 1);
    assert.equal(MISSION_CHECKED_AT_FIRST_LAUNCH, 'hit-notes');

    const checked = missions.filter(m => m.complete);
    assert.deepEqual(
      checked.map(m => m.id),
      ['hit-notes'],
    );
    // A ticked mission draws its target, not `0 / 1000`.
    assert.equal(checked[0]?.progress, checked[0]?.target);
    for (const unfinished of missions.filter(m => !m.complete)) {
      assert.equal(unfinished.progress, 0, `${unfinished.id} starts partly done`);
    }
  });

  test('every catalogue entry has an id, a label, a positive target and a coin reward', () => {
    for (const id of MISSION_IDS) {
      const entry = MISSION_CATALOGUE[id];
      assert.equal(entry.id, id);
      assert.ok(entry.label.length > 0);
      assert.ok(!entry.label.includes('['), `${id}'s label contains a bracket`);
      assert.ok(Number.isInteger(entry.target) && entry.target > 0, `${id}'s target`);
      assert.ok(Number.isInteger(entry.rewardCoins) && entry.rewardCoins > 0, `${id}'s reward`);
    }
  });

  test('each call hands back fresh objects', () => {
    const first = initialMissions();
    const second = initialMissions();
    assert.notEqual(first, second);
    assert.notEqual(first[0], second[0]);
    assert.deepEqual(first, second);
  });
});

/* -------------------------------------------------------------------------- */
/* advanceFrom                                                                */
/* -------------------------------------------------------------------------- */

describe('advanceFrom', () => {
  test('is pure — the input missions are untouched', () => {
    const before = initialMissions();
    const snapshot = JSON.stringify(before);
    advanceFrom(before, { cleared: true, notesHit: 500, coinsEarned: 200 });
    assert.equal(JSON.stringify(before), snapshot, 'advanceFrom mutated its input');
  });

  test('a cleared run advances "clear 2 songs" by exactly one', () => {
    const before = initialMissions();
    const after = advanceFrom(before, { ...NOTHING, cleared: true });
    assert.equal(mission(after, 'clear-songs').progress, 1);
    assert.equal(mission(after, 'clear-songs').complete, false);

    const again = advanceFrom(after, { ...NOTHING, cleared: true });
    assert.equal(mission(again, 'clear-songs').progress, 2);
    assert.equal(mission(again, 'clear-songs').complete, true);
  });

  test('a failed run does not advance "clear 2 songs"', () => {
    const after = advanceFrom(initialMissions(), { ...NOTHING, notesHit: 40 });
    assert.equal(mission(after, 'clear-songs').progress, 0);
    assert.equal(mission(after, 'clear-songs').complete, false);
    // The notes it *did* hit still count toward "hit 1,000 notes", which is already complete.
    assert.equal(mission(after, 'hit-notes').progress, 1000);
  });

  test('notes hit and coins earned accumulate on their own counters', () => {
    const after = advanceFrom(initialMissions(), {
      cleared: false,
      notesHit: 37,
      coinsEarned: 12,
    });
    // "Hit 1,000 notes" already starts complete, so it does not move — the clamp direction.
    assert.equal(mission(after, 'hit-notes').progress, 1000);
    assert.equal(mission(after, 'earn-coins').progress, 12);
  });

  test('a completed mission does not move, and never un-completes', () => {
    const before = initialMissions();
    const after = advanceFrom(before, { cleared: true, notesHit: -50, coinsEarned: 0 });

    const hitNotes = mission(after, 'hit-notes');
    assert.equal(hitNotes.progress, 1000, 'a complete mission moved');
    assert.equal(hitNotes.complete, true);
    // The same object, so the store's identity check can tell "nothing moved" from "it moved".
    assert.equal(hitNotes, mission(before, 'hit-notes'));

    // Negative inputs are refused rather than run backwards.
    assert.equal(mission(after, 'clear-songs').progress, 1);
  });

  test('progress clamps at the target, so nothing can draw 3 / 2', () => {
    let missions = initialMissions();
    for (let run = 0; run < 5; run += 1) {
      missions = advanceFrom(missions, { cleared: true, notesHit: 400, coinsEarned: 400 });
    }
    assert.equal(mission(missions, 'clear-songs').progress, 2);
    assert.equal(mission(missions, 'earn-coins').progress, 500);
    for (const m of missions) {
      assert.ok(m.progress <= m.target, `${m.id} progressed past its target`);
      assert.equal(m.complete, m.progress >= m.target);
    }
  });

  test('a fractional or non-finite count is rounded, not stored', () => {
    const after = advanceFrom(initialMissions(), {
      cleared: false,
      notesHit: 12.6,
      coinsEarned: Number.NaN,
    });
    assert.equal(mission(after, 'earn-coins').progress, 0);
    assert.ok(Number.isInteger(mission(after, 'earn-coins').progress));
  });

  test('an event that moves nothing returns every mission unchanged', () => {
    const before = initialMissions();
    const after = advanceFrom(before, NOTHING);
    assert.equal(after.length, before.length);
    after.forEach((m, index) => assert.equal(m, before[index], `${m.id} was rebuilt for no reason`));
  });
});

/* -------------------------------------------------------------------------- */
/* The phase boundary                                                         */
/* -------------------------------------------------------------------------- */

describe('the phase 6 / phase 7 boundary', () => {
  test('nothing in src/state/ calls advanceFrom except the store’s exported seam', async () => {
    // The plan's phase boundary, checkable: missions advance "from real play", which phase 6 does
    // not have. `missions.ts` defines it and `store.recordMissionProgress` exposes it; no screen, no
    // route and no gameplay module calls either in this phase.
    const { readdirSync, readFileSync } = await import('node:fs');
    const { fileURLToPath } = await import('node:url');
    const directory = fileURLToPath(new URL('.', import.meta.url));

    const callers: string[] = [];
    for (const entry of readdirSync(directory)) {
      if (!entry.endsWith('.ts') || entry.endsWith('.test.ts')) continue;
      if (entry === 'missions.ts' || entry === 'store.ts') continue;
      const source = readFileSync(`${directory}${entry}`, 'utf8');
      if (/advanceFrom|recordMissionProgress/.test(source)) callers.push(entry);
    }
    assert.deepEqual(callers, [], `phase-6 modules already call the phase-7 seam: ${callers}`);
  });
});
