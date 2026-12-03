/**
 * The gameplay diagnostics accumulator — phase 3, milestone 8.
 *
 * One device session has to produce every number phase 3's tuning document needs, so this
 * file holds them all and `docs/gameplay-tuning.md` records them. It answers five
 * questions, and each one exists because a different tuning decision depends on it:
 *
 * 1. **How regular is the audio status stream?** — the status-interval distribution. It
 *    is `docs/device-testing.md` §8's 32.6 ms point measurement, as a series.
 * 2. **How wrong is the clock between samples?** — the *prediction residual*
 *    `audioMs − timeAt(receivedAtMs)` measured against the previous anchor, as a
 *    distribution. Decision 2's retirement criterion (p95 ≤ 12 ms, max ≤ 30 ms) is about
 *    exactly this number, which is why `CRITERION_*` are printed beside it.
 * 3. **Is the player systematically early or late, and by how much?** — the **signed**
 *    mean of `inputTimeMs − note.timeMs` over every judged note. A distribution of
 *    magnitudes says how wide the scatter is; the mean of the signed values says which
 *    way the bias leans. They are different findings: scatter is jitter, a mean is output
 *    latency, and only the second one is what the Offset setting fixes.
 * 4. **Is one gesture biased while the rest are clean?** — the same mean, per note type.
 *    A flick that is always 20 ms late is not an offset problem; it is
 *    `FLICK_MIN_SPEED_PX_PER_S` making the player wait for their finger to be moving
 *    before the note counts.
 * 5. **Is the JS thread too slow?** — how many inputs arrived to find their note already
 *    auto-missed by the clock. That is the one number that separates "the player is late"
 *    from "the app was late".
 *
 * Plus the reported frame rate, and the calibration measurement below.
 *
 * # Why this file has no React in it
 *
 * Same reason `clock.ts`, `judgement.ts`, `session.ts` and `mapping.ts` have none: an
 * audio stream and a player's hands cannot be replayed, so the only way to prove the
 * arithmetic here is to construct the series in a Node test and read the numbers back.
 * `diagnostics.test.ts` does exactly that. The overlay that renders this is
 * `src/render/DevOverlay.tsx`; everything it draws is a value this file produced.
 *
 * # It observes; it never decides
 *
 * Nothing here is imported by `session.ts`, `judgement.ts` or `clock.ts`, and nothing
 * here may be called from `useSongClock`'s worklet: that callback is one affine
 * expression by design, and an accumulator in it would put a JS-side object on the UI
 * runtime's path. The route feeds this object from three places — the clock's status
 * observer, the reducer's `lastJudgedTiming`, and the overlay's own frame counter — and
 * this object's only output is an immutable `snapshot()`.
 *
 * # The constants here are measurement constants
 *
 * `CALIBRATION_WINDOW_MS` and `SNAPSHOT_INTERVAL_MS` are deliberately **not** in
 * `tuning.ts`. That file holds values the tuning pass (milestone 9) may move; moving one
 * of these would change what the instrument measures rather than how the game plays.
 * The same rule `clock.ts` states for its design constants.
 *
 * # `/dev/clock` duplicates part of this, on purpose
 *
 * `app/dev/clock.tsx` (milestone 2) accumulates the two clock distributions itself, in
 * the same shape. Folding it onto this module would have reached into another
 * milestone's file; the duplication is deliberate and the consolidation is a later
 * change, not a bug.
 */

import { NOTE_TYPES, type NoteType } from '@/assets/types';
import { EMPTY_DISTRIBUTION, summarise, type ClockRejectionKind, type DistributionSummary } from './clock';
import { JUDGEMENTS, type Judgement } from './types';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * How long a calibration pass lasts, in song ms.
 *
 * 30 s is the milestone's number. It is long enough to average out a player's own
 * scatter (~4 s of taps at 168 BPM is ~11 taps; 30 s is ~84) and short enough that the
 * person will actually do it twice if the first pass looks wrong.
 */
export const CALIBRATION_WINDOW_MS = 30000;

/**
 * How often the overlay re-renders its numbers, in ms.
 *
 * The same 4 Hz `/dev/clock` uses, for the same reason: status updates arrive ~31 times a
 * second and a panel that re-rendered on each one would put the measurement inside a
 * React render loop, perturbing the cadence and the frame rate it reports.
 */
export const SNAPSHOT_INTERVAL_MS = 250;

/** Decision 2's retirement criterion, printed beside the measured anchor-error numbers. */
export const CRITERION_P95_MS = 12;
export const CRITERION_MAX_MS = 30;

/* -------------------------------------------------------------------------- */
/* Vocabulary                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * One status update, as the accumulator needs it.
 *
 * Deliberately **structural** rather than an import of `useSongClock`'s
 * `ClockIngestObservation`: that module imports React and `expo-audio`, and this one has
 * to stay importable from a Node test. The bridge's type is a superset of this one, so
 * the route passes its observation straight through and `tsc` checks the agreement at
 * the call site.
 */
export type ClockObservation = {
  /** Arrival-time gap since the previous update, ms; `NaN` for the first. */
  readonly intervalMs: number;
  /** Anchor error against the *previous* anchor, ms; `NaN` for the first. */
  readonly residualMs: number;
  readonly accepted: boolean;
  readonly rejection: ClockRejectionKind | null;
};

/**
 * One judged note's timing, as the reducer records it.
 *
 * Structurally identical to `session.ts#JudgedTiming` (which is where it is produced).
 * Not imported from there so this file's dependency arrow stays one-way: the route
 * imports both, and neither module needs to know about the other.
 */
export type JudgedTimingSample = {
  readonly noteIndex: number;
  readonly type: NoteType;
  readonly judgement: Judgement;
  /** Signed: `inputTimeMs − note.timeMs`. Negative is early. */
  readonly deltaMs: number;
};

/** A person's verdict on one gesture, in phase 1's vocabulary. `not-run` is not a pass. */
export type GestureVerdict = 'pass' | 'fail' | 'not-run';

/**
 * The gestures that get a report row: the five note types, in `NOTE_TYPES` order.
 *
 * Note types rather than phase 1's probe names, because the question this report answers
 * is per *gesture* — "could you hold?", "did the flick register?" — and the note types
 * are the only closed list of gestures the game has.
 */
export const GESTURE_KEYS: readonly NoteType[] = NOTE_TYPES;

/** The printed form, verbatim from `src/spike/SpikeReport.tsx`. */
export const VERDICT_TEXT: Readonly<Record<GestureVerdict, string>> = {
  pass: 'PASS',
  fail: 'FAIL',
  'not-run': 'NOT-RUN',
};

/** `pass → fail → not-run → pass`: one tap per state, so a wrong tap is recoverable. */
export function nextVerdict(verdict: GestureVerdict): GestureVerdict {
  return verdict === 'pass' ? 'fail' : verdict === 'fail' ? 'not-run' : 'pass';
}

/* -------------------------------------------------------------------------- */
/* Calibration geometry                                                       */
/* -------------------------------------------------------------------------- */

/** What a calibration pass measures against. */
export type CalibrationGrid = {
  /**
   * One beat, in ms — `samplesPerBeat / (sampleRate / 1000)`, which for Neon Skyline is
   * `15750 / 44.1 = 357.142857…`.
   *
   * Derived from the song's **own sample counts**, not from `60000 / bpm`: the assets'
   * timing is sample-exact by construction (`asset-pipeline.md` §6), and `60000 / 168`
   * is a rounded spelling of the same beat. The grid a tap is scored against must be the
   * grid the music was rendered on.
   */
  readonly beatMs: number;
  /**
   * How far a tap may sit from its nearest beat and still count, ms. The tier's Bad
   * window, so "outside the grid" means exactly "outside the judgement window", and the
   * measurement is scored by the same rule the game is.
   */
  readonly maxDistanceMs: number;
  /** The song position the pass started at, ms. Elapsed time is measured from here. */
  readonly startSongMs: number;
};

/** The beat period a song's `schema` implies. `NaN` for a degenerate schema. */
export function beatMsFor(schema: { readonly samplesPerBeat: number; readonly sampleRate: number }): number {
  const framesPerMs = schema.sampleRate / 1000;
  if (!(framesPerMs > 0) || !Number.isFinite(framesPerMs)) return Number.NaN;
  const beatMs = schema.samplesPerBeat / framesPerMs;
  return Number.isFinite(beatMs) && beatMs > 0 ? beatMs : Number.NaN;
}

/**
 * How far `tapMs` sits from the nearest beat: signed, negative early, positive late.
 *
 * The half-a-beat rule is structural rather than a check: `Math.round` picks the nearest
 * beat, so a residual can never exceed half a beat by construction. The gate that
 * rejects a tap is the caller's `maxDistanceMs` (see `addCalibrationTap`).
 *
 * `NaN` in, `NaN` out — a non-finite song position is not a fact about the player.
 */
export function nearestBeatDeltaMs(tapMs: number, beatMs: number): number {
  if (!Number.isFinite(tapMs) || !Number.isFinite(beatMs) || beatMs <= 0) return Number.NaN;
  return tapMs - Math.round(tapMs / beatMs) * beatMs;
}

/**
 * The recommendation printed for a pass: the mean signed delta, in tenths of a ms.
 *
 * The setting steps in 0.1 (`project-description.md` §3.5), so a recommendation finer
 * than that is a number the person cannot enter.
 *
 * **The sign:** the delta is `tap − beat`, so a positive mean means the player is
 * consistently late, which means the audio they are following arrives late relative to
 * the visuals — the milestone's "positive offset means audio is late relative to the
 * visuals". The recommendation is therefore the mean unchanged, not its negation.
 */
export function recommendedOffsetMsFor(meanDeltaMs: number): number | null {
  if (!Number.isFinite(meanDeltaMs)) return null;
  return Math.round(meanDeltaMs * 10) / 10;
}

/* -------------------------------------------------------------------------- */
/* The snapshot                                                               */
/* -------------------------------------------------------------------------- */

/** One note type's timing, as the report's per-gesture row needs it. */
export type TypeBreakdown = {
  readonly type: NoteType;
  readonly judged: number;
  /** Signed mean of that type's deltas; `NaN` before any note of the type is judged. */
  readonly meanDeltaMs: number;
  readonly counts: Readonly<Record<Judgement, number>>;
  readonly verdict: GestureVerdict;
};

/** A calibration pass as the overlay and the report print it. */
export type CalibrationSnapshot = {
  readonly active: boolean;
  readonly beatMs: number;
  /** Taps accepted onto the grid. */
  readonly taps: number;
  /** Taps discarded — outside the window, or outside the tier's Bad window of a beat. */
  readonly rejected: number;
  readonly meanDeltaMs: number;
  /** The number to type into the Offset setting, in tenths; `null` before any tap. */
  readonly recommendedOffsetMs: number | null;
  readonly elapsedMs: number;
  readonly remainingMs: number;
  readonly complete: boolean;
};

/** Everything the overlay draws and the report prints, as one immutable value. */
export type DiagnosticsSnapshot = {
  readonly clock: {
    readonly updates: number;
    readonly accepted: number;
    readonly rejected: Readonly<Record<ClockRejectionKind, number>>;
    readonly interval: DistributionSummary;
    readonly error: DistributionSummary;
    /** Signed mean of the residuals — a systematic sign is output latency (decision 2). */
    readonly meanSignedResidualMs: number;
  };
  readonly judgement: {
    /** Input-produced judgements recorded. Auto-misses carry no delta and are not here. */
    readonly judged: number;
    readonly meanDeltaMs: number;
    /** `|Δ|` distribution: the scatter, kept apart from the bias. */
    readonly scatter: DistributionSummary;
    readonly byType: readonly TypeBreakdown[];
    /** Inputs that arrived to find their note already missed. The JS-thread number. */
    readonly lateMisses: number;
  };
  readonly frames: {
    /** The last rate the overlay measured, or `NaN` before its first second. */
    readonly fps: number;
    /** Frames counted while the overlay was open. */
    readonly count: number;
  };
  /**
   * The clock sync's evidence — the number the flakiness fix is judged by.
   *
   * Two readers of one clock (`useSongClock`'s header): the picture is drawn from the UI runtime's
   * frame timestamps, judgement reads `performance.now()`. They legitimately differ by up to a
   * frame, but a **persistent** lead cannot be given back (the renderer's position is monotone), so
   * a renderer that runs ahead makes a note look hittable while the judge, reading audio time, is
   * not yet inside the window — the reported "the notes fly by but I cannot hit them", with the
   * Miss (if any) landing after the note has visually gone.
   *
   * `peakMs` is the honest answer to "did this device have the defect"; `correctionMs` is what
   * `clockSync.ts` did about it. A high peak with a high correction means the fix worked; a high
   * peak with a zero correction means the hold time or the tolerance needs revisiting on that
   * device, and the two numbers are printed separately so those cannot be confused.
   */
  readonly sync: {
    /** The last measured gap, signed: positive means the picture leads the audio. */
    readonly leadMs: number;
    /** The largest positive lead seen this session, ms. `0` means the picture never ran ahead. */
    readonly peakMs: number;
    /** The correction currently applied to the picture, ms. */
    readonly correctionMs: number;
    /** How many times the correction has moved — `0` means the reconciliation never had to act. */
    readonly corrections: number;
  };
  readonly calibration: CalibrationSnapshot;
  /** One row per gesture, in `GESTURE_KEYS` order. */
  readonly gestures: readonly TypeBreakdown[];
  /**
   * The haptics chain's three links — see `observeHaptic`.
   *
   * `fired` reached the native call, `gated` was refused by the player's toggle, `failed` threw or
   * rejected. None of them is a sensation; the tester reads them together with a finger.
   */
  readonly haptics: {
    readonly fired: number;
    readonly gated: number;
    readonly failed: number;
  };
};

const EMPTY_CALIBRATION: CalibrationSnapshot = {
  active: false,
  beatMs: Number.NaN,
  taps: 0,
  rejected: 0,
  meanDeltaMs: Number.NaN,
  recommendedOffsetMs: null,
  elapsedMs: 0,
  remainingMs: CALIBRATION_WINDOW_MS,
  complete: false,
};

/* -------------------------------------------------------------------------- */
/* The accumulator                                                            */
/* -------------------------------------------------------------------------- */

function zeroCounts(): Record<Judgement, number> {
  const counts = {} as Record<Judgement, number>;
  for (const judgement of JUDGEMENTS) counts[judgement] = 0;
  return counts;
}

function zeroVerdicts(): Record<NoteType, GestureVerdict> {
  const verdicts = {} as Record<NoteType, GestureVerdict>;
  for (const type of NOTE_TYPES) verdicts[type] = 'not-run';
  return verdicts;
}

function zeroTypes(): Record<NoteType, { count: number; sumMs: number; counts: Record<Judgement, number> }> {
  const types = {} as Record<NoteType, { count: number; sumMs: number; counts: Record<Judgement, number> }>;
  for (const type of NOTE_TYPES) types[type] = { count: 0, sumMs: 0, counts: zeroCounts() };
  return types;
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  let total = 0;
  for (const value of values) total += value;
  return total / values.length;
}

/**
 * The run's diagnostics, accumulated in place.
 *
 * One instance per route visit (not per run): a restart begins a new run inside the same
 * instance, so the clock distributions and the calibration survive a retry while the
 * per-run numbers are cleared by `beginRun()`.
 *
 * Everything that arrives here arrives **out of band** from the reducer and the clock
 * bridge — nothing in the game reads this object, and no number it holds can change a
 * judgement, a score or a frame's drawing.
 */
export class SessionDiagnostics {
  /* Clock. */
  private intervals: number[] = [];
  private residuals: number[] = [];
  private accepted = 0;
  private rejected: Record<ClockRejectionKind, number> = {
    invalid: 0,
    duplicate: 0,
    'non-monotone': 0,
    backwards: 0,
  };
  private updates = 0;

  /* Judgement. */
  private timings: JudgedTimingSample[] = [];
  private seen = new Set<number>();
  private types = zeroTypes();
  private lateMisses = 0;
  private lastReportedLateMisses = 0;

  /* Frames and calibration. */
  private frameRate = Number.NaN;
  private frameCount = 0;

  /* Haptics — see `observeHaptic`. Session-scoped like the clock's evidence, not per-run. */
  private hapticsFired = 0;
  private hapticsGated = 0;
  private hapticsFailed = 0;

  /*
   * The clock sync's evidence — session-scoped like the clock's own.
   *
   * `rendererLeadMs` is the **signed** gap between the picture and the judge: positive means the
   * notes are drawn ahead of the audio, which is the direction that makes a note look hittable and
   * refuse to be hit. It is the number the reconciliation exists to shrink, and it is reported
   * beside the correction rather than instead of it, so a tester can tell "measured nothing" from
   * "measured a lot and fixed it".
   */
  private rendererLeadMs = Number.NaN;
  private peakRendererLeadMs = 0;
  private clockCorrectionMs = 0;
  private clockSyncCorrections = 0;

  private calibration: {
    grid: CalibrationGrid;
    deltas: number[];
    rejected: number;
    /** Running, or finished and frozen so the report can still print it. */
    active: boolean;
    /** How long the finished pass ran, ms; `NaN` while it is still running. */
    frozenElapsedMs: number;
  } | null = null;

  /* The person's verdicts — the one part of this object a human writes. */
  private verdicts: Record<NoteType, GestureVerdict> = zeroVerdicts();

  /**
   * Start a new run inside the same route visit.
   *
   * Clears everything that belongs to one run of the chart and keeps everything that
   * belongs to the session: the clock distributions (a retry must not lose the evidence
   * the session exists to gather), the frame count and the calibration pass. The verdicts
   * are the person's and are untouched — clearing them on a retry would lose a row they
   * had already judged.
   */
  beginRun(): void {
    this.timings = [];
    this.seen.clear();
    this.types = zeroTypes();
    this.lateMisses = 0;
    this.lastReportedLateMisses = 0;
  }

  /** One status update. Cheap: this runs at the ~31 Hz status cadence. */
  onClock(observation: ClockObservation): void {
    this.updates += 1;

    if (Number.isFinite(observation.intervalMs) && observation.intervalMs > 0) {
      this.intervals.push(observation.intervalMs);
    }
    if (Number.isFinite(observation.residualMs)) {
      this.residuals.push(observation.residualMs);
    }
    if (observation.accepted) this.accepted += 1;
    else if (observation.rejection !== null) this.rejected[observation.rejection] += 1;
  }

  /**
   * One judged note's timing.
   *
   * Deduplicated by note index. The route feeds this from a React effect keyed on
   * `state.lastJudgedTiming`, so it should already fire once per judgement; the set makes
   * a second delivery harmless rather than doubling a note's weight in the mean.
   */
  onJudged(timing: JudgedTimingSample): void {
    if (!Number.isFinite(timing.deltaMs)) return;
    if (this.seen.has(timing.noteIndex)) return;
    this.seen.add(timing.noteIndex);

    this.timings.push({ ...timing });
    const bucket = this.types[timing.type];
    bucket.count += 1;
    bucket.sumMs += timing.deltaMs;
    bucket.counts[timing.judgement] += 1;
  }

  /**
   * The reducer's running total of notes whose input arrived too late.
   *
   * A **total**, not an increment: the reducer's state is rebuilt every frame, so the
   * route can only hand round a cumulative number. It is summed across a restart by
   * resetting the high-water mark when the total drops, which is what a restarted run
   * looks like from here.
   */
  observeLateMisses(total: number): void {
    if (!Number.isFinite(total) || total < 0) return;
    if (total > this.lastReportedLateMisses) this.lateMisses += total - this.lastReportedLateMisses;
    this.lastReportedLateMisses = total;
  }

  /**
   * Record one haptic attempt, and whether the player's toggle let it through.
   *
   * This exists because "haptics worked in the spike but are never felt in the app" cannot be
   * answered from the code — the wiring reads correct end to end, so the question is *which link
   * is broken on a device*. Three numbers answer it, and they are the three ways the chain can fail:
   *
   * - `gated` — the player's Haptics setting refused the cue. A non-zero count with a toggle that
   *   looks on means the save is the suspect (`settings.ts#shouldFireHaptic` is a strict `=== true`).
   * - `fired` — the cue reached `fireHaptic`, which resolves whether or not the phone hummed. A
   *   high `fired` with no sensation points at the device, the audio session, or Low Power Mode —
   *   not at the route.
   * - `failed` — the native call rejected or threw. `haptics.ts` warns once in that case; this
   *   makes the same fact visible on the overlay a tester is already looking at.
   *
   * It is deliberately **not** a counter of sensations: nothing in JS can know whether a phone
   * hummed. `fired - failed === gated`-style arithmetic would be a lie about evidence, so the
   * three are recorded independently and the tester reads them together.
   */
  observeHaptic(outcome: 'fired' | 'gated' | 'failed'): void {
    if (outcome === 'fired') this.hapticsFired += 1;
    else if (outcome === 'gated') this.hapticsGated += 1;
    else this.hapticsFailed += 1;
  }

  /**
   * The frame rate the overlay measured, and the frames it counted.
   *
   * Fed by the overlay, because the frame counter is a Reanimated shared value the
   * worklet increments and only the overlay can read on the JS side. The number is
   * therefore "with the overlay open" and the overlay says so.
   */
  recordFrameRate(fps: number, frames: number): void {
    if (Number.isFinite(fps) && fps > 0) this.frameRate = fps;
    if (Number.isFinite(frames) && frames >= 0) this.frameCount = frames;
  }

  /**
   * One reading of the clock-sync evidence, from the route's reconciliation beat.
   *
   * `leadMs` is `rendererMs − judgeMs`: **signed**, and positive is the direction that hurts. It is
   * recorded rather than derived here because only the route holds both readers at one instant, and
   * this accumulator must not import either of them (see the file header's "it observes").
   *
   * The peak is a maximum, not a magnitude: a picture that *lags* the audio is late, not
   * unhittable, and reporting it as a peak would make a harmless direction look like the defect.
   * `corrections` counts the ticks where the correction actually moved, which distinguishes "the
   * gap never occurred" from "the gap occurred and was closed" — the two readings a tester needs to
   * tell apart and which a single number cannot.
   */
  observeClockSync(leadMs: number, correctionMs: number): void {
    if (Number.isFinite(leadMs)) {
      this.rendererLeadMs = leadMs;
      if (leadMs > this.peakRendererLeadMs) this.peakRendererLeadMs = leadMs;
    }
    if (Number.isFinite(correctionMs)) {
      if (correctionMs !== this.clockCorrectionMs) this.clockSyncCorrections += 1;
      this.clockCorrectionMs = correctionMs;
    }
  }

  /* ---- Gesture verdicts ---------------------------------------------------- */

  setGestureVerdict(type: NoteType, verdict: GestureVerdict): void {
    this.verdicts[type] = verdict;
  }

  cycleGestureVerdict(type: NoteType): GestureVerdict {
    this.verdicts[type] = nextVerdict(this.verdicts[type]);
    return this.verdicts[type];
  }

  /* ---- Calibration --------------------------------------------------------- */

  /**
   * Begin a calibration pass. Any previous pass is discarded: one recommendation per
   * pass, and the newest one is the one the person just performed.
   */
  startCalibration(grid: CalibrationGrid): void {
    this.calibration = { grid, deltas: [], rejected: 0, active: true, frozenElapsedMs: Number.NaN };
  }

  /**
   * Finish the pass, **keeping its numbers**.
   *
   * Deliberately not a clear. The recommendation is the pass's output, and the report is
   * printed after the pass has ended — often after the overlay has been closed and reopened —
   * so the deltas have to outlive the run that produced them. Only `startCalibration` throws a
   * previous pass away, and only because the newer pass supersedes it.
   *
   * `songMs` is the instant the pass ended, so the reported duration is how long the person
   * actually tapped rather than a nominal 30 s. Omitted (or non-finite) reports the full
   * window, which is what a pass that ran to its end means.
   */
  stopCalibration(songMs = Number.NaN): void {
    const calibration = this.calibration;
    if (calibration === null || !calibration.active) return;

    calibration.active = false;
    calibration.frozenElapsedMs = Number.isFinite(songMs)
      ? Math.max(0, Math.min(CALIBRATION_WINDOW_MS, songMs - calibration.grid.startSongMs))
      : CALIBRATION_WINDOW_MS;
  }

  /**
   * One tap, at its **song** position.
   *
   * Rejected when it is outside the pass's window, or further than `maxDistanceMs` from
   * its nearest beat. The second rule is the tier's Bad window, so a tap that would have
   * been a `miss` in a chart is not evidence about the offset.
   */
  addCalibrationTap(songMs: number): void {
    const calibration = this.calibration;
    if (calibration === null) return;
    if (!Number.isFinite(songMs)) return;

    const { grid } = calibration;
    const elapsedMs = songMs - grid.startSongMs;
    const deltaMs = nearestBeatDeltaMs(songMs, grid.beatMs);

    if (!(elapsedMs >= 0) || elapsedMs > CALIBRATION_WINDOW_MS || !Number.isFinite(deltaMs)) {
      calibration.rejected += 1;
      return;
    }
    if (Math.abs(deltaMs) > grid.maxDistanceMs) {
      calibration.rejected += 1;
      return;
    }

    calibration.deltas.push(deltaMs);
  }

  /* ---- Reading ------------------------------------------------------------- */

  /**
   * The immutable value the overlay draws and the report prints.
   *
   * `nowSongMs` is only used to age the calibration pass; `NaN` (the default) reports the
   * pass's timing as of its last tap, which is what a caller with no clock to hand should
   * get rather than an invented zero.
   */
  snapshot(nowSongMs = Number.NaN): DiagnosticsSnapshot {
    const errorMagnitudes = this.residuals.map(value => Math.abs(value));
    const scatter = summarise(this.timings.map(timing => Math.abs(timing.deltaMs)));

    const byType: TypeBreakdown[] = NOTE_TYPES.map(type => {
      const bucket = this.types[type];
      return {
        type,
        judged: bucket.count,
        meanDeltaMs: bucket.count === 0 ? Number.NaN : bucket.sumMs / bucket.count,
        counts: { ...bucket.counts },
        verdict: this.verdicts[type],
      };
    });

    return {
      clock: {
        updates: this.updates,
        accepted: this.accepted,
        rejected: { ...this.rejected },
        interval: summarise(this.intervals),
        error: errorMagnitudes.length === 0 ? EMPTY_DISTRIBUTION : summarise(errorMagnitudes),
        meanSignedResidualMs: mean(this.residuals),
      },
      judgement: {
        judged: this.timings.length,
        meanDeltaMs: mean(this.timings.map(timing => timing.deltaMs)),
        scatter,
        byType,
        lateMisses: this.lateMisses,
      },
      frames: { fps: this.frameRate, count: this.frameCount },
      sync: {
        leadMs: this.rendererLeadMs,
        peakMs: this.peakRendererLeadMs,
        correctionMs: this.clockCorrectionMs,
        corrections: this.clockSyncCorrections,
      },
      calibration: this.calibrationSnapshot(nowSongMs),
      gestures: byType,
      haptics: { fired: this.hapticsFired, gated: this.hapticsGated, failed: this.hapticsFailed },
    };
  }

  private calibrationSnapshot(nowSongMs: number): CalibrationSnapshot {
    const calibration = this.calibration;
    if (calibration === null) return EMPTY_CALIBRATION;

    const { grid, deltas, rejected, active, frozenElapsedMs } = calibration;
    const meanDeltaMs = mean(deltas);

    /*
     * A running pass is aged from the clock; a finished one reports how long it actually ran.
     * Ageing a finished pass from `nowSongMs` would make a 6-second pass report 30 seconds the
     * moment the song played on, which is a lie about the evidence.
     */
    const elapsedMs = active
      ? Number.isFinite(nowSongMs)
        ? Math.max(0, Math.min(CALIBRATION_WINDOW_MS, nowSongMs - grid.startSongMs))
        : 0
      : frozenElapsedMs;

    return {
      active,
      beatMs: grid.beatMs,
      taps: deltas.length,
      rejected,
      meanDeltaMs,
      recommendedOffsetMs: recommendedOffsetMsFor(meanDeltaMs),
      elapsedMs,
      remainingMs: Math.max(0, CALIBRATION_WINDOW_MS - elapsedMs),
      complete: !active || (Number.isFinite(nowSongMs) && nowSongMs - grid.startSongMs >= CALIBRATION_WINDOW_MS),
    };
  }
}

/* -------------------------------------------------------------------------- */
/* The report block                                                           */
/* -------------------------------------------------------------------------- */

/** What the report says about where it came from. Everything a reader needs to re-run it. */
export type DiagnosticsContext = {
  readonly songId: string;
  readonly difficulty: string;
  readonly stageWidth: number;
  readonly stageHeight: number;
  /** Injected so the block is a pure function of its inputs, and a test can pin it. */
  readonly now: Date;
};

/** A millisecond readout, or the dash that means "nothing measured yet". */
function ms(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(2)} ms`;
}

/** A readout that keeps its sign, because here the sign is the finding. */
function signed(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)} ms`;
}

/** The criterion for *this session*, never a verdict on the phase. */
export function criterionVerdict(snapshot: DiagnosticsSnapshot): 'met' | 'not met' | 'no data' {
  const { error } = snapshot.clock;
  if (error.count === 0) return 'no data';
  return error.p95 <= CRITERION_P95_MS && error.max <= CRITERION_MAX_MS ? 'met' : 'not met';
}

/**
 * The one-line evidence behind a gesture's verdict: how many notes of that type were
 * judged, how, and how they were timed.
 *
 * This is what makes a report row checkable rather than a shrug. A `PASS` on `flick`
 * beside `judged 0` is a person's inference with nothing behind it, and the report prints
 * `judged 0` so a reader can see that.
 */
export function gestureEvidence(breakdown: TypeBreakdown): string {
  if (breakdown.judged === 0) return 'no note judged';

  const counts = JUDGEMENTS.map(judgement => `${judgement} ${breakdown.counts[judgement]}`).join(' · ');
  return `judged ${breakdown.judged} · ${counts} · mean Δ ${signed(breakdown.meanDeltaMs)}`;
}

/**
 * The plain-text block the tuning session pastes into `docs/gameplay-tuning.md`.
 *
 * One fact per line, keys in a fixed order, no markdown and no tabs — the same shape
 * phase 1's `formatReport` uses, and for the same reason: a document filled from this
 * block can be grepped, and a human transcribing it does not have to parse a table.
 * Each gesture gets exactly one `PASS | FAIL | NOT-RUN` row, and `NOT-RUN` is what an
 * untouched row prints: nothing here is ever green by inference.
 */
export function formatDiagnosticsReport(
  snapshot: DiagnosticsSnapshot,
  context: DiagnosticsContext,
): string {
  const { clock, judgement, frames, sync, calibration, gestures } = snapshot;
  const recorded = gestures.filter(row => row.verdict !== 'not-run').length;
  const criterion = criterionVerdict(snapshot);

  const calibrationLines =
    calibration.taps === 0 && !calibration.active
      ? ['calibration: not run']
      : [
          `calibration: ${(calibration.elapsedMs / 1000).toFixed(1)} s · beat ${ms(calibration.beatMs)} · taps ${calibration.taps} · rejected ${calibration.rejected}`,
          `calibration mean delta: ${signed(calibration.meanDeltaMs)}`,
          `calibration recommended offsetMs: ${
            calibration.recommendedOffsetMs === null ? '—' : calibration.recommendedOffsetMs.toFixed(1)
          }`,
        ];

  return [
    'lyra gameplay diagnostics — report',
    `session: ${context.now.toISOString()}`,
    `song: ${context.songId} · ${context.difficulty}`,
    `stage: ${fmt(context.stageWidth)} × ${fmt(context.stageHeight)}`,
    `clock updates: ${clock.updates} (accepted ${clock.accepted})`,
    `status interval: count ${clock.interval.count} · mean ${ms(clock.interval.mean)} · p50 ${ms(clock.interval.p50)} · p95 ${ms(clock.interval.p95)} · min ${ms(clock.interval.min)} · max ${ms(clock.interval.max)}`,
    `anchor error |ms|: count ${clock.error.count} · p50 ${ms(clock.error.p50)} · p95 ${ms(clock.error.p95)} · max ${ms(clock.error.max)} · mean signed ${signed(clock.meanSignedResidualMs)}`,
    `criterion (p95 ≤ ${CRITERION_P95_MS} ms, max ≤ ${CRITERION_MAX_MS} ms) this session: ${criterion}`,
    `rejected samples: duplicate ${clock.rejected.duplicate} · non-monotone ${clock.rejected['non-monotone']} · backwards ${clock.rejected.backwards} · invalid ${clock.rejected.invalid}`,
    `judged notes: ${judgement.judged} · mean signed delta ${signed(judgement.meanDeltaMs)}`,
    `delta scatter |ms|: p50 ${ms(judgement.scatter.p50)} · p95 ${ms(judgement.scatter.p95)} · max ${ms(judgement.scatter.max)}`,
    `late inputs (note already missed): ${judgement.lateMisses}`,
    `clock sync: renderer lead ${signed(sync.leadMs)} · peak ${signed(sync.peakMs)} · correction ${signed(sync.correctionMs)} · moves ${sync.corrections}`,
    `frames: ${Number.isFinite(frames.fps) ? `${frames.fps.toFixed(1)} fps` : '—'} over ${frames.count} frames (overlay open)`,
    ...calibrationLines,
    '',
    ...gestures.map(row => `${row.type}: ${VERDICT_TEXT[row.verdict]} — ${gestureEvidence(row)}`),
    `recorded: ${recorded} of ${gestures.length}`,
  ].join('\n');
}

/** Integers print as integers; fractional values keep one decimal. Mirrors `app/dev/clock.tsx`. */
function fmt(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
