/**
 * The three daily missions — phase 6, milestone 2.
 *
 * `project-description.md` §3.5: "three missions derived from real events (e.g. 'clear 2 songs',
 * 'hit 1000 notes', 'earn 500 coins'), progress tracked, checkboxes tick, completion awards coins
 * which the Rewards screen reflects", initialised "with one checked" to look like
 * `03_rewards_screen.json`.
 *
 * **Nothing in phase 6 calls `advanceFrom`.** The mission economy that advances from real play —
 * awarding the completion coins, resetting the set daily — is phase 7's, and the plan's decision 2
 * says so ("the level/xp arithmetic is phase 7's"); the phase's own file list has no call site in
 * it. This module is the *shape* the Rewards screen (phase 7) reads and the reducer it will call,
 * built and tested now because the store has to publish something and a mission shape invented in
 * phase 7 would be a second answer to this one. The comment is here because a later reader will
 * otherwise reasonably "finish" the module.
 *
 * # Which mission is checked, and why it is the second
 *
 * §3.5 fixes the three texts; `03_rewards_screen.json#mission_rows` is a `checklist` element that
 * draws no row data, so which one is ticked is not in any spec. It is the second — "Hit 1,000
 * notes" — because it is the only one of the three whose completion is plausible from the starting
 * state the sketch draws: the player has 21 levels of history, so notes hit is the accumulated
 * counter that would already be over its target while "Clear 2 songs" resets daily. The next
 * milestone that draws the rows reads `MISSIONS_CHECKED_AT_FIRST_LAUNCH` (below) rather than a
 * literal index, so moving it is one number.
 *
 * # The wireframe *does* draw a `(2/4)` — on the third row
 *
 * This header previously recorded the opposite reading, and it was wrong: `03_rewards_screen.json`'s
 * `mission_rows.rows[2].text` is `"~~~ (mission placeholder)  (2/4)"`. So phase 7's Rewards screen
 * draws a `(progress/target)` caption on incomplete rows, from `MissionState`'s two numbers rather
 * than from the literal `2/4` — the wireframe's targets are squiggles and §3.5's are 2 / 1,000 /
 * 500 — and that is recorded as a deviation rather than left as a caption nothing explains.
 *
 * `advanceFrom` itself is unaffected: it reports progress as a count against those targets, and the
 * caption is the screen's formatting of it.
 *
 * # The day, and why the key is local rather than UTC
 *
 * §3.5 calls these "daily" missions, so phase 7's decision 8 resets the set when the calendar day
 * changes: `dayKeyOf` builds the key from the device's **local** date and `rollOverMissions`
 * compares two of them. `toISOString().slice(0, 10)` would be the one-line version and it is wrong —
 * it is UTC, so a tester in the Americas would watch their missions reset mid-evening and a tester
 * in Asia would see two days' play land on one key. `getFullYear`/`getMonth`/`getDate` are the
 * local getters, zero-padded so the string sorts and compares as a date.
 */

/* -------------------------------------------------------------------------- */
/* The shape                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * One mission.
 *
 * `complete` is stored rather than derived from `progress >= target` because completion is the
 * event that awards coins and it must be able to be true exactly once — a derived flag would
 * re-award on every render pass that reads it. The reducer keeps the two agree in the direction
 * that matters (it never leaves `complete` false when progress has passed the target).
 */
export type MissionState = {
  readonly id: MissionId;
  readonly label: string;
  readonly target: number;
  readonly progress: number;
  readonly complete: boolean;
  /** Coins the completion is worth. §3.5: "completion awards coins". */
  readonly rewardCoins: number;
};

export const MISSION_IDS = ['clear-songs', 'hit-notes', 'earn-coins'] as const;

export type MissionId = (typeof MISSION_IDS)[number];

/**
 * §3.5's three missions and their targets. The texts are §3.5's own examples, kept as written.
 *
 * `Tuning choice:` the three `rewardCoins` figures. §3.5 fixes that completion awards coins and
 * fixes no amount; these are small against a 10,123 balance on purpose, because the balance is a
 * sketch value and a mission set that more than doubled it would make the shop's prices
 * meaningless.
 */
export const MISSION_CATALOGUE: Readonly<Record<MissionId, Omit<MissionState, 'progress' | 'complete'>>> =
  Object.freeze({
    'clear-songs': Object.freeze({
      id: 'clear-songs',
      label: 'Clear 2 songs',
      target: 2,
      rewardCoins: 100,
    }),
    'hit-notes': Object.freeze({
      id: 'hit-notes',
      label: 'Hit 1,000 notes',
      target: 1000,
      rewardCoins: 100,
    }),
    'earn-coins': Object.freeze({
      id: 'earn-coins',
      label: 'Earn 500 coins',
      target: 500,
      rewardCoins: 100,
    }),
  });

/**
 * Which mission is already ticked at first launch: the second one.
 *
 * A named constant rather than a literal `1` inside `initialMissions`, because the reason it is
 * the second is a piece of reading (see the header) and the next phase may disagree; the test
 * pins this value, so changing it is deliberate and visible.
 */
export const MISSION_CHECKED_AT_FIRST_LAUNCH: MissionId = 'hit-notes';

/**
 * The first-launch mission set: the second mission complete, the other two at zero.
 *
 * The completed mission's `progress` is its own `target` — a mission drawn with a tick and `0 /
 * 1000` underneath would be the kind of card that makes a player distrust the counter.
 */
export function initialMissions(): readonly MissionState[] {
  return MISSION_IDS.map(id => {
    const mission = MISSION_CATALOGUE[id];
    const complete = id === MISSION_CHECKED_AT_FIRST_LAUNCH;
    return {
      id,
      label: mission.label,
      target: mission.target,
      progress: complete ? mission.target : 0,
      complete,
      rewardCoins: mission.rewardCoins,
    };
  });
}

/* -------------------------------------------------------------------------- */
/* The seam phase 7 calls                                                     */
/* -------------------------------------------------------------------------- */

/**
 * What one finished run contributes to the three counters.
 *
 * Deliberately plain counters rather than a `GameplayResult`: "clear 2 songs" reads `cleared`,
 * "hit 1,000 notes" reads notes *hit* (every judgement except a miss — a miss is a note the player
 * did not hit), and "earn 500 coins" reads the coins the run pays. A reducer over three numbers is
 * what phase 7 can extend without this module importing the session.
 */
export type MissionProgressEvent = {
  readonly cleared: boolean;
  readonly notesHit: number;
  readonly coinsEarned: number;
};

/**
 * Advance the three counters by one run's contribution, **pure** — a new array, no mutation of
 * the input.
 *
 * A mission that is already complete does not move: its target is reached and the wireframe draws
 * a tick, not `3 / 2`. Progress is clamped to the target for the same reason.
 *
 * Returns the missions only. Awarding the coins a completion is worth, and telling the player it
 * happened, are phase 7's — so this function cannot pay out twice by accident, and the caller that
 * does pay has to read `complete` before and after (which is the only place a double award can be
 * written, and now it is one place).
 */
export function advanceFrom(
  missions: readonly MissionState[],
  event: MissionProgressEvent,
): readonly MissionState[] {
  return missions.map(mission => {
    if (mission.complete) return mission;

    const delta = deltaFor(mission.id, event);
    if (delta <= 0) return mission;

    const progress = Math.min(mission.target, mission.progress + delta);
    return {
      ...mission,
      progress,
      complete: progress >= mission.target,
    };
  });
}

/**
 * Which counter one mission listens to. A `Record`, so a fourth mission fails `typecheck`.
 *
 * Every count is sanitised to a whole number ≥ 0 here, before the caller's `<= 0` guard: `Math.max(0,
 * Math.round(NaN))` is `NaN`, and `NaN <= 0` is false, so a `NaN` would otherwise slip through and
 * be stored as a progress value — which is the one thing a counter a screen draws must never be.
 */
function deltaFor(id: MissionId, event: MissionProgressEvent): number {
  switch (id) {
    case 'clear-songs':
      return event.cleared ? 1 : 0;
    case 'hit-notes':
      return wholeCount(event.notesHit);
    case 'earn-coins':
      return wholeCount(event.coinsEarned);
  }
}

/** A count as a whole number ≥ 0. A non-finite input counts as zero. */
function wholeCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/** How many of the three are complete — the "one mission checked" claim, as a number. */
export function completedCount(missions: readonly MissionState[]): number {
  return missions.filter(mission => mission.complete).length;
}

/* -------------------------------------------------------------------------- */
/* The daily rollover (phase 7, milestone 6 — decision 8)                     */
/* -------------------------------------------------------------------------- */

/**
 * A calendar day as a sortable, comparable key: local `YYYY-MM-DD`.
 *
 * Local getters, **not** `toISOString().slice(0, 10)`. That one-liner typechecks, reads correctly
 * in a UTC-configured test and is wrong on a phone: ISO-8601's date is cut at UTC midnight, so a
 * player in Los Angeles would have the daily set reset at 17:00 and a player in Tokyo would see one
 * evening's play counted against two days. `missions.test.ts` pins a 23:30 / next-day 00:30 pair for
 * exactly this.
 *
 * Zero-padding is what makes a string comparison of two keys equal a date comparison: without it
 * `2026-9-9` sorts after `2026-10-01`.
 */
export function dayKeyOf(date: Date): string {
  const year = date.getFullYear();
  // `getMonth` is 0-based and is the only one of the three that needs the +1.
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * The mission set for a new day, given the stored set and the day it was stored on.
 *
 * Two outcomes, and the identity in the first is load-bearing rather than tidy:
 *
 * - **same key** → the same array, by identity. `store.ts` builds a snapshot only when an identity
 *   moved, so an app that is used all day must not replace `missions` on every run — a new array of
 *   equal values would re-render every screen that reads them, 60 times a song.
 * - **different key** → a fresh set with all three incomplete and progress `0`. That is §3.5's
 *   zero-progress set, and the daily word means exactly this.
 *
 * **The rollover deliberately does not call `initialMissions()`.** That function ticks
 * `hit-notes`, because "one mission checked" is the *first-launch* state the sketch draws — and a
 * rollover that reused it would hand the player a pre-paid "Hit 1,000 notes" every midnight, which
 * is phase 7's risk 3 arriving once a day. The ticked mission comes back only on a genuine first
 * launch.
 *
 * A future or unrecognised `previousDay` rolls over for the same reason a past one does: the only
 * thing this function knows is that the keys differ, and carrying yesterday's (or a corrupt save's)
 * progress under a new key would be worse than a reset.
 */
export function rollOverMissions(
  missions: readonly MissionState[],
  previousDay: string,
  today: string,
): readonly MissionState[] {
  if (previousDay === today) return missions;
  return MISSION_IDS.map(id => {
    const mission = MISSION_CATALOGUE[id];
    return {
      id,
      label: mission.label,
      target: mission.target,
      progress: 0,
      complete: false,
      rewardCoins: mission.rewardCoins,
    };
  });
}

