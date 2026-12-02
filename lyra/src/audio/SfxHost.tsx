/**
 * The one-shot SFX player — phase 9, milestone 5.
 *
 * One component, mounted once in `app/_layout.tsx`, that owns every one-shot the app plays outside a
 * song: a menu tick, the Results stamp, the Rewards chime and the break charge. It is `MenuBgmHost`'s
 * shape for `MenuBgmHost`'s reason — **one owner**, so no screen creates a player — and it holds **no
 * policy**: which cue plays on which route is `sfx.ts`'s, and what a volume setting means is
 * `@/feedback/cues#sfxGainFor`'s, re-exported there.
 *
 * # Why one host and not a player per control
 *
 * `Stepper`, `ToggleRow` and `SectionTab` do not know which screen they are on, and a player per
 * component would be a player per press — a native allocation on every tap, and a `remove()` nobody
 * would remember to write. So the kit calls {@link playUiSfx}, which is a fire-and-forget module
 * function in this file, and this host is what creates and releases the four native players. That is
 * exactly how `TelemetryHost` + `telemetry/store.ts` already pair: a host binds the device seam, and
 * screens call a plain function.
 *
 * # The asset names live here, and nowhere else
 *
 * `sfx.ts` cannot reach `@/assets/registry` — `registry.ts` `require()`s every `.m4a`, which throws
 * under `tsx --test` — so it names the *file* and this file resolves it. That is not a layering
 * accident: a Metro asset must be named by a literal `require()` inside the module Metro bundles,
 * so `SFX[SFX_FILES[cue]]` here is the only place a one-shot's bytes are resolvable, and
 * `npm run bundle:check` is the proof they are.
 *
 * # No `setAudioModeAsync`, deliberately
 *
 * The session is `MenuBgmHost`'s (the menu loop) and `useSongClock`'s (the song, which asks for
 * `doNotMix`). `setAudioModeAsync` is global: calling it here would re-configure the session under a
 * playing song, which is the one mix decision this phase must not take. `app/shop-item.tsx` records
 * the same refusal for its chime. The cost is named rather than hidden — a tick pressed before the
 * tap-to-start gesture may be inaudible on a cold start, because iOS has not been given a session
 * yet — and it belongs in `docs/device-testing.md`'s playthrough, not in a fix here.
 *
 * # The gain is read at each play, not at mount
 *
 * `sfxGainFor(snapshot().settings)` runs inside {@link playUiSfx}, so dragging the SFX Volume slider
 * is heard on the next press without a restart. That is a **conscious divergence** from decision 6's
 * run-frozen gameplay settings (Note Speed, Offset, Tap Sounds are read once at run mount): a
 * one-shot's loudness is not an input to any judgement, so there is nothing to keep stable, and a
 * volume slider that only took effect after a restart is the bug the slider exists to avoid. It is
 * recorded in `docs/wireframe-mapping.md`'s cross-cutting notes so milestone 10's playthrough can
 * check it.
 *
 * # What this file does not do
 *
 * No React state — it renders `null`, and its only re-render is a pathname change. No haptics
 * (milestone 6), no tap sounds (`app/game.tsx`'s, gated by `tapSounds`), no latency compensation and
 * no per-cue gain. Nothing here releases a player a route created: `app/shop-item.tsx` keeps its own
 * chime, and `docs/wireframe-mapping.md` says why it was not migrated.
 */

import { useEffect } from 'react';
import { usePathname } from 'expo-router';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

import { SFX } from '@/assets/registry';
import { SFX_FILES, UI_SFX, sfxGainFor, sfxShouldPlay, type UiSfx } from '@/audio/sfx';
import { snapshot } from '@/state/store';

/* -------------------------------------------------------------------------- */
/* The players                                                                */
/* -------------------------------------------------------------------------- */

/**
 * One player per cue, or an empty record before the host mounts.
 *
 * A module-level record rather than a ref, because **the player is created by the host's mount and
 * played by a press on some other screen** — a control has no way to reach a ref inside a sibling
 * component, and lifting one through the router is the shape `MenuBgmHost`'s singleton already
 * rejects. Keyed by cue so a lookup is one read and there is no index to drift.
 */
const players: Partial<Record<UiSfx, AudioPlayer>> = {};

/**
 * The route the app is on, for {@link playUiSfx}.
 *
 * `''` until the host's first render writes it, and `''` is `sfxShouldPlay`'s "I do not know which
 * route this is" — so a press in the first frames of a cold launch is silent rather than judged
 * against a route the router has not settled on. Written from `usePathname()` on every render, which
 * is the one thing a module function cannot read itself.
 */
let currentPath = '';

/**
 * Play a one-shot. **Fire-and-forget, and safe to call from anywhere.**
 *
 * This is what the kit's controls and the three screens call. It decides nothing: `sfxShouldPlay`
 * answers the route question and `sfxGainFor` the loudness one, and both are `sfx.ts`'s and
 * `cues.ts`'s.
 *
 * Four properties, each load-bearing:
 *
 * - **No player is a no-op.** Before the host mounts and after it unmounts there is nothing to
 *   drive. A missing player must never cost the press that asked for it, so this returns instead of
 *   throwing.
 * - **The gain is applied before every play**, so a Settings drag is heard immediately — see the
 *   header.
 * - **`seekTo(0)` before `play()`,** because `createAudioPlayer` neither rewinds nor resets itself
 *   (`useSongClock.ts`): a player left at its end replays nothing, and a second press would be
 *   silent. The promise is awaited rather than raced so `play()` starts at the file's first frame.
 * - **Every failure is a warn.** The caller is a press handler that also navigates, toggles a
 *   setting or scores a note; a red box over it because a media-services reset disagreed with us
 *   would cost the player the thing they just did. `MenuBgmHost` and `useSongClock` catch the same
 *   way for the same reason.
 */
export function playUiSfx(cue: UiSfx): void {
  if (!sfxShouldPlay(currentPath, cue)) return;

  const player = players[cue];
  if (player === undefined) return;

  try {
    player.volume = sfxGainFor(snapshot().settings);
  } catch (error: unknown) {
    // A released player throws on assignment. The play below would too, so this is the early exit
    // that keeps one failed cue from producing two warnings.
    console.warn('[lyra] UI SFX gain could not be applied', error);
    return;
  }

  player
    .seekTo(0)
    .then(() => player.play())
    .catch((error: unknown) => {
      console.warn('[lyra] UI SFX could not play', error);
    });
}

/* -------------------------------------------------------------------------- */
/* The host                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Mounted once, in `app/_layout.tsx`, outside the `<Stack>`.
 *
 * It **creates the players on mount**, unlike `MenuBgmHost` which waits for a gesture: creating a
 * player is silent, iOS's gesture rule is about starting an *audio session*, and a one-shot that had
 * to be created by a press would have to be created by the press that also needs to hear it. The
 * first audible cue is the first press, and the session at that point belongs to whoever took it.
 *
 * Its unmount is the one `remove()` per player — `createAudioPlayer` never releases itself — and each
 * removal is wrapped because a native media-services reset can have taken a player already. A
 * failure to create one player loses that one sound and nothing else: the loop's `try` is per cue, so
 * a missing session cannot take the other three with it.
 */
export function SfxHost() {
  const pathname = usePathname();
  currentPath = pathname;

  useEffect(() => {
    for (const cue of UI_SFX) {
      try {
        players[cue] = createAudioPlayer(SFX[SFX_FILES[cue]]);
      } catch (error: unknown) {
        // One lost cue, not four. The press that asked for it still does its job.
        console.warn('[lyra] UI SFX player could not be created', cue, error);
      }
    }

    return () => {
      // `currentPath` is left alone: an empty route would make a press during teardown silent,
      // which is a judgement this host has no business making on the way out.
      for (const cue of UI_SFX) {
        const player = players[cue];
        delete players[cue];
        if (player === undefined) continue;
        try {
          player.remove();
        } catch {
          // Already released — a native media-services reset can have taken it. `shop-item.tsx`
          // and `useSongClock.ts` wrap their teardown for the same reason.
        }
      }
    };
  }, []);

  return null;
}
