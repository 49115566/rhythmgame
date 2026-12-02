import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';

import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { colors, fonts, type as typography } from '@/ui/theme';
import { DEFAULT_ANCHOR_MODE, EMPTY_DISTRIBUTION, summarise, type DistributionSummary } from '@/game/clock';
import type { AudioAnchorClockState, ClockRejectionKind } from '@/game/clock';
import { UPDATE_INTERVAL_MS, useSongClock, type ClockIngestObservation } from '@/game/useSongClock';

/**
 * `/dev/clock` — the audio clock's distribution measurement. Phase 3, milestone 2.
 *
 * # The gap this closes
 *
 * `docs/device-testing.md` §8 records a *point* measurement: one status-update interval
 * of 32.6 ms on an iPhone 13, against a requested 100. That is enough to design against a
 * ~30 ms cadence and not enough to size a tolerance — the document says so in as many
 * words. This route plays a real song through the real clock and prints the
 * **distribution**, so the numbers phase 3 commits in `gameplay-tuning.md` come from a
 * series rather than from one lucky tick.
 *
 * # Two distributions, and the second one is the interesting one
 *
 * 1. **Status interval** — how often `expo-audio` actually reports, in
 *    `performance.now()`'s domain. This is §8's number, made a distribution.
 * 2. **Anchor error** — the *prediction residual*: how far the clock's extrapolation had
 *    drifted from the position the platform next reported. Decision 2's retirement
 *    criterion (p95 ≤ 12 ms, max ≤ 30 ms) is about exactly this quantity.
 *
 * ## The residual is computed before the ingest, and that is not a detail
 *
 * The freshest sample *is* the anchor, so `sample.audioMs − timeAt(sample.receivedAtMs)`
 * evaluated **after** ingesting is identically zero. It looks like a perfect clock and
 * measures nothing. The honest number is the residual against the **previous** anchor —
 * the clock's prediction error, which is what "the error between the frame extrapolation
 * and the freshest audio sample" means. It is computed in that order in
 * `useSongClock`'s ingest effect; **if a later change moves it after the ingest, this
 * screen starts reporting zeros and the milestone's number becomes fiction.**
 *
 * # The two clock domains, which no JS-side number can see
 *
 * The anchor is written from the JS thread in `performance.now()`'s domain and
 * extrapolated in the worklet from `frame.timestamp`, the UI runtime's own rAF clock.
 * If those are different domains, every drawn position is offset by a constant — and the
 * residual above **cannot detect it**, because it never compares a frame timestamp with a
 * JS timestamp. So this screen prints, side by side:
 *
 * - **frame domain** — the last `songTime` the worklet published;
 * - **JS domain** — `readSongTimeMs()` at the same moment;
 * - **tap** — `nativeEvent.timestamp` beside `performance.now()`, so the touch domain can
 *   be related once too (phase-3 plan decision 2).
 *
 * A constant disagreement is a decision for milestone 9 (open question 1), not a bug this
 * screen can fix; its job is to make the disagreement visible.
 *
 * # The screen must not perturb what it measures
 *
 * Status updates arrive ~31 times a second. Re-rendering on each one would put the
 * measurement of a 32 ms cadence inside a React render loop, so the on-screen numbers are
 * snapshotted at **4 Hz** while the sample arrays accumulate at full rate in refs.
 * `degraded` is time-based and fires no event, so the same 4 Hz tick reads it from the
 * clock's own state rather than waiting for a status update that may never come.
 *
 * # What this route does not claim
 *
 * It prints this run's numbers. It does not write them into `gameplay-tuning.md`, and it
 * does not declare the risk retired — reading a full song's distribution and scoring it
 * against the criterion is milestone 9's session. The Copy button exists so that number
 * can leave the phone; the block is one fact per line, greppable, and says `not met` /
 * `met` against the criterion for *this run* only.
 */

/** Print resolution for the on-screen readouts. 4 Hz, per the header. */
const SNAPSHOT_INTERVAL_MS = 250;

/** The song played. Neon Skyline (milestone 3) — a real 50 s track, the reference chart. */
const SONG_ID = 'neon-skyline';

/** Decision 2's retirement criterion, printed beside the measured numbers. */
const CRITERION_P95_MS = 12;
const CRITERION_MAX_MS = 30;

/**
 * The cadence comparison — phase 4, milestone 6.
 *
 * Two segments, run one after the other, each a **remount** at its own `updateInterval`.
 * Sequential because two players cannot run at once (`interruptionMode: 'doNotMix'`) and a
 * remount because `useSongClock` fixes the interval when it creates the player; together
 * those make the two distributions cleanly separated rather than interleaved.
 *
 * 40 s each: 80 s total, and each segment starts a fresh player from 0, so both fit
 * comfortably inside the 51.4 s track with margin for load. The first cadence is phase 3's
 * own 100 ms (so its row is comparable with §3.2's recorded attempt 1); the second is
 * 33 ms, which is roughly the cadence phase 1 measured the platform actually delivering
 * when it was asked for 100.
 *
 * **The requested interval is printed per row, not assumed.** If the platform clamps 33 ms
 * to something else, the delivered interval distribution beside it is the finding, and the
 * report says what was asked so the two can be compared honestly.
 */
const COMPARE_SEGMENTS = [
  { updateIntervalMs: 100, durationMs: 40_000 },
  { updateIntervalMs: 33, durationMs: 40_000 },
] as const;

/** The status-interval window is unbounded: a distribution wants every sample, not a roll. */
type Accumulator = {
  intervals: number[];
  /** Signed prediction residuals, in ms. Magnitudes are derived for the distribution. */
  residuals: number[];
  accepted: number;
  rejected: Record<ClockRejectionKind, number>;
  updates: number;
};

function emptyAccumulator(): Accumulator {
  return {
    intervals: [],
    residuals: [],
    accepted: 0,
    rejected: { invalid: 0, duplicate: 0, 'non-monotone': 0, backwards: 0 },
    updates: 0,
  };
}

/**
 * Everything a distribution panel needs, whether it came from the live session or from a
 * finished compare segment. Split out from `Snapshot` so the two modes cannot drift into
 * printing different quantities under the same headings — the compare run's rows are the
 * whole point of the exercise, and a panel that showed something else for a segment would
 * make the two rows incomparable.
 */
type DistributionView = {
  interval: DistributionSummary;
  error: DistributionSummary;
  meanSignedErrorMs: number;
  accepted: number;
  rejected: Record<ClockRejectionKind, number>;
  updates: number;
  clockState: AudioAnchorClockState | null;
};

/** Everything the screen renders, refreshed at 4 Hz from the refs. */
type Snapshot = DistributionView & {
  /** The last position the worklet published, i.e. the frame-timestamp domain. */
  frameDomainMs: number | null;
  /** The JS-thread read at snapshot time, i.e. the `performance.now()` domain. */
  jsDomainMs: number | null;
};

const EMPTY_DISTRIBUTION_VIEW: DistributionView = {
  interval: EMPTY_DISTRIBUTION,
  error: EMPTY_DISTRIBUTION,
  meanSignedErrorMs: Number.NaN,
  accepted: 0,
  rejected: { invalid: 0, duplicate: 0, 'non-monotone': 0, backwards: 0 },
  updates: 0,
  clockState: null,
};

const EMPTY_SNAPSHOT: Snapshot = {
  ...EMPTY_DISTRIBUTION_VIEW,
  frameDomainMs: null,
  jsDomainMs: null,
};

/**
 * One finished compare segment.
 *
 * `aborted` is a first-class state rather than a missing distribution: a segment cut short
 * by Stop must print as `aborted`, never as a partial distribution dressed up as a result.
 * Averaging the first two seconds of a 40 s segment into the comparison would be a number
 * that looks like the others and means something else.
 */
type SegmentResult = DistributionView & {
  /** 1-based, so the report's "segment 1" is this number. */
  readonly index: number;
  /** What was **requested** — not what was delivered. The delivered distribution is `interval`. */
  readonly updateIntervalMs: number;
  readonly aborted: boolean;
};

/**
 * Reduce an accumulator to the quantities a panel or a report row prints.
 *
 * Shared by `ClockSession`'s 4 Hz tick and by a compare segment's finalise, deliberately:
 * the residual is taken as a **magnitude** here, in one place, because the criterion is
 * about how far off the clock was, not in which direction. The signed mean is kept
 * separately, since a systematic sign is output latency rather than jitter.
 */
function distributionFrom(accumulator: Accumulator): Omit<DistributionView, 'clockState'> {
  const residuals = accumulator.residuals;
  const meanSigned =
    residuals.length === 0 ? Number.NaN : residuals.reduce((total, value) => total + value, 0) / residuals.length;

  return {
    interval: summarise(accumulator.intervals),
    error: summarise(residuals.map(value => Math.abs(value))),
    meanSignedErrorMs: meanSigned,
    accepted: accumulator.accepted,
    rejected: { ...accumulator.rejected },
    updates: accumulator.updates,
  };
}

/** A tap, kept so the two timestamp domains can be related once. */
type TapProbe = {
  nativeTimestampMs: number;
  performanceNowMs: number;
  /**
   * `nativeEvent.timestamp − performance.now()`.
   *
   * This is the conversion constant decision 2 says to measure on the device **if** the
   * two domains share a zero. If they do not, this number is the constant offset every
   * bridged input would need — which is a decision for milestone 9 (open question 1),
   * not something this screen can decide. Printed with its sign for that reason.
   */
  offsetMs: number;
};

export type ClockDiagnosticProps = {
  metrics: StageMetrics;
};

/**
 * The route itself. Phase 3, milestone 9.
 *
 * # Why this was missing, and why nothing caught it
 *
 * Milestone 2 wrote `ClockDiagnostic` as a **component** and `/dev/clock` as prose, but never a
 * default export — so expo-router had nothing to render for `/dev/clock`. `expo export` does not
 * fail on that (a file with no default export is simply not registered as a route), and
 * `/dev/clock` was reached by typing a URL, which nobody did in this worktree. The consequence was
 * the worst one available: the tuning session's **first and cheapest** step — the clock
 * distribution that decides whether the phase can be called green at all — opened onto nothing.
 *
 * The wrapper is the same one every other route uses: `DesignStage` must be the root element of a
 * screen because it measures the window itself, so the route cannot hand the component a
 * pre-built stage. `ClockDiagnostic` keeps its own props and stays a plain component.
 */
export default function ClockRoute() {
  return (
    <DesignStage>
      {metrics => (
        <View style={styles.route}>
          <ClockDiagnostic metrics={metrics} />
          {/*
           * The way out. `_layout.tsx` hides every header, so a route with no button of its own
           * is a room with no door — and this screen is *first* in the milestone-9 session, so a
           * person would be stuck here before measuring anything. Pinning it to the corner rather
           * than into the two-column layout keeps it clear of the transport buttons.
           */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to the start screen"
            onPress={() => router.replace('/')}
            style={({ pressed }) => [styles.back, pressed && styles.buttonPressed]}>
            <Text style={styles.backText}>‹ start</Text>
          </Pressable>
        </View>
      )}
    </DesignStage>
  );
}

export function ClockDiagnostic({ metrics }: ClockDiagnosticProps) {
  /**
   * `null` until the priming tap. The component that calls `useSongClock` mounts only
   * after it, so nothing audio-related exists before the user gesture — the ordering
   * phase 1 proved with the ringer switch off — and `useAudioPlayerStatus` can be called
   * unconditionally inside that component.
   */
  const [armed, setArmed] = useState(false);
  const [generation, setGeneration] = useState(0);
  /**
   * Which measurement the next tap starts. Switching the mode does not disturb a run in
   * progress by itself; the mode is read when a session is mounted, and the mount is what
   * arms it, so a person changing their mind before tapping gets the mode they last chose.
   */
  const [mode, setMode] = useState<'single' | 'compare'>('single');

  const prime = useCallback(() => {
    setArmed(true);
    setGeneration(previous => previous + 1);
  }, []);

  const restart = useCallback(() => {
    // A new generation remounts the session, which releases the player and starts a fresh
    // clock — the only reset path that cannot leave two models disagreeing.
    setGeneration(previous => previous + 1);
  }, []);

  const stop = useCallback(() => {
    setArmed(false);
  }, []);

  return (
    <View style={styles.content}>
      {armed ? (
        mode === 'compare' ? (
          <CompareSession key={generation} metrics={metrics} onStop={stop} onRestart={restart} />
        ) : (
          <ClockSession key={generation} metrics={metrics} onRestart={restart} onStop={stop} />
        )
      ) : (
        <Idle metrics={metrics} onPrime={prime} mode={mode} onMode={setMode} />
      )}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Before the gesture                                                         */
/* -------------------------------------------------------------------------- */

function Idle({
  metrics,
  onPrime,
  mode,
  onMode,
}: {
  metrics: StageMetrics;
  onPrime: () => void;
  mode: 'single' | 'compare';
  onMode: (next: 'single' | 'compare') => void;
}) {
  return (
    <>
      <View style={styles.column}>
        <Text style={styles.title}>Audio clock</Text>
        <Text style={styles.subtitle}>
          milestone 6 · distribution measurement · mode {DEFAULT_ANCHOR_MODE} · stage {fmt(metrics.stageWidth)} × {fmt(metrics.stageHeight)}
        </Text>

        <View style={styles.noteCard}>
          <Text style={styles.noteLabel}>what this measures</Text>
          <Text style={styles.noteText}>
            The status-update interval and the clock’s prediction error, as distributions rather than
            one sample. Phase 1 recorded a single 32.6 ms tick; this is the series behind it.
          </Text>
        </View>

        <View style={styles.noteCard}>
          <Text style={styles.noteLabel}>mode</Text>
          <View style={styles.buttonRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Single measurement at 100 ms"
              accessibilityState={{ selected: mode === 'single' }}
              onPress={() => onMode('single')}
              style={({ pressed }) => [
                styles.button,
                mode === 'single' ? null : styles.buttonSecondary,
                pressed && styles.buttonPressed,
              ]}>
              <Text style={styles.buttonLabel}>single · 100 ms</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Compare two cadences, 100 ms then 33 ms"
              accessibilityState={{ selected: mode === 'compare' }}
              onPress={() => onMode('compare')}
              style={({ pressed }) => [
                styles.button,
                mode === 'compare' ? null : styles.buttonSecondary,
                pressed && styles.buttonPressed,
              ]}>
              <Text style={styles.buttonLabel}>compare · 100 / 33 ms</Text>
            </Pressable>
          </View>
          <Text style={styles.noteText}>
            {mode === 'compare'
              ? `two segments, ${COMPARE_SEGMENTS.map(segment => `${segment.updateIntervalMs} ms for ${Math.round(segment.durationMs / 1000)} s`).join(', then ')} — each a remount, so each row is one cadence’s own distribution.`
              : 'one run at the default cadence, with the copy block §3.2 used.'}
          </Text>
        </View>

        <View style={styles.noteCard}>
          <Text style={styles.noteLabel}>before you tap</Text>
          <Text style={styles.noteText}>
            Use headphones or a quiet room. Leave the screen idle for the full run — a distribution
            wants the whole song, not the first ten seconds. Ringer switch off is fine; the session is
            set to play through it.
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Prime audio and start the measurement"
          accessibilityHint="Creates the player and plays the song, then samples the clock until you stop it"
          onPress={onPrime}
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}>
          <Text style={styles.buttonLabel}>Tap to start</Text>
        </Pressable>

        <Text style={styles.stageLine}>
          no audio work happens until you tap — that gesture is what iOS requires.
        </Text>
      </View>

      <View style={styles.column}>
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>readouts</Text>
          <Text style={styles.muted}>the distributions appear here once the song is playing.</Text>
        </View>
      </View>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* The measurement                                                            */
/* -------------------------------------------------------------------------- */

function ClockSession({
  metrics,
  onRestart,
  onStop,
}: {
  metrics: StageMetrics;
  onRestart: () => void;
  onStop: () => void;
}) {
  const accumulatorRef = useRef<Accumulator>(emptyAccumulator());
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY_SNAPSHOT);
  const [tap, setTap] = useState<TapProbe | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [copyDetail, setCopyDetail] = useState('');

  /**
   * Accumulate every status update, without re-rendering. The residual is only recorded
   * when it is a real prediction (the first update has no previous anchor, so it is
   * `NaN` by construction in the bridge).
   */
  const onIngest = useCallback((observation: ClockIngestObservation) => {
    const accumulator = accumulatorRef.current;
    accumulator.updates += 1;

    if (Number.isFinite(observation.intervalMs) && observation.intervalMs > 0) {
      accumulator.intervals.push(observation.intervalMs);
    }
    if (Number.isFinite(observation.residualMs)) {
      accumulator.residuals.push(observation.residualMs);
    }
    if (observation.accepted) accumulator.accepted += 1;
    else if (observation.rejection !== null) accumulator.rejected[observation.rejection] += 1;
  }, []);

  const clock = useSongClock(SONG_ID, { onIngest });

  /*
   * Play on mount, once.
   *
   * The component only exists after the priming tap (see `ClockDiagnostic`), so the
   * gesture iOS requires has already happened by the time this runs — the same ordering
   * `AudioProbe` uses, with the tap one level up. Without this the route would show an
   * anchored clock that never advances and a status stream with one sample in it, which is
   * a screen that looks like it is measuring something.
   *
   * The ref guard is about re-renders, not about the gesture: `clock.player` is stable, but
   * `clock.status` is a new object per update and a careless dependency list would call
   * `play()` again ~31 times a second.
   */
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (autoStartedRef.current) return;
    autoStartedRef.current = true;
    try {
      clock.player.play();
    } catch (error) {
      // Surfaced on the log line rather than as a red box: the readouts below will show
      // `playing: false` and no samples, which is the honest symptom.
      console.warn('[lyra] clock route could not start playback', error);
    }
  }, [clock.player]);

  // Held in a ref so the 4 Hz tick reads the *latest* render's clock and songTime without
  // being torn down and rebuilt on every render (which would also restart the interval).
  const readRef = useRef({ clockState: clock.clockState, songTime: clock.songTime, readSongTimeMs: clock.readSongTimeMs });
  readRef.current = {
    clockState: clock.clockState,
    songTime: clock.songTime,
    readSongTimeMs: clock.readSongTimeMs,
  };

  /*
   * The 4 Hz snapshot. It also polls `degraded`: staleness is *time-based*, and if the
   * status stream stalls there is no event to re-render on — which is exactly the state
   * the person needs to see.
   */
  useEffect(() => {
    const tick = () => {
      const accumulator = accumulatorRef.current;
      const live = readRef.current;

      setSnapshot({
        ...distributionFrom(accumulator),
        clockState: live.clockState,
        // Reading a shared value on the JS thread is a plain property read: it gives the
        // last value the worklet *published*, which is what the renderer would draw.
        frameDomainMs: Number.isFinite(live.songTime.value) ? live.songTime.value : null,
        jsDomainMs: live.readSongTimeMs(),
      });
    };

    tick();
    const interval = setInterval(tick, SNAPSHOT_INTERVAL_MS);
    return () => clearInterval(interval);
  }, []);

  /**
   * The tap probe. `nativeEvent.timestamp` is the touch's own time in a **native** domain;
   * `performance.now()` at handler entry is the JS domain. Their difference is the
   * conversion constant decision 2 says to measure once on the device.
   *
   * Note what this does *not* prove: it is one pair of numbers, so it says the two domains
   * can be related, not that they are the same domain. A constant offset here is the
   * finding — open question 1 — and it is milestone 9 that decides what to do with it.
   */
  const onTap = useCallback((event: GestureResponderEvent) => {
    const nativeTimestampMs = event.nativeEvent.timestamp;
    const performanceNowMs = performance.now();
    setTap({
      nativeTimestampMs,
      performanceNowMs,
      // Positive when the native domain runs ahead of `performance.now()`'s zero.
      offsetMs: nativeTimestampMs - performanceNowMs,
    });
  }, []);

  const report = buildReport(snapshot, tap, metrics);

  const copy = useCallback(async () => {
    try {
      const ok = await Clipboard.setStringAsync(report);
      // `setStringAsync` resolves a boolean, and a `false` means the block did not reach
      // the clipboard. Assuming success would cost the session its only output — the same
      // rule `SpikeReport` follows.
      setCopyState(ok ? 'copied' : 'failed');
      setCopyDetail(ok ? `${report.length} chars` : 'clipboard returned false');
    } catch (error) {
      setCopyState('failed');
      setCopyDetail(error instanceof Error ? error.message : String(error));
    }
  }, [report]);

  const transport = useCallback(() => {
    if (clock.status.playing) clock.player.pause();
    else clock.player.play();
  }, [clock.player, clock.status.playing]);

  return (
    <>
      <View style={styles.column}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>Audio clock</Text>
          <View style={[styles.badge, snapshot.clockState?.degraded ? styles.badgeWarn : styles.badgeOk]}>
            <Text style={styles.badgeText}>
              {snapshot.clockState === null
                ? 'no anchor'
                : snapshot.clockState.degraded
                  ? 'degraded'
                  : 'anchored'}
            </Text>
          </View>
        </View>
        <Text style={styles.subtitle}>
          {SONG_ID} · requested {UPDATE_INTERVAL_MS} ms · mode {DEFAULT_ANCHOR_MODE} · {snapshot.updates} updates ·{' '}
          {fmt(clock.status.currentTime)} s of {fmt(clock.status.duration)} s
        </Text>

        <View style={styles.buttonRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={clock.status.playing ? 'Pause the song' : 'Play the song'}
            onPress={transport}
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}>
            <Text style={styles.buttonLabel}>{clock.status.playing ? 'Pause' : 'Play'}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Restart the measurement with a fresh player and clock"
            onPress={onRestart}
            style={({ pressed }) => [styles.button, styles.buttonSecondary, pressed && styles.buttonPressed]}>
            <Text style={styles.buttonLabel}>Reset</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Stop and release the player"
            onPress={onStop}
            style={({ pressed }) => [styles.button, styles.buttonSecondary, pressed && styles.buttonPressed]}>
            <Text style={styles.buttonLabel}>Stop</Text>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tap to compare the touch timestamp with performance.now()"
          accessibilityHint="Prints the native touch timestamp beside the JS clock so the two domains can be related"
          onPress={onTap}
          style={({ pressed }) => [styles.tapTarget, pressed && styles.tapTargetPressed]}>
          <Text style={styles.tapLabel}>tap anywhere here</Text>
          <Text style={styles.tapHint}>
            {tap === null
              ? 'nativeEvent.timestamp beside performance.now(), measured once'
              : `native ${tap.nativeTimestampMs.toFixed(1)} · perf ${tap.performanceNowMs.toFixed(1)} · offset ${signed(tap.offsetMs)} ms`}
          </Text>
        </Pressable>

        <View style={styles.footer}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Copy the clock report block"
            onPress={() => {
              void copy();
            }}
            style={({ pressed }) => [styles.copyButton, pressed && styles.buttonPressed]}>
            <Text style={styles.buttonLabel}>Copy report</Text>
          </Pressable>
          <Text
            style={[styles.copyStatus, copyState === 'failed' && styles.badText]}
            numberOfLines={2}>
            {copyState === 'idle'
              ? 'one block, plain text — paste it back into the session'
              : copyState === 'copied'
                ? `copied · ${copyDetail}`
                : `copy failed · ${copyDetail}`}
          </Text>
        </View>
      </View>

      <ScrollView style={styles.column} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <DistributionPanels view={snapshot} requestedIntervalMs={UPDATE_INTERVAL_MS} />

        <View style={styles.panel}>
          <Text style={styles.panelTitle}>clock domains · frame vs JS</Text>
          <ReadoutRow label="frame domain" value={ms(snapshot.frameDomainMs)} />
          <ReadoutRow label="JS domain" value={ms(snapshot.jsDomainMs)} />
          <ReadoutRow
            label="difference"
            value={signedOrDash(
              snapshot.frameDomainMs === null || snapshot.jsDomainMs === null
                ? Number.NaN
                : snapshot.frameDomainMs - snapshot.jsDomainMs,
            )}
          />
          <ReadoutRow
            label="tap offset"
            value={tap === null ? '—' : signed(tap.offsetMs)}
          />
          <Text style={styles.panelHint}>
            the frame domain is the UI runtime’s timestamp, the JS domain is performance.now(). A
            constant difference is a decision for milestone 9, not a bug this screen can fix — its job
            is to show it.
          </Text>
        </View>
      </ScrollView>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* The cadence comparison — phase 4, milestone 6                              */
/* -------------------------------------------------------------------------- */

/**
 * The comparison's driver: one segment at a time, each a remount, then one report block.
 *
 * # Why sequential remounts are the only honest shape
 *
 * Two players cannot run at once — `useSongClock` sets `interruptionMode: 'doNotMix'` — and
 * `updateInterval` is fixed when the player is created, so "the same song at two cadences"
 * can only be measured as two separate players, one after the other. React runs the old
 * segment's cleanup (`player.remove()`) before the new segment's effects (`play()`), which
 * is what makes the two distributions cleanly separated rather than interleaved; if that
 * ordering ever changed, both rows would be distorted and the report would not say so.
 *
 * # What Stop and Reset mean here
 *
 * Stop ends the sequence and keeps **only finished segments**. The in-flight segment is
 * recorded as `aborted` — a first-class row with no distributions — because a segment cut
 * off after four seconds has a p95 that is not comparable with a full one, and printing it
 * beside them would invite exactly the wrong comparison. Reset starts again from segment 1,
 * which is a new generation and therefore new players.
 */
function CompareSession({
  metrics,
  onStop,
  onRestart,
}: {
  metrics: StageMetrics;
  onStop: () => void;
  onRestart: () => void;
}) {
  const [results, setResults] = useState<SegmentResult[]>([]);
  /** The 1-based index being measured; `null` once the sequence is over. */
  const [activeIndex, setActiveIndex] = useState<number | null>(1);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [copyDetail, setCopyDetail] = useState('');

  const finishSegment = useCallback((result: SegmentResult) => {
    setResults(previous => [...previous, result]);
    setActiveIndex(current => (current === null ? null : current + 1));
  }, []);

  /*
   * The segment's own unmount cleanup records the `aborted` row, so stopping only has to
   * unmount it — that component is the last place holding its accumulator.
   */
  const abort = useCallback(() => setActiveIndex(null), []);

  const done = activeIndex === null || activeIndex > COMPARE_SEGMENTS.length;
  const finished = results.filter(result => !result.aborted);
  const report = buildCompareReport(results, metrics);

  const copy = useCallback(async () => {
    try {
      const ok = await Clipboard.setStringAsync(report);
      // Resolves a boolean, and `false` means the block did not reach the clipboard —
      // assuming success would cost the session its only output.
      setCopyState(ok ? 'copied' : 'failed');
      setCopyDetail(ok ? `${report.length} chars` : 'clipboard returned false');
    } catch (error) {
      setCopyState('failed');
      setCopyDetail(error instanceof Error ? error.message : String(error));
    }
  }, [report]);

  return (
    <View style={styles.content}>
      <View style={styles.column}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>Cadence comparison</Text>
          <View style={[styles.badge, done ? styles.badgeOk : styles.badgeWarn]}>
            <Text style={styles.badgeText}>
              {done ? 'finished' : `segment ${activeIndex} of ${COMPARE_SEGMENTS.length}`}
            </Text>
          </View>
        </View>
        <Text style={styles.subtitle}>
          {SONG_ID} · mode {DEFAULT_ANCHOR_MODE} ·{' '}
          {COMPARE_SEGMENTS.map(segment => `${segment.updateIntervalMs} ms`).join(' then ')} ·{' '}
          stage {fmt(metrics.stageWidth)} × {fmt(metrics.stageHeight)}
        </Text>

        <View style={styles.buttonRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Stop the comparison and keep the finished segments"
            onPress={abort}
            accessibilityState={{ disabled: done }}
            disabled={done}
            style={({ pressed }) => [
              styles.button,
              styles.buttonSecondary,
              done && styles.buttonDisabled,
              pressed && styles.buttonPressed,
            ]}>
            <Text style={styles.buttonLabel}>Stop</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Restart the comparison from the first segment"
            onPress={onRestart}
            style={({ pressed }) => [styles.button, styles.buttonSecondary, pressed && styles.buttonPressed]}>
            <Text style={styles.buttonLabel}>Reset</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Stop and release the player"
            onPress={onStop}
            style={({ pressed }) => [styles.button, styles.buttonSecondary, pressed && styles.buttonPressed]}>
            <Text style={styles.buttonLabel}>Quit</Text>
          </Pressable>
        </View>

        <View style={styles.noteCard}>
          <Text style={styles.noteLabel}>what this answers</Text>
          <Text style={styles.noteText}>
            §9 asks whether the 100 ms cadence the criterion is scored at was ever justified. Each
            segment requests its own interval and accumulates its own distributions; a row states the
            interval it asked for next to the intervals it got.
          </Text>
        </View>

        {done ? (
          <View style={styles.footer}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Copy the comparison report block"
              onPress={() => {
                void copy();
              }}
              style={({ pressed }) => [styles.copyButton, pressed && styles.buttonPressed]}>
              <Text style={styles.buttonLabel}>Copy report</Text>
            </Pressable>
            <Text
              style={[styles.copyStatus, copyState === 'failed' && styles.badText]}
              numberOfLines={2}>
              {copyState === 'idle'
                ? `${finished.length} of ${COMPARE_SEGMENTS.length} segments finished — one block, paste it back`
                : copyState === 'copied'
                  ? `copied · ${copyDetail}`
                  : `copy failed · ${copyDetail}`}
            </Text>
          </View>
        ) : null}
      </View>

      <ScrollView style={styles.column} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {activeIndex !== null && activeIndex <= COMPARE_SEGMENTS.length ? (
          <CompareSegment
            key={activeIndex}
            index={activeIndex}
            segment={COMPARE_SEGMENTS[activeIndex - 1]}
            onFinish={finishSegment}
          />
        ) : null}

        {results.map(result => (
          <View key={result.index} style={styles.panel}>
            <Text style={styles.panelTitle}>
              segment {result.index} · requested {result.updateIntervalMs} ms
            </Text>
            {result.aborted ? (
              <Text style={styles.muted}>
                aborted — no distribution. A partial segment is not comparable with a full one, so it is
                reported as aborted rather than printed as a result.
              </Text>
            ) : (
              <>
                <ReadoutRow label="updates" value={String(result.updates)} />
                <ReadoutRow label="interval mean" value={ms(result.interval.mean)} />
                <ReadoutRow label="interval p95" value={ms(result.interval.p95)} />
                <ReadoutRow
                  label="error p95"
                  value={ms(result.error.p95)}
                  tone={tone(result.error.p95, CRITERION_P95_MS)}
                />
                <ReadoutRow
                  label="error max"
                  value={ms(result.error.max)}
                  tone={tone(result.error.max, CRITERION_MAX_MS)}
                />
                <ReadoutRow label="criterion" value={criterionVerdict(result.error).verdict} />
              </>
            )}
          </View>
        ))}

        {done ? null : (
          <Text style={styles.panelHint}>
            the report block is built from finished segments only, and appears when the sequence ends.
          </Text>
        )}
      </ScrollView>
    </View>
  );
}

/**
 * One segment: a player, a clock and an accumulator, all its own.
 *
 * `useSongClock` is called with this segment's `updateIntervalMs`, and because this
 * component is keyed by the segment index the parent remounts it per segment — which is
 * the only way to change the requested cadence (see the option's own comment).
 *
 * # It finalises from its own 250 ms tick, not from a timer of its own
 *
 * The deadline is checked by the same interval that refreshes the on-screen panel, and the
 * accumulator and the clock state are read **at that same instant**. A separate
 * `setTimeout` would fire between ticks and read a `clockState` from an older render, so a
 * finished row could report this segment's state one render out of date — or, worse, be
 * attributed to the wrong segment. Reading both from refs in one tick is what makes a row
 * describe its own segment.
 */
function CompareSegment({
  index,
  segment,
  onFinish,
}: {
  index: number;
  segment: (typeof COMPARE_SEGMENTS)[number];
  onFinish: (result: SegmentResult) => void;
}) {
  const accumulatorRef = useRef<Accumulator>(emptyAccumulator());
  const [snapshot, setSnapshot] = useState<DistributionView>(EMPTY_DISTRIBUTION_VIEW);
  const [elapsedMs, setElapsedMs] = useState(0);

  /**
   * Accumulate every status update, without re-rendering — the same shape as
   * `ClockSession`'s, and for the same reason: a re-render per status update would put the
   * measurement of a 33 ms cadence inside a React render loop.
   */
  const onIngest = useCallback((observation: ClockIngestObservation) => {
    const accumulator = accumulatorRef.current;
    accumulator.updates += 1;

    if (Number.isFinite(observation.intervalMs) && observation.intervalMs > 0) {
      accumulator.intervals.push(observation.intervalMs);
    }
    if (Number.isFinite(observation.residualMs)) {
      accumulator.residuals.push(observation.residualMs);
    }
    if (observation.accepted) accumulator.accepted += 1;
    else if (observation.rejection !== null) accumulator.rejected[observation.rejection] += 1;
  }, []);

  const clock = useSongClock(SONG_ID, {
    onIngest,
    updateIntervalMs: segment.updateIntervalMs,
  });

  /*
   * Play on mount, once — the same idiom (and the same reason) as `ClockSession`'s: the
   * priming gesture happened one level up, and `clock.status` is a new object per update, so
   * a careless dependency list would call `play()` ~31 times a second.
   */
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (autoStartedRef.current) return;
    autoStartedRef.current = true;
    try {
      clock.player.play();
    } catch (error) {
      console.warn('[lyra] compare segment could not start playback', error);
    }
  }, [clock.player]);

  /*
   * This segment's own clock state, held in a ref so the tick reads the latest render
   * without restarting its interval. The parent never sees it — which is the point: a row
   * that reported another segment's `degraded` would be indistinguishable on screen from a
   * correct one.
   */
  const clockStateRef = useRef(clock.clockState);
  clockStateRef.current = clock.clockState;

  /** `true` once this component has reported, so the cleanup cannot report a second time. */
  const reportedRef = useRef(false);

  const finish = useCallback(
    (aborted: boolean) => {
      if (reportedRef.current) return;
      reportedRef.current = true;
      onFinish({
        ...distributionFrom(accumulatorRef.current),
        clockState: clockStateRef.current,
        index,
        updateIntervalMs: segment.updateIntervalMs,
        aborted,
      });
    },
    [index, onFinish, segment.updateIntervalMs],
  );

  /*
   * The start instant, in `performance.now()`'s domain rather than `Date.now()`'s: the
   * wall clock can jump (a timezone change, an NTP correction) and a segment that ran
   * "−2 s" would never finalise.
   */
  const startedAtRef = useRef<number | null>(null);
  if (startedAtRef.current === null) startedAtRef.current = performance.now();

  useEffect(() => {
    const tick = () => {
      const startedAt = startedAtRef.current ?? performance.now();
      const elapsed = performance.now() - startedAt;
      setElapsedMs(elapsed);
      setSnapshot({
        ...distributionFrom(accumulatorRef.current),
        clockState: clockStateRef.current,
      });

      if (elapsed >= segment.durationMs) {
        /*
         * Stop the transport before reporting: the next segment creates its own player, and
         * leaving this one playing into it would overlap two players under `doNotMix`. The
         * accumulator is already complete, so nothing is lost by pausing first.
         */
        try {
          clock.player.pause();
        } catch {
          // Already released or never started; the row is written either way.
        }
        finish(false);
      }
    };

    tick();
    const interval = setInterval(tick, SNAPSHOT_INTERVAL_MS);
    return () => {
      clearInterval(interval);
      /*
       * Unmount without having reported means the sequence ended mid-segment — Stop, Quit or
       * Reset. Recorded as `aborted`, from here because this is the last place that holds
       * this segment's accumulator.
       */
      finish(true);
    };
  }, [clock.player, finish, segment.durationMs]);

  const remainingMs = Math.max(0, segment.durationMs - elapsedMs);

  return (
    <>
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>
          segment {index} · requested {segment.updateIntervalMs} ms · live
        </Text>
        <ReadoutRow label="elapsed" value={`${(elapsedMs / 1000).toFixed(1)} s`} />
        <ReadoutRow label="remaining" value={`${(remainingMs / 1000).toFixed(1)} s`} />
        <ReadoutRow label="updates" value={String(snapshot.updates)} />
        <ReadoutRow label="interval mean" value={ms(snapshot.interval.mean)} />
        <ReadoutRow label="error p95" value={ms(snapshot.error.p95)} />
        <Text style={styles.panelHint}>
          requested {segment.updateIntervalMs} ms. The delivered interval above is the finding — a
          platform clamp means this row says what it asked for and what it got.
        </Text>
      </View>

      <DistributionPanels view={snapshot} requestedIntervalMs={segment.updateIntervalMs} />
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* The distributions — shared by single and compare mode                      */
/* -------------------------------------------------------------------------- */

/**
 * The two distributions, the clock's own state and the rejection counts.
 *
 * Extracted so single mode and compare mode cannot diverge: a compare row is *the same
 * measurement* under a different cadence, and a panel that drifted between the two screens
 * would make the comparison an artefact of two code paths. `requestedIntervalMs` is a
 * parameter rather than `UPDATE_INTERVAL_MS` for the same reason — the compare run asks for
 * 33 ms, and the hint must say what was asked.
 */
function DistributionPanels({
  view,
  requestedIntervalMs,
}: {
  view: DistributionView;
  requestedIntervalMs: number;
}) {
  const criterion = criterionLine(view);

  return (
    <>
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>status interval · the §8 distribution</Text>
        <ReadoutRow label="count" value={String(view.interval.count)} />
        <ReadoutRow label="mean" value={ms(view.interval.mean)} />
        <ReadoutRow label="p50" value={ms(view.interval.p50)} />
        <ReadoutRow label="p95" value={ms(view.interval.p95)} />
        <ReadoutRow label="min" value={ms(view.interval.min)} />
        <ReadoutRow label="max" value={ms(view.interval.max)} />
        <Text style={styles.panelHint}>
          requested {requestedIntervalMs} ms. A platform clamp is a finding, not a bug — report the
          number as shown, beside the interval that was asked for.
        </Text>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>anchor error · prediction residual, |ms|</Text>
        <ReadoutRow label="count" value={String(view.error.count)} />
        <ReadoutRow label="p50" value={ms(view.error.p50)} />
        <ReadoutRow
          label="p95"
          value={ms(view.error.p95)}
          tone={tone(view.error.p95, CRITERION_P95_MS)}
        />
        <ReadoutRow
          label="max"
          value={ms(view.error.max)}
          tone={tone(view.error.max, CRITERION_MAX_MS)}
        />
        <ReadoutRow label="mean signed" value={ms(view.meanSignedErrorMs)} />
        <Text style={[styles.panelHint, criterion.tone === 'bad' && styles.badText]}>{criterion.text}</Text>
        <Text style={styles.panelHint}>
          measured against the previous anchor, before ingesting the new sample — after ingesting it
          would be identically zero. A systematic sign is output latency (the Offset setting), not
          jitter.
        </Text>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>clock state</Text>
        <ReadoutRow label="rate" value={ratio(view.clockState?.rate)} />
        <ReadoutRow label="fitted" value={ratio(view.clockState?.fittedRate)} />
        <ReadoutRow label="samples" value={String(view.clockState?.sampleCount ?? 0)} />
        <ReadoutRow label="accepted" value={String(view.accepted)} />
        <ReadoutRow label="anchor age" value={ms(view.clockState?.anchorAgeMs)} />
        <ReadoutRow
          label="degraded"
          value={view.clockState === null ? '—' : String(view.clockState.degraded)}
          tone={view.clockState?.degraded ? 'warn' : 'normal'}
        />
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>rejected samples</Text>
        <ReadoutRow label="duplicate" value={String(view.rejected.duplicate)} />
        <ReadoutRow label="non-monotone" value={String(view.rejected['non-monotone'])} />
        <ReadoutRow label="backwards" value={String(view.rejected.backwards)} />
        <ReadoutRow label="invalid" value={String(view.rejected.invalid)} />
      </View>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* The report block — one fact per line                                       */
/* -------------------------------------------------------------------------- */

function buildReport(snapshot: Snapshot, tap: TapProbe | null, metrics: StageMetrics): string {
  const criterion = criterionLine(snapshot);

  const lines: string[] = [
    'lyra audio clock — report',
    `session: ${new Date().toISOString()}`,
    `stage: ${fmt(metrics.stageWidth)} × ${fmt(metrics.stageHeight)}`,
    `song: ${SONG_ID}`,
    `anchor mode: ${DEFAULT_ANCHOR_MODE}`,
    `requested status interval: ${UPDATE_INTERVAL_MS} ms`,
    `status updates: ${snapshot.updates} (accepted ${snapshot.accepted})`,
    `status interval: count ${snapshot.interval.count} · mean ${ms(snapshot.interval.mean)} · p50 ${ms(snapshot.interval.p50)} · p95 ${ms(snapshot.interval.p95)} · min ${ms(snapshot.interval.min)} · max ${ms(snapshot.interval.max)}`,
    `anchor error |ms|: count ${snapshot.error.count} · p50 ${ms(snapshot.error.p50)} · p95 ${ms(snapshot.error.p95)} · max ${ms(snapshot.error.max)} · mean signed ${ms(snapshot.meanSignedErrorMs)}`,
    `clock: rate ${ratio(snapshot.clockState?.rate)} · fitted ${ratio(snapshot.clockState?.fittedRate)} · samples ${snapshot.clockState?.sampleCount ?? 0} · degraded ${snapshot.clockState?.degraded ?? false}`,
    `rejected: duplicate ${snapshot.rejected.duplicate} · non-monotone ${snapshot.rejected['non-monotone']} · backwards ${snapshot.rejected.backwards} · invalid ${snapshot.rejected.invalid}`,
    `criterion (p95 ≤ ${CRITERION_P95_MS} ms, max ≤ ${CRITERION_MAX_MS} ms) this run: ${criterion.verdict}`,
    `domain frame (worklet songTime): ${ms(snapshot.frameDomainMs)}`,
    `domain js (performance.now): ${ms(snapshot.jsDomainMs)}`,
    tap === null
      ? 'domain tap: not measured — tap the target on the clock screen'
      : `domain tap: nativeEvent.timestamp ${tap.nativeTimestampMs.toFixed(3)} · performance.now ${tap.performanceNowMs.toFixed(3)} · offset ${signed(tap.offsetMs)} ms`,
  ];

  lines.push(
    'note: this is one run, not a full-song verdict. Milestone 9 reads the distribution and records it.',
  );

  return lines.join('\n');
}

/**
 * The cadence comparison, as one block with a row per segment.
 *
 * Header lines carry what is common to every row — song, stage, anchor mode — and then one
 * line per finished segment starting with its own `requested status interval`, so a pasted
 * block states its own cadence the way phase 3's did (§3.2's attempt 1 said
 * `requested status interval: 100 ms` on its own line, and that is what made it
 * transcribable into the document).
 *
 * Aborted segments are printed, and printed as `aborted` with no distributions. That is the
 * whole reason the flag exists: a segment stopped at four seconds has a p95 and it is not
 * comparable with a full one, so printing it beside them would invite exactly the wrong
 * comparison.
 */
function buildCompareReport(results: readonly SegmentResult[], metrics: StageMetrics): string {
  const lines: string[] = [
    'lyra audio clock — cadence comparison',
    `session: ${new Date().toISOString()}`,
    `stage: ${fmt(metrics.stageWidth)} × ${fmt(metrics.stageHeight)}`,
    `song: ${SONG_ID}`,
    `anchor mode: ${DEFAULT_ANCHOR_MODE}`,
    `segments: ${COMPARE_SEGMENTS.length} · one remount each, sequential`,
  ];

  for (const result of results) {
    const head = `segment ${result.index}: requested status interval: ${result.updateIntervalMs} ms`;

    if (result.aborted) {
      lines.push(`${head} · aborted`);
      continue;
    }

    const verdict = criterionVerdict(result.error);
    lines.push(
      [
        head,
        `updates ${result.updates} (accepted ${result.accepted})`,
        `interval count ${result.interval.count} · mean ${ms(result.interval.mean)} · p50 ${ms(result.interval.p50)} · p95 ${ms(result.interval.p95)} · max ${ms(result.interval.max)}`,
        `anchor error |ms| count ${result.error.count} · p50 ${ms(result.error.p50)} · p95 ${ms(result.error.p95)} · max ${ms(result.error.max)} · mean signed ${ms(result.meanSignedErrorMs)}`,
        `criterion (p95 ≤ ${CRITERION_P95_MS}, max ≤ ${CRITERION_MAX_MS}): ${verdict.verdict}`,
      ].join(' · '),
    );
  }

  lines.push(
    'note: one session, sequential segments. A platform clamp is a finding — read each row against its own requested interval.',
  );

  return lines.join('\n');
}

/**
 * The criterion for one distribution, as a bare verdict word.
 *
 * Route-local on purpose: `diagnostics.ts` already has a `criterionVerdict(snapshot)` with a
 * different signature, and unifying the two is later work. What matters here is that
 * `criterionLine` (single mode's sentence) and every compare row are scored by **this one**
 * function, so the two screens cannot disagree about whether a distribution met the limit.
 */
function criterionVerdict(error: DistributionSummary): { verdict: 'met' | 'not met' | 'no data' } {
  if (error.count === 0) return { verdict: 'no data' };
  return {
    verdict: error.p95 <= CRITERION_P95_MS && error.max <= CRITERION_MAX_MS ? 'met' : 'not met',
  };
}

/**
 * The criterion for *this run*, stated as a comparison and never as a verdict on the phase.
 *
 * `met` here means "this run's numbers were inside the limits"; the criterion itself is
 * about a full song, and milestone 9 is where it is scored.
 */
function criterionLine(view: DistributionView): { verdict: string; text: string; tone: 'ok' | 'bad' } {
  const verdict = criterionVerdict(view.error).verdict;
  const limits = `p95 ≤ ${CRITERION_P95_MS} ms and max ≤ ${CRITERION_MAX_MS} ms`;

  if (verdict === 'no data') {
    return {
      verdict: `${verdict} yet`,
      text: `criterion: ${limits} — no samples yet`,
      tone: 'ok',
    };
  }

  const ok = verdict === 'met';
  return {
    verdict: `${verdict} (this run)`,
    text: `criterion: ${limits} → ${verdict} so far`,
    tone: ok ? 'ok' : 'bad',
  };
}

/* -------------------------------------------------------------------------- */
/* Bits                                                                       */
/* -------------------------------------------------------------------------- */

function ReadoutRow({
  label,
  value,
  tone: rowTone = 'normal',
}: {
  label: string;
  value: string;
  tone?: 'normal' | 'warn';
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, rowTone === 'warn' && styles.badText]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

/** A green/red tone for a value measured against a limit. */
function tone(value: number, limit: number): 'normal' | 'warn' {
  return Number.isFinite(value) && value > limit ? 'warn' : 'normal';
}

/** A millisecond readout, or the dash that means "nothing measured yet". */
function ms(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(2)} ms`;
}

/** A millisecond readout that keeps its sign, because the sign is a finding. */
function signed(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}`;
}

function signedOrDash(value: number): string {
  return Number.isFinite(value) ? `${signed(value)} ms` : '—';
}

/** A rate to four decimals, or a dash. 1.0000 and 1 are the same claim, printed differently. */
function ratio(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toFixed(4);
}

/** Integers print as integers; fractional pixels keep one decimal. Mirrors `app/spike/index.tsx`. */
function fmt(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/* -------------------------------------------------------------------------- */
/* Styles                                                                     */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  /** The route's own box: the two-column body plus the corner exit. */
  route: {
    flex: 1,
  },
  back: {
    position: 'absolute',
    top: 4,
    right: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: colors.surface,
  },
  backText: {
    ...typography.label,
    fontSize: 10,
    letterSpacing: 0.6,
    color: colors.textSecondary,
  },
  content: {
    flex: 1,
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 16,
  },
  column: {
    flex: 1,
    gap: 8,
  },
  scrollContent: {
    gap: 8,
    paddingBottom: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    ...typography.title,
    fontSize: 22,
  },
  subtitle: {
    ...typography.label,
    color: colors.textSecondary,
    fontSize: 11,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
  },
  badgeOk: {
    borderColor: colors.accent,
  },
  badgeWarn: {
    borderColor: '#FF6B6B',
  },
  badgeText: {
    ...typography.label,
    fontSize: 10,
    letterSpacing: 1,
    color: colors.textPrimary,
  },
  noteCard: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
    backgroundColor: colors.surface,
    gap: 4,
  },
  noteLabel: {
    ...typography.label,
    fontSize: 11,
    color: colors.accent,
  },
  noteText: {
    ...typography.readout,
    fontSize: 13,
    lineHeight: 18,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 8,
  },
  button: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 6,
    backgroundColor: colors.accent,
  },
  buttonSecondary: {
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonPressed: {
    opacity: 0.6,
  },
  buttonLabel: {
    ...typography.label,
    fontSize: 13,
    color: colors.textPrimary,
  },
  stageLine: {
    ...typography.label,
    fontSize: 11,
    color: colors.textSecondary,
  },
  tapTarget: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.accent,
    gap: 3,
  },
  tapTargetPressed: {
    backgroundColor: colors.surface,
  },
  tapLabel: {
    ...typography.label,
    fontSize: 12,
    letterSpacing: 0.8,
    color: colors.accent,
  },
  tapHint: {
    ...typography.readout,
    fontSize: 11,
    fontFamily: fonts.mono,
    color: colors.textPrimary,
  },
  panel: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 6,
    backgroundColor: colors.surface,
    gap: 3,
  },
  panelTitle: {
    ...typography.label,
    fontSize: 11,
    letterSpacing: 1,
    color: colors.accent,
    marginBottom: 2,
  },
  panelHint: {
    ...typography.label,
    fontSize: 10,
    lineHeight: 14,
    color: colors.textSecondary,
    marginTop: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowLabel: {
    ...typography.label,
    fontSize: 11,
    color: colors.textSecondary,
    minWidth: 92,
  },
  rowValue: {
    ...typography.readout,
    fontSize: 12,
    fontFamily: fonts.mono,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  muted: {
    ...typography.label,
    fontSize: 11,
    color: colors.textSecondary,
  },
  badText: {
    color: '#FF6B6B',
  },
  footer: {
    marginTop: 'auto',
    gap: 4,
  },
  copyButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 6,
    backgroundColor: colors.accent,
    alignItems: 'center',
  },
  copyStatus: {
    ...typography.label,
    fontSize: 10,
    color: colors.textSecondary,
  },
});
