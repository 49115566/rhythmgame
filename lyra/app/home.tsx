/**
 * `/home` — the Home menu. Phase 6, milestone 6: `wireframes/05_home_menu.json`.
 *
 * # What the wireframe draws, and what this file therefore draws
 *
 * One splash card (`screen_card`, `{11, 18, 62, 66}`, `corner_radius_px: 24`), a left column of
 * five destinations, a jagged lightning-bolt divider between the columns, the mascot standing at
 * the right with the pet at its feet, and a house glyph in the bottom-left corner that returns to
 * the Start screen. Every rect below is `HOME_LAYOUT`'s, converted through `menuRect` — the one
 * conversion `menuLayout.ts` owns — and **no number in this file re-states a percentage**.
 *
 * # The five destinations, and the three that are not built yet
 *
 * `rhythm_game_button` → `/select`, `customization_button` → `/customization`, the Profile sheet
 * in this file, `settings_button` → `/settings`, `shop_button` → `/shop`. All five are wired to
 * their **real** routes, and this milestone can only make two of them resolve: `/shop`,
 * `/customization` and `/settings` are milestones 8, 10 and 11. Until those land an expo-router
 * "unmatched route" screen is what three of the five presses show.
 *
 * **That is stated rather than papered over**, because this milestone's own gate says "five
 * working destinations" and this file cannot satisfy it alone. The alternatives were worse: a
 * stub screen would be another milestone's file written by this one, and a press that refused
 * would be a dead button, which §3.1 forbids. When milestones 8–11 land, nothing in this file
 * changes — which is the point of wiring the real paths now.
 *
 * The Profile button opens an **in-screen sheet** rather than a route. There is no Profile screen
 * in the ten specs; `profile_button`'s interaction is "Open Profile" and the sheet is the smallest
 * honest reading of it. It is an overlay over `neon.scrim`, which is the precedent milestone 11's
 * delete-account chain follows.
 *
 * # One canvas, one clock, and no per-frame React state
 *
 * The divider's bolt, the pet and the equipped partner are drawn in **one** Skia `<Canvas>` on
 * **one** `useClock()`. That is the composition `app/dev/characters.tsx` proved in milestone 5,
 * and it is what makes the mascot work at all: `Mascot.tsx` and `Pet.tsx` are fragments with no
 * canvas of their own (`Mascot.tsx`'s header says so), precisely so a screen can compose them.
 *
 * The characters read the clock inside `useDerivedValue`, so **nothing here re-renders per frame**:
 * this component holds no per-frame value in React state, and its only state is the profile
 * sheet's open/closed boolean. A screen that lifted a bob offset into `useState` would re-render
 * Home 60 times a second and the buttons would stutter.
 *
 * Milestone 12's divider animation obeys the same rule from the other side: the highlight's travel
 * and the bolt's breath are two Reanimated shared values looped by `withRepeat`, with the bolt's
 * opacity a `useDerivedValue` over one of them — and they add **no second `useClock()` and no
 * second `<Canvas>`**, because the one-clock, one-canvas composition is milestone 4's decision and
 * `menuScreens.test.ts` asserts it. The highlight itself is a React Native `Image` over the
 * canvas, not a Skia node, so it is animated on the view tree rather than through the drawing.
 *
 * # The mascot setting hides the character *and* the pet
 *
 * `settings.mascot` off renders no character group at all. Hiding the mascot but leaving the pet
 * standing on an empty patch of card reads as a bug rather than as a setting, and milestone 11's
 * own gate words the row as "mascot → Home is bare". So "mascot off" means the right half of the
 * card is the divider and nothing else.
 *
 * # The diagnostics strip is not decoration
 *
 * `app/index.tsx` has carried the instrument tray since phase 3, and milestone 9's device sessions
 * start there. It moves here — small, low-contrast, bottom-right and clear of the card (x > 73 %,
 * where the card ends) — and it now lists `/dev/characters` too, which that route's own header
 * says this milestone may do.
 *
 * # What this file does not do
 *
 * No route transitions (`_layout.tsx` owns those); no persistence (phase 7). The divider's motion
 * and the pills' press depth are milestone 12's and both land here through a single clock and the
 * kit. `app/select.tsx`, `app/shop.tsx`, `app/settings.tsx` and `app/customization.tsx` are
 * milestones 7–11's files and this one does not touch them.
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Canvas, Group, Path, useClock } from '@shopify/react-native-skia';
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { TEXTURES, WASHES, SONGS } from '@/assets/registry';
import { SONG_IDS } from '@/assets/types';
import { formatLevelLabel, type ProfileState } from '@/state/profile';
import { snapshot, subscribe } from '@/state/store';
import { CHARACTERS } from '@/render/characters/registry';
import { Pet } from '@/render/characters/Pet';
import { formatScore } from '@/game/handoff';
import { KIT_CONTROLS, KIT_PROFILE_SHEET_LABEL } from '@/telemetry/testKit';
import { noteControl } from '@/telemetry/store';
import { CurrencyPill, IconButton, MenuCard, PillButton } from '@/ui/components';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import { HOME_LAYOUT, menuRect, type StageBox } from '@/ui/menuLayout';
import { SHELL_KEYS } from '@/ui/screenShell';
import { colors, fonts, motion, neon, radii } from '@/ui/theme';

/* -------------------------------------------------------------------------- */
/* The route                                                                  */
/* -------------------------------------------------------------------------- */

export default function HomeRoute() {
  return (
    <DesignStage shell={{ layout: HOME_LAYOUT, keys: SHELL_KEYS.home }}>
      {metrics => <HomeScreen metrics={metrics} />}
    </DesignStage>
  );
}

/**
 * The five destinations, in the wireframe's own order, each with its own rect key.
 *
 * A table rather than five hand-written `PillButton`s so the labels, the rects and the paths are
 * read together — and so `menuScreens.test.ts` can assert that all five exist without having to
 * parse JSX.
 */
const DESTINATIONS = [
  { key: 'rhythmGameButton', label: 'Rhythm Game', route: '/select', variant: 'primary' },
  { key: 'customizationButton', label: 'Customization', route: '/customization', variant: 'ghost' },
  { key: 'settingsButton', label: 'Settings', route: '/settings', variant: 'ghost' },
  { key: 'shopButton', label: 'Shop', route: '/shop', variant: 'ghost' },
] as const;

/* -------------------------------------------------------------------------- */
/* The screen                                                                 */
/* -------------------------------------------------------------------------- */

function HomeScreen({ metrics }: { metrics: StageMetrics }) {
  const { canvas, scale } = metrics;
  const app = useSyncExternalStore(subscribe, snapshot, snapshot);
  const [profileOpen, setProfileOpen] = useState(false);

  /** The wireframe rects, converted once per render — `menuRect` is the one conversion. */
  const boxes = useMemo(
    () =>
      ({
        card: menuRect(HOME_LAYOUT.screenCard, canvas, scale),
        rhythmGameButton: menuRect(HOME_LAYOUT.rhythmGameButton, canvas, scale),
        customizationButton: menuRect(HOME_LAYOUT.customizationButton, canvas, scale),
        profileButton: menuRect(HOME_LAYOUT.profileButton, canvas, scale),
        settingsButton: menuRect(HOME_LAYOUT.settingsButton, canvas, scale),
        shopButton: menuRect(HOME_LAYOUT.shopButton, canvas, scale),
        divider: menuRect(HOME_LAYOUT.menuDivider, canvas, scale),
        returnToStart: menuRect(HOME_LAYOUT.returnToStart, canvas, scale),
      }) as const,
    [canvas, scale],
  );

  const buttonBoxes: Record<(typeof DESTINATIONS)[number]['key'], StageBox> = {
    rhythmGameButton: boxes.rhythmGameButton,
    customizationButton: boxes.customizationButton,
    settingsButton: boxes.settingsButton,
    shopButton: boxes.shopButton,
  };

  return (
    <View style={styles.root}>
      {/*
       * The cards wash, the art family the menu cards sit on, with `pointerEvents="none"` and a
       * low opacity so it is a backdrop rather than a second layer of UI — and so it can never
       * eat a press. Start keeps `WASHES.stage`; the two screens differ by their wash.
       */}
      <Image source={WASHES.cards} style={styles.wash} resizeMode="cover" pointerEvents="none" />

      <MenuCard
        rect={boxes.card}
        cornerRadius={radii.card * scale}
        texture="grain"
        testID="home-card"
      />

      {/*
       * The five destinations. Four are pills here; Profile is the fifth and opens the sheet.
       *
       * `PillButton` sets `accessibilityLabel` from `label` and has no hint prop, so the spoken
       * name of each button is the wireframe's own text ("Rhythm Game", "Shop", …) — which is
       * what the spec labels them, and adding a hand-written hint here would be this file
       * inventing interaction copy the wireframe does not contain.
       */}
      {DESTINATIONS.map(destination => (
        <PillButton
          key={destination.key}
          label={destination.label}
          rect={buttonBoxes[destination.key]}
          scale={scale}
          variant={destination.variant}
          onPress={() => router.push(destination.route)}
          testID={`home-${destination.key}`}
        />
      ))}

      {/*
       * The profile pill opens the sheet, and its press is the evidence task 4 reads.
       *
       * Two events for one press, and that is deliberate rather than an oversight: `PillButton`
       * emits its own `pill` tap, and this adds the `sheet` tap that `KIT_TASKS`' fourth task
       * matches on. The strings come from `testKit.ts` rather than being written here, because
       * that module owns the contract and a retyped `'sheet'` is the failure only a device pass
       * would catch. Capacity is 5 000 events, so one extra per sheet open costs nothing.
       */}
      <PillButton
        label="Profile"
        rect={boxes.profileButton}
        scale={scale}
        variant="ghost"
        onPress={() => {
          noteControl(KIT_CONTROLS.profileSheet, KIT_PROFILE_SHEET_LABEL);
          setProfileOpen(true);
        }}
        testID="home-profileButton"
      />

      {/*
       * Return to the Start screen. `replace` rather than `push`, for the reason `app/select.tsx`
       * records: the splash is a destination, not a step in a stack that a deep link may not
       * have built. `push` would also leave a second `/` beneath Home for a later back gesture
       * to find.
       */}
      <IconButton
        glyph="house"
        rect={boxes.returnToStart}
        onPress={() => router.replace('/')}
        accessibilityLabel="Return to the start screen"
        testID="home-returnToStart"
      />

      {/*
       * The art: the divider's bolt, the pet and the equipped partner, on one clock, in one
       * canvas. `accessibilityElementsHidden` and `importantForAccessibility` are the obligation
       * `Mascot.tsx`'s header hands to this screen — a screen reader announcing a live character
       * on every visit would be worse than silence.
       */}
      <HomeArtwork
        metrics={metrics}
        profile={app.profile}
        showCharacters={app.settings.mascot}
        dividerBox={boxes.divider}
      />

      {profileOpen ? (
        <ProfileSheet
          profile={app.profile}
          onClose={() => setProfileOpen(false)}
          stageWidth={metrics.stageWidth}
          stageHeight={metrics.stageHeight}
          scale={scale}
        />
      ) : null}

      {/*
       * The instruments. Bottom-right, clear of the card (which ends at x = 73 %), small and
       * low-contrast: they are instruments, not the game. `/dev/characters` is listed here
       * because that route's own header says milestone 6 — this file — is the milestone that
       * owns the strip and may list it.
       */}
      <View style={styles.diagnostics} pointerEvents="box-none">
        <Text style={styles.diagnosticsLabel}>diagnostics</Text>
        <DiagLink route="/dev/clock" label="audio clock" />
        <DiagLink route="/dev/characters" label="characters" />
        <DiagLink route="/spike" label="device spike" />
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* The artwork                                                                */
/* -------------------------------------------------------------------------- */

/**
 * The divider's bolt, in the divider box's own design px.
 *
 * The box is `{37, 18, 10, 64}` pct — 160 × 640 design px on the reference canvas — and the
 * wireframe's shape is "lightning-bolt / jagged vertical: begins at the top edge of the card,
 * angles down-left then down-right, and ends near the mascot's legs". So the path is authored
 * **once** in that 160 × 640 box and scaled uniformly by `characterFit`'s arithmetic — one
 * scale, no shear, which is what keeps the bolt's angles the wireframe's angles on a stage of
 * any size.
 *
 * The band is ~40 design px wide through the middle: at a phone's scale that is a 4–6 px drawn
 * rule, which is a divider rather than a lightning strike.
 */
const DIVIDER_BOLT_PATH = 'M 74 0 L 34 300 L 70 312 L 40 640 L 110 312 L 74 300 L 118 0 Z';

/** The bolt's authored box, in design px — the same 160 × 640 as `HOME_LAYOUT.menuDivider`. */
const DIVIDER_BOX = { width: 160, height: 640 } as const;

/**
 * The lit part of the highlight, as a fraction of the segment's length — milestone 12.
 *
 * A drawing choice, not a wireframe number: the spec says only that the divider is animated. The
 * value is what makes the highlight read as a band travelling **down** the bolt rather than as a
 * bar sliding **across** it — a full-length highlight whose ends leave the segment looks like
 * something passing behind the card. A third is short enough to travel visibly along a 300 px
 * segment (≈117 px of lit band on a phone) and long enough that the streak's own taper shows.
 */
const HIGHLIGHT_BAND_FRACTION = 1 / 3;

/**
 * The fraction of the band's travel over which it fades in and out.
 *
 * Symmetric, and `triangleOpacity` uses the same number at both ends so the band cannot be
 * brighter arriving than leaving. `dividerSweepMs` (in `theme.ts#motion`) is one full pass; the
 * edge ramp is what hides the wrap between passes.
 */
const HIGHLIGHT_EDGE_FRACTION = 0.16;

/**
 * The upper segment, which the divider texture highlights: from the box's top edge down to the
 * first notch.
 *
 * The numbers are the first two points of {@link DIVIDER_BOLT_PATH}, in box design px, and the
 * angle is derived from them rather than typed: a highlight drawn at a hand-picked angle would
 * drift off the bolt the moment either number moved.
 */
const DIVIDER_HIGHLIGHT_SEGMENT = (() => {
  const from = { x: 74, y: 0 };
  const to = { x: 34, y: 300 };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return {
    midX: (from.x + to.x) / 2,
    midY: (from.y + to.y) / 2,
    length: Math.hypot(dx, dy),
    angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
  };
})();

/**
 * The divider, the pet and the equipped partner — one canvas, one clock.
 *
 * The draw order is the wireframe's: the pet is drawn **in front of** the character's legs
 * (`mascot_pet` at `{48, 68, 24, 12}` overlaps `mascot` at `{47, 22, 24, 53}`, and
 * `app/dev/characters.tsx` established that the ink order that reads as "at its feet" is the pet
 * on top), and the divider is beneath both, because it is the card's decoration.
 *
 * The pet and the character are **gated together** by `settings.mascot` — see the header. The
 * divider is not: it is the screen's furniture, not a character.
 */
function HomeArtwork({
  metrics,
  profile,
  showCharacters,
  dividerBox,
}: {
  metrics: StageMetrics;
  profile: ProfileState;
  showCharacters: boolean;
  dividerBox: StageBox;
}) {
  /** Skia's own frame clock, in ms. One value drives the pet and the partner. */
  const clock = useClock();

  /*
   * The divider's own two motions — milestone 12. Both are Reanimated's clock, not Skia's: the
   * highlight is a React Native `Image` sliding over a Skia drawing, so it is a view animation,
   * and driving it from the Skia clock would mean a derived value per frame through the UI
   * runtime for a view that is not on that runtime at all.
   *
   * `sweep` travels 0 → 1 along the bolt's upper segment and `breath` is a triangle 0 → 1 → 0.
   * The loop is started once by the effect below and **never re-armed by a render**: a shared
   * value assigned inside the render body would reset on every store notification (a coin
   * changing, the mascot row toggling) and the divider would stutter whenever anything else on
   * the screen moved.
   *
   * Neither value is React state and neither is read during render, so this adds no per-frame
   * render — the same rule the characters' `useDerivedValue` poses follow just below.
   */
  const sweep = useSharedValue(0);
  const breath = useSharedValue(0);

  useEffect(() => {
    /*
     * `withRepeat(…, -1, false)` for the sweep, so each cycle starts again at the top of the
     * segment — the highlight fades to zero at both ends of its travel (see `sweepOpacity`
     * below), so the wrap is invisible. `true` for the breath, because a triangle that reversed
     * would otherwise jump from full to empty at the wrap.
     */
    sweep.value = 0;
    sweep.value = withRepeat(
      withTiming(1, { duration: motion.dividerSweepMs, easing: Easing.inOut(Easing.quad) }),
      -1,
      false,
    );
    breath.value = withRepeat(
      withTiming(1, { duration: motion.dividerBreathMs, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [sweep, breath]);

  /*
   * The equipped partner, resolved through the registry. `CHARACTERS` is
   * `Readonly<Record<CosmeticPartnerId, CharacterComponent>>`, so this cannot be `undefined` and
   * needs no fallback — that is the whole point of the total map (`registry.ts`'s header). This
   * is the registry's first real consumer; `app/dev/characters.tsx` was its rehearsal.
   */
  const Equipped = CHARACTERS[profile.equipped.partner];

  const mascotBox = menuRect(HOME_LAYOUT.mascot, metrics.canvas, metrics.scale);
  const petBox = menuRect(HOME_LAYOUT.mascotPet, metrics.canvas, metrics.scale);

  // One uniform scale from the bolt's authored box to the stage box it was allocated. The
  // ratio is exactly 1 on a 16:10 stage (the box *is* 160 × 640 design px), and deriving it
  // rather than assuming keeps the bolt correct if a future stage changes the canvas.
  const boltScale = Math.min(dividerBox.width / DIVIDER_BOX.width, dividerBox.height / DIVIDER_BOX.height);

  /*
   * The highlight, and the two values that move it — milestone 12.
   *
   * `TEXTURES.divider` is a 512 × 32 streak, laid along the bolt's upper segment. It is a React
   * Native `Image` over the asset handle rather than a Skia image, for the reason `MenuCard` and
   * `CurrencyPill` give — the committed bytes are already a `require()` handle, and an RN image
   * composites over the canvas with no second asset-loading path. It is untinted: the asset is
   * generated in `neon.bolt` (see `theme.ts`), and a `tintColor` would flatten the texture's own
   * gradient to that one hue.
   *
   * The length is the segment's authored length times `boltScale` and **nothing else**: one
   * scale, the same one the bolt itself is drawn with, so the highlight and the path cannot
   * disagree about how big the divider is. Its thickness keeps the texture's own 512 : 32 aspect
   * rather than being chosen separately, so the streak is stretched along the segment and never
   * smeared across it.
   *
   * # The band, not the full segment, is what travels
   *
   * `HIGHLIGHT_BAND_FRACTION` of the segment is the lit part that moves; the rest of the segment
   * is empty. A full-length highlight translating would slide its ends off the bolt and read as a
   * bar drifting across the card, where a short band running *down* the bolt reads as a signal
   * travelling along it — which is what §3.6 asks of "the neon lightning-bolt divider on Home is
   * animated". Its opacity is a triangle over the travel, so it fades in as it enters the segment
   * and out as it leaves, and the wrap between loops is invisible.
   */
  const highlightLength = DIVIDER_HIGHLIGHT_SEGMENT.length * boltScale;
  const highlightThickness = highlightLength * (32 / 512);
  const bandLength = highlightLength * HIGHLIGHT_BAND_FRACTION;
  const bandTravel = highlightLength + bandLength;

  /*
   * The wrapper is what is placed and rotated; the band inside it only translates. That split is
   * deliberate — a `translateX` and a `rotate` on one view would be applied in the order the
   * transform array lists them, and getting that order wrong would send the band off the bolt at
   * an angle instead of along it. With the rotate on the parent, `translateX` on the child is
   * unambiguously *along* the segment at every stage size.
   */
  const bandStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -bandLength + sweep.value * bandTravel }],
    opacity: triangleOpacity(sweep.value, HIGHLIGHT_EDGE_FRACTION),
  }));

  /*
   * The bolt's own breath: one derived value into the glow path's opacity, so the divider is not
   * only a highlight running over a static shape. The range tops out at 1 rather than at 0.5 so
   * the glow never falls below its token's own alpha — this modulates `neon.glow`, it does not
   * replace it.
   */
  const glowOpacity = useDerivedValue(() => 0.55 + breath.value * 0.45);

  return (
    <>
      <Canvas
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        {/* The divider, in its own box: one group translated to the box, one uniform scale. */}
        <Group transform={[{ translateX: dividerBox.left }, { translateY: dividerBox.top }]}>
          <Group transform={[{ scale: boltScale }]}>
            <Path path={DIVIDER_BOLT_PATH} color={neon.glow} opacity={glowOpacity} />
            <Path
              path={DIVIDER_BOLT_PATH}
              style="stroke"
              strokeWidth={4}
              strokeJoin="round"
              color={neon.edgeDim}
            />
          </Group>
        </Group>

        {showCharacters ? (
          <>
            {/* The pet, at its own wireframe box, in front of the character's legs. */}
            <Group transform={[{ translateX: petBox.left }, { translateY: petBox.top }]}>
              <Pet width={petBox.width} height={petBox.height} clock={clock} />
            </Group>

            {/* The equipped partner in Home's mascot slot. `mascot` at first launch. */}
            <Group transform={[{ translateX: mascotBox.left }, { translateY: mascotBox.top }]}>
              <Equipped width={mascotBox.width} height={mascotBox.height} clock={clock} />
            </Group>
          </>
        ) : null}
      </Canvas>

      {/*
       * The divider's highlight, along the bolt's upper segment. The wrapper's own centre is the
       * segment's midpoint and it is rotated there — a React Native `rotate` turns about the
       * view's centre, so the band stays on the segment whatever the stage size, and the child's
       * `translateX` runs along it.
       */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.dividerHighlight,
          {
            left:
              dividerBox.left +
              (DIVIDER_HIGHLIGHT_SEGMENT.midX / DIVIDER_BOX.width) * dividerBox.width -
              highlightLength / 2,
            top:
              dividerBox.top +
              (DIVIDER_HIGHLIGHT_SEGMENT.midY / DIVIDER_BOX.height) * dividerBox.height -
              highlightThickness / 2,
            width: highlightLength,
            height: highlightThickness,
            transform: [{ rotate: `${DIVIDER_HIGHLIGHT_SEGMENT.angleDeg}deg` }],
          },
        ]}>
        <Animated.Image
          source={TEXTURES.divider}
          pointerEvents="none"
          resizeMode="stretch"
          style={[styles.dividerBand, { width: bandLength, height: highlightThickness }, bandStyle]}
        />
      </Animated.View>
    </>
  );
}

/**
 * A triangle over `0…1`: 0 at both ends, 1 across the middle, with `edge` as the width of each
 * ramp.
 *
 * A worklet, because the only caller runs on the UI runtime, and a function here rather than an
 * `interpolate` call because Skia-free arithmetic is one fewer deprecation to track and the shape
 * is the whole point: a band that pops in at the top of the bolt is a band you notice starting.
 */
function triangleOpacity(t: number, edge: number): number {
  'worklet';
  if (t <= edge) return t / edge;
  if (t >= 1 - edge) return (1 - t) / edge;
  return 1;
}

/* -------------------------------------------------------------------------- */
/* The Profile sheet                                                          */
/* -------------------------------------------------------------------------- */

/**
 * The Profile sheet: level, coins, and one row per song showing its best score and grade.
 *
 * # The rects here are invented, and that is why they are here
 *
 * There is no Profile screen in the ten wireframe files — `profile_button` says only "Open
 * Profile" — so this panel has **no `bounds_pct` to transcribe**. Decision 1's rule is that
 * `menuLayout.ts` holds wireframe-derived rects only, so an invented panel belongs with the
 * screen that draws it. The numbers below are a drawing choice, and they are owed to
 * `wireframe-mapping.md` as a deviation when milestone 12 does the layout record.
 *
 * # The rows show a finished run's best
 *
 * The score and grade in each row come from `profile.bests`, which `store.ts#completeRun` writes
 * from a finished run's card. A song the player has not yet cleared still reads `—`: "no record"
 * is a state the sheet has to render anyway, and it is the only honest one for a first launch.
 */
function ProfileSheet({
  profile,
  onClose,
  stageWidth,
  stageHeight,
  scale,
}: {
  profile: ProfileState;
  onClose: () => void;
  stageWidth: number;
  stageHeight: number;
  scale: number;
}) {
  // The panel, in fractions of the **stage**. Invented — see the header. Centred, narrower than
  // the card so the Home menu reads behind the scrim rather than vanishing.
  const panel = {
    left: stageWidth * 0.24,
    top: stageHeight * 0.12,
    width: stageWidth * 0.52,
    height: stageHeight * 0.76,
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      {/* The scrim. A press anywhere on it closes the sheet, so it cannot become a dead end. */}
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: neon.scrim }]}
        accessibilityRole="button"
        accessibilityLabel="Close Profile"
        onPress={onClose}
        testID="profile-scrim"
      />

      <MenuCard
        rect={panel}
        cornerRadius={radii.card * scale}
        texture="grain"
        testID="profile-sheet">
        <View style={[styles.sheetBody, { padding: 24 * scale }]}>
          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { fontSize: Math.max(12, 30 * scale) }]}>Profile</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close Profile"
              onPress={onClose}
              hitSlop={12}
              style={({ pressed }) => [styles.sheetClose, pressed && styles.pressed]}
              testID="profile-close">
              <Text style={[styles.sheetCloseText, { fontSize: Math.max(11, 22 * scale) }]}>✕</Text>
            </Pressable>
          </View>

          <View style={styles.sheetStats}>
            <Text style={[styles.sheetLevel, { fontSize: Math.max(12, 24 * scale) }]}>
              {formatLevelLabel(profile)}
            </Text>
            {/*
             * `CurrencyPill` takes a converted box, so it is positioned by `left`/`top` inside
             * this row rather than flowing — it is the same component the Shop draws twice.
             */}
            <View style={{ width: 120 * scale, height: 28 * scale }}>
              <CurrencyPill
                amount={profile.coins}
                rect={{ left: 0, top: 0, width: 120 * scale, height: 28 * scale }}
                scale={scale}
                testID="profile-coins"
              />
            </View>
          </View>

          <Text style={[styles.sheetSectionLabel, { fontSize: Math.max(9, 14 * scale) }]}>
            best scores
          </Text>

          {SONG_IDS.map(songId => {
            const best = bestFor(profile, songId);
            return (
              <View key={songId} style={styles.sheetRow}>
                <Text
                  numberOfLines={1}
                  style={[styles.sheetSong, { fontSize: Math.max(9, 16 * scale) }]}>
                  {SONGS[songId].meta.title}
                </Text>
                {best === null ? (
                  <Text style={[styles.sheetEmpty, { fontSize: Math.max(9, 16 * scale) }]}>—</Text>
                ) : (
                  <Text style={[styles.sheetScore, { fontSize: Math.max(9, 16 * scale) }]}>
                    {formatScore(best.score)} · {best.grade}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      </MenuCard>
    </View>
  );
}

/**
 * The best recorded run for a song, across all four tiers, or `null` for never played.
 *
 * "Best" is the highest **score**, not the highest tier: a player who cleared a song on Expert
 * once with a lower score than their Easy full-combo has a best score that is the Easy one, and
 * showing the Expert row because Expert is the harder tier would print a number that is not
 * their best. The grade travels with the score it belongs to, so a `1,234,000 · S` is always one
 * run's two facts rather than two runs' facts spliced together.
 */
function bestFor(profile: ProfileState, songId: (typeof SONG_IDS)[number]) {
  let best: ProfileState['bests'][typeof songId][keyof ProfileState['bests'][typeof songId]] = null;
  for (const tierBest of Object.values(profile.bests[songId])) {
    if (tierBest === null) continue;
    if (best === null || tierBest.score > best.score) best = tierBest;
  }
  return best;
}

/* -------------------------------------------------------------------------- */
/* The instrument tray                                                        */
/* -------------------------------------------------------------------------- */

/** One instrument link. Named with its route and its reason, because the tray is not a menu. */
function DiagLink({ route, label }: { route: string; label: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open the ${label} diagnostic`}
      onPress={() => router.push(route)}
      style={({ pressed }) => [styles.diagLink, pressed && styles.pressed]}
      testID={`diag-${label.replace(/\s+/g, '-')}`}>
      <Text style={styles.diagLabel}>{label}</Text>
    </Pressable>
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
    opacity: 0.34,
  },
  /**
   * The rotating wrapper that places the highlight on the bolt's upper segment. No opacity here:
   * the band inside it fades itself over its travel, so a constant alpha here would multiply the
   * triangle and leave the band dimmer at its ramps than intended.
   */
  dividerHighlight: {
    position: 'absolute',
  },
  /** The lit band inside the wrapper — the one thing that translates. */
  dividerBand: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  /** Bottom-right, past the card's x = 73 %, and small: an instrument tray, not a menu. */
  diagnostics: {
    position: 'absolute',
    right: 10,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  diagnosticsLabel: {
    fontSize: 9,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: colors.textSecondary,
    opacity: 0.7,
  },
  diagLink: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stageBorder,
    backgroundColor: 'rgba(21, 21, 31, 0.72)',
  },
  diagLabel: {
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.textSecondary,
  },
  pressed: {
    opacity: 0.7,
  },
  sheetBody: {
    flex: 1,
    gap: 6,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: {
    color: colors.textPrimary,
    letterSpacing: 1.2,
  },
  sheetClose: {
    paddingHorizontal: 4,
  },
  sheetCloseText: {
    color: colors.textSecondary,
  },
  sheetStats: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 4,
  },
  sheetLevel: {
    color: neon.edge,
    letterSpacing: 1,
  },
  sheetSectionLabel: {
    color: colors.textSecondary,
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    marginTop: 4,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.stageBorder,
    paddingVertical: 3,
  },
  sheetSong: {
    color: colors.textPrimary,
  },
  sheetScore: {
    color: colors.textPrimary,
    fontFamily: fonts.mono,
  },
  sheetEmpty: {
    color: colors.textSecondary,
    fontFamily: fonts.mono,
  },
});
