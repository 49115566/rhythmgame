# Wireframe mapping

`wireframes/*.json` are the **layout contract** and are read-only input: `project-description.md`
§5.2 says the wireframe files "stay exactly as they are and act as the layout contract; a short
`lyra/docs/wireframe-mapping.md` records which screen implements which spec file and where the
implementation deviates, and why."

This is that record. One row per screen: which spec file it implements, and every place the built
screen deliberately departs from it, with the reason. A screen with no deviations still gets a row,
because "this one matches" is information the next phase needs.

**A deviation listed here is a decision, not a to-do.** Anything not listed is either implemented
as specified or not built yet — the second is what the phase plans track, and it does not belong in
this table.

---

## The canvas, and why a deviation is possible at all

The specs describe a **1600 × 1000 (16:10) landscape canvas** and express positions as
`bounds_pct`, percentages of that canvas (`project-description.md` §3.8). Three things follow, and
they are what make the rows below readable:

- A `bounds_pct` value is a **percentage**, so it survives a canvas of any width. What does *not*
  survive is converting it through the fixed 1600 — a percentage of 2027 is a different number of
  pixels. Phase 4's milestone 2 fixed the HUD's conversion to take the canvas it is a percentage of
  (`Hud.tsx#stageStyle`), so every `bounds_pct` still lands where the spec put it, *relative to the
  canvas*.
- The menus keep the wireframe's 16:10 stage (`DesignStage`'s default `aspect`), so their rows will
  have little to record. Gameplay is the exception: phase 4 makes its canvas a device fact.
- A "deviation" below is therefore about **the canvas and the geometry drawn on it**, not about the
  HUD's percentages — those are unchanged everywhere.

---

## Screens

| Screen | Route | Spec file | Deviations |
|---|---|---|---|
| Gameplay | `/game` | `wireframes/01_gameplay_screen.json` | Five: the playfield's horizontal extent, **six lanes instead of four**, **a row count that moves**, the production art beyond the pencil, and **the flick note's direction, inward instead of outward**. See below. |

### Gameplay — `/game` → `wireframes/01_gameplay_screen.json`

**The playfield's horizontal inset moves from `{x: 27, w: 46}` to a device-width playfield.**

The spec places the playfield at `bounds_pct {x: 27, y: 14, w: 46, h: 68}` — 27 % in from the left
edge, 46 % of the canvas wide. The build instead draws it at

```
inset      = clamp(round(PLAYFIELD_INSET_FRAC × canvasWidth), PLAYFIELD_INSET_MIN_PX, PLAYFIELD_INSET_MAX_PX)
playfield  = { x: inset, y: 140, w: canvasWidth − 2·inset, h: 680 }
```

with `PLAYFIELD_INSET_FRAC = 0.03` and the clamp at 40–120 design px (`src/game/geometry.ts`). At
the 2027-wide canvas a measured phone implies, that is a 61 px inset and a 1905-wide playfield:
**94 % of the canvas**, against the spec's 46 %.

**Why.** This is the phase's own instruction rather than a rendering preference: phase 4 exists to
"resolv[e] failing phase 3 exit gate / Makes gameplay space span phone width rather than be square".
On the measured device the spec's 46 % produced a 272 × 252 pt playfield — 36 % of the available
width and square to within 8 %, so a third of the screen was playfield, a fifth was letterbox, and
the rest was unused. Keeping `x: 27, w: 46` on a device-width canvas would preserve the *number* and
lose the *point*: two thirds of a 19.5:9 phone would still be empty. Decision 1 of
`phase-4-implementation-plan.md` makes gameplay's canvas "1000 design units tall and as wide as the
device" for exactly this reason, and `geometry.ts` is where that arithmetic lives.

**What is preserved**, field by field, so a reader can check the deviation is confined to `x`:

- **The vertical extent.** The playfield is still `y = 140`, `h = 680` → `y = 820` in a 1000-tall
  canvas. The spec's `bounds_pct.y = 14` and `h = 68` are those numbers exactly. Widening moves `x`
  only.
- **The vanishing point's role.** `vanishing_point_pct {x: 50, y: 48}` is read canvas-relative, and
  the build keeps it so: the vanishing point *is* the playfield centre, `(canvasWidth / 2, 480)`,
  which is 48 % of the canvas height at any width. The lane rays still radiate from it to the
  playfield's four corners, which is the spec's own description of the perspective — and two more
  aim at the playfield's left and right edge midpoints, which is the one deviation in this section.
  `geometry.ts` computes `centre` and `vanishingPoint` as two separate expressions from the same
  inputs so their equality is a free assertion, and `geometry.test.ts` asserts it at every tested
  width.
- **The four corner targets.** Still four, still at the playfield's corners — but inset inward along
  their lanes by `layout.targetInset` (195 design px at the reference width, 238 on a measured
  phone, 299 on a wide tablet). The spec says only that "targets sit at the playfield corners"; a
  target drawn *at* the corner puts half its ring outside the playfield, and since phase 4's
  milestone 4 the ring *is* the 80 px touch radius, so it would draw off the canvas entirely.
  Along-lane inset changes no angle (the inset point is on the `from → corner` segment) and no
  timing (judgement is time-based), so it is visual only. The inset is **derived** rather than
  pinned — `max(120, ceil(clearanceInset(from, anchor, radius)))` — because the axis-aligned
  clearance a lane buys per unit of inset shrinks as the canvas widens, so no single constant clears
  the ring at every width. Two more targets sit on the playfield's left and right edge midpoints;
  see the six-lane section below.
- **Every HUD `bounds_pct`.** `HUD_PCT` in `src/render/Hud.tsx` is copied verbatim from
  `01_gameplay_screen.json`: score label `{31,10,10,5}`, score value `{30,14,14,6}`, combo label
  `{49,13,9,5}`, combo value `{50,17,7,5}`, judgement `{48,21,12,5}`, pause `{60,11,4,6}`, health bar
  `{38,83,24,4}`. Not one value changed. They are now converted through `StageMetrics.canvas` rather
  than the fixed 1600, so each box sits at the same fraction of whatever canvas it is a percentage
  of.

**Recorded consequence — the composition does move, and this phase does not fix it.** Preserving
every percentage is not the same as preserving the picture. The spec's HUD was laid out *around* a
46 %-wide playfield: the score label at 31–41 % and the pause button at 60–64 % sit near its edges,
and the combo and judgement sit over its upper middle. On a 94 %-wide playfield those boxes now float
over open background — the corner targets have moved out to 8.6 % and 91.4 % (measured at 2027) — so
the screen reads as a HUD in the right *places* but not yet as a composed screen. Phase 4's milestone 5
has since drawn the playfield's production art — the wireframe's rectangle, the rails and the corner
brackets — which gives the field a lit edge and a frame, but it does **not** move a single HUD box:
the score, combo and judgement still float over open background where the spec put them beside a 46 %-wide
playfield. Phase 6 (menus and their layout pass) owns that composition; recording it here is what keeps
it a known state rather than a surprise.

**Recorded limitation — a narrow stage reverses the deviation.** `gameplayLayout`'s inset has a
40 px floor, which binds below `40 / 0.03 ≈ 1333` design px wide. A stage narrower than about 4:3
would therefore keep a fixed 40 px inset while the canvas shrank, so the playfield would stop
spanning — the opposite regression. It is not reachable on a landscape phone (the narrowest
supported aspect is 16:10 at 1600, where the fraction and the floor meet), so this is a documented
edge rather than a code path; a future portrait or split-screen mode would have to revisit the clamp.

### Gameplay — six lanes, left and right → `wireframes/01_gameplay_screen.json`

**The spec draws four lanes; the build ships six.** `01_gameplay_screen.json` describes "four lane
lines radiate from the central vanishing area toward the four corners of the playfield", and those
four still exist, bit for bit — same corners, same angles, same inset. The build adds two more,
aimed at the playfield's **left and right edge midpoints**:

```
left   (playfield.x, 480)                  → target (playfield.x + inset, 480)
right  (playfield.x + playfield.width, 480) → target (playfield.x + width − inset, 480)
```

At the reference width that is `(48, 480)` and `(1552, 480)` as anchors, `(168, 480)` and
`(1432, 480)` as targets, with rays exactly horizontal at `y = 480`.

**Left and right, deliberately not up and down.** The playfield's four edge midpoints would be the
symmetric choice, and two of them are rejected: the top and bottom midpoints put a target inside the
HUD's band (`score_value` is `{30,14,14,6}`, and the diamond's vertical vertices are 340 px from the
centre against a 170 px break rim, so an up/down pair would crowd the break target too). The
horizontal pair sits on the line the thumbs already rest on, is the diamond's own horizontal axis,
and leaves `y` — the axis every radius and HUD box is measured on — untouched.

**Why add them at all.** Six lanes at one note density halves the same-lane gap and gives a
hand-authored chart twice the room to spread, which is what makes a chart read as movement rather
than as a repeating figure. The shipped Expert charts are the evidence: 4.45–4.79 notes/s with a
minimum same-lane gap of 200–267 ms, sustained across six lanes. Phase 3 measured the same effect on
its generated chart, whose gap went from 714 ms to 1428 ms when the two side lanes were added; that
chart and its figure are gone as of milestone 8, so the argument now rests on the four charts that
ship.

**What is preserved.** `lane: 0–3` still means the four corner lanes, because the two new ids are
**appended** to `LANE_ORDER` rather than interleaved. The corner lanes' pinned geometry is unchanged
to the bit: the inset derivation was rewritten (`clearanceInset` solves per axis instead of dividing
by a pre-computed `min(|ux|, |uy|)` factor) but for a diagonal lane it is algebraically the same
number, so every committed chart's corner-lane coordinates are what they were. Only the lane *count*
and the chart format's accepted range moved.

**Recorded consequence — the edge lanes travel further per unit of time.** An edge target is inset
from a straight edge, so its ring needs only `radius` of inset rather than
`radius / min(|ux|, |uy|)`; the 120 px floor is therefore what places it. The consequence is that the
edge lanes are **longer** than the corner lanes: 536.0 px against 524.9 px at the reference width
(**2.1 %**), 710.5 against 643.8 at 2027 (10.4 %), 946.0 against 807.5 at 2600 (17.2 %) — the gap
widens because the corner inset grows with width while the edge inset sticks at the floor. With one
`travelMs` shared by all six lanes, an edge note therefore moves faster in px/s than a corner note.
Judgement is time-based, so this costs a pixel speed rather than a hit window; it is the one feel
difference the change introduces, and `geometry.test.ts` pins the ratio at both ends so it cannot
move silently. Device testing is what judges whether it is acceptable — see
`lyra/docs/device-testing.md`.

**Recorded consequence — the diamond's horizontal ticks are gone.** The diamond's left and right
vertices (`(256, 480)` and `(1344, 480)` at the reference width) lie exactly on the two new rails, so
an inward tick there is a 22 px brighter segment of a line already drawn. `Playfield.tsx` therefore
omits that pair and keeps the top and bottom ticks, whose vertices no lane reaches.

**Recorded consequence — three spawn points share each side of the spawn box.** The box's left edge
now hosts the upper-left, left and lower-left lanes at `y = 436.6 / 480 / 523.4` — **43.4 px** apart,
against a tap's 32.55 design px of ink at spawn. They are distinct at spawn and separate further as
they travel; `geometry.test.ts` asserts the separation as a distance rather than leaving it to a
screenshot. Raising `SPAWN_BOX_HEIGHT` would widen it and re-pin every diagonal lane, so it is a
decision rather than a tidy-up, and it is not taken here.

### Gameplay — the row count moves → `wireframes/01_gameplay_screen.json`

**The spec draws a fixed field of four lanes; the build's live lane count changes during a song.**
This is the deviation an up/down slide needs, and it is the one place the build adds a *mechanic*
the wireframe does not describe at all. The rule it implements, quoted from the design documentation:

> For up/down slides, players will quickly swipe up/down across the rows. This will change the
> number of rows there are. If a player misses this, the game will compress the notes down to
> whatever lanes are available. For example, if a player was supposed to go from two to three lanes
> and misses that swipe, all notes that would've been in the new lane will go to the middle lane.
> This is to maintain consistency across plays (i.e., if two players miss the same up slide, they
> should have the same chart to play, rather than having them be randomly generated and giving
> someone an easier chart).

**What moved.** A chart now carries a `rows` timeline (schema v2) — `[{timeMs, count}]` — and the
number of **live lanes** is that count at the current instant. `rows.ts` defines a row count as a
*prefix* of `LANE_ORDER`, so two rows are the two upper corners, four are the wireframe's own four,
and six are the full phase-4 field. `Playfield.tsx` draws the rails and targets of live lanes only;
`session.ts` folds every note through the count at that note's own time.

**Why.** The quoted rule is a mechanic the spec predates, and it is a mechanic rather than a
presentation choice: it changes what the player must do (swipe, and keep up) and what happens when
they do not (the chart compresses). It cannot be expressed without a live lane count, so the live
lane count is the minimum change that makes the rule implementable.

**What is preserved.** Everything the previous sections pin.

- **The six-lane geometry is untouched**, to the bit: `gameplayLayout` does not take a count, the
  lane table is always six, and every pinned angle, length and target in `geometry.test.ts` is the
  value it was. A row count selects a prefix of that table; it never rebuilds it.
- **A chart with no `rows` timeline is the old chart.** An empty timeline means "every lane,
  always", `compressLane(lane, 6) === lane`, and the notes resolve onto exactly the lanes they
  always did — which is why `start({notes})` keeps working for every pre-v2 caller and why the
  schema bump is the only thing that can break one.
- **A flawless run gets the authored chart.** Every note's *authored* lane is kept on
  `NoteInstance.lane`; the fold writes `geometry` and `target` only. A player who makes every
  change holds notes identical to the chart's, so a row change cannot quietly re-author the song.
- **One judgement per note** (phase-3 decision 3). The fold re-lanes; it never adds, drops or
  renumbers a note, so `judgementCounts` still sums to `noteCount`.

**Recorded consequences, which this change does not resolve.**

1. **"Row" is a lane count, not a table row.** The playfield is six radial lanes with no row axis,
   so the quote's word is read as *the number of live lanes*, and "the middle lane" as the median of
   the live prefix. If the design means a genuinely separate lateral axis crossed with the lanes,
   this is the wrong model and the geometry would have to change with it.
2. **`middleLaneOf` breaks ties downward.** An even live count has two middle lanes and the lower
   one takes the fold (4 → lane 1, not 2). The quote does not say which; the choice is stated in
   `rows.ts` so it is a decision rather than an accident.
3. **A compression can put a note inside a ringing hold.** The fold is a function of the notes'
   **times**, and this chart's holds are 1231 ms long (derived from a whole bass run plus its ring)
   against notes arriving every ~178 ms. Two lanes cannot hold six notes a second *and* a sustain,
   so a compressed chart has notes landing while a hold still rings in the same lane — 8 of them at
   two rows, 4 at three and four, 2 at five. It is ambiguous to a player rather than unplayable by
   any rule the engine enforces (a second pointer can claim the note, and `holdPointers` keeps the
   holding finger out of the way), and **no lane assignment fixes it**: the collision comes from
   note timing, which the row model deliberately does not change. `npm run charts:check` prints the
   figure for every reachable count on every chart that moves its timeline, so the cost is measured
   rather than assumed.
4. **The claim window leads the change.** A swipe claims a change in
   `[change − 700 ms, change]` — never after it. A *trailing* window would append a history entry at
   the change's authored instant and therefore re-lane notes the player had already seen and
   possibly already been judged on, so the leading window removes that class of bug by construction.
   It also suits the mechanic: a row change is anticipated from the music, not reacted to.
5. **A down slide is unspecified.** The quote describes compression on a missed **up** slide and says
   nothing about a successful or missed down swipe. The build lets a down change be claimed exactly
   as an up one (the recogniser needs no direction rule beyond the change's own). No shipped chart
   exercises it: the four Hard charts step only upward (4 → 5 → 6), so whether a chart should contract
   in one step at a section boundary or step down a bar remains a reading, not a quote — and now also
   an unmeasured one.
6. **A missed change is permanent for the song's remainder.** The player stays at the count they had,
   so a later change that asks for a *lower* count is already satisfied — they are simply never asked
   to swipe for it. There is no catch-up mechanic, which follows from the quote's own
   "compress down to whatever lanes are available" rather than from a decision here.
7. **The row change has a static swap, not an animation.** Rails and targets appear and disappear on
   the frame the change takes effect. Phase 8 owns motion and its performance pass; a transition here
   would be that phase's work done blind.

### Gameplay — the playfield's production art → `wireframes/01_gameplay_screen.json`

Phase 4's milestone 5 draws the field's static surface as production art. Part of it is **the
wireframe, exactly**; part of it is invented, because the spec is a pencil sketch and this is a neon
game. The two are separated here so the next reader can tell fidelity from taste without a diff.

**What matches the spec — the playfield rectangle.** The element `01_gameplay_screen.json` gives
`style: { stroke: "dark graphite pencil", stroke_width_px: 3, fill: "none", corner_radius_px: 12 }`
is now drawn with `corner_radius_px: 12` and `stroke_width_px: 3` (`PLAYFIELD_CORNER_RADIUS_PX`,
`PLAYFIELD_STROKE_PX` in `src/render/layout.ts`). Milestone 2's wide playfield had **no rectangle at
all** — the field's edge was wherever the background's contrast fell — so this is a spec element
that was missing, not a deviation. It is drawn in the neutral graphite restated for a dark stage, and
*under* the rails and the diamond, because a corner target's rail has to cross the frame and the
diamond's top and bottom vertices sit exactly on the frame's top and bottom edges.

**What is invented — the rails, the diamond's finish, the brackets and the palette.** The wireframe
draws four plain diagonal lines, an unadorned rhombus and no brackets. Production art needs the field
to read as a lit stage, so this milestone adds:

- **Rails as three stacked strokes.** Each lane is a 2 px bright core inside a 6 px glow inside a 14
  px halo (`RAIL_CORE_PX`, `railBandWidths`), drawn along the lane's own `from → to` vector and
  shortened at `LANE_RAY_END_FRACTION = 0.92` — the phase-3 constant, kept. The three bands' widths
  are a fixed ratio to the core, and `LANE_RAY_OPACITY` (0.28, also kept) is applied **once** to the
  group, so the lane's weight against the background is still one dial.
- **A gradient along each rail**, from the song's `wash` at the spawn end to its `glow` at the target
  end. One `LinearGradient` per lane is handed to all three strokes, so the direction cannot drift
  between them.
- **The diamond finished with a gradient and four vertex ticks.** The stroke runs neutral
  `#F2F2F7` → the song's `glow`, and each vertex carries a 22 px tick pointing **inward**
  (`DIAMOND_TICK_PX`, `diamondVertexTicks`). Inward is not a preference: the rhombus's top and bottom
  vertices sit exactly on the playfield's edges (`y = 140`, `y = 820`), so an outward tick would leave
  the playfield and land in the HUD's `score_value` box `{30,14,14,6}`.
- **A corner bracket at each target**, an arc of 60° at `ringRadius + 12` opening toward the
  playfield's centre (`bracketArc`). Its inner stroke edge clears the ring's outer edge by
  `BRACKET_GAP_PX − PLAYFIELD_STROKE_PX / 2`, which is true by construction rather than by a
  measured number. Opening it *outward* is what fails the playfield at 35–40°, which is why the
  direction is part of the decision.
- **The per-song palette.** `src/render/songPalette.ts` mirrors each song's `glow` and `wash` from
  `tools/artgen/palettes.mjs`, and `npm run palette:check` fails on any drift, on a song of one set
  that the other lacks, and on a value that is not `#rrggbb`. The neutral structural colours have no
  row upstream, so they are not mirrored — a mirror of a token with no source could only ever pass.

**Which Skia primitives were taken** — the plan required this to be recorded, because both were
assumed rather than verified:

| Decision | Taken | Why |
|---|---|---|
| The halo | **stacked strokes**, not `BlurMask` | The package *does* ship `Blur`/`BlurMask`, so a blur was available. The stacked-stroke idiom is this repository's own (`tools/lib/svg.mjs#blurViaStrokes`), and here it has two advantages: three strokes each carry the same gradient, where a mask-filter blur bleeds a gradient's alpha in a device-dependent way; and each band's width is arithmetic `playfield.test.ts` can state, where a blurred stroke's effective width is a rendering property no test can see. Those widths are what the "rails stay on the canvas" and "rail leads into its target" margins are measured against. |
| The gradients | **`LinearGradient` as a shape's child** | The idiom the package documents (`<Line><LinearGradient …/></Line>`): the shader replaces the shape's paint, so one definition drives all three strokes. Verified by `npm run typecheck` against `@shopify/react-native-skia@2.14.0`'s own types. |
| The bracket's arc | **a path string built in `layout.ts`** | Sixteen short segments across 60° of a 92 px circle — 6 px each against a 3 px stroke, indistinguishable from the arc. Nothing unverified is relied on, and the path is arithmetic a Node test can read. |

`PALETTE.lane` survives as the rails' fallback `color`, so a shape always has a paint of its own.

**What is preserved.** Every phase-3/4 constant keeps its name, meaning and value:
`BACKGROUND_BRIGHTNESS_DEFAULT = 50` (phase 5's slider is its consumer), `PLAYFIELD_STROKE_PX = 3`
(the *wireframe's* stroke — the rails' 2 px core is a new `RAIL_CORE_PX`, not a re-pointing),
`LANE_RAY_OPACITY = 0.28` and `LANE_RAY_END_FRACTION = 0.92`. The first three moved to
`src/render/layout.ts` so the milestone's assertions can measure against them without importing Skia;
`Playfield.tsx` re-exports them, so their public names are unchanged.

**Recorded consequence — the rails cross the break rim, and the ring contains the rail's tip.**
Both are real, both are measured, and neither is fixed here:

- Every spawn exit is **105.4 / 129.5 / 137.1 px** from the playfield centre at 1600 / 2027 / 2166,
  against a **170 px** break rim, so all four rails begin *inside* the rim's footprint. It reads as
  the lanes emanating from the centre — which is true, and is what the spec describes — but a reader
  comparing the picture to the spec's separate centre star should know the overlap is intended.
- The milestone's "no rail is drawn over a target" cannot be asserted literally: since milestone 2 a
  lane's `to` *is* the inset target, so the rail's end sits `0.08 × |to − from|` from the target
  **centre** — 42.0 px at 1600 against an 80 px ring, i.e. the ring contains the rail's last 38 px.
  The true property, which `playfield.test.ts` asserts, is that the rail's end is *inside* the ring
  (so it visibly leads into its target) and *never reaches* the landing point (so no bright line sits
  under a note when it is judged). The first half expires at ≈2964 design px wide; the second does not
  expire in the supported range. Phase 3's comment claiming the gap was
  `0.08 × laneLength + targetInset` measured to the *corner*, which nothing draws, and has been
  corrected.

**Recorded consequence — the diamond is not the spec's edge-midpoint kite.** `DIAMOND_ASPECT_MAX = 1.6`
(`geometry.ts`) caps the rhombus's half-width at `1.6 × halfHeight`. The spec's construction — the
playfield's four edge midpoints — gives a 1504 × 680 rhombus on the wide playfield: aspect 2.21, a
horizontal band rather than a diamond, degenerating further as the canvas widens. 1.6 is the
proportion the wireframe actually drew at 16:10, so the cap is what *keeps* the shape the sketch shows.
This is the milestone that finally draws and ticks the rhombus, which is why the cap is recorded here.

**Recorded consequence — the node count grew and nothing is memoised.** The static surface goes from
about 11 Skia nodes to about 30, and `Playfield` re-renders on every clock tick because the route's
state changes (its props are stable, so a `memo` wrapper would skip it). That is one line and
deliberately **not** taken: phase 8 owns motion and its performance pass, and a memo added here would
hide a cost phase 8 needs to see. If frame time is visibly worse on the device, this is the first
place to look.

### Gameplay — the flick note points inward → `wireframes/01_gameplay_screen.json`

**What moved.** The note-design legend's second row is `legend_flick_outward` in the sketch — "Teal/cyan
ring with a small white arrow pointing outward/right at its edge. Player flicks toward the screen edge."
The build draws the arrow pointing **inward**, toward the playfield's centre, and accepts only an inward
swipe.

**Why.** A review decision after the sketch: a flick asks the player to swipe *back toward the centre*,
which is the gesture the note should depict. The spec files were revised to match (`wireframes/` now says
`legend_flick_inward` and `wireframe_notes_and_annotations.md` records the revision), so this section
exists to keep the pencil's original direction visible rather than silently rewritten.

**What is kept.** Everything else about the note: the teal ring, the white arrow, the arrow crossing the
ring's edge so the direction reads at 40 % scale, the note's timing and its `FLICK_MIN_SPEED_PX_PER_S`
threshold (900 design px/s, unchanged — only its *sign* moved).

**Where the fact lives, so it cannot half-move.** Three places state this direction and a change to one
without the others cancels out or lies:

- `tools/artgen/atlas.mjs` draws the arrow at `−x` (both skins: Default's arrow-and-ring and Primary's
  solid triangle), which is the source of truth the PNG carries;
- `src/render/layout.ts#spriteRotationOffsetDeg` therefore gives a flick **no** extra turn — the lane
  angle alone aims the `−x` art back down the lane. A half turn added here *on top of* the flipped art
  would cancel it and the arrow would point outward again, which is the mistake this record exists to
  prevent;
- `src/game/judgement.ts#acceptanceAxis` accepts motion along `−laneUnitOutward`, so the rule and the art
  ask for the same swipe.

`playfield.test.ts` asserts the arrow lands on `−laneUnitOutward` and that a flick's rotation equals a
tap's, and `judgement.test.ts` asserts an inward swipe is claimed and an outward one rejected — both
against the real geometry rather than a literal, so the pair cannot drift.

**Recorded consequence — a changed rejection label.** `ClaimRejection`'s `'needs-outward-motion'` is now
`'needs-sustained-motion'`: it still means "the gesture's direction or speed was wrong", but the old name
named the direction the rule no longer wants. Nothing persisted it (it is a per-input count in the
diagnostics overlay, not in any result), so no stored data is affected.

---

## Adding a row

When a later phase deviates, add the row to the table and a section under it with the same four
parts: **what moved** (the spec's value and the build's), **why** (the decision that authorised it,
by phase and number), **what is preserved** (field by field), and any **recorded consequence** the
deviation creates that this phase is not fixing. The point of the file is that a reader can tell a
deliberate departure from a bug without reading the diff.
