/**
 * `/results` — the results card. Phase 3, milestone 7.
 *
 * **Phase 6 replaces this file.** `wireframes/02_results_screen.json` draws the real
 * screen — a wash, a badge, stamps, the shared card — and this is the minimum that keeps
 * the contract (`GameplayResult`) visible end to end so phase 6 can swap the screen without
 * changing what a run reports: score, accuracy to two decimals, grade letter, the stamp
 * word, the five judgement counts, max combo, and `FAILED` when health emptied.
 *
 * # It reads the module store, and refuses to invent a card
 *
 * `/game` records the card with `recordResult` immediately before it navigates here, and
 * the store keeps the **first** card, so a re-render on the way in cannot overwrite what
 * the player is reading. A quit produces no card at all — that is the milestone's rule —
 * so a direct entry, a reload, or a quit-then-back arrives with `result() === null` and
 * gets a named refusal rather than a blank card with zeroes on it. A results screen that
 * showed `0 / 0.00 / F` for a run that never happened would be a lie that looks like a bug.
 *
 * # Why the numbers are formatted in `handoff.ts`
 *
 * `app/results.tsx` imports React Native, so no Node test can load it. The two decimal
 * places, the stamp words and the five rows are what can be wrong invisibly, so they live
 * in `@/game/handoff` — where `handoff.test.ts` pins them — and this file renders what that
 * returns. `resultCard` is the whole view model; there is no arithmetic below.
 */

import { StyleSheet, Text, View, Pressable } from 'react-native';
import { router } from 'expo-router';

import { resultCard, type ResultCard } from '@/game/handoff';
import { result } from '@/game/sessionStore';
import { SONGS } from '@/assets/registry';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { colors, fonts, type as typography } from '@/ui/theme';

export default function ResultsRoute() {
  return <DesignStage>{metrics => <ResultsScreen metrics={metrics} />}</DesignStage>;
}

function ResultsScreen({ metrics }: { metrics: StageMetrics }) {
  const card = result();

  if (card === null) {
    return (
      <View style={styles.centre} testID="results-refusal">
        <View style={styles.card}>
          <Text style={styles.eyebrow}>results</Text>
          <Text style={styles.title}>no result to show</Text>
          <Text style={styles.note}>
            A card is written when a run clears or fails, and quitting produces none. Nothing has
            finished in this app session, so there is nothing here to draw — this is not an empty
            result, it is no result.
          </Text>
          <View style={styles.row}>
            <CardButton label="song select" onPress={() => router.replace('/select')} primary />
          </View>
        </View>
      </View>
    );
  }

  // The title is the song's own, from the registry rather than from a second copy of the
  // names: the card carries `songId`, and the registry is where a title lives.
  const view = resultCard(card, SONGS[card.songId].meta.title);
  const total = view.rows.reduce((sum, row) => sum + row.count, 0);

  return (
    <View style={styles.centre}>
      <View style={styles.card} testID="results-card">
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.eyebrow}>{view.difficulty} · results</Text>
            <Text style={styles.title}>{view.title}</Text>
          </View>
          {/*
            * The grade letter. `F` here and `FAILED` below are both honest: the grade is the
            * letter the run earned (a failure is `F` whatever the accuracy), and the banner
            * says *how* it ended.
            */}
          <View style={styles.gradeBox}>
            <Text style={[styles.grade, view.failed ? styles.gradeFailed : null]}>{view.grade}</Text>
            <Text style={styles.gradeLabel}>grade</Text>
          </View>
        </View>

        {view.failed ? (
          <Text style={styles.failedBanner} testID="results-failed">
            FAILED — the health bar emptied before the song ended
          </Text>
        ) : null}

        <View style={styles.figureRow}>
          <Figure label="score" value={view.score} />
          <Figure label="accuracy" value={`${view.accuracy}%`} />
          <Figure label="max combo" value={view.maxCombo} />
        </View>

        <View style={styles.stampRow}>
          <Text style={[styles.stamp, view.failed ? styles.stampFailed : null]} testID="results-stamp">
            {view.stamp}
          </Text>
          <Text style={styles.stampNote}>
            {total} of {view.noteCount} notes judged
          </Text>
        </View>

        {/*
          * The five counts, in `JUDGEMENTS` order, **zeroes included**: their sum equalling
          * the note count is the invariant the whole phase rests on, and a card that hid
          * its zeroes would hide the evidence.
          */}
        <View style={styles.counts} testID="results-counts">
          {view.rows.map(row => (
            <View key={row.judgement} style={styles.countCell}>
              <Text style={styles.countValue}>{row.count}</Text>
              <Text style={styles.countLabel}>{row.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.row}>
          <CardButton label="continue" onPress={() => router.replace('/select')} primary />
        </View>

        <Text style={styles.footnote}>
          phase 6 replaces this screen · stage {Math.round(metrics.stageWidth)} ×{' '}
          {Math.round(metrics.stageHeight)}
        </Text>
      </View>
    </View>
  );
}

/** One of the three large figures. */
function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.figure}>
      <Text style={styles.figureValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.figureLabel}>{label}</Text>
    </View>
  );
}

function CardButton({
  label,
  onPress,
  primary = false,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.buttonPrimary : null,
        pressed ? styles.buttonPressed : null,
      ]}>
      <Text style={[styles.buttonLabel, primary ? styles.buttonLabelPrimary : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  centre: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    minWidth: 420,
    maxWidth: 720,
    gap: 10,
    paddingHorizontal: 22,
    paddingVertical: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
    backgroundColor: colors.surface,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    ...typography.label,
    fontSize: 10,
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: colors.textSecondary,
  },
  title: {
    ...typography.title,
    fontSize: 22,
  },
  gradeBox: {
    alignItems: 'center',
    minWidth: 64,
  },
  grade: {
    ...typography.title,
    fontFamily: fonts.mono,
    fontSize: 40,
    color: colors.accent,
  },
  gradeFailed: {
    color: '#FF6B6B',
  },
  gradeLabel: {
    ...typography.label,
    fontSize: 9,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: colors.textSecondary,
  },
  failedBanner: {
    ...typography.label,
    fontSize: 11,
    letterSpacing: 0.6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    overflow: 'hidden',
    color: colors.textPrimary,
    backgroundColor: 'rgba(255, 107, 107, 0.22)',
  },
  figureRow: {
    flexDirection: 'row',
    gap: 22,
  },
  figure: {
    gap: 1,
  },
  figureValue: {
    ...typography.readout,
    fontFamily: fonts.mono,
    fontSize: 20,
    color: colors.textPrimary,
  },
  figureLabel: {
    ...typography.label,
    fontSize: 9,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.textSecondary,
  },
  stampRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 12,
  },
  stamp: {
    ...typography.label,
    fontSize: 14,
    letterSpacing: 3,
    color: colors.accent,
  },
  stampFailed: {
    color: '#FF6B6B',
  },
  stampNote: {
    ...typography.label,
    fontSize: 10,
    color: colors.textSecondary,
  },
  counts: {
    flexDirection: 'row',
    gap: 8,
  },
  countCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: colors.background,
  },
  countValue: {
    ...typography.readout,
    fontFamily: fonts.mono,
    fontSize: 15,
    color: colors.textPrimary,
  },
  countLabel: {
    ...typography.label,
    fontSize: 9,
    letterSpacing: 0.8,
    color: colors.textSecondary,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  button: {
    paddingHorizontal: 22,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
    backgroundColor: colors.background,
    alignItems: 'center',
  },
  buttonPrimary: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  buttonPressed: {
    opacity: 0.7,
  },
  buttonLabel: {
    ...typography.label,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.textPrimary,
  },
  buttonLabelPrimary: {
    color: colors.background,
  },
  note: {
    ...typography.label,
    fontSize: 11,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  footnote: {
    ...typography.label,
    fontSize: 9,
    color: colors.textSecondary,
  },
});
