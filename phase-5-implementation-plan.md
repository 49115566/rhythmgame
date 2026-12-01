# Phase 5 — Charts: Implementation Plan

## What this phase delivers

The approved description's phase 5 is three sentences:

> Hand-author all 16 charts against the generated audio, then get `npm run charts:check` fully
> passing, with its report covering note counts, density, same-lane overlap and onset alignment. Play
> every chart to confirm the difficulty curve — Easy clearable by a first-time tester, Expert demanding.

Read as a checklist:

1. **Sixteen charts exist**, four songs × four difficulties, hand-authored as data — not derived from
   a rule over the synth's event list. `project-description.md` §3.4 is explicit: "hand-authored as
   data (JSON), not algorithmically dumped".
2. **`npm run charts:check` exists and passes.** It does not exist today: `lyra/package.json` has
   `charts:placeholder` and `charts:placeholder:check` and nothing else, and `tools/validate-charts/`
   is absent.
3. **Its report covers four named things** — note counts, density, same-lane overlap, onset alignment
   — per chart, and the report is part of "done".
4. **The difficulty curve is confirmed by play** on the phone: Easy clearable by a first-time tester,
   Expert demanding.

No menus (phase 6), no Results/Rewards/economy (phase 7), no telemetry (phase 8), no particles,
haptics or tuning pass (phase 9). In particular **`lyra/src/game/tuning.ts` is not edited here**: the
judgement windows, hit radii, health deltas and travel formula are phase 9's. A chart that is merely
hard to clear is a chart to re-author, not a constant to move.

The phase ends with something the repository does not have today: **sixteen committed chart files
that every check agrees with, a validator whose report is the evidence, and a play record showing the
four tiers order themselves on every song.**

## Repository state this plan is written against

Verified in this worktree at `25e6f6e` ("Flip the flick note inward: art, sprite rotation, judgement
rule"), working tree clean. **This is materially different from the state an earlier draft of this
plan was written against** — four commits have landed since `3fda32e`, and three of them change the
chart format. The differences are listed first because every milestone below depends on them.

### What changed since `3fda32e`, and why it matters here

- **The layout is six lanes, not four.** `lyra/src/game/geometry.ts` has
  `LaneId = 'upperLeft' | 'upperRight' | 'lowerLeft' | 'lowerRight' | 'left' | 'right'`,
  `LaneIndex = 0|1|2|3|4|5`, and
  `LANE_ORDER = ['upperLeft','upperRight','lowerLeft','lowerRight','left','right']`; the two edge
  lanes are appended **after** the four corners so `lane: 0–3` keeps meaning the corners.
  `CORNER_LANE_ORDER` names the first four. `project-description.md` §3.2 and §3.4's rule 2 were
  updated to "six lanes" and "lanes are 0–5".
- **The chart schema is v2 and carries a row timeline.** `lyra/src/game/chart.ts` has
  `CHART_SCHEMA_VERSION = 2`; `ChartHeader` gained a **required** `rows: RowChange[]` (may be empty,
  meaning "the default count always"); `HEADER_KEYS` includes `'rows'`; and a non-`break` note's valid
  lane range is now `0 … rowCountAt(rows, note.timeMs) − 1` rather than a fixed `0–5`. A non-empty
  timeline must open at `timeMs: 0`, be strictly increasing, and never repeat a count.
- **A new module implements the row mechanic.** `lyra/src/game/rows.ts` (478 lines) exports
  `ROW_COUNT_MIN = 2`, `ROW_COUNT_MAX = 6`, `ROW_COUNT_DEFAULT = 6`, `ROW_COUNTS`, `RowChange`,
  `isRowCount`, `rowCountAt`, `activeLaneIndices`, `middleLaneOf`, `compressLane`, `effectiveLane`,
  `RelaneableNote`, `notesForRowHistory`, `PendingRowChange`, `directionOfChange`,
  `pendingRowChange`, `directionFor`, `classifyRowSwipe`, `RowSwipeDirection`,
  `ROW_SWIPE_WINDOW_MS = 700`, `ROW_SWIPE_MIN_SPEED_PX_PER_S = 700`,
  `ROW_SWIPE_MIN_DISTANCE_PX = 140`, `ROW_SWIPE_AXIS_RATIO = 2`. Its live set at `count` is a
  **prefix** of `LANE_ORDER`, so a local lane index *is* the canonical `LaneIndex`.
- **The flick is inward, and judgement matches.** `lyra/src/game/judgement.ts` line ~205:
  `if (note.type === 'flick') return { x: -outward.x, y: -outward.y };` — a flick's motion axis is the
  negation of `laneUnitOutward`. `slideDir: 'inward'` negates too; `'outward'` (the default) keeps the
  lane's own direction. `lyra/docs/wireframe-mapping.md` records the deviation, and
  `tools/artgen/atlas.mjs` draws the arrow at `−x`.
- **`session.ts` and the game route already consume the row timeline.** `SessionInit` takes
  `rowTimeline`; `GameplayState` carries `rowHistory` and `claimedRowChanges`; `start` seeds index 0 as
  claimed and folds through `notesForRowHistory`. `lyra/app/game.tsx:500` already passes
  `rowTimeline: song.chart.rows.map(change => ({ timeMs: change.timeMs + song.chart.offsetMs, count: change.count }))`.
  **No work is needed to wire rows into the app** — only to author charts that use them.
- **The placeholder chart was regenerated for six lanes and v2.** It is now 116 notes with
  `rows` = `[{0,2},{8571,3},{22857,4},{24286,5},{25714,6},{45714,2}]`, uses all six lanes
  (non-break: lane 0 → 31, 1 → 28, 2 → 27, 3 → 11, 4 → 7, 5 → 6), and its minimum same-lane gap fell
  from 1428 ms to **357 ms** because early sections have only two or three lanes to spread over. A
  guide landed alongside it: `game-flow-documentation.md` (the designer's own doc, including the row
  compression quote that `wireframe-mapping.md` §"the row count moves" implements).

### Code this phase builds on and changes

- `lyra/src/game/chart.ts` (546 lines) — format and load-time validator. Exports
  `CHART_SCHEMA_VERSION = 1`→**`2`**, `ChartValidationError` (with `noteIndex`), `parseHeader`,
  `parseNotes`, `parseChart(value, timing)`, `breakNotesOutsideSection(chart, timing)`, and the
  `ChartTiming` type (`{lengthMs, breakSection}`). Per note it already enforces: strictly increasing
  `timeMs` in file order (**no chords — one note per instant**), integer `lane` in
  `0 … rowCountAt(rows, timeMs) − 1` except on `break` (any integer passes), `durationMs` on holds and
  only holds (and positive), `slideDir` on slides and only slides, unknown-key rejection, header ids
  from `SONG_IDS`/`DIFFICULTY_IDS`, a positive `level`/`bpm`, and a hold end inside the song. So **four
  of §3.4's six rules are parse-time already**; this phase adds same-lane overlap, density/simultaneity
  and break-section membership, plus onset alignment (which needs the events file).
- `lyra/src/game/types.ts` — `Chart = ChartHeader & {notes: ChartNote[]}`; `ChartNote`
  (`timeMs`, `lane`, `type`, `durationMs?`, `slideDir?`); `ChartHeader` (`schemaVersion`, `songId`,
  `difficulty`, `level`, `levelSuffix?`, `bpm`, `offsetMs`, **`rows`**); `SlideDir =
  'outward' | 'inward'`; `NoteInstance` carries both the authored `lane` and the folded `geometry`,
  plus `target`.
- `lyra/src/game/playable.ts` (159 lines) — `CHART_SOURCES`
  (`Record<SongId, Partial<Record<DifficultyId, unknown>>>`, holding exactly one entry today:
  `'neon-skyline': { expert: placeholderNeonSkylineExpert }`), the module-load `CHARTS` parse,
  `chartFor`, `loadPlayableSong`, `MissingChartError`. **Every chart milestone edits `CHART_SOURCES`.**
- `lyra/src/game/song.ts` — `resolveSong({meta, chart, travelMs, layout?, rowHistory?})`,
  `chartTimingOf(meta)`, `LEAD_IN_MS = 1500`, `PlayableSong` with
  `countdownWindow = {startMs: 0, endMs: max(0, firstNoteMs − 1500)}` and
  `outroWindow = {startMs: lastEndMs, endMs: lengthMs}`. `rowHistory` defaults to the chart's own
  timeline — "every change claimed", i.e. the un-compressed chart.
- `lyra/src/game/countdown.ts` — `COUNTDOWN_WORDS = ['3','2','1','SONG']`, four steps inside the
  window's **last** `LEAD_IN_MS`, and `countdownStepMs(window)` derived from the span so a short
  lead-in cannot skip numerals.
- `lyra/src/game/handoff.ts` — `SONG_LEVELS` (§3.3's medallion table, transcribed) and
  `levelFor(songId, difficulty): string`. Its comment still reads "Phase 4 replaces this with the
  chart's own header" — **stale: that swap is this phase's**, and milestone 8 does it.
- `lyra/src/game/tuning.ts` (415 lines) — `JUDGEMENT_WINDOWS` (easy 70/125/160/215 … expert
  35/75/110/160), `HIT_RADIUS_DESIGN_PX = 80`, `BREAK_RADIUS_DESIGN_PX = 170`, `HEALTH_DELTA`
  (miss −8, bad −4, good +0.5, great +1, perfect +1.5; bar 0–100 — **thirteen consecutive misses from
  full is death**), `NOTE_SPEED_DEFAULT = 11`, `travelMsFor(11) = 1454.5`, `MISS_GRACE_MS = 40`,
  `FLICK_MIN_SPEED_PX_PER_S = 900`, `SLIDE_MIN_SPEED_PX_PER_S = 250`, `SLIDE_MIN_DURATION_MS = 60`.
- `lyra/src/game/geometry.ts` (892 lines) — `LANE_ORDER`, `CORNER_LANE_ORDER`, `gameplayLayout(canvasWidth)`,
  `REFERENCE_LAYOUT`, `LANES`, `PLAYFIELD_CENTRE`, `laneUnitOutward(lane)`, `hitTargetCentre(lane)`,
  `targetRingRadius(type)` (= the touch radius since phase 4), `notePositionAt(lane, progress)`.
  **All six lanes have `from`, `anchor`, `to` and a defined outward unit**, so every note type is
  authorable on every lane — §3.4's "Flicks and Slides only on lanes the geometry supports" is a claim
  to *verify* in `geometry.test.ts` (Node-runnable), not a restriction to invent.
- `lyra/src/game/rows.ts` — see above. `ROW_SWIPE_WINDOW_MS = 700` sets how far ahead a change may be
  claimed, which is the number a **row timeline's spacing** must respect.
- `lyra/src/assets/types.ts` — `SONG_IDS`, `DIFFICULTY_IDS`, `NOTE_TYPES`
  (`tap, flick, slide, hold, break`), `SECTION_NAMES`, `SongMeta`, `SongEvents`, `SongEvent`
  (`index`, `voice`, `sample`, `bar`, `beatInBar`, `section`, `durationSamples`, `gain`, `pan`, and per
  voice `frequency`).
- `lyra/charts/placeholder/` — one generated chart plus a `README.md` that is a standing instruction:
  *"When phase 4 lands the real Neon Skyline Expert chart … delete this directory — the placeholder
  should not outlive the phase that made it"*, and *"Its `charts:check` must skip `placeholder/`"*.
- **Tests that read the placeholder by path and assert its exact numbers** — these break the moment it
  is deleted, so deletion and repointing are one milestone: `lyra/src/game/chart.test.ts` (line 74
  reads it; asserts 116 notes and the 50/10/30/20/6 distribution, break at `37143` ms, six lanes used,
  every lane carrying ≥1 note) and `lyra/src/game/session.test.ts` (line 857 in the flawless-run test,
  line 960 in the card-adds-up test which asserts `noteCount === 116`). `lyra/src/game/countdown.test.ts`
  does not read the file but names it in comments and hard-codes `[0, 8571 − 1500]`.
- `lyra/app/select.tsx` (341 lines) — the stand-in Song Select. Uses `chartFor` for availability and
  `levelFor` for the medallion, and renders a "chart not in this phase yet" card for unavailable pairs.
  Its own header says "**Phase 5 replaces this file**", and its footer says "phase 5 replaces this
  screen" — but the **carousel is phase 6's**; what phase 5 owes it is *all sixteen pairs available*
  and *the level from the chart*.
- `lyra/app/pause.tsx:116` renders `levelFor(session.songId, session.difficulty)`.
- `lyra/app/game.tsx` — `DEFAULT_SONG_ID`/`DEFAULT_DIFFICULTY` (lines 160–161) and a comment calling
  them "the pair this build has a chart for"; it already passes `rowTimeline` (line 500).
- `lyra/package.json` — scripts `typecheck`, `test` (`tsx --test "src/**/*.test.ts"`), `deps:check`,
  `doc:check`, `palette:check`, `spike:tone`, `assets:build`, `assets:check`, `assets:clean`,
  `charts:placeholder`, `charts:placeholder:check`, `bundle:check`. `tsx` is a devDependency.
- `tools/lib/assert.mjs` — `assert(cond, path, reason)`, `assertEqual`, `assertRange`, `assertOneOf`,
  `assertClose`, `describe`, `AssetAssertionError`. The pipeline's error idiom.
- `tools/lib/spectral.mjs` — `makeFft`, `spectralFlux`, `detectOnsets`, `strongestOnsets`,
  `onsetDensity`, and the pinned detector constants (`ONSET_WINDOW = 1024`, `ONSET_HOP = 64`,
  `ONSET_LOCAL_MS = 50`, `ONSET_MIN_HZ = 1000`, `ONSET_THRESHOLD_FACTOR = 1.5`).
  `tools/lib/ffmpeg.mjs` — `decodeToF32`, `probeJson`. Both `ffmpeg` and `ffprobe` are present.
- `tools/synth/song-checks.mjs` — **the precedent for the onset gate**: `assertOnsetAlignment` requires
  the 64 strongest detected onsets to each sit within ±5 ms of a declared event (a precision gate),
  and holds recall to `MIN_TRANSIENT_RECALL = 0.75` rather than 1, because a dense arrangement
  legitimately produces overlapping transients. `asset-pipeline.md` §6.5 records the result.
- The self-test idiom this phase follows: `lyra/scripts/check-palette-sync.mjs` (`--self-test` perturbs
  a copy through each failure mode to prove the checker *can* fail) and
  `lyra/scripts/check-tuning-doc.mjs` (same).
- The byte-compare idiom: `tools/charts/placeholder.mjs --check` re-derives the file and compares it
  byte for byte, printing the first differing line.

### What does not exist

- **`.agent/checks.json`** — so the project declares **no check tiers** and every milestone below is
  `**Tier:** none`. See Verification.
- `tools/validate-charts/`, `npm run charts:check`, `tools/charts/authoring.mjs`,
  `tools/charts/schedules/`, and `lyra/docs/chart-format.md` (`project-description.md` §5.2 names the
  last as a doc this run writes).
- `lyra/node_modules/` — so nothing typechecks, tests or bundles until `npm install` runs once.
  `npm install --dry-run` completed here in 549 ms resolving 52 funding entries, so the registry is
  reachable.

### The inherited red check, and why it is not this phase's

`npm run doc:check` **exits 1** at `25e6f6e`:

```
check-tuning-doc: docs/gameplay-tuning.md is INCOMPLETE (1 finding(s)).
  - 9: the rung is "not chosen" — that is no longer an acceptable answer; name rung (a), (b) or (c)
```

That is phase 4's owed device session — a *clock* decision, recorded as intended in phase 4's plan and
in `gameplay-tuning.md`'s own status ("the correct state and not a defect to paper over"). This phase
must not "fix" it, must not edit that document, and must not report it as a regression it caused.
`npm run palette:check` exits 0 and `node ../tools/charts/placeholder.mjs --check` exits 0, so the rest
of the headless gate is green. Note that `check-tuning-doc.mjs` reads exactly one path
(`docs/gameplay-tuning.md`), so a **new** doc (`docs/chart-format.md`) cannot disturb it.

### The measurements this plan is written from

Taken from the committed `meta.json`/`events.json` in this worktree.

| Song | BPM | Bars | `lengthMs` | Sections (bars) | BREAK window ms | Events | `samplesPerBeat` |
|---|---|---|---|---|---|---|---|
| Neon Skyline | 168 | 36 | 51428.571 | INTRO 6 / A 10 / B 10 / BREAK 6 / OUTRO 4 | 37142.857–45714.286 | 941 | 15750 (integer) |
| Bloom Theory | 150 | 32 | 51200 | INTRO 4 / A 8 / B 8 / BREAK 6 / OUTRO 6 | 32000–41600 | 553 | 17640 (integer) |
| Overclock | 174 | 36 | 49655.17 | INTRO 4 / A 10 / B 10 / BREAK 6 / OUTRO 6 | 33103.447–41379.32 | 964 | **15206.8966 (not integer)** |
| Pixel Heart | 140 | 28 | 48000 | INTRO 4 / A 8 / B 8 / BREAK 4 / OUTRO 4 | 34285.714–41142.857 | 819 | 18900 (integer) |

**The note supply — the number that sets every difficulty budget.** Counting *distinct attack
instants* in each song's play window (the first bar of section A through the end of the song),
excluding `fx` (reverse-cymbal and impact swells, not attacks):

| Song | Distinct attack instants | Play-window span | Ceiling if every instant carries a note |
|---|---|---|---|
| Neon Skyline | 321 | 42.9 s | **7.49 notes/s** |
| Bloom Theory | 217 | 44.8 s | **4.84 notes/s** |
| Overclock | 433 | 44.1 s | **9.81 notes/s** |
| Pixel Heart | 316 | 41.1 s | **7.68 notes/s** |

Two consequences the whole plan is shaped by:

- **Because `parseChart` forbids two notes at one instant, a chart can never be denser than its song's
  distinct attack instants.** Bloom Theory binds at 4.84 notes/s, so a single Expert band all four
  songs satisfy must top out near that, and Bloom's Expert is level **13+** (not 16) — sitting at the
  bottom of the band is therefore correct rather than a compromise.
- **Each song's BREAK section bounds its break count.** Distinct attack instants inside the section:

  | Song | BREAK instants | BREAK bars |
  |---|---|---|
  | Neon Skyline | 49 | 6 |
  | Bloom Theory | 20 | 6 |
  | Overclock | 36 | 6 |
  | Pixel Heart | **11** | 4 |

  So a flat "N breaks per chart" budget would be unsatisfiable on Pixel Heart; break budgets are
  ranges checked against the section's own supply.

Per-section attack supply, for authoring reference (distinct instants / seconds):

| Song | INTRO | A | B | BREAK | OUTRO |
|---|---|---|---|---|---|
| Neon Skyline | 46 / 8.6 s | 110 / 14.3 s | 119 / 14.3 s | 49 / 8.6 s | 43 / 5.7 s |
| Bloom Theory | 31 / 6.4 s | 72 / 12.8 s | 80 / 12.8 s | **20 / 9.6 s** | 45 / 9.6 s |
| Overclock | 32 / 5.5 s | 159 / 13.8 s | 161 / 13.8 s | 36 / 8.3 s | 77 / 8.3 s |
| Pixel Heart | 31 / 6.9 s | 128 / 13.7 s | 127 / 13.7 s | **11 / 6.9 s** | 50 / 6.9 s |

**Every bar of all four songs has a `beatInBar: 0` event** (verified: 36/36, 32/32, 36/36, 28/28), so
a bar downbeat is always a legitimate authoring anchor.

**One defect in Overclock's event labels, which the authoring tool must route around.**
`overclock.events.json` has **20 events whose `beatInBar` is 4 or 6** — outside a 4-beat bar. All 20
sit in INTRO (8) or BREAK (12), and every one of their samples *also* appears under a correct
`(bar, beatInBar)` label (20 of 20). Examples: sample `60828` is labelled both `(0, 4)` and `(1, 0)`.
So an index keyed on `(bar, beatInBar)` has **no collisions** (0 labels map to more than one sample),
but it *does* contain 20 aliases. The expander must therefore **ignore any event with
`beatInBar >= beatsPerBar`** and index only canonical labels; a schedule entry at `(0, 4)` must fail
with a message naming the bar, rather than silently resolving to the alias. Milestone 1 measures this
and milestone 3 encodes the rule.

## The technical decisions this plan makes

### 1. A chart is authored on the bar/beat grid, and the grid resolves to an *event*, not to arithmetic

`asset-pipeline.md` §6 establishes that Overclock's `samplesPerBeat` is **15206.8966**, not an integer,
and that the synth places beat *n* at `round(n × samplesPerBeat)`. Any authoring tool that computes a
note time as `bar × samplesPerBar + beat × samplesPerBeat` in floating point **drifts from the synth by
the end of the song**, and the drift is invisible until a note lands 30 ms off its own drum hit.

So the authoring resolution is: **a schedule entry names a `(bar, beatInBar)` position, and the
expander finds the event at that position in the song's own `events.json`.** The note's `timeMs` is
then `round(sample / 44.1)` for a sample the synth itself wrote — exact by construction, on the
non-integer tempo too. This is the same rule the placeholder generator uses (`timeMsOf = sample =>
Math.round(sample / 44.1)`) and the same rule §3.4 and `asset-pipeline.md` §6.5 state.

Three consequences, all of them deliberate:

- If no event sits at the named position, the expander **fails and names the position**. A chart cannot
  silently land between two transients.
- Events with `beatInBar >= beatsPerBar` are **excluded from the index** (see the Overclock defect
  above), so the grid is exactly the song's own 4-beat grid and an out-of-bar position is refused
  rather than resolved to an alias.
- Row-change instants resolve the same way. All four songs have a `beatInBar: 0` event in every bar,
  so a change can always be anchored to a downbeat.

### 2. The authoring source is a hand-written schedule; the expander is a formatter and may not decide anything

Sixteen charts at roughly 90–230 notes is about 2,500 notes. As raw JSON that is ~16,000 lines no
person can review. As one schedule line per note it is ~2,500 lines — diffable, editable, and what
"hand-authored" has to mean in practice.

The split follows the repository's own `tools/synth` → `lyra/assets/audio` pattern:

- **`tools/charts/schedules/<song>.<difficulty>.mjs`** — the authored data: a header (`songId`,
  `difficulty`, `level`, `levelSuffix?`), a `rows` timeline authored as `{bar, beatInBar, count}`
  entries, and one entry per note naming `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` for a
  hold and `slideDir` for a slide.
- **`tools/charts/authoring.mjs`** — the expander. It resolves positions to events (decision 1),
  serialises in the format's key order, and writes `lyra/charts/<song>/<song>.<difficulty>.json`.
  `--check` re-derives and byte-compares, exactly as `tools/charts/placeholder.mjs --check` does.
- **`lyra/charts/<song>/<song>.<difficulty>.json`** — the committed deliverable, the file `parseChart`
  reads and Metro inlines.

**The expander's hard contract, which is what keeps this from being the placeholder generator with
extra steps:** it may not choose a lane, choose a note type, drop a note, thin a chart to a density, or
apply any rule over the event list. Its only transformations are (a) position → event → `timeMs`,
(b) hold end position → `durationMs`, (c) `rows` position → event → `timeMs`, (d) serialise. Every
decision about *which* beats carry notes and *what* they are is in the schedule, written by hand. That
is reviewable in one ~150-line file, and it is the property a reviewer should check first. If the build
turn finds the expander acquiring decision logic, the correct response is to delete it and hand-write
the JSON.

### 3. `charts:check` lives in `lyra/scripts/` under `tsx`; `tools/validate-charts/` holds the audio-free parts

`project-description.md` §5.2 names `tools/validate-charts/` as "the chart validator against generated
audio", and `tools/` is dependency-free ESM run by `node`. But the single most valuable thing the
validator can do is **reuse `parseChart`** rather than grow a second spelling of the format — and
`chart.ts` imports `SONG_IDS`/`DIFFICULTY_IDS`/`NOTE_TYPES` as *values* from `@/assets/types` and
`rowCountAt` from `@/game/rows`, an alias Node cannot resolve.

The split is by reachability, which is the idiom `song.ts`/`playable.ts` already establish here:

- **`lyra/scripts/validate-charts.ts`** — the CLI and the whole-chart rules. Runs under `tsx` (already
  a devDependency, already how `npm test` runs), so `@/game/chart` and `@/game/song` resolve and
  `parseChart` is reused. `npm run charts:check` is `tsx scripts/validate-charts.ts`. Flags:
  `--partial` (tolerate not-yet-authored charts, for milestones 2–7), `--chart <song>.<difficulty>`,
  `--audio` (add the decoded-audio cross-check), `--self-test` (prove each rule refuses a bad chart).
- **`tools/validate-charts/`** — the parts that must not depend on the app's module graph:
  `budget.mjs` (per-difficulty budgets, raising through `tools/lib/assert.mjs`), `supply.mjs` (the
  supply measurement), `align.mjs` (onset alignment against `events.json`, and for `--audio`,
  `tools/lib/spectral.mjs` + `tools/lib/ffmpeg.mjs`), `fold.mjs` (the missed-row-change cost report).

The one risk is that `tsx` may not apply `tsconfig.json`'s `paths` to a file under `scripts/` — it does
for `src/**/*.test.ts` today, but that is not the same location. **Milestone 2 proves this first**, and
the documented fallback is `tsx --tsconfig tsconfig.json scripts/validate-charts.ts`. If neither works,
the last resort is the thing this decision exists to avoid (a `.mjs` re-implementation of the format
rules), and that would be a question for the person rather than a silent choice.

### 4. Onset alignment is checked against `events.json`, with an optional decoded-audio cross-check

§3.4 rule 3 says "each tap/hold onset falls within a tolerance window of a real transient in the
generated audio". The repository already has a machine-proven chain from audio to `events.json`:
`asset-pipeline.md` §6.5 records phase 2's onset gate — the 64 strongest detected transients within
±5 ms of a declared event, on all four songs — via `tools/synth/song-checks.mjs#assertOnsetAlignment`.
Re-decoding four songs on every `charts:check` run would add ffmpeg, detector thresholds and a
non-deterministic recall figure to a gate that should be exact and fast.

So the default gate is:

- **Hard rule:** every note's `timeMs` equals `round(sample / 44.1)` for at least one event in the
  song's `events.json`. (The expander guarantees this by construction; the rule catches a hand edit.)
- **Hard rule:** for `tap` and `hold` — the two types §3.4 names — that event's `voice` is an *attack*
  voice (`kick`, `snare`, `hat`, `bass`, `lead`, `voxChop`, `chordPad`), never `fx`. An `fx` event is a
  reverse-cymbal swell or an impact tail; a note on one is a note on nothing.
- **Report only:** per chart, the share of notes landing on a *strong* transient (`kick`, `snare`,
  `lead`, `voxChop`) versus a weak one (`hat`, `bass`, `chordPad`), and the minimum distance from any
  note to a strong transient. A chart entirely on hats plays as if the music had no accents, and this
  number is how a reviewer sees that.
- **`--audio`: decode each `.m4a`, run `detectOnsets`, and gate two robust figures** — the **median**
  nearest-onset distance across the chart's notes is ≤ 10 ms, and at least **80 %** of notes have a
  detected onset within ±10 ms — reporting the exact rate per chart. Not 100 %, because the detector's
  own recall floor is `MIN_TRANSIENT_RECALL = 0.75` by design (`asset-pipeline.md` §6.5: "a continuous
  16th-note arpeggio at 174 BPM has 86 ms between notes and the detector legitimately merges some"),
  and a gate demanding 100 % would be measuring the detector rather than the charts. The median is the
  gate that survives a low-recall song: a chart genuinely off the grid moves the median, a merged
  arpeggio does not.

### 5. The difficulty budget is a band per tier, expressed in six numbers, and monotone within a song

A single number cannot express "Easy is easy and Expert is demanding" across four songs of different
tempos and supplies. The budgets are therefore bands, and the tier *ordering within each song* is
itself asserted — which is the machine-checkable half of "confirm the difficulty curve".

**Starting values, for milestone 1 to confirm or revise against the supply table:**

| Budget | easy | normal | hard | expert |
|---|---|---|---|---|
| notes/s over the chart's own span | 1.5–2.6 | 2.6–3.6 | 3.4–4.4 | 4.2–5.0 |
| peak notes in any 2 s window | ≤ 7 | ≤ 10 | ≤ 14 | ≤ 18 |
| minimum same-lane gap, ms (start-to-start **and** after a hold's end) | ≥ 380 | ≥ 300 | ≥ 240 | ≥ 180 |
| max concurrent notes (overlapping `[timeMs, endMs]` intervals) | 2 | 2 | 3 | 3 |
| hold share of notes | ≤ 0.15 | ≤ 0.20 | ≤ 0.25 | ≤ 0.25 |
| tap share floor | ≥ 0.65 | ≥ 0.55 | ≥ 0.45 | ≥ 0.35 |
| slide + flick share ceiling | ≤ 0.15 | ≤ 0.25 | ≤ 0.35 | ≤ 0.45 |
| break notes per chart | 2–3 | 2–4 | 3–5 | 3–6 |

Derivation, so milestone 1 is checking a number rather than inventing one:

- **The Expert ceiling of 5.0 sits under Bloom Theory's 4.84 supply** only if Bloom's own chart lands
  near 4.5 (≈ 200 notes over 44.8 s). The band is a range and the validator asserts *membership*, not
  a target, so Bloom's Expert sitting at the bottom is correct and is level 13+ rather than 16. If
  milestone 1's `supply.mjs` finds that even 4.2 is unreachable on Bloom, the band's floors move and
  the script says so rather than letting the table describe a chart that cannot exist.
- **Easy's 1.5–2.6 band gives, at six lanes, ≈ 65–112 notes over a 42.9 s chart.** Against the
  placeholder's 116 notes at 3.25 notes/s for a *level 15* chart, that is a visible, real drop.
- **The same-lane floors are comfortably above what the lanes require, so density is bounded by
  supply rather than by lane count.** With six lanes at 5 notes/s a given lane recurs every
  `6 / 5 = 1.2 s`, far above Expert's 180 ms floor; even a four-lane Easy chart at 2.6 notes/s recurs
  every 1.5 s against its 380 ms floor. The floors therefore cannot be what forces a chart to be
  sparse — only the song's supply can — which is the property that makes a failed density rule a
  genuine authoring error rather than an arithmetic accident.
- **Expert's 180 ms floor against a 160 ms Bad window** means two same-lane notes can still have
  overlapping windows (handled nearest-first by `judgement.ts`) but never a gap a finger cannot
  separate. Easy's 380 ms is comfortably outside every window, including its own 215 ms.
- **Monotone assertions, per song:** `notesPerSecond(easy) < notesPerSecond(normal) < … <
  notesPerSecond(expert)` and `minSameLaneGap(easy) > … > minSameLaneGap(expert)`. This is the
  strongest claim a machine can make about a difficulty curve, and it is worth failing a build over.

### 6. Each tier pins a row count, and only the top two tiers may move it

The row mechanic is real and already wired (`session.ts`, `game.tsx:500`), but it is also a *second*
difficulty axis and a *compression* risk: `rows.ts#compressLane` folds notes the player cannot reach
onto the middle live lane, and the placeholder's own README records what that costs — at two rows its
worst same-lane gap is **−1053 ms**, with 8 notes landing inside a ringing hold. A chart that asks for
a swipe the player misses is a chart that gets harder, not easier, and an Easy chart must not do that.

So the policy is fixed here rather than left to each author:

- **Easy** ships a **constant** row timeline — one change at `timeMs: 0`, never a second one. A
  constant entry is still a timeline (required by v2, `chart.ts` accepts a single change at 0), and
  starting the run *in* that count is free: `start` seeds the opening count as claimed, so no swipe is
  ever demanded. **Recommended count: 4** — the four corner lanes, which are the wireframe's own four,
  the only symmetric four, and two fewer targets than the full field.
- **Normal** ships a constant timeline too (recommended 4 or 5), so the tier a tester reaches second
  still asks nothing of the row mechanic.
- **Hard and Expert may carry a hand-authored timeline**, stepping **one row at a time**, with
  consecutive changes at least `ROW_SWIPE_WINDOW_MS` (700 ms) apart and, in practice, one per bar or
  slower. A decrease may be a single change at a section boundary, following the placeholder's own
  reading that the design doc describes compression on a missed *up* slide and says nothing about a
  down one.
- The validator **reports the fold cost** for every chart with a moving timeline (`fold.mjs`, the same
  measurement the placeholder prints), so "what a missed change costs" is in the phase's evidence and
  not discovered on the phone.

This is a design decision worth the person's explicit agreement, because it is the one place this plan
chooses content policy rather than arithmetic. It is open question 3.

### 7. Charts begin in section A, and the first note is at least 3000 ms in

`resolveSong` derives `countdownWindow.endMs = max(0, firstNoteMs − LEAD_IN_MS)` and `countdown.ts`
draws its four steps over the window's last 1500 ms. A first note before 3000 ms truncates or loses the
countdown. Charts therefore open in section A — Neon Skyline at 8571 ms, Bloom Theory at 6400,
Overclock at 5517, Pixel Heart at 6857 — which is also the right musical decision: the intros exist so
the song has somewhere to go.

The validator asserts `firstNoteMs >= 3000` as a hard rule, so a chart that reaches back into the intro
fails with a nameable reason instead of producing a gameplay screen whose countdown never appears.

### 8. `offsetMs` ships as 0 on all sixteen charts

`ChartHeader.offsetMs` is a per-chart author's nudge, and there is nothing to nudge it against yet: the
Offset *setting* is phase 6's, `tuning.ts` holds no offset constant, and `docs/gameplay-tuning.md` §7.7
records exactly one tap sample (−17.48 ms) with the note that "one tap sample is not a measurement".
The validator asserts `offsetMs === 0` with a message naming phase 6, so a stray nudge cannot ship as an
invisible per-chart timing bias.

## Scope guard

**In scope:** the sixteen chart files, the authoring schedules and expander, `npm run charts:check` with
its rules and its report, the per-difficulty budgets, `lyra/docs/chart-format.md`, retiring the
placeholder chart and the one-chart world it left in `playable.ts`/`select.tsx`/`pause.tsx`, and the
play session that records the difficulty curve.

**Out of scope, each for a reason:**

- **Chords** (two notes at one instant). `chart.ts` forbids them deliberately ("two notes at the same
  instant is unplayable … one judgement per note"), and relaxing it would need `judgement.ts` to claim
  two notes from one touch and `session.ts`'s counting invariant restated. That is a gameplay change,
  not a chart-authoring one. Risk 1.
- **`tuning.ts`.** No judgement window, radius, health delta or travel value moves here.
- **`rows.ts`, `judgement.ts`, `geometry.ts`, `session.ts`.** The six-lane layout, the row fold and the
  inward flick are built and tested. This phase authors *data* against them; if a chart needs a
  mechanic they do not have, that is a question, not an edit.
- **The Song Select carousel, the pause menu's look, Results, Rewards.** Phases 6 and 7. This phase
  makes every pair *available* and puts the level in the chart header.
- **`docs/gameplay-tuning.md` and the red `doc:check`.** Phase 4's owed session, and phase 9's document.
- **Particles, hit effects, haptics, beat-synced lane glow.** Phases 8/9.

## Milestones

### 1. The authoring policy, the difficulty budgets, the supply measurement, and the format document

Fix the per-tier budgets and the row-count policy as machine-readable modules, prove from the committed
audio that every band is reachable on all four songs, and write the document that states the format,
the grid rule, and the budgets.

**Files:** tools/validate-charts/budget.mjs, tools/validate-charts/supply.mjs, tools/validate-charts/fold.mjs, lyra/docs/chart-format.md
**Tier:** none

`tools/validate-charts/budget.mjs` holds decision 5's band table as one exported record keyed by
`DifficultyId`, plus the things that are not per-tier: `FIRST_NOTE_MIN_MS = 3000` (decision 7),
`OFFSET_MS_REQUIRED = 0` (decision 8), `ONSET_STRONG_VOICES` / `ONSET_ATTACK_VOICES` (decision 4), and
the row-count policy of decision 6 (`CONSTANT_ROWS_MAX_TIER` — easy and normal, and
`ROW_CHANGE_MIN_SPACING_MS = 700` drawn from `rows.ts#ROW_SWIPE_WINDOW_MS`). It imports
`assert`/`assertRange` from `tools/lib/assert.mjs` and no other module, so it loads under both the
`tsx` validator and a plain `node` script. It exports `checkBudgets(summary)` returning an array of
one-line findings, empty when a chart is inside its band — the shape
`check-palette-sync.mjs#diffPalette` established, so the rules can be unit-driven by milestone 2's
self-test before sixteen charts exist.

`tools/validate-charts/supply.mjs` is the measurement that justifies the table. It reads the four
`meta.json` and `events.json` files directly (plain JSON, no alias), computes per song the distinct
attack instants in the play window, the per-section supply, the BREAK section's own instant count, and
the achievable note count at each tier's same-lane floor, and prints the table. It **asserts** three
things so the budgets cannot be aspirational: every song has a non-null `breakSection` supplying at
least its tier's maximum break count; every song can supply each tier's notes/s floor over its own
span; and Bloom Theory — the binding song — clears the Expert floor. It also **reports the Overclock
alias defect** (20 events with `beatInBar >= beatsPerBar`, all with a canonical twin) so the expander's
exclusion rule has a measured justification rather than a comment.

`tools/validate-charts/fold.mjs` is the missed-change cost measurement lifted from the placeholder
generator's `foldReport`: given notes and a row timeline, the worst same-lane gap and the count of notes
landing inside a ringing hold, at every count a player could be stuck at. Pure, no app imports, so both
the validator and milestone 2's self-test can use it.

`lyra/docs/chart-format.md` is the phase's specification document (`project-description.md` §5.2 names
it). Sections: the JSON shape field by field, including the `break`-`lane` wart and the
`durationMs`/`slideDir` pairing; **schema v2's `rows` timeline** and the rule that a note's lane range
is `0 … rowCountAt(rows, timeMs) − 1`; the two ways a note's time is fixed (authored position → event →
`round(sample/44.1)`, and never float bar arithmetic — with the Overclock tempo as the worked example);
the budget table with its derivation; the row-count policy from decision 6; the six rules `charts:check`
enforces and where each is implemented; the report's exact line shape so two runs can be compared; and
the per-song section map from the measurements table so an author has the grid in front of them.
Milestone 9 appends the session record to it.

### 2. `npm run charts:check` — the six rules, the report, and a self-test that proves it can fail

Build the validator, wire the command, and make it refuse a bad chart for each of the six reasons §3.4
names, with a report covering note counts, density, same-lane overlap and onset alignment.

**Files:** lyra/scripts/validate-charts.ts, lyra/package.json, tools/validate-charts/budget.mjs, tools/validate-charts/align.mjs
**Tier:** none
**Depends-on:** 1

`lyra/scripts/validate-charts.ts` is the CLI. It reads the song `meta.json`/`events.json` files with
`readFileSync` (cwd-independent via `import.meta.url`, the way `chart.test.ts` does), builds the
`ChartTiming` with `chartTimingOf(meta)` from `@/game/song`, and calls `parseChart` from `@/game/chart`
— so the four parse-time rules come for free and there is exactly one spelling of the format. On top of
that it adds the rules that need the whole chart:

- **Same-lane overlap.** Group non-`break` notes by lane; for consecutive pairs assert
  `next.timeMs >= previous.timeMs + (previous.durationMs ?? 0) + minGap(difficulty)`. Exempt `break` for
  the documented reason (`chart.ts`: a break's lane is required and ignored).
- **Density and simultaneity.** `notesPerSecond` over the chart's own first-to-last span; the peak
  count in any 2 s sliding window; the peak of overlapping `[timeMs, timeMs + (durationMs ?? 0)]`
  intervals via the edge-sweep the placeholder's `report()` already uses. All three against
  `checkBudgets`.
- **Break section.** `assert(timing.breakSection !== null)`, `breakNotesOutsideSection(chart, timing)`
  empty, `≥ 1` break note, and the count inside the tier's band.
- **Row timeline** (decision 6): a constant timeline for easy/normal; for any timeline, changes at least
  `ROW_CHANGE_MIN_SPACING_MS` apart; and the fold cost from `fold.mjs` printed for every chart that moves.
- **Header hygiene** (decisions 7 and 8): `firstNoteMs >= 3000`, `offsetMs === 0`, and `level`/
  `levelSuffix` equal to `handoff.ts#SONG_LEVELS` so §3.3 stays a *checked* fact.

`tools/validate-charts/align.mjs` does decision 4's onset work: the exact-derivation rule, the
attack-voice rule, the strong/weak share and the minimum distance to a strong transient. Its `--audio`
entry point takes a decoded channel array (from `tools/lib/ffmpeg.mjs#decodeToF32`) and returns the
within-±10 ms rate and the median nearest-onset distance, so the expensive half stays out of the default
path.

The report is printed, never written to a second file — the same reasoning `placeholder.mjs`'s `report()`
gives ("the chart file is the record, and a second copy of these facts in a comment would be a number
that can drift"). Per chart one line:

```
neon-skyline   easy    L3    rows 4    92 notes  1.94/s  peak 7/2s  minGap 412ms  sim 2  hold 11%  break 3  strong 88%  first 8571ms  ✓
```

and a summary block with the per-tier totals, the within-song monotonicity check, and the inventory
(`16 present, 0 missing, 0 unexpected`). Files under `lyra/charts/placeholder/` are **skipped** until
milestone 8 deletes that directory — the placeholder README states this requirement, and it is right:
the placeholder is machine-generated and fails any check that assumes a human authored it.

`--partial` reports not-yet-authored pairs as `missing` in the summary and exits 0 if every present
chart passes; the plain command exits 1 on any missing pair. Every authoring milestone before 8 uses
`--partial`; milestone 8's gate is the plain command.

`--self-test` takes one known-good in-memory chart and applies each rule's violation, asserting each is
refused with the expected message — the idiom `check-palette-sync.mjs --self-test` and
`check-tuning-doc.mjs --self-test` established, and what makes "the validator can fail" a fact rather
than a hope before sixteen charts exist to fail on. It must cover, at minimum: a same-lane pair 1 ms
inside the tier gap; a hold whose body collides with the next note in its lane; a note 1 ms off every
event time; a tap on an `fx` event; density above the band's ceiling; a break outside the section; a
first note at 2999 ms; a nonzero `offsetMs`; a lane equal to the row count at its own time; and a
row change 400 ms after the previous one.

`lyra/package.json` gains `"charts:check": "tsx scripts/validate-charts.ts"` (with
`--tsconfig tsconfig.json` first if the alias does not resolve — the risk decision 3 names).

### 3. The schedule format, the expander, and Neon Skyline Easy

Build the hand-authoring mechanism with its no-decisions contract, and prove the whole path — schedule →
expander → JSON → `charts:check` → playable on the phone — on one chart.

**Files:** tools/charts/authoring.mjs, tools/charts/schedules/neon-skyline.easy.mjs, lyra/charts/neon-skyline/neon-skyline.easy.json, lyra/package.json, lyra/src/game/playable.ts
**Tier:** none
**Depends-on:** 1, 2

`tools/charts/authoring.mjs` is the expander, and its header states decision 2's contract so the next
reader can hold it to it. A schedule file exports a header (`songId`, `difficulty`, `level`,
`levelSuffix?`), a `rows` array of `{bar, beatInBar, count}`, and a `notes` array whose entries are
`{bar, beatInBar, lane, type}` for a tap or flick, `{…, type: 'hold', endBar, endBeat}` for a hold,
`{…, type: 'slide', slideDir}` for a slide, and `{bar, beatInBar, type: 'break'}` for a break. The
expander's whole job is:

1. build an index of the song's events keyed by `(bar, beatInBar)`, **excluding any event with
   `beatInBar >= meta.schema.beatsPerBar`** (the Overclock alias rule) and excluding `fx` voices for
   note positions;
2. for each note entry, find the event at that position and **throw naming `(bar, beatInBar)`** when
   there is none — and, when several voices sit at one position, take the event whose voice the entry
   names if it names one, else the first attack voice in a stated voice order, so the choice is a total
   order and not file order;
3. `timeMs = Math.round(event.sample / 44.1)` — the only conversion in the file;
4. for a hold, resolve `endBar`/`endBeat` to its event and set
   `durationMs = Math.round(endEvent.sample / 44.1) − timeMs`, asserted positive;
5. for each `rows` entry, resolve `(bar, beatInBar)` to its event and take `round(sample / 44.1)`;
6. serialise with the explicit key order `chart.ts` accepts (`schemaVersion, songId, difficulty, level,
   levelSuffix?, bpm, offsetMs, rows, notes`; per note `timeMs, lane, type, durationMs?, slideDir?`),
   2-space indent, trailing newline — the layout `placeholder.mjs#serialiseChart` already uses, because
   a formatter whose output depends on insertion order is a formatter that drifts.

Before writing it asserts the invariants that make a failed expand a local failure rather than a
`charts:check` finding far from its cause: strictly increasing `timeMs`, no two notes at one instant,
every note inside `meta.schema.lengthMs`, every hold end inside it, a `rows` timeline that opens at 0
and never repeats a count, and **every non-`break` note's `lane` less than the row count at its own
time** (the same rule `parseChart` applies, asserted here so the message names the schedule line).
`--check` re-derives and byte-compares against the committed JSON, printing the first differing line —
so the schedule and the shipped file cannot silently diverge, which is the discipline
`charts:placeholder:check` and `assets:check` already apply.

`tools/charts/schedules/neon-skyline.easy.mjs` is the first authored chart: level 3, a **constant** row
timeline at count 4 (decision 6), ≈ 1.9 notes/s, opening on section A's downbeat at 8571 ms, taps on
kicks and snares, holds over the long bass notes at phrase ends, no slides (a level-3 chart does not
need a sweep), and two or three breaks inside 37142.857–45714.286 ms. `slideDir` is unused at this tier;
where a slide does appear later it defaults to `'outward'` and the inward variant is authored
deliberately.

`lyra/package.json` gains `"charts:expand": "node ../tools/charts/authoring.mjs"` and
`"charts:expand:check": "node ../tools/charts/authoring.mjs --check"`.

`lyra/src/game/playable.ts` adds `easy: neonSkylineEasy` to `CHART_SOURCES['neon-skyline']`, leaving
`expert` pointing at the placeholder — they may coexist until milestone 8.

### 4. Easy for the other three songs

Author Easy on Bloom Theory, Overclock and Pixel Heart, and pin the Easy band across all four — the tier
a first-time tester meets first.

**Files:** tools/charts/schedules/bloom-theory.easy.mjs, tools/charts/schedules/overclock.easy.mjs, tools/charts/schedules/pixel-heart.easy.mjs, lyra/charts/bloom-theory/bloom-theory.easy.json, lyra/charts/overclock/overclock.easy.json, lyra/charts/pixel-heart/pixel-heart.easy.json, lyra/src/game/playable.ts
**Tier:** none
**Depends-on:** 1, 2, 3

Levels are §3.3's: Bloom Theory 2, Overclock 4, Pixel Heart 1. Each is authored against its own song's
grid, with the same conservative shape as Neon Skyline Easy: 1.5–2.6 notes/s, ≥ 380 ms same-lane gaps,
≥ 65 % taps, a constant row timeline at count 4, no slides on Bloom Theory (level 2) and Pixel Heart
(level 1), and a slide only on Overclock's level 4 if its lead runs make one natural.

Pixel Heart deserves the specific care: its BREAK section supplies only **11** attack instants over four
bars, so its break count must sit at the low end of the band, and its length (48.0 s) means a constant
density yields more notes than on shorter songs.

The checkable end is that `npm run charts:check -- --partial` passes with four Easy charts present
simultaneously, and the report's Easy summary row shows all four inside every band with density and gap
both printed.

### 5. Normal for all four songs

Author the Normal tier, four charts at levels 7 / 6 / 8 / 5, and get the report to show the Easy→Normal
step on every song.

**Files:** tools/charts/schedules/neon-skyline.normal.mjs, tools/charts/schedules/bloom-theory.normal.mjs, tools/charts/schedules/overclock.normal.mjs, tools/charts/schedules/pixel-heart.normal.mjs, lyra/charts/neon-skyline/neon-skyline.normal.json, lyra/charts/bloom-theory/bloom-theory.normal.json, lyra/charts/overclock/overclock.normal.json, lyra/charts/pixel-heart/pixel-heart.normal.json, lyra/src/game/playable.ts
**Tier:** none
**Depends-on:** 1, 2, 3, 4

Normal is where flicks and slides become normal vocabulary: 2.6–3.6 notes/s, ≥ 300 ms same-lane gaps,
taps ≥ 55 %, slides + flicks ≤ 25 %, holds ≤ 20 %, still a constant row timeline. Every Normal chart
carries at least one flick and at least one slide, so all five note types are exercised by the tier a
tester reaches second — and the flick is the **inward** one `judgement.ts` accepts, which is the gesture
a tester must actually learn here.

The checkable end is `charts:check -- --partial` green with eight charts, and the within-song
monotonicity assertion now running over two tiers per song — the first point at which the difficulty
curve is a machine-checked claim rather than an intention.

### 6. Hard for all four songs

Author the Hard tier, four charts at levels 11 / 10 / 12 / 9, where the same-lane gap tightens to 240 ms
and the note count roughly separates adjacent lanes.

**Files:** tools/charts/schedules/neon-skyline.hard.mjs, tools/charts/schedules/bloom-theory.hard.mjs, tools/charts/schedules/overclock.hard.mjs, tools/charts/schedules/pixel-heart.hard.mjs, lyra/charts/neon-skyline/neon-skyline.hard.json, lyra/charts/bloom-theory/bloom-theory.hard.json, lyra/charts/overclock/overclock.hard.json, lyra/charts/pixel-heart/pixel-heart.hard.json, lyra/src/game/playable.ts
**Tier:** none
**Depends-on:** 1, 2, 3, 4, 5

Hard is the tier that has to *distinguish* the four songs, and the first tier allowed a moving row
timeline (decision 6). Overclock's 16th-note lead supply (159 and 161 attack instants per 10-bar
section) affords a genuinely dense Hard chart; Bloom Theory's 4.84 notes/s ceiling forces one built on
syncopation and holds rather than note count. 3.4–4.4 notes/s, ≥ 240 ms gaps, taps ≥ 45 %, slides +
flicks ≤ 35 %, concurrency ≤ 3, breaks 3–5.

Where a Hard chart moves its row count, the changes step one row at a time, are ≥ 700 ms apart, and the
validator prints the fold cost. A chart whose fold cost includes notes inside a ringing hold is
acceptable (it is the documented penalty) but must be *reported*, and the play session in milestone 9
is where it is judged.

The checkable end is `charts:check -- --partial` green with twelve charts and a three-step monotone
ladder per song.

### 7. Expert for all four songs

Author the Expert tier, four charts at levels 15 / 13+ / 16 / 12+, at 4.2–5.0 notes/s with 180 ms
same-lane gaps — the tier the phase must leave genuinely demanding.

**Files:** tools/charts/schedules/neon-skyline.expert.mjs, tools/charts/schedules/bloom-theory.expert.mjs, tools/charts/schedules/overclock.expert.mjs, tools/charts/schedules/pixel-heart.expert.mjs, lyra/charts/neon-skyline/neon-skyline.expert.json, lyra/charts/bloom-theory/bloom-theory.expert.json, lyra/charts/overclock/overclock.expert.json, lyra/charts/pixel-heart/pixel-heart.expert.json, lyra/src/game/playable.ts
**Tier:** none
**Depends-on:** 1, 2, 3, 4, 5, 6

Two of the four Expert headers carry a `levelSuffix`: Bloom Theory `13+` and Pixel Heart `12+` per §3.3,
while Neon Skyline is plain `15` and Overclock plain `16`. This is the first milestone where
`levelSuffix` is exercised by a real chart — `chart.ts` accepts it and `chart.test.ts` tests it on a
fixture, but no committed chart has carried one until now.

Bloom Theory's Expert is the one to watch: at 4.84 notes/s of supply it cannot reach Overclock's
density, so it lands near the bottom of the band and its difficulty comes from *placement* — syncopated
offbeats, inward flicks on the offbeat hats, holds across chord changes — rather than from rate. That is
what `13+` is for.

The `neon-skyline.expert` entry in `CHART_SOURCES` **still points at the placeholder** at the end of this
milestone, because the placeholder is deleted in milestone 8 together with the tests that read it. The
real file lands here; the switch is one line in the next milestone. That is deliberate sequencing.

The checkable end is sixteen charts on disk and `charts:check -- --partial` passing for all sixteen,
which means the only things left for the plain command are the inventory switch and the placeholder.

### 8. The placeholder retired, the chart as the level's source, and the one-chart world removed

Delete phase 3's generated chart and every statement that the build has one chart, repoint the tests
that read it, and make Song Select and Pause read the level from the chart header.

**Files:** lyra/src/game/playable.ts, lyra/src/game/chart.test.ts, lyra/src/game/session.test.ts, lyra/src/game/countdown.test.ts, lyra/src/game/handoff.ts, lyra/src/game/handoff.test.ts, lyra/app/select.tsx, lyra/app/pause.tsx, lyra/app/game.tsx, lyra/package.json, lyra/charts/placeholder/neon-skyline.expert.json, lyra/charts/placeholder/README.md, tools/charts/placeholder.mjs
**Tier:** none
**Depends-on:** 1, 2, 3, 4, 5, 6, 7

Five changes, all of them consequences of the charts now existing:

1. **`playable.ts` points `neon-skyline.expert` at the real chart**, and `CHART_SOURCES` is complete for
   all sixteen pairs. `MissingChartError`'s message stops claiming "Phase 3 ships one placeholder chart
   (neon-skyline / expert); phase 4 authors the rest" — the record stays `Partial` and the error stays,
   because a chart file removed by a future refactor should still fail loudly rather than crash a
   playfield.
2. **The placeholder is deleted**: `lyra/charts/placeholder/neon-skyline.expert.json`,
   `lyra/charts/placeholder/README.md`, `tools/charts/placeholder.mjs`, and the `charts:placeholder` /
   `charts:placeholder:check` scripts. Its README asks for exactly this. `charts:check`'s skip of that
   directory becomes dead code and is removed with it.
3. **`chart.test.ts` and `session.test.ts` are repointed** at
   `../../charts/neon-skyline/neon-skyline.expert.json`, and their assertions move from the
   placeholder's numbers (116 notes; 50/10/30/20/6; break at 37143 ms; six lanes each with ≥1 note) to
   the authored chart's. **The properties those tests exist for stay identical** — strictly increasing,
   integer times, all five types present, no same-lane overlap counting a hold's body, every break
   inside the section, every time derived from an event, the resolved run's card adding up. Two carry
   comments worth editing rather than deleting: `chart.test.ts`'s note that the break at 37143 ms passes
   the section start of 37142.857 by 0.14 ms, and `session.test.ts`'s flawless run through
   `mapping.ts` samples — **the only test that exercises the input surface against a real chart**, and
   it already synthesises the inward flick correctly (`awayFromCentre(120)` → target). It must keep
   passing, not be deleted. Because the authored Expert chart may move its row count, that test also
   needs the row changes claimed, or it will fold and its "every note perfect" assertion will fail on
   lanes the run never reached — this is the one substantive test change in the milestone.
   `countdown.test.ts` does not read the file; its comments name "the placeholder" and should be
   reworded, and its `[0, 8571 − 1500]` fixture happens to remain true because the authored Expert chart
   also opens in section A.
4. **The level comes from the chart.** `handoff.ts` gains `formatLevel(level, levelSuffix?)` (returning
   `'13+'`, `'15'`); `SONG_LEVELS` stays as §3.3's transcribed table; `levelFor` is removed in favour of
   reading the chart header from `chartFor(songId, difficulty)`. `select.tsx` and `pause.tsx` render
   `formatLevel(...)`; `select.tsx`'s "chart not in this phase yet" copy stops saying "phase 3 ships one
   placeholder" and its stale "phase 5 replaces this screen" footer is corrected to name phase 6, since
   the **carousel is phase 6's** — phase 5's obligation to this screen is that all sixteen pairs are
   available and the medallion comes from the chart. `game.tsx`'s comment calling
   `DEFAULT_SONG_ID`/`DEFAULT_DIFFICULTY` "the pair this build has a chart for" is corrected.
   `handoff.test.ts` keeps its `SONG_LEVELS` assertions (they are §3.3's wireframe facts) and switches
   its `levelFor` cases to `formatLevel`.
5. **The stale "phase 4" attributions for the charts are corrected** in the comments that carry them —
   `playable.ts`'s header, `chart.ts`'s ("A chart is the authored record phase 4 writes 16 of"),
   `handoff.ts`'s ("Phase 4 replaces this with the chart's own header"), `select.tsx`'s, and
   `chart.test.ts`'s — because the charts are this phase's and a reader following the comments would
   look in the wrong phase.

The checkable end: `npm test` and `npm run typecheck` green with `lyra/charts/placeholder/` gone,
`npm run charts:check` (no `--partial`) exits 0, and `grep -rn 'placeholder chart' lyra/` returns
nothing.

### 9. The full gate, the audio cross-check, and the play-every-chart session

Run the phase's real gate, add the decoded-audio onset cross-check, play all sixteen charts, and record
the difficulty curve with its verdicts.

**Files:** lyra/docs/chart-format.md
**Tier:** none
**Depends-on:** 1, 2, 3, 4, 5, 6, 7, 8

`npm run charts:check` with no flag is the phase's gate and its report is the evidence. This milestone
runs it, then runs `npm run charts:check -- --audio` once and pastes both reports into
`lyra/docs/chart-format.md` under "The report, as run at phase close" — because §3.4 says "the
validator's report is part of 'done'", and a report that lives only in a terminal scrollback is not part
of anything.

Then the play session, on the phone at the default note speed. `docs/gameplay-tuning.md`'s idiom is the
model — a table a person fills, with a recorded verdict per row — but the record lives in
`chart-format.md`, **not** in the tuning document, which is phase 4's and phase 9's and is currently
red for its own reason. The run sheet, per chart:

| Field | What to record |
|---|---|
| cleared | `yes` / `no` |
| attempts | tries before the run that cleared it (or `—`) |
| health left | the bar's value at the clear (from the result's own counts, or the pause HUD) |
| worst tier | the worst judgement seen in a clearing run |
| first wrong | the timestamp where it first felt wrong, or `—` |
| feel | one word, and one sentence |

And the two verdicts the phase names:

- **Easy clearable by a first-time tester.** A person who has not played this build clears all four Easy
  charts, with attempts recorded. This is a *human* claim and cannot be machine-substituted. If no
  tester is available, the record says so and the claim is written as **"not tested by a first-time
  tester — cleared on the first attempt by the implementer, machine evidence in the report"**: a stated
  limitation, not a pass dressed up.
- **Expert demanding.** Per song, the Expert row shows *more* attempts, *less* health left, or a
  *worse* worst-tier than the Hard row — and the record asserts the four-tier ladder orders itself on
  **every** song, which is the play-side counterpart of the machine monotonicity check.

The row mechanic gets its own row in the sheet, because it is the newest thing on the playfield: for
every chart with a moving timeline, whether the swipes read as anticipated rather than reacted, and what
the chart felt like after a deliberately missed change. That is the only place the fold is judged by a
player rather than measured.

**If a chart fails its tier's expectation, the fix is that chart.** Re-author the schedule, re-expand,
re-run the gate — not a `tuning.ts` edit. The one exception worth naming in advance: if Easy proves
unclearable because thirteen misses kill before the player finds their feet, that is `HEALTH_DELTA` and
therefore phase 9's, and the record should say so explicitly rather than moving the number quietly.

## Verification

**This project declares no check tiers.** There is no `.agent/checks.json`, so `run_checks` refuses
every call and every milestone above is `**Tier:** none`. That means each milestone's gate is a terminal
command the build turn must choose to run — weaker than a harness gate, and the honest statement of
this plan's shape. **If this phase's work should be harness-gated — and it is the phase where that pays
most, because sixteen chart files are only trustworthy if a machine reads them — create
`.agent/checks.json` with tiers for `typecheck`, `test`, `charts:check` and `charts:expand:check` before
the build turn starts, then re-issue this plan with real tiers.** `project-description.md` §7 says the
same thing.

**The headless gate, run at the end of every milestone** (a milestone does not carry a red tree
forward):

```bash
cd lyra && npm install                          # once, milestone 1; ~535 packages
cd lyra && npm run typecheck                    # tsc --noEmit, strict
cd lyra && npm test                             # tsx --test "src/**/*.test.ts"
cd lyra && npm run charts:expand:check          # from milestone 3: JSON == expansion of schedule
cd lyra && npm run charts:check -- --partial    # milestones 2–7
cd lyra && npm run charts:check                 # milestone 8 onward — the phase's own gate
cd lyra && npm run charts:check -- --audio      # milestone 9 only
cd lyra && node ../tools/validate-charts/supply.mjs   # milestone 1 onward: the budgets are reachable
cd lyra && npm run palette:check                # exits 0 today
cd lyra && npm run bundle:check                 # every registry asset still resolves
cd lyra && npx expo export --platform ios --output-dir dist
```

`npm install` is a real prerequisite and not a formality: with `lyra/node_modules/` absent, `npm test`
fails with `Cannot find module '@/assets/types'` and nothing typechecks, because `expo/tsconfig.base`
supplies the `baseUrl` the `@/*` alias resolves against. It also supplies `tsx`, which
`npm run charts:check` needs.

**`npm run doc:check` is red at the start of this phase and stays red.** It exits 1 on phase 4's owed
fallback rung in `docs/gameplay-tuning.md` §9 — a decision that needs a device session, not a chart. It
is listed here so the build turn does not read it as this phase's failure and does not "fix" it by
editing a tuning document.

**Milestone-specific checks, as facts rather than prose:**

| Milestone | What the gate proves |
|---|---|
| 1 | `supply.mjs` exits 0: every song's BREAK section supplies its tier's maximum break count, every song's attack supply clears each tier's notes/s floor, Bloom Theory clears the Expert floor, and the Overclock alias count is printed |
| 2 | `--self-test` refuses a chart for each rule with the expected message (the ten cases listed); a same-lane pair 1 ms inside the tier gap is refused; a note 1 ms off an event time is refused; a 17th chart file is refused as unexpected; `parseChart`'s four rules are proven to be reached, not bypassed |
| 3 | `charts:expand:check` is byte-identical; the expander throws on a position with no event, on an Overclock `(0, 4)` alias, on two entries at one instant, and on a hold whose end precedes its start; Neon Skyline Easy is inside the Easy band on every budget row |
| 4 | Four Easy charts present, all inside the Easy band, density and gap both printed; Pixel Heart's break count is inside its section's 11-instant supply |
| 5 | Eight charts; the Easy→Normal step is strictly increasing in notes/s and strictly decreasing in min gap **on all four songs**; every Normal chart has ≥1 flick and ≥1 slide |
| 6 | Twelve charts; the three-step ladder holds on all four songs; each song's Hard chart differs from its Normal in density or gap; fold cost printed for every moving timeline |
| 7 | Sixteen charts on disk with `--partial` green; Bloom Theory Expert's `levelSuffix` is `+` with `level` 13; Pixel Heart Expert's is `+` with `level` 12 |
| 8 | `charts:check` with no flag exits 0; `npm test` green with the placeholder deleted and both file-reading tests repointed; `grep -rn 'placeholder chart' lyra/` returns nothing; `select.tsx` and `pause.tsx` render `13+` from the chart header, not from `levelFor` |
| 9 | `charts:check -- --audio` reports the median nearest-onset distance ≤ 10 ms and ≥ 80 % within ±10 ms on every chart, with the per-chart rate in the record; every chart's play-session row is filled; the four-tier ladder orders itself on all four songs |

**On-device pass conditions, recorded in milestone 9:**

| Check | Pass condition, observed on the phone |
|---|---|
| Every pair reachable | All sixteen song × difficulty pairs begin a run — no "chart not in this phase" card anywhere |
| Countdown | Every chart shows its four-step countdown before the first note; none starts mid-count |
| Easy | All four Easy charts clear; a first-time tester clears them, or the record says the tester was absent |
| Ladder | On every song, Expert demands more than Hard, which demands more than Normal, which demands more than Easy |
| Breaks | Each chart's break notes trigger the BREAK animation, and every chart has at least one |
| Lanes | An Easy chart's target set is the count its header declares, and all six lanes appear across the sixteen charts |
| Rows | Every chart with a moving timeline lets its changes be claimed ahead of the beat; a deliberately missed change folds rather than failing the run |
| Flicks | Every flick is swept inward and lands; no chart's flick is rejected as "outward" |
| No dead air | No chart has a stretch longer than ~4 s with no note in its own play window |

## Risks and edge cases

1. **The chord ban caps Expert density per song, and Bloom Theory binds.** `parseChart` rejects two
   notes at one instant, so a chart cannot exceed its song's distinct attack instants: Bloom Theory
   tops out at 4.84 notes/s. The Expert band (4.2–5.0) accommodates that, and Bloom's Expert is level
   13+ precisely so it need not match Overclock's 16. **If the play session concludes Bloom Expert feels
   easier than its neighbours**, the options are: accept it (13+ is not 16), or re-open the chord
   decision — which means `judgement.ts` claiming two notes from one touch and `session.ts`'s counting
   invariant restated, i.e. a gameplay change outside this phase. Do not relax `parseChart` in this
   phase as a density fix.

2. **The expander is this phase's central risk of becoming the placeholder generator again.** If it
   grows any rule that drops, thins, picks or re-types notes, the sixteen charts stop being
   hand-authored and the phase's first sentence is false. Mitigations: the no-decisions contract is in
   the file's header and in `chart-format.md`; the expander is one ~150-line file a reviewer can read in
   a sitting; and `charts:expand:check` means the committed JSON cannot drift from the reviewed
   schedule. A reviewer's first question on milestones 3–7 should be "does the diff of the schedule read
   like a person's decisions?" — irregular lane patterns, deliberate holds on phrase ends, breaks on
   section boundaries.

3. **Overclock's event labels contain 20 aliases, and they are a trap for any `(bar, beat)` index.**
   Verified: `beatInBar` values of 4 and 6 exist in INTRO and BREAK, and each aliased sample also
   appears under a canonical label. So an index that accepts `beatInBar >= beatsPerBar` will resolve
   some positions twice and others to a label no author would write. Decision 1's exclusion rule is the
   mitigation, and milestone 2's self-test must include the `(0, 4)` case so the rule is proven rather
   than assumed. **The specific failure to watch for** is a schedule entry at `beat: 3.5` where the grid
   only has an event at `beat: 3.25` — the expander must refuse, not round.

4. **Row timelines make charts harder when missed, so an Easy chart must not have one.** The fold is
   the documented penalty, and the placeholder's own measurement shows how sharp it is: at two rows the
   worst same-lane gap is −1053 ms with 8 notes landing inside a ringing hold. Decision 6 keeps
   easy/normal constant and confines moving timelines to hard/expert, and milestone 6 requires the fold
   cost to be printed. **If a hard/expert chart's fold cost turns out to be playable only on the phone,
   the fix is fewer row changes in that chart**, not a change to `rows.ts`.

5. **Deleting the placeholder breaks three tests, and they must move in one commit.** `chart.test.ts`
   reads it at line 74 and asserts 116 notes; `session.test.ts` reads it twice and asserts
   `noteCount === 116` once; `countdown.test.ts` hard-codes its pre-roll in a fixture and names it in
   comments. Milestone 8 deletes and repoints together; splitting them leaves a red tree and an
   ambiguous failure. The flawless-run test additionally needs the authored Expert chart's row changes
   claimed, or it folds and fails on lanes the run never reached — see milestone 8, change 3.

6. **`--audio` measures the detector as much as the charts.** Overclock's transient recall is low by
   design (`MIN_TRANSIENT_RECALL = 0.75`), so a 100 % assertion would fail on audio that is provably
   aligned. The median-plus-80 % gate is the mitigation, the rate is reported per chart, and the failure
   message must name the resonance: "N notes had no detected onset within 10 ms — either the chart or
   the detector, and the detector's recall floor is in `asset-pipeline.md` §6.5". `--audio` stays opt-in
   so the default gate is exact and fast.

7. **Break counts are bounded by each song's own BREAK section, not by a flat number.** Bloom Theory
   supplies 20 attack instants over its 6-bar BREAK, Pixel Heart only **11** over 4 bars. The tier bands
   (2–3 easy through 3–6 expert) fit, but a chart that wants a break per bar will fail on Pixel Heart.
   `supply.mjs` asserts the bound in milestone 1 rather than letting milestone 4 discover it.

8. **Charts must not start before the countdown can be drawn.** `countdownWindow.endMs = max(0,
   firstNoteMs − 1500)` and the four steps occupy the window's last 1500 ms, so the first note must be
   ≥ 3000 ms in. Decision 7 makes it a hard rule. The related edge: a chart whose first note is far into
   the song (Neon Skyline's A section at 8571 ms) has a 7 s pre-roll of intro — correct musically, and
   worth checking on the phone that it does not read as dead air (the milestone 9 pass-condition row).

9. **Startup cost grows sixteenfold in `playable.ts`.** It parses every committed chart at module load,
   by documented design (a wrong chart should be a red box naming the note index, not a missing sprite).
   Sixteen charts of up to ~230 notes each is ~2,500 notes of validation — milliseconds — but it is now
   measurable, and the file's own comment offers the fix ("a lazy cache keyed on `(songId, difficulty)`").
   Milestone 8 should note the app-start time before and after rather than assume; if it is visible, the
   lazy cache is a change to that file alone.

10. **A failed play verdict must not leak into `tuning.ts`.** The temptation when Expert feels unfair is
    to widen the windows or raise the hit radius. That is phase 9's, from measured figures. The one
    legitimate tuning question this phase can surface is `HEALTH_DELTA` versus Easy's note count
    (thirteen misses kill from full), and it should be *recorded* as a question, not applied.

11. **The bundle grows by sixteen JSON modules but `bundle:check` should not change.** `playable.ts`
    imports the charts, so Metro inlines them into the JS bundle; `check-bundle-assets.mjs` asserts
    `.json` outputs are *absent* from the asset table by design, and chart JSON is not in the manifest at
    all. The check should stay green untouched — if it does not, something has changed about how a chart
    is imported and that is worth understanding before it is worked around.

## Open questions that need a decision

1. **Should `.agent/checks.json` exist before this phase builds?** Sixteen committed files whose only
   guarantee is a command a person remembers to run is exactly the case the harness is for. This plan
   assumes not (every milestone is `**Tier:** none`), which means each gate is a terminal command the
   build turn must choose to run. If the answer is yes, this plan should be re-issued with real tiers.

2. **Is the schedule-plus-expander design acceptable as "hand-authored", or should the sixteen JSON
   files be written directly?** The plan's position is that ~2,500 authored schedule lines with a
   decision-free formatter is the only form in which sixteen charts can be both authored and reviewed,
   and that the no-decisions contract is what keeps it honest. The alternative reads more literally as
   "hand-authored JSON" and costs ~16,000 unreviewable lines. The person should confirm which reading
   they want, because it changes milestones 3–7 substantially.

3. **Does the row-count policy in decision 6 match what the design wants now?** The plan pins easy and
   normal to a *constant* count (recommended 4 — the four corners) and allows hard and expert a moving
   timeline. That is a content decision, not arithmetic: it is what stops a first-time tester meeting
   the compression penalty, and it is also what means the signature up/down mechanic is absent from the
   two tiers most people will play. The alternative — a small number of row changes on Normal — is
   defensible and costs an authoring risk. Confirm, or specify a different split.

4. **Is a first-time tester available for milestone 9?** "Easy clearable by a first-time tester" is the
   phase's own wording and is a human claim. If the session will be run by the implementer alone, the
   plan records the limitation rather than the claim — but if a tester *is* available, the run sheet
   should be arranged around them (each Easy chart attempted once, first-attempt result recorded) and
   the person may want that scheduled as its own pass rather than folded into milestone 9.

5. **Bloom Theory's Expert sits at the bottom of the Expert band because the song supplies 4.84
   notes/s.** Accept it as level 13+'s honest density, or is a denser Bloom Theory Expert wanted enough
   to justify the chord change that would allow it? The plan assumes accept.

6. **The `charts:check` location.** The plan puts the CLI in `lyra/scripts/` under `tsx` so it can reuse
   `parseChart` and `chartTimingOf`, and keeps `tools/validate-charts/` for the budget, supply, fold and
   audio-free halves. The description names `tools/validate-charts/` as "the chart validator against
   generated audio", which a reader could take to mean the whole validator. Confirm the split, or
   overrule it and accept a second spelling of the format rules in dependency-free `.mjs`.
