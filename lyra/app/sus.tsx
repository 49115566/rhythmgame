/**
 * `/sus` — the System Usability Scale questionnaire — phase 8, milestone 6's screen.
 *
 * Ten statements from Brooke's instrument, five points each, one *Submit* that is disabled until
 * every row has an answer. `src/telemetry/sus.ts` is the instrument (the statements, the closed
 * point range, the completeness gate, the arithmetic); this file is the screen that administers it
 * and writes the one response. `src/ui/TestKitPanel.tsx#TEST_KIT_SUS_ENTRY` is what pushes here.
 *
 * # Why this route exists at all, which is a bug's history
 *
 * The pill in Settings pushed `/sus` from phase 8's milestone 5 onwards and **no route file existed
 * to receive it**, so Expo Router resolved the push to its built-in unmatched-route screen and the
 * tester was dropped back to `/`. It is recorded with device evidence in `docs/device-testing.md`
 * §11.5 (`events[166]`: the pill's tap, then a `screenView` of `/` 1 896 ms later). Milestone 6
 * landed the pure half — the instrument and its formula — and not this file, so the press was a
 * dead end for a whole phase. The lesson is not "a route was forgotten" but that **the push and the
 * route were never asserted to agree**: `src/ui/susScreen.test.ts` now resolves every
 * `router.push` target in `app/` and `src/ui/` against the route files on disk, and fails if no
 * file serves one.
 *
 * # No `<Stack.Screen>` entry, and that is correct rather than an oversight
 *
 * `app/_layout.tsx` declares only the routes that need options of their own (`index`'s fade,
 * `game`'s locked gesture, and the three `transparentModal`s). `/settings`, `/shop`, `/home`,
 * `/select`, `/results` and `/rewards` are all undeclared and all work, because a file route is a
 * route whether or not the layout names it — it simply takes `screenOptions`' default
 * `slide_from_right`, which is exactly what a pushed questionnaire should do. Adding a
 * `<Stack.Screen name="sus">` here would also fail `telemetryScreens.test.ts`'s assertion that the
 * layout declares exactly the five screens that need options. The claim in
 * `docs/device-testing.md` §11.5 that the screen "must also be added to `<Stack>`" is wrong; it is
 * corrected there rather than obeyed here.
 *
 * # Not a `DesignStage` *shell* screen, because no sketch draws it
 *
 * `DesignStage`'s `shell` prop fits a screen's `menuLayout` rects to the phone, and `SHELL_KEYS` is
 * a closed table that `screenShell.test.ts` asserts equals the nine menu screens exactly. A
 * questionnaire is research instrumentation rather than a screen the design brief covers
 * (`docs/wireframe-mapping.md` says so in as many words and keeps its table at ten), so this file
 * places its own boxes from fractions of the **stage** — the `app/seq.tsx` and
 * `src/ui/TestKitPanel.tsx` precedent for a screen with no wireframe rects. What it does use is
 * `DesignStage` itself, without `shell`: the opaque root is right here, because this route is
 * *pushed over* Settings rather than shown over it.
 *
 * That framing is not decoration. `DesignStage`'s canvas is always
 * `round(aspect × 1000) × 1000` design px and `scale` is always `stageHeight / 1000`, so **1 000
 * design px is exactly the stage's height on every phone** — a layout written in fractions of the
 * stage therefore fits every device without a scroll view, which is why ten rows and a footer fit
 * a landscape phone at all. The fractions below are read as design px out of 1 000 vertically; the
 * horizontal ones are fractions of a stage *wider* than the canvas, which is what gives the
 * statement column room for Brooke's longest sentence at two lines.
 *
 * # The ten rows, the five points, and the two literals this file must not contain
 *
 * `SUS_ITEMS` drives the rows and `SUS_POINTS` drives the columns, each mapped rather than retyped.
 * A hand-written array of ten statements or of `[1, 2, 3, 4, 5]` would be a second copy of the
 * instrument that silently disagrees the day `sus.ts` changes — the rule `seqScreen.test.ts` states
 * for the SEQ's seven pills, applied to ten rows and five columns. The words drawn under the last
 * row are `SUS_ANCHORS`, total over the range by type, so a column cannot be drawn without one; the
 * scale's direction is stated once, above the rows, from `SUS_SCALE_HINT`.
 *
 * Each pill's drawn label is the **number**, not the word: `PillButton` sizes its text from its own
 * height (`0.44 × rect.height`), and `.44 × 62 design px` will not hold "Strongly disagree" in a
 * column 81 design px wide. So the words live in a legend beneath the grid — the same trade
 * `app/seq.tsx` records for `SEQ_ANCHORS`, made for the same reason.
 *
 * # The Submit cannot half-submit, in two places
 *
 * Decision 6's whole claim. `isComplete(answers)` gates the pill and narrows this screen's
 * half-filled `(SusPoint | null)[]`; `Submit` is `disabled` until it is true. But a gate that lives
 * only in a screen is a gate a screen bug can walk past, so the write itself refuses too:
 * `store.ts#submitSus` runs `scoreSus`, which returns `null` for anything incomplete, and a `null`
 * writes nothing at all. The score printed on the confirmation is the one `scoreSus` returned —
 * this file never multiplies by the scale factor itself, which is what stops the exported number
 * and the shown number being two computations that can disagree.
 *
 * # Submitting shows the score, and leaving is a second, deliberate press
 *
 * The phase plan asks for both halves and they pull in opposite directions: "leaves for `/settings`
 * by `replace`, so Back cannot return to a submitted questionnaire", and "shows the score it just
 * submitted, because a researcher standing next to the tester will be asked what it was". A route
 * that replaced immediately could not show anything. So submitting swaps the questionnaire for a
 * **confirmation card** carrying the score, its 0–40 raw sum and one *Done* pill; the rows and
 * Submit are unmounted, so there is nothing left to edit or re-submit, and `Done` pops back to
 * Settings. That satisfies the plan's intent — a submitted questionnaire is never reachable again —
 * without hiding the number.
 *
 * `submitted` is therefore three jobs in one piece of state: the readout, the thing that makes the
 * screen non-editable, and the double-press guard inside `submit`. `submitSus` has **no
 * idempotency** (unlike `answerSeq`, which flips a task to `answered` and so refuses a second
 * answer), so `submitted` is the only thing between one tester and two `sus` entries.
 *
 * A write that is **refused** — `submitSus` returns `false`, which means no session is recording or
 * the answer set failed the instrument's gate — shows nothing and claims nothing. Printing a score
 * for an answer set that was never recorded would be the one lie this screen could tell.
 *
 * # Leaving, and the recorded Android limitation
 *
 * `Done` is `canGoBack() ? back() : replace('/settings')` — the `app/seq.tsx` and
 * `app/shop-item.tsx` fallback, for a deep link with no history to pop. Popping rather than
 * replacing is deliberate: the questionnaire was *pushed* from Settings, so the pop is what returns
 * the tester to the screen they came from, and the route unmounts either way.
 *
 * Android's hardware back pops this route mid-questionnaire, leaving no `survey` entry and no event
 * — there is no `surveyAbandoned` kind in `record.ts` and inventing one is a schema change.
 * `app/settings.tsx` records the same shape for its delete dialogs, blocking it would need a
 * `BackHandler` no test can reach, and the phone this project targets is an iPhone in Expo Go.
 * Recorded rather than half-fixed, and benign in the export: an abandoned questionnaire is
 * invisible, which is exactly what "no `sus` entry" already means.
 *
 * # Silent, on purpose
 *
 * No audio, no haptics, no `menuBgm` registration (decision 11). `/sus` is not in
 * `MENU_BGM_ROUTES`, so the loop that plays on `/settings` dips while the questionnaire is up and
 * resumes at the paused position on the way back — the `app/seq.tsx` note, unchanged.
 *
 * # What this file does not do
 *
 * No `Pressable` of its own (every control is a `PillButton`, so each press is also a `tap` event
 * and `accessibilityAudit.test.ts` needs no new hand-count row); no clock (`answeredAtMs` comes from
 * the store's one seam); no file-system, storage or `logSession` import; no second copy of any
 * instrument constant; and no reading of the record, because this screen has nothing to restore — a
 * half-filled questionnaire is deliberately not persisted.
 */

import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import {
  SUS_ANCHORS,
  SUS_ITEMS,
  SUS_POINTS,
  SUS_RAW_MAX,
  SUS_SCALE_HINT,
  formatSus,
  isComplete,
  scoreSus,
  type SusPoint,
  type SusScore,
} from '@/telemetry/sus';
import { submitSus } from '@/telemetry/store';
import { PillButton } from '@/ui/components';
import { DesignStage, type StageMetrics } from '@/ui/DesignStage';
import type { StageBox } from '@/ui/menuLayout';
import { colors, fonts, neon, radii } from '@/ui/theme';

/* -------------------------------------------------------------------------- */
/* The screen's own numbers                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Every box below is a fraction of the **stage** — see the header on why 1 000 design px is the
 * stage's height on every phone. They are this file's own constants rather than `menuLayout` keys,
 * because no wireframe draws this screen (decision 8, and `wireframeMapping.test.ts`'s ten rows).
 */

/** The title band, and the one line that states the scale's direction. */
const TITLE = { top: 0.024, height: 0.052 } as const;
const HINT = { top: 0.078, height: 0.038 } as const;

/** Where the ten rows begin, the pitch between two of them, and one row's height. */
const ROWS_TOP = 0.13;
const ROW_PITCH = 0.0742;
const ROW_HEIGHT = 0.06;

/** A row's statement: the left column, stopped short of the first answer column. */
const STATEMENT = { left: 0.035, width: 0.46 } as const;

/** The five answer columns: the first one's left, the pitch between them, and each one's width. */
const PILLS = { left: 0.52, pitch: 0.0908, width: 0.081 } as const;

/** The legend of point words, in the band between the last row and the footer. */
const LEGEND = { top: 0.859, height: 0.032 } as const;

/** The footer: the progress readout on the left and *Submit* on the right. */
const FOOTER = { top: 0.9, height: 0.06 } as const;

/** The confirmation card, and *Done* inside it — fractions of the stage and of the card. */
const CARD = { top: 0.24, height: 0.44, left: 0.2, width: 0.6 } as const;

/** One item's answer, or `null` while the tester has not answered it yet. */
type AnswerSet = readonly (SusPoint | null)[];

/* -------------------------------------------------------------------------- */
/* The route                                                                  */
/* -------------------------------------------------------------------------- */

export default function SusRoute() {
  /*
   * No `shell` prop: a pushed screen with no wireframe. The opaque stage root is what a pushed route
   * wants — unlike `/seq`, which is a `transparentModal` over a screen that must stay visible and
   * therefore computes its own metrics instead of using this component.
   */
  return <DesignStage>{metrics => <SusScreen metrics={metrics} />}</DesignStage>;
}

function SusScreen({ metrics }: { metrics: StageMetrics }) {
  const { stageWidth, stageHeight, scale } = metrics;

  /*
   * The one piece of state the questionnaire needs: ten slots, in item order, each `null` until it
   * is answered. A `null` is representable on purpose — `isComplete` is a type predicate over
   * exactly this shape, so the half-filled state and the gate are the same type rather than two
   * descriptions of it.
   *
   * The initialiser maps `SUS_ITEMS` rather than writing `Array(10).fill(null)`, so an eleventh
   * statement would widen the answer set with it instead of leaving one row unanswerable for ever.
   */
  const [answers, setAnswers] = useState<AnswerSet>(() => SUS_ITEMS.map(() => null));

  /** The score this screen submitted, or `null` before it has. See the header on its three jobs. */
  const [submitted, setSubmitted] = useState<SusScore | null>(null);

  /**
   * Answer one row.
   *
   * The `submitted` guard is belt-and-braces rather than the mechanism: submission unmounts every
   * row, so no pill can be pressed afterwards. It stays because the state transition it protects is
   * the one that would silently rewrite a recorded response.
   */
  const answer = useCallback(
    (index: number, point: SusPoint) => {
      setAnswers(previous => {
        if (submitted !== null) return previous;
        if (previous[index] === point) return previous;
        const next = [...previous];
        next[index] = point;
        return next;
      });
    },
    [submitted],
  );

  /**
   * Write the response, then show its score — and claim nothing when the write is refused.
   *
   * `submitSus` is the instrument's own gate: it returns `false` for an incomplete set (and for a
   * build with no live recording), in which case `submitted` stays `null` and the screen never
   * prints a number that no entry backs. `scoreSus` supplies the value shown, so the export and the
   * screen cannot disagree about the arithmetic.
   */
  const submit = useCallback(() => {
    if (submitted !== null) return;
    const scored = scoreSus(answers);
    if (scored === null) return;
    if (!submitSus(answers)) return;
    setSubmitted(scored);
  }, [answers, submitted]);

  /** Leave: pop back to Settings, or replace there for a deep link with no history. */
  const finish = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/settings');
  }, []);

  /** The gate the *Submit* pill draws: `isComplete`'s answer, and the same one `submitSus` asks. */
  const complete = isComplete(answers);

  /** How many rows have an answer, for the footer's readout. */
  const answered = answers.filter(point => point !== null).length;

  /** A stage fraction box, the one conversion this file needs. */
  const box = (fractions: {
    readonly top: number;
    readonly height: number;
    readonly left: number;
    readonly width: number;
  }): StageBox => ({
    left: stageWidth * fractions.left,
    top: stageHeight * fractions.top,
    width: stageWidth * fractions.width,
    height: stageHeight * fractions.height,
  });

  /** A box inside the confirmation card, in fractions of *it* — `seq.tsx#inner`'s idea. */
  const inCard = (fractions: {
    readonly top: number;
    readonly height: number;
    readonly left: number;
    readonly width: number;
  }): StageBox => {
    const card = box(CARD);
    return {
      left: card.width * fractions.left,
      top: card.height * fractions.top,
      width: card.width * fractions.width,
      height: card.height * fractions.height,
    };
  };

  return (
    <View style={styles.root} testID="sus-screen">
      <Text
        numberOfLines={1}
        style={[
          styles.title,
          box({ top: TITLE.top, height: TITLE.height, left: 0.035, width: 0.93 }),
          { fontSize: Math.max(11, 30 * scale) },
        ]}>
        System Usability Scale
      </Text>

      {/*
        * The scale's direction, once, from the instrument's own module. Ten rows of five unlabelled
        * numbers is the honest shape only if the reader can tell which end is which.
        */}
      <Text
        numberOfLines={1}
        style={[
          styles.hint,
          box({ top: HINT.top, height: HINT.height, left: 0.035, width: 0.93 }),
          { fontSize: Math.max(8, 16 * scale) },
        ]}>
        {SUS_SCALE_HINT}
      </Text>

      {submitted === null
        ? SUS_ITEMS.map((item, index) => (
            <View key={item.id} testID={`sus-row-${item.id}`}>
              {/*
                * The statement, numbered in the order it is administered. The number is the row's
                * own index, so a reordered table renumbers with it; the record stores the answers
                * in item order, which is what makes that renumbering safe.
                */}
              <Text
                numberOfLines={2}
                style={[
                  styles.statement,
                  box({
                    top: ROWS_TOP + ROW_PITCH * index,
                    height: ROW_HEIGHT,
                    left: STATEMENT.left,
                    width: STATEMENT.width,
                  }),
                  { fontSize: Math.max(8, 17 * scale) },
                ]}>
                {`${index + 1}. ${item.text}`}
              </Text>

              {/*
                * Five points, from `SUS_POINTS` — never a literal range, and never the words: the
                * pill draws its number and the legend carries the direction.
                *
                * The chosen point is `selected`, not `variant="primary"`: `primary` means *the* one
                * lit action on a screen (`testKitScreen.test.ts` pins that the Test Kit panel draws
                * none), so ten rows of chips would be ten primaries and the word would mean nothing.
                * `selected` is the same lit edge plus `accessibilityState.selected`, which is what
                * tells a VoiceOver user which point they already gave.
                */}
              {SUS_POINTS.map((point, column) => (
                <PillButton
                  key={point}
                  label={`${point}`}
                  selected={answers[index] === point}
                  rect={box({
                    top: ROWS_TOP + ROW_PITCH * index,
                    height: ROW_HEIGHT,
                    left: PILLS.left + PILLS.pitch * column,
                    width: PILLS.width,
                  })}
                  scale={scale}
                  onPress={() => answer(index, point)}
                  testID={`sus-point-${item.id}-${point}`}
                />
              ))}
            </View>
          ))
        : null}

      {/*
        * The words for the five columns, drawn once under the last row rather than beside 50 pills.
        * `SUS_ANCHORS` is total over `SUS_POINTS` by type, so no column can render a blank word.
        */}
      {submitted === null
        ? SUS_POINTS.map((point, column) => (
            <Text
              key={point}
              numberOfLines={1}
              style={[
                styles.legend,
                box({
                  top: LEGEND.top,
                  height: LEGEND.height,
                  left: PILLS.left + PILLS.pitch * column - 0.012,
                  width: PILLS.width + 0.024,
                }),
                { fontSize: Math.max(6, 11 * scale) },
              ]}>
              {SUS_ANCHORS[point]}
            </Text>
          ))
        : null}

      {submitted === null ? (
        <>
          <Text
            numberOfLines={1}
            style={[
              styles.hint,
              box({ top: FOOTER.top, height: FOOTER.height, left: 0.035, width: 0.32 }),
              { fontSize: Math.max(8, 15 * scale) },
            ]}
            testID="sus-progress">
            {`${answered} of ${SUS_ITEMS.length} answered`}
          </Text>

          {/*
            * The gate decision 6 asks for. A `ghost` pill can be disabled; `primary` deliberately
            * cannot (`PillButton` renders nothing rather than a greyed primary), and this control
            * must stay visible so a tester can see what is left to do.
            */}
          <PillButton
            label="Submit"
            variant="ghost"
            rect={box({ top: FOOTER.top, height: FOOTER.height, left: 0.66, width: 0.3 })}
            scale={scale}
            disabled={!complete}
            onPress={submit}
            testID="sus-submit"
          />
        </>
      ) : (
        <View style={[styles.card, box(CARD)]} testID="sus-confirmation">
          <Text
            numberOfLines={1}
            style={[
              styles.eyebrow,
              inCard({ top: 0.08, height: 0.12, left: 0.06, width: 0.88 }),
              { fontSize: Math.max(9, 15 * scale) },
            ]}>
            Response recorded
          </Text>

          {/*
            * The reported number, at the one decimal place the instrument is read at, formatted by
            * `formatSus` — never re-derived here.
            */}
          <Text
            numberOfLines={1}
            style={[
              styles.score,
              inCard({ top: 0.24, height: 0.24, left: 0.06, width: 0.88 }),
              { fontSize: Math.max(18, 62 * scale) },
            ]}
            testID="sus-score">
            {`SUS ${formatSus(submitted.score)}`}
          </Text>

          {/*
            * The raw sum against its own maximum, which is the instrument's own number rather than
            * a literal 40 — `SUS_RAW_MAX` moves with the table.
            */}
          <Text
            numberOfLines={1}
            style={[
              styles.raw,
              inCard({ top: 0.52, height: 0.1, left: 0.06, width: 0.88 }),
              { fontSize: Math.max(8, 15 * scale) },
            ]}>
            {`raw ${submitted.raw} of ${SUS_RAW_MAX}`}
          </Text>

          <PillButton
            label="Done"
            variant="ghost"
            rect={inCard({ top: 0.68, height: 0.22, left: 0.34, width: 0.32 })}
            scale={scale}
            onPress={finish}
            testID="sus-done"
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  /** The screen's own root: the stage is already sized and clipped by `DesignStage`. */
  root: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background,
  },
  title: {
    position: 'absolute',
    color: colors.textPrimary,
    letterSpacing: 0.8,
    includeFontPadding: false,
  },
  hint: {
    position: 'absolute',
    color: colors.textSecondary,
    fontFamily: fonts.mono,
    letterSpacing: 0.3,
    includeFontPadding: false,
  },
  statement: {
    position: 'absolute',
    color: colors.textPrimary,
    letterSpacing: 0.2,
    includeFontPadding: false,
  },
  legend: {
    position: 'absolute',
    color: colors.textSecondary,
    textAlign: 'center',
    includeFontPadding: false,
  },
  /** The confirmation card: a raised surface at the modal's radius, `seq.tsx#card`'s shape. */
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
  score: {
    position: 'absolute',
    color: colors.textPrimary,
    letterSpacing: 0.5,
    textAlign: 'center',
    includeFontPadding: false,
  },
  raw: {
    position: 'absolute',
    color: colors.textSecondary,
    fontFamily: fonts.mono,
    textAlign: 'center',
    includeFontPadding: false,
  },
});
