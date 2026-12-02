import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as ScreenOrientation from 'expo-screen-orientation';

import { MenuBgmHost } from '@/audio/MenuBgmHost';
import { SfxHost } from '@/audio/SfxHost';
import { SaveHost } from '@/persistence/SaveHost';
import { TelemetryHost } from '@/telemetry/TelemetryHost';

export default function RootLayout() {
  // `app.json`'s `orientation: "landscape"` is build-time config for a native
  // build; inside Expo Go (this phase's only target) the running app has to
  // lock itself. LANDSCAPE, not LANDSCAPE_LEFT: milestone 7 rotates the phone
  // all four ways and the app must stay landscape through the 180° flip.
  //
  // Failures are swallowed to a warn on purpose — `app/spike/index.tsx` reads the
  // lock back with `getOrientationLockAsync()` and prints it, so a failed lock
  // shows up on screen as `DEFAULT` instead of disappearing into a log. Do not
  // export an error flag from a route file; expo-router owns those exports.
  useEffect(() => {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch((error: unknown) => {
      console.warn('[lyra] landscape lock failed', error);
    });
  }, []);

  return (
    <SafeAreaProvider>
      {/* Runtime twin of `app.json`'s `statusBar.hidden`: config alone is not proof. */}
      <StatusBar hidden />
      {/*
       * The menu BGM owner — phase 6, milestone 6.
       *
       * It sits **outside** the `Stack`, and that placement is the whole feature rather than a
       * tidy-up: this is the only component that stays mounted across every menu, so the loop
       * survives Home → Shop → back instead of restarting on each navigation (decision 8). A
       * player owned by a screen would be released when that screen unmounted.
       *
       * It renders `null` and starts nothing on its own: iOS will not begin an audio session
       * before a gesture, so the player is created by the tap-to-start press on `/`
       * (`startMenuBgm()`). This host only decides *whether* it should be heard —
       * `menuBgmShouldPlay(pathname)` — which is how the loop stops at `/game` and resumes
       * when the player is back in a menu.
       */}
      <MenuBgmHost />
      {/*
       * The one-shot SFX owner — phase 9, milestone 5.
       *
       * One reason, and it is `MenuBgmHost`'s: **one owner**, so no screen creates a player. The
       * kit's `Stepper`, `ToggleRow` and `SectionTab` do not know which screen they are on, and a
       * player per control would be a player per press; Results, Rewards and the break window each
       * need one cue. So four native players live here, created on mount and released on unmount,
       * and every caller uses `playUiSfx`'s fire-and-forget function instead.
       *
       * It renders `null` and holds no policy: which cue plays on which route is `sfx.ts`'s (an
       * exclusion list, so `/results` and `/rewards` — outside the loop's allowlist — still tick),
       * and what the SFX volume means is `@/feedback/cues#sfxGainFor`'s. It deliberately never calls
       * `setAudioModeAsync`: the session belongs to `MenuBgmHost` (the loop) and `useSongClock` (the
       * song's `doNotMix`), and re-configuring it here would fight both.
       *
       * The placement is required rather than tidy. It must sit **after `MenuBgmHost` and before
       * `SaveHost`** so all three pre-existing order assertions survive — `menuScreens.test.ts`'s
       * `audioAt < stackAt`, `save.test.ts`'s `audioAt < saveAt < stackAt` and
       * `telemetryScreens.test.ts`'s four-way order — and so this host, like the other three, is a
       * sibling of the `Stack` rather than a screen's child.
       */}
      <SfxHost />
      {/*
       * The save owner — phase 7, milestone 6.
       *
       * Mounted **outside** the `Stack`, for the same reason as the audio host above and one of its
       * own: this component must outlive every route, because it owns the store subscription that
       * turns a tap into a write. A host inside a route would mount and unmount with navigation,
       * and the ordering guarantee `save.ts` states — read first, subscribe after — would restart
       * on every screen change.
       *
       * It renders `null` and no screen reads it. The policy is `src/persistence/save.ts`'s (the
       * key, the version-2 format, the migration, the 400 ms coalescing window and the
       * no-write-before-load rule); this host only mounts it and stops it. It must sit **after**
       * `MenuBgmHost` and **before** `<Stack>`: `menuScreens.test.ts` asserts the audio host
       * precedes the stack, and the save host must not disturb that assertion.
       */}
      <SaveHost />
      {/*
       * The telemetry recorder — phase 8, milestone 2.
       *
       * Mounted **outside** the `Stack`, for the two reasons the hosts above give and one of its
       * own: it must outlive every route, because it owns the session whose read-before-write
       * ordering would otherwise restart on every screen change — and it is the only component that
       * sees every route once, which is what makes a `screenView` loggable at all.
       *
       * It renders `null` and no screen reads it. The policy is `src/telemetry/store.ts`'s and
       * `src/telemetry/logSession.ts`'s (the key, the ring buffer, the 400 ms window, the freeze and
       * the no-write-before-load rule); this host only mounts it, stops it, and logs the pathname.
       *
       * It must sit **after** `SaveHost` and **before** `<Stack>`: `menuScreens.test.ts` asserts the
       * audio host precedes the stack, `save.test.ts` asserts `audioAt < saveAt < stackAt`, and this
       * host must not disturb either. `telemetryScreens.test.ts` pins the full four-way order.
       */}
      <TelemetryHost />
      {/*
       * `gestureEnabled: false` on `/game` only, for one concrete reason: iOS's
       * interactive back-swipe starts at the screen edge, and three of the four hit
       * targets are near corners — so a flick or slide on the leftmost lanes would
       * otherwise be stolen by navigation mid-song (phase-3 plan risk 5). The cost —
       * no system back gesture on `/game` — is paid by milestone 7's Quit in the pause
       * menu.
       *
       * `/pause` is the phase's first `transparentModal` (§5.2's route list): the gameplay
       * screen stays mounted underneath, so the audio position and the clock's anchor
       * survive the menu. `gestureEnabled: false` there is not cosmetic — a
       * swipe-dismissed pause menu would leave a paused, visible game with no way back to
       * the menu, because `/game` has no back gesture either.
       *
       * `/shop-item` is the second, and it is the milestone-9 Skin Detail pop-up. The Shop
       * staying **mounted** under it is the feature rather than a side effect (phase-6 plan
       * decision 4, risk 8): a purchase notifies the profile store, both of the Shop's coin
       * pills re-render from that one read, and the scroll position is never rebuilt because
       * the screen was never unmounted. `gestureEnabled: false` is here for `/pause`'s
       * reason: a swipe-dismissed pop-up would be a modal that vanished without the player
       * pressing X, and the wireframe's only drawn way out is `close_button`
       * (`08_skin_detail_popup.json`'s `flows`: `skin_detail_popup → shop, trigger: X /
       * close`). The X in the pop-up and the hardware back both leave it, and a fade is the
       * whole transition — milestone 12 gave every *push* a slide and deliberately left both
       * modals on the fade; see the `screenOptions` note below.
       *
       * The menu loop needs no work for either: `MenuBgmHost` is outside the `Stack`, and
       * `menuBgm.ts#MENU_BGM_ROUTES` already allowlists `/shop-item`, so the music simply
       * continues under the pop-up without restarting.
       *
       * `/select` and `/results` need no options of their own: they are ordinary push/replace
       * targets and take the stack default below.
       *
       * `/seq` is the third `transparentModal`, and phase 8 milestone 5's — the Single Ease Question
       * the Test Kit raises when a task reaches its target (decision 7). `gestureEnabled: false` is
       * **stronger** here than on `/pause`: a swipe-dismissed pause menu leaves a paused game with no
       * way back, which is bad; a swipe-dismissed SEQ leaves a task `awaiting-seq` with no response,
       * which deletes a data point the phase exists to collect. The screen underneath must also stay
       * mounted, because the task completes *on* that screen — `/settings` after a note-speed change,
       * `/customization` after an equip, `/home` after a profile tap — and unmounting it would lose
       * the state the tester just created. `animation: 'fade'` for the reason both other modals give.
       *
       * The menu loop dips while it is up: `/seq` is not in `MENU_BGM_ROUTES` and this phase adds no
       * route to it (decision 11), so `usePathname()` reporting `/seq` stops the loop and answering
       * resumes it at the paused position. That is the allowlist working as designed, recorded in
       * `app/seq.tsx`'s header rather than discovered.
       */}
      {/*
       * Every push/replace between menus slides in horizontally — phase 6, milestone 12, §3.6.
       *
       * `animation` sits in `screenOptions` because the menu routes are ordinary stack targets
       * with no options of their own (`/select`, `/shop`, `/customization`, `/settings` and both
       * returns), and seven copies of one literal would be seven places for it to drift. It is
       * **not** the whole story: both `transparentModal`s set `animation: 'fade'` on their own
       * screens, which is what keeps a slide from dragging a modal whose entire point is that the
       * screen underneath stays put.
       *
       * `/` overrides it the other way. Start→Home is a `fade_from_bottom` so the splash dissolves
       * *up into* the menu rather than sliding in like a sibling — the plan's own wording ("the
       * Start→Home move as a `fade` upward"), and the one route that is a one-way entrance:
       * nothing pushes to `/`, and Home's return-to-start replaces.
       *
       * `animationDuration` is deliberately absent: iOS's native stack does not honour it, so a
       * tuned number would be a promise the platform does not keep. The durations this milestone
       * *can* control are `motion`'s in `src/ui/theme.ts`, and each names its caller there.
       */}
      <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
        <Stack.Screen name="index" options={{ animation: 'fade_from_bottom' }} />
        <Stack.Screen name="game" options={{ gestureEnabled: false }} />
        <Stack.Screen
          name="pause"
          options={{
            presentation: 'transparentModal',
            animation: 'fade',
            headerShown: false,
            gestureEnabled: false,
          }}
        />
        {/* The Shop's Skin Detail pop-up — milestone 9. A second fade-over modal; see above. */}
        <Stack.Screen
          name="shop-item"
          options={{
            presentation: 'transparentModal',
            animation: 'fade',
            headerShown: false,
            gestureEnabled: false,
          }}
        />
        {/* The SEQ — phase 8, milestone 5. A third fade-over modal; see the note above. */}
        <Stack.Screen
          name="seq"
          options={{
            presentation: 'transparentModal',
            animation: 'fade',
            headerShown: false,
            gestureEnabled: false,
          }}
        />
      </Stack>
    </SafeAreaProvider>
  );
}
