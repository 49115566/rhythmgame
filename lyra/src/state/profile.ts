/**
 * The player's profile — phase 6, milestone 2.
 *
 * `project-description.md` §3.5's "Player profile" is "level, XP, coins, per-song
 * best score/grade/accuracy, play count", and §3.5 also fixes the first-launch display:
 * "initialised to look like the sketches", which in `03_rewards_screen.json` is `LV 21`,
 * `Owned: 10,123` and a level bar about 45 % full. This file is that state and its first-launch
 * values; nothing here is arithmetic beyond the two derived helpers, because **the level/xp
 * arithmetic is phase 7's** (the plan's decision 2 says so outright, and a Rewards screen that
 * awards XP is not in phase 6).
 *
 * No React, no React Native: `economy.test.ts` and `store.test.ts` run against `INITIAL_PROFILE`
 * in Node.
 *
 * # `bests` is here, and it is the plan's one field-list omission
 *
 * Milestone 6 builds the profile sheet, and its file list is `app/index.tsx` + `app/home.tsx` — so
 * if per-song bests are not carried here, milestone 6 has to edit this file and the plan and the
 * history disagree about who owns it. They are all `null` at first launch: a best that defaulted
 * to `0`/`F` would draw a row saying the player failed a song they have never played, and "no
 * record" is a state the sheet has to render honestly anyway. The same convention
 * `sessionStore.snapshot()` uses with `null` for "no run".
 *
 * `playCount` lives inside `SongBest` rather than as a parallel record: they are always written
 * together (one finished run updates one song's best *and* increments its count), and two records
 * would be two chances to update one of them. `withBest` is that one writer, and it is phase 7's:
 * a best is written by a finished run, so nothing in phase 6 wrote one and every row read `—`.
 *
 * # Ownership is not restated here
 *
 * `ownedSkins` / `ownedPartners` come from `cosmetics.ts`'s `INITIAL_OWNED_*` rather than being
 * written out again, because "what the player owns at first launch" is a fact about the
 * catalogue's two SOLD/owned items (`primary` is both) and belongs beside them. A second list
 * would be a second answer to the question `economy.test.ts` pins.
 *
 * # `equipped` is the cosmetics type, not a second one
 *
 * `EquippedCosmetics` is declared in `cosmetics.ts` beside the ids it names, so `profile.ts` —
 * which speaks about coins and levels — does not have to be the file every cosmetic id change
 * touches. This is the shape `store.equip` preserves.
 */

import type { SongId } from '@/assets/types';
import type { GameplayResult } from '@/game/types';

import {
  INITIAL_EQUIPPED,
  INITIAL_OWNED_PARTNERS,
  INITIAL_OWNED_SKINS,
  type CosmeticPartnerId,
  type CosmeticSkinId,
  type EquippedCosmetics,
} from './cosmetics';

/* -------------------------------------------------------------------------- */
/* Per-song bests                                                             */
/* -------------------------------------------------------------------------- */

/** A stored best for one song and tier — §3.5's "best score/grade/accuracy, play count". */
export type SongBest = {
  readonly score: number;
  /** The results card's letter, as `scoring.ts` computes it. */
  readonly grade: 'SS' | 'S' | 'A' | 'B' | 'C' | 'D' | 'F';
  /** `0–1`, the contract's own unit (`GameplayResult.accuracy`). */
  readonly accuracy: number;
  readonly playCount: number;
};

/**
 * One best per song **and tier**.
 *
 * `ChartHeader` carries a level per difficulty and Song Select's medallions differ per tier, so a
 * single best per song would let an Easy clear overwrite an Expert score. Keyed
 * `Record<SongId, Record<DifficultyId, SongBest | null>>`, `null` = never played. `SongId`-total
 * rather than a sparse map so a new song is a `typecheck` failure here — the `registry.ts`
 * convention.
 */
export type SongBests = {
  readonly [song in SongId]: {
    readonly [tier in SongBestTier]: SongBest | null;
  };
};

/** The four tiers, re-exported as a type so `profile.ts` needs no `@/assets/types` value import. */
export type SongBestTier = 'easy' | 'normal' | 'hard' | 'expert';

/* -------------------------------------------------------------------------- */
/* The profile                                                                */
/* -------------------------------------------------------------------------- */

export type ProfileState = {
  /** §3.5 / `03_rewards_screen.json`: `LV 21` at first launch. */
  readonly level: number;
  /** Experience inside the current level, `0 … LEVEL_XP_SPAN`. */
  readonly xp: number;
  /** §3.5 / both shop wireframes: `10,123` at first launch. */
  readonly coins: number;
  readonly ownedSkins: readonly CosmeticSkinId[];
  readonly ownedPartners: readonly CosmeticPartnerId[];
  readonly equipped: EquippedCosmetics;
  readonly bests: SongBests;
};

/**
 * `Wireframe fact:` §3.5's three first-launch numbers — 10,123 coins, LV 21, one mission checked
 * (the mission lives in `missions.ts`).
 */
export const INITIAL_COINS = 10123;
export const INITIAL_LEVEL = 21;

/**
 * `Tuning choice:` a flat 1,000 XP per level, and 450 of it spent — 45 % of the bar.
 *
 * `03_rewards_screen.json` draws the level bar (`level_progress_bar`) without a fill fraction, so
 * "looks like the sketch" only means "partly full, not empty and not one hit from levelling". 450
 * of 1,000 is that. The *real* curve, the `+125` the same wireframe prints beside the bar, and
 * everything that awards XP are phase 7's; this pair exists so the bar has a value to draw and so
 * a test can state the 45 % rather than a screen inventing a number.
 */
export const LEVEL_XP_SPAN = 1000;
export const INITIAL_XP = 450;

/** An all-`null` bests table, built from the ids rather than written out — see the header. */
export function emptyBests(songIds: readonly SongId[]): SongBests {
  const bests: Record<string, Record<string, SongBest | null>> = {};
  for (const songId of songIds) {
    bests[songId] = { easy: null, normal: null, hard: null, expert: null };
  }
  // The loop above is total over `songIds`, and `SONG_IDS` is what the caller passes; the cast is
  // the one place this file asserts rather than proves, and `store.test.ts` asserts the result is
  // total over `SONG_IDS` with every leaf `null`.
  return bests as SongBests;
}

/**
 * The first-launch profile: the sketch's numbers, the catalogue's ownership, nothing played.
 *
 * A function, not a frozen constant: `store.resetToFirstLaunch()` must be able to hand the store a
 * fresh object with fresh arrays, so nothing a route kept a reference to can be mutated into the
 * "reset" store. `buildInitialProfile` takes the song ids as an argument because `@/assets/types`
 * is a type-only import in this file's header and `SONG_IDS` would be a value import — the caller
 * (`store.ts`) does the value import once.
 */
export function initialProfile(songIds: readonly SongId[]): ProfileState {
  return {
    level: INITIAL_LEVEL,
    xp: INITIAL_XP,
    coins: INITIAL_COINS,
    ownedSkins: [...INITIAL_OWNED_SKINS],
    ownedPartners: [...INITIAL_OWNED_PARTNERS],
    equipped: { ...INITIAL_EQUIPPED },
    bests: emptyBests(songIds),
  };
}

/* -------------------------------------------------------------------------- */
/* Recording a finished run                                                   */
/* -------------------------------------------------------------------------- */

/**
 * One finished run folded into the profile's bests — **pure**, and identity-preserving.
 *
 * `store.ts#completeRun` is the one caller, at the moment a run pays out; nothing else writes a best,
 * which is what keeps Home's rows and the coins the run earned from disagreeing about whether the run
 * happened.
 *
 * The two outcomes are deliberately different:
 *
 * - a **cleared** run always counts (`playCount + 1`) and writes `{score, grade, accuracy}` only when
 *   there is no record at that song/tier or its score is higher. A non-improving clear therefore
 *   keeps the *older* run's score, grade and accuracy together — they are one run's three facts, and
 *   splicing a new grade onto an old score would print a row no run ever produced;
 * - a **failed** run increments `playCount` only, and only where a record already exists. A run that
 *   recorded nothing has nothing to count against: creating a `0`/`F` record for a first failed
 *   attempt would make the sheet say the player failed a song they have not yet cleared.
 *
 * `playCount` is written but **not read** by anything today — Home's sheet shows score and grade —
 * and it is carried here because it is a §3.5 profile field and because the increment belongs beside
 * the record it counts. `profile.ts`'s own header explains why it lives inside `SongBest`.
 *
 * Returns the **same** profile object when nothing changed. That is load-bearing rather than tidy:
 * `store.ts` builds a snapshot only when an identity moved, so a failed run on a never-played tier
 * must not look like a profile edit.
 *
 * A card's numbers are sanitised on the way in, following `reward.ts`'s rule that a card is where a
 * number must not be able to become `NaN`: a non-finite score reads as 0 and accuracy is clamped into
 * `0–1`. Nothing else about the card is trusted or reinterpreted — the tier comes from
 * `card.difficulty`, whose union is `SongBestTier`'s.
 */
export function withBest(profile: ProfileState, card: GameplayResult): ProfileState {
  const tiers = profile.bests[card.songId];
  const previous = tiers[card.difficulty];

  if (card.outcome !== 'cleared') {
    // `quit` reaches here too — `session.endSession` produces no card for it, so the branch is a
    // statement about outcomes rather than a case anything can hit (see `reward.ts`'s header).
    if (previous === null) return profile;
    return withTierBest(profile, card.songId, card.difficulty, {
      ...previous,
      playCount: previous.playCount + 1,
    });
  }

  const score = Number.isFinite(card.score) ? card.score : 0;
  const accuracy = Number.isFinite(card.accuracy) ? Math.min(1, Math.max(0, card.accuracy)) : 0;

  if (previous !== null && score <= previous.score) {
    // Not an improvement: the record keeps the run that owns the score, its grade and its accuracy,
    // and only the count moves.
    return withTierBest(profile, card.songId, card.difficulty, {
      ...previous,
      playCount: previous.playCount + 1,
    });
  }

  return withTierBest(profile, card.songId, card.difficulty, {
    score,
    grade: card.grade,
    accuracy,
    playCount: (previous?.playCount ?? 0) + 1,
  });
}

/**
 * One profile with one song/tier slot replaced, rebuilding only that song's tier map and `bests`.
 *
 * The two casts are the price of a computed key over a union: `{ ...bests, [songId]: … }` is typed by
 * TypeScript with a `string` index signature, which is not `SongBests`. `emptyBests` above asserts the
 * same way and for the same reason — `SongBests` is total over `SONG_IDS`, and both keys here come
 * from a card's own `SongId`/`DifficultyId` fields. The result is checked by `store.test.ts`, which
 * reads a recorded best back out of the frozen snapshot.
 */
function withTierBest(
  profile: ProfileState,
  songId: SongId,
  tier: SongBestTier,
  best: SongBest,
): ProfileState {
  const song = { ...profile.bests[songId], [tier]: best } as SongBests[SongId];
  const bests = { ...profile.bests, [songId]: song } as SongBests;
  return { ...profile, bests };
}

/* -------------------------------------------------------------------------- */
/* The level bar                                                              */
/* -------------------------------------------------------------------------- */

/**
 * How full the level bar is, `0–1` — `03_rewards_screen.json#level_progress_bar`'s fill.
 *
 * Derived rather than stored so the bar cannot disagree with the two numbers beside it, and
 * clamped so a phase-7 XP award that overshoots the span draws a full bar instead of overflowing
 * its rect. `NaN` reads as 0, the same guard `handoff.ts#formatAccuracy` makes for the same reason.
 */
export function levelProgress(profile: ProfileState): number {
  if (!Number.isFinite(profile.xp)) return 0;
  return Math.min(1, Math.max(0, profile.xp / LEVEL_XP_SPAN));
}

/** The level label the wireframe draws: `LV 21`. */
export function formatLevelLabel(profile: ProfileState): string {
  return `LV ${profile.level}`;
}
