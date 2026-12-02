/**
 * The export document — phase 8, milestone 7.
 *
 * `project-description.md` §3.7 asks for "single-file JSON export through the iOS share sheet" carrying
 * "events, task timings, SUS, SEQ, gameplay results, device/app metadata". This module builds that
 * document and nothing else: it is **pure**, reads no clock, imports no device module and performs no
 * I/O, so `exportPayload.test.ts` can load it under `tsx --test` and assert the payload's shape rather
 * than describing it. `shareExport.ts` beside it is the device half — one `File`, one share call — and
 * is the only file in the app that imports `expo-file-system` or `expo-sharing`.
 *
 * # The one fragile line, and why it is `import type`
 *
 * The device block is `DeviceFacts`, read by `@/spike/deviceFacts#readDeviceFacts`. That module imports
 * `expo-device` and `expo-constants` **at value level**, so a value import here would pull both into
 * `exportPayload.test.ts`'s module graph and the whole suite would fail at *load* rather than at an
 * assertion — the trap `save.test.ts` records for Skia and `settings.ts` records for
 * `@/assets/registry`. `import type` is erased by the compiler, so the shape is shared and the device
 * stays out of the graph. A later "tidy-up" that drops the `type` keyword breaks the suite in a way
 * that looks unrelated to the edit, which is why this paragraph exists.
 *
 * The facts are therefore **injected**: `shareExport.ts` calls `readDeviceFacts()` and passes the plain
 * object in. `deviceFacts.ts` stays the one reader of *device* field names, exactly as its header
 * claims, and it is not edited by this milestone.
 *
 * # `AppFacts` is declared here, and produced there
 *
 * The app manifest's fields (`name`, `version`, `sdkVersion`) are a **different set** from the device's,
 * so they are a second type rather than three more fields on `DeviceFacts`: extending it would edit a
 * phase-4 file this milestone does not own and would blur "what hardware is this" with "what build is
 * this". The pure side owns the shape, because the shape is what the schema document quotes; the device
 * side fills it from `Constants.expoConfig`. Every field is `string | null` for `deviceFacts.ts`'s
 * reason: a simulator or a bare bundle has no manifest, and `unknown` printed by a caller is better than
 * a field that is absent from one export and present in the next.
 *
 * # No clock read, and why the parameter is called `exportedAtMs`
 *
 * `record.ts` reads no clock and `store.ts#stamp` is the app's one telemetry read; a builder that called
 * `Date.now()` itself would be a second read, an untestable function, and a number that could disagree
 * with the `export` event written beside it. So `exportedAtMs` is a parameter, named for the document
 * field it becomes. The caller passes **the same reading** it stamps the event with, which is what makes
 * "the file and the log agree about when this happened" a fact rather than a hope.
 *
 * # `counts` is the truncation alarm
 *
 * Each count is the length of the array it names, computed in the same expression that reads it. A file
 * truncated in transit — the failure a half-written file produces — then shows `counts.events` above
 * `events.length` for a reader who checks, or a JSON parser refusing the text outright. The builder
 * cannot prevent truncation (only `await file.write(...)` can, and `shareExport.ts` does); it can make
 * the result visible.
 *
 * `droppedEvents` is **copied** from the record and never recomputed: the record is the only thing that
 * knows how many events the ring buffer discarded, and a count derived here would be a second opinion
 * about a fact that has one home. It is top-level rather than nested under `session` so a researcher
 * scanning the file's first lines sees it.
 *
 * # The filename
 *
 * `lyra-<sessionId>-<YYYYMMDD-HHmmss>.json`. `sessionId` is `logSession.ts#defaultSessionId`'s base36,
 * which is filesystem-safe by construction, and the timestamp makes two exports sort chronologically in
 * Files rather than collide. **The timestamp is UTC**, not local, and that is the one place this module
 * departs from "a sortable local timestamp": a local rendering repeats an hour at a DST fall-back, so two
 * exports could sort backwards, and the name would differ between two machines given the same document.
 * `exportedAtMs` inside the file is the authoritative wall time, so nothing is lost — only the trailing
 * `Z` that ISO would need is omitted, because a colon-free name is friendlier in a mail attachment list.
 *
 * Two exports inside the same second overwrite one another. That is accepted rather than papered over
 * with a counter or `Date.now()`'s milliseconds: a second press while the sheet is up is the real hazard,
 * and `app/settings.tsx` guards it with `disabled` and a state flag, which is the fix that addresses the
 * cause.
 */

import type { DeviceFacts } from '@/spike/deviceFacts';

import type {
  RunEntry,
  SurveyEntry,
  TaskEntry,
  TelemetryEvent,
  TelemetryRecord,
} from './record';

/* -------------------------------------------------------------------------- */
/* The constants                                                              */
/* -------------------------------------------------------------------------- */

/**
 * The export document's own format version.
 *
 * Distinct from `record.ts#TELEMETRY_SCHEMA_VERSION`, and deliberately: the record's version describes
 * what is on the phone and is checked by `parseRecord` on the launch path, while this one describes what
 * a researcher is holding and is checked by nobody in this app. A future build may change the export's
 * layout without changing the storage format, and a load of an exported file must never be mistaken for a
 * load of the log.
 */
export const EXPORT_SCHEMA_VERSION = 1;

/** The file extension, so the share sheet and a mail client both recognise the payload. */
export const EXPORT_FILE_EXTENSION = 'json';

/**
 * The filename's prefix.
 *
 * Every export from every install starts the same way, so a folder of them sorts by session once the
 * common prefix is filtered out — and a researcher can tell at a glance which files are this app's.
 */
const FILE_PREFIX = 'lyra';

/* -------------------------------------------------------------------------- */
/* The types                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * The app block: which build produced the file.
 *
 * `null` throughout is honest rather than defensive — `Constants.expoConfig` is absent in a bare bundle,
 * and an export from one should say so rather than claim a name. Produced by `shareExport.ts`.
 */
export type AppFacts = {
  /** `expo.name` from the running manifest — "Lyra" in this app. */
  readonly name: string | null;
  /** The marketing version, `expo.version`. */
  readonly version: string | null;
  /** The SDK version from the manifest. `deviceFacts.ts` reads the same field for its own block. */
  readonly sdkVersion: string | null;
};

/**
 * The session the document came from.
 *
 * `startedAtMs` is **wall** ms (`record.ts`'s reading: a researcher reads it as a date, and a monotonic
 * clock has no meaningful origin). `schemaVersion` is the *record's* version, carried so a reader of the
 * exported file can tell which build wrote the events inside it without having the phone.
 */
export type ExportSession = {
  readonly sessionId: string;
  readonly startedAtMs: number;
  readonly schemaVersion: number;
};

/**
 * How many of each entry the document holds — see the header on why this is the truncation alarm.
 *
 * Deliberately **not** a total: four named numbers a reader can check one at a time against four arrays
 * beat a sum that hides which array lost an entry.
 */
export type ExportCounts = {
  readonly events: number;
  readonly tasks: number;
  readonly surveys: number;
  readonly runs: number;
};

/**
 * The whole exported document — the one payload, and the thing `telemetry-schema.md` documents field by
 * field in milestone 8.
 *
 * The four arrays are copied from the record **as the record holds them**: `events` is already the ring
 * buffer's newest-`EVENT_CAPACITY`-events, and `tasks`/`surveys`/`runs` are never capped. Nothing is
 * re-ordered, filtered or normalised here — an export that re-sorted the log would be a second opinion
 * about the session's order, and the order is evidence.
 */
export type ExportDocument = {
  readonly exportSchemaVersion: number;
  readonly exportedAtMs: number;
  readonly device: DeviceFacts;
  readonly app: AppFacts;
  readonly session: ExportSession;
  readonly events: readonly TelemetryEvent[];
  readonly tasks: readonly TaskEntry[];
  readonly surveys: readonly SurveyEntry[];
  readonly runs: readonly RunEntry[];
  readonly droppedEvents: number;
  readonly counts: ExportCounts;
};

/* -------------------------------------------------------------------------- */
/* Building                                                                   */
/* -------------------------------------------------------------------------- */

/** What `buildExport` needs. An options object, for the reason in the note below. */
export type BuildExportOptions = {
  /** The live (or stored) record. Read, never written. */
  readonly record: TelemetryRecord;
  /** `readDeviceFacts()`'s return, passed in as a plain object — see the header. */
  readonly facts: DeviceFacts;
  /** The manifest's fields, produced by `shareExport.ts`. */
  readonly appFacts: AppFacts;
  /** Wall-clock ms, and the same reading the caller stamps the `export` event with. */
  readonly exportedAtMs: number;
};

/**
 * Build the export document from a record and the injected facts.
 *
 * Takes **one options object** rather than four positional arguments, which is a deliberate departure
 * from the plan's prose and matches `createLogSession` and `startRecording` in this same directory. Two
 * of the four arguments are object-shaped and adjacent, so a positional call can be mis-ordered with no
 * type error — a `facts`/`appFacts` swap would compile, and only the exported file would say so.
 *
 * **Pure and total.** No clock, no I/O, no throw: every input a caller can produce yields a document.
 * It does not mutate `record` — the arrays are copied into the new object and the record is untouched,
 * which `exportPayload.test.ts` asserts by identity, because a builder that wrote to the live record
 * would be a change nothing notified on.
 */
export function buildExport({
  record,
  facts,
  appFacts,
  exportedAtMs,
}: BuildExportOptions): ExportDocument {
  return {
    exportSchemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAtMs,
    device: { ...facts },
    app: { ...appFacts },
    session: {
      sessionId: record.sessionId,
      startedAtMs: record.startedAtMs,
      schemaVersion: record.schemaVersion,
    },
    events: [...record.events],
    tasks: [...record.tasks],
    surveys: [...record.surveys],
    runs: [...record.runs],
    // Copied, never recomputed — see the header.
    droppedEvents: record.droppedEvents,
    counts: {
      events: record.events.length,
      tasks: record.tasks.length,
      surveys: record.surveys.length,
      runs: record.runs.length,
    },
  };
}

/* -------------------------------------------------------------------------- */
/* The filename                                                               */
/* -------------------------------------------------------------------------- */

/** Two decimal digits, zero-padded. `padStart` rather than `Intl`: no locale, no surprises. */
function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * A wall-clock ms as `YYYYMMDD-HHmmss`, in **UTC**.
 *
 * UTC because the name must sort: `20260314-095959` before `20260314-100000` is a promise a local
 * rendering cannot keep across a DST fall-back, where the same hour occurs twice. `20260314-100000`
 * before `20260315-090000` is the same promise, and it falls out of the fixed-width fields.
 */
function compactTimestamp(ms: number): string {
  const at = new Date(ms);
  const date = `${at.getUTCFullYear()}${pad(at.getUTCMonth() + 1)}${pad(at.getUTCDate())}`;
  const time = `${pad(at.getUTCHours())}${pad(at.getUTCMinutes())}${pad(at.getUTCSeconds())}`;
  return `${date}-${time}`;
}

/** What `exportFileName` needs. */
export type ExportFileNameOptions = {
  /** The record's session id — base36, already filesystem-safe. */
  readonly sessionId: string;
  /** Wall-clock ms of the export, injected: this function reads no clock either. */
  readonly exportedAtMs: number;
};

/**
 * The file's name: `lyra-<sessionId>-<YYYYMMDD-HHmmss>.json`.
 *
 * Pure for the same reason `buildExport` is: the same `(sessionId, exportedAtMs)` must produce the same
 * name every time, which is what lets a toast print a filename the file system will actually hold and
 * lets a test assert it. No `/`, `:`, space or locale-dependent character appears, so the name is safe
 * on iOS, in a zip and in a mail attachment list.
 */
export function exportFileName({ sessionId, exportedAtMs }: ExportFileNameOptions): string {
  return `${FILE_PREFIX}-${sessionId}-${compactTimestamp(exportedAtMs)}.${EXPORT_FILE_EXTENSION}`;
}
