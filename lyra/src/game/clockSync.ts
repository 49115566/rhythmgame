/**
 * Keeping the picture and the judge on the same song — the second half of the flakiness fix.
 *
 * # The defect this file exists for
 *
 * The game has **two readers of one clock**, by design (phase-3 plan decision 2):
 *
 * | Reader | Source | Where |
 * |---|---|---|
 * | The renderer | `frame.timestamp` inside a UI-runtime worklet | `useSongClock.ts` |
 * | The judge | `performance.now()` on the JS thread | `clock.ts#timeAt` |
 *
 * Both project the same anchor with the same affine expression, so they agree **if** the two
 * timestamps are the same monotonic domain. `useSongClock`'s header has said since phase 3 that
 * whether they are is a device question no JS-side measurement can answer — and
 * `docs/gameplay-tuning.md` §3.6 records one measured pair 13.34 ms apart while noting it cannot
 * separate a constant domain offset from one frame of staleness.
 *
 * Whatever the cause, the consequence is the same and it is permanent. The renderer's output only
 * ever **increases** (`songTime` is a high-water mark, for the good reason that a note must never
 * jump backwards), so any forward error it acquires is never given back: one bad frame, one
 * accepted outlier in the fitted anchor, one domain offset, and the picture sits that far ahead of
 * the audio for the rest of the song. The player then taps when the note reaches the ring, which is
 * early against a judge reading audio time — by more than Expert's 160 ms Bad window if the lead is
 * large enough. The note is not hittable when it looks hittable, and because expiry also runs off
 * the judge's clock the Miss lands *after* the note has visually gone by. That is the report:
 * "the notes fly by, but the UI does not allow the user to hit them" — and "it does not count them
 * as misses either" is the same lead seen from the other side.
 *
 * # What this module decides
 *
 * One number: **how far ahead of the judge the renderer is allowed to be**, expressed as a
 * correction the worklet subtracts. It converges — slowly, by a bounded step, and only once an
 * excess has persisted — instead of snapping, for three reasons that are all about not making the
 * cure worse than the disease:
 *
 * 1. **A note must never move backwards.** The correction is applied with the same monotone clamp
 *    the worklet already has, so a correction can slow the picture down but can never rewind it.
 *    A player would notice a rewind instantly; a picture that runs 0.4 % slow for a second is not
 *    perceptible at all.
 * 2. **A single noisy comparison must not move anything.** The two readers legitimately differ by
 *    up to a frame plus the tick's own latency, and both are extrapolations between status samples.
 *    So an excess has to clear `CLOCK_SYNC_TOLERANCE_MS` *and* persist for
 *    `CLOCK_SYNC_HOLD_MS` before it is acted on.
 * 3. **The correction is display-only.** It never touches `clock.ts`'s model, the anchor, the
 *    fitted rate or the judge's read. Judgement stays a pure function of the note's time and the
 *    touch's own instant, which is the contract `clock.ts#sampleAt` was split out to protect.
 *
 * # Why not simply measure the domain offset
 *
 * The obvious fix is to measure `frame.timestamp − performance.now()` once and subtract it, and
 * `useSongClock`'s header has held that out as the plan since phase 3. It is not done here because
 * the measurement itself is the thing that cannot be trusted: `performance.now()` inside a worklet
 * is version-dependent (which is why decision 2 avoids it), so the pair has to be taken across two
 * runtimes and the offset then includes the cost of the crossing. Measuring the *symptom* — the
 * persistent gap between what is drawn and what is judged — needs no domain constant at all, works
 * for a drift that is not constant (a fitted anchor carrying an outlier forward), and degrades to
 * "do nothing" if the two domains really are identical.
 *
 * # No React, no Reanimated
 *
 * Same reason `countdown.ts` and `layout.ts` have none: the arithmetic is the part that can be
 * wrong in a way no crash reports, so it lives where `node --test` can drive it. `useSongClock.ts`
 * owns the shared value and the worklet; this file owns the decision.
 */

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` how far the renderer may lead the judge before it counts as a real gap, in ms.
 *
 * Two frames at 60 Hz, and that is not arbitrary: the two readers sample the same anchor at
 * different instants, so the leader is legitimately up to one frame ahead by construction, and a
 * loaded device can make that two. Anything inside this band is invisible to the player and must
 * not be corrected — a correction loop that chased the noise would be a permanent, pointless
 * slowdown of the picture.
 *
 * It is deliberately under Expert's tightest window (±35 ms Perfect): a lead the player could feel
 * as "that note was on the ring and would not take" has to be outside this band to be worth
 * chasing, and 34 ms of lead is inside a Perfect anyway.
 */
export const CLOCK_SYNC_TOLERANCE_MS = 34;

/**
 * `Tuning choice:` how long an excess must persist before it is corrected, in ms.
 *
 * Half a second, the same order as `countdown.ts#STALL_PAUSE_MS` and for the same reason: a
 * genuine defect is permanent by nature (the high-water mark never gives back a lead), so requiring
 * it to persist costs nothing, while an excursion that clears itself in a few hundred milliseconds
 * is exactly the sampled noise this must ignore. The route feeds this at its watchdog cadence, so
 * the value is checked against wall clock rather than against a count of samples.
 */
export const CLOCK_SYNC_HOLD_MS = 500;

/**
 * `Tuning choice:` the most the correction may move in one step, in ms.
 *
 * This is what makes the convergence invisible. A step of 4 ms per `CLOCK_SYNC_HOLD_MS` closes a
 * 34 ms gap in about four seconds while never slowing the picture by more than ~1.6 % — well under
 * anything a player can perceive, and far safer than the alternative of snapping the picture back
 * onto the audio, which would rewind every note on screen.
 *
 * It is also the reason a *small* lead is worth correcting at all: the cost is a fraction of a
 * percent of note speed for a few seconds, not a visible stutter.
 */
export const CLOCK_SYNC_STEP_MS = 4;

/**
 * How often the route measures the gap between the two readers, in ms.
 *
 * A quarter second, matching the diagnostics overlay's snapshot cadence and the stall watchdog's
 * beat. It is a *measurement* cadence rather than a correction rate — `CLOCK_SYNC_HOLD_MS` and
 * `CLOCK_SYNC_STEP_MS` decide how fast the correction actually moves — so a slower beat costs
 * nothing but responsiveness and a faster one would only measure noise more often.
 *
 * It lives here rather than in `tuning.ts` for the reason `diagnostics.ts` gives for its own
 * constants: moving it changes how the instrument samples, not how the game plays.
 */
export const CLOCK_SYNC_INTERVAL_MS = 250;

/* -------------------------------------------------------------------------- */
/* The decision                                                               */
/* -------------------------------------------------------------------------- */

/**
 * What the sync has decided so far.
 *
 * Carried by the caller (the route, in a ref) rather than held here, so this module stays a pure
 * function and the state can be inspected, and so a restart's remount resets it for free.
 */
export type ClockSyncState = {
  /**
   * The correction currently applied to the renderer, in ms. **Positive means the renderer is
   * brought back**, i.e. the worklet draws `raw − correctionMs`.
   *
   * Signed on purpose: a renderer that is *behind* the judge is corrected the other way, by
   * advancing it slightly faster. Both directions are bounded by `CLOCK_SYNC_STEP_MS` and both are
   * applied under the monotone clamp, so neither can move a note backwards.
   */
  readonly correctionMs: number;
  /**
   * How long, in ms, the current excess has been continuously outside the tolerance. `0` when the
   * two readers agree, which is the common case and the reason this is a cheap integer compare.
   */
  readonly heldMs: number;
  /** The last excess measured, for the diagnostics overlay. Positive means "the picture leads". */
  readonly excessMs: number;
};

export const EMPTY_CLOCK_SYNC: ClockSyncState = {
  correctionMs: 0,
  heldMs: 0,
  excessMs: 0,
};

export type ClockSyncArgs = {
  /** The renderer's published position — `clock.songTime.value`, read on the JS thread. */
  readonly rendererMs: number;
  /** The judge's position at the same moment — `clock.readSongTimeMs()`. */
  readonly judgeMs: number;
  /** Wall-clock ms since the previous call, for the persistence test. */
  readonly elapsedMs: number;
  /** Overrides, for the tests and for a caller with a different cadence. */
  readonly toleranceMs?: number;
  readonly holdMs?: number;
  readonly stepMs?: number;
};

/**
 * One sync step: measure, decide, converge by a bounded amount.
 *
 * The four outcomes, in the order they are checked:
 *
 * 1. **Either side is not a number yet** — the clock has not anchored, or a read raced the first
 *    frame. Hold state as it is rather than treating "unknown" as "zero excess", which would reset
 *    a persistence timer every time the clock hiccuped.
 * 2. **Inside the tolerance** — the readers agree. The persistence timer resets and nothing moves.
 *    The correction is **not** unwound here: with a correction of 4 ms against a tolerance of 34,
 *    unwinding on every quiet sample would oscillate around the band's edge, and a correction that
 *    is fractionally larger than the gap it is chasing is invisible anyway.
 * 3. **Outside the tolerance, not yet held long enough** — accumulate the hold time, do nothing.
 * 4. **Outside the tolerance and held** — move the correction toward the excess by one step.
 *
 * The step is `min(stepMs, |excess − correction|)` so the correction converges onto the measured
 * gap and stops, rather than overshooting it by a step every interval and looping.
 */
export function nextClockSync(state: ClockSyncState, args: ClockSyncArgs): ClockSyncState {
  const {
    rendererMs,
    judgeMs,
    elapsedMs,
    toleranceMs = CLOCK_SYNC_TOLERANCE_MS,
    holdMs = CLOCK_SYNC_HOLD_MS,
    stepMs = CLOCK_SYNC_STEP_MS,
  } = args;

  if (!Number.isFinite(rendererMs) || !Number.isFinite(judgeMs)) return state;
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return state;

  // Positive: the picture is ahead of the audio, which is the direction that makes notes unhittable.
  const excessMs = rendererMs - judgeMs;

  if (Math.abs(excessMs) <= toleranceMs) {
    return { correctionMs: state.correctionMs, heldMs: 0, excessMs };
  }

  const held = state.heldMs + elapsedMs;
  if (held < holdMs) return { correctionMs: state.correctionMs, heldMs: held, excessMs };

  // Close the remaining gap by at most one step. `remaining` is signed, so this handles a picture
  // that is behind as well as one that is ahead, with the same bound and the same rule.
  const remaining = excessMs - state.correctionMs;
  if (Math.abs(remaining) <= stepMs) {
    return { correctionMs: state.correctionMs + remaining, heldMs: held, excessMs };
  }

  return {
    correctionMs: state.correctionMs + Math.sign(remaining) * stepMs,
    heldMs: held,
    excessMs,
  };
}

/**
 * Apply a correction to a raw renderer position, **never moving backwards**.
 *
 * This is the worklet's rule spelled out so it can be tested: the value published to Skia is
 * `max(previous, raw − correctionMs)`, never `raw − correctionMs`. The clamp is what lets the
 * correction be applied without ever rewinding a note — a step the picture has to give back is
 * given back as a pause, not as a jump, and because the steps are single-digit milliseconds the
 * pause is indistinguishable from the frame pacing it hides in.
 *
 * A non-finite correction is treated as zero rather than as `NaN`: a `NaN` position would draw
 * every note at the origin, which is a worse failure than not correcting at all.
 */
export function applyClockCorrection(rawMs: number, previousMs: number, correctionMs: number): number {
  'worklet';
  if (!Number.isFinite(rawMs)) return previousMs;
  const correction = Number.isFinite(correctionMs) ? correctionMs : 0;
  const corrected = rawMs - correction;
  if (!Number.isFinite(corrected)) return previousMs;
  return corrected > previousMs ? corrected : previousMs;
}
