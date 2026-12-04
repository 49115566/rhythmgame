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
- **Every** screen now fills the phone. `DesignStage`'s default `aspect` is the safe area's own shape
  (it used to be a fixed 16:10, which letterboxed all seven menus into the middle of a ~19.5:9
  screen), and each menu additionally maps its own card onto a near-full-bleed shell
  (`src/ui/screenShell.ts`). The canvas a `bounds_pct` is measured against **stays 16:10** — see
  "The page fills the phone" under the cross-cutting notes for why that distinction is load-bearing.
- A "deviation" below is therefore about **the canvas and the geometry drawn on it**, not about the
  HUD's percentages — those are unchanged everywhere.

---

## Screens

| Screen | Route | Spec file | Deviations |
|---|---|---|---|
| Gameplay | `/game` | `wireframes/01_gameplay_screen.json` | Five: the playfield's horizontal extent, **six lanes instead of four**, **an authored lane set that an arc changes**, the production art beyond the pencil, and **the flick note's direction, inward instead of outward**. See below. |
| Start | `/` | `wireframes/06_start_screen.json` | Three: `[LOGO]` drawn as the wordmark, `tap_to_start` doing two jobs, and the diagnostics strip moved to Home. See below. |
| Home | `/home` | `wireframes/05_home_menu.json` | Four: an invented Profile sheet, the mascot gate read as "off means the right half is bare", the bolt as a drawn path with its own animated highlight, and the diagnostics strip's arrival. See below. |
| Song Select | `/select` | `wireframes/04_song_select.json` | Nine: the six real chart levels, arrival on row 0, the derived divider, invented chevron and medallion sizes, a wrapping chevron, `WASHES.cards`, the derived clip box, the refusal card, and text swapping on settle. See below. |
| Shop | `/shop` | `wireframes/07_shop.json` | Seven: the borrowed grid gap and derived card rects, SOLD drawn and inert, content taller than one canvas, the shelf's own price label, a bought card marked sold, the invented way back to Home, and the absent SFX shop. See below. |
| Skin Detail pop-up | `/shop-item` | `wireframes/08_skin_detail_popup.json` | Four: the flavour box's height, the deep-link `SOLD`, the modal fit with its centring, and the pop-up's share of the three-modals-two-mechanisms split. See below. |
| Customization | `/customization` | `wireframes/10_customization_menu.json` | Five: the third partner card, the added back affordance, locked rect names not trusted for live state, taller scroll content, and no coin pill. See below. |
| Settings | `/settings` | `wireframes/09_settings.json` | Five invented rects — export save, clear cache, the haptics row and its value box, the delete dialog — and the coordinate-space consequence they force. See below. |
| Results | `/results` | `wireframes/02_results_screen.json` | Ten: the `Great` row, the Score and Accuracy rows, GRADE drawn once, the derived row pitch, the stamp as a PNG *or* a word, the bubble's failure line, the cover-cropped jacket, the straight divider, the local arrow glyph, and the refusal card. See below. |
| Rewards | `/rewards` | `wireframes/03_rewards_screen.json` | Ten: the `(progress/target)` mission caption, the just-completed row's payout caption, the tick and the block arrow as local paths, the run's real coins, the level value from the live profile, the derived mission-row pitch, the derived baseline rule, the flat bar fill, the shared wash, and the refusal card. See below. |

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

### Gameplay — the lane set is authored, and an arc changes it → `wireframes/01_gameplay_screen.json`

**The spec draws a fixed field of four lanes; the build's live lane set is authored per chart and
changes during a song.** This is the one place the build adds a *mechanic* the wireframe does not
describe at all, and it is the direct descendant of the deviation phase 3 recorded here. The rule it
implements, quoted from the design documentation:

> For up/down slides, players will quickly swipe up/down across the rows. This will change the
> number of rows there are. If a player misses this, the game will compress the notes down to
> whatever lanes are available. For example, if a player was supposed to go from two to three lanes
> and misses that swipe, all notes that would've been in the new lane will go to the middle lane.
> This is to maintain consistency across plays (i.e., if two players miss the same up slide, they
> should have the same chart to play, rather than having them be randomly generated and giving
> someone an easier chart).

The quote's *promise* is kept and its *mechanism* is not. v2 implemented it literally: a `rows` count
timeline, lanes live as a prefix of `LANE_ORDER`, and a pointer swipe whose vertical direction chose a
count. Schema v3 authors the change instead — the note **is** the arc — so what a player performs is
the gesture the chart drew, and the compression the quote asks for happens when they do not.

**What moved.** A chart's header now states an opening lane **set** as ids (`lanes`, required, 2–6
entries, at least one per side) and a `laneChange` note carries a `toLane` its Bézier arcs to. There is
no count anywhere in the format. Three consequences for the screen:

- **The set is a set of names, not a prefix.** v2's row count selected a prefix of `LANE_ORDER`, so
  the live lanes were always "the first *n*". A v3 opening set is four corners — `upperLeft`,
  `upperRight`, `lowerLeft`, `lowerRight` — and the fifth and sixth lanes (`left`, `right`) become
  reachable only by an opening arc. The mechanic is how a chart *grows*, rather than how a prefix
  *widens*.
- **An arc is either opening or closing, derived from the lane state at its head.** If `lane` is open
  and `toLane` closed it **opens** `toLane`; if both are open it **closes** `lane`
  (`lanes.ts#deriveChanges`). Twelve of the sixteen committed charts contain at least one closing arc,
  so contraction is measured behaviour rather than an unexercised branch.
- **A lane close to new spawns is drawn, faint, in flux.** From the moment an arc's cue appears the
  lane it settles is closed to routing (`§4.4`), so traffic stops arriving before the player has seen
  the cue; the lane is still drawn and still hittable for notes already in flight, at
  `LANE_RAY_OPACITY × IN_FLUX_RAY_OPACITY`.

**Why.** The mechanic is not a presentation choice: it changes what the player must do (press at the
head, drag along the arc's chord, release inside the end ring) and what happens when they do not (the
chart folds). The spec's four fixed lanes cannot express it, and the quote's own "compress the notes
down to whatever lanes are available" needs a live set to compress *into*. The authored arc is the
minimum change that makes the rule playable with the gesture the player actually performs, and it lets
the singer's hand travel across the field rather than up and down it — which is the geometry this
playfield has.

**What is preserved.** Everything the previous sections pin.

- **The six-lane geometry is untouched**, to the bit: `gameplayLayout` does not take a lane set, the
  lane table is always six, and every pinned angle, length and target in `geometry.test.ts` is the
  value it was. A lane set selects ids from that table; it never rebuilds it.
- **A chart's *opening* set is a fact about the chart, not about the run.** The set is read once at
  resolve time (`laneSetOf(chart.lanes)`) and normalised to `LANE_ORDER` order, so two players who
  make the same arcs hold byte-identical note arrays.
- **A flawless run gets the authored chart.** Every note's *authored* lane is kept on
  `NoteInstance.lane`; the fold writes `geometry` and `target` only. A player who makes every arc
  holds notes identical to the chart's, so the fold cannot quietly re-author the song.
- **One judgement per note** (phase-3 decision 3). The fold re-lanes; it never adds, drops or
  renumbers a note, so `judgementCounts` still sums to `noteCount`.
- **A missed arc costs a tap Miss, not a silently different chart.** The press scores nothing; a
  release outside the arc's windows is a `miss` on that note and the lane never settles, so the change
  simply does not happen. That is the quote's "if two players miss the same up slide, they should
  have the same chart" — the state is a boolean per arc, `performed`, and the chart is a pure
  function of it.

**Recorded consequence — the fold is measured per chart, and it costs more than v2's did.**
`npm run charts:check` folds every chart at all 49 lane sets a player could be stuck in and prints
the result. The opening set — what a player gets by performing nothing — is already **negative on all
twelve Normal, Hard and Expert charts**: a chart written for more lanes than the set keeps must fold
notes onto a neighbour, and some of those neighbours are holding. Clean sets run from **2 of 49** on
the Hard and Expert charts (8 on Pixel Heart Expert) to **28 of 49** on Easy. Two readings, both in
`chart-format.md` §5.3: every missed arc costs something, and Easy is the tier where missing it is
affordable. There is no "clean from here up" threshold to point at, because the chart's own authored
set is one of the costly ones.

**Recorded consequence — nothing is left blank when an arc is missed.** A lane that never closes keeps
its rail, its target and its traffic; a lane that never opens simply never appears. v2's failure mode
was the opposite — a missed swipe left a count the notes had to be compressed into — and the fold was
a repair applied to a chart the player had already been shown. v3 has no repair step: the arc either
settled or it did not, and the notes spawn against whatever the model says at their own spawn instant
(`lanes.ts#resolveSpawnLanes`).

**Recorded consequence — the lane change's arc now arrives, and that is a departure from phase 4's
D7.** The wireframe draws "a drawn arc between the two targets" and says nothing about how it gets
there, so the arc's approach is a reading rather than a fact. Phase 4 read it as a stationary shape
drawn from spawn to its authored end; play-testing found that a stationary arc is a *complete* picture
about 1.45 s before either end is due, which gives the player no read on timing. It is now unfurled:
both ends travel out of the playfield centre at note speed, the press end landing on the start target
at the head and the release end on the end target at the authored end, with the marker riding the
press end (`layout.ts#laneArcSpanAt`, `LaneChanges.tsx`). This is a picture change, not a data change
— no chart, no judgement rule and no lane model moved because of it — and the stationary workaround in
`playfield.test.ts`'s canvas sweep was replaced by a sweep of the marker's whole journey.

**Recorded consequence — the lane change has a static swap, not an animation.** Rails and targets
appear and disappear on the frame the change takes effect, and the in-flux rail is the same drawing at
lower weight rather than a transition. Verified rather than assumed: `Playfield.tsx` contains no
`withTiming`, `withSpring` or `Animated.timing`, and the rail's opacity is a plain prop. Phase 8 owns
motion and its performance pass; a transition here would be that phase's work done blind.

**Recorded consequence — the down-slide question this section used to leave open is answered, and the
answer is in the data.** The v2 section recorded that the quote describes compression on a missed
**up** slide and says nothing about a successful or missed **down** swipe, that no shipped chart
exercised contraction, and that whether a chart should contract at a section boundary or step down a
bar remained a reading. That ambiguity was an artefact of a direction-blind mechanic: a count has no
direction to be up or down, only larger or smaller, so a "down slide" was the same gesture aimed the
other way. **v3 has no direction to be unspecified** — an arc is authored start → destination, and
whether it opens or closes a lane is derived from the lane state at its head rather than declared. All
twelve Normal, Hard and Expert charts contain a closing arc, and `charts:check` reports arc spacing of
≥ 9.1 bars at Normal and ≥ 4.2 at Hard and Expert, so contraction is exercised by the committed set —
on every tier that carries more than one arc — rather than left to a future authoring decision.

**Recorded consequence — "row" no longer means anything on this screen.** The quote's word is read as
*the number of live lanes*, and under v3 that number is not the model at all: the set is. The
playfield is six radial lanes with no row axis, so v2's reading of "the middle lane" as the median of
a live prefix has no v3 counterpart — a fold now goes to the nearest open lane **on the same side**,
measured as a distance between drawn targets, which no index order can express
(`lanes.ts#foldLane`). If the design ever means a genuinely separate lateral axis crossed with the
lanes, this remains the wrong model and the geometry would have to change with it.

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

### Start — `/` → `wireframes/06_start_screen.json`

**What moved.** Four things, and only the first is visible at a glance:

1. **`logo_cloud` draws the wordmark, not `[LOGO]`.** The spec writes `[LOGO]` inside a
   cloud-shaped blob. The build draws a Skia path for the blob and the product's name — `lyra` —
   as React Native text over it, from **one** exported constant (`LYRA_TITLE` in `app/index.tsx`).
   The word is rendered exactly twice, both inside the lockup: the accessible label and the
   visible word, so a third spelling of the name cannot appear on the screen.
2. **`tap_to_start` does two jobs.** The spec's interaction is "Leave splash screen and enter the
   Home menu"; the build also calls `startMenuBgm()` on the same press.
3. **The diagnostics strip moved to Home.** `/` carried an instrument tray of dev links; it is now
   on `/home` (see the Home section).
4. **The stage is the safe area, not 16:10.** The screen passes `aspect={deviceAspect(...)}` to
   `DesignStage`, exactly as `/game` does, so the splash fills the phone instead of letterboxing
   into the middle of it. Every rect is still its wireframe percentage — of a canvas that is now
   the device's shape rather than the reference 16:10.

**Why.**

- `[LOGO]` is a placeholder, and `project-description.md` §3.1 bans shipping one. The name is
  `project-description.md` §2's, and the wireframe's own wordmark slot is where the sketch puts
  it, so drawing the real name there is the *only* reading that is not a placeholder.
- The second job is **decision 8** of the phase-6 plan. iOS will not start an audio session
  before a gesture (`src/spike/AudioProbe.tsx` is the probe that proved it), and this press is
  the app's front door — so one gesture starts the loop *and* navigates, rather than asking for a
  second privilege tap. The press is guarded by a ref checked and set synchronously before either
  job, so a fast double tap cannot push `/home` twice or create a second native player.
- The strip is an instrument tray, and it belongs on the hub a player sits on rather than on a
  splash they tap through. The move is the plan's (§ "Milestones", milestone 6).
- The 16:10 stage is the *wireframe's* canvas, and on a ~19.5:9 phone it costs real size: the
  letterbox leaves the card at 58 % × 62 % of a stage that is already only the middle band of the
  screen. Phase 4 made the same trade for gameplay (decision 1: "the canvas is a device fact"), and
  the splash is the screen where a zoomed-out card is most obviously wrong. The bug-fix pass took
  it here for that reason.

**What is preserved.**

- **Every `bounds_pct` on the screen** is transcribed into `START_LAYOUT` and converted through
  `menuRect` — the card, the logo blob, the prompt and the hamburger. `menuLayout.test.ts` audits
  the table against the spec file, and `menuScreens.test.ts` asserts no screen re-states a
  percentage and no screen hard-codes the `1600` canvas.
- **The logo's shape and position.** The cloud outline, its bumpy edge and its rect are the
  spec's; only what is *written inside* it changed.
- **The hamburger's destination.** The spec draws a corner control; the build's opens
  `/settings`, which is milestone 11's route.

**Recorded consequence — a rect's proportion relative to the 16:10 canvas changes.** Because
`menuRect` converts against the canvas the stage reports, a value like `logo_cloud`'s `38 %` is 38 %
of the *phone's* width rather than 38 % of 1600 design px. Positions stay percentages of the canvas
the spec describes, but a reader comparing two screenshots on different phones will find the card
wider in proportion on a wider phone. That is the trade the paragraph above accepts, and the
alternative — keeping the letterbox — is what the report asked to have removed.

**Recorded consequence — the splash is a one-way entrance.** Because `tap_to_start` pushes
`/home` and Home's return-to-start *replaces* back to `/`, nothing in the app pushes to `/`. That
is what lets milestone 12 give `/` a `fade_from_bottom` of its own while every other menu move
slides: there is no "back into the splash" transition to design.

### Home — `/home` → `wireframes/05_home_menu.json`

**What moved.** Four things:

1. **The Profile button opens an in-screen sheet, not a route.** There is no Profile screen in
   the ten spec files; `profile_button`'s interaction says only "Open Profile".
2. **The mascot gate means "off leaves the right half bare".** `settings.mascot` off draws
   neither the character nor the pet.
3. **The divider's bolt is a drawn Skia path with its own animated highlight.** The spec draws a
   jagged divider and `A_DIVIDER` says the divider is animated; it gives no path and no motion.
4. **The diagnostics strip arrives from `/`** (see the Start section above).

**Why.**

- **The sheet** is the smallest honest reading of "Open Profile" when no spec draws a Profile
  screen. **Decision 1** of the plan is that `menuLayout.ts` holds wireframe-derived rects only,
  so an invented panel lives with the screen that draws it, not in the table.
- **The mascot gate** is milestone 11's own gate wording, "mascot → Home is bare": hiding the
  mascot but leaving the pet standing on an empty patch of card reads as a bug rather than as a
  setting. So "off" hides both, and the right half is the divider and nothing else.
- **The bolt** is a drawing choice: the spec's `render_style` is a pencil sketch and this is a
  neon game (§3.6). Its path is authored once in the divider's 160 × 640 design-px box and scaled
  uniformly, so the bolt's angles are the sketch's angles at any stage size.
- **The animated highlight** is §3.6's "the neon lightning-bolt divider on Home is animated". The
  band travels along the bolt's upper segment, fading in and out, and the bolt's glow breathes
  under it — both on Reanimated rather than on the screen's Skia clock, so the one-clock,
  one-canvas composition milestone 4 chose is untouched.

**What is preserved.**

- **Every `bounds_pct`** is in `HOME_LAYOUT` and converted through `menuRect`, audited by
  `menuLayout.test.ts`. The divider is exactly at `{37, 18, 10, 64}`, which milestone 6's own
  gate names.
- **The divider's own two hues.** The highlight texture is generated in `#9dff3d` over a bolt
  stroked in `#5EE0C0`; milestone 12's neon pass did not change either, it **named** them
  (`neon.bolt`, `neon.sweep` in `theme.ts`) so the pair is a decision in one place rather than an
  accident of two `tools/artgen/palettes.mjs` entries.
- **The five destinations and their routes.** All five are wired to their real paths; four are
  routed, Profile is the sheet.

**Recorded consequence — the sheet's best scores all read `—` for the whole phase.** Nothing
writes `profile.bests` until Results lands (phase 7), so every row prints the no-record state.
That is honest — the sheet has to render "no record" anyway — and it means the sheet's verifiable
content this phase is the level and the coins.

### Song Select — `/select` → `wireframes/04_song_select.json`

**What moved.** Nine, transcribed from the list the screen itself carries in its header:

1. **The row levels are the real chart levels.** The sketch's four rows carry invented numbers
   (`1/5/8/10+` and three more sets); the build prints each song's four real `§3.3` levels, so
   every row differs from the sketch.
2. **Arrival is row 0**, not the sketch's lit third row.
3. **The vertical divider is derived**, not a typed percentage — the midpoint between the two
   group rects in the table.
4. **The selector moved inside the card, and its one chevron became two arrows.** The spec draws
   `difficulty_selector` at `{81, 47, 15, 6}` — off the card's right edge, in empty margin — with a
   bare `<` at its left and no rect for the glyph and no diameter for the medallions. The build
   derives the strip's rect from the card and the preview column (under Begin, one gutter clear,
   the column's own width), and puts an arrow at each end. The spec's own rect stays in
   `SELECT_LAYOUT` untouched, because the table is audited against the wireframe.
5. **Both arrows wrap** — left from `easy` lands on `expert`, right from `expert` on `easy`.
6. **The wash is `WASHES.cards`**, the menu family Home already draws; the screen has no wash of
   its own.
7. **The list's clip box is derived** — from the disk's left edge to the list's right edge.
8. **The refusal card** replaces Begin when a pair has no chart.
9. **The preview's text swaps on settle while its jacket cross-fades continuously.**

**Why.**

- The real levels are `A_DIFFICULTY`'s own reading: the annotation says the scale runs 1→16+ and
  the drawn numbers are illustrative, so the chart's header is the authority. Printing the
  sketch's numbers would make the medallion and the song disagree.
- Row 0 is what makes a clamped, non-looping carousel read correctly at **both** ends; opening on
  the sketch's middle row would put the first pair a swipe from a wall.
- The divider, the medallions' diameter and the clip box are all cases where a rect is described
  but no element carries one — so they are **derived from the table's own rects** rather than typed
  as new percentages, which is **decision 1**'s rule.
- The selector's move is a bug report, not a preference: drawn at the spec's rect it floated in the
  screen's right margin, and because it sat outside the card's 69 % width it forced the preview
  column to stay narrower than the space available. Inside the card it is both closer to the thing
  it selects and no longer stealing width from the preview.
- Two arrows, pointing the way they move. The single chevron pointed **left** and its handler added
  one to the tier index, so the only affordance on the screen moved the selection opposite to the
  direction it drew — the reported defect. `carousel.ts#stepDifficulty` owns the sign convention
  (left = easier, right = harder) and `carousel.test.ts` pins it.
- Both arrows wrap: a single affordance that is inert at one end is the dead button §3.1 forbids,
  and the medallions remain the direct path to any tier.
- `WASHES.cards` rather than a fourth wash: a new wash is phase-2/3 art work, not this phase's.
- The refusal and the text-swap split are both "what a player can actually see": Begin cannot
  navigate into a missing chart, and a two-string swap at a half-row boundary would be a React
  render mid-drag for no visible gain, where the jacket's four stacked images (weights summing to
  1, `carousel.ts#jacketOpacity`) fade in a worklet.

**What is preserved.**

- **Every `bounds_pct`** is `SELECT_LAYOUT`'s and converted through `menuRect`; `menuLayout.test.ts`
  audits the table. The screen adds no rect to it.
- **The carousel's feel**: the fan, the snap from any offset, the velocity bias and both clamps
  are `carousel.test.ts`'s, against the real table.
- **`SONG_LEVELS`' role.** It survives as the documented fallback for a pair with no chart and as
  the validator's oracle; the number a player sees comes from the chart header.

**Recorded consequence — every row is a different number from the sketch, and that is the
point.** A reader comparing the screen to `04_song_select.json` will find no row that matches its
drawn numbers. That is the deviation stated once, here, rather than four times as "wrong level on
row 2".

### Shop — `/shop` → `wireframes/07_shop.json`

**What moved.** Seven:

1. **The item cards are derived** from their grid box and the catalogue's shelf order, on a gap
   **borrowed** from `10_customization_menu.json#skins_grid` (cards 9.5 % wide on a 2.5 % pitch).
2. **SOLD items are drawn and inert** — hatched and slashed, a plain `View` with no press handler.
   **Vesper is the exception:** the sketch's second partner card is SOLD, and the build sells it.
3. **The content is taller than one canvas**, so the two tab jumps and the two scroll glyphs do
   something visible.
4. **The card's price line is `shopCardLabel`**, the shelf's own word — not the pop-up button's.
5. **A bought card is marked sold and stops opening**, by folding ownership into the same
   unavailable branch SOLD uses. It keeps its art: no hatch, no slash.
6. **A house-shaped way back to Home**, one per card — `07_shop.json` draws no exit at all.
7. **There is no SFX shop.**

**Why.**

- `07_shop.json`'s `items[]` carry a name, a price and a state but **no `bounds_pct`**, and
  `item_style` gives only appearance and two font sizes. So each card's box is arithmetic on its
  own grid box, and the 2.5 % gap is borrowed from the one spec that *does* state a grid pitch.
  This is why the derivation lives in `app/shop.tsx` and not in `menuLayout.ts`: **decision 1**
  keeps the table wireframe-derived, so an invented rect family belongs with the screen.
- SOLD drawn-and-inert is `07_shop.json`'s own `render_style` plus §3.5's "sold-out items are
  non-interactive and still visible". The card is a plain `View`, not a disabled `Pressable`, so
  there is no handler for a later edit to re-enable — `PillButton`'s absent-not-greyed doctrine
  applied to a card.
- The taller content: with content exactly one canvas tall, both cards already fit (`y: 10…50`
  and `52…92`), so the `scroll_down_hint` arrow and the two tabs would point at a gesture that
  moves nothing. The content is the wireframe's composition plus exactly the Partner card's top
  edge, so the maximum scroll puts that card at the viewport's top.
- The two labels exist separately because a card and a button say different things. A card states
  a **shelf fact** — `5,000`, or `SOLD` once there is nothing on the shelf to buy, which includes
  the case where you own it. The pop-up's button offers an **action** — `5,000`, or `Equip` once
  you own it, because that is what the press does. One shared string made a bought card read
  `Equip` and stay pressable: the reported *"buying something doesn't mark it as sold in the shop
  menu"*. `economy.ts#shopCardLabel` and `#purchaseActionLabel` are the two, and `economy.test.ts`
  pins them as a pair at the instant after a purchase.
- A bought card keeps its art and gets no hatch, because the hatch means **"never available"** and
  the art is what the player just paid for. It is a plain `View` either way, so the two causes of
  "cannot be bought" share one branch and one shape.
- **The way back to Home is invented, and the sketch is why it had to be.** `07_shop.json`'s
  `flows` offer `shop → skin_detail_popup` and `shop → customization_menu` and nothing else, and no
  element is an exit — so the shipped screen had no way out and locked the player in. One control
  per card (`settings.tsx`'s two-close precedent) because the screen scrolls and a single control
  would be off-screen half the time. It is a **house glyph that goes to the house**:
  `router.replace('/home')` always, never a history pop — the bug `select.tsx` and
  `customization.tsx` both record. The two rects live on the screen rather than in
  `menuLayout.ts`, for the same decision-1 reason the card rects do.
- **Vesper is sold, and that is the one place the catalogue overrides the sketch.** Drawn SOLD
  *and* left unowned, `partner_two` was unreachable from both directions: the Shop refused it
  `sold-out` and Customization could only answer `not-owned`. A creature the player can never have,
  on two screens that advertise it, is a bug rather than a shop. It is now a 10,000-coin shelf item
  — the price the sketch prints on the partner beside it — so the buy→equip round trip exists.
  `state/cosmetics.ts`'s header states the same, and `cosmetics.test.ts` pins it as an explicit,
  named exception so a second unrecorded disagreement still fails.

**What is preserved.**

- **Every one of the spec's ten rects** is `SHOP_LAYOUT`'s, placed through `menuRect`,
  re-origined into its card by `local()` where it is a child, and audited by
  `menuLayout.test.ts`. **Ten keys, ten references** — `shopScreen.test.ts` asserts the count so a
  lost tab or pill cannot make the check pass by iterating fewer.
- **Both coin pills draw one balance**, from one store read, because the wireframe draws the same
  `10,123` in both sections.
- **The shelf order** comes from `SHOP_SKIN_ORDER` / `SHOP_PARTNER_ORDER`, so a grid cannot
  disagree with the catalogue.

**Recorded consequence — the missing SFX shop is a recorded non-decision.** `A_SFX` ("can also
buy special SFX for rhythm gameplay") is a bracketed annotation with **no element and no rect**,
and this phase's description does not name SFX sales. So it is recorded, not invented — phase-6
plan **open question 7**. `A_SHOP_LABEL` is the same kind of annotation.

**Recorded consequence — the hero hand-off depends on a scroll offset.** Milestone 12 makes a
pressed card pass its preview's on-screen rect so the pop-up can grow the preview out of it. That
rect is only right when the live `contentOffset.y` is subtracted, so `handleScroll` writes the
offset to a **ref** rather than to state: a state write per frame would re-render both cards and
every preview at 60 Hz while a thumb is down.

**Recorded consequence — the hero still starts a little off, and the fit is not why.** The two
routes measure different stages: this screen's `DesignStage` fits its two cards onto the
**device-aspect** stage the phone actually has, while the pop-up computes a **16:10** one with
`computeStageRect`'s default. The flight is corrected for the letterbox margin and for the modal
fit's origin (`shop-item.tsx`), which removes the two offsets this pass introduced or exposed; what
remains is the difference between the two stages' rectangles. Fixing it properly means carrying the
Shop's fit through the route params, so it is recorded rather than half-corrected.

### Skin Detail pop-up — `/shop-item` → `wireframes/08_skin_detail_popup.json`

**What moved.** Five:

1. **The card is fitted to the stage**, with its type — the reported *"the pop-up to purchase items
   is too small"*.
2. **The flavour box grows from 3 % to 5 % tall** (`y: 36 → 41`), keeping the spec's top and
   width exactly.
3. **A deep link to a sold-out item renders `SOLD`**, and pressing it answers with the
   `sold-out` toast rather than being inert.
4. **The confirm button equips an item the player owns**, rather than attempting a second
   purchase. This is a bug fix, recorded because it changes the button's *meaning*, not just its
   action: the label has read `Equip` for an owned item since milestone 2, while the press still
   called `purchaseItem` and answered `already-owned`.
5. **This pop-up is one of three modals built with two different mechanisms** — see below.

**Why.**

- `modal_card` is 20 % × 40 % of the 1600 × 1000 canvas, so kept literally it covers about a third
  of a phone's stage and its 18 px flavour text lands near 7 dp — small enough to be reported.
  The enlargement is `screenShell.ts#modalFitFor`, a **derivation on top of** `SKIN_DETAIL_LAYOUT`
  rather than an edit to it: **decision 1** keeps every table wireframe-true and
  `menuLayout.test.ts` audits this one in four directions. It is `fitFor` with a larger inset
  (`MODAL_SHELL_INSET`, 4 % against the page's 2 %), because a modal has to stay visibly *inside*
  the screen it covers — the dimmed Shop behind it is the point of the `transparentModal`.
- The card is **centred on the stage rather than kept at the spec's `x: 31`**. The spec draws it
  off-centre because it also draws the Shop behind it at wireframe positions; the real Shop behind
  it is fitted too, so the modal has to sit over *that*. The wireframe's own x would put the card
  beside its own backdrop.
- Every rect goes through the fitted canvas and every design px through `drawScale` — the same
  two-step `DesignStage` performs for a page. Growing the card while leaving the fonts on the
  unfitted scale is the failure that typechecks and looks like a large modal with tiny text, so
  `skinDetailScreen.test.ts` pins both halves.
- `flavor_text`'s rect is 14 % × 3 % = **224 × 30 design px**, and the spec asks for 18 px type
  inside it: one line of roughly 24 characters, against catalogue lines of 55–65. Shrinking the
  font to fit would be the silent resize **decision 1** forbids, so the box keeps the spec's top
  and width and grows its height down to `price_button`'s own top edge — modal space the spec
  draws nothing in. **The fit does not fix this and does not claim to**: it is uniform, so every
  text-to-box ratio is exactly what the wireframe states. That is why the height deviation stays.
- The `SOLD` deep link is `economy.ts#purchaseActionLabel` testing `price === null` before
  ownership; that is milestone 2's decision about an item with no shelf entry, not this screen's
  to change. Pressing answers with the `sold-out` toast, which is true — the alternative, a button
  that reads `SOLD` and cannot be pressed, is a dead control on a screen the player can reach.
- The equip: a button whose word is `Equip` and whose effect is nothing is the reported defect, and
  the "do not pre-empt milestone 10" reason the old header gave has expired — Customization has
  owned the equip write since milestone 10, and this screen now calls the same `store.equipItem`.
  The branch is *owned and for sale*, not merely owned, so a SOLD-but-owned skin (`primary`) still
  produces the `sold-out` outcome the shelf promises. A confirmation toast is needed here and not
  on Customization, because there is no ring on this screen to show that anything happened.
- The modal split is **phase-6 plan risk 11**: `/pause` and `/shop-item` are `transparentModal`
  routes, while Settings' three-step delete chain is an in-screen overlay. Both are deliberate.
  The pop-up is a route because the Shop must stay **mounted** under it (plan **decision 4**), so
  a purchase notifies the store and both of the Shop's coin pills re-render with the scroll
  position untouched. The delete chain is an overlay because no route should have to carry a step
  number, and a swipe-dismissed route would break "cancel changes nothing".

**What is preserved.**

- **Every one of the seven rects** but `flavor_text`'s height is the spec's own, in
  `SKIN_DETAIL_LAYOUT`. What the fit changes is the **canvas** they are converted against, not the
  numbers: each is still `pct → canvas → stage px` through `menuRect`, then re-origined into the
  card. `skinDetailScreen.test.ts` asserts all seven keys are placed, and that each is converted
  against the fitted canvas.
- **The uniform scale**: the fit is one `scale`, so the card's 16 dp corners stay round, the
  art's proportions survive, and every ratio the wireframe states is unchanged.
- **The transparentModal registration**: `presentation`, `animation: 'fade'`, hidden header and
  `gestureEnabled: false` are pinned inside 400 characters of `name="shop-item"`, and the file
  holds exactly **two** `transparentModal`s — the pop-up and `/pause`.
- **The name and flavour** are catalogue data and the button's label is `purchaseActionLabel`, the
  pop-up's own function — distinct from the Shop card's `shopCardLabel` by design, so a bought
  card says `SOLD` while this button still offers `Equip`.
- **`SHELL_KEYS.skinDetail` stays undefined.** The pop-up is not a page and must not take the page
  fit; `screenShell.test.ts` pins both the absence and the modal fit's arithmetic.

**Recorded consequence — the hero starts from a rect only the Shop can measure.** Milestone 12's
hand-off passes the pressed card's preview rect as `fromX`/`fromY`/`fromW`/`fromH`. A deep link has
none of them, and a malformed one parses to `NaN`; either way `parseHeroRect` returns `null` and
the pop-up simply renders, with no flight. The alternative — animating from a garbage rect —
would send the preview to an undefined place, which looks like a crash rather than a transition.

**Recorded consequence — the fit made the hero's coordinate spaces explicit.** The flight now
subtracts the stage's own centring offset in the window and the fitted wrapper's origin, which the
old code did neither of; without both it would start `fit.scale` times too far from the card. A
residual offset remains because the Shop fits onto the device-aspect stage while this route
computes 16:10 — see the note at the end of the Shop section.

### Customization — `/customization` → `wireframes/10_customization_menu.json`

**What moved.** Five:

1. **A third partner card.** The catalogue has three partners, not two.
2. **An added house-shaped back affordance**, bottom-left inside the card.
3. **The locked rect names are not trusted for live state.**
4. **The scroll content is taller than one canvas.**
5. **There is no coin pill and no price.**

**Why.**

- `partner_grid` is 25 % wide holding two 10.5 % cards, but the catalogue has a mascot and two
  partners, and the equipped default (the mascot) must be re-selectable — otherwise buying a
  partner and equipping it makes the mascot unreachable from the only screen that equips. So the
  row carries all three at the spec's own card size and 12.5 % pitch. Reordering the catalogue to
  put Vesper second would edit `state/cosmetics.ts` and its test for a drawing choice.
- The back affordance is the `flows` list's own requirement (`customization_menu → home_menu` on
  "back/close") with **no drawn control**. The card's top-left is already the `skins_tab`, so the
  house glyph goes bottom-left, mirroring Home's `return_to_start`.
- The locked names: `skinPastelLocked` / `skinTropicalLocked` / `partnerTwoLocked` are the table's
  names for the wireframe's *first-launch* picture. Whether a card is hatched is decided from the
  live profile at render time, so buying Pastel and returning draws it owned and pressable **on
  the rect the spec calls locked**. The rect is a position; ownership is a fact about the store.
- The taller content is the Shop's documented compromise: both sections fit one canvas, so the
  scroll hint and the two tabs would otherwise point at a gesture that moves nothing. The spec's
  own `A_SIMILAR` ("looks very similar to Shop screen") is the reason to follow `shop.tsx`'s
  shape rather than invent one.
- No coin pill: `10_customization_menu.json` draws no balance and no price — this is the equip
  screen, and the Shop is where prices live. The `to Shop` button is the route to a price.

**What is preserved.**

- **The table's thirteen rects** — the card, both tabs, `to_shop_button`, both grids, the four
  skin cards, the scroll hint and the two named partner cards — are `CUSTOMIZATION_LAYOUT`'s,
  converted through `menuRect`, and this screen adds **no rect** to the table.
- **`(Not Owned)` is still the drawn default** for a fresh profile: the hatch and cross are drawn
  from live ownership, and a first launch owns neither Pastel nor Tropical, so the picture a new
  player sees is the sketch's.
- **Every press goes through `equipItem`**, the store's one write path, and every refusal is
  `equipMessage`'s own words, so the "to Shop" nudge is not a second sentence written here.

**Recorded consequence — the hatch-and-slash drawing exists in three files.** `shop.tsx`,
`shop-item.tsx` and this screen each have a local copy of the same Skia overlay. Unifying them
means editing two screens this milestone does not own, so the duplication is recorded rather than
taken.

### Settings — `/settings` → `wireframes/09_settings.json`

**What moved.** Five rects the sketch does not draw, plus one layout consequence:

1. **Export save data** and **2. Clear local cache** — two `ghost` pill entries in the card's
   lower right.
3. **The Haptics row** and its value box — a band just below the App card.
4. **The three-step delete dialog**, drawn in stage fractions.
5. **The coordinate-space consequence**: labels and controls live in *different* places in the
   view tree.

**Why.**

- §3.5's annotation says "transfer account + clear cache" and asks for them "implemented honestly
  as *export save data* / *clear local cache*". The plan's prose places them "under
  `profile_settings_label`, above Delete account" — but **the spec's own rects do not allow it**:
  the sliders end at 78, `profile_settings_label` occupies 79.5–83.5 and `delete_account_button`
  84–89. What *is* empty is the card's lower right, `x: 52…76`, so the two entries go there as a
  2 × 2 block with the label and Delete account.
- The Haptics row exists because §3.6 adds a master haptics toggle "not in the sketch, but a
  tester will want it", and §3.5 repeats it. The App card runs to `y: 90` and is full, so the row
  is a band just below it — inside the stage, reachable at zero scroll, and itself the thing that
  gives the scroll hint and the tab jump somewhere to travel.
- The delete dialog is drawn in fractions of the stage because it is a modal the sketch only
  *annotates* ("prompt MULTIPLE TIMES to make sure") and never draws. It sits in the **upper**
  half because in landscape Expo Go's keyboard covers roughly the lower half of the stage, and
  this chain's third step is the phase's only typed confirmation.
- The coordinate space: `MenuCard` is `position: 'absolute'`, and a stage `left`/`top` inside it
  lands double-offset (`shop.tsx#local` records the trap). So the cards draw their own children
  re-origined through `local()`, while **every label and every interactive control** is drawn in
  stage space over the cards — which is why a row's label is not nested inside the row's control.
  That is a layout consequence, not a style.

**What is preserved.**

- **Every one of the spec's rects** — the two cards, the tabs, all eight setting rows and their
  value boxes and steppers, the profile label and Delete account — is `SETTINGS_LAYOUT`'s,
  converted through `menuRect`, and audited by `menuLayout.test.ts`.
- **A setting row is still a group of boxes, not a row with insets.** Each element's own
  `bounds_pct` is authoritative, including the two stepper boxes that overlap and overhang their
  row's rect.
- **Every default equals `09_settings.json`'s value**, pinned by `settings.test.ts`, and every
  write goes through `state/settings.ts` — this screen decides no range, step, clamp or display
  string.
- **The kit, not a reimplementation**: `settingsScreen.test.ts` asserts the components come from
  `@/ui/components`.

**Recorded consequence — Android's hardware back leaves the screen rather than cancelling a
step.** The delete chain's three overlays are not routes, so a back press exits `/settings`
mid-dialog. This phase's target is iPhone in Expo Go, and the limitation is recorded rather than
half-fixed with a `BackHandler` nothing else in the app owns.

### Results — `/results` → `wireframes/02_results_screen.json`

**What moved.** Ten things, of which the first three are about *what the card says* and the rest
about how it is drawn:

1. **A `Great` row.** The sketch draws four judgements; the card draws five.
2. **Score and Accuracy rows**, which the sketch does not draw at all.
3. **GRADE is drawn once**, at `grade_value`, not twice.
4. **The row pitch is derived (33 design px at reference) instead of the sketch's 40.**
5. **The stamp is a PNG for three stamps and the word `FAILED` for the fourth**, letterboxed.
6. **The bubble's line changes on a failed run.**
7. **The jacket is cover-cropped** into the mascot slot.
8. **The divider is a straight rule**, where the sketch's is freehand and curves slightly.
9. **The continue arrow is a locally authored block-arrow path.**
10. **A refusal card** for a `/results` with no run behind it, which has no wireframe rect at all.

**Why.**

- **`Great`.** Phase 6's scoring is built on five judgements (`JUDGEMENTS` in `game/types.ts`,
  `judgementRows` in `game/handoff.ts`), and their sum equalling `noteCount` is the invariant the
  card exists to show. A card that dropped a judgement to match the sketch's pencil would break
  that sum, so the row is drawn and the sketch's four is recorded.
- **Score and Accuracy.** The spec's own `purpose` is a "post-song score breakdown", and the stats
  block is the only place either number can appear — the sketch simply omitted them. Both are
  formatted by `handoff.ts` (`formatScore`, `formatAccuracy`), so the card holds no arithmetic.
- **GRADE once.** The spec both lists a `GRADE` entry in `stats_block.rows[]` **and** gives
  `grade_value` its own rect at `{17, 58, 18, 6}`. Drawing the letter and the word at both would
  print the grade twice on one card; the rect is the more specific instruction, so it wins.
- **The pitch.** `stats_block` is `y: 24 h: 43` (240 → 670 design px) and `grade_value` starts at
  `y: 58` (580) with `clear_stamp` at `y: 57` (570). At the spec's `line_spacing_px: 40` the ninth
  and tenth rows land at 560 and 600 and sit *inside* the grade band. Ten rows in the 330 px between
  the block's top and the grade's top is a 33 px pitch, so the screen computes
  `rowPitch = (min(gradeValue.top, clearStamp.top) − statsBlock.top) / rows.length` and caps the row
  font from it. The block therefore cannot overflow into the grade however many rows a later
  milestone adds. The alternatives — a taller block, or a scroll inside the card — would move the
  audit table or invent an affordance the spec does not draw.
- **The stamp.** `STAMP_ICONS` in `handoff.ts` maps `clear`/`fullCombo`/`allPerfect` to the
  pipeline's `stamp-*` badges and `failed` to `null`, because a failed run's stamp *is* the word:
  a crossed-out `CLEAR` PNG under it would be two claims about one run, one of which says it
  cleared. The badges are 256 × 256 and the rect is 8 × 9 %, so the fit is `contain` — `cover` or
  `stretch` would squash a stamp that is meant to read as pressed on.
- **The bubble.** `A_MASCOT` gives the slot no failure state, and congratulating a player whose
  health bar emptied is the detail that makes a demo feel unfinished. So a failed run says
  `Don't give up!` instead of `Great Work!!`.
- **The jacket.** `A_MASCOT` says the off state shows "image of song disk jacket". The jacket is
  1600 × 1600 and the slot is 19 × 40 % (304 × 400 px), so `cover` crops horizontally; the
  alternatives were letterboxing a square into a portrait slot or distorting it, and a crop is the
  only honest fit. The material is a sleeve, and a sleeve is meant to be cropped.
- **The divider.** The spec calls it "faint … it curves slightly and is drawn freehand". A second
  Skia canvas for a 1 %-wide rule would be a whole drawing path for a decorative line, so it is a
  straight `View` on `colors.stageBorder` and the curve is not faked.
- **The arrow.** `02_results_screen.json` draws a "large outlined right-pointing block arrow", and
  `GLYPH_NAMES` (`ui/components/IconButton.tsx`) has no right arrow. Adding one would edit a
  component file this milestone does not own, so the path is authored in `app/results.tsx` on the
  same 24 × 24 grid the kit's glyphs use — the same trade milestone 5 makes for the mission tick.
- **The refusal.** `result() === null` is reachable by a deep link, a reload, a quit-then-back or a
  hardware restart, and a zeroed card would be a lie that looks like a bug. There is no rect for it
  in the spec, so it is a named card (`testID="results-refusal"`) with its own route to Song Select
  — the same recorded deviation Song Select's own refusal is.

**What is preserved.**

- **All nine of the spec's rects** — `results_card`, `results_title`, `stats_block`, `grade_value`,
  `clear_stamp`, `mascot`, `mascot_speech_bubble`, `next_arrow` and `divider_line` — are
  `RESULTS_LAYOUT`'s, converted through `menuRect`, and this screen adds **no rect** to the table.
  `menuLayout.test.ts` audits the table against `02_results_screen.json`; `resultsScreen.test.ts`
  iterates the table's keys to prove every one of them is placed.
- **`corner_radius_px: 24`** is `radii.card`, already transcribed.
- **The title is `RESULTS`**, in the spec's rectangular outline band, at its `font_size_px: 34`.
- **The five judgement counts are `judgementRows`'**, zeroes included, in `JUDGEMENTS` order, and
  the screen performs no counting arithmetic of its own.
- **The card and the refusal both `replace`**, never push: a results card is a destination, not a
  step in a stack a deep link may not have built.

**Recorded consequence — the stamp lands audibly now, and it is heard once.**
Phase 7 recorded that the stamp's settle (`motion.stampMs`) was drawn but not heard, because
`menuBgm.ts` deliberately does not allowlist `/results` and phase 9 owned sound design. **Phase 9's
milestone 5 has paid that.** `/results` still plays no menu music — it is not a menu route, and the
allowlist has not moved — but the stamp is now heard: `Stamp`'s settle effect calls
`playUiSfx('stamp-hit')` from `@/audio/SfxHost`, which is the app's one owner of the one-shots.

Three properties of that placement are deliberate rather than incidental:

- **In the settle effect, keyed on `[settle]`**, so it fires once per stamp mount. A store
  notification re-renders the card, and a call from the render body would replay the hit every time.
- **At the start of the settle, not at its end.** The settle *is* the impact; a delayed callback
  would need a `setTimeout` with its own cleanup for no perceptual gain.
- **The refusal card mounts no `Stamp`**, so a `/results` reached with no run behind it stays silent
  without a second guard — the refusal has no impact to sound.

The other half of what phase 7 recorded — the arrow's destination — moved earlier: `next_arrow` was
wired to milestone 5's `/rewards` before that screen existed, on Home's precedent for its three
unbuilt routes, and now opens a real Rewards card.

### Rewards — `/rewards` → `wireframes/03_rewards_screen.json`

**What moved.** Ten things, of which the first four are about *what the card says* and the rest about
how it is drawn:

1. **A `(progress/target)` caption on each incomplete mission row**, from `MissionState`.
2. **The just-completed row shows its payout** (`+100`) instead of a progress caption.
3. **The mission tick and the Song Select block arrow are locally authored Skia paths.**
4. **The run's real coins** stand where the sketch prints the literal `Coins + 10`, and the level is
   the live profile's rather than a static `LV 21`.
5. **The mission-row pitch is derived** from `mission_rows`' own height.
6. **The baseline rule is derived** from the two shortcuts' rect.
7. **The bar's fill is a flat neon rule**, where the sketch draws a teal diagonal scribble.
8. **The wash is `WASHES.results`**, the art the Results card already draws.
9. **The two panels are drawn as card-space backdrops**, with their contents as siblings.
10. **A refusal card** for a `/rewards` with no paid run behind it, which has no wireframe rect at all.

**Why.**

- **The caption.** `03_rewards_screen.json#mission_rows` is a `checklist` element and its third `rows[]`
  entry draws `(2/4)` — but the rows carry no `bounds_pct`, so the table does not place them and the
  spec never says which mission is at 2/4. The build draws `(progress/target)` from `MissionState`
  through `formatScore`, which means a four-figure target prints `(990/1,000)` rather than an
  unseparated run of digits. That is the app's one separator (`10,123` in the sketch's own `Owned:`
  line), and a caption that grouped differently from the balance two panels away would read as a bug.
- **The payout caption.** §3.5 says "completion awards coins which the Rewards screen reflects", and
  the sketch has no state for a mission this run completed. The coin panel's total is the aggregate
  that satisfies §3.5; a per-row `+100` in the caption slot is what makes the *row* responsible for the
  number the player is watching, so the row whose id is in `reward.missionsCompleted` shows it.
- **The two local paths.** `GLYPH_NAMES` (`ui/components/IconButton.tsx`) contains no tick and no arrow
  of any direction, and `IconButton.tsx` is not milestone 5's file. Both are authored in
  `app/rewards.tsx` on the same 24 × 24 grid the kit's glyphs use, which is the trade Results' block
  arrow already made for `next_arrow`.
- **The real coins.** `coinsFor` and the mission payouts are `reward.ts`'s and were paid once at the
  store's handoff; the card prints `coinsFromRun + coinsFromMissions` — one sum of two paid integers —
  and the balance is `profile.coins` as it stands. The sketch's `Coins + 10` beside `Owned: 10,123` is
  a drawing of "coins go up", not an amount.
- **The level value.** A run that crossed a level has `levelBefore` ≠ `levelAfter`, and the bar is still
  filling when the card is read. `formatLevelLabel(app.profile)` prints the level that is *true now*, so
  the label and the bar cannot disagree once the fill lands. The sketch's `LV 21` is a static example.
- **The row pitch.** `mission_rows` is `y: 44 h: 20` (200 design px) for three rows and the spec gives
  no per-row height, so the pitch is `missionRows.height / missions.length` and the row font is capped
  from it — Results' derivation, for Results' reason: three rows with captions must keep their baselines
  apart at a phone's `scale ≈ 0.39`, and a fourth mission must shrink the type rather than overlap.
- **The baseline.** The spec's card description says "a horizontal baseline near the bottom separates
  the card content from the two navigation shortcuts" and then gives it no element at all. Deriving it
  from `home_shortcut`'s and `song_select_shortcut`'s shared `y: 78` means it cannot drift away from the
  shortcuts it exists to separate.
- **The bar's fill.** The sketch fills the track with "teal/blue diagonal scribble". The build fills it
  with `neon.edge` inside the track's outline, because a scribble is a drawn texture and the honest
  cheap version of it is a `tintColor` that would flatten `TEXTURES.streak` to one hue — a visual change
  only a phone can judge, which is the same call `theme.ts#neon.bolt` records for the Home divider.
- **The wash.** `WASHES` has three entries and no rewards-specific one; `results` is the post-song art
  the card's sibling already draws, so the two screens read as one family rather than as a card on a
  bare stage.
- **The panels.** `coin_panel` and `missions_panel` are drawn as absolutely-positioned backdrops in the
  card's own coordinate space, with `coin_icon`, `coins_earned`, `coins_owned`, `shop_button`,
  `missions_title` and `mission_rows` as card-space siblings rather than children. Nesting them would
  reintroduce the double-offset trap `customization.tsx#local` and `IconButton.tsx` record, in six
  places at once; one level of `local(box, card)` is the whole conversion.
- **The refusal.** `reward() === null` is reachable by a deep link, a reload, a quit-then-back, a
  hardware restart, **and by starting a new run** (`clearResult` drops the reward/card pair at the next
  run's start). A card of zeroes would be a lie about the player's balance, so it is a named card
  (`testID="rewards-refusal"`) with `to Song Select` as its way out — the same recorded deviation Song
  Select's and Results' refusals are.

**What is preserved.**

- **All fourteen of the spec's rects** — `rewards_card`, `level_progress_bar`, `level_gain_label`,
  `level_value`, `coin_panel`, `coin_icon`, `coins_earned`, `coins_owned`, `shop_button`,
  `missions_panel`, `missions_title`, `mission_rows`, `home_shortcut` and `song_select_shortcut` — are
  `REWARDS_LAYOUT`'s, converted through `menuRect`, and this screen adds **no rect** to the table.
  `menuLayout.test.ts` audits the table against `03_rewards_screen.json`; `rewardsScreen.test.ts`
  iterates the table's keys to prove every one of them is placed.
- **`corner_radius_px: 26`** is `radii.rewards`, and both panels' `corner_radius_px: 14` is
  `radii.panel` — transcribed in `theme.ts`, each with its source named.
- **`Daily Missions` is underlined**, as the spec's `style.underline` says.
- **Both coin figures go through `formatScore`**, so this panel and the Shop's `CurrencyPill` cannot
  print `10,123` differently, and the coin is `ICONS.coin` — the one committed coin.
- **The three real missions** are the snapshot's (`missions.ts`'s labels and counters), with a drawn
  tick on a complete row and no caption on one that was already complete — which is the spec's second
  row exactly.
- **The bar's arithmetic is `reward.ts`'s**: `xpBarStages` supplies the legs, `formatXpGain` the label,
  and the screen contains no division by a level span. A level-up plays a leg to full and a second from
  empty to the carry, at `motion.xpFillMs` per leg.
- **`shop_button` pushes**, so Back is this card; **the two shortcuts replace**, so Back cannot return
  to a card for a run two screens ago.

**Recorded consequence — the bar fills audibly at the end, and the card is session-scoped.** Phase 7
recorded that the fill was drawn and not heard, and named the reason it must not be fixed with a player
of this screen's own. Phase 9's milestone 5 has fixed it the other way: `RewardsCard` passes
`onFilled={() => playUiSfx('purchase-chime')}` to its `XpBar`, and `XpBar` calls it where its leg chain
finds `stage === undefined` — after the `cancelled` guard and before the return.

That position is exact rather than approximate, and it is why the callback is on the chain rather than
on a mount effect or a timer: a level-up plays **two** legs (`xpBarStages`), so a chime at mount would
arrive while the bar was still filling, and one at a fixed delay would need `motion.xpFillMs ×
stages.length` — a duration this screen does not own — with its own cleanup for an unmount mid-fill. The
`cancelled` guard's precedence is the other half: a fill cut short by leaving the screen is silent. A
second visit to `/rewards` re-chimes without re-paying, which is consistent with this card's "a second
visit pays nothing" claim and cosmetic enough to leave.

`/rewards` still plays no menu music — it is not in `MENU_BGM_ROUTES`, and that allowlist has not
moved. The reward this screen reads is still a `sessionStore` slot, not persisted state: it survives
`clearRun` (so leaving and returning re-prints the same numbers rather than paying again) and is dropped
by `clearResult` at the next run's start and by phase 7's wipe. A deep link into `/rewards` on a cold
launch therefore reaches the refusal card rather than a restored reward, which is the honest rendering
of a screen whose subject is one finished run.

---

## Cross-cutting notes

Ten things this phase decided that are not screen-specific and do not belong in a row.

### The settings read happens once per run (decision 6)

Settings take effect **at the point of use**, read once per run, not through a subscription that
re-renders gameplay mid-song. Note Speed, Offset, Background Brightness, Tap Sounds and SFX Volume
are all resolved at run mount in `app/game.tsx`; BGM Volume is the one that is live, because the
menu loop is a menu concern and dragging the slider there should be audible. That split is
decision 6, and it is why a mid-song settings change cannot make a run behave differently from the
run before it.

**One divergence, added deliberately by phase 9's milestone 5: the *one-shots* read SFX Volume
live.** `playUiSfx` assigns `player.volume = sfxGainFor(snapshot().settings)` **at each play**, not
at mount, so dragging the SFX Volume slider in Settings is heard on the very next tick instead of
after a restart. The reason it does not conflict with decision 6 is that it is the same setting
answering a different question: a tap sound's gain is part of a run's *behaviour* (it is played
under the judgement arithmetic, and a mid-song change would make one run sound different from the
last), while a one-shot's gain is not an input to anything — no judgement, no score, no timing. A
volume slider that only took effect after a restart is the bug the slider exists to avoid, and the
host is the only place the two rules could have been confused, so the divergence is named here.
Milestone 10's playthrough should check it: drag SFX Volume to 0 and the next tick is silent, drag
it back and the tick after it is audible, with no restart in between.

### Tap-sound latency is deferred to phase 9 (risk 4)

The five note-voice players are created once at run start and released with the run's other
teardown, and a claimed note plays one gated by `tapSounds` and scaled by `sfxVolume` — so the
*function* is real. **The note type selects which voice** (`audio/noteVoice.ts`, one file per type),
so the pitch is feedback about *what* was hit; the original phase-6 policy was a rotation over the
note index, which told the player nothing and is gone. What is **not** built is latency compensation
and any per-lane pan policy. A player-initiated player still carries iOS's start-up latency, and
phase 6 has no device measurement that would justify a tuned offset. The deferral is recorded here
rather than half-built, because a guessed compensation delay is worse than none: it would be a
number that looks authoritative and cannot be checked by anything in this repository.

### The Results screen's thumbs-up pose exists now (phase 7)

`02_results_screen.json` draws a character pose on the Results screen, and when phase 6 closed no
such pose existed in `src/render/characters/` — the note here said so and said `app/results.tsx` was
still the phase-3 stand-in. **Both sentences are now false.** `pose.ts` has carried
`CharacterPose = 'idle' | 'thumbs-up'` since phase 6's milestone 4, and phase 7's milestone 4 draws
it: `app/results.tsx` mounts `Mascot pose="thumbs-up"` in the `mascot` rect, but **only when the
equipped partner is the mascot**. The two partners have no pose, and `CharacterProps` deliberately
omits the prop rather than let two partners silently ignore it — so passing it to every partner
would be a lie in the type. Equipping Pip or Vesper therefore draws that partner idle in the same
slot, which is the honest rendering of a pose only one character has.

### The thumbs-up pose now draws a thumbs-up (polish pass)

The paragraph above was true about the *prop* and wrong about the *picture*. Both hands were a bare
`Circle` with straight `strokeWidth` digits on it, and at the size the sketch's own slot gives them
they said the wrong thing: a smooth-edged ball with one long thin digit standing straight up out of
it is the middle-finger pictogram, not a thumbs-up, and the idle hand's two equal sticks, splayed
80.5° out of a ball with no third digit and no thumb, are a peace sign. A 34 px fist is 10 dp at
Results' `0.294`, and at that size the arrangement of digits *is* the whole gesture — there is no
detail left to redeem it.

The raised hand now lives in `src/render/characters/hand.ts` and is drawn as two different **masses**
rather than one ball with a different stroke on it:

- **`thumbs-up`** — a rounded-square fist with three knuckle cusps on the edge away from the head, and
  a short, fat, tapered thumb (0.45 fist-widths long) coming off one end with a valley cut into the
  silhouette beside it. Each part carries the same 4 px outline pass the head and skirt get, so the
  thumb is separated from the fist by 1.2 dp of line at Results.
- **`idle`** — one fused mitten whose three fingers all point the same way, separated by shallow
  notches rather than extruded as separate sticks, plus an opposing thumb. One direction cannot read
  as a V-sign at any size.

`hand.test.ts` pins what makes those shapes readable, as properties rather than coordinates: no
fingers more than 35° apart, three knuckles, every digit 15°–45° off the forearm, the thumb's
proportions, an outline of at least 1 dp at Results, and no ink inside the head or hair at any point
in the wave and sway (the face is painted *after* the arm, so ink that enters it is deleted rather
than overlapped). It cannot assert "this looks like a thumbs-up" — that is a person's judgement at
real size, which is what `scripts/hand-contact-sheet.mjs` renders for and what §13.10 step 5 of
`device-testing.md` asks for on the phone.


### The HUD composition is named, not taken

This file's Gameplay row records that "Phase 6 (menus and their layout pass) owns that
composition". Phase 6 read that as **naming** the issue, not as assigning the fix: phase 9's
description owns "polish", and the HUD is not a menu. So no HUD box moved in this phase, the
Gameplay row above is unchanged, and the composition remains a known open state rather than a
silent one.

**Extended by phase 9, milestone 4 — the composition still has not moved, and the motion has.**
§3.6 asks for "judgement pop animation, combo counter punch, health-bar shake on damage", and this
phase built exactly those three and nothing else. The decisions live in
`src/render/hudMotion.ts` — `COMBO_PUNCH_SCALE`/`_MS`, `JUDGEMENT_POP_SCALE`/`_MS`,
`HEALTH_SHAKE_PX`/`_MS`, and the three predicates `punchCueFor`, `popCueFor`, `shakeCueFor` — and
`Hud.tsx` renders them as three `useSharedValue`s with `Animated.View` transforms. It decides
nothing: every predicate is imported, and `hudMotion.test.ts` asserts the call sites exist so the
decisions cannot drift back into the component.

Three things about that are worth recording here rather than in the code, because they are the
kind of claim a reader compares against the sketch:

- **`judgementKey` is threaded from `app/game.tsx` as `state.lastJudgedIndex`, and the pop is keyed
  on it rather than on the word.** `judgement: string | null` is unchanged — the pop animates the
  word that was already there. Keying on the word would have made two Perfects in a row pop once,
  which is the observation §13.7 of `device-testing.md` exists to check.
- **Each motion fires on a *direction*, not on a change.** The combo punches only on an increase
  (a reset to 0 does not punch), the health bar shakes only on a decrease (a heal does not shake),
  and the judgement pops only when the key changed to something that is not `undefined` (so a
  re-render cannot re-pop, and an auto-miss with no note to name does not pop a stale word).
- **No box moved.** The transforms are relative, so every rect in the table above is still the
  rect the sketch draws; the HUD's *composition* remains open, exactly as the paragraph above says,
  and this milestone added motion inside it rather than taking it.

### Both post-song screens are silent, deliberately (decision 10)

**This is superseded — phase 9, milestone 5.** The paragraph this section was written with said both
screens were deliberately silent and that phase 9 had "one place to add them — `MENU_BGM_ROUTES` plus a
per-mount player following `app/shop-item.tsx`'s pattern". The first half is no longer true and the
second half is not the shape that was taken, so both are replaced here rather than left to be read as
current.

**What is now true.** `/results` plays `stamp-hit` and `/rewards` plays `purchase-chime`, through one
owner: `src/audio/SfxHost.tsx`, mounted once in `app/_layout.tsx` immediately after `MenuBgmHost` and
before `SaveHost`. No screen creates a player; `playUiSfx(cue)` is a module function that four call sites
use (the kit's `Stepper`/`ToggleRow`/`SectionTab`, Results' stamp, Rewards' bar, and the break window in
`app/game.tsx`), and the four native players are created on the host's mount and released on its unmount.

**What is still true, and why it was never the same question.** `/results` and `/rewards` remain outside
`MENU_BGM_ROUTES`, so **no menu music plays there** — the loop is a menu's, and neither screen is a menu.
A one-shot is the opposite kind of sound: it belongs to an event on the screen rather than to the screen
itself, which is why `sfx.ts`'s route gate is an **exclusion list** (`['/game']`) rather than a copy of
the loop's allowlist. Copying the allowlist would have kept exactly these two screens silent — the
reasoning this section used to record is the failure mode the new policy is shaped to avoid.

**And the phase-7 warning was right about the shape, wrong about nothing else.** A per-screen player
would indeed have been a second audio owner competing with `useSongClock.ts`'s `doNotMix` session. So
the host **never calls `setAudioModeAsync`**: the session belongs to `MenuBgmHost` (the loop) and the
song clock, and the one-shots inherit whatever exists. The cost is named rather than hidden — a tick
pressed before the tap-to-start gesture may be inaudible on a cold start, because iOS has not been given
a session yet — and it belongs in the playthrough, not in a fix here.

**Two players still exist for `purchase-chime`, and the second one is deliberate.**
`app/shop-item.tsx` keeps its own chime, created and released per mount, with its own `sfxGain` clamp.
It is phase 6's screen, `skinDetailScreen.test.ts` asserts the player it creates, and migrating it would
edit a phase-6 file and a phase-6 assertion for no behavioural gain. A reader who counts two players for
one asset has found the recorded reason rather than a bug; collapsing them is a later cleanup, not a
missed detail of this milestone.

### The judgement rows are five where the sketch draws four

`02_results_screen.json#stats_block` draws four judgement lines, and phase 6's scoring was built on
five (`JUDGEMENTS` in `game/types.ts`, `judgementRows` in `game/handoff.ts`). Their sum equalling
`noteCount` is the invariant the card exists to show, so the `Great` row is drawn and the sketch's
four recorded — see the Results row above. This note exists because the deviation recurs: any later
screen that prints the five counts inherits it, and a card that dropped a judgement to match a pencil
drawing would break the sum rather than the layout.

### The missions' progress caption is the build's, not the sketch's

`03_rewards_screen.json#mission_rows` draws `(2/4)` on one row and nothing on the others, but it never
says which mission that is and gives the rows no rects at all — so the sketch is drawing "a row can
show progress", not a value. The build draws `(progress/target)` on every incomplete row from
`MissionState` through `formatScore`, a `+{rewardCoins}` payout on a row this run completed, and
nothing on a row that was already complete. The target is the mission's own (`2`, `1,000`, `500` per
§3.5), so `(2/4)` can only appear if a mission's target is 4 — the numbers are never the literal.

### The reward slot is session-scoped, and that is the payment's proof

The reward `/rewards` draws lives in `sessionStore`, written once at the handoff and read
unsubscribed; it is **not** persisted state. It survives `clearRun` — leaving to Shop or Home and
coming back re-prints the same numbers, because reading is not paying — and is dropped by
`clearResult` when the next run begins, and by the wipe. That scope is what makes "a second visit pays
nothing" checkable: a force-quit on this card keeps the coins (the award landed before `/results`
drew), while a deep link on a cold launch reaches the refusal card rather than a restored reward. A
persisted reward would show a card for a run the save does not remember.

### The survey screens have no wireframe of their own (phase 8, decision 8)

Phase 8 adds three screens the sketches do not draw: `/seq`, the Single Ease Question modal, and
`/sus`, the System Usability Scale questionnaire (with the survey screens' entry point being the
Test Kit panel in Settings). Neither is a wireframe screen, so **the screens table gains no row** —
it stays at ten, and `wireframeMapping.test.ts` asserts that number. The sketches are a record of
the menu flow as it was drawn; a questionnaire is research instrumentation rather than a screen the
design brief covers, and adding a row for one would make the table's own claim ("one row per
wireframed screen") false while looking more complete.

Two smaller departures ride with it, both in Settings and both inside the invented band below the
Haptics row rather than in any rect the sketch draws:

- **Settings gained a Test Kit panel** — §3.7's four tasks, *Start task*, the last timings — and a
  **SUS entry** pill beneath it. Both are drawn from local `StageRect` constants in
  `src/ui/TestKitPanel.tsx` rather than from `src/ui/menuLayout.ts`, which is what keeps
  `menuLayout.test.ts`'s 117 unchanged. Their positions are a build decision, not a sketch's.
- **The panel extends the scroll content past the wireframe's.** `09_settings.json` draws a card
  stack that ends at the Haptics row; the build's Settings now scrolls further, and the scroll hint
  in the gap between the two cards is the affordance that says so. A tester following the sketch
  alone would not scroll and would not find the kit.

**Recorded consequence.** The mapping record now describes a screen whose content is longer than its
drawing, which means a reader comparing the two will find more on the phone than on the sketch. That
is intended and this note is the reason — but it is a **prose** claim that a test can only check
structurally (the needle below is present), not a sentence anything verifies is true.

---

### The page fills the phone, and the canvas stays 16:10

The report was *"in all of the screens other than gameplay, the page contents are contained in a
rounded green box, but the box does not take up the whole screen."* It had two causes, and both are
fixed in `DesignStage` rather than in the nine screens.

**Cause 1 — the stage letterboxed.** `DesignStage`'s default `aspect` was the wireframe's 16:10, so
on a ~19.5:9 phone every menu drew into a 16:10 band with black bars above and below it. Gameplay and
Start passed `aspect={deviceAspect(...)}` and filled the phone; the other seven passed nothing. The
**default** is now the safe area's own shape, so every route fills the screen and an explicit `aspect`
is the exception rather than the rule.

**Cause 2 — the card covered only its wireframe fraction.** Filling the stage does not fill the card:
a `pct` rect is still the same `pct` of whatever canvas it is measured on. Start's card is
`58 % × 62 %`, so on a 19.5:9 phone it occupied about **36 %** of the screen's area *after* the
letterbox was removed. So each menu now passes its **shell** — the screen's own table plus the keys
that name its page — and `src/ui/screenShell.ts#fitFor` unions those rects and maps the whole drawing
onto a near-full-bleed shell with one uniform scale and one translate. Measured on an 844 × 390 dp
safe area, the page's share of the screen becomes: Start 36 % → 86 %, Home 41 % → 87 %, Select
38 % → 77 %, Shop 39 % → 53 %, Settings 42 % → 60 %, Customization 43 % → 72 %, Results 37 % → 78 %,
Rewards 53 % → 89 %.

**What is preserved.** Every number in all nine `menuLayout` tables. `menuLayout.test.ts` audits them
against the committed spec in four directions and still passes, because the enlargement is a
derivation *on top of* the tables rather than an edit to them — `screenShell.test.ts` asserts the two
cards a reader would be tempted to enlarge are still the wireframe's `{18,17,58,62}` and
`{11,18,62,66}`.

**Recorded consequence — the canvas a `bounds_pct` is measured against is still 16:10.** This is the
one decision here worth arguing, because the obvious implementation is to give the pct grid the
phone's own aspect as its canvas. That stretches every rect horizontally by the ratio of the two
aspects: a card whose wireframe proportions are `2.01 : 1` becomes `2.71 : 1`, a 31 % stretch that
turns round corners into ellipses and makes every text box wider than the type it holds. That variant
was built, measured and rejected; the fit is uniform instead, which is why a fitted page fills the
phone's **height** and most — not all — of its width. On a 16:10 stage the fit degenerates to the
margin only, so the device shape this build's session used looks as it did.

**Recorded consequence — a wireframe rect that hangs outside its card stays outside it.** Two do:
Song Select's `difficulty_selector` (`x: 81`, past a card ending at `78`) and Customization's
`scroll_hint` (`x: 74…82`, past a card ending at `72`). The first is not drawn at all — `select.tsx`
derives its strip inside the card, its own deviation 4 — and the second **is** drawn but is clipped by
its card's `overflow: 'hidden'`, so it is not visible in the build today and the fit neither hides nor
reveals it. That is a pre-existing defect this pass found rather than caused; fixing it means moving
the rect, which is a bigger deviation than this report asked for. `screenShell.test.ts` names both and
asserts the handling, so a later change that starts drawing the hint inside the card fails there with
the reason attached rather than silently.

**Recorded consequence — the Skin Detail pop-up is the one menu table with no *page* shell.** It
asks for `modalFitFor` instead, so its card grows to a legible size while the dimmed Shop stays
visible at the edges: a page fit would fill the screen and hide the screen the modal is a modal
*of*. The distinction is the point, not an omission — `SHELL_KEYS.skinDetail` stays `undefined`
and `screenShell.test.ts` asserts both halves, so "the pop-up is not in this table" reads as a
decision rather than as a forgotten row. The pop-up's own section records the fit, its centring and
the residual hero offset it made explicit.

---

## Adding a row

When a later phase deviates, add the row to the table and a section under it with the same four
parts: **what moved** (the spec's value and the build's), **why** (the decision that authorised it,
by phase and number), **what is preserved** (field by field), and any **recorded consequence** the
deviation creates that this phase is not fixing. The point of the file is that a reader can tell a
deliberate departure from a bug without reading the diff.
