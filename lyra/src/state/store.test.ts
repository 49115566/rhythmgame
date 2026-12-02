/**
 * The module store — phase 6, milestone 2.
 *
 * `sessionStore.test.ts` is this file's model: a `beforeEach` that resets the singleton, a subscriber
 * that only **counts** notifications, and one test per way the store can go wrong. The claims here
 * are the plan's verification row for this milestone — "one notify per changed field and **none** for
 * a re-set to the same value" — plus the three things a screen would display if they were wrong:
 *
 * - the first snapshot is the sketch (10,123 / LV 21 / Default / one mission checked / the eight
 *   settings defaults);
 * - a refresh at 60 Hz re-renders nothing, because a set to the value already held notifies zero
 *   times — including a set that *clamps* to the value already held;
 * - `resetToFirstLaunch()` restores all of it after a purchase, two equips and a settings change, and
 *   notifies exactly once.
 *
 * And the claim the whole milestone's Node-testability rests on: no file in `src/state/` imports
 * React, React Native, Skia or the asset registry.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, test } from 'node:test';

import { SONG_IDS } from '@/assets/types';
import { INITIAL_OWNED_PARTNERS, INITIAL_OWNED_SKINS } from '@/state/cosmetics';
import { LEVEL_XP_SPAN } from '@/state/profile';
import { coinsFor, xpFor } from '@/state/reward';
import { BGM_VOLUME_DEFAULT, NOTE_SPEED_MAX, initialSettings } from '@/state/settings';
import { completedCount, dayKeyOf } from '@/state/missions';
import {
  SAVE_SCHEMA_VERSION,
  bumpSettingValue,
  completeRun,
  equipItem,
  hydrateFrom,
  purchaseItem,
  recordMissionProgress,
  resetToFirstLaunch,
  saveData,
  setSetting,
  settingText,
  snapshot,
  subscribe,
} from '@/state/store';
import type { GameplayResult } from '@/game/types';

beforeEach(() => resetToFirstLaunch());

/** Subscribe and count. Returns the count holder and the unsubscribe. */
function counted(): { get: () => number; stop: () => void } {
  let notifications = 0;
  const stop = subscribe(() => {
    notifications += 1;
  });
  return { get: () => notifications, stop };
}

/* -------------------------------------------------------------------------- */
/* The first snapshot                                                         */
/* -------------------------------------------------------------------------- */

describe('the first snapshot', () => {
  test('is §3.5’s sketch, in one object', () => {
    const state = snapshot();

    assert.equal(state.profile.coins, 10123);
    assert.equal(state.profile.level, 21);
    assert.deepEqual([...state.profile.ownedSkins], [...INITIAL_OWNED_SKINS]);
    assert.deepEqual([...state.profile.ownedPartners], [...INITIAL_OWNED_PARTNERS]);
    assert.deepEqual(state.profile.equipped, { skin: 'default', partner: 'mascot' });

    assert.deepEqual(state.settings, initialSettings());
    assert.equal(completedCount(state.missions), 1);
  });

  test('is stable by identity until something changes — what useSyncExternalStore needs', () => {
    const first = snapshot();
    assert.equal(snapshot(), first);
    setSetting('bgmVolume', 40);
    assert.notEqual(snapshot(), first);
    assert.equal(snapshot(), snapshot());
  });

  test('is frozen, so a route cannot quietly buy a skin with a push', () => {
    const state = snapshot();
    assert.ok(Object.isFrozen(state));
    assert.ok(Object.isFrozen(state.profile));
    assert.ok(Object.isFrozen(state.profile.ownedSkins));
    assert.ok(Object.isFrozen(state.profile.ownedPartners));
    assert.ok(Object.isFrozen(state.profile.equipped));
    assert.ok(Object.isFrozen(state.profile.bests));
    assert.ok(Object.isFrozen(state.profile.bests['neon-skyline']));
    assert.ok(Object.isFrozen(state.settings));
    assert.ok(Object.isFrozen(state.missions));
    assert.ok(Object.isFrozen(state.missions[0]));

    assert.throws(() => {
      (state.profile.ownedSkins as string[]).push('pastel');
    }, TypeError);
    assert.throws(() => {
      (state.settings as { bgmVolume: number }).bgmVolume = 0;
    }, TypeError);
    assert.equal(state.profile.ownedSkins.length, 2, 'the frozen array grew anyway');
  });
});

/* -------------------------------------------------------------------------- */
/* Notifications                                                              */
/* -------------------------------------------------------------------------- */

describe('notifications', () => {
  test('one per changed setting, and zero for a re-set to the same value', () => {
    const counter = counted();

    setSetting('bgmVolume', 40);
    assert.equal(counter.get(), 1);

    // The 60 Hz case: a drag that reports the value it already has must be free.
    setSetting('bgmVolume', 40);
    setSetting('bgmVolume', 40);
    assert.equal(counter.get(), 1, 'a re-set to the same value notified');

    setSetting('bgmVolume', 41);
    assert.equal(counter.get(), 2);
    counter.stop();
  });

  test('a re-set that *clamps* to the value already held is also free', () => {
    // The subtle one: `noteSpeed` is capped at 20, so setting 25 then 30 asks for two different
    // numbers that are the same value. A store that compared inputs rather than stored values would
    // notify twice; this one notifies once.
    const counter = counted();

    setSetting('noteSpeed', 25);
    assert.equal(snapshot().settings.noteSpeed, NOTE_SPEED_MAX);
    assert.equal(counter.get(), 1);

    setSetting('noteSpeed', 30);
    assert.equal(snapshot().settings.noteSpeed, NOTE_SPEED_MAX);
    assert.equal(counter.get(), 1, 'a clamped re-set notified');
    counter.stop();
  });

  test('a step at the end of a row’s range notifies nothing', () => {
    setSetting('noteSpeed', NOTE_SPEED_MAX);
    const counter = counted();

    bumpSettingValue('noteSpeed', 1);
    assert.equal(snapshot().settings.noteSpeed, NOTE_SPEED_MAX);
    assert.equal(counter.get(), 0, 'a press past the ceiling notified');

    bumpSettingValue('noteSpeed', -1);
    assert.equal(snapshot().settings.noteSpeed, 19.9);
    assert.equal(counter.get(), 1);
    counter.stop();
  });

  test('a bump moves one step of the row’s own size', () => {
    bumpSettingValue('brightness', -1);
    assert.equal(snapshot().settings.brightness, 40);
    bumpSettingValue('bgmVolume', -1);
    assert.equal(snapshot().settings.bgmVolume, BGM_VOLUME_DEFAULT - 1);
    bumpSettingValue('offsetMs', 1);
    assert.equal(snapshot().settings.offsetMs, 0.1);
    assert.equal(settingText('offsetMs'), '0.1');
    assert.equal(settingText('noteSpeed'), '11.0');
    assert.equal(settingText('tapSounds'), 'On');
  });

  test('one per purchase, and the store’s coins are the outcome’s coinsAfter', () => {
    const counter = counted();
    const outcome = purchaseItem('pastel');

    assert.equal(outcome.kind, 'purchased');
    assert.ok(outcome.kind === 'purchased');
    assert.equal(snapshot().profile.coins, outcome.coinsAfter);
    assert.equal(snapshot().profile.coins, 5123);
    assert.equal(counter.get(), 1);
    counter.stop();
  });

  test('a refused purchase notifies nothing and leaves the balance alone', () => {
    purchaseItem('pastel');
    purchaseItem('tropical');
    assert.equal(snapshot().profile.coins, 123);

    const counter = counted();
    const insufficient = purchaseItem('partner-one');
    const secondPastel = purchaseItem('pastel');
    const soldOut = purchaseItem('primary');
    const unknown = purchaseItem('banana');

    assert.equal(insufficient.kind, 'insufficient');
    assert.equal(secondPastel.kind, 'already-owned');
    assert.equal(soldOut.kind, 'sold-out');
    assert.equal(unknown.kind, 'unknown-item');
    assert.equal(counter.get(), 0, 'a refusal notified');
    assert.equal(snapshot().profile.coins, 123);
    counter.stop();
  });

  test('one per equip that changes something, and none for a re-equip', () => {
    purchaseItem('pastel');
    const counter = counted();

    const first = equipItem('skin', 'pastel');
    assert.ok(first.ok);
    assert.equal(snapshot().profile.equipped.skin, 'pastel');
    assert.equal(counter.get(), 1);

    const again = equipItem('skin', 'pastel');
    assert.ok(again.ok);
    assert.equal(counter.get(), 1, 're-equipping the equipped skin notified');

    const refused = equipItem('skin', 'tropical');
    assert.equal(refused.ok, false);
    assert.equal(counter.get(), 1, 'a refused equip notified');
    counter.stop();
  });

  test('unsubscribe silences the listener', () => {
    let notifications = 0;
    const stop = subscribe(() => {
      notifications += 1;
    });
    setSetting('brightness', 60);
    assert.equal(notifications, 1);

    stop();
    setSetting('brightness', 70);
    purchaseItem('pastel');
    assert.equal(notifications, 1);
  });

  test('a second subscriber is independent, and unsubscribing one leaves the other', () => {
    let first = 0;
    let second = 0;
    const stopFirst = subscribe(() => {
      first += 1;
    });
    subscribe(() => {
      second += 1;
    });

    setSetting('sfxVolume', 50);
    assert.equal(first, 1);
    assert.equal(second, 1);

    stopFirst();
    setSetting('sfxVolume', 51);
    assert.equal(first, 1);
    assert.equal(second, 2);
  });
});

/* -------------------------------------------------------------------------- */
/* Structural sharing                                                         */
/* -------------------------------------------------------------------------- */

describe('structural sharing', () => {
  test('a settings change leaves the profile and missions by identity', () => {
    const before = snapshot();
    setSetting('brightness', 30);
    const after = snapshot();

    assert.notEqual(after, before);
    assert.notEqual(after.settings, before.settings);
    assert.equal(after.profile, before.profile, 'a settings change replaced the profile');
    assert.equal(after.missions, before.missions, 'a settings change replaced the missions');
  });

  test('a purchase leaves the settings and missions by identity', () => {
    const before = snapshot();
    purchaseItem('pastel');
    const after = snapshot();

    assert.equal(after.settings, before.settings);
    assert.equal(after.missions, before.missions);
    assert.notEqual(after.profile, before.profile);
    // And the untouched parts of the profile are shared, not rebuilt.
    assert.equal(after.profile.equipped, before.profile.equipped);
    assert.equal(after.profile.bests, before.profile.bests);
    assert.equal(after.profile.ownedPartners, before.profile.ownedPartners);
  });

  test('a setting set to an invalid type is refused loudly rather than coerced', () => {
    // A slider wired to the wrong row is a screen bug; a silent coercion would hide it.
    assert.throws(
      () => setSetting('tapSounds', 1 as unknown as boolean),
      /takes a boolean/,
    );
    assert.throws(
      () => setSetting('brightness', '50' as unknown as number),
      /takes a finite number/,
    );
    assert.throws(
      () => setSetting('brightness', Number.NaN),
      /takes a finite number/,
    );
    assert.equal(snapshot().settings.brightness, 50, 'a refused set changed the store');
  });
});

/* -------------------------------------------------------------------------- */
/* Reset                                                                      */
/* -------------------------------------------------------------------------- */

describe('resetToFirstLaunch', () => {
  test('restores the sketch after a purchase, two equips and a settings change', () => {
    purchaseItem('pastel');
    equipItem('skin', 'pastel');
    equipItem('partner', 'mascot');
    setSetting('bgmVolume', 12);
    setSetting('noteSpeed', 4);

    // The state really did move.
    assert.equal(snapshot().profile.coins, 5123);
    assert.equal(snapshot().settings.bgmVolume, 12);

    resetToFirstLaunch();

    const state = snapshot();
    assert.equal(state.profile.coins, 10123);
    assert.equal(state.profile.level, 21);
    assert.deepEqual([...state.profile.ownedSkins], [...INITIAL_OWNED_SKINS]);
    assert.deepEqual(state.profile.equipped, { skin: 'default', partner: 'mascot' });
    assert.deepEqual(state.settings, initialSettings());
    assert.equal(completedCount(state.missions), 1);
  });

  test('notifies exactly once, whatever the reset undid', () => {
    purchaseItem('pastel');
    setSetting('bgmVolume', 12);
    const counter = counted();

    resetToFirstLaunch();
    assert.equal(counter.get(), 1);

    // A second reset also notifies: the caller is "wipe my data", and a no-op would leave the delete
    // chain's last screen unable to say the wipe happened.
    resetToFirstLaunch();
    assert.equal(counter.get(), 2);
    counter.stop();
  });

  test('hands out new objects, so nothing kept from before the reset is the new state', () => {
    const before = snapshot();
    resetToFirstLaunch();
    const after = snapshot();

    assert.notEqual(after, before);
    assert.notEqual(after.profile, before.profile);
    assert.notEqual(after.profile.ownedSkins, before.profile.ownedSkins);
    assert.deepEqual(after, before);
  });
});

/* -------------------------------------------------------------------------- */
/* The phase-7 seams                                                          */
/* -------------------------------------------------------------------------- */

describe('the phase-7 seams', () => {
  test('recordMissionProgress moves the counters and notifies once', () => {
    setSetting('brightness', 50); // no-op, so the counter starts from a quiet store
    const counter = counted();

    recordMissionProgress({ cleared: true, notesHit: 0, coinsEarned: 10 });
    assert.equal(snapshot().missions.find(m => m.id === 'clear-songs')?.progress, 1);
    assert.equal(counter.get(), 1);

    // An event that moves nothing notifies nothing — `advanceFrom` returns the same objects.
    recordMissionProgress({ cleared: false, notesHit: 0, coinsEarned: 0 });
    assert.equal(counter.get(), 1);
    counter.stop();
  });

  test('saveData is JSON-round-trippable and versioned', () => {
    purchaseItem('pastel');
    setSetting('offsetMs', -12.4);

    const save = saveData();
    assert.equal(save.saveSchemaVersion, SAVE_SCHEMA_VERSION);
    // **2** since phase 7's milestone 6, because `SaveData` gained `missionsDay` (decision 8). The
    // bump is deliberate, not a regression: `src/persistence/save.ts#migrate` reads a version-1
    // payload and fills today's key in, and `save.test.ts` drives that path.
    assert.equal(save.saveSchemaVersion, 2);

    const roundTripped = JSON.parse(JSON.stringify(save)) as typeof save;
    assert.deepEqual(roundTripped.profile.coins, 5123);
    assert.deepEqual(roundTripped.settings.offsetMs, -12.4);
    assert.deepEqual(roundTripped.missions, JSON.parse(JSON.stringify(save.missions)));
    assert.equal(roundTripped.missionsDay, save.missionsDay);
    assert.ok(Object.isFrozen(save));
  });
});

/* -------------------------------------------------------------------------- */
/* The Node-testability claim                                                 */
/* -------------------------------------------------------------------------- */

describe('src/state stays importable by node --test', () => {
  test('no module imports React, React Native, Skia, expo, or the asset registry', () => {
    // The claim the whole milestone rests on: `tsx --test` loads these files, so a single
    // `import 'react-native'` anywhere in `src/state/` would break every test above at load time.
    // Asserted rather than assumed, the way `session.test.ts` and `playfield.test.ts` do it.
    const directory = fileURLToPath(new URL('.', import.meta.url));
    const files = readdirSync(directory).filter(
      entry => entry.endsWith('.ts') && !entry.endsWith('.test.ts'),
    );
    assert.ok(files.length >= 6, `the scan found only ${files.length} modules`);

    for (const file of files) {
      const source = readFileSync(`${directory}${file}`, 'utf8');
      const specifiers = Array.from(source.matchAll(/^import\s.+?from\s+'([^']+)';$/gms)).map(
        match => match[1],
      );
      for (const specifier of specifiers) {
        assert.ok(
          !/^(react|react-native|@shopify\/react-native-skia|expo-|@react-native)/.test(specifier),
          `${file} imports ${specifier}; it must stay importable by node --test`,
        );
        assert.ok(
          !/assets\/registry/.test(specifier),
          `${file} reaches the asset registry, which require()s .png/.m4a`,
        );
      }
    }
  });

  test('nothing in src/state persists anything — no AsyncStorage, no storage at all', () => {
    // Persistence is phase 7's, and a store that started writing would land it without the
    // migration question. `resetToFirstLaunch()` is the seam; this is what keeps it the only one.
    //
    // **This claim survived phase 7's milestone 6 unchanged, and that is the point.** Persistence
    // landed in `src/persistence/` — the adapter imports the native module there, and the policy
    // (`save.ts`) calls `hydrateFrom` rather than the other way round. So this scan needs no
    // exception for the milestone that added persistence, which is the strongest form the claim
    // could take.
    //
    // The scan looks for *imports* of a storage module and for a storage *call*, not for the word:
    // `store.ts`'s header names `AsyncStorage` precisely to say it is not used, and a test that
    // forbade the word would forbid explaining the boundary.
    const directory = fileURLToPath(new URL('.', import.meta.url));
    for (const file of readdirSync(directory).filter(entry => entry.endsWith('.ts'))) {
      const source = readFileSync(`${directory}${file}`, 'utf8');
      const specifiers = Array.from(source.matchAll(/^import\s.+?from\s+'([^']+)';$/gms)).map(
        match => match[1],
      );
      for (const specifier of specifiers) {
        assert.ok(
          !/async-storage|expo-file-system|expo-sqlite/.test(specifier),
          `${file} imports ${specifier}; persistence is phase 7's`,
        );
      }
      assert.ok(
        !/\b(localStorage|sessionStorage)\.\w+\(|\bAsyncStorage\.\w+\(/.test(source),
        `${file} calls a storage API; persistence is phase 7's`,
      );
    }
  });

  test('the bests table is total over SONG_IDS with every slot empty', () => {
    const bests = snapshot().profile.bests;
    assert.deepEqual(Object.keys(bests).sort(), [...SONG_IDS].sort());
    for (const song of SONG_IDS) {
      assert.deepEqual(Object.keys(bests[song]).sort(), ['easy', 'expert', 'hard', 'normal']);
      for (const best of Object.values(bests[song])) assert.equal(best, null);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* A finished run's payout (phase 7, milestone 3)                             */
/* -------------------------------------------------------------------------- */

/**
 * A finished run's card, in the shape `session.result()` produces.
 *
 * `noteCount` is derived from the judgement counts unless a test gives it, so every fixture here
 * satisfies the invariant `types.ts#GameplayResult` states (the five counts sum to `noteCount`) and
 * no test can fail for a reason it was not written about. `finishedAtMs` is a parameter because the
 * store's idempotence rule keys on it: two cards that differ only in their stamp are two runs.
 */
function runCard(overrides: Partial<GameplayResult> = {}): GameplayResult {
  const judgementCounts = overrides.judgementCounts ?? {
    perfect: 400,
    great: 50,
    good: 30,
    bad: 15,
    miss: 5,
  };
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
    noteCount:
      overrides.noteCount ??
      Object.values(judgementCounts).reduce((sum, count) => sum + count, 0),
  };
}

/** The `clear-songs` counter, which is the mission a single run can move but not complete. */
function clearSongs() {
  return snapshot().missions.find(mission => mission.id === 'clear-songs');
}

/** The `earn-coins` counter. */
function earnCoins() {
  return snapshot().missions.find(mission => mission.id === 'earn-coins');
}

describe("completeRun pays a finished run", () => {
  test('pays the run’s coins and XP, and says what it paid', () => {
    const before = snapshot().profile;
    const reward = completeRun(runCard());

    assert.equal(reward.coinsFromRun, coinsFor(runCard()));
    assert.equal(reward.xpGained, xpFor(runCard()));
    assert.equal(reward.coinsFromMissions, 0, 'nothing was within one run of its target');
    assert.deepEqual([...reward.missionsCompleted], []);
    assert.equal(reward.levelBefore, before.level);
    assert.equal(reward.xpBefore, before.xp);

    const after = snapshot().profile;
    assert.equal(after.coins, before.coins + reward.coinsFromRun + reward.coinsFromMissions);
    assert.equal(after.level, reward.levelAfter);
    assert.equal(after.xp, reward.xpAfter);
    // The bar animates from the reward, so the reward must land where the profile did.
    assert.equal(after.level + after.xp / LEVEL_XP_SPAN, reward.levelAfter + reward.xpAfter / LEVEL_XP_SPAN);
  });

  test('pays once for one card, however many times it is presented', () => {
    const card = runCard();
    const first = completeRun(card);
    const coins = snapshot().profile.coins;

    const counter = counted();
    const again = completeRun(card);
    assert.equal(again, first, 'a repeat returns the remembered reward, not a new one');
    assert.equal(snapshot().profile.coins, coins, 'a repeat pays nothing');
    assert.equal(counter.get(), 0, 'and notifies nothing');
    counter.stop();
  });

  test('a second, distinct run pays again', () => {
    completeRun(runCard({ finishedAtMs: 1_700_000_000_001 }));
    const afterFirst = snapshot().profile.coins;

    const second = completeRun(runCard({ finishedAtMs: 1_700_000_000_002 }));
    // The second clear also completes `clear-songs`, so both halves are part of what it pays —
    // the point here is that a new stamp pays at all, which a remembered-reward bug would fail.
    assert.equal(second.coinsFromMissions, 100);
    assert.equal(
      snapshot().profile.coins,
      afterFirst + second.coinsFromRun + second.coinsFromMissions,
    );
  });

  test('notifies exactly once per run', () => {
    const counter = counted();
    completeRun(runCard());
    assert.equal(counter.get(), 1);
    counter.stop();
  });

  test('leaves the settings alone, by identity', () => {
    const settings = snapshot().settings;
    completeRun(runCard());
    assert.equal(snapshot().settings, settings);
  });
});

describe('completeRun and the missions', () => {
  test('the mission a run starts does not pay until it completes', () => {
    const reward = completeRun(runCard());
    assert.equal(clearSongs()?.progress, 1, 'one clear of two');
    assert.equal(clearSongs()?.complete, false);
    assert.equal(reward.coinsFromMissions, 0);
  });

  test('a mission that flips pays exactly its rewardCoins and is named in the reward', () => {
    completeRun(runCard({ finishedAtMs: 1_700_000_000_001 }));
    assert.equal(clearSongs()?.progress, 1);

    const counter = counted();
    const reward = completeRun(runCard({ finishedAtMs: 1_700_000_000_002 }));

    assert.equal(clearSongs()?.complete, true, 'the second clear completes it');
    assert.deepEqual([...reward.missionsCompleted], ['clear-songs']);
    assert.equal(reward.coinsFromMissions, 100);
    assert.equal(counter.get(), 1, 'the counters and the payout arrive in one notification');
    counter.stop();
  });

  test('the pre-ticked mission never pays, however many notes are hit', () => {
    // `hit-notes` starts complete — "one mission checked" is §3.5's first-launch state — and a
    // completion that has already been drawn must not be paid for by the first run that plays.
    const reward = completeRun(
      runCard({
        judgementCounts: { perfect: 1200, great: 0, good: 0, bad: 0, miss: 0 },
        noteCount: 1200,
      }),
    );

    assert.deepEqual([...reward.missionsCompleted], [], 'a pre-ticked mission is not a completion');
    assert.equal(reward.coinsFromMissions, 0);
    assert.equal(
      snapshot().missions.find(mission => mission.id === 'hit-notes')?.progress,
      1000,
      'and its counter stays at the target rather than running past it',
    );
  });

  test('a mission’s own payout is never fed back into the earn-coins counter', () => {
    // The tail-chasing bug decision 4 names: 100-coin payouts counted toward a 500-coin target.
    // The setup makes the two answers differ — correct is 300 + 40 = 340, a feedback bug would
    // read 300 + 40 + 100 = 440 — so this is not a test that passes either way.
    recordMissionProgress({ cleared: true, notesHit: 0, coinsEarned: 0 });
    recordMissionProgress({ cleared: false, notesHit: 0, coinsEarned: 300 });
    assert.equal(clearSongs()?.progress, 1);
    assert.equal(earnCoins()?.progress, 300);

    const reward = completeRun(runCard({ finishedAtMs: 1_700_000_000_003 }));

    assert.equal(reward.coinsFromRun, 40);
    assert.equal(reward.coinsFromMissions, 100, 'clear-songs completed on this run');
    assert.equal(earnCoins()?.progress, 340, 'the counter saw the run’s 40 coins, not the payout');
  });

  test('a run that completes nothing adds no mission coins', () => {
    const reward = completeRun(runCard());
    assert.equal(reward.coinsFromMissions, 0);
    assert.deepEqual([...reward.missionsCompleted], []);
  });
});

describe('completeRun and the bests', () => {
  test('a cleared run writes a best, and playCount counts it', () => {
    completeRun(runCard({ score: 900000, grade: 'A' }));
    const best = snapshot().profile.bests['neon-skyline'].expert;

    assert.deepEqual(
      { score: best?.score, grade: best?.grade, accuracy: best?.accuracy, playCount: best?.playCount },
      { score: 900000, grade: 'A', accuracy: 0.942, playCount: 1 },
    );
  });

  test('a lower-scoring later clear does not overwrite the best, but does count', () => {
    completeRun(runCard({ score: 900000, finishedAtMs: 1_700_000_000_001 }));
    completeRun(runCard({ score: 100, grade: 'D', finishedAtMs: 1_700_000_000_002 }));

    const best = snapshot().profile.bests['neon-skyline'].expert;
    assert.equal(best?.score, 900000);
    assert.equal(best?.grade, 'A', 'the grade travels with the score it belongs to');
    assert.equal(best?.accuracy, 0.942);
    assert.equal(best?.playCount, 2, 'a run that was not a best is still a play');
  });

  test('a failed run on a tier with no record writes nothing and moves nothing', () => {
    const before = snapshot().profile;
    const counter = counted();

    const reward = completeRun(runCard({ outcome: 'failed', grade: 'F', stamp: 'failed' }));

    assert.equal(reward.coinsFromRun, 0);
    assert.equal(reward.xpGained, 0);
    assert.equal(snapshot().profile.bests['neon-skyline'].expert, null, 'nothing to record');
    assert.equal(snapshot().profile.coins, before.coins);
    assert.equal(snapshot().profile.level, before.level);
    assert.equal(snapshot().profile.xp, before.xp);
    assert.equal(snapshot().profile, before, 'and the profile is the same object, so a failed first run is not an edit');
    assert.equal(counter.get(), 0, 'so it notifies nothing either');
    counter.stop();
  });

  test('a failed run on a tier with a record counts the play and keeps the best', () => {
    completeRun(runCard({ score: 900000 }));
    const reward = completeRun(
      runCard({ outcome: 'failed', grade: 'F', stamp: 'failed', finishedAtMs: 1_700_000_000_004 }),
    );

    assert.equal(reward.coinsFromRun, 0);
    const best = snapshot().profile.bests['neon-skyline'].expert;
    assert.equal(best?.score, 900000);
    assert.equal(best?.playCount, 2);
  });

  test('the new best is frozen, like every other leaf of the snapshot', () => {
    completeRun(runCard());
    const best = snapshot().profile.bests['neon-skyline'].expert;
    assert.ok(best !== null);
    assert.ok(Object.isFrozen(best));
    assert.throws(() => {
      (best as { score: number }).score = 0;
    }, TypeError);
  });
});

/* -------------------------------------------------------------------------- */
/* Hydration (phase 7, milestone 6)                                           */
/* -------------------------------------------------------------------------- */

/** A fixed wall clock: 2026-03-14, 10:00 local. The day key is derived from it, never typed. */
const NOW_MS = new Date(2026, 2, 14, 10, 0, 0).getTime();
const TODAY = dayKeyOf(new Date(NOW_MS));
/** The day before, so a rollover differs from today by exactly one local day. */
const YESTERDAY = dayKeyOf(new Date(2026, 2, 13, 23, 30, 0));

/** The save this test file hydrates: a profile moved off its defaults, on a given day. */
function aSave(missionsDay: string) {
  purchaseItem('pastel');
  equipItem('skin', 'pastel');
  setSetting('noteSpeed', 12);
  setSetting('bgmVolume', 30);
  return { ...saveData(), missionsDay };
}

describe('hydrateFrom', () => {
  test('replaces everything, and notifies exactly once', () => {
    resetToFirstLaunch(NOW_MS);
    const save = aSave(TODAY);
    // Move the live store somewhere else entirely, so every field is a visible replacement.
    resetToFirstLaunch(NOW_MS);

    const counter = counted();
    hydrateFrom(save, NOW_MS);

    const state = snapshot();
    assert.equal(state.profile.coins, save.profile.coins);
    assert.equal(state.profile.equipped.skin, 'pastel');
    assert.equal(state.settings.noteSpeed, 12);
    assert.equal(state.settings.bgmVolume, 30);
    assert.equal(state.missionsDay, TODAY);
    assert.equal(counter.get(), 1, 'a hydrate is one notification, whatever it replaced');
    counter.stop();
  });

  test('notifies once even when every value already matches', () => {
    // `resetToFirstLaunch`'s reasoning, and one more: a subscriber installed before hydration has
    // already read first-launch values, so a quiet hydrate would leave the screens showing them.
    resetToFirstLaunch(NOW_MS);
    const save = { ...saveData(), missionsDay: TODAY };
    const counter = counted();

    hydrateFrom(save, NOW_MS);
    assert.equal(counter.get(), 1);
    counter.stop();
  });

  test('the hydrated snapshot is frozen all the way down, like any other', () => {
    resetToFirstLaunch(NOW_MS);
    hydrateFrom(aSave(TODAY), NOW_MS);

    const state = snapshot();
    assert.ok(Object.isFrozen(state));
    assert.ok(Object.isFrozen(state.profile));
    assert.ok(Object.isFrozen(state.profile.ownedSkins));
    assert.ok(Object.isFrozen(state.profile.equipped));
    assert.ok(Object.isFrozen(state.profile.bests));
    assert.ok(Object.isFrozen(state.settings));
    assert.ok(Object.isFrozen(state.missions));
    assert.ok(Object.isFrozen(state.missions[0]));

    // And the mutators still work on it, so a hydrated state is not a special case a screen can
    // tell apart from live edits.
    setSetting('brightness', 60);
    assert.equal(snapshot().settings.brightness, 60);
    assert.throws(() => {
      (snapshot().profile.ownedSkins as string[]).push('tropical');
    }, TypeError);
  });

  test('a save from yesterday rolls the missions over and keeps everything else', () => {
    resetToFirstLaunch(NOW_MS);
    // Progress on today's set, saved, then the clock crosses midnight and the app relaunches.
    recordMissionProgress({ cleared: true, notesHit: 0, coinsEarned: 250 });
    assert.equal(snapshot().missions.find(m => m.id === 'earn-coins')?.progress, 250);
    const save = { ...saveData(), missionsDay: YESTERDAY };
    const coins = save.profile.coins;

    hydrateFrom(save, NOW_MS);

    const missions = snapshot().missions;
    assert.equal(completedCount(missions), 0, 'a new day starts with nothing ticked');
    for (const mission of missions) assert.equal(mission.progress, 0, `${mission.id} carried progress`);
    assert.equal(snapshot().missionsDay, TODAY);
    assert.equal(snapshot().profile.coins, coins, 'a rollover is not a reason to lose coins');

    // And the first-launch tick does not come back: `hit-notes` is not pre-paid every midnight.
    assert.equal(missions.find(m => m.id === 'hit-notes')?.complete, false);
  });

  test('a save from today keeps its missions and its day', () => {
    resetToFirstLaunch(NOW_MS);
    recordMissionProgress({ cleared: true, notesHit: 0, coinsEarned: 0 });
    const save = { ...saveData(), missionsDay: TODAY };

    hydrateFrom(save, NOW_MS);

    assert.equal(snapshot().missions.find(m => m.id === 'clear-songs')?.progress, 1);
    assert.equal(snapshot().missionsDay, TODAY);
  });

  test('a remembered payout does not survive a relaunch', () => {
    // `lastCompleted` belongs to the session it was paid in. A hydrate must null it, or the next
    // run presented with the same stamp would pay nothing.
    const card = runCard({ finishedAtMs: 1_700_000_000_777 });
    completeRun(card);
    assert.ok(snapshot().profile.coins > 10123);

    resetToFirstLaunch(NOW_MS);
    hydrateFrom({ ...saveData(), missionsDay: TODAY }, NOW_MS);
    assert.equal(snapshot().profile.coins, 10123);

    const reward = completeRun(card, NOW_MS);
    assert.ok(reward.coinsFromRun > 0, 'the same stamp paid nothing after a hydrate');
    assert.equal(snapshot().profile.coins, 10123 + reward.coinsFromRun + reward.coinsFromMissions);
  });
});

describe('missionsDay', () => {
  test('is today after a first launch', () => {
    resetToFirstLaunch(NOW_MS);
    assert.equal(snapshot().missionsDay, TODAY);
    assert.equal(saveData().missionsDay, TODAY);
  });

  test('is today after a reset, so the save the wipe writes is one parseSave accepts', () => {
    recordMissionProgress({ cleared: true, notesHit: 0, coinsEarned: 500 });
    resetToFirstLaunch(NOW_MS);

    assert.equal(snapshot().missionsDay, TODAY);
    assert.match(saveData().missionsDay, /^\d{4}-\d{2}-\d{2}$/);
  });

  test('moves on a run that crosses midnight, and the set rolls with it', () => {
    resetToFirstLaunch(NOW_MS);
    recordMissionProgress({ cleared: true, notesHit: 0, coinsEarned: 0 });
    assert.equal(snapshot().missions.find(m => m.id === 'clear-songs')?.progress, 1);

    // The same app, still open, now on the next day: the run rolls the set before it advances.
    const tomorrow = new Date(2026, 2, 15, 0, 30, 0).getTime();
    const counter = counted();
    const card = runCard();
    const reward = completeRun(card, tomorrow);

    assert.equal(snapshot().missionsDay, dayKeyOf(new Date(tomorrow)));
    assert.notEqual(snapshot().missionsDay, TODAY);
    assert.equal(
      snapshot().missions.find(m => m.id === 'clear-songs')?.progress,
      1,
      'the rollover started at zero, so this run’s clear is 1 — not 2',
    );
    // The new day's `earn-coins` counter saw *this* run's coins and nothing from yesterday's 500:
    // the set was rebuilt, so the only progress on it is what this run contributed.
    assert.equal(
      snapshot().missions.find(m => m.id === 'earn-coins')?.progress,
      reward.coinsFromRun,
      'the fresh set carried yesterday’s coins',
    );
    assert.equal(
      snapshot().missions.find(m => m.id === 'hit-notes')?.progress,
      495,
      'the fresh set counted this run’s 495 notes hit, and no carry of yesterday’s',
    );
    assert.equal(completedCount(snapshot().missions), 0, 'and no new day starts with a tick');
    assert.equal(counter.get(), 1, 'the rollover and the payout arrive in one notification');
    counter.stop();
  });

  test('a run on the same day does not touch the day or replace the missions', () => {
    resetToFirstLaunch(NOW_MS);
    const missions = snapshot().missions;

    completeRun(runCard({ outcome: 'failed', grade: 'F', stamp: 'failed' }), NOW_MS);

    assert.equal(snapshot().missionsDay, TODAY);
    assert.equal(snapshot().missions, missions, 'a same-day run replaced a set it did not move');
  });
});
