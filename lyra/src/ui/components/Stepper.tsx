import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { playUiSfx } from '@/audio/SfxHost';
import { TAP_CONTROLS, noteControl } from '@/telemetry/store';
import { colors, neon } from '@/ui/theme';
import type { StageBox } from '@/ui/menuLayout';

/**
 * The `+ / −` pair above and below a value box — phase 6, milestone 1.
 *
 * `09_settings.json` draws four setting rows, each as a *group of boxes*: a row rect, a value box,
 * and two stepper buttons. The note-speed row is `{28, 22, 43, 5}` with its value box at
 * `{48, 22, 10, 5}` and its two buttons at `{59, 21.5, 6, 2.3}` and `{59, 24.3, 6, 2.3}` — boxes that
 * overlap each other and overhang the row. So this component takes **three separate rects** and
 * positions them absolutely; it never lays out a row of its own.
 *
 * # Two pressables, never one
 *
 * The plan is explicit: "Two separate pressables at the spec's own rects, not one combined one". A
 * single target split by where the touch landed would give the *drawn* buttons a hit area the
 * wireframe does not describe, and the `+` and `−` are 2.8 % of the canvas apart at their tops.
 *
 * # The touch-target problem, exposed rather than hidden
 *
 * These are the smallest controls in the game. At the reference stage the buttons are 2.3 % of a
 * 1000 px canvas tall — **23 design px** — and on a landscape phone (a 628.8 × 393 pt stage, so
 * `scale ≈ 0.393`) that is **≈9 dp**. React Native's guidance is 44 dp, and Apple's is 44 pt; 9 dp is
 * a fifth of it.
 *
 * `hitSlop` cannot close that gap on its own: the increment sits at `y: 21.5` and the decrement at
 * `y: 24.3` with `h: 2.3`, so the drawn pair is separated by `24.3 − (21.5 + 2.3) = 0.5 %` = 5 design
 * px ≈ **2 dp**. Enlarging both vertically makes them *overlap*, and the overlapping band would then
 * resolve to whichever view is on top — the wrong button wins, which is worse than a small one.
 *
 * This milestone therefore **exposes the choice as a prop** rather than leaving milestone 11 to
 * discover it: `hitSlop` is per-button and defaults to 0, so a screen can buy at most ±1 dp before
 * the buttons touch. If milestone 11 decides 9 dp is unusable — it probably will — the fix is a
 * *drawn* change (a taller pair, recorded in `wireframe-mapping.md` as a deviation) rather than a
 * touch-area fiction, and this component already accepts whatever rect the caller passes.
 */

export type StepperProps = {
  /** The value box's stage box, from `menuRect`. Renders `value` and nothing else. */
  valueRect: StageBox;
  /** The `+` button's stage box. The spec's own rect, not derived from the value box. */
  incrementRect: StageBox;
  /** The `−` button's stage box. Deliberately **not** mirrored from the increment — see the header. */
  decrementRect: StageBox;
  /** The drawn value, already formatted by the caller (`'11.0'`, `'−12.4'`, `'50'`). */
  value: string;
  onIncrement: () => void;
  onDecrement: () => void;
  /**
   * Whether the increment is unavailable, because the value is at the top of its range.
   *
   * Per-end rather than one flag: at `noteSpeed`'s minimum the `−` must dim while `+` stays live, and
   * a single `disabled` would grey both.
   */
  incrementDisabled?: boolean;
  decrementDisabled?: boolean;
  /** Extra vertical touch area per button, in dp. Default 0; bounded by the pair's own separation. */
  hitSlop?: number;
  /** Progressively disclosed for a screen reader; the visible value is the number. */
  accessibilityLabel?: string;
  testID?: string;
};

export function Stepper({
  valueRect,
  incrementRect,
  decrementRect,
  value,
  onIncrement,
  onDecrement,
  incrementDisabled = false,
  decrementDisabled = false,
  hitSlop = 0,
  accessibilityLabel,
  testID,
}: StepperProps) {
  const slop = hitSlop > 0 ? { top: hitSlop, bottom: hitSlop, left: hitSlop, right: hitSlop } : undefined;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View
        accessibilityRole="text"
        accessibilityLabel={
          accessibilityLabel === undefined ? value : `${accessibilityLabel}: ${value}`
        }
        testID={testID}
        style={[
          styles.valueBox,
          {
            left: valueRect.left,
            top: valueRect.top,
            width: valueRect.width,
            height: valueRect.height,
            borderRadius: valueRect.height * 0.32,
          },
        ]}>
        <Text
          numberOfLines={1}
          style={[styles.value, { fontSize: Math.max(8, valueRect.height * 0.5) }]}>
          {value}
        </Text>
      </View>

      <StepButton
        rect={incrementRect}
        label="+"
        accessibilityLabel={`${accessibilityLabel ?? 'value'} increase`}
        onPress={() => {
          noteControl(TAP_CONTROLS.stepper, `${accessibilityLabel ?? 'value'} increase`);
          onIncrement();
          // After the change, so the tick a SFX-Volume step makes is heard at the level it just set
          // (`playUiSfx` reads the gain at each play). Inside the handler and not at the seam:
          // `tapInstrumentation.test.ts` pins `onPress={disabled ? undefined : onPress}`, and a
          // disabled button must not tick.
          playUiSfx('ui-tick');
        }}
        disabled={incrementDisabled}
        hitSlop={slop}
        testID={testID === undefined ? undefined : `${testID}-increment`}
      />
      <StepButton
        rect={decrementRect}
        label="−"
        accessibilityLabel={`${accessibilityLabel ?? 'value'} decrease`}
        onPress={() => {
          noteControl(TAP_CONTROLS.stepper, `${accessibilityLabel ?? 'value'} decrease`);
          onDecrement();
          // See the increment's note: after the change, inside the handler.
          playUiSfx('ui-tick');
        }}
        disabled={decrementDisabled}
        hitSlop={slop}
        testID={testID === undefined ? undefined : `${testID}-decrement`}
      />
    </View>
  );
}

/**
 * One of the pair.
 *
 * The label is the glyph `+` or `−` (U+2212 MINUS SIGN, not a hyphen — a hyphen is visibly narrower
 * and sits high, which at 9 dp reads as a smudge).
 */
function StepButton({
  rect,
  label,
  accessibilityLabel,
  onPress,
  disabled,
  hitSlop,
  testID,
}: {
  rect: StageBox;
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  disabled: boolean;
  hitSlop: { top: number; bottom: number; left: number; right: number } | undefined;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
      hitSlop={hitSlop}
      testID={testID}
      style={({ pressed }) => [
        styles.step,
        {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          borderRadius: rect.height * 0.32,
          borderColor: disabled ? neon.edgeDim : neon.edge,
          opacity: disabled ? 0.4 : 1,
        },
        pressed && !disabled ? styles.pressed : null,
      ]}>
      <Text
        numberOfLines={1}
        style={[
          styles.stepLabel,
          // A stepper button is 2.3 % of the canvas tall, so its glyph is small by construction; the
          // floor keeps a sub-pixel font from collapsing to nothing on an unusually short stage.
          { fontSize: Math.max(7, rect.height * 0.62), color: disabled ? colors.textSecondary : neon.edge },
        ]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  valueBox: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: neon.edgeDim,
    backgroundColor: neon.card,
  },
  value: {
    color: colors.textPrimary,
    includeFontPadding: false,
  },
  step: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    backgroundColor: neon.card,
  },
  stepLabel: {
    includeFontPadding: false,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.65,
  },
});
