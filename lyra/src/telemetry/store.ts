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
 * the event log about a response that happened. `withTask` is exported by `record.ts` and
 * deliberately not wrapped here: producing a `TaskEntry` is milestone 4's vocabulary (a `KIT_TASKS`
 * id, an `awaiting-seq` outcome), and a `recordTask` invented now would be a second spelling of it.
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
 * - **No task upsert, no SEQ presenter** — milestones 4 and 5.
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
import { KIT_CONTROLS } from './testKit';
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

/** Notify every subscriber. Called only when something a subscriber can see changed. */
function notify(): void {
  for (const listener of listeners) listener();
}

/**
 * Publish the session's record, if it is not the one already published.
 *
 * The one place `published` changes, so the freeze and the notification cannot diverge: a caller
 * mutates through `logSession` and then calls this, and the identity check is what makes "one
 * `append` that changed nothing notifies nothing" true rather than hoped for.
 */
function refresh(): void {
  const record = session?.record() ?? null;
  if (record === publishedFrom) return;
  publishedFrom = record;
  published = record === null ? null : freezeRecord(record);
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
 * The identity comparison is the whole story: `appendEvent` returns its input by identity for a
 * re-delivered event, `withSurvey`/`withRun` always build a new record, and `logSession.update`
 * returns the unchanged record when nothing is pending.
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
  refresh();
  return after !== null && after !== before;
}

/** Append one event. `false` when nothing was recording, or when the event changed nothing. */
function appendNow(event: TelemetryEvent): boolean {
  return mutate(record => appendEvent(record, event));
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
  return mutate(record => appendEvent(withSurvey(record, entry), event));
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
  return mutate(record => appendEvent(withRun(record, entry), event));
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
  // The old session's published record is no longer live. `refresh` notifies only if there was one.
  refresh();

  readWallClock = options.now ?? Date.now;
  readMonotonicClock = options.monotonicNow ?? (() => performance.now());
  lastRequestedPath = null;
  pendingScreenView = null;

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
  live?.stop();
  refresh();
}
