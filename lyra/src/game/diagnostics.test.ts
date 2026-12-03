/**
 * `diagnostics.ts` — phase 3, milestone 8's proof.
 *
 * The instrument this file tests is what turns the phase's tuning pass from a person's
 * impression into numbers. So these tests are about arithmetic a person cannot do in
 * their head while looking at a phone:
 *
 * 1. the **signed** mean of the timing deltas, which is the offset recommendation, kept
 *    apart from the scatter of their magnitudes;
 * 2. the **per-note-type** mean, which is the difference between "the flick is biased"
 *    and "the offset is wrong";
 * 3. the calibration grid, derived from the song's own sample counts;
 * 4. the late-input count, which is the one number that separates a slow player from a
 *    slow JS thread;
 * 5. the report block's shape, because that block is the only thing that leaves the
 *    phone and the document is filled from it.
 *
 * # The sign convention is tested, not assumed
 *
 * `deltaMs = inputTimeMs − note.timeMs`, so a **late** input is **positive**. The
 * recommendation is the mean unchanged, because "audio is late relative to the visuals"
 * is what a positive Offset means. A sign error here would produce a setting that doubles
 * the error it was meant to cancel, and nothing on the phone would look wrong — which is
 * exactly why it is asserted rather than commented.
 *
 * # A guard against imports that would break the test process
 *
 * The last suite reads this module's own source, the same way `clock.test.ts` does. The
 * accumulator has to stay importable from `tsx --test`: it holds the phase's most
 * important measurement, and a measurement only a phone can exercise is a measurement
 * nobody can regression-test.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { NOTE_TYPES, type NoteType } from '@/assets/types';
import { summarise } from '@/game/clock';
import {
  CALIBRATION_WINDOW_MS,
  CRITERION_MAX_MS,
  CRITERION_P95_MS,
  GESTURE_KEYS,
  SessionDiagnostics,
  VERDICT_TEXT,
  beatMsFor,
  criterionVerdict,
  formatDiagnosticsReport,
  gestureEvidence,
  nearestBeatDeltaMs,
  nextVerdict,
  recommendedOffsetMsFor,
  type ClockObservation,
  type JudgedTimingSample,
  type DiagnosticsContext,
} from '@/game/diagnostics';
import type { Judgement } from '@/game/types';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/** Neon Skyline's own schema: 15750 samples per beat at 44.1 kHz. */
const NEON_SKYLINE = { samplesPerBeat: 15750, sampleRate: 44100 };

/** `15750 / 44.1` — the exact beat period, not `60000 / 168`. */
const BEAT_MS = 15750 / 44.1;

function judged(
  noteIndex: number,
  type: NoteType,
  deltaMs: number,
  judgement: Judgement = 'perfect',
): JudgedTimingSample {
  return { noteIndex, type, judgement, deltaMs };
}

function observation(intervalMs: number, residualMs: number): ClockObservation {
  return { intervalMs, residualMs, accepted: true, rejection: null };
}

const CONTEXT: DiagnosticsContext = {
  songId: 'neon-skyline',
  difficulty: 'expert',
  stageWidth: 592,
  stageHeight: 370,
  now: new Date('2026-12-01T10:00:00.000Z'),
};

/* -------------------------------------------------------------------------- */
/* The signed mean, and the scatter it is not                                 */
/* -------------------------------------------------------------------------- */

describe('the signed timing mean', () => {
  test('is the hand-computed mean of the deltas, not of their magnitudes', () => {
    const diagnostics = new SessionDiagnostics();
    // Mean +10: three late, one early, and the magnitude mean is different on purpose.
    for (const [index, delta] of [12, 14, 16, -2].entries()) {
      diagnostics.onJudged(judged(index, 'tap', delta));
    }

    const snapshot = diagnostics.snapshot();
    assert.equal(snapshot.judgement.judged, 4);
    // (12 + 14 + 16 − 2) / 4 = 10
    assert.equal(snapshot.judgement.meanDeltaMs, 10);
    // |12|, |14|, |16|, |2| → mean 11, which is *not* the bias. Keeping them apart is
    // the entire reason two numbers are reported.
    assert.equal(snapshot.judgement.scatter.mean, 11);
  });

  test('a systematic early bias reads negative', () => {
    const diagnostics = new SessionDiagnostics();
    for (let index = 0; index < 10; index += 1) diagnostics.onJudged(judged(index, 'tap', -25));

    assert.equal(diagnostics.snapshot().judgement.meanDeltaMs, -25);
  });

  test('a wide scatter with no bias reads zero, and the scatter does not', () => {
    const diagnostics = new SessionDiagnostics();
    for (const [index, delta] of [40, -40, 40, -40, 40, -40].entries()) {
      diagnostics.onJudged(judged(index, 'tap', delta));
    }

    const snapshot = diagnostics.snapshot();
    assert.equal(snapshot.judgement.meanDeltaMs, 0, 'no bias');
    assert.equal(snapshot.judgement.scatter.max, 40, 'but 40 ms of scatter');
    // The distinction is the point: a zero mean does not mean a good clock or a good
    // player, and the second number is what says so.
    assert.notEqual(snapshot.judgement.scatter.mean, 0);
  });

  test('no judged notes is NaN rather than zero', () => {
    const snapshot = new SessionDiagnostics().snapshot();
    assert.equal(snapshot.judgement.judged, 0);
    assert.ok(Number.isNaN(snapshot.judgement.meanDeltaMs), 'nothing measured is not a mean of 0');
    assert.equal(snapshot.judgement.scatter.count, 0);
  });

  test('a repeated note index is counted once', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.onJudged(judged(3, 'tap', 10));
    diagnostics.onJudged(judged(3, 'tap', 10));
    diagnostics.onJudged(judged(3, 'tap', 10));

    // The route delivers from an effect, so a double delivery must not weight a note
    // three times in the number the offset is chosen from.
    assert.equal(diagnostics.snapshot().judgement.judged, 1);
  });

  test('a non-finite delta is refused rather than poisoning the mean', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.onJudged(judged(0, 'tap', 10));
    diagnostics.onJudged(judged(1, 'tap', Number.NaN));

    const snapshot = diagnostics.snapshot();
    assert.equal(snapshot.judgement.judged, 1);
    assert.equal(snapshot.judgement.meanDeltaMs, 10);
  });
});

/* -------------------------------------------------------------------------- */
/* Per note type                                                              */
/* -------------------------------------------------------------------------- */

describe('the per-note-type breakdown', () => {
  test('separates a biased gesture from a clean session', () => {
    const diagnostics = new SessionDiagnostics();

    // Taps are clean; flicks are 20 ms late; lane changes are 5 ms early.
    for (let index = 0; index < 5; index += 1) diagnostics.onJudged(judged(index, 'tap', 1));
    for (let index = 5; index < 10; index += 1) diagnostics.onJudged(judged(index, 'flick', 20));
    diagnostics.onJudged(judged(10, 'laneChange', -5));

    const snapshot = diagnostics.snapshot();
    const byType = new Map(snapshot.judgement.byType.map(row => [row.type, row]));

    assert.equal(byType.get('tap')?.meanDeltaMs, 1);
    assert.equal(byType.get('flick')?.meanDeltaMs, 20);
    assert.equal(byType.get('laneChange')?.meanDeltaMs, -5);

    // And the overall mean is pulled by the flicks — which is precisely why a single
    // number cannot answer "is the offset wrong or is the velocity threshold wrong".
    const expected = (5 * 1 + 5 * 20 + -5) / 11;
    assert.equal(snapshot.judgement.meanDeltaMs, expected);
  });

  test('a type nobody played has NaN mean and a zero count', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.onJudged(judged(0, 'tap', 4));

    const hold = diagnostics.snapshot().judgement.byType.find(row => row.type === 'hold');
    assert.equal(hold?.judged, 0);
    assert.ok(Number.isNaN(hold?.meanDeltaMs ?? Number.NaN));
  });

  test('a type keeps its judgement counts', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.onJudged(judged(0, 'hold', 2, 'great'));
    diagnostics.onJudged(judged(1, 'hold', 9, 'good'));

    const hold = diagnostics.snapshot().judgement.byType.find(row => row.type === 'hold');
    assert.equal(hold?.judged, 2);
    assert.equal(hold?.counts.great, 1);
    assert.equal(hold?.counts.good, 1);
    assert.equal(hold?.counts.miss, 0);
  });
});

/* -------------------------------------------------------------------------- */
/* The clock distributions                                                    */
/* -------------------------------------------------------------------------- */

describe('the clock distributions', () => {
  test('reuse clock.ts#summarise rather than re-deriving a quantile', () => {
    const diagnostics = new SessionDiagnostics();
    const intervals = [30, 31, 32, 33, 34, 40];
    const residuals = [1, -2, 3, -4, 5, -6];
    for (const [index, interval] of intervals.entries()) {
      diagnostics.onClock(observation(interval, residuals[index]));
    }

    const snapshot = diagnostics.snapshot();
    const expectedInterval = summarise(intervals);
    const expectedError = summarise(residuals.map(Math.abs));

    assert.deepEqual({ ...snapshot.clock.interval }, { ...expectedInterval });
    assert.deepEqual({ ...snapshot.clock.error }, { ...expectedError });
  });

  test('the anchor error is summarised as magnitudes and the sign is kept separately', () => {
    const diagnostics = new SessionDiagnostics();
    for (const residual of [-9, -8, -7, 2]) diagnostics.onClock(observation(32, residual));

    const snapshot = diagnostics.snapshot();
    // A −9 and a +9 are equally late; the criterion is about magnitude.
    assert.equal(snapshot.clock.error.max, 9);
    assert.equal(snapshot.clock.error.min, 2);
    // The signed mean is (−9 − 8 − 7 + 2) / 4 = −5.5, which is a different finding.
    assert.equal(snapshot.clock.meanSignedResidualMs, -5.5);
  });

  test('the first observation is dropped rather than counted as a zero interval', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.onClock({ intervalMs: Number.NaN, residualMs: Number.NaN, accepted: true, rejection: null });
    diagnostics.onClock(observation(32, 1));

    const snapshot = diagnostics.snapshot();
    assert.equal(snapshot.clock.updates, 2);
    assert.equal(snapshot.clock.interval.count, 1, 'the NaN interval is not a sample');
    assert.equal(snapshot.clock.error.count, 1);
  });

  test('rejections are counted by kind', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.onClock({ intervalMs: 32, residualMs: 1, accepted: false, rejection: 'duplicate' });
    diagnostics.onClock({ intervalMs: 32, residualMs: 1, accepted: false, rejection: 'backwards' });
    diagnostics.onClock(observation(32, 1));

    const snapshot = diagnostics.snapshot();
    assert.equal(snapshot.clock.accepted, 1);
    assert.equal(snapshot.clock.rejected.duplicate, 1);
    assert.equal(snapshot.clock.rejected.backwards, 1);
    assert.equal(snapshot.clock.rejected.invalid, 0);
  });
});

/* -------------------------------------------------------------------------- */
/* The criterion                                                              */
/* -------------------------------------------------------------------------- */

describe('the retirement criterion', () => {
  test('is "no data" before anything is measured', () => {
    assert.equal(criterionVerdict(new SessionDiagnostics().snapshot()), 'no data');
  });

  test('is met at or inside both limits', () => {
    const diagnostics = new SessionDiagnostics();
    // p95 of these is 11, max is 12: inside 12 / 30.
    for (let index = 0; index < 20; index += 1) diagnostics.onClock(observation(32, 11));
    diagnostics.onClock(observation(32, 12));

    assert.equal(criterionVerdict(diagnostics.snapshot()), 'met');
  });

  test('is not met when p95 exceeds 12 ms, even with a small max', () => {
    const diagnostics = new SessionDiagnostics();
    for (let index = 0; index < 10; index += 1) diagnostics.onClock(observation(32, 13));

    const snapshot = diagnostics.snapshot();
    assert.ok(snapshot.clock.error.p95 > CRITERION_P95_MS);
    assert.ok(snapshot.clock.error.max < CRITERION_MAX_MS);
    assert.equal(criterionVerdict(snapshot), 'not met', 'either limit failing is failing');
  });

  test('is not met when the max exceeds 30 ms, even with a tiny p50', () => {
    const diagnostics = new SessionDiagnostics();
    for (let index = 0; index < 99; index += 1) diagnostics.onClock(observation(32, 1));
    diagnostics.onClock(observation(32, 31));

    const snapshot = diagnostics.snapshot();
    assert.ok(snapshot.clock.error.p50 <= CRITERION_P95_MS);
    assert.equal(criterionVerdict(snapshot), 'not met');
  });
});

/* -------------------------------------------------------------------------- */
/* What an auto-miss does not contribute                                      */
/* -------------------------------------------------------------------------- */

describe('a note nobody played', () => {
  test('contributes no delta and no scatter', () => {
    const diagnostics = new SessionDiagnostics();
    // Two taps played slightly late; nothing is recorded for the nineteen notes the
    // clock auto-missed later in the song.
    diagnostics.onJudged(judged(0, 'tap', 8));
    diagnostics.onJudged(judged(1, 'tap', 12));

    const snapshot = diagnostics.snapshot();
    assert.equal(snapshot.judgement.judged, 2);
    assert.equal(snapshot.judgement.meanDeltaMs, 10, 'not pulled toward "early" by unplayed notes');
  });
});

/* -------------------------------------------------------------------------- */
/* Calibration                                                                */
/* -------------------------------------------------------------------------- */

describe('the calibration beat grid', () => {
  test("uses the song's own samplesPerBeat, not 60000 / bpm", () => {
    const beatMs = beatMsFor(NEON_SKYLINE);
    assert.ok(Math.abs(beatMs - 357.14285714285717) < 1e-9, `got ${beatMs}`);

    // The two spellings agree to within 0.003 ms on this song, which is why the exact
    // one is used: the chart was generated from these samples.
    assert.ok(Math.abs(beatMs - 60000 / 168) < 0.01);
    assert.notEqual(beatMs, 60000 / 168);
  });

  test('a degenerate schema is NaN rather than infinite', () => {
    assert.ok(Number.isNaN(beatMsFor({ samplesPerBeat: 0, sampleRate: 44100 })));
    assert.ok(Number.isNaN(beatMsFor({ samplesPerBeat: 15750, sampleRate: 0 })));
  });

  test('the nearest-beat delta is signed and never more than half a beat', () => {
    const beatMs = 350;
    assert.equal(nearestBeatDeltaMs(0, beatMs), 0);
    assert.equal(nearestBeatDeltaMs(20, beatMs), 20, 'late is positive');
    assert.equal(nearestBeatDeltaMs(-20, beatMs), -20, 'early is negative');

    // 170 ms into a 350 ms beat is still nearer beat 0 (170 away) than beat 1 (180
    // away), so it reads 170 late. At 180 the next beat wins and it reads 170 early.
    assert.equal(nearestBeatDeltaMs(170, beatMs), 170);
    assert.equal(nearestBeatDeltaMs(180, beatMs), -170);

    // The half-beat bound is structural: `Math.round` cannot pick a beat further away.
    for (let tap = 0; tap <= 700; tap += 7) {
      assert.ok(Math.abs(nearestBeatDeltaMs(tap, beatMs)) <= beatMs / 2, `tap ${tap}`);
    }
  });

  test('a non-finite tap or beat is NaN', () => {
    assert.ok(Number.isNaN(nearestBeatDeltaMs(Number.NaN, 350)));
    assert.ok(Number.isNaN(nearestBeatDeltaMs(100, 0)));
  });
});

describe('the offset recommendation', () => {
  test('rounds to the setting’s 0.1 step', () => {
    assert.equal(recommendedOffsetMsFor(18.44), 18.4);
    assert.equal(recommendedOffsetMsFor(18.46), 18.5);
    assert.equal(recommendedOffsetMsFor(-3.14), -3.1);
  });

  test('carries the documented sign: a late player recommends a positive offset', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.startCalibration({ beatMs: BEAT_MS, maxDistanceMs: 160, startSongMs: 0 });

    // Every tap 20 ms after its beat: the player follows audio that arrives late.
    for (let beat = 0; beat < 10; beat += 1) diagnostics.addCalibrationTap(beat * BEAT_MS + 20);

    const snapshot = diagnostics.snapshot();
    assert.equal(snapshot.calibration.taps, 10);
    assert.ok(Math.abs((snapshot.calibration.meanDeltaMs ?? 0) - 20) < 1e-9);
    assert.equal(snapshot.calibration.recommendedOffsetMs, 20, 'positive means audio is late');
  });

  test('an early player recommends a negative offset', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.startCalibration({ beatMs: 400, maxDistanceMs: 160, startSongMs: 0 });
    for (let beat = 0; beat < 5; beat += 1) diagnostics.addCalibrationTap(beat * 400 - 15);

    assert.equal(diagnostics.snapshot().calibration.recommendedOffsetMs, -15);
  });

  test('a tap outside the tier’s Bad window is rejected, not averaged in', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.startCalibration({ beatMs: 400, maxDistanceMs: 160, startSongMs: 0 });

    diagnostics.addCalibrationTap(10); // inside
    diagnostics.addCalibrationTap(400 + 200); // 200 ms out — beyond a Bad window
    diagnostics.addCalibrationTap(800 - 5); // inside

    const snapshot = diagnostics.snapshot();
    assert.equal(snapshot.calibration.taps, 2);
    assert.equal(snapshot.calibration.rejected, 1);
    assert.ok(Math.abs((snapshot.calibration.meanDeltaMs ?? 0) - 2.5) < 1e-9);
  });

  test('a tap before the pass started or past its 30 s is rejected', () => {
    const diagnostics = new SessionDiagnostics();
    // The grid is the *song's*, anchored on beat 0 — a pass starts wherever the player
    // happens to press, so `startSongMs` need not itself sit on a beat. 800 ms is beat 2
    // of a 400 ms grid, which keeps this test about the window rather than the grid.
    diagnostics.startCalibration({ beatMs: 400, maxDistanceMs: 160, startSongMs: 800 });

    diagnostics.addCalibrationTap(400); // before the start
    diagnostics.addCalibrationTap(800 + CALIBRATION_WINDOW_MS + 400); // past the window
    diagnostics.addCalibrationTap(800); // on the first beat

    const snapshot = diagnostics.snapshot();
    assert.equal(snapshot.calibration.taps, 1);
    assert.equal(snapshot.calibration.rejected, 2);
  });

  test('the pass reports its elapsed and remaining time, and completion', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.startCalibration({ beatMs: 400, maxDistanceMs: 160, startSongMs: 100 });
    diagnostics.addCalibrationTap(100);

    assert.equal(diagnostics.snapshot(5100).calibration.elapsedMs, 5000);
    assert.equal(diagnostics.snapshot(5100).calibration.remainingMs, CALIBRATION_WINDOW_MS - 5000);
    assert.equal(diagnostics.snapshot(5100).calibration.complete, false);
    assert.equal(diagnostics.snapshot(100 + CALIBRATION_WINDOW_MS).calibration.complete, true);
  });

  test('no taps is a null recommendation, not a zero', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.startCalibration({ beatMs: 400, maxDistanceMs: 160, startSongMs: 0 });

    // Zero would mean "the offset is correct", which is a claim nobody has measured.
    assert.equal(diagnostics.snapshot().calibration.recommendedOffsetMs, null);
  });

  test('a tap with no pass running is ignored', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.addCalibrationTap(0);
    assert.equal(diagnostics.snapshot().calibration.active, false);
  });
});

/* -------------------------------------------------------------------------- */
/* Late inputs                                                                */
/* -------------------------------------------------------------------------- */

describe('the late-input count', () => {
  test('accumulates the reducer’s running total across observations', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.observeLateMisses(1);
    diagnostics.observeLateMisses(1); // a re-render at the same total: nothing new
    diagnostics.observeLateMisses(3);

    assert.equal(diagnostics.snapshot().judgement.lateMisses, 3);
  });

  test('a restarted run adds to the session total rather than resetting it', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.observeLateMisses(2);
    diagnostics.observeLateMisses(4);
    // A restart resets the reducer's own counter to 0.
    diagnostics.observeLateMisses(0);
    diagnostics.observeLateMisses(1);

    assert.equal(diagnostics.snapshot().judgement.lateMisses, 5, 'a retry does not erase the evidence');
  });

  test('a negative or non-finite total is refused', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.observeLateMisses(-4);
    diagnostics.observeLateMisses(Number.NaN);
    assert.equal(diagnostics.snapshot().judgement.lateMisses, 0);
  });
});

/* -------------------------------------------------------------------------- */
/* Frames, verdicts, snapshot identity                                        */
/* -------------------------------------------------------------------------- */

describe('the frame rate', () => {
  test('records the last finite rate and the frame count', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.recordFrameRate(58.6, 120);
    assert.equal(diagnostics.snapshot().frames.fps, 58.6);
    assert.equal(diagnostics.snapshot().frames.count, 120);
  });

  test('a non-finite rate leaves the previous one in place', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.recordFrameRate(60, 10);
    diagnostics.recordFrameRate(Number.NaN, 20);
    assert.equal(diagnostics.snapshot().frames.fps, 60);
  });
});

/*
 * The clock sync's evidence — the number the flakiness fix is judged by.
 *
 * The gap is **signed** and the sign is the finding: a picture drawn ahead of the audio is the
 * direction that makes a note look hittable while the judge is not yet inside its window, so it is
 * recorded as a maximum of the signed value rather than of its magnitude. A picture that lags is
 * late, not unhittable, and reporting that as a peak would make a harmless direction look like the
 * defect this exists to detect.
 */
describe('the clock sync evidence', () => {
  test('an untouched session reports no lead and no correction', () => {
    const diagnostics = new SessionDiagnostics();
    const { sync } = diagnostics.snapshot();
    assert.ok(Number.isNaN(sync.leadMs), 'nothing measured yet is NaN, not a zero claiming agreement');
    assert.equal(sync.peakMs, 0);
    assert.equal(sync.correctionMs, 0);
    assert.equal(sync.corrections, 0);
  });

  test('the lead keeps its sign and the peak is the worst positive reading', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.observeClockSync(40, 0);
    diagnostics.observeClockSync(12, 4);
    diagnostics.observeClockSync(-90, 4); // the picture fell behind: not the defect, not a peak

    const { sync } = diagnostics.snapshot();
    assert.equal(sync.leadMs, -90, 'the last reading is the current one, sign and all');
    assert.equal(sync.peakMs, 40, 'the peak is the largest positive lead, not the largest magnitude');
  });

  test('a negative-only history reports a zero peak rather than a negative one', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.observeClockSync(-30, -2);
    diagnostics.observeClockSync(-50, -2);
    assert.equal(diagnostics.snapshot().sync.peakMs, 0, 'a lagging picture never has a positive peak');
  });

  test('moves count the beats where the correction changed, and only those', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.observeClockSync(40, 0);
    diagnostics.observeClockSync(40, 4); // moved
    diagnostics.observeClockSync(38, 4); // unchanged
    diagnostics.observeClockSync(36, 8); // moved
    diagnostics.observeClockSync(36, 8); // unchanged

    const { sync } = diagnostics.snapshot();
    assert.equal(sync.correctionMs, 8);
    assert.equal(sync.corrections, 2, 'a held correction is not a move');
  });

  test('a non-finite reading is refused rather than poisoning the peak', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.observeClockSync(25, 0);
    diagnostics.observeClockSync(Number.NaN, Number.NaN);

    const { sync } = diagnostics.snapshot();
    assert.equal(sync.leadMs, 25, 'the last good reading survives');
    assert.equal(sync.peakMs, 25);
    assert.equal(sync.correctionMs, 0);
  });

  test('the evidence is session-scoped, like the clock’s own', () => {
    // A restart begins a new run; the picture-vs-audio story belongs to the device session and a
    // retry must not erase the number that says whether the defect was present.
    const diagnostics = new SessionDiagnostics();
    diagnostics.observeClockSync(50, 8);
    diagnostics.beginRun();
    assert.equal(diagnostics.snapshot().sync.peakMs, 50);
    assert.equal(diagnostics.snapshot().sync.correctionMs, 8);
  });
});

describe('the haptics chain', () => {
  test('the three links are counted independently, starting at zero', () => {
    // "Haptics are never felt" can fail at three different places and the code cannot tell which,
    // so the counters are separate rather than one "did it work" flag. No arithmetic combines them:
    // none of them is a sensation.
    const diagnostics = new SessionDiagnostics();
    assert.deepEqual(diagnostics.snapshot().haptics, { fired: 0, gated: 0, failed: 0 });
  });

  test('each outcome increments only its own counter', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.observeHaptic('fired');
    diagnostics.observeHaptic('fired');
    diagnostics.observeHaptic('gated');
    diagnostics.observeHaptic('failed');

    assert.deepEqual(diagnostics.snapshot().haptics, { fired: 2, gated: 1, failed: 1 });
  });

  test('the counts survive a restart, like the clock’s evidence', () => {
    // A haptic that failed on run one and fired on run two is one diagnostic session's story; a
    // restart that wiped it would hide the first run's failure from the walk that reads it.
    const diagnostics = new SessionDiagnostics();
    diagnostics.observeHaptic('failed');
    diagnostics.beginRun();
    diagnostics.observeHaptic('fired');
    assert.deepEqual(diagnostics.snapshot().haptics, { fired: 1, gated: 0, failed: 1 });
  });
});

describe('gesture verdicts', () => {
  test('every gesture starts NOT-RUN', () => {
    const snapshot = new SessionDiagnostics().snapshot();
    assert.equal(snapshot.gestures.length, NOTE_TYPES.length);
    for (const row of snapshot.gestures) assert.equal(row.verdict, 'not-run');
  });

  test('the cycle is pass → fail → not-run → pass, so a wrong tap is recoverable', () => {
    assert.equal(nextVerdict('not-run'), 'pass');
    assert.equal(nextVerdict('pass'), 'fail');
    assert.equal(nextVerdict('fail'), 'not-run');
  });

  test('a set verdict is reported', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.setGestureVerdict('flick', 'fail');
    const flick = diagnostics.snapshot().gestures.find(row => row.type === 'flick');
    assert.equal(flick?.verdict, 'fail');
  });

  test('a verdict survives a new run — it is the person’s, not the chart’s', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.setGestureVerdict('hold', 'pass');
    diagnostics.beginRun();
    assert.equal(diagnostics.snapshot().gestures.find(row => row.type === 'hold')?.verdict, 'pass');
  });
});

describe('beginRun', () => {
  test('clears the per-run judgement numbers and keeps the clock evidence', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.onClock(observation(32, 3));
    diagnostics.onJudged(judged(0, 'tap', 12));
    diagnostics.observeLateMisses(2);

    diagnostics.beginRun();

    const snapshot = diagnostics.snapshot();
    assert.equal(snapshot.judgement.judged, 0, 'the retry starts clean');
    assert.equal(snapshot.judgement.lateMisses, 0);
    assert.equal(snapshot.clock.updates, 1, 'the clock evidence from the session is kept');
  });
});

/* -------------------------------------------------------------------------- */
/* The report block                                                           */
/* -------------------------------------------------------------------------- */

describe('the report block', () => {
  const lines = (snapshot: ReturnType<SessionDiagnostics['snapshot']>): string[] =>
    formatDiagnosticsReport(snapshot, CONTEXT).split('\n');

  test('is one fact per line, with no markdown and no tabs', () => {
    const text = formatDiagnosticsReport(new SessionDiagnostics().snapshot(), CONTEXT);
    assert.equal(text.includes('\t'), false, 'no tabs');
    assert.equal(/^#|\*\*|^\|/m.test(text), false, 'no markdown');
    assert.equal(text.startsWith('lyra gameplay diagnostics — report'), true);
  });

  test('carries one row per gesture, and every untouched row is NOT-RUN', () => {
    const rows = lines(new SessionDiagnostics().snapshot()).filter(line => line.includes(': NOT-RUN'));
    assert.equal(rows.length, NOTE_TYPES.length);

    for (const type of NOTE_TYPES) {
      assert.ok(
        lines(new SessionDiagnostics().snapshot()).some(line => line.startsWith(`${type}: `)),
        `${type} needs a row`,
      );
    }
  });

  test('a default report contains no PASS — nothing is green by inference', () => {
    const text = formatDiagnosticsReport(new SessionDiagnostics().snapshot(), CONTEXT);
    assert.equal(/\bPASS\b/.test(text), false);
    assert.equal(/\bFAIL\b/.test(text), false);
  });

  test('counts the recorded rows, and NOT-RUN is not one of them', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.setGestureVerdict('tap', 'pass');
    diagnostics.setGestureVerdict('flick', 'fail');

    const text = formatDiagnosticsReport(diagnostics.snapshot(), CONTEXT);
    assert.ok(text.includes('tap: PASS — '), text);
    assert.ok(text.includes('flick: FAIL — '), text);
    assert.ok(text.includes(`recorded: 2 of ${NOTE_TYPES.length}`), text);
  });

  test('prints the signed mean and the criterion with its limits', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.onJudged(judged(0, 'tap', 9));
    diagnostics.onClock(observation(32, 4));

    const text = formatDiagnosticsReport(diagnostics.snapshot(), CONTEXT);
    assert.ok(text.includes('mean signed delta +9.00 ms'), text);
    assert.ok(text.includes(`criterion (p95 ≤ ${CRITERION_P95_MS} ms, max ≤ ${CRITERION_MAX_MS} ms)`), text);
  });

  test('prints "not run" for a calibration nobody did', () => {
    const text = formatDiagnosticsReport(new SessionDiagnostics().snapshot(), CONTEXT);
    assert.ok(text.includes('calibration: not run'), text);
  });

  test('prints the recommendation to one decimal, and a dash for no data', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.startCalibration({ beatMs: 400, maxDistanceMs: 160, startSongMs: 0 });
    diagnostics.addCalibrationTap(18);

    const text = formatDiagnosticsReport(diagnostics.snapshot(), CONTEXT);
    assert.ok(text.includes('calibration recommended offsetMs: 18.0'), text);

    const empty = new SessionDiagnostics();
    empty.startCalibration({ beatMs: 400, maxDistanceMs: 160, startSongMs: 0 });
    assert.ok(
      formatDiagnosticsReport(empty.snapshot(), CONTEXT).includes('calibration recommended offsetMs: —'),
    );
  });

  test('the timestamp is the injected date, so the block is reproducible', () => {
    const text = formatDiagnosticsReport(new SessionDiagnostics().snapshot(), CONTEXT);
    assert.ok(text.includes('session: 2026-12-01T10:00:00.000Z'), text);
  });
});

describe('gesture evidence', () => {
  test('says so when nothing of that type was judged', () => {
    const diagnostics = new SessionDiagnostics();
    const tap = diagnostics.snapshot().gestures.find(row => row.type === 'tap');
    assert.ok(tap);
    assert.equal(gestureEvidence(tap!), 'no note judged');
  });

  test('prints the counts and the signed mean when notes were judged', () => {
    const diagnostics = new SessionDiagnostics();
    diagnostics.onJudged(judged(0, 'tap', 4, 'perfect'));
    diagnostics.onJudged(judged(1, 'tap', 8, 'great'));

    const tap = diagnostics.snapshot().gestures.find(row => row.type === 'tap');
    assert.ok(tap);
    const evidence = gestureEvidence(tap!);
    assert.ok(evidence.includes('judged 2'), evidence);
    assert.ok(evidence.includes('perfect 1'), evidence);
    assert.ok(evidence.includes('great 1'), evidence);
    assert.ok(evidence.includes('mean Δ +6.00 ms'), evidence);
  });
});

describe('REPORT vocabulary', () => {
  test('is phase 1’s, verbatim — milestone 9 greps for these strings', () => {
    assert.deepEqual({ ...VERDICT_TEXT }, { pass: 'PASS', fail: 'FAIL', 'not-run': 'NOT-RUN' });
  });

  test('the gesture keys are the five note types', () => {
    assert.deepEqual([...GESTURE_KEYS], [...NOTE_TYPES]);
  });
});

/* -------------------------------------------------------------------------- */
/* Reachability                                                               */
/* -------------------------------------------------------------------------- */

describe('diagnostics.ts is pure', () => {
  test('it imports no React, React Native, Reanimated or expo module', () => {
    /*
     * The same guard `clock.test.ts`, `mapping.test.ts` and `layout.test.ts` apply. This
     * module is the tuning pass's instrument; a React import here would make it
     * unimportable from `tsx --test` and the phase's numbers untestable.
     */
    const source = readFileSync(new URL('./diagnostics.ts', import.meta.url), 'utf8');
    const forbidden = [
      'react',
      'react-native',
      'react-native-reanimated',
      'react-native-worklets',
      'expo-audio',
      'expo-clipboard',
      '@shopify/react-native-skia',
    ];

    for (const module of forbidden) {
      const pattern = new RegExp(`from\\s+['"]${module}['"]`);
      assert.equal(pattern.test(source), false, `diagnostics.ts must not import '${module}'`);
    }

    // Only two of this project's own modules: the clock's summaries and the vocabulary.
    assert.equal(/from\s+['"]@\/assets\/registry['"]/.test(source), false, 'no asset registry');
  });
});
