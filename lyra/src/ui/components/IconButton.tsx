import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Canvas, Group, Path } from '@shopify/react-native-skia';

import { TAP_CONTROLS, noteControl } from '@/telemetry/store';
import { colors, neon } from '@/ui/theme';
import type { StageBox } from '@/ui/menuLayout';

/**
 * The circular glyph buttons — phase 6, milestone 1.
 *
 * `settings_menu_button`, `home_button`, `return_to_start`, `game_settings_close`,
 * `app_settings_close`, `close_button`, `preview_button` and `scroll_icon` are all the same thing
 * in the wireframes: a small circle (or square-ish circle) with one glyph inside. The app ships no
 * icon font and §3.6 asks for vector glyphs, so the glyphs are **Skia paths** drawn on the
 * committed backend (`config/renderBackend.ts` is `'skia'`, with no SVG fallback to maintain).
 *
 * # Why `GLYPH_NAMES` is a tuple and the path table is a `Record<GlyphName, string>`
 *
 * So a glyph with no path cannot compile. The alternative — a `Record<string, string>` and a
 * runtime fallback — would draw nothing, silently, the first time a screen asked for a glyph
 * somebody forgot to draw. `registry.ts` uses the same device for its asset tables: totality by
 * type, because a missing icon is a blank space rather than a crash.
 *
 * `chevron-left` is here for Song Select's `<` at `difficulty_selector`'s left edge
 * (`{81, 47, 15, 6}`, described in the spec as "a left-pointing chevron sits just outside the
 * strip's left edge"), which is the one place the icon is drawn and nowhere else.
 *
 * # Coordinates
 *
 * Every path is authored in a **24 × 24** box with a 2-unit stroke, which is the vocabulary an
 * icon set is usually drawn in; `GlyphMark` scales that box onto whatever stage box the caller
 * gives it. That is one number to reason about instead of one per glyph, and it means a glyph
 * drawn later is drawn to the same grid as the six here.
 */

/** Every glyph this kit draws. `Record<GlyphName, …>` makes a missing path a compile error. */
export const GLYPH_NAMES = [
  'hamburger',
  'house',
  'x',
  'eye',
  'updown',
  'chevron-left',
  'coin',
] as const;

export type GlyphName = (typeof GLYPH_NAMES)[number];

/**
 * The path data, in a 24 × 24 box.
 *
 * Stroked, never filled: each is a line drawing, which is what the wireframes' pencil glyphs are.
 * `hamburger`'s three rules, `house`'s roof-and-body, `x`'s two strokes, `eye`'s lid-and-pupil,
 * `updown`'s two arrowheads on a shared pair of shafts, `chevron-left`'s single elbow, and `coin`'s
 * marked disc.
 */

/**
 * `coin` was added by milestone 9, and it is the second additive change this file has taken.
 *
 * `08_skin_detail_popup.json#price_button` is a "rounded rectangular price/purchase button with a
 * small coin icon to its left", and `PillButton` draws its leading glyph from this table — so the
 * pop-up's price button cannot have the icon the spec draws without an entry here. The alternative
 * was a second, local glyph table in the pop-up, which is the duplication this kit exists to
 * prevent. `hitSlop` on `IconButtonProps` is the other addition, for this spec's ~13 dp
 * `close_button`; both are optional and neither changes an existing caller.
 */
const GLYPH_PATHS: Record<GlyphName, string> = {
  hamburger: 'M4 7h16M4 12h16M4 17h16',
  house: 'M3.5 11.5L12 4.5l8.5 7M5.5 10.5V19a1 1 0 0 0 1 1H10v-5.5h4V20h3.5a1 1 0 0 0 1-1v-8.5',
  x: 'M6 6l12 12M18 6L6 18',
  eye: 'M2.5 12S6.5 5.5 12 5.5 21.5 12 21.5 12 17.5 18.5 12 18.5 2.5 12 2.5 12zM12 9.25a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 0 0 0-5.5z',
  updown: 'M8 5.5L4.5 9.5M8 5.5l3.5 4M8 5.5V18.5M16 18.5l-3.5-4M16 18.5l3.5-4M16 18.5V5.5',
  'chevron-left': 'M15.5 4.5L7.5 12l8 7.5',
  // `08_skin_detail_popup.json#price_button`: "rounded rectangular price/purchase button with a
  // small coin icon to its left" — a circle with a mark in it, which is what this is.
  coin: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 8.25v7.5',
};

/** The icon box's padding as a fraction of the button's shorter side. */
const GLYPH_INSET_FRACTION = 0.22;

/**
 * The glyph on its own, with no touch chrome — Skia only, so it can be dropped inside any canvas.
 *
 * `box` is the whole area the glyph is drawn into (the caller's button or a pill's leading slot);
 * the mark is inset from it so a circle's stroke and a glyph cannot collide. Exported because
 * `PillButton` puts a glyph inside itself and two copies of this arithmetic would be two chances to
 * disagree about how big a glyph is.
 */
export function GlyphMark({
  glyph,
  box,
  color = neon.edge,
}: {
  glyph: GlyphName;
  box: { width: number; height: number };
  color?: string;
}) {
  const side = Math.min(box.width, box.height);
  const inset = side * GLYPH_INSET_FRACTION;
  const scale = Math.max(0, side - inset * 2) / 24;

  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Group transform={[{ translateX: inset }, { translateY: inset }, { scale }]}>
        <Path
          path={GLYPH_PATHS[glyph]}
          color={color}
          style="stroke"
          strokeWidth={2}
          strokeCap="round"
          strokeJoin="round"
        />
      </Group>
    </Canvas>
  );
}

export type IconButtonProps = {
  /** The glyph to draw. One of `GLYPH_NAMES`, so a missing path is a compile error. */
  glyph: GlyphName;
  /**
   * The button's stage box, already converted through `menuRect`. Every wireframe icon button has a
   * rect, and a circle drawn from a non-square box would be an ellipse — so the *circle* uses the
   * shorter side, centred, and the box stays the spec's.
   */
  rect: StageBox;
  onPress: () => void;
  /** Spoken label. Required: a glyph is not a label. */
  accessibilityLabel: string;
  /** A lit (`true`) or dim (`false`) edge — the active/hover state a screen may want. */
  highlighted?: boolean;
  /**
   * Extra touch area around the drawn rect, in dp on every side.
   *
   * Default 0, and the default is the honest one for most callers: the wireframes' icon buttons are
   * 2–4 % of a 1000-px canvas (≈12–24 dp on a phone), which is already a usable target for the
   * corner glyphs on Home, Song Select and the Shop. It exists because
   * `08_skin_detail_popup.json#close_button` is `{48, 18, 2, 3}` — ~13 × 12 dp at a phone's
   * `scale ≈ 0.39`, well under the 44 dp guideline — and the modal's only drawn way out is that X.
   * The circle keeps the wireframe's rect; only the pressable grows, which is
   * `PillButton#hitSlopVertical`'s trade in the same shape.
   */
  hitSlop?: number;
  disabled?: boolean;
  testID?: string;
};

export function IconButton({
  glyph,
  rect,
  onPress,
  accessibilityLabel,
  highlighted = false,
  hitSlop = 0,
  disabled = false,
  testID,
}: IconButtonProps) {
  const side = Math.min(rect.width, rect.height);
  /*
   * The circle is centred **inside** the pressable, so its offsets are relative to the pressable's
   * own box rather than to the stage. Adding `rect.left` here as well would shift it a second time —
   * a child's `left` is already measured from its positioned parent.
   */
  const circle = {
    left: (rect.width - side) / 2,
    top: (rect.height - side) / 2,
    width: side,
    height: side,
    borderRadius: side / 2,
  };

  /*
   * The press, with the recorder's one call in front of it. `noteControl` is fire-and-forget
   * (`store.ts`'s header), so the handler is attached only when the button is live — a disabled
   * icon emits nothing, visibly.
   */
  function handlePress() {
    noteControl(TAP_CONTROLS.icon, accessibilityLabel);
    onPress();
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={disabled ? undefined : handlePress}
      testID={testID}
      hitSlop={hitSlop > 0 ? { top: hitSlop, bottom: hitSlop, left: hitSlop, right: hitSlop } : undefined}
      style={({ pressed }) => [
        styles.target,
        { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        pressed ? styles.pressed : null,
      ]}>
      <View
        style={[
          styles.circle,
          circle,
          {
            borderColor: highlighted ? neon.edge : neon.edgeDim,
            backgroundColor: highlighted ? neon.glow : 'transparent',
          },
        ]}>
        <GlyphMark glyph={glyph} box={{ width: side, height: side }} color={highlighted ? neon.edge : colors.textPrimary} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  pressed: {
    opacity: 0.7,
  },
});
