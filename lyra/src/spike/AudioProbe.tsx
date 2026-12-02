import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  createAudioPlayer,
  setAudioModeAsync,
  useAudioPlayerStatus,
  type AudioPlayer,
  type AudioStatus,
} from 'expo-audio';

import type { StageMetrics } from '@/ui/DesignStage';
import { colors, fonts, type as typography } from '@/ui/theme';

/**
 * Audio probe — phase 1, milestone 5.
 *
 * One question: **with the physical ringer switch off, is the tone audible at
 * normal volume?** That is a person's verdict, not a machine's, so this screen
 * does two things and no more: it plays a known-good 3-second tone through the
 * exact API the finished game will use, and it prints enough live state to say
 * *why* nothing was audible if nothing was.
 *
 * Three facts shape the screen:
 *
 * 1. **iOS needs a user gesture.** Nothing audio-related runs at mount — no
 *    `setAudioModeAsync`, no player, no sound. The tap *is* the probe: the same
 *    priming gesture the Start screen will need, exercised once on real
 *    hardware.
 * 2. **`setAudioModeAsync` must be explicit.** `playsInSilentMode` defaults to
 *    `true` and `interruptionMode` to `'mixWithOthers'` on this pin, so both
 *    are set here deliberately: a future default flip cannot silently
 *    invalidate a verdict recorded today.
 * 3. **A silent tone has three distinct causes** and the screen has to
 *    separate them: the mode was not applied (stage log), the player never
 *    played (`playing` / `playbackState` / `error`), or the player believes it
 *    is playing while the speaker is silent (`timeControlStatus` /
 *    `reasonForWaitingToPlay`) — the third is the ringer-switch verdict.
 *
 * The status-update interval readout is raw input for phase 3's audio-clock
 * risk, so it is reported as measured beside requested, with a sample count,
 * and never massaged toward the number that would look tidy.
 *
 * Spike-only: `src/spike/` is disposable by design. Do not grow this into a
 * waveform view, a volume slider, or a transport — phase 3 owns the clock.
 */

/** Requested status cadence. `expo-audio` defaults to 500 ms, so it must be set. */
const UPDATE_INTERVAL_MS = 100;

/** Rolling window for the interval summary — ~5 s at a 100 ms cadence. */
const SAMPLE_WINDOW = 50;

/** The sentence the person judges. Verbatim from the milestone. */
const PASS_CONDITION =
  'with the physical ringer switch off, the tone is audible at normal volume';

/**
 * The tone itself. Metro treats `.m4a` as an asset (`metro-config`'s default
 * `assetExts`), so `require()` is the only way to reach it at runtime — there is
 * no path-based alternative. The file is committed; `npm run spike:tone`
 * regenerates it deterministically.
 */
const SPIKE_TONE: number = require('../../assets/audio/spike/spike-tone.m4a');

/**
 * Last measured status-update interval, in ms, as a module-level seam.
 *
 * Milestone 6's report needs "audio status interval" and `src/spike/results.ts`
 * does not exist yet (that store is milestone 6's file), so this milestone
 * exposes the one number without creating a store. Deliberately not persisted
 * and not React state: it is a read-once convenience for a report line, and the
 * screen remains the source of truth.
 */
let lastAudioInterval = Number.NaN;

/** Last measured status-update interval in ms, or `NaN` before any sample. */
export function readAudioInterval(): number {
  return lastAudioInterval;
}

type StartStage = 'idle' | 'setting-mode' | 'creating' | 'playing' | 'failed';

export type AudioProbeProps = {
  /** Stage metrics from `DesignStage`'s render prop, per the `app/spike/index.tsx` convention. */
  metrics: StageMetrics;
};

export function AudioProbe({ metrics }: AudioProbeProps) {
  const [stage, setStage] = useState<StartStage>('idle');
  const [player, setPlayer] = useState<AudioPlayer | null>(null);
  const [log, setLog] = useState<string[]>([]);

  // Re-entry guard as a ref rather than state: two taps in the same tick would
  // both read the same stale state value and both start a start sequence.
  const startingRef = useRef(false);

  // Set on unmount so an `await` that resolves after the person left the route
  // neither touches state nor leaks the player it just created.
  const goneRef = useRef(false);

  useEffect(() => {
    return () => {
      goneRef.current = true;
    };
  }, []);

  // `createAudioPlayer` never releases itself — that is precisely why the
  // `useAudioPlayer` hook exists. The probe owns teardown, or the native player
  // and its audio session survive every visit to this route.
  useEffect(() => {
    if (player === null) return;
    return () => {
      try {
        player.remove();
      } catch {
        // Already released (e.g. teardown raced a native media-services reset).
      }
    };
  }, [player]);

  const note = useCallback((line: string) => {
    setLog(previous => [...previous, line]);
  }, []);

  /**
   * The priming gesture: mode, then player, then play.
   *
   * Each stage is logged *before* it runs and any throw is logged with the
   * step that produced it, so a failure names itself on screen instead of
   * leaving a person to guess between "mode", "asset" and "speaker".
   */
  const start = useCallback(async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    try {
      setStage('setting-mode');
      note('tap received — the user gesture iOS requires before audio may start');
      note("setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix' })");

      await setAudioModeAsync({
        // Both values are the pin's defaults (`playsInSilentMode: true`,
        // `interruptionMode: 'mixWithOthers'`). Set explicitly on purpose: the
        // probe is testing the mechanism, so it must not inherit a default
        // that could change under it. `doNotMix` is the transient-exclusive
        // session the finished game will ask for, not `mixWithOthers`.
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
      });

      if (goneRef.current) return;
      note('  audio mode applied');

      setStage('creating');
      note('createAudioPlayer(spike-tone.m4a, { updateInterval: 100 })');
      const created = createAudioPlayer(SPIKE_TONE, { updateInterval: UPDATE_INTERVAL_MS });

      // Explicit: a muted or half-volume player reads on screen as a failed
      // session, and a person testing the ringer switch cannot tell the
      // difference. The probe must not be able to produce that false negative.
      created.muted = false;
      created.volume = 1;

      if (goneRef.current) {
        created.remove();
        return;
      }
      setPlayer(created);
      setStage('playing');
      created.play();
      note('player.play() called — listen now');
    } catch (error) {
      // The person can tap Back while the mode change is still pending; a
      // rejection after unmount must not touch state.
      if (goneRef.current) return;
      note(`✗ ${describe(error)}`);
      setStage('failed');
    } finally {
      startingRef.current = false;
    }
  }, [note]);

  /**
   * Replay. A three-second tone is easy to miss while reading the readouts, and
   * a person reasoning from a miss rather than from the audio would poison the
   * verdict this whole phase exists to collect.
   */
  const replay = useCallback(async () => {
    if (player === null) return;
    try {
      await player.seekTo(0);
      player.play();
      note('replay — seekTo(0) + play()');
    } catch (error) {
      note(`✗ replay: ${describe(error)}`);
    }
  }, [note, player]);

  const busy = stage === 'setting-mode' || stage === 'creating';

  return (
    <View style={styles.content}>
      <View style={styles.column}>
        <Text style={styles.title}>Audio</Text>
        <Text style={styles.subtitle}>
          milestone 5 · expo-audio · stage {fmt(metrics.stageWidth)} × {fmt(metrics.stageHeight)}
        </Text>

        <View style={styles.passCard}>
          <Text style={styles.passLabel}>pass condition</Text>
          <Text style={styles.passText}>{PASS_CONDITION}</Text>
        </View>

        <View style={styles.buttonRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Start the tone and play it"
            accessibilityState={{ disabled: busy || player !== null }}
            disabled={busy || player !== null}
            onPress={start}
            style={({ pressed }) => [
              styles.button,
              (player !== null || busy) && styles.buttonUsed,
              pressed && styles.buttonPressed,
            ]}>
            <Text style={styles.buttonLabel}>Tap to start</Text>
          </Pressable>

          {player !== null ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Play the tone again"
              onPress={replay}
              style={({ pressed }) => [styles.button, styles.buttonSecondary, pressed && styles.buttonPressed]}>
              <Text style={styles.buttonLabel}>Play again</Text>
            </Pressable>
          ) : null}
        </View>

        <Text style={styles.stageLine}>stage: {stage}</Text>

        <View style={styles.logBox}>
          {log.length === 0 ? (
            <Text style={styles.logMuted}>
              nothing has run yet — no audio work happens until you tap.
            </Text>
          ) : (
            log.map((line, index) => (
              // Index-qualified key: the same line can legitimately appear twice
              // (two replays, two failures).
              <Text key={`${index}:${line}`} style={styles.logLine}>
                {line}
              </Text>
            ))
          )}
        </View>
      </View>

      <View style={styles.column}>
        {player === null ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>status</Text>
            <Text style={styles.logMuted}>
              live status readouts appear here after the first tap.
            </Text>
          </View>
        ) : (
          // The player is created in the tap handler, so the hook that watches
          // it has to live in a child that mounts once the player exists. This
          // keeps `useAudioPlayerStatus` unconditional — the reason the panel is
          // a component rather than inline JSX.
          <StatusPanel player={player} />
        )}
      </View>
    </View>
  );
}

type IntervalSummary = {
  count: number;
  avg: number;
  min: number;
  max: number;
  last: number;
};

const EMPTY_SUMMARY: IntervalSummary = {
  count: 0,
  avg: Number.NaN,
  min: Number.NaN,
  max: Number.NaN,
  last: Number.NaN,
};

/**
 * Everything the status stream knows, printed as it arrives.
 *
 * The measured interval is the phase-3 deliverable. It is computed from
 * `performance.now()` deltas *between status objects* — not with `Date.now()`
 * around the `await` in the parent's handler, which would measure the promise
 * rather than the update stream. Each status object is a fresh identity, so
 * this effect runs once per update and its `setState` calls do not re-trigger
 * it (the dependency is unchanged) — no loop.
 *
 * The tick is a count of status updates, not a `setInterval`. A synthetic
 * 100 ms heartbeat would report a rhythm the audio clock never produced, which
 * is the opposite of what phase 3 needs to know.
 */
function StatusPanel({ player }: { player: AudioPlayer }) {
  const status = useAudioPlayerStatus(player);
  const [summary, setSummary] = useState<IntervalSummary>(EMPTY_SUMMARY);
  const [ticks, setTicks] = useState(0);
  const previousAtRef = useRef<number | null>(null);
  const samplesRef = useRef<number[]>([]);

  useEffect(() => {
    const now = performance.now();
    const previous = previousAtRef.current;
    previousAtRef.current = now;
    setTicks(previous => previous + 1);

    if (previous === null) return; // the first update has no delta
    const interval = now - previous;
    if (!Number.isFinite(interval) || interval <= 0) return;

    lastAudioInterval = interval;
    const samples = [...samplesRef.current, interval].slice(-SAMPLE_WINDOW);
    samplesRef.current = samples;
    setSummary(summarise(samples));
  }, [status]);

  const measured = summary.count > 0;

  return (
    <>
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>playback</Text>
        <ReadoutRow label="playing" value={String(status.playing)} />
        <ReadoutRow label="currentTime" value={`${status.currentTime.toFixed(3)} s`} />
        <ReadoutRow label="duration" value={`${status.duration.toFixed(3)} s`} />
        <ReadoutRow label="isBuffering" value={String(status.isBuffering)} />
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>diagnostics</Text>
        <ReadoutRow label="isLoaded" value={String(status.isLoaded)} />
        <ReadoutRow label="playbackState" value={orDash(status.playbackState)} />
        <ReadoutRow label="timeControlStatus" value={orDash(status.timeControlStatus)} />
        <ReadoutRow label="waiting reason" value={orDash(status.reasonForWaitingToPlay)} />
        <ReadoutRow label="muted" value={String(status.mute)} />
        <ReadoutRow label="didJustFinish" value={String(status.didJustFinish)} />
        <ReadoutRow label="error" value={orDash(status.error)} tone={status.error ? 'warn' : 'normal'} />
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>status updates · phase 3 audio-clock input</Text>
        <ReadoutRow label="requested" value={`${UPDATE_INTERVAL_MS} ms`} />
        <ReadoutRow label="measured avg" value={measured ? `${summary.avg.toFixed(1)} ms` : '—'} />
        <ReadoutRow
          label="min / max"
          value={measured ? `${summary.min.toFixed(1)} / ${summary.max.toFixed(1)} ms` : '—'}
        />
        <ReadoutRow label="last" value={measured ? `${summary.last.toFixed(1)} ms` : '—'} />
        <ReadoutRow label="samples" value={`${summary.count} of ${SAMPLE_WINDOW}`} />
        <ReadoutRow
          label="ticks"
          value={measured ? `${ticks}  (≈ ${(1000 / summary.avg).toFixed(1)}/s)` : `${ticks}`}
        />
        <Text style={styles.panelHint}>
          requested beside measured, so a platform clamp to a slower cadence reads as a finding rather
          than a bug. Report the number as shown.
        </Text>
      </View>
    </>
  );
}

function ReadoutRow({
  label,
  value,
  tone = 'normal',
}: {
  label: string;
  value: string;
  tone?: 'normal' | 'warn';
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, tone === 'warn' && styles.rowValueWarn]}>{value}</Text>
    </View>
  );
}

function summarise(samples: number[]): IntervalSummary {
  if (samples.length === 0) return EMPTY_SUMMARY;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let total = 0;
  for (const sample of samples) {
    if (sample < min) min = sample;
    if (sample > max) max = sample;
    total += sample;
  }
  return {
    count: samples.length,
    avg: total / samples.length,
    min,
    max,
    last: samples[samples.length - 1],
  };
}

/** Integers print as integers; fractional pixels keep one decimal. Mirrors `app/spike/index.tsx`. */
function fmt(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** Empty native strings read as "no information", not as a blank cell. */
function orDash(value: string | null | undefined): string {
  return value === null || value === undefined || value === '' ? '—' : value;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const styles = StyleSheet.create({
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
  title: {
    ...typography.title,
    fontSize: 22,
  },
  subtitle: {
    ...typography.label,
    color: colors.textSecondary,
  },
  passCard: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.accent,
    gap: 4,
  },
  passLabel: {
    ...typography.label,
    color: colors.accent,
  },
  passText: {
    ...typography.readout,
    fontSize: 15,
    lineHeight: 20,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  button: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 6,
    backgroundColor: colors.accent,
  },
  buttonSecondary: {
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
  },
  buttonUsed: {
    opacity: 0.4,
  },
  buttonPressed: {
    opacity: 0.7,
  },
  buttonLabel: {
    ...typography.label,
    fontSize: 15,
    letterSpacing: 0.8,
    color: colors.background,
  },
  stageLine: {
    ...typography.readout,
    fontFamily: fonts.mono,
    color: colors.textSecondary,
  },
  logBox: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 6,
    backgroundColor: colors.surface,
    gap: 3,
  },
  logLine: {
    ...typography.readout,
    fontFamily: fonts.mono,
    fontSize: 12,
    lineHeight: 17,
  },
  logMuted: {
    ...typography.readout,
    fontFamily: fonts.mono,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  panel: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: colors.surface,
    gap: 3,
  },
  panelTitle: {
    ...typography.label,
    fontSize: 11,
    color: colors.textSecondary,
  },
  panelHint: {
    ...typography.label,
    fontSize: 11,
    lineHeight: 15,
    color: colors.textSecondary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  rowLabel: {
    ...typography.label,
    width: 128,
  },
  rowValue: {
    ...typography.readout,
    fontFamily: fonts.mono,
    flexShrink: 1,
  },
  rowValueWarn: {
    // A literal, not a theme token: `theme.ts` has no failure colour and adding
    // one for a single spike readout would be inventing design-system shape.
    color: '#FF8A8A',
  },
});
