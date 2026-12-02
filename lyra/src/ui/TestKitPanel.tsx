/**
 * The Test Kit panel — phase 8, milestone 5.
 *
 * §3.7 asks for "a Test Kit panel in Settings with four tasks, an automatic timer and a *Start task*
 * control". This is the panel. It lists the four tasks from `KIT_TASKS`, starts one, cancels the one
 * that is running, reports the last timings from the record, and carries the SUS entry.
 *
 * # Why a component and not JSX inside `app/settings.tsx`
 *
 * `settingsScreen.test.ts` asserts that `app/settings.tsx` contains **exactly one**
 * `useSyncExternalStore` — the single-writer rule for the profile store wearing a different hat.
 * This panel reads a second store (the recorder) twice, so drawn inline it would break that
 * assertion, and the honest fix is a component that owns its own read rather than an assertion
 * quietly weakened to accommodate this milestone's convenience.
 *
 * # Two reads, one subscription
 *
 * `useSyncExternalStore(subscribe, snapshot, snapshot)` is the record; the same triple over
 * `kitSnapshot` is the kit (the running task and the owed SEQ). Both are module stores sharing one
 * listener set, so the pair costs one subscription and re-renders on whichever moved — and
 * `kitSnapshot` is stable by identity, so a judgement event during a run does not repaint the kit
 * read at all.
 *
 * # Nothing here ticks
 *
 * There is **no timer of any kind**: no `setInterval`, no `setTimeout`, no `requestAnimationFrame`,
 * and no clock read. Every elapsed number comes from `record.tasks`, whose `elapsedMs` milestone 4
 * computed from two event stamps — a live stopwatch on this panel would be a second, disagreeing
 * measurement of a fact the log already holds. While a task runs, its row shows the task's own
 * **instruction** (`KIT_TASKS[i].instruction`) and nothing that moves.
 *
 * # The rects are local constants, and they are re-origined inside the card
 *
 * `09_settings.json` draws no Test Kit panel, so by decision 1's rule ("the table holds
 * wireframe-derived rects only") every box here is a `Pct` declared in this file and converted
 * through `menuRect`. `menuLayout.test.ts`'s 117 and `wireframeMapping.test.ts`'s ten rows must not
 * move, and `testKitScreen.test.ts` asserts that no key of `SETTINGS_LAYOUT` names a kit rect.
 *
 * `MenuCard` positions itself absolutely, so a child placed with its *stage* `left`/`top` would land
 * double-offset — the trap `app/settings.tsx#local` documents for the Settings cards. This file has
 * the same `local()` for the same reason: the constants below are **stage** percentages, converted
 * once by `menuRect` and then re-origined against the panel.
 *
 * The band sits **below the Haptics row** (`HAPTICS_ROW` ends at `y: 96`), inside the canvas column,
 * and is what `app/settings.tsx` extends its ScrollView to reach — the same compromise the App card
 * already takes, recorded in that header as a deviation.
 *
 * # Words come from the table, never retyped
 *
 * Every task title, instruction and target is `KIT_TASKS`' own. A second copy of "Set the note speed
 * to 12.0" in a screen would be a second place to change the number, which is the claim
 * `tapInstrumentation.test.ts` makes for `KIT_CONTROLS` and `testKitScreen.test.ts` makes here.
 *
 * # A refusal is copy, not a crash
 *
 * `startKitTask` answers `'already-running'` or `'unknown-task'` rather than throwing, and this
 * panel renders the answer as a line under the timings. Both are reachable by a programmer rather
 * than a tester, which is exactly why they are words on screen instead of an exception nobody sees.
 *
 * # The SUS entry
 *
 * A ghost pill pressing `router.push('/sus')`. It was wired before its screen existed — the
 * `home.tsx` precedent, which wired `/shop`, `/customization` and `/settings` before any of the three
 * existed, and which `menuScreens.test.ts` pins as *wired rather than stubbed* — and for one
 * milestone that push was a dead end: Expo Router resolved it to its unmatched-route screen and the
 * tester was ejected to `/` (`docs/device-testing.md` §11.5). `app/sus.tsx` now exists.
 *
 * The reason it stayed broken for a whole phase is that no test compared this file's literal to the
 * route files on disk; every scan was satisfied by reading the file it was handed. `susScreen.test.ts`
 * now resolves every literal `router.push`/`replace` target in the app against `app/*.tsx`, so the
 * next link somebody writes to a screen nobody builds fails the suite on the day it lands.
 */

import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import {
  cancelKitTask,
  kitSnapshot,
  snapshot,
  startKitTask,
  subscribe,
  type KitSnapshot,
  type TelemetrySnapshot,
} from '@/telemetry/store';
import { KIT_TASKS, type KitRun, type KitTask } from '@/telemetry/testKit';
import { MenuCard, PillButton } from '@/ui/components';
import { menuRect, type StageBox } from '@/ui/menuLayout';
import type { StageMetrics } from '@/ui/stageMetrics';
import { colors, neon, radii } from '@/ui/theme';

/* -------------------------------------------------------------------------- */
/* The invented band, in percent of the canvas                                */
/* -------------------------------------------------------------------------- */

/**
 * The panel's own rect: the whole invented band, below the Haptics row.
 *
 * Exported because `app/settings.tsx` extends its ScrollView by this band — one number, so the
 * scroll length and what is drawn cannot disagree.
 */
export const TEST_KIT_PANEL = { x: 5, y: 97, w: 90, h: 57 } as const;

/** The band's heading — the plan's own name for the panel. */
const TEST_KIT_HEADING = { x: 7, y: 98.5, w: 60, h: 4.5 } as const;

/** The four task rows, as one block the rows divide between them. */
const TEST_KIT_ROWS = { x: 7, y: 104, w: 86, h: 31 } as const;

/** The last timings: one header line and up to four rows. */
const TEST_KIT_TIMINGS = { x: 7, y: 135.5, w: 86, h: 12 } as const;

/** The SUS entry — a ghost pill, and the one control here that leaves the screen. */
const TEST_KIT_SUS_ENTRY = { x: 7, y: 148.5, w: 32, h: 5 } as const;

/**
 * The start/cancel pill's width, as a fraction of a row's width.
 *
 * A fraction rather than a `Pct` of its own: the pill is right-aligned inside its row, so dividing
 * the row keeps it there whatever the row becomes, and one number is one place to change it.
 */
const ROW_ACTION_WIDTH = 0.24;

/** How many timings the panel shows. The plan's "last four", one per task. */
const TIMING_ROWS = 4;

/**
 * Type sizes in design px, scaled at draw time.
 *
 * Generous on purpose: `app/settings.tsx#STEPPER_HIT_SLOP_DP` records that the kit already has one
 * target that turned out to be too small, so a title line is 4.2 % of the canvas and a state line
 * 3 % — not the 4 %-per-row that would fit five.
 */
const HEADING_FONT_PX = 20;
const TITLE_FONT_PX = 19;
const STATE_FONT_PX = 15;
const TIMING_FONT_PX = 14;

/* -------------------------------------------------------------------------- */
/* The readouts                                                               */
/* -------------------------------------------------------------------------- */

/**
 * An elapsed time as the panel words it: seconds with one decimal, from `elapsedMs`.
 *
 * `elapsedMs` is `record.ts`'s field and is **monotonic**, so this is a duration rather than a
 * timestamp. A task whose monotonic clock stepped back reports `0` with the flag set, and saying so
 * is better than printing a confident `0.0s` for a task that took a minute.
 */
function elapsedText(entry: { readonly elapsedMs: number; readonly clockWentBackwards: boolean }): string {
  const seconds = (entry.elapsedMs / 1000).toFixed(1);
  return entry.clockWentBackwards ? `${seconds}s (clock stepped back)` : `${seconds}s`;
}

/**
 * One task's second line: what the tester should do, or what happened last time.
 *
 * The instruction only while the task is the running one, because that is the line the plan asks
 * for and because a stale instruction under a finished task would read as a to-do already done. The
 * outcome comes from the record, so a task killed mid-modal reads `Awaiting SEQ` on the next launch
 * — the state decision 7 keeps visible rather than losing.
 */
function rowStateText(task: KitTask, run: KitRun | null, record: TelemetrySnapshot | null): string {
  if (run !== null && run.taskId === task.id) return task.instruction;

  const entry = record?.tasks.find(candidate => candidate.taskId === task.id);
  if (entry === undefined) return `Not started · ${task.target}`;
  if (entry.outcome === 'awaiting-seq') return `Awaiting SEQ · ${elapsedText(entry)}`;
  if (entry.outcome === 'answered') return `Answered · ${elapsedText(entry)}`;
  if (entry.outcome === 'abandoned') return `Cancelled · ${elapsedText(entry)}`;
  return `Completed · ${elapsedText(entry)}`;
}

/** A stage rect expressed **inside** an absolutely-positioned parent — `settings.tsx#local`, again. */
function local(box: StageBox, parent: StageBox): StageBox {
  return {
    left: box.left - parent.left,
    top: box.top - parent.top,
    width: box.width,
    height: box.height,
  };
}

/** One sub-box of a block, in stage space: a fraction down and across it. */
function slice(
  block: StageBox,
  top: number,
  height: number,
  left: number = 0,
  width: number = 1,
): StageBox {
  return {
    left: block.left + block.width * left,
    top: block.top + block.height * top,
    width: block.width * width,
    height: block.height * height,
  };
}

/* -------------------------------------------------------------------------- */
/* The panel                                                                  */
/* -------------------------------------------------------------------------- */

export type TestKitPanelProps = {
  /** The stage's metrics, so this panel converts its own rects through the one `menuRect`. */
  readonly metrics: StageMetrics;
};

export function TestKitPanel({ metrics }: TestKitPanelProps) {
  const { canvas, scale } = metrics;

  /*
   * The two reads: the record is where the timings live, the kit is the running task and the owed
   * SEQ. One subscription each over the same listener set, so a change to either repaints once.
   */
  const record = useSyncExternalStore(subscribe, snapshot, snapshot);
  const kit: KitSnapshot = useSyncExternalStore(subscribe, kitSnapshot, kitSnapshot);

  /** A start's refusal, as words on screen. `null` for none. */
  const [refusal, setRefusal] = useState<string | null>(null);

  const boxes = useMemo(() => {
    const panel = menuRect(TEST_KIT_PANEL, canvas, scale);
    const rows = menuRect(TEST_KIT_ROWS, canvas, scale);
    const timings = menuRect(TEST_KIT_TIMINGS, canvas, scale);

    return {
      panel,
      heading: local(menuRect(TEST_KIT_HEADING, canvas, scale), panel),
      susEntry: local(menuRect(TEST_KIT_SUS_ENTRY, canvas, scale), panel),
      timingsHeader: local(slice(timings, 0, 0.2), panel),
      timingRows: Array.from({ length: TIMING_ROWS }, (_unused, index) =>
        local(slice(timings, 0.24 + index * 0.19, 0.18), panel),
      ),
      refusalLine: local(slice(timings, 0.84, 0.16), panel),
      /*
       * One row per task, derived from the block so the four rows divide it evenly — and so a fifth
       * task would move the geometry with it rather than needing a second number here.
       */
      rows: KIT_TASKS.map((task, index) => {
        const pitch = 1 / KIT_TASKS.length;
        const top = pitch * index;
        return {
          id: task.id,
          title: local(slice(rows, top, pitch * 0.46, 0, 1 - ROW_ACTION_WIDTH), panel),
          state: local(slice(rows, top + pitch * 0.44, pitch * 0.44, 0, 1 - ROW_ACTION_WIDTH), panel),
          action: local(
            slice(rows, top + pitch * 0.16, pitch * 0.56, 1 - ROW_ACTION_WIDTH + 0.01, ROW_ACTION_WIDTH - 0.01),
            panel,
          ),
        } as const;
      }),
    } as const;
  }, [canvas, scale]);

  /**
   * Start a task, and say so if the kit refuses.
   *
   * The pills render only when the record is readable and nothing is running, so
   * `'already-running'` is unreachable from this layout — it is answered as copy rather than
   * assumed away, because the same call is reachable from a test and from a future layout.
   */
  const start = useCallback((taskId: string) => {
    const outcome = startKitTask(taskId);
    setRefusal(outcome.started ? null : `Could not start: ${outcome.reason}.`);
  }, []);

  const cancel = useCallback(() => {
    cancelKitTask();
    setRefusal(null);
  }, []);

  /*
   * Start pills only once the record is readable. Before the read resolves `startKitTask` would
   * still install a run, but its `taskStart` event would be dropped by `logSession`'s
   * no-write-before-load rule — so the panel says the recording is starting rather than offering a
   * control whose first event is lost.
   */
  const startable = record !== null && kit.run === null;
  const recent = (record?.tasks ?? []).slice(-TIMING_ROWS).slice().reverse();

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" testID="settings-testKit">
      <MenuCard
        rect={boxes.panel}
        cornerRadius={radii.panel * scale}
        texture="grain"
        testID="settings-testKitCard">
        <Text
          numberOfLines={1}
          style={[
            styles.heading,
            {
              left: boxes.heading.left,
              top: boxes.heading.top,
              width: boxes.heading.width,
              height: boxes.heading.height,
              fontSize: Math.max(9, HEADING_FONT_PX * scale),
            },
          ]}>
          Test Kit
        </Text>

        {KIT_TASKS.map((task, index) => {
          const row = boxes.rows[index];
          const running = kit.run !== null && kit.run.taskId === task.id;

          return (
            <View key={task.id}>
              <Line
                box={row.title}
                text={task.title}
                fontSize={TITLE_FONT_PX * scale}
                colour={running ? neon.edge : colors.textPrimary}
              />
              <Line
                box={row.state}
                text={rowStateText(task, kit.run, record)}
                fontSize={STATE_FONT_PX * scale}
                colour={colors.textSecondary}
              />

              {running ? (
                <PillButton
                  label="Cancel"
                  variant="ghost"
                  rect={row.action}
                  scale={scale}
                  onPress={cancel}
                  testID={`settings-testKit-cancel-${task.id}`}
                />
              ) : null}

              {!running && startable ? (
                <PillButton
                  label="Start task"
                  variant="ghost"
                  rect={row.action}
                  scale={scale}
                  onPress={() => start(task.id)}
                  testID={`settings-testKit-start-${task.id}`}
                />
              ) : null}
            </View>
          );
        })}

        {/*
          * The timings, read from the record. A `null` record is "not read yet", and the panel says
          * so rather than drawing four rows of `0.0s` — which would be four wrong numbers.
          */}
        <Line
          box={boxes.timingsHeader}
          text={record === null ? 'Timings load with the recording…' : 'Recent timings'}
          fontSize={TIMING_FONT_PX * scale}
          colour={neon.edgeDim}
        />
        {recent.map((entry, index) => {
          const task = KIT_TASKS.find(candidate => candidate.id === entry.taskId);
          return (
            <Line
              key={entry.taskId}
              box={boxes.timingRows[index]}
              text={`${task === undefined ? entry.taskId : task.title} — ${elapsedText(entry)} · ${entry.outcome}`}
              fontSize={TIMING_FONT_PX * scale}
              colour={colors.textSecondary}
            />
          );
        })}

        {refusal === null ? null : (
          <Line
            box={boxes.refusalLine}
            text={refusal}
            fontSize={TIMING_FONT_PX * scale}
            colour={neon.danger}
          />
        )}

        <PillButton
          label="SUS questionnaire"
          variant="ghost"
          rect={boxes.susEntry}
          scale={scale}
          onPress={() => router.push('/sus')}
          testID="settings-sus"
        />
      </MenuCard>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* The drawn lines                                                            */
/* -------------------------------------------------------------------------- */

/**
 * One line of text at a box inside the card.
 *
 * `pointerEvents="none"` because a line is never a target: the row's pill is, and a label that ate
 * the press would be a dead control beside a live one (`app/settings.tsx#Label`'s rule).
 */
function Line({
  box,
  text,
  fontSize,
  colour,
}: {
  box: StageBox;
  text: string;
  fontSize: number;
  colour: string;
}) {
  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={[styles.lineBox, { left: box.left, top: box.top, width: box.width, height: box.height }]}>
      <Text numberOfLines={1} style={[styles.line, { fontSize: Math.max(7, fontSize), color: colour }]}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    position: 'absolute',
    color: colors.textPrimary,
    letterSpacing: 0.6,
    includeFontPadding: false,
  },
  lineBox: {
    position: 'absolute',
    justifyContent: 'center',
  },
  line: {
    letterSpacing: 0.3,
    includeFontPadding: false,
  },
});

/** Re-exported so `app/settings.tsx` can measure the band without restating its shape. */
export type TestKitPanelPct = typeof TEST_KIT_PANEL;
