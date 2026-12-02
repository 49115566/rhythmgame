/**
 * `/` — the Start screen. Phase 6, milestone 6: `wireframes/06_start_screen.json`.
 *
 * # What replaced what
 *
 * Until this milestone `/` was the phase-3 stand-in: a title, one start button, a footnote that
 * said "phase 6 replaces this screen". This file is that replacement. The wireframe draws a
 * splash card, a cloud-shaped logo lockup, a "Tap to start" prompt near the bottom and a
 * hamburger in the top-right corner — and every rect below is `START_LAYOUT`'s, converted
 * through `menuRect`, so no percentage is re-stated here.
 *
 * The diagnostics tray that lived on this screen has **moved to `/home`**, which is where the
 * plan puts it: an instrument tray belongs on the hub rather than on a splash a player taps
 * through, and `/` now has no room for it that is not the card.
 *
 * # Tap to start does two jobs, and that is the point
 *
 * `06_start_screen.json#tap_to_start`'s interaction is "Leave splash screen and enter the Home
 * menu". Decision 8 adds the second job: iOS will not start an audio session before a gesture
 * (`src/spike/AudioProbe.tsx` is the probe that proved it), and this press is the app's front
 * door — so it **starts the menu loop and navigates**, one press, two jobs. The alternative was
 * a second prompt asking for a second tap to prime audio, which is a worse front door.
 *
 * The double-tap guard is a ref, on `AudioProbe`'s `startingRef` precedent: without it a fast
 * double tap would call `router.push('/home')` twice and create a second native player. The
 * guard is checked and set **synchronously** before either job, so no second press can get
 * between them; `startMenuBgm` is idempotent as well, which is the second line of defence.
 *
 * # The logo is a cloud, and the word is text
 *
 * The wireframe's `logo_cloud` is "a large cloud-shaped blob drawn with a bumpy outline" with
 * `[LOGO]` written inside it. `[LOGO]` is a placeholder, not a string to ship, so the word drawn
 * is **`lyra`** — from `LYRA_TITLE` below, the one place the product's name is spelled. The
 * blob is a Skia path (the committed backend, §3.6's vector requirement) and the word is a React
 * Native `Text` over it, because the app ships no font file and `Hud.tsx` set the precedent that
 * text stays in RN views rather than becoming a Skia paragraph.
 *
 * # What this file does not do
 *
 * No transition animation (milestone 12), no settings sheet (the hamburger navigates to
 * `/settings`, milestone 11's route), and no audio of its own — the loop it starts is owned by
 * `MenuBgmHost` in `app/_layout.tsx` and outlives this screen.
 */

import { useRef } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Canvas, Group, Path } from '@shopify/react-native-skia';

import { WASHES } from '@/assets/registry';
import { startMenuBgm } from '@/audio/MenuBgmHost';
import { IconButton, MenuCard, PillButton } from '@/ui/components';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { START_LAYOUT, menuRect } from '@/ui/menuLayout';
import { colors, fonts, neon, radii } from '@/ui/theme';

/**
 * The product's name, in one place.
 *
 * `project-description.md` §2 ties the title to this logo lockup, and the word is drawn eight
 * characters wide with a letter-spaced lowercase face — the wordmark the sketch draws where its
 * `[LOGO]` placeholder sits. It is exported so a later screen that needs to spell the name (the
 * Settings "about" line, if one arrives) uses this constant rather than a second string literal.
 */
export const LYRA_TITLE = 'lyra';

/* -------------------------------------------------------------------------- */
/* The route                                                                  */
/* -------------------------------------------------------------------------- */

export default function StartRoute() {
  return <DesignStage>{metrics => <StartScreen metrics={metrics} />}</DesignStage>;
}

/* -------------------------------------------------------------------------- */
/* The screen                                                                 */
/* -------------------------------------------------------------------------- */

function StartScreen({ metrics }: { metrics: StageMetrics }) {
  const { canvas, scale } = metrics;

  /**
   * Whether this screen has already started the app.
   *
   * A ref, not state: the guard has to be readable and settable **within one press handler**,
   * and a `useState` update is not visible to a second tap that arrives before the re-render.
   * `AudioProbe`'s `startingRef` is the same device for the same reason.
   */
  const startedRef = useRef(false);

  const card = menuRect(START_LAYOUT.screenCard, canvas, scale);
  const settingsMenuButton = menuRect(START_LAYOUT.settingsMenuButton, canvas, scale);
  const logoCloud = menuRect(START_LAYOUT.logoCloud, canvas, scale);
  const tapToStart = menuRect(START_LAYOUT.tapToStart, canvas, scale);

  /**
   * The app's front door: start the loop, then go Home. One press, two jobs.
   *
   * The order matters and is not arbitrary. `startMenuBgm()` runs first so the audio session is
   * requested **inside** the gesture's call stack — iOS's rule is about the gesture, not about
   * the screen — and the navigation happens whether or not the audio succeeded, because a phone
   * on silent or a busy audio session must not be able to trap a player on the splash screen.
   */
  function begin(): void {
    // Checked and set before either job, so no second press can slip between them.
    if (startedRef.current) return;
    startedRef.current = true;

    startMenuBgm();
    router.push('/home');
  }

  return (
    <View style={styles.root}>
      {/*
       * The stage wash — Start's, where Home draws `cards`. `pointerEvents="none"` and a low
       * opacity so it is a backdrop rather than a second layer of UI, and so it can never eat
       * the tap-to-start press.
       */}
      <Image source={WASHES.stage} style={styles.wash} resizeMode="cover" pointerEvents="none" />

      <MenuCard
        rect={card}
        cornerRadius={radii.start * scale}
        texture="grain"
        testID="start-card"
      />

      {/* The logo lockup: the cloud blob, and the word over it. */}
      <LogoLockup box={logoCloud} scale={scale} />

      {/*
       * The hamburger. `06_start_screen.json`'s `A_SETTINGS` annotates it "Settings menu; should
       * have options to transfer account + clear cache" — the annotated interactions that become
       * export-save / clear-cache rows in milestone 11's Settings screen. The button is this
       * milestone's; the screen behind it is not.
       */}
      <IconButton
        glyph="hamburger"
        rect={settingsMenuButton}
        onPress={() => router.push('/settings')}
        accessibilityLabel="Open settings"
        testID="start-settings"
      />

      {/*
       * Tap to start. A `PillButton` on the spec's own rect, so the drawn target is the
       * wireframe's target rather than a hand-sized press area beside it.
       */}
      <PillButton
        label="Tap to start"
        rect={tapToStart}
        scale={scale}
        variant="primary"
        onPress={begin}
        testID="start-tapToStart"
      />
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* The logo lockup                                                            */
/* -------------------------------------------------------------------------- */

/**
 * The cloud blob, authored in a 608 × 270 design-px box — `logoCloud`'s own size at the
 * reference canvas (`{27, 32, 38, 27}` pct of 1600 × 1000).
 *
 * One closed path with six lobes, drawn **once** in that box and scaled uniformly to whatever
 * the stage allocates. It is filled with the dim neon glow and stroked with the lit edge, so the
 * cloud reads as a lit sign rather than as a pencil outline — the neon reading of the sketch's
 * "cloud/blob outline".
 */
const LOGO_CLOUD_PATH =
  'M 150 196 ' +
  'C 96 196 62 166 62 128 C 62 96 84 74 112 70 ' +
  'C 118 40 148 18 182 18 C 212 18 236 34 248 58 ' +
  'C 262 44 284 40 302 48 C 326 58 338 82 334 106 ' +
  'C 366 112 390 138 390 168 C 390 184 384 196 372 196 ' +
  'Z';

/** The blob's authored box, in design px — `logoCloud`'s size at the reference canvas. */
const LOGO_CLOUD_BOX = { width: 608, height: 270 } as const;

/**
 * The cloud and the word.
 *
 * The word is RN `Text` **over** a Skia canvas rather than Skia text inside it: the app ships no
 * font file, system faces are what every other screen uses, and Skia's paragraph API would need
 * a font manager for a difference nobody would see. `Hud.tsx` set that precedent and it holds
 * here.
 *
 * The cloud's own canvas is the logo's box exactly, so the blob's scale is one ratio and the
 * word is centred on the box with ordinary flexbox — two layout systems, one box, no arithmetic
 * that has to agree between them.
 */
function LogoLockup({ box, scale }: { box: { left: number; top: number; width: number; height: number }; scale: number }) {
  const blobScale = Math.min(box.width / LOGO_CLOUD_BOX.width, box.height / LOGO_CLOUD_BOX.height);

  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: box.left, top: box.top, width: box.width, height: box.height }}>
      <Canvas style={StyleSheet.absoluteFill}>
        {/* Centred in the box: the fit is uniform, so a box of another shape gets margins. */}
        <Group
          transform={[
            { translateX: (box.width - LOGO_CLOUD_BOX.width * blobScale) / 2 },
            { translateY: (box.height - LOGO_CLOUD_BOX.height * blobScale) / 2 },
            { scale: blobScale },
          ]}>
          <Path path={LOGO_CLOUD_PATH} color={neon.glow} />
          <Path path={LOGO_CLOUD_PATH} style="stroke" strokeWidth={4} strokeJoin="round" color={neon.edge} />
        </Group>
      </Canvas>

      {/*
       * The wordmark. Sized from the box's height rather than from the spec's `font_size_px: 54`,
       * for the reason `PillButton` sizes its label from its rect: 54 design px is right on the
       * 1600-px reference canvas and wrong on a phone, and `* scale` is the one conversion that
       * keeps it proportional on both.
       */}
      <View style={styles.wordmarkLayer} pointerEvents="none">
        <Text
          accessibilityRole="header"
          accessibilityLabel={LYRA_TITLE}
          style={[
            styles.wordmark,
            {
              fontSize: Math.max(18, 118 * scale),
              letterSpacing: Math.max(2, 10 * scale),
            },
          ]}>
          {LYRA_TITLE}
        </Text>
        <Text style={[styles.wordmarkTagline, { fontSize: Math.max(7, 15 * scale), letterSpacing: Math.max(1, 5 * scale) }]}>
          rhythm game
        </Text>
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Styles                                                                     */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
  },
  wash: {
    ...StyleSheet.absoluteFill,
    opacity: 0.4,
  },
  wordmarkLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    color: colors.textPrimary,
    textTransform: 'lowercase',
    includeFontPadding: false,
    // A soft neon bloom under the word, which is the only shadow in the app — Start is the one
    // screen whose whole job is the title, and a flat word over a lit cloud reads as pasted on.
    textShadowColor: neon.edge,
    textShadowRadius: 18,
  },
  wordmarkTagline: {
    color: neon.edge,
    fontFamily: fonts.mono,
    textTransform: 'uppercase',
    marginTop: 2,
    opacity: 0.8,
  },
});
