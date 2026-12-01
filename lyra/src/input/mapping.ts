/**
 * Touch event → `PointerSample`, the pure half of the input layer — phase 3,
 * milestone 6.
 *
 * This file is **one beyond the milestone's declared file list**, on the precedent
 * `playable.ts` (milestone 3) and `render/layout.ts` (milestone 5) set: `GameSurface.tsx`
 * imports `react-native`, so `node --test` cannot load it, and everything in the surface
 * that is arithmetic rather than plumbing has to live where a machine can import it.
 * What is left in `GameSurface.tsx` after this is the responder props and a pointer
 * registry — which is exactly what makes decision 4's `react-native-gesture-handler`
 * fallback a one-file swap.
 *
 * # Two conversions, and why they are separate
 *
 * A sample needs two things the raw event does not carry in the units judgement uses:
 *
 * 1. **A design-px position.** `nativeEvent.changedTouches[].locationX/locationY` are
 *    stage px — screen points on the measured 16:10 stage — while every judgement
 *    radius and every `note.target` is design px on the 1600×1000 canvas. `scale` from
 *    `StageMetrics` is the one number between them, so `stagePointToDesign` divides by
 *    it and `designPointToStage` (which is `geometry.ts#canvasPointToStage`, called
 *    through rather than re-spelled) multiplies. The round trip is asserted in the
 *    milestone's own test.
 *
 * 2. **A song-time instant.** `changedTouches[].timestamp` is a **native-domain** time:
 *    the moment the touch happened, before the JS handler ran. Decision 2 says to
 *    convert it into `performance.now()`'s domain once and judge with the song
 *    position at *that* instant, which is what makes a late handler harmless. The
 *    constant relating the two domains is measured on the device from `/dev/clock`
 *    (`docs/device-testing.md`), and it is still unmeasured — so it defaults to 0 and
 *    `touchTimeToPerformanceMs` carries a **plausibility guard**: if the converted
 *    instant is not within a quarter second of `performance.now()` at handler entry,
 *    the conversion is not believable and the handler's own clock wins. That degrades
 *    to the documented fallback ("use `performance.now()` at handler entry") instead of
 *    making every note unjudgeable, which is the one failure this phase could not
 *    diagnose from a log.
 *
 * # No React, no React Native
 *
 * The imports are `@/game/geometry` (types and one function) and `@/game/judgement`
 * (`PointerSample`, `PointerPhase` — types only). `GameSurface.test.ts` reads this
 * file's source and asserts it, the same reachability guard `clock.test.ts` and
 * `playfield.test.ts` apply to their modules.
 */

import { canvasPointToStage, type Point } from '@/game/geometry';
import type { PointerPhase, PointerSample } from '@/game/judgement';

/* -------------------------------------------------------------------------- */
/* Coordinates                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Stage px → design px: the inverse of `geometry.ts#canvasPointToStage`.
 *
 * `1 / scale` rather than `* (1 / scale)` because a stage scale is a float and the
 * round trip is asserted to a tolerance, not exactly — see the test.
 *
 * A caller with a degenerate scale (0 or `NaN`, which is the first frame before
 * `DesignStage` has measured the window) gets the point unchanged rather than
 * `Infinity`: a sample at `Infinity` would silently fail every radius test, and it is
 * better for the caller to see a point it can recognise as wrong. `sampleFromTouch`
 * refuses such a scale outright, so nothing reaches judgement from an unmeasured stage.
 */
export function stagePointToDesign(point: Point, scale: number): Point {
  if (!(scale > 0) || !Number.isFinite(scale)) return { x: point.x, y: point.y };
  return { x: point.x / scale, y: point.y / scale };
}

/**
 * Design px → stage px.
 *
 * Delegates to `geometry.ts#canvasPointToStage` rather than restating the multiply: a
 * test that proves the round trip is only meaningful if both halves are the ones the
 * renderer and the surface actually use.
 */
export function designPointToStage(point: Point, scale: number): Point {
  return canvasPointToStage(point, scale);
}

/* -------------------------------------------------------------------------- */
/* Time                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` how far the converted touch instant may sit from
 * `performance.now()` at handler entry and still be believed, in ms.
 *
 * A touch handler runs after the touch, so the honest residual is small and positive
 * (a frame, or a JS-thread hiccup). What this number really guards against is a
 * *domain* mistake — seconds where milliseconds were expected is off by ~10⁶ ms, and an
 * epoch-relative value is off by decades — and any of those is orders of magnitude
 * outside 250. It is deliberately not tighter: a genuinely long JS stall can delay a
 * handler by more than a frame, and rejecting those touches would drop the inputs the
 * grace window exists to keep.
 */
export const TOUCH_DOMAIN_TOLERANCE_MS = 250;

export type TouchTimeArgs = {
  /** `changedTouches[].timestamp`, in the platform's native touch domain. */
  nativeTimestampMs: number;
  /** `performance.now()` read once at handler entry, in the JS domain. */
  performanceNowMs: number;
  /**
   * `nativeTimestampMs − performanceNowMs` for one touch, measured on the device.
   * `0` is the documented default while it is unmeasured.
   */
  offsetMs: number;
  /** Override for the plausibility guard. Defaults to `TOUCH_DOMAIN_TOLERANCE_MS`. */
  toleranceMs?: number;
};

/**
 * The touch's own instant, in `performance.now()`'s domain.
 *
 * `converted = nativeTimestampMs − offsetMs`, then the plausibility guard above. The
 * guard's answer is `performanceNowMs`: that is decision 2's documented fallback, and
 * returning it means a wrong offset can only ever cost the late-handler correction,
 * never the judgement.
 */
export function touchTimeToPerformanceMs(args: TouchTimeArgs): number {
  const { nativeTimestampMs, performanceNowMs, offsetMs, toleranceMs = TOUCH_DOMAIN_TOLERANCE_MS } = args;

  if (!Number.isFinite(performanceNowMs)) return 0;
  if (!Number.isFinite(nativeTimestampMs) || !Number.isFinite(offsetMs)) return performanceNowMs;

  const converted = nativeTimestampMs - offsetMs;
  if (!Number.isFinite(converted)) return performanceNowMs;
  if (Math.abs(converted - performanceNowMs) > toleranceMs) return performanceNowMs;
  return converted;
}

/* -------------------------------------------------------------------------- */
/* Event shapes                                                               */
/* -------------------------------------------------------------------------- */

/**
 * The four fields this module reads from one touch.
 *
 * Structural on purpose: React Native's `NativeTouchEvent` carries them plus `force`,
 * `pageX/pageY` and a recursive `changedTouches`, and it satisfies this type as
 * written. Declaring exactly what is read is what lets the tests construct a touch
 * without faking a whole `GestureResponderEvent`.
 */
export type TouchSnapshot = {
  readonly identifier: number;
  readonly locationX: number;
  readonly locationY: number;
  readonly timestamp: number;
};

/** A responder event's `nativeEvent`, as far as this module is concerned. */
export type TouchEventLike = Partial<TouchSnapshot> & {
  readonly changedTouches?: ReadonlyArray<TouchSnapshot> | undefined;
};

/**
 * The touches a responder event reports as changed.
 *
 * `changedTouches` is the correct list for every edge: on `grant` it holds the new
 * touch, on `move` the ones that moved, on `release` the ones that lifted. The
 * fallback to the event's own top-level touch fields covers a platform that delivers a
 * single-touch event with an empty array — worth having because the alternative is an
 * input that silently never reaches the reducer.
 */
export function touchesOf(event: TouchEventLike): TouchSnapshot[] {
  const changed = event.changedTouches;
  if (changed !== undefined && changed.length > 0) return [...changed];

  const { identifier, locationX, locationY, timestamp } = event;
  if (
    identifier === undefined ||
    locationX === undefined ||
    locationY === undefined ||
    timestamp === undefined
  ) {
    return [];
  }
  return [{ identifier, locationX, locationY, timestamp }];
}

/* -------------------------------------------------------------------------- */
/* Samples                                                                    */
/* -------------------------------------------------------------------------- */

export type SampleOptions = {
  /** Design px → stage px, from `StageMetrics.scale`. */
  scale: number;
  /** Maps a `performance.now()`-domain instant to song ms — `clock.timeAt`. */
  songTimeAt: (performanceMs: number) => number;
  /** `performance.now()` at handler entry, read once per event by the surface. */
  performanceNowMs: number;
  /** The measured native↔JS touch offset. Defaults to 0 (unmeasured). */
  offsetMs?: number;
};

/**
 * One touch, as one `PointerSample` — or `null` when the event cannot produce one.
 *
 * Refusals, all of which are silent-by-design at this layer because the surface has no
 * game logic and nothing to say about them:
 *
 * - a degenerate `scale` (the stage has not been measured), because every radius test
 *   would then be meaningless;
 * - a non-finite position or identifier;
 * - a `songTimeAt` that answers with a non-finite number, which is an unanchored clock.
 */
export function sampleFromTouch(
  touch: TouchSnapshot,
  phase: PointerPhase,
  options: SampleOptions,
): PointerSample | null {
  const { scale, songTimeAt, performanceNowMs, offsetMs = 0 } = options;

  if (!(scale > 0) || !Number.isFinite(scale)) return null;
  if (!Number.isFinite(touch.identifier)) return null;
  if (!Number.isFinite(touch.locationX) || !Number.isFinite(touch.locationY)) return null;

  const timeMs = songTimeAt(
    touchTimeToPerformanceMs({
      nativeTimestampMs: touch.timestamp,
      performanceNowMs,
      offsetMs,
    }),
  );
  if (!Number.isFinite(timeMs)) return null;

  return {
    pointerId: touch.identifier,
    timeMs,
    point: stagePointToDesign({ x: touch.locationX, y: touch.locationY }, scale),
    phase,
  };
}

/**
 * Every touch a responder event reports, converted — one sample each, in the order the
 * platform listed them.
 *
 * Order and identity are preserved rather than merged: a two-finger event on the
 * placeholder's corner targets is two independent gestures, and the reducer keys holds
 * by `pointerId` precisely so the second finger cannot steal the first's note.
 */
export function samplesFromTouchEvent(
  event: TouchEventLike,
  phase: PointerPhase,
  options: SampleOptions,
): PointerSample[] {
  const samples: PointerSample[] = [];
  for (const touch of touchesOf(event)) {
    const sample = sampleFromTouch(touch, phase, options);
    if (sample !== null) samples.push(sample);
  }
  return samples;
}
