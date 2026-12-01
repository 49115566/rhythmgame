# Phase 4 — Phase 3 Polish: Implementation Plan

## What this phase delivers

The approved description (§ "Phases", phase 4) gives this phase five jobs, in one paragraph:

> Resolves failing phase 3 exit gate Makes gameplay space span phone width rather than be square
> Makes notes larger for visibility Makes hitbox match in size Makes gameplay look better without
> doing phase 8 work (e.g. making cooler looking lanes and diamond

Read as a list, that is:

1. **Close the phase-3 gate that was left open.** `lyra/docs/gameplay-tuning.md` §8 records the
   clock's retirement criterion as **not met** (p95 22.25 ms against 12, max 141.12 ms against 30),
   §3.5/§4/§5 record no gameplay figures because Route B never ran, and §9 records the fallback rung
   as **not chosen**. All three are owed.
2. **Gameplay spans the phone's width.** Today the playfield is 272 pt wide on a ~750 pt-wide
   landscape window — 36 % of the available width, and very nearly square.
3. **Notes are bigger.**
4. **The hitbox matches the note/target size** — the drawn ring is 5.2 pt of radius against a 29.6 pt
   touch radius.
5. **The playfield looks better** — lanes and diamond — without doing phase 8's animation work.

No charts (phase 5), no menus (phase 6), no Results/Rewards/settings store (phase 7), no particles,
beat-synced lane glow, judgement pop, combo punch, or break supernova (phase 8). The judgement
arithmetic, clock semantics, scoring and session reducer are not re-tuned here beyond the one clock
change decision 5 argues for and actually measures.

The phase ends with something it does not have today: a gameplay screen that fills the phone, notes
a thumb can see, targets you can see as big as the area you can hit, and a tuning document whose
gate is **closed** — a criterion verdict and a named fallback rung, whichever way the measurement
falls.

## Repository state this plan is written against

Verified in the worktree at `67dd366` (the phase-3 close, `Land project-description.md`).

**Code that exists and this plan changes.** Nothing below is predicted from the plan; each line was
read in this worktree.

- `lyra/src/game/geometry.ts` (330 lines) — the layout contract. Exports `PLAYFIELD_PCT {27,14,46,68}`,
  `VANISHING_POINT_PCT {50,48}`, `SPAWN_BOX_PCT {44,38,12,16}`, `PLAYFIELD`, `VANISHING_POINT`,
  `SPAWN_BOX`, `PLAYFIELD_CORNERS`, `PLAYFIELD_DIAMOND` (edge midpoints), `PLAYFIELD_DIAMOND_PATH`,
  `PLAYFIELD_CENTRE`, `rayBoxExit`, `LANES` (four `{id, from, to}`), `LANE_ORDER`, `LaneIndex`,
  `laneById`, `laneByIndex`, `laneLength`, `laneUnitOutward`, `laneAngleDeg`, `notePositionAt`,
  `hitTargetCentre`, and `hitTargetRingRadius = 14`. Every consumer is a module-level constant, which
  is why the width job is a refactor rather than an edit: **the layout has no parameter for canvas
  width.** Its own header records the wart this phase can now remove — `SPAWN_BOX_PCT` is centred at
  y = 460 while the playfield centre is y = 480, so upper lanes are 370.3 px and lower lanes 412.6 px.
- `lyra/src/design/canvas.ts` — `DESIGN_CANVAS {1600,1000}`, `DESIGN_STAGE_ASPECT = 1.6`, no imports.
- `lyra/src/ui/stageMetrics.ts` — `StageMetrics`, `computeStageRect(window, insets)`. The aspect is
  **hardcoded** to `DESIGN_STAGE_ASPECT` in three places inside that function, so a gameplay screen
  cannot ask for a different shape.
- `lyra/src/ui/DesignStage.tsx` — the letterboxing root of every screen; re-exports
  `computeStageRect`, `DESIGN_CANVAS`, `DESIGN_STAGE_ASPECT` and the metric types. Fourteen files
  import it, so its prop change has to be additive.
- `lyra/src/game/tuning.ts` — `HIT_RADIUS_DESIGN_PX = 80`, `BREAK_RADIUS_DESIGN_PX = 170`,
  `hitRadiusPxFor(type)`, `JUDGEMENT_WINDOWS` (easy 70/125/160/215 … expert 35/75/110/160),
  `travelMsFor`, `NOTE_SPEED_DEFAULT = 11`.
- `lyra/src/render/layout.ts` (479 lines) — `NOTE_CELL_DESIGN_PX = 56`, `NOTE_SCALE_AT_SPAWN = 0.4`,
  `NOTE_SCALE_AT_TARGET = 1`, `ALPHA_RAMP_PROGRESS = 0.08`, `CULL_MIN_PROGRESS = 0`,
  `CULL_MAX_PROGRESS = 1.2`, `songTimeToProgress`, `noteScaleAt`, `isNoteVisible`, `alphaAt`,
  `spriteRotationDeg`/`Rad`, `holdBodyLengthPx`, `holdPieces`, `holdBodyGeometry`, `spriteBoundsAt`,
  `rectInsideCanvas`. Pure, no React Native, tested by `playfield.test.ts` in Node.
- `lyra/src/render/Playfield.tsx` (219 lines) — draws the background (`fit="cover"`), a black
  brightness overlay, four `LaneRay`s as plain `Line`s, the diamond `Path`, four corner `Circle`
  rings at `hitTargetRingRadius`, and a break ring at `hitTargetRingRadius * 2.4`. Module-private
  `PALETTE = {lane:'#5EE0C0', diamond:'#F2F2F7', target:'#F2F2F7', breakTarget:'#FFD166'}` — **one
  palette for all four songs**. It does **not** draw the playfield rectangle the wireframe specifies
  (`01_gameplay_screen.json` gives `playfield` a stroke and `corner_radius_px: 12`).
- `lyra/src/render/NoteSprite.tsx` — `NOTE_SKIN_ID = 'default'`, `NOTE_SOURCE_SCALE =
  NOTE_CELL_DESIGN_PX / ATLAS_MAP.cellSize`, `useNoteSkinImage`, the clipped-frame and 9-slice hold
  drawing. It reads the note cell size from `layout.ts`, so a constant change flows through with no
  edit here.
- `lyra/src/render/Hud.tsx` — `HUD_PCT` copied from the wireframe's `bounds_pct`, `stageStyle`
  converting pct → design px via `pctRectToCanvas` (**which uses the fixed `DESIGN_CANVAS`**) →
  stage px via `canvasRectToStage(rect, scale)`.
- `lyra/src/game/song.ts` — `resolveSong({meta, chart, travelMs})` attaches `geometry` and `target`
  (`hitTargetCentre(geometry)`, or `PLAYFIELD_CENTRE` for a break) to every `NoteInstance`.
  `lyra/src/game/playable.ts` binds it to the registry: `loadPlayableSong(songId, difficulty, travelMs)`.
- `lyra/app/game.tsx` — the gameplay route: `DesignStage` root, `Canvas` with one
  `transform={[{scale: metrics.scale}]}`, `Playfield`, `NoteLayer` (`memo`, one `NoteSprite` per note),
  `GameSurface`, `Hud`, `DevOverlay`, the countdown and the SONG CLEAR card.
- `lyra/src/game/clock.ts` (469 lines) — `AudioAnchorClock` with `ingest`, `timeAt`, `state`, `reset`;
  `RATE_WINDOW_MS = 2000`, `RATE_MIN/MAX = 0.98/1.02`, `RATE_MIN_SAMPLES = 8`,
  `DEGRADED_AFTER_MS = 250`, `BACKWARDS_TOLERANCE_MS = 50`, `fitRate`, `summarise`,
  `DistributionSummary`, `EMPTY_DISTRIBUTION`. Its `anchor()` returns **the freshest accepted
  sample**, and its own header says: "Anchoring on the fitted line instead would be smoother and is a
  refinement milestone 9 can make once the measured numbers exist."
- `lyra/src/game/useSongClock.ts` — `UPDATE_INTERVAL_MS = 100`, the three anchor shared values, the
  ingest effect that computes `residualMs` **before** the ingest, and the `useFrameCallback` that
  restates `anchor.audioMs + (frame.timestamp − receivedAtMs) × rate`.
- `lyra/app/dev/clock.tsx` — `/dev/clock`, `ClockDiagnostic` + a default-export `ClockRoute`, the
  two distribution panels, `buildReport`, and a Copy button.
- `lyra/scripts/check-tuning-doc.mjs` — `checkTuningDoc(markdown)`, `--self-test`, and rule 7, which
  **accepts** `not chosen` in §9 provided the "Why" row carries two figures. That rule is exactly
  what keeps the phase-3 gate open.
- `tools/artgen/palettes.mjs` — `SONGS` (per-song `glow`, `wash`, `jacketAccent`, `bgMid`, `bgEdge`),
  `DIFFICULTY`, `NOTE_SKINS`, `ICONS`, `WASHES`. Verified importable from Node in this worktree.
- Tests that encode the current layout and will have to move:
  `lyra/src/game/geometry.test.ts` (exact `PLAYFIELD`, corners, diamond path, lane lengths 370.321 /
  412.607, lane angles, and `assert.equal(hitTargetRingRadius, 14)`),
  `lyra/src/render/playfield.test.ts` (the sprite-inside-canvas sweep over every lane × skin × type ×
  1 % of progress, ~4000 cases), `lyra/src/game/judgement.test.ts` (its own copy of the ring radius
  14 at line 379, and the non-overlap assertion), `lyra/src/game/chart.test.ts` and
  `lyra/src/game/session.test.ts` (both call `resolveSong`).

**Measured, not assumed.** Two numbers below come from the committed values; one comes from phase 3's
recorded device session.

| Fact | Value | Source |
|---|---|---|
| Recorded stage on the phone | 592 × 370 pt, scale 0.370, height-bound | `gameplay-tuning.md` §3.1 |
| Implied safe landscape area | ~750 × 370 pt (unused width ≈ 2 × 79 pt = 21 % of it) | derived from the stage's own centring offset |
| Playfield on screen today | 272 × 252 pt — 36 % of the width, and square to within 8 % | 0.46 × 592, 0.68 × 370 |
| Lane lengths today | upper 370.321 px, lower 412.607 px — **11.4 % apart** | `geometry.test.ts` |
| Note ink today | tap 186/256 × 56 = **40.7 design px = 15.1 pt** | atlas + `NOTE_CELL_DESIGN_PX` |
| Drawn target ring today | r = 14 design px = **5.2 pt** (10 pt across) | `hitTargetRingRadius` |
| Touch radius today | 80 design px = **29.6 pt** r (59 pt across); break 170 = 62.9 pt r | `tuning.ts` §7.3 |
| Requested status cadence | 100 ms, delivered 100.01 mean / 104.90 p50 / 115.67 p95 / 145.99 max | `gameplay-tuning.md` §3.2 |
| Anchor error | p95 22.25 ms, max 141.12 ms, mean signed −0.68 ms | `gameplay-tuning.md` §3.3 |
| Fitted audio rate | 0.9979 (≈2100 ppm slow) — negligible per window, and inside the clamp | `gameplay-tuning.md` §3.4 |
| Doc gate today | `npm run doc:check` **exits 0** — the door is shut on a document that says *not met* | ran it in this worktree |

That last row matters for scoping. The phase-3 gate is *not* a failing script; it is a **verdict**, and
`check-tuning-doc.mjs` is deliberately written to accept a recorded failure (§"Exit 0 means complete
and honest, not green"). So "resolving the failing exit gate" cannot be satisfied by making a checker
pass — it needs a measurement and a decision, which is what decision 5 and milestone 7 are for.

**What does not exist:** `.agent/checks.json` (so the project declares **no check tiers**, and every
milestone below is `**Tier:** none` — see Verification), and `lyra/node_modules/` (so nothing
typechecks, tests or bundles until `npm install` runs once; `npm test` currently dies with
`Cannot find module '@/assets/types'` because `expo/tsconfig.base` supplies the `baseUrl` the `@/*`
alias needs). `lyra/docs/wireframe-mapping.md`, promised by `project-description.md` §5.2, is also
missing — and this is the first phase to deviate from a wireframe layout, so it is this phase's to
start.

## What "resolving the failing phase-3 exit gate" can honestly mean

The temptation is to treat the gate as "make p95 ≤ 12". That is not achievable by decree, and a plan
that promised it would be lying. What *is* achievable in one phase, and what the evidence in the
repository actually points at, is three concrete things:

**(a) The criterion is measured at a cadence this build chose, and never justified.** §3.2 shows the
platform honours the request: requested 100 ms, mean 100.01 ms. So `UPDATE_INTERVAL_MS = 100` is a
constant nobody measured against the criterion — §9 says so in as many words and proposes the
experiment: one repeat of Route A at a smaller interval. That experiment has never been run.

**(b) The residual's *max* is gap-bound; its *p95* is not.** This is the analysis §3.3 could not
complete, and it changes what to expect from (a). `timeAt` extrapolates from the freshest anchor, so a
residual can only grow while no sample arrives. Max residual 141.12 ms sits just inside max interval
145.99 ms — consistent with gap-bound. But **p95 residual 22.25 is 19 % of p95 interval 115.67**, so
at the 95th percentile the residual is *not* the gap. With the fitted rate at 0.9979 (a 0.21 % error,
contributing ≈0.24 ms across a 115 ms gap) the gap cannot explain 22 ms of p95 either. What is left
is per-sample noise: the platform's reported position is quantised and its arrival time is jittery,
and *that* component does not shrink when samples arrive more often. So the cadence experiment in (a)
should be expected to fix the **max** and only partly fix the **p95**. Anyone who assumes "10× the
samples, 10× better p95" will misread the result.

**(c) There is a change already recommended by the code that addresses the noise half.** `clock.ts`
anchors on the freshest sample and its header names the alternative: anchor on the least-squares
**fitted line**, which is smoother, and which milestone 9 never made. Because the worklet's expression
is `anchor.audioMs + (t − anchor.receivedAtMs) × rate`, publishing the fitted line *evaluated at the
last sample's arrival time* reproduces the fitted line exactly under that same expression — so this
is a change to `anchor()` and `rateAt()` and nothing else: no worklet change, no monotonicity change,
no rejection change. Smoothing ~20 samples reduces the noise term by roughly √20 ≈ 4.5×, which is the
order of correction the p95 needs. Decision 5 records the arithmetic.

So the phase resolves the gate by doing (a) and (c), **measuring** the result once on the phone, and
then **applying a decision rule fixed in advance** (so the outcome is a record either way, not a
negotiation):

| If the session's Route A measures… | Then |
|---|---|
| p95 ≤ 12 ms **and** max ≤ 30 ms | criterion **met**; the phase-3 risk is retired; `gameplay-tuning.md` §9 reads `not applicable — the criterion was met` |
| either bound still missed | rung **(a)** is exhausted (fitted-line anchoring *is* interpolation between samples), so the **chosen rung is (b)** — the looping-buffer metronome — recorded with its cost in §9's "What it costs" row. Rung (c) is not reachable before (b) is tried |

The plan commits to that rule rather than to a number. That is the honest form of the promise, and it
is what lets milestone 7's checker demand a *named* rung instead of the `not chosen` that passes
today.

## The technical decisions this plan makes

Each says what it decides, why, and what evidence backs it. Every one of them is load-bearing for at
least two milestones.

### 1. The gameplay canvas is 1000 design units tall and as wide as the device

This is the whole width job, and getting it exactly right is what keeps the change small.

Today `computeStageRect` fits a fixed 16:10 rectangle inside the safe area. On a 19.5:9 phone in
landscape that is height-bound: the stage is `1.6 × availableHeight` wide and the rest is black
letterbox. On the measured 592 × 370 stage that is ~79 pt of pillar per side.

The fix is not "a wider fixed canvas" — 2400×1000 (the background art's own size) would still
letterbox, because a phone is 2.166:1 and that canvas is 2.4:1. The fix is to make the gameplay
canvas's **width a device fact** and its **height a design constant**:

```
canvasHeight = 1000                          (DESIGN_CANVAS.height, unchanged)
canvasWidth  = round(stageAspect × 1000)     (the device's own landscape aspect)
scale        = availableHeight / 1000        (independent of width)
```

Three consequences, and all three are why this is the right shape rather than merely a workable one:

- **The vertical geometry does not move.** `y = 140` (playfield top), `y = 820` (bottom), `y = 480`
  (centre and vanishing point), the health bar at 83 %, the HUD's vertical boxes — every one of them
  is already a design-px `y` in a 1000-tall canvas and stays identical. Only `x` changes. So the
  change cannot disturb judgement, the timing model, the countdown, the HUD's vertical layout, or any
  radius.
- **`PLAYFIELD_CENTRE === VANISHING_POINT` survives by construction**, because both are computed as
  `(canvasWidth/2, 480)`. Phase 1's consistency assertion — kept through phase 3 — keeps meaning
  something.
- **The scale is `availableHeight/1000` whatever the width**, so no design-px size changes meaning
  when the phone rotates between two landscape aspects or the app runs on a different device.

At the measured safe area that is a **2027 × 1000** canvas. The real number is read at run time; 2027
is what the measured 592 × 370 stage implies for a 750 × 370 safe area, and it is the number the
tests pin alongside 1600 and 2600.

The menus keep 16:10 (`DESIGN_STAGE_ASPECT`), because their layouts *are* the wireframe's pct grid
and phase 6 will build to it. So this is a gameplay-only aspect, expressed as an extra optional
argument and a canvas field on `StageMetrics`, not a global change to `DesignStage`.

### 2. The layout becomes a pure function of canvas width

`geometry.ts`'s constants cannot stay module-level singletons and still be device-correct, but
ripping them out would churn fifteen files and every test. So:

```ts
export type GameplayLayout = { canvasWidth; playfield; vanishingPoint; spawnBox;
                               corners; lanes; diamond; diamondPath; centre; ... };
export function gameplayLayout(canvasWidth: number): GameplayLayout;
```

`gameplayLayout(1600)` reproduces the *reference* layout, and the existing named exports stay as that
instance where they are still harmless. What must become instance-carrying is anything that touches
the playfield's **x**: the renderer, the HUD's placement, and — the one that makes this a signature
change rather than an edit — `resolveSong`, because `NoteInstance.target` is `hitTargetCentre(...)`
computed at resolve time and `judgement.ts#claimNote` tests the touch against it.

The threading is made cheap by one rule: **`layout` is an optional parameter defaulting to the
reference instance.** `resolveSong({meta, chart, travelMs})` keeps working, so `chart.test.ts` and
`session.test.ts` need no change and their 800+ lines of assertion stay true. `game.tsx` passes the
device layout; tests pass nothing or a specific width when they are testing width.

The playfield itself:

```
inset      = clamp(round(0.03 × canvasWidth), 40, 120)   // the clamp: an absurd width
playfield  = { x: inset, y: 140, w: canvasWidth − 2·inset, h: 680 }   // must not degenerate
centre / vanishingPoint = { canvasWidth / 2, 480 }
spawnBox   = { x: centre.x − round(0.06 × canvasWidth), y: 400, w: round(0.12 × canvasWidth), h: 160 }
```

The spawn box moving from y `380..540` to `400..560` is the removal of the phase-1 wart: centred on
the playfield's own centre, all four rays leave through a **side** edge symmetrically. Measured at
both ends of the plausible range, lane lengths are then **exactly equal** (599.934 px at 1600 wide,
762.239 px at 2027) rather than 11.4 % apart. That is a real feel improvement — one `travelMs` finally
means one pixel speed — and it is a one-line consequence of centring the box rather than a tuning
choice. `geometry.test.ts`'s "the lanes are not all the same length — and this is the documented
reason" test inverts to assert equality, and the comment records why it changed.

Targets must move **inward** off the corners. `hitTargetCentre` returns the corner exactly today, so a
5.2 pt ring sits half outside the playfield and looks like a dot near the edge. A ring of radius 80 at
the corner would draw at `x = inset − 80`, i.e. **off the canvas**. So
`HIT_TARGET_INSET_PX` is introduced in this milestone (at 120, which clears the canvas for the old
14 px ring) and **re-derived in milestone 4** when the ring becomes 80 — the clearance test is the
authority, not the constant. Moving a target along its lane changes no angle (the inset point is on
the `from → corner` segment) and no timing (judgement is time-based), so this is visual only.

### 3. The diamond keeps a true diamond's proportion; the playfield gets its wireframe rectangle

Widening the playfield breaks the diamond, and this is the design problem the width job creates. The
diamond is currently the playfield's four **edge midpoints**: at 1600 × a 736 × 680 playfield that is a
736 × 680 rhombus — near-square, and it reads as a diamond. On the wide playfield the same
construction gives 1950 × 680, a flat kite that reads as a horizontal band. That is worse art, not
cooler art.

So the diamond is re-derived as a **fixed-proportion rhombus centred on the playfield**: full vertical
half-height (340 px, unchanged, so it still touches `y = 140` and `y = 820`), horizontal half-width
capped at `DIAMOND_ASPECT_MAX × 340 = 544` px. At 2027 wide that is a 1088 × 680 diamond — aspect 1.6,
which is the proportion the wireframe actually drew. The cap lives in `gameplayLayout` because it is
geometry, and it is checked arithmetically: aspect ≤ cap at every width, all four vertices inside the
playfield, top/bottom on the horizontal midline, left/right on the vertical midline.

Separately, `Playfield.tsx` **never draws the playfield rectangle**, though
`01_gameplay_screen.json` gives that element a stroke and `corner_radius_px: 12`. Adding it is
wireframe fidelity rather than invention, and it is what gives the wide playfield a frame. It is drawn
in milestone 5 with the rest of the surface work; milestone 1 only owns the arithmetic.

### 4. One number per target: the drawn ring is the touch radius

"Make hitbox match in size" has an unambiguous reading and this plan takes it literally: **the drawn
target radius equals the radius judgement tests**. Today they are 14 and 80 — a 5.7× mismatch, so the
thing you see is a marker and the thing you must hit is invisible and enormous. The invariant becomes

```
drawnRingRadius(type) === hitRadiusPxFor(type)      // corners 80, break 170
```

which is a single exported function (`targetRingRadius(type)`) that both `Playfield.tsx` and the
judgement-side tests read, so they cannot drift. It replaces `hitTargetRingRadius = 14` and the
`* 2.4` break multiplier. Consequences: the rings get big (160 design px across = 59 pt on the phone,
which is *the right size for a thumb and now visible*), the break's rim becomes 340 px across — and
that rim is exactly what `A_BREAK` says the centre star expands to fill in phase 8, so drawing it
faintly now is also what makes that animation possible later. Phase 8 owns the expansion; this phase
owns the static rim.

The 14 px ring is not defended: it is a phase-1 probe number (`geometry.ts` says so), and the two
`judgement.test.ts`/`geometry.test.ts` assertions that pin it are updated to pin the *equality*
instead. The non-overlap assertion (`BREAK_RADIUS + HIT_RADIUS < corner-to-centre`) is re-checked
against the wide geometry, where the corner-to-centre distance is 891 px rather than 501, so there is
more room, not less.

### 5. The clock: anchor on the fitted line, and make the cadence an experiment

Decision (c) in the previous section, as a concrete change.

`AudioAnchorClock` gains a constructor option `anchorMode: 'freshest' | 'fitted'`, defaulting to
`'fitted'`. In fitted mode, `anchor()` returns

```
{ audioMs: ȳ + s·(receivedAtMs − x̄),  receivedAtMs }        // s = the clamped least-squares slope
```

and `rateAt` returns `s`. Substituting into the worklet's expression gives
`ȳ + s·(t − x̄)` — the fitted line exactly — so `useSongClock`'s `useFrameCallback` and the judge's
`timeAt` both read the same smoothed model, which is the property decision 2 of the phase-3 plan
existed to guarantee. Rejection rules, the monotone high-water mark, `degraded`, and the
`>= 8 samples` fallback to rate 1.0 are all unchanged, so no behaviour the phase-3 tests pinned is
altered.

Why it is the right change and not a measurement trick: the residual `useSongClock` records is
`audioMs − clock.timeAt(receivedAtMs)` **before** the ingest, i.e. the freshest sample's disagreement
with the *previous* line. Smoothing shrinks that number **and** shrinks the drawn and judged position
error by the same factor, because they come from the same expression. The signed mean stays visible,
so a genuine systematic bias (output latency) would still show — and §3.3's −0.68 ms says there is
none.

Why it is cheap: it is two private methods plus a constructor field. No worklet. No shared-value
shape change. No rejection-path change.

`UPDATE_INTERVAL_MS` becomes an option (`updateIntervalMs?: number`, default 100) rather than a
module constant, so one route can measure two cadences in one session. The default stays 100 until
the measurement says otherwise — the constant is not moved on a hypothesis.

**The comparison route.** `/dev/clock` gains a "compare" mode: it plays the song in short segments,
each with a freshly mounted player at a different `updateInterval`, and prints one report block with
one row per segment plus the criterion verdict per row. This is what makes milestone 7's session
short and reliable — the person presses start once, waits about 90 s, and copies one block — and it is
the same mechanism phase 3's Route A already used, extended to a series. Two players cannot run at
once (`interruptionMode: 'doNotMix'`), so the segments are sequential and each is a remount, which is
already the route's restart idiom.

### 6. The per-song palette is mirrored into `lyra/`, with a check that it cannot drift

`Playfield.tsx` draws every song in the same cyan-and-white palette, while `tools/artgen/palettes.mjs`
already holds a per-song `glow` / `wash` / `bgMid` chosen so the four songs are distinguishable by
colour (its own header says so). §3.6 lists "per-song palette ambience" as part of the visual
direction, and the description's phase 4 asks gameplay to look better, so using them is in scope.

The app cannot import `tools/` — it is outside the Metro root and is a Node ESM module — so the
palette is **copied** into `lyra/src/render/songPalette.ts` and kept honest by a script:
`lyra/scripts/check-palette-sync.mjs` imports `tools/artgen/palettes.mjs`, imports the mirror, and
fails on any drift in the tokens gameplay uses, plus asserts each entry is a valid `#rrggbb`. That is
the same discipline `atlas.ts` applies to the committed frame map (validate at import, fail loudly)
and `assets:check` applies to the committed bytes (compare against a fresh render) — a copy is fine
when a machine checks it.

The values used, from the committed palette: `neon-skyline` glow `#ff2d78` / wash `#35e0d0`,
`bloom-theory` `#a66bff` / `#5ce1e6`, `overclock` `#9dff3d` / `#3f7dff`, `pixel-heart` `#ff4d9d` /
`#ffc23d`.

### 7. The lane and diamond art stays static, because phase 8 owns motion

The boundary is worth stating because it is easy to overstep: §3.6's "lane glow **following the beat**",
"particles on hit", "judgement pop", "combo counter punch", "health-bar shake", the "break-star
supernova expansion" and "subtle audio-reactive pulse" are all phase-8 items, and the description's
phase 8 says "Particles, hit effects, break supernova, combo punch, sound design, haptic tuning".

So milestone 5 draws only things that are **constant for the life of the frame**: a playfield rect with
the wireframe's 12 px corner radius, lane rails as a bright core inside a wider faint halo, a gradient
along each rail, corner brackets around each target ring, the diamond with a gradient stroke and its
vertex ticks, and the per-song palette. Nothing here reads a clock, a beat or a judgement, which is
both the scope guard and a testable property: no file this milestone adds may take `songTime` or the
`Judgement` type as an input.

Two Skia capabilities are assumed and must be verified before being relied on, since this worktree has
no `node_modules` to grep: `LinearGradient`/`RadialGradient` as a shape's fill, and a blur
(`BlurMask` on a `Paint`, or `MaskFilter`). The documented fallback is the one this repository already
uses in its own raster pipeline — `tools/lib/svg.mjs#blurViaStrokes`, "the same silhouette drawn
several times with increasing width and low opacity" — which is a plain stack of `Line`s and needs no
filter support at all. Milestone 5 records which one it used and why.

## Scope guard

**In scope:** the device-adaptive gameplay canvas and the stage plumbing that produces it;
`gameplayLayout` and every consumer that needs it; the wider playfield, the re-centred spawn box, the
re-derived diamond and the inward target inset; the larger note cell and the cull/target constants
that follow from it; the ring-equals-touch-radius invariant and the break rim; the per-song palette
mirror and its sync check; static lane/diamond/target art including the playfield rectangle; the
clock's fitted-line anchoring and parameterised cadence; `/dev/clock`'s compare mode;
`lyra/docs/wireframe-mapping.md` started with the gameplay row; and `lyra/docs/gameplay-tuning.md`
closed with a criterion verdict and a named rung.

**Out of scope, each owned by a later phase — do not build it here:** the sixteen charts and
`tools/validate-charts/` (phase 5); every menu screen, the mascot, the carousel, the settings screen
and the customization screen (phase 6); the real Results/Rewards, XP, coins, missions, persistence and
the settings store (phase 7); the telemetry log, SUS, SEQ and export (the description's phase 8 —
nothing of it here); and **all beat-synced or event-driven animation, particles, judgement pop, combo
punch, the break expansion, sound design and haptics** (the description's phase 9, this plan's
phase 8). `lyra/assets/` is read-only here: this phase generates no new bytes, and the palette mirror
is a code constant, not art. The judgement windows, gesture thresholds, scoring and health values are
**not** re-tuned — §7 of the tuning document lists them `unchanged — not exercised`, and nothing in
this phase produces the per-gesture evidence that would justify moving one.

One stand-in note: `lyra/app/select.tsx` and `lyra/app/results.tsx` remain phase-3 stand-ins and are
untouched. They will show the new stage metrics only where they already read them.

## Milestones

### 1. The device-adaptive gameplay layout and its arithmetic

Make the playfield's geometry a pure function of canvas width, give the stage a way to produce a
non-16:10 canvas, and pin the new invariants in Node at three device widths.

`lyra/src/design/canvas.ts` gains `GAMEPLAY_CANVAS_HEIGHT = 1000` and the
`canvasWidthForAspect(aspect)` helper. `lyra/src/ui/stageMetrics.ts`'s `computeStageRect` gains an
optional `aspect` (defaulting to `DESIGN_STAGE_ASPECT`) and `StageMetrics` gains
`canvas: {width, height}`, with `scale` computed as `stageHeight / 1000` for a window-filling stage so
no design px changes meaning with width. `DesignStage.tsx` gains an optional `aspect` prop passed
through to it, so the fourteen existing importers are untouched.

`lyra/src/game/geometry.ts` gains `GameplayLayout`, `gameplayLayout(canvasWidth)`,
`PLAYFIELD_INSET_FRAC = 0.03` with its `[40, 120]` clamp, `HIT_TARGET_INSET_PX = 120`,
`DIAMOND_ASPECT_MAX = 1.6` and `targetRingRadius(type)` (which returns `hitTargetRingRadius` in this
milestone — the 14 → 80 change is milestone 4's, so this milestone stays a pure refactor of *shape*).
The reference instance keeps the existing exports working. `hitTargetCentre` returns the corner inset
by `HIT_TARGET_INSET_PX` along the lane.

`lyra/src/game/geometry.test.ts` moves from "the layout is these numbers" to "the layout has these
properties at every width in 1600, 2027, 2600": the playfield spans ≥ 90 % of the canvas width and is
inset by the clamp; `centre === vanishingPoint` exactly; the four lane lengths are **exactly equal**
(replacing the 370.321/412.607 assertion, with the comment recording that centring the spawn box is
what changed); every lane's `from` lies on the spawn box edge; the diamond's aspect ≤ 1.6 and all four
vertices are inside the playfield with the right midline alignments; the four target centres are
inside the playfield by ≥ `targetRingRadius + inset`; and `rayBoxExit` still lands where the reference
case documents. The reference numbers stay asserted once, at 1600, so a regression in the arithmetic
is still a red test.

**Files:** lyra/src/game/geometry.ts, lyra/src/game/geometry.test.ts, lyra/src/design/canvas.ts, lyra/src/ui/stageMetrics.ts, lyra/src/ui/DesignStage.tsx
**Tier:** none

### 2. Gameplay spans the phone width

Switch the gameplay route to the device canvas and thread the layout through resolution, rendering
and the HUD, so the playfield fills the phone instead of sitting in a 272 pt square with 21 % of the
screen letterboxed.

`lyra/src/game/song.ts` takes an optional `layout` on `ResolveSongInput` (defaulting to the reference
instance, so `chart.test.ts` and `session.test.ts` keep compiling and keep their meaning) and computes
`geometry` and `target` from it. `lyra/src/game/playable.ts` passes it through. `lyra/app/game.tsx`
builds `gameplayLayout(metrics.canvas.width)` from the stage metrics it already receives, wraps the
`Canvas` at the stage's exact new size, and threads the layout into `Playfield`, `NoteLayer` and `Hud`.
`lyra/src/render/Playfield.tsx` takes the layout instead of importing `LANES`/`PLAYFIELD_*`, and
`lyra/src/render/Hud.tsx` takes the design canvas so `stageStyle` stops converting through the fixed
`DESIGN_CANVAS` (its `bounds_pct` values are unchanged — percentages are percentages — but the canvas
they are a percentage *of* is no longer 1600 wide). `lyra/src/render/NoteSprite.tsx` takes the lane
angle from the resolved note's own geometry, which it already does, so it needs only the layout's
`PLAYFIELD_CENTRE` for a break.

`lyra/src/render/playfield.test.ts`'s sprite-inside-canvas sweep extends to two canvas widths (1600 and
2027) and keeps its ">4000 placements checked" guard so the loop cannot silently iterate nothing. If
the largest frame at `CULL_MAX_PROGRESS = 1.2` leaves the canvas at the wider aspect, the fix is the
cull bound or `HIT_TARGET_INSET_PX`, not a hand-placed exception.

`lyra/docs/wireframe-mapping.md` is created here, because this is the first deliberate deviation: a
table of screen → spec file → deviations, with one row for Gameplay and the sentence that the
playfield's horizontal inset moves from 27 %/46 % wide to a device-width playfield at
`PLAYFIELD_INSET_FRAC`, why (the phase's own instruction), and what is preserved (the vertical
extent, the vanishing point's role, the corner targets, and every HUD `bounds_pct`). Later phases add
their rows.

**Files:** lyra/src/game/song.ts, lyra/src/game/playable.ts, lyra/app/game.tsx, lyra/src/render/Playfield.tsx, lyra/src/render/Hud.tsx, lyra/src/render/NoteSprite.tsx, lyra/src/render/playfield.test.ts, lyra/docs/wireframe-mapping.md
**Tier:** none
**Depends-on:** 1

### 3. Notes a thumb can see

Double the note cell so a tap is 30 pt across rather than 15, and re-derive the constants that scale
with it so the sprite sweep still holds.

`lyra/src/render/layout.ts`: `NOTE_CELL_DESIGN_PX` 56 → **112**, which at the measured 0.370 stage
scale takes a tap from 40.7 to 81.4 design px (15.1 → 30.1 pt) and a break's ink from 45.5 to 91.0
design px, about the width of the touch radius (80) it must be aimed at. `NOTE_SCALE_AT_SPAWN = 0.4`
and `NOTE_SCALE_AT_TARGET = 1` are kept, so the perspective ratio is unchanged and the size is simply
uniformly doubled. `ALPHA_RAMP_PROGRESS` stays. `CULL_MAX_PROGRESS` is re-derived if the larger ink
now leaves the canvas at `progress > 1`; the test decides.

`lyra/src/render/playfield.test.ts` gains the assertions this milestone is actually about: a tap's
drawn width ≥ 2× its phase-3 value (from the atlas, not a magic number), every note type's ink is at
least one third of the touch radius it must be aimed within (so the note reads as the thing you aim
at), and the existing inside-the-canvas sweep still passes at both widths and both skins.

The judgement is untouched: `HIT_RADIUS_DESIGN_PX` stays 80 in this milestone. Only the picture grows.

**Files:** lyra/src/render/layout.ts, lyra/src/render/playfield.test.ts
**Tier:** none
**Depends-on:** 2

### 4. The target you can hit is the target you can see

Replace the 14 px marker and the 5.7× mismatch with one radius per note type, used by both the
renderer and the tests.

`lyra/src/game/tuning.ts` gains nothing new for the corners — `HIT_RADIUS_DESIGN_PX` (80) and
`BREAK_RADIUS_DESIGN_PX` (170) already exist and are already what judgement tests —
and `hitTargetRingRadius = 14` is **removed** from `lyra/src/game/geometry.ts` in favour of
`targetRingRadius(type) = hitRadiusPxFor(type)`. `lyra/src/render/Playfield.tsx` draws the corner rings
at 80 and the break rim at 170 (opacity ≈ 0.35, so it reads as the rim `A_BREAK` says the centre star
expands to fill rather than as a solid disc). `HIT_TARGET_INSET_PX` is re-derived so
`targetRingRadius`'s disc clears the canvas edge at every supported width — the arithmetic is
`inset ≥ ringRadius + canvasInset`, which at 2027 wide means the current 120 must grow; the test in
milestone 1's file is the authority.

`lyra/src/game/geometry.test.ts` and `lyra/src/game/judgement.test.ts` change their pinned numbers from
"the ring is 14" to "the ring is the radius judgement tests", and the non-overlap assertion
(`BREAK + HIT < corner-to-centre`, 330 < 891 at the wide aspect) is re-checked rather than assumed.
`lyra/src/render/playfield.test.ts` gains the clearance assertion that keeps a ring on-screen.

**Files:** lyra/src/game/geometry.ts, lyra/src/game/geometry.test.ts, lyra/src/game/judgement.test.ts, lyra/src/game/tuning.ts, lyra/src/render/Playfield.tsx, lyra/src/render/playfield.test.ts
**Tier:** none
**Depends-on:** 1, 2, 3

### 5. The playfield looks like production art

Give gameplay the wireframe's playfield rectangle, rails with a halo and a gradient, a properly
proportioned diamond, corner brackets, and the per-song palette — all of it static.

`lyra/src/render/songPalette.ts` is the committed mirror of the tokens gameplay uses, and
`lyra/scripts/check-palette-sync.mjs` (wired as `npm run palette:check`) imports
`tools/artgen/palettes.mjs` and fails on drift or on a malformed hex. `lyra/package.json` gains that
script.

`lyra/src/render/Playfield.tsx` gains: the playfield rectangle at `corner_radius_px: 12` with the
wireframe's 3 px stroke; each lane drawn as three stacked strokes (a wide low-opacity halo, a mid
glow, a 2 px bright core) along the lane's own `from → to` vector with the existing
`LANE_RAY_END_FRACTION`; a gradient along each rail from the song's `wash` at the spawn end to its
`glow` at the target end; the diamond stroked with a two-colour gradient plus a short tick at each of
its four vertices; a corner bracket arc at each target just outside its ring; and the break rim in the
song's glow. `BACKGROUND_BRIGHTNESS_DEFAULT`, `PLAYFIELD_STROKE_PX`, `LANE_RAY_OPACITY` and
`LANE_RAY_END_FRACTION` keep their meanings and their default values, since the brightness slider's
consumer and phase 8's tuning both depend on them.

The scope guard is made checkable rather than promised: nothing added here takes `songTime`, a
`Judgement`, or the diagnostics accumulator as an input, and `lyra/src/render/playfield.test.ts`
asserts that by reading the source, the way `playfield.test.ts`, `clock.test.ts` and
`GameSurface.test.ts` already assert their modules import no React Native. The arithmetic half —
`railBandWidths`, the diamond's vertex ticks, the bracket radius — moves into
`lyra/src/render/layout.ts` so it can be tested in Node, and the test asserts the rails are inside the
canvas, the brackets are outside every ring, and no rail is drawn over a target.

Which Skia primitives were used (gradient shapes, and either `BlurMask` or stacked strokes for the
halo) is recorded in `lyra/docs/wireframe-mapping.md`'s gameplay row and in the file header, because
the fallback decision is a real one and a reader needs to know which was taken.

**Files:** lyra/src/render/songPalette.ts, lyra/scripts/check-palette-sync.mjs, lyra/package.json, lyra/src/render/Playfield.tsx, lyra/src/render/layout.ts, lyra/src/render/playfield.test.ts, lyra/app/game.tsx, lyra/docs/wireframe-mapping.md
**Tier:** none
**Depends-on:** 2, 3, 4

### 6. The clock anchors on the fitted line, and its cadence becomes measurable

Make the change `clock.ts` already recommends, parameterise the sampling cadence, and build the one
route that can measure both in a single session.

`lyra/src/game/clock.ts` gains `AnchorMode = 'freshest' | 'fitted'` and an optional constructor
argument defaulting to `'fitted'`. In fitted mode `anchor()` publishes the fitted line evaluated at
the freshest sample's arrival time and `rateAt` publishes the clamped slope, so the worklet's existing
`audio + (t − receivedAt) × rate` reproduces the line with **no** change to `useSongClock`'s
`useFrameCallback`, no change to the monotone clamp, and no change to sample rejection. Both modes are
constructible, which is what gives the tests a control.

`lyra/src/game/clock.test.ts` gains a differential suite, in the repository's own "measure against a
control" style: the same synthetic stream — a true audio position advancing at 1.0, arrival jitter,
and quantised reported positions of the kind §3.2/§3.3 describe — is fed to one clock in each mode,
and the test asserts the fitted mode's residual p95 is materially lower (a factor, not a vibe) while
both modes stay monotone, both reject the same backwards jump, and both report `degraded` after the
same 500 ms gap. It also asserts a **bound** that makes the cadence argument checkable without a
phone: a residual can never exceed the longest accepted gap times `RATE_MAX` plus one quantisation
step, and that bound is smaller at a 33 ms cadence than at 100 ms on the same stream — which is the
max-improves/p95-does-not distinction written as arithmetic rather than as a forecast.

`lyra/src/game/useSongClock.ts` takes `updateIntervalMs` as an option (default `UPDATE_INTERVAL_MS =
100`, unchanged), and `lyra/app/dev/clock.tsx` gains a compare mode: sequential segments, each a
remount at a chosen `updateInterval` (100 and 33), each accumulating its own distributions, printed as
one report block with a row per segment and the criterion verdict per row. The route still prints
`requested status interval` so a pasted block states its own cadence, as phase 3's did.

**Files:** lyra/src/game/clock.ts, lyra/src/game/clock.test.ts, lyra/src/game/useSongClock.ts, lyra/app/dev/clock.tsx
**Tier:** none

### 7. The device session, and the phase-3 gate closed

Run the measurement the phase exists to make, and leave the tuning document with a verdict and a
named rung rather than an open question.

`lyra/docs/gameplay-tuning.md` gains §2.8 attempt 2 and 3 (the compare run's segments), replaces the
distributions in §3.2/§3.3 with the measured ones (retaining attempt 1's figures beside them, since
the document's rule is that a second attempt gets its own row rather than an average), fills §3.5/§4/§5
from the gameplay pass if it runs, and resolves §8/§9 by the decision rule in "What resolving the gate
can honestly mean". §9's "Which rung was chosen" cell must read `not applicable — the criterion was
met` or one of **(a)/(b)/(c)**; `not chosen` is no longer an acceptable answer, which is the whole
point of the phase.

`lyra/scripts/check-tuning-doc.mjs` is tightened to enforce exactly that: rule 7's `not chosen`
branch is removed, so the gate fails until a rung is named (or `not applicable`). Its `--self-test`
gains the two directions — a document with `not chosen` must now **fail**, and a document naming
rung (b) must pass — because a checker whose only evidence is that it passed is not evidence. The
runner prints the phase verdict beside its exit code, as it does today, so exit 0 still means
"complete and honest" and not "green".

`lyra/src/game/tuning.ts` is edited **only if** the session's per-gesture deltas justify it, and each
change gets its §7 row filled with the figure that forced it. The expected outcome is that it does not
move: the session now measures a *visible* game, so a gesture failing would be a real finding, and the
one constant the phase *does* change (`UPDATE_INTERVAL_MS`'s default, if the compare run supports it)
is not in this file.

Every other value keeps the vocabulary §7 already defines: `unchanged` for a value a measurement found
right, `unchanged — not exercised` for an easier tier the session did not play, and
`unchanged — not exercised (Route B not run)` only if Route B genuinely did not run.

**Files:** lyra/docs/gameplay-tuning.md, lyra/scripts/check-tuning-doc.mjs, lyra/src/game/tuning.ts
**Tier:** none
**Depends-on:** 4, 6

## Verification

This project declares **no check tiers** — there is no `.agent/checks.json` in the worktree, and
`run_checks` would refuse every call — so every milestone above is `**Tier:** none` and nothing is
harness-gated. **If tiers should exist, create `.agent/checks.json` with entries for `typecheck`,
`test` and `doc:check` before the build turn starts, and re-issue this plan with real tiers.** Until
then verification is the terminal, plus one person with the phone in milestone 7.

**Headless gate, run at the end of every milestone** (all must pass; a milestone does not carry a red
tree into the next):

```bash
cd lyra && npm install                      # once, first milestone only; needs the npm registry
cd lyra && npm run typecheck                # tsc --noEmit, strict
cd lyra && npm test                         # tsx --test "src/**/*.test.ts"
cd lyra && npm run palette:check            # from milestone 5 — the mirror matches tools/artgen
cd lyra && npm run doc:check                # the tuning document's gate
cd lyra && npm run bundle:check             # every registry asset still resolves
cd lyra && npx expo export --platform ios --output-dir dist    # every route still bundles
```

`npm install` is a genuine prerequisite and not a formality: in this worktree `npm test` fails with
`Cannot find module '@/assets/types'` and `node --test src/game/geometry.test.ts` fails with
`Cannot find package '@/design'`, both because `lyra/node_modules/` is absent so `expo/tsconfig.base`
— which supplies the `baseUrl` the `@/*` alias resolves against — cannot be loaded. The first
milestone establishes the gate before changing any code.

`npm test` and `expo export` are the load-bearing pair, for the reason phase 3 gave: a person cannot
feel an 80 px radius or an equal lane length, and only the bundle catches a route that a device would
otherwise discover. `geometry.test.ts`, `playfield.test.ts` and `clock.test.ts` are where this phase's
claims are actually checked.

**Milestone-specific checks, as the tests rather than as prose:**

| Milestone | What the gate proves |
|---|---|
| 1 | At 1600, 2027 and 2600 wide: playfield ≥ 90 % of width, `centre === vanishingPoint` exactly, four lane lengths **exactly** equal, every spawn point on the box edge, diamond aspect ≤ 1.6 with vertices inside the playfield, every target inside the playfield with ring clearance |
| 2 | The sprite-inside-canvas sweep passes at two canvas widths across every lane × skin × type × 1 % of progress, with the >4000-case guard; the tree bundles |
| 3 | A tap's drawn width is ≥ 2× its phase-3 value, every type's ink is ≥ ⅓ of its touch radius, and the sweep still passes |
| 4 | `targetRingRadius(type) === hitRadiusPxFor(type)` for all five types; every ring disc clears the canvas; `BREAK + HIT < corner-to-centre` on the wide geometry |
| 5 | The palette mirror matches `tools/artgen/palettes.mjs` token for token; the rail/bracket arithmetic stays inside the canvas and clear of every ring; no file the milestone adds reads `songTime` or `Judgement` |
| 6 | On one synthetic stream, fitted-mode residual p95 is lower by a stated factor than freshest-mode, both are monotone, both reject the same backwards jump, both degrade on a 500 ms gap; and the gap×`RATE_MAX` bound is smaller at 33 ms than at 100 ms |
| 7 | `doc:check` passes **and** its `--self-test` proves `not chosen` now fails while a named rung passes; §9 names a rung or says `not applicable` |

**On-device pass conditions, recorded in milestone 7:**

| Check | Pass condition, observed on the phone |
|---|---|
| Width | The playfield reaches the left and right edges of the safe area — no black pillar on either side |
| Notes | A tap note is obvious at a glance; no note has to be hunted for |
| Targets | The ring you see is the area that accepts the tap; a tap just outside it is a miss, one inside is a hit |
| Lanes and diamond | The person's own verdict: does the playfield read as production art rather than a wireframe |
| Clock, cadence | `/dev/clock` compare mode prints one block, one row per segment, and a criterion verdict per row |
| Clock verdict | The p95/max figures against 12/30 decide `met` or `not met`, and the rung is recorded accordingly |
| Gestures (Route B) | Tap, hold, flick, slide and break each get a `PASS`/`FAIL` with its evidence beside it — a visible note and a visible target are exactly what makes this passable |

## Risks and edge cases

1. **The width refactor is the phase's real risk, not the art.** Threading a layout through
   `resolveSong` → `playable` → `game.tsx` → `Playfield`/`Hud` touches the judgement input path,
   which is the one path a mistake shows up in as "notes are unhittable in the corners". Mitigations:
   the layout parameter is **optional and defaults to the reference**, so ~800 lines of existing
   `chart.test.ts`/`session.test.ts` assertion keep proving the same thing; `judgement.ts` is not
   touched at all, and its targeting test already asserts that a sample between two corner targets
   claims neither; and `playfield.test.ts` sweeps the drawn bounds at two widths.
2. **Doubling the note size can push a sprite off the canvas at the cull bound.** `CULL_MAX_PROGRESS
   = 1.2` exists so a missed note keeps travelling rather than vanishing, and the existing sweep
   asserts every placement inside the canvas. Larger ink at `progress > 1` in an outer lane is the
   case that breaks. The fix is the cull bound or the target inset — both constants — and the test is
   the authority. This is a *deliberate* dependency: milestone 3 will fail loudly rather than draw
   off-screen.
3. **A ring of radius 80 at the playfield corner leaves the canvas unless the target moves inward.**
   Measured: the playfield inset is 48 px at 1600 wide, so a ring centred on the exact corner draws
   from `x = −32`. The inset constant exists for this and milestone 4 owns its final value; the
   clearance test is what makes it correct rather than chosen.
4. **The diamond is the aesthetic casualty of widening if it is left as edge midpoints.** At 2027 wide
   that construction gives 1950 × 680 — a band, not a diamond. Decision 3 fixes the proportion rather
   than the shape, and milestone 1 asserts the cap, so this is caught by arithmetic before anyone
   looks at it.
5. **The fitted-line anchor changes a design the phase-3 plan called a decision, not a tuning value.**
   It is a real change to what the clock publishes, so it gets a test with a control and a record in
   the document — not a silent constant nudge. The risk it carries is lag: smoothing has ~2 s of
   inertia, so a genuine mid-song jump in the audio position would be followed slowly. Seeks are
   already *rejected* rather than followed, and a >250 ms stall already degrades to rate 1.0, so the
   remaining exposure is small — but the document must state it, and the compare run's per-segment
   max is what would reveal it.
6. **The cadence experiment may not meet the criterion, and the plan must not pretend it will.** The
   p95 analysis in "What resolving the gate can honestly mean" says the max should improve and the
   p95 only partly. The decision rule is fixed in advance precisely so this is a recorded outcome
   rather than a negotiation, and choosing rung (b) records a cost without pretending it is paid.
7. **Milestone 7 needs a phone, and it is the gate.** This is phase 3's own shape — milestones 1–6
   are machine-gated and the device session is last — adopted deliberately, and the compare mode
   exists so the session is one press and one paste rather than a sequence of decisions. If the
   session cannot run, the honest outcome is `not measured` in §3.2/§3.3 with the reason, `not chosen`
   would then be forced back into §9 — and the tightened checker will refuse to close, which is the
   correct behaviour and the phase would end with the gate still open. That is worse than phase 3
   and the plan says so plainly rather than assuming the phone.
8. **The palette mirror is a copy, and copies drift.** `check-palette-sync.mjs` is the answer, and it
   is why the mirror is allowed at all. It must run in the per-milestone gate, not only once.
9. **Skia's gradient and blur APIs are assumed and unverified in this worktree.** There is no
   `node_modules` to check `@shopify/react-native-skia@2.14.0`'s exports against. The plan names the
   fallback this repository already uses in its raster pipeline (stacked strokes) and requires
   milestone 5 to record which was taken — so the risk costs a decision, not a milestone.
10. **A wide playfield puts the HUD boxes over the playfield's top band.** The score value box is
   already at `{30,14,14,6}` and the playfield already starts at 14 %, so this overlap exists today
   and is what the wireframe drew. It is not made worse by widening (the boxes are pct-positioned
   and the corner targets stay at the playfield's ends), but it is worth looking at on the phone and
   it is why milestone 7's device table includes the targets rather than only the width.
11. **`lyra/docs/wireframe-mapping.md` exists to record a deviation, and a deviation recorded
   incompletely is worse than none.** Its gameplay row must name the numbers that moved
   (`x:27,w:46` → the device-width playfield), what did not (the vertical extent, the HUD pcts, the
   vanishing point's role), and the phase that asked for it. Later phases append; this one sets the
   pattern.

## Open questions that need a decision

1. **Is the break's rim drawn at its full touch radius (170 design px, 340 px across on a 680 px-tall
   playfield)?** The plan says yes, faintly, because `A_BREAK` describes the centre star expanding to
   fill exactly that rim and phase 8 needs the rim to exist. The alternative is that the break is a
   deliberate exception — a large invisible touch zone with only the star drawn — which keeps the
   centre of the screen clean but leaves one "hitbox match" case unmatched. This plan chooses the
   first; if you prefer the second, milestone 4's invariant becomes corners-only and the break row in
   the mapping document records why.
2. **Is `DIAMOND_ASPECT_MAX = 1.6` the right proportion?** It is the wireframe's own drawn
   proportion at 736 × 680 rounded to 1.6, and it renders as a proper diamond at every width. A
   flatter cap (2.0) would fill more of a wide playfield; a squarer one (1.2) would look more like the
   sketch. This is a design call, and it is cheap to change because it is one constant with one test.
3. **Does the session run Route B, or only the clock compare?** Phase 3's §2.4 stops after a failed
   Route A, which is why §3.5/§4/§5 are empty. Running Route B *regardless* of the clock's verdict
   would fill §3.5/§4/§5 and give the per-gesture evidence a *visible* game can finally produce — but
   it contradicts the documented order. This plan assumes Route B runs (the phase's job is to close
   the gate, and five `NOT-RUN` rows is not closed); if you want the phase-3 order preserved, §3.5/§4
   stay `not measured` again and the phase closes with less than it could.
4. **Should the clock's criterion be re-baselined rather than chased?** 12 ms was chosen in phase 3 to
   leave the Expert Perfect window (±35 ms) headroom. If the fitted anchor plus 33 ms lands at, say,
   p95 8 / max 26, the criterion is met and this question is moot. If it lands at p95 14 / max 28, the
   honest options are rung (b) or an argument that p95 ≤ 12 was over-tight for a phone in Expo Go. The
   plan commits to rung (b) as the recorded answer, because moving a criterion after missing it needs
   a better reason than convenience. If you would rather the criterion itself be revisited, say so
   and §8 gains that instead.
5. **Should `.agent/checks.json` be created?** Every milestone here is `Tier: none`, so nothing is
   harness-enforced and a broken `typecheck` is caught only by the build turn remembering to run it.
   Creating tiers for `typecheck`, `test` and `doc:check` would make the per-milestone gate structural
   rather than customary, and would need this plan re-issued with real tiers.
6. **Does the gameplay canvas width need an upper clamp?** On a very wide window the playfield stays
   sane, but `PLAYFIELD_INSET_FRAC`'s clamp was written for the narrow end. The plan clamps the
   *inset*, not the aspect, which covers both extremes; if you want the aspect itself clamped (e.g. to
   2.4:1, the background art's own size) so a hypothetical ultra-wide cannot stretch the diamond's
   neighbours, that is a one-line addition in `canvasWidthForAspect`.
