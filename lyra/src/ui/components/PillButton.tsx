import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, neon, radii } from '@/ui/theme';
import { GlyphMark, type GlyphName } from './IconButton';
import type { StageBox } from '@/ui/menuLayout';

/**
 * The neon pill — phase 6, milestone 1.
 *
 * The Home menu's `rhythm_game_button` and `customization_button` are "rounded pill" buttons, Song
 * Select's `begin_button` is an "oval / pill", the Shop pop-up's `price_button` is a "rounded
 * rectangle", and Settings' `delete_account_button` is a "rounded rectangular destructive action".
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
 * # No animation, deliberately
 *
 * Press depth and the light sweep are milestone 12's. This is a plain `Pressable` with a `pressed`
 * style — a shallow dim, so a tap has *some* feedback — and nothing here owns a shared value. The
 * one thing it does own is the hit slop, which is bounded rather than generous: see `hitSlop`.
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

export function PillButton({
  label,
  onPress,
  rect,
  scale,
  variant = 'ghost',
  glyph,
  hitSlopVertical = 0,
  disabled = false,
  testID,
}: PillButtonProps) {
  const primary = variant === 'primary';
  const danger = variant === 'danger';
  const inactive = disabled === true;

  // A disabled pill draws the dim edge and a dim label; a primary one has no disabled state at all,
  // by type. The two branches are separate so the primary path cannot pick up the grey by accident.
  const edge = danger ? neon.danger : primary ? neon.edge : neon.edgeDim;
  const labelColor = inactive ? colors.textSecondary : danger ? neon.danger : primary ? neon.edge : colors.textPrimary;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive }}
      disabled={inactive}
      onPress={onPress}
      testID={testID}
      hitSlop={
        hitSlopVertical > 0 ? { top: hitSlopVertical, bottom: hitSlopVertical } : undefined
      }
      style={({ pressed }) => [
        styles.pill,
        {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          borderRadius: pillRadius(rect),
          borderColor: edge,
          backgroundColor: primary && !inactive ? neon.glow : neon.card,
          paddingHorizontal: rect.height * 0.4,
          opacity: inactive ? 0.55 : 1,
        },
        pressed && !inactive ? styles.pressed : null,
      ]}>
      {glyph === undefined ? null : (
        <GlyphMark
          glyph={glyph}
          box={{ width: rect.height * 0.62, height: rect.height * 0.62 }}
          color={labelColor}
        />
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
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
  },
  label: {
    textAlign: 'center',
    letterSpacing: 0.4,
    includeFontPadding: false,
  },
  pressed: {
    opacity: 0.72,
  },
});
