import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { ICONS } from '@/assets/registry';
import { formatScore } from '@/game/handoff';
import { colors, fonts, neon } from '@/ui/theme';
import type { StageBox } from '@/ui/menuLayout';

/**
 * The coin-and-balance pill — phase 6, milestone 1.
 *
 * `07_shop.json` draws `currency_skins` and `currency_partner` as "rounded rectangle in the
 * top-right of the card with a small coin icon and the balance", both reading `10,123`. The Shop is
 * a scrolling screen with two cards, so the balance is drawn twice; that is why the layout table
 * keeps two rects rather than one.
 *
 * # One formatter, the app's own
 *
 * `formatScore` from `@/game/handoff` is the thousands-separator the HUD and Results already use
 * ("One exported formatter is cheaper than three that agree by luck"), so `10,123` prints
 * identically on Shop, Home, Results and the HUD. This component does not format anything itself —
 * it takes the number and hands it over.
 *
 * # `ICONS.coin`, not a drawn circle
 *
 * The coin is committed art (`tools/artgen/icons.mjs`), so it is an `Image` over the asset handle
 * rather than a Skia circle. That keeps the app's one coin looking the same here as on Rewards
 * (phase 7) and means the icon's colour is the pipeline's rather than this file's.
 */

export type CurrencyPillProps = {
  /** The balance. Formatted here through `formatScore`; a caller passes the raw number. */
  amount: number;
  /** The pill's stage box, from `menuRect`. */
  rect: StageBox;
  /** Design-px → screen-px, from `StageMetrics.scale`, so the coin and text scale with the stage. */
  scale: number;
  testID?: string;
};

export function CurrencyPill({ amount, rect, scale, testID }: CurrencyPillProps) {
  // The coin is sized against the pill's own height, with the glyph inset the way the wireframes
  // draw it ("circle with mark" inside the rounded rectangle). Ten percent is small enough that the
  // number keeps the pill's width and large enough that the coin is legible at phone scale.
  const coinSide = Math.min(rect.height * 0.7, rect.width * 0.35);

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={`${formatScore(amount)} coins`}
      testID={testID}
      style={[
        styles.pill,
        {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          borderRadius: rect.height / 2,
          paddingHorizontal: rect.height * 0.22,
          gap: rect.height * 0.16,
        },
      ]}>
      <Image source={ICONS.coin} style={{ width: coinSide, height: coinSide }} resizeMode="contain" />
      <Text
        numberOfLines={1}
        style={[
          styles.amount,
          // The number scales with the pill: a fixed font size would be unreadable on a small
          // stage and would overflow on a large one.
          { fontSize: Math.max(8, rect.height * 0.52) * Math.min(1, scale * 2.2) },
        ]}>
        {formatScore(amount)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: neon.edgeDim,
    backgroundColor: neon.card,
  },
  amount: {
    color: colors.textPrimary,
    fontFamily: fonts.mono,
    includeFontPadding: false,
  },
});
