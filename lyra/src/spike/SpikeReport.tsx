import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';

import { RENDER_BACKEND } from '@/config/renderBackend';
import type { StageMetrics } from '@/ui/DesignStage';
import { colors, fonts, type as typography } from '@/ui/theme';

import { readAudioInterval } from './AudioProbe';
import { orUnknown, type DeviceFacts } from './deviceFacts';
import {
  PROBE_KEYS,
  PROBE_LABELS,
  setProbeResult,
  useProbeResult,
  useProbeResults,
  type ProbeKey,
  type ProbeResults,
  type Verdict,
} from './results';

/**
 * `SpikeReport` — the session's only artifact channel.
 *
 * ## Why this exists
 *
 * The run has no mid-phase pause (plan, "How the no-pause constraint shapes this
 * plan"), so the phone session happens once and nothing it observes can reach
 * the repository by itself. The bridge is a **paste-back block**: the person
 * records four verdicts and notes here, presses Copy report, and milestone 7
 * transcribes the block into `lyra/docs/device-testing.md`. That is why the
 * block is a fixed, greppable, one-line-per-fact shape rather than prose.
 *
 * ## Two halves, in this order
 *
 * 1. `formatReport` / `formatInterval` — pure functions, no React, no hooks.
 *    The block's shape is decided there, so it can be read and reviewed without
 *    running anything.
 * 2. The UI — four rows bound directly to `./results`, and a copy button. There
 *    is no local draft state: typing a note calls `setProbeResult`, so the store
 *    stays the single source of truth and the harness never shows a different
 *    note from the one the report would print.
 *
 * ## Honesty rules
 *
 * - **`not-run` is never displayed as green.** The row shows its literal verdict,
 *   the header line counts how many probes are recorded, and the report says
 *   `NOT-RUN` for a probe nobody has judged.
 * - **"committed", not "verified".** The block prints the backend constant
 *   because phase 3 reads it; the constant is not evidence that Skia drew. Only
 *   milestone 7 may flip it, on the device's evidence.
 * - **The audio interval is the *last* sample, not an average.** `readAudioInterval()`
 *   exposes one number (avg/min/max live on the audio screen's own readout), so
 *   the line says "last" and prints `no sample` before the probe has run.
 * - **A copy that did nothing is reported.** `Clipboard.setStringAsync` resolves
 *   a boolean, so `false` and a rejection are both surfaced; silently assuming
 *   success would cost the session its only output.
 *
 * Environment is passed **in as props** (`metrics`, `orientation`, `lock`,
 * `device`) rather than subscribed to here: `app/spike/index.tsx` already measures and
 * polls them, and one subscription cannot disagree with itself.
 */

/* -------------------------------------------------------------------------- */
/* The report block — pure                                                    */
/* -------------------------------------------------------------------------- */

/** `null`-safe, `NaN`-safe interval text. Deliberately says "last", not "avg". */
export function formatInterval(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'no sample (run the audio probe)';
  return `${ms.toFixed(1)} ms (last)`;
}

export type ReportInput = {
  device: DeviceFacts;
  orientation: string;
  lock: string;
  metrics: StageMetrics;
  /** Result of `readAudioInterval()`. `NaN` before the audio probe has run. */
  audioInterval: number;
  results: ProbeResults;
  /** Injected so the caller — and a test — can pin the timestamp. */
  now: Date;
};

const VERDICT_TEXT: Readonly<Record<Verdict, string>> = {
  pass: 'PASS',
  fail: 'FAIL',
  'not-run': 'NOT-RUN',
};

/**
 * The single plain-text block the session pastes back. One fact per line, keys
 * in a fixed order, so milestone 7 can grep each one and the doc's results table
 * can be filled without interpretation.
 *
 * Text only: no markdown, no box drawing, no tabs. It is pasted into a terminal,
 * a chat message and a markdown file in turn, and line-per-fact survives all
 * three.
 */
export function formatReport(input: ReportInput): string {
  const { device, orientation, lock, metrics, audioInterval, results, now } = input;

  const expoGo =
    device.expoVersion === null
      ? `expo go: not detected (${device.executionEnvironment})`
      : `expo go: ${device.expoVersion} · ${device.executionEnvironment}`;

  const recorded = PROBE_KEYS.filter(probe => results[probe].verdict !== 'not-run').length;

  const lines: string[] = [
    'lyra device spike — report',
    `session: ${now.toISOString()}`,
    `device: ${orUnknown(device.modelName)} (${orUnknown(device.modelId)})${device.isDevice ? '' : ' · SIMULATOR'}`,
    `ios: ${orUnknown(device.osVersion)} (${orUnknown(device.osBuildId)})`,
    `sdk: ${orUnknown(device.sdkVersion)}`,
    expoGo,
    `window / insets: ${fmt(metrics.windowWidth)} × ${fmt(metrics.windowHeight)} · t ${fmt(metrics.insets.top)} · r ${fmt(metrics.insets.right)} · b ${fmt(metrics.insets.bottom)} · l ${fmt(metrics.insets.left)}`,
    `stage: ${fmt(metrics.stageWidth)} × ${fmt(metrics.stageHeight)} · scale ${metrics.scale.toFixed(3)} · ${metrics.constrainedBy}-bound`,
    `orientation: ${orientation} · lock: ${lock}`,
    `backend committed: ${RENDER_BACKEND}`,
    `audio status interval: ${formatInterval(audioInterval)}`,
    '',
    ...PROBE_KEYS.map(probe => {
      const { verdict, note } = results[probe];
      return `${probe}: ${VERDICT_TEXT[verdict]} — ${note.trim() === '' ? '(no note)' : note.trim()}`;
    }),
    `recorded: ${recorded} of ${PROBE_KEYS.length}`,
  ];

  return lines.join('\n');
}

/* -------------------------------------------------------------------------- */
/* The UI                                                                     */
/* -------------------------------------------------------------------------- */

type CopyState = 'idle' | 'copied' | 'failed';

export type SpikeReportProps = {
  device: DeviceFacts;
  orientation: string;
  lock: string;
  metrics: StageMetrics;
};

export function SpikeReport({ device, orientation, lock, metrics }: SpikeReportProps) {
  const results = useProbeResults();
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const [copyDetail, setCopyDetail] = useState('');
  const [audioInterval, setAudioInterval] = useState<number>(() => readAudioInterval());

  /**
   * `readAudioInterval()` is a module-level read, not a subscription, so the
   * harness sees a fresh value only when it re-reads. Re-focusing this screen is
   * exactly the moment a person returns from the audio probe, so that is when the
   * readout refreshes.
   */
  useFocusEffect(
    useCallback(() => {
      setAudioInterval(readAudioInterval());
    }, []),
  );

  // A stale "copied" badge on a *new* report would be a lie about the clipboard.
  useEffect(() => {
    setCopyState('idle');
    setCopyDetail('');
  }, [results]);

  const recorded = PROBE_KEYS.filter(probe => results[probe].verdict !== 'not-run').length;

  const copy = useCallback(async () => {
    const text = formatReport({
      device,
      orientation,
      lock,
      metrics,
      audioInterval: readAudioInterval(),
      results,
      now: new Date(),
    });
    try {
      const ok = await Clipboard.setStringAsync(text);
      // The returned boolean is the only signal: a `false` here means the
      // clipboard did not take the block, and the session must not proceed as if
      // it had.
      setCopyState(ok ? 'copied' : 'failed');
      setCopyDetail(ok ? `${text.length} chars` : 'clipboard returned false');
    } catch (error) {
      setCopyState('failed');
      setCopyDetail(error instanceof Error ? error.message : String(error));
    }
  }, [device, lock, metrics, orientation, results]);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>session report</Text>
        <Text style={styles.subtitle}>
          {recorded} of {PROBE_KEYS.length} recorded · {audioIntervalLine(audioInterval)}
        </Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}>
        {PROBE_KEYS.map(probe => (
          <ProbeRow key={probe} probe={probe} />
        ))}

        <Text style={styles.hint}>
          A probe screen re-publishes its own result when you use it, replacing a note typed here
          for that probe (haptics does this on every press). Type notes after the probe, not before.
        </Text>
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Copy the report block to the clipboard"
          accessibilityHint="Puts the plain-text report on the clipboard so it can be pasted back into the session"
          onPress={() => {
            void copy();
          }}
          style={({ pressed }) => [styles.copyButton, pressed && styles.pressed]}>
          <Text style={styles.copyLabel}>Copy report</Text>
        </Pressable>
        <Text
          style={[styles.copyStatus, copyState === 'failed' && styles.copyStatusBad]}
          numberOfLines={2}>
          {copyState === 'idle'
            ? 'one block, plain text — paste it back into the session'
            : copyState === 'copied'
              ? `copied · ${copyDetail}`
              : `copy failed · ${copyDetail}`}
        </Text>
      </View>
    </View>
  );
}

/**
 * One probe: its label, its current verdict, the pass/fail pair, and the note.
 *
 * Deliberately not disabled at any point — a partial report is worth more than
 * no report, and the session has only one chance to produce one.
 */
function ProbeRow({ probe }: { probe: ProbeKey }) {
  const result = useProbeResult(probe);

  return (
    <View style={styles.row}>
      <View style={styles.rowHeader}>
        <Text style={styles.rowLabel}>{PROBE_LABELS[probe]}</Text>
        <Text style={[styles.verdict, verdictStyle[result.verdict]]}>{VERDICT_TEXT[result.verdict]}</Text>
        <View style={styles.buttons}>
          <VerdictButton probe={probe} verdict="pass" result={result} label="pass" />
          <VerdictButton probe={probe} verdict="fail" result={result} label="fail" />
        </View>
      </View>

      <TextInput
        style={styles.noteInput}
        value={result.note}
        onChangeText={text => setProbeResult(probe, result.verdict, text)}
        placeholder="one line — what you saw"
        placeholderTextColor={colors.textSecondary}
        // One line on purpose: the keyboard in landscape covers most of the
        // stage, and a multi-line note is a paragraph in a report that is one
        // line per probe.
        multiline={false}
        maxLength={120}
        returnKeyType="done"
        autoCorrect={false}
        autoCapitalize="none"
        accessibilityLabel={`Note for the ${PROBE_LABELS[probe]} probe`}
      />
    </View>
  );
}

function VerdictButton({
  probe,
  verdict,
  result,
  label,
}: {
  probe: ProbeKey;
  verdict: Exclude<Verdict, 'not-run'>;
  /** The row's current record, so the note travels with the verdict change. */
  result: { verdict: Verdict; note: string };
  label: string;
}) {
  const selected = result.verdict === verdict;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`Mark ${PROBE_LABELS[probe]} ${verdict}`}
      // Pressing the selected verdict again clears it back to `not-run`: a
      // mistap must be undoable without reloading the app (which would wipe the
      // whole store — it is deliberately not persisted). The note is carried
      // through unchanged either way; it is the person's sentence, not the
      // verdict's.
      onPress={() => setProbeResult(probe, selected ? 'not-run' : verdict, result.note)}
      style={({ pressed }) => [
        styles.verdictButton,
        selected && (verdict === 'pass' ? styles.verdictPassButton : styles.verdictFailButton),
        pressed && styles.pressed,
      ]}>
      <Text style={[styles.verdictButtonLabel, selected && styles.verdictButtonLabelSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The interval summary for the header, kept out of the JSX for legibility. */
function audioIntervalLine(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'no audio sample';
  return `audio ${ms.toFixed(1)} ms`;
}

/** Integers print as integers; fractional pixels keep one decimal. Mirrors `app/spike/index.tsx`. */
function fmt(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    gap: 6,
  },
  header: {
    gap: 2,
  },
  title: {
    ...typography.title,
    fontSize: 18,
  },
  subtitle: {
    ...typography.label,
    fontSize: 11,
    color: colors.textSecondary,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    gap: 8,
    paddingBottom: 8,
  },
  row: {
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 6,
    backgroundColor: colors.surface,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowLabel: {
    ...typography.label,
    fontSize: 12,
    letterSpacing: 0.8,
    color: colors.textPrimary,
    minWidth: 76,
  },
  verdict: {
    ...typography.label,
    fontSize: 11,
    letterSpacing: 1,
    minWidth: 62,
  },
  verdictPass: {
    color: colors.accent,
  },
  verdictFail: {
    color: '#FF6B6B',
  },
  verdictMissing: {
    color: colors.textSecondary,
  },
  verdictPassButton: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  verdictFailButton: {
    backgroundColor: '#FF6B6B',
    borderColor: '#FF6B6B',
  },
  buttons: {
    flexDirection: 'row',
    gap: 6,
    marginLeft: 'auto',
  },
  verdictButton: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
    backgroundColor: colors.background,
  },
  verdictButtonLabel: {
    ...typography.label,
    fontSize: 11,
    letterSpacing: 0.8,
    color: colors.textSecondary,
  },
  verdictButtonLabelSelected: {
    color: colors.background,
  },
  noteInput: {
    ...typography.readout,
    fontFamily: fonts.mono,
    fontSize: 12,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 4,
    backgroundColor: colors.background,
    color: colors.textPrimary,
  },
  hint: {
    ...typography.label,
    fontSize: 10,
    lineHeight: 14,
    color: colors.textSecondary,
    paddingHorizontal: 2,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  copyButton: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 6,
    backgroundColor: colors.accent,
  },
  copyLabel: {
    ...typography.label,
    fontSize: 13,
    letterSpacing: 0.8,
    color: colors.background,
  },
  copyStatus: {
    ...typography.label,
    fontSize: 10,
    lineHeight: 13,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  copyStatusBad: {
    color: '#FF6B6B',
  },
  pressed: {
    opacity: 0.7,
  },
});

const verdictStyle: Record<Verdict, object> = {
  pass: styles.verdictPass,
  fail: styles.verdictFail,
  'not-run': styles.verdictMissing,
};
