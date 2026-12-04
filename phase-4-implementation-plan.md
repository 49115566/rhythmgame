# Phase 4 — Rendering and art

## What this phase is

The approved description (`project-description.md`, "Phases", phase 4) gives this phase six jobs in
one paragraph:

> The hold's progress fill on the body. The lane-change arc: the quadratic Bézier of §6 with its
> progress fill, the head marker, and the ghost endpoint (target plus faint ray) that solidifies at
> the release. The atlas's third column becomes the lane-change marker in place, in
> `tools/artgen/atlas.mjs` and `tools/artgen/palettes.mjs`, for all four skins. `layout.ts`'s
> rotation/offset table and `Playfield.tsx` follow the rename; `cues.ts` gives the lane change the
> slide's feedback slot.
>
> *Exit bar:* `assets:check` regenerates and matches; the playfield and rotation tests are rewritten
> for the new vocabulary; the hold-fill geometry has a unit test; `typecheck` and `npm test` green.

Read as a list:

1. **The hold's body gains a progress fill** that advances with song time and reaches the tail
   exactly when the note is satisfied (§6).
2. **The lane-change arc is drawn** — a quadratic Bézier between the two targets, control point at
   the chord midpoint displaced 0.25 × chord toward the playfield centre, with a progress fill along
   it (§6, §12).
3. **The arc's head marker** — the lane-change sprite, at the head.
4. **The ghost endpoint** — the destination target plus a faint ray to it, solid at the release.
   The *engine* half of this already exists and is handed over: `session.ts#laneTargetStates`
   (phase 3 milestone 4) returns `solid | ghost | hidden` per lane and has **no consumer outside its
   own tests** today. This phase is where it starts being drawn.
5. **The atlas's third column is redrawn in place** as the lane-change marker, four skins, no atlas
   geometry moving: `tools/artgen/atlas.mjs` and `tools/artgen/palettes.mjs`.
6. **The vocabulary reaches the two files that were waiting on it** — `layout.ts`'s rotation/offset
   table (the 90° quarter turn for the old vertical chevron chain goes with the chevron), and
   `Playfield.tsx`, which follows the lane model phases 1–3 built. `cues.ts` states that the lane
   change holds the light-impact slot, on the release.

Not in this phase: the sixteen re-authored charts and `LANE_POLICY` (phase 5), the vocabulary sweep
through `lyra/src`, `lyra/scripts`, `tools/` and the docs listed in §9 (phase 6), the on-device
checklist and the `charts:check` report (phase 7). In particular **`lyra/docs/asset-pipeline.md` is
phase 6's** even though it is the document that describes this phase's atlas — §9 assigns it, and
half-editing it here puts a doc edit in a phase that cannot check it.

The phase ends with something the build has never had: a picture of the *lane model*. Today a lane
change is invisible until it settles, and `Playfield` draws lanes as a **prefix** of
`layout.lanes` — an assumption phase 3 made reachable-and-wrong and deliberately left standing
(`Playfield.tsx:225–231`, `session.ts:1640–1651`, and phase 3's plan, "What this phase deliberately
leaves stale or red", item 4).

## Repository state, verified at `3f5dd97`

Measured in this worktree, not assumed.

| Gate | State at HEAD | Command |
|---|---|---|
| `typecheck` | **clean** | `npm run typecheck` |
| `npm test` | **2001 tests, 1998 pass, 3 fail** | `npx tsx --test --test-reporter=tap "src/**/*.test.ts"` |
| `assets:check` | green — 49 steps, 0 mismatches (≈237 s here) | `npm run assets:check` |
| `palette:check` | green — 4 songs × glow/wash | `npm run palette:check` |
| `telemetry:check` | green | `npm run telemetry:check` |
| `deps:check` | green — 24 modules, 0 mismatches | `npm run deps:check` |
| `bundle:check` | green — 11 JSON modules inlined | `npm run bundle:check` |
| `doc:check` | **red, 1 finding** — §9 rung "not chosen" (pre-existing, §9 of the description) | `npm run doc:check` |
| `charts:check` | **red, 0/16** — committed charts are still v2 | `npm run charts:check` |
| `charts:check --self-test` | green, 17 cases | `npx tsx scripts/validate-charts.ts --self-test` |

**The three failures are phase 5's, by name**, and the exit bar's "`npm test` green" cannot be read
literally at this base:

1. `src/game/session.test.ts` — "a flawless run through mapping.ts samples clears the authored Expert chart"
2. `src/game/session.test.ts` — "the real Expert chart: a failure stops counting at the note that ended it"
3. `src/game/song.test.ts` — "all sixteen committed charts ship offsetMs 0, and resolve identically either way"

All three read a committed schema-v2 chart through `parseChart`. Un-reddening them is a chart
re-authoring, which is phase 5's mandate. This phase's bar is therefore **the same three
failures, by name, and every other test green** — see D8 and open question 1.

`node_modules/` is absent in a fresh worktree; `npm install` from `lyra/` installs 539 packages in
about 45 s here. `.agent/checks.json` does not exist, so the project declares **no check tiers** and
every milestone below is `**Tier:** none`; the verification is the "Tests and verification" section,
run by hand.

### The surfaces this phase changes, read rather than remembered

- `lyra/src/render/layout.ts` (≈950 lines) — the Node-importable drawing arithmetic, and the only
  module allowed to decide a number. Relevant exports: `NOTE_CELL_DESIGN_PX = 112`,
  `spriteRotationOffsetDeg` (`:259`, `type === 'laneChange' ? 90 : 0`), `spriteRotationDeg`/`Rad`,
  `holdBodyLengthPx`, `holdPieces`, `holdPieceScale`, `holdBodyGeometry`, `holdNaturalBandPx`,
  `CULL_MAX_PROGRESS = 1.14`, `LANE_RAY_OPACITY = 0.28`, `RAIL_*`, `railSpan`, `bracketArc`,
  `spriteBoundsAt`, `rectInsideCanvas`. Its header states the rule this phase has to keep obeying:
  the module imports `@/design/canvas`, `@/game/geometry` and `@/assets/types` **only** — no React,
  no React Native, no Skia — because `playfield.test.ts` imports it under `node --test`.
- `lyra/src/render/Playfield.tsx` (473 lines) — `memo`d static art: background `Image`, brightness
  `Rect`, playfield `RoundedRect`, `liveLanes.map(<LaneRail>)` from
  `layout.lanes.slice(0, rowCount)` (`:233`), the diamond, `diamondVertexTicks`, a `liveLanes.map`
  of ring + `bracketArc` at `targetRingRadius('tap')`, and the break rim at
  `targetRingRadius('break')`. `PlayfieldProps.rowCount` (`:172`) is the prop phase 3 handed over.
- `lyra/src/render/NoteSprite.tsx` (391 lines) — one sprite per note; `rotationRad` at `:164` is
  `spriteRotationRad(note.type, laneAngleDeg(note.geometry))` for every non-break type;
  `holdBodyFor` (`:297`) builds `holdBodyGeometry` from the note's duration; `HoldBody` (`:335`)
  draws tail, band, head; `HoldPiece` (`:368`) draws one clipped, stretched piece;
  `FrameImage`/`sheetImageRect`/`frameBox` (`:247`–`:284`) are the private "one cell out of the
  sheet" primitive the arc's head marker also needs.
- `lyra/src/render/playfield.test.ts` (1330 lines) — the rotation test asserting
  `spriteRotationDeg('laneChange', angle) === angle + 90` (`:454`), the travelling-sprite sweep over
  ×3 canvas widths × every lane × every skin × every type × 102 progress values (`:534`), the
  break's exclusion from that sweep with its reasoning (`:576`–`:600`), and the **scope guard**
  (`:1255`–`:1320`) that fails if `Playfield.tsx` or `songPalette.ts` so much as mentions
  `songTime`, `Judgement`, `diagnostics`, `useDerivedValue`, `useFrameCallback`, `useSongClock` or
  `Clock`, or imports `@/game/session`, `@/game/clock`, `@/game/useSongClock`, `@/game/diagnostics`
  or `@/game/judgement` — **type-only imports included**.
- `lyra/src/render/memoBoundaries.test.ts` — asserts `Playfield` and `Hud` are exported through
  `memo` and that the `<Hud …>` element in `app/game.tsx` passes callbacks by identity. It does
  **not** scan `<Playfield …>`, and it cannot see a defeated memo caused by data props.
- `lyra/src/game/session.ts` (2007 lines) — `rowCount` (`:1652`), `activeLaneIndicesFor` (`:1665`),
  `laneTargetStates` (`:1791`) with `LaneTargetState`/`LaneTargetStates` (`:1683`, `:1686`), the
  private `endTargetFor` (`:1262`), `plannedArcs`, `refoldChange`, `openLaneChanges`,
  `hasSpawned`/`hasLanded`. `rowCount` has exactly one production consumer, `app/game.tsx:2045`.
- `lyra/app/game.tsx` (2543 lines) — `<Playfield background brightness layout rowCount palette />`
  (`:2036`–`:2047`), `<NoteLayer>` beside `<EffectsLayer>` inside one `<Group transform>` (`:2050`–
  `:2067`), `layout = useMemo(() => gameplayLayout(metrics.canvas.width), [metrics.canvas.width])`.
- `lyra/src/assets/types.ts` — `NOTE_TYPES = ['tap','flick','laneChange','hold','break']` (already
  v3), `SKIN_IDS`; `AtlasFrame`/`NineSlice`.
- `lyra/src/assets/atlas.ts` — validates the committed frame map at module load and exposes
  `frameFor(skin, type)`; `ATLAS_MAP` carries `cellSize: 256`, `columns: 5`, `rows: 4`.
- `lyra/assets/img/atlas/note-skins.json` — 4 skins × 5 frames; the third column is keyed
  `laneChange` since phase 2 and still measures the **slide's** chevron ink: default 80×177 at
  (600,27), primary 214×80 at (538,344), pastel 46×186 at (617,547), tropical 225×220 at (512,799).
- `tools/artgen/atlas.mjs` (1038 lines) — `SILHOUETTES` (`:480`) maps `laneChange` to
  `defaultSlide`/`primarySlide`/`pastelSlide`/`tropicalSlide`; its comment at `:475`–`:478` says so
  outright: *"phase 4 replaces the drawing with the arc. So the pixels here are deliberately the old
  slide's"*. Floors: `MIN_CELL_INK = 0.02`, `MIN_SKIN_SILHOUETTE_RMSE = 0.12`,
  `MIN_SKIN_HUE_DISTANCE = 0.06`, `MAX_STRETCH_BAND_SPREAD = 0.02` (holds only).
- `tools/artgen/palettes.mjs` (492 lines) — `NOTE_TYPES` (unchanged), and per skin
  `laneChange: { chevron, terminal }` at `:105`, `:126`, `:163`, `:181`. Nothing else in the
  repository reads those two keys: `check-palette-sync.mjs` compares **song** `glow`/`wash` only.
- `lyra/src/feedback/cues.ts` — `HAPTIC_NOTE_TYPES` is already the v3 tuple (`:111`) and
  `hapticCueForNote` already falls through `laneChange` to `tapHit`; the comment at `:143`–`:147`
  still says the release cue is "phase 3's to judge … the fallthrough is what it gets until then".
  Phase 3 has landed. `cues.test.ts:246`–`:249` carries the same sentence.
- `lyra/assets/review/review.json` — the committed review packet records the atlas's byte count,
  dimensions **and `sha256Prefix`**. A regenerated atlas makes this file stale, and no npm script
  runs `--review-check`, so the staleness is silent.

### Measured, and load-bearing for the decisions below

**The atlas's third column today** (`meanHue`/`inkCoverage` over each committed frame) and the
distinctness margins the new art has to clear:

| skin | third-column frame | mean hue | ink coverage |
|---|---|---|---|
| default | 80 × 177 | 0.114 | 0.464 |
| primary | 214 × 80 | 0.748 | 0.538 |
| pastel | 46 × 186 | 0.917 | 0.674 |
| tropical | 225 × 220 | 0.486 | 0.242 |

Worst pair over the four skins, per column, against the floors (shape 0.12, hue Δ 0.06):

| column | worst silhouette RMSE | worst hue Δ |
|---|---|---|
| tap | 0.574 (default/pastel) | 0.149 |
| flick | 0.474 (primary/pastel) | 0.098 |
| **laneChange** | **0.591 (default/pastel)** | **0.170 (primary/pastel)** |
| hold | 0.153 (default/primary) | 0.109 |
| break | 0.490 (default/tropical) | 0.117 |

So the third column has wide margins on both floors, and the sparsest cell in it (tropical, 0.242)
is 12× the cell-ink floor. Redrawing it is the *cheapest* column to change and the one with the most
room — which is why §6 can say "replaced in place" without a footnote.

**The arc's placement.** Swept over every same-side ordered lane pair at 1600, 2027, 2166 and 2600
canvas widths, with the control point at midpoint + 0.25 × chord toward `layout.centre`:

| canvas width | playfield | worst margin inside the playfield | worst clearance from the break rim (r = 170) |
|---|---|---|---|
| 1600 | 48,140 1504×680 | 80.3 px | 339.4 px |
| 2027 | 61,140 1905×680 | 80.0 px | 493.4 px |
| 2166 | 65,140 2036×680 | 80.1 px | 543.1 px |
| 2600 | 78,140 2444×680 | 80.1 px | 699.0 px |

The 0.25-chord bow never leaves the playfield, never comes within 339 px of the break rim, and its
worst margin *is* the target ring radius — because the endpoints are the targets and the bow pulls
inward. That is why the arc needs no clamping and no collision rule, and it is worth a test rather
than a paragraph.

**Hold body lengths at 168 bpm** (`travelMs = travelMsFor(11) = 1454.55`, corner lane 524.9 px at
1600 / 643.8 px at 2027):

| duration | body at 1600 | in lanes | past the spawn point |
|---|---|---|---|
| half bar — 714 ms | 257.8 px | 0.49 | −267.2 px (inside) |
| one bar — 1429 ms | 515.6 px | 0.98 | −9.4 px (just inside) |
| two bars — 2857 ms | 1031.1 px | 1.96 | **+506.2 px (outside)** |

A two-bar hold's tail is drawn 506 px behind the spawn point at the reference width, i.e. off the
top of the canvas. No committed hold is that long today (all are 200–858 ms), so this phase cannot
see the clipping; §7's re-authoring makes it reachable and phase 5 is where it becomes a chart
question. Recorded here so the fill arithmetic is written to survive durations it has not seen, and
so phase 5's author knows before it writes a two-bar hold.

## Decisions this plan takes

The phase's paragraph does not settle these, and a Build turn must not invent them differently.
Each says what it decides, why, and what would fail without it.

**D1 — The arc's arithmetic and the marker's angle live in `layout.ts`; the drawing lives in a new
sibling component.** `layout.ts` is the only module in this repository that may decide a design-px
number and be read by a Node test (`playfield.test.ts` imports it; `Playfield.tsx` cannot be
imported at all). So §6's curve, its fill fraction, and the marker's rotation are functions there,
and `playfield.test.ts` is where they are asserted. The hold's fill is the same split — the exit bar
asks for "the hold-fill geometry has a unit test", which is only possible in that module.

**D2 — The marker is drawn pointing `+x`, so its rotation is the chord's angle and the offset table
goes to zero.** Today `spriteRotationOffsetDeg('laneChange') === 90` because the committed art is a
chevron chain marching `−y` (`layout.ts:245`–`:257` says so, and `spriteBoundsAt`'s sweep is written
against it). The new marker's *meaning* is "travel from this target to that one", so the fact that
describes its orientation is the **chord's** angle, not the start lane's — `laneAngleDeg` has
nothing to do with it once the note stops travelling down a lane. Decided:

- the art is drawn with its direction along **+x**, stated in `atlas.mjs`'s header as the flick's
  `−x` convention is;
- `layout.ts` gains `laneChangeRotationDeg(from: Point, to: Point): number` — `atan2` of the chord,
  in degrees;
- `spriteRotationOffsetDeg` returns `0` for every type, and its doc says plainly that the table now
  has no non-zero entry, keeping the two facts it used to carry where each belongs (the flick's zero
  was always "the art points inward and the lane angle already aims it"; the lane change's quarter
  turn was a fact about chevrons that no longer exist).

The property that replaces v2's `slideDir` mirror is **antisymmetry**: swapping the endpoints turns
the marker by 180°. That is testable and it is the whole of "the arc has a direction".

**D3 — `LaneTargetState` moves to `geometry.ts`; `session.ts` keeps the derivation and re-exports
the types.** The scope guard in `playfield.test.ts` forbids `Playfield.tsx` from importing
`@/game/session` — *including* a type-only import, deliberately, because the point is that the
static surface's dependency graph has no route to the session. But phase 3 put `LaneTargetState` in
`session.ts`, and this phase is the one that starts drawing it. Three options and one decision:

- relaxing the guard's import list — rejected; that guard is the reason `Playfield` stayed static
  through phase 9's overload fix, and a guard loosened to let one type through is a guard that will
  be loosened again;
- `Playfield` taking loose strings and casting — rejected; it makes the vocabulary unchecked at the
  exact seam the phase is about;
- **moving `LaneTargetState`/`LaneTargetStates` into `geometry.ts`**, which both sides already
  import, and re-exporting them from `session.ts` so `session.test.ts`'s imports and the reducer's
  own use are untouched. Chosen. `geometry.ts`'s header is "the layout contract"; what a lane's
  target is *doing* belongs with what a lane *is*, one level out from `lanes.ts`'s
  `open | closed | inFlux` (which is a different question — phase 3's own comment insists on that,
  and this move keeps the two apart in two modules rather than in one).

**D4 — The picture is derived once per frame by the session and passed as **three** props, and the
route memoises it on a signature string.** `Playfield` keeps its `memo`. That is not cosmetic:
phase 9 removed a per-frame rebuild of six rails × three strokes, the diamond and the targets, and
`app/game.tsx` re-renders ~60 times a second because `songTimeMs` lives in the state object. Three
fresh arrays/objects per frame would defeat the shallow compare and re-introduce exactly that cost
— and `memoBoundaries.test.ts` could not see it, because it only checks the *callbacks*.

So:

- `session.ts` gains `laneSignatureOf(state): string` — one character per `LANE_ORDER` lane
  encoding its state and its target state, plus one character per planned arc encoding its
  lifecycle. Ten characters at most. Pure, O(notes), and cheap enough to run every frame
  (`rowCount` already runs one `laneStatesAt` per frame today, so this is the same order);
- `session.ts` gains `lanePictureOf(state)` returning `{ live, flux, targets, arcs, signature }`,
  computed from the same two derivations;
- `app/game.tsx` does `const picture = useMemo(() => lanePictureOf(state), [laneSignatureOf(state)])`
  and passes `liveLanes`, `fluxLanes`, `targets` to `Playfield` and `arcs` to the arc layer.

`rowCount` is **deleted**, not kept beside the set: §6 says "any HUD or debug readout of the row
count now reads the live-lane set", and there is no such readout in `DevOverlay` or `Hud` today — the
only consumer is the route's prop. Deleting it is what makes the phase's claim checkable (a grep),
and it is the edit phase 1's plan and phase 3's plan both assigned to phase 4.

**D5 — Rails and targets come from two different derivations, and `Playfield` iterates all six lanes
for targets.** This is phase 3 milestone 4's handoff, stated as a rule this phase must not flatten:

- **rails** follow the *drawn* set — `open` **or** `inFlux` (`activeLaneIndicesFor`'s membership) —
  because §3.1 says an in-flux lane is "still drawn and hittable if notes already in flight are
  heading for it";
- **targets** follow `laneTargetStates`, **over all six lanes**, because a `solid` target can exist
  on a lane whose rail has gone: §4.4's "their target stays drawn until the last of them lands".

A renderer that drew targets only for live lanes would drop §4.4's closing clause; a renderer that
drew rails from the target states would hide a lane a note is still flying at.

**D6 — The in-flux rail is the "faint ray", and it is one opacity, not a second line.** §6 asks for
"the ghost endpoint (target plus faint ray)". Reading the picture rather than the words: an opening
arc's destination lane is `inFlux` from the arc's spawn, so its rail is already being drawn by D5 —
what the player needs is to be told that this lane is *not yet theirs*, and the honest way to say it
is that the rail is faint. So:

- `layout.ts` gains `IN_FLUX_RAY_OPACITY = 0.4`, applied as a multiplier on `LANE_RAY_OPACITY` for
  a lane in `flux`, mirroring how `LANE_RAY_OPACITY` is applied once around the three bands and
  `RAIL_BAND_OPACITY` carries the weighting within them;
- the **destination target** is drawn from `targets`: `solid` → ring + bracket at today's
  opacities; `ghost` → the ring only, at `GHOST_TARGET_OPACITY`, and **no bracket** (a bracket says
  "this is a target you can hit", which is the one thing a ghost is not); `hidden` → nothing;
- the ghost becomes solid at the release and the *lane* only opens at the authored end — two
  instants, already modelled by `laneTargetStates`, and this phase draws both.

The alternative — a second, separate line drawn from the start target to the ghost target — is
rejected because it would double-draw on top of the faint rail and would be a new geometric object
with no other caller. Recorded as open question 2 in case the sentence meant something else.

> **SUPERSEDED — the arc unfurls.** The first sentence below ("the arc is stationary… endpoints are
> the two targets for its whole life") no longer describes the renderer. Play-testing found that a
> stationary arc gives no read on *when* either end is due: it is a complete picture, at full length,
> ~1.45 s early. `layout.ts#laneArcSpanAt` now moves both ends out of the playfield centre at note
> speed — the press end landing on `from` at `headMs`, the release end on `to` at `endMs` — and the
> marker rides the press end. The window (`[headMs − travelMs, endMs]`), the fill's 0 → 1 ramp over
> `[headMs, endMs]`, and "nothing is invented about what happens after the end" all still hold, and
> the stationary workaround in `playfield.test.ts`'s sweep was replaced by a sweep of the marker's
> whole journey. The rest of D7 is kept as the record of what was decided and why.

**D7 — The arc is stationary, spawns with the note, and is drawn until its authored end.** §6 says
"a drawn arc between the two targets", not a note travelling down a lane, so the arc's endpoints are
the two targets for its whole life. Its visibility window is `[headMs − travelMs, endMs]` — the
note's own travel window narrowed to the authored end — and its fill runs 0 → 1 over
`[headMs, endMs]`, the same shape as a hold's body satisfying at its tail. **Nothing is invented
about what happens after the end**: the ghost's solidity after the release, and its hiding after a
final Miss, are `laneTargetStates`' business, not the arc's. Consequence worth stating because it
removes work: the lane-change sprite is **not** in `playfield.test.ts`'s travelling sweep; like a
break, it is stationary at a target, and sweeping it down a lane would model a picture the renderer
cannot produce — the same class of test bug `:576`–`:600` already records for breaks.

**D8 — "`npm test` green" means "no new failures".** Three committed-chart readers are red at this
base and are phase 5's (measured above, named in "Repository state"). This phase's bar is those
three, by name, plus every other test green, plus `typecheck` clean. If the person wants the literal
bar, that is open question 1 — and it means re-authoring charts, which §7 gives to phase 5.

**D9 — The atlas is regenerated through the pipeline, and the review packet is refreshed by hand.**
`note-skins.json` and `note-skins.png` are declared outputs measured from the delivered PNG, so the
new rects are whatever the art actually draws — never predicted, never hand-edited. Three files
follow the PNG: `manifest.json` (hashes), `review/review.json` (byte count, dimensions,
`sha256Prefix`) and `review/review.md`. `--review` is a post-build step with no npm script wrapper,
so a build that forgets it leaves a stale packet that **nothing** in the gate set would catch
(`--review-check` is not wired, and `bundle:check` excludes review figures). It is therefore a
milestone step, not a note.

## Milestones

### 1. The atlas's third column: the lane-change marker, four skins, in place

Replace the four `*Slide` silhouettes in `tools/artgen/atlas.mjs` with four lane-change markers and
repoint `SILHOUETTES[*].laneChange`; change each skin's `laneChange` colour entry in
`tools/artgen/palettes.mjs` from `{ chevron, terminal }` to the marker's own two colours; update both
headers (the "slide → horizontal chevron run" row in `atlas.mjs`, the wireframe legend quote in
`palettes.mjs`) and delete the standing TODO at `atlas.mjs:475`–`:478`. The four markers must stay in
the four silhouette families the file's header names (Default geometric, Primary flat-primary,
Pastel round/organic, Tropical saturated/directional), be drawn pointing **+x** (D2), keep each
skin's third-column dominant hue near its current value (0.114 / 0.748 / 0.917 / 0.486) so both
distinctness floors keep their measured margin, and stay inside the cell — the column's own x range
is `[512, 768)`, and the widest current ink there is tropical's 225 px. Nothing else moves: the
column order, `NOTE_TYPES`, the hold's nine-slice insets, `HOLD_HEAD`, the cell grid and the frame
count are all untouched, and the PNG + `note-skins.json` + `manifest.json` +
`review/review.{json,md}` are regenerated with `node ../tools/build-assets.mjs --only
art/atlas/note-skins --review` (D9). The milestone's own checkable claim is the in-place one:
`assets:check` re-derives the committed sheet byte-for-byte, and every skin's `laneChange` frame
still lies inside the third cell.

**Files:** tools/artgen/atlas.mjs, tools/artgen/palettes.mjs, lyra/assets/img/atlas/note-skins.json, lyra/assets/manifest.json, lyra/assets/review/review.json, lyra/assets/review/review.md
**Tier:** none

### 2. The arc's geometry and the marker's angle in `layout.ts`; the quarter turn goes

`layout.ts` gains `ARC_BOW_FRACTION = 0.25` (§12's one fixed rule), `arcControlPoint(from, to,
toward)` — chord midpoint displaced perpendicular toward `toward` by `ARC_BOW_FRACTION × chord`,
with the sign resolved by the dot product against `toward − midpoint` rather than by a per-lane
table — `quadraticPointAt(p0, c, p1, t)`, `arcPath(p0, c, p1, segments)` and `arcProgressPath(p0, c,
p1, fraction, segments)` as polyline path strings in `bracketArc`'s idiom ("sixteen short lines are
indistinguishable from the arc at a 3 px stroke while being arithmetic a Node test can read; no arc
primitive is relied on"), `arcBounds` for the canvas assertion, `arcFillProgress(headMs, endMs,
songTimeMs)`, and `laneChangeRotationDeg(from, to)` (D2). `spriteRotationOffsetDeg` returns 0 for
every type with its doc rewritten; `spriteRotationDeg`'s composition is unchanged.
`playfield.test.ts`'s rotation test is rewritten for the new vocabulary — the `+90` assertion and its
"rotating `−y` by θ gives the lane's outward vector" derivation are replaced by: the marker's
rotation is the chord's angle; rotating the art's own `+x` by it lands on the chord's unit vector;
swapping the endpoints turns it by 180° (D2's antisymmetry); the flick's arrow still lands on
`−laneUnitOutward`; `spriteRotationOffsetDeg` is 0 for all five types. Plus the arc geometry's own
cases: the bow is 0.25 of the chord and points at the playfield centre for **every** same-side
ordered pair at 1600, 2027 and 2166; the curve at t=0 and t=1 is exactly the two targets; the
progress path at fraction 0 is the start point and at 1 the full arc; `arcFillProgress` clamps below
the head and above the end and is monotone between; a zero-length arc (`endMs === headMs`) returns 1
rather than dividing by zero; and — the measured table above, as a test — every arc stays inside the
playfield and clear of the break rim at all four widths. This is also the first milestone to gain a
`laneChange` case in `playfield.test.ts` that is **not** a travelling sprite (D7), so the sweep's
`type === 'break'` exclusion grows a documented sibling rather than being quietly reinterpreted.

**Files:** lyra/src/render/layout.ts, lyra/src/render/playfield.test.ts
**Tier:** none
**Depends-on:** 1

### 3. The hold's body progress fill

The exit bar's named unit test, and the drawing it proves. `layout.ts` gains
`holdFillSourcePx({ bodySourceLength, durationMs, headMs, endMs, songTimeMs })` — the fill's length
in the frame's **own source pixels** (like the body, so the perspective multiplier scales the whole
thing uniformly and the fill cannot creep relative to the head), clamped to `[0,
bodySourceLength]`, 0 before the head and exactly `bodySourceLength` at the tail. `NoteSprite.tsx`
draws it: inside `HoldBody`, between the band and the head, a fill `Rect` clipped to the band's own
destination rect and extending **left from the band's right edge** by `holdFillSourcePx(...)`, so it
renders in the band's region only and can never reach either cap; height `frame.h` inset by
`HOLD_FILL_INSET_PX`; `HOLD_FILL_COLOUR` (white) at `HOLD_FILL_OPACITY`. Both are `NoteSprite.tsx`
constants with a comment saying why they are not in `tuning.ts` (they are not difficulty knobs —
`cues.ts#HEALTH_CRITICAL_THRESHOLD`'s precedent). The fill advances on the UI runtime from the run's
single `songTime` shared value, in the sprite's existing `useDerivedValue`, so a pause freezes it for
free. `playfield.test.ts` gains the head/tail/monotone/clamp cases, that the fill is independent of
`sourceScale` and of `NOTE_CELL_DESIGN_PX` (it is source px), and that a fill never exceeds a body at
any duration from 120 ms to two bars.

**Files:** lyra/src/render/layout.ts, lyra/src/render/NoteSprite.tsx, lyra/src/render/playfield.test.ts
**Tier:** none
**Depends-on:** 1, 2

### 4. `Playfield` follows the lane model: the live set, the faint in-flux rail, the target states

The milestone the phase's paragraph calls "`Playfield.tsx` follows the rename", and the one that
retires phase 3's prefix slice. `geometry.ts` takes `LaneTargetState`/`LaneTargetStates` (D3 —
moved with their doc comments intact), `session.ts` re-exports them and gains `laneSignatureOf` and
`lanePictureOf` (D4). `Playfield.tsx`: `rowCount` is deleted and replaced by `liveLanes`,
`fluxLanes` and `targets` — all optional, defaulting to every lane / none / every lane solid, so the
test's and the probe's default picture is unchanged; the `slice(0, rowCount)` and its four comment
paragraphs go; `LaneRail` takes the opacity it should draw at so an in-flux lane multiplies by
`IN_FLUX_RAY_OPACITY` (D6); the target loop iterates `layout.lanes` — all six — and draws per
`targets[id]` (D5), with `GHOST_TARGET_OPACITY` and no bracket for a ghost. `session.ts`: `rowCount`
deleted; `app/game.tsx` passes `picture.live/flux/targets` from a `useMemo` on the signature.
`session.test.ts`'s `rowCount` assertions (`:1697`, `:1710`, `:1744`–`:1765`, `:1855`) are rewritten
to assert the **set** via `activeLaneIndicesFor` and `laneSignatureOf`, which is the claim they were
always about; and one case is added: two derivations at the same instant give the same signature, a
signature changes at an arc's spawn and at its settle and nowhere in between, and a `solid` target
can outlive its rail (§4.4's clause, which D5's split exists for and which a flattened renderer would
lose). `playfield.test.ts`'s scope guard keeps its file list and its forbidden identifiers —
`Playfield.tsx` must still not import `@/game/session`, and that is exactly why D3 exists; the guard
gains the two greps this milestone is about: `Playfield.tsx`'s live code mentions neither `rowCount`
nor `slice(0,`, so the prefix bug cannot come back through a rename.
`memoBoundaries.test.ts` gains the assertion this milestone needs: the `<Playfield …>` element in
`app/game.tsx` passes identifiers or `useMemo`ed values, never an inline array or object literal —
the same stripped-source scan it already runs for `<Hud>`'s callbacks, and the only way a defeated
`memo` becomes a red test rather than a measured jank.

**Files:** lyra/src/render/Playfield.tsx, lyra/src/game/geometry.ts, lyra/src/game/session.ts, lyra/app/game.tsx, lyra/src/render/layout.ts, lyra/src/render/playfield.test.ts, lyra/src/render/memoBoundaries.test.ts, lyra/src/game/session.test.ts
**Tier:** none
**Depends-on:** 1, 2, 3

### 5. The arc layer: the Bézier, its progress fill, the head marker

A new `lyra/src/render/LaneChanges.tsx`, mounted by `app/game.tsx` inside the transform group
**between** `<Playfield>` and `<NoteLayer>` — the arc is playfield furniture and a note flies over it
— and a sibling rather than a prop through `Playfield` for the same reason `<EffectsLayer>` is: the
scope guard forbids a clock read in the static art. Per arc: the full arc drawn once from
`layout.ts#arcPath` in gold, the fill as a `path={select(fill, 'path')}` derived on the UI runtime
from the run's single `songTime` and `arcFillProgress`, and the head marker drawn at the start
target by the atlas's third column (`frameFor(skin, 'laneChange')`) rotated by
`laneChangeRotationDeg(from, to)`. The clipped-cell primitive that draws one atlas frame (`frameBox`,
`sheetImageRect`, `FrameImage`) moves out of `NoteSprite.tsx` into a small
`lyra/src/render/AtlasFrame.tsx` that both import — otherwise the marker re-spells the 1:1 blit and
the two copies drift. `session.ts#lanePictureOf` supplies each arc's **resolved** pair — start target
from the note's `target`, end target by the same `config.lanes` lookup `endTargetFor` (`:1262`) does,
never `laneById`, which is the reference layout and would put the arc on the wrong targets at any
width but 1600 — plus `headMs`, `endMs` and `kind`. `NoteLayer` stops drawing a lane-change sprite (a
lane change no longer travels a lane; D7) while `NoteSprite` keeps the `frameFor(skin, 'laneChange')`
capability the marker's sibling uses, so `noteSkin.test.ts`'s "every cosmetic skin resolves a real
frame for every note type" still passes. Fill segment count is a fixed `ARC_FILL_SEGMENTS` (24) so the
cost is a constant and one string per arc per frame rather than a length that depends on the chart.
`playfield.test.ts` gains the marker's own canvas assertion (inside the canvas at every same-side
pair and every swept width, at the head target — the stationary counterpart of the travelling sweep)
and a `laneArcs` case at 2027 asserting the end target is the layout's, not `laneById`'s.

**Files:** lyra/src/render/LaneChanges.tsx, lyra/src/render/AtlasFrame.tsx, lyra/src/render/NoteSprite.tsx, lyra/src/game/session.ts, lyra/app/game.tsx, lyra/src/render/layout.ts, lyra/src/render/playfield.test.ts, lyra/src/game/session.test.ts
**Tier:** none
**Depends-on:** 1, 2, 3, 4

### 6. The lane change's feedback slot, and the phase's exit bar

`cues.ts`: no behaviour changes and none is wanted — `HAPTIC_NOTE_TYPES` is already the v3 tuple and
`laneChange` already earns `tapHit`, which **is** the slide's light-impact slot. What changes is that
the two comments saying otherwise become true statements: `cues.ts:143`–`:147` and
`cues.test.ts:246`–`:249` are rewritten from "the fallthrough is what it gets until then" to the
settled rule — the lane change's cue comes from its **release** judgement, a performed release earns
the light impact, and a Miss is silent because it is a note that was not hit (§5.1). Then the phase's
exit bar, run and recorded: `npm run typecheck`, `npm test` with the three named failures and no new
one, `npm run assets:check` at 49 steps and 0 mismatches, and `playfield.test.ts` green on its own.
This milestone exists as its own step rather than as a footnote because the exit bar's numbers are
what the next phase is read against, and because a comment left saying "until phase 3" is the kind of
staleness that phase 6's sweep would then have to find.

**Files:** lyra/src/feedback/cues.ts, lyra/src/feedback/cues.test.ts
**Tier:** none

## Tests and verification

Run from `lyra/`. A fresh worktree has no `node_modules`; `npm install` first (539 packages, ~45 s).

| Step | Command | Bar |
|---|---|---|
| Install | `npm install` | completes |
| Compile the whole tree | `npm run typecheck` | **clean** — covers `**/*.ts` and `**/*.tsx`, tests included, which is what catches the deleted `rowCount` at every call site |
| The drawing arithmetic | `npx tsx --test "src/render/playfield.test.ts"` | green — the rewritten rotation test, the arc geometry, the hold fill, the stationary marker placement, the third-column cell assertion, and the scope guard **still forbidding `@/game/session`** |
| The reducer | `npx tsx --test "src/game/session.test.ts"` | green except the two named phase-5 chart tests |
| The memo boundaries | `npx tsx --test "src/render/memoBoundaries.test.ts"` | green, including the new `<Playfield>` prop assertion |
| The skin seam | `npx tsx --test "src/render/noteSkin.test.ts"` | green — the lane-change frame still resolves for all four skins after the sprite moves |
| The whole suite | `npm test` | **2001 − (removed) + (added) tests, and exactly 3 failures**, the ones named above and no new one (D8) |
| The atlas | `node ../tools/build-assets.mjs --only art/atlas/note-skins --review` then `npm run assets:check` | the marker is drawn, `note-skins.{png,json}`, `manifest.json` and `review/review.{json,md}` all regenerate; then **49 step(s) checked, 0 mismatch(es)** |
| Palette, telemetry, deps, bundle | `npm run palette:check && npm run telemetry:check && npm run deps:check && npm run bundle:check` | green, as today — `bundle:check` inlines `note-skins.json`, so it must be re-run after the atlas moves |
| The tuning doc gate | `npm run doc:check` | the same one pre-existing finding, and nothing new |

Not gates for this phase: `npm run charts:check` and `npm run charts:expand:check` are red at this
base (0/16, committed charts still v2) and stay red until phase 5. `charts:check --self-test` is the
runnable part and must stay at 17 green cases.

Three assertions worth carrying because they are cheap and they pin decisions rather than
implementations: the third column's frames are all inside cell x ∈ [512, 768) for all four skins
(the in-place claim, stated as arithmetic); `Playfield.tsx`'s live code mentions neither `rowCount`
nor `slice(0,` (the prefix bug cannot come back through a rename); and `laneArcs`'s end target comes
from `config.lanes` rather than `laneById` (the reference layout's targets are ≈40 px off at 2027,
so the wrong source is visible as a number).

## What this phase deliberately leaves stale

Recorded so the Build turn does not "fix" it by pulling later phases forward.

1. **The three committed-chart tests stay red** (D8). Phase 5's, and un-reddening them is a chart
   re-authoring rather than a rendering change.
2. **`lyra/docs/asset-pipeline.md` §3.3 still describes the third column as the slide's chevron
   chain**, and `lyra/docs/gameplay-tuning.md` §7 still names `SLIDE_*`. §9's list is phase 6's;
   `doc:check` reads table cells and rungs, not constant names, so it is unaffected — phase 3's D10
   made the same trade and recorded the same window.
3. **`tools/validate-charts/fold.mjs` and `budget.mjs`'s `ROW_CHANGE_MIN_SPACING_MS`** are untouched;
   `LANE_POLICY` is phase 5's.
4. **The two-bar hold's tail is clipped by the canvas** (measured above: 506 px past the spawn point
   at the reference width). No committed hold is long enough to show it; §7's re-authoring makes it
   reachable, and whether that is acceptable is an authoring question for phase 5, not a renderer bug
   to fix here.
5. **The lane-change marker's silhouette is an art judgement and stays one.** The plan fixes the
   direction convention (D2), the family, the hue band and the floors; it does not prescribe the four
   shapes, and a reviewer is entitled to send them back.

## Risks and edge cases

1. **A defeated `memo` is silent, and this phase is the one that could defeat it.** D4's signature is
   the mitigation and `memoBoundaries.test.ts`'s new assertion is the alarm. Without both, three
   fresh props per frame re-render six rails × three strokes, the diamond and the targets sixty times
   a second — the exact cost phase 9 paid to remove, invisible to `typecheck` and to the render tests.
2. **`Playfield.tsx`'s scope guard is load-bearing, and the tempting fix is to weaken it.** D3 exists
   so nobody has to. A Build turn that adds `'@/game/session'` to the allow-list to import one type
   gets a green suite and loses the property the guard protects.
3. **Rails and targets are two derivations (D5), and flattening them looks like a simplification.**
   Flattened, a closing arc's lane loses a target that a note is still flying at — §4.4's clause
   becomes unreachable and no test in this phase would fail unless one is written for it. Hence the
   `solid`-on-a-non-live-lane case is named in milestone 4's tests.
4. **The generated-asset trio.** A `--only` build writes `manifest.json` reusing committed records
   for the steps it skipped, so the manifest stays whole; but `review/review.json` is only refreshed
   by `--review`, and nothing checks it. A stale packet is a documentation lie that survives every
   gate (D9).
5. **The arc's per-frame path string is the phase's only new UI-runtime allocation.** One string per
   arc per frame, at most four arcs, 24 points each, only while an arc is on screen — and the *full*
   arc's path is static, so only the fill's string is rebuilt. That is small, but it is not zero and
   it cannot be measured here: a device is phase 7's checklist. A Build turn that instead re-derives
   the whole arc each frame, or lets the segment count follow the chord's length, has changed a
   constant into a variable and should not.
6. **The atlas's distinctness floors can refuse the new art, and that is the gate working.** The
   measured worst pair in the third column is 0.591 silhouette / 0.170 hue against floors of 0.12 /
   0.06, so the column is the most forgiving; but the holds' 0.153 in the same table shows how thin
   a four-skin set can get. If a marker pair fails, the fix is a different shape family, never a
   lowered floor — the floors are asserted as constants with their recolour control beside them, and
   moving one to make a skin fit is the one change that makes the gate say nothing.
7. **A re-drawn third column changes the sprite the sweep measures.** The lane-change frame leaves
   the travelling sweep (D7) and becomes a stationary placement at the head target — so
   `CULL_MAX_PROGRESS` is *not* re-derived by this phase, and the reason must be written down, or the
   next reader will assume the bound covers a marker that never travels. The marker's ink does still
   need its own canvas assertion at the head target at every width.
8. **`NoteLayer`'s filter must not renumber notes.** Skipping `laneChange` in `NoteLayer`'s `map`
   keeps `note.index` as the key (`NoteLayer`'s header states that `notes` is the session's list and
   `note.index` is what a judgement is filed under). A `filter` that renumbers, or an array index
   used as a key, would file judgements under the wrong note — a silent scoring bug, not a picture bug.
9. **Pause and failure freeze the picture mid-arc.** `pause` resolves an open arc as a Miss, so the
   ghost hides while the arc itself is still drawn until `endMs`; `fail` drops the open arcs
   unjudged, which can leave a ghost showing under the results transition (phase 3 recorded this and
   declined to invent a verdict). Both are harmless and both are worth *not* special-casing: a
   renderer that second-guessed the reducer here would be a second judge.

Edge cases the tests above should name explicitly: a zero-length arc; an arc whose authored endpoints
were refolded by an earlier missed arc (the resolved pair is what is drawn — phase 3's D5, and the
drawing must read the resolved pair, not `config.notes`); `NaN`/non-finite `songTime` before the
clock's first anchor (the sprite path returns `HIDDEN_NOTE` for it today, and the arc and the fill
must be equally silent rather than drawing at `NaN`); a 120 ms hold (the fill's clamp at
`HOLD_MIN_SUSTAIN_MS`) and a two-bar one (the clamp at the far end); and two arcs never being open at
once in a validated chart, while the drawing stays a `map` rather than assuming one.

## Open questions that need a decision

1. **`npm test` green cannot be literal at this base** — three committed-chart tests are red and are
   phase 5's (D8). Accept "the same three, no new one" (recommended, and what phase 3 recorded for
   the same reason), or pull the chart re-authoring forward and lose phase 5's own gate.
2. **"The ghost endpoint (target plus faint ray)"** — read here as the in-flux destination lane's
   rail drawn faint plus a bracket-less ghost ring (D6), not as a separate line drawn between the two
   targets. If a distinct ray is meant, it is one more `Line` and one more colour; say so before the
   arc layer is built.
3. **The arc's colour** — this plan proposes the song's own `palette.glow`, so the arc belongs to the
   song and does not duplicate a fixed hue across four songs; §6 says "in gold", which is also the
   lane-change marker's colour in the Default skin. Fixed gold or the song's glow?
4. **The hold fill's look** — a white core clipped to the band's own rect (proposed: it can never
   reach a cap, and needs no mask) at a stated opacity, versus a tint that follows the capsule's
   silhouette exactly and needs a mask whose cost on the UI runtime cannot be measured here.
5. **Marker orientation convention** — D2 fixes the art at `+x` with no offset. The alternative is to
   keep an offset in `spriteRotationOffsetDeg` and draw the art pointing `−y`, which preserves a
   non-zero row in a table this phase otherwise empties. Decide once, in milestone 1, because every
   later rotation test depends on it.
