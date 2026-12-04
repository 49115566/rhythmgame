import type { NoteType } from '@/assets/types';
import { DESIGN_CANVAS, GAMEPLAY_CANVAS_HEIGHT } from '@/design/canvas';
import { hitRadiusPxFor } from './tuning';

/**
 * Playfield geometry, from percentages to pixels — **the gameplay module**.
 *
 * This is phase 1's `src/spike/playfield.ts`, promoted deliberately rather than
 * depended on: phase 1's own risk 15 said phase 3 should copy the geometry out
 * of the probe, and this is that copy. The probe keeps its own values (note
 * tempo, radii) in `src/spike/playfield.ts`, which now re-exports this module so
 * `RenderProbe` never had to change an import.
 *
 * # The layout is a function of canvas width — phase 4, milestone 1
 *
 * `gameplayLayout(canvasWidth)` builds the whole layout for a given canvas width, and
 * **`gameplayLayout(1600)` is the reference instance**: the named exports below
 * (`PLAYFIELD`, `LANES`, …) are its fields, so every phase-3 caller keeps its import and
 * keeps working with the reference values.
 *
 * The vertical geometry is a design constant (`y = 140`, `y = 820`, `y = 480`, the spawn
 * box's 160 px height) and only `x` depends on the width. That is what makes a wide canvas
 * safe: `tuning.ts`'s radii, the judgement windows, the HUD's vertical boxes and every
 * timing value are `y`- or time-based and are untouched by width. Phase 4's decision 1.
 *
 * # The four corner lanes are the same length — the phase-1 wart is gone
 *
 * Until this milestone the spawn box was centred at `y = 460` while the playfield centre
 * was `y = 480`, so the upper rays left through the box's side edges and the lower rays
 * through its bottom edge: upper lanes 370.321 px, lower 412.607 px, **11.4 % apart**. The
 * box is now centred on the playfield centre, all four corner rays leave through a side edge
 * symmetrically, and the four corner-to-corner lane lengths are bit-for-bit equal. (The
 * *inset* lengths, `from` → target, differ by ≈1e-13 px because
 * `from + (corner − from)·t` rounds in a different order for two different `from` values —
 * float ordering, not a design difference; `geometry.test.ts` states both precisely.)
 * `geometry.test.ts` asserts the equality and records what changed.
 *
 * # Six lanes: the four corners plus the left and right edge midpoints
 *
 * The playfield carries **six** lanes since phase 4's milestone 8: the wireframe's four
 * corner rays, and two more aimed at the playfield's **left and right edge midpoints** —
 * `(playfield.x, 480)` and `(playfield.x + width, 480)`, i.e. the diamond's horizontal axis.
 * Left and right, not up and down: the top and bottom edge midpoints and the diamond's
 * vertical vertices are deliberately **not** lanes, so every target sits on the horizon line
 * the player's thumbs already rest on and none sits in the HUD's band at `y = 140`/`y = 820`.
 *
 * Two consequences a reader must not have to derive:
 *
 * - **The corner lanes are unchanged, to the bit.** Their inset still derives from the ring
 *   radius exactly as milestone 4 left it, so every pinned angle, unit vector and target
 *   coordinate in `geometry.test.ts` kept its value; only the lane *count* moved. The two
 *   edge lanes are appended to `LANE_ORDER` **after** the four corners, so a committed
 *   chart's `lane: 0–3` still means the same physical lane it always did.
 * - **The edge lanes are shorter per unit of travel.** An edge-midpoint target is inset from
 *   a *straight* edge, so the ring needs only `radius` of inset rather than
 *   `radius / min(|ux|, |uy|)`; the 120 px floor is therefore what places it, and its
 *   travelled length is 536.0 px at the reference width against the corner lanes' 524.934.
 *   That is **2.1 % longer**, i.e. one `travelMs` is still very nearly one pixel speed. The
 *   gap grows with canvas width — 10.4 % at 2027, 17.2 % at 2600 — because the corner inset
 *   grows with width while the edge inset sticks at the floor. Judgement is time-based, so
 *   this is a feel difference rather than a correctness one, and `geometry.test.ts` pins both
 *   ends of the range so an unrelated inset change cannot move it silently.
 *
 * The three spawn points on each side of the box are **43.4 px apart** at the reference width
 * (`436.596`, `480`, `523.404`), which is deliberate and measured: a tap's ink at
 * `NOTE_SCALE_AT_SPAWN` is ≈32.5 px across, so the three notes are distinct at spawn and
 * separate further as they travel. `geometry.test.ts` asserts the separation rather than
 * leaving it to a screenshot.
 *
 * # Two coordinate spaces, deliberately kept apart
 *
 * - **Design px** — the gameplay canvas: 1000 tall, as wide as the device. `bounds_pct`
 *   maps here by simple percentage arithmetic, and this is the space both renderers are
 *   handed. Skia reaches it with a scale `Group`, `react-native-svg` with a `viewBox`, so
 *   *neither* backend re-implements scaling and the two draw byte-identical coordinates.
 * - **Stage px** — the on-screen stage that `DesignStage` measures. Only
 *   `canvasRectToStage` / `canvasPointToStage` cross into it, and only a caller that needs
 *   screen pixels (hit testing) should.
 *
 * Pure functions and constants: no React, no React Native, no renderer. The imports are
 * `DESIGN_CANVAS` from `@/design/canvas` (the reference width) and `NoteType` as a *type*
 * from `@/assets/types`, both of which Node can load — which is what lets
 * `geometry.test.ts` run under `node --test` via `tsx`. `@/design/canvas` is where 1600 has
 * exactly one definition in the app; the type import is erased at compile time, so it
 * reaches nothing at run time.
 */

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };
export type Size = { width: number; height: number };

/** A `bounds_pct` box from the wireframe: percentage of the canvas, per axis. */
export type Pct = { x: number; y: number; w: number; h: number };
/** A `*_pct` point from the wireframe: percentage of the canvas, per axis. */
export type PointPct = { x: number; y: number };

/**
 * Percentage box → design px on `canvas`, which defaults to the **reference**
 * 1600×1000 canvas.
 *
 * The `canvas` parameter is phase 4 milestone 2's, and it is what makes a `bounds_pct` a
 * percentage *of something* rather than a percentage of 1600: gameplay's canvas is as wide
 * as the device, so the HUD's boxes have to be measured against `StageMetrics.canvas`
 * instead of the wireframe's. The percentages themselves do not change — that is the whole
 * point — only the canvas they are applied to. Existing callers pass nothing and are
 * unchanged.
 */
export function pctRectToCanvas(rect: Pct, canvas: Size = DESIGN_CANVAS): Rect {
  return {
    x: (rect.x / 100) * canvas.width,
    y: (rect.y / 100) * canvas.height,
    width: (rect.w / 100) * canvas.width,
    height: (rect.h / 100) * canvas.height,
  };
}

/** Percentage point → design px on `canvas`, defaulting to the **reference** canvas. */
export function pctPointToCanvas(point: PointPct, canvas: Size = DESIGN_CANVAS): Point {
  return {
    x: (point.x / 100) * canvas.width,
    y: (point.y / 100) * canvas.height,
  };
}

/** Design px → stage px, for callers that need screen coordinates. */
export function canvasRectToStage(rect: Rect, scale: number): Rect {
  return {
    x: rect.x * scale,
    y: rect.y * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  };
}

/** Design px → stage px, for callers that need screen coordinates. */
export function canvasPointToStage(point: Point, scale: number): Point {
  return { x: point.x * scale, y: point.y * scale };
}

export type CanvasFit = {
  /** Design px → box px. */
  scale: number;
  /** Centring offsets, because the box is rarely exactly 16:10. */
  offsetX: number;
  offsetY: number;
};

/**
 * Fit the **reference** 1600×1000 canvas inside an arbitrary box, centred — the
 * letterboxing `DesignStage` does for a 16:10 stage, for any smaller box (the render
 * probe's canvas column, and phase 3's playfield host).
 *
 * Reference-width on purpose: this is the *probe's* framing, where both backends draw the
 * wireframe's own canvas. Gameplay's device-width canvas does not go through it —
 * `stageMetrics.ts#computeStageRect` fits the stage and `gameplayLayout` builds the canvas.
 *
 * A degenerate box (first frame, before `onLayout` reports) yields `scale: 0`,
 * which draws nothing rather than drawing at the wrong size for one frame.
 */
export function fitCanvasInto(box: Size): CanvasFit {
  if (box.width <= 0 || box.height <= 0) {
    return { scale: 0, offsetX: 0, offsetY: 0 };
  }
  const scale = Math.min(box.width / DESIGN_CANVAS.width, box.height / DESIGN_CANVAS.height);
  return {
    scale,
    offsetX: (box.width - DESIGN_CANVAS.width * scale) / 2,
    offsetY: (box.height - DESIGN_CANVAS.height * scale) / 2,
  };
}

/* -------------------------------------------------------------------------- */
/* The layout's numbers                                                       */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` the playfield's horizontal inset as a fraction of canvas width.
 *
 * Replaces the wireframe's `27 %` left edge / `46 %` width. The playfield is no longer a
 * box inside the canvas — it *is* the canvas minus this inset — so 0.03 keeps a visible
 * margin at every device width instead of the 36 %-of-screen square phase 3 shipped.
 * Wireframe fidelity is traded consciously: phase 4's own instruction is that gameplay
 * spans the phone, and `lyra/docs/wireframe-mapping.md` records the deviation.
 */
export const PLAYFIELD_INSET_FRAC = 0.03;

/**
 * The clamp on that inset, in design px.
 *
 * Both bounds exist to stop the fraction degenerating at the ends of the plausible range:
 *
 * - **min 40** — at a narrow canvas the 3 % shrinks toward nothing and the playfield would
 *   touch the canvas edge, so the frame and the corner targets would be clipped. It binds
 *   below `40 / 0.03 ≈ 1333` px wide.
 * - **max 120** — on a very wide canvas 3 % grows without limit and the playfield would
 *   stop spanning the device, which is the entire point of the change. It binds above
 *   `120 / 0.03 = 4000` px wide.
 *
 * Between those two widths — which includes every phone, tablet and the three widths the
 * tests pin (1600, 2027, 2600) — the fraction is what applies.
 */
export const PLAYFIELD_INSET_MIN_PX = 40;
export const PLAYFIELD_INSET_MAX_PX = 120;

/** The playfield's top edge, design px. Unchanged from the wireframe: widening moves `x` only. */
export const PLAYFIELD_TOP_Y = 140;
/** The playfield's height, design px. Unchanged: the vertical extent must not move with width. */
export const PLAYFIELD_HEIGHT = 680;

/**
 * The playfield centre's `y`, design px — and the vanishing point's, and the spawn box's.
 *
 * `140 + 680 / 2 = 480`, which is the wireframe's `vanishing_point_pct.y` of 48 %. It is a
 * literal here rather than a sum of the two above so the centre and the vanishing point can
 * each be written as `(canvasWidth / 2, STAGE_CENTRE_Y)` — the structural equality phase 1's
 * consistency assertion depends on.
 */
export const STAGE_CENTRE_Y = 480;

/** The spawn box's height, design px. Unchanged from the wireframe's `h: 16`. */
export const SPAWN_BOX_HEIGHT = 160;

/**
 * The spawn box's half-width as a fraction of canvas width — `0.06 × W` each side.
 *
 * **One rounding, then doubled.** The plan's formula was `x: centre − round(0.06·W)` with
 * `w: round(0.12·W)`, and those two roundings disagree on odd widths: at W = 2027,
 * `round(0.06·2027) = 122` but `round(0.12·2027) = 243`, so the box spans 891.5…1134.5
 * around a canvas centre of 1013.5 and is **half a pixel off centre** — which makes the
 * upper-left lane 1.06 px longer than the upper-right and reintroduces, as a rounding, the
 * very asymmetry this milestone removes. Computing `halfWidth` once and using `2 × halfWidth`
 * makes the box exactly centred by construction, and `geometry.test.ts` asserts it.
 */
export const SPAWN_BOX_HALF_WIDTH_FRAC = 0.06;

/**
 * The **floor** on how far inward along its lane a hit target sits from its playfield anchor
 * (a corner, or — since the six-lane layout — an edge midpoint), in design px. The inset
 * actually used is derived per lane and carried on `Lane#inset`; `layout.targetInset` is the
 * value the four **corner** lanes share, which is what the layout's documented arithmetic and
 * the pinned reference coordinates are about.
 *
 * A target exactly at the anchor draws its ring half outside the playfield, and since phase 4's
 * milestone 4 the ring *is* the touch radius (80 for a corner), so the target has to move inward
 * far enough that the whole disc is on the field. It moves along its own lane, which changes no
 * angle (the inset point is on the `from → anchor` segment) and no timing (judgement is
 * time-based), i.e. it is visual only.
 *
 * # Why a floor and not the value
 *
 * The clearance the ring needs is **not** the inset: for a diagonal lane, moving `t` inward
 * gains `min(|ux|, |uy|) × t` of axis-aligned clearance, and that factor *shrinks as the canvas
 * widens* (0.412 at 1600, 0.336 at 2027, 0.268 at 2600) because a wider playfield makes the
 * lanes shallower. A single constant therefore cannot satisfy the invariant
 * `clearance ≥ ring radius` at every width: 2600 needs 299, and 299 at 1600 would buy 123 px of
 * clearance and shorten the lane by a fifth. So the requirement is inverted per width — see
 * `clearanceInset`, which solves it directly for any lane direction rather than by dividing by a
 * pre-computed factor:
 *
 * ```
 * inset = max(HIT_TARGET_INSET_MIN_PX, the smallest t with clearance(from + t·u) ≥ radius)
 * ```
 *
 * — which is milestone 4's replacement for the phase-1-era literal `HIT_TARGET_INSET_PX = 120`
 * (the value the plan predicted would merely need enlarging). That width-independent constant is
 * **gone** rather than re-pointed, because a single number that is right at 1600 is wrong at
 * 2027 and 2600 — the "constant that lies" this phase exists to remove. Read
 * `layout.targetInset`; at the reference width it is 195 for the corner lanes and 120 for the two
 * edge lanes. `geometry.test.ts`'s clearance assertion is the authority; the derivation exists to
 * satisfy it by construction rather than by a transcribed number.
 *
 * # The division-by-zero the six-lane layout would otherwise have walked into
 *
 * Milestone 4's derivation divided by `min(|ux|, |uy|)`, which is **zero** for a purely horizontal
 * lane — so the two edge lanes would have derived an `Infinity` inset and a target placed off the
 * canvas, with no crash to announce it. `clearanceInset` is written as "for each axis the target
 * moves along, how far must it move", so an axis with no motion contributes nothing instead of
 * contributing a division by zero, and a horizontal lane derives `radius / |ux| = 80` and then
 * takes the floor. `geometry.test.ts` asserts a finite, in-playfield target on every lane, which
 * is the regression trap for exactly this.
 *
 * 120 remains as the floor for two reasons: it is the value that shipped, and it keeps a narrow
 * canvas from pulling its targets right up against the centre. It is also what places the two
 * **edge** targets at every width — a straight-edge anchor needs only `radius / 1 = 80` of inset,
 * so the floor is the binding value there and the edge lanes exist between 120 and the corner
 * lanes' derived inset. It does **not** resolve the one place the two constraints genuinely
 * conflict. On a canvas narrow enough that the inset is a large fraction of the lane, the derived
 * inset puts a corner target inside the break's rim: at 500 px wide the derivation gives 153 and
 * the target sits 246.62 px from the centre, against a combined `break + corner` of 250. The
 * floor cannot help there because the derivation is already above it — the conflict is intrinsic,
 * not a clamp being too low. It resolves itself at ≈520 px wide and is gone for good by 700, where
 * the inset falls back to the floor. No landscape device produces a canvas that narrow
 * (`canvasWidthForAspect` sanitises an unmeasured stage; a 4:3 tablet is 1333 wide, where the
 * derivation gives 168 and clears by 80.13 px), so the resolution is to state the bound and assert
 * non-overlap over the widths devices actually have rather than to distort the ring to suit a
 * canvas that cannot occur.
 */
export const HIT_TARGET_INSET_MIN_PX = 120;

/**
 * The diamond's widest permitted aspect ratio, `halfWidth / halfHeight`.
 *
 * The wireframe's diamond is the playfield's four **edge midpoints**, which at 1600 × a
 * 1504 × 680 playfield gives a 1504 × 680 rhombus — an aspect of 2.21, already a band rather
 * than a diamond, and on a device-width playfield it degenerates further. The diamond is
 * therefore a **fixed-proportion rhombus**: full playfield height (so it still touches
 * `y = 140` and `y = 820`) with its half-width capped at `1.6 × halfHeight`. 1.6 is the
 * proportion the wireframe actually drew (736 × 680 is 1.08…, and the 16:10 stage's own
 * diamond is 1.6 at the cap) — it reads as a diamond at every width instead of flattening.
 */
export const DIAMOND_ASPECT_MAX = 1.6;

/** Smallest-first clamp — the one arithmetic this file needs twice. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/* -------------------------------------------------------------------------- */
/* Lanes                                                                      */
/* -------------------------------------------------------------------------- */

export type LaneId = 'upperLeft' | 'upperRight' | 'lowerLeft' | 'lowerRight' | 'left' | 'right';

/**
 * The four lanes that aim at a playfield **corner** — the wireframe's own four.
 *
 * A separate type from `LaneId` for one reason: `layout.corners` is keyed by it, so
 * `layout.corners.left` is a **compile error** rather than a nonsense point. The two edge
 * lanes have no corner, and typing them into the corner record is exactly the mistake a
 * `Record<LaneId, Point>` would let through silently.
 */
export type CornerLaneId = 'upperLeft' | 'upperRight' | 'lowerLeft' | 'lowerRight';

/** The two lanes added by the six-lane layout: the playfield's left and right edge midpoints. */
export type EdgeLaneId = 'left' | 'right';

/**
 * One of the six lanes: the wireframe's "four lane lines radiate from the
 * central vanishing area toward the four corners of the playfield", plus the two that aim at
 * the playfield's left and right edge midpoints, plus the spawn point where the lane leaves
 * the spawn box.
 *
 * `from` is the spawn point, just outside the vanishing point; `anchor` is the point the ray
 * runs toward before any inset — a playfield corner for the four corner lanes, an edge
 * midpoint for the two edge lanes; `to` is the hit target — **the anchor pulled `inset`
 * inward along the lane**, not the anchor itself. Notes travel `from` → `to`, so progress `1`
 * is where a note is judged, which is what the renderer's cull and the input layer's target
 * both mean by "the target".
 *
 * `inset` is carried per lane rather than read from the layout because the two edge lanes
 * derive a **different** inset from the four corner lanes: see `HIT_TARGET_INSET_MIN_PX` and
 * `gameplayLayout`.
 */
export type Lane = { id: LaneId; from: Point; anchor: Point; to: Point; inset: number };

/**
 * A lane as a number, for charts and arrays. `0–5` in `LANE_ORDER` order, which
 * is also the layout's own lane order — so `LANES[chartNote.lane]` is the lane that note
 * travels down, with no lookup function on the hot path.
 */
export type LaneIndex = 0 | 1 | 2 | 3 | 4 | 5;

/**
 * `LaneIndex` → `LaneId`. The first four are the wireframe's own reading order
 * (upper row left-to-right, then lower row), and the order must stay identical to the
 * order `gameplayLayout` builds `lanes` in — `geometry.test.ts` asserts exactly that,
 * because a chart's `lane: 2` silently meaning a different lane is a bug nothing else
 * would catch.
 *
 * # Why the two edge lanes are appended rather than interleaved
 *
 * `left` and `right` could sit at indices 1 and 4 in a left-to-right reading order, and that
 * would be pleasanter to author against. It is deliberately **not** what this order does: charts
 * were committed against 0–3 meaning the four corners, and renumbering them would silently
 * re-lane every note written before the edge lanes existed — a change with no visible cause, in a
 * file whose whole invariant is that a lane index means one physical lane. Appending costs a
 * reader one sentence of this comment and buys every existing chart keeping its meaning. The
 * authored charts can use the reading order they like *within* this mapping.
 */
export const LANE_ORDER = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight', 'left', 'right'] as const;

/** The four corner lanes in `LANE_ORDER` order — `LANE_ORDER.slice(0, 4)`, named for callers. */
export const CORNER_LANE_ORDER: readonly CornerLaneId[] = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * What a lane's **target** is doing at this instant — the three states of §6's "ghost endpoint".
 *
 * - `solid` — the lane is there to be hit: it is open, an opening arc has been performed for it, or
 *   a note is still on its way to it;
 * - `ghost` — an opening arc is on screen promising this lane and the release has not happened yet;
 * - `hidden` — there is nothing at this lane to show: it is closed with nothing in flight, or the arc
 *   that would have opened it is finally a Miss.
 */
export type LaneTargetState = 'solid' | 'ghost' | 'hidden';

/** Every lane's target state, by id — the sibling of `lanes.ts#LaneStates`, one level further out. */
export type LaneTargetStates = Record<LaneId, LaneTargetState>;

/*
 * These two live here rather than in `session.ts` (where phase 3 wrote them) for one reason: the
 * renderer must be able to name them. `playfield.test.ts`'s scope guard forbids `Playfield.tsx` from
 * importing `@/game/session` — even type-only — because the static art must have no route to the
 * reducer, and a type reference is a signal that the drawing has started modelling gameplay. So the
 * *vocabulary* moves to the module both sides already import, and `session.ts` re-exports it so its
 * own callers and its tests keep their imports. What a lane's target is doing belongs with what a
 * lane is; `lanes.ts#LaneState` — `open | closed | inFlux` — is the lane's own clock, and a target's
 * state is a question one level out from it, which is why the two are two modules rather than one.
 *
 * `session.ts#laneTargetStates` remains the only thing that derives them: this is a contract, not an
 * implementation. The strength ordering that composes them (`TARGET_STRENGTH`) stays private there,
 * because it is how the derivation decides, not part of what a caller is handed.
 */

/* -------------------------------------------------------------------------- */
/* The layout, as a function of canvas width                                  */
/* -------------------------------------------------------------------------- */

/**
 * Everything gameplay's geometry consists of, for one canvas width — phase 4, milestone 1.
 *
 * `corners` and `lanes` are both carried on purpose: a lane's `to` is the *hit target*, inset
 * from the corner, while the corner is still the thing the diamond and the lane rays are
 * built from. Conflating them is exactly the bug this milestone's inset would otherwise
 * introduce in milestone 2's renderer.
 */
export type GameplayLayout = {
  /** The canvas this layout is for: as wide as the device, `GAMEPLAY_CANVAS_HEIGHT` tall. */
  canvasWidth: number;
  canvasHeight: number;
  /** The clamped horizontal inset the playfield is drawn inside. */
  inset: number;
  /**
   * How far inward along its lane each **corner** hit target sits, in design px — **derived**, not
   * a constant: `max(HIT_TARGET_INSET_MIN_PX, clearanceInset(...))` for a corner lane's direction.
   * One value for all four corner lanes, because they are mirrors and their clearance factors are
   * equal to ~1e-13. See `HIT_TARGET_INSET_MIN_PX`.
   *
   * The two **edge** lanes carry their own value on `Lane#inset` (120 at every supported width,
   * because the floor is what places a straight-edge target). This field is deliberately the
   * corners' value rather than a maximum or a minimum: it is the quantity the layout's documented
   * arithmetic and every pinned reference coordinate describe, and an "inset" that silently meant
   * one lane group's number would be the kind of constant that lies.
   */
  targetInset: number;
  playfield: Rect;
  /** `(canvasWidth / 2, 480)` — inside the spawn box, where the lane rays converge. */
  vanishingPoint: Point;
  /** `(canvasWidth / 2, 480)` — equal to `vanishingPoint` by construction. */
  centre: Point;
  /** The box the six lanes emerge from, centred on `centre` on both axes. */
  spawnBox: Rect;
  /**
   * The playfield's four corners — where the four corner lane rays run toward, before the target
   * inset. Keyed by `CornerLaneId`, so `corners.left` is a compile error: the edge lanes have no
   * corner.
   */
  corners: Record<CornerLaneId, Point>;
  /**
   * What every lane's ray runs toward before the inset, corner and edge alike — `LANE_ORDER` order,
   * index for index. `Lane#anchor` is the same point; this record exists so a caller can read an
   * anchor by id without depending on the lane's index.
   */
  anchors: Record<LaneId, Point>;
  /** `LANE_ORDER` order, index for index. Each `to` is the inset hit target. */
  lanes: readonly Lane[];
  /** The fixed-proportion rhombus: four points, top → right → bottom → left. */
  diamond: readonly Point[];
  /** `diamond` as the SVG path string both renderers accept. */
  diamondPath: string;
};

/**
 * Where a ray from `origin` through `target` leaves `box`.
 *
 * The vanishing point sits inside the spawn box, so every lane ray crosses the
 * box exactly once: take the smallest positive parameter of the four axis
 * boundary crossings. For the reference layout's upper-left lane this is
 * `(704, 436.5957…)` — the point the notes there emerge from, derived rather than
 * hand-placed.
 *
 * A ray with one zero component (the two edge lanes, `dy === 0`) skips the corresponding axis
 * entirely and leaves through a vertical edge, which is the branch that was never exercised until
 * the six-lane layout and is why the test suite now sweeps those lanes.
 */
export function rayBoxExit(origin: Point, target: Point, box: Rect): Point {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;

  let t = Number.POSITIVE_INFINITY;
  if (dx > 0) t = Math.min(t, (box.x + box.width - origin.x) / dx);
  else if (dx < 0) t = Math.min(t, (box.x - origin.x) / dx);
  if (dy > 0) t = Math.min(t, (box.y + box.height - origin.y) / dy);
  else if (dy < 0) t = Math.min(t, (box.y - origin.y) / dy);

  if (!Number.isFinite(t)) return { x: origin.x, y: origin.y };
  return { x: origin.x + dx * t, y: origin.y + dy * t };
}

/**
 * How far along a lane a target must move back from its `anchor` for its ring to clear
 * `playfield`'s edge, in design px — the derivation `HIT_TARGET_INSET_MIN_PX` documents.
 *
 * # Why the answer is `radius / |axis unit|` and not a distance measured from `from`
 *
 * The inset is taken **at the anchor end**: `to = anchor − inset · u`, where `u` is the outward
 * unit vector. Every anchor this layout uses is *on* the playfield's boundary (a corner or an edge
 * midpoint), so the target's clearance to the near edge is exactly `inset × |u_axis|` on each axis
 * it travels along, and the ring fits when that reaches the ring radius on **both** axes:
 *
 * ```
 * u         = normalize(anchor − from)
 * inset     = max over axes with u_axis ≠ 0 of  radius / |u_axis|
 * ```
 *
 * Which is milestone 4's `radius / min(|ux|, |uy|)` for a diagonal lane — algebraically the same
 * number, written without the division that a horizontal lane would poison. A lane with
 * `u.y === 0` therefore derives `radius / 1 = 80` rather than an `Infinity` that would place its
 * target off the canvas with nothing to announce it. That is the whole reason the six-lane layout
 * rewrote this derivation instead of reusing it: `min(|ux|, |uy|)` is zero for exactly the two
 * lanes this feature adds, and `Math.ceil(80 / 0)` is a number that typechecks.
 *
 * A `u` that is zero on **both** axes (a degenerate lane, `from === anchor`) returns 0 rather than
 * `NaN`: it cannot occur from `gameplayLayout`, and a caller probing the function directly should
 * not get a poison value. The result is neither floored nor rounded here — the caller applies
 * `HIT_TARGET_INSET_MIN_PX` and `Math.ceil`, so this function answers one question and the layout
 * decides what to do with the answer.
 */
export function clearanceInset(from: Point, anchor: Point, ringRadius: number): number {
  const dx = anchor.x - from.x;
  const dy = anchor.y - from.y;
  const length = Math.hypot(dx, dy);
  if (!(length > 0)) return 0;

  const ux = dx / length;
  const uy = dy / length;

  let required = 0;
  if (ux !== 0) required = Math.max(required, ringRadius / Math.abs(ux));
  if (uy !== 0) required = Math.max(required, ringRadius / Math.abs(uy));
  return required;
}

/**
 * Build the whole gameplay layout for a canvas `canvasWidth` design px wide.
 *
 * The arithmetic, in one place so a regression is a red test rather than a phone screenshot:
 *
 * ```
 * inset       = clamp(round(0.03 × W), 40, 120)
 * playfield   = { x: inset, y: 140, w: W − 2·inset, h: 680 }
 * centre      = vanishingPoint = { W / 2, 480 }
 * spawnBox    = { x: centre.x − halfW, y: 400, w: 2·halfW, h: 160 }   halfW = round(0.06·W)
 * anchors     = the playfield's 4 corners, plus (playfield.x, 480) and (playfield.x + w, 480)
 * laneInset   = max(120, ceil(clearanceInset(from, anchor, playfield, ringRadius('tap'))))
 * lanes       = rayBoxExit(centre, anchor, spawnBox) → anchor, shortened by laneInset at the anchor end
 * targetInset = the corner lanes' shared laneInset (195 at the reference width; the edge lanes
 *               take the 120 floor, because a straight-edge anchor needs only the ring radius)
 * diamond     = full playfield height, half-width capped at 1.6 × halfHeight
 * ```
 *
 * `laneInset` is derived rather than constant since milestone 4, and the derivation is what makes
 * the cleared-ring invariant hold at every width — see `HIT_TARGET_INSET_MIN_PX`. Since the
 * six-lane layout it is derived **per lane direction** rather than once for all of them, because
 * the two edge lanes move along one axis and a `min(|ux|, |uy|)` factor is zero there; for the
 * four diagonal lanes the per-lane result is numerically identical to milestone 4's shared one, so
 * their pinned coordinates did not move.
 *
 * `canvasWidth` must be a positive, finite number: a stage that has not been measured yet
 * reports a degenerate size, and `canvasWidthForAspect` in `@/design/canvas` is the function
 * that turns such an aspect into the reference width. Substituting a fallback *here* would
 * draw a 16:10 layout on a 21:9 phone for a whole session and look like art rather than
 * like the bug it is, so this throws instead.
 */
export function gameplayLayout(canvasWidth: number): GameplayLayout {
  if (!Number.isFinite(canvasWidth) || canvasWidth <= 0) {
    throw new Error(
      `[geometry] gameplayLayout needs a positive, finite canvas width; got ${canvasWidth}. ` +
        'Use canvasWidthForAspect() from @/design/canvas to sanitise an unmeasured stage.',
    );
  }

  const inset = clamp(
    Math.round(PLAYFIELD_INSET_FRAC * canvasWidth),
    PLAYFIELD_INSET_MIN_PX,
    PLAYFIELD_INSET_MAX_PX,
  );

  const playfield: Rect = {
    x: inset,
    y: PLAYFIELD_TOP_Y,
    width: canvasWidth - 2 * inset,
    height: PLAYFIELD_HEIGHT,
  };

  // Two separate expressions, not one aliased to the other: phase 1's consistency assertion
  // is that the vanishing point *is* the playfield's centre, and computing both from the same
  // inputs is what makes a typo in either a red test rather than a drawn diamond off-centre.
  const centre: Point = { x: canvasWidth / 2, y: STAGE_CENTRE_Y };
  const vanishingPoint: Point = { x: canvasWidth / 2, y: STAGE_CENTRE_Y };

  const halfWidth = Math.round(SPAWN_BOX_HALF_WIDTH_FRAC * canvasWidth);
  const spawnBox: Rect = {
    x: centre.x - halfWidth,
    y: centre.y - SPAWN_BOX_HEIGHT / 2,
    width: 2 * halfWidth,
    height: SPAWN_BOX_HEIGHT,
  };

  const corners: Record<CornerLaneId, Point> = {
    upperLeft: { x: playfield.x, y: playfield.y },
    upperRight: { x: playfield.x + playfield.width, y: playfield.y },
    lowerLeft: { x: playfield.x, y: playfield.y + playfield.height },
    lowerRight: { x: playfield.x + playfield.width, y: playfield.y + playfield.height },
  };

  /*
   * The two edge lanes aim at the playfield's **left and right edge midpoints** — the diamond's
   * horizontal axis, `y = 480`. Left and right, never up and down: the top and bottom edge
   * midpoints would put targets 170 px from the HUD's band and the diamond's vertical vertices are
   * 340 px from the centre against a 170 px break rim, so neither is a lane this layout wants. The
   * edge midpoint is also the point the playfield frame's own stroke runs through, which is what
   * makes an edge target read as sitting on the frame.
   */
  const anchors: Record<LaneId, Point> = {
    ...corners,
    left: { x: playfield.x, y: centre.y },
    right: { x: playfield.x + playfield.width, y: centre.y },
  };

  // The lane's `to` is the *hit target*: the anchor pulled inward along the lane. Doing it here
  // rather than in `hitTargetCentre` is what keeps `notePositionAt` and `spritePositionAt` honest
  // — progress 1 is where the player hits, so a renderer that extrapolates past 1 travels past the
  // target rather than past a corner nothing draws.
  const rays = LANE_ORDER.map(id => {
    const anchor = anchors[id];
    const from = rayBoxExit(vanishingPoint, anchor, spawnBox);
    const dx = anchor.x - from.x;
    const dy = anchor.y - from.y;
    const length = Math.hypot(dx, dy);
    return { id, anchor, from, dx, dy, length };
  });

  /*
   * The **corner** lanes' shared inset: the largest required inset over the four diagonal
   * directions, so every corner ring clears the playfield by at least its own radius. The four are
   * mirrors, so their requirements are equal to within ~1e-13 px and taking the max is a guard
   * against float noise rather than a design difference; computing it once and sharing it keeps
   * the four corner lanes exactly equal in length, which is the phase-4 property
   * `geometry.test.ts` pins. Their pinned coordinates are unchanged by the six-lane layout
   * *because* this arithmetic is the same arithmetic it always was, just written without the
   * division that a horizontal lane would poison.
   */
  const cornerRadius = hitRadiusPxFor('tap');
  const targetInset = Math.max(
    HIT_TARGET_INSET_MIN_PX,
    Math.ceil(
      Math.max(
        ...rays
          .filter(ray => (CORNER_LANE_ORDER as readonly LaneId[]).includes(ray.id))
          .map(ray => clearanceInset(ray.from, ray.anchor, cornerRadius)),
      ),
    ),
  );

  const lanes: readonly Lane[] = rays.map(ray => {
    // Each lane's own inset, floored: a straight-edge lane needs only `radius` and is therefore
    // placed by the floor (120 at every supported width), while a diagonal lane is placed by the
    // derivation (195 at the reference width). A playfield too short for the ring would derive an
    // inset longer than the lane; `geometry.test.ts` asserts a positive travelled length on every
    // lane rather than this function silently clamping, because a lane pointing backwards is a
    // layout that should be visible as a failure.
    const insetForLane = Math.max(
      HIT_TARGET_INSET_MIN_PX,
      Math.ceil(clearanceInset(ray.from, ray.anchor, cornerRadius)),
    );
    const scale = (ray.length - insetForLane) / ray.length;
    return {
      id: ray.id,
      from: ray.from,
      anchor: ray.anchor,
      to: { x: ray.from.x + ray.dx * scale, y: ray.from.y + ray.dy * scale },
      inset: insetForLane,
    };
  });

  // Full playfield height, width capped: the vertices stay on the playfield's midlines and its
  // top and bottom edges, so the diamond never leaves the playfield at any width.
  const halfHeight = playfield.height / 2;
  const diamondHalfWidth = Math.min(playfield.width / 2, DIAMOND_ASPECT_MAX * halfHeight);
  const diamond: readonly Point[] = [
    { x: centre.x, y: playfield.y },
    { x: centre.x + diamondHalfWidth, y: centre.y },
    { x: centre.x, y: playfield.y + playfield.height },
    { x: centre.x - diamondHalfWidth, y: centre.y },
  ];

  const diamondPath =
    diamond.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ') + ' Z';

  return {
    canvasWidth,
    canvasHeight: GAMEPLAY_CANVAS_HEIGHT,
    inset,
    targetInset,
    playfield,
    vanishingPoint,
    centre,
    spawnBox,
    corners,
    anchors,
    lanes,
    diamond,
    diamondPath,
  };
}

/**
 * The reference instance, `gameplayLayout(1600)` — **what every existing export is**.
 *
 * 1600 is `DESIGN_CANVAS.width`, the wireframe canvas. Keeping the named exports backed by
 * one instance is what makes this milestone a refactor rather than a fifteen-file rewrite:
 * phase 3's renderer, HUD, resolver and tests all keep importing the names they always did.
 * Milestone 2 threads a device layout through them instead.
 */
const reference: GameplayLayout = gameplayLayout(DESIGN_CANVAS.width);

/**
 * The reference instance itself, `gameplayLayout(1600)` — **the default layout**.
 *
 * The named exports below are its fields, which is what keeps phase 3's imports working.
 * Exporting the instance as well is milestone 2's: `song.ts` needs a layout to default its
 * optional `layout` argument to, and `gameplayLayout(DESIGN_CANVAS.width)` at that call site
 * would be a *second* reference instance — structurally equal, but not the same object, so
 * it would be the second spelling of "the reference layout" and could drift the moment one
 * width argument changed. One instance, one name.
 */
export const REFERENCE_LAYOUT: GameplayLayout = reference;

/*
 * A note on the wireframe's own numbers, kept as prose because they no longer describe the
 * layout: `layout.playfield` was `{27, 14, 46, 68}`, and `vanishing_point_pct` was `{50, 48}`
 * (read **canvas-relative**, `{50,48}` → `800, 480`,
 * which is why the live centre is `y = 480` rather than a playfield-relative 466.4).
 *
 * They are recorded here as prose rather than as `*_PCT` constants on purpose. Since phase 4
 * the playfield is the canvas minus `PLAYFIELD_INSET_FRAC`, so a `PLAYFIELD_PCT` naming the
 * live layout would be a constant that lies — the class of trap this phase exists to remove —
 * and nothing outside this module ever read them. The deviation they describe is recorded in
 * `lyra/docs/wireframe-mapping.md` (milestone 2) and asserted as documentation in
 * `geometry.test.ts`. The spawn box's `{44, 38, 12, 16}` is likewise prose now: it was never a
 * wireframe box at all (`LAYOUT` has no `spawn_box` entry; `elements[id=hit_targets]` is the
 * whole playfield), and the live box is centred on `centre` so that all four **corner** lane lengths
 * are equal — see `SPAWN_BOX_HALF_WIDTH_FRAC`.
 */

/** `{48, 140, 1504, 680}` design px at the reference width. */
export const PLAYFIELD: Rect = reference.playfield;
/** `(800, 480)` design px at the reference width. */
export const VANISHING_POINT: Point = reference.vanishingPoint;
/** `{704, 400, 192, 160}` design px — contains the vanishing point, centred on it. */
export const SPAWN_BOX: Rect = reference.spawnBox;

/** The four corners the lane rays run toward, at the reference width. */
export const PLAYFIELD_CORNERS = reference.corners;

/**
 * The diamond at the reference width:
 * `(800,140) (1344,480) (800,820) (256,480)` — a 1088 × 680 rhombus, aspect exactly 1.6.
 */
export const PLAYFIELD_DIAMOND: readonly Point[] = reference.diamond;

/**
 * The diamond as an SVG path string — `M 800 140 L 1344 480 L 800 820 L 256 480 Z`.
 *
 * Both renderers accept this exact string (Skia's `Path` takes a path string,
 * `react-native-svg`'s `Path` takes the same), so the two backends share one
 * serialization of one shape rather than each assembling its own. Points remain
 * exported separately for callers that need coordinates.
 */
export const PLAYFIELD_DIAMOND_PATH: string = reference.diamondPath;

/**
 * The diamond's centre, `(800, 480)` — **equal to `VANISHING_POINT`**.
 *
 * That is a free consistency assertion, which is why `gameplayLayout` computes both from the
 * canvas width instead of one being copied from the other: a typo in either breaks the
 * equality. `geometry.test.ts` keeps phase 1's assertion that the two are the same point, and
 * extends it to every tested width.
 */
export const PLAYFIELD_CENTRE: Point = reference.centre;

/** The six lanes at the reference width, `LANE_ORDER` order. */
export const LANES: readonly Lane[] = reference.lanes;

/** What every lane's ray runs toward before the inset, at the reference width — corners and edge midpoints. */
export const LANE_ANCHORS = reference.anchors;

export function laneById(id: LaneId): Lane {
  const lane = LANES.find(candidate => candidate.id === id);
  // Unreachable: `LaneId` is exactly the set of ids above.
  if (!lane) throw new Error(`[geometry] unknown lane ${id}`);
  return lane;
}

/** The lane a chart's numeric `lane` refers to. Total: `LaneIndex` is `0–5`. */
export function laneByIndex(index: LaneIndex): Lane {
  return LANES[index];
}

/** Design-px length of a lane, `from` → `to` — the distance a note actually travels. */
export function laneLength(lane: Lane): number {
  return Math.hypot(lane.to.x - lane.from.x, lane.to.y - lane.from.y);
}

/**
 * The unit vector pointing outward along the lane, `from` → `to`.
 *
 * This is the axis a **flick's** judgement measures a pointer's movement against, and it is the
 * axis everything that has no axis of its own inherits: a flick is *inward*, so it needs a positive
 * dot with `−laneUnitOutward`, back down the lane toward the playfield's centre.
 * `judgement.ts#acceptanceAxis` is the one place that sign is decided; this function stays the
 * lane's own outward axis.
 *
 * A `laneChange` deliberately does **not** use this axis. Its gesture runs from its start target to
 * its end target, which is a different line entirely — `judgement.ts`'s `chordAxis` builds it from
 * the two lane targets, because that axis needs the *end* target and the end target is an argument
 * rather than a property of the resolved note.
 *
 * Normalized, so it carries no length. The four **corner** lanes are equal in length (see the
 * header), so a judgement measured against their axis is length-independent as well as
 * direction-correct. The two edge lanes are 2.1 % longer at the reference width and grow more
 * unequal with canvas width (10.4 % at 2027, 17.2 % at 2600) because their inset is the floor;
 * judgement is time-based, so what that costs is a pixel speed, not a hit window, and it is the
 * one feel difference the six-lane layout introduces.
 *
 * For an edge lane this is exactly `(∓1, 0)` — the first axis-aligned lane directions the game has
 * had, and worth knowing because `0°` and `±180°` are the angles where a rotation is a no-op and a
 * sign error is invisible.
 */
export function laneUnitOutward(lane: Lane): Point {
  const length = laneLength(lane);
  return { x: (lane.to.x - lane.from.x) / length, y: (lane.to.y - lane.from.y) / length };
}

/**
 * The lane's direction in degrees, `from` → `to`, so a sprite can be rotated
 * onto its lane.
 *
 * Convention: `atan2(dy, dx)` in **degrees in the design canvas, where y points
 * down**, and it is *not* wrapped to `0–360`. So at the reference width upper-left is
 * −155.6710°, upper-right −24.3290°, lower-left +155.6710°, lower-right +24.3290° — the
 * upper two are negative because they travel up-screen. (Before this milestone's wider
 * playfield the pair was −137.2648° / −42.7352°; the angle is a function of the canvas
 * width, so it is a drawn value, not a constant.)
 *
 * The two edge lanes are exactly `180` and `0` — the first axis-aligned lane angles the game has
 * had. They are stated because a sign or mirror error at `0°`/`180°` is invisible in the number
 * (unlike at −155°, where a wrong sign is obviously wrong), and because a sprite rotated by them
 * is rotated by nothing at all.
 *
 * Two things a renderer must not assume: this is the lane axis, not any given
 * sprite's own forward direction. The atlas draws flick art pointing −x and the
 * lane-change marker pointing +x (along its arc's chord), so each note type needs its own
 * constant offset on top of this angle — `render/layout.ts` owns that.
 */
export function laneAngleDeg(lane: Lane): number {
  return (Math.atan2(lane.to.y - lane.from.y, lane.to.x - lane.from.x) * 180) / Math.PI;
}

/**
 * Position along a lane at `progress`, where `0` is the spawn point and `1` is
 * the hit target.
 *
 * Deliberately **not clamped**: a renderer computing `progress` from a chart
 * time will produce negative values for notes not yet spawned and values above
 * `1` for notes that have passed the target. Clamping would collapse every
 * not-yet-due note onto the spawn point; unclamped is the honest linear
 * extrapolation along the lane, and the caller's alpha ramp and draw cull are
 * what decide visibility.
 */
export function notePositionAt(lane: Lane, progress: number): Point {
  return {
    x: lane.from.x + (lane.to.x - lane.from.x) * progress,
    y: lane.from.y + (lane.to.y - lane.from.y) * progress,
  };
}

/**
 * The centre of a lane's hit target — exactly the lane's `to`.
 *
 * Since phase 4's milestone 1 that is **the lane's anchor inset along the lane**, not the anchor
 * itself — a playfield corner for the four corner lanes, an edge midpoint for the two edge lanes.
 * Each lane carries its own `inset` (the corner lanes' derived 195 and the edge lanes' floored 120
 * at the reference width). The inset is applied once, in `gameplayLayout`, so there is one
 * definition of where a target is; this function stays the named accessor because milestone 4's
 * judgement work targets it and a later shift should change one place rather than every caller.
 */
export function hitTargetCentre(lane: Lane): Point {
  return { x: lane.to.x, y: lane.to.y };
}

/**
 * The drawn radius of a target's ring, per note type, in design px — **the radius judgement
 * tests**, because phase 4's decision 4 is that the target you can hit is the target you can
 * see.
 *
 * ```
 * targetRingRadius(type) === hitRadiusPxFor(type)      // 80 for the corners, 170 for a break
 * ```
 *
 * The body is deliberately a delegation and not a table: `tuning.ts` stays the single place the
 * number lives, and milestone 9's tuning pass moves the ring and the touch radius together by
 * construction. Before milestone 4 this returned a phase-1 probe value, 14, drawn as a marker
 * 5.7× smaller than the area a thumb had to cover — so the ring said nothing about where a hit
 * would land.
 *
 * Two consequences a caller should know:
 *
 * - `Playfield.tsx` draws with Skia's `style="stroke"`, which centres the stroke on the radius,
 *   so the drawn line *is* the hit boundary rather than approximately it.
 * - The discs are large enough that they bind the layout: `gameplayLayout` derives
 *   `targetInset` from this radius so the four corner rings stay on the playfield.
 */
export function targetRingRadius(type: NoteType): number {
  return hitRadiusPxFor(type);
}
