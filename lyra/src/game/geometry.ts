import { DESIGN_CANVAS } from '@/design/canvas';

/**
 * Playfield geometry, from percentages to pixels — **the gameplay module**.
 *
 * This is phase 1's `src/spike/playfield.ts`, promoted deliberately rather than
 * depended on: phase 1's own risk 15 said phase 3 should copy the geometry out
 * of the probe, and this is that copy. The probe keeps its own values (note
 * tempo, radii) in `src/spike/playfield.ts`, which now re-exports this module so
 * `RenderProbe` never had to change an import.
 *
 * Every number this module returns is read out of
 * `wireframes/01_gameplay_screen.json` — it is the layout contract.
 *
 * Two coordinate spaces, deliberately kept apart:
 *
 * - **Design px** — the wireframe's own 1600×1000 canvas. `bounds_pct` maps
 *   here by simple percentage arithmetic, and this is the space both renderers
 *   are handed. Skia reaches it with a scale `Group`, `react-native-svg` with a
 *   `viewBox`, so *neither* backend re-implements scaling and the two draw
 *   byte-identical coordinates.
 * - **Stage px** — the on-screen 16:10 stage that `DesignStage` measures. Only
 *   `canvasRectToStage` / `canvasPointToStage` cross into it, and only a caller
 *   that needs screen pixels (hit testing) should.
 *
 * Pure functions and constants: no React, no React Native, no renderer. The one
 * import is `DESIGN_CANVAS` from `@/design/canvas`, so 1600×1000 has exactly one
 * definition in the app — and that module has no React Native import either,
 * which is what lets `geometry.test.ts` run under `node --test` via `tsx`.
 */

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };
export type Size = { width: number; height: number };

/** A `bounds_pct` box from the wireframe: percentage of the canvas, per axis. */
export type Pct = { x: number; y: number; w: number; h: number };
/** A `*_pct` point from the wireframe: percentage of the canvas, per axis. */
export type PointPct = { x: number; y: number };

/** Percentage box → design px on the 1600×1000 canvas. */
export function pctRectToCanvas(rect: Pct): Rect {
  return {
    x: (rect.x / 100) * DESIGN_CANVAS.width,
    y: (rect.y / 100) * DESIGN_CANVAS.height,
    width: (rect.w / 100) * DESIGN_CANVAS.width,
    height: (rect.h / 100) * DESIGN_CANVAS.height,
  };
}

/** Percentage point → design px on the 1600×1000 canvas. */
export function pctPointToCanvas(point: PointPct): Point {
  return {
    x: (point.x / 100) * DESIGN_CANVAS.width,
    y: (point.y / 100) * DESIGN_CANVAS.height,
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
 * Fit the 1600×1000 canvas inside an arbitrary box, centred — the same
 * letterboxing `DesignStage` does for the window, for any smaller box (the
 * render probe's canvas column, and phase 3's playfield host).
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

/**
 * `layout.playfield` — the wireframe's own values, copied rather than parsed at
 * runtime so a change to the JSON is a visible change here.
 *
 * `vanishing_point_pct` is read as **canvas-relative** (`{50, 48}` → `800, 480`),
 * not playfield-relative (which would be y = 14 + 0.48 × 68 ≈ 46.6 %, i.e.
 * 466.4 px). Two reasons: phase 1's own instruction was "percent-of-1600×1000
 * in", and the JSON describes the point as "near the screen center". The
 * difference is 13.6 px and both readings draw a diamond; phase 3 does not
 * re-litigate it without a wireframe change.
 */
export const PLAYFIELD_PCT: Pct = { x: 27, y: 14, w: 46, h: 68 };
export const VANISHING_POINT_PCT: PointPct = { x: 50, y: 48 };

/**
 * The box the four lanes emerge from — **a deliberate central box, not a
 * wireframe box**.
 *
 * Phase 1's comment claimed this was `elements[id=hit_targets].bounds_pct`. It is
 * not: `wireframes/01_gameplay_screen.json` gives `hit_targets` the whole
 * playfield `{27,14,46,68}`, with the description "implied by lane ends; fixed
 * targets at the four playfield corners". `LAYOUT` has no `spawn_box` entry at
 * all. These values are a drawing choice — a box around the vanishing point that
 * hides where the lane rays would converge to a point — and the hit targets are
 * the playfield corners, not box edges.
 *
 * Note the consequence, which is real: this box is centred at y = 460 while the
 * playfield centre is y = 480, so the upper rays leave through the box's side
 * edges and the lower rays through its bottom edge. Upper lanes are therefore
 * ~370.3 px and lower lanes ~412.6 px. See `laneLength`.
 */
export const SPAWN_BOX_PCT: Pct = { x: 44, y: 38, w: 12, h: 16 };

/** `{432, 140, 736, 680}` design px. */
export const PLAYFIELD: Rect = pctRectToCanvas(PLAYFIELD_PCT);
/** `(800, 480)` design px. */
export const VANISHING_POINT: Point = pctPointToCanvas(VANISHING_POINT_PCT);
/** `{704, 380, 192, 160}` design px — contains the vanishing point. */
export const SPAWN_BOX: Rect = pctRectToCanvas(SPAWN_BOX_PCT);

/** The four corners the lane rays run toward. */
export const PLAYFIELD_CORNERS = {
  upperLeft: { x: PLAYFIELD.x, y: PLAYFIELD.y },
  upperRight: { x: PLAYFIELD.x + PLAYFIELD.width, y: PLAYFIELD.y },
  lowerLeft: { x: PLAYFIELD.x, y: PLAYFIELD.y + PLAYFIELD.height },
  lowerRight: { x: PLAYFIELD.x + PLAYFIELD.width, y: PLAYFIELD.y + PLAYFIELD.height },
} as const;

/**
 * The diamond: the playfield's four edge midpoints —
 * `(800,140) (1168,480) (800,820) (432,480)`.
 */
export const PLAYFIELD_DIAMOND: readonly Point[] = [
  { x: PLAYFIELD.x + PLAYFIELD.width / 2, y: PLAYFIELD.y },
  { x: PLAYFIELD.x + PLAYFIELD.width, y: PLAYFIELD.y + PLAYFIELD.height / 2 },
  { x: PLAYFIELD.x + PLAYFIELD.width / 2, y: PLAYFIELD.y + PLAYFIELD.height },
  { x: PLAYFIELD.x, y: PLAYFIELD.y + PLAYFIELD.height / 2 },
];

/**
 * The diamond as an SVG path string — `M 800 140 L 1168 480 L 800 820 L 432 480 Z`.
 *
 * Both renderers accept this exact string (Skia's `Path` takes a path string,
 * `react-native-svg`'s `Path` takes the same), so the two backends share one
 * serialization of one shape rather than each assembling its own. Points remain
 * exported separately for callers that need coordinates.
 */
export const PLAYFIELD_DIAMOND_PATH: string =
  PLAYFIELD_DIAMOND.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ') +
  ' Z';

/**
 * The diamond's centre, `(800, 480)` — **equal to `VANISHING_POINT`**.
 *
 * That is a free consistency assertion on the wireframe, which is why both are
 * computed here instead of one being hard-coded from the other: a typo in
 * either percentage breaks the equality. `geometry.test.ts` keeps phase 1's
 * assertion that the two are the same point.
 */
export const PLAYFIELD_CENTRE: Point = {
  x: PLAYFIELD.x + PLAYFIELD.width / 2,
  y: PLAYFIELD.y + PLAYFIELD.height / 2,
};

/**
 * Where a ray from `origin` through `target` leaves `box`.
 *
 * The vanishing point sits inside the spawn box, so every lane ray crosses the
 * box exactly once: take the smallest positive parameter of the four axis
 * boundary crossings. For the upper-left lane this is `(704, 391.3)` — the point
 * the notes there emerge from, derived rather than hand-placed.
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

export type LaneId = 'upperLeft' | 'upperRight' | 'lowerLeft' | 'lowerRight';

/**
 * One of the four lanes: the wireframe's "four lane lines radiate from the
 * central vanishing area toward the four corners of the playfield", plus the
 * spawn point where the lane leaves the spawn box.
 *
 * `from` is the spawn point, just outside the vanishing point; `to` is the fixed
 * hit target at the playfield corner. Notes travel `from` → `to`.
 */
export type Lane = { id: LaneId; from: Point; to: Point };

/**
 * A lane as a number, for charts and arrays. `0–3` in `LANE_ORDER` order, which
 * is also `LANES`' own order — so `LANES[chartNote.lane]` is the lane that note
 * travels down, with no lookup function on the hot path.
 */
export type LaneIndex = 0 | 1 | 2 | 3;

/**
 * `LaneIndex` → `LaneId`. The order is the wireframe's own reading order
 * (upper row left-to-right, then lower row), and it must stay identical to the
 * order `LANES` is built in — `geometry.test.ts` asserts exactly that, because
 * a chart's `lane: 2` silently meaning a different lane is a bug nothing else
 * would catch.
 */
export const LANE_ORDER = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'] as const;

export const LANES: readonly Lane[] = LANE_ORDER.map(id => {
  const to = PLAYFIELD_CORNERS[id];
  return { id, from: rayBoxExit(VANISHING_POINT, to, SPAWN_BOX), to };
});

export function laneById(id: LaneId): Lane {
  const lane = LANES.find(candidate => candidate.id === id);
  // Unreachable: `LaneId` is exactly the set of ids above.
  if (!lane) throw new Error(`[geometry] unknown lane ${id}`);
  return lane;
}

/** The lane a chart's numeric `lane` refers to. Total: `LaneIndex` is `0–3`. */
export function laneByIndex(index: LaneIndex): Lane {
  return LANES[index];
}

/** Design-px length of a lane, `from` → `to`. */
export function laneLength(lane: Lane): number {
  return Math.hypot(lane.to.x - lane.from.x, lane.to.y - lane.from.y);
}

/**
 * The unit vector pointing outward along the lane, `from` → `to`.
 *
 * This is the axis the flick and slide judgements dot a pointer's movement
 * against: a flick is outward when `dot(delta, laneUnitOutward(lane))` is
 * positive, a slide is a run of movement that stays outward.
 *
 * Note the four lanes are *not* the same length (see `laneLength`), but this is
 * normalized, so a judgement measured against it is length-independent — which
 * is what keeps an upper and a lower lane feeling the same despite the ~11 %
 * speed difference at one `travelMs`.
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
 * down**, and it is *not* wrapped to `0–360`. So upper-left is −137.2648°,
 * upper-right −42.7352°, lower-left +137.2648°, lower-right +42.7352° — the
 * upper two are negative because they travel up-screen.
 *
 * Two things a renderer must not assume: this is the lane axis, not any given
 * sprite's own forward direction. The atlas draws flick art pointing +x and
 * slide chevrons pointing −y (screen up), so each note type needs its own
 * constant offset on top of this angle. Milestone 7 owns that.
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
 * The centre of a lane's hit target. Today that is exactly the lane's `to` — the
 * playfield corner — but it is a named function because milestone 4's judgement
 * targets this, and a later shift (e.g. pulling the ring inside the corner so it
 * is fully on screen) should change one place rather than every caller.
 */
export function hitTargetCentre(lane: Lane): Point {
  return { x: lane.to.x, y: lane.to.y };
}

/**
 * Radius of a hit target's ring, in **design px**.
 *
 * Carried from the phase-1 render probe, which drew this ring and had it looked
 * at on a device. It is therefore a *probe* number, not a wireframe fact — the
 * wireframe says only that targets sit at the playfield corners. Milestone 4
 * owns `tuning.ts` and relocates this to the tuning set, where the hit radius
 * and the drawn ring can be kept deliberately equal or deliberately different.
 */
export const hitTargetRingRadius = 14;
