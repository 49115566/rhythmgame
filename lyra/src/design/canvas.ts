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
