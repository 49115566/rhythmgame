/**
 * The Test Kit state machine — phase 8, milestone 4. The milestone's gate.
 *
 * Every claim here is about **which event completes which task** and what the arithmetic of two
 * stamps is, and neither is a thing a screenshot can show: a task that completes on the wrong
 * evidence completes on a phone and looks right, and a `clockWentBackwards` flag that was never
 * clamped reports a negative task nobody notices until the export is read. So the claims are
 * assertions:
 *
 * - **each of the four tasks completes on its own evidence and on nothing else** — the cross-product
 *   sweep below, which is the form that cannot pass vacuously: every task is offered every other
 *   task's evidence and must decline it;
 * - every other event kind completes nothing, walked from `EVENT_KINDS` so a kind added to the
 *   record format is covered without editing this file;
 * - the specific near-misses: a `run` that was quit, a note speed one step short or one past, the
 *   offset row set to 12, an `already-owned` purchase, a profile sheet with no run to read;
 * - **task 3's ordering rule**, proved by putting the purchase before the task's own start — the
 *   run-scoped slice, which is the easiest thing here to lose in a later refactor;
 * - task 2 is reachable by the **real** `bumpSetting` stepper, with the press count in the message
 *   (phase risk 4);
 * - `observe` reports a completion exactly once, so React 19's development double-invoke costs
 *   nothing and `appendEvent`'s identity rule turns the second delivery into zero writes;
 * - the timings: `atMs` subtraction, the clamp with `clockWentBackwards`, the wall span clamped
 *   without the flag, and a `KitTiming` that survives `parseRecord` rather than merely looking like
 *   a `TaskEntry`;
 * - the source scan at the end: this module reads no clock, imports nothing from the device, and
 *   imports nothing but `record.ts` — the seam decisions 4 and 5 put in one place.
 *
 * `logSession.test.ts`'s idiom throughout: fixtures at the top, `node:assert/strict`, and the source
 * scan on the precedent that `stripComments` sets (a claim about a file that cannot be imported).
 * `testKit.ts` *can* be imported, so only the things that are about its text are scanned.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { NOTE_SPEED_DEFAULT } from '@/game/tuning';
import type { GameplayOutcome, GameplayResult, Judgement } from '@/game/types';
import type { DifficultyId, SongId } from '@/assets/types';
import { NOTE_SPEED_STEP, bumpSetting, initialSettings } from '@/state/settings';
import type { SettingKey } from '@/state/settings';

import {
  EVENT_KINDS,
  REFUSAL_KINDS,
  appendEvent,
  createRecord,
  parseRecord,
  screenOf,
  serializeRecord,
  withRun,
  withTask,
  type EventKind,
  type RefusalKind,
  type RunEntry,
  type SettingChangeEvent,
  type TapEvent,
  type TelemetryEvent,
  type TelemetryRecord,
} from './record';
import {
  KIT_ABANDON_REASON,
  KIT_CONTROLS,
  KIT_NOTE_SPEED_TARGET,
  KIT_NOTE_SPEED_TOLERANCE,
  KIT_PROFILE_SHEET_LABEL,
  KIT_TASKS,
  abandonRun,
  completeRun,
  elapsedBetween,
  observe,
  startTask,
  type KitRun,
  type KitStamp,
  type KitTaskId,
  type ObserveOutcome,
} from './testKit';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

const SESSION_ID = 'kit-session';

/** A fixed wall clock: 2026-03-14, 10:00 local. */
const START_WALL_MS = new Date(2026, 2, 14, 10, 0, 0).getTime();

/** The monotonic clock the tasks start at. Every fixture event is at or after this. */
const START_AT_MS = 1_000;

/** A monotonic span of exactly one minute and one second — the number the elapsed tests assert. */
const ELAPSED_MS = 61_000;

/**
 * One stamp, with the wall clock tracking the monotonic one by default.
 *
 * `wallMs` is derived from `atMs` rather than fixed, so a stamp a minute later is a minute later on
 * **both** clocks — the default a test wants, and the reset tests that care about a wall span
 * differing pass their own `wallMs`.
 */
function aStamp(overrides: Partial<KitStamp> = {}): KitStamp {
  const atMs = overrides.atMs ?? START_AT_MS;
  return {
    atMs,
    wallMs: START_WALL_MS + (atMs - START_AT_MS),
    screen: '/settings',
    ...overrides,
  };
}

/** An empty record. A function, so no two tests can share an array. */
function aRecord(): TelemetryRecord {
  return createRecord({ sessionId: SESSION_ID, startedAtMs: START_WALL_MS });
}

/** A real result card: the shape `session.ts` produces and the Results screen draws. */
function aCard(overrides: Partial<GameplayResult> = {}): GameplayResult {
  return {
    songId: 'overclock' as SongId,
    difficulty: 'expert' as DifficultyId,
    score: 987_654,
    accuracy: 0.9812,
    grade: 'S',
    stamp: 'fullCombo',
    judgementCounts: { perfect: 190, great: 12, good: 3, bad: 1, miss: 1 } as Record<
      Judgement,
      number
    >,
    maxCombo: 207,
    noteCount: 207,
    outcome: 'cleared',
    finishedAtMs: START_WALL_MS + 95_000,
    ...overrides,
  };
}

function aRunEntry(overrides: Partial<RunEntry> = {}): RunEntry {
  return { result: aCard(), coins: 55, ...overrides };
}

/** A tap. `refusal` is spread conditionally: `JSON.stringify` drops an explicit `undefined`. */
function aTap(control: string, label: string, refusal?: RefusalKind, atMs = 2_000): TapEvent {
  return {
    ...aStamp({ atMs }),
    kind: 'tap',
    control,
    label,
    ...(refusal === undefined ? {} : { refusal }),
  };
}

function aSettingChange(
  key: SettingKey,
  from: number | boolean,
  to: number | boolean,
  atMs = 2_000,
): SettingChangeEvent {
  return {
    ...aStamp({ atMs }),
    kind: 'settingChange',
    key,
    from,
    to,
  };
}

/** A finished run, as `app/game.tsx`'s handoff appends it. */
function aRun(outcome: GameplayOutcome, atMs = 2_000): TelemetryEvent {
  return {
    ...aStamp({ atMs }),
    kind: 'run',
    ...aRunEntry({ result: aCard({ outcome }) }),
  };
}

/**
 * One event of every kind, with a **neutral** payload.
 *
 * The `Record<EventKind, …>` is the totality check `typecheck` makes, so a kind added to
 * `EVENT_KINDS` without a builder here fails to compile rather than silently dropping out of the
 * inert-kinds walk below. Every payload is chosen to be "the kind, doing nothing": a tap on Back, a
 * note speed one step up, a run that was quit.
 */
const ONE_OF_EACH: Record<EventKind, TelemetryEvent> = {
  screenView: {
    ...aStamp(),
    kind: 'screenView',
    pathname: '/settings',
  },
  tap: aTap('back', 'Back'),
  settingChange: aSettingChange('noteSpeed', NOTE_SPEED_DEFAULT, NOTE_SPEED_DEFAULT + NOTE_SPEED_STEP),
  judgement: {
    ...aStamp(),
    kind: 'judgement',
    songId: 'overclock' as SongId,
    difficulty: 'expert' as DifficultyId,
    noteIndex: 12,
    judgement: 'perfect' as Judgement,
    timingMs: -4.5,
  },
  run: aRun('quit'),
  taskStart: { ...aStamp(), kind: 'taskStart', taskId: 'play-a-song' },
  taskDone: { ...aStamp(), kind: 'taskDone', taskId: 'play-a-song' },
  taskAbandoned: { ...aStamp(), kind: 'taskAbandoned', taskId: 'play-a-song', reason: 'cancelled' },
  survey: {
    ...aStamp(),
    kind: 'survey',
    survey: { surveyKind: 'seq', taskId: 'play-a-song', answer: 6, answeredAtMs: START_WALL_MS },
  },
  export: {
    ...aStamp(),
    kind: 'export',
    fileName: 'lyra-telemetry.json',
    characters: 900,
    itemCount: 12,
  },
};

/**
 * A record that satisfies the *record* half of every task's predicate: a purchase the tester made
 * inside the task's window, and a finished run.
 *
 * Used by the inert-kinds walk, so that a task declining an event is the **event's** fault rather
 * than a missing record.
 */
function fertileRecord(): TelemetryRecord {
  const purchased = appendEvent(
    aRecord(),
    aTap(KIT_CONTROLS.purchase, 'Neon', undefined, START_AT_MS + 500),
  );
  return withRun(purchased, aRunEntry());
}

/**
 * The evidence one task completes on, and a record that carries the rest of it.
 *
 * Each entry is built from the exported constants (`KIT_CONTROLS`, `KIT_NOTE_SPEED_TARGET`) rather
 * than from literals, so a change to the contract flows through this file instead of leaving a test
 * that asserts yesterday's strings.
 */
function evidenceFor(id: KitTaskId): {
  readonly event: TelemetryEvent;
  readonly record: TelemetryRecord;
} {
  switch (id) {
    case 'play-a-song':
      return { event: aRun('cleared'), record: aRecord() };
    case 'note-speed':
      return {
        event: aSettingChange('noteSpeed', NOTE_SPEED_DEFAULT, KIT_NOTE_SPEED_TARGET),
        record: aRecord(),
      };
    case 'buy-and-equip':
      return {
        event: aTap(KIT_CONTROLS.equip, 'Neon'),
        record: appendEvent(
          aRecord(),
          aTap(KIT_CONTROLS.purchase, 'Neon', undefined, START_AT_MS + 500),
        ),
      };
    case 'find-last-score':
      return {
        event: aTap(KIT_CONTROLS.profileSheet, KIT_PROFILE_SHEET_LABEL),
        record: withRun(aRecord(), aRunEntry()),
      };
  }
}

/** Start `id` at the default stamp and hand it one event — the shape every test below uses. */
function observeOn(
  id: KitTaskId,
  event: TelemetryEvent,
  record: TelemetryRecord,
  stamp: KitStamp = aStamp(),
): ObserveOutcome {
  const started = startTask(id, stamp, null);
  assert.ok(started.ok, `startTask(${id}) was refused: ${started.ok ? '' : started.reason}`);
  return observe(event, started.run, record);
}

/** Whether `id` would complete on this event — the assertion's one-word form. */
function completes(id: KitTaskId, event: TelemetryEvent, record: TelemetryRecord): boolean {
  return observeOn(id, event, record).completed;
}

/* -------------------------------------------------------------------------- */
/* The table                                                                  */
/* -------------------------------------------------------------------------- */

describe('the four tasks', () => {
  test('there are exactly four, with unique ids, in the order the panel draws them', () => {
    // "Exactly four" is §3.7's number and milestone 5 draws `KIT_TASKS` rather than a list of its
    // own, so a fifth task added here is a fifth panel row rather than a hidden one — and this is
    // where the count is a decision rather than an accident.
    assert.equal(KIT_TASKS.length, 4);
    const ids = KIT_TASKS.map(task => task.id);
    assert.deepEqual(ids, ['play-a-song', 'note-speed', 'buy-and-equip', 'find-last-score']);
    assert.equal(new Set(ids).size, ids.length, 'two tasks share an id; `withTask` would collide');
  });

  test('every task has words to draw and a route to point at', () => {
    // The panel (milestone 5) draws `title` and `instruction` from here instead of retyping them,
    // so an empty one is a blank row on a screen no gate in this milestone renders.
    for (const task of KIT_TASKS) {
      assert.ok(task.title.length > 0, `${task.id} has no title`);
      assert.ok(task.instruction.length > 0, `${task.id} has no instruction`);
      assert.ok(task.target.startsWith('/'), `${task.id}'s target is not a pathname`);
      assert.ok(task.id.length > 0, 'a task has an empty id');
    }
  });

  test('the target is panel metadata and is not a completion condition', () => {
    // Task 1's `run` event is appended at the `app/game.tsx` handoff, where the screen is `/game`,
    // not the task's `/results` target. If `target` were also a condition, task 1 could never
    // complete — which is the deviation from "reaching the target screen auto-presents" that the
    // module header states.
    const reachingResults = ONE_OF_EACH.screenView;
    for (const task of KIT_TASKS) {
      assert.equal(
        completes(task.id, reachingResults, fertileRecord()),
        false,
        `${task.id} completed on a screen view alone`,
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Own evidence, and only its own                                             */
/* -------------------------------------------------------------------------- */

describe('each task completes on its own evidence', () => {
  test('the cross-product: four tasks × four pieces of evidence, one completion each', () => {
    // The sweep is the assertion. A predicate that reads the record loosely (task 3 completing on
    // any tap once a purchase exists, task 4 completing on any sheet) passes a per-task test and
    // fails this one, because it is handed the other three tasks' evidence and must decline it.
    for (const owner of KIT_TASKS) {
      const { event, record } = evidenceFor(owner.id);
      for (const candidate of KIT_TASKS) {
        assert.equal(
          completes(candidate.id, event, record),
          candidate.id === owner.id,
          candidate.id === owner.id
            ? `${candidate.id} did not complete on its own evidence`
            : `${candidate.id} completed on ${owner.id}'s evidence (${event.kind})`,
        );
      }
    }
  });

  test('task 1 completes on a cleared run and on a failed one, and not on a quit', () => {
    // `failed` counts: the tester played the song to the end and the Results card is the evidence.
    // `quit` is the one outcome that means they left mid-song, which is what "start to finish"
    // excludes and the only part of it events can prove.
    assert.equal(completes('play-a-song', aRun('cleared'), aRecord()), true);
    assert.equal(completes('play-a-song', aRun('failed'), aRecord()), true);
    assert.equal(completes('play-a-song', aRun('quit'), aRecord()), false);
  });

  test('task 2 completes on the value, and not one step either side of it', () => {
    assert.equal(
      completes(
        'note-speed',
        aSettingChange('noteSpeed', NOTE_SPEED_DEFAULT, KIT_NOTE_SPEED_TARGET),
        aRecord(),
      ),
      true,
    );
    for (const offBy of [-NOTE_SPEED_STEP, NOTE_SPEED_STEP]) {
      const near = KIT_NOTE_SPEED_TARGET + offBy;
      assert.equal(
        completes('note-speed', aSettingChange('noteSpeed', KIT_NOTE_SPEED_TARGET, near), aRecord()),
        false,
        `task 2 completed at ${near}, which is not ${KIT_NOTE_SPEED_TARGET}`,
      );
    }
  });

  test('task 2 reads `to`, not `from`, and not another row', () => {
    // A tester stepping *down* from 12.1 has not set the speed to 12.0; the value they left the row
    // at is what matters. And 12 is a number on two rows — the offset row also reaches it.
    assert.equal(
      completes('note-speed', aSettingChange('noteSpeed', KIT_NOTE_SPEED_TARGET, 12.1), aRecord()),
      false,
      'task 2 completed on an event whose `from` was the target',
    );
    assert.equal(
      completes('note-speed', aSettingChange('offsetMs', 11, KIT_NOTE_SPEED_TARGET), aRecord()),
      false,
      'task 2 completed on the offset row',
    );
    assert.equal(
      completes(
        'note-speed',
        aSettingChange('balance' as unknown as SettingKey, 11, KIT_NOTE_SPEED_TARGET),
        aRecord(),
      ),
      false,
      'task 2 completed on a row that does not exist',
    );
  });

  test('task 3 needs a purchase inside the run, then an accepted equip', () => {
    const bought = appendEvent(
      aRecord(),
      aTap(KIT_CONTROLS.purchase, 'Neon', undefined, START_AT_MS + 500),
    );
    assert.equal(completes('buy-and-equip', aTap(KIT_CONTROLS.equip, 'Neon'), bought), true);
    // Equip alone: a tester who already owned the skin equips it and has not bought anything.
    assert.equal(completes('buy-and-equip', aTap(KIT_CONTROLS.equip, 'Neon'), aRecord()), false);
    // Any other press is not the equip.
    assert.equal(completes('buy-and-equip', aTap('back', 'Back'), bought), false);
    // An equip that was **refused** did not equip: `not-owned` is the refusal `equip` returns.
    assert.equal(
      completes('buy-and-equip', aTap(KIT_CONTROLS.equip, 'Neon', 'not-owned'), bought),
      false,
      'a refused equip completed task 3',
    );
  });

  test('task 3 does not accept an `already-owned` purchase (phase risk 5)', () => {
    // The tester may begin from a restored save that owns both skins. The purchase tap exists, is
    // refused `already-owned`, and the task must not complete — otherwise the timer runs on a task
    // that looks done on screen.
    const refused = appendEvent(
      aRecord(),
      aTap(KIT_CONTROLS.purchase, 'Neon', 'already-owned', START_AT_MS + 500),
    );
    assert.equal(completes('buy-and-equip', aTap(KIT_CONTROLS.equip, 'Neon'), refused), false);
  });

  test('task 3 does not accept a purchase made before the task started', () => {
    // The run-scoped slice, and the reason `observe` hands `done` a filtered record: without it, a
    // purchase from twenty minutes ago completes the task on the very first equip press.
    const beforeStart = appendEvent(
      aRecord(),
      aTap(KIT_CONTROLS.purchase, 'Neon', undefined, START_AT_MS - 1),
    );
    assert.equal(
      completes('buy-and-equip', aTap(KIT_CONTROLS.equip, 'Neon'), beforeStart),
      false,
      'a purchase made before `startTask` completed task 3',
    );
    // One millisecond later — inside the window — and the same equip does complete it. The two
    // assertions together are the slice: the difference is the start stamp, not the events.
    const afterStart = appendEvent(
      aRecord(),
      aTap(KIT_CONTROLS.purchase, 'Neon', undefined, START_AT_MS),
    );
    assert.equal(
      completes('buy-and-equip', aTap(KIT_CONTROLS.equip, 'Neon'), afterStart),
      true,
      'a purchase in the run\'s own first millisecond did not count',
    );
  });

  test('task 4 needs the profile sheet, and a run for the sheet to have a score in', () => {
    const withScore = withRun(aRecord(), aRunEntry());
    assert.equal(
      completes('find-last-score', aTap(KIT_CONTROLS.profileSheet, KIT_PROFILE_SHEET_LABEL), withScore),
      true,
    );
    // No run: the sheet opens and has nothing to show, so the task is not done.
    assert.equal(
      completes('find-last-score', aTap(KIT_CONTROLS.profileSheet, KIT_PROFILE_SHEET_LABEL), aRecord()),
      false,
      'task 4 completed with no run in the record',
    );
    // Another sheet: the shop sheet is not the profile sheet.
    assert.equal(
      completes('find-last-score', aTap(KIT_CONTROLS.profileSheet, 'shop'), withScore),
      false,
      'task 4 completed on a sheet that is not the profile one',
    );
    // The label without the control: a `profile` label on some other control is not the sheet.
    assert.equal(
      completes('find-last-score', aTap('row', KIT_PROFILE_SHEET_LABEL), withScore),
      false,
      'task 4 completed on any tap labelled `profile`',
    );
  });
});

describe('nothing else completes anything', () => {
  test('walking EVENT_KINDS, no event kind completes a task on its neutral payload', () => {
    // Walked from the tuple rather than listed, so an eleventh kind added to the record format is
    // covered here without this file being edited. The record satisfies every task's record half,
    // so a failure is the event's: only the kind, the control and the value decide.
    assert.equal(EVENT_KINDS.length, 10, 'the record format changed; re-read this walk');
    const record = fertileRecord();
    for (const kind of EVENT_KINDS) {
      const event = ONE_OF_EACH[kind];
      for (const task of KIT_TASKS) {
        assert.equal(
          completes(task.id, event, record),
          false,
          `${task.id} completed on a neutral ${kind} event`,
        );
      }
    }
  });

  test('the kit\'s own bookkeeping events complete nothing', () => {
    // A `taskStart`/`taskDone`/`taskAbandoned` is the machine's own output. A predicate that read
    // them would complete the next task from the previous one's event — and the panel appends
    // `taskDone` immediately before pushing the SEQ, on the same screen.
    for (const kind of ['taskStart', 'taskDone', 'taskAbandoned'] as const) {
      for (const task of KIT_TASKS) {
        assert.equal(
          completes(task.id, ONE_OF_EACH[kind], fertileRecord()),
          false,
          `${task.id} completed on ${kind}`,
        );
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Task 2's reachability, by the real stepper                                 */
/* -------------------------------------------------------------------------- */

describe('task 2 is reachable by the settings screen\'s own stepper', () => {
  test('ten presses of `+` land on the target exactly, and that value completes the task', () => {
    // Risk 4 in this phase is "12.0 may be unreachable in practice". The honest answer is not a
    // constant comparison — it is driving `bumpSetting` (the function the Stepper row actually
    // calls) from `initialSettings()` and reporting the press count. If `0.1` accumulation left
    // dust, `roundToStep` would have to be the thing that is broken, and this fails.
    const start = initialSettings();
    let current = start;
    let presses = 0;
    const limit = 1_000;
    while (
      Math.abs(current.noteSpeed - KIT_NOTE_SPEED_TARGET) >= KIT_NOTE_SPEED_TOLERANCE &&
      presses < limit
    ) {
      const before = current.noteSpeed;
      const next = bumpSetting(current, 'noteSpeed', 1);
      assert.notEqual(
        next,
        before,
        `the + stepper stopped at ${before} and never reaches ${KIT_NOTE_SPEED_TARGET}`,
      );
      current = { ...current, noteSpeed: next };
      presses += 1;
    }

    assert.ok(
      Math.abs(current.noteSpeed - KIT_NOTE_SPEED_TARGET) < KIT_NOTE_SPEED_TOLERANCE,
      `task 2's target is unreachable: ${presses} presses reached ${current.noteSpeed}`,
    );
    // `11.0 → 12.0` in 0.1 steps is ten presses, and the number is written as arithmetic over the
    // defaults rather than as `10`, so a changed default makes this fail loudly instead of
    // describing a screenshot nobody has.
    const expectedPresses = Math.round(
      (KIT_NOTE_SPEED_TARGET - NOTE_SPEED_DEFAULT) / NOTE_SPEED_STEP,
    );
    assert.equal(
      presses,
      expectedPresses,
      `task 2 took ${presses} presses, not the ${expectedPresses} the defaults imply`,
    );

    // And the value the real stepper produced is the one that completes the task — the link
    // between this fixture and the predicate, rather than two independently pleasing numbers.
    const event = aSettingChange('noteSpeed', start.noteSpeed, current.noteSpeed);
    assert.equal(completes('note-speed', event, aRecord()), true);
  });
});

/* -------------------------------------------------------------------------- */
/* startTask                                                                  */
/* -------------------------------------------------------------------------- */

describe('startTask', () => {
  test('an unknown id is a named refusal, not a throw', () => {
    // The id arrives from a route parameter in milestone 5; a mistyped one must answer rather than
    // red-box a Settings screen.
    const outcome = startTask('play-a-song ', aStamp(), null);
    assert.deepEqual(outcome, { ok: false, reason: 'unknown-task' });
  });

  test('a second start while one is running is a named refusal', () => {
    // The active run is an **argument** precisely so this refusal can exist in a pure module.
    const running: KitRun = { taskId: 'note-speed', startedAt: aStamp(), presented: false };
    assert.deepEqual(startTask('play-a-song', aStamp(), running), {
      ok: false,
      reason: 'already-running',
    });
    // `already-running` is checked before the id: with a task live there is no *Start task* button,
    // so the caller's state is the more surprising of the two problems.
    assert.deepEqual(startTask('no-such-task', aStamp(), running), {
      ok: false,
      reason: 'already-running',
    });
  });

  test('a start carries the stamp into both the run and its taskStart event', () => {
    const stamp = aStamp({ atMs: 4_321, wallMs: START_WALL_MS + 4_321, screen: '/settings' });
    const outcome = startTask('buy-and-equip', stamp, null);
    assert.ok(outcome.ok, 'a start on an idle kit was refused');
    assert.deepEqual(outcome.run, {
      taskId: 'buy-and-equip',
      startedAt: stamp,
      presented: false,
    });
    // The event and the run's stamp are the **same** three numbers, so a `taskStart` and the timing
    // it begins cannot disagree by a millisecond.
    assert.deepEqual(outcome.event, { ...stamp, kind: 'taskStart', taskId: 'buy-and-equip' });
  });
});

/* -------------------------------------------------------------------------- */
/* observe, once                                                              */
/* -------------------------------------------------------------------------- */

describe('observe completes a task exactly once', () => {
  test('the same event delivered twice completes once and costs nothing after that', () => {
    // React 19 double-invokes development effects, so this is the app's real path rather than a
    // hypothetical. `presented` is the one-shot mark, and `appendEvent`'s identity rule then turns
    // the second delivery into no write at all (`record.ts`).
    const event = aSettingChange('noteSpeed', NOTE_SPEED_DEFAULT, KIT_NOTE_SPEED_TARGET);
    const started = startTask('note-speed', aStamp(), null);
    assert.ok(started.ok);

    const first = observe(event, started.run, aRecord());
    assert.equal(first.completed, true);
    assert.equal(first.run.presented, true);
    assert.deepEqual(first.run.completedAt, {
      atMs: event.atMs,
      wallMs: event.wallMs,
      screen: event.screen,
    });

    const second = observe(event, first.run, aRecord());
    assert.equal(second.completed, false, 'the same event completed the task twice');
    assert.equal(second.run, first.run, 'a delivery that changed nothing rebuilt the run');

    // A different event after the completion is also quiet: the SEQ has been pushed.
    const third = observe(aRun('cleared'), first.run, aRecord());
    assert.equal(third.completed, false);
  });

  test('a run whose task id is not in the table observes nothing rather than throwing', () => {
    // A run carried over from a build that had a fifth task (or a mistyped id) must still let the
    // panel draw. `observe` is on the pathname path; a throw there is a red screen.
    const orphan: KitRun = { taskId: 'not-a-kit-task', startedAt: aStamp(), presented: false };
    assert.deepEqual(observe(aRun('cleared'), orphan, aRecord()), {
      run: orphan,
      completed: false,
    });
  });

  test('a completion reports the clock of the event that completed it', () => {
    const event = aSettingChange('noteSpeed', 11, KIT_NOTE_SPEED_TARGET, START_AT_MS + ELAPSED_MS);
    const outcome = observeOn('note-speed', event, aRecord());
    assert.ok(outcome.completed);
    assert.ok(outcome.run.completedAt);
    assert.equal(outcome.run.completedAt.atMs, START_AT_MS + ELAPSED_MS);
  });
});

/* -------------------------------------------------------------------------- */
/* completeRun and the elapsed arithmetic                                     */
/* -------------------------------------------------------------------------- */

describe('completeRun', () => {
  test('a run that never observed a completion has no timing, rather than a fabricated one', () => {
    const started = startTask('play-a-song', aStamp(), null);
    assert.ok(started.ok);
    assert.equal(completeRun(started.run), null);
    // Nor after a run was abandoned: `abandonRun` is the timing for that, and an entry with
    // `awaiting-seq` would ask a SEQ question about a task nobody finished.
    const abandoned = abandonRun(started.run, aStamp({ atMs: START_AT_MS + 500 }));
    assert.ok(abandoned !== null);
    assert.equal(completeRun(started.run), null);
  });

  test('the entry is a TaskEntry the document accepts, and the event names the task', () => {
    const event = aSettingChange('noteSpeed', 11, KIT_NOTE_SPEED_TARGET, START_AT_MS + ELAPSED_MS);
    const outcome = observeOn('note-speed', event, aRecord());
    assert.ok(outcome.completed);
    const timing = completeRun(outcome.run);
    assert.ok(timing !== null, 'a completed run produced no timing');

    assert.deepEqual(timing.entry, {
      taskId: 'note-speed',
      startedAtMs: START_AT_MS,
      completedAtMs: START_AT_MS + ELAPSED_MS,
      elapsedMs: ELAPSED_MS,
      elapsedWallMs: ELAPSED_MS,
      clockWentBackwards: false,
      outcome: 'awaiting-seq',
    });
    // `awaiting-seq`, never `completed`: decision 7 writes this timing when the SEQ question is
    // asked and updates the same entry to `answered` when it is answered, so a `completed` here
    // would be a vocabulary member with no meaning. The `taskDone` event is what marks the moment.
    assert.equal(timing.entry.outcome, 'awaiting-seq');
    assert.equal(timing.event.kind, 'taskDone');
    assert.equal(timing.event.taskId, 'note-speed');

    // The round trip through the landed parser: a timing that merely *looks* like a `TaskEntry`
    // would serialise and be refused at launch. This is the claim that it is one.
    const stored = parseRecord(serializeRecord(withTask(aRecord(), timing.entry)));
    assert.equal(stored.ok, true, 'parseRecord refused the record holding the task entry');
    assert.ok(stored.ok);
    assert.deepEqual(stored.record.tasks, [timing.entry]);
  });

  test('calling it twice yields the identical entry', () => {
    // The panel rebuilds its readout on every render; a timing that changed per call would make the
    // elapsed seconds tick while nothing happened.
    const outcome = observeOn('play-a-song', aRun('cleared'), aRecord());
    assert.ok(outcome.completed);
    const first = completeRun(outcome.run);
    const second = completeRun(outcome.run);
    assert.ok(first !== null && second !== null);
    assert.deepEqual(first.entry, second.entry);
  });
});

describe('elapsedBetween', () => {
  test('is `atMs` subtraction, exactly', () => {
    // Two stamps whose **wall** clock did not move at all: the monotonic span is still the whole
    // minute and one second, which is the claim that the duration comes from `atMs` and from
    // nothing else.
    const start = aStamp({ atMs: 0, wallMs: 10_000 });
    const clock = elapsedBetween(start, aStamp({ atMs: ELAPSED_MS, wallMs: 10_000 }));
    assert.deepEqual(clock, {
      elapsedMs: ELAPSED_MS,
      elapsedWallMs: 0,
      clockWentBackwards: false,
    });
  });

  test('a monotonic clock that stepped back reports 0 ms and says so', () => {
    // The regression case a wall clock alone cannot detect: the task's number is never negative,
    // and `clockWentBackwards` is the honest part — a 0 ms task that claims otherwise would be a
    // silent lie in the export.
    const clock = elapsedBetween(
      aStamp({ atMs: 5_000, wallMs: 10_000 }),
      aStamp({ atMs: 4_000, wallMs: 11_000 }),
    );
    assert.equal(clock.elapsedMs, 0);
    assert.equal(clock.clockWentBackwards, true);
    // The wall span advanced, so it is reported, and the flag stays about the monotonic clock.
    assert.equal(clock.elapsedWallMs, 1_000);
  });

  test('a wall clock that stepped back is clamped without raising the flag', () => {
    // `record.ts` attributes the flag to the monotonic clock only, because that is the clock a
    // duration is made of. A device re-syncing its timezone mid-task is not a broken timer, but the
    // wall span is still clamped: a negative duration is not a duration.
    const clock = elapsedBetween(
      aStamp({ atMs: 5_000, wallMs: 10_000 }),
      aStamp({ atMs: 6_000, wallMs: 9_000 }),
    );
    assert.equal(clock.elapsedMs, 1_000);
    assert.equal(clock.elapsedWallMs, 0);
    assert.equal(clock.clockWentBackwards, false);
  });

  test('a device sleep is a wall span longer than the monotonic one', () => {
    // The suspended-app case: `performance.now()` stops, `Date.now()` does not, and both numbers are
    // reported so the schema can say which is which.
    const clock = elapsedBetween(
      aStamp({ atMs: 1_000, wallMs: 10_000 }),
      aStamp({ atMs: 2_000, wallMs: 10_000 + 30 * 60_000 }),
    );
    assert.equal(clock.elapsedMs, 1_000);
    assert.equal(clock.elapsedWallMs, 30 * 60_000);
    assert.equal(clock.clockWentBackwards, false);
  });
});

/* -------------------------------------------------------------------------- */
/* abandonRun — the UI-error signal                                           */
/* -------------------------------------------------------------------------- */

describe('abandonRun', () => {
  test('produces an abandoned entry with its reason and the elapsed time', () => {
    const started = startTask('buy-and-equip', aStamp(), null);
    assert.ok(started.ok);
    const timing = abandonRun(started.run, aStamp({ atMs: START_AT_MS + 12_000 }));
    assert.ok(timing !== null, 'a running task could not be abandoned');

    assert.equal(timing.entry.outcome, 'abandoned');
    assert.equal(timing.entry.reason, KIT_ABANDON_REASON);
    assert.equal(timing.entry.elapsedMs, 12_000);
    assert.equal(timing.entry.completedAtMs, START_AT_MS + 12_000);
    assert.equal(timing.event.kind, 'taskAbandoned');
    assert.equal(timing.event.reason, KIT_ABANDON_REASON);
    assert.equal(timing.event.taskId, 'buy-and-equip');
  });

  test('the reason is one the record format names, and this module is its only producer', () => {
    // `record.ts` reserves `'cancelled'` for `abandonRun` and derives the other five from return
    // values the app already produces. The tuple membership is the tie between the two files.
    assert.ok(
      (REFUSAL_KINDS as readonly string[]).includes(KIT_ABANDON_REASON),
      `${KIT_ABANDON_REASON} is not a refusal the record format names`,
    );
  });

  test('a reason of the caller\'s own is carried through', () => {
    const started = startTask('play-a-song', aStamp(), null);
    assert.ok(started.ok);
    const timing = abandonRun(started.run, aStamp({ atMs: START_AT_MS }), 'unknown-item');
    assert.ok(timing !== null);
    assert.equal(timing.entry.reason, 'unknown-item');
    assert.equal(timing.event.reason, 'unknown-item');
  });

  test('a completed run cannot be abandoned, or the SEQ response would be lost', () => {
    // `withTask` upserts by `taskId`, so an `abandoned` entry would **replace** the `awaiting-seq`
    // (or `answered`) one — deleting a delivered SEQ response from the deliverable. `null` is the
    // refusal.
    const outcome = observeOn('note-speed', aSettingChange('noteSpeed', 11, 12), aRecord());
    assert.ok(outcome.completed);
    assert.equal(abandonRun(outcome.run, aStamp({ atMs: START_AT_MS + 1 })), null);
  });
});

/* -------------------------------------------------------------------------- */
/* The control contract                                                       */
/* -------------------------------------------------------------------------- */

describe('the control strings are milestone 3\'s contract, defined here', () => {
  test('the three controls are distinct and non-empty', () => {
    // Milestone 3's instrumentation imports these rather than retyping them; a collision (two
    // controls with one name) would make the shop's purchase complete task 4's equip, and nothing in
    // this milestone's gate could see it on a phone.
    const values = Object.values(KIT_CONTROLS);
    assert.equal(new Set(values).size, values.length, 'two KIT_CONTROLS share a string');
    for (const value of values) {
      assert.ok(value.length > 0, 'a KIT_CONTROL is the empty string');
    }
    assert.ok(KIT_PROFILE_SHEET_LABEL.length > 0);
  });

  test('a stamp is what an event carries: atMs, wallMs and screen', () => {
    // `KitStamp` is a structural twin of `record.ts`'s private `EventBase`, and `typecheck` is the
    // assertion — the assignment below fails to compile if the two drift. The runtime half is that
    // all three fields reach the entry, which the `completeRun` fixture asserts.
    const stamp: KitStamp = aStamp();
    assert.deepEqual(Object.keys(stamp).sort(), ['atMs', 'screen', 'wallMs']);
    assert.equal(stamp.screen, screenOf('/settings'));
  });
});

/* -------------------------------------------------------------------------- */
/* The source scan — the claims that would otherwise rot                      */
/* -------------------------------------------------------------------------- */

const TELEMETRY_DIRECTORY = fileURLToPath(new URL('.', import.meta.url));

/** A file's live code: block comments, then line comments, removed (`logSession.test.ts`'s idiom). */
function stripComments(source: string): string {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, '\n');
  return withoutBlocks
    .split('\n')
    .map(line => {
      const index = line.indexOf('//');
      return index === -1 ? line : line.slice(0, index);
    })
    .join('\n');
}

function sourceOf(file: string): string {
  return readFileSync(`${TELEMETRY_DIRECTORY}${file}`, 'utf8');
}

describe('testKit.ts is a pure module', () => {
  test('it reads no clock — the seam injects both', () => {
    // Decision 5: every event's `atMs` comes from the emitting seam. A `performance.now()` or a
    // `Date.now()` here would make the state machine a third clock beside the two it carries, and
    // the entry and the event could then disagree about when the task ended.
    const live = stripComments(sourceOf('testKit.ts'));
    assert.ok(live.length > 3_000, 'testKit.ts stripped to nothing — stripper broken?');
    assert.ok(!/performance\s*\.\s*now/.test(live), 'testKit.ts reads performance.now()');
    assert.ok(!/Date\s*\.\s*now\s*\(/.test(live), 'testKit.ts reads the wall clock');
  });

  test('it imports nothing from the device, and nothing but record.ts from the app', () => {
    // The same scan `logSession.test.ts` runs for its own directory. The second half is this
    // milestone's own rule: the state machine's **only** app dependency is the record format, so a
    // `store.ts`/`TelemetryHost`/settings import cannot quietly make it untestable — the panel
    // passes it what it needs.
    const source = sourceOf('testKit.ts');
    const specifiers = Array.from(source.matchAll(/^import\s[\s\S]+?from\s+'([^']+)';$/gm)).map(
      match => match[1],
    );
    assert.ok(specifiers.length > 0, "testKit.ts's imports could not be read — scan broken?");
    for (const specifier of specifiers) {
      assert.ok(
        !/^(react|react-native|@shopify\/react-native-skia|expo-|@react-native)/.test(specifier),
        `testKit.ts imports ${specifier}; it must stay importable by node --test`,
      );
      assert.ok(!/assets\/registry/.test(specifier), `testKit.ts reaches the asset registry`);
      assert.equal(
        specifier,
        './record',
        `testKit.ts imports ${specifier}; its only app dependency is the record format`,
      );
    }
  });

  test('it names the four tasks the panel draws and no fifth', () => {
    // The table is data, so the count is cheap to state here as a second reading of it — a task
    // appended to `KIT_TASKS` without a panel row would otherwise be invisible until the device pass.
    const live = stripComments(sourceOf('testKit.ts'));
    const ids = Array.from(live.matchAll(/^\s{4}id: '([^']+)',$/gm)).map(match => match[1]);
    assert.deepEqual(ids, KIT_TASKS.map(task => task.id));
  });
});
