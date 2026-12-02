import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { playUiSfx } from '@/audio/SfxHost';
import { TAP_CONTROLS, noteControl } from '@/telemetry/store';
import { colors, neon } from '@/ui/theme';
import type { StageBox } from '@/ui/menuLayout';

/**
 * A setting row whose value is `On` / `Off` — phase 6, milestone 1.
 *
 * Three rows in `09_settings.json` are booleans: `tap_sounds_row` (`value: "On"`), `mascot_row`
 * (`"On"`) and §3.6's haptics toggle, which the wireframe does not draw. Each is a **label rect, a
 * value box and nothing else** — the value box is the control, which is what the sketch draws and
 * what "Toggle" in this component's name means.
 *
 * # The whole row is the target, the box is the visual
 *
 * The value box is 10 % × 4.5 % of the canvas (`mascot_row`: 8 % × 4.5 %), which is ≈28–39 dp tall on
 * a phone — usable, but a bare minimum. The row's own rect is much wider, so the `Pressable` covers
 * *the row* while the drawn box stays where the spec puts it. That is the honest reading of the
 * sketch: a `Tap Sounds:` row is the thing a thumb aims at, and the box is how the value is drawn.
 * `accessibilityState.checked` reports the state rather than the word doing it alone.
 *
 * # It does not own a value
 *
 * `value` in, `onToggle` out. The setting's truth is milestone 2's `state/settings.ts`, and this
 * component importing it would land half of milestone 2 in a menus commit — the trap the plan names
 * for `Toast` and which applies here for the same reason.
 */

export type ToggleRowProps = {
  /** The row's stage box, from `menuRect` — the whole row, so the whole row is pressable. */
  rowRect: StageBox;
  /** The value box's own stage box. The spec states it separately from the row. */
  valueRect: StageBox;
  /** The row's label, e.g. `'Tap Sounds'`. The wireframe's colon is added here. */
  label: string;
  value: boolean;
  onToggle: () => void;
  /** Whether the row is inert. Defaults to false; no wireframe row is disabled today. */
  disabled?: boolean;
  testID?: string;
};

export function ToggleRow({
  rowRect,
  valueRect,
  label,
  value,
  onToggle,
  disabled = false,
  testID,
}: ToggleRowProps) {
  const text = value ? 'On' : 'Off';

  /*
   * The press, with the recorder's one call in front of it. Attached only when the row is live, so
   * a disabled row emits nothing — the same absent-not-greyed rule the kit applies everywhere.
   */
  function handlePress() {
    noteControl(TAP_CONTROLS.toggle, label);
    onToggle();
    // After the toggle, so a SFX-Volume-adjacent row is heard at the state it just entered, and
    // inside the handler so a disabled row stays silent — `tapInstrumentation.test.ts` pins the
    // `onPress={disabled ? undefined : handlePress}` seam above.
    playUiSfx('ui-tick');
  }

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={disabled ? undefined : handlePress}
      testID={testID}
      style={({ pressed }) => [
        styles.row,
        {
          left: rowRect.left,
          top: rowRect.top,
          width: rowRect.width,
          height: rowRect.height,
        },
        pressed && !disabled ? styles.pressed : null,
      ]}>
      <View
        style={[
          styles.valueBox,
          {
            left: valueRect.left - rowRect.left,
            top: valueRect.top - rowRect.top,
            width: valueRect.width,
            height: valueRect.height,
            borderRadius: valueRect.height * 0.32,
            borderColor: value ? neon.edge : neon.edgeDim,
            backgroundColor: value ? neon.glow : neon.card,
          },
        ]}>
        <Text
          numberOfLines={1}
          style={[
            styles.value,
            {
              fontSize: Math.max(8, valueRect.height * 0.48),
              color: value ? neon.edge : colors.textSecondary,
            },
          ]}>
          {text}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
  },
  valueBox: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  value: {
    includeFontPadding: false,
    letterSpacing: 0.3,
  },
  pressed: {
    opacity: 0.7,
  },
});
