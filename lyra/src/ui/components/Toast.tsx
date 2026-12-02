import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, neon } from '@/ui/theme';

/**
 * The transient error/confirmation strip — phase 6, milestone 1.
 *
 * §3.5 requires the Shop to "raise a real toast" on insufficient funds, and the phase-6 plan makes
 * the toast the single place a purchase outcome is announced. It is a **queue of one**: a second
 * message replaces the first rather than stacking, because two toasts on a phone cover the thing the
 * player was looking at.
 *
 * # It holds no state and it imports no store, deliberately
 *
 * The props are `{ message, onDismiss }` and a timer. That is the whole component. The plan says the
 * toast's words "come from one map in `state/economy.ts`", and that is **milestone 2's** obligation:
 * `lyra/src/state/` does not exist yet, and a component that imported it this milestone would land
 * half of milestone 2 in a menus commit — the one place milestone 1 could reach into milestone 2.
 * So the component receives a string, and the map that produces the string is milestone 2's.
 *
 * # `message === null` renders nothing, which is how it is dismissed
 *
 * There is no `visible` prop: a hidden toast and an absent toast are the same thing, and two props
 * that must agree are two props that can disagree. The caller clears the message and the timer calls
 * `onDismiss`; either path unmounts it.
 *
 * # Accessibility, honestly
 *
 * `accessibilityRole="alert"` plus `accessibilityLiveRegion="polite"`. The live region is
 * **Android-only** in React Native — on iOS it is a no-op — so this component does *not* claim an
 * iOS announcement. Making one audible there needs an explicit
 * `AccessibilityInfo.announceForAccessibility` call, which would be a second announcement on
 * Android; that is a decision for the milestone that can hear it, and the plan records it as such
 * rather than adding a call nobody can hear this milestone.
 *
 * # `polite`, not `assertive` — settled by phase 9, milestone 8
 *
 * This shipped as `assertive` with the argument that an error strip's whole job is to interrupt.
 * The phase-9 plan asks for `polite`, and this milestone takes the plan's value, for a reason worth
 * writing down rather than just recording the change: `assertive` on Android **interrupts the
 * announcement in progress**, and the toast fires at the end of a purchase, which is exactly when
 * the player is reading the price or the owned-stamp that VoiceOver is already saying. Cutting a
 * reader off mid-sentence to say "Not enough coins." leaves them with neither sentence. `polite`
 * queues behind what is being read; the message still arrives inside this toast's 2600 ms life,
 * and the player loses nothing but the interruption.
 *
 * The two are behaviourally identical on iOS, which is the only platform this phase's device pass
 * covers — so the phone cannot adjudicate this, and `src/ui/accessibilityAudit.test.ts` pins the
 * value instead. A later build that wants `assertive` back has to change the decision here and
 * that test, which is the point of pinning it.
 */

export type ToastProps = {
  /**
   * The line to show, or `null` for nothing.
   *
   * A plain string by design: `economy.ts` (milestone 2) owns the mapping from a purchase outcome to
   * words, so the toast cannot drift from the outcome it describes.
   */
  message: string | null;
  /** Called when the timer expires or the player taps the toast away. */
  onDismiss: () => void;
  /** How long to show a message. 2600 ms: long enough to read `Not enough coins.`, short enough not to nag. */
  durationMs?: number;
  /** Design-px → screen-px, so the strip's type scales with the stage like everything else. */
  scale?: number;
  testID?: string;
};

/** The toast's own drawn height in dp, before scaling. A strip, not a card. */
const TOAST_BASE_HEIGHT_DP = 44;

export function Toast({
  message,
  onDismiss,
  durationMs = 2600,
  scale = 1,
  testID,
}: ToastProps) {
  /*
   * The timer is keyed on the message *and* the callback: a replacement message restarts the clock
   * (the old timer would otherwise dismiss the new message early), and a new `onDismiss` identity
   * must not leave a stale closure running. The cleanup is the load-bearing half — a toast that
   * unmounts with a timer live would call `onDismiss` on a screen that has gone.
   */
  useEffect(() => {
    if (message === null) return undefined;
    const handle = setTimeout(onDismiss, durationMs);
    return () => clearTimeout(handle);
  }, [message, onDismiss, durationMs]);

  if (message === null) return null;

  const height = TOAST_BASE_HEIGHT_DP * Math.min(1, Math.max(0.7, scale * 2.2));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable
        accessibilityRole="alert"
        // Android-only, and harmless where it is: see the header on why iOS gets no claim.
        accessibilityLiveRegion="polite"
        accessibilityLabel={message}
        onPress={onDismiss}
        testID={testID}
        style={({ pressed }) => [
          styles.toast,
          {
            height,
            borderRadius: height / 2,
            paddingHorizontal: height * 0.5,
          },
          pressed ? styles.pressed : null,
        ]}>
        <Text numberOfLines={2} style={[styles.message, { fontSize: Math.max(10, height * 0.31) }]}>
          {message}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    /**
     * Bottom-centre, above the letterbox margin. Deliberately centred rather than at a
     * `bounds_pct`: no wireframe draws a toast, so its position is phase 6's own choice and by the
     * plan's rule it lives with the component rather than in `menuLayout.ts` (which holds
     * wireframe-derived rects only) and is recorded in `wireframe-mapping.md` as a deviation.
     */
    left: '12%',
    right: '12%',
    bottom: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: neon.edge,
    backgroundColor: 'rgba(11, 11, 18, 0.94)',
  },
  message: {
    color: colors.textPrimary,
    textAlign: 'center',
    includeFontPadding: false,
  },
  pressed: {
    opacity: 0.8,
  },
});
