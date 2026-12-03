/**
 * The input layer's conversion arithmetic — phase 3, milestone 6.
 *
 * `GameSurface.tsx` imports React Native, so this file tests the half that can be tested:
 * `mapping.ts`. The milestone names the central case itself — "a simulated input sequence
 * through the surface's pure conversion function proving stage→design coordinates
 * round-trip through `scale`" — and the rest is what makes that case meaningful:
 *
 * - a real `StageMetrics.scale`, from `computeStageRect`, rather than a made-up number, so
 *   the round trip is through the conversion the app actually performs;
 * - a touch at a corner target's **stage** position converting to a design point inside
 *   `hitRadiusPxFor(type)` — the property that makes the surface hittable at all, and the
 *   one whose failure is silent (every note simply never claims);
 * - two `changedTouches` yielding two distinct pointer ids in the platform's order, because
 *   pointer identity is what stops a second finger stealing a hold (risk 6);
 * - the timestamp conversion applying the measured offset, and falling back to
 *   `performance.now()` when the native value is not believable.
 *
 * # A simulated sequence, not three isolated calls
 *
 * The last block runs a whole two-finger gesture through `samplesFromTouchEvent` → the
 * coordinates → `claimNote`, which is the reducer's targeting function. That is the closest
 * a Node test can get to the phone: it proves the surface's output is *shaped* the way
 * judgement expects, which unit-testing each conversion separately would not.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { DESIGN_CANVAS } from '@/design/canvas';
import { LANES, PLAYFIELD_CENTRE, laneById, laneUnitOutward, type Lane, type LaneId, type Point } from '@/game/geometry';
import { claimNote, type PointerSample } from '@/game/judgement';
import { JUDGEMENT_WINDOWS, hitRadiusPxFor } from '@/game/tuning';
import type { NoteInstance } from '@/game/types';
import {
  TOUCH_DOMAIN_TOLERANCE_MS,
  designPointToStage,
  sampleFromTouch,
  samplesFromTouchEvent,
  stagePointToDesign,
  touchTimeToPerformanceMs,
  touchesOf,
  type SampleOptions,
  type TouchSnapshot,
} from '@/input/mapping';
import { computeStageRect } from '@/ui/stageMetrics';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Real stage metrics for an iPhone 13 in landscape.
 *
 * `computeStageRect` is the app's own function (imported from `DesignStage.tsx`, which is
 * reachable because it computes metrics in a pure function); 844×390 with a 47 pt left inset
 * is the device `docs/device-testing.md` records, so the scale below is the scale the tuning
 * session will run at rather than a round number.
 */
const METRICS = computeStageRect(
  { width: 844, height: 390 },
  { top: 0, right: 47, bottom: 21, left: 47 },
);
const SCALE = METRICS.scale;

/** A `NoteInstance` shaped the way `song.ts` resolves one, for the targeting check. */
function note(index: number, laneId: LaneId, timeMs: number): NoteInstance {
  const geometry = laneById(laneId);
  return {
    index,
    timeMs,
    lane: laneId,
    type: 'flick',
    geometry,
    target: { x: geometry.to.x, y: geometry.to.y },
  };
}

/** A touch as the platform delivers one: stage px, and its own timestamp. */
function touch(identifier: number, designPoint: Point, nativeTimestampMs: number): TouchSnapshot {
  const stage = designPointToStage(designPoint, SCALE);
  return {
    identifier,
    locationX: stage.x,
    locationY: stage.y,
    timestamp: nativeTimestampMs,
  };
}

/** Options for one event at `performanceNowMs`, with `songTimeAt` in the identity domain. */
function options(performanceNowMs: number, overrides: Partial<SampleOptions> = {}): SampleOptions {
  return { scale: SCALE, songTimeAt: value => value, performanceNowMs, offsetMs: 0, ...overrides };
}

const SOURCE = readFileSync(fileURLToPath(new URL('./mapping.ts', import.meta.url)), 'utf8');

/* -------------------------------------------------------------------------- */
/* Reachability                                                               */
/* -------------------------------------------------------------------------- */

describe('mapping.ts is importable by the Node test runner', () => {
  test('it imports no React and no React Native', () => {
    // The reason this module exists at all. A `react-native` import here would make the
    // whole file unloadable by `node --test`, and the tests below would silently not run.
    assert.doesNotMatch(SOURCE, /from ['"]react['"]/);
    assert.doesNotMatch(SOURCE, /from ['"]react-native['"]/);
    assert.doesNotMatch(SOURCE, /from ['"]@shopify\/react-native-skia['"]/);
  });
});

/* -------------------------------------------------------------------------- */
/* Coordinates                                                                */
/* -------------------------------------------------------------------------- */

describe('stage → design → stage round-trips through the stage scale', () => {
  test('the round trip is the identity for every corner target and the centre', () => {
    const points: Point[] = [
      ...LANES.map(lane => lane.to),
      ...LANES.map(lane => lane.from),
      PLAYFIELD_CENTRE,
      { x: 0, y: 0 },
      { x: DESIGN_CANVAS.width, y: DESIGN_CANVAS.height },
      { x: 123.456, y: 789.012 },
    ];

    for (const design of points) {
      const stage = designPointToStage(design, SCALE);
      const back = stagePointToDesign(stage, SCALE);
      assert.ok(
        Math.abs(back.x - design.x) < 1e-9 && Math.abs(back.y - design.y) < 1e-9,
        `${JSON.stringify(design)} came back as ${JSON.stringify(back)}`,
      );
    }
  });

  test('design px are stage px divided by `scale`, per axis', () => {
    const design = { x: 800, y: 500 };
    const stage = designPointToStage(design, SCALE);
    // The specific arithmetic, not just the round trip: a swapped multiply and divide passes
    // a round-trip test and fails this one.
    assert.ok(Math.abs(stage.x - 800 * SCALE) < 1e-9);
    assert.ok(Math.abs(stage.y - 500 * SCALE) < 1e-9);
    assert.ok(Math.abs(stagePointToDesign(stage, SCALE).x - 800) < 1e-9);
  });

  test('a degenerate scale passes the point through rather than producing Infinity', () => {
    // The first frame before `DesignStage` measures: `fitCanvasInto` uses 0 for exactly this.
    assert.deepEqual(stagePointToDesign({ x: 10, y: 20 }, 0), { x: 10, y: 20 });
    assert.deepEqual(stagePointToDesign({ x: 10, y: 20 }, Number.NaN), { x: 10, y: 20 });
  });
});

describe('a touch at a corner converts to a design point inside the hit radius', () => {
  test('every lane target is claimable from its own stage position', () => {
    for (const lane of LANES) {
      const sample = sampleFromTouch(
        touch(1, lane.to, 1000),
        'down',
        options(1000, { songTimeAt: () => 1000 }),
      );
      assert.ok(sample !== null);
      const distance = Math.hypot(sample.point.x - lane.to.x, sample.point.y - lane.to.y);
      assert.ok(
        distance <= hitRadiusPxFor('tap'),
        `lane ${lane.id}: converted point is ${distance} design px from the target, outside a ` +
          `${hitRadiusPxFor('tap')} px radius`,
      );
    }
  });

  test('the break target is claimable from the playfield centre', () => {
    const sample = sampleFromTouch(
      touch(1, PLAYFIELD_CENTRE, 40000),
      'down',
      options(40000, { songTimeAt: () => 40000 }),
    );
    assert.ok(sample !== null);
    assert.ok(Math.hypot(sample.point.x - PLAYFIELD_CENTRE.x, sample.point.y - PLAYFIELD_CENTRE.y) < 1e-9);
    assert.ok(hitRadiusPxFor('break') > hitRadiusPxFor('tap'));
  });

  test('a stage point at the exact corner does not land a radius away from it', () => {
    // The nasty version of the bug: dividing where the code should multiply puts a design
    // coordinate at ~1/scale of the truth, which for a corner target is off the canvas.
    const corner = LANES[0].to;
    const sample = sampleFromTouch(touch(1, corner, 0), 'down', options(0, { songTimeAt: () => 0 }));
    assert.ok(sample !== null);
    assert.ok(sample.point.x > 0 && sample.point.x < DESIGN_CANVAS.width);
    assert.ok(sample.point.y > 0 && sample.point.y < DESIGN_CANVAS.height);
  });
});

/* -------------------------------------------------------------------------- */
/* Identity and order                                                         */
/* -------------------------------------------------------------------------- */

describe('pointer identity and order', () => {
  test('two changed touches yield two distinct pointer ids, in the platform’s order', () => {
    const left = LANES[0].to;
    const right = LANES[3].to;
    const samples = samplesFromTouchEvent(
      { changedTouches: [touch(7, left, 0), touch(9, right, 0)] },
      'down',
      options(0, { songTimeAt: () => 0 }),
    );

    assert.equal(samples.length, 2);
    assert.deepEqual(
      samples.map(sample => sample.pointerId),
      [7, 9],
    );
    // ...and each kept its own position, rather than both getting the last one.
    assert.ok(samples[0].point.x < DESIGN_CANVAS.width / 2);
    assert.ok(samples[1].point.x > DESIGN_CANVAS.width / 2);
  });

  test('a single-touch event with no changedTouches falls back to its own fields', () => {
    const stage = designPointToStage(LANES[2].to, SCALE);
    const touches = touchesOf({
      changedTouches: [],
      identifier: 4,
      locationX: stage.x,
      locationY: stage.y,
      timestamp: 500,
    });
    assert.equal(touches.length, 1);
    assert.equal(touches[0].identifier, 4);
  });

  test('an event with neither form yields nothing rather than a bogus sample', () => {
    assert.deepEqual(touchesOf({}), []);
    assert.deepEqual(samplesFromTouchEvent({}, 'down', options(0, { songTimeAt: () => 0 })), []);
  });
});

/* -------------------------------------------------------------------------- */
/* Time                                                                       */
/* -------------------------------------------------------------------------- */

describe('the touch timestamp is converted into performance.now’s domain', () => {
  test('the measured offset is subtracted', () => {
    // Native domain runs 400 ms ahead of performance.now's zero.
    const time = touchTimeToPerformanceMs({ nativeTimestampMs: 1400, performanceNowMs: 1000, offsetMs: 400 });
    assert.equal(time, 1000);
  });

  test('a believable touch keeps its own instant, which is the point of the conversion', () => {
    // The handler ran 30 ms after the touch: the sample's time must be the touch's, not the
    // handler's, or every input would carry the JS thread's latency.
    const time = touchTimeToPerformanceMs({ nativeTimestampMs: 970, performanceNowMs: 1000, offsetMs: 0 });
    assert.equal(time, 970);
  });

  test('an implausible value falls back to `performance.now()`, not to garbage', () => {
    // Seconds where milliseconds were expected: off by three orders of magnitude.
    const seconds = touchTimeToPerformanceMs({ nativeTimestampMs: 1.4, performanceNowMs: 1000, offsetMs: 0 });
    assert.equal(seconds, 1000, 'a seconds/ms confusion degrades to the handler clock');

    // An epoch-relative value: off by decades.
    const epoch = touchTimeToPerformanceMs({
      nativeTimestampMs: 1_764_000_000_000,
      performanceNowMs: 1000,
      offsetMs: 0,
    });
    assert.equal(epoch, 1000);
  });

  test('the tolerance boundary is inclusive and is the documented constant', () => {
    assert.equal(TOUCH_DOMAIN_TOLERANCE_MS, 250);
    assert.equal(
      touchTimeToPerformanceMs({ nativeTimestampMs: 750, performanceNowMs: 1000, offsetMs: 0 }),
      750,
      'exactly at the tolerance is still believed',
    );
    assert.equal(
      touchTimeToPerformanceMs({ nativeTimestampMs: 749, performanceNowMs: 1000, offsetMs: 0 }),
      1000,
      'one ms past it is not',
    );
  });

  test('non-finite inputs fall back rather than propagating NaN', () => {
    assert.equal(touchTimeToPerformanceMs({ nativeTimestampMs: Number.NaN, performanceNowMs: 1000, offsetMs: 0 }), 1000);
    assert.equal(touchTimeToPerformanceMs({ nativeTimestampMs: 900, performanceNowMs: 1000, offsetMs: Number.NaN }), 1000);
  });

  test('a sample’s `timeMs` is the song position at the touch’s instant', () => {
    // A clock anchored at 5000 ms song time at performance.now 1000, running at 1×.
    const songTimeAt = (performanceMs: number) => 5000 + (performanceMs - 1000);
    const sample = sampleFromTouch(touch(1, LANES[1].to, 960), 'down', options(1000, { songTimeAt }));
    assert.ok(sample !== null);
    assert.equal(sample.timeMs, 4960, 'judged 40 ms before the handler ran');
  });
});

/* -------------------------------------------------------------------------- */
/* A simulated two-finger sequence, through the reducer’s own targeting        */
/* -------------------------------------------------------------------------- */

describe('a simulated input sequence reaches judgement correctly', () => {
  test('two simultaneous touches target their own lanes', () => {
    /*
     * Two flicks at the same instant on opposite corners — the case a real chart produces and
     * the case a single-pointer surface silently drops. The samples are built exactly the way
     * `GameSurface` builds them (one event, two `changedTouches`), then handed to `claimNote`,
     * which is the reducer's targeting function.
     *
     * A flick needs inward motion at or above `FLICK_MIN_SPEED_PX_PER_S` (900), measured over
     * `GESTURE_SAMPLE_WINDOW_MS` (120). So each pointer gets a `down` 120 design px *past* its
     * target 120 ms before the beat and a `move` back onto it on the beat: 120 px over 120 ms is
     * 1000 px/s — a deliberate inward flick in the reducer's own units, rather than a number
     * invented for the test.
     */
    const window = JUDGEMENT_WINDOWS.expert;
    const hitTimeMs = 20000;
    const notes: NoteInstance[] = [note(0, 'upperLeft', hitTimeMs), note(1, 'lowerRight', hitTimeMs)];

    const performanceNowMs = 10_000;
    const songTimeAt = (performanceMs: number) => hitTimeMs + (performanceMs - performanceNowMs);

    const beyondTarget = (lane: Lane, distancePx: number): Point => {
      const axis = laneUnitOutward(lane);
      // `distancePx` *forward along the lane* from the target, i.e. further from the centre —
      // which is where a flick's finger has to start, because the swipe runs back inward.
      return { x: lane.to.x + axis.x * distancePx, y: lane.to.y + axis.y * distancePx };
    };

    // Both fingers land 120 ms early, 120 design px past their targets.
    const downs = samplesFromTouchEvent(
      {
        changedTouches: [
          touch(1, beyondTarget(LANES[0], 120), performanceNowMs - 120),
          touch(2, beyondTarget(LANES[3], 120), performanceNowMs - 120),
        ],
      },
      'down',
      options(performanceNowMs, { songTimeAt }),
    );
    assert.equal(downs.length, 2);

    // Both sweep inward, arriving on the beat.
    const moves = samplesFromTouchEvent(
      {
        changedTouches: [
          touch(1, LANES[0].to, performanceNowMs),
          touch(2, LANES[3].to, performanceNowMs),
        ],
      },
      'move',
      options(performanceNowMs, { songTimeAt }),
    );
    assert.equal(moves.length, 2);

    // Feed each pointer's own trail to `claimNote`, exactly as `session.ts#input` does.
    const trails = new Map<number, PointerSample[]>();
    for (const sample of [...downs, ...moves]) {
      const trail = trails.get(sample.pointerId) ?? [];
      trail.push(sample);
      trails.set(sample.pointerId, trail);
    }

    const claimed: number[] = [];
    const judged = new Set<number>();
    for (const pointerId of [1, 2]) {
      const samples = trails.get(pointerId) ?? [];
      const result = claimNote(
        notes.filter(candidate => !judged.has(candidate.index)),
        samples[samples.length - 1],
        { pointerId, samples },
        { windows: window, breakSection: null, claimed: judged },
      );
      if (result.claimed) {
        claimed.push(result.claimed.index);
        judged.add(result.claimed.index);
      }
    }

    assert.deepEqual(claimed, [0, 1], 'each pointer claimed its own lane and not the other’s');
    assert.equal(moves[0].timeMs, hitTimeMs, 'the sample is judged at the touch’s own instant');
  });
});
