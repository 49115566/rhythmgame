import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { DesignStage } from '@/ui/DesignStage';
import { HapticsProbe } from '@/spike/HapticsProbe';
import { colors, type as typography } from '@/ui/theme';

/**
 * `/spike/haptics` — the haptics probe route.
 *
 * Deliberately trivial: `app/_layout.tsx` hides every header
 * (`screenOptions={{ headerShown: false }}`), and `DesignStage` must be the root
 * element of a screen because it measures the window itself. So this file does
 * nothing but wrap the probe body in the stage and give the route an exit.
 *
 * The exit exists because a hidden header means no back button. It was added for
 * phase 1's session and is still needed now that the harness is a pushed route at
 * `/spike` rather than the landing screen.
 */
export default function HapticsRoute() {
  return (
    <DesignStage>
      {metrics => (
        <View style={styles.root}>
          <HapticsProbe metrics={metrics} />
          <BackToHarness />
        </View>
      )}
    </DesignStage>
  );
}

function BackToHarness() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back to the spike harness"
      onPress={() => {
        // A direct deep link has nothing to go back to, so replace rather than
        // pop — an empty stack would leave the screen stuck. The harness moved
        // from `/` to `/spike` in milestone 9; `/` is the start screen now.
        if (router.canGoBack()) router.back();
        else router.replace('/spike');
      }}
      style={({ pressed }) => [styles.back, pressed && styles.backPressed]}>
      <Text style={styles.backText}>‹ harness</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  back: {
    position: 'absolute',
    top: 4,
    right: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: colors.surface,
  },
  backPressed: {
    opacity: 0.6,
  },
  backText: {
    ...typography.label,
    fontSize: 10,
    letterSpacing: 0.6,
    color: colors.textSecondary,
  },
});
