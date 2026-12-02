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
import { BGM_VOLUME_DEFAULT, NOTE_SPEED_MAX, initialSettings } from '@/state/settings';
import { completedCount } from '@/state/missions';
import {
  SAVE_SCHEMA_VERSION,
  bumpSettingValue,
  equipItem,
  purchaseItem,
  recordMissionProgress,
  resetToFirstLaunch,
  saveData,
  setSetting,
  settingText,
  snapshot,
  subscribe,
} from '@/state/store';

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
    assert.equal(save.saveSchemaVersion, 1);

    const roundTripped = JSON.parse(JSON.stringify(save)) as typeof save;
    assert.deepEqual(roundTripped.profile.coins, 5123);
    assert.deepEqual(roundTripped.settings.offsetMs, -12.4);
    assert.deepEqual(roundTripped.missions, JSON.parse(JSON.stringify(save.missions)));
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
