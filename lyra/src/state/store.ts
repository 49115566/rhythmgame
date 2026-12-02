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
 * No React, no React Native, no `require()`, and **no storage API**: `store.test.ts` scans this
 * directory for both an import of a storage module and a call to one, and that scan is unchanged
 * by phase 7. Persistence landed in `src/persistence/` instead — `storage.ts` (the
 * `KeyValueStore` seam), `save.ts` (the format, the migration and the write policy),
 * `AsyncStorageAdapter.ts` (the single import of the native module) and `SaveHost.tsx` (the single
 * component) — for the reason the `src/audio/` split exists: the policy is Node-testable and the
 * device is one file. What this module gained for phase 7 is `hydrateFrom(save)`, the one way a
 * persisted state becomes the live one, and `snapshot().missionsDay`, the day the missions were
 * stored on. `resetToFirstLaunch()` is still the single call the delete-account chain makes; what
 * is left for phase 7's last milestone is storage *clearing* on that chain, which belongs to the
 * adapter rather than here.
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
 * sheet reads per-song bests and its file list does not include `state/`. Both are now **written**
 * too: `completeRun` is the one call that advances the missions and records a best, and it is the
 * app's one payout site.
 */

import { SONG_IDS } from '@/assets/types';
import type { GameplayResult } from '@/game/types';

import { equip, equipMessage, purchase, type EquipResult, type PurchaseOutcome } from './economy';
import { advanceFrom, dayKeyOf, initialMissions, rollOverMissions, type MissionProgressEvent, type MissionState } from './missions';
import { initialProfile, withBest, type ProfileState } from './profile';
import { missionEventFor, runRewardFor, type RunReward } from './reward';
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
 * What a screen sees. One object, four keys, each replaced independently.
 *
 * `readonly` throughout and frozen at runtime: `useSyncExternalStore` compares the snapshot by
 * identity, so a mutable snapshot would let a screen's memo miss a change.
 *
 * `missionsDay` is the **stored** day key the three missions belong to (phase 7's decision 8) — the
 * local `YYYY-MM-DD` of the last day the set was rolled or hydrated. It is in the snapshot rather
 * than beside it because `hydrateFrom` has to compare it against today and `saveData()` has to
 * publish it, and one source of truth makes the hydrate round trip a deep-equal. It is a fourth
 * public key on an object seven screens read, which is the cost; no screen draws it.
 */
export type AppSnapshot = {
  readonly profile: ProfileState;
  readonly settings: Settings;
  readonly missions: readonly MissionState[];
  readonly missionsDay: string;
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
  missionsDay: string,
): AppSnapshot {
  return Object.freeze({
    profile: freezeProfile(profile),
    settings: freezeSettings(settings),
    missions: freezeMissions(missions),
    missionsDay,
  });
}

/**
 * The first-launch snapshot — the sketch's values, built fresh so nothing is shared with a reset.
 *
 * `missionsDay` is `dayKeyOf(new Date(nowMs))`: the ticked `hit-notes` mission belongs to the day
 * the player first launched. `saveData()` must therefore publish a valid day key even before the
 * first rollover, or the very first save a build writes would be one `parseSave` refuses.
 */
function firstLaunchSnapshot(nowMs: number = Date.now()): AppSnapshot {
  return buildSnapshot(initialProfile(SONG_IDS), initialSettings(), initialMissions(), dayKeyOf(new Date(nowMs)));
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

  current = buildSnapshot(result.profile, current.settings, current.missions, current.missionsDay);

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
    current = buildSnapshot(result.profile, current.settings, current.missions, current.missionsDay);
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

  current = buildSnapshot(current.profile, { ...current.settings, [key]: next }, current.missions, current.missionsDay);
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
 * player, which is phase 7's Rewards flow. Since phase 7's milestone 3 the app calls
 * `completeRun` instead, which advances the same counters *and* pays for them in one step — so the
 * counters and the payout cannot disagree. This function stays as the raw seam `store.test.ts`
 * drives the reducer through; a caller of it alone must not also pay.
 */
export function recordMissionProgress(event: MissionProgressEvent): void {
  const next = advanceFrom(current.missions, event);
  // `advanceFrom` returns the same mission objects for an unaffected mission, so an event that
  // moves nothing notifies nothing.
  if (next.every((mission, index) => mission === current.missions[index])) return;

  current = buildSnapshot(current.profile, current.settings, next, current.missionsDay);
  notify();
}

/* -------------------------------------------------------------------------- */
/* A finished run (phase 7's payout)                                          */
/* -------------------------------------------------------------------------- */

/**
 * The last run this store paid, so a repeat of it pays nothing.
 *
 * The key is the card's own `finishedAtMs`, which `app/game.tsx` fills from `Date.now()` at
 * `endSession` — so two plays of a song are two stamps, and one card re-presented to this store is
 * one stamp. Holding the whole `RunReward` rather than just the stamp is what makes a repeat return
 * **the same object**: `/rewards` can read it twice and cannot see two different answers.
 */
let lastCompleted: { readonly finishedAtMs: number; readonly reward: RunReward } | null = null;

/**
 * Record one finished run: its bests, its coins, its XP and its mission payouts — exactly once.
 *
 * This is the app's **one** payout call site. `app/game.tsx`'s handoff effect makes it immediately
 * after `recordResult` accepts the card, before `/results` draws, so closing Results or
 * force-quitting on Rewards cannot lose the coins and re-entering `/rewards` pays nothing (that
 * screen reads the `RunReward` from `sessionStore` rather than doing arithmetic of its own).
 *
 * Five things happen, in this order, and each one is pinned by `store.test.ts`:
 *
 * 1. a card with the stamp already paid returns the remembered reward, unchanged and silently;
 * 2. the run's own half is `reward.ts#runRewardFor` — coins, XP, and the normalised level/xp pair
 *    the bar animates from — so no figure on a screen is computed here;
 * 3. the three mission counters advance through `missions.ts#advanceFrom`, fed
 *    `missionEventFor(card)`; the flags that flip false→true are the completions, and their
 *    `rewardCoins` are the mission half. **`earn-coins` is fed the run's coins only**, never this
 *    sum: a 100-coin payout counted toward a 500-coin target would chase its own tail;
 * 4. one profile — coins plus both sums, `applyXp`'s level and xp, and `withBest` — and one
 *    snapshot, so the state a subscriber sees is the same deep-frozen shape every other mutator
 *    publishes;
 * 5. remember the stamp, and return the `RunReward` the screens read.
 *
 * Notifies **once** when something moved, and not at all when a run genuinely paid and recorded
 * nothing (a failed first attempt on a tier with no record, with no mission left to advance) — the
 * identity-preserving rule `withBest` states. A card that *did* pay notifies once whatever else it
 * touched, because a screen's coins and XP arrive together.
 *
 * `finishedAtMs` is a second guard on purpose, and it is a different guard from `recordResult`'s:
 * that one stops a second **handoff**, this one stops a second **award** if any future caller
 * reaches this function from somewhere else. A card produced without a wall clock carries stamp
 * `0` (`session.result()` writes `finishedAtMs ?? 0`), so two such cards would collide — the route
 * always injects `Date.now()`, and `store.test.ts` uses distinct non-zero stamps.
 *
 * The rollover of the daily mission set happens at the **top**, after the idempotence check and
 * before the advance: an app left open across midnight must not credit last night's progress to
 * today's set. It rolls over `current.missions` through `missions.ts#rollOverMissions` against
 * `current.missionsDay`, and only when the set actually changed is the day key moved — the
 * identity-preserving rule the rest of this function follows.
 *
 * `nowMs` is injected for the reason `session.ts` injects `wallClockMs`: a real `new Date()` here
 * would make this function impure and its tests unrepeatable. The route passes nothing and gets
 * `Date.now()`.
 */
export function completeRun(card: GameplayResult, nowMs: number = Date.now()): RunReward {
  if (lastCompleted !== null && lastCompleted.finishedAtMs === card.finishedAtMs) {
    return lastCompleted.reward;
  }

  const today = dayKeyOf(new Date(nowMs));
  const rolled = rollOverMissions(current.missions, current.missionsDay, today);
  // `rollOverMissions` returns the stored array by identity when the day has not changed, so this
  // is also the only place `missionsDay` is rewritten — and a run on the same day leaves it alone.
  const before = rolled;
  const missions = advanceFrom(before, missionEventFor(card));
  const completed = missions.filter((mission, index) => mission.complete && !before[index].complete);
  const coinsFromMissions = completed.reduce((sum, mission) => sum + mission.rewardCoins, 0);

  const run = runRewardFor(card, current.profile.level, current.profile.xp);
  const reward: RunReward = {
    ...run,
    coinsFromMissions,
    missionsCompleted: completed.map(mission => mission.id),
  };

  const coinsBefore = current.profile.coins;
  const coins = coinsBefore + reward.coinsFromRun + coinsFromMissions;
  const paid =
    coins !== coinsBefore ||
    run.levelAfter !== current.profile.level ||
    run.xpAfter !== current.profile.xp;

  // Only the moving fields are rebuilt, so a run that paid nothing leaves `profile` — and every
  // array inside it — by identity, and `withBest` gets the same chance to say "nothing changed".
  const base = paid
    ? { ...current.profile, coins, level: run.levelAfter, xp: run.xpAfter }
    : current.profile;
  const profile = withBest(base, card);

  // `advanceFrom` builds a new array but reuses the objects it did not move, so this is the same
  // identity test `recordMissionProgress` makes.
  const missionsMoved = missions.some((mission, index) => mission !== before[index]);
  // The rollover moved the set even when this run's event moved nothing on the fresh counters.
  const dayMoved = before !== current.missions;
  const changed = profile !== current.profile || missionsMoved || dayMoved;
  if (changed) current = buildSnapshot(profile, current.settings, missions, today);

  // The store asserts its own arithmetic, as `purchaseItem` does and **before** any subscriber
  // sees it: the two halves of a payout and the balance a screen draws are the one place a
  // disagreement would be displayed rather than reported, so it fails here instead.
  if (current.profile.coins !== coinsBefore + reward.coinsFromRun + reward.coinsFromMissions) {
    throw new Error(
      `store: completed a run worth ${reward.coinsFromRun} + ${reward.coinsFromMissions} coins but the profile holds ${current.profile.coins}`,
    );
  }

  if (changed) notify();

  lastCompleted = { finishedAtMs: card.finishedAtMs, reward };
  return reward;
}

/* -------------------------------------------------------------------------- */
/* Reset                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Back to first launch: 10,123 coins, LV 21, Default equipped, **one mission checked**, the eight
 * settings defaults.
 *
 * The single call the three-step delete confirmation makes at its end (milestone 11). It notifies
 * **once**, whatever was changed before it, because a screen does not care how many things the
 * reset undid.
 *
 * It resets the mission day to **today**, which is not cosmetic: `saveData()` publishes
 * `missionsDay`, and a reset that left the old key behind would write a save whose missions belong
 * to a day that is not the date it was written — and on a first launch whose `hit-notes` tick
 * belongs to no day at all, `parseSave` would refuse it as a bad shape. Clearing storage on the
 * delete chain is `src/persistence/`'s job and lands in phase 7's last milestone, where the file
 * exists to clear.
 *
 * It always replaces the snapshot, even when the store is already at first launch: the caller is
 * "wipe my data", and a reset that quietly did nothing because the values matched would leave the
 * delete chain's final screen unable to say it happened. (A comparison is not cheap here either —
 * `bests` is sixteen `null`s deep.)
 */
export function resetToFirstLaunch(nowMs: number = Date.now()): void {
  current = firstLaunchSnapshot(nowMs);
  // The remembered payout belongs to the session being wiped, not to the fresh profile: a reset
  // that kept it would make the next run with the same stamp pay nothing. (The stamps differ in
  // practice; `store.test.ts` is what relies on this.)
  lastCompleted = null;
  notify();
}

/* -------------------------------------------------------------------------- */
/* Hydration (phase 7, milestone 6)                                           */
/* -------------------------------------------------------------------------- */

/**
 * Adopt a persisted save as the live state: the one way a restart becomes a profile.
 *
 * Called by `createSaveSession`'s `load()` and by nothing else — `src/persistence/save.ts` owns the
 * read, the parse and the refusal handling, so this function is the state half of hydration only
 * and stays Node-loadable (the property every test in this directory rests on).
 *
 * Three things, in this order:
 *
 * 1. **The rollover**, through the same `missions.ts#rollOverMissions` `completeRun` uses: a save
 *    written yesterday launches with a fresh, zero-progress set, and a save written today launches
 *    with the set it had. `nowMs` is injected for `completeRun`'s reason.
 * 2. **The rebuild**, through `buildSnapshot`, so the hydrated state is deep-frozen and
 *    indistinguishable from a set of live edits. A save is JSON, so every array and object in it is
 *    mutable and shared with whatever parsed it; adopting it directly would hand a screen a profile
 *    it could mutate and a snapshot `useSyncExternalStore` could not trust.
 * 3. **One notification, always** — on `resetToFirstLaunch`'s reasoning, and for one more: a
 *    subscriber installed before hydration has already read first-launch values, so a hydrate that
 *    compared and stayed quiet would leave the screens showing the sketch.
 *
 * `lastCompleted` is nulled for the reason the reset nulls it: a remembered payout belongs to the
 * session it was paid in, and a relaunch — or a delete — must not resurrect one. (Milestone 3's
 * idempotence rule keys on `finishedAtMs`, which a relaunch cannot reproduce, so this is belt and
 * braces rather than the only guard.)
 */
export function hydrateFrom(save: SaveData, nowMs: number = Date.now()): void {
  const today = dayKeyOf(new Date(nowMs));
  const missions = rollOverMissions(save.missions, save.missionsDay, today);

  current = buildSnapshot(save.profile, save.settings, missions, today);
  lastCompleted = null;
  notify();
}

/**
 * The exportable save: what "Export save data" copies to the clipboard (milestone 11).
 *
 * JSON-round-trippable by construction — three plain objects and a string, no functions — and
 * versioned, so phase 7's migration has one answer to "what did an older build write?".
 * `saveSchemaVersion` is not the atlas's `schemaVersion`; they version different documents.
 *
 * `missionsDay` is the day key the three missions belong to (decision 8), which is what makes the
 * rollover possible on the next launch. It is a top-level field rather than a property of each
 * mission because one day covers the set: three copies could disagree, and a set half-rolled is a
 * state no screen could draw honestly.
 */
export type SaveData = {
  readonly saveSchemaVersion: number;
  readonly profile: ProfileState;
  readonly settings: Settings;
  readonly missions: readonly MissionState[];
  /** Local `YYYY-MM-DD` — `missions.ts#dayKeyOf`'s key for the day these missions belong to. */
  readonly missionsDay: string;
};

/**
 * The save format's version: **2** since phase 7's milestone 6, because `SaveData` gained
 * `missionsDay`.
 *
 * A bump is only safe because the migration is written beside it: `src/persistence/save.ts#migrate`
 * reads a version-1 payload (three unchanged shapes, no day key), fills today's key in, and hands
 * the result on. A version this build does not know is refused rather than guessed at.
 */
export const SAVE_SCHEMA_VERSION = 2;

/** The current state as save data. Pure — it does not touch the store. */
export function saveData(): SaveData {
  return Object.freeze({
    saveSchemaVersion: SAVE_SCHEMA_VERSION,
    profile: current.profile,
    settings: current.settings,
    missions: current.missions,
    missionsDay: current.missionsDay,
  });
}

/** The toast line for a refused equip, re-exported so a screen needs one state import. */
export { equipMessage };
