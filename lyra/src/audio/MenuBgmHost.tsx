/**
 * The menu BGM player — phase 6, milestone 6. **A file beyond the milestone's declared list**,
 * for the reason `menuBgm.ts` gives: decision 8 needs one owner that outlives a route, and the
 * policy half of it cannot reach `expo-audio` from Node.
 *
 * This file is the only place in the app that touches `expo-audio` for the menu loop. It
 * contains **no policy**: which routes play, what a volume means and where the loop wraps are
 * all `menuBgm.ts`'s, which is the half `menuBgm.test.ts` can prove.
 *
 * # One player, created on the gesture, owned by the layout
 *
 * Two constraints shape this file, and both are already recorded in the repository:
 *
 * 1. **iOS will not start an audio session before a gesture.** `app/index.tsx` has said so
 *    since phase 3, and `src/spike/AudioProbe.tsx` is the probe that proved it with the ringer
 *    switch off. So nothing is created at app start; `startMenuBgm()` is called by the
 *    tap-to-start press, and only by it.
 * 2. **`createAudioPlayer` never releases itself** (`useSongClock.ts` documents the trap). So
 *    the player is a module singleton with exactly one `remove()`, and that `remove()` is the
 *    `<MenuBgmHost>` unmount — the component `app/_layout.tsx` mounts once for the whole app.
 *
 * The singleton is why the loop survives navigation. A player owned by Home would be released
 * when Home unmounts, and the loop would restart — audibly, on every screen change. One owner
 * outside the stack is also what makes "stops at the song, resumes at the menu" a single
 * subscription rather than a rule every screen has to remember.
 *
 * # The gesture is the front door, and it is also the only priming
 *
 * A **deep link** to `/home` therefore starts with no music until the player returns to `/`
 * and taps. That is not an oversight: without a gesture iOS would refuse anyway, and a
 * splash'd-in loop that began silently and then appeared would be worse than a consistent
 * silence. The alternative — priming on the first touch anywhere — would make the volume
 * depend on which control the player happened to press first.
 *
 * # What this file does not do
 *
 * No SFX (the tap variations are milestone 11's, at the settings row that gates them), no
 * crossfade, no fade-in, and no `seekTo` — the loop region spans the whole buffer with the seam
 * fold already rendered into the audio, so `player.loop = true` on the file *is* looping the
 * region (`menuBgm.ts#MENU_BGM_LOOP` states it, `menuBgm.test.ts` pins it). No React state: the
 * host renders `null` and re-renders only when the store or the route changes.
 */

import { useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'expo-router';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import { MENU_BGM } from '@/assets/registry';
import { MENU_BGM_LOOP, menuBgmGain, menuBgmShouldPlay } from '@/audio/menuBgm';
import { snapshot, subscribe } from '@/state/store';

/* -------------------------------------------------------------------------- */
/* The one player                                                             */
/* -------------------------------------------------------------------------- */

/**
 * The menu loop's player, or `null` before the first gesture.
 *
 * A module singleton rather than a ref inside the host, because **the host mounts before any
 * gesture exists** and the thing that creates the player is a press on a different screen.
 * `app/_layout.tsx`'s host is what reads and releases it; the start screen's press is what
 * creates it. A ref would have to be lifted through the router to reach both.
 */
let player: AudioPlayer | null = null;

/** Whether the loop has been started at least once — i.e. whether there is a player to drive. */
export function menuBgmStarted(): boolean {
  return player !== null;
}

/**
 * Create the player and start the loop. **Called by the tap-to-start gesture and nothing else.**
 *
 * Idempotent by construction: a second call drives the existing player rather than creating a
 * second native one. That is the second line of defence against a double tap — the start
 * screen's own `startedRef` is the first — and it is the one that matters, because a duplicate
 * player is a leak that no screen can see and a `remove()` that can never find it.
 *
 * Failures are warned rather than thrown. The press also navigates, and a red box over Home
 * because the ringer switch or a media-services reset disagreed with us would cost the player
 * the screen they just asked for. The same reasoning `useSongClock.ts` gives for its
 * `setAudioModeAsync` catch.
 */
export function startMenuBgm(): void {
  const volume = menuBgmGain(snapshot().settings.bgmVolume);

  if (player !== null) {
    try {
      player.volume = volume;
      if (!player.playing) player.play();
    } catch (error: unknown) {
      console.warn('[lyra] menu BGM resume failed', error);
    }
    return;
  }

  /*
   * The session, before the player. `playsInSilentMode` because the loop is the menu's audio
   * and a phone on silent should still play it (phase 1's probe established the pair);
   * `doNotMix` for the reason `useSongClock.ts` asks for it — the menu loop must not be played
   * over another app's audio, and when the song takes the session this loop is paused anyway.
   */
  setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' }).catch((error: unknown) => {
    console.warn('[lyra] setAudioModeAsync failed for menu BGM; audio may be inaudible', error);
  });

  try {
    const created = createAudioPlayer(MENU_BGM.audio);
    created.loop = true;
    created.volume = volume;
    created.play();
    player = created;
  } catch (error: unknown) {
    console.warn('[lyra] menu BGM player could not be created', error);
  }
}

/** Pause the loop if it exists. Used by the host when the route leaves the menus. */
function pauseMenuBgm(): void {
  if (player === null) return;
  try {
    if (player.playing) player.pause();
  } catch (error: unknown) {
    console.warn('[lyra] menu BGM pause failed', error);
  }
}

/** Release the player. Called once, by the host's unmount. */
function releaseMenuBgm(): void {
  if (player === null) return;
  try {
    player.remove();
  } catch {
    // Already released — a native media-services reset can have taken it. `useSongClock` wraps
    // its teardown for the same reason.
  }
  player = null;
}

/* -------------------------------------------------------------------------- */
/* The host                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Mounted once, in `app/_layout.tsx`, inside `SafeAreaProvider` — the only component that stays
 * mounted across every menu, which is what makes "survives navigation without restarting" true.
 *
 * It renders `null`. Its whole job is two subscriptions:
 *
 * 1. **The route.** `usePathname()` decides play/pause through `menuBgmShouldPlay`, so entering
 *    `/game` pauses the loop and coming back to a menu resumes it — decision 8's "stops when a
 *    run starts and does not resume until the player is back in a menu", written once.
 * 2. **The settings.** `useSyncExternalStore` over the app store, so the BGM Volume row (and
 *    the delete-account reset, which restores 75) changes the gain live. A `0` volume is gain
 *    0 — silent — rather than a loop that ignores the slider (`menuBgmGain`).
 *
 * The route effect **never creates** the player. Before the tap-to-start gesture `player` is
 * `null` and both handlers are no-ops, which is what keeps iOS's gesture rule intact even
 * though this component was mounted long before any gesture.
 */
export function MenuBgmHost() {
  const pathname = usePathname();
  const app = useSyncExternalStore(subscribe, snapshot, snapshot);

  // The loop's gain follows the setting. Its own effect so a volume drag does not have to
  // re-run the route logic, and the route's identity is not what a store change means.
  const gain = menuBgmGain(app.settings.bgmVolume);
  useEffect(() => {
    if (player === null) return;
    try {
      player.volume = gain;
    } catch (error: unknown) {
      console.warn('[lyra] menu BGM gain could not be applied', error);
    }
  }, [gain]);

  // Play or pause for the route. `pathname` is the dependency; a store change that does not
  // touch the route must not restart the loop, which is why this is a separate effect.
  useEffect(() => {
    if (menuBgmShouldPlay(pathname)) {
      // A no-op until the tap-to-start gesture has created the player. Once it exists, coming
      // back from `/game` or `/results` resumes the same player at the position it was paused,
      // so the loop does not restart mid-phrase.
      if (player !== null && !player.playing) {
        try {
          player.play();
        } catch (error: unknown) {
          console.warn('[lyra] menu BGM could not resume', error);
        }
      }
      return;
    }
    pauseMenuBgm();
  }, [pathname]);

  // Teardown. The one `remove()` for the one player — see the header, and `useSongClock.ts`'s
  // identical note about a package that never releases itself.
  useEffect(() => releaseMenuBgm, []);

  return null;
}

/**
 * The loop's region, re-exported for a screen that wants to show it.
 *
 * `MENU_BGM_LOOP` describes the audio this host plays, so a reader of the owner does not have
 * to open `menuBgm.ts` to find out what "loop" means when the host only sets `loop = true`.
 */
export { MENU_BGM_LOOP };
