/**
 * **Phase 1 probe values — not contracts.** The geometry itself has moved.
 *
 * Phase 3's milestone 1 promoted the playfield geometry (percentages → design px,
 * the playfield, corners, diamond, lanes, `rayBoxExit`, `fitCanvasInto`) out of
 * this file into `@/game/geometry`, a module with no React Native import, so the
 * Node test runner can check it. That module is the contract; everything below is
 * what was peculiar to the render probe and was left behind.
 *
 * The shim re-exports the geometry so `RenderProbe.tsx` needs no import change,
 * and so this file stays what it has always been — the probe's one import for
 * playfield numbers. The dependency runs probe → engine, never engine → probe: if
 * phase-3 code ever imports from `src/spike/`, that is the smell, and
 * `src/spike/results.ts` already states the rule.
 *
 * # Why the note timing is not promoted
 *
 * `NOTE_PERIOD_MS`, `NOTE_SPECS`, `noteProgress`, `noteRadiusAt` are **probe
 * values**, chosen in phase 1 to make notes visibly move in a five-second glance.
 * Phase 3's timing is chart-driven: a note's position comes from its chart time
 * against the audio-anchored clock and a note-speed setting, not from a fixed
 * period with per-note phases. So these are replaced rather than extended, and
 * nothing in `src/game/` may import them.
 */

import { notePositionAt, type Lane, type LaneId } from '@/game/geometry';

export * from '@/game/geometry';

/**
 * Note animation parameters. **Probe values, not wireframe contracts** — the
 * wireframe says notes travel outward along the lanes and says nothing about
 * tempo, so these are chosen to read clearly and are safe to retune.
 */
export const NOTE_PERIOD_MS = 2400;
export const NOTE_RADIUS_OUTER = 26;
export const NOTE_RADIUS_INNER = 10;

export type NoteSpec = { id: string; laneId: LaneId; phase: number };

/**
 * Two notes per lane, half a period apart, so every lane is always occupied.
 *
 * Six entries since the six-lane layout: the probe exists to show that the *renderer* draws every
 * lane the geometry defines, so a lane it skipped would be a lane nobody has looked at. The two
 * edge lanes are the interesting ones — they are the only axis-aligned lanes in the game, so their
 * notes travel exactly horizontally and their sprites are rotated by 0 or a half turn.
 */
export const NOTE_SPECS: readonly NoteSpec[] = [
  { id: 'upperLeft-0', laneId: 'upperLeft', phase: 0 },
  { id: 'upperLeft-1', laneId: 'upperLeft', phase: 0.5 },
  { id: 'upperRight-0', laneId: 'upperRight', phase: 0.25 },
  { id: 'upperRight-1', laneId: 'upperRight', phase: 0.75 },
  { id: 'lowerLeft-0', laneId: 'lowerLeft', phase: 0.5 },
  { id: 'lowerLeft-1', laneId: 'lowerLeft', phase: 0 },
  { id: 'lowerRight-0', laneId: 'lowerRight', phase: 0.75 },
  { id: 'lowerRight-1', laneId: 'lowerRight', phase: 0.25 },
  { id: 'left-0', laneId: 'left', phase: 0.5 },
  { id: 'left-1', laneId: 'left', phase: 0 },
  { id: 'right-0', laneId: 'right', phase: 0.75 },
  { id: 'right-1', laneId: 'right', phase: 0.25 },
];

/** `t` ms → 0…1 along the lane, wrapping every `NOTE_PERIOD_MS`. */
export function noteProgress(elapsedMs: number, phase: number): number {
  const cycles = elapsedMs / NOTE_PERIOD_MS + phase;
  return cycles - Math.floor(cycles);
}

/**
 * The probe's name for `@/game/geometry`'s `notePositionAt`. The probe has always
 * called it with a progress it had already wrapped, so the two are the same
 * function; aliased rather than re-implemented so the arithmetic has one home.
 */
export const notePosition = notePositionAt;

/**
 * Radius grows as a note travels outward, which reads as perspective: notes at
 * the spawn point are "further" and drawn smaller, notes at the hit targets are
 * "closer" and drawn larger.
 */
export function noteRadiusAt(progress: number): number {
  return NOTE_RADIUS_INNER + (NOTE_RADIUS_OUTER - NOTE_RADIUS_INNER) * progress;
}

/** Re-exported for callers that only import the probe's note helpers. */
export type { Lane };
