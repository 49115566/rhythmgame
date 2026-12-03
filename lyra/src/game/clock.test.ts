/**
 * The audio clock's model — phase 3, milestone 2.
 *
 * An audio status stream cannot be replayed: by the time a clock bug is visible on a
 * phone, the stream that caused it is gone. So the milestone's gate is this file, which
 * is why `clock.ts` has no React and no `expo-audio` in it — every stream below is
 * constructed, so every case the design in decision 2 names can be re-run in a second
 * without a device.
 *
 * # The streams are built, never randomised
 *
 * `jitteredStream` is a single deterministic function of a seed (`mulberry32`, the same
 * six-line generator `session.test.ts` uses). A flaky clock test would be worse than no
 * test: the run merges unattended, so a failure has to be a reproducible number, not an
 * unlucky roll.
 *
 * # What is asserted, and what is not
 *
 * The milestone names six behaviours, and each has a `describe` below. Where the
 * milestone's wording is ambiguous — "frozen-but-not-rewinding", "no step larger than
 * the jitter" — the test states its reading in a comment, so the reading can be argued
 * with rather than inferred.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import {
  AudioAnchorClock,
  BACKWARDS_TOLERANCE_MS,
  DEFAULT_ANCHOR_MODE,
  DEGRADED_AFTER_MS,
  DEFAULT_RATE,
  EMPTY_DISTRIBUTION,
  RATE_MAX,
  RATE_MIN,
  RATE_MIN_SAMPLES,
  RATE_WINDOW_MS,
  fitRate,
  summarise,
  type AnchorMode,
  type AudioAnchorSample,
  type DistributionSummary,
} from '@/game/clock';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/** A deterministic PRNG (mulberry32). Seeded, so a failing stream is reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What `jitteredStream` builds a stream from. */
export type StreamOptions = {
  /** The song position of the first sample, in ms. */
  firstAudioMs?: number;
  /** The arrival time of the first sample, in `performance.now()` ms. */
  firstReceivedAtMs?: number;
  /** How long the stream runs, in ms of arrival time. */
  durationMs: number;
  /** The nominal gap between status updates, in ms (32 is phase 1's measurement). */
  intervalMs: number;
  /** Audio ms per arrival ms. 1 = perfect oscillators; 1.001 = the device is 0.1 % fast. */
  rate?: number;
  /** Peak-to-peak jitter added to the audio position, in ms. */
  audioJitterMs?: number;
  /** Peak-to-peak jitter added to the arrival time, in ms. */
  arrivalJitterMs?: number;
  /** Seed for the jitter generator. */
  seed?: number;
};

/**
 * A status stream: `(audioMs, receivedAtMs)` pairs at a fixed nominal cadence, with
 * independent jitter on the position and on the arrival time.
 *
 * The audio position is generated from the *nominal* arrival time, so `rate` is a real
 * relationship between the two series rather than an artefact of the jitter. Arrival
 * times stay strictly increasing (`intervalMs` must exceed `arrivalJitterMs`), because a
 * stream with unordered arrivals would be testing the rejection path rather than the
 * fit.
 */
function jitteredStream(options: StreamOptions): AudioAnchorSample[] {
  const {
    firstAudioMs = 0,
    firstReceivedAtMs = 10_000,
    durationMs,
    intervalMs,
    rate = 1,
    audioJitterMs = 0,
    arrivalJitterMs = 0,
    seed = 1,
  } = options;

  assert.ok(
    intervalMs > arrivalJitterMs,
    'the fixture must produce strictly increasing arrival times; the rejection path has its own tests',
  );

  const random = mulberry32(seed);
  // Centre the jitter so its mean is zero: a one-sided generator would bias the fit.
  const audioNoise = () => (random() - 0.5) * audioJitterMs;
  const arrivalNoise = () => (random() - 0.5) * arrivalJitterMs;

  const count = Math.floor(durationMs / intervalMs) + 1;
  const samples: AudioAnchorSample[] = [];
  for (let index = 0; index < count; index += 1) {
    const nominal = firstReceivedAtMs + index * intervalMs;
    samples.push({
      audioMs: firstAudioMs + index * intervalMs * rate + audioNoise(),
      receivedAtMs: nominal + arrivalNoise(),
    });
  }
  return samples;
}

/** Feed a whole stream, then return the clock. */
function ingestAll(clock: AudioAnchorClock, samples: readonly AudioAnchorSample[]): AudioAnchorClock {
  for (const sample of samples) clock.ingest(sample);
  return clock;
}

/** What `quantisedStream` builds a stream from. */
type QuantisedStreamOptions = {
  /** How long the stream runs, in ms of arrival time. */
  durationMs: number;
  /** The nominal gap between status updates, in ms. 100 and 33 are the two the route compares. */
  intervalMs: number;
  /** Audio ms per arrival ms. 1 = perfect oscillators. */
  rate?: number;
  /** Peak-to-peak jitter added to the arrival time, in ms. */
  arrivalJitterMs?: number;
  /** The platform's reported-position grid, in ms. 0 = unquantised. */
  quantMs?: number;
  /** Seed for the jitter generator. */
  seed?: number;
  /** The true audio position of the first sample, in ms. */
  firstAudioMs?: number;
};

/**
 * The stream §3.2/§3.3 describe, built rather than recorded.
 *
 * Three properties, each of which the differential suite depends on:
 *
 * 1. **The true audio position advances at `rate` against arrival time.** The platform's
 *    reported position is a *quantised* read of it (`Math.floor(t / quantMs) * quantMs`,
 *    the uniform grid a `currentTime` in milliseconds has), so the noise is one-sided
 *    within a step rather than symmetric — which is what the device's own numbers look
 *    like, and what makes the fitted line worth having.
 * 2. **Arrival times jitter independently of the position.** The status callback fires
 *    when the JS thread gets to it, not on a timer.
 * 3. **Arrival times stay strictly increasing** (`intervalMs` must exceed
 *    `arrivalJitterMs`, asserted), because a stream with unordered arrivals would be
 *    testing the rejection path rather than the fit — and that path has its own tests.
 *
 * `firstAudioMs` starts at 40 ms by default rather than 0, so neither the 100 ms nor the
 * 33 ms cadence lands exactly on the quantisation grid. A grid-aligned stream reports
 * exact positions at every sample, which would make the two cadences' residuals
 * artefacts of the alignment rather than of the cadence.
 */
function quantisedStream(options: QuantisedStreamOptions): AudioAnchorSample[] {
  const {
    durationMs,
    intervalMs,
    rate = 1,
    arrivalJitterMs = 0,
    quantMs = 0,
    seed = 1,
    firstAudioMs = 40,
  } = options;

  assert.ok(
    intervalMs > arrivalJitterMs,
    'the fixture must produce strictly increasing arrival times; the rejection path has its own tests',
  );

  const random = mulberry32(seed);
  const arrivalNoise = () => (random() - 0.5) * arrivalJitterMs;

  const count = Math.floor(durationMs / intervalMs) + 1;
  const samples: AudioAnchorSample[] = [];
  for (let index = 0; index < count; index += 1) {
    const nominal = 10_000 + index * intervalMs;
    const trueAudioMs = firstAudioMs + index * intervalMs * rate;
    samples.push({
      audioMs: quantMs > 0 ? Math.floor(trueAudioMs / quantMs) * quantMs : trueAudioMs,
      receivedAtMs: nominal + arrivalNoise(),
    });
  }
  return samples;
}

/**
 * The residual series and the gap the bound is stated against.
 *
 * The residual is measured **before** the sample is ingested, against the *previous*
 * anchor — the order `useSongClock`'s ingest effect uses, and the only order in which the
 * number means anything: after an ingest the anchor has already moved toward the sample,
 * so the residual would be zero by construction. This helper reproducing that order is
 * the point; a helper that measured after the ingest would make the differential suite a
 * comparison of two zeroes.
 *
 * `maxAcceptedGapMs` is the longest arrival-time gap between two *accepted* samples,
 * which is the quantity the cadence argument is really about: the residual can only grow
 * while no sample arrives.
 */
function residualSeries(
  mode: AnchorMode,
  samples: readonly AudioAnchorSample[],
): { residuals: number[]; maxAcceptedGapMs: number } {
  const clock = new AudioAnchorClock(mode);
  const residuals: number[] = [];
  const acceptedArrivals: number[] = [];

  for (const sample of samples) {
    if (clock.state().anchor !== null) {
      residuals.push(Math.abs(sample.audioMs - clock.timeAt(sample.receivedAtMs)));
    }
    if (clock.ingest(sample).accepted) acceptedArrivals.push(sample.receivedAtMs);
  }

  let maxAcceptedGapMs = 0;
  for (let index = 1; index < acceptedArrivals.length; index += 1) {
    maxAcceptedGapMs = Math.max(maxAcceptedGapMs, acceptedArrivals[index] - acceptedArrivals[index - 1]);
  }

  return { residuals, maxAcceptedGapMs };
}

/** The median of a series, for the per-seed ratios below. Not `summarise`: this is not a report. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

/* -------------------------------------------------------------------------- */
/* (a) A jittered stream yields a monotone, smooth timeAt                     */
/* -------------------------------------------------------------------------- */

describe('a jittered stream: monotone, smooth, and no step larger than the jitter', () => {
  /** One frame at 60 fps — the cadence a worklet would query `timeAt` at. */
  const FRAME_MS = 1000 / 60;
  /** Peak-to-peak audio-position jitter. The stream's own noise, and the assertion's scale. */
  const AUDIO_JITTER_MS = 10;
  /** Phase 1's measured status cadence, rounded: §8 of `device-testing.md`. */
  const STATUS_INTERVAL_MS = 32;

  /**
   * Sample `timeAt` at frame cadence across a 5 s jittered stream, with every query
   * landing between (and occasionally on) status updates.
   */
  function frameSeries(clock: AudioAnchorClock, samples: readonly AudioAnchorSample[]): number[] {
    const start = samples[0].receivedAtMs;
    const end = samples[samples.length - 1].receivedAtMs;
    const values: number[] = [];
    let next = 0;

    for (let now = start; now <= end; now += FRAME_MS) {
      // Deliver every status update whose arrival has passed, then query — the order the
      // bridge uses, and the order that makes an anchor switch visible in the output.
      while (next < samples.length && samples[next].receivedAtMs <= now) {
        clock.ingest(samples[next]);
        next += 1;
      }
      values.push(clock.timeAt(now));
    }
    return values;
  }

  test('every query is at least the previous one', () => {
    const clock = new AudioAnchorClock();
    const samples = jitteredStream({
      durationMs: 5000,
      intervalMs: STATUS_INTERVAL_MS,
      audioJitterMs: AUDIO_JITTER_MS,
      arrivalJitterMs: 4,
      seed: 7,
    });

    const values = frameSeries(clock, samples);
    assert.ok(values.length > 250, 'a 5 s run at 60 fps should produce ~300 queries');

    for (let index = 1; index < values.length; index += 1) {
      assert.ok(
        values[index] >= values[index - 1],
        `timeAt went backwards at query ${index}: ${values[index - 1]} → ${values[index]}`,
      );
    }
  });

  test('no step exceeds one frame plus the stream’s own jitter', () => {
    /**
     * Peak-to-peak *arrival* jitter. It has to enter the bound: the anchor is
     * `(audioMs, receivedAtMs)`, so an error in the arrival time is an error in the
     * clock's own reference, and it appears in the output multiplied by the rate.
     */
    const ARRIVAL_JITTER_MS = 4;

    const clock = new AudioAnchorClock();
    const samples = jitteredStream({
      durationMs: 5000,
      intervalMs: STATUS_INTERVAL_MS,
      audioJitterMs: AUDIO_JITTER_MS,
      arrivalJitterMs: ARRIVAL_JITTER_MS,
      seed: 7,
    });

    const values = frameSeries(clock, samples);

    /*
     * The bound, derived rather than guessed.
     *
     * Between two consecutive queries the output moves by `frame × rate` plus, when a
     * new anchor arrived in between, the difference between the two anchors' *errors*.
     * An anchor's error is `audioNoise + rate × arrivalNoise`, so the difference is
     * bounded by `AUDIO_JITTER_MS + rate × ARRIVAL_JITTER_MS`; `RATE_MAX` bounds the
     * rate. (Measured over 80 seeds at this jitter: the worst excess over one frame was
     * 12.9 ms against this 14.1 ms bound. An earlier version of this test used the audio
     * jitter alone and was simply wrong — the arrival jitter leaks through the anchor.)
     *
     * So "no step larger than the jitter" is asserted as `step ≤ frame + jitter`, and
     * the point of it is that the clock does not step by a *status interval* the way
     * anchoring on raw `currentTime` would: the next test asserts that comparison
     * directly.
     */
    const bound = FRAME_MS * RATE_MAX + AUDIO_JITTER_MS + RATE_MAX * ARRIVAL_JITTER_MS + 1e-6;
    for (let index = 1; index < values.length; index += 1) {
      const step = values[index] - values[index - 1];
      assert.ok(step <= bound, `step of ${step.toFixed(3)} ms at query ${index} exceeds ${bound.toFixed(3)}`);
    }
  });

  test('the output is smoother than the raw currentTime staircase it is fed', () => {
    const clock = new AudioAnchorClock();
    const samples = jitteredStream({
      durationMs: 5000,
      intervalMs: STATUS_INTERVAL_MS,
      audioJitterMs: AUDIO_JITTER_MS,
      arrivalJitterMs: 4,
      seed: 7,
    });

    const values = frameSeries(clock, samples);

    const worstOutputStep = maxStep(values);
    const worstRawStep = maxStep(samples.map(sample => sample.audioMs));

    // This is the whole reason the clock exists: a note drawn from `currentTime` would
    // jump by a status interval, and a note drawn from `timeAt` does not.
    assert.ok(
      worstOutputStep < worstRawStep,
      `the clock must beat the raw staircase: ${worstOutputStep.toFixed(2)} ms vs ${worstRawStep.toFixed(2)} ms`,
    );
  });

  test('the output tracks the stream: within a jitter of the true position', () => {
    const clock = new AudioAnchorClock();
    const samples = jitteredStream({
      firstAudioMs: 0,
      durationMs: 5000,
      intervalMs: STATUS_INTERVAL_MS,
      audioJitterMs: AUDIO_JITTER_MS,
      arrivalJitterMs: 4,
      seed: 7,
    });

    const values = frameSeries(clock, samples);

    // Monotone output cannot lag: it is a running maximum, so the error is one-sided.
    const worstLag = values.reduce((worst, value, index) => {
      const expected = samples[0].audioMs + index * FRAME_MS;
      return Math.min(worst, value - expected);
    }, 0);

    assert.ok(
      worstLag >= -(AUDIO_JITTER_MS + 1),
      `the output lagged the true position by ${(-worstLag).toFixed(2)} ms, more than the stream's jitter`,
    );
  });
});

/* -------------------------------------------------------------------------- */
/* (b) A 0.1 % rate offset is estimated within 0.02 % over 5 s                */
/* -------------------------------------------------------------------------- */

describe('rate estimation', () => {
  /*
   * Three separate claims, because they have three different truths, and collapsing them
   * would be the flattering version rather than the measured one:
   *
   * 1. The estimator is *correct*: on a stream whose arrival times are exact, a 0.1 %
   *    offset comes back to 0.02 % (it is in fact exact to floating point).
   * 2. Jitter on the *audio position* alone leaves it inside 0.02 % — the position noise
   *    is the only noise, and 63 samples over 2 s average it down far enough.
   * 3. Jitter on the *arrival* time makes a single 2 s window noisier than 0.02 % (the
   *    arrival time is the fit's x-axis, so its noise turns into slope noise), but does
   *    not *bias* it: the mean signed error over many seeds stays inside 0.02 %. That is
   *    the property the clamp and the window are for — an unbiased estimate that is
   *    averaged by the very next window, not a deterministic 0.02 % per window.
   *
   * The numbers in (2) and (3) were measured over 200 and 60 seeds respectively before
   * being written down; see the comments beside each assertion.
   */

  /** A 5 s stream at 32 ms cadence, with `rate` as the audio clock's real speed. */
  function fiveSeconds(seed: number, rate: number, audioJitterMs: number, arrivalJitterMs: number) {
    return jitteredStream({
      durationMs: 5000,
      intervalMs: 32,
      rate,
      audioJitterMs,
      arrivalJitterMs,
      seed,
    });
  }

  test('a clean 5 s stream recovers a 0.1 % offset to far inside 0.02 %', () => {
    const samples = fiveSeconds(11, 1.001, 0, 0);
    const clock = ingestAll(new AudioAnchorClock(), samples);

    const state = clock.state(samples[samples.length - 1].receivedAtMs);
    assert.ok(state.fittedRate !== null, 'a 5 s stream must produce a fit');

    const error = Math.abs(state.fittedRate - 1.001);
    assert.ok(error <= 2e-4, `rate error ${error.toExponential(3)} exceeds 0.02 % (2e-4)`);
    assert.ok(state.rate !== 1, 'the extrapolation must use the fitted rate, not the default');
  });

  test('audio-position jitter alone stays inside 0.02 % over 5 s', () => {
    // Measured: worst absolute error over 200 seeds was 9.2e-5 against the 2e-4 limit.
    for (const seed of [3, 11, 29, 77, 151, 200]) {
      const samples = fiveSeconds(seed, 1.001, 2, 0);
      const fitted = ingestAll(new AudioAnchorClock(), samples).state(samples[samples.length - 1].receivedAtMs)
        .fittedRate;
      assert.ok(fitted !== null, `seed ${seed}: no fit`);
      assert.ok(
        Math.abs(fitted - 1.001) <= 2e-4,
        `seed ${seed}: rate ${fitted} is not within 0.02 % of 1.001`,
      );
    }
  });

  test('a 0.1 % slow clock is recovered too, not just a fast one', () => {
    const samples = fiveSeconds(12, 0.999, 0, 0);
    const fitted = ingestAll(new AudioAnchorClock(), samples).state(samples[samples.length - 1].receivedAtMs)
      .fittedRate;
    assert.ok(fitted !== null);
    assert.ok(Math.abs(fitted - 0.999) <= 2e-4, `rate ${fitted} is not within 0.02 % of 0.999`);
  });

  test('arrival jitter does not bias the estimate', () => {
    /*
     * The honest form of the milestone's claim under a stream with *both* kinds of
     * jitter. One 2 s window is noisier than 0.02 % here — measured worst was 6.4e-4 at
     * 2 ms of audio jitter and 2 ms of arrival jitter — but the signed error averages
     * out, which is what makes the next window's estimate a correction rather than a
     * drift. Measured mean signed error over 60 seeds: −1.9e-5.
     */
    let signedTotal = 0;
    const seeds = 60;
    for (let seed = 1; seed <= seeds; seed += 1) {
      const samples = fiveSeconds(seed, 1.001, 2, 2);
      const fitted = ingestAll(new AudioAnchorClock(), samples).state(samples[samples.length - 1].receivedAtMs)
        .fittedRate;
      assert.ok(fitted !== null, `seed ${seed}: no fit`);
      signedTotal += fitted - 1.001;
    }

    const meanSigned = signedTotal / seeds;
    assert.ok(
      Math.abs(meanSigned) <= 2e-4,
      `the estimator is biased by ${meanSigned.toExponential(3)} — 0.02 % is the limit`,
    );
  });

  test('the rate is exactly 1.0 until RATE_MIN_SAMPLES have been accepted', () => {
    const clock = new AudioAnchorClock();

    // One fewer than the floor: still no fit, still exactly 1.0.
    for (let index = 0; index < RATE_MIN_SAMPLES - 1; index += 1) {
      // A deliberately wrong rate, so a premature fit would be visible rather than covert.
      clock.ingest({ audioMs: index * 32 * 1.01, receivedAtMs: 1000 + index * 32 });
      const state = clock.state();
      assert.equal(state.acceptedCount, index + 1);
      assert.equal(state.rate, DEFAULT_RATE, `${index + 1} samples: the rate must still be 1.0`);
      assert.equal(state.fittedRate, null, `${index + 1} samples: there must be no fit yet`);
    }

    // The eighth sample flips it, and the fit's own value is then used.
    clock.ingest({
      audioMs: (RATE_MIN_SAMPLES - 1) * 32 * 1.01,
      receivedAtMs: 1000 + (RATE_MIN_SAMPLES - 1) * 32,
    });
    const state = clock.state();
    assert.equal(state.sampleCount, RATE_MIN_SAMPLES);
    assert.ok(state.fittedRate !== null);
    assert.notEqual(state.rate, DEFAULT_RATE);
  });

  test('the fit is clamped at both bounds', () => {
    const fast = ingestAll(
      new AudioAnchorClock(),
      jitteredStream({ durationMs: 1000, intervalMs: 32, rate: 1.5, seed: 3 }),
    );
    assert.equal(fast.state().fittedRate, RATE_MAX);

    const slow = ingestAll(
      new AudioAnchorClock(),
      jitteredStream({ durationMs: 1000, intervalMs: 32, rate: 0.5, seed: 3 }),
    );
    assert.equal(slow.state().fittedRate, RATE_MIN);
  });

  test('the window forgets samples older than RATE_WINDOW_MS', () => {
    const clock = new AudioAnchorClock();
    const samples = jitteredStream({ durationMs: 6000, intervalMs: 32, seed: 5 });
    ingestAll(clock, samples);

    const state = clock.state(samples[samples.length - 1].receivedAtMs);
    assert.ok(
      state.sampleCount < state.acceptedCount,
      'a 6 s stream must have dropped samples out of a 2 s window',
    );

    // The window's own arithmetic: every retained sample is inside it, and one more
    // would not have been.
    const windowSamples = samples.filter(
      sample => sample.receivedAtMs >= samples[samples.length - 1].receivedAtMs - RATE_WINDOW_MS,
    );
    assert.equal(state.sampleCount, windowSamples.length);
  });

  test('a degenerate fit — every sample at one instant — is null, not NaN', () => {
    // Unreachable through `ingest` (duplicates are rejected first), which is exactly why
    // the guard is tested through the function that owns it.
    assert.equal(
      fitRate([
        { audioMs: 100, receivedAtMs: 50 },
        { audioMs: 200, receivedAtMs: 50 },
      ]),
      null,
    );
    assert.equal(fitRate([]), null);
    assert.equal(fitRate([{ audioMs: 100, receivedAtMs: 50 }]), null);
  });
});

/* -------------------------------------------------------------------------- */
/* (c) A backwards jump is rejected without disturbing the anchor             */
/* -------------------------------------------------------------------------- */

describe('a backwards jump', () => {
  function settledClock(): { clock: AudioAnchorClock; anchor: AudioAnchorSample } {
    const clock = new AudioAnchorClock();
    const samples = jitteredStream({ durationMs: 2000, intervalMs: 32, seed: 21 });
    ingestAll(clock, samples);
    const anchor = clock.state().anchor;
    assert.ok(anchor !== null);
    return { clock, anchor };
  }

  test('a jump beyond the tolerance is rejected and the anchor is untouched', () => {
    const { clock, anchor } = settledClock();
    const before = clock.state();
    const timeBefore = clock.timeAt(anchor.receivedAtMs + 10);

    const result = clock.ingest({
      audioMs: anchor.audioMs - 500,
      receivedAtMs: anchor.receivedAtMs + 32,
    });

    assert.deepEqual(result, { accepted: false, rejection: 'backwards' });

    const after = clock.state();
    assert.deepEqual(after.anchor, anchor, 'the anchor must not move');
    assert.equal(after.acceptedCount, before.acceptedCount);
    assert.equal(after.rejectedCounts.backwards, 1);
    assert.equal(clock.timeAt(anchor.receivedAtMs + 10), timeBefore, 'timeAt must not move');
  });

  test('a jump inside the tolerance is accepted — it is quantisation, not a seek', () => {
    const { clock, anchor } = settledClock();
    const result = clock.ingest({
      audioMs: anchor.audioMs - (BACKWARDS_TOLERANCE_MS - 1),
      receivedAtMs: anchor.receivedAtMs + 32,
    });
    assert.equal(result.accepted, true);
  });

  test('the boundary is exclusive: exactly the tolerance is accepted', () => {
    const { clock, anchor } = settledClock();
    assert.equal(
      clock.ingest({
        audioMs: anchor.audioMs - BACKWARDS_TOLERANCE_MS,
        receivedAtMs: anchor.receivedAtMs + 32,
      }).accepted,
      true,
    );
  });

  test('a rejected jump does not wedge the clock: the next forward sample re-anchors', () => {
    /*
     * Phase 3 wrote this as `deepEqual(state.anchor, forward)` plus
     * `timeAt(arrival) === forward.audioMs`. Under the fitted default the *intent* still
     * holds — the clock is not wedged — but those two identities are a property of
     * `'freshest'` mode, not of the clock: the fitted anchor is the line at that arrival
     * time, which is deliberately not the sample. So the intent is asserted on the
     * default clock and the identity on an explicitly constructed control, and neither
     * claim is dropped.
     */
    const { clock, anchor } = settledClock();
    // Before the jump, so the monotone high-water mark has not yet been raised past it.
    const beforeJump = clock.timeAt(anchor.receivedAtMs);

    clock.ingest({ audioMs: anchor.audioMs - 500, receivedAtMs: anchor.receivedAtMs + 32 });

    const forward = { audioMs: anchor.audioMs + 200, receivedAtMs: anchor.receivedAtMs + 64 };
    const result = clock.ingest(forward);
    assert.equal(result.accepted, true);

    const state = clock.state(forward.receivedAtMs);
    assert.equal(state.degraded, false, 'an accepted sample must clear degraded in either mode');
    assert.equal(state.anchor?.receivedAtMs, forward.receivedAtMs, 'the anchor must follow the freshest arrival');
    assert.ok(
      clock.timeAt(forward.receivedAtMs) > beforeJump,
      'time must advance past the rejected jump',
    );

    // The identity itself, kept where it belongs: the control clock.
    const control = new AudioAnchorClock('freshest');
    ingestAll(control, jitteredStream({ durationMs: 2000, intervalMs: 32, seed: 21 }));
    const controlAnchor = control.state().anchor;
    assert.ok(controlAnchor !== null);
    control.ingest({ audioMs: controlAnchor.audioMs - 500, receivedAtMs: controlAnchor.receivedAtMs + 32 });
    const forwardForControl = {
      audioMs: controlAnchor.audioMs + 200,
      receivedAtMs: controlAnchor.receivedAtMs + 64,
    };
    assert.equal(control.ingest(forwardForControl).accepted, true);
    assert.deepEqual(control.state(forwardForControl.receivedAtMs).anchor, forwardForControl);
    assert.equal(control.timeAt(forwardForControl.receivedAtMs), forwardForControl.audioMs);
  });

  test('in fitted mode the re-anchored sample is the line at its arrival, not the sample', () => {
    /*
     * The fitted counterpart of the identity above: `receivedAtMs` is exactly the freshest
     * arrival, `audioMs` is finite, and it sits within the sample's own noise of the
     * position the platform reported. "Within the noise" is measured as the fit's leave-
     * one-out scale: the line at a sample's arrival cannot be further from the data than
     * the data's own spread about the line, which on this noise-free stream is a few
     * hundredths of a millisecond — asserted generously at the backwards tolerance so the
     * test states a claim rather than a coincidence.
     */
    const clock = new AudioAnchorClock('fitted');
    const samples = jitteredStream({ durationMs: 2000, intervalMs: 32, audioJitterMs: 6, arrivalJitterMs: 4, seed: 21 });
    ingestAll(clock, samples);

    const freshest = samples[samples.length - 1];
    const anchor = clock.state(freshest.receivedAtMs).anchor;
    assert.ok(anchor !== null);

    assert.equal(anchor.receivedAtMs, freshest.receivedAtMs, 'the fitted anchor keeps the freshest arrival time');
    assert.ok(Number.isFinite(anchor.audioMs), 'the fitted anchor must be a number');
    assert.ok(
      Math.abs(anchor.audioMs - freshest.audioMs) <= BACKWARDS_TOLERANCE_MS,
      `the line at the last arrival (${anchor.audioMs.toFixed(2)}) is ${Math.abs(anchor.audioMs - freshest.audioMs).toFixed(2)} ms from the sample (${freshest.audioMs.toFixed(2)})`,
    );
    // It is the *line*, so it agrees with the clock's own extrapolation from the anchor.
    assert.ok(
      Math.abs(clock.timeAt(freshest.receivedAtMs) - anchor.audioMs) < 1e-6,
      'timeAt at the anchor instant is the anchor, which is the line',
    );
  });
});

/* -------------------------------------------------------------------------- */
/* (d) A duplicate sample is a no-op                                          */
/* -------------------------------------------------------------------------- */

describe('a duplicate sample', () => {
  function settled(): { clock: AudioAnchorClock; samples: AudioAnchorSample[] } {
    const clock = new AudioAnchorClock();
    const samples = jitteredStream({ durationMs: 2000, intervalMs: 32, seed: 31 });
    ingestAll(clock, samples);
    return { clock, samples };
  }

  test('re-offering the last sample changes nothing', () => {
    const { clock, samples } = settled();
    const last = samples[samples.length - 1];
    const before = clock.state(last.receivedAtMs);
    const timeBefore = clock.timeAt(last.receivedAtMs + 5);

    const result = clock.ingest(last);

    assert.deepEqual(result, { accepted: false, rejection: 'duplicate' });

    const after = clock.state(last.receivedAtMs);
    assert.deepEqual(after.anchor, before.anchor);
    assert.equal(after.acceptedCount, before.acceptedCount);
    assert.equal(after.sampleCount, before.sampleCount);
    assert.equal(after.fittedRate, before.fittedRate);
    assert.equal(after.rejectedCounts.duplicate, 1);
    assert.equal(clock.timeAt(last.receivedAtMs + 5), timeBefore);
  });

  test('a same-instant sample with a different position is also a duplicate', () => {
    const { clock, samples } = settled();
    const last = samples[samples.length - 1];
    const result = clock.ingest({ audioMs: last.audioMs + 20, receivedAtMs: last.receivedAtMs });
    assert.deepEqual(result, { accepted: false, rejection: 'duplicate' });
  });

  test('ten duplicates in a row are ten no-ops, not ten samples', () => {
    const { clock, samples } = settled();
    const last = samples[samples.length - 1];
    const before = clock.state();
    for (let index = 0; index < 10; index += 1) clock.ingest(last);
    const after = clock.state();
    assert.equal(after.acceptedCount, before.acceptedCount);
    assert.equal(after.rejectedCounts.duplicate, 10);
  });
});

/* -------------------------------------------------------------------------- */
/* (e) A 500 ms gap produces degraded and a frozen-but-not-rewinding time     */
/* -------------------------------------------------------------------------- */

describe('a 500 ms gap', () => {
  const GAP_MS = 500;

  function gapClock(): { clock: AudioAnchorClock; anchor: AudioAnchorSample } {
    const clock = new AudioAnchorClock();
    const samples = jitteredStream({ durationMs: 2000, intervalMs: 32, seed: 41 });
    ingestAll(clock, samples);
    const anchor = clock.state().anchor;
    assert.ok(anchor !== null);
    return { clock, anchor };
  }

  test('the clock reports degraded once DEGRADED_AFTER_MS has passed', () => {
    const { clock, anchor } = gapClock();

    assert.equal(clock.state(anchor.receivedAtMs + DEGRADED_AFTER_MS).degraded, false, 'the boundary is not yet late');
    assert.equal(clock.state(anchor.receivedAtMs + DEGRADED_AFTER_MS + 1).degraded, true);
    assert.equal(clock.state(anchor.receivedAtMs + GAP_MS).degraded, true);
  });

  test('the rate returns to exactly 1.0 while degraded', () => {
    const { clock, anchor } = gapClock();
    const state = clock.state(anchor.receivedAtMs + GAP_MS);
    assert.equal(state.degraded, true);
    assert.equal(state.rate, DEFAULT_RATE);
  });

  test('degraded is time-based: asking again later, with no new sample, flips it', () => {
    const { clock, anchor } = gapClock();
    // The no-argument form is the milestone's signature; it evaluates at the last
    // instant any query named, which is what a poller gets for free.
    clock.timeAt(anchor.receivedAtMs + 10);
    assert.equal(clock.state().degraded, false);
    clock.timeAt(anchor.receivedAtMs + GAP_MS);
    assert.equal(clock.state().degraded, true);
  });

  test('time advances through the gap and never rewinds', () => {
    const { clock, anchor } = gapClock();

    const atGapStart = clock.timeAt(anchor.receivedAtMs);
    const midGap = clock.timeAt(anchor.receivedAtMs + 100);
    const afterGap = clock.timeAt(anchor.receivedAtMs + GAP_MS);

    /*
     * "Frozen-but-not-rewinding", read literally from decision 2: after the threshold the
     * clock *holds the rate* at 1.0 and keeps extrapolating from the last anchor. It does
     * not hold the *time*. A hard freeze would stall the playfield through a platform
     * hiccup, and pausing is the session's decision (milestone 7), not the clock's — so
     * what is asserted is that the output keeps moving forward at 1× and never goes back.
     */
    assert.ok(midGap > atGapStart);
    assert.ok(afterGap > midGap);
    assert.ok(
      Math.abs(afterGap - (atGapStart + GAP_MS)) < 1e-6,
      'through the gap the clock advances at exactly 1× from the last anchor',
    );
  });

  test('a sample arriving after the gap re-anchors and clears degraded', () => {
    /*
     * Phase 3 asserted only `deepEqual(state.anchor, resumed)`. The *intent* — the clock
     * is not wedged after a stall and is no longer degraded — is a property of both modes
     * and is asserted on the default one; the identity `anchor === the sample` is
     * `'freshest'` mode's, and holds in fitted mode only when the stream happens to be
     * noise-free. `gapClock`'s is (no jitter), so this test would pass either way — which
     * is exactly why the identity is asserted on an explicit control: a test that passes
     * for the wrong reason is not evidence.
     */
    const { clock, anchor } = gapClock();

    assert.equal(clock.state(anchor.receivedAtMs + GAP_MS).degraded, true);

    const resumed = { audioMs: anchor.audioMs + GAP_MS, receivedAtMs: anchor.receivedAtMs + GAP_MS };
    assert.equal(clock.ingest(resumed).accepted, true);

    const state = clock.state(resumed.receivedAtMs);
    assert.equal(state.degraded, false);
    assert.equal(state.anchor?.receivedAtMs, resumed.receivedAtMs, 'the anchor follows the resumed arrival');
    assert.ok(clock.timeAt(resumed.receivedAtMs) >= resumed.audioMs - 1e-6, 'time has caught up with the stream');

    // The identity, on the control.
    const control = new AudioAnchorClock('freshest');
    const controlSamples = jitteredStream({ durationMs: 2000, intervalMs: 32, seed: 41 });
    ingestAll(control, controlSamples);
    const controlAnchor = control.state().anchor;
    assert.ok(controlAnchor !== null);
    assert.equal(control.state(controlAnchor.receivedAtMs + GAP_MS).degraded, true);
    const controlResumed = {
      audioMs: controlAnchor.audioMs + GAP_MS,
      receivedAtMs: controlAnchor.receivedAtMs + GAP_MS,
    };
    assert.equal(control.ingest(controlResumed).accepted, true);
    assert.deepEqual(control.state(controlResumed.receivedAtMs).anchor, controlResumed);
  });
});

/* -------------------------------------------------------------------------- */
/* (f) timeAt never decreases — across every case above                       */
/* -------------------------------------------------------------------------- */

describe('timeAt never decreases', () => {
  test('every stream, every rejection, every query order', () => {
    for (const seed of [1, 2, 3, 7, 11, 42, 1234, 90210]) {
      const clock = new AudioAnchorClock();
      const samples = jitteredStream({
        durationMs: 4000,
        intervalMs: 32,
        rate: 1 + (seed % 5) / 1000,
        audioJitterMs: 8,
        arrivalJitterMs: 4,
        seed,
      });

      const start = samples[0].receivedAtMs;
      let previous = Number.NEGATIVE_INFINITY;
      let next = 0;

      for (let now = start; now <= samples[samples.length - 1].receivedAtMs; now += 7) {
        while (next < samples.length && samples[next].receivedAtMs <= now) {
          clock.ingest(samples[next]);
          next += 1;
        }

        // Every so often, inject the two rejections mid-stream.
        if (next > 2 && next % 17 === 0) {
          const last = samples[next - 1];
          clock.ingest(last);
          clock.ingest({ audioMs: last.audioMs - 500, receivedAtMs: last.receivedAtMs + 1 });
        }

        const value = clock.timeAt(now);
        assert.ok(
          value >= previous,
          `seed ${seed} at ${now}: timeAt went backwards, ${previous} → ${value}`,
        );
        previous = value;
      }

      // An out-of-order query must not rewind it either — the property has to hold for
      // the caller's clock, not only for the audio stream's.
      assert.ok(clock.timeAt(start) >= previous, `seed ${seed}: an old query rewound timeAt`);
      assert.ok(clock.timeAt(start - 10_000) >= previous, `seed ${seed}: a query before the song rewound timeAt`);
    }
  });

  test('before the first sample the clock says 0 and stays there', () => {
    const clock = new AudioAnchorClock();
    assert.equal(clock.timeAt(1234), 0);
    assert.equal(clock.timeAt(9999), 0);
    assert.equal(clock.state().degraded, false, 'a clock with no anchor has nothing to be stale about');
    assert.equal(clock.state().rate, DEFAULT_RATE);
  });
});

/* -------------------------------------------------------------------------- */
/* (f2) sampleAt is honest where timeAt must clamp — the judge's read          */
/* -------------------------------------------------------------------------- */

describe('sampleAt answers for an instant in the past, where timeAt cannot', () => {
  /*
   * The bug this pins, in one sentence: the tick calls `timeAt(now)` ~60 times a second and
   * raises the monotone high-water mark, so `timeAt(touchInstant)` — where `touchInstant` is
   * by construction *earlier* than now — returned the newest frame's position instead of the
   * touch's, and every touch was judged a frame-plus-handler late. `sampleAt` is the same
   * projection without the clamp, and it is what `useSongClock.readSongTimeAt` asks.
   */
  const stream = jitteredStream({
    durationMs: 4000,
    intervalMs: 32,
    rate: 1,
    audioJitterMs: 0,
    arrivalJitterMs: 0,
    seed: 5,
  });

  function anchored(): AudioAnchorClock {
    const clock = new AudioAnchorClock();
    for (const sample of stream) clock.ingest(sample);
    return clock;
  }

  test('an older instant samples older, while timeAt still holds its high-water mark', () => {
    const clock = anchored();
    const last = stream[stream.length - 1].receivedAtMs;
    const anchor = clock.state(last).anchor;
    assert.ok(anchor !== null, 'the stream must leave an anchor');

    // The tick's read at 80 ms after the last sample: the high-water mark.
    const nowValue = clock.timeAt(anchor.receivedAtMs + 80);
    assert.ok(nowValue > 0);

    // A touch that landed 60 ms before that reading — the pathological but ordinary case
    // of a handler running after a stalled frame.
    const touchInstant = anchor.receivedAtMs + 20;
    const honest = clock.sampleAt(touchInstant);

    assert.equal(honest, anchor.audioMs + 20, 'the touch instant must project from the anchor, not from the frame');
    assert.ok(honest < nowValue, 'the touch happened before now, so it must read earlier than now');
    assert.equal(
      clock.timeAt(touchInstant),
      nowValue,
      'timeAt stays monotone on purpose — it is the renderer’s guarantee, not the judge’s',
    );
    assert.equal(
      clock.sampleAt(touchInstant),
      honest,
      'sampleAt must not be affected by the timeAt call above it: it has no high-water mark',
    );
  });

  test('it has no side effect, so a later timeAt is unaffected by having asked it', () => {
    const clean = new AudioAnchorClock();
    const sampled = new AudioAnchorClock();
    for (const sample of stream) {
      clean.ingest(sample);
      sampled.ingest(sample);
    }
    const last = stream[stream.length - 1].receivedAtMs;

    // The sampled clock is asked about the future, then about the distant past.
    sampled.sampleAt(last + 10_000);
    sampled.sampleAt(last - 3000);

    assert.equal(
      sampled.timeAt(last + 5),
      clean.timeAt(last + 5),
      'sampleAt must not have raised, lowered or seeded the high-water mark',
    );
    assert.equal(sampled.state(last).anchorAgeMs, clean.state(last).anchorAgeMs, 'nor touched the anchor');
  });

  test('before the first sample both reads say 0', () => {
    const clock = new AudioAnchorClock();
    assert.equal(clock.sampleAt(1234), 0);
    assert.equal(clock.sampleAt(-50_000), 0);
  });

  test('on a jittered stream it is monotone in the *query*, unlike timeAt', () => {
    // The honest read is a plain affine function of `nowMs`, so unlike `timeAt` it is
    // strictly increasing in its argument; that is exactly why it must never be used for the
    // renderer, where a backwards jump would move a note backwards on screen.
    const clock = anchored();
    const last = stream[stream.length - 1].receivedAtMs;
    let previous = Number.NEGATIVE_INFINITY;
    for (let now = last - 1000; now <= last; now += 10) {
      const value = clock.sampleAt(now);
      assert.ok(value > previous, `sampleAt must be strictly increasing in its argument (at ${now})`);
      previous = value;
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Rejection that is not backwards: arrival order and invalid numbers          */
/* -------------------------------------------------------------------------- */

describe('the remaining rejections', () => {
  test('an older arrival time is rejected as non-monotone', () => {
    const clock = new AudioAnchorClock();
    const samples = jitteredStream({ durationMs: 1000, intervalMs: 32, seed: 51 });
    ingestAll(clock, samples);

    const anchor = clock.state().anchor;
    assert.ok(anchor !== null);
    const before = clock.state();

    const result = clock.ingest({
      audioMs: anchor.audioMs + 100,
      receivedAtMs: anchor.receivedAtMs - 16,
    });

    assert.deepEqual(result, { accepted: false, rejection: 'non-monotone' });
    assert.deepEqual(clock.state().anchor, anchor);
    assert.equal(clock.state().acceptedCount, before.acceptedCount);
  });

  test('a non-finite number is rejected as invalid, never fitted', () => {
    const clock = new AudioAnchorClock();
    ingestAll(clock, jitteredStream({ durationMs: 500, intervalMs: 32, seed: 52 }));
    const before = clock.state();

    assert.deepEqual(clock.ingest({ audioMs: Number.NaN, receivedAtMs: 9999 }), {
      accepted: false,
      rejection: 'invalid',
    });
    assert.deepEqual(clock.ingest({ audioMs: 100, receivedAtMs: Number.POSITIVE_INFINITY }), {
      accepted: false,
      rejection: 'invalid',
    });

    const after = clock.state();
    assert.equal(after.acceptedCount, before.acceptedCount);
    assert.equal(after.fittedRate, before.fittedRate);
  });

  test('rejection counts are per kind and survive a mix', () => {
    const clock = new AudioAnchorClock();
    const samples = jitteredStream({ durationMs: 500, intervalMs: 32, seed: 53 });
    ingestAll(clock, samples);
    const anchor = clock.state().anchor;
    assert.ok(anchor !== null);

    clock.ingest(anchor); // duplicate
    clock.ingest(anchor); // duplicate
    clock.ingest({ audioMs: anchor.audioMs - 500, receivedAtMs: anchor.receivedAtMs + 1 }); // backwards
    clock.ingest({ audioMs: anchor.audioMs, receivedAtMs: anchor.receivedAtMs - 1 }); // non-monotone

    assert.deepEqual(clock.state().rejectedCounts, {
      invalid: 0,
      duplicate: 2,
      'non-monotone': 1,
      backwards: 1,
    });
  });
});

/* -------------------------------------------------------------------------- */
/* reset                                                                      */
/* -------------------------------------------------------------------------- */

describe('reset', () => {
  test('restores the initial state exactly', () => {
    const clock = new AudioAnchorClock();
    ingestAll(clock, jitteredStream({ durationMs: 2000, intervalMs: 32, seed: 61 }));
    const anchor = clock.state().anchor;
    assert.ok(anchor !== null);
    clock.ingest({ audioMs: anchor.audioMs - 500, receivedAtMs: anchor.receivedAtMs + 1 });
    clock.timeAt(anchor.receivedAtMs + 1000);

    clock.reset();

    const state = clock.state();
    assert.equal(state.anchor, null);
    assert.equal(state.fittedRate, null);
    assert.equal(state.sampleCount, 0);
    assert.equal(state.acceptedCount, 0);
    assert.equal(state.rate, DEFAULT_RATE);
    assert.equal(state.degraded, false);
    assert.ok(Number.isNaN(state.anchorAgeMs));
    assert.deepEqual(state.rejectedCounts, { invalid: 0, duplicate: 0, 'non-monotone': 0, backwards: 0 });
  });

  test('clears the monotone high-water mark, so a restart may start below it', () => {
    const clock = new AudioAnchorClock();
    ingestAll(clock, jitteredStream({ durationMs: 3000, intervalMs: 32, seed: 62 }));
    const last = clock.state().anchor;
    assert.ok(last !== null);
    assert.ok(clock.timeAt(last.receivedAtMs) > 2000);

    clock.reset();

    // A second song legitimately starts at 0, and it must be allowed to say so.
    assert.equal(clock.timeAt(last.receivedAtMs + 100), 0);

    clock.ingest({ audioMs: 5, receivedAtMs: last.receivedAtMs + 200 });
    assert.equal(clock.timeAt(last.receivedAtMs + 200), 5);
  });
});

/* -------------------------------------------------------------------------- */
/* summarise — the diagnostic route's distribution                            */
/* -------------------------------------------------------------------------- */

describe('summarise', () => {
  test('an empty or unusable series is the empty distribution', () => {
    assert.deepEqual(summarise([]), EMPTY_DISTRIBUTION);
    assert.deepEqual(summarise([Number.NaN, Number.POSITIVE_INFINITY]), EMPTY_DISTRIBUTION);
  });

  test('count, mean, min and max of a known series', () => {
    const summary = summarise([10, 20, 30, 40]);
    assert.equal(summary.count, 4);
    assert.equal(summary.mean, 25);
    assert.equal(summary.min, 10);
    assert.equal(summary.max, 40);
  });

  test('p50 and p95 are nearest-rank, and are always measured values', () => {
    // 1..100: the 50th ranked value is 50, the 95th is 95.
    const hundred = Array.from({ length: 100 }, (_, index) => index + 1);
    assert.equal(summarise(hundred).p50, 50);
    assert.equal(summarise(hundred).p95, 95);

    // 1..20: ceil(0.5·20) = 10 → 10; ceil(0.95·20) = 19 → 19.
    const twenty = Array.from({ length: 20 }, (_, index) => index + 1);
    assert.equal(summarise(twenty).p50, 10);
    assert.equal(summarise(twenty).p95, 19);

    // A single sample is its own every quantile.
    assert.deepEqual(summarise([7]), {
      count: 1,
      mean: 7,
      p50: 7,
      p95: 7,
      min: 7,
      max: 7,
    });
  });

  test('it does not interpolate: every reported quantile is in the input', () => {
    const samples = [1, 2, 100];
    const summary = summarise(samples);
    for (const value of [summary.p50, summary.p95, summary.min, summary.max]) {
      assert.ok(samples.includes(value), `${value} is not a measured sample`);
    }
    // The mean is the one value that may sit between samples, and here it does.
    assert.equal(summary.mean, 103 / 3);
  });

  test('it sorts a copy and does not reorder its argument', () => {
    const samples = [30, 10, 20];
    summarise(samples);
    assert.deepEqual(samples, [30, 10, 20]);
  });

  test('non-finite samples are dropped, and the count is the usable count', () => {
    const summary: DistributionSummary = summarise([10, Number.NaN, 30, Number.POSITIVE_INFINITY, 20]);
    assert.equal(summary.count, 3);
    assert.equal(summary.mean, 20);
    assert.equal(summary.max, 30);
  });
});

/* -------------------------------------------------------------------------- */
/* The property that keeps the model Node-testable                            */
/* -------------------------------------------------------------------------- */

describe('clock.ts is pure', () => {
  test('it imports nothing from React, React Native, Reanimated or expo-audio', () => {
    /*
     * The mirror of milestone 1's "geometry has no React Native import" check, and the
     * reason every test in this file can run at all. A single `import … from 'react'`
     * here would make the clock unimportable from `tsx --test` and turn the phase's
     * riskiest arithmetic into something only a phone could exercise.
     *
     * Scanned as text rather than asserted by inspection, so it cannot rot: the moment
     * someone adds the import, this fails.
     */
    const source = readFileSync(new URL('./clock.ts', import.meta.url), 'utf8');
    const forbidden = ['react', 'react-native', 'react-native-reanimated', 'react-native-worklets', 'expo-audio'];

    for (const module of forbidden) {
      const pattern = new RegExp(`from\\s+['"]${module}['"]`);
      assert.equal(pattern.test(source), false, `clock.ts must not import '${module}'`);
    }

    // And it has no imports at all: the model's only dependency is arithmetic.
    assert.equal(/^\s*import\s/m.test(source), false, 'clock.ts must import nothing');
  });
});

/* -------------------------------------------------------------------------- */
/* (g) The fitted anchor against the freshest one — the differential suite     */
/* -------------------------------------------------------------------------- */

/**
 * Phase 4, milestone 6's gate: one synthetic stream, two clocks, one measured difference.
 *
 * Every claim below is a comparison against a control, which is the only honest way to
 * state "smoother": an absolute residual p95 on a made-up stream says nothing, while the
 * *ratio* of the two modes' p95 on the same stream says how much of the residual the line
 * removes. Where the planning turn's forecast and the arithmetic disagreed — decision 5
 * predicted ≈4.5× from "averaging ~20 samples cuts noise by √20" — the arithmetic wins
 * and this file records what it actually is.
 *
 * **The residual is measured at a fresh arrival, so it always contains one un-averaged
 * sample's quantisation noise.** That is why the factor is ~1.3 and not ~4.5: averaging
 * the line cannot remove the term contributed by the sample just received. The line's
 * benefit is the *rest* of the window's noise, which is about the same size — hence
 * roughly √2 in the limit, and 1.2–1.6 measured.
 */
describe('fitted anchoring against the freshest control', () => {
  /** §3.3's stream shape: 100 ms cadence, 8 ms of arrival jitter, a 10 ms position grid. */
  const CADENCE_MS = 100;
  const ARRIVAL_JITTER_MS = 8;
  const QUANT_MS = 10;

  /**
   * The bar the measured factor has to clear.
   *
   * 1.15 is deliberately below every measured median (1.32 at 100 ms, 1.45 at 33 ms, min
   * per-seed ratio 1.18 over 40 seeds at each cadence) and below decision 5's forecast on
   * purpose: asserting 4.5× would fail, and asserting the median's own value would turn
   * a measurement into a tautology. 1.15 is the claim that the fitted line is *materially*
   * better — a factor, not a vibe — with room for a platform whose noise is shaped
   * differently from this fixture's.
   */
  const P95_FACTOR_MIN = 1.15;

  test('on §3.3’s stream the fitted residual p95 is materially lower, per seed', () => {
    const ratios: number[] = [];

    for (let seed = 1; seed <= 20; seed += 1) {
      const samples = quantisedStream({
        durationMs: 20_000,
        intervalMs: CADENCE_MS,
        arrivalJitterMs: ARRIVAL_JITTER_MS,
        quantMs: QUANT_MS,
        seed,
      });

      const fitted = summarise(residualSeries('fitted', samples).residuals);
      const freshest = summarise(residualSeries('freshest', samples).residuals);

      assert.ok(fitted.count > 100, `seed ${seed}: a 20 s stream at 100 ms must produce ~200 residuals`);
      assert.equal(fitted.count, freshest.count, `seed ${seed}: the two modes must see the same samples`);
      assert.ok(fitted.p95 > 0, `seed ${seed}: a quantised stream cannot have a zero p95`);

      ratios.push(freshest.p95 / fitted.p95);
    }

    // Measured over 40 seeds at this cadence: median 1.32, range 1.20–1.53. The bar is on
    // the median so one unlucky seed cannot fail the suite; the per-seed minimum is
    // asserted separately as a floor, so a collapse of the effect cannot hide in the tail.
    const medianFactor = median(ratios);
    assert.ok(
      medianFactor >= P95_FACTOR_MIN,
      `median p95 factor ${medianFactor.toFixed(3)} is below ${P95_FACTOR_MIN} — the fitted line must be materially smoother`,
    );
    assert.ok(
      Math.min(...ratios) > 1,
      `the worst seed's factor was ${Math.min(...ratios).toFixed(3)}: fitted must be better on every seed, not on average`,
    );
  });

  test('both modes are monotone on an interleaved frame-cadence series', () => {
    /*
     * The clamp is untouched by the mode change, and this is the assertion that says so:
     * the same 60 fps query series, delivered in the bridge's order (ingest what has
     * arrived, then ask), is non-decreasing in *both* modes.
     */
    const frameMs = 1000 / 60;
    const samples = quantisedStream({
      durationMs: 10_000,
      intervalMs: 33,
      arrivalJitterMs: 6,
      quantMs: QUANT_MS,
      seed: 3,
    });

    for (const mode of ['fitted', 'freshest'] as const) {
      const clock = new AudioAnchorClock(mode);
      let previous = Number.NEGATIVE_INFINITY;
      let next = 0;

      for (let now = samples[0].receivedAtMs; now <= samples[samples.length - 1].receivedAtMs; now += frameMs) {
        while (next < samples.length && samples[next].receivedAtMs <= now) {
          clock.ingest(samples[next]);
          next += 1;
        }
        const value = clock.timeAt(now);
        assert.ok(value >= previous, `${mode} at ${now.toFixed(1)}: timeAt went backwards, ${previous} → ${value}`);
        previous = value;
      }

      assert.ok(next > samples.length / 2, `${mode}: the series must actually have ingested the stream`);
    }
  });

  test('both modes reject the same backwards jump and neither anchor moves', () => {
    const samples = quantisedStream({
      durationMs: 3000,
      intervalMs: CADENCE_MS,
      arrivalJitterMs: ARRIVAL_JITTER_MS,
      quantMs: QUANT_MS,
      seed: 4,
    });

    for (const mode of ['fitted', 'freshest'] as const) {
      const clock = ingestAll(new AudioAnchorClock(mode), samples);
      const anchor = clock.state().anchor;
      assert.ok(anchor !== null, `${mode}: no anchor to defend`);

      // Asked at the anchor's own instant, before the later queries raise the high-water
      // mark, so the "timeAt must not move" comparison is meaningful.
      const timeBefore = clock.timeAt(anchor.receivedAtMs);
      const stateBefore = clock.state();

      const result = clock.ingest({ audioMs: anchor.audioMs - 500, receivedAtMs: anchor.receivedAtMs + 32 });

      assert.deepEqual(result, { accepted: false, rejection: 'backwards' }, `${mode}: the jump must be rejected`);
      assert.deepEqual(clock.state().anchor, anchor, `${mode}: the anchor must not move`);
      assert.equal(clock.state().acceptedCount, stateBefore.acceptedCount, `${mode}: nothing accepted`);
      assert.equal(clock.timeAt(anchor.receivedAtMs), timeBefore, `${mode}: timeAt must not move`);
    }
  });

  test('both modes degrade at exactly DEGRADED_AFTER_MS and hold rate 1 through a 500 ms gap', () => {
    const samples = quantisedStream({
      durationMs: 3000,
      intervalMs: CADENCE_MS,
      arrivalJitterMs: ARRIVAL_JITTER_MS,
      quantMs: QUANT_MS,
      seed: 5,
    });

    for (const mode of ['fitted', 'freshest'] as const) {
      const clock = ingestAll(new AudioAnchorClock(mode), samples);
      const anchor = clock.state().anchor;
      assert.ok(anchor !== null);

      assert.equal(
        clock.state(anchor.receivedAtMs + DEGRADED_AFTER_MS).degraded,
        false,
        `${mode}: the boundary itself is not yet late`,
      );
      assert.equal(
        clock.state(anchor.receivedAtMs + DEGRADED_AFTER_MS + 1).degraded,
        true,
        `${mode}: one millisecond past the boundary is late`,
      );

      const midGap = clock.state(anchor.receivedAtMs + 500);
      assert.equal(midGap.degraded, true, `${mode}: 500 ms of silence is degraded`);
      assert.equal(midGap.rate, DEFAULT_RATE, `${mode}: degraded holds rate at exactly 1.0`);
    }
  });

  test('a residual is bounded by the longest gap times RATE_MAX plus one quantisation step', () => {
    /*
     * The bound, and why it is the honest form of the cadence argument.
     *
     * The clock extrapolates from the last anchor, so between two arrivals the output can
     * only drift by `gap × rate` — bounded by `gap × RATE_MAX` — and the sample that ends
     * the gap can only be `QUANT_MS` away from where the platform's grid put it. Hence
     * `residual ≤ maxAcceptedGapMs × RATE_MAX + QUANT_MS`, in either mode.
     *
     * It is deliberately loose: measured worst residual/bound is 0.07 at 100 ms and 0.26
     * at 33 ms, because the residual is dominated by the quantisation term rather than by
     * clamp error. A tight form (`gap × (RATE_MAX − 1) + q`) would be violated on every
     * seed — which is itself the finding: the residual is sample noise, not clock drift.
     * What the bound is *for* is the comparison in the next test.
     */
    for (const intervalMs of [CADENCE_MS, 33]) {
      for (const mode of ['fitted', 'freshest'] as const) {
        for (let seed = 1; seed <= 10; seed += 1) {
          const samples = quantisedStream({
            durationMs: 20_000,
            intervalMs,
            arrivalJitterMs: ARRIVAL_JITTER_MS,
            quantMs: QUANT_MS,
            seed,
          });
          const { residuals, maxAcceptedGapMs } = residualSeries(mode, samples);
          const bound = maxAcceptedGapMs * RATE_MAX + QUANT_MS;

          assert.ok(residuals.length > 0, `${mode} at ${intervalMs} ms: no residuals`);
          const worst = Math.max(...residuals);
          assert.ok(
            worst <= bound,
            `${mode} at ${intervalMs} ms, seed ${seed}: residual ${worst.toFixed(2)} ms exceeds ${bound.toFixed(2)} ms (gap ${maxAcceptedGapMs.toFixed(2)})`,
          );
        }
      }
    }
  });

  test('the bound shrinks with the cadence while the p95 barely does — max tracks the gap, p95 does not', () => {
    /*
     * This is the milestone's max-improves/p95-does-not distinction written as arithmetic
     * rather than as a forecast, and the reason it is stated as a *ratio of ratios* is
     * that either ratio alone is unremarkable.
     *
     * Measured over 20 seeds: the bound at 33 ms is 0.43 of its value at 100 ms (the gap
     * shrinks with the cadence, so the clamp-bound term does too), while the fitted p95 at
     * 33 ms is *larger* than at 100 ms (1.4–1.6×), and the freshest p95 likewise. In other
     * words: 3× the samples buys a 2.3× smaller worst case and buys the 95th percentile
     * nothing at all. Asserting the bound ratio alone would be a claim about the fixture's
     * own arithmetic; asserting it *against* the p95 ratio is a claim about the clock.
     */
    const boundRatios: number[] = [];
    const p95Ratios: number[] = [];

    for (let seed = 1; seed <= 20; seed += 1) {
      const slow = quantisedStream({
        durationMs: 20_000,
        intervalMs: CADENCE_MS,
        arrivalJitterMs: ARRIVAL_JITTER_MS,
        quantMs: QUANT_MS,
        seed,
      });
      const fast = quantisedStream({
        durationMs: 20_000,
        intervalMs: 33,
        arrivalJitterMs: ARRIVAL_JITTER_MS,
        quantMs: QUANT_MS,
        seed,
      });

      const slowSeries = residualSeries('fitted', slow);
      const fastSeries = residualSeries('fitted', fast);

      const slowBound = slowSeries.maxAcceptedGapMs * RATE_MAX + QUANT_MS;
      const fastBound = fastSeries.maxAcceptedGapMs * RATE_MAX + QUANT_MS;

      boundRatios.push(fastBound / slowBound);
      p95Ratios.push(summarise(fastSeries.residuals).p95 / summarise(slowSeries.residuals).p95);
    }

    const medianBoundRatio = median(boundRatios);
    const medianP95Ratio = median(p95Ratios);

    // Measured: 0.43 (42.6–43.6 % across 40 seeds) and 1.58 (1.43–1.71).
    assert.ok(
      medianBoundRatio <= 0.6,
      `the 33 ms bound is ${medianBoundRatio.toFixed(3)} of the 100 ms one — the cadence must shrink the gap-bound term`,
    );
    assert.ok(
      medianBoundRatio < medianP95Ratio,
      `the bound must shrink faster than the p95: bound ratio ${medianBoundRatio.toFixed(3)} vs p95 ratio ${medianP95Ratio.toFixed(3)}`,
    );
  });

  test('on a noise-free stream the two modes agree to within 1e-6 — the same model, smoother', () => {
    /*
     * The other half of "smoother": with nothing to smooth, fitted mode must not *change*
     * the answer. If it did, the difference the tests above measure would be a different
     * clock rather than a better estimate from the same one.
     */
    const samples = quantisedStream({ durationMs: 5000, intervalMs: CADENCE_MS, seed: 7 });
    const fitted = ingestAll(new AudioAnchorClock('fitted'), samples);
    const freshest = ingestAll(new AudioAnchorClock('freshest'), samples);

    const last = samples[samples.length - 1];
    const fittedAnchor = fitted.state(last.receivedAtMs).anchor;
    const freshestAnchor = freshest.state(last.receivedAtMs).anchor;
    assert.ok(fittedAnchor !== null && freshestAnchor !== null);

    assert.equal(fittedAnchor.receivedAtMs, freshestAnchor.receivedAtMs);
    assert.ok(
      Math.abs(fittedAnchor.audioMs - freshestAnchor.audioMs) < 1e-6,
      `on a noise-free stream the line must pass through the samples: ${fittedAnchor.audioMs} vs ${freshestAnchor.audioMs}`,
    );

    for (const series of [residualSeries('fitted', samples), residualSeries('freshest', samples)]) {
      assert.ok(
        series.residuals.every(value => value < 1e-6),
        'a noise-free stream must produce zero residuals in both modes',
      );
    }
  });

  test('the switch from raw sample to fitted line at RATE_MIN_SAMPLES keeps timeAt monotone', () => {
    /*
     * The one discontinuity the design has: sample `RATE_MIN_SAMPLES` is the first that
     * has a fit, so the anchor jumps from the raw sample to the line in one step. The
     * monotone clamp is what makes that safe, and this test is where that is stated rather
     * than assumed.
     */
    const samples = quantisedStream({
      durationMs: 3000,
      intervalMs: CADENCE_MS,
      arrivalJitterMs: ARRIVAL_JITTER_MS,
      quantMs: QUANT_MS,
      seed: 8,
    });

    const clock = new AudioAnchorClock('fitted');
    let previous = Number.NEGATIVE_INFINITY;
    let sawFit = false;

    for (const sample of samples) {
      clock.ingest(sample);
      const state = clock.state(sample.receivedAtMs);
      if (state.fittedRate !== null) sawFit = true;
      const value = clock.timeAt(sample.receivedAtMs);
      assert.ok(value >= previous, `timeAt went backwards across the switch: ${previous} → ${value}`);
      previous = value;

      if (state.acceptedCount === RATE_MIN_SAMPLES) {
        // The switch has happened, and the anchor is the line rather than the sample.
        assert.ok(state.sampleCount === RATE_MIN_SAMPLES);
      }
    }

    assert.ok(sawFit, 'a 3 s stream must reach a fit');
  });

  test('on a clamped-slope stream fitted mode stays finite, monotone, and is the less forgiving one', () => {
    /*
     * The caveat, recorded as a test rather than smoothed over. A stream whose reported
     * positions advance at 1.5× is not oscillator drift; `fitRate` clamps it to `RATE_MAX`
     * in both modes. Fitted mode then carries the line at the clamped slope, so its error
     * grows with *half the fit window* (~480 ms measured at 2 s), whereas freshest mode
     * only ever extrapolates one gap and lands exactly on the last sample. That is the
     * documented cost of the smoothing, and it must not be a surprise on a seeked stream.
     */
    const samples = quantisedStream({ durationMs: 5000, intervalMs: CADENCE_MS, rate: 1.5, seed: 9 });
    const last = samples[samples.length - 1];

    const fitted = new AudioAnchorClock('fitted');
    let previous = Number.NEGATIVE_INFINITY;
    for (const sample of samples) {
      fitted.ingest(sample);
      const value = fitted.timeAt(sample.receivedAtMs);
      assert.ok(Number.isFinite(value), 'fitted mode must stay finite on a clamped slope');
      assert.ok(value >= previous, 'fitted mode must stay monotone on a clamped slope');
      previous = value;
    }

    const fittedState = fitted.state(last.receivedAtMs);
    assert.equal(fittedState.fittedRate, RATE_MAX, 'the slope must be clamped in fitted mode');

    const freshest = ingestAll(new AudioAnchorClock('freshest'), samples);
    const freshestState = freshest.state(last.receivedAtMs);
    assert.equal(freshestState.fittedRate, RATE_MAX, 'and clamped identically in the control');

    // The caveat itself: the control lands on the last sample, the line does not.
    assert.equal(freshest.timeAt(last.receivedAtMs), last.audioMs, 'freshest mode ends on the sample');
    const fittedError = Math.abs(fitted.timeAt(last.receivedAtMs) - last.audioMs);
    assert.ok(
      fittedError > BACKWARDS_TOLERANCE_MS,
      `the clamped line should visibly miss a 1.5× stream (off by ${fittedError.toFixed(2)} ms) — if this passes trivially the caveat has changed`,
    );
  });

  test('DEFAULT_ANCHOR_MODE is fitted, and the default constructor uses it', () => {
    /*
     * The default is the point of the milestone — `useSongClock` constructs
     * `new AudioAnchorClock()` with no argument, so if the default were `'freshest'` every
     * measurement above would be describing a clock the game does not run. Asserted by
     * behaviour against an explicit control rather than by reading a field, so a default
     * that is exported but unused cannot pass.
     */
    assert.equal(DEFAULT_ANCHOR_MODE, 'fitted');

    const samples = quantisedStream({
      durationMs: 5000,
      intervalMs: CADENCE_MS,
      arrivalJitterMs: ARRIVAL_JITTER_MS,
      quantMs: QUANT_MS,
      seed: 10,
    });
    const last = samples[samples.length - 1];

    const byDefault = ingestAll(new AudioAnchorClock(), samples).state(last.receivedAtMs).anchor;
    const explicitFitted = ingestAll(new AudioAnchorClock('fitted'), samples).state(last.receivedAtMs).anchor;
    const explicitFreshest = ingestAll(new AudioAnchorClock('freshest'), samples).state(last.receivedAtMs).anchor;

    assert.ok(byDefault !== null && explicitFitted !== null && explicitFreshest !== null);
    assert.deepEqual(byDefault, explicitFitted, 'the default constructor must be fitted mode');
    assert.notDeepEqual(byDefault, explicitFreshest, 'and must differ from the control on a noisy stream');
  });
});

/** The largest gap between consecutive values. `-Infinity` for a series shorter than 2. */
function maxStep(values: readonly number[]): number {
  let worst = Number.NEGATIVE_INFINITY;
  for (let index = 1; index < values.length; index += 1) {
    const step = values[index] - values[index - 1];
    if (step > worst) worst = step;
  }
  return worst;
}
