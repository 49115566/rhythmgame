/**
 * `/select` — Song Select, as a minimal stand-in. Phase 3, milestone 7.
 *
 * **Phase 5 replaces this file.** `project-description.md` §4 draws Song Select as a
 * carousel of jackets with a difficulty row and a play panel; this screen is the smallest
 * thing that closes the loop so a run has a beginning: four jackets, four medallions, and
 * one Begin. The route path is chosen now so phase 5 inherits it rather than inventing a
 * second one.
 *
 * # Fifteen of the sixteen pairs say so, in words
 *
 * This build ships exactly one chart (`playable.ts`), and the milestone's rule is that
 * anything else shows "chart not in this phase yet" rather than navigating into a missing
 * file. The availability query is `chartFor` — the same function `/game` uses to decide
 * whether a pair is playable — rather than a second copy of "which one exists" that could
 * drift from it. So tapping Bloom Theory Expert and pressing Begin cannot produce a
 * gameplay screen that refuses the pair one navigation later.
 *
 * # The levels are §3.3's, and they are not the difficulty
 *
 * The medallion's number (`3 / 7 / 11 / 15`) is a *level*, from `handoff.ts#SONG_LEVELS`,
 * and it is deliberately separate from the tier name: `DIFFICULTY_IDS` is the tier, and a
 * chart's own header carries the real level once phase 4 authors it. The table is a
 * placeholder with a comment saying so, not a second source of truth.
 *
 * # Why the jackets are `Image`s and the labels are text
 *
 * `JACKETS` is imagery only (`registry.ts`); the title and artist are drawn as text by the
 * app, which is phase 2's plan decision 1 and the reason the jacket PNGs carry no
 * lettering that a later phase would have to re-render.
 */

import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { JACKETS, SONGS } from '@/assets/registry';
import { DIFFICULTY_IDS, SONG_IDS, type DifficultyId, type SongId } from '@/assets/types';
import { levelFor } from '@/game/handoff';
import { chartFor } from '@/game/playable';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { colors, fonts, type as typography } from '@/ui/theme';

/**
 * The pair this phase ships a chart for, restated here rather than imported from
 * `app/game.tsx` — a route importing another route would drag Skia and the audio clock
 * into this screen's bundle for one string. The **check** is still `chartFor`, so the two
 * files cannot disagree about what is playable; only the default selection agrees by
 * being the same pair that happens to exist.
 */
const DEFAULT_SONG: SongId = 'neon-skyline';
const DEFAULT_DIFFICULTY: DifficultyId = 'expert';

export default function SelectRoute() {
  return <DesignStage>{metrics => <SelectScreen metrics={metrics} />}</DesignStage>;
}

function SelectScreen({ metrics }: { metrics: StageMetrics }) {
  const [songId, setSongId] = useState<SongId>(DEFAULT_SONG);
  const [difficulty, setDifficulty] = useState<DifficultyId>(DEFAULT_DIFFICULTY);

  // The availability query, asked once per selection rather than once per render of every
  // card: `chartFor` is a record lookup, but the answer is what decides whether Begin
  // exists, and one call is easier to read than a callback per button.
  const available = useMemo(() => chartFor(songId, difficulty) !== undefined, [songId, difficulty]);

  const song = SONGS[songId];

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>song select</Text>
        <Text style={styles.heading}>
          {song.meta.title} <Text style={styles.headingDim}>/ {song.meta.artist}</Text>
        </Text>
        {/*
         * A way back to the start screen: `_layout.tsx` hides every header, so this pushed route
         * would otherwise be one-way, and Quit from the pause menu lands here as well — a player
         * who wants the splash screen back has no gesture for it on `/game` either
         * (`gestureEnabled: false`). `replace` rather than `push`: the start screen is a
         * destination, not a step in a stack that may not exist after a deep link.
         */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to the start screen"
          onPress={() => router.replace('/')}
          style={({ pressed }) => [styles.home, pressed && styles.pressed]}>
          <Text style={styles.homeText}>‹ start</Text>
        </Pressable>
      </View>

      {/* The four jackets. A wrapping row rather than a carousel: phase 5 owns the motion. */}
      <View style={styles.songRow}>
        {SONG_IDS.map(id => (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityLabel={`${SONGS[id].meta.title}, ${SONGS[id].meta.genre}`}
            accessibilityState={{ selected: id === songId }}
            onPress={() => setSongId(id)}
            style={({ pressed }) => [
              styles.jacket,
              id === songId ? styles.jacketSelected : null,
              pressed ? styles.pressed : null,
            ]}
            testID={`song-${id}`}>
            <Image source={JACKETS[id]} style={styles.jacketImage} resizeMode="cover" />
            <View style={styles.jacketCaption}>
              <Text style={styles.jacketTitle} numberOfLines={1}>
                {SONGS[id].meta.title}
              </Text>
              <Text style={styles.jacketMeta} numberOfLines={1}>
                {SONGS[id].meta.genre} · {SONGS[id].meta.schema.bpm} BPM
              </Text>
            </View>
          </Pressable>
        ))}
      </View>

      {/* The four medallions, carrying §3.3's level numbers. */}
      <View style={styles.tierRow}>
        {DIFFICULTY_IDS.map(id => (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityLabel={`${id}, level ${levelFor(songId, id)}`}
            accessibilityState={{ selected: id === difficulty }}
            onPress={() => setDifficulty(id)}
            style={({ pressed }) => [
              styles.medallion,
              id === difficulty ? styles.medallionSelected : null,
              pressed ? styles.pressed : null,
            ]}
            testID={`difficulty-${id}`}>
            <Text style={[styles.medallionLevel, id === difficulty ? styles.medallionLevelOn : null]}>
              {levelFor(songId, id)}
            </Text>
            <Text style={[styles.medallionTier, id === difficulty ? styles.medallionTierOn : null]}>
              {id}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.footer}>
        {available ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Begin ${song.meta.title} on ${difficulty}`}
            onPress={() => router.push(`/game?song=${songId}&difficulty=${difficulty}`)}
            style={({ pressed }) => [styles.begin, pressed ? styles.pressed : null]}
            testID="begin">
            <Text style={styles.beginLabel}>begin</Text>
          </Pressable>
        ) : (
          /*
           * The refusal replaces Begin rather than sitting beside it: a disabled button
           * beside a message invites the press, and the message is the whole answer.
           */
          <View style={styles.missing} testID="chart-missing">
            <Text style={styles.missingTitle}>chart not in this phase yet</Text>
            <Text style={styles.missingNote}>
              {song.meta.title} · {difficulty} has no chart in this build. Phase 3 ships one{' '}
              placeholder (Neon Skyline / Expert); phase 4 authors the rest.
            </Text>
          </View>
        )}
      </View>

      <Text style={styles.footnote}>
        phase 5 replaces this screen · the medallion numbers are §3.3’s levels, not the tier ·
        stage {Math.round(metrics.stageWidth)} × {Math.round(metrics.stageHeight)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    padding: 18,
    gap: 12,
  },
  header: {
    gap: 2,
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
  eyebrow: {
    ...typography.label,
    fontSize: 10,
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: colors.accent,
  },
  heading: {
    ...typography.title,
    fontSize: 20,
  },
  headingDim: {
    ...typography.label,
    fontSize: 12,
    color: colors.textSecondary,
  },
  songRow: {
    flexDirection: 'row',
    gap: 10,
    flexShrink: 1,
  },
  jacket: {
    flex: 1,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: colors.surface,
  },
  jacketSelected: {
    borderColor: colors.accent,
  },
  jacketImage: {
    width: '100%',
    aspectRatio: 1,
  },
  jacketCaption: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 1,
  },
  jacketTitle: {
    ...typography.label,
    fontSize: 12,
    letterSpacing: 0.6,
    color: colors.textPrimary,
  },
  jacketMeta: {
    ...typography.label,
    fontSize: 9,
    color: colors.textSecondary,
  },
  tierRow: {
    flexDirection: 'row',
    gap: 10,
  },
  medallion: {
    minWidth: 76,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.stageBorder,
    backgroundColor: colors.surface,
  },
  medallionSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  medallionLevel: {
    ...typography.readout,
    fontFamily: fonts.mono,
    fontSize: 18,
    color: colors.textPrimary,
  },
  medallionLevelOn: {
    color: colors.background,
  },
  medallionTier: {
    ...typography.label,
    fontSize: 9,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.textSecondary,
  },
  medallionTierOn: {
    color: colors.background,
  },
  footer: {
    flex: 1,
    justifyContent: 'center',
  },
  begin: {
    alignSelf: 'flex-start',
    paddingHorizontal: 36,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: colors.accent,
  },
  beginLabel: {
    ...typography.label,
    fontSize: 15,
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: colors.background,
  },
  missing: {
    gap: 3,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 107, 107, 0.55)',
    backgroundColor: colors.surface,
    alignSelf: 'flex-start',
    maxWidth: 560,
  },
  missingTitle: {
    ...typography.label,
    fontSize: 13,
    letterSpacing: 0.8,
    color: '#FF6B6B',
  },
  missingNote: {
    ...typography.label,
    fontSize: 10,
    lineHeight: 14,
    color: colors.textSecondary,
  },
  footnote: {
    ...typography.label,
    fontSize: 9,
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.75,
  },
});
