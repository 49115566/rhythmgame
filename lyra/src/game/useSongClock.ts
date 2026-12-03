/**
 * The audio clock's bridge — phase 3, milestone 2.
 *
 * This is **the only file in the phase that imports React, Reanimated and `expo-audio`
 * together**, and that is its whole justification. `clock.ts` is the model and is
 * deliberately unable to reach any of them; this file owns everything that only means
 * something on a device: the player, the status subscription, the audio session, the
 * shared values the renderer reads, and the teardown.
 *
 * # One model, two readers
 *
 * Decision 2: "Render and judgement read the same anchor." So the anchor lives in three
 * Reanimated shared values — the freshest sample's audio position, its arrival time, and
 * the rate — and both readers derive song time from exactly those numbers:
 *
 * - **The renderer** reads `songTime`, a shared value a `useFrameCallback` writes every
 *   frame from the frame's *own* timestamp. It never touches the JS thread, which is the
 *   point: Skia note positions must not be scheduled behind a judgement.
 * - **The judge** calls `readSongTimeMs()`, which is `clock.timeAt(performance.now())`
 *   on the JS thread, at the moment an input is handled.
 *
 * The two can therefore differ by the extrapolation between the last frame and the last
 * status update — tens of milliseconds at most, and by construction, not by accident.
 *
 * # The worklet restates one formula, on purpose
 *
 * `clock.timeAt` is a method on an object, so it is not callable from a worklet. The
 * frame callback therefore writes out the same affine expression inline:
 *
 * ```
 * audioMs + (timestamp − receivedAtMs) × rate
 * ```
 *
 * with its own monotone clamp, because a worklet cannot share the model's
 * `lastReturnedMs`. **If you change one, change the other.** `clock.ts#timeAt` is the
 * definition; this is its spelling for the UI runtime, and `clock.test.ts` proves the
 * definition while the diagnostic route is what proves the spelling agrees with it.
 *
 * The formula is unchanged by phase 4's `AnchorMode`: the clock publishes an anchor *and*
 * the rate to carry it at, so whether that anchor is the freshest sample (`'freshest'`) or
 * the fitted line evaluated at the freshest arrival (`'fitted'`, the default) the same
 * three shared values and the same expression reproduce it. That is why the milestone
 * needed no edit below this comment.
 *
 * # The frame timestamp is not `performance.now()`
 *
 * `useFrameCallback`'s `frame.timestamp` comes from the UI runtime's own
 * `requestAnimationFrame`; the anchor's `receivedAtMs` comes from JS
 * `performance.now()`. **Whether those two are the same monotonic domain is a device
 * question this file cannot answer** (phase-3 plan, open question 1). If they are not,
 * every extrapolated position is offset by a constant that no JS-side measurement can
 * see — which is exactly why `/dev/clock` prints `frame.timestamp` beside
 * `performance.now()` for a tap, so the offset can be established once, on hardware.
 * `readSongTimeMs` is unaffected: it stays in one domain.
 *
 * # Why the player is created here rather than by `useAudioPlayer`
 *
 * `expo-audio` ships `useAudioPlayer`, which wraps `useReleasingSharedObject` and would
 * release the player for us. This file uses `createAudioPlayer` and owns teardown
 * explicitly instead, for two reasons the milestone states: the hook must hand the
 * `AudioPlayer` back so the caller can drive it (`play`, `pause`, `seekTo`), and
 * `createAudioPlayer` **never releases itself** — the trap phase 1's audio probe
 * documented. Being explicit is what makes the trap visible in the code rather than
 * inherited from a hook's internals.
 *
 * # The caller must mount this after a user gesture
 *
 * iOS will not start an audio session before a gesture touches the app, and phase 1
 * proved that ordering with the ringer switch off. So `useSongClock` assumes the
 * component that calls it is **mounted by a tap** — the same shape as `AudioProbe`'s
 * `StatusPanel`, one level up. That also solves the hook-ordering problem:
 * `useAudioPlayerStatus` cannot be called conditionally, so the player has to exist on
 * the first render of whichever component calls this hook. Mounting a child after the
 * gesture is what makes that true without a conditional hook.
 *
 * # What this file does not do
 *
 * No judgement, no scoring, no pause semantics, no diagnostics formatting. It publishes
 * a clock; the session (milestone 7) decides when that clock is allowed to advance, and
 * `app/dev/clock.tsx` decides what to print about it.
 */

import { useCallback, useEffect, useRef } from 'react';
import { useAudioPlayerStatus, createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';
import { useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { SONGS } from '@/assets/registry';
import type { SongId } from '@/assets/types';
import { AudioAnchorClock, type AudioAnchorClockState, type ClockRejectionKind } from '@/game/clock';
import {
  CLOCK_SYNC_INTERVAL_MS,
  EMPTY_CLOCK_SYNC,
  applyClockCorrection,
  nextClockSync,
  type ClockSyncState,
} from '@/game/clockSync';

/**
 * Requested status cadence, in ms — the phase-1 measurement, not the package default.
 *
 * `expo-audio` defaults to 500 ms, so it must be set. Phase 1's audio probe requested
 * 100 and measured ~32.6 ms on an iPhone 13 (`docs/device-testing.md` §8): the platform
 * clamps to its own cadence, a dense tick stream rather than the sparse one the plan
 * feared. Asking for the same 100 keeps this hook feeding the clock at the cadence the
 * clock was designed against, and keeps the route's distribution comparable with the
 * number phase 1 recorded.
 *
 * It is now the **default** for `UseSongClockOptions.updateIntervalMs` rather than the only
 * value this hook can request: phase 4's milestone 6 makes the cadence measurable by
 * letting a diagnostic ask for a different one. The value itself and its justification are
 * unchanged, and `game.tsx` passes nothing, so the game still requests 100 ms and
 * `gameplay-tuning.md` §7's row stays true.
 */
export const UPDATE_INTERVAL_MS = 100;

/**
 * One status update as the clock saw it.
 *
 * Handed to the caller's optional `onIngest` so a diagnostic can accumulate a
 * distribution **without duplicating the ingest order** — which matters, because the
 * anchor error is a *prediction residual* and is meaningless if computed after the
 * ingest (see `residualMs`).
 */
export type ClockIngestObservation = {
  /** `status.currentTime * 1000` — the platform's reported position, in ms. */
  readonly audioMs: number;
  /** `performance.now()` when the status object arrived. */
  readonly receivedAtMs: number;
  /** Arrival-time gap since the previous observation, in ms; `NaN` for the first. */
  readonly intervalMs: number;
  /**
   * **The anchor error, measured honestly.**
   *
   * `audioMs − clock.timeAt(receivedAtMs)` evaluated against the **previous** anchor,
   * before this sample is ingested: how far the clock's extrapolation had drifted from
   * the position the platform just reported.
   *
   * Comparing the freshest sample with `timeAt` *after* ingesting would be identically
   * zero — the anchor *is* that sample — and would look like a perfect clock. Decision 2
   * asks for "the error between the frame extrapolation and the freshest audio sample",
   * which is this residual. `NaN` for the first observation, which has nothing to
   * predict from.
   */
  readonly residualMs: number;
  readonly accepted: boolean;
  readonly rejection: ClockRejectionKind | null;
};

/**
 * One reconciliation beat, as the sync decided it.
 *
 * Deliberately **structural** rather than an import of `clockSync.ts#ClockSyncState`: the overlay
 * prints these three numbers, and a caller that wanted to log them should not have to know the
 * module's field names. The state's own `excessMs` is renamed `leadMs` here because that is the
 * reading — and because the sign is the finding, not an internal detail.
 */
export type ClockSyncObservation = {
  /** The measured gap, signed: positive means the picture leads the audio, ms. */
  readonly leadMs: number;
  /** The correction now being applied to the picture, ms. */
  readonly correctionMs: number;
  /** How long the current excess has been held, ms — `0` when the readers agree. */
  readonly heldMs: number;
};

export type UseSongClockOptions = {
  /**
   * Called once per status update, on the JS thread, **before** the sample is ingested
   * when `residualMs` is computed. Must be cheap: this runs at the status cadence, and an
   * expensive callback perturbs the stream it is measuring.
   */
  readonly onIngest?: (observation: ClockIngestObservation) => void;
  /**
   * Called once per reconciliation beat, with what the sync measured and what it decided.
   *
   * The same out-of-band door `onIngest` is, for the same reason: the diagnostics overlay needs the
   * gap between the two readers, and this hook is the only place both are held at one instant. An
   * observer rather than a second measurement in the route, so the number the overlay prints is the
   * number the correction was computed from — two readings of one quantity that could disagree is
   * exactly the kind of "measurement" this repository refuses.
   *
   * Must be cheap: it runs four times a second on the JS thread.
   */
  readonly onSync?: (observation: ClockSyncObservation) => void;
  /**
   * The status cadence to request from `expo-audio`, in ms. Defaults to
   * `UPDATE_INTERVAL_MS` (100), which is unchanged.
   *
   * This exists so a diagnostic can measure whether the cadence the criterion is scored
   * at was ever justified — phase 4's milestone 6 — by playing the same song at 100 ms and
   * then at 33 ms and printing both distributions. `game.tsx` does not pass it, so the
   * game keeps the phase-1 value.
   *
   * **Read once, at the first render.** The player is created behind a ref guard so that a
   * re-render (every status update is one) does not create a second native player, and
   * `updateInterval` is fixed when that player is created. Changing this option on a
   * mounted component therefore has no effect: **it requires a remount**, which is exactly
   * what the compare route does — one segment, one remount, one cadence.
   *
   * A value that is not a finite number at least 1 falls back to `UPDATE_INTERVAL_MS`
   * rather than being handed to the native player, where a `NaN` interval would mean "no
   * status updates" and read on screen as a stalled clock.
   */
  readonly updateIntervalMs?: number;
};

/**
 * A usable status interval, or the default.
 *
 * One normalisation for both the default and a caller-supplied value, so the number the
 * route prints as *requested* is the number the player was actually given.
 */
function normaliseUpdateInterval(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value >= 1 ? value : UPDATE_INTERVAL_MS;
}

/** What `useSongClock` publishes. */
export type SongClock = {
  /** The live player. The caller drives transport; this hook does not auto-play. */
  readonly player: AudioPlayer;
  /**
   * Song position in ms, written every frame from the frame's own timestamp.
   *
   * The renderer's input. Never write to it from JS.
   */
  readonly songTime: SharedValue<number>;
  /**
   * The judge's read of the same clock: `clock.timeAt(performance.now())`, floored at 0.
   *
   * A function rather than a value so a caller gets the position at the moment it asks,
   * not at the moment React last rendered.
   */
  readonly readSongTimeMs: () => number;
  /**
   * The same clock, asked about an arbitrary `performance.now()`-domain instant.
   *
   * This is what the input layer needs: a touch carries its own instant (its native
   * timestamp converted into `performance.now()`'s domain by `@/input/mapping`), and
   * judging at that instant rather than at handler entry is what makes a late handler
   * harmless (decision 2). `clock.timeAt` is monotone, so a touch older than the last
   * query cannot move time backwards.
   *
   * Floored at 0 for the same reason `readSongTimeMs` is: a negative song position is
   * never meaningful, and the clock's own high-water mark would otherwise be seeded
   * below zero.
   */
  readonly readSongTimeAt: (performanceMs: number) => number;
  /** The live status object, so a caller can show transport state. */
  readonly status: AudioStatus;
  /**
   * A snapshot of the model's own state, taken during render.
   *
   * **A snapshot, not a subscription.** `degraded` is time-based and no event fires for
   * it, so a caller that needs it fresh must re-render — `/dev/clock` does, on a 4 Hz
   * tick. Reading it is cheap; presenting it as live when it is a render behind would
   * not be.
   */
  readonly clockState: AudioAnchorClockState;
  /**
   * Freeze the renderer until a status sample newer than this instant lands.
   *
   * Called on resume, and it is the other half of the pause rule: while the player was
   * paused no samples arrived, so the anchor is frozen at the pause instant while
   * `frame.timestamp` keeps running. Ungated, the worklet's *next* frame would extrapolate
   * the whole pause in one step, and because `songTime` is monotone the renderer could
   * never come back — notes would sit a pause-length further down the lanes than the
   * audio for the rest of the song.
   *
   * So the worklet stops writing until the ingest effect accepts a fresh sample, at which
   * point the anchor values have already been rewritten and the expression is correct
   * again. In practice the gate is held for one status interval — the re-acquisition
   * window the pause rule describes.
   */
  readonly awaitFreshAnchor: () => void;
  /**
   * How far the renderer is currently being brought back toward the judge, in ms — the live value
   * `clockSync.ts` decided, for the diagnostics overlay.
   *
   * **Read-only for a caller.** It is written by the reconciliation effect inside this hook and
   * read by the frame worklet; nothing outside should assign to it, or the picture and the decision
   * would have two owners. Zero on an undisturbed run, so the diagnostics number doubles as
   * "did the fix do anything on this device".
   */
  readonly clockCorrectionMs: SharedValue<number>;
};

/**
 * Wrap the audio clock in a player and publish it to both readers.
 *
 * Mount the component that calls this **after** the priming gesture. See the file header
 * for why, and for the domain caveat on the frame timestamp.
 */
export function useSongClock(songId: SongId, options: UseSongClockOptions = {}): SongClock {
  /*
   * The player is created during the first render, not in an effect, because
   * `useAudioPlayerStatus(player)` below is unconditional and therefore needs a player on
   * that very render. The ref guard is what makes a *re-render* (which is the common case
   * — every status update is one) reuse the same native player instead of creating a
   * second one and leaking the first.
   *
   * A remount creates a new player and the effect below releases the old one. There is no
   * `<StrictMode>` in `app/_layout.tsx`, which is what keeps React's dev double-invoke
   * from making the first player a leak; `expo-audio`'s own `useAudioPlayer` avoids the
   * question entirely by using `useReleasingSharedObject`, and that is the swap to make if
   * StrictMode is ever turned on here.
   */
  const playerRef = useRef<AudioPlayer | null>(null);
  if (playerRef.current === null) {
    /*
     * The requested cadence is fixed here, on the first render, and never again — see
     * `updateIntervalMs` on `UseSongClockOptions` for why a change requires a remount.
     */
    playerRef.current = createAudioPlayer(SONGS[songId].audio, {
      updateInterval: normaliseUpdateInterval(options.updateIntervalMs),
    });
  }
  const player = playerRef.current;

  /*
   * One clock per mount, created the same way and for the same reason. `reset()` is
   * therefore never needed here: a new mount starts from a clean model, and a `reset`
   * that a caller could invoke mid-mount would be a second source of truth about where
   * the song is.
   */
  const clockRef = useRef<AudioAnchorClock | null>(null);
  if (clockRef.current === null) clockRef.current = new AudioAnchorClock();
  const clock = clockRef.current;

  /**
   * The three shared values decision 2 describes: the anchor's audio position, the anchor's
   * arrival time, and the rate. `songTime` is the output; these are the inputs the worklet
   * needs and nothing else.
   */
  const anchorAudioMs = useSharedValue(Number.NaN);
  const anchorReceivedAtMs = useSharedValue(Number.NaN);
  const rate = useSharedValue(1);
  const songTime = useSharedValue(0);

  /**
   * How far the renderer is being brought back toward the judge, in ms — written from JS, read by
   * the frame worklet.
   *
   * The two readers of this clock legitimately sample the same anchor at different instants, and
   * `songTime` is monotone, so a forward error can never be given back: one bad frame or one
   * accepted outlier in the fitted anchor leaves the picture permanently ahead of the audio, which
   * is what makes a note look hittable and refuse to be hit. `clockSync.ts` decides the correction
   * (bounded, hysteretic, so it cannot chase noise); this value is where the route publishes it and
   * the worklet reads it. Zero until the route measures a gap worth closing, so an undisturbed run
   * is bit-for-bit the picture it was.
   */
  const clockCorrectionMs = useSharedValue(0);

  /**
   * The re-acquisition gate, in `performance.now()`'s domain.
   *
   * The worklet refuses to write while the anchor it holds arrived at or before this
   * instant — i.e. while the anchor predates a resume. `-Infinity` at mount, so the very
   * first sample opens it. See `awaitFreshAnchor` for why the gate has to exist at all.
   *
   * It is cleared **by the data**, not by a timer: the ingest effect rewrites the anchor
   * shared values from every accepted sample, so the first sample after a resume makes
   * `anchorReceivedAtMs > anchorGateMs` true and the writes resume. No second code path,
   * and no way for the gate to be left closed by a missed callback.
   */
  const anchorGateMs = useSharedValue(Number.NEGATIVE_INFINITY);

  /*
   * The caller's observer is held in a ref so a new callback on every render does not
   * tear down and re-create the status subscription — which would drop status updates
   * (and therefore clock samples) every time the route re-rendered at 4 Hz.
   */
  const onIngestRef = useRef(options.onIngest);
  onIngestRef.current = options.onIngest;

  const status = useAudioPlayerStatus(player);

  /*
   * The audio session. `playsInSilentMode` and `interruptionMode` are both set explicitly
   * rather than inherited: phase 1 proved audibility with the physical ringer switch off
   * using exactly these two values, and a default flip in a future `expo-audio` must not
   * be able to silently invalidate that. `doNotMix` is the transient-exclusive session a
   * game wants; `mixWithOthers` is the package default and would let another app's audio
   * play over the song during judgement.
   *
   * Applied here rather than in the route because the session belongs to the player, and
   * this hook owns the player. The component is mounted by a tap, so the gesture iOS
   * requires has already happened.
   *
   * A failure is warned rather than thrown: the route's readouts (`playing`,
   * `currentTime` advancing) are what the person actually observes, and a red box over a
   * diagnostic screen would cost the measurement this milestone exists to make.
   */
  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' }).catch((error: unknown) => {
      console.warn('[lyra] setAudioModeAsync failed; audio may be inaudible under the ringer switch', error);
    });
  }, []);

  /*
   * Teardown. `createAudioPlayer` never releases itself, so this is the only thing that
   * frees the native player and its audio session; without it every visit to a gameplay
   * or diagnostic route would leak one. Wrapped like `AudioProbe`'s because a native
   * media-services reset can have released the player already, and a throw in a cleanup
   * would take the unmount with it.
   */
  useEffect(() => {
    const created = player;
    return () => {
      try {
        created.remove();
      } catch {
        // Already released (e.g. teardown raced a native media-services reset).
      }
    };
  }, [player]);

  /*
   * Feeding the model. One status object per update, so this effect runs once per update;
   * the `ingest` calls do not re-trigger it because the dependency is unchanged — the same
   * shape (and the same reason) as `AudioProbe`'s interval measurement.
   *
   * The residual is computed **before** the ingest, against the previous anchor. That
   * ordering is the measurement: afterwards the anchor *is* this sample and the residual
   * is zero by construction.
   */
  const previousReceivedAtRef = useRef<number | null>(null);

  useEffect(() => {
    /*
     * Only while the player is actually playing. A paused or not-yet-loaded player reports
     * a *constant* `currentTime`, and feeding the model a flat line would bend the fitted
     * rate toward the clamp and extrapolate a paused song forward at 0.98×. Silence in the
     * stream is the honest input: the clock then reports `degraded`, which is exactly the
     * state decision 2 asks to be visible rather than plausible.
     *
     * The previous arrival time is cleared at the same time, so the first update after a
     * pause does not report the whole pause as one status interval — that sample would be
     * a real number and a meaningless one, and it would drag the route's mean and max.
     */
    if (!status.playing) {
      previousReceivedAtRef.current = null;
      return;
    }

    const receivedAtMs = performance.now();
    const audioMs = status.currentTime * 1000;
    if (!Number.isFinite(audioMs)) return;

    const previousReceivedAt = previousReceivedAtRef.current;
    previousReceivedAtRef.current = receivedAtMs;

    const hasPreviousAnchor = clock.state().anchor !== null;
    const residualMs = hasPreviousAnchor ? audioMs - clock.timeAt(receivedAtMs) : Number.NaN;
    const intervalMs = previousReceivedAt === null ? Number.NaN : receivedAtMs - previousReceivedAt;

    const result = clock.ingest({ audioMs, receivedAtMs });
    const state = clock.state(receivedAtMs);

    /*
     * Publish the anchor, whatever it is. A rejected sample leaves the previous anchor in
     * place — that is what makes a backwards jump or a duplicate invisible to the renderer
     * — so writing the *state's* anchor (rather than this sample) is what keeps the
     * shared values and the model from disagreeing.
     */
    if (state.anchor !== null) {
      anchorAudioMs.value = state.anchor.audioMs;
      anchorReceivedAtMs.value = state.anchor.receivedAtMs;
      rate.value = state.rate;
    }

    onIngestRef.current?.({
      audioMs,
      receivedAtMs,
      intervalMs,
      residualMs,
      accepted: result.accepted,
      rejection: result.rejection,
    });
  }, [anchorAudioMs, anchorReceivedAtMs, clock, rate, status]);

  /*
   * The renderer's clock: one frame, one affine expression, one monotone clamp.
   *
   * `frame.timestamp` rather than `performance.now()`: the timestamp is the UI runtime's
   * own clock for the frame being drawn, so it is strictly better than asking for "now"
   * inside the worklet (and `performance.now()`'s availability in a worklet is
   * version-dependent — decision 2 avoids depending on it).
   *
   * The expression is `clock.ts#timeAt` restated, because a worklet cannot call a method
   * on a JS object. The clamp is the same monotone rule: the published value never
   * decreases, so a stale anchor or an out-of-order frame cannot make a note jump
   * backwards. See the file header — change one, change the other.
   *
   * # It is gated on playback, and milestone 7 made that load-bearing
   *
   * The anchor is a *frozen pair* while the player is paused — no status samples arrive, so
   * nothing rewrites `anchorAudioMs`/`anchorReceivedAtMs` — while `frame.timestamp` keeps
   * growing. An ungated worklet therefore extrapolates the whole pause into `songTime`, and
   * because the write is monotone the renderer can never come back: pause for ten seconds
   * and, on resume, the notes are ten seconds further down the lanes than the audio, which
   * reads as "the song skipped". Milestone 6 paused only on an interruption; milestone 7
   * makes pause a control the player uses, so the gate is what keeps the picture honest.
   *
   * `playing` is a shared value rather than a closure because a worklet cannot see React
   * state, and writing it per status update costs nothing. When playback resumes the
   * expression restarts from the same anchor, and the first fresh sample re-anchors it —
   * which is the 250 ms re-acquisition the pause rule describes.
   */
  const playing = useSharedValue(false);
  playing.value = status.playing;

  useFrameCallback(frame => {
    'worklet';
    if (!playing.value) return;
    const audio = anchorAudioMs.value;
    const receivedAt = anchorReceivedAtMs.value;
    if (!Number.isFinite(audio) || !Number.isFinite(receivedAt)) return;
    // Held across a resume: this anchor arrived before it, so extrapolating from it would
    // charge the renderer for the whole pause. See `awaitFreshAnchor`.
    if (receivedAt <= anchorGateMs.value) return;

    // clock.ts#timeAt: anchor.audioMs + (now − anchor.receivedAtMs) × rate
    const computed = audio + (frame.timestamp - receivedAt) * rate.value;

    /*
     * The reconciliation, and it is the last thing that happens for a reason.
     *
     * `computed` is this clock's own projection and is what judgement's sibling reader is
     * calibrated against; the correction is a **display-only** adjustment toward the judge, decided
     * by `clockSync.ts` on the JS side from a measured gap. `applyClockCorrection` carries the same
     * monotone clamp the line below always had, so a correction can slow the picture down but can
     * never rewind a note — which is what makes it safe to apply to a value Skia has already drawn.
     *
     * With no measured gap the correction is 0 and this is the identical expression as before, so
     * an undisturbed run draws exactly the picture it always did.
     */
    const corrected = applyClockCorrection(computed, songTime.value, clockCorrectionMs.value);
    if (corrected > songTime.value) songTime.value = corrected;
  }, true);

  /*
   * The judge's clock. In `performance.now()`'s domain — the same domain the anchor was
   * written from — so this read carries no cross-domain assumption at all, unlike the
   * worklet's. Floored at 0 because a negative song position is never meaningful and the
   * clock's own high-water mark would otherwise be seeded below zero.
   */
  const readSongTimeMs = useCallback(() => Math.max(0, clock.timeAt(performance.now())), [clock]);

  /*
   * The same read, for an instant the caller already has. The input layer converts a
   * touch's native timestamp into `performance.now()`'s domain and asks for the song
   * position *there*; judging at handler entry instead would charge every touch the
   * JS thread's latency, which is exactly the error decision 2's conversion removes.
   *
   * **`sampleAt`, not `timeAt`** — and this is load-bearing rather than a detail. A touch's
   * instant is by construction *older* than the tick's most recent `timeAt` call, which
   * raises the monotone high-water mark; asking `timeAt` about an instant in the past
   * therefore returns the newest frame's position and silently throws the touch-instant
   * correction away. The whole input path is built on that correction, so it asks the
   * model the question the clamp made unanswerable. See `clock.ts`'s header.
   */
  const readSongTimeAt = useCallback(
    (performanceMs: number) =>
      Math.max(0, clock.sampleAt(Number.isFinite(performanceMs) ? performanceMs : performance.now())),
    [clock],
  );

  /**
   * Close the renderer's gate until a sample newer than `performance.now()` arrives.
   *
   * Written from JS into a shared value the worklet reads: the whole point is to stop a
   * worklet write, so the flag has to live where the worklet can see it. Nothing else is
   * reset — the model's anchor, its fitted rate and its samples are all intact, and the
   * first fresh status update re-anchors them.
   */
  const awaitFreshAnchor = useCallback(() => {
    anchorGateMs.value = performance.now();
  }, [anchorGateMs]);

  /*
   * The reconciliation: measure the gap between the two readers, and publish a bounded correction.
   *
   * # Why it has to live here
   *
   * This hook is the only place that holds both readers — the renderer's shared value and the
   * judge's `readSongTimeMs` — so it is the only place the gap between them can be measured at all.
   * `clockSync.ts` owns the decision (and is Node-testable because of it); this effect owns the
   * cadence and the shared value, which is the same split `countdown.ts` and the route already use.
   *
   * # Why a timer rather than the frame loop
   *
   * The point of the worklet is that it never waits on the JS thread, so the measurement cannot ride
   * on a frame callback without defeating itself. A quarter-second timer is the cadence
   * `countdown.ts#STALL_PAUSE_MS` and the diagnostics overlay already use, and it is the right one:
   * the correction is deliberately slow, so a smoother stream of measurements would buy nothing.
   *
   * `elapsedMs` is the real wall-clock interval, not the timer's period — a blocked JS thread makes
   * the beat late, and charging the hold time for the beat it missed would let a stall manufacture
   * a persistence that never happened.
   *
   * A pause stops the measurement rather than feeding it: while paused the renderer is gated and
   * its value is frozen by design, so a gap measured then is not evidence about anything.
   */
  const syncStateRef = useRef<ClockSyncState>(EMPTY_CLOCK_SYNC);
  /*
   * The observer is held in a ref for the reason `onIngestRef` is: a fresh callback every render
   * would tear down and rebuild the reconciliation interval, which also restarts its `previous`
   * instant and would make a hold time unmeasurable.
   */
  const onSyncRef = useRef(options.onSync);
  onSyncRef.current = options.onSync;

  useEffect(() => {
    let previous = performance.now();
    const handle = setInterval(() => {
      const now = performance.now();
      const elapsedMs = now - previous;
      previous = now;

      if (!status.playing) return;
      const rendererMs = songTime.value;
      const judgeMs = Math.max(0, clock.timeAt(now));
      const next = nextClockSync(syncStateRef.current, { rendererMs, judgeMs, elapsedMs });

      // The observer sees every beat, not only the ones that moved the correction: "the gap never
      // occurred" and "the gap occurred and was closed" are different readings, and an observer
      // fed only on change could not tell the first from the third.
      onSyncRef.current?.({ leadMs: next.excessMs, correctionMs: next.correctionMs, heldMs: next.heldMs });

      if (next === syncStateRef.current) return;

      syncStateRef.current = next;
      // Written from JS *into* the value the worklet reads, which is the same direction
      // `awaitFreshAnchor` uses and for the same reason: the worklet cannot be asked to read it.
      clockCorrectionMs.value = next.correctionMs;
    }, CLOCK_SYNC_INTERVAL_MS);
    return () => clearInterval(handle);
  }, [clock, clockCorrectionMs, songTime, status.playing]);

  /*
   * A render-time snapshot. `performance.now()` here is deliberate: `degraded` and
   * `anchorAgeMs` are *ages*, and an age computed from a remembered instant would report a
   * clock that looks younger than it is.
   *
   * Deliberately **not** memoised on `nowMs`: that value changes every render, so a memo
   * keyed on it would recompute every time and only make the intent confusing. The
   * freshness that matters is "as of this render", which is what the header's "snapshot,
   * not a subscription" means.
   */
  const clockState = clock.state(performance.now());

  return {
    player,
    songTime,
    readSongTimeMs,
    readSongTimeAt,
    status,
    clockState,
    awaitFreshAnchor,
    clockCorrectionMs,
  };
}
