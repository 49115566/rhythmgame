import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Battery from 'expo-battery';
import * as Haptics from 'expo-haptics';

import type { StageMetrics } from '@/ui/DesignStage';
import { colors, fonts, type as typography } from '@/ui/theme';

import { setProbeResult } from './results';

/**
 * The haptics probe: one labelled button per haptic call the finished game
 * actually makes, so the device session can answer "does the phone hum, and are
 * the six distinguishable?" without inferring it.
 *
 * The six calls are the description's haptic map (§ "Haptics", §175):
 * light impact per tap hit, selection tick on flick, medium impact on break,
 * success on Full Combo, warning on health-critical. `ImpactFeedbackStyle.Soft`,
 * `Rigid`, `AndroidHaptics` and `NotificationFeedbackType.Error` all exist in
 * expo-haptics 58.0.8 and are deliberately **not** here: the milestone names six
 * calls, and milestone 7's pass condition is "all six buttons".
 *
 * Two honesty rules shape this file:
 *
 * 1. **A rejection must be visible.** `impactAsync` and friends resolve whether
 *    or not the phone produced a sensation, and an unhandled rejection reaches
 *    only the console — a silent failure, which is the one outcome this probe
 *    exists to prevent. Every call is `await`ed inside `try`/`catch` and both
 *    outcomes land in the on-screen log.
 * 2. **Resolution is not sensation.** Because the promise resolves either way,
 *    a row that merely resolved is labelled "resolved", not "felt". The person
 *    confirms each call with the felt / not-felt pair; only that word means the
 *    phone hummed. The store record therefore carries the observed counts in its
 *    note, so milestone 7 cannot read a green cell for a silent phone.
 */

/** One haptic call the game makes. `label` is the literal call text, on purpose. */
type HapticCall = {
  id: string;
  /** Rendered verbatim, so the button and the code cannot drift apart. */
  label: string;
  /** The same call the game will make, with the enum member resolved here. */
  run: () => Promise<void>;
};

const CALLS: readonly HapticCall[] = [
  {
    id: 'impact-light',
    label: 'impactAsync(Light)',
    run: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  },
  {
    id: 'impact-medium',
    label: 'impactAsync(Medium)',
    run: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  },
  {
    id: 'impact-heavy',
    label: 'impactAsync(Heavy)',
    run: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy),
  },
  {
    id: 'selection',
    label: 'selectionAsync()',
    run: () => Haptics.selectionAsync(),
  },
  {
    id: 'notification-success',
    label: 'notificationAsync(Success)',
    run: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  },
  {
    id: 'notification-warning',
    label: 'notificationAsync(Warning)',
    run: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
  },
];

/**
 * `last` — pressed and awaiting the person's verdict.
 * `resolved` — the promise resolved; **not** the same as felt.
 * `error` — the call threw or rejected; `message` says why.
 * `felt` / `not-felt` — the person's observation, which outranks resolution.
 */
type RowState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'resolved'; ms: number }
  | { kind: 'error'; message: string }
  | { kind: 'felt' }
  | { kind: 'not-felt' };

type LogEntry = {
  seq: number;
  label: string;
  ok: boolean;
  detail: string;
};

/** Repeated presses must not grow the list without bound (this is a phone screen). */
const LOG_CAP = 40;
/** Rendered entries. The rest stay in state; the on-screen list is the newest. */
const LOG_VISIBLE = 8;

/**
 * Low Power Mode is the one platform condition that makes every haptic a no-op,
 * so the session must record it rather than assume it. `expo-battery` is the only
 * bundled module that exposes it (expo and expo-device do not); 58.0.4 is Expo
 * Go's pin, so this needs no dev client.
 *
 * Read explicitly instead of via `Battery.useLowPowerMode()`: that hook does
 * `.then(setLowPowerMode)` with no `catch`, so a failure would render as "off" —
 * a silent false negative on exactly the state this probe has to report.
 */
type LowPowerReadout =
  | { kind: 'reading' }
  | { kind: 'known'; enabled: boolean }
  | { kind: 'unknown'; message: string };

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function describeRow(state: RowState): { text: string; tone: 'idle' | 'ok' | 'warn' | 'bad' } {
  switch (state.kind) {
    case 'idle':
      return { text: 'not run', tone: 'idle' };
    case 'running':
      return { text: 'running…', tone: 'idle' };
    case 'resolved':
      return { text: `resolved · ${state.ms}ms`, tone: 'warn' };
    case 'error':
      return { text: 'error', tone: 'bad' };
    case 'felt':
      return { text: 'felt', tone: 'ok' };
    case 'not-felt':
      return { text: 'not felt', tone: 'bad' };
  }
}

export function HapticsProbe({ metrics }: { metrics: StageMetrics }) {
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [log, setLog] = useState<LogEntry[]>([]);
  const [lastPressed, setLastPressed] = useState<string | null>(null);
  const [lowPower, setLowPower] = useState<LowPowerReadout>({ kind: 'reading' });

  /** Re-entrancy guard: a row mid-flight must not be pressed twice and double-count. */
  const inFlight = useRef<Set<string>>(new Set());
  const seq = useRef(0);
  /**
   * The rows, also held in a ref. Handlers publish the store record from the
   * next value directly instead of doing it inside a `setState` updater — an
   * updater may run twice, which would double-write the shared store.
   */
  const rowsRef = useRef<Record<string, RowState>>({});

  useEffect(() => {
    let active = true;

    Battery.isLowPowerModeEnabledAsync()
      .then(enabled => {
        if (active) setLowPower({ kind: 'known', enabled });
      })
      .catch((error: unknown) => {
        if (active) setLowPower({ kind: 'unknown', message: errorMessage(error) });
      });

    // Low Power Mode can be toggled mid-session, and the state that matters is
    // the one at press time.
    const subscription = Battery.addLowPowerModeListener(event => {
      if (active) setLowPower({ kind: 'known', enabled: event.lowPowerMode });
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const appendLog = useCallback((entry: Omit<LogEntry, 'seq'>) => {
    seq.current += 1;
    const next = { seq: seq.current, ...entry };
    setLog(current => [next, ...current].slice(0, LOG_CAP));
  }, []);

  /**
   * Fold the row states into the one haptics record the shared store holds.
   * Called after every press and every confirmation, so the store is never stale.
   */
  const publish = useCallback((nextRows: Record<string, RowState>) => {
    const states = CALLS.map(call => nextRows[call.id] ?? { kind: 'idle' as const });
    const pressed = states.filter(
      state => state.kind === 'resolved' || state.kind === 'error' || state.kind === 'felt' || state.kind === 'not-felt',
    ).length;
    const rejected = states.filter(
      (state): state is { kind: 'error'; message: string } => state.kind === 'error',
    );
    const notFelt = states.filter(state => state.kind === 'not-felt');
    const felt = states.filter(state => state.kind === 'felt').length;

    if (pressed === 0) {
      setProbeResult('haptics', 'not-run', 'no call pressed yet');
      return;
    }

    const lowPowerNote =
      lowPower.kind === 'known'
        ? `Low Power Mode ${lowPower.enabled ? 'ON' : 'off'}`
        : lowPower.kind === 'unknown'
          ? `Low Power Mode unreadable (${lowPower.message})`
          : 'Low Power Mode not read yet';

    if (rejected.length > 0) {
      setProbeResult(
        'haptics',
        'fail',
        `${rejected.length}/${CALLS.length} rejected — first: ${rejected[0].message}; ${lowPowerNote}`,
      );
      return;
    }
    if (notFelt.length > 0) {
      setProbeResult(
        'haptics',
        'fail',
        `${notFelt.length} pressed but not felt (resolved) of ${pressed}/${CALLS.length}; ${lowPowerNote}`,
      );
      return;
    }

    const unresolved = CALLS.length - pressed;

    if (unresolved === 0 && felt === CALLS.length) {
      setProbeResult('haptics', 'pass', `all ${CALLS.length} felt and distinguishable; ${lowPowerNote}`);
      return;
    }
    // No rejection and nothing disowned, but not every call has been observed
    // yet. Deliberately **not** `pass`: a partial session must not leave a green
    // cell behind, which is the whole reason resolution is not treated as
    // sensation. The note carries the exact progress for milestone 7.
    setProbeResult(
      'haptics',
      'not-run',
      `incomplete — ${pressed}/${CALLS.length} resolved, ${felt} confirmed felt, ${unresolved} not run; ${lowPowerNote}`,
    );
  }, [lowPower]);

  const applyRow = useCallback(
    (id: string, state: RowState) => {
      const next = { ...rowsRef.current, [id]: state };
      rowsRef.current = next;
      setRows(next);
      publish(next);
    },
    [publish],
  );

  /**
   * Re-publish when the Low Power Mode readout settles or changes. The battery
   * read resolves asynchronously, so a press made in the first moments would
   * otherwise record "not read yet" — or a state the person has since toggled —
   * into the store that milestone 7 transcribes. `setProbeResult` ignores an
   * identical write, so this cannot loop.
   */
  useEffect(() => {
    publish(rowsRef.current);
  }, [lowPower, publish]);

  const press = useCallback(
    async (call: HapticCall) => {
      if (inFlight.current.has(call.id)) return;
      inFlight.current.add(call.id);
      setLastPressed(call.id);
      applyRow(call.id, { kind: 'running' });

      const startedAt = Date.now();
      let ok = false;
      let detail = '';

      try {
        // Awaited inside try on purpose: a synchronous throw from the native
        // module reaches the same catch as a rejection, and neither escapes.
        await call.run();
        const ms = Date.now() - startedAt;
        ok = true;
        detail = `resolved in ${ms}ms — confirm felt below`;
        applyRow(call.id, { kind: 'resolved', ms });
      } catch (error) {
        detail = errorMessage(error);
        applyRow(call.id, { kind: 'error', message: detail });
      } finally {
        inFlight.current.delete(call.id);
        appendLog({ label: call.label, ok, detail });
      }
    },
    [appendLog, applyRow],
  );

  const confirm = useCallback(
    (id: string, felt: boolean) => {
      applyRow(id, felt ? { kind: 'felt' } : { kind: 'not-felt' });
      const call = CALLS.find(candidate => candidate.id === id);
      appendLog({
        label: call ? call.label : id,
        ok: felt,
        detail: felt ? 'confirmed felt' : 'confirmed NOT felt',
      });
    },
    [applyRow, appendLog],
  );

  const lastCall = lastPressed ? CALLS.find(call => call.id === lastPressed) : undefined;
  const lastState = lastPressed ? rows[lastPressed] : undefined;
  const canConfirm = lastState?.kind === 'resolved' || lastState?.kind === 'felt' || lastState?.kind === 'not-felt';

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>Haptics</Text>
          <Text style={styles.subtitle}>milestone 4 · the six calls the game makes</Text>
        </View>
        <Text style={styles.stageReadout}>
          stage {Math.round(metrics.stageWidth)}×{Math.round(metrics.stageHeight)} · {Platform.OS}
        </Text>
      </View>

      <View style={styles.columns}>
        <View style={styles.left}>
          {CALLS.map(call => {
            const state = rows[call.id] ?? { kind: 'idle' as const };
            const described = describeRow(state);
            const running = state.kind === 'running';
            return (
              <Pressable
                key={call.id}
                accessibilityRole="button"
                accessibilityLabel={`Fire ${call.label}`}
                accessibilityHint="Triggers the haptic call and logs the outcome"
                onPress={() => {
                  void press(call);
                }}
                style={({ pressed }) => [styles.callRow, pressed && !running && styles.callRowPressed]}>
                <Text style={styles.callLabel} numberOfLines={1}>
                  {call.label}
                </Text>
                <Text style={[styles.callStatus, toneStyle[described.tone]]} numberOfLines={1}>
                  {described.text}
                </Text>
              </Pressable>
            );
          })}

          <View style={styles.confirmPanel}>
            {canConfirm && lastCall ? (
              <>
                <Text style={styles.confirmPrompt} numberOfLines={1}>
                  {lastCall.label} — did you feel it?
                </Text>
                <View style={styles.confirmButtons}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Confirm ${lastCall.label} felt`}
                    onPress={() => confirm(lastCall.id, true)}
                    style={({ pressed }) => [styles.confirmButton, styles.confirmYes, pressed && styles.callRowPressed]}>
                    <Text style={styles.confirmText}>felt</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Confirm ${lastCall.label} not felt`}
                    onPress={() => confirm(lastCall.id, false)}
                    style={({ pressed }) => [styles.confirmButton, styles.confirmNo, pressed && styles.callRowPressed]}>
                    <Text style={styles.confirmText}>not felt</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <Text style={styles.confirmPrompt}>
                Press a call, then say whether the phone actually hummed.
              </Text>
            )}
          </View>
        </View>

        <View style={styles.right}>
          <Text style={styles.sectionLabel}>log · newest first</Text>
          <View style={styles.log}>
            {log.length === 0 ? (
              <Text style={styles.logEmpty}>no presses yet</Text>
            ) : (
              log.slice(0, LOG_VISIBLE).map(entry => (
                <Text
                  key={entry.seq}
                  style={[styles.logLine, entry.ok ? styles.logOk : styles.logBad]}
                  numberOfLines={2}>
                  {`${entry.ok ? '✓' : '✗'} ${entry.label} · ${entry.detail}`}
                </Text>
              ))
            )}
          </View>

          <View style={styles.notes}>
            <Text style={styles.note}>
              Haptics are <Text style={styles.noteEmphasis}>additive</Text> in Lyra — never the only feedback
              for a hit. Sound and the visual judgement carry the game.
            </Text>
            <Text style={styles.note}>
              <Text style={styles.noteEmphasis}>Low Power Mode suppresses haptics.</Text> This session must
              record the state: {lowPowerText(lowPower)}.
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function lowPowerText(readout: LowPowerReadout): string {
  switch (readout.kind) {
    case 'reading':
      return 'reading…';
    case 'known':
      return readout.enabled ? 'ON (haptics are suppressed)' : 'off';
    case 'unknown':
      return `unreadable — ${readout.message}`;
  }
}

/** No error colour in `theme.ts` yet, and the shared tokens are phase-3 shape. */
const DANGER = '#FF6B6B';
const WARN = '#F2C14E';

const toneStyle = StyleSheet.create({
  idle: { color: colors.textSecondary },
  ok: { color: colors.accent },
  warn: { color: WARN },
  bad: { color: DANGER },
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerText: {
    gap: 1,
  },
  title: {
    ...typography.title,
    fontSize: 20,
  },
  subtitle: {
    ...typography.label,
    fontSize: 11,
  },
  stageReadout: {
    ...typography.readout,
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.textSecondary,
  },
  /**
   * Two columns, not one column: the landscape 16:10 stage is ~360 dp tall and
   * `DesignStage` clips overflow rather than scrolling it, so six rows plus a log
   * only fits side by side.
   */
  columns: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
  },
  left: {
    flex: 1.05,
    gap: 3,
  },
  right: {
    flex: 1,
    gap: 3,
  },
  callRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 5,
    backgroundColor: colors.surface,
  },
  callRowPressed: {
    opacity: 0.6,
  },
  callLabel: {
    ...typography.readout,
    fontFamily: fonts.mono,
    fontSize: 11,
    flexShrink: 1,
  },
  callStatus: {
    ...typography.readout,
    fontFamily: fonts.mono,
    fontSize: 10,
  },
  confirmPanel: {
    flex: 1,
    justifyContent: 'flex-end',
    gap: 3,
    paddingTop: 2,
  },
  confirmPrompt: {
    ...typography.label,
    fontSize: 10,
  },
  confirmButtons: {
    flexDirection: 'row',
    gap: 6,
  },
  confirmButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 5,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
  },
  confirmYes: {
    borderColor: colors.accent,
  },
  confirmNo: {
    borderColor: DANGER,
  },
  confirmText: {
    ...typography.label,
    fontSize: 10,
    color: colors.textPrimary,
    letterSpacing: 0.4,
  },
  sectionLabel: {
    ...typography.label,
    fontSize: 10,
    letterSpacing: 0.8,
  },
  log: {
    flex: 1,
    gap: 1,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 5,
    backgroundColor: colors.surface,
  },
  logEmpty: {
    ...typography.label,
    fontSize: 10,
  },
  logLine: {
    ...typography.readout,
    fontFamily: fonts.mono,
    fontSize: 9,
    lineHeight: 12,
  },
  logOk: {
    color: colors.accent,
  },
  logBad: {
    color: DANGER,
  },
  notes: {
    gap: 2,
  },
  note: {
    ...typography.label,
    fontSize: 9,
    lineHeight: 12,
  },
  noteEmphasis: {
    color: colors.textPrimary,
  },
});
