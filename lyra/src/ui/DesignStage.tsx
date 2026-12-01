import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DESIGN_CANVAS, DESIGN_STAGE_ASPECT } from '@/design/canvas';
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

export type Insets = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export type WindowSize = {
  width: number;
  height: number;
};

export type StageMetrics = {
  /** Stage width in screen pixels (dp). Always 16:10 with `stageHeight`. */
  stageWidth: number;
  /** Stage height in screen pixels (dp). Always 16:10 with `stageWidth`. */
  stageHeight: number;
  /** Design-px → screen-px. `screenPx = designPx * scale`. */
  scale: number;
  /** Window size the metrics were computed from, for on-screen readouts. */
  windowWidth: number;
  windowHeight: number;
  /** The safe-area insets the available area was reduced by. */
  insets: Insets;
  /** Whether height or width was the binding constraint. */
  constrainedBy: 'width' | 'height';
};

/**
 * The largest 16:10 rectangle inside the safe-area-adjusted area.
 *
 * Pure geometry — no React, no React Native — so it is testable by hand and
 * reusable if a later phase needs stage metrics outside a component (e.g. to
 * convert `bounds_pct` before a layout pass).
 *
 * Values are floats and never rounded up: rounding up would push the stage past
 * the available area and cause clipping.
 */
export function computeStageRect(window: WindowSize, insets: Insets): StageMetrics {
  const availableWidth = Math.max(0, window.width - insets.left - insets.right);
  const availableHeight = Math.max(0, window.height - insets.top - insets.bottom);

  const availableAspect = availableHeight > 0 ? availableWidth / availableHeight : 0;
  const heightConstrained = availableAspect > DESIGN_STAGE_ASPECT;

  const stageHeight = heightConstrained ? availableHeight : availableWidth / DESIGN_STAGE_ASPECT;
  const stageWidth = heightConstrained ? availableHeight * DESIGN_STAGE_ASPECT : availableWidth;

  return {
    stageWidth,
    stageHeight,
    scale: stageWidth / DESIGN_CANVAS.width,
    windowWidth: window.width,
    windowHeight: window.height,
    insets,
    constrainedBy: heightConstrained ? 'height' : 'width',
  };
}

export type DesignStageProps = {
  /**
   * Render prop rather than plain children: the stage size and `scale` are only
   * known after measurement, and later phases (milestone 3's `bounds_pct`
   * helper) need those numbers without measuring a second time.
   */
  children: (metrics: StageMetrics) => React.ReactNode;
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
export function DesignStage({ children }: DesignStageProps) {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const metrics = computeStageRect(window, insets);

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
