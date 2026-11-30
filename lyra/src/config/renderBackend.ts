/**
 * The single source of truth for how the game draws.
 *
 * `project-description.md` §5.1 makes Skia the baseline and `react-native-svg`
 * the documented fallback. This constant is where that verdict lives, so the
 * fallback costs one edit instead of a rewrite: phase 3 reads `RENDER_BACKEND`
 * and never re-decides.
 *
 * **The verdict is recorded in `lyra/docs/device-testing.md`, § "Render backend
 * decision"** (written by milestone 6, filled by milestone 7). Milestone 7 is
 * the only turn allowed to flip this value, and only on the evidence of the
 * device session; nothing else in the app should ever write it.
 *
 * Milestone 3's probe (`src/spike/RenderProbe.tsx`) defaults its on-screen
 * toggle to this value so the session starts on the committed backend, but the
 * toggle is live state and never writes back here — otherwise a tap on the
 * phone could silently change what phase 3 inherits.
 *
 * This file has no imports on purpose: it must stay a leaf, so that importing
 * the verdict never drags React, React Native or a renderer into a caller.
 */

/**
 * Skia (`@shopify/react-native-skia`) is the baseline; `svg` is the fallback
 * (`react-native-svg`), drawn from the same geometry helper.
 */
export type RenderBackend = 'skia' | 'svg';

/** Committed default. Milestone 7 changes this only if the device said so. */
export const RENDER_BACKEND: RenderBackend = 'skia';
