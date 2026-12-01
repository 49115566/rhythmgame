import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DESIGN_CANVAS, DESIGN_STAGE_ASPECT } from '@/design/canvas';
import { computeStageRect } from './stageMetrics';
import type { Insets, StageMetrics, WindowSize } from './stageMetrics';
import { colors } from './theme';

/**
 * The 16:10 design stage.
 *
 * `project-description.md` §3.8: the specs are a 1600×1000 (16:10) landscape
 * canvas but an iPhone in landscape is ~19.5:9. The app therefore uses a *fixed
 * 16:10 design stage scaled to fit*, with background art extended to fill the
 * extra width and UI kept inside the stage. That preserves every `bounds_pct`
 * relationship from `wireframes/01_gameplay_screen.json` (`canvas` 1600×1000,
 * `playfield` at `{x:27, y:14, w:46, h:68}`) instead of distorting them.
 *
 * This is that idea in its smallest form. It exists in milestone 2 so every
 * `bounds_pct` consumer in later phases has one place to scale from.
 *
 * `DESIGN_CANVAS` and `DESIGN_STAGE_ASPECT` now live in `@/design/canvas`, a
 * module with no React Native import, so pure geometry can be tested in Node.
 * They are re-exported here so existing `@/ui/DesignStage` importers keep
 * working.
 */

export { DESIGN_CANVAS, DESIGN_STAGE_ASPECT };

/**
 * The stage arithmetic now lives in `@/ui/stageMetrics`, a module with **no React Native
 * import**, and is re-exported here so every existing `@/ui/DesignStage` importer keeps
 * working.
 *
 * It moved in milestone 6 for exactly the reason `@/design/canvas` moved in milestone 1:
 * the input layer converts a touch's stage px into design px by dividing by
 * `StageMetrics.scale`, and the test proving that round trip runs in Node — where a file
 * importing `react-native` cannot be loaded. One definition, two doors.
 */
export { computeStageRect };
export type { Insets, StageMetrics, WindowSize };

export type DesignStageProps = {
  /**
   * Render prop rather than plain children: the stage size and `scale` are only
   * known after measurement, and later phases (milestone 3's `bounds_pct`
   * helper) need those numbers without measuring a second time.
   */
  children: (metrics: StageMetrics) => React.ReactNode;
  /**
   * The stage's aspect ratio — **optional, defaulting to `DESIGN_STAGE_ASPECT`**.
   *
   * Additive on purpose: fourteen files import this component, every screen but gameplay
   * wants the wireframe's 16:10, and a required prop would have made the width job a
   * fourteen-file refactor. Gameplay passes its own landscape aspect so its canvas spans the
   * phone rather than letterboxing (phase 4, decision 1); the menus pass nothing and are
   * unchanged. See `@/ui/stageMetrics#computeStageRect`, which the value is forwarded to.
   */
  aspect?: number;
};

/**
 * DesignStage must be the **root element of a screen**, inside a
 * `SafeAreaProvider` (it is, via `app/_layout.tsx`). It measures the window
 * itself with `useWindowDimensions()` and the insets with
 * `useSafeAreaInsets()`, so nesting it inside a padded or partially-sized
 * container would give it the wrong available area. If a later phase needs that,
 * add explicit `window`/`insets` props rather than relying on context.
 *
 * `useSafeAreaInsets()` can legitimately be zero for the first frame before the
 * provider has metrics, so the stage briefly equals the full window and then
 * snaps to size. That is harmless and self-correcting — but it is why nothing
 * else should capture stage metrics once at mount; read them from the render
 * prop each render.
 */
export function DesignStage({ children, aspect }: DesignStageProps) {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const metrics = computeStageRect(window, insets, aspect);

  return (
    <View style={styles.letterbox}>
      <View
        style={[
          styles.safeArea,
          { paddingTop: insets.top, paddingRight: insets.right, paddingBottom: insets.bottom, paddingLeft: insets.left },
        ]}>
        <View
          style={[styles.stage, { width: metrics.stageWidth, height: metrics.stageHeight }]}>
          {children(metrics)}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  letterbox: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.letterbox,
  },
  safeArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    backgroundColor: colors.background,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
    overflow: 'hidden',
  },
});
