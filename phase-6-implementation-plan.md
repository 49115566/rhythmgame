# Phase 6 — The vocabulary sweep

## What this phase is

The approved description's phase 6, in full:

> Every remaining reference to the retired concepts, across `lyra/src`, `lyra/scripts`, `tools/` and
> `lyra/assets/img/atlas/note-skins.json`: `slide`, `slideDir`, `rows`, `rowCount`, `ROW_*`,
> `rowswipe`, `slideFlickShareMax`. Includes `check-tuning-doc.mjs#GESTURES`, `deviceQa.test.ts`'s
> flick-and-slide assertion, `diagnostics.ts`'s per-type table, and the docs listed in §9 —
> `chart-format.md`, `gameplay-tuning.md`, `wireframe-mapping.md`, `asset-pipeline.md`.
>
> *Exit bar:* a repo-wide search for each retired token returns only prose that explains the
> retirement; `palette:check`, `telemetry:check`, `deps:check`, `bundle:check` green; `doc:check`
> reports its one pre-existing finding and nothing new.

You asked for this re-divided into one or two milestones. It is **two**, and the fault line is not
arbitrary: everything the machines read moves in milestone 1, everything only a person reads moves in
milestone 2. That split is forced by four hard couplings, each of which would leave a gate red
between two commits if it were cut any other way:

1. `check-tuning-doc.mjs#GESTURES` ↔ `gameplay-tuning.md` §4 — rule 5 demands one row per name in
   `GESTURES`, so the array and the table move in one commit or `doc:check` is red at it.
2. `deviceQa.test.ts`'s `['flick','slide']` ↔ `device-testing.md` §13 — the test asserts the document
   names each type, so the assertion cannot land before the document does.
3. `GameSurface.tsx#PLAYFIELD_HINT` ↔ `accessibilityAudit.test.ts`'s gesture regex — the regex asserts
   the sentence names the gestures, and a rewritten sentence that dropped `slide` would pass the old
   regex on `tap` alone, which is exactly how this class of staleness survives a review.
4. `slideFlickShare` in `validate-charts.ts` ↔ the same name in `budget.mjs#BUDGET_FIELDS` — a
   required-field list and the thing that fills it.

All four sit in milestone 1. Milestone 2 is the documents and the prose, which no gate reads (with two
exceptions, both also in milestone 1: `gameplay-tuning.md` and `device-testing.md`), plus the test that
keeps the sweep from unwinding.

## State this plan is written against

`eb5e65d` ("Build milestone 7 of phase 5…"), `git status` clean, `lyra/node_modules` installed. Every
gate below was **run**, not assumed:

| Command | Today |
|---|---|
| `npm run typecheck` | clean, no output |
| `npm test` | **2055 tests, 490 suites, 0 fail** |
| `npm run charts:check` | exit 0 — `16 chart(s) pass every rule`; per-tier arcs 1 / 2 / 3 / 4 |
| `npm run charts:check -- --self-test` | exit 0 — `24 case(s)` |
| `npm run charts:expand:check` | byte-identical across all 16 schedules |
| `npm run assets:check` | `51 step(s) checked, 0 mismatch(es)`; `manifest.json` byte-identical |
| `npm run palette:check` | matches for 4 songs × glow/wash |
| `npm run telemetry:check` | `ok — 109 key paths, 10 kinds, 6 refusals, 4 tasks, 10 SUS items, 7 SEQ points` |
| `npm run deps:check` | `24 bundled modules checked, 0 mismatch(es)` |
| `npm run bundle:check` | 5300 KB JS · 8622 KB assets · `38 expected, 38 present, 0 missing` |
| `npm run doc:check` | **exit 1, one finding** — §9's `the rung is "not chosen"` |
| `npm run doc:check -- --self-test` | **exit 1, four FAILs** — see below |

Three findings that change what the milestones must contain:

- **`slideFlickShareMax` does not exist anywhere in the tree.** Phase 5 milestone 1 already split it
  into `BUDGETS[tier].laneChangeShare` (a band) and `BUDGETS[tier].demandingShareMax` (a ceiling). What
  survives under the old vocabulary is the *measurement field* `slideFlickShare`, in
  `lyra/scripts/validate-charts.ts` (declared 247, computed 330, forwarded 412) and
  `tools/validate-charts/budget.mjs` (`BUDGET_FIELDS` 573, the read at 684, the message at 686). A grep
  for the description's own spelling reports itself done having changed nothing. **Phase 4's open
  question 4 deferred this rename to this phase**; milestone 1 keeps that promise.
- **`doc:check --self-test` is red at HEAD, and has been.** It fails four of its eight directions with
  one cause: `GESTURES` still demands a `rowswipe` row and the self-test fixture's §4 table has five
  rows and no sixth. So the fixture is right about the game and the gate is wrong about the gestures,
  which is this phase's own thesis arriving as a failing self-test. Milestone 1 both fixes it and is
  checked by it.
- **`charts:check` prints two `✗` lines and exits 0.** `per song, tier order:` reports
  `✗ the same-lane gap does not fall with the tier` for `neon-skyline` and `overclock`. That is a
  recorded measurement of the committed charts, printed by a passing gate, and no milestone here
  touches a chart. Do not read it as a regression.

## The token inventory

The whole risk of this phase is that "every remaining reference" is not one list. A bare-word search
returns **607 `rows`, 214 `slide`, 29 `rowCount`, 58 `ROW_*`** hits, and the overwhelming majority are a
different word that happens to be spelled the same. The phase therefore works from five lists.

### List A — live identifiers still carrying a retired name

| Where | Symbol | Action |
|---|---|---|
| `lyra/scripts/validate-charts.ts:247,330,412` | `ChartSummary.slideFlickShare` | rename → `demandingShare` |
| `tools/validate-charts/budget.mjs:573` | the `BUDGET_FIELDS` entry | rename with the field |
| `tools/validate-charts/budget.mjs:684,686` | `checkBudgets`' ceiling read + message | rename with the field |

That is the complete list. Everything else is already gone: `SLIDE_MIN_*` / `SLIDE_MAX_*` are
`LANE_CHANGE_MIN_SPEED_PX_PER_S` / `LANE_CHANGE_MIN_DURATION_MS` / `LANE_CHANGE_MAX_BACKTRACK_PX`
(`tuning.ts:218,219,229`); `ROW_SWIPE_*`, `classifyRowSwipe`, `pendingRowChange`,
`notesForRowHistory` and `ROW_INCREASE_STEP` have **zero** occurrences; `ROW_POLICY`,
`ROW_COUNT_MIN`, `ROW_CHANGE_MIN_SPACING_MS`, `middleLaneOf`, `compressLane`, `rowCountAt` each
survive in prose *describing their own deletion*; `activeLaneIndices` no longer exists as an
identifier (`activeLaneIndicesFor` is a different, live name and a word-bounded search does not hit it).

Measured: a comment-stripped scan of `lyra/src`, `lyra/scripts` and `tools` (229 files, 57,575 live
non-blank lines) yields exactly seven live hits — the five List A lines plus the two exempt `slideDir`
sites in List C below.

### List B — live strings and gate tables naming a retired note type

| Where | What | Action |
|---|---|---|
| `lyra/scripts/check-tuning-doc.mjs:212` | `GESTURES = ['tap','hold','flick','slide','break','rowswipe']` | → `['tap','hold','flick','laneChange','break']` |
| `lyra/scripts/check-tuning-doc.mjs:204-211` | the `rowswipe` doc comment | delete |
| `lyra/scripts/check-tuning-doc.mjs:592` | self-test fixture's §4 row `\| \`slide\` \| 30 \|` | → `\| \`laneChange\` \| 4 \|` |
| `lyra/src/ui/deviceQa.test.ts:350` | `for (const noteType of ['flick','slide'])` | `['flick','laneChange']` + rewrite the comment at 343-349 |
| `lyra/src/input/GameSurface.tsx:94` | `PLAYFIELD_HINT` — "tap, hold, flick or slide" | name the lane change |
| `lyra/src/ui/accessibilityAudit.test.ts:836` | `/tap\|hold\|flick\|slide/i` | accept `lane change` |
| `lyra/src/state/cosmetics.ts:193` | tropical flavour: "Leaf-green flicks and sunset slides" | rewrite |
| `lyra/docs/gameplay-tuning.md:565,567,569-573,596,683,885,1171` | §4's `slide` and `rowswipe` rows, the rowswipe paragraph, the `slide` bullet, §6's `slide:` line, §7.4's three `SLIDE_*` rows, §10's gesture list | see milestone 1 |
| `lyra/docs/device-testing.md:1414-1416,1424,1428,1472-1476,1480` | §13.4's five types, §13.7's particles and voices, §13.8's Easy count | see milestone 1 |

### List C — prose that explains the retirement, and must stay

The exit bar's own wording is "only prose that explains the retirement". These are that prose, and
deleting them deletes the record phases 3–5 wrote:

- **16 schedule headers** in `tools/charts/schedules/*.mjs` — "No `slide` and no `slideDir` survive",
  "v2 carried six `slide` notes; the type is gone in v3 and §7 says the slots are redistributed".
  `charts:expand:check` byte-compares the committed JSON against these files; comments do not
  serialise, so they are safe to leave and **no schedule is edited at all**.
- **`lyra/src/game/chart.ts:349-351`** — the v2-rejection message, whose entire job is to name `rows`,
  `slide` and `slideDir` so a reader who loaded a v2 file learns what moved. `slideDir` here is in
  *live* code (a string literal) and is an explicit exemption in milestone 2's guard.
- **`lyra/src/game/chart.test.ts:1055-1056`** — `assert.doesNotMatch(text, /"rows"/)` and
  `/"slideDir"/`: guards that the v3 serialiser writes neither. Also live code; also exempt.
- **`lyra/src/game/judgement.ts:441,449`**, **`tuning.ts:215`**, **`judgement.test.ts:691-705`**,
  **`lanes.test.ts:1294`** — the travel rule's provenance ("the retired slide's numbers, renamed and
  unchanged in value").
- **`tools/artgen/palettes.mjs:79,88,91`**, **`atlas.mjs:39,42,494`** — the atlas's third-column
  history: "the `slide` line above is the *history* of this column's meaning".
- **`chart-format.md:340,371-377,443-446`** — "the rows above replace a single `slide + flick` share
  ceiling", which is how a reader of the budget table learns why there are two rows now.
- **`cues.ts:156-157`** — "that light impact **is** the retired slide's slot".

### List D — homographs. Out of scope, and the reason is recorded

| Token | Real meaning | Files |
|---|---|---|
| `"rows": 4` | the atlas sheet's **grid**, four skin rows × five columns | `lyra/assets/img/atlas/note-skins.json:8` |
| `rowCount` (parameter) | a **list length** for the DJ-disk carousel | `lyra/src/ui/carousel.ts:308,315,339` + `carousel.test.ts` |
| `CAROUSEL_ROW_*`, `ROW_ACTION_WIDTH` | menu layout rows | `carousel.ts:68-147`, `TestKitPanel.tsx:123` |
| `rows.mjs`, `handoff.rows`, `judgementRows` | the review packet's row model; the Results card's five count rows | `tools/review/rows.mjs`, `lyra/src/game/handoff.ts:134,199,214` |
| `slide_from_right` | a React Navigation **animation** name | `lyra/app/_layout.tsx:168`, `lyra/app/sus.tsx:27`, `lyra/src/ui/theme.ts:264` |
| `slider` / `Slider` / `VolumeSlider` | the Settings volume control, ~72 occurrences | across `lyra/src` |
| `rowCount` in two **assertions** | guards that `Playfield.tsx` and `app/game.tsx` do *not* take a lane count | `playfield.test.ts:2192`, `memoBoundaries.test.ts:178` |
| `slide`/`slides` as a verb | "a receding row slides toward the disk", "a target that … slides while held" | `carousel.ts:101,105`, `PillButton.tsx:39`, `carousel.test.ts:322,325` |

The two `rowCount` assertions need their own sentence. They contain the token **in order to forbid
it**: `playfield.test.ts` fails if `Playfield.tsx`'s live code ever mentions `rowCount`, which is the
guard against the lane-prefix bug that `layout.lanes.slice(0, rowCount)` caused. A sweep that deletes
them deletes the guard.

### List E — files the description names that are already conformant

Honest findings, not work:

- **`lyra/src/game/diagnostics.ts`** — the description names its "per-type table". It is already
  correct: `GESTURE_KEYS: readonly NoteType[] = NOTE_TYPES` (line 138) and `NOTE_TYPES` is
  `['tap','flick','laneChange','hold','break']`. **No change.** What *is* stale is
  `gameplay-tuning.md` §4, which documents six rows for a report that prints five.
- **`lyra/assets/img/atlas/note-skins.json`** — all four skins already key their frames
  `tap, flick, laneChange, hold, break`, third column `laneChange`, no `slide` key. Its only token hit
  is the grid's `"rows": 4`. **No change**; milestone 2 asserts the column order so it cannot drift
  back.
- **`lyra/src/game/tuning.ts`**, **`lyra/src/feedback/cues.ts`**, **`tools/artgen/palettes.mjs:224`** —
  `NOTE_TYPES`-shaped tables already five with `laneChange` third. **No change.**

---

## Milestones

Two. Both `**Tier:** none`, because **this repository declares no check tiers** — there is no
`.agent/checks.json`, so `run_checks` would refuse every call. Every gate below is a command from
`lyra/`, run by hand and pasted into phase 7's record. If you would rather the harness gated this
phase, create `.agent/checks.json` with tiers for `typecheck`, `test`, `charts:check`, `assets:check`
and `doc:check` before the build starts; the plan works either way.

### 1. Every retired name leaves the code, the gate tables and the two documents those gates read

The whole mechanical sweep in one change: rename `slideFlickShare` → `demandingShare` across
`validate-charts.ts` and `budget.mjs`; turn `GESTURES` into the five real gestures and repair the
self-test fixture that has been failing because of it; rewrite `PLAYFIELD_HINT` and the tropical flavour
line; correct `deviceQa.test.ts`'s assertion and `device-testing.md` §13's note counts; rewrite
`gameplay-tuning.md` §4 as five rows with the committed chart's own counts. This milestone is one commit
because it contains four couplings, listed in the preamble, that each leave a gate red if split.

Four details the build must not discover the hard way:

- **`rowsByFirstCell` lowercases its keys.** So `GESTURES = [... 'laneChange' ...]` needs the lookup to
  read `gestures.get(gesture.toLowerCase())` at `check-tuning-doc.mjs:370`, or the gate reports "no row
  for gesture laneChange" against a document that has one. Verified in this worktree with a scratch
  copy: with the lowercase lookup and the fixture row renamed, `--self-test` goes from four FAILs to
  **8 of 8 ok**; with `GESTURES` changed but the fixture left alone, it fails on `laneChange`; with the
  lookup left case-sensitive it fails again.
- **§4's "Notes in chart" column is a measurement, not a rename.** It cites Neon Skyline Expert, and the
  committed `neon-skyline.expert.json` is **160 tap / 28 flick / 4 laneChange / 4 hold / 3 break = 199**.
  The v2 numbers in the document are 164 / 20 / 8 / 4 / 3. Every cell but `hold` and `break` changes;
  the intro's "199 notes" stays true. Restate from the JSON.
- **`device-testing.md` §13.8 is factually wrong, not merely renamed.** It says Easy carries "only
  `tap`, `hold` and `break` — there is no `flick` and no `slide`" and "Expect three note types, not
  five". All four `.easy.json` charts now carry **four** types: tap, hold, break and one `laneChange`
  (68–85 tap / 4 hold / 1 laneChange / 3 break). So the count is four, the flick sentence stays true,
  the slide sentence does not, and the pass condition at 1480 ("the three note types that exist on Easy
  all appear") must say four. §13.4's "all five" is still satisfiable on Expert. §13.7's "a slide
  streaks" and "the slide low-mid and soft" become the lane change's.
- **`PLAYFIELD_HINT` is spoken by a screen reader and drawn on the pre-run card**
  (`app/game.tsx:2520`). Its own header says it names "the **four gestures** the surface
  recognises"; with the lane change that is still four. `cosmetics.test.ts:249-256` constrains only
  that a flavour line is non-empty and bracket-free, so the rewrite is safe — keep the twenty-word
  register of its three siblings.

`charts:check` must print 16/16 with **identical per-tier totals** before and after (arcs 1 / 2 / 3 / 4),
and `doc:check` must print its one §9 finding and nothing else — a second finding after the §4 rewrite
means a data cell went empty, a placeholder appeared, or a `NOT-RUN` row lost its stated reason. Note
that `doc:check` exits 1 both before and after, on the rung: **exit code is not this milestone's
signal, the finding count is.** `doc:check --self-test` is the one gate that must go from red to green.

**Files:** lyra/scripts/check-tuning-doc.mjs, lyra/scripts/validate-charts.ts, tools/validate-charts/budget.mjs, lyra/docs/gameplay-tuning.md, lyra/docs/device-testing.md, lyra/src/ui/deviceQa.test.ts, lyra/src/input/GameSurface.tsx, lyra/src/ui/accessibilityAudit.test.ts, lyra/src/state/cosmetics.ts
**Tier:** none

### 2. The four §9 documents describe the app as built, the stale promises are made true, and a test holds the sweep

The writing half. `chart-format.md` is brought from schema v2 to v3 (§2's JSON block, the `notes`
table, the two warts, the key order, the "row changes resolve the same way" subsection, §4.1's
`rowCountAt` block quote). `wireframe-mapping.md`'s Gameplay deviation — 78 lines explaining the `rows`
timeline, the prefix rule, `rows.ts` and an unanswered down-slide question — is rewritten to describe the
authored arc, and the Screens table's Gameplay row stops promising "a row count that moves".
`asset-pipeline.md` §8's `note-skins.json` block is corrected against the committed map, and
`asset-review.md`'s two atlas sentences stop describing a chevron chain that no longer exists. Then the
comments that defer work to "phase 6" are made true: `types.ts`'s `RowChange` block, `lanes.ts:895`'s
"the v2 bridge — phase 6 retires this section", `assets/types.ts`'s "renamed in the milestone after this
one". Finally the guard test.

**The guard must not scan `rows`, `rowCount` or `slider` at all.** That is the design decision that
makes this milestone safe. A word-bounded scan for `slide`/`rows` across live code is exactly the
substring sweep that breaks the app while passing — it would delete `note-skins.json`'s grid, rename the
carousel's `rowCount`, and strip the two assertions that forbid `rowCount`. So the test scans only
**List A's unambiguous identifiers**, where the measured live-hit set is *seven lines*, and its
exemption table has exactly two entries:

1. `lyra/src/game/chart.ts` — `slideDir` inside the v2-rejection message (live string, exempt because
   naming the old field is the message's purpose);
2. `lyra/src/game/chart.test.ts` — `/"slideDir"/` and `/"rows"/` in the two `doesNotMatch` guards.

Plus a second, separate rule: the **quoted** literal `'slide'` / `"slide"` in live code, same two
exemptions, so a re-introduced note type is caught without a bare-word grep.

Two more rules make it a gate rather than a decoration:

- **The atlas column order** — `note-skins.json`'s five frame keys equal `NOTE_TYPES` in order, with
  `laneChange` third, on all four skins. That is the assertion that the description's naming of that
  file was not a missed edit.
- **A guard on the guard** — a floor on files scanned and live non-blank lines, the idiom
  `deviceQa.test.ts:246-256` and `playfield.test.ts:2136-2140` already use, so a broken comment stripper
  or an empty file list fails loudly instead of passing vacuously. Measured today: **229 files, 57,575
  live non-blank lines** (roots `lyra/src`, `lyra/scripts`, `tools`; skipping `node_modules`, `dist`,
  `.expo`). Set the floor well below that.

Reuse the repo's existing `liveCodeOf` stripper verbatim (`playfield.test.ts:2106-2114` strips block
comments, then `//` to end of line) — it is copied into a dozen test files already and the comment-
stripping property is load-bearing: half the retirement prose in this tree lives in comments, and a scan
that failed on its own explanation would be deleted within a week.

**The two documents this milestone does not touch, and why:** `gameplay-tuning.md` and
`device-testing.md` §13 moved in milestone 1, because gates read them. `device-testing.md`'s new
on-device checklist section is **phase 7's** deliverable and is not written here.

**Files:** lyra/docs/chart-format.md, lyra/docs/wireframe-mapping.md, lyra/docs/asset-pipeline.md, lyra/docs/asset-review.md, lyra/src/game/types.ts, lyra/src/game/lanes.ts, lyra/src/game/song.ts, lyra/src/game/geometry.ts, lyra/src/assets/types.ts, lyra/src/render/layout.ts, lyra/src/feedback/haptics.ts, tools/validate-charts/align.mjs, tools/lib/svg.mjs, lyra/src/game/vocabulary.test.ts
**Tier:** none

---

## Verification

All from `lyra/`. Run the full set after **each** milestone — milestone 1 touches gates, milestone 2
touches documents that tests read — and paste the output into phase 7's record.

```bash
cd lyra
npm run typecheck                   # clean
npm test                            # 2055 before; +vocabulary.test.ts after milestone 2
npm run charts:check                # exit 0; 16 charts; arcs 1/2/3/4; the two ✗ lines are pre-existing
npm run charts:check -- --self-test # exit 0; 24 cases (proves the rename touched no rule)
npm run charts:expand:check         # byte-identical; proves no schedule was edited
npm run assets:check                # 51 steps, 0 mismatches, manifest byte-identical
npm run palette:check               # 4 songs × glow/wash
npm run telemetry:check             # 109 key paths, 10 kinds, 6 refusals, 4 tasks
npm run deps:check                  # 24 bundled modules, 0 mismatches
npm run bundle:check                # 38/38 binaries, 0 missing
npm run doc:check                   # EXACTLY one finding: §9's "the rung is not chosen"
npm run doc:check -- --self-test    # exit 0, 8 of 8 — RED at HEAD, green after milestone 1
```

`doc:check` must print exactly this, before and after:

```
check-tuning-doc: docs/gameplay-tuning.md is INCOMPLETE (1 finding(s)).
  - 9: the rung is "not chosen" — that is no longer an acceptable answer; name rung (a), (b) or (c)
```

A second `- ` line is a regression in the §4 rewrite, and the four ways it can happen are: an empty data
cell (rule 1), a placeholder (`TBD`, `not recorded`), a `NOT-RUN` row with no stated reason (rule 5), or
a missing `GESTURES` row.

**The exit bar's search, written down so the next reader runs the same one.** Three commands, because
the retired token is three different things:

```bash
# A. Unambiguous retired identifiers — expect NO output.
grep -rInE '\b(slideDir|rowswipe|classifyRowSwipe|pendingRowChange|ROW_SWIPE_|SLIDE_MIN_|SLIDE_MAX_|ROW_POLICY|ROW_COUNT_MIN|ROW_COUNT_MAX|ROW_COUNT_DEFAULT|ROW_CHANGE_MIN_SPACING_MS|ROW_INCREASE_STEP|slideFlickShare|compressLane|middleLaneOf|notesForRowHistory|rowCountAt)\b' \
  lyra/src lyra/scripts tools
# → after both milestones: exactly two hits, both chart.ts / chart.test.ts's v2 message and its guard.
#   That is List C prose: it passes the bar by the reading below, and milestone 2's test encodes it.

# B. `rows` as a chart concept — expect only List C and List D.
grep -rInE 'chart\.rows|ChartHeader\.rows|"rows":\s*\[' lyra/src lyra/scripts tools

# C. The note type as a whole word — expect only List C's retirement prose.
grep -rInw 'slide' lyra/src lyra/scripts tools lyra/assets/img/atlas/note-skins.json
```

The bar is "only prose that explains the retirement", and the reading that makes it decidable is: **a
hit passes if deleting it would remove a fact** — that v2 had a slide, that the third atlas column used
to draw one, that a v2 file is rejected for carrying `rows` — **and fails if it names the concept as
though it were still live.** List C is the exhaustive allowlist as of today and List D the exhaustive
homograph list; a hit on neither list is a finding.

**Manual confirmations, because no command proves them:**

- `gameplay-tuning.md` §4's five rows' "Notes in chart" cells equal `neon-skyline.expert.json`'s own
  counts (160 / 28 / 4 / 4 / 3), and §7.4's three constant names are the three that exist in `tuning.ts`.
- `wireframe-mapping.md` still has **5** `### Gameplay — ` sections and **10** route rows in the Screens
  table, and the rewritten section still carries `**What moved.**`, `**Why.**`, `**What is preserved.**`
  and a `**Recorded consequence — …` paragraph. `wireframeMapping.test.ts:113,141` and
  `deviceQa.test.ts:582` assert the two counts, twice; renaming a heading after the em dash is fine,
  merging or dropping a section is not.
- `device-testing.md` §13.8 says four note types and names `laneChange`; §13.4's "all five" is still
  satisfiable on Expert.
- `git diff --stat` shows **no change** under `lyra/charts/`, `lyra/assets/img/`, `tools/artgen/` or
  `tools/charts/schedules/`.

---

## Risks and edge cases

1. **The homograph trap is the whole risk, and milestone 2's guard design is the mitigation.** A
   substring sweep deletes `"rows": 4` from `note-skins.json` (breaking `tools/review/render.mjs` and
   `assets/atlas.ts`), renames `carousel.ts`'s `rowCount` (breaking snapping), strips
   `animation: 'slide_from_right'` (breaking navigation), and deletes the two `rowCount` assertions that
   guard against the lane-prefix bug returning. The guard test scans identifiers, never words.
2. **`check-tuning-doc.mjs`'s lookup is case-sensitive against lowercased keys.** Miss the
   `toLowerCase()` and the gate reports a missing row for a row that is there — a false red that reads
   exactly like a real regression. Verified both ways in this worktree.
3. **`doc:check` exits 1 today and must still exit 1 after.** Its exit code is the rung finding, not this
   phase's signal. The signal is the finding count, and `--self-test` is the gate that flips red→green.
4. **`device-testing.md` §13.8 is wrong, not stale.** "Expect three note types" was true when Easy had no
   flicks and no slides; every `.easy.json` now has one `laneChange`, so Easy is four. A rename-only pass
   produces a confidently false sentence, which is worse than the stale one. Read the committed charts.
5. **Schema v2's history in `chart-format.md` is a 1097-line document and can sprawl.** Bound it to §2,
   §3's row subsection and §4.1; §5.2, §5.3, §6 and §7 already describe v3 and must not be rewritten. If
   the build finds a fifth section still describing v2, that is a discovery to add, not a licence to
   restructure the file.
6. **`charts:expand:check` is a byte compare against the 16 schedules, and their comments are the largest
   single block of retirement prose in the tree.** They must not be edited "for consistency"; comments do
   not serialise, so they are safe to leave, and editing a schedule's *notes* at all fails the compare.
7. **The v2 bridge is live, and its comments say phase 6 kills it.** `RowChange`, `rowHistory`,
   `laneSetForCount`, `laneSetHistoryOf`, `lanesAt` and `notesForLaneHistory` are on `resolveSong`'s
   default path, the one `loadPlayableSong` calls. Deleting them is behavioural work this phase is not
   given (open question 1), so milestone 2 rewrites two comment blocks to say what is true rather than
   performing the deletion.
8. **`assets:check` takes ~16 s and `charts:expand:check` ~94 s** in this worktree. Both are the phase's
   slowest evidence; a time-out is not a pass.
9. **The guard can be gamed into uselessness.** Two entries of exemption table today. If it grows a third
   per inconvenience it stops being a gate — so each entry carries a reason, and code review is where a
   fourth gets argued.

---

## Open questions that need a decision

1. **The v2 bridge: keep it with honest comments, or retire it here?** *Recommended: keep.*
   `song.ts#resolveSong` still accepts a count-shaped `rowHistory` and folds through
   `notesForLaneHistory`; the session has its own independent path. Deleting the bridge changes
   `resolveSong`'s fold instant (behaviour, not vocabulary) and retargets `song.test.ts`,
   `lanes.test.ts`'s whole v2-bridge describe and `types.ts`'s `RowChange`. That is phase-3 work in a
   vocabulary pass, and the description's phase 6 gives it no such task. Keeping it means milestone 2
   rewrites two comment blocks; retiring it wants its own phase.
2. **Add the guard test (milestone 2's last item), or leave the exit bar as three documented greps?**
   *Recommended: add*, with the narrow identifier-only scope described above. It is the only way the bar
   is machine-checkable, and it is this repo's own idiom. If you would rather not, milestone 2 loses its
   `vocabulary.test.ts` line and the exit bar becomes a reviewer's judgement plus the three commands.
3. **`asset-review.md` is not in §9's list.** Its atlas paragraph carries `slide` as a live description
   ("slide = gold chevron chain ending in a star"), which contradicts the exit bar even though §9 never
   names the file. *Recommended: fix it* — two sentences, and the sentence is simply wrong about the
   committed sheet. The alternative is to declare it an exemption and say so here.
4. **Do the 16 schedule headers keep saying "the retired slides"?** *Recommended: keep verbatim.* They
   are phase 5's redistribution accounting, the exit bar permits them exactly, and they are the largest
   block of hits — so a sweep that "cleans" them looks thorough and has deleted the record.
5. **Test titles that name the retired type.** `judgement.test.ts:691`'s `describe('slide needs sustained
   movement along the lane — retired with schema v3')` and `judgement.ts:441`'s "the retired slide's
   measured rule" are prose that explains the retirement, so the bar permits them. *Recommended: keep.*
   Retitling to avoid the word loses the explanation of why the rule's numbers were inherited. If you
   would rather the search return literally nothing for `slide` in `lyra/src`, say so and milestone 2
   grows by four files and their assertions.

---

## What "done" looks like, in one paragraph

`npm run typecheck` clean; `npm test` green with the new guard; `charts:check` 16/16 with today's per-tier
totals and `--self-test` still 24/24; `charts:expand:check` byte-identical; `assets:check` 51 steps and
zero mismatches; `palette:check`, `telemetry:check`, `deps:check` and `bundle:check` green as they are
now; `doc:check` printing its one §9 finding and nothing else, and `doc:check -- --self-test` green for
the first time since `GESTURES` grew a `rowswipe`; `slideFlickShare` gone from the tree and
`demandingShare` in its place; `gameplay-tuning.md` §4 five rows whose counts are the committed chart's;
`device-testing.md` §13.8 saying Easy is four note types; `chart-format.md` §2 describing schema v3;
`wireframe-mapping.md`'s Gameplay deviation describing an authored arc and answering the down-slide
question; the three greps returning List C and List D and nothing that reads as live; and a test that
fails tomorrow if any of it comes back.
