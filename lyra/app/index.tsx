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
 * # The stage fills the phone, and that is a bug fix with a recorded deviation
 *
 * This screen used to take `DesignStage`'s default 16:10 aspect. On a ~19.5:9 phone in landscape
 * that letterboxes a 16:10 stage into the middle of the screen, and then the splash card covers
 * only 58 % × 62 % of *that* — so the title, the prompt and the cloud all landed at roughly half
 * the size the phone could draw them. The report was "the startup page is way zoomed out", and it
 * was accurate.
 *
 * It now passes `aspect={deviceAspect(...)}`, exactly as `/game` does, so the stage **is** the safe
 * area. `menuRect` converts each percentage against the canvas the stage reports, so every rect is
 * still "58 % of the canvas wide" — the canvas is just the phone's own shape now. The cost is that
 * a rect's proportion *relative to the 16:10 design canvas* changes on a wider phone, which is
 * recorded in `docs/wireframe-mapping.md` rather than left for someone to find.
 *
 * Measuring the window here and letting `DesignStage` measure it again is deliberate, and is
 * `app/game.tsx`'s precedent: the alternative is a second copy of the inset subtraction, which is
 * the drift `stageMetrics.ts` exists to prevent.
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
 * **The word is laid out inside the blob that is actually drawn**, which it was not: the path is
 * authored in a 608 × 270 box but its coordinates only reach 328 × 178 of that box, and the word
 * used to be centred on the box. `@/ui/startLayout` derives the drawn extents from the path itself
 * and returns both the text column and its font size, so the letters and the tagline cannot hang
 * off the cloud's right and bottom edges — the reported breach — without that arithmetic failing
 * first in `startLayout.test.ts`.
 *
 * # What this file does not do
 *
 * No transition animation (milestone 12), no settings sheet (the hamburger navigates to
 * `/settings`, milestone 11's route), and no audio of its own — the loop it starts is owned by
 * `MenuBgmHost` in `app/_layout.tsx` and outlives this screen.
 */

import { useRef } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Canvas, Group, Path } from '@shopify/react-native-skia';

import { WASHES } from '@/assets/registry';
import { startMenuBgm } from '@/audio/MenuBgmHost';
import { IconButton, MenuCard, PillButton } from '@/ui/components';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { START_LAYOUT, menuRect, type StageBox } from '@/ui/menuLayout';
import {
  LOGO_CLOUD_PATH,
  LOGO_CLOUD_STROKE_PX,
  lockupTextHeight,
  logoLockup,
  type LogoLockupLayout,
} from '@/ui/startLayout';
import { deviceAspect } from '@/ui/stageMetrics';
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

/** The word under the title. `06_start_screen.json` draws only the `[LOGO]` placeholder. */
const TAGLINE = 'rhythm game';

/* -------------------------------------------------------------------------- */
/* The route                                                                  */
/* -------------------------------------------------------------------------- */

export default function StartRoute() {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();

  // The stage **is** the safe area, so the splash fills the phone instead of letterboxing into
  // 16:10 — see the header. `deviceAspect` is the same helper `/game` uses, so the two screens
  // cannot disagree about how much screen there is.
  return (
    <DesignStage aspect={deviceAspect(window, insets)}>
      {metrics => <StartScreen metrics={metrics} />}
    </DesignStage>
  );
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

      {/* The logo lockup: the cloud blob, and the word inside the blob that is drawn. */}
      <LogoLockup box={logoCloud} />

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
 * The cloud and the word.
 *
 * The word is RN `Text` **over** a Skia canvas rather than Skia text inside it: the app ships no
 * font file, system faces are what every other screen uses, and Skia's paragraph API would need
 * a font manager for a difference nobody would see. `Hud.tsx` set that precedent and it holds
 * here.
 *
 * The geometry is `@/ui/startLayout#logoLockup`'s, and the reason it is a separate module is that
 * this component cannot be loaded by `tsx --test`. The invariant it hands back is the one the bug
 * report asked for: the blob rect is the path's **drawn** extents, the word column is that rect
 * inset by half the stroke, and the font size is capped so the word cannot leave it.
 *
 * Two layout systems share those numbers, and that is deliberate rather than sloppy: Skia draws the
 * cloud from `translate`/`blobScale`, and RN's flexbox centres the text column inside `blob`. The
 * column is given the blob's box explicitly, so "centred by flexbox" and "centred by arithmetic"
 * are the same centre — the pre-fix version centred on the *authored* box while the blob sat in its
 * upper-left, which is exactly how a title ends up outside its cloud.
 */
function LogoLockup({ box }: { box: StageBox }) {
  const layout: LogoLockupLayout = logoLockup(box);
  const textHeight = lockupTextHeight(layout);

  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: box.left, top: box.top, width: box.width, height: box.height }}
      testID="start-logo">
      <Canvas style={StyleSheet.absoluteFill}>
        <Group transform={[{ translateX: layout.translate.x }, { translateY: layout.translate.y }, { scale: layout.blobScale }]}>
          {/* The blob is filled with the dim glow and stroked with the lit edge, so the cloud
              reads as a lit sign rather than as a pencil outline — the neon reading of the
              sketch's "cloud/blob outline". */}
          <Path path={LOGO_CLOUD_PATH} color={neon.glow} />
          <Path
            path={LOGO_CLOUD_PATH}
            style="stroke"
            strokeWidth={LOGO_CLOUD_STROKE_PX}
            strokeJoin="round"
            color={neon.edge}
          />
        </Group>
      </Canvas>

      {/*
       * The wordmark column, on the drawn blob's own box. `justifyContent: 'center'` centres the
       * pair on the cloud's centre line; `textHeight` is exported from the layout module so this
       * component and `startLayout.test.ts` measure the same column.
       */}
      <View
        style={[
          styles.wordmarkLayer,
          { left: layout.blob.left - box.left, top: layout.blob.top - box.top, width: layout.blob.width, height: layout.blob.height },
        ]}
        pointerEvents="none">
        <View style={{ height: textHeight, justifyContent: 'center' }}>
          <Text
            accessibilityRole="header"
            accessibilityLabel={LYRA_TITLE}
            style={[
              styles.wordmark,
              {
                fontSize: layout.wordFontSize,
                letterSpacing: layout.wordTracking,
                lineHeight: layout.wordFontSize * 1.25,
              },
            ]}>
            {LYRA_TITLE}
          </Text>
          <Text
            style={[
              styles.wordmarkTagline,
              {
                fontSize: layout.taglineFontSize,
                letterSpacing: layout.taglineFontSize * 0.3,
                marginTop: layout.taglineGap,
                lineHeight: layout.taglineFontSize * 1.25,
              },
            ]}>
            {TAGLINE}
          </Text>
        </View>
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
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    color: colors.textPrimary,
    textTransform: 'lowercase',
    includeFontPadding: false,
    textAlign: 'center',
    // A soft neon bloom under the word, which is the only shadow in the app — Start is the one
    // screen whose whole job is the title, and a flat word over a lit cloud reads as pasted on.
    textShadowColor: neon.edge,
    textShadowRadius: 18,
  },
  wordmarkTagline: {
    color: neon.edge,
    fontFamily: fonts.mono,
    textTransform: 'uppercase',
    textAlign: 'center',
    includeFontPadding: false,
    opacity: 0.8,
  },
});
