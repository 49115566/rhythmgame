/**
 * The telemetry record — phase 8, milestone 1.
 *
 * One document, one versioned JSON payload, and every rule that decides what may enter it. This
 * module is the **whole** of telemetry's format and it is deliberately Node-loadable: it imports
 * types from `@/game/types`, `@/assets/types` and `@/state/settings` and nothing else from the app,
 * and it imports nothing at all from React, a device or storage. `logSession.ts` beside it is the
 * write policy, `TelemetryHost.tsx` (milestone 2) is the single component and `AsyncStorageAdapter`
 * is the single import of the native module. So the cap, the refusals and the ordering rules below
 * are `tsx --test` assertions rather than a device pass.
 *
 * # Two clocks, and which one a duration uses
 *
 * `project-description.md` §3.7 asks for "a monotonic timestamp". `Date.now()` is not monotonic — an
 * NTP step or a manual clock change moves it, and the elapsed time of a task is the number this
 * phase exists to produce. So every event carries **both**:
 *
 * - `atMs` — the monotonic clock (`performance.now()` at the seam that has it), for durations;
 * - `wallMs` — `Date.now()`, for "when in the day did this happen".
 *
 * **This module reads no clock at all.** It carries those two numbers and validates them; the read
 * belongs to the emitting seam, and `logSession.ts`'s injected `now` belongs to the write policy.
 * Keeping `performance.now()` out of this file's graph is one fewer thing a Node test has to
 * believe, and it is why a record can be constructed in a test at all.
 *
 * Elapsed time is `atMs` subtraction, clamped at 0, and a task timing carries
 * `clockWentBackwards` beside it: a clock that stepped back reports a 0 ms task that says so rather
 * than a negative one nobody can interpret. A task that spans a device sleep reports its **wall**
 * elapsed too, because the monotonic clock may have stopped while the app was suspended.
 *
 * # The cap, and the arithmetic behind the number
 *
 * `EVENT_CAPACITY = 5000`, and the case it is sized for is judgement events, because they are the
 * only events that arrive per note. The largest shipped chart is 207 notes
 * (`charts/overclock/overclock.expert.json`), so one Expert run is ~207 events, a four-task session
 * plus SUS is well under a hundred, and 5000 is roughly twenty Expert runs of judgement stream with
 * every other event free. `record.test.ts` measures a full cap of judgement events and asserts the
 * serialised size, because "comfortably small" is a claim about bytes and the honest number is
 * **852 KB measured** rather than the "few hundred kilobytes" the phase plan guessed — the schema
 * document in milestone 8 must quote the measurement, and raising the cap requires splitting the
 * record across keys, which is a different design rather than a bigger number.
 *
 * When an append would exceed the cap the **oldest** events are dropped and `droppedEvents`
 * increments by the exact number dropped. The dropped events are the session's own beginning — its
 * `taskStart`, its first screen views — so `droppedEvents` is exported to a researcher as "3 events
 * were dropped" rather than left as an unexplained gap. `tasks`, `surveys` and `runs` are **never**
 * capped: they are the deliverable, they are tens of entries, and a dropped SUS response cannot be
 * reconstructed.
 *
 * # The refusals, and why the field is absent rather than `'none'`
 *
 * `REFUSAL_KINDS` is the six refusals the app already produces as return values —
 * `insufficient`, `already-owned`, `sold-out` and `unknown-item` from
 * `economy.ts#PURCHASE_OUTCOME_KINDS`, `not-owned` from `EquipRefusal`, plus `cancelled` for a task
 * the tester abandoned. A tap that was **accepted** carries no `refusal` field at all: `'none'` is
 * not a refusal, and a member of that name in a field called `refusal` would be a lie the export
 * repeats for every successful tap. Milestone 4's task-3 predicate is therefore
 * `event.refusal === undefined`.
 *
 * # Two identity rules, and why both are real app paths
 *
 * `store.ts` and `missions.ts#advanceFrom` both return their input **by identity** when nothing a
 * reader can see moved, and the reason reaches this module twice:
 *
 * 1. `capEvents` returns the record by identity when it is within capacity, so re-capping an
 *    already-capped record is free rather than a new object per call;
 * 2. `appendEvent` returns the record by identity when the event it is handed **is** the newest
 *    stored event. That is a re-delivered event: React 19 double-invokes development effects, and
 *    milestone 4's "the same event delivered twice completes once" needs the second delivery to cost
 *    nothing. It reaches the write policy too — `logSession.update` writes only what is pending, so
 *    a no-op append writes nothing at all, and `writeCount() === 0` is an assertion.
 *
 * # Nothing is frozen, deliberately
 *
 * The store freezes its snapshot because `useSyncExternalStore` compares by identity. Here the
 * `readonly` types plus copy-on-append give the same guarantee a runtime freeze would, and a
 * `Object.freeze` on a 5 000-element array is O(n) **per append** — 207 freezes of a growing array
 * per Expert run. Milestone 2's store is where a frozen snapshot and its identity discipline belong,
 * and it gets one there. This comment is here so a later reader does not "add the freeze back".
 *
 * # A refused payload is not replaced immediately
 *
 * `parseRecord` never throws: this is the launch path, and a corrupt log must not red-box the app
 * the player is trying to open. Four named refusals, in the order a payload fails:
 * `'not-json'` (text that is not JSON), `'not-an-object'` (an array, a number, `null`),
 * `'unknown-version'` (a version this build does not know), and `'bad-shape'`.
 *
 * There is **no migration**, and that asymmetry with `save.ts` is a decision: a version-1 save has to
 * be migrated because it holds a player's purchases, while a refused log costs a session of research
 * data. A migration path for a document with no legacy build in existence would be dead code that
 * passes its own tests — the trap `save.ts`'s header names for a versioned key. Instead the version
 * lives **inside** the payload under the stable key `lyra.telemetry` (see `logSession.ts`), so a
 * build that adds a field can still read what the build before it wrote, and an unknown *version* is
 * refused rather than guessed at.
 */

import type { DifficultyId, SongId } from '@/assets/types';
import type { GameplayResult, Judgement } from '@/game/types';
import type { SettingKey } from '@/state/settings';

/* -------------------------------------------------------------------------- */
/* The constants                                                              */
/* -------------------------------------------------------------------------- */

/**
 * The record's format version. Inside the payload, never in the storage key.
 *
 * `logSession.ts#LOG_KEY` is `'lyra.telemetry'` for the whole life of the app; a versioned key would
 * orphan a session silently and leave `parseRecord`'s version branch as dead code that passes its
 * own tests (`save.ts`'s header spends a paragraph on exactly this).
 */
export const TELEMETRY_SCHEMA_VERSION = 1;

/**
 * How many events the ring buffer holds. See the header for the arithmetic.
 *
 * Exported and named because the number interacts with the export's size and with
 * `droppedEvents`' meaning: a reader of the schema document needs to know what "3 events were
 * dropped" was measured against.
 */
export const EVENT_CAPACITY = 5000;

/**
 * The six refusals the app already produces, plus a cancelled task.
 *
 * Five are derived from return values that exist today — `economy.ts#PURCHASE_OUTCOME_KINDS`'s four
 * failures and `EquipRefusal`'s `not-owned` — so a mis-tap is a named outcome rather than a new
 * concept. `'cancelled'` is the one this phase adds: a task the tester started and abandoned is a
 * UI error, and milestone 4's `abandonRun` is its only producer.
 */
export const REFUSAL_KINDS = [
  'insufficient',
  'already-owned',
  'sold-out',
  'unknown-item',
  'not-owned',
  'cancelled',
] as const;

export type RefusalKind = (typeof REFUSAL_KINDS)[number];

/**
 * How a timed task ended. The vocabulary is milestone 4's to spend; declared here because it is a
 * field of the **document**, which is this milestone's.
 *
 * `awaiting-seq` is the one that makes a force-quit visible rather than lost: decision 7 writes the
 * task's timing when the SEQ is answered, so a task completed and then killed mid-modal is stored
 * with this outcome and updated to `answered` when the response lands — which is why `withTask`
 * upserts rather than appends.
 */
export const TASK_OUTCOMES = ['completed', 'abandoned', 'awaiting-seq', 'answered'] as const;

export type TaskOutcome = (typeof TASK_OUTCOMES)[number];

/**
 * Every event kind, in the order the union below declares them.
 *
 * `record.test.ts` walks this tuple and builds one event of each, so a member that JSON cannot carry
 * (a `Map`, an `undefined` discriminant) is caught by the round trip rather than found on a phone.
 */
export const EVENT_KINDS = [
  'screenView',
  'tap',
  'settingChange',
  'judgement',
  'run',
  'taskStart',
  'taskDone',
  'taskAbandoned',
  'survey',
  'export',
] as const;

export type EventKind = (typeof EVENT_KINDS)[number];

/* -------------------------------------------------------------------------- */
/* The entries that are never capped                                          */
/* -------------------------------------------------------------------------- */

/**
 * One timed task, as the document's `tasks` array holds it.
 *
 * `startedAtMs`/`completedAtMs` are the **monotonic** clock (`atMs`), which is what `elapsedMs` is
 * the subtraction of; `elapsedWallMs` is the wall-clock span beside it, because a task that spans a
 * device sleep has a monotonic span that may have stopped while the app was suspended and only the
 * wall span tells the researcher how long the tester was away.
 *
 * `clockWentBackwards` is `true` when the monotonic clock stepped back between the two reads, in
 * which case `elapsedMs` is clamped to 0 and the flag is the honest part of the number.
 */
export type TaskEntry = {
  readonly taskId: string;
  /** Monotonic ms at the start. */
  readonly startedAtMs: number;
  /** Monotonic ms at completion. */
  readonly completedAtMs: number;
  /** `completedAtMs − startedAtMs`, clamped at 0. */
  readonly elapsedMs: number;
  /** Wall-clock span, `wallCompleted − wallStarted`, clamped at 0. */
  readonly elapsedWallMs: number;
  /** `true` when the monotonic clock went backwards; `elapsedMs` is then 0. */
  readonly clockWentBackwards: boolean;
  readonly outcome: TaskOutcome;
  /** Why a task was abandoned. Present on `abandoned` only. */
  readonly reason?: string;
};

/**
 * A SUS response: the ten answers, the 0–40 raw sum and the 0–100 score `sus.ts` computes.
 *
 * `answers` is `readonly number[]`, not `readonly (1|2|3|4|5)[]`, **on purpose**: the closed point
 * range is milestone 6's to declare, and a `readonly (1|2|3|4|5)[]` is assignable to
 * `readonly number[]`, so that milestone narrows without a migration of anything already stored.
 */
export type SusResponse = {
  readonly surveyKind: 'sus';
  readonly answers: readonly number[];
  /** The standard formula's sum, 0–40. */
  readonly raw: number;
  /** `raw × 2.5`, 0–100. */
  readonly score: number;
  /** Wall-clock ms — a researcher reads this as a time of day. */
  readonly answeredAtMs: number;
};

/**
 * A SEQ response: one 7-point answer about one task.
 *
 * `taskId` is a `string` rather than a union of the four ids for the same reason `answers` is
 * `number`: the four task ids are milestone 4's `KIT_TASKS`, and this milestone invents no
 * vocabulary it does not own.
 */
export type SeqResponse = {
  readonly surveyKind: 'seq';
  readonly taskId: string;
  /** 1–7. Seven points; milestone 5 fixes the range and the endpoint labels. */
  readonly answer: number;
  readonly answeredAtMs: number;
};

/**
 * One survey response, discriminated on **`surveyKind`** rather than `kind`.
 *
 * `kind` is the *event's* discriminant, and an entry nested inside a `survey` event that also
 * carried `kind: 'sus'` would be two different kinds in one object — a shape a reader has to stop
 * and disambiguate. `surveyKind` cannot be confused with it.
 */
export type SurveyEntry = SusResponse | SeqResponse;

/**
 * One finished run, as the document's `runs` array holds it.
 *
 * The same two fields the `run` **event** carries, declared once here and reused there, so the
 * document's array and the event log cannot describe one run differently. `coins` is
 * `RunReward.coinsFromRun` — the run's own income; the mission half is a separate payout and is not
 * what "gameplay results" means.
 */
export type RunEntry = {
  readonly result: GameplayResult;
  readonly coins: number;
};

/* -------------------------------------------------------------------------- */
/* The events                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * What every event carries: the two clocks and the screen.
 *
 * `screen` is `screenOf(pathname)` — a normalised route key, so the nine screens' events group
 * without a query string splitting one screen into two. The event that needs the route itself
 * (`screenView`) carries `pathname` verbatim beside it.
 */
type EventBase = {
  /** Monotonic ms at the seam. Durations are differences of this. */
  readonly atMs: number;
  /** Wall-clock ms, `Date.now()`. "When in the day". */
  readonly wallMs: number;
  /** The normalised route key: `screenOf(pathname)`. */
  readonly screen: string;
};

/**
 * A route was reached.
 *
 * A modal over a screen is **two** views, because there are two screens and the entry is what proves
 * the modal appeared — `menuBgm.test.ts` already records that `usePathname()` reports a modal's own
 * path while it is up. Filtering modals out here would delete the entry that proves the SEQ asked
 * its question.
 */
export type ScreenViewEvent = EventBase & {
  readonly kind: 'screenView';
  /** The pathname verbatim, query and all — `screen` is the normalised copy. */
  readonly pathname: string;
};

/**
 * A control was pressed. `control` is a `string` rather than a tuple of the eight kit components for
 * the reason `@/assets/types.ts`'s header gives about second spellings: milestone 3 owns that list,
 * and a tuple invented here would be a second list to keep in step. The cost is that a typo'd
 * control kind is not caught by `typecheck`.
 *
 * `refusal` is absent when the press succeeded — see the header.
 */
export type TapEvent = EventBase & {
  readonly kind: 'tap';
  readonly control: string;
  readonly label: string;
  readonly refusal?: RefusalKind;
};

/** A settings row moved, with both sides of the move so a rate is arithmetic rather than inference. */
export type SettingChangeEvent = EventBase & {
  readonly kind: 'settingChange';
  readonly key: SettingKey;
  readonly from: number | boolean;
  readonly to: number | boolean;
};

/**
 * One judged note.
 *
 * `timingMs` is the signed offset between the press and the note's hit time and is present when the
 * seam has one — absent on a miss, which has no press to measure. Per-note events are what make
 * phase 9's tuning work possible, and they are also the events that approach `EVENT_CAPACITY`.
 */
export type JudgementEvent = EventBase & {
  readonly kind: 'judgement';
  readonly songId: SongId;
  readonly difficulty: DifficultyId;
  /** Index into the chart's `notes`, so a judgement can name its note. */
  readonly noteIndex: number;
  readonly judgement: Judgement;
  readonly timingMs?: number;
};

/** A finished run, carrying the whole result card so the export holds "gameplay results". */
export type RunEvent = EventBase &
  RunEntry & {
    readonly kind: 'run';
  };

/** A timed task started. */
export type TaskStartEvent = EventBase & {
  readonly kind: 'taskStart';
  readonly taskId: string;
};

/** A timed task reached its target. */
export type TaskDoneEvent = EventBase & {
  readonly kind: 'taskDone';
  readonly taskId: string;
};

/** A timed task was abandoned — the UI-error signal. */
export type TaskAbandonedEvent = EventBase & {
  readonly kind: 'taskAbandoned';
  readonly taskId: string;
  readonly reason: string;
};

/** A survey was answered. The response is the same entry the document's `surveys` array holds. */
export type SurveyEvent = EventBase & {
  readonly kind: 'survey';
  readonly survey: SurveyEntry;
};

/** An export was produced. `characters` and `itemCount` are what the toast reports. */
export type ExportEvent = EventBase & {
  readonly kind: 'export';
  readonly fileName: string;
  readonly characters: number;
  readonly itemCount: number;
};

/**
 * Everything the log can hold, discriminated on `kind`.
 *
 * Ten members, matching `EVENT_KINDS` exactly; the test asserts the tuple is total and
 * duplicate-free, which is the project's idiom for a union that is also iterated.
 */
export type TelemetryEvent =
  | ScreenViewEvent
  | TapEvent
  | SettingChangeEvent
  | JudgementEvent
  | RunEvent
  | TaskStartEvent
  | TaskDoneEvent
  | TaskAbandonedEvent
  | SurveyEvent
  | ExportEvent;

/* -------------------------------------------------------------------------- */
/* The document                                                               */
/* -------------------------------------------------------------------------- */

/**
 * The whole log, as one JSON value under one storage key.
 *
 * `events` is the ring buffer (`EVENT_CAPACITY`, oldest dropped first); `tasks`, `surveys` and
 * `runs` are the deliverable and are never capped. `droppedEvents` is the only thing that makes a
 * truncated log honest — without it the export looks complete.
 *
 * `startedAtMs` is **wall** ms: a researcher reads it as a date, and a monotonic clock has no
 * meaningful origin to print.
 */
export type TelemetryRecord = {
  readonly schemaVersion: number;
  readonly sessionId: string;
  readonly startedAtMs: number;
  readonly events: readonly TelemetryEvent[];
  readonly tasks: readonly TaskEntry[];
  readonly surveys: readonly SurveyEntry[];
  readonly runs: readonly RunEntry[];
  readonly droppedEvents: number;
};

/** What `createRecord` needs. Both are the caller's: RN has no `crypto.randomUUID`, and the clock is injected. */
export type CreateRecordOptions = {
  readonly sessionId: string;
  readonly startedAtMs: number;
};

/* -------------------------------------------------------------------------- */
/* Construction                                                               */
/* -------------------------------------------------------------------------- */

/**
 * An empty record. Nothing frozen — see the header.
 *
 * A function rather than a constant so no two sessions can share an array, and so the empty arrays a
 * test compares against are not the same references the record holds.
 */
export function createRecord({ sessionId, startedAtMs }: CreateRecordOptions): TelemetryRecord {
  return {
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    sessionId,
    startedAtMs,
    events: [],
    tasks: [],
    surveys: [],
    runs: [],
    droppedEvents: 0,
  };
}

/* -------------------------------------------------------------------------- */
/* The screen key                                                             */
/* -------------------------------------------------------------------------- */

/**
 * A pathname as the log's `screen` key: query and hash stripped, a trailing slash collapsed, and the
 * empty path as `'/'`.
 *
 * `usePathname()` does not carry a query string, but `useLocalSearchParams`-driven routes and a deep
 * link do, and a screen key that differed per song (`/game?song=overclock`) would split one screen's
 * events across four buckets in a researcher's spreadsheet. The trailing slash is collapsed for the
 * same reason: `/settings/` and `/settings` are one screen.
 */
export function screenOf(pathname: string): string {
  const withoutQuery = pathname.split('#')[0].split('?')[0];
  if (withoutQuery === '') return '/';
  // One trailing slash, collapsed — and never to '' for a path that was only a slash, which is the
  // branch above. `screenOf('/')` is `'/'` rather than the empty string, so a root screen view keys
  // on something a researcher can read.
  if (withoutQuery.length > 1 && withoutQuery.endsWith('/')) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery;
}

/* -------------------------------------------------------------------------- */
/* The ring buffer                                                            */
/* -------------------------------------------------------------------------- */

/**
 * A capacity as a usable non-negative integer.
 *
 * `Number.isFinite` first, because `Math.max(0, Math.floor(NaN))` is `NaN` and `events.length <= NaN`
 * is `false` — a `NaN` capacity would otherwise make `slice(overflow)` keep everything while
 * claiming to cap. A non-finite capacity falls back to `EVENT_CAPACITY` rather than to 0, because a
 * mistyped option should not silently discard a session.
 */
function normaliseCapacity(capacity: number): number {
  if (!Number.isFinite(capacity)) return EVENT_CAPACITY;
  return Math.max(0, Math.floor(capacity));
}

/**
 * Enforce the cap, oldest-first, counting what was dropped.
 *
 * Returns the record **by identity** when it is within capacity, which is what makes re-capping a
 * capped record free: `logSession.update` re-caps on every change, and an identity there means "no
 * write is pending".
 */
export function capEvents(record: TelemetryRecord, capacity: number = EVENT_CAPACITY): TelemetryRecord {
  const limit = normaliseCapacity(capacity);
  const overflow = record.events.length - limit;
  if (overflow <= 0) return record;

  return {
    ...record,
    // `slice(overflow)` keeps the **newest** `limit` events in order. The dropped ones are the
    // oldest — the session's own beginning — so `droppedEvents` is the only record that they existed.
    events: record.events.slice(overflow),
    droppedEvents: record.droppedEvents + overflow,
  };
}

/**
 * Append one event and cap the buffer.
 *
 * Returns the record **by identity** when `event` is already the newest stored event — a re-delivered
 * event. That is the second of the two identity rules in the header, and it is an app path: React 19
 * double-invokes development effects and milestone 4's "the same event delivered twice completes
 * once" depends on the second delivery costing nothing.
 *
 * A `readonly` events array is copied rather than pushed to, so a record a screen is holding cannot
 * change under it — the same discipline `economy.ts` applies to `ownedSkins`.
 */
export function appendEvent(
  record: TelemetryRecord,
  event: TelemetryEvent,
  capacity: number = EVENT_CAPACITY,
): TelemetryRecord {
  const newest = record.events[record.events.length - 1];
  if (newest === event) return record;
  return capEvents({ ...record, events: [...record.events, event] }, capacity);
}

/* -------------------------------------------------------------------------- */
/* The three uncapped arrays                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Insert or replace a task entry, **by `taskId`**.
 *
 * The one upsert this phase needs: decision 7 writes a completed task's timing with
 * `outcome: 'awaiting-seq'` and updates the same entry to `'answered'` when the SEQ arrives. An
 * append-only array cannot express that, and a second function that patched an entry by index would
 * put the task's identity in the caller's hands.
 *
 * The array is rebuilt even when the entry is identical — a task entry carries no clock read, so
 * "identical" is not something this function can check, and a replaced entry is a value change a
 * reader can see.
 */
export function withTask(record: TelemetryRecord, entry: TaskEntry): TelemetryRecord {
  const index = record.tasks.findIndex(task => task.taskId === entry.taskId);
  const tasks =
    index === -1
      ? [...record.tasks, entry]
      : record.tasks.map((task, position) => (position === index ? entry : task));
  return { ...record, tasks };
}

/** Append a survey response. Never capped: a dropped SUS answer cannot be reconstructed. */
export function withSurvey(record: TelemetryRecord, entry: SurveyEntry): TelemetryRecord {
  return { ...record, surveys: [...record.surveys, entry] };
}

/** Append a finished run. Never capped, for the same reason as `withSurvey`. */
export function withRun(record: TelemetryRecord, entry: RunEntry): TelemetryRecord {
  return { ...record, runs: [...record.runs, entry] };
}

/* -------------------------------------------------------------------------- */
/* Serialising and parsing                                                    */
/* -------------------------------------------------------------------------- */

/** `TelemetryRecord` as a string. The only serialiser, so a test's round trip is the app's. */
export function serializeRecord(record: TelemetryRecord): string {
  return JSON.stringify(record);
}

/** Why a stored record was refused. Four reasons, and `parseRecord` never throws one. */
export type TelemetryRefusal = 'not-json' | 'not-an-object' | 'unknown-version' | 'bad-shape';

/** The result of reading a stored record: the record, or why it could not be used. */
export type ParseRecordOutcome =
  | { readonly ok: true; readonly record: TelemetryRecord }
  | { readonly ok: false; readonly reason: TelemetryRefusal };

/**
 * Read a stored record. **Never throws** — this is the launch path.
 *
 * The order of the refusals is the order in which a payload fails: text that is not JSON, JSON that
 * is not an object, an object whose version this build does not know, and an object whose fields are
 * the wrong shape. A non-integer version is `'bad-shape'` rather than `'unknown-version'` (it is not
 * a version at all), and any other version — older **or** newer — is `'unknown-version'`, because
 * there is no migration here and guessing at a payload this build did not write is how a record
 * becomes a corrupt one.
 *
 * **Unknown extra top-level keys are ignored**, which is load-bearing rather than lenient: a build
 * that adds a field writes it, and a validator that refused unknown keys would make that build refuse
 * its own log on the next launch.
 */
export function parseRecord(raw: string): ParseRecordOutcome {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'not-json' };
  }
  if (!isRecord(value)) return { ok: false, reason: 'not-an-object' };

  const version = value.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    return { ok: false, reason: 'bad-shape' };
  }
  if (version !== TELEMETRY_SCHEMA_VERSION) return { ok: false, reason: 'unknown-version' };

  if (typeof value.sessionId !== 'string' || value.sessionId === '') {
    return { ok: false, reason: 'bad-shape' };
  }
  if (!isFiniteNumber(value.startedAtMs)) return { ok: false, reason: 'bad-shape' };
  if (!isWholeNumber(value.droppedEvents) || value.droppedEvents < 0) {
    return { ok: false, reason: 'bad-shape' };
  }

  if (!Array.isArray(value.events) || !value.events.every(isTelemetryEvent)) {
    return { ok: false, reason: 'bad-shape' };
  }
  // The three uncapped arrays are checked as **arrays of objects** and not leaf by leaf: a validator
  // that checked every `GameplayResult` field would be a second implementation of a type defined in
  // `@/game/types`, kept in step by hand, to defend against a payload only a hostile editor
  // produces. This is `parseSave`'s stopping point and its stated reason.
  if (!isObjectArray(value.tasks)) return { ok: false, reason: 'bad-shape' };
  if (!isObjectArray(value.surveys)) return { ok: false, reason: 'bad-shape' };
  if (!isObjectArray(value.runs)) return { ok: false, reason: 'bad-shape' };

  // The record is **rebuilt** rather than cast, so a key this build does not know is dropped rather
  // than carried forward. That is the other half of "unknown extra keys are ignored": a newer build's
  // field is not this build's business, and passing it through would make this build's *next* write
  // claim data it never validated.
  return {
    ok: true,
    record: {
      schemaVersion: version,
      sessionId: value.sessionId,
      startedAtMs: value.startedAtMs,
      events: value.events,
      tasks: value.tasks as unknown as readonly TaskEntry[],
      surveys: value.surveys as unknown as readonly SurveyEntry[],
      runs: value.runs as unknown as readonly RunEntry[],
      droppedEvents: value.droppedEvents,
    },
  };
}

/**
 * How deep an event is validated, and where it stops.
 *
 * An event must be an object whose `kind` is one of the ten and whose two clocks are finite. Its own
 * fields are not checked leaf by leaf, for the reason above: `atMs`/`wallMs` are what every duration
 * in the export is computed from, so a record with a `NaN` clock is one whose numbers are all wrong,
 * and a record with a mistyped `label` is one whose prose is slightly wrong. Only the first is worth
 * refusing a whole session for.
 *
 * `atMs: null` is the shape a `NaN` becomes through JSON, which is why the clock check is here rather
 * than left to the consumer: `JSON.stringify(NaN)` is `null`, so a record written from a broken seam
 * comes back refusing rather than with a silent gap in its timeline.
 */
function isTelemetryEvent(value: unknown): value is TelemetryEvent {
  if (!isRecord(value)) return false;
  if (typeof value.kind !== 'string') return false;
  if (!(EVENT_KINDS as readonly string[]).includes(value.kind)) return false;
  return isFiniteNumber(value.atMs) && isFiniteNumber(value.wallMs);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A finite number — a clock a duration can be computed from. */
function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** A whole number — `droppedEvents` is a count of events, never a fraction. */
function isWholeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

/** An array of objects. The whole claim `tasks`/`surveys`/`runs` make at this boundary. */
function isObjectArray(value: unknown): value is readonly Record<string, unknown>[] {
  return Array.isArray(value) && value.every(isRecord);
}
