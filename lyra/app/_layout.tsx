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
      <Stack screenOptions={{ headerShown: false }} />
    </SafeAreaProvider>
  );
}
