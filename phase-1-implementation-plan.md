# Phase 1 — The live-lane model: implementation plan

## What this phase is

One new pure module, plus the rewiring that lets it replace `rows.ts` outright. The exit bar
(`project-description.md`, phases §1): `lanes.ts` pure and Node-loadable; new unit tests cover the fold
(both branches, idempotence, totality), the three states, the kind derivation, the refold on each miss
case, and the two-players-same-miss determinism claim; `typecheck` green.

Not in this phase: chart format (phase 2), judging or settling a lane change in the reducer (phase 3),
drawing (phase 4), chart files (phase 5), docs (phase 6).

## Repository state, verified at `38d82ec`

- **Replaced:** `lyra/src/game/rows.ts` (478 lines). Exports `ROW_COUNT_MIN/MAX/DEFAULT`, `ROW_COUNTS`,
  `RowChange`, `isRowCount`, `rowCountAt`, `activeLaneIndices`, `middleLaneOf`, `compressLane`,
  `effectiveLane`, `RelaneableNote`, `notesForRowHistory`, `PendingRowChange`, `directionOfChange`,
  `pendingRowChange`, `ROW_SWIPE_WINDOW_MS`, `ROW_SWIPE_MIN_SPEED_PX_PER_S`, `ROW_SWIPE_MIN_DISTANCE_PX`,
  `ROW_SWIPE_AXIS_RATIO`, `RowSwipeDirection`, `directionFor`, `classifyRowSwipe`. It ends (line 465) with a
  load-time assertion that `ROW_COUNT_MAX === LANE_ORDER.length` — the idiom worth keeping.
  Its test `lyra/src/game/rows.test.ts` (432 lines, 34 tests) goes with it.
- **Every importer** (six files): `chart.ts:97` (`ROW_COUNT_MAX/MIN`, `isRowCount`, `rowCountAt`);
  `song.ts:75` (`notesForRowHistory`, `RelaneableNote`, `RowChange`); `session.ts:103–112`
  (`ROW_COUNT_DEFAULT`, `activeLaneIndices`, `classifyRowSwipe`, `notesForRowHistory`, `pendingRowChange`,
  `rowCountAt`, `RelaneableNote`, `RowChange`); `types.ts:42` + `:91` (`RowChange`, type-only import and
  re-export); `rows.test.ts:42`; `scripts/validate-charts.ts:85` (`ROW_SWIPE_WINDOW_MS`).
  `lyra/app/game.tsx` and `lyra/src/render/**` do **not** import it — they reach it through
  `rowCount(state)` (`game.tsx:2032`) and `SessionConfig.rowTimeline`. That is why this phase can leave the
  app route and the renderer untouched.
- **Geometry it measures against,** already in `geometry.ts`: `LaneId` (:322), `LaneIndex` (:361),
  `LANE_ORDER = ['upperLeft','upperRight','lowerLeft','lowerRight','left','right']` (:380), `Lane` (:354),
  `hitTargetCentre` (:864), `gameplayLayout` (:545), `REFERENCE_LAYOUT` (:708), `layout.centre` (:420).
  There is **no** side field or side table anywhere in the repo; the new module owns the split.
- **Format stays v2:** `CHART_SCHEMA_VERSION = 2` (`chart.ts:111`), `ChartHeader.rows: RowChange[]` (`types.ts:120`),
  `ChartNote.lane: LaneIndex` (`types.ts:141`). Phase 1 deletes the module *named* after that field while
  keeping the field readable.
- **Charts:** all 16 carry a `rows` timeline. Twelve are a single constant entry (easy/normal `count: 4`,
  expert `count: 6`); the four `hard` charts are `0→4` then two more steps (bloom-theory 12800/19200,
  neon-skyline 14286/22857, overclock 12414/19310, pixel-heart 13714/20571). So `charts:check` is a cheap,
  strong proof that the new fold reproduces v2 semantics on every shipped chart.
- **Mirrors stay untouched:** `tools/validate-charts/fold.mjs`, `budget.mjs:140`
  (`ROW_CHANGE_MIN_SPACING_MS = 700`, cross-checked against `ROW_SWIPE_WINDOW_MS` at
  `validate-charts.ts:1093`), `tools/charts/authoring.mjs:109`. Phases 5 and 6 own them; `charts:check`
  passes without them knowing `rows.ts` is gone.
- **Gates:** `npm run typecheck` (`tsc --noEmit`), `npm test` (`tsx --test "src/**/*.test.ts"`),
  `npm run charts:check` (`tsx scripts/validate-charts.ts`), `npm run charts:expand:check`.
  `lyra/node_modules/` is **absent** — one `npm install` before anything runs; it is ignored, so a fresh
  worktree needs it again.
- **No check tiers are declared** (no `.agent/checks.json`), so every milestone is `**Tier:** none` and the
  commands in "Tests and verification" are the real gate.

## Decisions this plan takes

**D1 — the fold is measured on the layout.** `foldLane(authored, live, lanes)` compares `hitTargetCentre`
distances, because targets move with canvas width: identity if `authored ∈ live`; else nearest open lane on
the same side; else nearest open lane anywhere; else `LANE_ORDER[0]` when `live` is empty (the total-function
fallback, mirroring `compressLane`'s `rows.ts:195` defensive branch). The identity branch is what makes the
fold idempotent, so it is written first. **Ties are real**: folding `left` onto `{upperLeft, lowerLeft}` is an
exact tie at every width (the two corner targets mirror about `layout.centre.y`), so the tie-break is stated —
`LANE_ORDER` order wins — not discovered.

**D2 — sides are a table pinned by a load-time assertion.** `LANE_SIDES: Record<LaneId, 'left'|'right'>` is a
property of the id, not of geometry; at module load the file asserts, per lane, that
`laneById(id).anchor.x < REFERENCE_LAYOUT.centre.x` iff the table says `left`. A seventh lane or an asymmetric
playfield fails at import with a name, not as a silently wrong fold.

**D3 — exactly one lane per arc is in flux, and the flip keeps the endpoint that fits.** In-flux = the lane the
arc changes: an **opening** arc puts `toLane` in flux (drawn as §6's ghost, not routable); a **closing** arc puts
`lane` in flux (still drawn and hittable, not routable). The window is `[spec.timeMs − travelMs, settled)` where
`settled = spec.timeMs + durationMs`; the lane settles at the **authored** end, never at the release. §4.6's flip
rule: keep the endpoint already in the state the new kind needs, re-pick the other from the required set by the
same nearest-distance rule, maintaining `lane !== toLane` and one side. *Flagged as open question 1.*

**D4 — the v2 bridge is one shape conversion, named for the phase that deletes it.** `laneSetForCount(n) =
LANE_ORDER.slice(0, n)` is faithful by construction (`rows.ts`'s live set *is* a prefix), which makes v2's
"lane index < count" rule exactly the new "the note's lane is open". `LaneCountChange` is a structural
`{ timeMs, count }` — deliberately **not** an import of `RowChange`, so `lanes.ts` never imports `rows.ts` and
milestone 3's deletion is a file deletion. `lanesAt` takes the last entry at or before the instant (as
`rowCountAt` does) and treats an empty history as every lane (v2-only).

**D5 — the interim row swipe moves into `lanes.ts`, fenced.** `classifyRowSwipe`, `pendingRowChange`,
`directionOfChange`, `directionFor`, `RowSwipeDirection` and the four `ROW_SWIPE_*` constants move verbatim,
comments included, under a heading saying phase 3 deletes them. Not into `session.ts`: `validate-charts.ts:85`
imports `ROW_SWIPE_WINDOW_MS`, and taking it from the reducer would drag `tuning.ts` and the session graph into
the validator. Purity holds — the section's only import is `measureMotion`/`PointerTrail` from `./judgement`,
which `rows.ts` already imports and which `tsx` loads today.

**D6 — two resolution functions, one wired.** `notesForLaneHistory(notes, history, lanes, centre)` replaces
`notesForRowHistory` now (fold key = the note's own instant, as v2 has no arcs). `resolveSpawnLanes(model, notes,
travelMs, lanes)` implements §4.4's spawn-time rule, is **pure and tested but unwired** — `session.ts` does not
know `travelMs` today (`app/game.tsx` computes it) and wiring it is phase 3's. `travelMs` is always an argument,
never an import of `tuning.ts`, which is what keeps the module Node-loadable.

**D7 — the break-note wart is preserved.** `rows.ts:286` aims every `break` at `centre` and never folds it;
`notesForLaneHistory` keeps that branch verbatim. Fixing it would move every break star off the rim
(`breakStar.ts:242` reads the note's `target` because of this) — an art change, and phase 1 ships none.

## The module's surface

Named so the build turn and reviewers agree on one spelling. The last two groups are temporary.

```
type LaneSide = 'left'|'right';  const LANE_SIDES: Record<LaneId, LaneSide>        (+ D2 assertion)
const LANES_PER_SIDE_MIN = 1; const LANES_PER_SIDE_MAX = 3; const LANE_SET_SIZES = [2,3,4,5,6]
function isLaneCount(n: unknown): n is number;  type LaneSet = readonly LaneId[];  function laneSetOf(ids)

type LaneState = 'open'|'closed'|'inFlux';  type LaneStates = Record<LaneId, LaneState>
function laneStatesAt(model, timeMs, travelMs): LaneStates
function laneStateAt(model, lane, timeMs, travelMs): LaneState
function routableLanesAt(model, timeMs, travelMs): LaneSet        (open only — in flux is not routable)

function foldLane(authored: LaneId, live: LaneSet, lanes: readonly Lane[]): LaneId
function foldLaneIndex(authored: LaneIndex, live: LaneSet, lanes: readonly Lane[]): LaneId   (v2)
function nearestOn(lane, candidates, lanes): LaneId | null

type LaneChangeSpec = { lane: LaneId; toLane: LaneId; timeMs: number; durationMs: number }
type LaneChangeKind = 'opening'|'closing'
function laneChangeKind(spec, openAtHead: LaneSet): LaneChangeKind | null
type PlannedLaneChange = { spec: LaneChangeSpec; performed: boolean }
type LaneModel = { opening: LaneSet; changes: readonly PlannedLaneChange[] }
function refoldChange(spec, model, lanes): { spec: LaneChangeSpec; kind: LaneChangeKind }

function laneInvariantFindings(model, lanes): string[];  function assertLaneInvariants(model, lanes): void

// v2 bridge — phase 2 deletes
type LaneCountChange = { readonly timeMs: number; readonly count: number }
type LaneSetChange = { readonly timeMs: number; readonly lanes: LaneSet }
function laneSetForCount(count): LaneSet;  function laneSetHistoryOf(changes): LaneSetChange[]
function lanesAt(history, timeMs): LaneSet
type RelaneableNote = { index, timeMs, endTimeMs?, lane: LaneIndex, type, slideDir? }   (as today)
function notesForLaneHistory(notes, history, lanes, centre): NoteInstance[]
function resolveSpawnLanes(model, notes, travelMs, lanes): NoteInstance[]              (D6, unwired)

// interim v2 row swipe — phase 3 deletes
ROW_SWIPE_WINDOW_MS, ROW_SWIPE_MIN_SPEED_PX_PER_S, ROW_SWIPE_MIN_DISTANCE_PX, ROW_SWIPE_AXIS_RATIO,
RowSwipeDirection, directionFor, directionOfChange, pendingRowChange, classifyRowSwipe
```

State arithmetic: `inFlux(t) = { opening ? toLane : lane | timeMs − travelMs ≤ t < settled }`, and
`routable(t) = opening ∪ {toLane : performed ∧ settled ≤ t} ∖ {lane : performed ∧ settled ≤ t} ∖ inFlux(t)`.
The grade never enters: §4.5 says a performed arc moves the lane even when graded Bad, so `performed` is a
boolean the session derives and the model stays pure.

Import budget, stated in the module header: values from `./geometry` only, types from `./types`, and
`measureMotion`/`PointerTrail` from `./judgement` for the fenced D5 section. Nothing reaches React, RN, the
asset registry or `tuning.ts`.

## What does not change in this phase

- No chart file, no schedule, no `tools/` edit (`lyra/charts/**`, `tools/charts/**`, `tools/validate-charts/**`,
  `lyra/assets/**`).
- No renderer or `app/game.tsx` edit. `Playfield`'s `rowCount?: number` prop keeps working because phase 1's
  sets are all prefixes (D4); phase 4 replaces it.
- No judgement or tuning edit; no `CHART_SCHEMA_VERSION` bump; `ChartHeader.rows` and `ChartNote.lane` stay.
- No `lyra/docs/*.md` edit. Code comments in touched files that name a deleted symbol are updated in place.

## Milestones

### 1. `lanes.ts` in full, with its tests

Write the whole module and its test file — lane set, sides, three states, geometric fold, kind derivation,
the in-flux window with spawn-time resolution, the refold and flip, the §4.3 invariant findings, the resolver,
the v2 bridge and the fenced interim swipe — with no importer yet, so `rows.ts` still serves every caller and
every gate stays green.

**Files:** lyra/src/game/lanes.ts, lyra/src/game/lanes.test.ts
**Tier:** none

Build it in this order, so each block has its tests before the next depends on it: set and sides (D2) → fold
(D1) → states, kind and flux window (D3) → refold (§4.6) → invariants + determinism → `notesForLaneHistory`
and the bridge (D4/D6) → the fenced swipe (D5). If a build turn finds this too large to review in one pass, the
honest split is after the fold; the plan does not pre-split it because the fold's tests are what give the rest
their vocabulary.

### 2. Every importer moves onto `lanes.ts`

Rewire the five source importers and the three test files that pin them, so the app runs entirely on the new
module while `rows.ts` still exists with no source consumer — the milestone that proves §1's "anything that
imported them moves to the new module".

**Files:** lyra/src/game/chart.ts, lyra/src/game/types.ts, lyra/src/game/song.ts, lyra/src/game/session.ts, lyra/scripts/validate-charts.ts, lyra/src/game/chart.test.ts, lyra/src/game/song.test.ts, lyra/src/game/session.test.ts
**Tier:** none
**Depends-on:** 1

Specifics the build turn should not have to guess:
- `chart.ts`: `isRowCount` → `isLaneCount`, `rowCountAt` → the new open-set query, `WIDEST_LANE_RANGE` (:117)
  from `LANES_PER_SIDE_MAX`; `parseRows` (:268) keeps every rule (non-empty, first at `0`, integer in range,
  no no-op) because the *file format* is phase 2's; `parseNote`'s range rule becomes "the note's lane is open
  at the note's time" (D4's equivalence). `chart.test.ts` fixtures are valid v2 charts and should need no
  change — a build turn rewriting fixtures has misread the phase.
- `types.ts`: `ChartHeader.rows` and the `RowChange` re-export stay until milestone 3; only the comments at
  :86–91 and :128 that explain the prefix model via `rowCountAt`/`compressLane` change.
- `song.ts`: the count timeline is already shifted at :293–299; map it through `laneSetHistoryOf` and call
  `notesForLaneHistory` at :301. `rowHistory?: readonly RowChange[]` (:168) keeps its type and meaning.
- `session.ts`: `foldNotes` (:381), `activeLaneIndicesFor` (:1200 → live-set membership), `rowCount` (:1188)
  **kept** as the live set's size with a comment naming phase 4; `rowSwipe` (:881), `claimedRowChanges` and
  `SessionConfig.rowTimeline` (:168) unchanged, so `app/game.tsx` compiles untouched.
- `validate-charts.ts`: `ROW_SWIPE_WINDOW_MS` from `@/game/lanes`; header lines :16 and :42
  (`rowCountAt` from `@/game/rows`) follow; the self-test fixtures and the :1093 cross-check are unchanged.
- `session.test.ts`: the `rows — …` block (:1640–1904) keeps each test's *claim*, and rewrites the ones that
  assert a count into assertions about the live set's size **and** membership. The two determinism tests
  (:1843 and :1850) survive in intent.
- `song.test.ts`: the fold proof (:193–246) keeps its structure — a uniform shift is invariant, a note-only
  shift is not — but its "middle of four lanes" arithmetic is replaced by a live set in which the note's
  authored lane is closed, so the note-only shift demonstrably folds elsewhere. The "teeth" assertion
  (:241–246) survives verbatim in intent.

### 3. `rows.ts` is deleted and the phase's exit bar is met

Delete the replaced module and its test, give `RowChange` a home in `types.ts`, and prove the retired names
are gone — including a green `charts:check`, which is the evidence that the bridge reproduces v2 on all 16
charts.

**Files:** lyra/src/game/rows.ts, lyra/src/game/rows.test.ts, lyra/src/game/types.ts
**Tier:** none
**Depends-on:** 2

- Delete `rows.ts` and `rows.test.ts`. Anything still importing either is a rewiring missed by milestone 2, and
  `typecheck` names it.
- Declare `RowChange` in `types.ts` beside `ChartHeader`, drop the type-only import at :42 and the re-export at
  :91 **in the same edit** (leaving either is a duplicate declaration and an edge to a deleted file), and
  document it as a v2 chart-file shape that phase 2 removes — not a lane-model type.
- Record by search that `ROW_COUNT_MIN/MAX/DEFAULT`, `ROW_COUNTS`, `isRowCount`, `middleLaneOf`,
  `compressLane`, `activeLaneIndices`, `notesForRowHistory` and `effectiveLane` appear nowhere.
  `ROW_SWIPE_*` remains in `lanes.ts`, `session.ts` and `validate-charts.ts` (phase 3's); `rowCount` remains in
  `session.ts` and `game.tsx` (phase 4's).

## Tests and verification

Per milestone, in this order:

```
cd lyra
npm install                             # once, before milestone 1; node_modules is absent
npm run typecheck
npx tsx --test "src/game/lanes.test.ts" # milestone 1 only: the new module in isolation
npm test
```

Milestone 2 adds `npm run charts:check` (16/16 — the real proof of D4). Milestone 3 runs all four gates plus
`npm run charts:expand:check` (byte-identical, and running it is how a build turn proves no chart moved).

What the new tests must be able to fail on — one row per exit-bar item, all in `lanes.test.ts`:

| Exit-bar item | The test that has teeth |
|---|---|
| fold, same-side branch | distances computed in the test from `hitTargetCentre`, not copied from the implementation; a live set where the nearest open same-side lane is not the lowest-indexed one, so a "first open on the side" shortcut fails |
| fold, cross-side branch | a hand-built set with an empty side folds to the nearest open lane on the other side |
| totality | every lane × every valid set × the empty set returns a lane; never `undefined` |
| idempotence | exhaustive `fold(fold(l,L),L) === fold(l,L)` over 6 lanes × all valid sets (the assertion `rows.test.ts` makes for `compressLane`) |
| the three states | in-flux is distinguishable from open and closed in one instant; both window boundaries asserted (`timeMs − travelMs − 1` prior, `timeMs − travelMs` in flux, `settled − 1` in flux, `settled` moved for a performed arc) |
| kind derivation | both kinds plus all four `null` rejections (`lane === toLane`, closed start, closed `toLane` on a closing arc, opposite sides) |
| refold on each miss case | one test per case of §4.6, plus the exhaustion "for every valid open set and every authored same-side pair, the refolded kind holds" — the property §4.6 asserts in prose |
| two-players-same-miss determinism | two independently built histories and note arrays resolve to byte-identical `JSON.stringify` output, **and** a different miss set produces a different array (the structure `song.test.ts:241–246` already uses for teeth) |
| width stability (D1's risk) | every (lane, live set) folds to the same lane at `gameplayLayout(1600)`, `(2027)`, `(2600)` — the widths `geometry.test.ts:64–66` pins |

Also: a break in a closed lane still resolves to `target === centre` (D7); `notesForLaneHistory` is idempotent
when fed its own output; `lanesAt`'s last-entry-wins on the four hard charts' three-entry shapes.

Not verifiable here: there is no device, so nothing about the arc's readability or the ghost endpoint is
confirmed — that is phase 4's drawing and phase 7's checklist, and those items will be recorded NOT-RUN.

## Risks and edge cases

1. **The bridge can ossify.** `laneSetForCount`, `laneSetHistoryOf`, `LaneCountChange`, `lanesAt` and the fenced
   swipe exist only until phases 2 and 3 delete them; each is marked with its deleter in the module, and D4/D5
   name the deletion sites so a later plan has a task rather than a discovery.
2. **The fold's determinism may be per-layout.** Because §3.3 measures between targets, a sufficiently different
   canvas width could in principle fold differently. The width-stability test decides whether that is
   theoretical; if it bites, compare distances with a tolerance and break ties by `LANE_ORDER`, making stability
   a property rather than luck.
3. **`Playfield`'s `rowCount` prop assumes a prefix** (`Playfield.tsx:227` slices `layout.lanes`). Phase 1's sets
   are all prefixes, so nothing breaks — but any test that builds a non-prefix set must not route through
   `Playfield`, and `rowCount(state)` must carry a comment saying it is only sound while sets are prefixes.
4. **Milestone 2 is where coverage can quietly evaporate.** Rewriting `session.test.ts`'s 264-line rows block and
   `song.test.ts`'s fold proof against a new API is the moment a claim becomes a rename. The two tests named
   above (session :1843/:1850, song :193–246) must keep their claims, not just their names.
5. **`RowChange`'s rehoming collides with its own re-export** (`types.ts:42` and `:91`) — declaration, import
   removal and comment rewrite are one edit, proven by `tsc --noEmit`.
6. **`charts:check` runs under `tsx` and imports a game module.** A non-pure import added to `lanes.ts` breaks
   the validator rather than the app, which is the less obvious failure. D8's import budget plus milestone 2's
   immediate `charts:check` is the guard.
7. **`Tier: none` does not mean "no verification"** — it means the harness cannot gate and the commands above
   are the gate. A milestone treated as done at `tsc` alone is exactly what this phase's bar is not.

## Open questions for you

1. **The flip's endpoint choice (§4.6).** D3 keeps the endpoint already in the state the new kind requires
   (closing→opening keeps the open `toLane` as the new start; opening→closing keeps `lane`), re-picks the other
   by nearest distance, and maintains `lane !== toLane` on one side. The alternative is to fold both endpoints
   by the ordinary rule and accept whatever kind falls out. Confirm D3, or say which endpoint wins.
2. **What an opening arc's `toLane` reports while on screen.** D3 reports `inFlux`, because §4.4 treats it as
   closed for routing while §3.1 says an in-flux lane is still drawn and §6 draws its ghost. If you would rather
   a not-yet-existing lane report `closed`, that is one branch and two tests.
3. **The tie-break.** `LANE_ORDER` order, since folding `left` onto `{upperLeft, lowerLeft}` is an exact
   geometric tie. Confirm, or name another rule (by anchor `y`, by index distance) — either is fine as a
   decision, neither is fine as a fallthrough.
4. **Whether to declare check tiers.** There is no `.agent/checks.json`, so nothing wires `typecheck`, `test` or
   `charts:check` into the harness. Create one before the build if you want the run to gate on them; leave it
   absent if the terminal commands in the build turn's record are enough. The plan works either way.
