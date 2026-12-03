# Phase 3 — The engine: judging and settling a lane change

## What this phase is

The approved description (`project-description.md`, "Phases", phase 3) gives this phase one job:

> `judgement.ts` gains the lane-change path: press inside the start ring, measured travel by the three
> renamed thresholds of §4.2, release inside the end ring, and a tier from the **release** delta against
> the authored end. `session.ts` replaces `rowHistory`/`claimedRowChanges` with a lane history, pins
> in-flight notes to the lane they were drawn on, applies settlements at the authored instant, reverts on
> a miss, and re-resolves only notes that have not yet spawned. `pendingRowChange`/`classifyRowSwipe`
> handling is removed from the input path.
>
> *Exit bar:* new `session.test.ts` and `judgement.test.ts` cases for: settle-at-authored-end on an early
> Bad-window release; no-settle outside the Bad window plus a Miss; press-with-no-travel failing; in-flight
> pinning; the ghost target's lifetime; a missed opening arc folding unspawned notes. `npm test` green.

Not in this phase: drawing the hold fill or the arc (phase 4), the sixteen re-authored charts and
`LANE_POLICY` (phase 5), the vocabulary sweep through docs and prose (phase 6).

**The shape of the phase is one sentence:** phase 1 built the lane model as pure arithmetic and left
`resolveSpawnLanes` *unwired* on purpose ("wiring it is phase 3's", `lanes.ts:998`), and phase 2 built the
format that can author an arc. Phase 3 is where the reducer finally *uses* both — which means the phase is
less about new arithmetic than about the two instants the description keeps insisting on:

- **the lane settles at the authored end**, never at the player's release; and
- **a note is routed at its spawn**, never at the instant it is played.

Everything below follows from holding those two apart. The one genuinely new failure mode this creates —
and the one the plan spends most of its risk budget on — is that `performed` can become true *after* the
instant it applies to, and `lanes.ts` is already written so that this needs no retroactive repair
(`liveAtTime` accumulates `performed ∧ settledMs <= t`), provided already-spawned notes are pinned.

## Repository state, verified at `230b063`

Measured in this worktree, not assumed:

| Gate | State at HEAD | Command |
|---|---|---|
| `typecheck` | **clean** | `npm run typecheck` |
| `npm test` | **1969 tests, 1966 pass, 3 fail** | `npx tsx --test --test-reporter=tap "src/**/*.test.ts"` |
| `charts:check --self-test` | **18 cases, all pass** | `npx tsx scripts/validate-charts.ts --self-test` |
| `palette:check` | green — 4 songs × glow/wash | `npm run palette:check` |
| `telemetry:check` | green | `npm run telemetry:check` |
| `deps:check` | green — 24 modules, 0 mismatches | `npm run deps:check` |
| `bundle:check` | green — 11 JSON modules inlined | `npm run bundle:check` |
| `doc:check` | **red, 1 finding** — §9 rung "not chosen" | `npm run doc:check` |
| `charts:check`, `charts:expand:check` | **red, 0/16** — committed charts are still v2 | — |

**The three failures are phase 2's deliberate debt, and they matter to this phase's exit bar.** All three
read a committed schema-v2 chart through `parseChart`:

1. `src/game/session.test.ts:1019` — "a flawless run through mapping.ts samples clears the authored Expert chart"
2. `src/game/session.test.ts:1141` — "the real Expert chart: a failure stops counting at the note that ended it"
3. `src/game/song.test.ts:124` — "all sixteen committed charts ship offsetMs 0, and resolve identically either way"

Phase 2's plan names exactly these and leaves them to phase 5 ("What this phase deliberately leaves red",
items 1–2). So the exit bar's "`npm test` green" cannot be read literally at this base — see **D9** and
open question 1. Everything else in the suite is green today, and this phase must add no new failure.

Also absent in a fresh worktree: `node_modules/`. `npm install` from `lyra/` installs 539 packages in
about seven seconds here.

Relevant surfaces, checked rather than remembered:

- `lanes.ts` exports `LANE_SIDES`, `laneSetOf`, `foldLane`, `nearestOn`, `laneChangeKind`, `laneStatesAt`,
  `laneStateAt`, `routableLanesAt`, `refoldChange`, `laneInvariantFindings`, `assertLaneInvariants`, the v2
  bridge (`laneSetForCount`, `laneSetHistoryOf`, `lanesAt`, `RelaneableNote`, `notesForLaneHistory`), the
  **unwired** `resolveSpawnLanes`, and the fenced swipe (`ROW_SWIPE_WINDOW_MS`,
  `ROW_SWIPE_MIN_SPEED_PX_PER_S`, `ROW_SWIPE_MIN_DISTANCE_PX`, `ROW_SWIPE_AXIS_RATIO`, `RowSwipeDirection`,
  `directionFor`, `directionOfChange`, `pendingRowChange`, `classifyRowSwipe`) at `:1036`–`:1216`.
- `judgement.ts` has `judgementFor`, `isWithinWindow`, `expiryMsFor`, `isExpired`, `measureMotion`,
  `appendPointerSample`, `claimNote`, `ClaimRejection`, `claimNote`'s type rule at `:330`–`:348`. A
  `laneChange` currently falls through `typeRuleRejection`'s first line (`:336`) and is claimed like a tap.
- `session.ts` carries `rowTimeline`/`rowHistory`/`claimedRowChanges` in `SessionConfig` and
  `GameplayState`, `foldNotes` at `:406`, `rowSwipe` at `:911`, `liveLanesOf`/`rowCount`/
  `activeLaneIndicesFor` at `:1220`–`:1255`, `releaseAt`/`pause`/`releaseHold` for the hold lifecycle, and
  `resolveNote`'s diagnostics delta at `:582`–`:590`.
- `tuning.ts` holds `SLIDE_MIN_SPEED_PX_PER_S = 250` (`:209`), `SLIDE_MIN_DURATION_MS = 60` (`:210`),
  `SLIDE_MAX_BACKTRACK_PX = 6` (`:220`); nothing but `judgement.test.ts:822` and
  `docs/gameplay-tuning.md`'s §7 table names them.
- `SessionInit.lanes` and `SessionConfig.lanes` are already **the lane geometry table** (`readonly Lane[]`),
  not a lane set — so the opening set needs a different field name (**D2**).
- `app/game.tsx:739` seeds `rowTimeline: [{ timeMs: song.offsetMs, count: song.chart.lanes.length }]`, and
  `:2043` passes `rowCount={rowCount(state)}` to `Playfield`.
- `Playfield.tsx:227` draws `layout.lanes.slice(0, rowCount)` — a **prefix**, which phase 2's comment at
  `app/game.tsx:718`–`:724` already records as lossy and phase 4's to fix.

## Decisions this plan takes

The phase's paragraph does not settle these, and a build turn must not invent them differently.

**D1 — The lane-change judgement is one pure function in `judgement.ts`, and it takes the end target as an
argument.** The release test needs the end lane's hit-target centre, which depends on the *refolded* end
lane (D5) and therefore on the run — so `judgement.ts` must not compute it. Signature:

```
type LaneChangeRelease = { judgement: Judgement; performed: boolean; rejection?: LaneChangeRejection };
function laneChangeRelease(
  note: NoteInstance, release: PointerSample, trail: PointerTrail | undefined,
  endTarget: Point, options: { windows; sampleWindowMs? },
): LaneChangeRelease
```

The rule, in the description's order (§4.2, §4.5, §5): the tier is
`judgementFor(note.endTimeMs!, release.timeMs, windows)` — the **release** delta against the authored end;
`performed` is `tier !== 'miss'` **and** the release landed inside `hitRadiusPxFor('laneChange')` of
`endTarget` **and** the trail shows real travel. The press earns no judgement (§5): it only opens the note.
`measureMotion` is reused with the arc's **own axis** — the unit vector from the note's start target to
`endTarget` — not `laneUnitOutward`, because a lane change travels across the playfield rather than down a
lane. That is the one axis in the codebase that is neither a lane's outward nor a flick's inward
(`acceptanceAxis`'s comment at `judgement.ts:194`–`:199` already reserves the slot).

The travel test is the retired slide's, renamed and unchanged in value: `maxBacktrack <=
LANE_CHANGE_MAX_BACKTRACK_PX`, `durationMs >= LANE_CHANGE_MIN_DURATION_MS`, and forward progress against
the three thresholds. Chasing the drawn curve is **not** required (§4.2: "endpoints plus real travel is
the rule").

**D2 — The opening lane set is `openingLanes`, and `travelMs` becomes session configuration.**
`SessionConfig.lanes` is the geometry table, so `openingLanes: LaneSet` is the header's set (defaulting to
every lane, which is exactly what an empty v2 history means today — `lanesAt`'s empty branch,
`lanes.ts:897`, is the behaviour every existing fixture relies on). `session.ts` gains `travelMs: number`,
defaulted from `travelMsFor(NOTE_SPEED_DEFAULT)` and passed by the app as `song.travelMs` (already on
`PlayableSong`, `song.ts:125`). `travelMs` is what makes the in-flux window and the spawn instant
computable at all; phase 1 kept it an argument precisely so this phase could supply it.

**D3 — The history is the model, not a timeline.** `GameplayState.laneModel: LaneModel` replaces
`rowHistory` and `claimedRowChanges`; the `performed` flags *are* the record of what the player did, and
`lanes.ts`'s `PlannedLaneChange.performed` is already the field for it. There is no second timeline to
disagree with, which is the description's §3.2 argument applied to the reducer. The determinism claim
("two players who miss the same note hold byte-identical notes") then holds by construction: the model is
a pure function of the chart plus a boolean per arc.

**D4 — Discovery order is chart order.** The model is built from `config.notes`, filtered to
`type === 'laneChange'`, in array order (which `chart.ts` guarantees is `timeMs` order) with
`durationMs = endTimeMs - timeMs` taken from the **resolved** note — so a player offset has already
shifted head and settle instants, and the model never re-derives the shift. A helper
`laneModelFrom(opening: LaneSet, changes: readonly LaneChangeSpec[]): LaneModel` goes in `lanes.ts` beside
the model it builds, so the derivation is tested next to `LaneModel` rather than in the reducer.

**D5 — The head folds like any note; the tail comes from `refoldChange`.** A lane change's **start** is
`foldLane(authored.lane, routableLanesAt(...))` — §3.3's rule, identical to every other note, so the head
is always a lane whose target exists. Its **end** is `lanes.ts#refoldChange(…).spec.toLane`, which already
implements §4.6 including the kind flip. The resolved `NoteInstance.toLane` therefore means *the effective
end lane*, the counterpart of `geometry` being the effective start; the authored pair stays on
`config.notes[i]`. This is a deliberate sharpening of `NoteInstance.toLane`'s documented meaning
(`types.ts:168`–`:170` says "authored"), and phase 4's arc drawing reads the resolved pair, which is what
makes a refolded arc draw between two lanes that exist.

**D6 — A performed arc changes the routable set at its authored end; a late-but-in-window release needs no
retroactive repair.** `lanes.ts` accumulates `performed ∧ settledMs <= t` (`liveAtTime`, `:443`–`:451`), so
recording `performed` at any time makes the lane have been open or closed *since its authored end* with no
mutation of history. What that costs is the opposite: a note that spawned between the settle instant and a
late release was routed against the pre-settlement set, and must **keep** it (§4.4). Pinning is therefore
not an optimisation here — it is the thing that makes a late release legal. See **D7**.

**D7 — Re-resolution is pinned, and triggered by the two instants that can change routing.** The session
resolves notes with `resolveSpawnLanes` and then applies D5's refold to each arc's end. A re-resolve
recomputes a note **only when `note.timeMs - travelMs > songTimeMs`** — the note has not spawned — and
copies every other instance through untouched. The re-resolve runs on:

- a `performed` flip in `input` (the release), and
- a frame that crosses a *performed* arc's `settledMs` in `advanceTo`;

both computed from the arc list rather than by comparing resolved arrays each frame, so the cost is bounded
by the number of arcs (1–4 per chart) and not by the length of the song. An arc finalised as a Miss changes
nothing — it never settled, so there is nothing to undo (`lanes.ts`'s own claim at `:493`–`:495`), and the
unspawned notes were already folded without it.

**D8 — A lane change expires at its *end*, and the expiry scan's early break must survive that.** A lane
change is judged at `endTimeMs`, which is up to two bars after its head (§4.1) — so anchoring its expiry at
`timeMs` would auto-miss every arc while the player is still tracing it. The expiry anchor becomes
per-type: `endTimeMs` for `laneChange`, `timeMs` for everything else (a hold's head is judged at its head,
so `timeMs` stays right for it). `advanceTo`'s early break (`session.ts:1144`–`:1153`, which stops at the
first note not yet expired and relies on expiry being monotone in `timeMs`) stays **sound** under the new
anchor, and this is the one piece of arithmetic worth stating outright: a later note has
`timeMs' >= timeMs`, and its expiry is `timeMs' + offset` or `endTimeMs' + offset >= timeMs' + offset >=
timeMs + offset`. So if the current note has *not* expired by the conservative bound `timeMs + offset`, no
later note has either, and breaking is correct. The break condition stays on the conservative bound; only
the `due.push` uses the real anchor.

**D9 — `npm test` green means "no new failures".** Three committed-chart readers are red at this base and
are phase 5's (measured above). Phase 3's bar is: the same three failing tests, by name, and every other
test green — plus `typecheck` clean. Un-reddening them means re-authoring committed charts, which is phase
5's mandate and out of this phase's scope. If the person wants the literal bar, that is open question 1.

**D10 — The rename is phase 3's, the document's is phase 6's.** `SLIDE_*` → `LANE_CHANGE_*` in `tuning.ts`
is this phase's, because §4.2 names those three thresholds as what the new judgement measures against.
`docs/gameplay-tuning.md` §7's table still names `SLIDE_*` afterwards; §9 of the description assigns that
rename to phase 6, and `doc:check` reads table *cells* for placeholders and rungs, not constant names, so
the gate is unaffected. The staleness window is deliberate and recorded here rather than fixed early.

**D11 — The v2 bridge stays; only the swipe goes.** `notesForLaneHistory`/`laneSetHistoryOf`/`lanesAt`/
`laneSetForCount` have a second caller that is not the reducer — `song.ts:333` resolves a chart against its
opening set before any run exists, and `resolveSong` still accepts the optional `rowHistory` argument. Phase
3 removes the swipe from the input path (the description's actual instruction); retiring the bridge is
phase 6's sweep. `RowChange` (`types.ts:82`) likewise stays for `song.ts`, with its comment left alone
until phase 6.

## Milestones

### 1. The three renamed thresholds, and `judgement.ts`'s lane-change release rule

Rename `SLIDE_MIN_SPEED_PX_PER_S` → `LANE_CHANGE_MIN_SPEED_PX_PER_S` (250),
`SLIDE_MIN_DURATION_MS` → `LANE_CHANGE_MIN_DURATION_MS` (60), `SLIDE_MAX_BACKTRACK_PX` →
`LANE_CHANGE_MAX_BACKTRACK_PX` (6) in `tuning.ts`, values unchanged, with the comments re-pointed from the
retired slide to the lane change and `GESTURE_TRAIL_MS`'s "well over `SLIDE_MIN_DURATION_MS`" reference
updated. Then the gesture itself in `judgement.ts`: add `laneChange` to the press-only branch of
`typeRuleRejection` (a `move` must not open an arc — reuse `needs-press`), add the arc's chord axis
alongside `acceptanceAxis`'s flick branch, and add `laneChangeRelease` per D1 — the tier from the release
delta against `note.endTimeMs`, `performed` from tier + end-ring + real travel, and a
`LaneChangeRejection` member set (`'no-travel'`, `'end-ring-missed'`, `'outside-window'`) so the
diagnostics overlay can tell the three failures apart the way it already distinguishes flick rejections.
`judgement.test.ts` gains: a press-and-release with no travel failing (the exit bar's "press-with-no-travel
failing"); a release inside the Bad window grading from the *release* delta (an early release is `bad`, not
`perfect`); a release outside the Bad window returning `miss` **and** `performed: false`; a release inside
the window but off the end ring; each of the three thresholds at its boundary, and `judgement.test.ts:822`'s
`GESTURE_TRAIL_MS` assertion renamed with them.

**Files:** lyra/src/game/tuning.ts, lyra/src/game/judgement.ts, lyra/src/game/judgement.test.ts
**Tier:** none

### 2. The session's lane state: the opening set, `travelMs`, the lane model — and the swipe's removal

Replace the count history with the model and delete the free-standing swipe in one milestone, because the
swipe's only purpose is appending to the history being deleted; splitting them would leave a reducer that
records a history nothing reads. In `session.ts`: `SessionConfig` loses `rowTimeline` and gains
`openingLanes` + `travelMs` (D2); `GameplayState` loses `rowHistory`/`claimedRowChanges` and gains
`laneModel` (D3); `start` builds the model with `laneModelFrom` (D4) and resolves through
`resolveSpawnLanes` plus D5's refold of each arc's end; `restart` carries the new fields; `foldNotes` goes;
`input` loses the `rowSwipe` branch and the no-claim path returns the state unchanged (`session.ts:820`–
`:822`); `rowSwipe`, `pendingRowChange`, `classifyRowSwipe` and their imports are deleted. `liveLanesOf`,
`rowCount` and `activeLaneIndicesFor` are re-derived from `laneStatesAt` — `rowCount` counting the **drawn**
lanes (open **or** in flux, §3.1) and `activeLaneIndicesFor` listing the same set. In `lanes.ts`: delete the
whole fenced swipe section (`:1036`–`:1216`) and add `laneModelFrom`. In `app/game.tsx:739`: pass
`openingLanes: laneSetOf(song.chart.lanes)` and `travelMs: song.travelMs` instead of `rowTimeline`, and
rewrite the comment at `:718`–`:724` that describes the count as lossy. In `scripts/validate-charts.ts`:
delete the `ROW_SWIPE_WINDOW_MS` import (`:86`) and the equality cross-check (`:1099`–`:1106`) that the
constant exists for — otherwise `--self-test` fails on a symbol that no longer exists. In the tests:
`lanes.test.ts`'s "the interim row swipe moved verbatim (D5)" section goes, and `session.test.ts`'s "Rows —
the up/down slide" section is replaced by the state-shape claims that carry over — a run opens in the
header's lane set, a run with no arcs folds nothing, `restart` re-seeds from the chart, and two runs with
the same performed set hold byte-identical notes.

**Files:** lyra/src/game/session.ts, lyra/src/game/lanes.ts, lyra/src/game/session.test.ts, lyra/src/game/lanes.test.ts, lyra/app/game.tsx, lyra/scripts/validate-charts.ts
**Tier:** none

### 3. The gesture in the reducer: claim the head, judge the release, settle at the authored instant, pin what is in flight

The milestone the exit bar is mostly about. Add `openLaneChanges: Record<number, OpenLaneChange>` to
`GameplayState` (note index → `{ pointerId, pressTimeMs }`; the press earns no judgement, so there is no
head tier to keep). In `input`: a claimed `laneChange` opens rather than resolves; an `up` from a pointer
that owns an open arc judges it with `laneChangeRelease` against the effective end target, records the
verdict with `resolveNote`, and flips `performed` on the model when the release performed it. **A pointer
with an open arc claims nothing else** — the same rule `holdPointers` already imposes on a held finger
(`session.ts:773`), and it is load-bearing here because a drag from one target to another crosses the
targets of whatever else is landing on the way. `releaseHold` becomes `releasePointer`, handling a hold and
an arc on the same release; `pause` resolves an open arc as a Miss (a pause is not a release, §4.5) and
`fail` drops the open arcs with the open holds. `advanceTo` gains D8's per-type expiry anchor and D7's
re-resolve trigger. `resolveNote`'s diagnostics delta gains an explicit anchor so an arc's
`lastJudgedTiming.deltaMs` is release-against-authored-end rather than release-against-head, with the
hold's press anchor and the tap's head anchor preserved. New `session.test.ts` cases, the exit bar's list
plus the ones this design forces:

- an early release inside the Bad window settles the lane **at the authored end**, not at the release: the
  live set is unchanged at `endTimeMs - 1` and changed at `endTimeMs`;
- a release outside the Bad window does not move the lane and is a **Miss**, costing what a tap Miss costs
  (one count, combo break, −8 health);
- a press with no real travel fails: no movement, and a Miss;
- **in-flight pinning**: a note that spawned while the lane was in flux keeps the lane it was drawn on,
  unchanged by a settlement that arrives afterwards, while a note that has not spawned folds onto the new
  set;
- a missed opening arc folds the notes it would have opened the lane for, and two identical runs with the
  same miss hold byte-identical `notes`;
- an arc released inside the Bad window but *after* its authored end moves the lane and leaves the notes
  that spawned in the gap pinned (D6's case);
- a lane change is not auto-missed while it is being played (D8), and *is* auto-missed when nobody presses;
- a finger dragging an arc claims nothing else on the way across;
- a paused run settles an open arc as a Miss and resumes with no arc open.

**Files:** lyra/src/game/session.ts, lyra/src/game/session.test.ts, lyra/src/game/lanes.ts, lyra/src/game/judgement.ts
**Tier:** none
**Depends-on:** 1, 2

### 4. The ghost target's lifetime, and the lane that outlives its own closing

The engine-side half of §4.4 and §6, which the exit bar names as its own case and which phase 4 needs
handed to it rather than guessed. Add a session derivation — `laneTargetStates(state)` returning, per lane,
`'solid' | 'ghost' | 'hidden'` — with the three rules kept distinct because they run on three different
clocks:

- an **open** lane is solid;
- an **opening** arc's `toLane` is a ghost from the arc's spawn (`timeMs - travelMs`) until the arc is
  performed, becomes **solid at the release** (§6: "The target becomes solid at the release") and is
  **hidden** once a Miss is final — while the lane itself only *settles* at the authored end, so solidity
  and liveness are two instants and the tests pin both;
- a **closing** arc's lane and any **closed** lane stays solid while an unjudged, already-spawned note is
  still in flight on it, and goes hidden when the last one lands (§4.4: "Their target stays drawn until the
  last of them lands; then the lane's target disappears").

Cases: the ghost appears at spawn and not before; it is a ghost through the head; it is solid after a
performing release even though the lane has not settled yet; it is hidden after an unperformed arc's
window closes; a closed lane keeps a solid target while an in-flight note remains and loses it when that
note is judged.

**Files:** lyra/src/game/session.ts, lyra/src/game/session.test.ts
**Tier:** none
**Depends-on:** 2, 3

## Tests and verification

Run from `lyra/`, after `npm install` (node_modules is absent in a fresh worktree and ignored by git).

| Step | Command | Bar |
|---|---|---|
| Install | `npm install` | completes; ~539 packages |
| Compile the whole tree | `npm run typecheck` | **clean** — covers `**/*.ts` and `**/*.tsx`, tests included, which is what catches the removed session fields at every call site |
| The new judgement rules | `npx tsx --test "src/game/judgement.test.ts"` | green |
| The reducer | `npx tsx --test "src/game/session.test.ts"` | green, **including the three committed-chart failures**: see the note below |
| The lane model | `npx tsx --test "src/game/lanes.test.ts"` | green — the swipe section is gone, the fold/state/refold/spawn sections are untouched |
| The whole suite | `npm test` | **1969 − (swipe tests removed) + (new tests) tests, and exactly 3 failures** — the three named at `session.test.ts:1019`, `session.test.ts:1141`, `song.test.ts:124`, and no new one |
| The validator's refusals | `npx tsx scripts/validate-charts.ts --self-test` | green — **17 cases** after milestone 2 removes the `ROW_SWIPE_WINDOW_MS` cross-check from today's 18, with every other case intact |
| Palette, telemetry, deps, bundle | `npm run palette:check && npm run telemetry:check && npm run deps:check && npm run bundle:check` | green, as today |
| The tuning doc gate | `npm run doc:check` | **the same one pre-existing finding**, and nothing new |

`session.test.ts`'s three failures are **inside `npm test`, not outside it** — `npx tsx --test
"src/game/session.test.ts"` will report failure too, because two of the three live in that file. The honest
way to read those rows: run the file, confirm the *only* failures are the two named tests, and record their
names in the milestone report. Phase 3 must not "fix" them by re-authoring charts (D9, open question 1).

Not gates for this phase: `npm run charts:check` and `npm run charts:expand:check` are red at this base
(0/16, committed charts still v2) and stay red until phase 5. `--self-test` is the runnable part of
`charts:check` here.

Two assertions worth carrying because they are cheap and they pin decisions rather than implementations:
`resolveSpawnLanes` is still the only spawn-time fold and `notesForLaneHistory` is still the only play-time
one (a grep, in the idiom `diagnostics.test.ts:775` uses); and a `laneChange` whose authored endpoints lie
outside the opening set still resolves — `refoldChange` repairs it, which is what keeps a hand-built
fixture from crashing a run that a validated chart cannot produce.

## What this phase deliberately leaves stale or red

Recorded so the Build turn does not "fix" it by pulling later phases forward.

1. **The three committed-chart tests stay red** (D9). They are phase 5's; un-reddening them is a chart
   re-authoring, not an engine change.
2. **`session.test.ts:1110`'s flawless-run fixture plays a lane change as a single press.** After this
   phase that gesture no longer performs an arc, so when phase 5 restores the test the lane-change branch
   needs a press-and-release pair. The comment there already says so; it stays red until phase 5 regardless.
3. **`docs/gameplay-tuning.md` §7 still names `SLIDE_*`** (D10). Phase 6's sweep.
4. **`PLAYFIELD`'s prefix slice is now reachable-and-wrong.** `Playfield.tsx:227` draws
   `layout.lanes.slice(0, rowCount)`, which was correct only while every live set was a prefix of
   `LANE_ORDER`. Phase 3 makes arbitrary sets reachable — an arc closing `upperLeft` while opening `left`
   gives a count of four and draws `upperLeft` where `left` now is. This is a picture bug, not a judgement
   bug (the judge tests touches against `state.notes[i].target`, which is right), and replacing the count
   with the set is phase 4's, per phase 1's plan ("`rowCount` remains in `session.ts` and `game.tsx` (phase
   4's)"). It is called out as open question 3 rather than fixed here.
5. **`tools/validate-charts/fold.mjs` and `budget.mjs`'s `ROW_CHANGE_MIN_SPACING_MS` are untouched.** The
   spacing rule loses its cross-check partner in milestone 2, and phase 5's `LANE_POLICY` replaces it with a
   bar-based rule (§8).

## Risks and edge cases

1. **A late release settling retroactively is the phase's sharpest edge.** `performed` can become true after
   the instant it applies to (D6). Without pinning, a note that spawned in the gap would jump lanes mid
   flight — visibly, and with its judgement already filed against the old target. Pinning is what makes the
   late case legal, which is why the exit bar names it and why this plan tests the gap case explicitly. If
   the person prefers the stricter reading — an arc released after its authored end never moves the lane —
   that is D6's alternative and open question 2.
2. **The expiry scan's early break is an invariant, not an optimisation to shrug at.** D8's argument is
   that the conservative bound keeps the break sound under a per-type anchor. A build turn that instead
   anchors the break on each note's real expiry reintroduces a scan that misses an expired note behind a
   live arc — a silent Miss that never happens, which is the worst shape of bug because the card still adds
   up (`result()`'s invariant holds either way). The two tests to write for it: an arc with a long duration
   and an ordinary note behind it, and a run where nothing is due (the break must still fire).
3. **`laneStatesAt` recomputes the derived model on every call**, and `routableLanesAt` per note inside
   `resolveSpawnLanes` — so one re-resolve is O(notes × arcs²). With 1–4 arcs and ~200 notes that is
   nothing, and a re-resolve happens at most a handful of times a run. It would not be acceptable per frame;
   `rowCount`/`laneTargetStates` call it once per frame, which is why milestone 4's derivation must call it
   **once** and read the map, not once per lane.
4. **Overlapping arcs are outside the model's power.** `deriveChanges` skips a previous arc that has not
   settled by the current head (`lanes.ts:424`–`:427`), so two arcs whose windows overlap contribute
   nothing to each other's intended set. Validated charts cannot hit it (§7's spacing is four bars against a
   two-bar maximum duration), and the plan does not paper over it: a hand-built fixture with overlapping
   arcs gets the documented single-sweep reading.
5. **Two pointers on the same arc.** `openLaneChanges` is keyed by note index and the pointer busy-check is
   keyed by pointer, both following `openHolds`/`holdPointers` exactly — so a second finger cannot take over
   an arc, and the first finger's release still resolves it. The existing two-pointer hold tests
   (`session.test.ts:648`–`:692`) are the template.
6. **`resolveChange`'s start/end split (D5) is a meaning change to `NoteInstance.toLane`.** Anything that
   still reads `toLane` as "authored" after this phase reads a refolded value. In-tree the only readers are
   `lanes.ts`'s own copy-through and the tests; phase 4's drawing wants the refolded pair anyway. The
   documented meaning in `types.ts:168`–`:170` must be rewritten in milestone 2, or the next reader is
   misled by a comment that used to be true.
7. **Deleting `ROW_SWIPE_WINDOW_MS` reaches into `validate-charts.ts`.** That constant exists in `lanes.ts`
   solely because the validator imported it (phase 1's D5 records this), so removing the swipe without
   touching the validator breaks `charts:check --self-test` — the one chart-side gate this phase can still
   run. Milestone 2 carries the two-line validator edit for that reason and no more.

## Open questions for you

1. **The exit bar against the measured base.** `npm test` is 1966/1969 at `230b063`, and the three failures
   are phase 2's deliberate debt for phase 5 (D9). This plan reads "`npm test` green" as "the same three
   failures, no new ones". The alternatives are (a) accept that reading, (b) let phase 3 also re-author
   enough of one committed chart to un-red them — which is phase 5's work and would swallow this phase, or
   (c) record the three as expected-red in a skip so `npm test` exits zero, which trades an honest red for a
   green that hides a debt. (a) is what the plan assumes.
2. **A release that lands after the authored end (D6).** The plan takes the reading that a release inside the
   Bad window always moves the lane, and that notes spawned in between stay pinned. The stricter reading —
   the release must arrive by the authored end, or the arc is a Miss — is one comparison and changes the
   test list. Which is the intended mechanic?
3. **`Playfield`'s prefix slice.** Phase 3 makes non-prefix live sets reachable, so the drawn lanes can name
   the wrong rails until phase 4 passes the set instead of the count. Fix it now (a small `Playfield.tsx` +
   `app/game.tsx` + `playfield.test.ts` change that the description assigns to phase 4), or ship the
   discrepancy recorded and let phase 4 close it? The plan defaults to the latter.
4. **The v2 count bridge (D11).** Keep `notesForLaneHistory`/`laneSetHistoryOf`/`lanesAt`/`laneSetForCount`
   and `resolveSong`'s optional `rowHistory` argument for `song.ts`'s load-time resolution, or retire them
   now that the reducer no longer uses them? Keeping them means `lanes.test.ts` keeps two suites phase 6
   would then delete; retiring them means `song.ts` grows a lane-model argument this phase does not ask for.
5. **`charts:check --self-test`'s `ROW_SWIPE_WINDOW_MS` cross-check.** Milestone 2 deletes it along with the
   constant it compares against. `budget.mjs`'s `ROW_CHANGE_MIN_SPACING_MS` then has no partner until phase
   5's `LANE_POLICY` supplies a bar-based rule — confirm that gap is acceptable, or keep the constant alive
   as a deprecated alias until then.
6. **Check tiers.** This repository declares none, so every milestone above is `**Tier:** none` and
   `run_checks` refuses every call. If you want the harness to gate this phase, create `.agent/checks.json`
   with tiers for `typecheck`, `test` and `charts:self-test` before the build starts; the plan works either
   way, and the commands in "Tests and verification" are what the build turn's record should carry instead.
