/**
 * The one module store: the profile, the settings and the missions every phase-6 screen reads —
 * phase 6, milestone 2.
 *
 * The shape is `sessionStore.ts`'s, deliberately and not by coincidence: a mutable module
 * singleton, a listener `Set`, a frozen snapshot replaced only when something a subscriber can see
 * actually changed, and `useSyncExternalStore` on the route side. That is what makes this store
 * drivable from Node (`store.test.ts`) while seven screens share one answer to "how many coins do
 * I have".
 *
 * No React, no React Native, no `require()`, no `AsyncStorage`: **persistence is phase 7's** (the
 * description's own phase 7: "persistence of profile, coins, purchases and equipped cosmetics
 * across restarts"). This store is memory-only and `resetToFirstLaunch()` is the single call the
 * delete-account chain makes and the single seam phase 7 extends to also clear storage.
 *
 * # The name collision with `sessionStore`, which a route will hit
 *
 * Both modules export `snapshot()` and `subscribe()`. That is the plan's naming, and it is kept
 * because each reads well in its own context. The two are different stores for different things —
 * `@/game/sessionStore` is *this run* (the pause menu's view of a live song), this one is *this
 * player* — and the first route that needs both (`/home`'s profile sheet over a finished run, or
 * milestone 9's Shop) must alias one of them:
 *
 * ```ts
 * import * as profileStore from '@/state/store';
 * import { snapshot as sessionSnapshot } from '@/game/sessionStore';
 * ```
 *
 * The alias is the intended resolution; renaming either store's `snapshot` to avoid it would make
 * one of them read worse for every other caller.
 *
 * # Structural sharing, and why a slider drag is free
 *
 * Every mutator builds **only the slice that changed** and notifies only when an identity actually
 * changed. So `setSetting('bgmVolume', 60)` while the slider is at 59 replaces `settings` and
 * leaves `profile`, `missions` and every frozen array alone — a 60 Hz drag re-renders what reads the
 * settings and nothing else. And a set to the value it already has (`setSetting('noteSpeed', 30)`
 * twice, where 30 clamps to 20) notifies **zero** times, which is what `store.test.ts` counts.
 *
 * # Frozen all the way down
 *
 * The snapshot, its three slices and the two owned-id arrays are deep-frozen. A route that wrote
 * `snapshot().profile.ownedSkins.push('pastel')` would otherwise "buy" a skin in a way no outcome
 * reports and no coin is spent for — the bug the single-writer rule exists to prevent. In strict
 * mode (which every ES module is) the push throws instead, and `store.test.ts` asserts that.
 *
 * # `bests` and `missions` are in the snapshot, and both are the plan's job for later phases
 *
 * `snapshot()` is `{ profile, settings, missions }`, not the plan's literal `{ profile, settings }`:
 * `resetToFirstLaunch()` has to restore "one mission checked", and the Rewards screen (phase 7) needs
 * somewhere to publish progress. `profile.bests` exists for the same reason — milestone 6's profile
 * sheet reads per-song bests and its file list does not include `state/`.
 */

import { SONG_IDS } from '@/assets/types';

import { equip, equipMessage, purchase, type EquipResult, type PurchaseOutcome } from './economy';
import { advanceFrom, initialMissions, type MissionProgressEvent, type MissionState } from './missions';
import { initialProfile, type ProfileState } from './profile';
import {
  bumpSetting,
  clampSetting,
  formatSetting,
  initialSettings,
  type NumericSettingKey,
  type SettingKey,
  type Settings,
} from './settings';
import type { CosmeticKind } from './cosmetics';

/* -------------------------------------------------------------------------- */
/* The snapshot                                                               */
/* -------------------------------------------------------------------------- */

/**
 * What a screen sees. One object, three slices, each replaced independently.
 *
 * `readonly` throughout and frozen at runtime: `useSyncExternalStore` compares the snapshot by
 * identity, so a mutable snapshot would let a screen's memo miss a change.
 */
export type AppSnapshot = {
  readonly profile: ProfileState;
  readonly settings: Settings;
  readonly missions: readonly MissionState[];
};

/* -------------------------------------------------------------------------- */
/* State                                                                      */
/* -------------------------------------------------------------------------- */

/** Deep-freeze one profile, including its two owned-id arrays and the bests' leaves. */
function freezeProfile(profile: ProfileState): ProfileState {
  for (const best of Object.values(profile.bests)) {
    for (const tierBest of Object.values(best)) {
      if (tierBest !== null) Object.freeze(tierBest);
    }
    Object.freeze(best);
  }
  Object.freeze(profile.bests);
  Object.freeze(profile.ownedSkins);
  Object.freeze(profile.ownedPartners);
  Object.freeze(profile.equipped);
  return Object.freeze(profile);
}

/** Deep-freeze one settings object. */
function freezeSettings(settings: Settings): Settings {
  return Object.freeze(settings);
}

/** Deep-freeze the mission array and each mission. */
function freezeMissions(missions: readonly MissionState[]): readonly MissionState[] {
  for (const mission of missions) Object.freeze(mission);
  return Object.freeze(missions);
}

function buildSnapshot(
  profile: ProfileState,
  settings: Settings,
  missions: readonly MissionState[],
): AppSnapshot {
  return Object.freeze({
    profile: freezeProfile(profile),
    settings: freezeSettings(settings),
    missions: freezeMissions(missions),
  });
}

/** The first-launch snapshot — the sketch's values, built fresh so nothing is shared with a reset. */
function firstLaunchSnapshot(): AppSnapshot {
  return buildSnapshot(initialProfile(SONG_IDS), initialSettings(), initialMissions());
}

let current: AppSnapshot = firstLaunchSnapshot();

const listeners = new Set<() => void>();

/** Notify every subscriber. Called only when something a subscriber can see changed. */
function notify(): void {
  for (const listener of listeners) listener();
}

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The current snapshot. Stable by identity until something changes, which is what
 * `useSyncExternalStore` requires of `getSnapshot`.
 */
export function snapshot(): AppSnapshot {
  return current;
}

/** Subscribe to changes. Returns the unsubscribe — the `sessionStore` contract verbatim. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/* -------------------------------------------------------------------------- */
/* Purchasing and equipping                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Buy an item, live.
 *
 * Returns the outcome the pop-up's toast needs; the caller does not have to compare coins to know
 * what happened. A refused purchase notifies nothing (the profile identity is unchanged), so a
 * double tap costs one outcome and no state change.
 *
 * The store asserts its own arithmetic: after a `purchased` outcome the snapshot's coins must equal
 * the outcome's `coinsAfter`. A mismatch would be a bug in `economy.ts` that the Shop's two coin
 * pills would display rather than report, so it fails here — in the one place the two numbers meet.
 */
export function purchaseItem(itemId: string): PurchaseOutcome {
  const result = purchase(current.profile, itemId);
  if (result.profile === current.profile) return result.outcome;

  current = buildSnapshot(result.profile, current.settings, current.missions);

  if (result.outcome.kind === 'purchased' && current.profile.coins !== result.outcome.coinsAfter) {
    throw new Error(
      `store: purchased ${result.outcome.itemId} for coinsAfter ${result.outcome.coinsAfter} but the profile holds ${current.profile.coins}`,
    );
  }

  notify();
  return result.outcome;
}

/**
 * Equip an item, live. Returns the `EquipResult` so the screen can show `equipMessage` on a refusal.
 *
 * A no-op equip (already equipped) changes nothing and notifies nothing; an equip that changes the
 * skin or the partner replaces `profile` and leaves `settings` and `missions` alone.
 */
export function equipItem(kind: CosmeticKind, id: string): EquipResult {
  const result = equip(current.profile, kind, id);
  if (result.ok && result.profile !== current.profile) {
    current = buildSnapshot(result.profile, current.settings, current.missions);
    notify();
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/* Settings                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Set one setting, clamped and rounded to its step.
 *
 * The value's *type* follows the key: a boolean row stores a boolean, a numeric row stores
 * `clampSetting`'s answer. Passing a number to a boolean row stores `value !== 0`? No — it throws,
 * because a slider wired to the wrong row is a screen bug and a silent coercion would hide it.
 *
 * Setting a row to the value it already has after clamping (e.g. 30 → 20 when 20 is already set)
 * notifies nothing.
 */
export function setSetting<K extends SettingKey>(key: K, value: Settings[K]): void {
  const previous = current.settings[key];
  const next = nextSettingValue(key, value, previous);
  if (next === previous) return;

  current = buildSnapshot(current.profile, { ...current.settings, [key]: next }, current.missions);
  notify();
}

/**
 * The value a row should hold, given what the caller asked for.
 *
 * One function for both public setters, so `setSetting('noteSpeed', 0.30000000000000004)` and a
 * stepper press cannot disagree about rounding. Throws on a type mismatch between the rows: a
 * boolean row given a number, or a numeric row given a boolean.
 */
function nextSettingValue<K extends SettingKey>(
  key: K,
  value: Settings[K],
  previous: Settings[K],
): Settings[K] {
  if (typeof previous === 'boolean') {
    if (typeof value !== 'boolean') {
      throw new Error(`store: ${key} takes a boolean, received ${typeof value}`);
    }
    return value;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`store: ${key} takes a finite number, received ${String(value)}`);
  }
  return clampSetting(key, value) as Settings[K];
}

/**
 * Step a numeric setting by one increment, clamped.
 *
 * A pass-through to `settings.ts#bumpSetting` over the live value, so the Stepper component does
 * not have to import the range table or remember which direction is which. A press at either end
 * clamps to the value already stored and therefore notifies nothing — which is what makes a held
 * stepper at the end of its range free rather than a render loop.
 */
export function bumpSettingValue(key: SettingKey, direction: 1 | -1): void {
  const value = current.settings[key];
  if (typeof value !== 'number') {
    throw new Error(`store: ${key} is not a numeric setting`);
  }
  setSetting(key, bumpSetting(current.settings, key as NumericSettingKey, direction) as Settings[typeof key]);
}

/** A row's display text for the snapshot's current value — `11.0`, `On`, `-12.4`. */
export function settingText(key: SettingKey): string {
  return formatSetting(key, current.settings[key]);
}

/* -------------------------------------------------------------------------- */
/* Missions (the phase-7 seam)                                                */
/* -------------------------------------------------------------------------- */

/**
 * Advance the three mission counters by one run. Exported so phase 7 has one call to make, and
 * **deliberately not called by anything in phase 6** (see `missions.ts`'s header).
 *
 * Awards nothing: the coins a completion is worth are paid by the caller that also tells the
 * player, which is phase 7's Rewards flow.
 */
export function recordMissionProgress(event: MissionProgressEvent): void {
  const next = advanceFrom(current.missions, event);
  // `advanceFrom` returns the same mission objects for an unaffected mission, so an event that
  // moves nothing notifies nothing.
  if (next.every((mission, index) => mission === current.missions[index])) return;

  current = buildSnapshot(current.profile, current.settings, next);
  notify();
}

/* -------------------------------------------------------------------------- */
/* Reset                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Back to first launch: 10,123 coins, LV 21, Default equipped, **one mission checked**, the eight
 * settings defaults.
 *
 * The single call the three-step delete confirmation makes at its end (milestone 11) and the single
 * call phase 7 extends to also clear `AsyncStorage`. It notifies **once**, whatever was changed
 * before it, because a screen does not care how many things the reset undid.
 *
 * It always replaces the snapshot, even when the store is already at first launch: the caller is
 * "wipe my data", and a reset that quietly did nothing because the values matched would leave the
 * delete chain's final screen unable to say it happened. (A comparison is not cheap here either —
 * `bests` is sixteen `null`s deep.)
 */
export function resetToFirstLaunch(): void {
  current = firstLaunchSnapshot();
  notify();
}

/**
 * The exportable save: what "Export save data" copies to the clipboard (milestone 11).
 *
 * JSON-round-trippable by construction — three plain objects and no functions — and versioned, so
 * phase 7's migration has one answer to "what did an older build write?". `saveSchemaVersion` is not
 * the atlas's `schemaVersion`; they version different documents.
 */
export type SaveData = {
  readonly saveSchemaVersion: number;
  readonly profile: ProfileState;
  readonly settings: Settings;
  readonly missions: readonly MissionState[];
};

/** The save format's version. Bumped only when a migration becomes necessary (phase 7). */
export const SAVE_SCHEMA_VERSION = 1;

/** The current state as save data. Pure — it does not touch the store. */
export function saveData(): SaveData {
  return Object.freeze({
    saveSchemaVersion: SAVE_SCHEMA_VERSION,
    profile: current.profile,
    settings: current.settings,
    missions: current.missions,
  });
}

/** The toast line for a refused equip, re-exported so a screen needs one state import. */
export { equipMessage };
