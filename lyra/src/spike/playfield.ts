import { DESIGN_CANVAS } from '@/ui/DesignStage';

/**
 * Playfield geometry, from percentages to pixels.
 *
 * Every number this module returns is read out of
 * `wireframes/01_gameplay_screen.json` — it is the layout contract, so the
 * probe draws the real playfield rather than an unrelated rectangle, and the
 * same helper shape is what phase 3 will need.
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
 *   that needs screen pixels (phase 3's hit testing) should.
 *
 * Pure functions and constants: no React, no React Native, no renderer. The one
 * import is `DESIGN_CANVAS` from `DesignStage`, so 1600×1000 has exactly one
 * definition in the app. Same discipline as `computeStageRect` there, and for
 * the same reason — this is the part of the spike worth keeping.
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
 * letterboxing `DesignStage` does for the window, for the smaller box the probe
 * hands its renderer once the readout panel has taken its column.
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
 * 466.4 px). Two reasons: this milestone's own instruction is "percent-of-1600×
 * 1000 in", and the JSON describes the point as "near the screen center". The
 * difference is 13.6 px and both readings draw a diamond; phase 3 should not
 * re-litigate it without a wireframe change.
 */
export const PLAYFIELD_PCT: Pct = { x: 27, y: 14, w: 46, h: 68 };
export const VANISHING_POINT_PCT: PointPct = { x: 50, y: 48 };
/** `elements[id=hit_targets].bounds_pct` — four fixed targets near the centre. */
export const HIT_TARGETS_PCT: Pct = { x: 44, y: 38, w: 12, h: 16 };

/** `{432, 140, 736, 680}` design px. */
export const PLAYFIELD: Rect = pctRectToCanvas(PLAYFIELD_PCT);
/** `(800, 480)` design px. */
export const VANISHING_POINT: Point = pctPointToCanvas(VANISHING_POINT_PCT);
/** `{704, 380, 192, 160}` design px — contains the vanishing point. */
export const HIT_TARGETS: Rect = pctRectToCanvas(HIT_TARGETS_PCT);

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
 * either percentage breaks the equality and the probe prints both numbers side
 * by side. The plan's step-2 numbers match:
 * playfield `(432,140,736,680)`, corners `(432,140) (1168,140) (432,820)
 * (1168,820)`, vanishing point `(800,480)`.
 */
export const PLAYFIELD_CENTRE: Point = {
  x: PLAYFIELD.x + PLAYFIELD.width / 2,
  y: PLAYFIELD.y + PLAYFIELD.height / 2,
};

/**
 * Where a ray from `origin` through `target` leaves `box`.
 *
 * The vanishing point sits inside the hit-target box, so every lane ray crosses
 * the box exactly once: take the smallest positive parameter of the four axis
 * boundary crossings. For the upper-left lane this is `(704, 391.3)` — the
 * target the notes there travel to, derived rather than hand-placed.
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
 * hit target where the lane leaves the hit-target box.
 *
 * `from` is on the playfield border (outer, near the player); `to` is the fixed
 * hit target (inner, near the vanishing point). Notes travel `from` → `to`.
 */
export type Lane = { id: LaneId; from: Point; to: Point };

const LANE_IDS: readonly LaneId[] = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

export const LANES: readonly Lane[] = LANE_IDS.map(id => {
  const from = PLAYFIELD_CORNERS[id];
  return { id, from, to: rayBoxExit(VANISHING_POINT, from, HIT_TARGETS) };
});

export function laneById(id: LaneId): Lane {
  const lane = LANES.find(candidate => candidate.id === id);
  // Unreachable: `LaneId` is exactly the set of ids above.
  if (!lane) throw new Error(`[playfield] unknown lane ${id}`);
  return lane;
}

/**
 * Note animation parameters. **Probe values, not wireframe contracts** — the
 * wireframe says notes travel inward along the lanes and says nothing about
 * tempo, so these are chosen to read clearly in a five-second glance and are
 * safe to retune (phase 3 owns real timing).
 */
export const NOTE_PERIOD_MS = 2400;
export const NOTE_RADIUS_OUTER = 26;
export const NOTE_RADIUS_INNER = 10;

export type NoteSpec = { id: string; laneId: LaneId; phase: number };

/** Two notes per lane, half a period apart, so every lane is always occupied. */
export const NOTE_SPECS: readonly NoteSpec[] = [
  { id: 'upperLeft-0', laneId: 'upperLeft', phase: 0 },
  { id: 'upperLeft-1', laneId: 'upperLeft', phase: 0.5 },
  { id: 'upperRight-0', laneId: 'upperRight', phase: 0.25 },
  { id: 'upperRight-1', laneId: 'upperRight', phase: 0.75 },
  { id: 'lowerLeft-0', laneId: 'lowerLeft', phase: 0.5 },
  { id: 'lowerLeft-1', laneId: 'lowerLeft', phase: 0 },
  { id: 'lowerRight-0', laneId: 'lowerRight', phase: 0.75 },
  { id: 'lowerRight-1', laneId: 'lowerRight', phase: 0.25 },
];

/** `t` ms → 0…1 along the lane, wrapping every `NOTE_PERIOD_MS`. */
export function noteProgress(elapsedMs: number, phase: number): number {
  const cycles = elapsedMs / NOTE_PERIOD_MS + phase;
  return cycles - Math.floor(cycles);
}

/** Linear interpolation from the lane's outer end to its hit target. */
export function notePosition(lane: Lane, progress: number): Point {
  return {
    x: lane.from.x + (lane.to.x - lane.from.x) * progress,
    y: lane.from.y + (lane.to.y - lane.from.y) * progress,
  };
}

/**
 * Radius shrinks as a note travels inward, which reads as perspective: notes
 * near the playfield edge are "closer" and drawn larger, notes at the hit
 * targets are "further" and drawn smaller.
 */
export function noteRadiusAt(progress: number): number {
  return NOTE_RADIUS_OUTER + (NOTE_RADIUS_INNER - NOTE_RADIUS_OUTER) * progress;
}
