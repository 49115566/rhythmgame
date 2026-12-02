/**
 * The module store: how `/pause` and `/results` see a run that `/game` owns — phase 3,
 * milestone 7.
 *
 * This file is **one beyond the milestone's declared file list**, and the milestone says
 * why without saying where: `/pause` "reads the session from the module store rather
 * than route params" and `/results` "renders the `GameplayResult` from the module store".
 * Nothing in milestones 1–6 created one — the run lives in a `useState` inside
 * `GameSession` in `app/game.tsx`, and a `transparentModal` route cannot reach another
 * screen's state. So the store is milestone 7's to build, and this is it.
 *
 * # Pure, like everything the Node tests reach
 *
 * No React, no React Native, no `require()`. The store is a mutable module singleton with
 * a listener set — the smallest thing that can be observed — so `sessionStore.test.ts`
 * can drive it directly and `useSyncExternalStore` can subscribe to it in the route. That
 * is also what keeps the engine's Node testability rule (phase-3 plan decision 1) true
 * of the screens' *data*, even though the screens themselves need a device.
 *
 * # The snapshot is coarse on purpose
 *
 * `GameplayState` changes on every frame — `songTimeMs` moves at 60 Hz — so publishing it
 * would re-render `/pause` sixty times a second over a frozen playfield. `publish` builds
 * a **coarse view** (`song`, `tier`, `status`, whole-number health) and replaces it only
 * when one of those four fields actually changed, so a 60 Hz publish is free and `/pause`
 * wakes up when the run is paused, failed, or the bar moves by a point. Nothing that
 * needs a per-frame number reads this store; the gameplay route draws from its own state.
 *
 * # Why the result survives the run's teardown
 *
 * The handoff navigates to `/results`, which unmounts `/game` — and `/game` is what
 * publishes. So its cleanup clears the *run* (`clearRun`) and deliberately leaves the
 * result cell alone: the card is what `/results` exists to draw, and clearing it on the
 * way out would blank the screen it just navigated to. `clear()` — the whole thing — is
 * for a fresh app session and for tests.
 *
 * # Exactly one card, exactly one reward, exactly one command
 *
 * A run records its card **and** the reward it was paid, once each, at the one handoff:
 * `recordResult` takes the card, then `recordReward` takes the `RunReward` the profile
 * store computed (`store.ts#completeRun`). `/results` and `/rewards` both read slots
 * rather than doing arithmetic, which is what makes re-entering `/rewards` pay nothing.
 *
 * `recordResult` keeps the **first** card and ignores later ones. That is the "routes to
 * Results exactly once" guarantee: the gameplay route can reach its handoff effect more
 * than once (a re-render between the result and the navigation), and the second attempt
 * must not overwrite a card the player is looking at, nor count as a second handoff.
 * `clearResult` is the other half of that rule and it is scoped to a **run**, not a
 * handoff: `/game` calls it on mount so a second song in one app session starts with an
 * empty slot, which is what makes the route's `if (!recordResult(...)) return;` mean
 * "this run has already handed over" rather than "some previous run has".
 *
 * `take()` **consumes** the command, so a command cannot be executed twice: the route
 * reads it on the render after the pause menu issues it, and the slot is empty on the
 * next one. `issue` overwrites an unconsumed command rather than queueing — a player who
 * taps Restart twice means restart, not two restarts.
 */

import type { RunReward } from '@/state/reward';

import type { DifficultyId, GameplayResult, SongId } from './types';
import type { GameplayState, GameplayStatus } from './session';
import type { PauseReason } from './interruptions';

/**
 * The coarse view of a run that the pause menu needs — and nothing more.
 *
 * `health` is rounded to a whole number so a bar that moves by 0.4 does not notify. The
 * status is `GameplayStatus` unchanged: a pause menu has to distinguish `paused` from
 * `cleared`/`failed` (there is nothing to resume in the latter), and those five values are
 * already the coarsest honest answer.
 *
 * # `reason` — phase 9, milestone 7
 *
 * The pause card has to say **why** the run stopped ("the app went to the background", not a
 * stray tap), and `/pause` can only read what this store publishes. So the reason travels with
 * the run rather than in a second store slot of its own, and that is what makes a stale reason
 * impossible by construction: `clearRun` replaces the snapshot with `null`, so no reason can
 * outlive the run it describes. It is `null` whenever a run is not paused *by a named cause* —
 * a `playing` run, or a fresh `countdown`, has no reason to give.
 *
 * The type is imported from `interruptions.ts` as a **type** only. That file imports a type from
 * `session.ts` and nothing at runtime, so the pair stays acyclic in value terms and this module
 * remains loadable by `tsx --test`.
 */
export type SessionSnapshot = {
  readonly songId: SongId;
  readonly difficulty: DifficultyId;
  readonly status: GameplayStatus;
  /** 0–100, rounded. */
  readonly health: number;
  /** Why the run is paused, or `null` when no named cause paused it. */
  readonly reason: PauseReason | null;
};

/** What the pause menu can ask `/game` to do. */
export type SessionCommand = 'resume' | 'restart' | 'quit';

/** Every command, in the order the pause menu draws them. */
export const SESSION_COMMANDS: readonly SessionCommand[] = ['resume', 'restart', 'quit'];

let snapshotValue: SessionSnapshot | null = null;
let resultValue: GameplayResult | null = null;
let rewardValue: RunReward | null = null;
let commandValue: SessionCommand | null = null;

const listeners = new Set<() => void>();

/** Notify every subscriber. Called only when something a subscriber can see changed. */
function notify(): void {
  for (const listener of listeners) listener();
}

/**
 * The current coarse snapshot, or `null` when no run is publishing.
 *
 * `null` is a state the pause menu must render honestly (a deep link into `/pause`), not
 * an empty card — the convention `MissingChartError` set in milestone 3.
 */
export function snapshot(): SessionSnapshot | null {
  return snapshotValue;
}

/**
 * Publish a run's coarse view, with the cause of its pause.
 *
 * The identity check is the whole performance story: a new object is built on every
 * call, but it replaces the stored one (and notifies) only when a field differs. So a
 * caller may publish every frame without considering it.
 *
 * `reason` defaults to `null`, which is what a caller that knows no cause passes — the
 * coarseness argument survives the extra field unchanged, because a reason only ever changes on
 * a pause, and a pause has already changed `status`. So the fifth comparison can only be what
 * makes a *re-pause* (same song, same health, different cause) notify, which is exactly the
 * card refreshing its line while it is on screen.
 */
export function publish(state: GameplayState, reason: PauseReason | null = null): void {
  const next: SessionSnapshot = {
    songId: state.config.songId,
    difficulty: state.config.difficulty,
    status: state.status,
    health: Math.round(state.health),
    reason,
  };

  const previous = snapshotValue;
  if (
    previous !== null &&
    previous.songId === next.songId &&
    previous.difficulty === next.difficulty &&
    previous.status === next.status &&
    previous.health === next.health &&
    previous.reason === next.reason
  ) {
    return;
  }

  snapshotValue = next;
  notify();
}

/** The finished run's card, or `null` when no run has finished in this app session. */
export function result(): GameplayResult | null {
  return resultValue;
}

/**
 * Keep a finished run's card — the first one only.
 *
 * Returns whether this call was the one that recorded it, so the caller can tell "I am
 * the handoff" from "the handoff already happened" without a second flag of its own.
 */
export function recordResult(card: GameplayResult): boolean {
  if (resultValue !== null) return false;
  resultValue = card;
  notify();
  return true;
}

/**
 * Forget the card and the reward, for the start of a **run**.
 *
 * `/game` calls this on mount, which is what keeps "exactly one card" a rule about one run rather
 * than about one app session: a second song would otherwise find the first song's card still in
 * place, refuse it, and leave the player on a finished playfield. Silent when the slot is empty and
 * — unlike `recordResult` — never refusing; it is the seam that makes the next `recordResult` true.
 *
 * The reward goes with the card: they are one run's two facts, and a `/results` reached after a quit
 * must not draw the previous run's payout beside a refusal.
 */
export function clearResult(): void {
  if (resultValue === null && rewardValue === null) return;
  resultValue = null;
  rewardValue = null;
  notify();
}

/** The reward the last finished run was paid, or `null` when no run has been paid in this session. */
export function reward(): RunReward | null {
  return rewardValue;
}

/**
 * Publish the `RunReward` `store.ts#completeRun` returned, beside the card.
 *
 * Called once per run, from the same handoff that records the card, **before** `/results` draws —
 * so `/rewards` reads a slot rather than doing arithmetic and a second visit pays nothing. Recorded
 * rather than computed here: the coins are already in the profile by the time this runs.
 */
export function recordReward(paid: RunReward): void {
  rewardValue = paid;
  notify();
}

/** Put a command in the one-shot slot, replacing any unconsumed one. */
export function issue(command: SessionCommand): void {
  commandValue = command;
  notify();
}

/** Read and consume the pending command, if any. A command runs at most once. */
export function take(): SessionCommand | null {
  const command = commandValue;
  commandValue = null;
  return command;
}

/** Whether a command is waiting, without consuming it. */
export function pending(): SessionCommand | null {
  return commandValue;
}

/** Forget the run — what `/game` does on unmount, so the card at `/results` survives. */
export function clearRun(): void {
  if (snapshotValue === null && commandValue === null) return;
  snapshotValue = null;
  commandValue = null;
  notify();
}

/** Forget everything, the card and the reward included. A fresh app session, or a test's `beforeEach`. */
export function clear(): void {
  const had =
    snapshotValue !== null ||
    resultValue !== null ||
    rewardValue !== null ||
    commandValue !== null;
  snapshotValue = null;
  resultValue = null;
  rewardValue = null;
  commandValue = null;
  if (had) notify();
}

/** Subscribe to snapshot/result/command changes. Returns the unsubscribe. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
