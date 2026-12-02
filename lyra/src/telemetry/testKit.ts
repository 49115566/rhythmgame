/**
 * The Test Kit's state machine — phase 8, milestone 4.
 *
 * Four tasks (`KIT_TASKS`), one run at a time, and the arithmetic that turns two stamps into a
 * `TaskEntry`. It is **pure**: no clock read, no storage, no React, no React Native, no Skia. The
 * panel (milestone 5) holds the active `KitRun` in component state and the host (milestone 5's
 * `TelemetryHost` dispatch) hands it each event; this file decides. That is why every rule below is
 * a `tsx --test` assertion rather than a device pass.
 *
 * # Four deviations from the plan's sketch, each forced by code that had already landed
 *
 * Decision 4 sketches `startTask(id, nowMs)` / `observe(event, run, record)` /
 * `completeRun(run, nowMs)`. `record.ts`'s `TaskEntry` asks for more than one number, so three of
 * those signatures change and one field changes meaning:
 *
 * 1. **Two clocks, not `nowMs`.** A `TaskEntry` carries `elapsedWallMs` and `clockWentBackwards`
 *    beside `elapsedMs` (`record.ts:191–206`), so a start is a `KitStamp` — `atMs`, `wallMs`,
 *    `screen` — exactly the three fields every event already carries. One `nowMs` cannot fill the
 *    entry, and inventing a second clock inside a pure module is the thing `logSession.test.ts`
 *    forbids in this directory by scan.
 * 2. **`startTask` takes the active run.** `'already-running'` is a refusal a pure module can only
 *    return if the caller says what is running; a module that held the active run itself would be
 *    stateful, and phase risk 12 keeps a half-finished task out of `state/store.ts` so a relaunch
 *    cannot resume one.
 * 3. **Tasks 3 and 4 complete on `tap` events.** The plan's table names an `equipped` event and a
 *    `sheetOpened` event; `record.ts`'s `EVENT_KINDS` has neither, and `record.ts:50–58` already
 *    settles the question — "Milestone 4's task-3 predicate is therefore
 *    `event.refusal === undefined`". Milestone 3's own text agrees (`tap{control:'sheet',
 *    label:'profile'}`). Adding a dedicated kind would edit milestone 1's format, `parseRecord`'s
 *    validator and milestone 8's schema gate, which is not this milestone's file.
 * 4. **`target` is panel metadata, not a completion condition.** "Reaching the target screen
 *    auto-presents" is the panel's *hint*; completion is `done`. Task 1's `run` event is appended at
 *    the `app/game.tsx` handoff, where `screen` is `/game`, so a pathname test would make the first
 *    task uncompletable. The predicate reads the event, and `target` is the route the panel points
 *    at.
 *
 * Two smaller departures, both refusals rather than sketches: `completeRun` returns `null` for a run
 * that never completed (there is no completing stamp to subtract from), and `abandonRun` returns
 * `null` for a run that already completed — `withTask` upserts by `taskId`, so abandoning a finished
 * task would **replace** an `awaiting-seq` or `answered` timing and lose a delivered SEQ response.
 * The sketch had no second argument to check that against.
 *
 * # The cross-milestone contract, in one place
 *
 * Tasks 3 and 4 complete on `tap.control` strings that **milestone 3** assigns, and milestone 3 does
 * not exist yet. So the strings are exported here — `KIT_CONTROLS` and `KIT_PROFILE_SHEET_LABEL` —
 * and milestone 3's instrumentation must import them rather than retype them. This is the seam a
 * gate cannot prove: if `app/shop.tsx` emits `control:'buy'`, task 3 silently never completes, and
 * only the milestone 5 device pass catches it. Naming them in one exported object is what makes
 * "which strings" a question with one answer.
 *
 * # `observe` is handed the record **before** the event is appended
 *
 * The contract, because a two-event task needs it. "Buy, then equip" is two events and `done` gets no
 * run, so `observe` hands `done` a **run-scoped view**: `events` sliced from `run.startedAt.atMs`,
 * with `runs`/`surveys`/`tasks` whole. Task 4 wants the whole record ("your last play", whenever it
 * was); task 3 must not be satisfied by a purchase made before the task started, which is risk 5's
 * mirror image — the tester buys a skin, starts the task, equips, and the timer stops for a task they
 * did not do.
 *
 * The host appends the event **after** `observe` returns, so a predicate never has to exclude itself
 * by identity. A caller that passes the post-append record does no harm to these four predicates —
 * the newest event cannot satisfy task 3's purchase half — but the discipline is stated here because
 * it is the one thing a later caller can get wrong silently.
 *
 * The slice uses `atMs`, so a monotonic clock that stepped **backwards** mid-task can exclude an
 * event from the view. That is bounded by the same clamp the timings carry and reported as
 * `clockWentBackwards`; a backwards step is a broken device, not a case worth a second index.
 *
 * # `awaiting-seq`, never `completed`
 *
 * `completeRun` writes `outcome: 'awaiting-seq'`, because decision 7 writes the timing when the
 * target is reached and updates the same entry to `'answered'` when the SEQ response lands. A
 * `'completed'` written here would be a vocabulary member with a producer and no meaning — the modal
 * has not asked yet.
 *
 * # What the panel does with the returned run
 *
 * `observe` returns a **new run** with `presented: true` on the completion it reports, and
 * `completed: false` for every later delivery of the same event. The caller must store the returned
 * run *before* pushing the SEQ screen: that is the same one-shot discipline
 * `sessionStore.take()` documents, it is what makes React 19's development double-invoke harmless,
 * and it is what lets `appendEvent`'s identity rule (`record.ts:527–528`) turn the second delivery
 * into zero writes.
 */

import type {
  RefusalKind,
  TaskAbandonedEvent,
  TaskDoneEvent,
  TaskEntry,
  TaskStartEvent,
  TelemetryEvent,
  TelemetryRecord,
} from './record';

/* -------------------------------------------------------------------------- */
/* The constants                                                              */
/* -------------------------------------------------------------------------- */

/**
 * The three fields of a `KitStamp` are exactly what every event already carries.
 *
 * A structural twin of `record.ts`'s private `EventBase`, declared here rather than exported from
 * there because `EventBase` is not exported and exporting it would edit milestone 1's file for this
 * milestone's convenience. The twin is not a second spelling to keep in step: `TaskEntry`'s clocks
 * come from event stamps, so a `TelemetryEvent` is assignable to a `KitStamp` — a `tsx --test`
 * assertion states that, and `typecheck` fails the moment the two drift.
 */
export type KitStamp = {
  /** Monotonic ms at the seam. Durations are differences of this. */
  readonly atMs: number;
  /** Wall-clock ms, `Date.now()`. A researcher reads it as a time of day. */
  readonly wallMs: number;
  /** The normalised route key, `screenOf(pathname)`. */
  readonly screen: string;
};

/**
 * The `tap.control` strings that complete tasks 3 and 4 — **the cross-milestone contract**.
 *
 * Milestone 3's instrumentation assigns these; milestone 4 owns the list. `purchase` is a purchase
 * control on a shop item, `equip` an equip control, and `sheet` the Home profile sheet's opener,
 * which milestone 3's text already names as `tap{control:'sheet', label:'profile'}`.
 */
export const KIT_CONTROLS = {
  purchase: 'purchase',
  equip: 'equip',
  profileSheet: 'sheet',
} as const;

/**
 * The profile sheet's `tap.label`, the other half of task 4's evidence.
 *
 * Beside `KIT_CONTROLS` because both halves are milestone 3's to emit: a sheet tap with the right
 * control and the wrong label is a different sheet, and task 4 is about the profile one.
 */
export const KIT_PROFILE_SHEET_LABEL = 'profile';

/**
 * Task 2's target note speed: `12.0`, ten presses up from `NOTE_SPEED_DEFAULT` (`11.0`).
 *
 * `Tuning choice:` the plan's value, kept because the stepper reaches it **exactly** — `roundToStep`
 * does its arithmetic on integers and divides once, so `roundToStep(12, 0.1)` is `12` rather than
 * `12.000000000000002`. `testKit.test.ts` drives the real `bumpSetting` ten times and asserts this
 * value is the one the stepper produces, which is the only honest defence against risk 4. Changing
 * it is this one constant plus the title, which is written from it.
 */
export const KIT_NOTE_SPEED_TARGET = 12;

/**
 * How close a `settingChange.to` must be to the target, in note-speed units.
 *
 * Not zero: a `number | boolean` field from a stored record has been through JSON and a settings
 * write, and an exact `===` on a float is the kind of equality that passes today and fails after an
 * unrelated refactor. `1e-9` is a thousandth of a stepper's last visible decimal — smaller than any
 * value a player can see, larger than the dust `0.1` accumulation would leave.
 */
export const KIT_NOTE_SPEED_TOLERANCE = 1e-9;

/**
 * Why a task was abandoned: the one `REFUSAL_KINDS` member whose only producer is `abandonRun`.
 *
 * `record.ts:126–137` derives five of the six refusals from return values that already exist and
 * reserves `'cancelled'` for this module. The `satisfies` is the tie: a renamed refusal in the
 * record format fails `typecheck` here rather than producing an event the export cannot explain.
 */
export const KIT_ABANDON_REASON = 'cancelled' satisfies RefusalKind;

/* -------------------------------------------------------------------------- */
/* The shapes                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * One task in the panel's list.
 *
 * `done` is total, reads only its two arguments, and never throws: it is called once per event by
 * `observe`, on the app's hot path after every screen change. `title` and `instruction` are the
 * panel's words and live here so the screen (milestone 5) draws them rather than retyping them — a
 * second copy of "Set the note speed to 12.0" is a second place to change the number.
 */
export type KitTask = {
  /** Stable identity: also `TaskEntry.taskId`, so a timing names its task without a second field. */
  readonly id: string;
  /** The panel's row label. */
  readonly title: string;
  /** The pathname the panel's hint points at — metadata only, never a completion condition. */
  readonly target: string;
  /** The panel's live-state line while the task runs. */
  readonly instruction: string;
  readonly done: (event: TelemetryEvent, record: TelemetryRecord) => boolean;
};

/**
 * One attempt at one task: the panel's whole state for the running task.
 *
 * `completedAt` is the **completing event's** stamp, not a second clock read — that is what makes
 * the timing and the event agree by construction rather than by arithmetic. `presented` is the
 * one-shot mark: a run whose SEQ has been pushed returns `completed: false` from every later
 * `observe`, so a React 19 double-invoke costs nothing and a re-delivered event cannot push twice.
 */
export type KitRun = {
  readonly taskId: string;
  readonly startedAt: KitStamp;
  readonly completedAt?: KitStamp;
  readonly presented: boolean;
};

/** Why a start was refused. Both are answerable rather than thrown: the id can come from a route. */
export type KitStartRefusal = 'already-running' | 'unknown-task';

/** The result of *Start task*: the new run and the event to append, or a named refusal. */
export type KitStartOutcome =
  | { readonly ok: true; readonly run: KitRun; readonly event: TaskStartEvent }
  | { readonly ok: false; readonly reason: KitStartRefusal };

/** What one observation found. `completed` is true exactly once per run. */
export type ObserveOutcome = {
  readonly run: KitRun;
  readonly completed: boolean;
};

/**
 * The two things a finished task produces: the document's entry and the event that says so.
 *
 * Both, from one call, because they carry the same stamp and the same clocks — a caller that built
 * the event itself could disagree with the entry by a millisecond. `Event` is a type parameter so
 * `completeRun` returns a `TaskDoneEvent` and `abandonRun` a `TaskAbandonedEvent`, not a union the
 * panel has to narrow.
 */
export type KitTiming<Event extends TaskDoneEvent | TaskAbandonedEvent = TaskDoneEvent> = {
  readonly entry: TaskEntry;
  readonly event: Event;
};

/** Two stamps, as the three clock fields a `TaskEntry` holds. */
export type KitElapsed = {
  /** `end.atMs − start.atMs`, clamped at 0. */
  readonly elapsedMs: number;
  /** `end.wallMs − start.wallMs`, clamped at 0 — the span a device sleep lengthens. */
  readonly elapsedWallMs: number;
  /** `true` when the **monotonic** clock stepped back; `elapsedMs` is then 0. */
  readonly clockWentBackwards: boolean;
};

/* -------------------------------------------------------------------------- */
/* The four tasks                                                             */
/* -------------------------------------------------------------------------- */

/**
 * The four tasks, in the order the panel draws them — the one place they are defined.
 *
 * `project-description.md` §3.7 names the panel, the four tasks and *Start task*; §8's last bullet
 * leaves the tasks themselves open, so they are **one exported table** and changing them is one
 * file. Each `done` reads only its event and the record it is handed, which is what makes
 * "completion" a predicate a test can sweep rather than an effect a device has to show.
 *
 * `as const satisfies` gives each `id` a literal type (so a typo in the panel is a `typecheck`
 * failure) while checking every entry against `KitTask`.
 */
export const KIT_TASKS = [
  {
    id: 'play-a-song',
    title: 'Play a song from start to finish',
    target: '/results',
    instruction: 'Pick a song, play it to the end, and let Results appear.',
    // A **finished** run: `cleared` or `failed` both reach the Results card. `quit` is excluded and
    // that is the whole of "from start to finish" that is checkable from events — a player who
    // leaves mid-song gets a `run` record with `outcome: 'quit'` and has not done the task.
    done: (event: TelemetryEvent): boolean =>
      event.kind === 'run' &&
      (event.result.outcome === 'cleared' || event.result.outcome === 'failed'),
  },
  {
    id: 'note-speed',
    title: `Set the note speed to ${KIT_NOTE_SPEED_TARGET.toFixed(1)}`,
    target: '/settings',
    instruction: `Open Settings and press + on Note Speed until it reads ${KIT_NOTE_SPEED_TARGET.toFixed(1)}.`,
    // The value matters, not the route and not the direction of travel: a tester who overshoots to
    // 12.1 and steps back has still set the speed to 12.0, and the event that says so is the one
    // that lands on the target.
    done: (event: TelemetryEvent): boolean =>
      event.kind === 'settingChange' &&
      event.key === 'noteSpeed' &&
      typeof event.to === 'number' &&
      Math.abs(event.to - KIT_NOTE_SPEED_TARGET) < KIT_NOTE_SPEED_TOLERANCE,
  },
  {
    id: 'buy-and-equip',
    title: 'Buy a skin, then equip it',
    target: '/customization',
    instruction: `Buy a skin in the shop, then equip it in Customization.`,
    // Two events, in order, and the order is the **run-scoped** record's: a purchase before the
    // task started is not this task's purchase. `refusal === undefined` on both halves is
    // `record.ts`'s rule for an accepted press — an `already-owned` purchase is a refusal and must
    // not complete the task (phase risk 5: a restored save that already owns both skins).
    done: (event: TelemetryEvent, record: TelemetryRecord): boolean =>
      event.kind === 'tap' &&
      event.control === KIT_CONTROLS.equip &&
      event.refusal === undefined &&
      record.events.some(
        prior =>
          prior.kind === 'tap' &&
          prior.control === KIT_CONTROLS.purchase &&
          prior.refusal === undefined,
      ),
  },
  {
    id: 'find-last-score',
    title: 'Find the score of your last play',
    target: '/home',
    instruction: 'Open your profile from Home and read the score of your last play.',
    // The tap proves the tester found the panel; `runs.length >= 1` proves there was a score in it.
    // `runs` is the whole record's — "your last play" means this session's finished run, whenever
    // it happened, and the sheet's cross-session `profile.bests` is deliberately not consulted.
    done: (event: TelemetryEvent, record: TelemetryRecord): boolean =>
      event.kind === 'tap' &&
      event.control === KIT_CONTROLS.profileSheet &&
      event.label === KIT_PROFILE_SHEET_LABEL &&
      record.runs.length >= 1,
  },
] as const satisfies readonly KitTask[];

/** The four ids, as a union — a panel route parameter can be narrowed to these rather than `string`. */
export type KitTaskId = (typeof KIT_TASKS)[number]['id'];

/* -------------------------------------------------------------------------- */
/* The clock arithmetic                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Two stamps as a `TaskEntry`'s three clock fields. Exported so the panel and the test compute the
 * same arithmetic, and so the clamp is proved in isolation rather than through a task.
 *
 * `clockWentBackwards` is attributed to the **monotonic** clock only, matching `record.ts:191–206`:
 * `elapsedMs` is the number a task's duration is, and a wall clock can step back for reasons
 * (a timezone-less device re-syncing) that are not a broken monotonic clock. The wall span is
 * clamped for the same reason the monotonic one is — a negative duration is not a duration — but it
 * does not raise the flag.
 */
export function elapsedBetween(start: KitStamp, end: KitStamp): KitElapsed {
  const clockWentBackwards = end.atMs < start.atMs;
  return {
    elapsedMs: clockWentBackwards ? 0 : end.atMs - start.atMs,
    elapsedWallMs: Math.max(0, end.wallMs - start.wallMs),
    clockWentBackwards,
  };
}

/* -------------------------------------------------------------------------- */
/* The transitions                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Start one task. Never throws: a bad id and a task already in progress are both answers.
 *
 * `active` is the run currently in progress, or `null` — the argument that makes `'already-running'`
 * a refusal a **pure** function can return. `'already-running'` is checked **before** the id,
 * because a panel with a task running has no *Start task* button to press: if both are wrong, the
 * caller's state is the more surprising of the two problems.
 *
 * The returned `event` is for the caller to append; this module appends nothing. `startedAt` and the
 * event's two clocks are the **same stamp**, so a timing and its `taskStart` cannot disagree.
 */
export function startTask(
  id: string,
  stamp: KitStamp,
  active: KitRun | null,
): KitStartOutcome {
  if (active !== null) return { ok: false, reason: 'already-running' };
  const task = KIT_TASKS.find(candidate => candidate.id === id);
  if (task === undefined) return { ok: false, reason: 'unknown-task' };
  return {
    ok: true,
    run: { taskId: task.id, startedAt: stamp, presented: false },
    event: { ...stamp, kind: 'taskStart', taskId: task.id },
  };
}

/**
 * Hand one event to the running task. Returns the run to keep and whether this delivery completed it.
 *
 * **The `record` is the record as it was *before* this event was appended.** `done` is handed a
 * view of it whose `events` are sliced from `run.startedAt.atMs`, with `runs`/`surveys`/`tasks`
 * whole; see the header for why both halves of that are load-bearing.
 *
 * Completion is reported **exactly once**: the returned run carries `presented: true`, and every
 * later delivery — of this event or any other — returns `completed: false`. A caller that ignores
 * the returned run and stores its old one will be told "completed" again, which is why the header
 * states the ordering: store the run, then push.
 *
 * A run whose `taskId` is not in the table (a stored run from an older build, a mistyped id)
 * observes nothing rather than throwing: the panel must still draw.
 */
export function observe(
  event: TelemetryEvent,
  run: KitRun,
  record: TelemetryRecord,
): ObserveOutcome {
  if (run.presented) return { run, completed: false };
  const task = KIT_TASKS.find(candidate => candidate.id === run.taskId);
  if (task === undefined) return { run, completed: false };
  if (!task.done(event, runScoped(record, run.startedAt))) {
    return { run, completed: false };
  }
  return {
    run: { ...run, completedAt: stampOf(event), presented: true },
    completed: true,
  };
}

/**
 * The timing for a run that completed, or `null` for a run that has not.
 *
 * No second clock argument, deliberately: the completing event already supplied both clocks, and a
 * second read is a way for the entry and the event it describes to disagree by a millisecond. The
 * `null` is the refusal — a panel that calls this on a running task gets an answer rather than a
 * task with a fabricated duration.
 *
 * `outcome` is `'awaiting-seq'`: decision 7 updates the same entry to `'answered'` when the SEQ
 * response lands, so `'completed'` is not this function's to write.
 */
export function completeRun(run: KitRun): KitTiming<TaskDoneEvent> | null {
  if (run.completedAt === undefined) return null;
  const clock = elapsedBetween(run.startedAt, run.completedAt);
  return {
    entry: entryOf(run, run.completedAt, clock, 'awaiting-seq'),
    event: { ...run.completedAt, kind: 'taskDone', taskId: run.taskId },
  };
}

/**
 * The timing for a run the tester abandoned — the UI-error signal — or `null` if it already
 * finished.
 *
 * A stamp is required here, and that is not an inconsistency with `completeRun`: an abandon has no
 * completing event, so the caller's clock read is the only one there is. `reason` defaults to
 * `'cancelled'`, the one `REFUSAL_KINDS` member this module produces.
 *
 * The `null` is the guard the sketch had no argument to make: `withTask` upserts by `taskId`, so
 * abandoning an already-completed run would **replace** its `awaiting-seq` (or `answered`) entry
 * with an `abandoned` one — silently deleting a delivered SEQ response from the deliverable.
 */
export function abandonRun(
  run: KitRun,
  stamp: KitStamp,
  reason: string = KIT_ABANDON_REASON,
): KitTiming<TaskAbandonedEvent> | null {
  if (run.completedAt !== undefined || run.presented) return null;
  const clock = elapsedBetween(run.startedAt, stamp);
  return {
    entry: { ...entryOf(run, stamp, clock, 'abandoned'), reason },
    event: { ...stamp, kind: 'taskAbandoned', taskId: run.taskId, reason },
  };
}

/* -------------------------------------------------------------------------- */
/* The helpers                                                                */
/* -------------------------------------------------------------------------- */

/**
 * A record whose `events` are only those at or after the task's start, with the three uncapped
 * arrays whole.
 *
 * `>=` rather than `>`: the `taskStart` event and the run's start stamp carry the same `atMs`, and a
 * task whose first action happened in the same millisecond as its start must see it.
 */
function runScoped(record: TelemetryRecord, startedAt: KitStamp): TelemetryRecord {
  return {
    ...record,
    events: record.events.filter(event => event.atMs >= startedAt.atMs),
  };
}

/** The three `KitStamp` fields of an event. A copy, so the stamp cannot alias the event. */
function stampOf(event: TelemetryEvent): KitStamp {
  return { atMs: event.atMs, wallMs: event.wallMs, screen: event.screen };
}

/**
 * The entry both completions share: the run's identity, the clocks, and the outcome either way.
 *
 * One builder rather than two object literals, so `completeRun` and `abandonRun` cannot start
 * disagreeing about which clock field means what. `end` is the stamp that finished the task —
 * the completing event's for a completion, the caller's read for an abandon — and `completedAtMs`
 * is that stamp's monotonic ms in both cases, because `TaskEntry` has one field for "when this task
 * stopped" and a `0` there would be a timestamp thirty years in the past.
 */
function entryOf(
  run: KitRun,
  end: KitStamp,
  clock: KitElapsed,
  outcome: TaskEntry['outcome'],
): TaskEntry {
  return {
    taskId: run.taskId,
    startedAtMs: run.startedAt.atMs,
    completedAtMs: end.atMs,
    elapsedMs: clock.elapsedMs,
    elapsedWallMs: clock.elapsedWallMs,
    clockWentBackwards: clock.clockWentBackwards,
    outcome,
  };
}
