/**
 * `/seq` — the Single Ease Question — phase 8, milestone 5.
 *
 * One question, seven points, and no way out except answering it. §3.7's Test Kit asks for the SEQ
 * "auto-presented" when a task's target is reached; this is the screen that asks it, and
 * `TelemetryHost.tsx` is what raises it.
 *
 * # Why the root is not a `DesignStage`
 *
 * `DesignStage`'s root is an **opaque** `colors.letterbox`, so a stage-sized SEQ would hide the
 * screen it interrupts — the exact opposite of what a `transparentModal` is for, and the reason
 * `app/pause.tsx` and `app/shop-item.tsx` both say the same thing at their heads. This route is
 * registered in `app/_layout.tsx` as the app's third `transparentModal` (decision 7), the screen
 * underneath stays **mounted**, and the card floats on a full-window scrim.
 *
 * It still needs `canvas` and `scale`, so it computes its own metrics with
 * `computeStageRect(useWindowDimensions(), useSafeAreaInsets())` — the pure function `DesignStage`
 * itself calls — exactly as `shop-item.tsx` does.
 *
 * # It reads the record, not a route param
 *
 * The task awaiting a SEQ is the entry in `record.tasks` with `outcome: 'awaiting-seq'`. That choice
 * buys three things a param cannot:
 *
 * 1. **It survives a force-quit.** Decision 7 writes the timing when the target is reached and the
 *    answer when the SEQ lands, so a tester killed between the two relaunches into a record whose
 *    open task is findable — and the host's pending request replays.
 * 2. **A deep link is honest.** `/seq` opened with nothing pending renders the refusal card rather
 *    than a question about a task that does not exist.
 * 3. **It needs no kit state to render.** The modal is correct from the record alone, which is what
 *    keeps `store.ts#seqRequested` a *navigation* hint rather than this screen's data source.
 *
 * # There is no path out that skips the answer
 *
 * The scrim is a plain `View` with no press handler, there is no Cancel and no Close anywhere in the
 * question card, and `_layout.tsx` sets `gestureEnabled: false` — a swipe-dismissed SEQ would leave
 * a task `awaiting-seq` with no response, which is the one thing decision 7 says the modal must not
 * allow. "Skip" would be a response with no value.
 *
 * The **one** exception is the refusal branch, and it is drawn by a **separate component**
 * (`SeqRefusal`) so that "the question card has no dismiss" stays a fact about the question card
 * rather than a fact about the file: with no task awaiting a SEQ there is no question to answer, so
 * there is nothing a Close could skip. Its press is `canGoBack() ? back() : replace('/home')` — the
 * `shop-item.tsx` fallback, for a deep link that has no history to pop.
 *
 * Android's hardware back pops this route without an answer; `shop-item.tsx` records the same fact,
 * blocking it would need a `BackHandler` no test can reach, and the phone this phase targets is an
 * iPhone in Expo Go. Recorded rather than half-fixed, and visible afterwards in the panel as
 * `Awaiting SEQ · 12.3s`.
 *
 * # All seven pills are `PillButton`, so each answer is also a `tap`
 *
 * Harmless — no task predicate matches `control: 'pill'` — and the authoritative record of an answer
 * is the `survey` entry (with its `answer`), not the tap. The pill's *drawn* label is the point
 * alone (`1`…`7`) because `PillButton` sizes its text from its height and `.44 × 104 design px` of
 * type will not hold "1 — Very hard"; the readable scale is drawn **beneath each pill** from
 * `SEQ_ANCHORS`, so the phone shows the words and the export carries the number. That is a
 * deliberate departure from the plan's "the label must be `1 — Very hard`": the same information is
 * on the screen, in a type size that fits it.
 *
 * # Absolutely placed, because the kit's controls are
 *
 * Every control in `@/ui/components` positions itself from a stage rect, and `MenuCard` is absolute
 * too. So the card is one absolute box on the scrim and its children are placed from computed
 * offsets inside it — the arrangement `app/settings.tsx` and `src/ui/TestKitPanel.tsx` both use, and
 * for the same reason: a flex column would not size an absolute child at all.
 *
 * # Silent, on purpose
 *
 * No audio, no haptics, and no `menuBgm` registration (decision 11). `MENU_BGM_ROUTES` is unchanged
 * by this phase, so the loop that was playing underneath stops while the modal is up —
 * `usePathname()` reports `/seq`, which is not in the allowlist — and resumes at the paused position
 * when the question is answered. That dip is the allowlist working as designed, and it is the one
 * change in the test condition at exactly the moment the tester is answering. Recorded, not fixed.
 */

import { useCallback, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  SEQ_ANCHORS,
  SEQ_POINTS,
  SEQ_PROMPT,
  SEQ_SCALE_HINT,
  type SeqPoint,
} from '@/telemetry/seq';
import { answerSeq, snapshot, subscribe } from '@/telemetry/store';
import { KIT_TASKS } from '@/telemetry/testKit';
import { PillButton } from '@/ui/components';
import type { StageBox } from '@/ui/menuLayout';
import { computeStageRect } from '@/ui/stageMetrics';
import { colors, fonts, neon, radii } from '@/ui/theme';

/**
 * The modal card, in fractions of the **stage**.
 *
 * Wide rather than tall: seven pills sit on one row, so the card is a band across the middle of the
 * screen and the screen it interrupts stays visible above and below it — the honest shape for a
 * one-question instrument over a screen the tester just finished using.
 */
const CARD_WIDTH = 0.9;
const CARD_HEIGHT = 0.56;

/** One pill's box inside the card, as fractions of the card's own width and height. */
const PILL_TOP = 0.42;
const PILL_HEIGHT = 0.24;
const PILL_WIDTH = 0.11;

/** Where the seven pills begin, and the gap between two of them — fractions of the card's width. */
const PILL_LEFT = 0.055;
const PILL_PITCH = 0.127;

export default function SeqRoute() {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { scale, stageWidth, stageHeight } = computeStageRect(window, insets);

  /*
   * The record, read once. `useSyncExternalStore` is the shape `pause.tsx` documents for a module
   * store: it re-reads on every render, so no update can be missed between subscribing and the
   * first paint.
   */
  const record = useSyncExternalStore(subscribe, snapshot, snapshot);

  /*
   * The task the SEQ is owed for: the entry at `awaiting-seq`. The dispatch ends a run when it
   * completes and `withTask` upserts by `taskId`, so there is at most one such entry — but `find`
   * rather than an index, so a hand-edited payload with two still renders a question rather than
   * throwing.
   */
  const pending = record?.tasks.find(entry => entry.outcome === 'awaiting-seq');
  const task = pending === undefined ? undefined : KIT_TASKS.find(candidate => candidate.id === pending.taskId);

  /** Answer and leave: the one write this screen makes, and the one navigation. */
  const submit = useCallback((taskId: string, point: SeqPoint) => {
    answerSeq(taskId, point);
    // Pop **this** modal only, so the screen the question interrupted gets focus straight back. A
    // `replace` would act on the modal and leave the stack pointing at a route that no longer
    // exists — `pause.tsx` makes the same call for the same reason.
    router.back();
  }, []);

  /*
   * The card, centred in the stage. Fractions of the stage rather than of the window, so the modal
   * is the same shape on every phone — `menuRect`'s own reason, without a wireframe table to read
   * from (no spec draws this screen; decision 8).
   */
  const card: StageBox = {
    left: (stageWidth * (1 - CARD_WIDTH)) / 2,
    top: (stageHeight * (1 - CARD_HEIGHT)) / 2,
    width: stageWidth * CARD_WIDTH,
    height: stageHeight * CARD_HEIGHT,
  };

  return (
    <View style={styles.scrim} testID="seq-scrim">
      {pending === undefined ? (
        <SeqRefusal card={card} scale={scale} />
      ) : (
        <View style={[styles.card, boxStyle(card)]} testID="seq-card">
          <Text
            numberOfLines={1}
            style={[
              styles.eyebrow,
              inner(card, { top: 0.07, height: 0.09, left: 0.05, width: 0.9 }),
              { fontSize: Math.max(9, 13 * scale) },
            ]}>
            Test Kit · {task === undefined ? pending.taskId : task.title}
          </Text>

          <Text
            numberOfLines={2}
            style={[
              styles.prompt,
              inner(card, { top: 0.19, height: 0.16, left: 0.05, width: 0.9 }),
              { fontSize: Math.max(12, 27 * scale) },
            ]}>
            {SEQ_PROMPT}
          </Text>

          {/*
            * Seven points, from `SEQ_POINTS` — never a literal array, so the range is `seq.ts`'s one
            * decision and a change there moves the screen with it.
            */}
          {SEQ_POINTS.map((point, index) => {
            const pill = inner(card, {
              top: PILL_TOP,
              height: PILL_HEIGHT,
              left: PILL_LEFT + PILL_PITCH * index,
              width: PILL_WIDTH,
            });

            return (
              <PillButton
                key={point}
                label={`${point}`}
                variant="ghost"
                rect={pill}
                scale={scale}
                onPress={() => submit(pending.taskId, point)}
                testID={`seq-point-${point}`}
              />
            );
          })}

          {/*
            * The words, from `SEQ_ANCHORS` — the readable half of the scale, and the reason a
            * tester can answer without knowing that 7 means "easiest". `SEQ_MAX`'s word is the
            * longest, so the strip is drawn at that width rather than measured.
            */}
          {SEQ_POINTS.map((point, index) => (
            <Text
              key={point}
              numberOfLines={1}
              style={[
                styles.anchor,
                inner(card, {
                  top: PILL_TOP + PILL_HEIGHT + 0.02,
                  height: 0.08,
                  left: PILL_LEFT + PILL_PITCH * index - 0.02,
                  width: PILL_WIDTH + 0.04,
                }),
                { fontSize: Math.max(7, 12 * scale) },
              ]}>
              {SEQ_ANCHORS[point]}
            </Text>
          ))}

          <Text
            numberOfLines={1}
            style={[
              styles.hint,
              inner(card, { top: 0.83, height: 0.1, left: 0.05, width: 0.9 }),
              { fontSize: Math.max(8, 13 * scale) },
            ]}>
            {SEQ_SCALE_HINT}
          </Text>
        </View>
      )}
    </View>
  );
}

/**
 * What the modal shows when nothing is awaiting a SEQ — and the **only** dismiss in this file.
 *
 * Reached two ways, both honest: a deep link straight to `/seq`, and the render a frame before the
 * pop after an answer lands. Neither has a question to put, so there is nothing a Close could skip,
 * which is why it lives in its own component rather than behind a flag in the question card above.
 */
function SeqRefusal({ card, scale }: { card: StageBox; scale: number }) {
  return (
    <View style={[styles.card, boxStyle(card)]} testID="seq-refusal">
      <Text
        numberOfLines={1}
        style={[
          styles.eyebrow,
          inner(card, { top: 0.08, height: 0.1, left: 0.06, width: 0.88 }),
          { fontSize: Math.max(9, 13 * scale) },
        ]}>
        No question to ask
      </Text>

      <Text
        numberOfLines={2}
        style={[
          styles.prompt,
          inner(card, { top: 0.22, height: 0.16, left: 0.06, width: 0.88 }),
          { fontSize: Math.max(12, 24 * scale) },
        ]}>
        No finished task is waiting for a SEQ response.
      </Text>

      <Text
        numberOfLines={3}
        style={[
          styles.hint,
          inner(card, { top: 0.42, height: 0.22, left: 0.06, width: 0.88 }),
          { fontSize: Math.max(8, 14 * scale) },
        ]}>
        This screen is raised automatically when a Test Kit task reaches its target. Start one from
        Settings and it will appear here.
      </Text>

      <PillButton
        label="Close"
        variant="ghost"
        rect={inner(card, { top: 0.74, height: 0.18, left: 0.36, width: 0.28 })}
        scale={scale}
        onPress={() => {
          // A deep link has no history to pop, so Home is the fallback — `shop-item.tsx`'s pattern.
          if (router.canGoBack()) {
            router.back();
            return;
          }
          router.replace('/home');
        }}
        testID="seq-close"
      />
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Stage arithmetic                                                           */
/* -------------------------------------------------------------------------- */

/** A stage box as a React Native absolute style — `menuRect`'s rename, for a rect built by hand. */
function boxStyle(box: StageBox) {
  return { left: box.left, top: box.top, width: box.width, height: box.height };
}

/**
 * A sub-box of `card`, from fractions of it — the `local()` idea `app/settings.tsx` uses, with the
 * fractions written at the call site so each element's shape is visible where it is drawn.
 */
function inner(
  card: StageBox,
  fractions: { top: number; height: number; left: number; width: number },
): StageBox {
  return {
    left: card.width * fractions.left,
    top: card.height * fractions.top,
    width: card.width * fractions.width,
    height: card.height * fractions.height,
  };
}

const styles = StyleSheet.create({
  /**
   * The scrim. `absoluteFill` over the whole window rather than the stage: the modal sits above a
   * stage that may itself be letterboxed, and a stage-sized scrim would leave the margins bright
   * while the middle dimmed — the reason `pause.tsx` gives for its own.
   */
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: neon.scrim,
  },
  /** The card's own box only; every child is placed by `inner`, so there is no padding to subtract. */
  card: {
    position: 'absolute',
    borderRadius: radii.modal,
    borderWidth: 1.5,
    borderColor: neon.edge,
    backgroundColor: colors.surface,
  },
  eyebrow: {
    position: 'absolute',
    color: neon.edgeDim,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    includeFontPadding: false,
  },
  prompt: {
    position: 'absolute',
    color: colors.textPrimary,
    letterSpacing: 0.4,
    textAlign: 'center',
    includeFontPadding: false,
  },
  anchor: {
    position: 'absolute',
    color: colors.textSecondary,
    textAlign: 'center',
    includeFontPadding: false,
  },
  hint: {
    position: 'absolute',
    color: colors.textSecondary,
    fontFamily: fonts.mono,
    letterSpacing: 0.3,
    textAlign: 'center',
    includeFontPadding: false,
  },
});
