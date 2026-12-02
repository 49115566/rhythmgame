/**
 * The break supernova arithmetic — phase 9, milestone 3.
 *
 * `01_gameplay_screen.json#A_BREAK` describes two things, and this file is both of them: a
 * "faint white star appears" at the playfield centre, and "center star expands to fill the outer
 * rim" on a judged break. `Playfield.tsx` draws the rim *statically* — one stroked `Circle` at
 * `targetRingRadius('break')`, which `geometry.ts` defines as `hitRadiusPxFor('break')` so the
 * rim you see is the area a break touch claims. This module owns everything that moves inside it,
 * and `EffectsLayer.tsx` is the translation of these numbers into one Skia node.
 *
 * # Pure, and why that is the point
 *
 * The imports are `@/game/types` (types only) and one *value* from `@/game/tuning`
 * (`hitRadiusPxFor`, so the expansion ends on the drawn rim rather than near a number this file
 * invented). No React, no Skia, no asset registry — the same reachability rule `bursts.ts`,
 * `layout.ts` and `geometry.ts` follow, because a component that imports Skia cannot be loaded by
 * `tsx --test`, so every number a reviewer would otherwise take on trust has to live where a test
 * can import it.
 *
 * # The rim is a constant, not a call
 *
 * `BREAK_STAR_RIM_PX` is `hitRadiusPxFor('break')` evaluated **once at module load**, and every
 * worklet below reads the constant. That is `bursts.ts`'s `BURST_PEAK_RADIUS_PX` lesson: a worklet
 * may not call a plain function on the UI runtime, but a captured number is fine. The drift is
 * closed on the test side instead — `breakStar.test.ts` asserts `breakStarRadiusAtFull()`,
 * `BREAK_STAR_RIM_PX` and `tuning.ts`'s `BREAK_RADIUS_DESIGN_PX` are one number.
 *
 * # The window, which is the decision this milestone exists for
 *
 * A break is on the field for `travelMsFor(11)` ≈ 1454 ms before its instant and is judged within
 * ±100 ms of it, so "the star is on screen" cannot be the note's visibility: the star would be lit
 * for most of the song and the song has three breaks. Two bounded windows instead:
 *
 * ```
 * charge   [breakAtMs − BREAK_CHARGE_LEAD_MS,  breakAtMs + BREAK_EXPAND_MS)
 * expand   [judgedAtMs,                        judgedAtMs + BREAK_EXPAND_MS)
 * ```
 *
 * `activeBreakWindow` decides **when the charge is drawn at all**, and that is deliberately a
 * separate decision from the ramp. The ramp holds at `1` after `breakAtMs` (so a break the player
 * never touched leaves a fully charged star that simply withdraws when its window closes); the
 * window is what stops it sitting lit at the centre through the outro. Reading "and holds"
 * literally, with the ramp gating visibility, would give a 30.6 px star at opacity 0.35 for the
 * rest of the song — scenery, not feedback.
 *
 * The lead is 600 ms, matching the plan's `BREAK_CHARGE_LEAD_MS`, and that is **shorter than the
 * note is visible** (~1454 ms at the default speed). The plan's prose says "from the moment the
 * note becomes visible"; the constant says 600, and 600 is what ships: at 168 BPM it is one beat,
 * it is long enough to read as an approach rather than a pop, and a star lit for a second and a
 * half before every break would read as scenery for the very reason above. This is the plan's open
 * question 5, recorded here rather than left as a silent divergence.
 *
 * # A missed break charges and withdraws; it never expands
 *
 * `breakExpandProgress` is `null` until a break has been judged, and `breakStarFrame` only draws
 * the expansion when the judged instant falls **inside the window currently on screen**. That
 * second half matters: `judgedAtMs` is a shared value that outlives a single break, so a run that
 * hits break 1 and misses break 2 would otherwise have break 2's charge suppressed by break 1's
 * stale instant. Comparing the instant against the active window's own bounds makes the latch
 * per-break with no bookkeeping in the route.
 *
 * # Not here: which breaks exist
 *
 * `chart.ts` deliberately permits a break note outside `meta.breakSection`, and judgement refuses
 * to claim one. Such a note would still charge this star while never being judgeable — so it would
 * charge and withdraw, which is the miss reading, and every shipped chart puts all three of its
 * breaks inside the section. The fix, if a chart ever needs it, is `breakNoteTimesMs` gaining a
 * section argument; that is a different milestone's decision and it is not pre-empted here.
 *
 * # The stroke, which is the one thing Node cannot prove
 *
 * Skia multiplies a stroked `Path`'s width by the group transform, so a plain `3` would be
 * invisible at the base radius (scale 30.6) and a hairline at the rim (scale 170). The layer scales
 * a constant **unit** path and `breakStarStrokeUnit` divides the width by that scale, which keeps
 * the outline at `BREAK_STAR_STROKE_PX` design px at every radius. It is arithmetic a test can pin
 * and only a phone can confirm.
 */

import { PLAYFIELD_CENTRE } from '@/game/geometry';
import { hitRadiusPxFor } from '@/game/tuning';
import type { NoteInstance } from '@/game/types';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * How long the faint star charges before the break's instant, ms.
 *
 * **600 is one beat at 100 BPM and roughly 1.7 beats at 168**, so the charge reads as a
 * countdown rather than as a pop. It is deliberately shorter than the note's own
 * `travelMsFor(11)` ≈ 1454 ms (see the header): the star is feedback for the break's *approach*,
 * not a second copy of the note's flight.
 */
export const BREAK_CHARGE_LEAD_MS = 600;

/**
 * How long the supernova takes to reach the rim from the judged instant, ms.
 *
 * Under two beats at 168 BPM (714 ms), and shorter than `BURST_LIFETIME_MS`'s 420 ms plus the
 * charge's own settle — a break's own burst is over before the star arrives, so the two do not
 * compete for the same reading. 520 ms is also short enough that the expansion cannot still be
 * running when the next break's charge starts: the tightest gap between two breaks in any shipped
 * chart is 1715 ms, against `600 + 520 = 1120`.
 */
export const BREAK_EXPAND_MS = 520;

/** The rim, design px — `hitRadiusPxFor('break')`, the circle `Playfield.tsx` draws. Module-level
 * so the worklets below read a captured number rather than calling a plain function. */
export const BREAK_STAR_RIM_PX = hitRadiusPxFor('break');

/**
 * `Tuning choice:` the resting radius of the charged star as a fraction of the rim.
 *
 * `0.18` is the plan's number: the wireframe's centre star is 6 % of the canvas wide, scaled into
 * the rim. That is 30.6 design px — comfortably inside the 170 px rim it will fill, and small
 * enough that "the centre star expands" is a visible change in size rather than a nudge.
 */
export const BREAK_STAR_BASE_FRACTION = 0.18;

/**
 * `Tuning choice:` the charged star's opacity at full charge.
 *
 * **0.35 is the rim's own recorded faintness** (`Playfield.tsx` draws the rim at 0.35 and says why:
 * at 340 design px across it is the largest thing on the field). Reusing it makes the star and its
 * rim one object at rest, which is what `A_BREAK`'s "faint" asks for; the expansion is the only
 * thing on the field at full opacity, which is what makes it read as the event.
 */
export const BREAK_STAR_CHARGE_OPACITY = 0.35;

/** The star is five-pointed, as the wireframe's `break_star` icon is. */
export const BREAK_STAR_POINTS = 5;

/**
 * `Tuning choice:` the inner vertices' radius as a fraction of the outer ones.
 *
 * 0.42 is the ratio at which a five-point star reads as a star rather than as a pentagon (0.6 and
 * up) or as a pinwheel (under 0.3). It also sets how far the mitred points stick out, which is why
 * the layer joins them round.
 */
export const BREAK_STAR_INNER_FRACTION = 0.42;

/**
 * `Tuning choice:` the outline's width in design px — `PLAYFIELD_STROKE_PX`'s weight and the
 * wireframe's own `stroke_width_px` for this icon, so the star sits in the playfield's visual
 * language rather than beside it.
 */
export const BREAK_STAR_STROKE_PX = 3;

/**
 * The star's colour: white, and deliberately **not** the song's glow.
 *
 * `A_BREAK` says "faint white star". The rim around it already carries `SONG_PALETTE[…].glow` —
 * the one target that is the song's colour — and a white star inside a coloured rim is the reading
 * the sketch draws. Taking the palette here would also mean a new colour prop on a layer whose
 * header promises it reaches no palette and no registry.
 */
export const BREAK_STAR_COLOUR = '#ffffff';

/* -------------------------------------------------------------------------- */
/* The window                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * One break's live interval on the song's timeline, ms.
 *
 * The plan names `{startMs, endMs}`; `breakAtMs` is here as well so the charge ramp needs no
 * inverse arithmetic (`endMs - BREAK_EXPAND_MS`) at the one place that draws. The three are
 * computed together and `breakStar.test.ts` asserts both relationships, so the extra field cannot
 * drift from the two it sits between.
 */
export type BreakStarWindow = {
  /** `breakAtMs − BREAK_CHARGE_LEAD_MS`: the first instant the faint star is drawn. */
  startMs: number;
  /** The break note's own instant: full charge, and the instant a hit expands from (approx). */
  breakAtMs: number;
  /** `breakAtMs + BREAK_EXPAND_MS`, **exclusive**: at or past this the star is gone. */
  endMs: number;
};

/** The window a break at `breakAtMs` owns. See `BreakStarWindow`. */
export function breakStarWindow(breakAtMs: number): BreakStarWindow {
  'worklet';
  return {
    startMs: breakAtMs - BREAK_CHARGE_LEAD_MS,
    breakAtMs,
    endMs: breakAtMs + BREAK_EXPAND_MS,
  };
}

/**
 * The window containing `songTimeMs`, or `null` when the star should not be drawn at all.
 *
 * **This is the visibility decision**, and it is separate from the ramps on purpose (see the
 * header). `null` outside every window, `null` for an empty list and for a non-finite time, and
 * `null` in the gap between two breaks — the gaps are the reason it is a scan rather than
 * "the first break and hope".
 *
 * The window is half-open, `[startMs, endMs)`: at exactly `endMs` the star is over, which is what
 * lets "past the window draws nothing" be one predicate. If two windows ever overlapped, the
 * **later** break wins — the star charges for the next thing rather than the last one.
 */
export function activeBreakWindow(
  breakTimesMs: readonly number[],
  songTimeMs: number,
): BreakStarWindow | null {
  'worklet';
  if (!Number.isFinite(songTimeMs)) return null;

  let active: BreakStarWindow | null = null;
  for (let index = 0; index < breakTimesMs.length; index += 1) {
    const breakAtMs = breakTimesMs[index];
    if (!Number.isFinite(breakAtMs)) continue;

    const window = breakStarWindow(breakAtMs);
    if (songTimeMs < window.startMs || songTimeMs >= window.endMs) continue;
    if (active === null || window.breakAtMs > active.breakAtMs) active = window;
  }
  return active;
}

/**
 * Every break note's instant, ascending — which breaks the star charges for.
 *
 * A tested decision rather than a lambda in the route: a note is a break by its `type` alone, and
 * the sort makes `activeBreakWindow`'s "later wins" rule mean "the later break", not "the later
 * array entry". Non-finite times are dropped, because a window built from one can never be active
 * and a NaN in the list is a chart bug the star should not animate.
 *
 * **Not a worklet**: called once per run, on the JS thread, from a `useMemo`.
 */
export function breakNoteTimesMs(notes: readonly NoteInstance[]): readonly number[] {
  return notes
    .filter(note => note.type === 'break' && Number.isFinite(note.timeMs))
    .map(note => note.timeMs)
    .sort((a, b) => a - b);
}

/**
 * The point the star is drawn at: the first break note's hoisted target, or the playfield centre.
 *
 * Read from `NoteInstance.target` rather than computed, for `bursts.ts`'s reason — `rows.ts` aims
 * every break note at `layout.centre`, which is the same point `Playfield.tsx` draws the rim at, so
 * taking the note's own point means the star and its rim cannot disagree without the resolver
 * disagreeing with itself. `PLAYFIELD_CENTRE` is the fallback for a chart with no breaks at all,
 * where nothing is ever drawn.
 *
 * **Not a worklet**: called once per run, on the JS thread, from a `useMemo`.
 */
export function breakStarAnchor(notes: readonly NoteInstance[]): { x: number; y: number } {
  for (const note of notes) {
    if (note.type === 'break') return { x: note.target.x, y: note.target.y };
  }
  return PLAYFIELD_CENTRE;
}

/* -------------------------------------------------------------------------- */
/* The two ramps                                                              */
/* -------------------------------------------------------------------------- */

/** `value` clamped to `[0, 1]`, with `NaN` and every non-finite input landing on `0`. */
function clamp01(value: number): number {
  'worklet';
  if (!(value > 0)) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * How charged the faint star is: `0` at `breakAtMs − BREAK_CHARGE_LEAD_MS`, `1` at `breakAtMs`.
 *
 * Linear and clamped, and it **holds at 1 after the instant** — the ramp does not decide when the
 * star stops being drawn; `activeBreakWindow` does. `0` for a non-finite time, so an unanchored
 * clock draws nothing rather than a smear at `NaN`.
 */
export function breakChargeProgress(breakAtMs: number, songTimeMs: number): number {
  'worklet';
  if (!Number.isFinite(songTimeMs)) return 0;
  const elapsed = songTimeMs - (breakAtMs - BREAK_CHARGE_LEAD_MS);
  if (!(elapsed > 0)) return 0;
  if (elapsed >= BREAK_CHARGE_LEAD_MS) return 1;
  return elapsed / BREAK_CHARGE_LEAD_MS;
}

/**
 * How far the supernova has expanded: `0` at the judged instant, eased to `1` at
 * `judgedAtMs + BREAK_EXPAND_MS` and `1` after.
 *
 * **`null` means "no break was judged"** — the miss case, and the whole reason this returns a
 * union rather than a number. `NaN` is the absent instant (rather than `undefined`) because the
 * route writes `state.songTimeMs` into one `SharedValue<number>`, and `NaN` is this repository's
 * idiom for "not set" (`!(x >= 0)`).
 *
 * An **ease-out** (`1 − (1 − p)²`), like `burstRadiusPx`: a supernova is an impulse, and most of
 * the growth happening in the first frames is what makes the eye register the beat rather than a
 * circle inflating.
 */
export function breakExpandProgress(judgedAtMs: number, songTimeMs: number): number | null {
  'worklet';
  if (!Number.isFinite(judgedAtMs)) return null;

  const elapsed = songTimeMs - judgedAtMs;
  if (!(elapsed > 0)) return 0;
  if (elapsed >= BREAK_EXPAND_MS) return 1;

  const remaining = 1 - elapsed / BREAK_EXPAND_MS;
  return 1 - remaining * remaining;
}

/* -------------------------------------------------------------------------- */
/* The radii                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * The radius at `progress` through the expansion: the base radius at `0`, **exactly the rim at
 * `1`**, and never past it.
 *
 * The end point is a constant rather than a proportion because the rim is a drawn circle at
 * `hitRadiusPxFor('break')`: the expansion has to *land on* that line, which is why the two ends
 * are named here rather than interpolated from 0. `clamp01` is what makes a progress above 1
 * (or `NaN`) land on a finite, in-bounds radius.
 */
export function breakRadiusPx(progress: number): number {
  'worklet';
  const base = BREAK_STAR_RIM_PX * BREAK_STAR_BASE_FRACTION;
  return base + (BREAK_STAR_RIM_PX - base) * clamp01(progress);
}

/**
 * The charged star's radius at `charge`, design px: `0` at `0`, the base radius at `1`.
 *
 * The star **swells from nothing** rather than appearing at its resting size, which is what makes
 * "the radius is 0 before the charge" literally true of the drawing as well as of this function.
 */
export function breakChargeRadiusPx(charge: number): number {
  'worklet';
  return BREAK_STAR_RIM_PX * BREAK_STAR_BASE_FRACTION * clamp01(charge);
}

/**
 * The stroke width to hand a `<Path>` that is drawn under a `scale` of `radiusPx`, design px.
 *
 * Skia multiplies a stroked path's width by the group transform, so the unit path — scaled to
 * whatever the expansion has reached — needs `BREAK_STAR_STROKE_PX / radiusPx` to draw a
 * `BREAK_STAR_STROKE_PX`-wide outline. A zero (or non-finite) radius returns the plain width
 * rather than `Infinity`: at scale 0 nothing is drawn, and `Infinity` in a paint is a native
 * undefined behaviour for no gain.
 */
export function breakStarStrokeUnit(radiusPx: number): number {
  'worklet';
  if (!(radiusPx > 0)) return BREAK_STAR_STROKE_PX;
  return BREAK_STAR_STROKE_PX / radiusPx;
}

/* -------------------------------------------------------------------------- */
/* The frame                                                                  */
/* -------------------------------------------------------------------------- */

/** Everything `breakStarFrame` needs: the run's breaks, the judged instant, the clock. */
export type BreakStarFrameInput = {
  /** Every break note's instant, from `breakNoteTimesMs`. */
  breakTimesMs: readonly number[];
  /** Song time the current run last judged a **break** at, or `NaN` for "none yet". */
  judgedAtMs: number;
  /** The clock both halves are timed by. */
  songTimeMs: number;
};

/** What the layer draws: a radius in design px and an opacity. Nothing else is decided later. */
export type BreakStarFrame = {
  radiusPx: number;
  opacity: number;
};

/** "Draw nothing": a fresh object each call, so no caller can mutate what another one holds. */
function still(): BreakStarFrame {
  'worklet';
  return { radiusPx: 0, opacity: 0 };
}

/**
 * The one function the layer calls — the composition, so that "a missed break does not expand" is
 * a test rather than a promise.
 *
 * The precedence is **expansion first, charge second**:
 *
 * - **The expansion wins while its own break is the one being drawn.** Which break a latched
 *   instant belongs to is answered by `activeBreakWindow` at *that instant*, not at the current
 *   song time: a judgement lands within ±215 ms (the widest `bad` window) of its note, so it is
 *   always inside its own window, and a break judged earlier in the song can never suppress a
 *   later break's charge — its instant belongs to a window that is no longer current.
 * - **A hit break never reverts to showing its charge.** Once the expansion is over, the star is
 *   gone for the rest of that break's window, even though the charge ramp still reads `1` there.
 *   That is "a hit break never shows two stars" at the far end as well as at the near one.
 * - **Otherwise the charge**, radius and opacity both growing from 0 with the progress, and only
 *   while `activeBreakWindow` says the star is on screen at all.
 * - **Nothing** outside every window, which is also what a stalled clock (`NaN`) produces.
 *
 * The expansion is allowed to outlive the charge window on purpose. A hit up to 215 ms late starts
 * expanding after `breakAtMs` and therefore finishes after `breakAtMs + BREAK_EXPAND_MS`; clipping
 * it to the charge window would cut a legitimate hit's supernova off mid-flight. The tightest gap
 * between two shipped breaks is 1715 ms, so a 215 ms overrun cannot reach the next break.
 */
export function breakStarFrame({
  breakTimesMs,
  judgedAtMs,
  songTimeMs,
}: BreakStarFrameInput): BreakStarFrame {
  'worklet';
  if (!Number.isFinite(songTimeMs)) return still();

  const judgedWindow = activeBreakWindow(breakTimesMs, judgedAtMs);
  if (judgedWindow !== null && songTimeMs >= judgedAtMs) {
    const progress = breakExpandProgress(judgedAtMs, songTimeMs);
    // `progress` is never `null` here — `judgedWindow` already implies a finite instant — but
    // narrowing it with the same test the pure function uses keeps the two from drifting apart.
    if (progress !== null && progress < 1) {
      return { radiusPx: breakRadiusPx(progress), opacity: 1 - progress };
    }
    if (songTimeMs < judgedWindow.endMs) return still();
  }

  const window = activeBreakWindow(breakTimesMs, songTimeMs);
  if (window === null) return still();

  const charge = breakChargeProgress(window.breakAtMs, songTimeMs);
  return {
    radiusPx: breakChargeRadiusPx(charge),
    opacity: BREAK_STAR_CHARGE_OPACITY * charge,
  };
}

/* -------------------------------------------------------------------------- */
/* The star                                                                   */
/* -------------------------------------------------------------------------- */

/** Coordinates are rounded to four decimals, which is a ten-thousandth of a design px. */
const PATH_PRECISION = 1e4;

/** Rounded for the path string, and `-0` collapsed to `0` so the string is identical every run. */
function roundPathValue(value: number): number {
  const rounded = Math.round(value * PATH_PRECISION) / PATH_PRECISION;
  return rounded === 0 ? 0 : rounded;
}

/**
 * The star's vertices, centred on the origin, at `radiusPx` — ten of them, outer and inner
 * alternating, the first point straight up.
 *
 * A star rather than a circle because `A_BREAK` says the *centre star* expands: the thing that
 * fills the rim has to be the thing that was drawn there, or the expansion reads as a disc fading
 * in over a star. A negative or non-finite radius gives a degenerate star at the origin rather
 * than `NaN` vertices, so the layer never hands Skia a broken path.
 *
 * **Not a worklet**: the layer builds the path once at module load and scales it per frame, so this
 * runs on the JS thread only.
 */
export function breakStarPoints(radiusPx: number): { x: number; y: number }[] {
  const radius = Number.isFinite(radiusPx) && radiusPx > 0 ? radiusPx : 0;
  const inner = radius * BREAK_STAR_INNER_FRACTION;
  const points: { x: number; y: number }[] = [];

  for (let vertex = 0; vertex < BREAK_STAR_POINTS * 2; vertex += 1) {
    const r = vertex % 2 === 0 ? radius : inner;
    // `−π/2` puts the first outer point at the top, so the star is upright at every size.
    const angle = -Math.PI / 2 + (vertex * Math.PI) / BREAK_STAR_POINTS;
    points.push({ x: Math.cos(angle) * r, y: Math.sin(angle) * r });
  }

  return points;
}

/**
 * The star as an SVG path string at `radiusPx`, closed.
 *
 * A string rather than a `SkPath` object because the layer scales a **constant** unit path with a
 * group transform: building a path per frame would allocate on the UI runtime sixty times a second
 * for a shape whose only varying parameter is its scale.
 */
export function breakStarPath(radiusPx: number): string {
  const commands = breakStarPoints(radiusPx).map((point, index) => {
    const command = index === 0 ? 'M' : 'L';
    return `${command}${roundPathValue(point.x)} ${roundPathValue(point.y)}`;
  });
  return `${commands.join(' ')} Z`;
}

/**
 * The unit star, built once outside the screen.
 *
 * The layer draws this string at every radius: `radiusPx` 0 → the rim is a `scale` on the group,
 * so one immutable path serves the whole expansion and `breakStarStrokeUnit` keeps its outline at
 * three design px whatever that scale is.
 */
export const BREAK_STAR_UNIT_PATH = breakStarPath(1);
