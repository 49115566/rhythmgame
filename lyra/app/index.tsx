/**
 * `/` — the start screen. Phase 3, milestone 9: **the way in.**
 *
 * # Why this file changed hands
 *
 * Until this milestone `/` was the phase-1 spike harness, so the only way to reach a song was
 * to type `/select` into the URL bar of Expo Go — and the tuning session (milestone 9) is
 * supposed to be run by a person holding a phone, not by a person editing a URL. The harness
 * now lives at `/spike` (it is *linked*, which is what it was always meant to be), and `/` is
 * the screen the app opens on.
 *
 * # What it is, and what it is not
 *
 * `wireframes/06_start_screen.json` draws a splash: a logo lockup, a "Tap to start" prompt, and
 * a settings affordance in the corner. This is that screen's *function* and not its art — a
 * title, one prominent way in, and a diagnostic strip — because **phase 5 replaces this file**
 * along with every other menu (the real start screen, the home menu, the carousel). The route
 * path is chosen now so phase 5 inherits it rather than inventing a second one, exactly the
 * bargain `app/select.tsx` describes for Song Select.
 *
 * # The diagnostic strip is not decoration
 *
 * Milestone 9's session starts at `/dev/clock` and needs phase 1's harness block for the device
 * facts (`docs/gameplay-tuning.md` §2.4, §3.1). Both are reachable from here, by name and with
 * the reason written beside them, so the session never involves typing a path. They are drawn
 * smaller and below the start button on purpose: they are instruments, not the game.
 *
 * # No audio
 *
 * `MENU_BGM` exists (phase 2), but iOS will not start an audio session before a gesture and this
 * screen has none to give it — a `tap to start` that also had to *prime audio* would be two
 * jobs for one press, and the audio the phase must not disturb is the song's. Menu music is
 * phase 5's; the song's own audio starts at `/game`'s own gesture.
 */

import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { WASHES } from '@/assets/registry';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { colors, fonts, type as typography } from '@/ui/theme';

export default function StartRoute() {
  return <DesignStage>{metrics => <StartScreen metrics={metrics} />}</DesignStage>;
}

function StartScreen({ metrics }: { metrics: StageMetrics }) {
  return (
    <View style={styles.root}>
      {/*
       * The menu wash, the same art family the results card sits on. `pointerEvents="none"` and
       * low opacity so it is a backdrop rather than a second layer of UI — and so the wash can
       * never eat the start press.
       */}
      <Image source={WASHES.stage} style={styles.wash} resizeMode="cover" />

      <View style={styles.content}>
        <Text style={styles.brand}>lyra</Text>
        <Text style={styles.tagline}>rhythm game · phase 3</Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tap to start: open Song Select"
          accessibilityHint="Opens Song Select, where a song and difficulty are chosen"
          onPress={() => router.push('/select')}
          style={({ pressed }) => [styles.start, pressed && styles.pressed]}
          testID="start">
          <Text style={styles.startLabel}>tap to start</Text>
        </Pressable>

        {/*
         * The one honest sentence about scope: this build ships a single chart, and saying so
         * here means a person does not read Song Select's fifteen refusals as a bug. Phase 4
         * authors the rest; phase 5 rewrites this line with the real start screen.
         */}
        <Text style={styles.note}>
          one chart is playable in this build — Neon Skyline / Expert. Song Select lists all
          sixteen pairs and says which ones it cannot open yet.
        </Text>
      </View>

      {/*
       * The instruments. Named with their route and their reason, because the milestone-9
       * session walks exactly these two paths and nothing else reachable from a menu is
       * expected to be correct yet.
       */}
      <View style={styles.diagnostics} pointerEvents="box-none">
        <Text style={styles.diagnosticsLabel}>diagnostics</Text>
        <DiagLink route="/dev/clock" label="audio clock" hint="status-interval distributions" />
        <DiagLink route="/spike" label="device spike" hint="device facts · phase 1 probes" />
      </View>

      <Text style={styles.footnote}>
        phase 5 replaces this screen · stage {Math.round(metrics.stageWidth)} ×{' '}
        {Math.round(metrics.stageHeight)}
      </Text>
    </View>
  );
}

/** One instrument link. A `Pressable` with a hint rather than a bare label: it states its use. */
function DiagLink({ route, label, hint }: { route: string; label: string; hint: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${label}: ${hint}`}
      accessibilityHint={hint}
      onPress={() => router.push(route)}
      style={({ pressed }) => [styles.diagLink, pressed && styles.pressed]}
      testID={`diag-${label.replace(/\s+/g, '-')}`}>
      <Text style={styles.diagLabel}>{label}</Text>
      <Text style={styles.diagHint} numberOfLines={1}>
        {hint}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wash: {
    ...StyleSheet.absoluteFill,
    opacity: 0.5,
  },
  content: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 40,
  },
  brand: {
    ...typography.title,
    fontSize: 64,
    letterSpacing: 10,
    textTransform: 'lowercase',
    color: colors.textPrimary,
  },
  tagline: {
    ...typography.label,
    fontSize: 12,
    letterSpacing: 4,
    textTransform: 'uppercase',
    color: colors.accent,
  },
  start: {
    marginTop: 18,
    paddingHorizontal: 52,
    paddingVertical: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.accent,
  },
  startLabel: {
    ...typography.label,
    fontFamily: fonts.mono,
    fontSize: 17,
    letterSpacing: 3,
    textTransform: 'uppercase',
    color: colors.background,
  },
  note: {
    ...typography.label,
    fontSize: 10,
    lineHeight: 15,
    maxWidth: 460,
    textAlign: 'center',
    color: colors.textSecondary,
  },
  /** Bottom-left, clear of the start button — an instrument tray, not a menu. */
  diagnostics: {
    position: 'absolute',
    left: 16,
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  diagnosticsLabel: {
    ...typography.label,
    fontSize: 9,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: colors.textSecondary,
  },
  diagLink: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
    backgroundColor: 'rgba(21, 21, 31, 0.72)',
    maxWidth: 220,
  },
  diagLabel: {
    ...typography.readout,
    fontFamily: fonts.mono,
    fontSize: 11,
    color: colors.textPrimary,
  },
  diagHint: {
    ...typography.label,
    fontSize: 9,
    color: colors.textSecondary,
  },
  footnote: {
    position: 'absolute',
    right: 16,
    bottom: 8,
    ...typography.label,
    fontSize: 9,
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.7,
  },
});
