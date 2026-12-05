# Run description — Gameplay improvements: holds that must be held, and lanes that a note opens or closes

**Status:** proposed. This file replaces the previous root `project-description.md` (the 26 KB phase-1
build description) rather than sitting beside it. That document is archived in git history at commit
`3f6d1fa` ("Stop notes flying by unhittable: countdown exit, clock reconciliation, and the cull nobody
called"); the section numbers it defined (`§3.2`, `§3.3`, `§3.4`, `§5.1`, …) are still cited by
`lyra/docs/*.md`, by `lyra/scripts/validate-charts.ts` and by several code comments. **Those citations are
left as they are and are now dangling** — this run does not retarget them. That is a known, accepted break
recorded here so a reader who follows a `§3.4` and lands in the wrong place knows why.

So this document is **run-scoped**: it describes what changes in this run, against the app as it stands at
`3f6d1fa`. It is not a description of the whole app.

---

## 1. Where the app stands

Lyra is a spreading-notes rhythm game in Expo/React Native + Skia, playable in Expo Go on an iPhone. Six
radial lanes (four corner targets plus the playfield's left and right edge midpoints), 16 hand-authored
charts across four songs × four difficulties, a validator that gates them against generated audio, and a
per-difficulty budget table. That build is complete through phase 9; every headless gate passes today
(`typecheck`, `test` at 1902 tests, `charts:check` 16/16, `charts:expand:check`, `assets:check`,
`palette:check`, `telemetry:check`, `deps:check`, `bundle:check`) except `doc:check`, which is red for one
pre-existing, unrelated reason (§9 below).

Two gameplay elements are not yet rhythm-game elements, which is this run's subject:

- **A hold is a one-beat press.** All 63 holds in the 16 charts are 200–858 ms — exactly one beat — so the
  body art is always roughly the same size and holding is not a skill. The tail never arises.
- **Lanes change by a free-standing swipe.** `rows.ts` keeps a *count* of live lanes over time, and the
  player changes that count by swiping up or down anywhere on the surface (`ROW_SWIPE_*`,
  `classifyRowSwipe`, `pendingRowChange`). The change is something the player does *in the abstract*: it has
  no target, no timing, no judgement, and no visual saying how much longer it expects.

The separate gold chevron `slide` note (46 of them, along-lane sweep) is retired in the same pass, so that
the gold note **is** the lane change — see §4.2.

## 2. Goal

Make those two elements behave like their rhythm-game counterparts.

1. **A hold expects a hold of a certain length, and its body says how much is left.** Hold durations are
   re-authored to between half a bar and two bars (typically about one bar). A hold held to its tail is a
   **Perfect** whatever tier its press scored, and the body is **eaten at the hit target** so a player can
   see how much longer to hold. A release well before the tail costs one tier, and a near-instant release is
   a Miss — which now actually bites, because a two-bar hold has two bars in which to be dropped.
2. **The up/down lane change becomes a gold note the chart authors, on a curve the player traces.** It is
   the *only* way a lane opens or closes. It starts on one lane's target, ends on another's, stays on one
   side of the centre, and the lane's state changes when the note's authored end arrives — if the player
   performed it. What the player traces, what the chart names, what a miss costs, and the routing that keeps
   two players who miss the same note playing the same chart are all specified below.

Everything the game-flow document specifies **outside** those two mechanics is out of scope for this run
(§10). In particular the build keeps its five judgement tiers, its existing scoring weights, its binary
break judgement, and its existing HUD/health/grade systems.

## 3. The lane model, as it will stand

### 3.1 Lanes are named, not counted

The six lanes keep their ids from `geometry.ts`:

| Lane id | Side | Anchor |
|---|---|---|
| `upperLeft` | left | playfield top-left corner |
| `lowerLeft` | left | playfield bottom-left corner |
| `left` | left | playfield left edge midpoint |
| `upperRight` | right | playfield top-right corner |
| `lowerRight` | right | playfield bottom-right corner |
| `right` | right | playfield right edge midpoint |

Every side keeps **one to three live lanes at all times**. A lane is in one of three states:

- **open** — has a target, accepts notes;
- **closed** — no target, no routing (this is what "compressed away" used to be);
- **in flux** — closed *to new spawns* while a lane-change note that settles it is on screen, but still
  drawn and hittable if notes already in flight are heading for it (§4.4).

### 3.2 A chart names the lanes live at 0 ms

The `rows` timeline is **gone** from the chart format. In its place the header carries the opening lane set:

```jsonc
{
  "schemaVersion": 3,
  "songId": "neon-skyline",
  "difficulty": "expert",
  "level": 15,
  "levelSuffix": "+",
  "bpm": 168,
  "offsetMs": 0,
  "lanes": ["upperLeft", "lowerLeft", "upperRight", "lowerRight"],   // live at timeMs 0
  "notes": [ … ]
}
```

`lanes` is required, non-empty, of length 2–6, at least one per side, and every entry must be a `LaneId`.
After that, **the live set changes only when a `laneChange` note settles** (§4). There is no timeline, no
count, and no second source of truth to disagree with the notes.

### 3.3 Folding: what happens to a note on a closed lane

A note whose authored lane is not open when the note spawns is folded onto a live lane. The rule, chosen to
match the radial layout rather than an index order:

> **Fold to the nearest open lane on the same side, measured as geometric distance between hit targets
> (`hitTargetCentre`); if that side has no open lane, to the nearest open lane on the other side.**

The cross-side branch is a total-function fallback and is **unreachable for a validated chart**, because
§4.3 forbids any lane change that would leave a side empty. It exists so the function is total, and it is
asserted as unreachable rather than exercised as policy.

Folding is pure, total and idempotent, as `compressLane` is today, and it stays the only fold in the
codebase. Two players who miss the same lane-change notes hold byte-identical lane histories and therefore
play byte-identical charts — the consistency requirement the game-flow document makes explicit.

## 4. The lane-change note

### 4.1 What the chart authors

`type: "laneChange"` is a sixth-vocabulary note — the vocabulary becomes **tap, hold, flick, break,
laneChange**. It carries:

| Field | Meaning |
|---|---|
| `timeMs` | the **press** instant — the head, on the start lane's target |
| `lane` | the **start** lane id |
| `toLane` | the **end** lane id |
| `durationMs` | head-to-release length, **half a bar to two bars, chosen per note** |

Both endpoints are authored. Both must be on the **same side**, and `lane !== toLane`.

The note's *kind* is derived from the lane state at its head, not authored as a flag:

- **opening** — `lane` is open and `toLane` is closed at the head: the player traces from the live lane to a
  lane that does not exist yet, and that lane opens at the release.
- **closing** — both `lane` and `toLane` are open at the head: the player traces from the lane that will
  disappear to a lane that survives, and `lane` closes at the release.

### 4.2 The gesture

The player **presses the start lane's target, drags along the arc, and releases on the end lane's target**.

- The press must land inside the start target's ring, within the note's head window (the ring the renderer
  draws is the radius that claims it, as for every other type).
- The drag must show **real travel**, using the retired slide's measured thresholds, renamed:
  `LANE_CHANGE_MIN_SPEED_PX_PER_S = 250`, `LANE_CHANGE_MIN_DURATION_MS = 60`,
  `LANE_CHANGE_MAX_BACKTRACK_PX = 6`. Chasing the drawn curve within a tolerance is *not* required —
  endpoints plus real travel is the rule.
- The release must land inside the end target's ring.

The retired gold chevron `slide` note is **removed from the vocabulary entirely**, along with `slideDir`.
Gold is now only the lane change. The free-standing vertical swipe (`ROW_SWIPE_*`, `classifyRowSwipe`,
`pendingRowChange`, `ROW_SWIPE_WINDOW_MS`) is **deleted**: a gesture with no note, no window and no
judgement has no business surviving the change.

### 4.3 What keeps a side from emptying

Three authoring constraints, enforced by the validator:

1. Both endpoints of a `laneChange` are on the same side; **no arc crosses the centre**.
2. A **closing** arc's `lane` must not be the last open lane on its side — so a side needs at least two open
   lanes for a closing arc to exist there.
3. A **closing** arc never ends on a closed lane (its `toLane` is open by the derivation in §4.1).

Together these keep **at least one open lane on each side, and at most three** (three is a side's physical
maximum), which is the "one to three lanes on each side" the game-flow document requires.

### 4.4 When the lane actually changes, and what is in flight

- The lane changes at the **authored end** (`timeMs + durationMs`), never at the player's actual release
  instant. Finishing the crossing early inside `LANE_CHANGE_TAIL_TOLERANCE_MS` still settles the chart at the
  authored instant.
- From the moment the arc **spawns** (`timeMs − travelMs`) the lane it settles is treated as **closed** for
  routing: no new note is routed onto a lane in flux. For an opening arc that is simply "the lane is not
  open yet"; for a closing arc it means traffic stops arriving at a lane that is about to disappear.
- Notes **already in flight keep the lane they were drawn on** and stay hittable there. Their target stays
  drawn until the last of them lands; then the lane's target disappears.
- On a **successful** settlement the lane becomes permanently open (opening arc) or permanently closed
  (closing arc). On a **missed** settlement the lane reverts to the state it had before the arc, and notes
  that have not yet spawned fold onto what is live then.

### 4.5 What a miss costs

A lane change that is never performed — no press, or a finished gesture that is not on the end lane's
target, or a press with no real travel — is a **Miss**, and the lane **does not change**. A Miss on a lane
change costs exactly what a Miss on a tap costs today: the same judgement count, combo break and health
deduction.

A lane change that *is* performed but sloppily **is graded and still moves the lane**. The crossing decides:
a gesture that finishes inside the tail's tolerance is a Perfect, and one finished earlier is a Great. Finishing
*later* is never penalised — a finger still on the end pad past the authored end has done what the note asks.

### 4.6 When an arc's own endpoints no longer hold

A missed earlier arc can leave a later arc's authored endpoints impossible. The note is then refolded, and
its kind re-derived:

- **closing** arc: fold both endpoints into the nearest open lanes on their side (unless that side has only
  one open lane — then the kind flips, below).
- **opening** arc: fold the *start* endpoint into the nearest open lane on that side, and the *end* endpoint
  into the nearest *closed* lane on that side (unless that side has no closed lane — then the kind flips).
- **If the failure condition for either kind occurs, the note's kind flips**: a closing arc that cannot
  close becomes an opening arc, and an opening arc on a full side becomes a closing arc. One or the other
  always works, because a side has between one and three lanes.

## 5. Judgement and scoring

| Note | Judged on | Change from today |
|---|---|---|
| `tap` | press delta | none |
| `flick` | press + velocity | none |
| `hold` | **its sustain**: held to the tail (or released inside `HOLD_TAIL_TOLERANCE_MS` of it) is a Perfect; released earlier after `HOLD_MIN_SUSTAIN_MS` is one tier down; a tap is a Miss | the head's tier no longer grades it — a press past the Bad window still never opens the hold |
| `break` | binary | none |
| `laneChange` | **the crossing**: on the end target when the gesture ends — at the release, or at the authored end if the finger is still down — after real travel; Perfect inside `LANE_CHANGE_TAIL_TOLERANCE_MS` of the end, one tier down before it, never penalised for finishing late | new |

A lane change's press earns no judgement; it opens the note. A gesture that ends on the end target after a
real crossing grades and moves the lane. One that never arrives, or never travels, is a Miss (§4.5).

## 6. What the player sees

- **The hold body is eaten at the hit target.** A hold's body grows with its duration (the 9-slice), and once
  its head reaches the hit target the body **shortens from the tail** at exactly note speed: the trailing end
  is the note's remaining length, it stands over the pad the player is holding, and it arrives on the target
  at the note's end — which is also when the sprite leaves the screen. While the hold is actually being held
  its body is greyed; a hold nobody claimed keeps the skin's own colours.
- **The lane-change arc.** A drawn arc between the two targets, in gold, plus the lane-change marker sprite
  at the head:

  - the curve is a **quadratic Bézier** whose control point sits at the chord midpoint, displaced
    perpendicular to the chord toward the playfield centre by **0.25 × the chord length** — one fixed rule,
    derived from the two targets, no authored curvature;
  - a **progress fill along the arc**, the same treatment as a hold's body, so the remaining length of the
    gesture is visible;
  - **the ghost endpoint**: while the arc is on screen, its destination target and a faint ray to it are
    drawn — for an opening arc that is the only thing telling the player where the new lane will be. The
    target becomes solid at the release.
- **Art.** `note-skins.json` keeps five columns per skin, in the order tap, flick, **laneChange**, hold,
  break: the retired slide column is **replaced in place** by the lane-change marker, so no atlas geometry
  moves. `tools/artgen/palettes.mjs#NOTE_TYPES` and its four skins' columns change together, and
  `assets:check` re-derives the committed sheet.
- **Feedback.** The lane change takes the slide's feedback slot: the slide's light impact on a hit, the
  existing Miss cue on a miss. `cues.ts#HAPTIC_NOTE_TYPES` and the diagnostics per-type table follow the
  rename.
- Any HUD or debug readout of the row count now reads the live-lane set.

## 7. The 16 charts, re-authored

All four difficulties of all four songs are re-authored as schedules
(`tools/charts/schedules/<song>.<difficulty>.mjs`) and re-expanded. This is a real re-authoring, not a
mechanical rewrite:

- Header `lanes` replaces `rows`; each note's `lane` becomes a lane id; each `laneChange` names `toLane`.
- **Lane-change counts per tier:** Easy **1**, Normal **2**, Hard **3**, Expert **4**, with consecutive
  lane changes at least **4 bars** apart. The opening set is the four corner lanes on every tier, so Easy's
  and Normal's one and two changes are the first time those tiers ask anything of the mechanic. Whether each
  change opens or closes is the author's call per song, inside the constraints of §4.3.
- **Holds** are re-timed to half a bar to two bars, typically about one bar. Hold *count* may fall to stay
  inside the tier's hold-share ceiling; longer holds also push the next same-lane note later, because the
  same-lane gap is measured from a hold's end.
- **Notes may be re-spaced, added and removed freely** inside each tier's bands; note counts are not
  preserved. The 46 retired slides free slots, and the arcs need their own room.
- `slide` notes are removed everywhere; taps, flicks and breaks stay.

## 8. Tooling and validator

- **Format and expander.** `chart.ts#parseChart` becomes schema v3: `lanes`, lane-id `lane`, `toLane` and
  `durationMs` on `laneChange` only, no `rows`, no `slideDir`, no `slide`. `tools/charts/authoring.mjs`
  resolves the same `(bar, beatInBar)` → event → `round(sample / 44.1)` grid rule as today and serialises
  schema v3, so `charts:expand:check`'s byte-compare keeps working.
- **Budget policy.** `budget.mjs#ROW_POLICY` becomes `LANE_POLICY`: Easy 1 / Normal 2 / Hard 3 / Expert 4
  lane changes, minimum spacing 4 bars, at least one open lane per side throughout, no arc crossing the
  centre.
- **Type mix.** `slideFlickShareMax` becomes two numbers per tier: a **per-tier band on the lane-change
  share** and a **demanding-gesture ceiling** covering flicks + lane changes together, so re-authoring
  cannot quietly replace retired slides with taps, or with nothing.
- **Hold concurrency.** `maxConcurrent` per tier is **re-derived from the new charts and recorded**: the
  measurement goes into `lyra/docs/chart-format.md` §5.1 beside the band, as a correction if it moves.
- **Fold reporting.** `fold.mjs` moves from folding at a row count to folding at each lane set a player can
  be stuck in, and reports per chart: worst same-lane gap after folding, and how many notes land inside a
  ringing hold. `charts:check` prints it for every chart that moves its lanes.
- Everything else in the validator (onset alignment, break section, header hygiene, the audio cross-check)
  is unchanged.

## 9. Documentation

- `lyra/docs/chart-format.md` — schema v3 field by field, the five note types, the lane model, `LANE_POLICY`,
  the re-derived concurrency measurement, the fold report.
- `lyra/docs/gameplay-tuning.md` — §4's per-gesture table becomes tap, hold, flick, break, laneChange (the
  `rowswipe` gesture folds into `laneChange`; the six become five), and §7's tunables rename the slide
  constants to the lane-change ones. `lyra/scripts/check-tuning-doc.mjs`'s `GESTURES` list changes in the
  same commit, or it fails on a table it can no longer match.
- `lyra/docs/wireframe-mapping.md` — the up/down deviation now describes a note in the chart rather than an
  abstract swipe, and its open question "a down slide is unspecified" is answered by authored closing arcs.
- `lyra/docs/asset-pipeline.md` — the atlas's third column is the lane-change marker.
- `lyra/docs/device-testing.md` — a **new section with the written on-device checklist** (§11).
- `lyra/src/ui/deviceQa.test.ts` asserts that document names `flick` and `slide`; it is updated to the new
  vocabulary in the same commit.
- Root `project-description.md` — this file.

`npm run doc:check` stays red on its one **pre-existing** finding (`§9`: the phase-4 rung is "not chosen" —
a tuning decision nobody made, unrelated to this run). The bar for this run is that `doc:check` reports
**nothing new**.

## 10. Out of scope

The game-flow document specifies a good deal more than this run builds. Explicitly **not** in this run:

- The four-tier judgement scheme (Perfect ±41.7 ms, Good to ±85 ms, Bad to ±125 ms, Miss) — the build keeps
  its five per-difficulty tiers.
- The 100 % / 50 % combo scoring weights, and "Bad and Miss do not add to the score" — scoring is unchanged.
- Any change to the break note's binary judgement, the health bar, grades, stamps, or the HUD.
- Coins, the shop, mascot outfits, tap sounds, skins, difficulty-tier naming, song content — untouched.
- Repairing the dangling `§` citations (§ preamble), and the `doc:check` rung finding.
- On-device verification: there is no device in this environment, so the checklist is *written*, not run.

## 11. How we will know it is finished

**Every headless gate passes, from `lyra/`:**

| Command | Bar |
|---|---|
| `npm run typecheck` | clean — no `slide`, `slideDir`, `rows`, `rowCount`, `ROW_SWIPE_*` left anywhere |
| `npm test` | green, including new tests for the lane model, the fold, the kind derivation, the refold on a miss, the arc gesture and the hold fill |
| `npm run charts:check` | **16/16** charts pass every rule; the report shows per-tier lane-change counts and spacing; the fold report is printed for every chart that moves lanes |
| `npm run charts:expand:check` | byte-identical: every committed chart re-derives from its schedule |
| `npm run assets:check` | the regenerated atlas matches, third column drawing the lane-change marker on all four skins |
| `npm run palette:check`, `telemetry:check`, `deps:check`, `bundle:check` | pass, as today |
| `npm run doc:check` | the one pre-existing `§9` rung finding, and **no new finding** |

**The mechanics are checkable in the data and in tests:**

- Every one of the 16 charts has its tier's mandated lane-change count at ≥ 4-bar spacing, no arc crosses the
  centre, and no arc would leave a side empty.
- Every hold's duration is between half a bar and two bars.
- A simulated missed arc leaves a chart whose resolved notes are byte-identical to the same chart played with
  the same miss by a second run, and whose every note sits on a live lane at its spawn.
- A lane-change arc finished on its end target inside `LANE_CHANGE_TAIL_TOLERANCE_MS` of the authored end
  settles the lane there; one whose gesture never reaches the end target does not move the lane and counts as
  a Miss.

**The on-device checklist is written** into `lyra/docs/device-testing.md`, naming what a person with a phone
must confirm — the hold fill visible and reaching the tail, the arc readable against the lane targets, the
ghost endpoint saying where the new lane will be, the lane opening and closing at the right beat, the fold
behaviour when an arc is deliberately missed, haptics on both hit and miss, and no frame drops from the extra
arc drawing. Every item is recorded as **NOT-RUN**, in the vocabulary that document already uses for a
session nobody ran.

**No check tiers are declared** in this repository, so nothing wires these into the harness. If you want them
wired, create `.agent/checks.json` with tiers for `typecheck`, `test`, `charts:check`, `charts:expand:check`
and `assets:check` before the build starts.

## 12. Decisions taken in this run's intake, for the record

These were settled during intake and are recorded here because they are choices, not arithmetic:

- The lane-change arc is a **quadratic Bézier with a 0.25-chord perpendicular bow toward the playfield
  centre** — one rule, derived from the two targets, nothing authored.
- Both endpoints are authored; the kind is **derived** from lane state rather than carried as a flag.
- The lane settles at the **authored end**, not at the player's release.
- The lane in flux is closed **from the arc's spawn**, and in-flight notes keep the lane they were drawn on.
- A missed arc **costs a tap Miss** and moves nothing; a sloppy one is **graded and still moves the lane**.
- The atlas keeps five columns, with the third **replaced in place** by the lane-change marker.
- Charts may change their note counts freely inside the bands.
- The on-device checklist lives in `lyra/docs/device-testing.md`.
- The previous `project-description.md` is replaced outright and left to git history, and the citations into
  it are deliberately not repaired.

## Phases

Seven phases, in dependency order. Each ends with the gates it touches green; a phase that leaves one red is
not done. Nothing in a later phase is a precondition for an earlier one.

### 1. The live-lane model

A new `lyra/src/game/lanes.ts` replaces `rows.ts` outright — replacement, not a wrapper. It owns: the lane
set as named ids with the three states of §3.1; the per-side geometric fold of §3.3; the in-flux window and
its spawn-time resolution; the refold-and-flip of §4.6; and the per-side invariant checks of §4.3 as
assertions the validator can call. `rows.ts`, `ROW_COUNT_*`, `middleLaneOf`, `compressLane`,
`activeLaneIndices` and `notesForRowHistory` are deleted; anything that imported them moves to the new
module.

*Exit bar:* `lanes.ts` is pure and Node-loadable; new unit tests cover the fold (both branches, idempotence,
totality), the three states, the kind derivation, the refold on each miss case, and the two-players-same-miss
determinism claim. `typecheck` green.

### 2. Format v3

`src/assets/types.ts` and `src/game/types.ts`: `NOTE_TYPES` becomes tap, flick, laneChange, hold, break;
`SlideDir` goes; `ChartHeader.rows` becomes `ChartHeader.lanes`; `ChartNote` gains `toLane` and loses
`slideDir`. `chart.ts#parseChart` becomes the schema-v3 reader — lane ids, `toLane` and `durationMs` present
only on `laneChange`, `lanes` 2–6 with at least one per side, no duplicate ids. `tools/charts/authoring.mjs`
serialises v3 so the byte-compare against schedules keeps working.

*Exit bar:* `chart.test.ts` rewritten against v3 fixtures including every rejection case; the expander
round-trips one chart; `typecheck` green.

### 3. The engine: judging and settling a lane change

`judgement.ts` gains the lane-change path: press inside the start ring, measured travel by the three renamed
thresholds of §4.2, release inside the end ring, and a tier from the **release** delta against the authored
end. `session.ts` replaces `rowHistory`/`claimedRowChanges` with a lane history, pins in-flight notes to the
lane they were drawn on, applies settlements at the authored instant, reverts on a miss, and re-resolves only
notes that have not yet spawned. `pendingRowChange`/`classifyRowSwipe` handling is removed from the input
path.

*Exit bar:* new `session.test.ts` and `judgement.test.ts` cases for: settle-at-authored-end on an early
Bad-window release; no-settle outside the Bad window plus a Miss; press-with-no-travel failing; in-flight
pinning; the ghost target's lifetime; a missed opening arc folding unspawned notes. `npm test` green.

### 4. Rendering and art

The hold's progress fill on the body. The lane-change arc: the quadratic Bézier of §6 with its progress fill,
the head marker, and the ghost endpoint (target plus faint ray) that solidifies at the release. The atlas's
third column becomes the lane-change marker in place, in `tools/artgen/atlas.mjs` and
`tools/artgen/palettes.mjs`, for all four skins. `layout.ts`'s rotation/offset table and `Playfield.tsx`
follow the rename; `cues.ts` gives the lane change the slide's feedback slot.

*Exit bar:* `assets:check` regenerates and matches; the playfield and rotation tests are rewritten for the
new vocabulary; the hold-fill geometry has a unit test; `typecheck` and `npm test` green.

### 5. Re-author the sixteen charts

All 16 schedules rewritten to v3 (§7): header `lanes`, lane-id notes, `laneChange` arcs at the tier's count
and spacing, holds at half a bar to two bars, notes re-spaced freely inside the bands. Then
`npm run charts:expand` to regenerate every chart JSON. The retired slides' slots are redistributed, not
merely deleted.

*Exit bar:* `charts:check` reports **16/16 passing**, with the per-tier lane-change count and spacing table
and the new fold report; `charts:expand:check` byte-identical. `budget.mjs` carries `LANE_POLICY`, the split
type-mix numbers, and the re-derived `maxConcurrent` measurement with its provenance recorded in
`chart-format.md` §5.1.

### 6. The vocabulary sweep

Every remaining reference to the retired concepts, across `lyra/src`, `lyra/scripts`, `tools/` and
`lyra/assets/img/atlas/note-skins.json`: `slide`, `slideDir`, `rows`, `rowCount`, `ROW_*`, `rowswipe`,
`slideFlickShareMax`. Includes `check-tuning-doc.mjs#GESTURES`, `deviceQa.test.ts`'s flick-and-slide
assertion, `diagnostics.ts`'s per-type table, and the docs listed in §9 — `chart-format.md`,
`gameplay-tuning.md`, `wireframe-mapping.md`, `asset-pipeline.md`.

*Exit bar:* a repo-wide search for each retired token returns only prose that explains the retirement;
`palette:check`, `telemetry:check`, `deps:check`, `bundle:check` green; `doc:check` reports its one
pre-existing finding and nothing new.

### 7. Verification and the written record

Run every gate in §11 from a clean tree and paste the reports where the existing documents keep them: the
`charts:check` report into `chart-format.md`, the tunable table into `gameplay-tuning.md`. Write the new
on-device checklist section into `lyra/docs/device-testing.md`, every item marked **NOT-RUN** with the reason
stated. Record in `chart-format.md` whatever the re-authoring measured that contradicts what this description
predicted — the concurrency numbers especially — as a correction rather than as a quiet edit.

*Exit bar:* the §11 table reproduced with its real output; the checklist section present and honest about
not having run; `git status` showing no generated file that `assets:check` or `charts:expand:check` would
re-derive differently.
