/**
 * The 16:10 design stage's arithmetic — phase 3, milestone 6.
 *
 * `computeStageRect` lived in `DesignStage.tsx` until this milestone, which was fine while
 * every caller was a component. Milestone 6's input layer is not: `mapping.ts` converts a
 * touch's stage px into design px by dividing by `StageMetrics.scale`, and the test that
 * proves that round trip has to run in Node — where `DesignStage.tsx`, which imports
 * `react-native` and `react-native-safe-area-context`, cannot be loaded.
 *
 * This is the same split, for the same reason, that `@/design/canvas` documents: pure
 * arithmetic moves out of the component that happens to use it, and the component
 * **re-exports** it so no import path has to change. Nothing here imports React or React
 * Native; the two types that describe a device's window and insets are declared locally as
 * structural shapes, which is what lets a test pass plain numbers.
 */

import { DESIGN_CANVAS, DESIGN_STAGE_ASPECT } from '@/design/canvas';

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
 * Pure geometry — no React, no React Native — so it is testable by hand and reusable
 * outside a component (milestone 6's input conversion, and any `bounds_pct` arithmetic
 * that wants `scale` before a layout pass).
 *
 * Values are floats and never rounded up: rounding up would push the stage past the
 * available area and cause clipping.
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
