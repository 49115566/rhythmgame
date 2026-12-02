# Phase 8 — Surveys and telemetry: Implementation Plan

## What this phase delivers

The approved description's phase 8 is one sentence, and every clause in it is checkable:

> Add the local event log, the four-task Test Kit with automatic timing and SEQ presentation, the SUS
> questionnaire in Settings, and single-file JSON export through the iOS share sheet. Document the schema in
> `lyra/docs/telemetry-schema.md` and run one complete session end to end.

Read as a checklist:

1. **The local event log.** §3.7: "every screen view, navigation action, button tap, mis-tap, setting change
   and gameplay judgement is appended to a local log with a monotonic timestamp and the current screen.
   Survives app restarts, capped by size." Nothing of this exists.
2. **The four-task Test Kit with automatic timing.** §3.7 names the panel, the four tasks, and *Start task*,
   and requires that "reaching the task's target screen auto-presents the SEQ and records elapsed time, so
   task completion time and UI error rate fall out of the log".
3. **SEQ presentation.** The 7-point single-case question ("Overall, how easy was that task?"), shown after
   each of the four tasks.
4. **The SUS questionnaire in Settings.** The standard 10-item, 5-point instrument, "scored by the standard
   formula, stored with a timestamp".
5. **Single-file JSON export through the iOS share sheet.** "events, task timings, SUS, SEQ, gameplay results,
   device/app metadata", written as one file and opened in the share sheet via `expo-sharing` +
   `expo-file-system`.
6. **The schema documented** in `lyra/docs/telemetry-schema.md`.
7. **One complete session run end to end.**

**Not this phase, and each for a stated reason.** Particles, hit effects, the break supernova, combo punch,
sound design, haptic tuning, accessibility labels, performance work and the full manual playthrough are
phase 9. Charts, audio, the atlas and every raster asset are done and are input only. `docs/gameplay-tuning.md`
is untouched and `doc:check` stays red for phase 4's reason. No backend, no network, no accounts — §3.7's
"all of it is local and exportable" is the constraint, and it is what makes this phase a file and a share
call rather than an HTTP client.

The phase ends with **a tester's session that can be handed to a researcher as one JSON file**, containing
the events, the four task timings, both surveys and the run results, produced on the phone.

## Repository state this plan is written against

Verified in this worktree at `9bd01c1` ("Build milestone 7 of phase 7: Durability: the flush, the corrupt
save, the wipe, and the documented restart"), working tree clean. `lyra/node_modules/` is **absent**, so
nothing typechecks, tests or bundles until `npm install` runs once.

### What exists and is this phase's input

**The node-testable store idiom, twice.** `src/state/store.ts` (the player: profile, settings, missions,
`missionsDay`) and `src/game/sessionStore.ts` (this run: a coarse snapshot, the result card, the reward, one
pause command) are both mutable module singletons with a listener `Set`, a frozen snapshot and
`useSyncExternalStore` on the route side. Both export `snapshot`/`subscribe`, and `store.ts`'s header names
the alias a route must use when it needs both. The telemetry recorder is a third such store and should read
that header before inventing a fourth shape.

**The persistence split, which this phase copies rather than repeats.** `src/persistence/` is four files:
`storage.ts` (`KeyValueStore`, plus `createMemoryStore` with `peek`/`keys`/`writeCount`),
`save.ts` (the format, the migration, the write policy — `createSaveSession` with `load`/`schedule`/`flush`/
`stop`, `SAVE_KEY = 'lyra.save'`, `SAVE_DEBOUNCE_MS = 400`, `FLUSH_APP_STATES = ['background','inactive']`),
`AsyncStorageAdapter.ts` (**the only import** of `@react-native-async-storage/async-storage`) and
`SaveHost.tsx`. Two properties of `save.ts` are load-bearing and are the reason the file is long: **the read
resolves before anything subscribes**, and **`flush()` writes only what `schedule` already queued**.

**The host idiom, and its tested placement.** `app/_layout.tsx` mounts, in order, `MenuBgmHost`, `SaveHost`,
then `<Stack>`. Both hosts render `null` and sit outside the stack "because this component must outlive every
route". `save.test.ts` asserts `audioAt < saveAt < stackAt` by index into the layout source, and
`menuScreens.test.ts` asserts `MenuBgmHost` precedes `<Stack>`. A third host has to fit into that order
without breaking either assertion.

**The route-observation idiom.** `MenuBgmHost` reads `usePathname()` and asks `menuBgm.ts#menuBgmShouldPlay`,
whose `MENU_BGM_ROUTES` allowlist already contains `/settings` and not `/game`, and whose test iterates the
list rather than restating it. `menuBgm.test.ts` documents that `usePathname()` reports a modal's own path
while it is up. That is the mechanism this phase uses for screen views.

**The per-judgement seam in gameplay.** `app/game.tsx` has one effect keyed on `state.lastJudgedTiming` that
feeds `diagnostics.onJudged`, and comments that "the effect is keyed on the object identity, which changes
exactly when `resolveNote` runs, so this fires once per judgement". `GameplayState` also carries
`lastJudgement` and `lastJudgedIndex` ("so a caller can tell a re-render from a new hit") and
`lateInputCount`. This is the one place a judgement can be observed without touching the reducer, `input()`
or a worklet.

**The device metadata, already written.** `src/spike/deviceFacts.ts` exports `readDeviceFacts()` returning
`{modelName, modelId, osVersion, osBuildId, sdkVersion, expoVersion, executionEnvironment, isDevice}` and
`orUnknown()`, and its header records each field name as verified against `expo-device@58.0.5` and
`expo-constants@58.0.16`. Both are dependencies today. The export needs no new metadata source and no new
dependency for it.

**The refusal vocabulary, which is this phase's "UI error".** `economy.ts#PurchaseOutcome` is a five-member
discriminated union (`purchased` / `insufficient` / `already-owned` / `sold-out` / `unknown-item`), with
`PURCHASE_OUTCOME_KINDS` naming all five for iteration, and `EquipResult` plus `equipMessage` for a refused
equip. `store.ts#purchaseItem` returns the outcome; `equipItem` returns the `EquipResult`. A mis-tap is
therefore a *named refusal that already exists*, not a new concept.

**The kit, and its labels.** `src/ui/components/` holds eight components, all absolute-positioned from a
`StageRect` and all taking `testID` and an `onPress` or an equivalent callback:
`PillButton` (`label`, `onPress`, `onPressIn`/`onPressOut` already used for press depth), `IconButton`
(`accessibilityLabel`, `onPress`), `SectionTab` (`label`, optional `onPress`), `Stepper`
(`onPressIn` handled per button, `onIncrement`/`onDecrement`), `VolumeSlider`, `ToggleRow`, `Toast`
(`message`/`onDismiss`, no press) and `CurrencyPill` (no press). Every one of them is a `Pressable` with a
human-readable label already in hand — which is what makes instrumentation at the kit, rather than at 12
routes, possible.

**The screens, and how they are tested.** Twelve route files plus `_layout.tsx`; every one of them is
`DesignStage` + `menuRect` over a table in `src/ui/menuLayout.ts`. No route file can be imported by a Node
test — each imports `react-native`, `expo-router`, Skia and `@/assets/registry`, whose `require()` of a
`.png`/`.m4a` throws under `tsx --test`. So the established proof for a screen is a **source scan**:
`menuScreens.test.ts`, `settingsScreen.test.ts`, `resultsScreen.test.ts`, `rewardsScreen.test.ts`,
`shopScreen.test.ts`, `skinDetailScreen.test.ts`, `customizationScreen.test.ts` all read the file, strip
comments, and assert on the live code, each asserting a **minimum** match count first so a reformat cannot
pass vacuously.

**The layout audit, and what it forbids.** `menuLayout.test.ts` asserts the nine specs lay out exactly
**117** rects and that the tables hold exactly 117 keys, with `NOT_LAID_OUT` empty for all nine screens.
`wireframeMapping.test.ts` asserts the screens table has **exactly ten** route rows. Neither of this phase's
new screens is a wireframe screen, so **neither table gains a row** — see decision 8, which states the trap
explicitly.

**The scan that constrains where this phase's code may live.** `store.test.ts` fails if any module under
`src/state/` imports a storage module (`async-storage`, `expo-file-system`, `expo-sqlite`) or calls a
storage API, and `save.test.ts` fails if any module under `src/persistence/` other than
`AsyncStorageAdapter.ts` imports async-storage, or if any `src/state/` module imports `src/persistence/`.
`project-description.md` §5.2 already names the directory this phase belongs in: **`src/telemetry/`**.

**The dependencies.** Present: `expo-clipboard`, `expo-device`, `expo-constants`, `expo-battery`,
`@react-native-async-storage/async-storage@2.2.0`, `expo-audio`, `expo-haptics`, `expo-screen-orientation`.
**Absent: `expo-sharing` and `expo-file-system`** — neither is in `package.json`, and neither is in
`package-lock.json` as a direct dependency (`expo-file-system@58.0.15` is present only as `expo`'s own
transitive). Verified against `expo@58.1.0`'s `bundledNativeModules.json` in this worktree: `expo-sharing`
is **`~58.0.24`** and `expo-file-system` is **`~58.0.15`**. Those are the pins `npm run deps:check` will
accept and Expo Go can load.

**The inherited red check, and why it is not this phase's.** `npm run doc:check` exits 1 at this head:
`docs/gameplay-tuning.md` §9 still says `not chosen`, which is phase 4's owed audio-clock decision. This
phase must not edit that document, must not "fix" the finding, and must not report it as a regression.

### What does not exist, and is this phase's to create

`src/telemetry/` in its entirety; any storage key other than `lyra.save`; any route named
`/survey`, `/sus`, `/seq` or `/test-kit` (the description's §5.2 layout sketch says `survey`, singular);
`lyra/docs/telemetry-schema.md`; `expo-sharing` and `expo-file-system` as dependencies; any SUS or SEQ
scoring; any notion of a timed task; and the §11 section of `docs/device-testing.md` that records the run.

## The technical decisions this plan makes

These are the choices a build turn would otherwise invent six different ways. Each names what it costs.

### 1. Telemetry lives in `src/telemetry/`, and its store is a third module singleton

`project-description.md` §5.2 names `src/telemetry/` ("event log, task timer, export") and this phase fills
it. The split copies `src/persistence/`'s, for the same reason: **the policy is Node-testable and the device
is one file.**

- `record.ts` — the document, pure. `TelemetryRecord = {schemaVersion, sessionId, startedAtMs, events,
  tasks, surveys, runs, droppedEvents}`, `appendEvent`, `capEvents`, `serializeRecord`, `parseRecord` with
  named refusals. No React, no `expo-*`, no storage import.
- `logSession.ts` — the write policy, pure. `createLogSession({storage, now, capacity, delayMs,
  subscribeAppState})` returning `{load, append, flush, stop}`, mirroring `createSaveSession`: read first,
  subscribe after, coalesce writes, flush on `FLUSH_APP_STATES`.
- `AsyncTelemetryStorage` is **not a new file**: the session takes a `KeyValueStore` (a type-only import from
  `@/persistence/storage`) and `TelemetryHost.tsx` passes `asyncStorageStore`. That keeps
  `AsyncStorageAdapter.ts` the only import of the native module, which `save.test.ts` already asserts.
- `TelemetryHost.tsx` — renders `null`, mounted once beside the other two hosts, holding no policy.

**Why not `src/state/`:** `store.test.ts`'s scan forbids a storage import there, and the Test Kit's
"which task is running" pointer would be exactly the kind of thing a build turn puts in `store.ts`. It must
not. The recorder is a separate store with its own `subscribe`/`snapshot`, and no screen reads it through
the player store.

**Cost:** a third module singleton, and two stores that both own a `subscribe`. **What it buys:** the caps,
the refusals, the ordering rule and the survey scoring are all `tsx --test` assertions rather than a device
pass.

### 2. Instruments are emitted from three places only, and never from a frame path

§3.7's list has five kinds of event. Each has exactly one seam:

| Event | Seam | Why there |
|---|---|---|
| Screen view, navigation | `TelemetryHost`'s `usePathname()` effect | The only place that sees every route once, outside the Stack — `MenuBgmHost`'s mechanism |
| Control tap | The eight kit components | Every tappable already has a label; one edit per component beats 21 raw `Pressable` sites |
| Mis-tap / UI error | The refusal returns that already exist (`PurchaseOutcome`, `EquipResult`, a cancelled task) | The app already names every refusal; no new vocabulary |
| Setting change | `app/settings.tsx`'s existing `setSetting`/`bumpSettingValue` call sites | The screen already funnels every row through two functions |
| Gameplay judgement | `app/game.tsx`'s existing `lastJudgedTiming` effect | It already fires exactly once per judgement, keyed on object identity |

**No event may be emitted from `GameSurface`'s `onSample`, from `useSongClock`'s worklet, or from
`input()`.** `diagnostics.ts`'s header states the rule this inherits: an accumulator on that callback would
put a JS-side object on the UI runtime's path. The route's effect is the seam, and it is already there.

**Cost:** eight component files gain one import and one call each. **What it buys:** "every button tap" is a
fact about the kit rather than a checklist someone re-walks on every new screen, and a verdict on the
60 Hz path is never at risk.

### 3. The event log is a ring buffer with a dropped-event counter, not a truncating array

§3.7 says "capped by size". A `slice(-N)` loses the session's own beginning silently, and the beginning is
where the SUS and the task starts are. So:

- `EVENT_CAPACITY = 5000`, exported and named, with the reason beside it: a four-task session plus SUS is
  well under a hundred events, and 5000 leaves room for several runs' worth of judgement events (the
  largest shipped chart is 207 notes) before anything is lost.
- When an append would exceed the cap, the **oldest** events are dropped and `droppedEvents` increments by
  the number dropped. The export carries that count and `telemetry-schema.md` documents it, so a researcher
  reads "3 events were dropped" rather than an unexplained gap.
- `surveys`, `tasks` and `runs` are **never** capped: they are the deliverable, they are tens of entries,
  and a dropped SUS response cannot be reconstructed.

**Cost:** a counter and a rule in the parser. **What it buys:** the export can say what it lost.

### 4. The Test Kit is a pure state machine; the host only dispatches into it

The risky half of §3.7 is "reaching the task's target screen auto-presents the SEQ". Written in a screen or
in an effect that watches state, it double-presents on a re-render and presents over the wrong screen
mid-navigation.

So `testKit.ts` is pure and total:

```
KIT_TASKS: readonly KitTask[]   // exactly four, each {id, title, target, targetParam?, done(event, record) => boolean}
startTask(id, nowMs)            // → KitRun {taskId, startedAtMs, ...} | refusal ('already-running')
observe(event, run, record)     // → {run, completed: boolean}
completeRun(run, nowMs)         // → TaskTiming {taskId, startedAtMs, completedAtMs, elapsedMs, presentSeq: true}
abandonRun(run, nowMs, why)     // → TaskTiming with outcome 'abandoned' — the mis-tap signal
```

`TelemetryHost` does exactly one thing with it: on each pathname change, hand the event to `observe`; if the
answer is `completed`, mark the task `presented` **and then** `router.push('/seq')`. The `presented` mark is
what makes a second render harmless — the same one-shot discipline `sessionStore`'s `take()` documents:
*consumed means consumed*.

**The four tasks, with completion conditions that are checkable from events alone** (§8's last bullet says
the exact tasks are open — so they are one exported table, and changing them is one file):

| # | Task, as the panel words it | Target | Done when |
|---|---|---|---|
| 1 | Play a song from start to finish | a finished run | a `run` record with `outcome: 'cleared' \| 'failed'` arrives |
| 2 | Set the note speed to 12.0 | `/settings` | `settingChanged{key:'noteSpeed', value: 12}` |
| 3 | Buy a skin, then equip it | `/customization` | `tap{refusal:'none'}` on a purchase, then an `equipped` event for a skin |
| 4 | Find the score of your last play | `/home` | `sheetOpened{sheet:'profile'}` **and** `record.runs.length ≥ 1` |

**Cost:** task 4 needs one instrumented call in `app/home.tsx` (the profile sheet's open), which is the only
screen edit in this phase that exists purely for telemetry. **What it buys:** "task completion time and UI
error rate fall out of the log" is arithmetic over events rather than a claim.

### 5. Time: two clocks, and neither is `Date.now()`'s difference

§3.7 says "monotonic timestamp". `Date.now()` is not monotonic — an NTP step or a manual clock change moves
it, and the elapsed time of a task is the one number this phase exists to produce. So every event carries
both:

- `atMs` — the **monotonic** clock (`performance.now()` at the seam that has it, `Date.now()` at the few
  that do not, recorded as such), for durations;
- `wallMs` — `Date.now()`, for "when in the day did this happen".

Elapsed time is `atMs` subtraction, clamped at 0 with an `clockWentBackwards` flag on the timing rather than
a silent negative. A task that spans a device sleep reports **wall** time, because the monotonic clock may
have stopped; `telemetry-schema.md` states both fields and which one is which, and the timings record
`elapsedMs`, `elapsedWallMs` and the flag.

**Cost:** two fields on every event. **What it buys:** the Nov 5 number is not a number that can be wrong
without saying so.

### 6. The SUS is the standard instrument, scored in a pure module, and it is not a wireframe screen

Ten items, five points, alternating positive and negative, standard scoring: odd items are `score − 1`,
even items are `5 − score`, the ten values sum to 0–40, and the SUS score is that × 2.5, giving 0–100.
`src/telemetry/sus.ts` exports `SUS_ITEMS` (the ten statements verbatim), `SUS_MIN`/`SUS_MAX`,
`isComplete`, `scoreSus(answers)` (returns `null` for an incomplete set rather than a partial score) and
`formatSus`. It is stored as `{kind: 'sus', answeredAtMs, answers, raw, score}`.

The questionnaire is a route of its own (`/sus`), opened from a Settings entry, for two concrete reasons:
ten items × five points is far more than any Settings band can hold, and a mid-questionnaire navigation away
from the form must not silently record a partial score.

**Cost:** a route and a Scoring module that a wireframe does not draw. **What it buys:** a standard number
that a reader of the proposal recognises, and a screen that cannot half-submit.

### 7. The SEQ is a `transparentModal` over whatever screen completed the task

The task can complete anywhere — `/results`, `/settings`, `/customization`, `/home`. A pushed screen would
unmount the screen underneath and lose the state the player just created. `/seq` is therefore the app's
third `transparentModal`, after `/pause` and `/shop-item`, with `gestureEnabled: false` and `animation:
'fade'`. It is **not** dismissible without an answer: SEQ is one question with seven points, and "skip"
would be a response with no value, so the only exit records `7`–`1` and the camera never lies about a
missing answer. The task's timing is written into the record **when the SEQ is answered**, not when the
screen is reached, so a force-quit between the two leaves a task with `outcome: 'awaiting-seq'` — visible,
not lost.

**Cost:** a modal route and a third `Stack.Screen` entry. **What it buys:** the instrument does not disturb
the screen it interrupts, which is `menuBgm.test.ts`'s documented `usePathname()` fact as much as a design
preference.

### 8. Neither new screen joins the layout audit or the mapping table, and both tests say why

`menuLayout.test.ts` asserts exactly **117** rects and `NOT_LAID_OUT` empty for nine screens;
`wireframeMapping.test.ts` asserts **exactly ten** route rows. The Test Kit, SUS and SEQ screens have **no
wireframe spec** — `project-description.md` §3.1 lists "Survey screens — SUS and SEQ" under "Additional UI
the documentation requires but does not draw". So:

- no `MenuScreenId` member, no table, no `NOT_LAID_OUT` entry, no spec file;
- no eleventh row in the mapping table — a build turn that adds one turns `wireframeMapping.test.ts` red,
  and the correct answer is the cross-cutting-notes section (decision 9), not the count.

Their rects are local constants in the route files, on the precedent `settings.tsx` already sets for the
export/clear/haptics/dialog rects: `menuLayout.ts` holds wireframe-derived rects only.

**Cost:** three screens outside the audit's reach. **What it buys:** the audit keeps meaning "every rect on
a wireframed screen is the wireframe's", which is the claim it exists to make; extending it to screens with
no spec would make 117 a lie about nine files.

### 9. The mapping record gains a note, not a row

Two things a reader of `docs/wireframe-mapping.md` needs and would otherwise not find: that the survey
screens exist with no wireframe of their own, and that the Settings screen now carries a Test Kit panel and a
SUS entry that the sketch does not draw. Both go in the existing `## Cross-cutting notes` section, beside
phase 7's "Both post-song screens are silent". `wireframeMapping.test.ts`'s needle list gains one word for
the note it must keep — and its row count **stays 10**, which is the assertion that catches a build turn
adding an eleventh row.

### 10. Export is one pure serialiser, one device adapter, and a gesture

The export is the phase's deliverable, so the split is the same one the save taught:

- `exportPayload.ts` — **pure**: `buildExport(record, facts, appFacts, nowMs) → ExportDocument`, where
  `facts` is `readDeviceFacts()`'s return *passed in as a plain object*, so the builder never imports
  `expo-device` and `export.test.ts` can load it. `EXPORT_SCHEMA_VERSION` lives here and is what
  `telemetry-schema.md` documents.
- `shareExport.ts` — the device half: `new File(Paths.cache, fileName)` → `file.write(json)` →
  `Sharing.isAvailableAsync()` → `Sharing.shareAsync(file.uri, {mimeType: 'application/json',
  dialogTitle: 'Lyra session'})`. One file, one import each of `expo-file-system` and `expo-sharing`, which
  is how `AsyncStorageAdapter.ts` already earns its exception.
- The Settings entry becomes a `PillButton` whose `onPress` calls it. iOS will not present a share sheet
  without a gesture, so it must be a press — never an effect — which is the same constraint
  `MenuBgmHost`'s header records for audio.

The filename carries the session id and a sortable local timestamp, so two exports from one phone do not
collide in Files or in a researcher's inbox.

**Cost:** the app's first write outside `AsyncStorage`, and two new native modules. **What it buys:** the
payload's shape is a Node assertion, and only `shareExport.ts` is unprovable without a phone.

### 11. Nothing in this phase is audible, and the log never becomes a second audio or haptic owner

`/sus` and `/seq` are silent, `/settings` keeps the menu loop it already has, and no new route is added to
`MENU_BGM_ROUTES` by this phase — `/seq` is a modal over a screen that is already playing or already in a
run, and starting or stopping music on it would be an audio decision phase 9 owns. No haptic fires on a
survey. The telemetry recorder fires nothing.

## Scope guard

| In scope | Out of scope, and where it lives instead |
|---|---|
| The event log: caps, refusals, persistence, its key | Any gameplay change: judgement windows, scoring, rows, charts |
| Instrumentation at the kit, the host and four seams | Every other screen's layout and every existing rect |
| Test Kit panel, four tasks, timing, SEQ | A researcher-facing dashboard, filtering or analysis tools |
| SUS scoring and screen | Any second questionnaire (UEQ, NASA-TLX, demographics) — §3.7 names SUS and SEQ only |
| Single-file export + share sheet, two new deps | A backend, upload, or any network call (§6's first bullet) |
| `telemetry-schema.md`, the §11 device script | `docs/gameplay-tuning.md` — phase 4's, stays red |
| A cross-cutting note in `wireframe-mapping.md` | An eleventh mapping row, or any wireframe/design-doc edit |

## Milestones

### 1. The record and its write policy: the document, the ring buffer, the refusals, and the read-before-write rule

Create `src/telemetry/record.ts` and `src/telemetry/logSession.ts` — the whole of telemetry's logic, with
no device in it — and prove both in Node.

**Files:** lyra/src/telemetry/record.ts, lyra/src/telemetry/record.test.ts, lyra/src/telemetry/logSession.ts, lyra/src/telemetry/logSession.test.ts
**Tier:** none

`record.ts` declares `TelemetryRecord` (`schemaVersion`, `sessionId`, `startedAtMs`, `events`, `tasks`,
`surveys`, `runs`, `droppedEvents`) and the event union §3.7 asks for, each event carrying `atMs` (monotonic)
and `wallMs`, plus `screen`:

- `screenView` — `{screen, pathname}`
- `tap` — `{control, label, screen, refusal?: RefusalKind}`
- `settingChange` — `{key, from, to}`
- `judgement` — `{songId, difficulty, noteIndex, judgement, timingMs?}`
- `run` — the whole `GameplayResult` plus the `RunReward`'s coins, so the export carries "gameplay results"
- `taskStart`, `taskDone`, `taskAbandoned`
- `survey` — `{kind: 'sus' | 'seq', …}`
- `export` — `{fileName, characters, itemCount}`

with `appendEvent(record, event, capacity)` returning the record unchanged **by identity** when nothing a
reader can see moved (the rule `store.ts` and `missions.ts#advanceFrom` both follow), `capEvents` dropping
oldest-first and incrementing `droppedEvents` by the exact count, and
`serializeRecord`/`parseRecord` with named refusals (`'not-json'`, `'not-an-object'`, `'unknown-version'`,
`'bad-shape'`) in `parseSave`'s shape.

`logSession.ts` is `createSaveSession`'s twin: `LOG_KEY = 'lyra.telemetry'`, `LOG_DEBOUNCE_MS = 400`,
`createLogSession({storage, now, capacity, delayMs, subscribeAppState})` with `load`/`append`/`flush`/`stop`,
where **`append` is a no-op before `load` resolves** and **`flush` writes only what is pending**. It takes a
`KeyValueStore` as a type-only import from `@/persistence/storage`, so no file here imports a native module
and `save.test.ts`'s adapter assertion is untouched.

The gate is the two test files: a round trip; each of the four refusals; the cap dropping oldest-first with
`droppedEvents` equal to the number dropped and the *newest* event surviving; `surveys`/`tasks`/`runs` never
capped; identity preserved on an append that changes nothing; **zero writes before `load` resolves**; ten
appends inside the window coalescing to one `setItem`; `flush()` writing the latest payload; a second
`sessionId` in a stored record surviving a load.

### 2. The recorder as a store, and the host that owns it

Make the recorder readable and writable from a screen, and mount one host that emits screen views.

**Files:** lyra/src/telemetry/store.ts, lyra/src/telemetry/store.test.ts, lyra/src/telemetry/TelemetryHost.tsx, lyra/app/_layout.tsx, lyra/src/ui/telemetryScreens.test.ts
**Tier:** none
**Depends-on:** 1

`store.ts` is a module singleton in `state/store.ts`'s exact shape — `subscribe`, `snapshot` (frozen, stable
by identity), `append(event)`, `recordSurvey(…)`, `recordRun(…)`, `reset()` — built on `logSession.ts`, with
the session created through a named `startRecording({storage, now})` seam so the host is the only caller and
a test can drive it against `createMemoryStore()`.

`TelemetryHost.tsx` renders `null`, sits **after** `SaveHost` and **before** `<Stack>`, creates the session
once in a mount effect (the `SaveHost` lifetime), calls `startRecording` with `asyncStorageStore` and
`AppState`-shaped `subscribeAppState`, stops it on unmount, and owns exactly one policy: a `usePathname()`
effect that appends a `screenView` when the pathname changes, with the modal-aware rule `menuBgm.test.ts`
documents.

`telemetryScreens.test.ts` (a source scan, on the established idiom) pins: the host is imported and mounted
exactly once; `audioAt < saveAt < telemetryAt < stackAt` by index into `_layout.tsx`, so both existing host
assertions keep passing; the host appends exactly one `screenView` per pathname change and none on mount
twice; no route file imports `logSession.ts` or a storage module; and nothing under `src/telemetry/` imports
`react-native`, Skia or `expo-` (the scan `save.test.ts` runs for its own directory).

### 3. Every tap, every refusal: the kit gains one call, and the four seams that are not the kit

Instrument the eight kit components and the four non-kit seams, so §3.7's five event kinds all flow.

**Files:** lyra/src/ui/components/PillButton.tsx, lyra/src/ui/components/IconButton.tsx, lyra/src/ui/components/SectionTab.tsx, lyra/src/ui/components/Stepper.tsx, lyra/src/ui/components/VolumeSlider.tsx, lyra/src/ui/components/ToggleRow.tsx, lyra/app/settings.tsx, lyra/app/game.tsx, lyra/app/home.tsx, lyra/src/ui/tapInstrumentation.test.ts
**Tier:** none
**Depends-on:** 2

Each kit component wraps its existing `onPress`/`onIncrement`/`onChange` with one call to a single helper,
`noteControl(control, label, refusal?)`, imported from `@/telemetry/store`. The wrap is inside the component,
after the press is known to be live, so a `disabled` control emits nothing: a mis-tap is a *press that was
accepted and refused*, not a press on a control that cannot be pressed.

The four seams that are not the kit, each one call:

- `app/settings.tsx` — every `setSetting`/`bumpSettingValue` call site also appends a `settingChange` with
  the value **before** and after, read from the snapshot; the purchase and equip refusals it already shows
  as toasts append a `tap` with `refusal`.
- `app/game.tsx` — inside the **existing** `lastJudgedTiming` effect, append a `judgement` keyed on
  `lastJudgedIndex`; and at the handoff, immediately after `recordReward(completeRun(...))`, append the
  `run`. Nothing is added to `onSample`, to the worklet or to `input()` (decision 2).
- `app/home.tsx` — the profile sheet's open appends `tap{control:'sheet', label:'profile'}`; task 4's
  completion reads it.

`tapInstrumentation.test.ts` is a source scan: it asserts a minimum count of `noteControl` calls in each of
the six components (so a reformat cannot pass vacuously); that `disabled` branches do not emit; that
`app/game.tsx`'s append sits inside the `lastJudgedTiming` effect and that the file contains **no**
`appendEvent` inside `onSample`, `input(` or a worklet-marked function; and that no route writes an event
shape that is not in the union.

### 4. The Test Kit state machine: four tasks, automatic completion, and elapsed time

Build the pure runner the panel and the host drive.

**Files:** lyra/src/telemetry/testKit.ts, lyra/src/telemetry/testKit.test.ts
**Tier:** none
**Depends-on:** 1

`KIT_TASKS` — exactly four, in the order the panel draws them, each `{id, title, target, targetParam?,
done(event, record)}` — plus `startTask`, `observe`, `completeRun`, `abandonRun` and the timing type, as in
decision 4. Every task's `done` reads only the event and the record, so "reaching the task's target screen"
is a predicate rather than an effect, and the four tasks of decision 4's table are one exported table.

`testKit.test.ts` is this milestone's gate and the phase's most important test: each of the four tasks
completes on **its own** evidence and on nothing else (task 2 does not complete on a `noteSpeed` event of the
wrong value, task 4 not before a run exists); a `startTask` while one is running is a named refusal; the same
event delivered twice completes once; `elapsedMs` is `atMs` subtraction and is clamped at 0 with the
`clockWentBackwards` flag when the clock steps back; `abandonRun` produces `outcome: 'abandoned'` with its
reason, which is the UI-error signal; and the table holds exactly four entries whose `id`s are unique.

### 5. The Test Kit panel, the SUS entry, and the SEQ modal

Draw the panel in Settings, wire *Start task*, add the SUS entry, and add the modal that presents SEQ.

**Files:** lyra/app/settings.tsx, lyra/app/seq.tsx, lyra/src/telemetry/TelemetryHost.tsx, lyra/app/_layout.tsx, lyra/src/ui/testKitScreen.test.ts, lyra/src/ui/seqScreen.test.ts
**Tier:** none
**Depends-on:** 2, 3, 4

The panel goes in the invented band below the Haptics row (§`settings.tsx`'s own precedent for the four
invented rects), as local constants, with the ScrollView's `contentHeight` extended by its height — the same
compromise the App card already takes, and the one consequence to record in the cross-cutting note. It
lists the four tasks with their number and title, a *Start task* `PillButton` on the idle one, the running
task's live state ("Running — open Settings and set the note speed to 12.0") and the last four timings with
their elapsed seconds, so a researcher reads the result without exporting. The SUS entry sits beside it as a
ghost pill.

`seq.tsx` is the third `transparentModal` (decision 7): one question, seven points as seven pills, no
dismiss-without-answering, and it writes `{kind:'seq', taskId, answer, answeredAtMs}` on submit, marks the
task `answered`, and pops. If it is somehow reached with no task awaiting a SEQ, it says so and offers
*Close* rather than recording a response with no task.

`TelemetryHost` grows the one dispatch decision 4 describes and the `router.push('/seq')` that follows it;
`_layout.tsx` gains the `seq` `Stack.Screen` with `presentation: 'transparentModal'`, `animation: 'fade'`,
`gestureEnabled: false`.

Two source scans: `testKitScreen.test.ts` (all four task titles present from `KIT_TASKS` rather than
re-typed; *Start task* calls `startTask`; the elapsed readout comes from the record, not from a local timer;
no fifth task; the panel's rects are local constants, not `menuLayout` keys; content height grew) and
`seqScreen.test.ts` (seven answer controls driven from one array; no dismiss path that skips the answer; the
record write names `taskId`; `router.back()` and not `push`; registered in `_layout.tsx` as a
`transparentModal` with `gestureEnabled: false`).

### 6. SUS: the ten items, the standard formula, and the screen that cannot half-submit

Score the standard instrument in a pure module and give it a screen.

**Files:** lyra/src/telemetry/sus.ts, lyra/src/telemetry/sus.test.ts, lyra/app/sus.tsx, lyra/src/ui/susScreen.test.ts
**Tier:** none
**Depends-on:** 1

`SUS_ITEMS` (the ten statements, alternating positive and negative), `SUS_MIN = 1`, `SUS_MAX = 5`,
`isComplete(answers)`, `scoreSus(answers) → {raw, score} | null` and `formatSus`, exactly as decision 6
states. The answers are `readonly (1|2|3|4|5)[]`, so an out-of-range point cannot be constructed.

`app/sus.tsx` draws the ten items as five-point rows, keeps one answer set in state, and enables *Submit*
only when `isComplete` is true; submitting appends `{kind:'sus', answers, raw, score, answeredAtMs}` and
leaves for `/settings` by `replace`, so Back cannot return to a submitted questionnaire. It shows the score
it just submitted, because a researcher standing next to the tester will be asked what it was.

The gate: `sus.test.ts` pins the formula against the worked examples — all-1s and all-5s are the two
extremes, the alternating reversal is applied to the even items and not the odd ones, an incomplete set is
`null` and not a partial score, and the ten items are ten with alternating polarity; the worked example of a
straight-3s answer set scoring 50 is included because it is the one value that catches a reversal applied
backwards. `susScreen.test.ts` pins completeness gating, `replace('/settings')`, and that the score shown is
the one `scoreSus` returned.

### 7. Export: one payload builder, one share call, and two dependencies at Expo's pins

Build the export document and get it off the phone as one JSON file.

**Files:** lyra/package.json, lyra/package-lock.json, lyra/src/telemetry/exportPayload.ts, lyra/src/telemetry/exportPayload.test.ts, lyra/src/telemetry/shareExport.ts, lyra/app/settings.tsx, lyra/src/ui/settingsScreen.test.ts
**Tier:** none
**Depends-on:** 3, 5, 6

Add `expo-sharing` at **`~58.0.24`** and `expo-file-system` at **`~58.0.15`** — the pins
`expo@58.1.0`'s `bundledNativeModules.json` declares, verified in this worktree — install, and run
`npm run deps:check` in the same commit (a module Expo Go cannot load fails at launch, not at typecheck).

`exportPayload.ts#buildExport(record, facts, appFacts, nowMs) → ExportDocument` is **pure** and takes the
device facts as a plain object (`DeviceFacts`, type-only from `@/spike/deviceFacts`), so it never imports
`expo-device`. The document is `{exportSchemaVersion, exportedAtMs, device, app, session, events, tasks,
surveys, runs, droppedEvents, counts}` — with `counts` summing what the arrays hold, so a truncated file is
obvious.

`shareExport.ts` is the device half and the only file importing either new module: write to
`new File(Paths.cache, <sessionId>-<timestamp>.json)`, then `Sharing.isAvailableAsync()`, then
`Sharing.shareAsync(file.uri, {mimeType: 'application/json'})`. A `false` from `isAvailableAsync` and a
thrown write are both returns, not crashes — the `setStringAsync`-returns-a-boolean discipline
`app/settings.tsx` already documents for export save data.

The Settings entry becomes the export: its toast reports the filename, the character count and the event
count, and the existing "Export save data" entry keeps its clipboard behaviour beside it, unchanged, because
the two are different documents and merging them would make one button's label a lie.

`exportPayload.test.ts` is Node: the payload is JSON-round-trippable, `counts` equals the array lengths,
`droppedEvents` is carried rather than hidden, the device block is populated from the injected facts
including the `null` fields (`orUnknown`'s job), a record with an empty `surveys` array still exports, and
`exportSchemaVersion` is the number `telemetry-schema.md` says. `settingsScreen.test.ts` gains the assertions
its existing structure expects: the export calls `shareExport` (not the clipboard) for the session file, the
save-data entry still calls `Clipboard.setStringAsync`, and the two are distinct entries.

### 8. The schema document, the end-to-end session, and the record of both

Write `lyra/docs/telemetry-schema.md`, run one complete session on the phone, and record it.

**Files:** lyra/docs/telemetry-schema.md, lyra/docs/device-testing.md, lyra/scripts/check-telemetry-schema.mjs, lyra/package.json, lyra/docs/wireframe-mapping.md, lyra/src/ui/wireframeMapping.test.ts, lyra/src/telemetry/schemaDoc.test.ts
**Tier:** none
**Depends-on:** 7

`telemetry-schema.md` documents the exported document **field by field**: `exportSchemaVersion` and its
compatibility rule, every top-level key, the event union with each member's fields and units, the two clocks
and which one a duration uses, `droppedEvents` and `EVENT_CAPACITY`, the four task ids with their completion
conditions, the SUS formula with its ten items, the SEQ scale, the refusal vocabulary used as the UI-error
signal, and a worked one-page example of a real (small) export. It is written **from**
`exportPayload.ts`'s types, not from memory.

`scripts/check-telemetry-schema.mjs` is the gate that keeps the document honest, on
`check-tuning-doc.mjs`'s precedent: it imports the export builder's type list (or reads
`telemetry-schema.md`'s field tables) and refuses when the document is missing a field the code writes, or
names a field the code does not. Wired as `npm run telemetry:check`. It is deliberately **not** part of
`doc:check`, which is phase 4's document and must stay red.

`device-testing.md` gains **§11 — One complete session (phase 8)**, in §10's style: prerequisites; a fresh
state; *Start task* on task 1 and the four tasks run in order with the SEQ answered after each; the SUS; the
export; then what to check in the exported file (four task timings, four SEQ answers, one SUS with a score,
the run records, no `droppedEvents`), and what a failure looks like. The session is **run and its result
recorded** — timings, SUS score, and the file's event count — because §7's "a session can be run end to end
and exported as one JSON file" is this phase's done criterion.

`wireframe-mapping.md` gains the cross-cutting note of decision 9 (survey screens exist with no wireframe;
Settings gained a Test Kit panel and a SUS entry), and `wireframeMapping.test.ts` gains that note's needle
in its existing list — with its row count staying at 10. `schemaDoc.test.ts` reads both documents: the
schema document is substantial, names all four task ids, both survey kinds and `droppedEvents`, and
`device-testing.md` has an `## 11` section whose heading names phase 8.

## Verification

**This project declares no check tiers.** There is no `.agent/checks.json` in this worktree, so
`run_checks` refuses every call and every milestone above is `**Tier:** none`. Each milestone's gate is
therefore a terminal command somebody has to choose to run. **Create `.agent/checks.json` with tiers for
`typecheck`, `test` and `deps:check` before the build starts** and re-issue this plan with real tiers; open
question 5.

The headless gate, run at the end of every milestone (a milestone does not carry a red tree forward):

```bash
cd lyra && npm install            # once, milestone 1 — node_modules is absent
cd lyra && npm run typecheck      # tsc --noEmit, strict
cd lyra && npm test               # tsx --test "src/**/*.test.ts"
cd lyra && npm run deps:check     # milestone 7 onward, and after any dependency edit
cd lyra && npm run telemetry:check  # milestone 8 — the schema document against the builder
cd lyra && npm run palette:check  # exits 0 today; this phase must not disturb it
cd lyra && npm run bundle:check   # once, at the end: the bundle still resolves (two new modules, no new assets)
cd lyra && npm run doc:check      # RED — phase 4's owed decision, not this phase's
```

`npm install` is a real prerequisite and not a formality: with `lyra/node_modules/` absent, tests fail with
`Cannot find module '@/assets/types'` and nothing typechecks, because `expo/tsconfig.base` supplies the
`baseUrl` the `@/*` alias resolves against.

**`npm run doc:check` is red at the start of this phase and stays red** — `docs/gameplay-tuning.md` §9's
rung, phase 4's owed device decision. It is listed so the build turn does not read it as this phase's
failure and does not "fix" it by editing a tuning document.

| Milestone | What the gate proves |
|---|---|
| 1 | `record.test.ts` and `logSession.test.ts` green: round trip, four refusals, the cap dropping oldest-first with `droppedEvents` exact and the newest event kept, surveys/tasks/runs never capped, identity preserved on a no-op append, **zero writes before `load` resolves**, ten appends coalescing to one `setItem`, `flush()` writing the latest. |
| 2 | `store.test.ts` green; `telemetryScreens.test.ts` shows the host mounted once with `audioAt < saveAt < telemetryAt < stackAt`, one `screenView` per pathname change, and no `src/telemetry/` module importing `react-native`/Skia/`expo-`. |
| 3 | `tapInstrumentation.test.ts` green: `noteControl` in all six kit components at a minimum count, no emit from a disabled branch, `app/game.tsx`'s append inside the `lastJudgedTiming` effect, and no event emission on the touch-sample or worklet path. |
| 4 | `testKit.test.ts` green: each task completes on its own evidence only, a duplicate event completes once, a double `startTask` is a named refusal, `elapsedMs` clamps at 0 with `clockWentBackwards`, `abandonRun` produces the UI-error signal, and the table is exactly four unique ids. |
| 5 | `testKitScreen.test.ts` and `seqScreen.test.ts` green; on the phone each of the four tasks, started from the panel, auto-presents the SEQ on its target screen with the right elapsed seconds. |
| 6 | `sus.test.ts` green on the worked examples (all-1s, all-5s, straight-3s = 50, an incomplete set = `null`, even-items reversal); `susScreen.test.ts` shows completeness gating and `replace('/settings')`. |
| 7 | `exportPayload.test.ts` green: round-trip, `counts` equals lengths, `droppedEvents` carried, injected device facts incl. `null`s; `npm run deps:check` passes at `~58.0.24` / `~58.0.15`; **on the phone** one press writes one JSON file and opens the share sheet, and the file AirDrops or mails off the device. |
| 8 | `npm run telemetry:check` exits 0; `schemaDoc.test.ts` green; the documented §11 session has been run on the iPhone and its figures recorded, and the exported file opened and read on a Mac against the schema. |

**On-device pass conditions** — the phase's real gate, on the iPhone in Expo Go, landscape:

| Check | Pass condition, observed on the phone |
|---|---|
| The log is real | Home → Shop → back → Settings produces `screenView` and `tap` entries with plausible monotonic `atMs` and the right `screen`, in the exported file |
| It survives a restart | Force-quit and relaunch mid-session; the pre-quit events are still in the export, and the `sessionId` is the same |
| The four tasks are timed | Each task started from the panel completes on its target screen and shows an elapsed time that matches a stopwatch to within a second |
| The SEQ arrives by itself | Completing task 2 on Settings raises the SEQ **over** Settings, with Settings still visible behind it, and answering it writes one `seq` survey |
| SUS is the standard one | Ten items, five points, alternating polarity; the score shown equals the formula applied by hand to the answers given |
| One file, shared | The export press opens the iOS share sheet, AirDrop delivers one `.json`, and a Mac opens it as valid JSON with the document's top-level keys |
| Nothing else moved | Every phase 6 and phase 7 flow still works, the SaveHost restart script still passes, and no screen shows new placeholder text |

## Risks and edge cases

1. **The telemetry writer can erase a session the same way the save writer could erase a profile.**
   `logSession.append` before `load` resolves would write an empty record over a real one. The mitigation is
   structural and is `save.ts`'s: `append` is a no-op until `loaded`, and the test drives an append before
   `load` and asserts zero writes. This is the most damaging bug available in this phase and it is silent —
   the loss only shows up when the researcher opens the file.

2. **A SEQ presented twice is worse than a SEQ lost.** Two effects can both see "the task just completed":
   the pathname effect, and the render that follows the append. The `presented` mark is set **before**
   `router.push('/seq')` and the machine is pure, so the second observation returns "already presented".
   `testKit.test.ts` pins the duplicate-event case; a build turn that moves the mark after the push breaks it.
   The mirror case — the modal is dismissed by the system (a call arrives) — leaves `outcome:
   'awaiting-seq'`, which the export shows rather than hides.

3. **`usePathname()` reports a modal's own path, so the SEQ over `/settings` files two screen views.**
   That is correct (there are two screens) and must not be "fixed": `menuBgm.test.ts` already records the
   same fact for `/pause` and `/shop-item`. The risk is a build turn that filters modals out of `screenView`
   and thereby loses the entry that proves the SEQ appeared.

4. **Task 2's target value may be unreachable in practice.** The stepper moves Note Speed in 0.1 steps from
   11.0 and clamps at 20 (`NOTE_SPEED_MAX`); 12.0 is ten presses, which is a fine *task* and a poor
   *experience* for a first-time tester on a small stepper whose two halves are ≈9 dp tall
   (`settings.tsx#STEPPER_HIT_SLOP_DP` records the same complaint). This is open question 1. If the answer
   is a different value, it is one field in `KIT_TASKS`.

5. **Task 3's completion is two events, and "buy then equip" has a real failure mode: the tester may already
   own the skin.** The shipped profile starts owning Default only, so a purchasable skin is available — but
   a session that begins from a *restored* save may own both. The `already-owned` refusal must not complete
   the task, and the panel must say so; otherwise the timer runs forever with the task visibly done on screen.

6. **Elapsed time across a device sleep or a clock step.** `performance.now()` may stop while the app is
   suspended and `Date.now()` moves; a task completed after a lock-screen thinks the task took 30 minutes.
   Carrying both clocks and reporting both, with the `clockWentBackwards` flag for the regression case, is
   the mitigation; the honest statement — that a wall-clock gap includes the sleep — belongs in
   `telemetry-schema.md`, not in a comment.

7. **Journalise the cap before the export is trusted.** With `EVENT_CAPACITY = 5000` a long session of
   several Expert runs (207 notes each, judged per note) can reach the cap, and the events dropped are the
   *oldest* — which is the session's own start, including `taskStart`. The `droppedEvents` counter is
   exported so the loss is visible, and the schema says the export is authoritative only for the events it
   holds. A build turn tempted to raise the cap should read risk 8 first.

8. **`AsyncStorage` has a per-entry size ceiling and the log is one entry.** Keeping the record as a single
   JSON string under one key is what makes the read-before-write rule and the parse simple, and 5000 events
   of this shape is a few hundred kilobytes — comfortably inside the limit, but not infinitely. If the cap is
   raised, the record must be split across keys, which is a different design. Named so a later phase does not
   discover it by hitting it.

9. **Two new native modules are the phase's only launch risk.** `expo-sharing` and `expo-file-system` must be
   at Expo's bundled pins or Expo Go fails to load the module at launch — `deps:check` catches the pin, but
   only if it runs, and only after `npm install`. Milestone 7 installs, checks and exercises the share path
   in one commit for that reason. A share sheet that opens on a file path with no file behind it fails
   silently on iOS, so the write must be awaited before `shareAsync`.

10. **The share sheet needs a gesture, and the export is the phase's deliverable.** iOS will not present it
    from an effect. The export is therefore a `PillButton` press and nothing else; the same constraint
    `MenuBgmHost`'s header records for audio and `app/index.tsx` records for the song.

11. **Instrumenting the kit makes eight components depend on telemetry, and the kit has no Node test.**
    The mitigation is the helper's shape: `noteControl` is a fire-and-forget call over the recorder store,
    holds no state and cannot throw, so a broken recorder costs an event rather than a press. The risk that
    remains is a build turn that makes the helper *return* something (a refusal, an id) and thereby turns
    every component's press into a control-flow dependency on the log.

12. **`store.test.ts` forbids a storage import under `src/state/`, and the Test Kit's "running task" is the
    thing a build turn will want to put there.** The pointer lives in the telemetry record (`tasks`), not in
    the player store: the player store is what a save persists, and a half-finished task must not be
    something a relaunch resumes. This is a design consequence, not just a test constraint.

13. **`menuLayout.test.ts`'s 117 and `wireframeMapping.test.ts`'s 10 must not move, and the Settings panel
    will tempt someone to add a key.** The panel's rects are local constants (decision 8); the audit's count
    is a statement about the nine wireframed screens and adding a tenth would make it lie. Both numbers are
    named here so a build turn reads a red assertion as "you put a rect in the wrong place", not "the number
    grew".

14. **The event union will drift from the document.** `telemetry-schema.md` is prose and `record.ts` is
    types; only `npm run telemetry:check` keeps them in step. A phase that writes the document by hand once
    and never re-runs the script ships a schema that describes last week's build — which is why milestone 8's
    gate is a script rather than a promise.

## Open questions that need a decision

1. **Are the four tasks, and task 2's target value, acceptable?** `project-description.md` §8's last bullet
   says the exact tasks are open, and §3.7 gives only examples. This plan uses: play a song through; set the
   note speed to **12.0**; buy a skin then equip it; find the last play's score in the Home profile sheet.
   Task 2's value is the one worth arguing about — 12.0 is ten stepper presses, 11.5 is five. Answering with
   other tasks or another value is a one-table change in `testKit.ts`.

2. **Does the three-step Delete account wipe the telemetry log?** The chain's own copy promises it erases
   "your level, coins, purchases and equipped cosmetics", and §3.5 says it ends "in a data wipe back to
   first-launch state". This plan says **yes**, the log goes with everything else — a delete that left a
   tester's session behind would be a delete that did not delete — and the device script therefore says
   "export first" before a delete. The alternative, keeping the log as researcher data, means `reset()`
   leaves `LOG_KEY` alone and the dialog's wording must change.

3. **Where do the survey screens live, and is a route each the right shape?** This plan uses `/sus` (pushed
   from Settings) and `/seq` (a `transparentModal`). §5.2's layout sketch says `survey`, singular. One route
   with a `?kind=` parameter is the alternative and saves a `Stack.Screen` entry at the cost of a parameter
   that decides what a screen is. Neither is a wireframe deviation, because §3.1 already lists the survey
   screens as undrawn — but the choice should be confirmed rather than assumed.

4. **Are gameplay judgements per note, or counts only?** This plan appends one `judgement` event per judged
   note, because the signed timing per note is the most valuable thing in the log for phase 9's tuning work
   and it is free at the existing seam. The cost is ~200 events per run and a faster approach to
   `EVENT_CAPACITY`. The alternative is five counts per run (what `GameplayResult` already carries) and a log
   an order of magnitude smaller.

5. **Should `.agent/checks.json` be created before the build?** With no tiers, every milestone here is
   `Tier: none` and the strongest artifacts — the ring buffer's cap and ordering tests, the Test Kit's
   compose-once test, the SUS formula's worked examples, the schema gate — are tests nobody is forced to run.
   Tiers for `typecheck`, `test`, `deps:check` and `telemetry:check` would make each milestone's gate real.

6. **Should the Start screen's hamburger also export?** §3.5 asks for the "transfer account + clear cache"
   entries implemented honestly as *export save data* / *clear local cache*, and both are on Settings. A
   researcher starting a session from `/` may want the session export without navigating to Settings first.
   This plan keeps the session export on Settings only, so there is one place it lives; the alternative is a
   second entry on Start.
