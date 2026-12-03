/**
 * The menu shell fit — why a page's contents fill the phone.
 *
 * `project-description.md` §3.8 fixes the wireframes as a 1600 × 1000 (16:10) canvas, and every
 * menu screen draws its card from a `bounds_pct` in that canvas. Kept literally on a ~19.5:9 phone
 * the picture shrinks twice over: the stage letterboxes to 16:10 *and then* the card covers only
 * the fraction of the wireframe it was drawn at — Start's card is 58 % × 62 %, so on a phone whose
 * stage is the safe area it occupies about a third of the screen with the rest empty. That is the
 * reported defect: *"the page contents are contained in a rounded green box, but the box does not
 * take up the whole screen."*
 *
 * # What this module does, and what it deliberately does not
 *
 * It **re-maps a screen's whole drawing** onto a near-full-bleed shell with one uniform scale and
 * one translate. Every rect the screen places goes through the same affine map — the card, its
 * contents, the tabs that hang over its edge, the currency pill — so a screen's layout keeps its
 * exact relative geometry and simply grows. That is the property that makes this safe to apply to
 * a shipped layout: nothing is re-proportioned, so no relationship the wireframe states can change.
 *
 * What it does **not** do is edit the tables. `menuLayout.test.ts` audits every number in
 * `START_LAYOUT`, `HOME_LAYOUT` and the other seven against the committed wireframe JSON in four
 * directions, and that audit is the phase's strongest headless artifact. The tables therefore stay
 * provably wireframe-true and this module is a *derivation on top of them* — the same division
 * `startLayout.ts` makes for the logo and `glyphMetrics.ts` for an icon.
 *
 * # Why the shell is a fraction and not edge to edge
 *
 * A card drawn exactly to the screen's edges loses its own outline to the display's border, and a
 * neon rim at the very edge reads as a cut-off drawing rather than a card. {@link SHELL_INSET} is
 * the margin that keeps the rim visible, expressed as a fraction of the shorter canvas side so it
 * is the same optical weight on every phone.
 *
 * # The fit is computed in **canvas** px, not in percentage points
 *
 * A percentage is relative to two different spans: `w` of 58 is 58 % of 1600, `h` of 62 is 62 % of
 * 1000. Scaling in pct space would therefore stretch the drawing (a x-scale of 96/58 and a y-scale
 * of 96/62 are not the same number), and the round card corners would become ellipses. So the union
 * and the shell are both converted to canvas px first, and the single `scale` is the smaller of the
 * two ratios — *contain*, never *cover*, so nothing the screen draws is ever pushed off the stage.
 *
 * No React, no React Native: `menuRect` applies this, `screenShell.test.ts` pins it.
 */

import { pctRectToCanvas, type Pct, type Rect, type Size } from '@/game/geometry';

/** The margin kept between a fitted screen and the stage's edge, as a fraction of the shorter side. */
export const SHELL_INSET = 0.02;

/**
 * A uniform scale about an origin, in canvas px: `cartesian' = origin + cartesian × scale`.
 *
 * One transform for a whole screen rather than a per-rect adjustment, because "the contents keep
 * their relative positions" is exactly the statement that a single affine map makes true.
 */
export type Fit = {
  /** Canvas px → canvas px. */
  readonly scale: number;
  /** Where canvas px 0 lands, in canvas px, on the x axis. */
  readonly originX: number;
  /** Where canvas px 0 lands, in canvas px, on the y axis. */
  readonly originY: number;
};

/** No transform at all — what `menuRect` uses when a screen has not asked for a fit. */
export const IDENTITY_FIT: Fit = Object.freeze({ scale: 1, originX: 0, originY: 0 });

/**
 * The bounding box of a set of the screen's own rects, in pct.
 *
 * `null` when the screen names no keys, or when every key is missing from its table — a screen with
 * nothing to fit must fall back to the identity rather than to a degenerate scale.
 */
export function unionOf(
  layout: Readonly<Record<string, Pct>>,
  keys: readonly string[],
): Pct | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let seen = false;

  for (const key of keys) {
    const rect = layout[key];
    if (rect === undefined) continue;
    if (!Number.isFinite(rect.x) || !Number.isFinite(rect.y)) continue;
    if (!Number.isFinite(rect.w) || !Number.isFinite(rect.h)) continue;
    seen = true;
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.w);
    maxY = Math.max(maxY, rect.y + rect.h);
  }

  if (!seen || !(maxX > minX) || !(maxY > minY)) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/**
 * The fit that maps a screen's own rects onto a near-full-bleed shell.
 *
 * `keys` names the rects that must end up filling the screen — the screen's card, or both cards on
 * Shop and Settings. Everything else the screen draws is mapped through the same fit, which is why
 * this takes a list rather than one rect: Shop's two cards are 42 pct apart and a per-card fit would
 * tear the screen in half.
 *
 * # `shell` is the stage, expressed in the canvas's own units
 *
 * The default is the canvas itself, which is what a caller that has not measured a separate stage
 * wants. A menu passes the **phone's safe area converted into canvas units**
 * (`stageWidth / scale`, `stageHeight / scale`), because the two rectangles are different shapes:
 * the canvas stays at the wireframe's 16:10 so the pct grid keeps its proportions, while the stage
 * is the phone, which is wider. Without that distinction either the layout stretches (a pct grid on
 * a 2.17-aspect canvas makes a 2.01-aspect card 2.71) or it letterboxes.
 *
 * Answers {@link IDENTITY_FIT} for a screen that has nothing to fit or a canvas that has not been
 * measured yet, so the first frame draws the wireframe's own layout and is corrected as soon as the
 * stage is known — the self-correcting convention `DesignStage` and `glyphFit` both document.
 */
export function fitFor(
  layout: Readonly<Record<string, Pct>>,
  keys: readonly string[],
  canvas: Size,
  shell: Size = canvas,
  inset = SHELL_INSET,
): Fit {
  const unionPct = unionOf(layout, keys);
  if (unionPct === null) return IDENTITY_FIT;

  const union = pctRectToCanvas(unionPct, canvas);
  if (!(union.width > 0) || !(union.height > 0)) return IDENTITY_FIT;
  if (!(shell.width > 0) || !(shell.height > 0)) return IDENTITY_FIT;

  // The shell, in canvas px: the stage less a margin on every side. The margin is measured against
  // the union's own shorter side rather than the stage's, so it is the same optical gap between the
  // card and the glass on a phone as on the reference shape.
  const margin = Math.max(0, Math.min(1, inset)) * Math.min(shell.width, shell.height);
  const box = {
    x: margin,
    y: margin,
    width: Math.max(0, shell.width - 2 * margin),
    height: Math.max(0, shell.height - 2 * margin),
  };
  if (!(box.width > 0) || !(box.height > 0)) return IDENTITY_FIT;

  // **One** scale for both axes — contain, never cover. A fit that stretched to fill a wider stage
  // would make the card's round corners ellipses and its text wider than tall, which is the defect
  // this module exists to avoid rather than to introduce.
  const scale = Math.min(box.width / union.width, box.height / union.height);
  if (!Number.isFinite(scale) || !(scale > 0)) return IDENTITY_FIT;

  // Centre the union on the shell: one origin per axis, so the drawing grows about its own middle
  // rather than away from the stage's top-left corner.
  const originX = box.x + (box.width - union.width * scale) / 2 - union.x * scale;
  const originY = box.y + (box.height - union.height * scale) / 2 - union.y * scale;

  return { scale, originX, originY };
}

/**
 * The margin a **modal** keeps from the stage's edge, as a fraction of the shorter side.
 *
 * Twice {@link SHELL_INSET}, and that is the whole difference between the two fits: a page fills
 * the phone, while a modal has to stay visibly *inside* the screen it covers — the dimmed Shop
 * behind the pop-up is the point of a `transparentModal`. At 0.04 the card covers ~92 % of the
 * stage's shorter side and the drop shadow of the screen underneath still reads.
 */
export const MODAL_SHELL_INSET = 0.04;

/**
 * The fit that makes a **modal**'s card legible without hiding the screen it is a modal *of*.
 *
 * `fitFor` with a larger inset and its own name, because the two are different decisions and a
 * caller should not have to guess which constant belongs to which. Preferring the page fit here
 * would be the bug this function exists to fix in the other direction: at `SHELL_INSET` the pop-up
 * card covers a third of the stage and its 18 px flavour text lands at about 7 dp on a phone.
 *
 * `keys` names the rects that define "the modal", exactly as {@link fitFor}'s `keys` does — the
 * pop-up passes only `modalCard` because every other rect it draws is inside that card, so the
 * union *is* the card and the six children stay in registration with it.
 *
 * The wireframe's off-centre x is not preserved: `fitFor` centres the union on the shell, while
 * `08_skin_detail_popup.json` puts the card at `x: 31…51` of a 1600 px canvas because it draws the
 * Shop behind it at wireframe positions. The screen underneath is fitted too, so keeping the
 * modal's wireframe x would put the card beside its own backdrop rather than over it. Recorded in
 * `docs/wireframe-mapping.md`.
 */
export function modalFitFor(
  layout: Readonly<Record<string, Pct>>,
  keys: readonly string[],
  canvas: Size,
  shell: Size = canvas,
  inset = MODAL_SHELL_INSET,
): Fit {
  return fitFor(layout, keys, canvas, shell, inset);
}

/** One canvas-px rect through a fit. The single place the affine map is written. */
export function fitRect(rect: Rect, fit: Fit): Rect {
  return {
    x: fit.originX + rect.x * fit.scale,
    y: fit.originY + rect.y * fit.scale,
    width: rect.width * fit.scale,
    height: rect.height * fit.scale,
  };
}

/**
 * The rects each menu screen must fill the phone with — its card, or both cards.
 *
 * Named per screen rather than derived by "take the biggest rect", because the biggest rect is not
 * always the page: Song Select's `screenCard` is the page but `songList` is taller, and Home's
 * `mascot` is nearly the card's height. A list of key names is checkable against the table
 * (`screenShell.test.ts` does), and "which rect is the page" is a decision a screen owns rather
 * than a heuristic this module guesses.
 *
 * `start` is here even though Start's card was already enlarged by the last pass: it was enlarged
 * by filling the *stage*, and the card still covers 58 % × 62 % of that stage. The fit is what
 * takes it the rest of the way.
 *
 * The Skin Detail pop-up is deliberately **absent**, and the absence is a decision about *which*
 * fit rather than about whether to fit: it is a modal over the Shop, and a modal that filled the
 * screen would hide the screen it is a modal *of*. It therefore asks for {@link modalFitFor} with
 * the larger {@link MODAL_SHELL_INSET}, which grows its card to a legible size while leaving the
 * dimmed Shop visible at the edges. `screenShell.test.ts` pins both halves of that.
 */
export const SHELL_KEYS: Readonly<Record<string, readonly string[]>> = {
  start: ['screenCard'],
  home: ['screenCard'],
  select: ['screenCard'],
  // One union of both cards, so the two stay in registration: a per-card fit would tear the screen
  // apart at the gap between them.
  shop: ['shopCardSkins', 'shopCardPartner'],
  settings: ['gameSettingsCard', 'appSettingsCard'],
  customization: ['screenCard'],
  results: ['resultsCard'],
  rewards: ['rewardsCard'],
};
