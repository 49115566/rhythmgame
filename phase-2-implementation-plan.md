# Phase 2 — Format v3: implementation plan

## What this phase is

The approved description (`project-description.md`, phases §2) gives this phase one job: make the
**chart file** speak the lane model that phase 1 built.

> `src/assets/types.ts` and `src/game/types.ts`: `NOTE_TYPES` becomes tap, flick, laneChange, hold,
> break; `SlideDir` goes; `ChartHeader.rows` becomes `ChartHeader.lanes`; `ChartNote` gains `toLane`
> and loses `slideDir`. `chart.ts#parseChart` becomes the schema-v3 reader — lane ids, `toLane` and
> `durationMs` present only on `laneChange`, `lanes` 2–6 with at least one per side, no duplicate
> ids. `tools/charts/authoring.mjs` serialises v3 so the byte-compare against schedules keeps
> working.
>
> *Exit bar:* `chart.test.ts` rewritten against v3 fixtures including every rejection case; the
> expander round-trips one chart; `typecheck` green.

Not in this phase: judging or settling a lane change in the reducer (phase 3), the hold fill and the
arc (phase 4), the sixteen **re-authored** charts and `LANE_POLICY` (phase 5), the vocabulary sweep
through docs and the remaining prose (phase 6).

The phase is bigger than its paragraph, and the reason is structural: **`chart.ts` is the hub.**
`ChartHeader.rows` is read by `song.ts`, `app/game.tsx` and `scripts/validate-charts.ts`;
`ChartNote.lane` is a `LaneIndex` and `NoteInstance.lane` copies it; `SlideDir` is re-exported
through `NoteInstance` into `judgement.ts`, `render/layout.ts`, `render/NoteSprite.tsx` and
`render/effects/bursts.ts`; and `src/assets/atlas.ts` walks `NOTE_TYPES` **at module load** and
throws on a frame map that disagrees. So a type change in this phase cannot be a one-file change and
still leave `typecheck` green — the phase's own exit bar.

This draft is the **collapsed** shape of the plan: six milestones became four, by merging the three
pairs that were one review unit each.

- old 1 (types) + old 3 (the reader) → **milestone 1**. A type change that nothing can read is not a
  reviewable state; the vocabulary and the reader that enforces it are one commit-sized change.
- old 4 (`chart.test.ts`) + old 6 (every hand-built note/chart fixture) → **milestone 3**. Both are
  "the test suite tells the truth again", and splitting them produced two consecutive milestones
  that each left `npm test` red for the same reason.
- old 2 and old 5 stay separate: they land in different languages (TypeScript consumers vs. a `.mjs`
  authoring tool) and each ends at its own gate.

## Repository state, verified at `4cf5ac4`

Read in this worktree before planning. Line numbers are as they stand today.

- **Phase 1 landed.** `lyra/src/game/rows.ts` and `rows.test.ts` are gone (commit `4cf5ac4`).
  `lyra/src/game/lanes.ts` is the live-lane model: `LANE_SIDES` (`:95`), `LANES_PER_SIDE_MIN/MAX`
  (`:105`/`:113`), `LANE_SET_SIZES` (`:122`), `isLaneCount` (`:128`), `LaneSet`/`laneSetOf`
  (`:146`/`:154`), `foldLane` (`:248`), `foldLaneIndex` (`:277`), `laneChangeKind`,
  `LaneModel`/`LaneChangeSpec`/`PlannedLaneChange`, `laneStatesAt`, `routableLanesAt`,
  `refoldChange`, `laneInvariantFindings`, `assertLaneInvariants` (`:834`).
- **The v2 bridge survives in `lanes.ts`, fenced** (`:840`–end, headed "the v2 bridge — phase 2
  deletes this section"): `LaneCountChange` (`:860`), `LaneSetChange` (`:868`), `laneSetForCount`
  (`:891`), `laneSetHistoryOf` (`:896`), `lanesAt` (`:908`), `RelaneableNote` (`:926`),
  `notesForLaneHistory` (`:953`), `resolveSpawnLanes` (`:1010`). It stays, with one deletion — see D2.
- **The types to change.** `lyra/src/assets/types.ts:93` —
  `NOTE_TYPES = ['tap','flick','slide','hold','break']`. `lyra/src/game/types.ts`: `SlideDir` (`:70`);
  `RowChange` (`:87`); `ChartHeader` (`:110`–`:122`, `rows: RowChange[]` at `:121`); `ChartNote`
  (`:142`–`:151`, `lane: LaneIndex` at `:145`, `durationMs?` `:147`, `slideDir?` `:150`);
  `NoteInstance` (`:171`–`:185`, `lane: LaneIndex` at `:178`, `slideDir?` at `:180`).
  `LaneIndex` and `LaneId` both live in `lyra/src/game/geometry.ts` (`:361`, `:322`);
  `LANE_ORDER` is `geometry.ts:380`.
- **The reader.** `lyra/src/game/chart.ts`: `CHART_SCHEMA_VERSION = 2` (`:118`), `SLIDE_DIRS`
  (`:121`), `WIDEST_LANE_RANGE` (`:130`), `HEADER_KEYS` (`:133`, includes `rows`), `NOTE_KEYS`
  (`:146`, includes `slideDir`), `ROW_CHANGE_KEYS` (`:149`), `parseRows` (`:281`), `parseHeader`
  (`:338`), `parseNote` (`:396`, the per-note lane-range rule at `:424`–`:441`, `durationMs` pairing
  at `:448`, `slideDir` pairing at `:456`), `parseNotes` (`:484`, the hold end check at `:500`),
  `parseChart` (`:536`, which calls `laneSetHistoryOf(header.rows)` at `:545`),
  `breakNotesOutsideSection` (`:559`).
- **The expander.** `tools/charts/authoring.mjs`: `SCHEMA_VERSION = 2` (`:89`), `ROW_COUNT_MIN/MAX`
  (`:109`), `rowCountAt` (`:193`), `expandSchedule` (`:224`; the rows block at `:229`–`:260`, the
  lane-count assertion at `:348`–`:356`, the `slideDir` pairing at `:300`–`:309`), `serialiseChart`
  (`:396`; `slideDir` line at `:404`, `rows` block at `:421`), `report` (`:440`, `rowsText` at
  `:450`), `selfTest` (`:528`), and the
  `import.meta.url === pathToFileURL(process.argv[1]).href` guard at the foot — which is what lets a
  test import `expandSchedule`/`serialiseChart` without running the CLI.
- **The atlas is an import-time dependency of `NOTE_TYPES`.** `lyra/src/assets/atlas.ts` walks
  `SKIN_IDS × NOTE_TYPES` (`:227`), rejects frame keys it does not know (`:238`), and requires
  `columns === NOTE_TYPES.length` (`:281`). `lyra/assets/img/atlas/note-skins.json` has
  `columns: 5`, `cellSize: 256`, four skins, and each skin's `frames` keyed
  `break, flick, hold, slide, tap`. Renaming `NOTE_TYPES` without renaming that key makes the module
  **throw at import**, which is a red `npm test` for every suite that imports `@/assets/atlas` —
  which is `render/noteSkin.test.ts`, `render/playfield.test.ts`, and, indirectly,
  `src/game/chart.ts` and `src/game/playable.ts`, both of which import `@/assets/atlas`. See D4.
- **The generator mirror.** `tools/artgen/palettes.mjs:199` — `NOTE_TYPES`; the four skins' colour
  blocks keyed `slide` (`:105`, `:126`, `:163`, `:181`); and the validation loop at `:423` that
  reads `skin[noteType]` for every entry of `NOTE_TYPES`, so the two renames must land together or
  the generator throws. `tools/artgen/atlas.mjs` — the drawing table keyed `slide` (`:478`, `:485`,
  `:492`, `:499`), `ATLAS_WIDTH = CELL * NOTE_TYPES.length` (`:112`), and the frame map it writes
  (`:940`).
- **Every other `slide` site in `src/` (non-test).** `game/judgement.ts:206` (`note.type === 'slide'
  && note.slideDir === 'inward'`), `:287` and `:362` (`'needs-sustained-slide'`),
  `render/layout.ts:263` (`spriteRotationOffsetDeg`), `:288`–`:297`
  (`spriteRotationDeg`/`Rad` take `slideDir`), `render/NoteSprite.tsx:164`,
  `render/effects/bursts.ts:180` (`{ tap:0, flick:0, slide:0, hold:0, break:0 }` typed
  `Record<NoteType, number>`), `feedback/cues.ts:111` (`HAPTIC_NOTE_TYPES`),
  `game/diagnostics.ts:138` (`GESTURE_KEYS = NOTE_TYPES`), `game/song.ts:282` (`slideDir` into
  `RelaneableNote`), `game/lanes.ts:933`, `:982`, `:1033`.
- **The `chart.rows` call sites (three, plus the reader).** `game/song.ts:295`
  (`rowHistory ?? chart.rows`), `app/game.tsx:725` (`song.chart.rows.map(…)` → `start`'s
  `rowTimeline`), `scripts/validate-charts.ts:447` (`rowFindings`) and `:561`–`:571`
  (`rowsLabel`, `foldLines`, printed at `:1144`).
- **`validate-charts.ts` has a second, sharper dependency on the format than its `chart.rows`
  reads.** `summarise()` (`:255`) groups notes into `new Map<number, ChartNote[]>()` (`:290`) and
  sorts keys numerically (`:299`); with `lane` a `LaneId` those two lines stop compiling.
  `fixtureChart()` (`:832`) builds a **v2** known-good value (`schemaVersion: 2`,
  `rows: [{ timeMs: 0, count: 4 }]` at `:864`–`:870`), and the `--self-test` cases at `:1013`
  ("a lane equal to the row count at its time"), `:1027` (rows push) and `:1035` (`durationMs` on a
  tap) all mutate that v2 value. So `charts:check --self-test` goes red at milestone 1 unless the
  fixture is lifted. `npm run charts:check` does **not** pass `--self-test` (`package.json:20`), so
  this is not on the default red/green line — but a self-test whose "known-good fixture fails every
  rule" case fails is worse than no self-test, so the fixture moves with the reader (milestone 2).
- **The committed charts and schedules are all v2.** Sixteen JSON files, every one
  `schemaVersion: 2`, `rows` either `[4]`, `[6]` or `[4,5,6]`; **46 `slide` notes** in total
  (bloom 9, neon 14, overclock 12, pixel 11), matching the description's count. Sixteen schedules
  under `tools/charts/schedules/`, each exporting `rows` and numeric `lane`s.
- **Gates.** `npm run typecheck` = `tsc --noEmit` over `**/*.ts` **and** `**/*.tsx` (so `.test.ts`
  files are typechecked); `npm test` = `tsx --test "src/**/*.test.ts"`; `npm run assets:check` =
  `node ../tools/build-assets.mjs --check`; `npm run charts:check` = `tsx scripts/validate-charts.ts`;
  `npm run charts:expand:check` = `node ../tools/charts/authoring.mjs --check`;
  `npm run palette:check` = `node scripts/check-palette-sync.mjs`.
- **Measured in this worktree:** `node v24.18.0`. `lyra/node_modules/` is **absent**, so one
  `npm install` in `lyra/` is needed before any gate runs (ignored by git, so it never lands).
  `node ../tools/build-assets.mjs --check` was run just now from the repo root and reports
  **49 step(s) checked, 0 mismatch(es)** — that is the baseline the atlas milestone must keep.
  `node ../tools/charts/authoring.mjs --self-test` passes today, and its last case is literally
  `ok   a lane the row timeline does not have is refused`. `node scripts/check-palette-sync.mjs`
  passes. `node scripts/check-tuning-doc.mjs` is **already red at HEAD** for an unrelated reason
  (its phase verdict cell refuses "rung: not chosen"), so `doc:check` is not a gate this phase can
  hold or break. `node scripts/check-deps.mjs` needs `node_modules`.
- **No check tiers are declared** (there is no `.agent/checks.json`), so every milestone below is
  `**Tier:** none` and the commands in "Tests and verification" are the real gate. If you want tiers
  wired, create `.agent/checks.json` with entries for `typecheck`, `test` and `assets:check` before
  the build starts.

## Decisions this plan takes

**D1 — `durationMs` means two different pairs, and the description's sentence is read as the narrow
one.** Phase 2's paragraph says "`toLane` and `durationMs` present only on `laneChange`". Read
literally that forbids `durationMs` on a hold, which would delete the hold from the format. Read
against §4.1 (a laneChange "carries … `durationMs`") the sentence is about the **pair**: `toLane` is
laneChange-only, and the `durationMs` it names is the laneChange's own. So v3's rule is
**`durationMs` on `hold` and on `laneChange`, on nothing else; `toLane` on `laneChange` only.** Each
of those two fields gets the existing two-sided check (present on its type, rejected on every other
type), which is what `parseNote` already does for `durationMs` at `:448`. *Flagged as open
question 1.*

**D2 — the v2 bridge in `lanes.ts` stays; this phase deletes exactly one function from it.**
`lanes.ts`'s fence (`:845`) guessed that phase 2 would delete `LaneCountChange`, `laneSetForCount`,
`laneSetHistoryOf` and `lanesAt` "when the chart file carries `lanes: LaneId[]` at 0 ms". That guess
is wrong in one direction and right in another, and the plan corrects it rather than following it:

- `laneSetForCount` and `laneSetHistoryOf` **stay**, because `song.ts` (`:295`–`:303`) and
  `session.ts` (`:399`, `:1211`) still take their lane history as counts. Retiring those is phase 3's
  rewiring of the session, not this phase's.
- `foldLaneIndex` (`:277`) **goes**, because v3 authors a lane id and there is no index left to
  bridge. `notesForLaneHistory` (`:960`) and `resolveSpawnLanes` (`:1019`) call `foldLane(note.lane,
  …)` directly, and `RelaneableNote.lane` becomes a `LaneId` (`:931`).
- `LaneCountChange`, `LaneSetChange` and `lanesAt` stay, and `LaneSetChange` becomes what `song.ts`
  seeds from `chart.lanes`.

**D3 — `RowChange` outlives `ChartHeader.rows`.** The description removes the header field, not the
record. `RowChange` is the **session's own** history shape (`types.ts:87` already says so: "it is not
a lane-model type"), and `session.ts` reads it in eight places (`:173`, `:282`, `:315`, `:350`,
`:372`, `:913`, `:1205`). Deleting it here would pull phase 3's session rewiring into phase 2 for no
gain. It stays, its doc comment is rewritten to say it is now only the session's record, and
phase 3 retires it with `rowCount`.

**D4 — the atlas's third column is renamed *in place* in this phase, and only renamed.** This work
is not in the phase's paragraph, and it is forced by it: `atlas.ts` validates `NOTE_TYPES` at import,
so a `note-skins.json` still keyed `slide` throws *before any test asserts anything*, and
`chart.ts`/`playable.ts` import `atlas.ts`. The minimum that keeps `npm test`, `assets:check` and
`atlas.ts` honest is a **key rename with the drawing unchanged**: `tools/artgen/palettes.mjs`'s
`NOTE_TYPES` plus its four `slide:` colour blocks (the `:423` validation loop forces both),
`tools/artgen/atlas.mjs`'s four table keys, and a regenerated `note-skins.json`. Because the
description's §6 gives the column "replaced in place … so no atlas geometry moves", the PNG stays
byte-identical and `assets:check` stays at 49/0. **Phase 4 replaces the drawing**; this phase only
stops the name from lying. The drawing functions keep their names (`defaultSlide` and friends) or
are renamed freely — either way no pixel changes, so rename them only if it costs nothing.
*Flagged as open question 2 — it is the one milestone item that is not literally in the phase's
text.*

**D5 — `parseChart` enforces the format; `lanes.ts` enforces §4.3.** Phase 2's list is a *format*
list (ids, pairing, `lanes` 2–6 with one per side, no duplicates). The authoring constraints of §4.3
— no arc across the centre, a closing arc's start is not the side's last open lane, a closing arc
never ends closed — are already implemented once, as `laneInvariantFindings`, and a second spelling
in `parseChart` is exactly the duplication this repository keeps deleting. So `parseChart` checks
that `lane` and `toLane` are ids `LANE_ORDER` knows and that they differ; it does **not** reject a
laneChange on a closed lane (the fold handles that, §3.3), it does **not** check sides, and it does
**not** check the 4-bar spacing (that is `LANE_POLICY`, phase 5).

**D6 — the per-note lane-range rule disappears from the format, and that is a behaviour change worth
a test.** `chart.ts:424`–`:441` currently refuses a note whose lane is not live at its own instant,
because v2's live set is a prefix and a lane index meant "the *n*th live lane". In v3 a lane is a
name, and a note on a closed lane is **folded, not refused** (§3.3). So v3 deletes that rule and
`WIDEST_LANE_RANGE` with it. The replacement rule is weaker and must be stated in the test as an
*acceptance*, not a rejection: a note naming a lane the header's `lanes` does not list is a legal
chart. The one lane-shaped rejection left is "an id the layout does not draw".

**D7 — `lanes` order is not constrained; the serialiser normalises to `LANE_ORDER`.** `parseChart`
accepts any order with no duplicates, and normalises through `laneSetOf` so every reader sees one
canonical order — the same normalisation the determinism claim already depends on.
`serialiseChart` writes `laneSetOf(header.lanes)`, so a schedule listing its opening set in a
different order expands to the same bytes and the byte-compare stays meaningful.

**D8 — `toLane` is resolved onto `NoteInstance` in this phase, as `LaneId`, and nothing else about the
arc is.** Phase 3 needs both endpoints on the resolved note to judge a release, and phase 4 needs both
to draw the curve; leaving `toLane` behind on `ChartNote` would make both reach back to the chart by
index. So `NoteInstance` gains `toLane?: LaneId` and — because a laneChange has a length — keeps its
`endTimeMs` from `durationMs` (the field that already exists for holds; `song.ts:256`–`:272` is where
the hold's is derived, and the laneChange branch sits beside it). No gesture, tier or arc geometry is
added: that is phase 3's path and phase 4's Bezier.

**D9 — the break-note wart is preserved, restated in ids.** `lane` stays required on every note
including `break`, and stays exempt from lane **validity** (`chart.ts:76`–`:85`). In v3 the exemption
reads "the lane must be a `LaneId`, and it need not appear in the header's `lanes`". The existing
three tests at `chart.test.ts:342`–`:365` become the id-spelled version of themselves; the
`lane: 6` fixture becomes an id, and "a non-break note with an id the layout does not draw" replaces
"lane 6".

**D10 — `song.ts` seeds its lane history from `chart.lanes`, and keeps its `rowHistory` argument.**
`rowHistory ?? chart.rows` (`:295`) becomes `rowHistory ?? (chart.lanes seeded at 0 ms)`. Keeping the
argument is deliberate: `session.ts` and `app/game.tsx` pass it, and removing it would silently change
runtime folding for every four-lane chart (an empty history means *every* lane, `lanes.ts:909`). The
argument's doc comment gains one line saying it is a v2-shaped bring-your-own history that phase 3
replaces with the lane model. *Flagged as open question 3.*

## What this phase deliberately leaves red

This is the honest part of the plan, and the Build turn must not "fix" it by inventing phase-5 work.

1. **The sixteen committed charts stay schema v2**, so after milestone 1 every parse of a committed
   file throws. That is `charts:check` at **0/16** and `charts:expand:check` red. Phase 5 re-authors
   all sixteen schedules and regenerates the JSON; the description's phase 5 exit bar is where
   `16/16` and the byte-compare return.
2. **Every test that reads a committed chart through `parseChart` goes red** until phase 5:
   `song.test.ts`'s all-sixteen loop, `session.test.ts`'s two real-chart runs (`:1036`, `:1155`), and
   `chart.test.ts`'s own committed-chart sections (`:396`, `:519`). This is why the phase's exit bar
   says **fixtures**: `chart.test.ts` is rewritten against v3 fixtures and its committed-chart
   sections are retargeted (milestone 3), so `chart.test.ts` is green while the rest of that list is
   not.
3. **`render/effects/budget.test.ts` and `breakStar.test.ts`** read the committed charts as raw JSON
   and assert counts on them; the slide deletion and the hold re-timing are phase 5's, so any
   count-shaped assertion there that depends on `slide` stays red until then. Name them in the
   milestone-4 report rather than editing them.
4. **`validate-charts.ts` loses `rowFindings` and the fold print** (`:447`, `:561`–`:571`), because
   `chart.rows` no longer exists. Phase 5 restores the measurement as `LANE_POLICY` plus the new fold
   report (§8 of the description). The plan deletes them rather than inventing a v3 stopgap, and
   leaves `tools/validate-charts/fold.mjs` untouched (it is addressed by `lane: number` internally
   and is phase 5's to rewrite).
5. **`deviceQa.test.ts:350` and `check-tuning-doc.mjs:212` keep the word `slide`.** Both are prose
   claims about the QA doc and the tuning doc, and the description puts the vocabulary sweep in phase
   6. Neither is typechecked against `NOTE_TYPES`, so both stay green as they are.

## Milestones

### 1. The v3 format: the vocabulary and the reader that enforces it

Change the vocabulary and the chart record, then rewrite `chart.ts` as the schema-v3 reader in the
same milestone, because a type nothing can parse is not a state worth reviewing. In
`src/assets/types.ts`: `NOTE_TYPES` becomes `['tap','flick','laneChange','hold','break']` (third
position, so the atlas column does not move). In `src/game/types.ts`: `SlideDir` is deleted;
`ChartHeader.lanes: readonly LaneId[]` replaces `rows`; `ChartNote.lane` becomes a `LaneId`, gains
`toLane?: LaneId`, loses `slideDir`; `NoteInstance.lane` becomes a `LaneId`, loses `slideDir`, gains
`toLane?: LaneId`; `RowChange` stays as the session's own record with its comment rewritten (D3). In
`chart.ts`: bump `CHART_SCHEMA_VERSION` to 3 with an error message that says the format moved rather
than that the file is malformed; swap `rows` for `lanes` in `HEADER_KEYS` and add `parseLanes` (an
array, 2–6 entries, every entry a `LaneId` the layout draws, no duplicates, at least one lane per side
via `LANE_SIDES`, normalised through `laneSetOf` per D7); swap `slideDir` for `toLane` in
`NOTE_KEYS`; in `parseNote`, delete the per-note lane-range rule and `WIDEST_LANE_RANGE` (D6),
validate `lane` as a `LaneId`, and enforce the `{toLane, durationMs}` pair per D1 with `lane !==
toLane` and a `durationMs > 0` guard (a zero-length arc is a gesture with no length — see risk 8);
in `parseChart`, drop `laneSetHistoryOf(header.rows)` (`:545`) and its `ChartTiming`-only plumbing
for the note range; restate the break exemption in ids (D9); delete `parseRows`, `SLIDE_DIRS`,
`ROW_CHANGE_KEYS` and the slide message block.

**Files:** lyra/src/assets/types.ts, lyra/src/game/types.ts, lyra/src/game/chart.ts
**Tier:** none

### 2. Every non-test consumer follows the vocabulary, and the atlas column is renamed in place

Take the slide out of the code that branches on it, and make the rest of the tree compile against
milestone 1. `judgement.ts`: the `acceptanceAxis` slide branch (`:206`) goes and its comment is
narrowed to the flick, `'needs-sustained-slide'` leaves `ClaimRejection` (`:287`) and the
`slide`-tail of `motionRejection` (`:356`–`:362`) goes with it — `measureMotion` stays, the flick
uses it and phase 3 will. `render/layout.ts`: the slide case in `spriteRotationOffsetDeg` (`:263`)
and the `slideDir` parameters of `spriteRotationDeg`/`Rad` (`:288`–`:297`). `NoteSprite.tsx:164`.
`bursts.ts:180`'s record keys. `cues.ts:111`'s `HAPTIC_NOTE_TYPES` (the fallthrough already gives a
laneChange `tapHit`; only the tuple and the comment change). `diagnostics.ts`'s tables follow
`NOTE_TYPES` automatically — assert it rather than assume it. `lanes.ts`: delete `foldLaneIndex`
(`:277`) and its callers' indirection (`:960`, `:1019`), `RelaneableNote.lane: LaneId` (`:931`),
and the two `slideDir` copies (`:982`, `:1033`). `song.ts`: the `chart.rows` seed (D10, `:295`), the
`slideDir` spread (`:282`), and the laneChange branch that derives `endTimeMs` from `durationMs`
beside the hold's (`:256`–`:272`), passing `toLane` through to `NoteInstance` (D8). `session.ts`:
comment-only — `rowHistory`/`rowTimeline` and `foldNotes` are phase 3's, and the point of this
milestone is that they compile untouched. `app/game.tsx:725`: seed `rowTimeline` from `chart.lanes`
as the same one-entry timeline `session.start` already opens in, so this phase does not change how a
run folds. `scripts/validate-charts.ts`: `rowFindings`/`rowsLabel`/`foldLines` deleted (leaves-red 4)
and the orphaned `checkRowPolicy`/`foldReport`/`describeFold`/`FoldEntry` imports removed;
`summarise`'s `Map<number, …>` and numeric sort (`:290`, `:299`) re-keyed on `LaneId` in
`LANE_ORDER` order, and `rowFindings`-shaped call sites at `:556` moved; `fixtureChart()` (`:832`)
lifted to a v3 known-good value (`schemaVersion: 3`, a `lanes` opening set, lane ids) with self-test
cases 9, 11 and 12 (`:1013`, `:1027`, `:1035`) rewritten against it — case 9's "lane equal to the row
count" has no v3 analogue and is replaced by "an id the layout does not draw", which is the one
lane-shaped refusal v3 keeps. Then the atlas rename of D4: `tools/artgen/palettes.mjs` (`.mjs`
`NOTE_TYPES` plus the four `slide:` colour blocks) and `tools/artgen/atlas.mjs` (the four table keys),
then `npm run assets:build` to regenerate `lyra/assets/img/atlas/note-skins.json`, then
`npm run assets:check` to certify the PNG did not move.

**Files:** lyra/src/game/judgement.ts, lyra/src/game/lanes.ts, lyra/src/game/song.ts, lyra/src/game/session.ts, lyra/src/game/diagnostics.ts, lyra/src/feedback/cues.ts, lyra/src/render/layout.ts, lyra/src/render/NoteSprite.tsx, lyra/src/render/effects/bursts.ts, lyra/app/game.tsx, lyra/scripts/validate-charts.ts, tools/artgen/palettes.mjs, tools/artgen/atlas.mjs, lyra/assets/img/atlas/note-skins.json
**Tier:** none
**Depends-on:** 1

### 3. The tests say what v3 means: `chart.test.ts` on v3 fixtures, and every hand-built note and chart moved to ids

Two halves of one claim — "the suite is honest about the format again" — so they land together
rather than as two consecutive red milestones.

*The reader's suite.* Rebuild `goodChartValue()` (`chart.test.ts:106`) as a v3 header
(`schemaVersion: 3`, a `lanes` opening set, lane ids) with one note of each of the five types plus a
`laneChange`. Keep the mutation-per-rule idiom (`expectReject` `:136`, `mutated` `:149`, `withNote`
`:156`) and keep every rejection that survives: non-monotone (`:194`, `:244`), out of the song
(`:200`), a hold ending past the song (`:250`), a zero hold (`:256`), `durationMs` on the wrong type
(`:230`, `:261`), an unknown note type (`:276`), an unknown key (`:289`), an unknown header key
(`:294`), a wrong `schemaVersion` (now "2, expected 3", `:299`), an unknown `songId`/`difficulty`
(`:309`, `:314`), `level ≤ 0` (`:319`, `:337`), `bpm ≤ 0` (`:324`), empty `notes` (`:329`), a
non-object (`:333`), and the break wart (`:342`–`:365`) in ids. Replace the slide rules (`:234`,
`:264`, `:269`) with the `toLane` pair: a `laneChange` without `toLane`, without `durationMs`, with
`toLane` on a non-laneChange, with `lane === toLane`, with a `durationMs` of 0. Add the `lanes`
rejections: missing, not an array, empty, one entry, seven entries, all on one side, a duplicate id,
an id the layout does not draw. Add the acceptance D6 requires: **a note on a lane the header does
not list parses**. Retarget section 3 (the resolver, `:546`) onto a v3 fixture so `resolveSong`
coverage survives, add a case that a `laneChange` resolves to `endTimeMs = timeMs + durationMs` with
both endpoint ids intact (D8), and replace the committed-chart sections (`:396`, `:519`) with a named
note saying phase 5 is where they return — do not delete the claims silently (leaves-red 2).

*The fixtures.* Move every suite that hand-builds a `NoteInstance` with a numeric lane or a chart
value with `rows`/`slideDir`: the note factories in `judgement.test.ts` (`:73`–`:98`),
`session.test.ts` (`:72`–`:96`) and `GameSurface.test.ts` (`:69`), `sessionStore.test.ts`'s lane
picker (`:49`), `lanes.test.ts`'s `foldLaneIndex` test (`:331`, deleted with the function) and its
`notesForLaneHistory` slideDir fixture (`:1011`), `song.test.ts`'s `chartValue()` (`:73`, plus the
`rows`-setting cases at `:214`, `:308`), `playfield.test.ts`'s slide rotation assertions (`:459`,
`:493`–`:497`) and its slideDir loop (`:554`), and the per-type tuples in `judgement.test.ts:405`,
`geometry.test.ts:1081` and `session.test.ts:894`, which become `laneChange` where they spell the
vocabulary out. `cues.test.ts` and `bursts.test.ts` follow `NOTE_TYPES` automatically — assert it
rather than assume it. Leave the committed-chart readers alone; they are phase 5's.

**Files:** lyra/src/game/chart.test.ts, lyra/src/game/judgement.test.ts, lyra/src/game/session.test.ts, lyra/src/game/sessionStore.test.ts, lyra/src/game/lanes.test.ts, lyra/src/game/song.test.ts, lyra/src/game/geometry.test.ts, lyra/src/game/diagnostics.test.ts, lyra/src/input/GameSurface.test.ts, lyra/src/render/playfield.test.ts, lyra/src/feedback/cues.test.ts, lyra/src/render/effects/bursts.test.ts
**Tier:** none
**Depends-on:** 1, 2

### 4. `tools/charts/authoring.mjs` serialises v3, and one chart round-trips

Bump the expander's `SCHEMA_VERSION` to 3; read a schedule's `lanes` (an array of ids) instead of
`rows`, and delete the row-timeline ordering/repetition/count block (`:229`–`:260`) with it; resolve
each note's `lane` id and, on a `laneChange`, its `toLane` and its `durationMs` from
`endBar`/`endBeat` exactly as a hold's duration is resolved today (`:290`–`:298`); replace
`rowCountAt`'s lane assertion (`:348`–`:356`, and `rowCountAt` itself at `:193`) with "the id is one
`LANE_ORDER` draws" — and delete the old "lane the row timeline does not have" refusal, since D6
makes it legal; replace the `slideDir` pairing (`:300`–`:309`) with the `toLane` pairing; rewrite
`serialiseChart`'s header block to emit `lanes` in `LANE_ORDER` order (D7) and its note lines to emit
`toLane`/`durationMs` only where they belong (`:404`, `:421`); update `report`'s `rowsText` (`:450`)
and the `--self-test` cases, keeping every refusal message it still means and retiring the one it
does not (the `ok a lane the row timeline does not have is refused` case becomes a same-lane-change
refusal and an unknown-id refusal). Then prove the round trip where both sides can be loaded: a new
section in `chart.test.ts` imports `expandSchedule`/`serialiseChart` (the CLI guard at the foot of
`authoring.mjs` makes that safe), expands an in-memory v3 schedule against synthetic meta and
events, and asserts `serialise(parse(serialise(expand(s)))) === serialise(expand(s))` — parse,
re-serialise, byte-identical.

**Files:** tools/charts/authoring.mjs, lyra/src/game/chart.test.ts
**Tier:** none
**Depends-on:** 3

## Tests and verification

Run from `lyra/`, after one `npm install` (absent in a fresh worktree; ignored by git).

| Step | Command | Bar |
|---|---|---|
| Install | `npm install` | completes; `node_modules/` present |
| Compile the whole tree | `npm run typecheck` | clean — this is the phase's own gate and it covers `**/*.ts` and `**/*.tsx`, tests included |
| The rewritten reader | `npx tsx --test "src/game/chart.test.ts"` | green, including the round-trip section |
| The expander's own refusals | `node ../tools/charts/authoring.mjs --self-test` | `✓ every refusal refuses` |
| The atlas did not move | `npm run assets:check` | byte-identical — **measured at HEAD as 49 steps, 0 mismatches**, and the D4 key rename must leave that number unchanged |
| The palette still agrees | `npm run palette:check` | green (it reads `tools/artgen/palettes.mjs`, which the atlas rename edits) |
| The suites this phase claims | `npx tsx --test "src/game/judgement.test.ts" "src/game/lanes.test.ts" "src/game/diagnostics.test.ts" "src/feedback/cues.test.ts" "src/render/playfield.test.ts" "src/render/noteSkin.test.ts"` | green |
| The validator's self-test | `npx tsx scripts/validate-charts.ts --self-test` | green against the lifted v3 fixture; its lane-id case and its `durationMs`-on-a-tap case are the two that the reader's rewrite reaches |
| The whole suite | `npm test` | **red, expectedly** — the only failures must be the committed-chart readers named in "leaves red". Record the failing file:test list in the milestone report rather than fixing it |
| The chart gates | `npm run charts:check`, `npm run charts:expand:check` | **red, expectedly** — 0/16 and a byte diff, both restored by phase 5 |

Not gates this phase: `doc:check` is already red at HEAD for an unrelated tuning-doc verdict cell
(it refuses "rung: not chosen"), so it must not be used as a signal for this phase either way.

Extra assertions the phase should carry, because they are cheap and they pin decisions rather than
implementations: the atlas map's `columns` still equals `NOTE_TYPES.length` and
`NOTE_TYPES[2] === 'laneChange'` (the column did not move); `HAPTIC_NOTE_TYPES` is still deep-equal to
`NOTE_TYPES` (`cues.test.ts:162` already does this); and `laneChangeKind` still derives
`opening`/`closing` for an id pair drawn from `chart.lanes` — a one-test bridge between the format and
phase 1's model.

## Risks and edge cases

1. **The largest risk is scope:** ~30 files, and eleven of them are forced by `typecheck` rather than
   chosen. Milestone 1 is where that shows: after it, `types.ts` and `chart.ts` are v3 and every
   consumer is still v2, so `typecheck` is red until milestone 2 lands. The plan accepts that window
   and keeps it to one milestone; the alternative — splitting types from the reader — was tried in
   the previous draft and produced three consecutive non-compiling states instead of one.
2. **The atlas bridge (D4) is the one item not in the phase's text.** If the person declines it,
   `npm test` is red from milestone 1 until phase 4 for a reason that has nothing to do with charts,
   and `atlas.ts` throws at import in the meantime — including inside `chart.test.ts`, which imports
   `@/game/chart`, which imports `@/assets/atlas`.
3. **`durationMs`'s two meanings (D1).** If the narrow reading is wrong — if v3 really does move a
   hold's length into a laneChange-only field — then the hold loses its duration and §7's "holds
   re-timed to half a bar to two bars" becomes unimplementable. The plan takes the reading that keeps
   holds working, and records it rather than burying it.
4. **`noUnusedLocals`/`noUnusedParameters`.** `expo/tsconfig.base` is extended with `strict: true`
   and the flags are not restated (`lyra/tsconfig.json` has 11 lines, so the base's defaults
   apply). Deleting `rowFindings` and the fold lines from `validate-charts.ts` orphans the
   `checkRowPolicy`/`foldReport`/`describeFold` imports and the `FoldEntry` type; the slide removal
   orphans `SLIDE_MIN_*` in `tuning.ts`'s only consumer. Whether or not the flags bite, the dead
   imports must go in the same commit — they are exactly what phase 6 would otherwise have to hunt.
   `tuning.ts`'s `SLIDE_*` constants stay: they are renamed in phase 3, where their new consumer is
   written.
5. **A silent fold where a rejection used to be (D6).** Removing the per-note lane-range rule means a
   typo'd-but-valid id (`'left'` instead of `'lowerLeft'`) now folds instead of failing. The test that
   asserts the *acceptance* is what makes this a decision rather than a regression; without it, the
   loss is invisible.
6. **Order normalisation (D7).** A schedule that lists its opening set in a non-`LANE_ORDER` order
   will expand to bytes that differ from the authored text. That is intended, and the round-trip test
   is what proves it is stable rather than surprising.
7. **The expander's refusal messages change shape.** `--self-test` names messages, so a
   rename-and-delete pass must keep the message text it still means and retire the case it does not,
   or the self-test silently passes on a message that no longer describes the refusal. The
   `validate-charts.ts` self-test has the same exposure (case 9, `:1013`).
8. **A `laneChange` with `durationMs` of 0.** The old code refuses a zero-length hold; the same guard
   belongs on a laneChange, and `lanes.ts`'s note that a zero-duration arc "settles at its head"
   explains why: it is a gesture with no length. Reject it.
9. **`parseChart` still does not sort, and that survives v3.** A `laneChange` is one note at one
   `timeMs`, so a chord is still illegal; nothing about the arc changes that.
10. **The two `laneChange`-adjacent claims that look like they belong here and do not.** Judging a
    release is phase 3 (`judgement.ts` keeps its `ClaimRejection` union minus the slide member, and
    gains nothing); the arc's drawing is phase 4 (the atlas column keeps the slide's pixels). A build
    turn that adds either has left the phase.

## Open questions

1. **`durationMs` on holds (D1).** Confirm the narrow reading — `durationMs` on `hold` *and*
   `laneChange`, `toLane` on `laneChange` only — rather than the literal reading that removes it from
   holds. Nothing in §7 works under the literal reading.
2. **The atlas key rename (D4).** Accept the in-place rename of the third column's *name* (drawing
   unchanged, PNG byte-identical, `assets:check` still 49/0) as part of this phase, or accept
   `npm test` red from milestone 1 to phase 4 for a reason outside the phase's subject?
3. **`ResolveSongInput.rowHistory` (D10).** Keep the v2-shaped argument (plan's choice, preserves
   `session.ts` and `game.tsx` unchanged), or delete it now and let phase 3 reintroduce a lane-model
   argument — which changes folding behaviour for every four-lane chart in the interim?
4. **`chart.test.ts`'s committed-chart sections.** Confirm they are retargeted onto a v3 fixture with a
   named note saying phase 5 restores them, rather than deleted — the choice is between a green file
   with slightly less coverage and a red file with the coverage intact.
5. **Where §4.3's authoring constraints are enforced.** The plan leaves them in
   `lanes.ts#laneInvariantFindings` and gives `parseChart` only the format (D5). If the intent is that
   a file the app loads can never contain a side-emptying arc, a model-building check belongs in
   `chart.ts` instead — which needs a `laneModelOf(chart)` bridge that this phase does not otherwise
   require.
6. **`validate-charts.ts`'s self-test fixture.** The plan lifts it to v3 inside milestone 2, because
   leaving a self-test whose "known-good fixture passes" case throws is worse than no self-test. The
   alternative is to let it stay v2 and add it to the "leaves red" list for phase 5 to restore — say
   which you want, because it is the one place this phase rewrites a fixture that phase 5 will
   rewrite again.
