import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Canvas, Group, Path } from '@shopify/react-native-skia';

import { playUiSfx } from '@/audio/SfxHost';
import { TAP_CONTROLS, noteControl } from '@/telemetry/store';
import { colors, neon, radii } from '@/ui/theme';
import type { StageBox } from '@/ui/menuLayout';

/**
 * The notched flag/banner tab — phase 6, milestone 1.
 *
 * Four specs draw one: `07_shop.json#skins_tab` / `#partner_tab` ("flag/banner with notched end"),
 * `09_settings.json#settings_tab` and `10_customization_menu.json#skins_tab` / `#partner_tab`. The
 * notch is what makes it a tab rather than a label, and the wireframes draw it as a banner whose
 * trailing edge folds back — so drawing it with a `borderRightWidth: 0` / rotated-square trick (the
 * usual CSS shortcut) would produce a triangle, not a fold.
 *
 * # Skia, because the notch is a path
 *
 * A folded end is two segments meeting at an angle with a notch cut between them, which is a path,
 * not a border. Skia is the committed backend (`config/renderBackend.ts` is `'skia'`, and §3.6 asks
 * for vector), so the tab is a Skia `Path` inside its own `<Canvas>` sized from the tab's own rect —
 * which is also why this component takes a converted `StageBox` rather than a `Pct`: the canvas needs
 * real pixel dimensions, and a component that measured its own box would have to lay out before it
 * could draw, one frame late.
 *
 * # The notch's geometry
 *
 * The banner's trailing edge is cut as a notch: the top edge runs to `width`, then the outline steps
 * *in* by the notch depth at mid-height and back out at the bottom. That is the "flag with a notched
 * end" the specs describe. `notchDepth` defaults to 22 % of the tab's height, which is the proportion
 * the sketches draw at a tab aspect of roughly 2:1.
 */

export type SectionTabProps = {
  /** The tab's stage box, from `menuRect`. */
  rect: StageBox;
  label: string;
  /**
   * Whether this tab is the active section. The wireframes draw only the active tab (`"Active
   * section tab"` / `"Active tab"`), so an inactive one is a dimmer edge and a dimmer label rather
   * than a different shape.
   */
  active?: boolean;
  onPress?: () => void;
  /** Accessible label. Falls back to `label`, which is right for every tab in the wireframes. */
  accessibilityLabel?: string;
  testID?: string;
};

/** The notch's depth, as a fraction of the tab's height. */
const NOTCH_DEPTH_FRACTION = 0.22;
/** The notch's vertical extent, as a fraction of the tab's height, centred on its mid-line. */
const NOTCH_HEIGHT_FRACTION = 0.44;

/**
 * The tab's outline, in the tab's own pixel box.
 *
 * Drawn as a closed path starting at the leading top corner, across the top edge, down the trailing
 * edge to the notch, in and out of the notch, and back along the bottom. The **leading** corners are
 * rounded to match the card the tab sits on; the trailing corner is not, because that edge is where
 * the fold is.
 */
function tabPath(width: number, height: number, corner: number): string {
  const depth = height * NOTCH_DEPTH_FRACTION;
  const notchTop = height * (0.5 - NOTCH_HEIGHT_FRACTION / 2);
  const notchBottom = height * (0.5 + NOTCH_HEIGHT_FRACTION / 2);
  const right = width;
  const notchX = width - depth;
  const r = Math.min(corner, width / 2, height / 2);

  return [
    `M0 ${height}`,
    `L0 ${r}`,
    `Q0 0 ${r} 0`,
    `L${right} 0`,
    `L${notchX} ${notchTop}`,
    `L${right} ${notchTop + (notchBottom - notchTop) / 2}`,
    `L${notchX} ${notchBottom}`,
    `L${right} ${height}`,
    'Z',
  ].join(' ');
}

export function SectionTab({
  rect,
  label,
  active = true,
  onPress,
  accessibilityLabel,
  testID,
}: SectionTabProps) {
  const corner = radii.tab;
  const edge = active ? neon.edge : neon.edgeDim;

  const body = (
    <View style={[styles.tab, { width: rect.width, height: rect.height }]}>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Group>
          <Path
            path={tabPath(rect.width, rect.height, corner)}
            color={active ? neon.glow : neon.card}
            style="fill"
          />
          <Path
            path={tabPath(rect.width, rect.height, corner)}
            color={edge}
            style="stroke"
            strokeWidth={1.5}
            strokeJoin="round"
          />
        </Group>
      </Canvas>
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          // The label tracks the tab's height rather than a fixed size: the four wireframe tabs are
          // 6-7 % of the canvas tall and that is the only dimension the spec states.
          { fontSize: Math.max(8, rect.height * 0.42), color: active ? neon.edge : colors.textSecondary },
        ]}>
        {label}
      </Text>
    </View>
  );

  // Without an `onPress` this is a label, not a control — some tabs in the wireframes are purely
  // which section you are looking at ("Active tab"), and claiming `accessibilityRole="button"` for
  // one would be a lie to a screen reader.
  if (onPress === undefined) {
    return (
      <View
        accessibilityRole="header"
        accessibilityLabel={accessibilityLabel ?? label}
        testID={testID}
        style={[styles.placement, { left: rect.left, top: rect.top, width: rect.width, height: rect.height }]}>
        {body}
      </View>
    );
  }

  /*
   * The press, with the recorder's one call in front of it. A tab with no `onPress` is a header and
   * returns above, so this function is only ever reached by a control.
   */
  function handlePress() {
    noteControl(TAP_CONTROLS.tab, label);
    onPress?.();
    // Never in the header branch above: that returns before this function exists, so a label tab
    // cannot tick. `tapInstrumentation.test.ts` pins the early return.
    playUiSfx('ui-tick');
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: active }}
      onPress={handlePress}
      testID={testID}
      style={({ pressed }) => [
        styles.placement,
        { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        pressed ? styles.pressed : null,
      ]}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  placement: {
    position: 'absolute',
  },
  tab: {
    alignItems: 'center',
    justifyContent: 'center',
    // The notch is drawn inside the box, so the label is centred with a little right padding to sit
    // in the banner's body rather than over the fold.
    paddingRight: '12%',
    paddingLeft: 6,
  },
  label: {
    letterSpacing: 0.5,
    includeFontPadding: false,
  },
  pressed: {
    opacity: 0.72,
  },
});
