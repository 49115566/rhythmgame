import React, { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';

import { TAP_CONTROLS, noteControl } from '@/telemetry/store';
import { colors, neon } from '@/ui/theme';
import type { StageBox } from '@/ui/menuLayout';

/**
 * The 0–100 drag track with a knob and three scale labels — phase 6, milestone 1.
 *
 * Two rows in `09_settings.json` draw one (`bgm_volume_row`, `sfx_volume_row`): a label, a value
 * box, an outlined track with a hatched filled portion, a knob at the current value, and three
 * scale labels above the track. The screen shows `75` (BGM's default) and `73` (SFX's).
 *
 * # Raw responder props, not `PanResponder`
 *
 * The phase-6 plan calls `PanResponder` "the app's responder idiom". It is not: the app has no
 * `PanResponder` anywhere, and `src/input/GameSurface.tsx` drives the playfield's touch layer with
 * `onStartShouldSetResponder` / `onResponderGrant` / `onResponderMove` / `onResponderRelease` on a
 * plain `View`. This follows `GameSurface` — one mechanism in the app rather than two, and the
 * cheaper one to reason about, because the `View` is the target and the events carry locations.
 *
 * # No new dependency
 *
 * `@react-native-community/slider` is not in `package.json` and would have to clear `deps:check`
 * against Expo Go's pin. A track, a knob and one subtraction is not worth that.
 *
 * # Integer values, and the value box is the truth
 *
 * `onChange` reports a **rounded, clamped integer** (`0…100`) and never fires for a value it already
 * reported — a 60 Hz drag would otherwise re-render the whole Settings card with the same number
 * dozens of times per second. The label shows what `value` says; the component holds no state of its
 * own beyond the width it was drawn at.
 *
 * # The scale labels are the spec's rects, not arithmetic
 *
 * The obvious way to place `0`, `75` and `100` is at 0 %, 75 % and 100 % of the track. The wireframe
 * does not: it puts the middle label at `x: 57` while the track runs `48…68`, so the geometric
 * midpoint is `58` and the label is a full percent **left** of it. It is the label for the row's own
 * value (`75`), not for the midpoint, and it moves with the default. So the three labels are drawn
 * from their transcribed rects (`…ScaleLabel0/1/2` in `SETTINGS_LAYOUT`), passed in by the screen,
 * and this component never computes a label position.
 */

export type VolumeSliderProps = {
  /** The row's stage box — the region a drag can begin in. */
  rowRect: StageBox;
  /** The track's stage box, from `menuRect`. The drag maps onto this, not onto the row. */
  trackRect: StageBox;
  /**
   * The three scale-label boxes, in order (`0`, the row's value, `100`), from `SETTINGS_LAYOUT`'s
   * `…ScaleLabel0/1/2` rects. Their texts are not passed: the first is always `0` and the last
   * always `100`, and the middle is the row's own value.
   */
  scaleLabelRects: readonly [StageBox, StageBox, StageBox];
  /** 0–100. `onChange` reports integers in that range. */
  value: number;
  onChange: (value: number) => void;
  /** Spoken name, e.g. `'BGM Volume'`. */
  accessibilityLabel: string;
  disabled?: boolean;
  testID?: string;
};

/** The slider's range. Named constants because the clamp is load-bearing, not incidental. */
export const VOLUME_MIN = 0;
export const VOLUME_MAX = 100;

/** Clamp and round into the reported range — the one place a touched value becomes a value. */
function quantise(raw: number): number {
  if (!Number.isFinite(raw)) return VOLUME_MIN;
  return Math.max(VOLUME_MIN, Math.min(VOLUME_MAX, Math.round(raw)));
}

export function VolumeSlider({
  rowRect,
  trackRect,
  scaleLabelRects,
  value,
  onChange,
  accessibilityLabel,
  disabled = false,
  testID,
}: VolumeSliderProps) {
  /*
   * The last value reported, so a move that rounds to the current one is a no-op.
   *
   * A ref rather than state: this exists to suppress renders, and holding it in state would be the
   * thing causing them. Reset on release so a later drag from a stale reading cannot be swallowed.
   */
  const lastReported = useRef<number | null>(null);

  const report = useCallback(
    (raw: number) => {
      const next = quantise(raw);
      if (lastReported.current === next) return;
      lastReported.current = next;
      onChange(next);
    },
    [onChange],
  );

  /*
   * A touch's x, converted to a 0–100 value.
   *
   * `locationX` is measured **from this row's own left edge**, so the track's left must be brought
   * into the row's coordinate space before subtracting. Using the stage-space `trackRect.left`
   * directly would subtract twice the row's offset — a slider that reports 0 for its own right end
   * on any row that is not at `x: 0`. `trackLeftInRow` is that conversion, computed once.
   */
  const trackLeftInRow = trackRect.left - rowRect.left;

  const valueAt = useCallback(
    (event: GestureResponderEvent) => {
      const x = event.nativeEvent.locationX;
      if (trackRect.width <= 0) return VOLUME_MIN;
      return ((x - trackLeftInRow) / trackRect.width) * (VOLUME_MAX - VOLUME_MIN) + VOLUME_MIN;
    },
    [trackLeftInRow, trackRect.width],
  );

  const clamped = quantise(value);

  /*
   * The knob sits at the value's fraction of the track — this *is* arithmetic, because the knob marks
   * a position on the track rather than naming a number, and the track's own rect is the domain.
   */
  const knobX = trackRect.left + (trackRect.width * clamped) / (VOLUME_MAX - VOLUME_MIN);
  const filledWidth = (trackRect.width * clamped) / (VOLUME_MAX - VOLUME_MIN);
  const knobWidth = Math.max(2, trackRect.height * 0.8);

  const labelTexts = useMemo(
    () => ['0', String(clamped), '100'] as const,
    [clamped],
  );

  return (
    <>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ min: VOLUME_MIN, max: VOLUME_MAX, now: clamped }}
        accessibilityState={{ disabled }}
        testID={testID}
        style={[
          styles.row,
          {
            left: rowRect.left,
            top: rowRect.top,
            width: rowRect.width,
            height: rowRect.height,
          },
        ]}
        onStartShouldSetResponder={() => !disabled}
        onMoveShouldSetResponder={() => !disabled}
        onResponderGrant={event => {
          /*
           * One tap per drag, on **grant only** — never on `onResponderMove`.
           *
           * A move fires at 60 Hz, so instrumenting it would put sixty `tap` events in the log for
           * one gesture and fill `EVENT_CAPACITY` in a dozen drags. The grant is the moment the
           * player touched the track, which is the fact a tap records; the values it drags to are
           * `settingChange` events, appended by the screen from the store.
           *
           * The `disabled` guard is belt-and-braces beside `onStartShouldSetResponder` above: a
           * disabled track never becomes the responder, so this cannot run — but the guard makes
           * "a disabled control emits nothing" visible at the seam, which is the rule the other
           * five components state by attaching their handler conditionally.
           */
          if (disabled) return;
          noteControl(TAP_CONTROLS.slider, accessibilityLabel);
          lastReported.current = clamped;
          report(valueAt(event));
        }}
        onResponderMove={event => report(valueAt(event))}
        onResponderRelease={() => {
          lastReported.current = null;
        }}
        onResponderTerminate={() => {
          lastReported.current = null;
        }}>
        {/* The track, its outline and the filled portion. Each is a `View`, because a track is a bar. */}
        <View
          pointerEvents="none"
          style={[
            styles.track,
            {
              left: trackRect.left - rowRect.left,
              top: trackRect.top - rowRect.top,
              width: trackRect.width,
              height: trackRect.height,
              borderRadius: trackRect.height / 2,
            },
          ]}
        />
        <View
          pointerEvents="none"
          style={[
            styles.fill,
            {
              left: trackRect.left - rowRect.left,
              top: trackRect.top - rowRect.top,
              width: Math.max(0, filledWidth),
              height: trackRect.height,
              borderRadius: trackRect.height / 2,
            },
          ]}
        />
        <View
          pointerEvents="none"
          style={[
            styles.knob,
            {
              left: knobX - rowRect.left - knobWidth / 2,
              top: trackRect.top - rowRect.top + trackRect.height / 2 - knobWidth / 2,
              width: knobWidth,
              height: knobWidth,
              borderRadius: knobWidth / 2,
            },
          ]}
        />
      </View>

      {/* The three labels, each drawn where its own wireframe rect puts it. */}
      {labelTexts.map((text, index) => {
        const rect = scaleLabelRects[index];
        return (
          <View
            key={`scale-${index}`}
            pointerEvents="none"
            style={[
              styles.scaleLabelBox,
              { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
            ]}>
            <Text
              numberOfLines={1}
              style={[styles.scaleLabel, { fontSize: Math.max(6, rect.height * 0.8) }]}>
              {text}
            </Text>
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
  },
  track: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: neon.edgeDim,
    backgroundColor: neon.track,
  },
  fill: {
    position: 'absolute',
    backgroundColor: neon.edge,
  },
  knob: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: neon.edge,
    backgroundColor: colors.textPrimary,
  },
  scaleLabelBox: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scaleLabel: {
    color: colors.textSecondary,
    includeFontPadding: false,
  },
});
