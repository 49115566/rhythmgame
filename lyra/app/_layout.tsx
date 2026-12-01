import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as ScreenOrientation from 'expo-screen-orientation';

export default function RootLayout() {
  // `app.json`'s `orientation: "landscape"` is build-time config for a native
  // build; inside Expo Go (this phase's only target) the running app has to
  // lock itself. LANDSCAPE, not LANDSCAPE_LEFT: milestone 7 rotates the phone
  // all four ways and the app must stay landscape through the 180° flip.
  //
  // Failures are swallowed to a warn on purpose — `app/index.tsx` reads the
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
       * `gestureEnabled: false` on `/game` only, for one concrete reason: iOS's
       * interactive back-swipe starts at the screen edge, and three of the four hit
       * targets are near corners — so a flick or slide on the leftmost lanes would
       * otherwise be stolen by navigation mid-song (phase-3 plan risk 5). The cost is
       * that `/game` has no system back gesture, which is why the route keeps its own
       * back affordance until milestone 7 lands Quit.
       */}
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="game" options={{ gestureEnabled: false }} />
      </Stack>
    </SafeAreaProvider>
  );
}
