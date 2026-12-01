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

import { DESIGN_STAGE_ASPECT, GAMEPLAY_CANVAS_HEIGHT, canvasWidthForAspect } from '@/design/canvas';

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
  /** Stage width in screen pixels (dp). `stageAspect` wide with `stageHeight`. */
  stageWidth: number;
  /** Stage height in screen pixels (dp). `stageWidth / stageHeight === stageAspect`. */
  stageHeight: number;
  /**
   * The design canvas this stage shows, in design px — phase 4, milestone 1.
   *
   * Gameplay's canvas is as wide as the device and `GAMEPLAY_CANVAS_HEIGHT` tall, so it is
   * **not** `DESIGN_CANVAS` for a non-16:10 stage: `width` is
   * `canvasWidthForAspect(stageAspect)` and `height` is a design constant. A consumer that
   * asks for `canvas.width` gets the width its `gameplayLayout` should be built from, which
   * is the whole point of the field — nothing has to re-derive the stage's aspect from
   * `stageWidth`/`stageHeight` and round it a second, possibly different, way.
   */
  canvas: { width: number; height: number };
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
 * The largest `aspect`-shaped rectangle inside the safe-area-adjusted area.
 *
 * `aspect` defaults to `DESIGN_STAGE_ASPECT` (16:10), which is every screen but gameplay:
 * the menus' layouts *are* the wireframe's pct grid and phase 6 will build to it. Gameplay
 * passes the device's own landscape aspect so its canvas spans the phone instead of
 * letterboxing — phase 4's plan, decision 1.
 *
 * `scale` is `stageHeight / canvas.height`, **not** `stageWidth / canvas.width`, and that is
 * load-bearing: gameplay's canvas height is a design constant (1000) while its width follows
 * the device, so deriving the scale from height is what keeps one design px the same number
 * of screen px on every device and in both landscape aspects. Deriving it from width would
 * make every vertical design px change meaning with the phone's aspect — the exact thing
 * decision 1 exists to prevent. For a 16:10 stage the two are the same value (bar at most one
 * ULP, in the height-constrained case), so every existing caller sees no numeric movement.
 *
 * Pure geometry — no React, no React Native — so it is testable by hand and reusable
 * outside a component (milestone 6's input conversion, and any `bounds_pct` arithmetic
 * that wants `scale` before a layout pass).
 *
 * Values are floats and never rounded up: rounding up would push the stage past the
 * available area and cause clipping.
 */
export function computeStageRect(window: WindowSize, insets: Insets, aspect: number = DESIGN_STAGE_ASPECT): StageMetrics {
  const availableWidth = Math.max(0, window.width - insets.left - insets.right);
  const availableHeight = Math.max(0, window.height - insets.top - insets.bottom);

  const availableAspect = availableHeight > 0 ? availableWidth / availableHeight : 0;
  const heightConstrained = availableAspect > aspect;

  const stageHeight = heightConstrained ? availableHeight : availableWidth / aspect;
  const stageWidth = heightConstrained ? availableHeight * aspect : availableWidth;

  const canvas = { width: canvasWidthForAspect(aspect), height: GAMEPLAY_CANVAS_HEIGHT };

  return {
    stageWidth,
    stageHeight,
    canvas,
    scale: stageHeight / canvas.height,
    windowWidth: window.width,
    windowHeight: window.height,
    insets,
    constrainedBy: heightConstrained ? 'height' : 'width',
  };
}
