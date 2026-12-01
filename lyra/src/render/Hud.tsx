/**
 * The gameplay HUD — phase 3, milestone 5.
 *
 * React Native `Text`/`View` over the Skia canvas, at the wireframe's own `bounds_pct`
 * values, converted through `geometry.ts`'s `pctRectToCanvas` and `canvasRectToStage`. No
 * position below is hand-picked: each is a `bounds_pct` copied from
 * `wireframes/01_gameplay_screen.json`, so a wireframe change is the only reason to move
 * one.
 *
 * # Why RN views rather than Skia text
 *
 * Two reasons, and the second is the one that matters. The HUD has to be readable — real
 * font metrics and real text layout, not a glyph path a wireframe sketch approximates — and
 * it must be tappable: the pause button is a `Pressable`, and milestone 7's pause menu will
 * open from it. Skia text would need `useFont` and a shipped font file, which
 * `project-description.md` §3.6 does not ask this phase for (the app ships no custom fonts);
 * and a tap target inside the canvas would need hit-testing in design coordinates, which is
 * exactly what the *next* milestone's responder surface has to do anyway. Keeping the HUD in
 * RN means the two concerns stay apart.
 *
 * So this is the one place the render path leaves Skia, and it does so in a way that is
 * airtight: the HUD is *entirely* outside the canvas, positioned in stage px over it.
 *
 * # Stage px, not design px
 *
 * `bounds_pct` → design px (`pctRectToCanvas`) → stage px (`canvasRectToStage(rect, scale)`),
 * with `scale` from `StageMetrics`. Two conversions rather than one because the first is the
 * wireframe's own arithmetic and the second is the device's; folding them together would make
 * a wireframe change and a device change look the same.
 *
 * # What this milestone shows, and what it does not
 *
 * Plain values with constants: score 0, combo 0, a static health fill at full, and no
 * judgement text until something has been judged. The judgement pop, the combo punch and the
 * score's count-up are phase 8's, and this milestone's job is that the state is *legible* —
 * a label, a value, and a bar whose fill is proportional to a number.
 *
 * The pause button renders and opens `/pause` (milestone 7). Before that it was a plain
 * `View`: a button that opened a route that was not there would have been worse than one
 * that was plainly inert, and `accessibilityState.disabled` said so to a screen reader.
 *
 * # The long press, and why the diagnostics toggle lives here — milestone 8
 *
 * The diagnostics overlay is toggled by a **long press** on this button, and that is a safety
 * property rather than a shortcut: the overlay covers the playfield, so a single tap that
 * opened it mid-song would be a way to lose a run to a stray thumb. A press held for
 * `DIAGNOSTICS_LONG_PRESS_MS` cannot happen by accident, which is exactly what the milestone
 * asks for. The short press is milestone 7's pause menu and is unaffected.
 *
 * The button at `{60,11,4,6}` sits between the top two corner hit targets and clear of both
 * `HIT_RADIUS_DESIGN_PX = 80` radii, so a press starting here cannot be read as a lane gesture:
 * `GameSurface` answers `onResponderTerminationRequest: false` for touches that begin on *it*,
 * and a press that begins on this `Pressable` never reaches it in the first place.
 *
 * The two gestures share one target, so they must not both fire for one long press: some
 * platforms deliver a press *after* a long press, and `longPressFiredRef` suppresses that
 * following `onPress` rather than letting the overlay's opening gesture also open the menu.
 * `diagnosticsEnabled` stays independent of `pauseEnabled` so a caller can wire either alone —
 * the HUD is drawn by screens with no run to pause.
 */

import { useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { canvasRectToStage, pctRectToCanvas, type Pct, type Rect, type Size } from '@/game/geometry';
import { formatScore } from '@/game/handoff';
import { colors, fonts } from '@/ui/theme';

/**
 * The HUD boxes, copied from `wireframes/01_gameplay_screen.json` rather than parsed at
 * runtime — the same convention `geometry.ts` uses for `layout.playfield`: a change to the
 * wireframe should be a visible change here.
 *
 * `pause_button` at `{60,11,4,6}` is deliberately inside the playfield's right edge
 * (`x: 27 + w: 46` → 73 %): `A_PAUSE` says "make sure it's far enough away so that people
 * don't press it on accident", and the corner hit targets are at the playfield's corners
 * (`x: 73 %`, `y: 14 %` / `82 %`), so the button sits between them on the top edge, clear of
 * both.
 */
export const HUD_PCT = {
  scoreLabel: { x: 31, y: 10, w: 10, h: 5 },
  scoreValue: { x: 30, y: 14, w: 14, h: 6 },
  comboLabel: { x: 49, y: 13, w: 9, h: 5 },
  comboValue: { x: 50, y: 17, w: 7, h: 5 },
  judgementText: { x: 48, y: 21, w: 12, h: 5 },
  pauseButton: { x: 60, y: 11, w: 4, h: 6 },
  healthBar: { x: 38, y: 83, w: 24, h: 4 },
} as const satisfies Record<string, Pct>;

/**
 * The health bar's drawn inset and radius.
 *
 * `Tuning choice:` the bar is `{38,83,24,4}` = 384×40 design px, and a 40 px-tall bar with a
 * 3 px stroke — the wireframe's `stroke_width_px` — reads as a filled track. The fill is inset
 * by the stroke so it sits *inside* the outline rather than over it, which is what makes an
 * empty bar still look like a bar.
 */
const HEALTH_BAR_STROKE_PX = 3;
const HEALTH_BAR_RADIUS = 20;

/** The wireframe's HUD label text, verbatim from `01_gameplay_screen.json`. */
const HUD_LABELS = {
  score: 'Score',
  combo: 'Combo',
} as const;

/**
 * A `bounds_pct` box, as a React Native absolute-position style.
 *
 * The two names differ and that is the whole reason this helper exists: `geometry.ts` deals in
 * `Rect`s (`x`, `y`, `width`, `height`) because that is Skia's and the wireframe's vocabulary,
 * while React Native positions an absolute child with `left`/`top`. Passing the `Rect` straight
 * into a style array typechecks — `x` and `y` are not style properties, so they are ignored —
 * and drops *every* HUD element at the stage's top-left corner. The mapping is explicit here so
 * that failure cannot happen silently.
 */
function stageStyle(
  pct: Pct,
  canvas: Size,
  scale: number,
): { left: number; top: number; width: number; height: number } {
  const rect: Rect = canvasRectToStage(pctRectToCanvas(pct, canvas), scale);
  return { left: rect.x, top: rect.y, width: rect.width, height: rect.height };
}

export type HudState = {
  score: number;
  combo: number;
  /** 0–100, as `health.ts` reports it. */
  health: number;
  /** The most recent judgement's text, or `null` before anything has been judged. */
  judgement: string | null;
};

/** What the HUD shows before anything has been judged — the milestone's constants. */
export const INITIAL_HUD_STATE: HudState = { score: 0, combo: 0, health: 100, judgement: null };

export type HudProps = HudState & {
  /**
   * The design canvas the `bounds_pct` values are a percentage **of** — `StageMetrics.canvas`.
   *
   * Gameplay's canvas is as wide as the device (phase 4, decision 1), so this is not
   * `DESIGN_CANVAS` on a non-16:10 stage. The percentages are unchanged — a percentage is a
   * percentage — but converting them through the fixed 1600-wide canvas while the playfield
   * spans 2027 would place every HUD box ~27 % too far left, which is the "does the background
   * actually span the phone" bug in its least obvious form.
   */
  canvas: Size;
  /** Design px → stage px, from `StageMetrics.scale`. */
  scale: number;
  /**
   * Whether a short press on the pause button does anything. `false` this phase — see the
   * header — and milestone 7 flips it when `/pause` exists.
   */
  pauseEnabled?: boolean;
  onPause?: () => void;
  /**
   * Whether the diagnostics overlay is currently open. Only changes the button's own
   * accessibility state and its drawn tint — the toggle itself is the long press.
   */
  diagnosticsOpen?: boolean;
  /**
   * Long press on the pause button: open or close the diagnostics overlay.
   *
   * Absent means the long press is inert, and `accessibilityState` says so rather than
   * advertising a gesture that does nothing.
   */
  onToggleDiagnostics?: () => void;
};

/**
 * `Tuning choice:` how long the pause button must be held to open the diagnostics overlay.
 *
 * 600 ms against React Native's 500 ms default. The gesture's whole job is to be impossible
 * to trigger while playing, and half a second is within range of a heavy tap on a moving
 * screen; 600 ms is long enough that no one does it by accident and short enough that a
 * deliberate press does not feel broken.
 */
export const DIAGNOSTICS_LONG_PRESS_MS = 600;

export function Hud({
  score,
  combo,
  health,
  judgement,
  canvas,
  scale,
  pauseEnabled = false,
  onPause,
  diagnosticsOpen = false,
  onToggleDiagnostics,
}: HudProps) {
  const scoreLabel = stageStyle(HUD_PCT.scoreLabel, canvas, scale);
  const scoreValue = stageStyle(HUD_PCT.scoreValue, canvas, scale);
  const comboLabel = stageStyle(HUD_PCT.comboLabel, canvas, scale);
  const comboValue = stageStyle(HUD_PCT.comboValue, canvas, scale);
  const judgementText = stageStyle(HUD_PCT.judgementText, canvas, scale);
  const pauseButton = stageStyle(HUD_PCT.pauseButton, canvas, scale);
  const healthBar = stageStyle(HUD_PCT.healthBar, canvas, scale);

  /*
   * Set when a long press fired, so the press that some platforms emit *after* a long press
   * does not also run `onPause`. Milestone 7 adds that handler; the guard is here now so the
   * two cannot be wired up in the wrong order later. A ref, not state: it must not cause a
   * render, and it is cleared on the next press-in.
   */
  const longPressFiredRef = useRef(false);
  const diagnosticsEnabled = onToggleDiagnostics !== undefined;

  // Health is 0–100 and clamped here rather than trusted: a bar that drew past its own track
  // would be a visible bug at a failure, which is exactly when the screen must stay honest.
  const healthFraction = Math.max(0, Math.min(100, health)) / 100;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* Score label and value. */}
      <View style={[styles.box, scoreLabel]} pointerEvents="none">
        <Text style={[styles.label, { fontSize: scoreLabel.height * 0.55 }]} numberOfLines={1}>
          {HUD_LABELS.score}
        </Text>
      </View>
      <View style={[styles.box, scoreValue]} pointerEvents="none">
        <Text style={[styles.value, { fontSize: scoreValue.height * 0.62 }]} numberOfLines={1}>
          {formatScore(score)}
        </Text>
      </View>

      {/* Combo label and value. */}
      <View style={[styles.box, comboLabel]} pointerEvents="none">
        <Text style={[styles.label, { fontSize: comboLabel.height * 0.55 }]} numberOfLines={1}>
          {HUD_LABELS.combo}
        </Text>
      </View>
      <View style={[styles.box, comboValue]} pointerEvents="none">
        <Text style={[styles.value, { fontSize: comboValue.height * 0.72 }]} numberOfLines={1}>
          {combo > 0 ? String(combo) : '—'}
        </Text>
      </View>

      {/*
       * The judgement text. Empty rather than a placeholder before the first judgement: the
       * wireframe draws "Perfect!!" because the sketch shows a moment mid-song, and a HUD that
       * said "Perfect!!" at song start would be lying about a run that has not begun.
       */}
      <View style={[styles.box, judgementText]} pointerEvents="none">
        {judgement === null ? null : (
          <Text style={[styles.judgement, { fontSize: judgementText.height * 0.6 }]} numberOfLines={1}>
            {judgement}
          </Text>
        )}
      </View>

      {/*
       * The pause button: two short vertical bars, per the wireframe's description. A
       * `Pressable` as of milestone 7, because `/pause` exists now and the button opens it —
       * and the same target carries milestone 8's long press, because `pointerEvents="none"`
       * can deliver nothing and an overlay with no way to open it measures nothing.
       *
       * `onPause` and `onToggleDiagnostics` are both optional and each falls through to
       * nothing when absent, rather than being required: the HUD is also drawn by screens
       * that have no run to pause and no session to diagnose, and a required callback would
       * make every one of them invent a no-op. `pointerEvents` and `disabled` follow whether
       * *either* gesture is wired, so a caller that turns both off says so to a screen reader
       * instead of leaving a dead target.
       */}
      <Pressable
        style={({ pressed }) => [
          styles.pauseButton,
          pauseButton,
          diagnosticsOpen && styles.pauseButtonOpen,
          pressed && styles.pauseButtonPressed,
        ]}
        pointerEvents={pauseEnabled || diagnosticsEnabled ? 'auto' : 'none'}
        accessibilityRole="button"
        accessibilityLabel="Pause"
        accessibilityHint={
          diagnosticsEnabled
            ? `Tap to pause; hold for ${DIAGNOSTICS_LONG_PRESS_MS} ms for diagnostics`
            : 'Opens the pause menu'
        }
        accessibilityState={{ disabled: !pauseEnabled && !diagnosticsEnabled }}
        disabled={!pauseEnabled && !diagnosticsEnabled}
        onPressIn={() => {
          longPressFiredRef.current = false;
        }}
        onLongPress={
          onToggleDiagnostics === undefined
            ? undefined
            : () => {
                longPressFiredRef.current = true;
                onToggleDiagnostics();
              }
        }
        onPress={
          onPause === undefined || !pauseEnabled
            ? undefined
            : () => {
                // A long press also delivers a press on some platforms; the overlay's opening
                // gesture must not also open the pause menu.
                if (longPressFiredRef.current) return;
                onPause();
              }
        }
        delayLongPress={DIAGNOSTICS_LONG_PRESS_MS}
        testID="hud-pause">
        <View style={styles.pauseBar} />
        <View style={styles.pauseBar} />
      </Pressable>

      {/* The health bar: an outlined track with a proportional fill. */}
      <View
        style={[styles.healthTrack, healthBar]}
        pointerEvents="none"
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(healthFraction * 100) }}>
        <View style={[styles.healthFill, { width: `${healthFraction * 100}%` }]} />
      </View>
    </View>
  );
}

/**
 * Score with thousands separators, as a HUD reads it.
 *
 * Moved to `@/game/handoff` in milestone 7 — `game.tsx` had an identical private copy and
 * `/results` would have made a third. One definition, three callers, and the only one of
 * the three that a Node test can reach.
 */

const styles = StyleSheet.create({
  /** A positioned, centred box: every HUD element is one of these at a `bounds_pct` rect. */
  box: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    color: colors.textSecondary,
    letterSpacing: 0.6,
  },
  value: {
    color: colors.textPrimary,
    fontFamily: fonts.mono,
    letterSpacing: 0.5,
  },
  judgement: {
    color: colors.accent,
    letterSpacing: 0.8,
  },
  pauseButton: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderWidth: 2,
    borderColor: 'rgba(242, 242, 247, 0.55)',
    borderRadius: 6,
  },
  pauseBar: {
    width: 3,
    height: '55%',
    backgroundColor: colors.textPrimary,
    borderRadius: 1,
  },
  /** The overlay is open: the border goes accent so the on-screen state is visible. */
  pauseButtonOpen: {
    borderColor: colors.accent,
  },
  pauseButtonPressed: {
    opacity: 0.6,
  },
  healthTrack: {
    position: 'absolute',
    borderWidth: HEALTH_BAR_STROKE_PX,
    borderColor: 'rgba(242, 242, 247, 0.5)',
    borderRadius: HEALTH_BAR_RADIUS,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  healthFill: {
    height: '100%',
    backgroundColor: colors.accent,
  },
});
