/**
 * The diagnostics overlay — phase 3, milestone 8.
 *
 * A compact two-column panel over the HUD, opened by a long press on the pause button
 * (`Hud.tsx` owns the gesture). It is the screen that makes the one device session
 * productive: every number `docs/gameplay-tuning.md` has to record is printed here, and the
 * **Copy report** button turns the whole panel into one plain-text block in phase 1's report
 * style, so the session's evidence reaches the repository as text rather than from memory.
 *
 * # What it shows, and why each number is on it
 *
 * | Left column (the clock) | Right column (the judgement) |
 * |---|---|
 * | status interval p50/p95/max | signed mean delta (`input − note`) |
 * | anchor error p50/p95/max, beside `12 / 30 ms` | `|Δ|` scatter p50/p95/max |
 * | accepted / rejected counts | the same mean per note type |
 * | updates | late inputs, and the frame rate |
 *
 * The two columns are deliberately the two *different* questions: the left is "is the clock
 * good", the right is "is the player timed". A wide anchor error with a clean mean is a clock
 * problem; a clean anchor error with a shifted mean is an offset problem; a shifted mean on
 * one note type alone is that gesture's threshold. The panel is laid out so the three cannot
 * be confused.
 *
 * # The panel must not perturb what it measures
 *
 * The same rule `/dev/clock` follows, and the reason it is stronger here: this panel reports a
 * **frame rate**, and a panel that re-rendered per frame would make that number fiction. So the
 * numbers are snapshotted at `SNAPSHOT_INTERVAL_MS` (4 Hz) from `SessionDiagnostics`, which
 * accumulates at full rate in plain arrays. The frame count is the one thing that runs at frame
 * rate, and it runs in a **worklet** (`useFrameCallback`), writing a shared value the 4 Hz tick
 * reads — so counting frames costs the JS thread nothing.
 *
 * The frame rate is therefore **the rate with this overlay open**, not the game's rate, and
 * both the panel and the copied report say so.
 *
 * # Calibration mode
 *
 * The milestone's second job: a 30-second pass of taps on the beat with no chart, whose mean
 * signed delta is the recommended `offsetMs`. The recommendation's sign is the setting's:
 * `delta = tap − beat`, so a positive mean means the taps were late, which means the audio the
 * player was following arrives late relative to the visuals — "positive offset means audio is
 * late relative to the visuals". The number is printed with the sign spelled out in words
 * beside it, because a sign read backwards would double the error it was meant to cancel.
 *
 * **Calibration taps come through `GameSurface`, not through this overlay.** That is the one
 * design decision here worth arguing: the offset is a correction applied to *judged notes*, so
 * the thing to calibrate is the pipeline that judges them — the native touch timestamp
 * converted by `mapping.ts`. A tap on an overlay `Pressable` would measure that handler's JS
 * latency instead, which is precisely one of the errors the measurement exists to remove. So
 * while a pass is running this component shrinks to a top strip that passes touches through to
 * the playfield underneath, and the route feeds the taps to the accumulator from `onSample`.
 *
 * # Why RN views rather than Skia text
 *
 * `Hud.tsx`'s argument, unchanged: real font metrics, real text layout, and `Pressable` rows.
 * The overlay is entirely outside the canvas and positioned in stage px over it.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';

import {
  CRITERION_MAX_MS,
  CRITERION_P95_MS,
  SNAPSHOT_INTERVAL_MS,
  criterionVerdict,
  formatDiagnosticsReport,
  gestureEvidence,
  type DiagnosticsSnapshot,
  type SessionDiagnostics,
} from '@/game/diagnostics';
import { CLOCK_SYNC_TOLERANCE_MS } from '@/game/clockSync';
import type { StageMetrics } from '@/ui/stageMetrics';
import { colors, fonts, type as typography } from '@/ui/theme';

/** The four clock rejection kinds, in the order the panel prints them. */
const REJECTION_ORDER = ['duplicate', 'non-monotone', 'backwards', 'invalid'] as const;

export type DevOverlayProps = {
  metrics: StageMetrics;
  /** The live accumulator. The overlay reads snapshots and writes verdicts. */
  diagnostics: SessionDiagnostics;
  songId: string;
  difficulty: string;
  /** `performance.now()`-domain song position, for ageing the calibration pass. */
  readSongTimeMs: () => number;
  /** The tier's Bad window — a tap further than this from a beat is not evidence. */
  badWindowMs: number;
  /** Whether the route is running a calibration pass (it owns the audio transport). */
  calibrating: boolean;
  onStartCalibration: () => void;
  onStopCalibration: () => void;
  onClose: () => void;
};

export function DevOverlay({
  metrics,
  diagnostics,
  songId,
  difficulty,
  readSongTimeMs,
  badWindowMs,
  calibrating,
  onStartCalibration,
  onStopCalibration,
  onClose,
}: DevOverlayProps) {
  /*
   * The frame counter. A shared value so the increment happens on the UI runtime and the JS
   * thread's 4 Hz tick only ever *reads* it: counting frames must not compete with the frames
   * it is counting.
   */
  const frames = useSharedValue(0);

  useFrameCallback(() => {
    'worklet';
    frames.value += 1;
  }, true);

  const [snapshot, setSnapshot] = useState<DiagnosticsSnapshot>(() => diagnostics.snapshot());
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [copyDetail, setCopyDetail] = useState('');

  /**
   * The reading the 4 Hz tick needs from the *latest* render, in a ref: `readSongTimeMs` is a
   * stable callback, but the accumulator is read through this so the interval is not torn down
   * and rebuilt on every render (which would also restart the sampling clock).
   */
  const readRef = useRef({ readSongTimeMs, diagnostics });
  readRef.current = { readSongTimeMs, diagnostics };

  /* The previous tick's frame count and instant, for the rate. */
  const frameSampleRef = useRef<{ frames: number; atMs: number } | null>(null);

  useEffect(() => {
    const tick = () => {
      const nowMs = Date.now();
      const live = readRef.current;
      const counted = Math.max(0, Math.round(frames.value));

      const previous = frameSampleRef.current;
      frameSampleRef.current = { frames: counted, atMs: nowMs };

      if (previous === null) {
        // Nothing to divide by yet: the first tick only establishes the baseline.
        live.diagnostics.recordFrameRate(Number.NaN, counted);
      } else if (nowMs > previous.atMs) {
        const painted = counted - previous.frames;
        // A negative `painted` would mean the counter went backwards (a remount); reporting it
        // as a rate would print nonsense where the panel claims a measurement.
        if (painted >= 0) {
          live.diagnostics.recordFrameRate((painted * 1000) / (nowMs - previous.atMs), counted);
        }
      }

      setSnapshot(live.diagnostics.snapshot(live.readSongTimeMs()));
    };

    tick();
    const handle = setInterval(tick, SNAPSHOT_INTERVAL_MS);
    return () => clearInterval(handle);
  }, [frames]);

  /*
   * End the pass when its 30 seconds are up. The route owns the audio, so this only asks it to
   * stop; the accumulator already refuses a tap past the window, which is what makes the
   * auto-stop a convenience rather than the thing that keeps the numbers honest.
   */
  useEffect(() => {
    if (calibrating && snapshot.calibration.complete) onStopCalibration();
  }, [calibrating, snapshot.calibration.complete, onStopCalibration]);

  const copy = useCallback(async () => {
    const report = formatDiagnosticsReport(diagnostics.snapshot(readSongTimeMs()), {
      songId,
      difficulty,
      stageWidth: metrics.stageWidth,
      stageHeight: metrics.stageHeight,
      now: new Date(),
    });

    try {
      const ok = await Clipboard.setStringAsync(report);
      // `setStringAsync` resolves a boolean and `false` means the block did not reach the
      // clipboard. Assuming success would cost the session its only output — the rule
      // `SpikeReport` and `/dev/clock` both follow.
      setCopyState(ok ? 'copied' : 'failed');
      setCopyDetail(ok ? `${report.length} chars` : 'clipboard returned false');
    } catch (error) {
      setCopyState('failed');
      setCopyDetail(error instanceof Error ? error.message : String(error));
    }
  }, [diagnostics, difficulty, metrics.stageHeight, metrics.stageWidth, readSongTimeMs, songId]);

  const cycleGesture = useCallback(
    (row: number) => {
      diagnostics.cycleGestureVerdict(snapshot.gestures[row].type);
      // The tick re-renders within 250 ms; updating now makes the tap feel immediate.
      setSnapshot(diagnostics.snapshot(readSongTimeMs()));
    },
    [diagnostics, readSongTimeMs, snapshot.gestures],
  );

  const { clock, judgement, frames: frameInfo, calibration } = snapshot;
  const criterion = criterionVerdict(snapshot);

  /*
   * While calibrating, everything but a slim strip is transparent to touches: the taps have to
   * reach `GameSurface` so the measurement is of the real input path. `box-none` on the root and
   * `auto` on the strip is the exact combination — a plain `none` on the root would also make
   * the stop button unreachable.
   */
  if (calibrating) {
    return (
      <View style={styles.strip} pointerEvents="box-none" testID="dev-overlay-calibrating">
        <View style={styles.stripPanel} pointerEvents="auto">
          <Text style={styles.stripTitle} numberOfLines={1}>
            calibration · {(calibration.remainingMs / 1000).toFixed(1)} s left · tap the playfield on the beat
          </Text>
          <View style={styles.stripRow}>
            <StripFact label="taps" value={String(calibration.taps)} />
            <StripFact label="mean" value={signed(calibration.meanDeltaMs)} />
            <StripFact
              label="offsetMs"
              value={
                calibration.recommendedOffsetMs === null
                  ? '—'
                  : calibration.recommendedOffsetMs.toFixed(1)
              }
              accent
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Stop calibration"
              onPress={onStopCalibration}
              style={({ pressed }) => [styles.stripButton, pressed && styles.pressed]}>
              <Text style={styles.stripButtonLabel}>stop</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.overlay} testID="dev-overlay">
      <View style={styles.header}>
        <Text style={styles.title}>Diagnostics</Text>
        <Text style={styles.headerMeta} numberOfLines={1}>
          {songId} · {difficulty} · hold pause again to close
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close diagnostics"
          onPress={onClose}
          style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}>
          <Text style={styles.closeLabel}>close</Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Two columns: what the clock did, and how the player was timed. */}
        <View style={styles.columns}>
          <View style={styles.column}>
            <Panel title="clock · status interval">
              <Row label="count" value={String(clock.interval.count)} />
              <Row label="p50" value={ms(clock.interval.p50)} />
              <Row label="p95" value={ms(clock.interval.p95)} />
              <Row label="max" value={ms(clock.interval.max)} />
            </Panel>

            <Panel title={`clock · anchor error |ms| · ${CRITERION_P95_MS} / ${CRITERION_MAX_MS}`}>
              <Row label="count" value={String(clock.error.count)} />
              <Row label="p50" value={ms(clock.error.p50)} />
              <Row
                label="p95"
                value={ms(clock.error.p95)}
                tone={over(clock.error.p95, CRITERION_P95_MS) ? 'bad' : 'normal'}
              />
              <Row
                label="max"
                value={ms(clock.error.max)}
                tone={over(clock.error.max, CRITERION_MAX_MS) ? 'bad' : 'normal'}
              />
              <Row label="mean signed" value={signed(clock.meanSignedResidualMs)} />
              <Text style={[styles.hint, criterion === 'not met' && styles.badText]}>
                {criterionText(criterion)}
              </Text>
            </Panel>

            <Panel title="clock · samples">
              <Row label="updates" value={String(clock.updates)} />
              <Row label="accepted" value={String(clock.accepted)} />
              {REJECTION_ORDER.map(kind => (
                <Row key={kind} label={kind} value={String(clock.rejected[kind])} />
              ))}
            </Panel>
          </View>

          <View style={styles.column}>
            <Panel title="judgement · signed delta">
              <Row label="judged" value={String(judgement.judged)} />
              <Row label="mean" value={signed(judgement.meanDeltaMs)} />
              <Row label="bias" value={biasWord(judgement.meanDeltaMs)} />
            </Panel>

            <Panel title="judgement · scatter |ms|">
              <Row label="p50" value={ms(judgement.scatter.p50)} />
              <Row label="p95" value={ms(judgement.scatter.p95)} />
              <Row label="max" value={ms(judgement.scatter.max)} />
            </Panel>

            <Panel title="judgement · per note type">
              {judgement.byType.map(row => (
                <Row
                  key={row.type}
                  label={row.type}
                  value={row.judged === 0 ? '—' : `${signed(row.meanDeltaMs)} (${row.judged})`}
                />
              ))}
            </Panel>

            <Panel title="session">
              <Row
                label="late inputs"
                value={String(judgement.lateMisses)}
                tone={judgement.lateMisses > 0 ? 'warn' : 'normal'}
              />
              <Row label="frame rate" value={fps(frameInfo.fps)} />
              <Row label="frames" value={String(frameInfo.count)} />
              <Text style={styles.hint}>frame rate is with this panel open, not the game’s rate.</Text>
            </Panel>

            {/*
             * The clock sync — the flakiness fix's own evidence.
             *
             * Two rows and not one, because they answer different questions. `renderer lead` is what
             * the device did: a positive number means the picture was drawn ahead of the audio, and
             * that is the direction that makes a note look hittable while the judge is not yet
             * inside its window — the reported "the notes fly by but I cannot hit them". `peak` is
             * the worst of it this session, which is the number that says whether the defect was
             * present at all. `correction` is what the reconciliation did about it, so a high peak
             * with a zero correction reads as "the fix never engaged here" rather than as a fix
             * that failed.
             */}
            <Panel title="clock sync · picture vs audio">
              <Row
                label="renderer lead"
                value={signed(snapshot.sync.leadMs)}
                tone={snapshot.sync.leadMs > CLOCK_SYNC_TOLERANCE_MS ? 'warn' : 'normal'}
              />
              <Row
                label="peak lead"
                value={signed(snapshot.sync.peakMs)}
                tone={snapshot.sync.peakMs > CLOCK_SYNC_TOLERANCE_MS ? 'warn' : 'normal'}
              />
              <Row label="correction" value={signed(snapshot.sync.correctionMs)} />
              <Row label="moves" value={String(snapshot.sync.corrections)} />
              <Text style={styles.hint}>
                positive lead = notes drawn ahead of the audio. Under {CLOCK_SYNC_TOLERANCE_MS} ms is
                invisible; a peak well over it with zero moves means the reconciliation never engaged.
              </Text>
            </Panel>

            {/*
             * The haptics chain — bug-fix pass.
             *
             * Three counts, because "never felt" can fail at three different links and the code
             * cannot tell which: `gated` means the player's toggle refused the cue (a save
             * problem), `fired` means it reached the native call (so the device, the audio session
             * or Low Power Mode is the suspect), and `failed` means the call threw or rejected.
             * None of them is a sensation — no JS can know whether a phone hummed — so they are
             * printed side by side with no arithmetic combining them.
             */}
            <Panel title="haptics · the chain, not a sensation">
              <Row label="gated (toggle off)" value={String(snapshot.haptics.gated)} />
              <Row label="fired (device call)" value={String(snapshot.haptics.fired)} />
              <Row
                label="failed (threw/rejected)"
                value={String(snapshot.haptics.failed)}
                tone={snapshot.haptics.failed > 0 ? 'warn' : 'normal'}
              />
              <Text style={styles.hint}>
                fired with nothing felt points at the phone: Low Power Mode, the ringer, or the audio session.
              </Text>
            </Panel>
          </View>
        </View>

        {/* Calibration. */}
        <View style={styles.widePanel}>
          <Text style={styles.panelTitle}>calibration · tap on the beat, no chart</Text>
          <Row
            label="last pass"
            value={
              calibration.taps === 0 && calibration.recommendedOffsetMs === null
                ? 'not run'
                : `${calibration.taps} taps · mean ${signed(calibration.meanDeltaMs)}`
            }
          />
          <Row
            label="recommended offsetMs"
            value={
              calibration.recommendedOffsetMs === null ? 'not run' : calibration.recommendedOffsetMs.toFixed(1)
            }
            tone={calibration.recommendedOffsetMs === null ? 'normal' : 'accent'}
          />
          <Text style={styles.hint}>
            30 seconds of taps over a playing song with no chart; the playfield becomes the tap
            target so the real touch pipeline is what gets measured. A tap further than {badWindowMs} ms
            from a beat is discarded, as a Miss would be. Positive means audio is late relative to the
            visuals — the same sign the Offset setting uses.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Start calibration"
            accessibilityHint="Plays the song for thirty seconds and measures your taps against its beat"
            onPress={onStartCalibration}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
            <Text style={styles.buttonLabel}>start calibration</Text>
          </Pressable>
        </View>

        {/* One row per gesture, the person's verdict, derived evidence beside it. */}
        <View style={styles.widePanel}>
          <Text style={styles.panelTitle}>gestures · tap a row to cycle pass → fail → not-run</Text>
          {snapshot.gestures.map((row, index) => (
            <Pressable
              key={row.type}
              accessibilityRole="button"
              accessibilityLabel={`${row.type} verdict: ${row.verdict}`}
              accessibilityHint="Cycles pass, fail, not run"
              onPress={() => cycleGesture(index)}
              style={({ pressed }) => [styles.gestureRow, pressed && styles.pressed]}
              testID={`gesture-${row.type}`}>
              <Text style={styles.rowLabel}>{row.type}</Text>
              <Text
                style={[
                  styles.verdict,
                  row.verdict === 'pass' && styles.verdictPass,
                  row.verdict === 'fail' && styles.verdictFail,
                ]}>
                {row.verdict === 'pass' ? 'PASS' : row.verdict === 'fail' ? 'FAIL' : 'NOT-RUN'}
              </Text>
              <Text style={styles.gestureEvidence} numberOfLines={1}>
                {gestureEvidence(row)}
              </Text>
            </Pressable>
          ))}
          <Text style={styles.hint}>
            a verdict is yours: the evidence beside it says how many notes were judged and how, and
            NOT-RUN is not a pass.
          </Text>
        </View>

        <View style={styles.copyFooter}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Copy the diagnostics report block"
            onPress={() => {
              void copy();
            }}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            testID="copy-report">
            <Text style={styles.buttonLabel}>Copy report</Text>
          </Pressable>
          <Text style={[styles.hint, copyState === 'failed' && styles.badText]} numberOfLines={2}>
            {copyState === 'idle'
              ? 'one plain-text block, ready for docs/gameplay-tuning.md'
              : copyState === 'copied'
                ? `copied · ${copyDetail}`
                : `copy failed · ${copyDetail}`}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Bits                                                                       */
/* -------------------------------------------------------------------------- */

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle} numberOfLines={1}>
        {title}
      </Text>
      {children}
    </View>
  );
}

/** One fact in the calibration strip: a label above a value, small enough to sit in a bar. */
function StripFact({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={styles.stripFact}>
      <Text style={styles.stripFactLabel}>{label}</Text>
      <Text style={[styles.stripFactValue, accent && styles.accentText]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function Row({
  label,
  value,
  tone = 'normal',
}: {
  label: string;
  value: string;
  tone?: 'normal' | 'warn' | 'bad' | 'accent';
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text
        style={[
          styles.rowValue,
          tone === 'warn' && styles.warnText,
          tone === 'bad' && styles.badText,
          tone === 'accent' && styles.accentText,
        ]}
        numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

/** A millisecond readout to one decimal, or the dash that means "nothing measured yet". */
function ms(value: number): string {
  return Number.isFinite(value) ? value.toFixed(1) : '—';
}

/** A readout that keeps its sign, because here the sign is the finding. */
function signed(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return `${value >= 0 ? '+' : ''}${value.toFixed(1)}`;
}

/** A rate to one decimal, or a dash before the first measurement. */
function fps(value: number): string {
  return Number.isFinite(value) && value > 0 ? `${value.toFixed(1)} fps` : '—';
}

/** Whether a measured value is past its limit. `NaN` is "not measured", not "over". */
function over(value: number, limit: number): boolean {
  return Number.isFinite(value) && value > limit;
}

/**
 * The mean as words, because the sign is what a person acts on.
 *
 * Dead-band ±1 ms: below that the mean is noise on a phone's touch stream, and calling +0.4 ms
 * "late" would invite an offset for something nobody can feel.
 */
function biasWord(meanDeltaMs: number): string {
  if (!Number.isFinite(meanDeltaMs)) return 'no data';
  if (meanDeltaMs > 1) return `late ${meanDeltaMs.toFixed(1)} ms`;
  if (meanDeltaMs < -1) return `early ${Math.abs(meanDeltaMs).toFixed(1)} ms`;
  return 'centred';
}

function criterionText(verdict: 'met' | 'not met' | 'no data'): string {
  if (verdict === 'no data') return 'criterion: no samples yet';
  return verdict === 'met'
    ? `criterion: met so far (p95 ≤ ${CRITERION_P95_MS}, max ≤ ${CRITERION_MAX_MS})`
    : `criterion: not met so far (p95 ≤ ${CRITERION_P95_MS}, max ≤ ${CRITERION_MAX_MS})`;
}

/* -------------------------------------------------------------------------- */
/* Styles                                                                     */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  /**
   * Full-stage, over everything. Opaque enough to read numbers against the playfield and
   * translucent enough that a glance at the screen still says "a game is under this".
   */
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(8, 8, 14, 0.94)',
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 4,
  },
  title: {
    ...typography.label,
    fontSize: 13,
    letterSpacing: 1.2,
    color: colors.accent,
  },
  headerMeta: {
    ...typography.label,
    fontSize: 10,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  closeButton: {
    marginLeft: 'auto',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
  },
  closeLabel: {
    ...typography.label,
    fontSize: 11,
    color: colors.textPrimary,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    gap: 6,
    paddingBottom: 10,
  },
  columns: {
    flexDirection: 'row',
    gap: 6,
  },
  column: {
    flex: 1,
    gap: 6,
  },
  panel: {
    paddingHorizontal: 7,
    paddingVertical: 5,
    borderRadius: 5,
    backgroundColor: colors.surface,
    gap: 1,
  },
  widePanel: {
    paddingHorizontal: 7,
    paddingVertical: 6,
    borderRadius: 5,
    backgroundColor: colors.surface,
    gap: 3,
  },
  panelTitle: {
    ...typography.label,
    fontSize: 9,
    letterSpacing: 0.8,
    color: colors.accent,
    marginBottom: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowLabel: {
    ...typography.label,
    fontSize: 10,
    color: colors.textSecondary,
    minWidth: 74,
  },
  rowValue: {
    ...typography.readout,
    fontSize: 10.5,
    fontFamily: fonts.mono,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  hint: {
    ...typography.label,
    fontSize: 9,
    lineHeight: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  badText: {
    color: '#FF6B6B',
  },
  warnText: {
    color: '#F5C861',
  },
  accentText: {
    color: colors.accent,
  },

  /* The calibration strip: a bar across the top so the playfield stays tappable. */
  strip: {
    position: 'absolute',
    top: 0,
    right: 0,
    left: 0,
    alignItems: 'center',
    paddingTop: 6,
  },
  stripPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: 'rgba(8, 8, 14, 0.9)',
  },
  stripTitle: {
    ...typography.label,
    fontSize: 11,
    color: colors.accent,
    letterSpacing: 0.5,
  },
  stripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stripFact: {
    alignItems: 'flex-start',
  },
  stripFactLabel: {
    ...typography.label,
    fontSize: 8,
    letterSpacing: 0.8,
    color: colors.textSecondary,
  },
  stripFactValue: {
    ...typography.readout,
    fontSize: 13,
    fontFamily: fonts.mono,
    color: colors.textPrimary,
  },
  stripButton: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
  },
  stripButtonLabel: {
    ...typography.label,
    fontSize: 11,
    color: colors.textPrimary,
  },

  /* Gesture rows. */
  gestureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 3,
    paddingHorizontal: 4,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
  },
  verdict: {
    ...typography.label,
    fontSize: 10,
    letterSpacing: 1,
    color: colors.textSecondary,
    minWidth: 52,
  },
  verdictPass: {
    color: colors.accent,
  },
  verdictFail: {
    color: '#FF6B6B',
  },
  gestureEvidence: {
    ...typography.readout,
    fontSize: 9.5,
    fontFamily: fonts.mono,
    color: colors.textSecondary,
    flexShrink: 1,
  },

  /* Buttons. */
  copyFooter: {
    gap: 3,
  },
  button: {
    marginTop: 4,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 6,
    backgroundColor: colors.accent,
    alignItems: 'center',
  },
  buttonLabel: {
    ...typography.label,
    fontSize: 12,
    color: colors.textPrimary,
  },
  pressed: {
    opacity: 0.6,
  },
});
