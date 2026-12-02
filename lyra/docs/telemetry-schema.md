# The telemetry export schema — phase 8

One tester's session leaves this app as **one JSON file**. This document describes that file
field by field, so a researcher holding it can read it without the phone, the build or this
repository. It is written **from** `src/telemetry/exportPayload.ts` and `src/telemetry/record.ts`,
not from memory, and `npm run telemetry:check` is what keeps it that way: the gate builds a maximal
export from the real builder, walks every key path the code writes, and refuses when this document
names a field the code does not write **or** misses a field it does. Both directions, because a
document that only gains rows as the code gains fields still ships the fields the code dropped.

Two consequences of that gate, which explain the document's shape:

- **The field names are in tables, and only in tables.** The gate reads the tables whose first
  column is headed **Field**, and never the prose. So a sentence here may say `events[].timingMs`
  without that being a claim the gate checks, and a claim the gate checks is always a table row.
- **The constants below are compared as strings.** `EVENT_CAPACITY` in this document is `5000`
  because `record.ts` exports `5000`, and the row is a failure the moment the two disagree.

What the gate cannot check is whether a sentence is *true*. That is a review question, and it is
why the several places where this file says "nothing in this app does X" are marked as prose claims
rather than dressed up as fields.

---

## 1. What this file is, and what reads it

### 1.1 `exportSchemaVersion`, and the honest half of its compatibility rule

`exportSchemaVersion` is **`1`**. It is a different constant from the record's
`schemaVersion` (`1` as well, today, and deliberately its own number): the record's version
describes what is stored on the phone and is checked by `parseRecord` on every launch, while this
one describes what a researcher is holding. They may move independently — a build can change the
export's layout without touching the storage format, and a file that a Mac opens must never be
mistaken for the log the app loads.

**The compatibility rule, stated with the half that is uncomfortable:** a file carrying an
`exportSchemaVersion` this document does not describe should be read against the version it names,
and **nothing in this app reads an exported file at all**. `exportPayload.ts` writes the document
and nothing imports it back; there is no import route, no schema validator at read time and no
migration for an export. The version exists so that a future reader — a person, a spreadsheet, a
script somebody writes in another repository — can tell which layout they are looking at. Within
this build the two numbers are both `1`; treating them as one number would be the mistake this
paragraph exists to prevent.

The **record's** version is stricter, and the strictness is a decision: `parseRecord` refuses any
version other than `1` with `unknown-version` and has **no migration**, because a refused log costs
a session of research data while a version-1 save has to be migrated because it holds a player's
purchases. That asymmetry is stated in `record.ts`'s header and is inherited, not re-decided here.

### 1.2 The file's name and the shape of its name

`lyra-<sessionId>-<YYYYMMDD-HHmmss>.json`.

- The prefix is the same for every export from every install, so a folder of them sorts by session
  once it is filtered, and a researcher can tell at a glance which files are this app's.
- `sessionId` is base36 (`defaultSessionId` in `logSession.ts`), which is filesystem-safe by
  construction.
- The timestamp is **UTC**, not local. A local rendering repeats an hour at a DST fall-back, so two
  exports could sort backwards and the same document would name itself differently on two machines.
  `exportedAtMs` inside the file is the authoritative wall time, so nothing is lost — only the
  trailing `Z` that ISO would need is omitted, because a colon-free name is friendlier in a mail
  attachment list.
- Two exports inside the same second **overwrite one another**. That is accepted rather than
  papered over with a counter: a second press while the share sheet is up is the real hazard, and
  the Settings screen guards it with a disabled button and a state flag, which addresses the cause.

---

## 2. The top-level document

Eleven keys. The four arrays are copied out of the record **as the record holds them**: `events` is
already the ring buffer's newest `EVENT_CAPACITY` events, and `tasks`, `surveys` and `runs` are never
capped. Nothing is re-ordered, filtered or normalised — an export that re-sorted the log would be a
second opinion about the session's order, and the order is evidence.

| Field | Type | Units | Meaning |
|---|---|---|---|
| `exportSchemaVersion` | number | — | This document's version. §1.1. |
| `exportedAtMs` | number | epoch ms | When the file was built. Wall clock, and the same reading the `export` event carries — the caller passes one reading into both, so the file and the log cannot disagree about when this happened. |
| `device` | object | — | The handset. §2.1. |
| `app` | object | — | The build. §2.2. |
| `session` | object | — | The stored log this came from. §2.3. |
| `events` | array | — | The event log, oldest first. §3. |
| `tasks` | array | — | One entry per timed Test Kit task. Never capped. §4. |
| `surveys` | array | — | Every survey response, in the order answered. Never capped. §5. |
| `runs` | array | — | Every finished run, in the order finished. Never capped. §6. |
| `droppedEvents` | number | events | How many events the ring buffer discarded. **Copied from the record, never recomputed.** §7. |
| `counts` | object | — | Four array lengths. The truncation alarm. §2.4. |

### 2.1 `device` — the handset

Every field is `string | null` (except `isDevice`), and `null` is honest rather than defensive: an
unreadable platform says so rather than claiming a value. These field names are verified against
`expo-device@58.0.5` and `expo-constants@58.0.16` in `src/spike/deviceFacts.ts`, which is the one
reader of them.

| Field | Type | Units | Meaning |
|---|---|---|---|
| `device.modelName` | string \| null | — | iOS: `iPhone XS Max`. |
| `device.modelId` | string \| null | — | The hardware identifier, `iPhone11,2`. |
| `device.osVersion` | string \| null | — | iOS version, `18.1`. |
| `device.osBuildId` | string \| null | — | The OS build, `22B83`. |
| `device.sdkVersion` | string \| null | — | The project's SDK version from the running manifest. |
| `device.expoVersion` | string \| null | — | Expo Go's own version. `null` outside Expo Go. |
| `device.executionEnvironment` | string | — | Stringified: `storeClient` in Expo Go. |
| `device.isDevice` | boolean | — | `false` on a simulator. Recorded because a simulator verdict is not a device verdict. |

### 2.2 `app` — the build

A **different set** of fields from `device`, which is why it is a second object rather than three
more keys on the first: "what hardware is this" and "what build is this" are different questions.

| Field | Type | Units | Meaning |
|---|---|---|---|
| `app.name` | string \| null | — | `expo.name` from the running manifest — `Lyra`. |
| `app.version` | string \| null | — | The marketing version, `expo.version`. |
| `app.sdkVersion` | string \| null | — | The SDK version from the manifest. Read by both blocks; neither owns the other's shape. |

`null` throughout is what "this build does not say" looks like in JSON — a bare bundle has no
manifest — and a caller that wants a word (`deviceFacts.ts#orUnknown`) decides that at the point of
display rather than here.

### 2.3 `session` — which log this is

| Field | Type | Units | Meaning |
|---|---|---|---|
| `session.sessionId` | string | — | Base36, filesystem-safe, and stable across relaunches. §9 says why. |
| `session.startedAtMs` | number | epoch ms | When the stored log began. **Wall** clock: a researcher reads it as a date, and a monotonic clock has no meaningful origin to print. |
| `session.schemaVersion` | number | — | The **record's** version, carried so a reader can tell which build wrote the events without having the phone. §1.1. |

### 2.4 `counts` is the truncation alarm

Each count is the length of the array it names, computed in the same expression that reads it. A
file truncated in transit — the failure a half-written file produces — then shows `counts.events`
above `events.length` for a reader who checks, or a JSON parser refusing the text outright. The
builder cannot prevent truncation (only `await file.write(...)` can, and `shareExport.ts` does); it
can make the result visible.

Deliberately **not** a total: four named numbers a reader can check one at a time beat a sum that
hides which array lost an entry.

| Field | Type | Units | Meaning |
|---|---|---|---|
| `counts.events` | number | events | `events.length` in the same build. |
| `counts.tasks` | number | tasks | `tasks.length`. |
| `counts.surveys` | number | responses | `surveys.length`. |
| `counts.runs` | number | runs | `runs.length`. |

---

## 3. The events

Ten kinds, discriminated on `kind`. Every event carries the same four base fields, and then its
own.

### 3.1 The base: two clocks and a screen

Every event carries **both** clocks, and which one a duration uses is a rule rather than a
preference:

- **`atMs` — the monotonic clock** (`performance.now()` at the seam). Every **duration** in this
  file is a difference of `atMs`: task elapsed time, the ordering of events, the interval between
  two taps. It is the one clock that cannot be moved by an NTP step or a manual clock change.
- **`wallMs` — `Date.now()`.** "When in the day did this happen." A researcher reads it as a date
  and a time; it is what you compare against a video recording or a session diary.

`atMs` is **not comparable between two files**. Across a relaunch it is, and that is not what
`store.ts` says: the measured 2026-12-02 session began at `48 259 729.543083` (13.4 hours), and the
shipped React Native source settles why. `performance.now()` on iOS resolves to React Native's
`NativePerformance::now()`, whose own comment reads *"this is the duration from system boot to now,
instead of from app startup"* (`ReactCommon/react/nativemodule/webperformance/NativePerformance.cpp`),
and that resolves to `std::chrono::steady_clock` — `mach_absolute_time` on Apple platforms
(`ReactCommon/react/timing/primitives.h`). It is a **boot-relative** clock, not a process-relative
one.

The consequences, which are the opposite of the "restarts in each process" reading:

- Two events from two **launches** of the app are comparable, because both read the same
  boot-anchored clock. A log spanning a relaunch has **one** monotonic segment.
- The seam is a **device reboot**, not a relaunch: `mach_absolute_time` restarts at boot, so a task
  that spans a reboot reports `clockWentBackwards: true` (§4.1).
- Nothing about this makes `atMs` comparable between two *files* — two phones boot at different
  times, and one phone's second boot starts over. `session.startedAtMs` and `wallMs` remain the only
  cross-file anchors.

`wallMs` does not restart and can step. Both clocks are needed, and neither substitutes for the
other.

| Field | Type | Units | Meaning |
|---|---|---|---|
| `events[].atMs` | number | ms, monotonic | Monotonic ms at the seam. Durations are differences of this. |
| `events[].wallMs` | number | epoch ms | `Date.now()` at the seam. "When in the day". |
| `events[].screen` | string | — | The normalised route key — `screenOf(pathname)`: query and trailing slash stripped, so `/settings/` and `/settings` are one screen. |
| `events[].kind` | string | — | One of the ten in §3.2. The discriminant. |

`atMs` is **not** comparable between two different exports, and `wallMs` is. A reader who compares
`atMs` across two files will conclude that both sessions began at 0 ms. That is correct and
useless; `session.startedAtMs` is the anchor for cross-session comparison.

### 3.2 The ten kinds

| Kind | What it records | Produced by |
|---|---|---|
| `screenView` | A route was reached. A modal over a screen is **two** views, because there are two screens and the entry is what proves the modal appeared. | `TelemetryHost`'s single `usePathname()` effect, through `store.ts#recordScreenView`. |
| `tap` | A control was pressed, accepted or refused. | Every instrumented control; `store.ts#noteControl`. |
| `settingChange` | A settings row moved, with both sides so a rate is arithmetic rather than inference. | `app/settings.tsx`'s existing `setSetting`/`bumpSettingValue` call sites. |
| `judgement` | One judged note. The events that approach `EVENT_CAPACITY`. | `app/game.tsx`'s `lastJudgedTiming` effect, once per judgement. |
| `run` | A finished run, carrying the whole result card. | `app/game.tsx`'s handoff, through `store.ts#recordRun`. |
| `taskStart` | A timed Test Kit task started. | The Settings Test Kit panel, through `store.ts#startKitTask`. |
| `taskDone` | A timed task reached its target. | The kit's dispatch, when a completion predicate fires. |
| `taskAbandoned` | A timed task was abandoned — the UI-error signal. | The panel's cancel, through `store.ts#cancelKitTask`. |
| `survey` | A survey was answered. The response is the same entry `surveys` holds. | `sus.ts`/`seq.ts` screens, through `store.ts#recordSurvey` and `#answerSeq`. |
| `export` | An export was produced. | `app/settings.tsx`, after `shareSessionExport` returns. |

### 3.3 `screenView`

| Field | Type | Units | Meaning |
|---|---|---|---|
| `events[].pathname` | string | — | The pathname **verbatim**, query and all. `screen` is the normalised copy, and having both means a deep link can be told from a plain route. |

`usePathname()` reports a modal's own path while it is up, so `/pause`, `/shop-item` and `/seq` are
logged as views of their own and never collapsed into the screen underneath. That is a recorded
fact rather than a filter: the `/seq` view is the entry that proves the Single Ease Question was
asked.

### 3.4 `tap`

| Field | Type | Units | Meaning |
|---|---|---|---|
| `events[].control` | string | — | Which control was pressed: `pill`, `icon`, `tab`, `stepper`, `toggle`, `slider`, `purchase`, `equip`, `sheet`. |
| `events[].label` | string | — | The control's own words — a pill's label, an icon's accessible name, `noteSpeed increase`. What makes a tap readable without a lookup table. |
| `events[].refusal` | string | — | **Present only when the press was refused**, and one of the six in §8. An accepted press has **no `refusal` key at all**. |

### 3.5 `settingChange`

| Field | Type | Units | Meaning |
|---|---|---|---|
| `events[].key` | string | — | The setting's key: `noteSpeed`, `offsetMs`, `bgBrightness`, `tapSounds`, `mascotOn`, `sfxVolume`, `bgmVolume`, … |
| `events[].from` | number \| boolean | the setting's own unit | The value before. Volumes and note speed are numbers; toggles are booleans. |
| `events[].to` | number \| boolean | the setting's own unit | The value after. `noteSpeed` is in note-speed units (11.0–20.0, one decimal); volumes are 0–100. |

Both sides are carried so a rate of change is `to − from` rather than an inference from a sequence
of `to`s that may be days apart.

### 3.6 `judgement`

| Field | Type | Units | Meaning |
|---|---|---|---|
| `events[].songId` | string | — | The chart's song id, e.g. `overclock`. |
| `events[].difficulty` | string | — | `easy`, `normal`, `hard`, `expert`. |
| `events[].noteIndex` | number | index into the chart's `notes` | Which note was judged, so a judgement names its note. |
| `events[].judgement` | string | — | `perfect`, `great`, `good`, `bad`, `miss` — the five tiers, best to worst. |
| `events[].timingMs` | number | ms, signed | The offset between the press and the note's hit time. **Negative is early, positive is late.** Absent on a `miss`, which has no press to measure. |

These are the events that approach the cap: the largest shipped chart is 207 notes, so one Expert
run is ~207 judgement events.

### 3.7 `run`

The event carries the whole result card plus the run's own coins, and the document's `runs` array
carries the same two values — declared once in `record.ts` and reused, so the log and the array
cannot describe one run differently.

| Field | Type | Units | Meaning |
|---|---|---|---|
| `events[].result` | object | — | The result card. §6.1. |
| `events[].coins` | number | coins | The run's own income (`RunReward.coinsFromRun`). The mission payout is a separate payment and is not part of "gameplay results". |

### 3.8 `taskStart`, `taskDone`, `taskAbandoned`

| Field | Type | Units | Meaning |
|---|---|---|---|
| `events[].taskId` | string | — | One of the four in §7.1. |
| `events[].reason` | string | — | Why a task was abandoned. Present on `taskAbandoned` only, and its value is `cancelled` — the one refusal §8 reserves for this. |

`taskStart` and `taskDone` carry only the base fields plus `taskId`. The timing itself lives in
`tasks`, because a task's entry is **upserted** (see §4) rather than appended once.

### 3.9 `survey`

| Field | Type | Units | Meaning |
|---|---|---|---|
| `events[].survey` | object | — | One response, exactly as `surveys` holds it. §5. |

The nested entry discriminates on **`surveyKind`**, not `kind`: `kind` is the *event's*
discriminant, and an entry nested inside a `survey` event that also carried `kind: 'sus'` would be
two different kinds in one object.

### 3.10 `export`

| Field | Type | Units | Meaning |
|---|---|---|---|
| `events[].fileName` | string | — | The name the file was written under, §1.2 verbatim. |
| `events[].characters` | number | characters | `JSON.stringify(document).length` — characters, which is what a string `length` counts. Not bytes: a non-ASCII label counts 1 here and more than 1 on disk. |
| `events[].itemCount` | number | events | `counts.events` at the moment of export. What the toast reports. |

Note that the `export` event is appended **after** the file is written, so an export's own event is
not inside the file it describes. `counts.events` in a file is therefore expected to be exactly one
fewer than the count the log holds after that export — that is arithmetic, not loss.

---

## 4. The tasks

One entry per timed task, **upserted by `taskId`** rather than appended. That is what lets a
completed task be written with `outcome: 'awaiting-seq'` and updated in place to `'answered'` when
the SEQ response lands: an append-only array could not express it, and a second function that
patched by index would put the task's identity in the caller's hands.

`tasks` is **never capped**. It is tens of entries, and it is the deliverable.

| Field | Type | Units | Meaning |
|---|---|---|---|
| `tasks[].taskId` | string | — | One of the four in §7.1. The upsert key. |
| `tasks[].startedAtMs` | number | ms, monotonic | `atMs` at the start. |
| `tasks[].completedAtMs` | number | ms, monotonic | `atMs` at the moment the task stopped — the completing event's stamp for a completion, the caller's read for an abandon. Named `completed` for both because a task has one field for "when this stopped", and a `0` there would be a timestamp thirty years in the past. |
| `tasks[].elapsedMs` | number | ms | `completedAtMs − startedAtMs`, **clamped at 0**. This is the duration. |
| `tasks[].elapsedWallMs` | number | ms | The wall-clock span, `wallCompleted − wallStarted`, clamped at 0. §4.1. |
| `tasks[].clockWentBackwards` | boolean | — | `true` when the **monotonic** clock stepped back between the two reads; `elapsedMs` is then 0. |
| `tasks[].outcome` | string | — | `completed`, `abandoned`, `awaiting-seq` or `answered`. §4.2. |
| `tasks[].reason` | string | — | Why the task was abandoned. Present on `abandoned` only. |

### 4.1 Which clock a duration uses — and the sentence that is not flattering

**`elapsedMs` is the duration**, and it is monotonic subtraction. `elapsedWallMs` is carried beside
it for one case:

> **A task that spans a device sleep reports a wall span that includes the sleep.** While the app is
> suspended the monotonic clock may stop, so `elapsedMs` can be far shorter than the time the tester
> was actually away, while `elapsedWallMs` continues to run. Neither is "the" answer: `elapsedMs` is
> the time the app was doing something, and `elapsedWallMs` is the time that passed. A task with a
> large gap between the two was interrupted. That is a fact about the session worth recording rather
> than a number to be silently corrected.

`clockWentBackwards` is the regression case: the monotonic clock stepped back, so `elapsedMs` is
clamped to 0 rather than reported as a negative duration nobody can interpret. On iOS the clock is
boot-relative (§3.1), so **the seam that raises this flag is a device reboot**, not an app relaunch: a
relaunch continues the same boot clock, and a task spanning it reports a real span. A task spanning a
**reboot** reports `elapsedMs: 0` with the flag raised, which is the honest reading of a timer whose
clock restarted underneath it.

This is worth stating carefully because the comment in `store.ts` predicts the other behaviour — that
`performance.now()` restarts at zero in each process, so a relaunch would raise the flag. The
measurement in §3.1 and the React Native source both contradict it. No session has yet spanned either a
relaunch or a reboot, so *neither* behaviour has been observed on a device; what changed is that the
expected one is now the boot-relative one, and `device-testing.md` §11.9 lists the observation as
outstanding.

### 4.2 The four outcomes

| Outcome | What it means |
|---|---|
| `completed` | Declared by the vocabulary, not produced by the shipped build. `completeRun` writes `awaiting-seq` — see below. |
| `abandoned` | The tester gave up on the task, or pressed cancel. The UI-error signal. |
| `awaiting-seq` | The target was reached and the question has not been answered yet. |
| `answered` | The SEQ response arrived; the entry was upserted to say so. |

`awaiting-seq` is the member that makes a force-quit **visible rather than lost**: a task completed
and then killed mid-modal keeps its timing with this outcome, and a researcher reading it can see
that a question was asked and not answered. `completed` is reserved in the vocabulary but no code
path writes it — a `'completed'` written at completion time would have a producer and no meaning,
since the modal has not asked yet.

---

## 5. The surveys

Two instruments, discriminated on **`surveyKind`**. `surveys` is never capped: a dropped SUS
response cannot be reconstructed.

| Field | Type | Units | Meaning |
|---|---|---|---|
| `surveys[].surveyKind`, `events[].survey.surveyKind` | string | — | `sus` or `seq`. The discriminant. |
| `surveys[].answeredAtMs`, `events[].survey.answeredAtMs` | number | epoch ms | **Wall** clock — a researcher reads this as a time of day, and so it is `stamp().wallMs` rather than a second clock read. |

### 5.1 SUS — the System Usability Scale

| Field | Type | Units | Meaning |
|---|---|---|---|
| `surveys[].answers`, `events[].survey.answers` | array of number | 1–5 per item | Ten answers, in item order, one per statement. |
| `surveys[].raw`, `events[].survey.raw` | number | points, 0–40 | The standard formula's sum. |
| `surveys[].score`, `events[].survey.score` | number | points, 0–100 | `raw × 2.5`. The reported number. |

**The formula.** Each item contributes one term, and the term depends on the item's **declared**
polarity rather than on its position:

- a **positively** worded item (1, 3, 5, 7, 9) contributes `point − 1`, so 1 → 0 and 5 → 4;
- a **negatively** worded item (2, 4, 6, 8, 10) contributes `5 − point`, so 1 → 4 and 5 → 0;
- the ten terms sum to `raw`, 0–40, and `score = raw × 2.5`, 0–100.

Polarity is declared per item on purpose. `index % 2` would compute the same numbers today and
would make the item table's order unobservable — reordering two statements would silently reverse
both their scores. Every intermediate value is a multiple of 0.25, which is exact in binary floating
point, so `score === raw * 2.5` is an equality and not an approximation.

**The extremes are 0 and 100, and a constant answer set is 50.** Odd 5 / even 1 → raw 40 → 100;
odd 1 / even 5 → raw 0 → 0. All 1s, all 3s and all 5s each score 50 by construction, which is worth
knowing before using one as a fixture: a constant set cannot catch a reversed parity rule, because
swapping which parity gets `point − 1` merely exchanges which half contributes.

**An incomplete set has no score** — `scoreSus` returns `null`, and the screen's submit is gated on
`isComplete`, which is the same predicate. A set of nine is not "a bit less"; it is a different
instrument.

The wording is Brooke's (1996) **verbatim**, including "the system", because the score is only
comparable to the published norms if the questionnaire is administered unmodified. The screen's
header says so, so a tester reading "the system" knows it means this app.

| Item | Statement | Polarity |
|---|---|---|
| 1 | I think that I would like to use this system frequently. | positive |
| 2 | I found the system unnecessarily complex. | negative |
| 3 | I thought the system was easy to use. | positive |
| 4 | I think that I would need the support of a technical person to be able to use this system. | negative |
| 5 | I found the various functions in this system were well integrated. | positive |
| 6 | I thought there was too much inconsistency in this system. | negative |
| 7 | I would imagine that most people would learn to use this system very quickly. | positive |
| 8 | I found the system very cumbersome to use. | negative |
| 9 | I felt very confident using the system. | positive |
| 10 | I needed to learn a lot of things before I could get going with this system. | negative |

### 5.2 SEQ — the Single Ease Question

One question, seven points, asked after each of the four Test Kit tasks:

> **Overall, how easy was that task?**

**Higher is easier.** 1 is "Very hard" and 7 is "Very easy". A mean of 5.9 means the task was felt
easy, and a screen that drew 7 as "very hard" would silently invert every response in this file.
The direction is stated here because it is the one thing a reader can get backwards.

| Field | Type | Units | Meaning |
|---|---|---|---|
| `surveys[].taskId`, `events[].survey.taskId` | string | — | Which task the question was about — one of the four in §7.1. |
| `surveys[].answer`, `events[].survey.answer` | number | 1–7 | The answer. Higher is easier. |

| Point | Word |
|---|---|
| 1 | Very hard |
| 2 | Hard |
| 3 | Slightly hard |
| 4 | Neutral |
| 5 | Slightly easy |
| 6 | Easy |
| 7 | Very easy |

The modal draws each point's word beneath its pill, and the tap's `label` carries the number and the
word, which is what lets this file be read without a lookup table.

---

## 6. The runs

| Field | Type | Units | Meaning |
|---|---|---|---|
| `runs[].result` | object | — | The result card. §6.1. |
| `runs[].coins` | number | coins | The run's own income. The mission payout is separate. |

`runs` is never capped, and a run is written once at the handoff. Two views of the same run exist —
this array entry and the `run` event — and they carry the same two values by construction.

### 6.1 The result card

| Field | Type | Units | Meaning |
|---|---|---|---|
| `runs[].result.songId`, `events[].result.songId` | string | — | The chart played. |
| `runs[].result.difficulty`, `events[].result.difficulty` | string | — | `easy`, `normal`, `hard`, `expert`. |
| `runs[].result.score`, `events[].result.score` | number | points | The final score. |
| `runs[].result.accuracy`, `events[].result.accuracy` | number | 0–1 | A fraction, **not** a percentage. Formatting is the screen's job. |
| `runs[].result.grade`, `events[].result.grade` | string | — | `SS`, `S`, `A`, `B`, `C`, `D`, `F`. |
| `runs[].result.stamp`, `events[].result.stamp` | string | — | `clear`, `fullCombo`, `allPerfect`, `failed`. |
| `runs[].result.judgementCounts`, `events[].result.judgementCounts` | object | counts | The five tiers' counts. Sums to `noteCount` — the invariant the card exists to show. |
| `runs[].result.judgementCounts.perfect`, `events[].result.judgementCounts.perfect` | number | notes | `Perfect`. |
| `runs[].result.judgementCounts.great`, `events[].result.judgementCounts.great` | number | notes | `Great`. A fifth tier the sketch's four rows do not draw. |
| `runs[].result.judgementCounts.good`, `events[].result.judgementCounts.good` | number | notes | `Good`. |
| `runs[].result.judgementCounts.bad`, `events[].result.judgementCounts.bad` | number | notes | `Bad`. |
| `runs[].result.judgementCounts.miss`, `events[].result.judgementCounts.miss` | number | notes | `Miss`. |
| `runs[].result.maxCombo`, `events[].result.maxCombo` | number | notes | The longest unbroken run of non-miss judgements. |
| `runs[].result.noteCount`, `events[].result.noteCount` | number | notes | Notes **resolved**. `judgementCounts` must sum to this. A cleared run resolves the whole chart; a failed run stops at the note that emptied the health bar, so this is smaller than the chart's length and the card describes the portion the player reached. |
| `runs[].result.outcome`, `events[].result.outcome` | string | — | `cleared` (the song finished), `failed` (health reached zero), `quit` (left from the pause menu). |
| `runs[].result.finishedAtMs`, `events[].result.finishedAtMs` | number | epoch ms | When the run finished, for the card's date line. Wall clock. |

The result card appears in **two places** — the `runs` array and the `run` event — and every row
above names both, because `record.ts` declares `RunEntry` once and reuses it in the event for
exactly this reason: one declaration, one meaning, no chance of the two describing a run differently.
`coins` is the other half of that sharing (§3.7 and §6 name both locations for it).

`outcome: 'quit'` is the one that matters to the Test Kit: a player who leaves mid-song gets a run
record and has **not** completed task 1.

---

## 7. The Test Kit's four tasks

Four tasks, one run at a time. A task is started from the Settings panel with *Start task*; the
timer is the log's own clocks; completion is a **predicate over events**, not a screen the tester
was told to reach. The `target` screen is the panel's hint.

### 7.1 The four ids, and what completes each

| Task id | Target | What completes it |
|---|---|---|
| `play-a-song` | /results | Finishing a song: a `run` event with `outcome: 'cleared'` or `'failed'`. |
| `note-speed` | /settings | A `settingChange` on `noteSpeed` whose `to` is 12.0. |
| `buy-and-equip` | /customization | An accepted purchase tap, then an accepted equip tap — **in that order**, both with no `refusal`. |
| `find-last-score` | /home | An accepted tap on the Home profile sheet (`control: sheet`, `label: profile`) once the session holds at least one finished run. |

Three of the four have a completion condition a reader can get wrong, and each is stated because it
is checkable in this file:

- **`quit` does not complete task 1.** A run with `outcome: 'quit'` is a run record with no
  completion; "from start to finish" is exactly what that excludes.
- **A refused purchase does not complete task 3.** An `already-owned`, `insufficient`, `sold-out`
  or `unknown-item` tap carries a `refusal`, and both halves of task 3 require the field to be
  absent. A tester who already owns both skins cannot complete the task by trying to buy one again,
  and the panel must say so rather than run the timer forever over a task that looks done.
- **The purchase must come after the start.** The predicate is handed a *run-scoped* view of the
  log — events at or after the task's start — so a purchase made before *Start task* does not count.
- **Task 4 needs a run in the session.** `runs.length >= 1` is the "there was a score to find" half;
  the tap is the "the tester found the panel" half. A sheet opened before any run does not complete
  it.

Overshooting task 2 does not break it: a tester who steps to 12.1 and back has still arrived at
12.0, and the event that lands on the target is the one that completes.

---

## 8. The refusals — this file's UI-error signal

Six refusals, and five of them are return values the app already had: this phase did not invent a
vocabulary, it recorded one. `refusal` on a `tap` event is the UI-error signal, and
`taskAbandoned.reason` is the sixth.

| Refusal | What it means |
|---|---|
| `insufficient` | The purchase was refused: the coins were not there. |
| `already-owned` | The purchase was refused: the skin is already owned. |
| `sold-out` | The purchase was refused: the item is not on sale. |
| `unknown-item` | The purchase was refused: the id is not in the catalogue. |
| `not-owned` | The equip was refused: the skin is not owned. |
| `cancelled` | A timed task was abandoned by the tester. |

**An accepted tap has no `refusal` field at all** — not `'none'`, not `null`, not a key holding
`undefined`. `'none'` is not a refusal, and a member of that name in a field called `refusal` would
be a lie the export repeats for every successful tap. In JSON, the difference is visible: an
accepted tap's object simply has one fewer key, and the completion predicates rely on that
(`event.refusal === undefined`).

A researcher counting UI errors should therefore count taps **with** a `refusal` key. Dividing that
by all taps gives the rate for the session; dividing by taps on the controls that can refuse gives
the rate that means something.

---

## 9. `EVENT_CAPACITY`, `droppedEvents`, and what "a session" means

### 9.1 The cap, and the size it was measured at

`EVENT_CAPACITY` is **`5000`**. It is a ring buffer: when an append would exceed the cap, the
**oldest** events are dropped and `droppedEvents` increments by the exact number dropped.

The case it is sized for is judgement events, because they are the only events that arrive per
note. The largest shipped chart is 207 notes (`charts/overclock/overclock.expert.json`), so one
Expert run is ~207 events, a four-task session plus a SUS is well under a hundred, and 5000 is
roughly twenty Expert runs of judgement stream with every other event free.

**The measured size, because "comfortably small" is a claim about bytes:** a record at the full cap
of 5000 judgement events serialises to **852 KB — 852 866 characters, measured 2026-12-02** from a
stream of judgement events across four songs, five tiers and signed timings, serialised with the
shipped `serializeRecord`. `record.test.ts` asserts a **range** rather than the number — over
500 000 characters and under 1 500 000 — so the figure is a measurement and not a contract: a later
change to a judgement event's shape moves the number without this document becoming a lie, and the
date above says when it was taken. The phase plan guessed "a few hundred kilobytes" and the
arithmetic says otherwise; the honest number is the measured one.

That size is why the record is **one** `AsyncStorage` entry. iOS's `AsyncStorage` is file-backed with
no 2 MB per-entry window, which is what makes the single-entry arrangement legal. Raising the cap
past this needs the record split across keys, which is a different design rather than a bigger
number.

### 9.2 `droppedEvents` is the only honest record of a loss

The events dropped are the **oldest** — the session's own beginning, including its `taskStart` and
its first screen views. Without the counter the file would look complete. With it, a researcher
reads "3 events were dropped" rather than facing an unexplained gap.

It is **copied** from the record and never recomputed: the record is the only thing that knows how
many events the ring buffer discarded, and a count derived at export time would be a second opinion
about a fact that has one home. It sits at the top level, not nested under `session`, so a reader
scanning the first lines of the file sees it.

The corollary is worth stating: **this file is authoritative only for the events it holds.** A
non-zero `droppedEvents` means the beginning of the session is gone, and any question about how the
session started cannot be answered from this file.

`tasks`, `surveys` and `runs` are **never** capped, which is why a truncated log can still be a
complete deliverable: the timings and both surveys survive even when the judgement stream is partly
gone.

### 9.3 A "session" is the life of the stored log, not the life of the process

This is the one definition a reader will get wrong by assuming, so it is said plainly:

> A **session** here is the life of the stored log under one key (`lyra.telemetry`), **not** the
> life of the app process.

The record is written to disk as it grows and **adopted on load, `sessionId` and all**: a relaunch
continues the same session rather than starting a new one, so `session.sessionId` and
`session.startedAtMs` are the *first* launch's, and the file a researcher receives may span several
app launches and a force-quit.

What that means in practice:

- `atMs` is **boot-relative** on iOS (§3.1), so a log spanning several *launches* has **one**
  monotonic segment: two events from two launches are directly comparable. A task that spans a device
  **reboot** is the case that reports `elapsedMs: 0` with `clockWentBackwards: true` — the flag is how
  a reader sees that seam. `store.ts`'s comment predicts the per-process reading; the measurement in
  §3.1 and the React Native source both contradict it.
- `wallMs` and `session.startedAtMs` are continuous, so the day and time of the whole session are
  readable even across the seam.
- **`session.startedAtMs` is the moment the record was *minted*, not the earliest event in the file.**
  This was measured, not reasoned about: in the 2026-12-02 session the first event's `wallMs` is
  **68 ms earlier** than `session.startedAtMs`. The cause is `store.ts`'s "the first view is not lost"
  seam — the `screenView` is stamped when the route is reached and held while the read is in flight,
  and `startedAtMs` is a wall reading taken inside `load()` after `storage.getItem` returns. So a
  reader treating `[startedAtMs, exportedAtMs]` as the session's bounds **clips its own first event**.
  `min(events[].wallMs)` is the earliest instant; `startedAtMs` is when the record began. Both are
  wanted, and the difference is tens of milliseconds in practice.
- The Test Kit's **running task is not persisted**: a relaunch forgets a half-finished run and keeps
  whatever the record already says about it, which is why a task's entry can carry `awaiting-seq`
  with no answer — a force-quit mid-modal leaves exactly that.
- A new `sessionId` is minted only when nothing readable is stored — a first launch, or a log this
  build refused (`not-json`, `not-an-object`, `unknown-version`, `bad-shape`) and therefore replaced.
- **Deleting the account does not remove this log.** The delete chain wipes the player's save and
  calls `resetToFirstLaunch()`; `store.ts#reset()` forgets the *live* session and its header notes
  that the record's key belongs to the delete-everything chain, but `app/settings.tsx`'s
  `completeDelete` reaches only the player store. So a log survives a delete. **Export before you
  delete, and know that "fresh state" for a device pass means clearing Expo Go's stored data rather
  than using the in-app chain** — §11.3 of `docs/device-testing.md` says how.

---

## 10. The constants this document quotes

Every value below is compared **as a string** against the code by `npm run telemetry:check`. The
counts are quoted as counts — `EVENT_KINDS` has no single value a reader could write down, so its
row says how many members it has.

| Token | Value |
|---|---|
| `EVENT_CAPACITY` | `5000` |
| `TELEMETRY_SCHEMA_VERSION` | `1` |
| `EXPORT_SCHEMA_VERSION` | `1` |
| `EVENT_KINDS` | `10` |
| `REFUSAL_KINDS` | `6` |
| `KIT_TASKS` | `4` |
| `SUS_ITEMS` | `10` |
| `SUS_MIN` | `1` |
| `SUS_MAX` | `5` |
| `SUS_RAW_MAX` | `40` |
| `SUS_SCORE_FACTOR` | `2.5` |
| `SUS_SCORE_MAX` | `100` |
| `SEQ_MIN` | `1` |
| `SEQ_MAX` | `7` |
| `SEQ_PROMPT` | `Overall, how easy was that task?` |

---

## 11. A worked example

**This example is constructed by the shipped builder, not captured from a phone.** It was produced
on 2026-12-02 by calling the real `buildExport` with a small hand-made record — a launch, a task,
one run, a SEQ, one refused purchase, one setting change and a SUS — and it is here so that every
field above can be seen in place. The numbers are therefore **not** a measurement of anyone's
session; the figures from the one real session this phase ran are in §11 of
`docs/device-testing.md`, which is the only place in this repository they exist.

The block below is **valid JSON and complete** — every one of the file's fifteen `events` entries is
there, and it parses as-is, so a reader can save it and check any claim in §1–§10 against it rather
than trusting the prose. Its SUS `raw` and `score` come from the shipped `scoreSus` applied to those
answers, not from arithmetic done in a paragraph: the earlier draft of this section carried
hand-computed numbers that disagreed with its own answer list, which is exactly the class of error a
constructed example invites and a `--self-test` does not catch.

```json
{
  "exportSchemaVersion": 1,
  "exportedAtMs": 1793500552000,
  "device": {
    "modelName": "iPhone XS Max",
    "modelId": "iPhone11,2",
    "osVersion": "18.1",
    "osBuildId": "22B83",
    "sdkVersion": "58.0.0",
    "expoVersion": "58.0.9",
    "executionEnvironment": "storeClient",
    "isDevice": true
  },
  "app": {
    "name": "Lyra",
    "version": "0.1.0",
    "sdkVersion": "58.0.0"
  },
  "session": {
    "sessionId": "m3k9x2p1",
    "startedAtMs": 1793500500000,
    "schemaVersion": 1
  },
  "events": [
    {
      "atMs": 120,
      "wallMs": 1793500500120,
      "screen": "/",
      "kind": "screenView",
      "pathname": "/"
    },
    {
      "atMs": 1450,
      "wallMs": 1793500501450,
      "screen": "/settings",
      "kind": "screenView",
      "pathname": "/settings"
    },
    {
      "atMs": 3010,
      "wallMs": 1793500503010,
      "screen": "/settings",
      "kind": "tap",
      "control": "pill",
      "label": "Start task"
    },
    {
      "atMs": 3010,
      "wallMs": 1793500503010,
      "screen": "/settings",
      "kind": "taskStart",
      "taskId": "play-a-song"
    },
    {
      "atMs": 3980,
      "wallMs": 1793500503980,
      "screen": "/select",
      "kind": "screenView",
      "pathname": "/select"
    },
    {
      "atMs": 5240,
      "wallMs": 1793500505240,
      "screen": "/game",
      "kind": "screenView",
      "pathname": "/game"
    },
    {
      "atMs": 18990,
      "wallMs": 1793500508990,
      "screen": "/results",
      "kind": "screenView",
      "pathname": "/results"
    },
    {
      "atMs": 19010,
      "wallMs": 1793500509010,
      "screen": "/game",
      "kind": "run",
      "result": {
        "songId": "overclock",
        "difficulty": "normal",
        "score": 41250,
        "accuracy": 0.9412,
        "grade": "A",
        "stamp": "clear",
        "judgementCounts": {
          "perfect": 120,
          "great": 18,
          "good": 6,
          "bad": 2,
          "miss": 4
        },
        "maxCombo": 64,
        "noteCount": 150,
        "outcome": "cleared",
        "finishedAtMs": 1793500508990
      },
      "coins": 140
    },
    {
      "atMs": 19010,
      "wallMs": 1793500509010,
      "screen": "/game",
      "kind": "taskDone",
      "taskId": "play-a-song"
    },
    {
      "atMs": 20050,
      "wallMs": 1793500510050,
      "screen": "/seq",
      "kind": "screenView",
      "pathname": "/seq"
    },
    {
      "atMs": 21100,
      "wallMs": 1793500511100,
      "screen": "/seq",
      "kind": "survey",
      "survey": {
        "surveyKind": "seq",
        "taskId": "play-a-song",
        "answer": 6,
        "answeredAtMs": 1793500511980
      }
    },
    {
      "atMs": 26000,
      "wallMs": 1793500516000,
      "screen": "/settings",
      "kind": "screenView",
      "pathname": "/settings"
    },
    {
      "atMs": 30000,
      "wallMs": 1793500520000,
      "screen": "/settings",
      "kind": "tap",
      "control": "purchase",
      "label": "Pastel · 5,000",
      "refusal": "insufficient"
    },
    {
      "atMs": 40000,
      "wallMs": 1793500530000,
      "screen": "/settings",
      "kind": "settingChange",
      "key": "noteSpeed",
      "from": 11,
      "to": 11.1
    },
    {
      "atMs": 61000,
      "wallMs": 1793500551000,
      "screen": "/settings",
      "kind": "survey",
      "survey": {
        "surveyKind": "sus",
        "answers": [
          4,
          2,
          5,
          2,
          4,
          2,
          5,
          1,
          4,
          2
        ],
        "raw": 33,
        "score": 82.5,
        "answeredAtMs": 1793500541000
      }
    }
  ],
  "tasks": [
    {
      "taskId": "play-a-song",
      "startedAtMs": 3010,
      "completedAtMs": 19010,
      "elapsedMs": 16000,
      "elapsedWallMs": 16000,
      "clockWentBackwards": false,
      "outcome": "answered"
    }
  ],
  "surveys": [
    {
      "surveyKind": "seq",
      "taskId": "play-a-song",
      "answer": 6,
      "answeredAtMs": 1793500511980
    },
    {
      "surveyKind": "sus",
      "answers": [
        4,
        2,
        5,
        2,
        4,
        2,
        5,
        1,
        4,
        2
      ],
      "raw": 33,
      "score": 82.5,
      "answeredAtMs": 1793500541000
    }
  ],
  "runs": [
    {
      "result": {
        "songId": "overclock",
        "difficulty": "normal",
        "score": 41250,
        "accuracy": 0.9412,
        "grade": "A",
        "stamp": "clear",
        "judgementCounts": {
          "perfect": 120,
          "great": 18,
          "good": 6,
          "bad": 2,
          "miss": 4
        },
        "maxCombo": 64,
        "noteCount": 150,
        "outcome": "cleared",
        "finishedAtMs": 1793500508990
      },
      "coins": 140
    }
  ],
  "droppedEvents": 0,
  "counts": {
    "events": 15,
    "tasks": 1,
    "surveys": 2,
    "runs": 1
  }
}
```

What to read out of it, in the order a reader arrives at each number:

1. **`counts.events` is 15**, and there are exactly fifteen `events` entries above it. Two of them
   are `survey` events and two are `seq`/`sus` entries in `surveys` — the same answers, recorded
   twice on purpose, so the array and the log cannot disagree.
2. **The task reads `answered`**, because `answerSeq` upserts the entry in the same update that adds
   the response. `awaiting-seq` would be the shape of the same file one moment earlier — a task
   completed whose modal is not yet answered, including the force-quit case — and both are legal
   values of the `outcome` vocabulary. §4.2.
3. **`elapsedMs` is 16000** — 19010 − 3010, monotonic. `elapsedWallMs` is the same because nothing
   suspended the app.
4. **The refused purchase has `"refusal": "insufficient"`** and the `Start task` tap above it has no
   `refusal` key at all. That asymmetry is the rule in §8, visible in one screen of JSON.
5. **`score` is 82.5 and `raw` is 33**, and 33 × 2.5 = 82.5. The score is what `scoreSus` returns for
   `[4, 2, 5, 2, 4, 2, 5, 1, 4, 2]`, and a reader can check it by hand: positive items 1, 3, 5, 7, 9
   contribute `point − 1` → 3, 4, 3, 4, 3, and negative items 2, 4, 6, 8, 10 contribute `5 − point`
   → 3, 3, 3, 4, 3. That sums to 33.
6. **There is no `export` event in this file, and there is none in a real one.** The `export` event
   is appended by `app/settings.tsx` **after** `shareSessionExport` returns, so a file can never
   contain the event describing its own creation — the file is written before that event exists. It
   may contain a *previous* export's event, which is why the kind is in `EVENT_KINDS` at all. That is
   why `counts.events` equals `events.length` here and in any well-formed file: the truncation alarm
   of §2.4 compares them, and an off-by-one in either direction is a symptom.

> **Prose claim, not a checked one:** the arithmetic in point 5 was checked by running the shipped
> `scoreSus`, and the gate does not verify it — it checks the ten statements and the constants. A
> reader re-adding those terms is doing the checking, which is the point of printing them.

---

## 12. How to read this file as a researcher

A short reading order, because the file's keys are in build order rather than in the order a
researcher asks questions.

1. **`droppedEvents` first.** If it is not `0`, the beginning of the session is gone and any
   "how did they start" question cannot be answered from this file.
2. **`session` and `exportedAtMs`.** Which log, when it started, when it was handed over. §9.3: one
   session may span several launches.
3. **`counts` against the arrays' actual lengths.** The truncation check. A file that survived the
   trip has them equal.
4. **`tasks`.** Four entries at most, each with a duration and an outcome. `awaiting-seq` is an
   answered-not question, not a missing one.
5. **`surveys`.** The SUS (`score`, 0–100, comparable to published norms) and one SEQ per task
   answered (1–7, **higher is easier**).
6. **`runs`.** The gameplay results, with `judgementCounts` summing to `noteCount`.
7. **`events`, filtered by `kind`.** The order is the evidence: taps with a `refusal` are the UI
   errors of §8, `/seq` views are the questions that were asked, and `taskStart`/`taskDone` pairs
   bracket each timing.

Two comparability warnings, both of which change a conclusion if ignored:

- **A SUS score and a SEQ mean are not the same scale** and neither is a percentage. A SUS of 67.5
  is "above average" against Bangor, Kortum & Miller's adjective scale; a SEQ mean of 5.9 is out of
  7 with higher meaning easier.
- **`atMs` is per-process.** Comparing `atMs` across two exports, or across a relaunch inside one
  export, is meaningless. Use `wallMs` and `session.startedAtMs`.
