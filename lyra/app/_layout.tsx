import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as ScreenOrientation from 'expo-screen-orientation';

import { MenuBgmHost } from '@/audio/MenuBgmHost';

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
       * close`). The X in the pop-up and the hardware back both leave it; a fade out is the
       * whole transition until milestone 12 owns motion.
       *
       * The menu loop needs no work for either: `MenuBgmHost` is outside the `Stack`, and
       * `menuBgm.ts#MENU_BGM_ROUTES` already allowlists `/shop-item`, so the music simply
       * continues under the pop-up without restarting.
       *
       * `/select` and `/results` need no options: they are ordinary push/replace targets.
       */}
      <Stack screenOptions={{ headerShown: false }}>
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
      </Stack>
    </SafeAreaProvider>
  );
}
