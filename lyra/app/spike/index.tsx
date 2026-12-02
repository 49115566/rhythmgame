import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';

import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { colors, fonts, type as typography } from '@/ui/theme';
import { ATLAS_FRAME_COUNT, ATLAS_SIZE } from '@/assets/atlas';
import {
  BACKGROUNDS,
  ICONS,
  JACKETS,
  NOTE_SKIN_ATLAS,
  SFX,
  SONGS,
  TEXTURES,
  WASHES,
} from '@/assets/registry';
import { readDeviceFacts, orUnknown, type DeviceFacts } from '@/spike/deviceFacts';
import { SpikeReport } from '@/spike/SpikeReport';
import { PROBE_LABELS, useProbeResults, type ProbeKey, type Verdict } from '@/spike/results';

/**
 * The spike harness — phase 1, milestone 6. **At `/spike` since milestone 9.**
 *
 * It was `/` (the screen the app opened on) because in phase 1 it was the whole app. Phase 3
 * made it one instrument among several, and milestone 9 needs the app to open *into the game*
 * — the tuning session is run by a person holding a phone, not by a person typing `/select`
 * into Expo Go. So the harness moved here, `/` is the start screen, and this screen is linked
 * from it (and from `/select`'s footnote-free corners) rather than being landed on.
 *
 * Nothing else moved with it: the probe rows, the orientation panel, the device panel and the
 * report are the same code, and `docs/device-testing.md`'s instructions are expressed in terms
 * of `/spike` now.
 *
 * Three jobs, in the order the session uses them:
 *
 * 1. **Be the map.** Four rows: Render, Haptics and Audio link to their probe
 *    routes; Orientation is not a route — the panel below *is* the orientation
 *    probe, because "rotating the phone while the harness is up" is the test.
 *    Each row shows its live verdict from `src/spike/results.ts`, so a person can
 *    see what is still unrecorded from here.
 * 2. **Show the environment.** The device model and iOS version (`expo-device`),
 *    the project's SDK version and Expo Go's own version (`expo-constants`), the
 *    orientation lock, the window and the safe-area insets. The first ten
 *    seconds of the session are supposed to answer "is this the stack I built?",
 *    and an SDK or Expo Go mismatch has to be visible here rather than at the
 *    audio probe.
 * 3. **Hold the report.** `SpikeReport` on the right: four verdicts, four
 *    one-line notes, and one button that copies one plain-text block. That block
 *    is how the session's observation reaches the repository — the run has no
 *    mid-phase pause.
 *
 * Layout is a left/right split because landscape on an iPhone gives a stage of
 * roughly 600 × 380 pt; nothing that has to be watched while rotating the phone
 * may sit inside a scroll region, so the orientation panel is on the left above
 * the fold and only the verdict rows scroll.
 *
 * Milestone 2's readouts are lifted here rather than rewritten: `useOrientationReadout`
 * is the old `OrientationReadout` with its state hoisted, so the panel renders it
 * and `SpikeReport` receives the same strings. One subscription means the panel
 * and the copied block cannot disagree.
 *
 * No gameplay, no state beyond the session's own. `src/spike/` is disposable by
 * design (plan, scope guard).
 */

export default function Index() {
  return (
    <DesignStage>
      {metrics => <Harness metrics={metrics} />}
    </DesignStage>
  );
}

function Harness({ metrics }: { metrics: StageMetrics }) {
  const { orientation, lock } = useOrientationReadout();

  // Read once: these values do not change while the app is running, so there is
  // nothing to subscribe to. `expo-device` resolves its constants at import time,
  // which makes this a property read rather than a native round trip.
  const device = useMemo<DeviceFacts>(readDeviceFacts, []);
  const [showDevice, setShowDevice] = useState(true);

  return (
    <View style={styles.root}>
      <View style={styles.left}>
        <View style={styles.header}>
          <Text style={styles.title}>lyra · device spike</Text>
          <Text style={styles.subtitle}>phase 1 harness · one session · record every probe</Text>
          {/*
           * A way out, because this screen is no longer `/`: `_layout.tsx` hides every header,
           * so a pushed route has no back button and a person who opened the harness from the
           * start screen would be stuck in it. `replace` rather than `push` — the start screen is
           * a destination, not a step back through a stack that may not exist after a deep link.
           */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to the start screen"
            onPress={() => router.replace('/')}
            style={({ pressed }) => [styles.home, pressed && styles.rowPressed]}>
            <Text style={styles.homeText}>‹ start</Text>
          </Pressable>
        </View>

        {/*
         * Above everything scrollable on purpose: the person watches this line
         * while rotating the phone all four ways, and it must stay on screen.
         */}
        <OrientationPanel orientation={orientation} lock={lock} />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showDevice ? 'Hide the device readout' : 'Show the device readout'}
          onPress={() => setShowDevice(previous => !previous)}
          style={styles.sectionToggle}>
          <Text style={styles.sectionToggleText}>
            {showDevice ? '▾' : '▸'} device readout
          </Text>
        </Pressable>

        {showDevice ? <DeviceReadout device={device} metrics={metrics} /> : null}

        <ScrollView
          style={styles.rows}
          contentContainerStyle={styles.rowsContent}
          showsVerticalScrollIndicator={false}>
          <ProbeRow probe="render" route="/spike/render" hint="Skia, then tap svg" />
          <OrientationRow />
          <ProbeRow probe="haptics" route="/spike/haptics" hint="six buttons, felt / not felt" />
          <ProbeRow probe="audio" route="/spike/audio" hint="ringer switch OFF" />
          <DevRouteRow
            route="/dev/clock"
            label="audio clock"
            hint="phase 3 · status-interval distributions"
          />
          {/*
           * The way into the gameplay loop from app start.
           *
           * The same argument `DevRouteRow` gives for `/dev/clock`, applied to milestone 7's
           * Song Select: without a row here, reaching a song means typing a URL — and Quit
           * lands on `/select` but nothing starts there. Phase 6 replaces `/select` with the
           * real carousel, and this row keeps working because the route path does not change.
           */}
          <DevRouteRow
            route="/select"
            label="song select"
            hint="four songs × four medallions, level from the chart"
          />
        </ScrollView>
      </View>

      <View style={styles.right}>
        <SpikeReport device={device} orientation={orientation} lock={lock} metrics={metrics} />
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Orientation — the probe that is not a route                                */
/* -------------------------------------------------------------------------- */

type OrientationReadoutState = { orientation: string; lock: string };

/**
 * The lock, made visible rather than inferred.
 *
 * Queries the platform independently of `_layout.tsx`: if the lock there failed,
 * the lock line reads `DEFAULT` and the failure is on screen. That is why no
 * error flag has to be plumbed out of a route file.
 *
 * `OrientationLock` is a numeric enum in expo-screen-orientation 58.0.4
 * (verified against `ScreenOrientation.types.d.ts`), so the reverse map
 * `OrientationLock[5]` → `'LANDSCAPE'` exists. The `?? String(...)` fallback
 * keeps the readout honest if that ever changes.
 *
 * State is hoisted out of the old `OrientationReadout` component so the panel and
 * `SpikeReport` read one subscription — the copied block cannot report a lock the
 * screen is not showing.
 */
function useOrientationReadout(): OrientationReadoutState {
  const [orientation, setOrientation] = useState<string>('…');
  const [lock, setLock] = useState<string>('…');

  useEffect(() => {
    let active = true;

    const refresh = async () => {
      const [currentOrientation, currentLock] = await Promise.all([
        ScreenOrientation.getOrientationAsync(),
        ScreenOrientation.getOrientationLockAsync(),
      ]);
      if (!active) return;
      setOrientation(orientationName(currentOrientation));
      setLock(lockName(currentLock));
    };

    refresh().catch(() => {
      if (active) {
        setOrientation('error');
        setLock('error');
      }
    });

    const subscription = ScreenOrientation.addOrientationChangeListener(event => {
      setOrientation(orientationName(event.orientationInfo.orientation));
      setLock(lockName(event.orientationLock));
    });

    // A rotation event is not guaranteed for a lock applied before mount, so
    // poll the lock until it is unsubscribed.
    const interval = setInterval(() => {
      ScreenOrientation.getOrientationLockAsync()
        .then(currentLock => {
          if (active) setLock(lockName(currentLock));
        })
        .catch(() => {
          if (active) setLock('error');
        });
    }, 1000);

    return () => {
      active = false;
      clearInterval(interval);
      subscription.remove();
    };
  }, []);

  return { orientation, lock };
}

/**
 * The orientation probe's own panel: the test is rotating the phone while this
 * screen is up, so the panel states the pass condition next to the numbers that
 * decide it. `lock` must stay `LANDSCAPE` through all four rotations; the window
 * size changes on a 180° flip while the stage stays 16:10.
 */
function OrientationPanel({ orientation, lock }: OrientationReadoutState) {
  const locked = lock.startsWith('LANDSCAPE');
  return (
    <View style={[styles.panel, locked ? styles.panelOk : styles.panelBad]}>
      <View style={styles.panelHeader}>
        <Text style={styles.panelTitle}>orientation probe</Text>
        <Text style={[styles.panelVerdict, locked ? styles.okText : styles.badText]}>
          {lock === '…' ? 'reading…' : locked ? 'locked ✓' : `lock ${lock} ✗`}
        </Text>
      </View>
      <ReadoutRow label="orientation" value={orientation} />
      <ReadoutRow label="lock" value={lock} />
      <Text style={styles.panelHint}>
        Rotate the phone all four ways. The lock must stay LANDSCAPE, the status bar must stay
        hidden, and the 16:10 stage must letterbox with filled margins. Record pass/fail in the
        report on the right.
      </Text>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Device readout                                                             */
/* -------------------------------------------------------------------------- */

function DeviceReadout({ device, metrics }: { device: DeviceFacts; metrics: StageMetrics }) {
  return (
    <View style={styles.panel}>
      <View style={styles.panelHeader}>
        <Text style={styles.panelTitle}>device</Text>
        {device.isDevice ? null : <Text style={[styles.panelVerdict, styles.badText]}>simulator</Text>}
      </View>
      <ReadoutRow label="model" value={orUnknown(device.modelName)} />
      <ReadoutRow label="model id" value={orUnknown(device.modelId)} />
      <ReadoutRow
        label="ios"
        value={`${orUnknown(device.osVersion)}  (build ${orUnknown(device.osBuildId)})`}
      />
      <ReadoutRow label="sdk" value={orUnknown(device.sdkVersion)} />
      <ReadoutRow
        label="expo go"
        value={
          device.expoVersion === null
            ? `not detected  (${device.executionEnvironment})`
            : `${device.expoVersion}  (${device.executionEnvironment})`
        }
      />
      <ReadoutRow label="window" value={`${fmt(metrics.windowWidth)} × ${fmt(metrics.windowHeight)}`} />
      <ReadoutRow
        label="stage"
        value={`${fmt(metrics.stageWidth)} × ${fmt(metrics.stageHeight)}  (${metrics.scale.toFixed(3)}, ${metrics.constrainedBy}-bound)`}
      />
      <ReadoutRow
        label="safe area"
        value={`t ${fmt(metrics.insets.top)} · r ${fmt(metrics.insets.right)} · b ${fmt(metrics.insets.bottom)} · l ${fmt(metrics.insets.left)}`}
      />
      {/*
       * Phase 2 milestone 6's reachability anchor, not a feature.
       *
       * Metro only transforms and registers assets for modules reachable from
       * `expo-router/entry`. A registry nothing imports would bundle to nothing,
       * and `expo export` would then pass while proving nothing — so this screen
       * imports `@/assets/registry` and prints the counts. Two things follow:
       * the export's asset table is a real assertion, and the atlas module-load
       * validator runs at app start (this panel rendering at all means the
       * committed frame map agreed with `src/assets/types.ts`).
       */}
      <ReadoutRow
        label="media"
        value={`${count(SONGS)} songs · ${count(JACKETS)} jackets · ${count(BACKGROUNDS)} bg`}
      />
      <ReadoutRow
        label="ui art"
        value={`${count(WASHES)} washes · ${count(ICONS)} icons · ${count(TEXTURES)} textures`}
      />
      <ReadoutRow label="audio fx" value={`${count(SFX)} sfx`} />
      <ReadoutRow
        label="atlas"
        value={`${ATLAS_SIZE.width}×${ATLAS_SIZE.height} · ${ATLAS_FRAME_COUNT} frames · ${NOTE_SKIN_ATLAS.map.image}`}
      />
    </View>
  );
}

/** Entries in a registry record. Typed as an object so a tuple would not match. */
function count(record: Record<string, unknown>): number {
  return Object.keys(record).length;
}

/* -------------------------------------------------------------------------- */
/* The four rows                                                              */
/* -------------------------------------------------------------------------- */

/**
 * A route row. Navigates, and shows the probe's live verdict so "not run" is
 * visible from the harness rather than only from the report.
 */
function ProbeRow({ probe, route, hint }: { probe: ProbeKey; route: string; hint: string }) {
  const result = useProbeResults()[probe];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open the ${PROBE_LABELS[probe]} probe`}
      accessibilityHint={hint}
      onPress={() => router.push(route)}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      <Text style={styles.rowLabel}>{PROBE_LABELS[probe]}</Text>
      <Text style={styles.rowHint} numberOfLines={1}>
        {hint}
      </Text>
      <VerdictBadge verdict={result.verdict} />
      <Text style={styles.rowChevron}>›</Text>
    </Pressable>
  );
}

/**
 * The orientation row: not a link. There is no `/spike/orientation` route and
 * this milestone creates none — rotating the phone while the harness is up is
 * the test, and the panel above is the readout.
 */
function OrientationRow() {
  const result = useProbeResults().orientation;

  return (
    <View style={[styles.row, styles.rowStatic]}>
      <Text style={styles.rowLabel}>{PROBE_LABELS.orientation}</Text>
      <Text style={styles.rowHint} numberOfLines={1}>
        here — rotate the phone
      </Text>
      <VerdictBadge verdict={result.verdict} />
      <Text style={styles.rowChevron}>·</Text>
    </View>
  );
}

/**
 * A phase-3 diagnostic route — **the one edit this file is not asked to make.**
 *
 * Phase 3 milestone 2 declares four files and this is not one of them. It is here
 * for the reason `playable.ts` gives for being one beyond milestone 3's list: a
 * route nobody links to is a route nobody reaches. `/dev/clock` is reached by
 * typing a URL otherwise, and milestone 9's whole session starts by opening it on
 * a phone (phase-3 plan, milestone 9: "`/dev/clock` → song start …").
 *
 * Deliberately separate from `ProbeRow`: that one is typed to `ProbeKey` and shows
 * a phase-1 verdict. This route has no verdict to record — it produces a
 * distribution, and the verdict on it is milestone 9's. Adding "clock" as a fifth
 * `ProbeKey` would put a phase-3 measurement into phase 1's four-probe report,
 * which is the one thing `SpikeReport`'s `recorded: n of 4` must keep meaning.
 */
function DevRouteRow({ route, label, hint }: { route: string; label: string; hint: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open the ${label} diagnostic`}
      accessibilityHint={hint}
      onPress={() => router.push(route)}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowHint} numberOfLines={1}>
        {hint}
      </Text>
      <Text style={styles.rowChevron}>›</Text>
    </Pressable>
  );
}

function VerdictBadge({ verdict }: { verdict: Verdict }) {
  const text = verdict === 'not-run' ? 'not run' : verdict;
  return (
    <Text style={[styles.badge, badgeStyle[verdict]]} numberOfLines={1}>
      {text}
    </Text>
  );
}

/* -------------------------------------------------------------------------- */
/* Shared bits                                                                */
/* -------------------------------------------------------------------------- */

function ReadoutRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.readoutRow}>
      <Text style={styles.readoutLabel}>{label}</Text>
      <Text style={styles.readoutValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function orientationName(value: ScreenOrientation.Orientation): string {
  return ScreenOrientation.Orientation[value] ?? String(value);
}

function lockName(value: ScreenOrientation.OrientationLock): string {
  return ScreenOrientation.OrientationLock[value] ?? String(value);
}

/** Integers print as integers; fractional pixels keep one decimal. */
function fmt(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 14,
  },
  left: {
    flex: 1,
    gap: 6,
  },
  right: {
    flex: 1,
    // A hairline divider instead of a border so the two halves read as one
    // screen rather than two cards.
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.stageBorder,
    paddingLeft: 14,
  },
  header: {
    gap: 1,
  },
  home: {
    alignSelf: 'flex-start',
    marginTop: 2,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
    backgroundColor: colors.surface,
  },
  homeText: {
    ...typography.label,
    fontSize: 10,
    letterSpacing: 0.6,
    color: colors.textSecondary,
  },
  title: {
    ...typography.title,
    fontSize: 18,
  },
  subtitle: {
    ...typography.label,
    fontSize: 10,
    color: colors.textSecondary,
  },
  panel: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 6,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
    gap: 3,
  },
  panelOk: {
    borderColor: colors.accent,
  },
  panelBad: {
    borderColor: '#FF6B6B',
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  panelTitle: {
    ...typography.label,
    fontSize: 11,
    letterSpacing: 0.8,
    color: colors.textPrimary,
  },
  panelVerdict: {
    ...typography.label,
    fontSize: 10,
    letterSpacing: 0.8,
  },
  panelHint: {
    ...typography.label,
    fontSize: 9,
    lineHeight: 12,
    color: colors.textSecondary,
  },
  okText: {
    color: colors.accent,
  },
  badText: {
    color: '#FF6B6B',
  },
  sectionToggle: {
    paddingVertical: 1,
  },
  sectionToggleText: {
    ...typography.label,
    fontSize: 10,
    letterSpacing: 0.6,
    color: colors.textSecondary,
  },
  readoutRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  readoutLabel: {
    ...typography.label,
    fontSize: 10,
    width: 68,
  },
  readoutValue: {
    ...typography.readout,
    fontFamily: fonts.mono,
    fontSize: 11,
    flexShrink: 1,
  },
  rows: {
    flex: 1,
  },
  rowsContent: {
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 6,
    backgroundColor: colors.surface,
  },
  rowStatic: {
    backgroundColor: 'transparent',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
  },
  rowPressed: {
    opacity: 0.7,
  },
  rowLabel: {
    ...typography.label,
    fontSize: 12,
    letterSpacing: 0.8,
    color: colors.textPrimary,
    minWidth: 78,
  },
  rowHint: {
    ...typography.label,
    fontSize: 9,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  rowChevron: {
    ...typography.readout,
    fontSize: 14,
    color: colors.textSecondary,
    marginLeft: 2,
  },
  badge: {
    ...typography.label,
    fontSize: 10,
    letterSpacing: 0.8,
    marginLeft: 'auto',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 3,
    overflow: 'hidden',
  },
});

const badgeStyle: Record<Verdict, object> = {
  pass: { color: colors.background, backgroundColor: colors.accent },
  fail: { color: colors.background, backgroundColor: '#FF6B6B' },
  'not-run': { color: colors.textSecondary, backgroundColor: colors.background },
};
