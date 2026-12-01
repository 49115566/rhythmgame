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
import { EMPTY_DISTRIBUTION, summarise, type DistributionSummary } from '@/game/clock';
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

/** The song played. The placeholder chart's own song (milestone 3) — a real 50 s track. */
const SONG_ID = 'neon-skyline';

/** Decision 2's retirement criterion, printed beside the measured numbers. */
const CRITERION_P95_MS = 12;
const CRITERION_MAX_MS = 30;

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

/** Everything the screen renders, refreshed at 4 Hz from the refs. */
type Snapshot = {
  interval: DistributionSummary;
  error: DistributionSummary;
  meanSignedErrorMs: number;
  accepted: number;
  rejected: Record<ClockRejectionKind, number>;
  updates: number;
  clockState: AudioAnchorClockState | null;
  /** The last position the worklet published, i.e. the frame-timestamp domain. */
  frameDomainMs: number | null;
  /** The JS-thread read at snapshot time, i.e. the `performance.now()` domain. */
  jsDomainMs: number | null;
};

const EMPTY_SNAPSHOT: Snapshot = {
  interval: EMPTY_DISTRIBUTION,
  error: EMPTY_DISTRIBUTION,
  meanSignedErrorMs: Number.NaN,
  accepted: 0,
  rejected: { invalid: 0, duplicate: 0, 'non-monotone': 0, backwards: 0 },
  updates: 0,
  clockState: null,
  frameDomainMs: null,
  jsDomainMs: null,
};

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
        <ClockSession
          key={generation}
          metrics={metrics}
          onRestart={restart}
          onStop={stop}
        />
      ) : (
        <Idle
          metrics={metrics}
          onPrime={prime}
        />
      )}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Before the gesture                                                         */
/* -------------------------------------------------------------------------- */

function Idle({ metrics, onPrime }: { metrics: StageMetrics; onPrime: () => void }) {
  return (
    <>
      <View style={styles.column}>
        <Text style={styles.title}>Audio clock</Text>
        <Text style={styles.subtitle}>
          milestone 2 · distribution measurement · stage {fmt(metrics.stageWidth)} × {fmt(metrics.stageHeight)}
        </Text>

        <View style={styles.noteCard}>
          <Text style={styles.noteLabel}>what this measures</Text>
          <Text style={styles.noteText}>
            The status-update interval and the clock’s prediction error, as distributions rather than
            one sample. Phase 1 recorded a single 32.6 ms tick; this is the series behind it.
          </Text>
        </View>

        <View style={styles.noteCard}>
          <Text style={styles.noteLabel}>before you tap</Text>
          <Text style={styles.noteText}>
            Use headphones or a quiet room. Leave the screen idle for the full track — a distribution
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
      const intervals = summarise(accumulator.intervals);

      // The criterion is about magnitude: a −15 ms residual and a +15 ms one are equally
      // late. The sign is kept separately, because a *systematic* sign is a different
      // finding from a wide spread — it is the audio-output latency the Offset setting
      // exists for (decision 2), not jitter.
      const magnitudes = accumulator.residuals.map(value => Math.abs(value));
      const error = summarise(magnitudes);
      const meanSigned =
        accumulator.residuals.length === 0
          ? Number.NaN
          : accumulator.residuals.reduce((total, value) => total + value, 0) / accumulator.residuals.length;

      const live = readRef.current;

      setSnapshot({
        interval: intervals,
        error,
        meanSignedErrorMs: meanSigned,
        accepted: accumulator.accepted,
        rejected: { ...accumulator.rejected },
        updates: accumulator.updates,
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

  const criterion = criterionLine(snapshot);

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
          {SONG_ID} · requested {UPDATE_INTERVAL_MS} ms · {snapshot.updates} updates ·{' '}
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
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>status interval · the §8 distribution</Text>
          <ReadoutRow label="count" value={String(snapshot.interval.count)} />
          <ReadoutRow label="mean" value={ms(snapshot.interval.mean)} />
          <ReadoutRow label="p50" value={ms(snapshot.interval.p50)} />
          <ReadoutRow label="p95" value={ms(snapshot.interval.p95)} />
          <ReadoutRow label="min" value={ms(snapshot.interval.min)} />
          <ReadoutRow label="max" value={ms(snapshot.interval.max)} />
          <Text style={styles.panelHint}>
            requested {UPDATE_INTERVAL_MS} ms. A platform clamp is a finding, not a bug — report the
            number as shown.
          </Text>
        </View>

        <View style={styles.panel}>
          <Text style={styles.panelTitle}>anchor error · prediction residual, |ms|</Text>
          <ReadoutRow label="count" value={String(snapshot.error.count)} />
          <ReadoutRow label="p50" value={ms(snapshot.error.p50)} />
          <ReadoutRow
            label="p95"
            value={ms(snapshot.error.p95)}
            tone={tone(snapshot.error.p95, CRITERION_P95_MS)}
          />
          <ReadoutRow
            label="max"
            value={ms(snapshot.error.max)}
            tone={tone(snapshot.error.max, CRITERION_MAX_MS)}
          />
          <ReadoutRow label="mean signed" value={ms(snapshot.meanSignedErrorMs)} />
          <Text style={[styles.panelHint, criterion.tone === 'bad' && styles.badText]}>{criterion.text}</Text>
          <Text style={styles.panelHint}>
            measured against the previous anchor, before ingesting the new sample — after ingesting it
            would be identically zero. A systematic sign is output latency (the Offset setting), not
            jitter.
          </Text>
        </View>

        <View style={styles.panel}>
          <Text style={styles.panelTitle}>clock state</Text>
          <ReadoutRow label="rate" value={ratio(snapshot.clockState?.rate)} />
          <ReadoutRow label="fitted" value={ratio(snapshot.clockState?.fittedRate)} />
          <ReadoutRow label="samples" value={String(snapshot.clockState?.sampleCount ?? 0)} />
          <ReadoutRow label="accepted" value={String(snapshot.accepted)} />
          <ReadoutRow label="anchor age" value={ms(snapshot.clockState?.anchorAgeMs)} />
          <ReadoutRow
            label="degraded"
            value={snapshot.clockState === null ? '—' : String(snapshot.clockState.degraded)}
            tone={snapshot.clockState?.degraded ? 'warn' : 'normal'}
          />
        </View>

        <View style={styles.panel}>
          <Text style={styles.panelTitle}>rejected samples</Text>
          <ReadoutRow label="duplicate" value={String(snapshot.rejected.duplicate)} />
          <ReadoutRow label="non-monotone" value={String(snapshot.rejected['non-monotone'])} />
          <ReadoutRow label="backwards" value={String(snapshot.rejected.backwards)} />
          <ReadoutRow label="invalid" value={String(snapshot.rejected.invalid)} />
        </View>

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
/* The report block — one fact per line                                       */
/* -------------------------------------------------------------------------- */

function buildReport(snapshot: Snapshot, tap: TapProbe | null, metrics: StageMetrics): string {
  const criterion = criterionLine(snapshot);

  const lines: string[] = [
    'lyra audio clock — report',
    `session: ${new Date().toISOString()}`,
    `stage: ${fmt(metrics.stageWidth)} × ${fmt(metrics.stageHeight)}`,
    `song: ${SONG_ID}`,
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
 * The criterion for *this run*, stated as a comparison and never as a verdict on the phase.
 *
 * `met` here means "this run's numbers were inside the limits"; the criterion itself is
 * about a full song, and milestone 9 is where it is scored.
 */
function criterionLine(snapshot: Snapshot): { verdict: string; text: string; tone: 'ok' | 'bad' } {
  if (snapshot.error.count === 0) {
    return {
      verdict: 'no data yet',
      text: `criterion: p95 ≤ ${CRITERION_P95_MS} ms and max ≤ ${CRITERION_MAX_MS} ms — no samples yet`,
      tone: 'ok',
    };
  }

  const ok = snapshot.error.p95 <= CRITERION_P95_MS && snapshot.error.max <= CRITERION_MAX_MS;
  return {
    verdict: ok ? 'met (this run)' : 'not met (this run)',
    text: `criterion: p95 ≤ ${CRITERION_P95_MS} ms and max ≤ ${CRITERION_MAX_MS} ms → ${ok ? 'met' : 'not met'} so far`,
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
