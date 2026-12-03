/**
 * The audio clock — phase 3, milestone 2.
 *
 * `AudioAnchorClock` answers one question, many times a second, for both the renderer
 * and the judge: **where is the song now?** It is fed `(audioMs, receivedAtMs)` pairs
 * from `expo-audio`'s status stream, and extrapolates between them with the caller's
 * own clock. That is the whole of it. The design is phase-3 plan decision 2, and this
 * file implements it literally: sample rejection, a least-squares rate estimate over a
 * ~2 s window clamped to `[0.98, 1.02]` and defaulting to `1.0` until 8 samples have
 * arrived, a monotone `timeAt`, and a `degraded` flag after 250 ms of silence.
 *
 * # Why this file is pure
 *
 * No React, no React Native, no Reanimated, no `expo-audio` — nothing that a Node test
 * cannot import. That is decision 1 of the phase plan applied to the phase's riskiest
 * arithmetic: an audio stream cannot be replayed, so the only way to prove the clock
 * handles a backwards jump or a 500 ms gap is to construct those streams here and run
 * them through the same model the phone runs. `clock.test.ts` does exactly that.
 *
 * # The constants are design constants, not tuning choices
 *
 * Every number below is fixed by decision 2. They are deliberately **not** in
 * `tuning.ts`: that file holds values the tuning pass (milestone 9) may move, and each
 * of its constants carries a `Wireframe fact:` or `Tuning choice:` tag. These carry a
 * third kind — a decision — and moving one would be changing the clock's design rather
 * than tuning it. Milestone 9 lists this file as the place to revisit if the measured
 * distributions say the clock is wrong; it is not a value to nudge.
 *
 * # `summarise` lives here, and that is deliberate
 *
 * The diagnostic route has to print a distribution, and a distribution is arithmetic
 * that must be tested rather than eyeballed. Milestone 8 owns `diagnostics.ts`, so a
 * fifth file here would pre-empt it; `summarise` is a pure function about a sample
 * series — the same kind of thing the rest of this file is — so it sits beside the
 * clock that produces one of the two series it summarises.
 */

/* -------------------------------------------------------------------------- */
/* The design's constants                                                     */
/* -------------------------------------------------------------------------- */

/**
 * How far back, in ms of *arrival* time, the least-squares fit looks.
 *
 * ~2 s at the ~32 ms cadence phase 1 measured is roughly 60 samples: enough that the
 * slope's noise is small, short enough that the fit follows a device whose oscillator
 * drifts rather than averaging the whole song into one number.
 */
export const RATE_WINDOW_MS = 2000;

/**
 * The clamp on the estimated rate. A physical audio device clock and
 * `performance.now()` differ by a few hundred ppm, not by percent; a fit outside this
 * range is telling us something other than oscillator drift (a bad stream, a seek, a
 * stalled position) and must not be extrapolated as though it were a rate.
 */
export const RATE_MIN = 0.98;
export const RATE_MAX = 1.02;

/**
 * How many accepted samples must be in the window before the fitted rate is used.
 *
 * Below this the clock runs at exactly 1.0, which is why the *first* moments of a song
 * are extrapolated from the freshest anchor rather than from a fit over two or three
 * points: a slope through three jittery points is worse than no slope at all.
 */
export const RATE_MIN_SAMPLES = 8;

/**
 * How long the clock may go without a sample before it reports `degraded`, in ms.
 *
 * Decision 2: "if no sample arrives for more than 250 ms the clock holds with
 * `rate = 1` and reports `degraded`". See `AudioAnchorClock#timeAt` for what "holds"
 * means here.
 */
export const DEGRADED_AFTER_MS = 250;

/**
 * How far the reported audio position may move *backwards* and still be accepted, in
 * ms.
 *
 * Decision 2 says "a small tolerance" and does not name it. 50 ms is about one and a
 * half of the ~32 ms status intervals phase 1 measured: a smaller backwards step is
 * indistinguishable from the platform quantising or repeating the reported position,
 * while a larger one is a seek, a restart, or a status stream from a different playback
 * session — none of which may move the anchor underneath a running song.
 */
export const BACKWARDS_TOLERANCE_MS = 50;

/** The rate used until enough samples exist, and while degraded. Decision 2's `1.0`. */
export const DEFAULT_RATE = 1;

/* -------------------------------------------------------------------------- */
/* Where the anchor comes from                                                */
/* -------------------------------------------------------------------------- */

/**
 * Which position the clock publishes as its anchor — phase 4, milestone 6.
 *
 * - `'freshest'` — the last accepted sample, exactly as phase 3 wrote it. The output
 *   carries that sample's own noise, so it steps when a noisy sample lands.
 * - `'fitted'` — the least-squares line evaluated at the freshest sample's *arrival*
 *   time. The anchor's arrival time is the same instant, so `timeAt`'s
 *   `audioMs + (now − receivedAtMs) × rate` and the worklet's restatement of it both
 *   reproduce the fitted line with no other change.
 *
 * Both modes stay constructible on purpose: the differential suite in `clock.test.ts` is
 * one synthetic stream fed to a clock of each kind, and a control that cannot be built
 * cannot measure anything.
 */
export type AnchorMode = 'freshest' | 'fitted';

/**
 * The mode the clock is constructed with when the caller does not say.
 *
 * Exported so the diagnostic route can print the mode it is measuring without the mode
 * being plumbed through the hook: one source of truth, one place to change it.
 */
export const DEFAULT_ANCHOR_MODE: AnchorMode = 'fitted';

/* -------------------------------------------------------------------------- */
/* Vocabulary                                                                 */
/* -------------------------------------------------------------------------- */

/** One status update: the platform's audio position, and when we received it. */
export type AudioAnchorSample = {
  /** `status.currentTime * 1000` — the player's reported position in the song. */
  readonly audioMs: number;
  /** `performance.now()` at the moment the status object arrived. */
  readonly receivedAtMs: number;
};

/**
 * Why a sample was not fed to the fit.
 *
 * - `invalid` — a non-finite number, which is never a fact about the song.
 * - `duplicate` — the same arrival time (or the same pair), i.e. the status object did
 *   not change. Harmless, and the commonest rejection: a re-render can re-deliver one.
 * - `non-monotone` — an arrival time *older* than the freshest one. Two samples cannot
 *   be ordered by a clock that ran backwards, so neither is trusted.
 * - `backwards` — the audio position moved back by more than
 *   `BACKWARDS_TOLERANCE_MS`. The one that matters: accepting it would make every note
 *   on screen jump.
 */
export type ClockRejectionKind = 'invalid' | 'duplicate' | 'non-monotone' | 'backwards';

/** What `ingest` did, so a caller can count rejections without re-deriving them. */
export type IngestResult = {
  readonly accepted: boolean;
  readonly rejection: ClockRejectionKind | null;
};

const REJECTION_KINDS: readonly ClockRejectionKind[] = [
  'invalid',
  'duplicate',
  'non-monotone',
  'backwards',
];

/**
 * Everything the clock knows about itself, for the diagnostic route and for a test that
 * wants to look at the machinery rather than only at `timeAt`.
 *
 * `rate` is the rate **actually used for extrapolation** — 1.0 while there are too few
 * samples and 1.0 while degraded — while `fittedRate` is what the least-squares fit
 * said, or `null` when there is not yet a fit. Keeping them apart is the difference
 * between a readout that explains the clock and one that contradicts it.
 */
export type AudioAnchorClockState = {
  readonly anchor: AudioAnchorSample | null;
  /** Arrival-time age of the anchor, in ms; `NaN` before the first sample. */
  readonly anchorAgeMs: number;
  readonly rate: number;
  readonly fittedRate: number | null;
  /** Accepted samples currently inside the rate window — the fit's own set. */
  readonly sampleCount: number;
  /** Accepted samples since the last `reset`, whether or not they are still in the window. */
  readonly acceptedCount: number;
  readonly rejectedCounts: Readonly<Record<ClockRejectionKind, number>>;
  readonly degraded: boolean;
};

/* -------------------------------------------------------------------------- */
/* The rate estimate                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Least-squares slope of `audioMs` against `receivedAtMs`, clamped to
 * `[RATE_MIN, RATE_MAX]`; `null` when no slope can be estimated.
 *
 * The fit is two-pass (means first, then the centred sums) rather than the textbook
 * `(n·Σxy − Σx·Σy) / (n·Σxx − (Σx)²)`: `receivedAtMs` values are around 10⁶ ms, and
 * squaring those before subtracting two nearly equal large numbers loses most of the
 * precision the answer depends on. The centred form has the same denominator — the sum
 * of squared deviations — so the degeneracy guard is the same one decision 2 asks for,
 * just written where it can be checked: **a non-positive `sxx` means the samples carry
 * no time spread at all**, and dividing by it would be `NaN` or `Infinity`.
 *
 * Exported so the guard can be tested directly with two samples that share an arrival
 * time. `ingest` rejects duplicates, so no stream can reach that state through the
 * public door — which is exactly why the guard must be tested through this one.
 */
export function fitRate(samples: readonly AudioAnchorSample[]): number | null {
  const count = samples.length;
  if (count < 2) return null;

  let meanX = 0;
  let meanY = 0;
  for (const sample of samples) {
    meanX += sample.receivedAtMs;
    meanY += sample.audioMs;
  }
  meanX /= count;
  meanY /= count;

  let sxx = 0;
  let sxy = 0;
  for (const sample of samples) {
    const dx = sample.receivedAtMs - meanX;
    sxx += dx * dx;
    sxy += dx * (sample.audioMs - meanY);
  }

  // The denominator guard. `sxx === 0` is the degenerate case (every sample at one
  // instant); a non-finite `sxx` comes from a non-finite input, which `ingest` has
  // already refused but which this function must not turn into `NaN`.
  if (!(sxx > 0) || !Number.isFinite(sxx) || !Number.isFinite(sxy)) return null;

  const slope = sxy / sxx;
  if (!Number.isFinite(slope)) return null;

  return slope < RATE_MIN ? RATE_MIN : slope > RATE_MAX ? RATE_MAX : slope;
}

/* -------------------------------------------------------------------------- */
/* The clock                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * An audio-anchored, rate-corrected, monotone extrapolation of the song's timeline.
 *
 * Usage is one ingest per status update, one `timeAt` per query:
 *
 * ```ts
 * clock.ingest({ audioMs: status.currentTime * 1000, receivedAtMs: performance.now() });
 * const songMs = clock.timeAt(performance.now());   // judgement
 * ```
 *
 * # The anchor is on the fitted line by default (`AnchorMode`)
 *
 * Decision 2's design is "keep an anchor `(audioMs, receivedAtMs)` and extrapolate".
 * Phase 3 anchored on the **freshest accepted sample**; this file's own header used to
 * say that anchoring on the fitted line "would be smoother and is a refinement milestone
 * 9 can make once the measured numbers exist". Phase 4's decision 5 is that the numbers
 * now exist — §3.3's p95 of 22.25 ms is not the gap, it is per-sample noise, and the
 * least-squares line averages that noise — so the refinement is made here, and the old
 * behaviour stays reachable as `new AudioAnchorClock('freshest')` to serve as a control.
 *
 * The change is deliberately two private methods. `anchor()` in fitted mode returns the
 * line *evaluated at the freshest sample's arrival time*, keeping that arrival time as
 * the anchor's `receivedAtMs`; `rateAt()` already returns the clamped slope. So
 * `timeAt`'s `audioMs + (now − receivedAtMs) × rate` — and the worklet's restatement of
 * it in `useSongClock` — reproduces the fitted line exactly, with no change to the
 * monotone clamp, no change to sample rejection, and nothing for the renderer to learn.
 *
 * What the mode does *not* change: below `RATE_MIN_SAMPLES`, or when the fit is
 * degenerate (`null`), fitted mode publishes the freshest sample too, so the first
 * handful of samples of a song behave byte-for-byte as they did in phase 3.
 *
 * ## What smoother costs, stated so a reader does not call it a bug
 *
 * - The line is the least-squares centroid carried at the **clamped** slope. When the
 *   clamp binds — a seek, a broken stream, a device whose reported positions run at 1.5×
 *   — the line deviates from the data by the clamp error times roughly **half the fit
 *   window** (~1 s), where freshest mode only ever extrapolates one gap. Fitted mode is
 *   the less forgiving of the two on a pathological stream.
 * - One accepted forward outlier biases the line for up to `RATE_WINDOW_MS`. That is the
 *   real cost of the smoothing: the correction is slow on purpose.
 * - At song start the fitted `audioMs` can be very slightly negative. The renderer is
 *   safe (`songTime` starts at 0 and only increases) and every reader floors at 0, but a
 *   direct `timeAt` as the first call can return a small negative before the high-water
 *   mark is seeded — noted rather than clamped, because clamping here would stop the
 *   anchor being the line.
 *
 * # `timeAt` is monotone, and that is the load-bearing guarantee
 *
 * Every returned value is at least the previous one. A backwards sample, a stalled
 * stream or a query with an out-of-order timestamp can therefore slow the clock, but
 * never make a note jump backwards on screen or make judgement see time rewind.
 *
 * # And `sampleAt` is not, which is a second method on purpose
 *
 * The monotone clamp is a **renderer's** requirement: a note must never jump backwards on
 * screen. It is not a requirement of judgement, which is a pure function of
 * `(noteTimeMs, inputTimeMs)` — a note authored 1400 ms in, judged against a touch whose
 * own instant is 1398 ms, needs no history at all.
 *
 * Making the judge share the renderer's clamp is what silently discarded the touch-instant
 * correction the input layer is built around. `timeAt` raises `lastReturnedMs` on *every*
 * call, and the game's tick calls it ~60 times a second. A touch's instant, by
 * construction, is **earlier** than "now" — it is the moment the finger landed, before the
 * handler ran — so `timeAt(touchInstant)` returned the newest frame's value instead of the
 * touch's. Every touch was therefore judged at the last rendered frame's song position and
 * charged the full frame gap plus handler latency on top of it. On Expert, whose Perfect
 * window is ±35 ms, a healthy 16 ms frame plus handler delay already eats most of the
 * window, and one stalled frame pushes a perfectly timed tap outside the 160 ms Bad window.
 * The player was blamed for the phone's scheduling.
 *
 * So there are two readout methods with different contracts, and a caller must choose:
 *
 * - **`timeAt`** — monotone, for the renderer and for the session's clock (the tick, the
 *   stall rule). Anything that decides "the song has moved on" wants this.
 * - **`sampleAt`** — honest, for judgement. It answers "where was the song at *this*
 *   instant", including an instant older than the last query, and never touches the
 *   high-water mark. Both project the same anchor the same way, so this is not a second
 *   clock: it is the same model asked a question the clamp made unanswerable.
 *
 * # What `degraded` means, and what "holds with rate = 1" means
 *
 * Decision 2 says that after 250 ms without a sample the clock "holds with `rate = 1`
 * and reports `degraded`". Read literally — and this file reads it literally — the
 * clock keeps advancing at exactly 1× from the last anchor while `degraded` is true: the
 * *rate* is held, not the *time*. A hard freeze would stall the playfield through a
 * platform hiccup, which is a worse failure than a 1× extrapolation for a few hundred
 * ms, and pausing is the session's decision (milestone 7), not the clock's. The output
 * still never decreases, which is the part the milestone's "frozen-but-not-rewinding"
 * wording is protecting.
 */
export class AudioAnchorClock {
  /**
   * Which anchor this clock publishes. Fixed at construction and never reassigned: a
   * clock that could switch modes mid-song would publish a jump the monotone clamp
   * would hide and a test could not see.
   */
  private readonly anchorMode: AnchorMode;

  /** Accepted samples inside the rate window, oldest first. */
  private samples: AudioAnchorSample[] = [];
  private fitted: number | null = null;
  private accepted = 0;
  private rejected: Record<ClockRejectionKind, number> = {
    invalid: 0,
    duplicate: 0,
    'non-monotone': 0,
    backwards: 0,
  };

  /**
   * The monotone high-water mark. `-Infinity` so that the very first `timeAt` returns
   * its own value; after that every query is clamped up to it.
   */
  private lastReturnedMs = Number.NEGATIVE_INFINITY;

  /** The most recent `nowMs` any query supplied, for a `state()` call with no argument. */
  private lastNowMs: number | null = null;

  /**
   * @param anchorMode Which position to publish — see `AnchorMode`. Defaults to
   *   `DEFAULT_ANCHOR_MODE`, which is `'fitted'`; `'freshest'` is phase 3's behaviour and
   *   exists as the differential suite's control.
   */
  constructor(anchorMode: AnchorMode = DEFAULT_ANCHOR_MODE) {
    this.anchorMode = anchorMode;
  }

  /**
   * Offer one status update to the clock.
   *
   * Returns what happened rather than throwing or logging: a rejected sample is a
   * diagnostic fact the route counts, not an error. Never mutates the anchor unless the
   * sample is accepted, which is what makes a backwards jump invisible to `timeAt`.
   */
  ingest(sample: AudioAnchorSample): IngestResult {
    const { audioMs, receivedAtMs } = sample;

    if (!Number.isFinite(audioMs) || !Number.isFinite(receivedAtMs)) {
      return this.reject('invalid');
    }

    const freshest = this.samples.length > 0 ? this.samples[this.samples.length - 1] : null;

    if (freshest !== null) {
      // Same arrival time — the status object did not advance. Covers the identical
      // pair as well, since an identical pair cannot have different arrival times.
      if (receivedAtMs === freshest.receivedAtMs) return this.reject('duplicate');
      // Older arrival time: the two samples cannot be ordered, so the fit cannot use
      // them together and the anchor must not go backwards in *arrival* time either.
      if (receivedAtMs < freshest.receivedAtMs) return this.reject('non-monotone');
      // A backwards audio position beyond the tolerance is a seek or a different
      // session. Rejecting it leaves the anchor — and so `timeAt` — untouched.
      if (audioMs < freshest.audioMs - BACKWARDS_TOLERANCE_MS) return this.reject('backwards');
    }

    this.samples.push(sample);
    this.accepted += 1;
    this.prune();
    this.refit();

    return { accepted: true, rejection: null };
  }

  /**
   * The song's position at `nowMs`, in ms, in the caller's clock domain.
   *
   * Monotone by contract: the returned value never decreases, whatever the stream or the
   * order of the queries. Before the first accepted sample it returns 0 — the song has
   * not started — and that 0 is itself the first high-water mark.
   */
  timeAt(nowMs: number): number {
    this.lastNowMs = nowMs;

    const extrapolated = this.extrapolateAt(nowMs);

    if (extrapolated > this.lastReturnedMs) this.lastReturnedMs = extrapolated;
    return this.lastReturnedMs;
  }

  /**
   * The song's position at `nowMs`, **without** the monotone clamp — the judge's read.
   *
   * Same projection as `timeAt` (the same anchor, the same rate at that instant), and no
   * side effect at all: it neither raises `lastReturnedMs` nor remembers `nowMs`. That is
   * what makes it safe to ask about an instant that has already passed, which is exactly
   * what a touch's own timestamp is — see the header's "`sampleAt` is not monotone".
   *
   * The result can therefore be *smaller* than the last `timeAt` returned, and can be
   * negative at song start in fitted mode (`clock.ts`'s header notes that the fitted line
   * can sit very slightly before zero). Every caller floors it at 0; `useSongClock` does.
   */
  sampleAt(nowMs: number): number {
    return this.extrapolateAt(nowMs);
  }

  /** The affine projection `timeAt` clamps and `sampleAt` publishes: anchor + elapsed × rate. */
  private extrapolateAt(nowMs: number): number {
    const anchor = this.anchor();
    return anchor === null ? 0 : anchor.audioMs + (nowMs - anchor.receivedAtMs) * this.rateAt(nowMs);
  }

  /**
   * The clock's own state.
   *
   * `nowMs` is optional: with an argument the age and `degraded` are evaluated at that
   * instant, and without one at the last instant any `timeAt` (or this method) was asked
   * about. The milestone's signature is `state()`, so the no-argument form is the one
   * that must work; the argument exists because a caller polling `degraded` wants it
   * evaluated *now*, not at its last query.
   */
  state(nowMs?: number): AudioAnchorClockState {
    const anchor = this.anchor();
    const now = nowMs ?? this.lastNowMs ?? anchor?.receivedAtMs ?? 0;
    const ageMs = anchor === null ? Number.NaN : now - anchor.receivedAtMs;

    return {
      anchor,
      anchorAgeMs: ageMs,
      rate: this.rateAt(now),
      fittedRate: this.fitted,
      sampleCount: this.samples.length,
      acceptedCount: this.accepted,
      rejectedCounts: { ...this.rejected },
      degraded: anchor !== null && ageMs > DEGRADED_AFTER_MS,
    };
  }

  /**
   * Forget everything: samples, fit, counters and the monotone high-water mark.
   *
   * The high-water mark is cleared too, deliberately. It is a property of *this run's*
   * output, and a restart (a seek back to 0, a second song) has to be allowed to return
   * a smaller time than the last song did.
   */
  reset(): void {
    this.samples = [];
    this.fitted = null;
    this.accepted = 0;
    this.lastReturnedMs = Number.NEGATIVE_INFINITY;
    this.lastNowMs = null;
    for (const kind of REJECTION_KINDS) this.rejected[kind] = 0;
  }

  /* -- internals ---------------------------------------------------------- */

  private anchor(): AudioAnchorSample | null {
    const freshest = this.samples.length > 0 ? this.samples[this.samples.length - 1] : null;
    if (freshest === null) return null;

    /*
     * `'freshest'`, and every state in which there is no line to publish, returns the
     * sample itself. The fallbacks are not defensive padding: below `RATE_MIN_SAMPLES`
     * there is no fit, and a degenerate fit is `null` by `fitRate`'s own guard, so both
     * of those are phase 3's behaviour exactly rather than an approximation of it.
     */
    if (this.anchorMode === 'freshest' || this.fitted === null) return freshest;

    /*
     * The fitted line evaluated at the freshest arrival time. The arrival time is kept,
     * so the anchor is still "the line at the instant the platform last spoke" — which is
     * what makes `timeAt`'s `audioMs + (now − receivedAtMs) × rate` (and the worklet's
     * restatement of it) reproduce the line, given that `rateAt` publishes the same
     * clamped slope this line was carried at.
     */
    const audioMs = this.fittedLineAt(freshest.receivedAtMs);
    if (!Number.isFinite(audioMs)) return freshest;

    return { audioMs, receivedAtMs: freshest.receivedAtMs };
  }

  /**
   * The least-squares line, evaluated at `receivedAtMs`.
   *
   * Written as "the centroid, carried at the slope" rather than by re-deriving an
   * intercept: `fitRate` is the one place the slope is computed and clamped, and this
   * method must not be able to disagree with `rateAt` about it. The centroid over
   * `this.samples` is the same set `fitRate` was last called with (`refit` runs after
   * every `prune`), so the two together are the fit's own line.
   */
  private fittedLineAt(receivedAtMs: number): number {
    const count = this.samples.length;
    if (count === 0 || this.fitted === null) return Number.NaN;

    let meanX = 0;
    let meanY = 0;
    for (const sample of this.samples) {
      meanX += sample.receivedAtMs;
      meanY += sample.audioMs;
    }
    meanX /= count;
    meanY /= count;

    return meanY + this.fitted * (receivedAtMs - meanX);
  }

  /**
   * The rate used for extrapolation at `nowMs`: 1.0 while degraded, 1.0 until there are
   * `RATE_MIN_SAMPLES`, and the clamped fit otherwise.
   */
  private rateAt(nowMs: number): number {
    const anchor = this.anchor();
    if (anchor === null) return DEFAULT_RATE;
    if (nowMs - anchor.receivedAtMs > DEGRADED_AFTER_MS) return DEFAULT_RATE;
    if (this.samples.length < RATE_MIN_SAMPLES) return DEFAULT_RATE;
    return this.fitted ?? DEFAULT_RATE;
  }

  /** Keep only what the window can see: everything within `RATE_WINDOW_MS` of the freshest. */
  private prune(): void {
    const newest = this.samples[this.samples.length - 1];
    if (newest === undefined) return;
    const oldest = newest.receivedAtMs - RATE_WINDOW_MS;
    let drop = 0;
    while (drop < this.samples.length && this.samples[drop].receivedAtMs < oldest) drop += 1;
    if (drop > 0) this.samples.splice(0, drop);
  }

  private refit(): void {
    this.fitted = this.samples.length >= RATE_MIN_SAMPLES ? fitRate(this.samples) : null;
  }

  private reject(kind: ClockRejectionKind): IngestResult {
    this.rejected[kind] += 1;
    return { accepted: false, rejection: kind };
  }
}

/* -------------------------------------------------------------------------- */
/* Summaries for the diagnostic route                                         */
/* -------------------------------------------------------------------------- */

/** A distribution as the route prints it. `NaN` for every field when there are no samples. */
export type DistributionSummary = {
  readonly count: number;
  readonly mean: number;
  readonly p50: number;
  readonly p95: number;
  readonly min: number;
  readonly max: number;
};

/** The empty summary, so a route can print "no samples yet" without a branch per field. */
export const EMPTY_DISTRIBUTION: DistributionSummary = {
  count: 0,
  mean: Number.NaN,
  p50: Number.NaN,
  p95: Number.NaN,
  min: Number.NaN,
  max: Number.NaN,
};

/**
 * Count, mean, p50, p95, min and max of a sample series.
 *
 * # Nearest-rank quantiles, no interpolation
 *
 * `p50` and `p95` are actual measured samples (nearest-rank: the value at
 * `ceil(q · n)`, one-based), not interpolated points between two of them. The route
 * exists so a person can read numbers off a phone and transcribe them into
 * `gameplay-tuning.md`, and "the 95th percentile was 41 ms" is only a fact if 41 ms
 * happened. Interpolation would report a number that never occurred, which is precisely
 * the kind of plausible-looking quantity this instrument is meant to replace.
 *
 * Non-finite values are dropped before anything else: one `NaN` interval would turn the
 * mean into `NaN` and read as "no cadence" rather than as "one bad tick". `count` is
 * therefore the number of *usable* samples, and the caller that wants the total keeps
 * its own count.
 */
export function summarise(samples: readonly number[]): DistributionSummary {
  const usable = samples.filter(value => Number.isFinite(value));
  const count = usable.length;
  if (count === 0) return EMPTY_DISTRIBUTION;

  const sorted = [...usable].sort((a, b) => a - b);

  let total = 0;
  for (const value of sorted) total += value;

  return {
    count,
    mean: total / count,
    p50: nearestRank(sorted, 0.5),
    p95: nearestRank(sorted, 0.95),
    min: sorted[0],
    max: sorted[count - 1],
  };
}

/** The value at the nearest rank to `q` of a sorted series. One-based, clamped. */
function nearestRank(sorted: readonly number[], q: number): number {
  const rank = Math.ceil(q * sorted.length);
  const index = rank < 1 ? 0 : rank > sorted.length ? sorted.length - 1 : rank - 1;
  return sorted[index];
}
