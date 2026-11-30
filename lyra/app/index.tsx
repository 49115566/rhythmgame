import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';

import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { colors, fonts, type as typography } from '@/ui/theme';

export default function Index() {
  return (
    <DesignStage>{metrics => <ScreenReadouts metrics={metrics} />}</DesignStage>
  );
}

/**
 * Everything visible in milestone 2, in one named block: the stage metrics, the
 * window size, the safe-area insets, and the live orientation/lock readout.
 * Milestone 6 lifts this into the spike harness rather than rewriting it, so it
 * is kept as a component with a single prop rather than inline JSX.
 */
function ScreenReadouts({ metrics }: { metrics: StageMetrics }) {
  return (
    <View style={styles.content}>
      <Text style={styles.title}>Lyra — device spike</Text>
      <Text style={styles.subtitle}>milestone 2 · landscape lock · 16:10 stage</Text>

      <View style={styles.panel}>
        <OrientationReadout />
        <ReadoutRow label="window" value={`${fmt(metrics.windowWidth)} × ${fmt(metrics.windowHeight)}`} />
        <ReadoutRow
          label="stage"
          value={`${fmt(metrics.stageWidth)} × ${fmt(metrics.stageHeight)}  (scale ${metrics.scale.toFixed(3)}, ${metrics.constrainedBy}-bound)`}
        />
        <ReadoutRow
          label="safe area"
          value={`t ${fmt(metrics.insets.top)} · r ${fmt(metrics.insets.right)} · b ${fmt(metrics.insets.bottom)} · l ${fmt(metrics.insets.left)}`}
        />
      </View>
    </View>
  );
}

/**
 * The lock, made visible rather than inferred.
 *
 * Queries the platform independently of `_layout.tsx`: if the lock there failed,
 * the lock line below reads `DEFAULT` and the failure is on screen. That is why
 * no error flag has to be plumbed out of a route file.
 *
 * `OrientationLock` is a numeric enum in expo-screen-orientation 58.0.4
 * (verified against `node_modules/.../ScreenOrientation.types.d.ts`), so the
 * reverse map `OrientationLock[5]` → `'LANDSCAPE'` exists. The `?? String(...)`
 * fallback keeps the readout honest if that ever changes.
 */
function OrientationReadout() {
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

  return (
    <>
      <ReadoutRow label="orientation" value={orientation} />
      <ReadoutRow label="lock" value={lock} />
    </>
  );
}

function ReadoutRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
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
  content: {
    flex: 1,
    paddingHorizontal: 20,
    paddingVertical: 16,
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
  panel: {
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 6,
    backgroundColor: colors.surface,
    gap: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  rowLabel: {
    ...typography.label,
    width: 96,
  },
  rowValue: {
    ...typography.readout,
    fontFamily: fonts.mono,
    flexShrink: 1,
  },
});
