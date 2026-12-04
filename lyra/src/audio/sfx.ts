/**
 * The one-shot SFX policy — phase 9, milestone 5.
 *
 * `project-description.md` §3.3 lists seven SFX, and phase 6 wired four of them: the tap sounds,
 * played under the song by `app/game.tsx`. The other three — `ui-tick`, `stamp-hit`
 * and `purchase-chime` — existed as assets with no consumer at all, and a fourth (`break-charge`)
 * had a consumer for its *visual* only. This module is the half of their wiring a Node test can
 * reach.
 *
 * The tap family has since grown from three rotating files to **five voices, one per note type**
 * (`noteVoice.ts` owns that mapping). Those are still not one-shots and are still not here — the
 * four cues below are menu and results sounds — but the count in this header is now nine SFX, not
 * seven.
 *
 * # Why this half is pure, and why the registry is never imported
 *
 * `registry.ts` `require()`s every `.m4a`, and a `require()` of an audio file throws a
 * `SyntaxError` under `tsx --test` (Node tries to parse the bytes as JavaScript). That is the wall
 * `menuBgm.ts` documents and every checkable audio module obeys, so this file takes the
 * **type** of an asset name from `@/assets/types` and nothing else: no React, no React Native, no
 * `expo-audio`, no registry, no store.
 *
 * The consequence is named rather than hidden: the *asset* is resolved by `SfxHost.tsx`, which is
 * the only file here that touches `expo-audio` and the only place a Metro asset name exists. This
 * module names the cue and the file it maps to ({@link SFX_FILES}); the host resolves
 * `SFX[SFX_FILES[cue]]`. That split is what lets `sfx.test.ts` prove the mapping is total by
 * reading `registry.ts` as text — the same registry scan `menuBgm.test.ts` makes for the loop.
 *
 * # The route gate is an exclusion list, and the game has one named exception
 *
 * The menu loop's policy is an **allowlist** because a new menu route should be silent until
 * someone says otherwise (`menuBgm.ts#MENU_BGM_ROUTES`). A one-shot's direction is the opposite: a
 * new screen's buttons should tick, because a press with no confirmation is the absence the player
 * notices, while a *missing* tick is a screen that behaves like every screen before it.
 *
 * So this is an exclusion list — {@link UI_SFX_ROUTE_EXCLUSIONS}, `['/game']`, the same shape
 * `MENU_BGM_PATH_EXCLUSIONS` uses — plus exactly one named exception. A flat list cannot express
 * the milestone's own gate ("`/game` refuses `ui-tick` and allows `break-charge`"), so the
 * exception is a second named constant ({@link UI_SFX_GAME_ALLOWED}) rather than a conditional
 * hidden inside the predicate. Two names, and a test that reads both.
 *
 * # What this file deliberately does not decide
 *
 * - **The gain.** `sfxGainFor` is **re-exported** from `@/feedback/cues`, not copied: one clamp,
 *   one non-finite rule, and `sfx.test.ts` asserts the two bindings are the same function object.
 * - **The session.** `MenuBgmHost` owns `setAudioModeAsync` and the `doNotMix` session; the SFX
 *   host inherits whatever session exists and must never re-configure it under a playing song.
 * - **The tap sounds.** `settings.tapSounds` gates the five note-voice players
 *   (`app/game.tsx`), not these cues. A menu tick gated on a gameplay toggle would make Settings
 *   silent for a reason a player cannot trace — recorded in `wireframe-mapping.md`'s
 *   cross-cutting notes.
 */

import type { SfxName } from '@/assets/types';

/* -------------------------------------------------------------------------- */
/* The cues                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The one-shots this milestone wires, in the order the app first needs them.
 *
 * Four, and each has exactly one consumer: `ui-tick` is the kit's state-changing controls,
 * `stamp-hit` is Results' stamp, `purchase-chime` is Rewards' credit, `break-charge` is the break
 * window in gameplay. `app/shop-item.tsx` plays its own `purchase-chime` deliberately (phase 6's
 * screen, and its test pins the player) — the two players are recorded in
 * `docs/wireframe-mapping.md` so a reader counting two finds the reason.
 *
 * The five note voices are **not** here: they are not one-shots but a per-note voice, they are
 * created per run by `app/game.tsx`, and they are gated by `tapSounds`. Adding them would give the
 * kit a way to play a note's hit on a menu press.
 */
export const UI_SFX = Object.freeze(['ui-tick', 'stamp-hit', 'purchase-chime', 'break-charge'] as const);

/** One one-shot. Closed, so a typo at a call site is a `typecheck` failure rather than a silence. */
export type UiSfx = (typeof UI_SFX)[number];

/**
 * The asset each cue plays, by registry name.
 *
 * One-to-one today, and typed `Record<UiSfx, SfxName>` anyway: the key side makes a cue without a
 * file a `typecheck` failure, and the value side makes a name that is not a registered `SfxName`
 * one too. The two unions happen to have the same members for these four, which is exactly why a
 * later cue that plays *another* cue's file (a second screen reusing the chime) must not be a
 * change to this record's shape.
 *
 * `sfx.test.ts` checks every value against the live `SFX_NAMES` tuple **and** finds its
 * `require()` line in `registry.ts`, because a value that is a legal `SfxName` but absent from the
 * registry's record would typecheck against `SFX_NAMES` and bundle as `undefined`.
 */
export const SFX_FILES: Readonly<Record<UiSfx, SfxName>> = Object.freeze({
  'ui-tick': 'ui-tick',
  'stamp-hit': 'stamp-hit',
  'purchase-chime': 'purchase-chime',
  'break-charge': 'break-charge',
});

/* -------------------------------------------------------------------------- */
/* The route gate                                                             */
/* -------------------------------------------------------------------------- */

/**
 * The one route one-shots do not play on.
 *
 * `/game` is where `useSongClock.ts` owns the audio and asks for a `doNotMix` session precisely so
 * nothing competes with the song; a menu tick there would be a second voice under the judgement
 * arithmetic. It is a **named** exclusion rather than a route that happens to be absent from an
 * allowlist (there is no allowlist here), so `sfx.test.ts` can assert this list is disjoint from
 * `MENU_BGM_ROUTES` — a one-shot policy that silently repeated the loop's allowlist would refuse
 * every screen the loop does not play music on, which is the whole of `/results` and `/rewards`,
 * the two screens this milestone silences last.
 */
export const UI_SFX_ROUTE_EXCLUSIONS: readonly string[] = Object.freeze(['/game']);

/**
 * The cues `/game` still plays — the named exception to {@link UI_SFX_ROUTE_EXCLUSIONS}.
 *
 * Exactly one, and it is the reason the milestone needed an exception at all: `break-charge` is
 * gameplay feedback, fired once per break window as the charge star lights, and it must be heard
 * *because* the song is playing. `ui-tick` is the opposite case and the one the gate exists for.
 *
 * A subset of {@link UI_SFX} by construction (the type says so) and asserted at runtime by
 * `sfx.test.ts`, so a name removed from `UI_SFX` without removing it here fails a test rather than
 * becoming unreachable-but-allowed.
 */
export const UI_SFX_GAME_ALLOWED: readonly UiSfx[] = Object.freeze(['break-charge']);

/**
 * Whether `cue` should be heard on `pathname`.
 *
 * Normalisation is `menuBgmShouldPlay`'s, character for character — query and hash first, then a
 * trailing slash, in that order — so the two audio policies cannot disagree about which route a
 * navigation landed on. A deep-linked `/rewards/?run=3` is `/rewards`, and the chime plays.
 *
 * A non-string or empty pathname is **silent**, for the loop's reason: `usePathname()` can report
 * `''` before the router settles, and the honest answer to "I do not know which route this is" is
 * not to make a noise. The host starts at `''` for the same reason, so a press in the first frames
 * of a cold launch is silent rather than wrongly judged.
 *
 * The exclusion wins over everything, and the exception is checked **before** the exclusion is
 * applied rather than after it, so there is one place the `/game` rule lives. `break-charge` on
 * `/game` is the only true answer that requires reading both constants.
 */
export function sfxShouldPlay(pathname: string, cue: UiSfx): boolean {
  if (typeof pathname !== 'string') return false;

  // Query and hash first, then a trailing slash — `/rewards/?x=1` normalises to `/rewards` rather
  // than leaving the slash behind the query. `menuBgm.ts` states the same rule.
  const path = pathname.split('?')[0].split('#')[0];
  const normalised = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
  if (normalised === '') return false;

  for (const excluded of UI_SFX_ROUTE_EXCLUSIONS) {
    if (normalised === excluded || normalised.startsWith(`${excluded}/`)) {
      // On an excluded route the exception decides. A `false` here would make `break-charge`
      // silent during the only song it exists for.
      return UI_SFX_GAME_ALLOWED.includes(cue);
    }
  }

  return true;
}

/* -------------------------------------------------------------------------- */
/* Gain                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * The SFX slider's value as a player gain — **the same function** `@/feedback/cues` exports.
 *
 * A re-export rather than a second implementation, and `sfx.test.ts` asserts the two bindings are
 * the same object: the rule that a `0`, a negative or a `NaN` volume is silence (rather than a
 * blast) is written once, in the vocabulary module that already states it. Anything else would be
 * two clamps that agree until one of them is edited — `app/shop-item.tsx`'s inline copy is the
 * pre-existing example, deliberately left alone because it is phase 6's file.
 */
export { sfxGainFor } from '@/feedback/cues';
