import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { TEXTURES } from '@/assets/registry';
import { TAP_CONTROLS, noteControl } from '@/telemetry/store';
import { colors, motion, neon, radii } from '@/ui/theme';
import { GlyphMark, type GlyphName } from './IconButton';
import type { StageBox } from '@/ui/menuLayout';

/**
 * The neon pill — phase 6, milestone 1; press depth and light sweep added by milestone 12.
 *
 * The Home menu's `rhythm_game_button` and `customization_button` are "rounded pill" buttons, Song
 * Select's `begin_button` is an "oval / pill", the Shop pop-up's `price_button` is a "rounded
 * rectangle", and Settings' `delete_account_button` is "a rounded rectangular destructive action".
 * One component covers all four, because they differ only in variant and radius — which is what
 * makes them a kit rather than four copies of a `Pressable`, the thing the phase-6 plan opens by
 * complaining about.
 *
 * # Disabled is two different things, and the wireframes say which
 *
 * - **`variant: 'primary'` is absent-not-greyed.** A primary action that cannot run is *not
 *   rendered*, because "a greyed button invites a press that cannot work" (the `PauseCard`
 *   convention, `app/pause.tsx`). A caller that would pass `disabled` with `primary` should render
 *   `null` instead, and this component says so in types: `disabled` is not part of `PrimaryProps`.
 * - **`variant: 'ghost'` and `'danger'` grey out.** The wireframes draw Customization's unowned
 *   cards and the Shop's SOLD cards greyed and hatched, and §3.5 requires sold-out items to be
 *   non-interactive but *visible* — so these variants take a real `disabled` and draw it dimmed.
 *
 * # The pressable stays on the wireframe rect; the *drawing* sinks
 *
 * Milestone 1's version was one `Pressable` carrying both the hit area and the painted box. Press
 * depth cannot be a style tweak on that shape: animating the `Pressable` itself would move the
 * touch target under a pressed thumb, and a target that shrinks and slides while it is being held
 * is a target that loses a tap near its edge. So the structure is now two elements, and the
 * division between them is the decision this milestone makes:
 *
 * - the **outer `Pressable`** keeps `position: 'absolute'`, the wireframe's rect, the radius used
 *   for hit-testing, the `accessibilityRole`/`accessibilityState`/`testID`/`hitSlop`, and it
 *   **paints nothing and never transforms**;
 * - an **inner `Animated.View`** fills it (`StyleSheet.absoluteFill`) and carries the border,
 *   the fill, the radius, the sweep's clip and the press `transform` — `translateY` down by
 *   `motion.pressSink` and `scale` to `motion.pressScale`. It is one animation over one view, and
 *   the label and glyph ride inside it, so text cannot lag the plate it sits on.
 *
 * # The shadow is a sibling, not a property of the sinking view
 *
 * The sweep has to be clipped (`overflow: 'hidden'`), and iOS does not draw a shadow on a view
 * that clips its children — the two are mutually exclusive on one layer. A static, shadow-only
 * sibling *under* the drawing gives the "raised" half of the effect: at rest the plate sits on its
 * own drop shadow, and a press sinks the plate those two dp onto it, so the pill reads as pressed
 * into the surface rather than merely smaller. The sibling is filled and rounded identically, so
 * at rest it is entirely hidden behind the plate and only its shadow shows below it.
 *
 * # The sweep runs on press-in only, and never on mount
 *
 * `TEXTURES.streak` is one band translated across the pill, inside the clipping plate, and it is
 * started from `onPressIn` — never from an effect. Six pills sweeping once on every screen entry
 * would be a screen that animates at you before you have touched it, which is the opposite of
 * what a press-light is for. It is a `withTiming` on a shared value, no `withSequence`: the band
 * starts parked off the leading edge and ends parked off the trailing edge, both invisible
 * because the plate clips, so there is no reset flash to sequence around. A second press restarts
 * it from the leading edge, which is what makes a rapid double tap read as two sweeps.
 *
 * # Disabled pills animate nothing
 *
 * `disabled` is honoured by not attaching the press handlers at all — the shared values never
 * move, so there is no half-animation on a pill that cannot be pressed. That is the same
 * absent-not-greyed doctrine the variants above describe, applied to motion.
 *
 * The one thing this component has always owned besides the drawing is the hit slop, which is
 * bounded rather than generous: see `hitSlopVertical`.
 */

/** The pill's three visual roles. A primary action cannot be disabled — see the header. */
export type PillVariant = 'primary' | 'ghost' | 'danger';

type CommonPillProps = {
  label: string;
  onPress: () => void;
  /** The pill's stage box, from `menuRect`. */
  rect: StageBox;
  /** Design-px → screen-px, from `StageMetrics.scale`. Text and radius scale with the stage. */
  scale: number;
  /** An optional leading glyph. Song Select's Begin has none; the Home buttons in the sketch have none either. */
  glyph?: GlyphName;
  /**
   * Extra vertical touch area, in dp, added above and below the drawn rect.
   *
   * Default 0, and the default is the honest one: the wireframes' pills are already 5–8 % of a
   * 1000 px canvas tall (≈20–31 dp on a phone), so the drawn rect *is* a usable target. A caller
   * that needs more says so, and the stepper is the component where that decision matters.
   */
  hitSlopVertical?: number;
  /**
   * Whether this pill is **one of a set the caller is choosing between** — a questionnaire's answer
   * in a row of five, not a screen's single lit action.
   *
   * Added for `app/sus.tsx`, and the name is the whole reason it exists: `variant: 'primary'` means
   * *the* one lit action on a screen (`testKitScreen.test.ts` asserts the Test Kit panel draws none),
   * so a ten-row questionnaire expressing "this point is chosen" as `primary` would draw ten
   * primaries and mean nothing. This is the same lit edge without that claim, and it is spoken:
   * `accessibilityState.selected` is what tells a VoiceOver user which point they already gave.
   *
   * Deliberately **not** a fourth variant: a variant is how a pill *looks* on its own, and this is a
   * state that only means anything relative to its siblings.
   */
  selected?: boolean;
  testID?: string;
};

export type PillButtonProps = CommonPillProps &
  (
    | {
        /** The lit, one-per-screen action. Cannot be disabled — render nothing instead. */
        variant: 'primary';
        disabled?: never;
      }
    | {
        /** A quiet secondary action, or a greyed-out one. */
        variant?: 'ghost';
        disabled?: boolean;
      }
    | {
        /** A destructive action (`delete_account_button`). */
        variant: 'danger';
        disabled?: boolean;
      }
  );

/** The drawn radius for a pill: fully rounded, clamped so a tall pill is not an ellipse. */
function pillRadius(rect: StageBox): number {
  return Math.min(rect.height / 2, radii.pill);
}

/**
 * The streak band's strength as it crosses the plate.
 *
 * Below full: the streak is a highlight crossing the fill, and at 1.0 it reads as a second fill
 * laid over the first. Kept as a named constant rather than a number in the style so the value is
 * a drawing decision with a reason beside it, on the rule `theme.ts#motion` states.
 */
const SWEEP_OPACITY = 0.5;

export function PillButton({
  label,
  onPress,
  rect,
  scale,
  variant = 'ghost',
  glyph,
  hitSlopVertical = 0,
  selected = false,
  disabled = false,
  testID,
}: PillButtonProps) {
  const primary = variant === 'primary';
  const danger = variant === 'danger';
  const inactive = disabled === true;

  // A disabled pill draws the dim edge and a dim label; a primary one has no disabled state at all,
  // by type. The two branches are separate so the primary path cannot pick up the grey by accident.
  //
  // `selected` shares the primary *edge* and not the primary *fill*: a chosen answer should read as
  // lit at a glance in a row of five, without claiming to be the screen's one action — and a row of
  // five filled plates would be five primaries.
  const lit = primary || selected;
  const edge = danger ? neon.danger : lit ? neon.edge : neon.edgeDim;
  const labelColor = inactive ? colors.textSecondary : danger ? neon.danger : lit ? neon.edge : colors.textPrimary;
  const radius = pillRadius(rect);

  /*
   * Two shared values, both written only from a press handler: `depth` is 0 at rest and 1 at the
   * bottom of a press, and `sweep` runs 0 → 1 across the plate. `withTiming` rather than a spring
   * because this is a *tap* response: a spring's overshoot on a 2 dp sink reads as a wobble, and
   * `motion.pressMs` is short enough that the eye reads weight rather than delay.
   */
  const depth = useSharedValue(0);
  const sweep = useSharedValue(1);

  /*
   * The sweep's own width is the plate's width, so the band crosses the entire pill once per
   * press; the travel is `−sweepWidth → rect.width`, which parks it entirely outside the clipped
   * plate at both ends. `opacity` is constant: the clip is what makes it appear and disappear, so
   * there is no fade that could finish early and leave a visible band parked on the pill.
   */
  const sweepWidth = rect.width;
  const plateStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: depth.value * motion.pressSink },
      { scale: 1 - depth.value * (1 - motion.pressScale) },
    ],
  }));
  const sweepStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -sweepWidth + sweep.value * (rect.width + sweepWidth) }],
  }));

  function handlePressIn() {
    depth.value = withTiming(1, { duration: motion.pressMs });
    // Land on the leading edge, then cross. Assigning 0 directly (not a zero-duration animation)
    // is what makes a re-press restart at the edge rather than stack a second timing on the first.
    sweep.value = 0;
    sweep.value = withTiming(1, { duration: motion.sweepMs });
  }

  function handlePressOut() {
    depth.value = withTiming(0, { duration: motion.pressMs });
  }

  /*
   * The press, with the recorder's one call in front of it.
   *
   * `noteControl` returns `undefined` and cannot throw (`store.ts`'s header), so the caller's
   * `onPress` is what drives the screen and the log is a side effect of it. The handler is
   * attached only when the pill is live, so "a disabled pill emits nothing" is visible here
   * rather than merely true at runtime.
   */
  function handlePress() {
    noteControl(TAP_CONTROLS.pill, label);
    onPress();
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      /*
       * `selected` is reported always rather than only when true — `SectionTab`'s
       * `accessibilityState={{ selected: active }}` is the precedent, and a VoiceOver user hearing
       * "not selected" on the other four points of a row is the information the state exists for.
       * For the pills that never pass it, `false` is the truth rather than a fabricated claim.
       */
      accessibilityState={{ disabled: inactive, selected }}
      disabled={inactive}
      onPress={inactive ? undefined : handlePress}
      onPressIn={inactive ? undefined : handlePressIn}
      onPressOut={inactive ? undefined : handlePressOut}
      testID={testID}
      hitSlop={
        hitSlopVertical > 0 ? { top: hitSlopVertical, bottom: hitSlopVertical } : undefined
      }
      style={[
        styles.pill,
        {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          borderRadius: radius,
        },
      ]}>
      {/*
       * The raised base: static, shadow-only, exactly the plate's box and radius. At rest it is
       * hidden behind the plate and only its drop shadow shows; a press sinks the plate onto it.
       * `pointerEvents="none"` so it can never intercept the press the outer element owns.
       */}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: radius,
            backgroundColor: primary && !inactive ? neon.glow : neon.card,
            opacity: inactive ? 0.55 : 1,
            shadowColor: '#000000',
            shadowOpacity: 0.35,
            shadowRadius: 4,
            shadowOffset: { width: 0, height: motion.pressSink },
            elevation: 3,
          },
        ]}
      />

      {/* The plate: border, fill, the sweep's clip, and the press transform. */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.plate,
          {
            borderRadius: radius,
            borderColor: edge,
            backgroundColor: primary && !inactive ? neon.glow : neon.card,
            paddingHorizontal: rect.height * 0.4,
            opacity: inactive ? 0.55 : 1,
          },
          plateStyle,
        ]}>
        {/*
         * `TEXTURES.streak`, one band, clipped by the plate's own `overflow: 'hidden'`. It sits at
         * `left: 0` and is moved entirely by the animated transform, so the frozen position is the
         * same on every pill and there is no second layout to keep in sync with the box. It is
         * untinted on purpose: `neon.sweep` names the hue the committed asset is generated in, and
         * a `tintColor` would flatten the streak's own gradient to one colour.
         */}
        <Animated.Image
          source={TEXTURES.streak}
          pointerEvents="none"
          accessible={false}
          resizeMode="stretch"
          style={[
            styles.sweep,
            { width: sweepWidth, opacity: inactive ? 0 : SWEEP_OPACITY },
            sweepStyle,
          ]}
        />

        {/*
         * The leading glyph, wrapped in a `View` of its own size.
         *
         * `GlyphMark`'s canvas is `position: 'absolute'`, and the plate is a flex row — so an
         * unwrapped mark positions itself against the **plate**, not against the row, and the icon
         * lands in the plate's top-left corner instead of beside the label. A sized wrapper is the
         * flex item the row lays out, and it is what `app/select.tsx` and `app/rewards.tsx` both do
         * at their own call sites. The gap is the plate's `gap: 6`.
         */}
        {glyph === undefined ? null : (
          <View style={{ width: rect.height * 0.62, height: rect.height * 0.62 }}>
            <GlyphMark
              glyph={glyph}
              box={{ width: rect.height * 0.62, height: rect.height * 0.62 }}
              color={labelColor}
            />
          </View>
        )}
        <Text
          numberOfLines={1}
          style={[
            styles.label,
            // The label tracks the pill's height, which is the only dimension a wireframe gives:
            // a fixed font size would overflow a 5 %-tall pill on a small stage.
            { fontSize: Math.max(8, rect.height * 0.44), color: labelColor },
          ]}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  /**
   * The pressable's box only. Deliberately no border, fill or radius here: the hit target is the
   * wireframe's rect and nothing painted on this element may move it — see the header.
   */
  pill: {
    position: 'absolute',
  },
  plate: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
    // Clips the sweep to the pill. This is why the shadow lives on the sibling above rather than
    // on this view: a clipping layer draws no shadow on iOS.
    overflow: 'hidden',
  },
  sweep: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  label: {
    textAlign: 'center',
    letterSpacing: 0.4,
    includeFontPadding: false,
  },
});
