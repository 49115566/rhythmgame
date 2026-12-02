/**
 * The icon kit's glyph fit — the arithmetic behind `IconButton`'s and `PillButton`'s marks.
 *
 * Moved out of `components/IconButton.tsx` for the reason `stageMetrics.ts` moved out of
 * `DesignStage.tsx`: `IconButton.tsx` imports `react-native` and Skia, so a Node test cannot load
 * it, and the one thing worth proving about a glyph — that it is **centred on the circle it sits
 * in** — is arithmetic. One definition, two doors: the component imports it, and
 * `glyphMetrics.test.ts` pins it.
 *
 * # The bug this module is shaped around
 *
 * A React Native `View` with `borderWidth: 1.5` gives its absolutely-positioned children a
 * **content box** of `side − 3`, not the border box. A `Canvas` drawn with `StyleSheet.absoluteFill`
 * fills that content box, so it is 3 dp narrower than the circle it is meant to fill. Fitting a
 * 24-grid glyph to the *border* box therefore drew every glyph 1.5 dp right and 1.5 dp low of the
 * circle's centre — small, but the one thing an icon is not allowed to be.
 *
 * So the fit takes the border box **and** the border width and answers in content-box px. A caller
 * that draws into a content box of its own (a pill's leading slot) passes `0` for the border.
 *
 * # The 24-grid and the inset
 *
 * Every path in `IconButton.tsx#GLYPH_PATHS` is authored in a 24 × 24 box with a 2-unit stroke.
 * {@link GLYPH_INSET_FRACTION} is the margin kept between the grid and the content box's edge, and
 * it is a fraction rather than a constant so a glyph looks the same at every stage size. At `0.22`
 * a full-grid glyph's stroke reaches 0.80 of the content box — inside it, with clearance, which
 * `glyphMetrics.test.ts` asserts rather than eyeballs.
 *
 * No React, no React Native, no Skia: this file is loadable by `tsx --test`.
 */

/** The box every glyph path is authored in, in path units. */
export const GLYPH_GRID = 24;

/** `IconButton`'s stroked glyphs are drawn with this width, in path units. */
export const GLYPH_STROKE_UNITS = 2;

/** The margin between the 24-grid and the content box's edge, as a fraction of the shorter side. */
export const GLYPH_INSET_FRACTION = 0.22;

/** What a fit is: where the 24-grid sits, and how big it is, in screen px. */
export type GlyphFit = {
  /** The square the canvas actually fills, in screen px — the border box minus its border. */
  inner: number;
  /** The 24-grid's origin inside {@link inner}. */
  inset: number;
  /** Path units → screen px. */
  scale: number;
};

/**
 * Fit the 24-grid inside a bordered square.
 *
 * `borderWidth` is subtracted twice because a border is on all four sides. Values are floored at
 * zero so a first frame with no measurement yet reports a zero-sized fit rather than a negative
 * one — the same self-correcting convention `stageMetrics.ts` uses for the stage.
 */
export function glyphFit(borderBoxSide: number, borderWidth = 0): GlyphFit {
  const inner = Math.max(0, borderBoxSide - 2 * Math.max(0, borderWidth));
  const inset = inner * GLYPH_INSET_FRACTION;
  const scale = Math.max(0, inner - inset * 2) / GLYPH_GRID;
  return { inner, inset, scale };
}

/**
 * Where one point of the 24-grid lands inside the content box, in screen px.
 *
 * The single place the `inset + gridPoint × scale` transform is written. `glyphCentre` and
 * `glyphStrokeReach` are both this function at a named point, which is what keeps a test's idea of
 * "centred" and the component's identical rather than two similar sums.
 */
export function gridPointIn(fit: GlyphFit, point: number): number {
  return fit.inset + point * fit.scale;
}

/**
 * The 24-grid's centre, in content-box px. This is what has to equal {@link GlyphFit.inner} / 2.
 *
 * `GLYPH_GRID / 2` is `12`, and it is written as a quotient rather than a literal so a widened grid
 * moves the centre with it.
 */
export function glyphCentre(fit: GlyphFit): { x: number; y: number } {
  const centre = gridPointIn(fit, GLYPH_GRID / 2);
  return { x: centre, y: centre };
}

/**
 * How far the stroke of a full-grid glyph reaches past the grid, in screen px.
 *
 * Half the stroke, because a stroke straddles its path. A caller that needs "does this fit" asks
 * `gridPointIn(fit, GLYPH_GRID) + glyphStrokeReach(fit) <= fit.inner`.
 */
export function glyphStrokeReach(fit: GlyphFit): number {
  return (GLYPH_STROKE_UNITS / 2) * fit.scale;
}
