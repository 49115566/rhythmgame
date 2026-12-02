/**
 * The recorder as a store — phase 8, milestone 2.
 *
 * `src/telemetry/logSession.ts` is the write policy and `record.ts` is the document; this file is
 * the third module singleton, in `src/state/store.ts`'s exact shape: a mutable module, a listener
 * `Set`, a frozen snapshot replaced only when something a subscriber can see changed, and
 * `useSyncExternalStore` on the screen side. Everything a screen in milestones 3–7 needs from the
 * recorder is a named call here rather than a session the screen would have to create itself.
 *
 * No React, no React Native, no `require()`, no storage API of its own and **no `Date.now()` outside
 * `stamp`**. `telemetryScreens.test.ts` scans this directory for the first three and the file's own
 * tests drive the fourth, which is why every claim below is a `tsx --test` assertion rather than a
 * device pass.
 *
 * # Three stores, three `snapshot()`s, and the alias a route must use
 *
 * `@/state/store` is *this player*, `@/game/sessionStore` is *this run*, and this module is *this
 * recording*. All three export `subscribe`/`snapshot`, and the collision is the intended cost
 * (`state/store.ts`'s header spells the resolution out). The first route that needs two of them
 * aliases one:
 *
 * ```ts
 * import * as profileStore from '@/state/store';
 * import { snapshot as telemetrySnapshot } from '@/telemetry/store';
 * ```
 *
 * A screen that reads **nothing** but writes (`noteControl`, milestone 3) imports the write
 * functions alone and subscribes to nothing, which is the common case and the cheap one.
 *
 * # The clock lives here, in `stamp()` and nowhere else
 *
 * `record.ts` reads no clock at all — it carries both numbers and validates them — and
 * `logSession.ts`'s injected `now` belongs to the write policy. That leaves the read to the
 * *emitting seam*, and for every emitter in milestones 3–5 the seam is a screen calling this store.
 * So `startRecording({now, monotonicNow})` is the one place the two clocks enter, and `stamp()` is
 * the one function that reads them:
 *
 * - `atMs` — the monotonic clock (`performance.now()`), for durations;
 * - `wallMs` — `Date.now()`, for "when in the day did this happen".
 *
 * Both are injectable and both default to the real thing, which is what lets `store.test.ts` pin a
 * timestamp without a fake-timer dance. **`performance.now()` restarts at zero in each process**, so
 * a task that spans a relaunch will report `elapsedMs: 0` with `clockWentBackwards: true`; that
 * arithmetic is milestone 4's, and this sentence is here so it is inherited rather than
 * rediscovered.
 *
 * # The snapshot is frozen; the record is not
 *
 * `record.ts`'s header deliberately leaves its record unfrozen — a `Object.freeze` on a 5 000-element
 * events array is O(n) *per append*, 207 times an Expert run. This is where that freeze belongs, once
 * per **published** record rather than once per append: `refresh()` caches the frozen snapshot
 * against the record it was built from, so an unchanged record never re-freezes and `snapshot()` is
 * stable by identity until something actually moves. A screen cannot grow the log with a `push` it
 * never reported, which is the same guarantee `state/store.ts`'s deep freeze gives the player's
 * owned skins.
 *
 * # Why `recordScreenView` exists, rather than the host building an event
 *
 * The host (`TelemetryHost.tsx`) emits exactly one thing, and it does it through this function
 * rather than through `append`. Two facts make that the right seam:
 *
 * 1. **A consecutive duplicate is a no-op.** React 19 double-invokes development effects, and a
 *    `usePathname()` effect that ran twice would append the same view twice. The store remembers the
 *    last *requested* pathname, so the second request costs zero events without a ref guard in the
 *    one component `tsx --test` cannot load.
 * 2. **The first view is not lost.** The host's mount effect always fires before its session's read
 *    resolves, and `logSession.append` is a deliberate no-op then — so a host-only implementation
 *    would drop the first screen view of *every* cold launch. Nothing is buffered here (that is the
 *    ordering bug `logSession.ts`'s header forbids): the already-stamped event is remembered and
 *    re-applied **once**, after the read, through the same `append` everything else uses.
 *
 * The **modal-aware rule** is a recorded fact, not a filter: `usePathname()` reports a modal's own
 * path while it is up (`menuBgm.test.ts`), so `/pause` and `/shop-item` — and milestone 5's `/seq` —
 * are logged as views of their own, never collapsed into the screen underneath. A `''` pathname (the
 * router's first frame, before a route exists) is skipped rather than logged as `/`.
 *
 * The cost of the dedupe is stated where it is paid: **a remounted host logs the current screen
 * again**, because `startRecording` clears the remembered path — each recording session begins with
 * no view, which is the honest reading of a session boundary.
 *
 * # `surveys` and `runs` are written as an array entry *and* an event, in one update
 *
 * `recordSurvey`/`recordRun` write `withSurvey`/`withRun` **and** the matching event in a single
 * `update`, so there is one notification, one write, and the export's arrays cannot disagree with
 * the event log about a response that happened. That paragraph used to end by declining to wrap
 * `withTask` at all — "a `recordTask` invented now would be a second spelling of it" — and
 * milestone 5 is where the first spelling was owed: `startKitTask`, `cancelKitTask` and `answerSeq`
 * below are its three producers, and none of them is a generic `recordTask`.
 *
 * # `noteControl` is the one call every control makes
 *
 * Milestone 3 wraps the eight kit components and the four non-kit seams with **one** helper here
 * rather than letting each of them build a `TapEvent`. Three properties of its shape are the
 * mitigation for phase risk 11 — that instrumenting the kit makes eight components depend on
 * telemetry:
 *
 * 1. **It is fire-and-forget and returns `undefined`.** Nothing a screen renders may depend on the
 *    log, so a press can never become a control-flow dependency on the recorder.
 * 2. **It cannot throw.** A broken recorder costs an event, never a press — the same trade
 *    `app/game.tsx` already makes for a failed tap sound.
 * 3. **`refusal` is absent on an accepted press**, not present-and-`undefined`: `record.ts`'s
 *    header explains why `'none'` would be a lie the export repeats for every successful tap.
 *
 * `TAP_CONTROLS` beside it is the one spelling of every `control` string — the six kit names, plus
 * `testKit.ts`'s three cross-milestone ones spread in rather than retyped. A control name that is
 * not in that table is a `typecheck` failure at the call site, which is what keeps
 * `record.ts`'s deliberately-`string` field from being a typo waiting to happen.
 *
 * # What this file does not do
 *
 * - **No SEQ presenter of the *screen*.** This file holds the *request* and the answer
 *   (`answerSeq`); the modal that asks the question is `app/seq.tsx` and the push is
 *   `TelemetryHost.tsx`'s. Those two are device files no test can load, so everything they could
 *   get wrong that is a rule lives here instead.
 * - **No export, no sharing** — milestone 7; this module never serialises beyond what
 *   `logSession.ts` already writes.
 * - **No storage clearing.** `reset()` forgets the *live* session, not the researcher's bytes; the
 *   delete-everything chain owns the key.
 */

import type { KeyValueStore } from '@/persistence/storage';

import {
  appendEvent,
  screenOf,
  withRun,
  withSurvey,
  withTask,
  type RefusalKind,
  type RunEntry,
  type RunEvent,
  type ScreenViewEvent,
  type SurveyEntry,
  type SurveyEvent,
  type TapEvent,
  type TelemetryEvent,
  type TelemetryRecord,
} from './record';
import { isSeqPoint, type SeqPoint } from './seq';
import { isComplete, scoreSus, type SusAnswerInput, type SusAnswers } from './sus';
import {
  KIT_ABANDON_REASON,
  KIT_CONTROLS,
  abandonRun,
  completeRun,
  observe,
  startTask,
  type KitRun,
  type KitStartRefusal,
} from './testKit';
import { createLogSession, type LogOutcome, type LogSession } from './logSession';

/* -------------------------------------------------------------------------- */
/* The snapshot                                                               */
/* -------------------------------------------------------------------------- */

/**
 * What a screen sees of the recording: the whole record, frozen.
 *
 * An alias rather than a coarse view — unlike `sessionStore`'s four fields — because a screen that
 * reads the log (milestone 5's SEQ over a task, milestone 6's SUS count) reads arrays, not a
 * per-frame number, and there is no 60 Hz publisher here to blunt. The record already carries the
 * identity discipline `useSyncExternalStore` needs (`readonly` throughout, copy-on-change); the
 * freeze below is the runtime half of it.
 *
 * `null` before the read resolves, which is `logSession.record()`'s and `sessionStore.snapshot()`'s
 * own convention for "not read yet" — not an empty record, which would let a screen publish a
 * `sessionId` that is about to be replaced by the stored one.
 */
export type TelemetrySnapshot = TelemetryRecord;

/** The two clocks and the screen every event carries — `record.ts`'s `EventBase`, exported here. */
export type TelemetryStamp = {
  /** Monotonic ms. Durations are differences of this; it restarts in each process. */
  readonly atMs: number;
  /** Wall-clock ms, `Date.now()`. "When in the day". */
  readonly wallMs: number;
  /** The normalised route key — `screenOf(pathname)`. */
  readonly screen: string;
};

/**
 * The Test Kit's live state, as a screen sees it: one running task and one owed SEQ.
 *
 * A **second** snapshot rather than two more fields on `TelemetrySnapshot`, because the two have
 * different lifetimes: a record survives the app being stopped and started, and a run deliberately
 * does not. Frozen and stable by identity on `snapshot()`'s contract, so the panel's
 * `useSyncExternalStore` read is cheap when only the record moved.
 */
export type KitSnapshot = {
  /** The task in progress, or `null` when the tester is between tasks. */
  readonly run: KitRun | null;
  /** The `taskId` whose SEQ the modal still owes an answer for, or `null`. */
  readonly seqRequested: string | null;
};

/** What *Start task* answers: started, or why not. Both are answers rather than throws. */
export type KitStartResult =
  | { readonly started: true }
  | { readonly started: false; readonly reason: KitStartRefusal };

/* -------------------------------------------------------------------------- */
/* The controls                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Every `tap.control` string the app can emit — the one place the list exists.
 *
 * `record.ts` leaves `TapEvent.control` a `string` on purpose and says milestone 3 owns that list;
 * this is the list. The six kit names are declared here, and `testKit.ts`'s three cross-milestone
 * ones are **spread in** rather than retyped, so `'purchase'`, `'equip'` and `'sheet'` have exactly
 * one spelling across the two files that have to agree about them.
 *
 * `as const` gives each a literal type, so `noteControl(TAP_CONTROLS.pilll, …)` is a `typecheck`
 * failure rather than a misspelt event no predicate will ever match.
 */
export const TAP_CONTROLS = {
  ...KIT_CONTROLS,
  /** `PillButton` — a neon pill. */
  pill: 'pill',
  /** `IconButton` — a circular glyph button. */
  icon: 'icon',
  /** `SectionTab` — the notched banner tab, when it is a control and not a header. */
  tab: 'tab',
  /** `Stepper` — either end of a `+ / −` pair. The label says which. */
  stepper: 'stepper',
  /** `ToggleRow` — a row whose value is `On` / `Off`. */
  toggle: 'toggle',
  /** `VolumeSlider` — the 0–100 drag track. One event per drag, on grant. */
  slider: 'slider',
} as const;

/** Every control name the log can carry. */
export type TapControl = (typeof TAP_CONTROLS)[keyof typeof TAP_CONTROLS];

/**
 * The six refusals, re-exported because `noteControl` is the only thing a screen needs them for.
 *
 * A screen that logs a refusal already has one — `PURCHASE_OUTCOME_KINDS`'s failures or
 * `EquipRefusal` — so the only reason to name the type at a route is to pass it here. Re-exporting
 * it means an emitter imports from one module (`@/telemetry/store`) rather than two, which keeps
 * `record.ts`'s vocabulary out of the routes' import lists.
 */
export type { RefusalKind };

/* -------------------------------------------------------------------------- */
/* The stitched record                                                        */
/* -------------------------------------------------------------------------- */

/**
 * The snapshot for one record: shallow-frozen, and its four arrays with it.
 *
 * The events themselves are not frozen. Each is treated as immutable by construction (it is built
 * once at the seam and never touched again), and freezing 5 000 of them per publication would be
 * the O(n) cost `record.ts`'s header declines to pay on every append — this function runs once per
 * *published* record, and its identity cache means an unchanged record never reaches it twice.
 */
function freezeRecord(record: TelemetryRecord): TelemetrySnapshot {
  Object.freeze(record.events);
  Object.freeze(record.tasks);
  Object.freeze(record.surveys);
  Object.freeze(record.runs);
  return Object.freeze(record);
}

/* -------------------------------------------------------------------------- */
/* State                                                                      */
/* -------------------------------------------------------------------------- */

/** The live session, or `null` when nothing is recording. */
let session: LogSession | null = null;

/** The frozen snapshot, and the record it was built from — the identity cache above. */
let published: TelemetrySnapshot | null = null;
let publishedFrom: TelemetryRecord | null = null;

const listeners = new Set<() => void>();

/** The wall clock and the monotonic clock. Real by default; `startRecording` is what replaces them. */
let readWallClock: () => number = Date.now;
let readMonotonicClock: () => number = () => performance.now();

/** The last pathname a view was *requested* for — the consecutive-duplicate rule's state. */
let lastRequestedPath: string | null = null;

/**
 * A screen view requested before the read resolved, stamped at the moment it was requested.
 *
 * Not a buffer, and the distinction is `logSession.ts`'s: the event is replayed through `append`
 * after `loaded`, so it goes to disk by the same path every other event does, and a record is never
 * written from memory before the read. It is one event, not a queue.
 */
let pendingScreenView: ScreenViewEvent | null = null;

/**
 * The screen the app is on, as the log's key.
 *
 * `'/'` before the first view, on open question 3's reading: a cold launch mounts `/`, so that is
 * the route a stamp taken before the first frame belongs to, and the first real `usePathname()`
 * corrects it on the next frame. An empty string in a payload field would be a screen a researcher
 * cannot name.
 */
let currentScreenKey = '/';

/**
 * The kit's running task, or `null`.
 *
 * Module state rather than component state, and milestone 2's header reserved the place: the store
 * is the app's one recorder, and a run held by the panel would be a run **the dispatch could not
 * see**, because the panel and the host are different components. Deliberately **not persisted** —
 * phase risk 12 keeps a half-finished task out of the save, so a relaunch mid-task forgets the run
 * and keeps whatever the record already says about it.
 */
let activeRun: KitRun | null = null;

/**
 * The task whose SEQ is still owed an answer, or `null`.
 *
 * Cleared only by `answerSeq` (or a session boundary), **never by the host's push**, and that is
 * the mitigation for the one race this milestone has: `app/game.tsx` appends a run and then calls
 * `router.replace('/results')` in the same effect body, so a `/seq` pushed from the dispatch would
 * be *replaced* a frame later and the question would vanish with an `awaiting-seq` entry behind it.
 * Leaving the request pending lets the host push again on the next pathname change.
 */
let seqRequested: string | null = null;

/**
 * A counter bumped by every kit-state change — identity discipline without a cache to go stale.
 *
 * `published` is compared by record identity. Kit state is two fields holding a `KitRun` that
 * `observe` rebuilds on every completion, so a revision counter is the cheaper half of the same
 * idea: `refresh` publishes iff the record identity or the revision moved, and `kitSnapshot`
 * rebuilds iff the revision did.
 */
let kitRevision = 0;
let publishedKitRevision = 0;

/** The last `kitSnapshot()` build, and the revision it was built at. */
let kitCache: KitSnapshot | null = null;
let kitCacheRevision = -1;

/** Notify every subscriber. Called only when something a subscriber can see changed. */
function notify(): void {
  for (const listener of listeners) listener();
}

/**
 * The kit's state, frozen and stable by identity until something moves.
 *
 * Rebuilt only when `kitRevision` moved, so a screen may call it on every render and a
 * `useSyncExternalStore` read returns the same object until the kit actually changes — `snapshot()`'s
 * contract for the other half of this store. Frozen for `snapshot()`'s reason: a screen cannot start
 * a task by writing to what it read.
 */
export function kitSnapshot(): KitSnapshot {
  if (kitCache !== null && kitCacheRevision === kitRevision) return kitCache;
  kitCache = Object.freeze({ run: activeRun, seqRequested });
  kitCacheRevision = kitRevision;
  return kitCache;
}

/**
 * Forget the kit's live state, at a session boundary.
 *
 * **Load-bearing rather than tidy:** `startRecording`, `reset` and the recording handle's `stop` all
 * end a recording, and a run left behind would make the next session's very first append dispatch
 * into it — the one way this milestone could break milestone 2's "one changed append is one
 * notification" count, whose tests start no task at all.
 */
function forgetKit(): void {
  if (activeRun === null && seqRequested === null) return;
  activeRun = null;
  seqRequested = null;
  kitRevision += 1;
}

/**
 * Publish the session's record **and** the kit's state, notifying once if either moved.
 *
 * The one place `published` changes, so the freeze, the kit snapshot and the notification cannot
 * diverge: a caller mutates and then calls this, and the identity checks are what make "one `append`
 * that changed nothing notifies nothing" true rather than hoped for.
 *
 * **One notification for two changes** is load-bearing rather than tidy: a completing tap moves the
 * record (the event and the task's timing) *and* the kit (the run ends, the SEQ is owed), and a
 * screen that reads both should repaint once rather than twice.
 */
function refresh(): void {
  const record = session?.record() ?? null;
  const recordMoved = record !== publishedFrom;
  if (recordMoved) {
    publishedFrom = record;
    published = record === null ? null : freezeRecord(record);
  }

  const kitMoved = kitRevision !== publishedKitRevision;
  if (!recordMoved && !kitMoved) return;
  publishedKitRevision = kitRevision;
  notify();
}

/* -------------------------------------------------------------------------- */
/* Reading                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The current snapshot — frozen, stable by identity until something changes.
 *
 * `null` before the read resolves, and `null` again after `reset()` or the host's unmount: "no live
 * recording" is a state a screen renders honestly, the convention `sessionStore.snapshot()` set.
 *
 * A route reads it through `useSyncExternalStore(subscribe, snapshot, snapshot)`. **The host does
 * not**: it would re-render once per judgement event, 200+ times a run, for nothing.
 */
export function snapshot(): TelemetrySnapshot | null {
  return published;
}

/** Subscribe to recording changes. Returns the unsubscribe — the `state/store.ts` contract verbatim. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The screen the log would stamp right now: the last requested view's normalised key. */
export function currentScreen(): string {
  return currentScreenKey;
}

/**
 * The two clocks and the screen, read once, at the seam.
 *
 * Every event this store and every emitter in milestones 3–5 builds starts here, so there is
 * exactly one place in the app where `performance.now()` is called for telemetry and exactly one
 * place a test has to inject. `screen` defaults to the last requested view; a caller that knows
 * better (a judgement stamped with the chart's own screen) may pass one.
 */
export function stamp(screen: string = currentScreen()): TelemetryStamp {
  return { atMs: readMonotonicClock(), wallMs: readWallClock(), screen };
}

/* -------------------------------------------------------------------------- */
/* Writing                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Change the live record, and report whether anything a reader can see moved.
 *
 * A total no-op — `false`, no write, no notification — when nothing is recording or the read has
 * not resolved, which is `logSession.update`'s rule carried one level up so a caller has one boolean
 * to branch on instead of two states to check.
 *
 * **It does not notify.** `refresh()` belongs to the caller, and that is what makes one public
 * action one notification even when it moves two things: a completing tap writes the event, the
 * task's timing *and* the kit's state, and `commit` below refreshes once at the end of all three.
 *
 * The identity comparison is the whole story: `appendEvent` returns its input by identity for a
 * re-delivered event, `withSurvey`/`withRun`/`withTask` always build a new record, and
 * `logSession.update` returns the unchanged record when nothing is pending.
 */
function mutate(change: (record: TelemetryRecord) => TelemetryRecord): boolean {
  const live = session;
  if (live === null) return false;

  const before = live.record();
  // Before the read: `logSession.update` is a no-op, so there is nothing to compare and nothing to
  // report. The caller's event is dropped, deliberately — see `logSession.ts`'s header on why this
  // is not a buffer.
  if (before === null) return false;

  const after = live.update(change);
  return after !== null && after !== before;
}

/**
 * Write one event, hand it to the running task, and notify once.
 *
 * **The one write path for every emitter**, and it is one function rather than three lines at each
 * site because the order is the contract: `before` is the record **as it was before the append**,
 * which is what `testKit.ts#observe` requires (a predicate must never have to exclude itself by
 * identity), and the dispatch runs *after* the write, so a completion is recorded against a record
 * that already holds the completing event.
 *
 * `dispatchKit` itself writes with `mutate`, not with this function — which is what makes the
 * dispatch unable to re-enter itself. Sequential, not nested.
 */
function commit(
  event: TelemetryEvent,
  change: (record: TelemetryRecord) => TelemetryRecord,
): boolean {
  const before = session?.record() ?? null;
  const moved = mutate(change);
  dispatchKit(event, before);
  refresh();
  return moved;
}

/** Append one event. `false` when nothing was recording, or when the event changed nothing. */
function appendNow(event: TelemetryEvent): boolean {
  return commit(event, record => appendEvent(record, event));
}

/** Append one already-built event, live. The public `append` for every emitter in later milestones. */
export function append(event: TelemetryEvent): boolean {
  return appendNow(event);
}

/**
 * Note that a control was pressed. **The one call every instrumented control makes.**
 *
 * Fire-and-forget by design, and every part of that is load-bearing (phase risk 11):
 *
 * - **It returns `undefined`.** No component can make a press depend on the log, and no caller can
 *   branch on a result that does not exist.
 * - **It cannot throw.** `appendNow` is total — `mutate` returns `false` and writes nothing when
 *   there is no session or the read has not resolved — so a broken recorder costs one event rather
 *   than the press the player made.
 * - **It stamps at the seam.** `stamp()` reads both clocks here, so the event's time is the moment
 *   of the press rather than the moment of a later flush.
 *
 * The `refusal` field is **omitted entirely** on an accepted press, via two object literals rather
 * than `refusal: undefined`: `record.ts`'s header explains why a present-but-undefined key would be
 * a lie the export repeats for every successful tap, and milestone 4's task-3 predicate is
 * `event.refusal === undefined` either way — but only one of the two survives a JSON round trip
 * without a key the schema then has to explain.
 *
 * `label` is the control's own words: a pill's label, an icon's accessible name, a stepper's
 * `noteSpeed increase`. It is what makes a `tap` readable in an export without a lookup table.
 */
export function noteControl(
  control: TapControl,
  label: string,
  refusal?: RefusalKind,
): void {
  const event: TapEvent =
    refusal === undefined
      ? { ...stamp(), kind: 'tap', control, label }
      : { ...stamp(), kind: 'tap', control, label, refusal };
  appendNow(event);
}

/**
 * Log a route as reached, from `TelemetryHost`'s one `usePathname()` effect.
 *
 * Three rules, each with a reason in the header above: `''` is skipped (no route yet), a pathname
 * equal to the last requested one is a no-op (React 19's double-invoked effect), and a request that
 * arrives before the read resolves is remembered and re-applied once after it.
 *
 * `currentScreenKey` follows the **requested** path rather than the appended one, so a `stamp()`
 * taken between a navigation and the read resolving names the screen the player is looking at.
 */
export function recordScreenView(pathname: string): boolean {
  if (pathname === '') return false;
  if (pathname === lastRequestedPath) return false;

  lastRequestedPath = pathname;
  currentScreenKey = screenOf(pathname);

  // Stamped **now**, not at the replay: `atMs`/`wallMs` are the moment the screen was reached, which
  // is the fact the event records. A replay a few milliseconds later must not move them.
  const event: ScreenViewEvent = { ...stamp(currentScreenKey), kind: 'screenView', pathname };

  const live = session;
  if (live !== null && live.record() === null) {
    // The read is in flight. `logSession.append` is a deliberate no-op here, so the stamped event
    // waits for `startRecording`'s continuation rather than being written over a real session.
    pendingScreenView = event;
    return false;
  }

  return appendNow(event);
}

/**
 * Record a survey response: the document's `surveys` entry **and** its event, in one update.
 *
 * One update is the point. Two would be two notifications and two writes for one answer, and would
 * let the array and the log disagree if the second one failed. Never capped — `withSurvey`'s reason.
 */
export function recordSurvey(entry: SurveyEntry): boolean {
  const event: SurveyEvent = { ...stamp(), kind: 'survey', survey: entry };
  return commit(event, record => appendEvent(withSurvey(record, entry), event));
}

/**
 * Submit the SUS — the one write `app/sus.tsx` makes, and the reason the questionnaire cannot
 * half-submit even if a screen forgets to gate its own button.
 *
 * `answers` is the screen's whole answer set, half-filled state included: the parameter is
 * `SusAnswerInput` rather than `SusAnswers` precisely because it is normal for the caller to hold
 * `readonly (SusPoint | null)[]` while a tester is still working down the ten rows.
 *
 * # The gate and the arithmetic are `sus.ts`'s, and they are asked here rather than trusted
 *
 * `recordSurvey` validates nothing — it is the *document's* writer, and a record written from a
 * hand-edited payload has to be storable. This function is the *instrument's* writer, so it is the
 * one that refuses. It calls `scoreSus`, which returns `null` for anything incomplete, out of range
 * or the wrong length, and a `null` is a **refusal that writes nothing** rather than a `0` or a
 * partial score — the same rule `answerSeq` applies to a point outside 1–7.
 *
 * The `satisfies SusPoint[]` is not decoration: `isComplete` is a type predicate that narrows the
 * caller's array, and this is where the narrowing becomes the `SusAnswers` the document stores. A
 * score that came back non-`null` therefore *cannot* be paired with an answer set the compiler has
 * not seen through the gate.
 *
 * # One stamp, one update
 *
 * `answeredAtMs` is `stamp().wallMs` — never a second `Date.now()`, for `answerSeq`'s reason: this
 * file has one clock seam, and the entry and its event must not disagree about when the response
 * landed. Entry and event are committed together, so the export's `surveys` array and its `survey`
 * events describe one response identically.
 *
 * # What it does *not* do
 *
 * No idempotency. Unlike a SEQ, which is tied to a task that flips to `answered` and so cannot be
 * answered twice, a SUS is not attached to anything: a double tap that the screen's own `submitted`
 * flag failed to catch would write two entries. `withSurvey`'s header says the array is never capped
 * and never deduplicated, so this is a screen-side guard by design; `susScreen.test.ts` is what
 * pins it.
 */
export function submitSus(answers: SusAnswerInput): boolean {
  const scored = scoreSus(answers);
  if (scored === null || !isComplete(answers)) return false;

  const at = stamp();
  const entry: SurveyEntry = {
    surveyKind: 'sus',
    answers: answers satisfies SusAnswers,
    raw: scored.raw,
    score: scored.score,
    answeredAtMs: at.wallMs,
  };
  const event: SurveyEvent = { ...at, kind: 'survey', survey: entry };

  return commit(event, record => appendEvent(withSurvey(record, entry), event));
}

/**
 * Record a finished run: the document's `runs` entry **and** its event, in one update.
 *
 * The entry is `record.ts`'s `RunEntry` — the result card plus the run's own coins — and the event
 * is that value plus the clocks, so the export's `runs` array and its `run` events describe one run
 * identically rather than twice. Called from `app/game.tsx`'s handoff in milestone 3.
 */
export function recordRun(entry: RunEntry): boolean {
  const event: RunEvent = { ...stamp(), ...entry, kind: 'run' };
  return commit(event, record => appendEvent(withRun(record, entry), event));
}

/* -------------------------------------------------------------------------- */
/* The Test Kit                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Hand one event to the running task, and finish it if this event completes it.
 *
 * **Called once per append, from `commit`, and never from a pathname effect.** Three of the four
 * tasks complete on events that do not change the route — task 2 on a `settingChange` while the
 * tester stands on `/settings`, task 3 on an equip tap on `/customization`, task 4 on a sheet tap on
 * `/home` — so a dispatch keyed on navigation would complete only task 1. The plan's decision 4 says
 * "on each pathname change"; this is the correction, and the reason is in `testKit.ts#observe`: it
 * takes the *event*.
 *
 * Inert when no run is active, which is the whole of how milestone 2's notification counts survive
 * this milestone: those tests start no task, so this function returns on its first line.
 *
 * On a completion it writes, in **one** update, the task's timing (`awaiting-seq` — the SEQ has not
 * been asked yet) and the `taskDone` event, then publishes the request the host pushes. `observe`'s
 * returned run is stored **before** the request is published, which is the one-shot discipline that
 * makes React 19's development double-invoke cost nothing.
 *
 * `before` is the record as it stood before the append that produced `event`. It may be `null`
 * (nothing recording, or the read in flight), in which case there is nothing to dispatch into.
 */
function dispatchKit(event: TelemetryEvent, before: TelemetryRecord | null): void {
  const run = activeRun;
  if (run === null || before === null) return;

  const observed = observe(event, run, before);
  if (!observed.completed) return;

  const timing = completeRun(observed.run);
  if (timing === null) return;

  // The task is over, so the run ends here and the *owed question* is what carries its id onward.
  // Clearing `activeRun` is not tidiness: `startTask` refuses `'already-running'` while a run is
  // held, so a finished task left in this slot would make every later *Start task* dead until the
  // app was relaunched. `observe`'s `presented` mark is kept for the same claim one level down — a
  // caller that holds the returned run is told `completed: false` on every later delivery.
  activeRun = null;
  seqRequested = timing.entry.taskId;
  kitRevision += 1;

  // The timing and its event in one update, so the document's `tasks` array and the log cannot
  // disagree, and one notification covers the event, the timing and the kit's change together.
  mutate(record => appendEvent(withTask(record, timing.entry), timing.event));
}

/**
 * Start one task — the panel's *Start task*.
 *
 * A refusal is an answer, not a throw: `'already-running'` when a task is in progress and
 * `'unknown-task'` when the id is not in `KIT_TASKS`. Both come from the pure `startTask`, so the
 * rule is `testKit.test.ts`'s rather than a screen's.
 *
 * The run is installed **before** the `taskStart` event is appended, so a start that happens to
 * complete on its own start event (none do today, but the ordering is the contract) would find the
 * run in place. A start with nothing recording still installs the run: the timer is the panel's, and
 * refusing to start because the log is not ready would make *Start task* dead for the first
 * milliseconds after a cold launch. The event is dropped in that window, which is `logSession`'s
 * documented cost rather than a second one.
 */
export function startKitTask(id: string): KitStartResult {
  const outcome = startTask(id, stamp(), activeRun);
  if (!outcome.ok) return { started: false, reason: outcome.reason };

  activeRun = outcome.run;
  kitRevision += 1;
  appendNow(outcome.event);
  return { started: true };
}

/**
 * Abandon the running task — the UI-error signal, and the only producer of `'cancelled'`.
 *
 * `abandonRun`'s `null` is the guard the milestone-4 module built for exactly this call: a run that
 * already completed must not be replaced by an abandoned timing, because `withTask` upserts by
 * `taskId` and would silently delete a delivered SEQ response. A run with no `completedAt` cannot
 * hit that branch, and the `null` handling below is still written out rather than assumed.
 *
 * Returns whether anything was abandoned — `false` when no task was running, and when the timing was
 * refused.
 */
export function cancelKitTask(reason: string = KIT_ABANDON_REASON): boolean {
  const run = activeRun;
  if (run === null) return false;

  const timing = abandonRun(run, stamp(), reason);
  if (timing === null) return false;

  const moved = mutate(record => appendEvent(withTask(record, timing.entry), timing.event));
  activeRun = null;
  // The request goes with the run: a cancelled task owes no SEQ, and a pending request after a
  // cancel would raise a modal for a task the tester just gave up on.
  if (seqRequested === run.taskId) seqRequested = null;
  kitRevision += 1;
  refresh();
  return moved;
}

/**
 * Answer the SEQ — the one write the modal makes.
 *
 * Three things in **one** update: the entry moves from `awaiting-seq` to `answered`, the response is
 * added to `surveys`, and the `survey` event is appended. One update is the point, for
 * `recordSurvey`'s reason: two would be two notifications and two writes for one answer, and could
 * let the array and the log disagree.
 *
 * `answeredAtMs` is `stamp().wallMs` — **never a second `Date.now()`**. This file has one clock seam
 * and `telemetryScreens.test.ts` counts the two clock references in it, so a third read would be
 * both a test failure and a second place the clocks could disagree.
 *
 * A refusal is `false` and **writes nothing**: no task is awaiting a SEQ for that id (already
 * answered, cancelled, or never started). That is the branch `app/seq.tsx`'s refusal card exists for
 * — a deep link to `/seq`, or a double tap on a pill.
 */
export function answerSeq(taskId: string, answer: number): boolean {
  if (!isSeqPoint(answer)) return false;

  const record = session?.record() ?? null;
  if (record === null) return false;

  const pending = record.tasks.find(task => task.taskId === taskId && task.outcome === 'awaiting-seq');
  if (pending === undefined) return false;

  const at = stamp();
  const entry: SurveyEntry = {
    surveyKind: 'seq',
    taskId,
    answer: answer satisfies SeqPoint,
    answeredAtMs: at.wallMs,
  };
  const event: SurveyEvent = { ...at, kind: 'survey', survey: entry };

  const moved = mutate(live =>
    appendEvent(withSurvey(withTask(live, { ...pending, outcome: 'answered' }), entry), event),
  );

  seqRequested = null;
  kitRevision += 1;
  refresh();
  return moved;
}

/* -------------------------------------------------------------------------- */
/* Lifetime                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * What `startRecording` hands back: the read, and the one call that ends the session.
 *
 * `load` is a function returning the promise rather than the promise itself, so the host reads
 * `void created.load()` — `SaveHost.tsx`'s call form verbatim. The read itself starts inside
 * `startRecording`, so a caller that never touches `load` still records: the promise is already in
 * flight and the continuation above still replays the pending view.
 */
export type RecordingHandle = {
  /** The read's promise — already in flight. Resolves when the read lands. Never rejects. */
  load(): Promise<LogOutcome>;
  /** Flush what is pending, remove the lifecycle listener, and publish `null`. */
  stop(): void;
};

/** Everything a recording is given. The clock, the storage and the lifecycle source are injected. */
export type StartRecordingOptions = {
  /** The backend. `TelemetryHost.tsx` passes `asyncStorageStore`; a test passes `createMemoryStore()`. */
  readonly storage: KeyValueStore;
  /** The wall clock, for `wallMs` and for the session id's seed. `Date.now` unless injected. */
  readonly now?: () => number;
  /** The monotonic clock, for `atMs`. `performance.now()` unless injected. */
  readonly monotonicNow?: () => number;
  /** The ring buffer's size. `EVENT_CAPACITY` unless a test wants a smaller one. */
  readonly capacity?: number;
  /** The coalescing window. `LOG_DEBOUNCE_MS` unless a test wants a shorter one. */
  readonly delayMs?: number;
  /** `AppState.addEventListener('change', …)`, in the shape `logSession.ts` asks for. */
  readonly subscribeAppState?: (listener: (state: string) => void) => () => void;
  /** Mints the session id when nothing stored is readable. `logSession.ts`'s default unless injected. */
  readonly newSessionId?: (wallMs: number) => string;
};

/**
 * Start recording — the one caller of `createLogSession`, so the session's lifetime is the host's.
 *
 * **Any live session is stopped first.** Two sessions would be two timers racing one storage key,
 * and React 19's sequential StrictMode mount/unmount makes an overlap unlikely rather than
 * impossible; the second writer would be the one whose payload survived.
 *
 * The clocks are installed here because this is the seam, and the remembered screen view is cleared
 * here because each recording session begins with no view — the remount that logs the current screen
 * again is that rule working, not a leak.
 *
 * `load` is fire-and-forget from the host's point of view: it resolves in milliseconds, it never
 * rejects, and there is nothing to render differently while it is in flight.
 */
export function startRecording(options: StartRecordingOptions): RecordingHandle {
  const previous = session;
  session = null;
  previous?.stop();
  lastRequestedPath = null;
  pendingScreenView = null;
  // A session boundary ends any task in progress: a run is this recording's, and a run left behind
  // would make the next session's first append dispatch into it. Done **before** the single
  // `refresh` below, so a boundary is one notification rather than two.
  forgetKit();
  // The old session's published record is no longer live. `refresh` notifies only if there was one.
  refresh();

  readWallClock = options.now ?? Date.now;
  readMonotonicClock = options.monotonicNow ?? (() => performance.now());

  const created = createLogSession({
    storage: options.storage,
    now: readWallClock,
    capacity: options.capacity,
    delayMs: options.delayMs,
    subscribeAppState: options.subscribeAppState,
    newSessionId: options.newSessionId,
  });
  session = created;

  let stopped = false;

  /**
   * The read's continuation: publish the record, then replay the one view requested before it.
   *
   * A session stopped while its read was in flight, or superseded by a newer one, must not publish
   * and must not replay a view into somebody else's record.
   */
  function finish(outcome: LogOutcome): LogOutcome {
    if (stopped || session !== created) return outcome;

    // The replay: exactly one screen view, once, through the same append everything else uses.
    // Without this every cold launch silently loses the view it mounted on, because the host's
    // pathname effect always fires before this promise settles.
    const pending = pendingScreenView;
    pendingScreenView = null;
    if (pending !== null) appendNow(pending);

    refresh();
    return outcome;
  }

  const loading = created.load().then(finish);
  return {
    load: () => loading,
    stop(): void {
      if (stopped) return;
      stopped = true;
      // `logSession.stop` flushes what the debounce still held, so an unmount cannot drop the last
      // 400 ms of play.
      created.stop();
      if (session === created) {
        session = null;
        // The recording is over, so the kit's run is too — see `forgetKit`'s note on why this is
        // load-bearing rather than tidy.
        forgetKit();
        refresh();
      }
    },
  };
}

/**
 * Forget the live recording: stop it, publish `null`, and forget the remembered screen view.
 *
 * **The stored log is not removed.** This is the in-memory half — what a test's `beforeEach` and a
 * deliberate "start over" in the app use — and the key belongs to the delete-everything chain, which
 * is the only caller allowed to lose a researcher's bytes.
 *
 * Notifies once, and only if something was published. A session stopped by this call writes nothing
 * afterwards: `reset` drops the reference *before* `stop()` runs, so the flush `stop()` performs is
 * the last write and no later `append` can reach the stopped session.
 */
export function reset(): void {
  const live = session;
  session = null;
  lastRequestedPath = null;
  pendingScreenView = null;
  forgetKit();
  live?.stop();
  refresh();
}
