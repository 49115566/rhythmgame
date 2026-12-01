/**
 * The design canvas — one definition of 1600×1000, for code that must run in Node.
 *
 * `project-description.md` §3.8 fixes the specs as a 1600×1000 (16:10) landscape
 * canvas. Every `bounds_pct` value in the wireframes and every design-px
 * coordinate in the app is relative to it, so it needs exactly one definition.
 *
 * # Why this is not in `DesignStage.tsx`
 *
 * It was, until phase 3's milestone 1. The geometry helpers that convert
 * `bounds_pct` into pixels are pure arithmetic and belong in a module the Node
 * test runner can import — but `DesignStage.tsx` imports `react-native`, which a
 * bare `node` process cannot resolve. Splitting the two constants out is what
 * makes `src/game/geometry.ts` testable without a device.
 *
 * So: **no imports here at all**. `DesignStage.tsx` re-exports `DESIGN_CANVAS`
 * (and `DESIGN_STAGE_ASPECT`) so existing callers keep their import path.
 */

/** 16:10, the wireframe canvas aspect ratio. */
export const DESIGN_STAGE_ASPECT = 16 / 10;

/** The reference canvas every `bounds_pct` value in the wireframes is a % of. */
export const DESIGN_CANVAS = { width: 1600, height: 1000 } as const;

/**
 * Gameplay's design canvas height, in design px — phase 4, milestone 1.
 *
 * Gameplay's canvas is **as wide as the device and 1000 design px tall**: the height is a
 * design constant and the width a device fact, which is what makes the playfield span the
 * phone instead of letterboxing inside a 16:10 stage. Phase 4's plan, decision 1.
 *
 * A literal rather than `DESIGN_CANVAS.height`, deliberately. The two are equal today and a
 * test pins that, so moving either is a visible change; an alias would silently move every
 * gameplay `y` — the playfield top, the centre, the HUD's vertical boxes — whenever the
 * wireframe canvas changed, and the wireframe canvas is the *menus'* contract, not
 * gameplay's. Gameplay's vertical geometry must be stable for its own reasons.
 */
export const GAMEPLAY_CANVAS_HEIGHT = 1000;

/**
 * The gameplay canvas width for a device aspect — `round(aspect × 1000)`.
 *
 * Rounded because a canvas width is a pixel count: a fractional one produces fractional lane
 * spawn points for no gain, and `geometry.ts#gameplayLayout` already rounds its own inset.
 *
 * The guard is for a stage that has not been measured yet. `computeStageRect` can legitimately
 * report a zero-height window on the first frame before the safe-area provider has metrics;
 * `0 × 1000` would be a degenerate canvas that draws nothing, and a negative or `NaN` aspect
 * would be worse. Falling back to the reference width keeps the first frame drawing the
 * *shipped* layout for one frame instead of an empty one — the same choice
 * `fitCanvasInto` makes by returning `scale: 0` for a degenerate box.
 */
export function canvasWidthForAspect(aspect: number): number {
  if (!Number.isFinite(aspect) || aspect <= 0) return DESIGN_CANVAS.width;
  return Math.round(aspect * GAMEPLAY_CANVAS_HEIGHT);
}
