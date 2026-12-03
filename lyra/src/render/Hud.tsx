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
 * # The three motions — phase 9, milestone 4
 *
 * §3.6 asks the HUD for three motions, and this milestone gives it all three: the combo value
 * punches when the combo grows, the judgement word pops when a new judgement lands, and the health
 * track shakes when the bar falls. **The decisions are not here.** They are in
 * `@/render/hudMotion` — `punchCueFor`, `popCueFor`, `shakeCueFor`, plus the six amplitude and
 * duration constants — because this component cannot be loaded by a `tsx --test` and that module
 * can. What lives here is only the animation: three shared values, three effects that ask a decider
 * whether to move, and three animated styles.
 *
 * That split is forced rather than tidy. **A worklet may not call a plain function** (`bursts.ts`'s
 * `BURST_PEAK_RADIUS_PX` lesson), so the arithmetic cannot run on the UI runtime — the decider runs
 * on the JS thread in an effect, and the worklet reads nothing but its own shared value. The
 * consequence is that a cue fires **one frame after** the judgement, because effects run
 * post-commit: at 60 Hz that is ≤ 17 ms, under the shortest duration here and under the note spacing
 * of any shipped chart.
 *
 * Each shared value is an **amount**, 0 at rest, and its animated style is the only place that turns
 * an amount into a scale or a translate — so `COMBO_PUNCH_SCALE` and `HEALTH_SHAKE_PX` are each read
 * once, and an effect only ever says "the full amount, then settle".
 *
 * # What this milestone still does not do
 *
 * The **score's count-up**. §3.6 names it, no milestone in this phase plan claims it, and this one
 * would not be the right home for it in any case: it is a per-frame interpolation of a
 * continuously-changing value, not a cue on a change, so it has no decision to put in the pure
 * module. The previous version of this header promised it as "phase 8's" and phase 8 did not build
 * it. It is recorded here as still undone rather than deleted, so the next reader knows the gap is
 * real and unclaimed.
 *
 * The **score's count-up** aside, the HUD is what phase 3 made it: a label, a value, and a bar whose
 * fill is proportional to a number.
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

import { memo, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { canvasRectToStage, pctRectToCanvas, type Pct, type Rect, type Size } from '@/game/geometry';
import { formatScore } from '@/game/handoff';
import {
  COMBO_PUNCH_MS,
  COMBO_PUNCH_SCALE,
  HEALTH_SHAKE_MS,
  HEALTH_SHAKE_PX,
  JUDGEMENT_POP_MS,
  JUDGEMENT_POP_SCALE,
  popCueFor,
  punchCueFor,
  shakeCueFor,
} from '@/render/hudMotion';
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
  /**
   * The judged note's index for the most recent judgement — `state.lastJudgedIndex` in the route.
   *
   * A **key**, not the judgement text, because two consecutive `Perfect`s are one string: an effect
   * keyed on the word would pop once and then sit still for the rest of a perfect run. The index
   * changes exactly once per judgement, including an auto-miss. `undefined` means nothing has been
   * judged yet, which is the run's starting state, and `popCueFor` refuses it.
   *
   * Optional so that a screen drawing the HUD with no run (its phase-3 contract) need not invent
   * one; absent means no pop ever fires, which is correct for a HUD with nothing to react to.
   */
  judgementKey?: number;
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

/**
 * The HUD, memoised — phase 9's overload fix.
 *
 * The route re-renders about sixty times a second while a song plays, and this component builds
 * seven `stageStyle` results (each a `pctRectToCanvas` + `canvasRectToStage` round trip) plus its
 * whole RN view tree on every one of those renders. Only four numbers in it can actually change:
 * `score`, `combo`, `health` and `judgement`, plus `judgementKey` when a note is judged.
 *
 * **The memo only holds because every prop is stable or primitive**, and that is a property of
 * the call site rather than of this wrapper: `canvas` is `metrics.canvas`, `scale` is
 * `metrics.scale`, and both come from a `computeStageRect` call on the same window and insets for
 * the whole run. `onPause` and `onToggleDiagnostics` are `useCallback`s in the route for exactly
 * this reason — an inline arrow here would hand this component a fresh function on every frame
 * and the `memo` would never once bail out.
 *
 * A default shallow comparison, deliberately: the props are numbers, strings, booleans and two
 * small objects from one source, so a custom comparator would be a second definition of "the same
 * HUD" to keep in step with them.
 */
export const Hud = memo(function Hud({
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
  judgementKey,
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

  /*
   * The three motions, as amounts: 0 at rest, 1 at the peak of the cue. Each animated style below
   * is the only place that turns an amount into a distance, so a constant like `COMBO_PUNCH_SCALE`
   * is read once and an effect only ever says "the full amount, then settle".
   *
   * Three shared values rather than one is deliberate: the cues are independent (a note can judge
   * without the combo changing, and a miss can move health with no pop of its own) and a shared
   * value with two owners would let one motion cancel the other mid-flight.
   */
  const comboPunch = useSharedValue(0);
  const judgementPop = useSharedValue(0);
  const healthShake = useSharedValue(0);

  /*
   * The previous values, for the deciders. Initialised **from the live props**, not from `0` /
   * `undefined`: `Hud` unmounts and remounts while calibrating and on a restart's `generation`
   * change, and a ref seeded with a constant would fire a phantom cue on the first frame of a
   * resumed run — a shake for a health the player already had, or a punch for a combo already on
   * screen.
   *
   * Each effect is keyed on **one primitive**. `app/game.tsx` re-renders this component about
   * sixty times a second while a song plays, so a dependency on an object would run these far more
   * often than the underlying value changes; a primitive runs them exactly when it moves.
   *
   * The order inside each effect is the load-bearing part, and it is the same in all three: decide,
   * return without touching the shared value when the answer is false, and then **advance the ref
   * unconditionally**. Advancing only on `true` looks correct and breaks the combo punch for the
   * rest of the run — a `40 → 0` miss would leave the ref at 40, so the next `0 → 1` would compare
   * against 40 and never punch. Writing the shared value on a false decision is the mirror bug: it
   * would restart a motion that is already in flight.
   *
   * `withTiming` rather than `withSpring`, which is the one place this departs from the phase
   * plan's prose. The plan names durations; a spring takes no duration, so `COMBO_PUNCH_MS` and
   * `JUDGEMENT_POP_MS` would become tokens with no caller — the exact thing
   * `theme.ts#motion`'s header forbids. The overshoot the eye wants is the **direct assignment**
   * below: the jump *is* the punch, and the named duration is then the length of the settle, not a
   * leg of some longer motion.
   *
   * This mirrors `PillButton.tsx`'s "assign, then `withTiming`" restart, and React 19's
   * StrictMode double-invocation is survivable only because of it: a second run sees
   * `previous === next` and does nothing at all.
   */
  const previousComboRef = useRef(combo);
  const previousJudgementKeyRef = useRef(judgementKey);
  const previousHealthRef = useRef(health);

  useEffect(() => {
    const previous = previousComboRef.current;
    previousComboRef.current = combo;
    if (!punchCueFor(previous, combo)) return;
    comboPunch.value = COMBO_PUNCH_SCALE - 1;
    comboPunch.value = withTiming(0, { duration: COMBO_PUNCH_MS });
  }, [combo, comboPunch]);

  useEffect(() => {
    const previous = previousJudgementKeyRef.current;
    previousJudgementKeyRef.current = judgementKey;
    if (!popCueFor(previous, judgementKey)) return;
    judgementPop.value = JUDGEMENT_POP_SCALE - 1;
    judgementPop.value = withTiming(0, { duration: JUDGEMENT_POP_MS });
  }, [judgementKey, judgementPop]);

  useEffect(() => {
    const previous = previousHealthRef.current;
    previousHealthRef.current = health;
    if (!shakeCueFor(previous, health)) return;
    /*
     * Two legs, `−1` and back, each half of `HEALTH_SHAKE_MS` so the whole motion is exactly the
     * named duration. Out first and back second because the nudge is the reaction to a hit: the
     * bar recoils and then returns, where returning first would read as a twitch. Splitting the
     * duration in halves rather than adding a third constant keeps the module's six constants the
     * whole vocabulary of this milestone.
     *
     * **`withSequence` rather than two assignments**, unlike the two scales above. Two
     * `withTiming`s written back to back would have the second cancel the first before it starts —
     * the bar would animate from 0 to 0 and never move at all. The scales avoid that because their
     * first write is a *plain number*, which lands instantly; a sequence is the only way to chain
     * two animated legs on one value.
     */
    healthShake.value = withSequence(
      withTiming(-1, { duration: HEALTH_SHAKE_MS / 2 }),
      withTiming(0, { duration: HEALTH_SHAKE_MS / 2 }),
    );
  }, [health, healthShake]);

  /*
   * The three worklets. Each reads **only its own shared value** — never a prop, never state — so
   * the worklet bodies are created once and never re-created on a re-render. `PillButton.tsx` makes
   * the same trade for the same reason.
   */
  const comboPunchStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + comboPunch.value }],
  }));
  const judgementPopStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + judgementPop.value }],
  }));
  const healthShakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: healthShake.value * HEALTH_SHAKE_PX }],
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/*
       * The HUD's accessible names — phase 9, milestone 8.
       *
       * Each **value** carries the name and the number together, and the word beside it is hidden
       * from the reader. The reason is the alternative's cost: a label `Score` and a value `12,340`
       * as two elements is two cursor stops per figure, and the player has to hold two things at
       * once to learn one fact. One stop reading "Score 12,340" is the same information in the shape
       * a screen reader can use.
       *
       * # The live region is deliberately opted out of, and the decision is written down
       *
       * The phase plan asks for `accessibilityLiveRegion="polite"` on these three values **or** an
       * explicit opt-out with a comment. This is the opt-out, because a live region here is worse
       * than useless: `app/game.tsx` re-renders the HUD about sixty times a second, so a region on
       * the score changes on nearly every frame, and a polite region on the judgement word queues
       * one announcement per judged note — at Expert density a reader hears a stream that lags the
       * song and never catches up. A screen reader cannot play this game in real time and the HUD
       * announcing itself sixty times a second would be the reason. The run's judgements are read
       * at `/results`, which is a screen, not a stream.
       *
       * The audit in `src/ui/accessibilityAudit.test.ts` asserts this marker and the absence of a
       * live region in this file, so the decision cannot drift back without the argument above
       * being revisited.
       *
       * LIVE REGION: opted out — see the comment above and milestone 8's plan section.
       */}
      {/* Score label and value. */}
      <View style={[styles.box, scoreLabel]} pointerEvents="none" accessibilityElementsHidden>
        <Text style={[styles.label, { fontSize: scoreLabel.height * 0.55 }]} numberOfLines={1}>
          {HUD_LABELS.score}
        </Text>
      </View>
      <View style={[styles.box, scoreValue]} pointerEvents="none">
        <Text
          style={[styles.value, { fontSize: scoreValue.height * 0.62 }]}
          numberOfLines={1}
          accessibilityLabel={`${HUD_LABELS.score} ${formatScore(score)}`}>
          {formatScore(score)}
        </Text>
      </View>

      {/* Combo label and value. */}
      <View style={[styles.box, comboLabel]} pointerEvents="none" accessibilityElementsHidden>
        <Text style={[styles.label, { fontSize: comboLabel.height * 0.55 }]} numberOfLines={1}>
          {HUD_LABELS.combo}
        </Text>
      </View>
      <View style={[styles.box, comboValue]} pointerEvents="none">
        {/*
         * The punch wraps the **value**, not the box and not the label. The box is a `bounds_pct`
         * rect from the wireframe and must not move; the label (`Combo`) never changes, so it
         * cannot be the thing that reacts. The inner `Animated.View` scales with the digit inside
         * it, which is what makes the numeral the motion.
         */}
        <Animated.View style={[styles.motion, comboPunchStyle]}>
          <Text
            style={[styles.value, { fontSize: comboValue.height * 0.72 }]}
            numberOfLines={1}
            accessibilityLabel={`${HUD_LABELS.combo} ${combo > 0 ? String(combo) : 'none'}`}>
            {combo > 0 ? String(combo) : '—'}
          </Text>
        </Animated.View>
      </View>

      {/*
       * The judgement text. Empty rather than a placeholder before the first judgement: the
       * wireframe draws "Perfect!!" because the sketch shows a moment mid-song, and a HUD that
       * said "Perfect!!" at song start would be lying about a run that has not begun.
       *
       * Named but **not a live region**: see the block comment at the top of the render. The
       * judgement word changes once per note rather than once per frame, so the case against
       * announcing it is weaker than the case against announcing the score — but at Expert density
       * it is still several words a second, and a reader that hears "Perfect, Perfect, Great,
       * Perfect" trailing the song is not being told anything it can act on. The label is here so a
       * player who swipes to the HUD mid-run can read the last judgement.
       */}
      <View style={[styles.box, judgementText]} pointerEvents="none">
        {judgement === null ? null : (
          /*
           * The pop is keyed on `judgementKey`, not on the word, so it replays for a second
           * `Perfect` that renders character-identical text. The animation lives inside the
           * `null` branch because an empty box has nothing to pop.
           */
          <Animated.View style={[styles.motion, judgementPopStyle]}>
            <Text
              style={[styles.judgement, { fontSize: judgementText.height * 0.6 }]}
              numberOfLines={1}
              accessibilityLabel={`Judgement ${judgement}`}>
              {judgement}
            </Text>
          </Animated.View>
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

      {/*
       * The health bar: an outlined track with a proportional fill.
       *
       * `accessibilityLabel` is phase 9 milestone 8's addition — the role and the value were here,
       * and a `progressbar` with a value and no name announces a percentage of nothing. The label
       * is the one word the wireframe draws nowhere and the player needs: `Health`.
       */}
      <Animated.View
        style={[styles.healthTrack, healthBar, healthShakeStyle]}
        pointerEvents="none"
        accessibilityRole="progressbar"
        accessibilityLabel="Health"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(healthFraction * 100) }}>
        <View style={[styles.healthFill, { width: `${healthFraction * 100}%` }]} />
      </Animated.View>
    </View>
  );
});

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
  /**
   * The wrapper an animated HUD value lives in.
   *
   * It only centres its child: the box above it is the `bounds_pct` rect and the transform happens
   * here, so a scaled digit grows around its own middle and a shaken bar moves as one object. No
   * `overflow: 'hidden'` anywhere on this path — a scaled `Text` should spill visibly rather than
   * truncate, and React Native transforms do not relayout their parent.
   */
  motion: {
    alignItems: 'center',
    justifyContent: 'center',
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
