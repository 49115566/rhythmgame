import React from 'react';
import { Image, StyleSheet, View, type ViewStyle } from 'react-native';
import type { ReactNode } from 'react';

import { TEXTURES } from '@/assets/registry';
import type { TextureName } from '@/assets/types';
import { neon } from '@/ui/theme';
import type { StageBox } from '@/ui/menuLayout';

/**
 * The rounded, bordered, neon-lit panel — phase 6, milestone 1.
 *
 * Six screens draw one (`06_start_screen.json#screen_card`, `05_home_menu#screen_card`,
 * `04_song_select#screen_card`, both `07_shop.json` cards, `08_skin_detail_popup#modal_card`,
 * `09_settings.json`'s two cards and `10_customization_menu#screen_card`), and every one of them is
 * the same drawing: a rounded rect with a lit edge, an optional tab over its top-left corner and
 * content inside. This component is that drawing, once.
 *
 * # It takes a converted rect, not a `Pct`
 *
 * The phase-6 plan's prose said `MenuCard` "takes a `Pct` from `menuLayout`". It takes the
 * **converted** `StageBox` instead, for the reason `Hud.tsx#stageStyle` records: a component cannot
 * convert a percentage without being told the canvas *and* the scale, and passing two more props so
 * it can redo arithmetic every caller already has is how a kit grows a second, subtly different
 * notion of where things are. The screen owns the conversion (`menuRect`), the card owns the
 * drawing.
 *
 * # `texture`, not `wash` — a correction to the plan's prose
 *
 * The plan said a card takes "a `wash` from `WASHES`". `registry.ts` calls `WASHES` "the menu
 * backdrops, one per menu family" and `TEXTURES.grain` "the card grain", so a card that took the
 * *wash* would paint the screen's backdrop a second time inside its own rounded rect — invisible at
 * best, muddy at worst. So the prop is an optional **texture** (`grain` is the meaningful one) and
 * the screen keeps ownership of its wash. Default `null`, because a card with no grain is a
 * perfectly good card and the screens are what decide.
 *
 * # Corner radius is the screen's, because the wireframes disagree
 *
 * The four `corner_radius_px` values (26 Start, 24 Home/Select/Shop/Customization, 22 Settings, 16
 * the pop-up) are all in `theme.ts#radii`, with their sources named. A component that hard-coded 24
 * would flatten the Start card's 26 and square off the modal's 16 on the two screens where the
 * difference is most visible, so the caller passes `radii.start` — already multiplied by `scale` —
 * and this file does not guess.
 */

export type MenuCardProps = {
  /** The card's stage box, from `menuRect`. */
  rect: StageBox;
  /**
   * Drawn corner radius in **stage px** — a `theme.ts#radii` value times `StageMetrics.scale`. Not a
   * default: the wireframes give four different ones.
   */
  cornerRadius: number;
  /** Optional procedural surface. `TEXTURES.grain` is what the registry calls the card grain. */
  texture?: TextureName | null;
  /** The card's fill. Defaults to `neon.card`, which is a lifted `colors.surface` at 82 % alpha. */
  background?: string;
  /** The edge colour. Defaults to the dim neon edge, so a card reads as lit without shouting. */
  borderColor?: string;
  /** Edge width in stage px. The wireframes' `stroke_width_px: 3` at design scale, scaled here. */
  borderWidth?: number;
  children?: ReactNode;
  /** Absolutely-positioned children escape the clipped content box — a tab over the top edge needs this. */
  overflow?: 'hidden' | 'visible';
  testID?: string;
};

export function MenuCard({
  rect,
  cornerRadius,
  texture = null,
  background = neon.card,
  borderColor = neon.edgeDim,
  borderWidth = 2,
  children,
  overflow = 'hidden',
  testID,
}: MenuCardProps) {
  // The card's wash-like surface: the grain tile, repeated if the card is larger than the tile.
  // `resizeMode="repeat"` rather than `cover` because grain is a texture, and stretching a tiling
  // grain would make its own noise pattern large — a different picture at every card size.
  const grain = texture === null ? null : TEXTURES[texture];

  return (
    <View
      testID={testID}
      style={[
        styles.card,
        {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          borderRadius: cornerRadius,
          borderColor,
          borderWidth,
          backgroundColor: background,
          overflow,
        },
      ]}>
      {grain === null ? null : (
        <Image
          source={grain}
          style={[StyleSheet.absoluteFill, { opacity: 0.16 }]}
          resizeMode="repeat"
          pointerEvents="none"
        />
      )}
      {children}
    </View>
  );
}

/**
 * A card's content area, in stage px, with the card's edge already subtracted.
 *
 * Exported because a screen that places its children from `bounds_pct` needs the same inset the card
 * drew — and two copies of "subtract the border, then the padding" is how a card's content ends up
 * one pixel off its own outline. `padding` is in stage px, so `space.md * scale` is the usual call.
 */
export function cardContentStyle(cornerRadius: number, padding: number): ViewStyle {
  return {
    flex: 1,
    padding,
    borderRadius: cornerRadius,
  };
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
  },
});
