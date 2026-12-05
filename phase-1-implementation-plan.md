# Phase 1 — Per-Hand Usability

## What this phase is

One requirement, stated by the person who owns the game:

> Rework the charts such that a hand will not need to play another note while performing a hold or
> lane change (with the possible exception of expert if you think an exception should exist there).
> If a player is only using thumbs on a phone, they cannot play two notes at once. With the current
> setup, holds and lane changes have notes on their side while being held. This may require changing
> note counts of various types on different tiers to correct.

and, in the same breath, a wider reading of the same complaint: a hand must not be asked for two
notes closer together than it can physically play them, holds or no holds. That second half is where
most of the work is, and it is why this phase is a **chart re-authoring** rather than a
sustain-shaped patch.

The done bar:

> Every milestone of "Per-Hand Usability" has merged with its declared check tier green.

This is an **authoring phase with one new rule**. No gameplay code moves, no tuning constant moves,
no renderer changes — except at the one place the charts are load-bearing for a renderer constant,
which milestone 5 owns and which is called out in the risks. The engine is already fine: input is
multi-touch (`GameSurface` forwards one `PointerSample` per touch edge, keyed by `pointerId`),
`holdPointers` keeps a holding finger from claiming a second note *on that finger*, and
`budget.mjs#BUDGETS` already admits `maxConcurrent` 2/2/3/3. What the game does not have is a
statement that **no note may ask one hand to do two things at once** — and that statement is what
this phase adds, gates, and authors the sixteen charts against.

Out of scope, named so it is not quietly absorbed: the audio, the judgement windows, the lane model,
the fold, the effects budget's *policy* (only its inputs), and the device-facing documents that
describe holds (`gameplay-tuning.md` §7, `device-testing.md` §13). Open question 5 asks whether the
last of those wants a note.

## What could not be run here, and why the numbers below are still trustworthy

Verified in this worktree at **`47a9cdf`** ("Minor hold & lane change changes"), `git status --short`
empty, node **v24.18.0**, default branch `main` at the same commit.

**`lyra/node_modules` is absent.** So `npm test`, `npm run typecheck`, `npm run charts:check` and
`npm run charts:expand:check` **cannot be run here**:

```
$ cd lyra && npm run charts:check
Error: Cannot find module '@/assets/types'
```

`tsx` cannot load `tsconfig.json` (it `extends expo/tsconfig.base`) without the package tree, so
every `@/…` import fails. That failure mode is named in `validate-charts.ts`'s header and in
`loadSongs`' message, and it looks like a code bug rather than a missing install. **The build turn's
first step is `npm install` in `lyra/`** (~539 packages, per phase 7's note), after which
`npm run charts:check` is the authority and every number in this plan is a prediction to be checked
against it.

`node tools/validate-charts/supply.mjs` **does** run here (plain node, no `@/…` imports) and exits 0;
its tables are quoted below where they matter.

Every figure in this plan is therefore **direct arithmetic over `lyra/charts/**/*.json` and
`lyra/assets/audio/songs/*.{meta,events}.json`** with `python3` — reproducible from the committed
JSON by anyone. The techniques are written beside the numbers so they can be re-derived rather than
trusted: they are all one pass over a note list grouped by side.

## The two defects, measured

`LANE_SIDES` (`lyra/src/game/lanes.ts`, mirrored in `tools/validate-charts/budget.mjs`) puts three
lanes on the left (`upperLeft`, `lowerLeft`, `left`) and three on the right (`upperRight`,
`lowerRight`, `right`). A thumb owns one side. Two different things go wrong there.

### Defect 1 — a note inside a sustain, on the sustain's own side

A `hold` or `laneChange` occupies `[timeMs, timeMs + durationMs]` on its side. Any note starting
**strictly inside** that interval needs the hand that is already committed. Counted directly:

| chart | notes | sustains | inside a sustain, same side |
|---|---|---|---|
| bloom-theory easy | 76 | 5 | **4** |
| bloom-theory normal | 127 | 6 | **13** |
| bloom-theory hard | 153 | 7 | **15** |
| bloom-theory expert | 196 | 8 | **25** |
| neon-skyline easy | 92 | 5 | **4** |
| neon-skyline normal | 131 | 6 | **11** |
| neon-skyline hard | 179 | 7 | **15** |
| neon-skyline expert | 199 | 8 | **20** |
| overclock easy | 93 | 5 | **4** |
| overclock normal | 135 | 6 | **8** |
| overclock hard | 187 | 7 | **15** |
| overclock expert | 207 | 7 | **18** |
| pixel-heart easy | 76 | 5 | **4** |
| pixel-heart normal | 107 | 6 | **12** |
| pixel-heart hard | 145 | 7 | **15** |
| pixel-heart expert | 193 | 8 | **29** |
| **sixteen** | **2296** | **105** | **212** |

105 sustains = 63 holds + 40 arcs (1/2/3/4 per tier, `LANE_POLICY`). Three findings:

1. **It is everywhere, and worst where the game is hardest** — 4 per Easy chart, 8–13 Normal, 15
   Hard, 18–29 Expert. No tier is clean, so this is not an Expert-shaped exception at heart.
2. **Every one is a plain note against a sustain.** Separately measured: **zero** conflicts are
   sustain-against-sustain (no two sustains overlap anywhere in the set, which is why
   `summarise`'s `maxConcurrent` reads 1 on all sixteen), and **zero** are `break` notes, which are
   drawn at `PLAYFIELD_CENTRE` and never travel a lane. So the fix never needs to move a hold to
   avoid another hold.
3. **All 63 holds are on the left**, and so are 2 of the arcs' arrivals' worth of hold time:
   `upperLeft` 52, `lowerLeft` 9, `left` 2, **right 0**. Split by side and by note type, that makes
   the sustain defect almost entirely a left-hand problem: **127 inside-hold pairs on the left, 0 on
   the right**; inside-arc pairs are 37 left and 48 right. The left hand is also sustaining for
   16–24 % of the chart's span while the right sustains 0–13 % of it. Rebalancing the sustains is a
   free lever this phase should take (milestone 2 onwards).

### Defect 2 — a hand asked for two notes too close together

This is the person's wider point, and it is much larger. A hand needs time between two notes even
with no sustain involved. Measured as the same-side gap from the first note's *end* to the second
note's start, with each note's own commitment time as its end:

- `hold` / `laneChange` → `durationMs`;
- `flick` → `GESTURE_SAMPLE_WINDOW_MS` = **120 ms** (`tuning.ts`), the window `measureMotion`
  actually measures the swipe's speed over, i.e. the time the finger is committed to the gesture;
- everything else (`tap`, `break`-exempt) → 0.

Current same-side minimum gaps, per chart, ignoring sustains entirely:

| tier | per-side minimum today | median |
|---|---|---|
| Easy | 689–857 ms | 690–857 ms |
| Normal | 172–357 ms | 345–643 ms |
| Hard | 86–214 ms | 259–642 ms |
| **Expert** | **86–107 ms** | 173–535 ms |

At Expert a single thumb is asked for two notes **86–107 ms apart**. That is not a hold problem; it
is the same usability complaint one level out, and it is why the phase cannot be scoped to sustains.

### The two defects are one rule

A gap measured from the first note's end is **negative** exactly when the second note starts inside
the first. So "no note inside a sustain" is the `gap < 0` case of "a hand gets at least *n* ms
between the notes it plays". One measurement, one floor, both defects — with the floor set per tier,
the sustain case is not an extra rule but a corollary that can never be traded away, because no
positive floor tolerates a negative gap.

That is the design this plan takes, and it is the reason the phase has one rule rather than two.

### Census at the floor this plan proposes

Floor ladder **380 / 300 / 240 / 180 ms** (Easy→Expert) — the same ladder as
`BUDGETS[tier].minSameLaneGapMs`, and the argument for that value is in "The ladder" below.
Everything counted with the commitment times above, `break` exempt, per side:

| chart | notes | pairs | notes involved | of which inside a sustain | of which after one | of which hand rate | worst gap | must re-time |
|---|---|---|---|---|---|---|---|---|
| bloom-theory easy | 76 | 7 | 11 | 4 | 3 | 0 | −800 | 0 |
| bloom-theory normal | 127 | 50 | 67 | 13 | 1 | 36 | −1400 | 28 |
| bloom-theory hard | 153 | 75 | 118 | 15 | 5 | 55 | −1400 | 37 |
| bloom-theory expert | 196 | 47 | 66 | 25 | 5 | 17 | −1400 | 9 |
| neon-skyline easy | 92 | 7 | 11 | 4 | 3 | 0 | −715 | 7 |
| neon-skyline normal | 131 | 15 | 22 | 11 | 1 | 3 | −1250 | 13 |
| neon-skyline hard | 179 | 90 | 142 | 15 | 5 | 70 | −1250 | 43 |
| neon-skyline expert | 199 | 124 | 179 | 20 | 6 | 98 | −1250 | 48 |
| overclock easy | 93 | 8 | 12 | 4 | 4 | 0 | −690 | 8 |
| overclock normal | 135 | 18 | 25 | 8 | 2 | 8 | −1034 | 13 |
| overclock hard | 187 | 93 | 148 | 15 | 5 | 73 | −1207 | 43 |
| overclock expert | 207 | 119 | 177 | 18 | 6 | 95 | −1207 | 44 |
| pixel-heart easy | 76 | 7 | 11 | 4 | 3 | 0 | −858 | 0 |
| pixel-heart normal | 107 | 15 | 20 | 12 | 0 | 3 | −1500 | 12 |
| pixel-heart hard | 145 | 74 | 116 | 15 | 5 | 54 | −1500 | 37 |
| pixel-heart expert | 193 | 73 | 106 | 29 | 6 | 38 | −1500 | 41 |
| **sixteen** | **2296** | **822** | **1231** | **212** | **67** | **543** | | **383** |

Per tier: Easy 29 pairs / 45 notes / 0 rate; Normal 98 / 134 / 48 rate; Hard 332 / 524 / 252 rate;
Expert 363 / 528 / 243 rate.

"notes involved" counts distinct notes; 1231 of 2296 is **54 % of the note set**. "must re-time" is
the smallest number of notes that cannot be given to either hand *as authored* — a two-machine
greedy over the intervals `[t, t + commitment + floor)`, i.e. the notes that must move in time or be
replaced rather than merely change lane. 383 is the honest size of the authoring job; the other
~848 notes clear by re-siding.

**57 of the pairs exist only because a flick is committed for its sample window** (measured at the
lower ladder in "The ladder": 54 at Expert, 3 at Hard). Treating a flick as instantaneous would make
the charts easier than they are; treating it as busy is the honest reading and it is nearly free to
author against.

## Why no existing gate can see either defect

This matters more than the count, because it decides whether the phase can be faked.

- **`charts:check`'s `maxConcurrent` reads 1 on all sixteen charts** while 212 occupancy conflicts
  exist. It is an edge sweep over `[timeMs, timeMs + durationMs]` (`summarise` in
  `validate-charts.ts`); a tap has no `durationMs`, so its interval is zero-length and it can never
  be "live" inside anything. `render/effects/budget.test.ts` already documents that this metric is
  misleading and pins it at 1 — the metric is **structurally blind** to this defect.
- **`sameLaneFindings` (rule 4) is per-lane**, and all 822 conflicts are different-lane, same-side
  pairs (two notes in one lane are already 380/300/240/180 ms apart by the ladder it enforces).
- **`tools/validate-charts/fold.mjs`'s `holdOverlaps`** counts notes landing inside a ringing hold
  **in their own lane** — lane-level, not side-level.
- **`budget.mjs#BUDGETS` has no side term at all.** `minSameLaneGapMs` is the only gap floor.

So the phase needs a new rule, and that rule is milestone 1. Without it nothing the build writes can
be proven and the done bar has nothing to be green about.

## The rule

Name: **`handFindings(notes, difficulty)`**, exported from `lyra/scripts/validate-charts.ts` beside
`sameLaneFindings`, backed by one new band cell so the ladder lives in `BUDGETS` with every other
number of its kind.

Definition, written to be quoted in the doc:

> A note is **busy** for its own commitment: `durationMs` for a `hold` or `laneChange`,
> `GESTURE_SAMPLE_WINDOW_MS` for a `flick`, nothing for a `tap`. A note's **side** is
> `lanes.ts#LANE_SIDES[note.lane]`. For two notes on the same side, in time order, the gap is
> `later.timeMs − (earlier.timeMs + earlier's busy time)`. Every same-side pair must have a gap of at
> least `BUDGETS[tier].minSameSideGapMs`. `break` notes are exempt.

Six parts of that definition each had a defensible alternative; each is decided here.

1. **The side comes from `@/game/lanes`' `LANE_SIDES`**, already imported into
   `validate-charts.ts` as `GAME_LANE_SIDES` (line 90). Not a new mirror and not the `budget.mjs`
   copy: a rule about hands must read the table the fold and the renderer read.
2. **Per-side, not per-lane, and that is also why the fold cannot invalidate it.** `foldLane`
   resolves a note on a closed lane to "the nearest open lane on the same side" (branch 3, keyed on
   `LANE_SIDES[authored]`), so **folding never moves a note across the centre**. A per-side count is
   therefore invariant under the fold, while a per-lane one is not — the same-lane rule can be
   violated *by* a fold, and this one cannot. That is a real robustness argument, not a preference,
   and it retires the largest worry a reviewer would otherwise have about a runtime fold
   re-creating the defect.
3. **An arc's side is its head `lane`.** §4.1 and `checkLanePolicy` forbid an arc that crosses the
   centre and `laneInvariantFindings` refuses one, so `toLane` is always on the head's side: one
   side covers the whole drag.
4. **Flicks are busy for `GESTURE_SAMPLE_WINDOW_MS` (120 ms),** the window `measureMotion` reads the
   swipe over. Imported, not restated — a literal 120 in the validator would be a second copy of a
   tuning constant.
5. **`break` is exempt**, for the reason `sameLaneFindings` and `chart.ts` already give: a break is
   drawn at `PLAYFIELD_CENTRE` and never travels a lane. Measured: 0 break notes fall inside a
   sustain and 0 breaks have both sides busy within 200 ms, so the exemption changes no chart today;
   it is there so a future break placed inside a hold is not refused for the wrong reason.
6. **Both ends are exact comparisons.** Gap `≥` the floor passes, `floor − 1` fails; a tap at exactly
   the instant a hold settles has gap 0 and fails. Written as a boundary pair in the self-test rather
   than left to arithmetic.

The sustain corollary falls out: a note inside a sustain has a negative gap, which no floor admits.

**Findings wording** names both notes, the side, the sustain's end when there is one, and the tier's
floor — the note index, its type and instant, the lane, and *why* it is refused. `sameLaneFindings`
is the model; a finding that names a pair is what lets an author fix it without counting lines.

### Where it lives

- **One band cell, `minSameSideGapMs`, in `tools/validate-charts/budget.mjs#BUDGETS`,** one value per
  tier, so the ladder sits with `minSameLaneGapMs` and joins `budgetPolicyFindings`'
  monotonicity ladder (a harder tier may not require a wider per-hand gap). `BUDGET_FIELDS` gains the
  field, `checkBudgets` gains its comparison — which is how the existing pair works: `summarise`
  measures the number, the band says "this chart is outside its tier", and the rule names the notes.
  `validate-charts.ts`'s header says that duplication is deliberate, and it is: a pair-level number
  without a verdict reads as trivia, and a verdict without a pair sends the author counting lines in
  a 900-line schedule.
- **The rule itself in `validate-charts.ts`**, beside `sameLaneFindings`, for the reason the header
  gives: whole-chart rules that need the game's own tables live there, and `budget.mjs` stays "data
  and two pure predicates". This rule needs `LANE_SIDES` and `GESTURE_SAMPLE_WINDOW_MS`.
- **`ChartSummary` gains `minSameSideGapMs: number | null` and `sameSidePairs: number`,** measured in
  `summarise` the way `minSameLaneGapMs`/`sameLanePairs` are — over `LANE_ORDER`-ordered sides so no
  `Map` iteration order leaks into the output. `budgetFindings` substitutes the tier's own floor when
  the number is `null`, exactly as it does for the lane gap, so a one-note-per-side chart cannot
  become a `NaN` comparison.
- **`reportLine` gains one column, `hand <n>ms`,** after `minGap`. The report is the author's feedback
  loop across milestones 2–4, and an author who cannot see the per-hand number in their own report
  line cannot author against it. Cost: §4.7's line shape and §10.1's pasted block are refreshed in
  milestone 5, which was going to be refreshed anyway because re-siding moves the `minGap` column.
  `reportLine` stays byte-stable between runs: sides are iterated in `LANE_ORDER` order.

### The two-hand capacity proof, so "feasible" is a command and not a hope

`tools/validate-charts/supply.mjs` already answers "can a tier's density floor be reached on this
song at that tier's gap floor" with a greedy construction whose result is a **lower bound** on
capacity. The same construction with two hands and `minSameSideGapMs` answers the question this phase
actually asks, and it passes everywhere:

| chart | notes today | attack instants in its window | 2-hand capacity at the proposed floor | slack |
|---|---|---|---|---|
| bloom-theory easy | 76 | 217 | 190 | +114 |
| bloom-theory normal | 127 | 217 | 190 | +63 |
| bloom-theory hard | 153 | 217 | 190 | +37 |
| **bloom-theory expert** | **196** | **217** | **217** | **+21** |
| neon-skyline easy | 92 | 317 | 174 | +82 |
| neon-skyline normal | 131 | 317 | 237 | +106 |
| neon-skyline hard | 179 | 320 | 262 | +83 |
| neon-skyline expert | 199 | 320 | 262 | +63 |
| overclock easy | 93 | 425 | 179 | +86 |
| overclock normal | 135 | 433 | 225 | +90 |
| overclock hard | 187 | 434 | 297 | +110 |
| overclock expert | 207 | 434 | 297 | +90 |
| pixel-heart easy | 76 | 317 | 165 | +89 |
| pixel-heart normal | 107 | 317 | 216 | +109 |
| pixel-heart hard | 145 | 317 | 216 | +71 |
| pixel-heart expert | 193 | 317 | 317 | +124 |

Because the greedy figure is a lower bound, capacity ≥ the current note count on every chart means a
per-hand-legal placement of **the same note count** exists on every song. **No chart has to be
thinned.** That is the phase's feasibility proof, and milestone 1 puts it in `supply.mjs` as a
command so a later re-author cannot quietly make it false.

`bloom-theory expert` is the binding case at +21 spare instants, and it is a risk in "Risks" below
rather than a blocker: moving a note to another instant does not require a *virgin* instant, so 21
spare is comfortable rather than tight, but it is the chart whose floor has the least room.

## The ladder, and what it costs

Two candidate ladders were measured; the plan takes the first and open question 1 asks the person to
confirm it.

**A. Mirror of `minSameLaneGapMs` — 380 / 300 / 240 / 180 ms (this plan's choice).**

The argument is the one `minSameLaneGapMs` already makes: that number is how long a finger needs to
separate two notes on **one** target, and a hand reaching across three targets on its own side needs
at least as long. Using the same ladder says the two rules are one statement — *one finger's lane,
380 ms at Easy; one hand's side, 380 ms at Easy* — and it means the ladder needs no second
justification and joins the monotonicity check for free. It fixes both defects: 822 pairs, 1231 notes
involved, 383 notes that must move in time.

- Easy is untouched in character: current same-side minimum gaps are 689–857 ms, so the 29 Easy
  pairs are all sustains, and the one-tap-per-beat four-corner rotation (same side every **two**
  beats — 714 ms at Neon, 800 ms at Bloom) already clears 380 ms with room.
- Normal is genuinely reworked: current same-side minimum 172–357 ms against a 300 ms floor.
- Hard and Expert are re-authored, not nudged: 332 and 363 pairs, and 252/243 of them are hand-rate
  rather than sustain.

**B. The judgement-window ladder — 215 / 195 / 175 / 160 ms** (Easy→Expert `JUDGEMENT_WINDOWS[tier].bad`).

Cheaper: **532 pairs, 827 notes, 178 must re-time**, and it keeps nothing that is not already
implied by "a press can land anywhere in the Bad window". But the reasoning is weaker — `bad` is a
*grading* tolerance, not a claim about how fast a thumb moves, and at Easy it would license two notes
110 ms apart on one hand as long as neither is a sustain. It also fights the ladder it sits next to:
`minSameLaneGapMs` would then be *more* than twice `minSameSideGapMs` at Easy, i.e. a hand could play
two targets faster than one finger could re-hit one target.

Intermediate ladders were measured too (300/240/180/140 → 628 pairs; 260/200/140/110 → 262 pairs at
the *Bad* ladder's sustain population). The full per-chart table for A is above; B is one column of
it and needs no second table.

**The plan proceeds on A.** Milestone 1 writes A's four numbers into `BUDGETS`; if the person prefers
B or another ladder, only those four numbers change and no milestone's shape changes — which is worth
saying because it means the decision can be taken during review or at milestone 1 without a replan.
The numbers in every authoring milestone's table would move, and the census table in this document is
the thing to re-derive when they do.

## The Expert exception: not needed, and the plan says why

The request allows an exception at Expert. The measurement says do not take it.

- **Expert is where re-siding does the least and re-timing the most** — 363 pairs, 243 of them
  hand-rate — but it is also the tier with the most room in absolute terms: 262–317 two-hand
  capacity against 193–207 notes, +63 to +124 of slack. The exception would buy an author relief
  exactly where the music gives the most.
- An exception would be a rule with a tier-shaped hole in it, and the hole would be where the charts
  are densest — the one place an author most needs a rule to bite.
- Keeping it uniform keeps the rule a **rule** rather than a **budget**: a per-tier number in
  `BUDGETS` with four cells and a monotonicity entry, simply true or false per pair. A tier-shaped
  exemption would be a fifth thing to explain and to test.

There is, however, a **pre-existing Expert property this phase deliberately leaves alone** and must
be recorded rather than fixed: Expert's charts put two notes on one side **86–107 ms** apart (the
column above). This phase's floor is 180 ms at Expert, so after it the worst will be ≥ 180 ms. The
reason not to go lower is not laziness: at 120 ms per hand Expert's own density band (4.2–5.0
notes/s) would need notes no attack instant supports, and the two-hand capacity above (262–317)
would be consumed entirely. 180 ms is what the music can carry. §4.8 must state in as many words
that this phase set a per-hand floor and did not make Expert easy — the median same-side gap will
stay around 173–535 ms and the charts stay demanding.

## Milestones

This repository **declares no check tiers** — there is no `.agent/checks.json`, so `run_checks` would
refuse every call and no tier name in this plan would resolve. Every milestone therefore says
`**Tier:** none`, and its proof is hand-run commands from `lyra/` after `npm install`, exactly as
phases 5 and 7 did. If you want each milestone's bar to be a gate the harness runs, create
`.agent/checks.json` with tiers for `typecheck`, `test`, `charts:check`,
`charts:check -- --self-test` and `charts:expand:check` **before the build starts**; only the
`**Tier:**` lines below would change. See open question 1.

The five milestones are ordered: milestone 1's rule is what proves 2–4, and 5 records what 1–4
produced. No two milestones name the same path, so no `**Depends-on:**` line is needed.

### 1. The per-hand rule, its band cell, its five self-test cases, and the two-hand capacity command

Add `minSameSideGapMs` (380 / 300 / 240 / 180) to `BUDGETS`, to `BUDGET_FIELDS` and to
`checkBudgets` with its own finding wording, plus the monotonicity comparison in
`budgetPolicyFindings` ("a harder tier may not require a wider per-hand gap"). Measure it in
`summarise` as `minSameSideGapMs`/`sameSidePairs` (sides in `LANE_ORDER` order, commitment times as
defined above), add both fields to `ChartSummary` and to `budgetFindings`' substitution for `null`,
and add `hand <n>ms` to `reportLine`. Then `handFindings(notes, difficulty)` in
`validate-charts.ts`, wired into `validateChartValue`'s findings list beside `sameLaneFindings`, and
`achievableOnTwoHands` in `supply.mjs` with its assertion that every chart's current note count fits
under the tier's floor (the table above), printed as a table beside the existing per-tier one.

The self-test gains five cases, and the existing fixture needs arithmetic care:

- a tap inside a hold on the **same** side is refused, through `validateChartValue`;
- the same tap on the **other** side passes — this is the case that proves the rule is "a hand is
  busy", not "no notes during a hold";
- a note at exactly the instant a hold settles (gap 0) is refused;
- a tap `gap` after a **flick** on the same side is refused where a tap after a **tap** at the same
  gap passes — the differential pair that proves `GESTURE_SAMPLE_WINDOW_MS` is in the rule;
- `handFindings` on a hand-built note list returns exactly one finding for a two-note violation and
  none for the same pair re-sided — the pure-rule drive, cheap and exact.

**The known-good fixture will fail the new rule, and this is the one place the build must not take the
easy way out.** `fixtureChart` builds taps at ≥ 500 ms spacing on a four-corner rotation, so
consecutive same-side notes are 1000 ms apart — but it gives tap 10 a one-bar arc (1429 ms at 168 bpm)
and tap 40 a half-bar hold (714 ms). Arithmetic: the arc's span ends 1429 ms after its head, which
swallows the left-side tap two indices later (1000 ms after the head); and the half-bar hold ends 714
ms after its head, leaving only 286 ms before the next left-side tap. Both violate Easy's 380 ms. The
fix is arithmetic, not policy: **build the fixture at 550 ms spacing and give both sustains half a
bar.** Then same-side spacing is 1100 ms ≥ 714 + 380 = 1094, the arc's span swallows nothing, density
is 1.8 notes/s (inside 1.5–2.6), peak 4 in 2 s, and same-lane gaps 2200 ms. Introduce a
`FIXTURE_SPACING_MS` constant and use it everywhere the fixture is built except the density case
(which keeps its deliberate 250 ms and now legitimately carries hand findings as well; its assertion
is on the density substring, and the plan says so rather than pretending it fails for one reason).
**Do not weaken the rule, do not exempt fixtures, do not delete the passing case** — it is the only
case that proves a *legal* chart clears the gate through the real path. If a different pair trips
first, the fixture moves; the rule does not.

Then record the baseline: `charts:check` is **expected to be red on all sixteen** after this
milestone, and that red is the phase's census, not a regression. Paste the sixteen pair counts
(822 total) into the schedule-comment convention that milestones 2–4 use.

**Files:** tools/validate-charts/budget.mjs, lyra/scripts/validate-charts.ts, tools/validate-charts/supply.mjs
**Tier:** none

### 2. The four Easy and the four Normal schedules — the sustains, and the first real re-timing

Clear all **29 Easy** and **98 Normal** pairs. Easy is a sustain milestone (0 hand-rate pairs): 16
pairs are inside a hold or arc and 13 sit in the settle margin, and the levers are the two this
phase has — re-side the conflicting note to an open lane on the **other** side at the same instant,
or shorten the sustain toward half a bar (§4.1 permits half a bar to two bars and
`laneFindings` enforces it with 1 ms of slack; §8.4(b) records that **all 63 holds are exactly one
bar** and the band's lower half has never been used). Both keep the note count and the density band
untouched, and neither can create a `sameLaneFindings` problem in the shortening direction, because
shortening *widens* the following gap in the same lane.

For Easy, also **move sustains onto the right hand**: with 0 of 63 holds on the right, an Easy chart
that needs a left-hand sustain relocated can simply put the hold on the right side, which relieves
left-hand coverage (16–24 % of the span today) at no cost to any band.

Normal is where hand-rate first bites (48 of 98 pairs) and where **deletion is forbidden**:
dropping the involved notes puts `bloom-theory.normal` at 2.59 notes/s and `pixel-heart.normal` at
2.36 against a 2.6 floor. So re-side, shorten, and re-time only where a note has nowhere to go — the
must-re-time counts are 28 (bloom) and 13/13/12 (neon, overclock, pixel).

Keep every band intact (Easy 1.5–2.6 notes/s, peak ≤ 7, same-lane ≥ 380, hold ≤ 15 %, break 2–3,
exactly one arc; Normal 2.6–3.6, peak ≤ 10, same-lane ≥ 300, hold ≤ 20 %, break 2–4, exactly two
arcs with the 4-bar head-to-tail floor), keep the four corners as the opening set, and keep every
sustain inside half a bar to two bars. Five flicks per Normal chart move sides as freely as taps.

**Record in each schedule's header comment which lever was used on which note and why** — that
comment is where phase 5's hold re-timing discipline lives (`bloom-theory.easy.mjs` is the model) and
it is the reviewable artefact: a build that clears 127 findings by deleting 127 notes passes the
gate and fails this requirement, and the header is the only place that difference is visible.

Then `npm run charts:expand` and `npm run charts:expand:check`, and `npm run charts:check` must show
these eight charts with zero `handFindings` and zero other findings.

**Files:** tools/charts/schedules/bloom-theory.easy.mjs, tools/charts/schedules/neon-skyline.easy.mjs, tools/charts/schedules/overclock.easy.mjs, tools/charts/schedules/pixel-heart.easy.mjs, tools/charts/schedules/bloom-theory.normal.mjs, tools/charts/schedules/neon-skyline.normal.mjs, tools/charts/schedules/overclock.normal.mjs, tools/charts/schedules/pixel-heart.normal.mjs, lyra/charts/bloom-theory/bloom-theory.easy.json, lyra/charts/neon-skyline/neon-skyline.easy.json, lyra/charts/overclock/overclock.easy.json, lyra/charts/pixel-heart/pixel-heart.easy.json, lyra/charts/bloom-theory/bloom-theory.normal.json, lyra/charts/neon-skyline/neon-skyline.normal.json, lyra/charts/overclock/overclock.normal.json, lyra/charts/pixel-heart/pixel-heart.normal.json
**Tier:** none

### 3. The four Hard schedules

Clear all **332 Hard pairs** — 75/90/93/74 per chart, of which only 80 are sustain-shaped and **252
are hand-rate**. Hard is the first tier where re-siding alone cannot finish the job: the minimum
re-time counts are 37/43/43/37, and `overclock.hard` is the worst chart in the set on every measure
(93 pairs, 72 of them hand-rate, 148 notes involved of 187). All four Hard charts carry 3–4 flicks,
and Hard's band is the tightest relative to its own music (3.4–4.4 notes/s against 3.48–4.25 today),
so **verify the band after every edit rather than assuming the claim above**: `bloom-theory.hard`
sits at 3.48 and `pixel-heart.hard` at 3.60 against a 3.4 floor, and any accidental deletion fails
them (deletion-only would put bloom at 2.16 and pixel at 2.18 — measured). Prefer re-timing a
conflicting note onto a different attack instant in the same bar over moving it a whole beat: Hard's
`peakIn2s` ceiling is 14 and the current peaks are 11–13, so a re-timing that clusters is visible.

Keep the tier's other bands (same-lane ≥ 240, hold ≤ 25 %, break 3–5, exactly three arcs, arcs ≥ 4
bars apart head-to-tail), keep the four-corner opening set, and write each schedule's header note.
Then expand and confirm zero `handFindings` on all four.

**Files:** tools/charts/schedules/bloom-theory.hard.mjs, tools/charts/schedules/neon-skyline.hard.mjs, tools/charts/schedules/overclock.hard.mjs, tools/charts/schedules/pixel-heart.hard.mjs, lyra/charts/bloom-theory/bloom-theory.hard.json, lyra/charts/neon-skyline/neon-skyline.hard.json, lyra/charts/overclock/overclock.hard.json, lyra/charts/pixel-heart/pixel-heart.hard.json
**Tier:** none

### 4. The four Expert schedules, and the written answer to the exception question

Clear all **363 Expert pairs** — 47/124/119/73 per chart, 120 sustain-shaped and **243 hand-rate** —
**with no exception**, on the evidence in "The Expert exception" above. Expert is the hardest
milestone for measured reasons: its band is the tightest (`bloom-theory.expert` is 4.45 notes/s
against 4.2–5.0 with a whole-song supply ceiling of 4.84, and `pixel-heart.expert` is 4.79), it
carries 14–28 flicks whose share must stay inside the 0.60 demanding ceiling together with its four
arcs, and `bloom-theory.expert` has only **21 spare attack instants of 217** — the binding case in
the capacity table. Work `bloom-theory.expert` first, with the gate running after every few bars: if
the floor turns out to be unsatisfiable there, that is the one place the phase's premise needs a
person, and it is much better found in milestone 4's first hour than at its end.

Watch the **per-hand balance**, which no gate measures. Re-siding moves load between hands; today the
loads are 42–56 % left with the left holding every sustain. After a mechanical re-side the medians can
invert (measured on a greedy assignment: `bloom-theory.expert`'s right-hand median same-side gap
falls from 400 ms to 200 ms). Prefer the assignment that balances the hands, and where two are equal
prefer the lane that is not an arc's arrival lane and not a lane the fold is about to close.

Then add a short paragraph to each Expert schedule's header recording the decision and its
measurement, so the exception question is answered in writing where an author will meet it. Expand,
and confirm zero `handFindings` plus every Expert band and share intact.

**Files:** tools/charts/schedules/bloom-theory.expert.mjs, tools/charts/schedules/neon-skyline.expert.mjs, tools/charts/schedules/overclock.expert.mjs, tools/charts/schedules/pixel-heart.expert.mjs, lyra/charts/bloom-theory/bloom-theory.expert.json, lyra/charts/neon-skyline/neon-skyline.expert.json, lyra/charts/overclock/overclock.expert.json, lyra/charts/pixel-heart/pixel-heart.expert.json
**Tier:** none

### 5. The chart-derived pins, the effects budget, and the written record

Three groups of pins read the committed charts and must be brought into line **deliberately**, one at
a time, each with the reason written down.

1. **Note and type counts.** `chart.test.ts`'s `SHIPPED_TYPE_COUNTS` (160 tap / 28 flick / 4
   laneChange / 4 hold / 3 break, total **199**) and `assert.equal(total, 199)`, and
   `session.test.ts`'s `assert.equal(noteCount, 199)`, all name Neon Skyline Expert. The re-siding
   strategy leaves them alone — that is the *successful* outcome, and it must be **verified** rather
   than assumed. Where a count moved (a note retyped, or dropped where no lever reached), update all
   three together and say in the comment which chart forced it and which lever was refused.
2. **The effects budget.** `render/effects/budget.test.ts` re-derives the peak number of notes in one
   `BURST_LIFETIME_MS` (420 ms) window from the sixteen charts, pins it at **4**, pins
   `burstSlotsFor(4) === 24`, requires `neon-skyline.expert` to be among the charts at the peak, and
   sweeps a pessimistic peak of **7**. Re-authoring moves notes in time, so this must be re-derived
   and the number stated. If it moves **up**, `EFFECT_BUDGET.burstSlots` and `bursts.ts#BURST_SLOTS`
   (and therefore `EffectsLayer`'s mount count) move with it — that is the one place this phase
   reaches outside `charts/`, and open question 3 asks whether to accept it or to bound Expert's
   simultaneity instead. If it moves **down**, the pins move down too and the headroom argument is
   re-stated rather than silently inflated.
3. **The other chart readers.** `song.test.ts` and `render/effects/breakStar.test.ts` also read
   `charts/`. Run the full suite and treat any failure in them as a chart-derived pin to re-derive,
   not a bug to work around.

Then the document, in `lyra/docs/chart-format.md`, which owns the chart format's rules and their
provenance:

- **§4's intro** gains one sentence naming the rules that are policy rather than §3.4's, with their
  sections: the lane policy (§5.2), the half-bar-to-two-bars hold rule (§4.1), and now the per-hand
  gap (§4.8). The `project-description.md` §3.4 table itself stays six rules — the root `*.md` files
  are read-only inputs (`README.md`: "Input only — do not edit"), and the new rule is not one of
  §3.4's.
- **A new §4.8** (next free after §4.7) carrying the definition quoted above, the commitment times
  with their sources (`durationMs`; `GESTURE_SAMPLE_WINDOW_MS`; tap nothing), the `break` exemption
  with its measurement, why the rule is per-side and why the fold cannot invalidate it (branch 3 of
  `foldLane` resolves within the side), and the Expert decision with its measurement.
- **A new row in §5.1's band table** for `minSameSideGapMs`, beside `minSameLaneGapMs`, with the
  reasoning for the ladder.
- **The census table**: the sixteen before-counts from milestone 1 (822 pairs / 1231 notes / 212
  inside a sustain / 383 must re-time), the after-counts (all zero), and how many notes moved side
  versus how many moved in time. With provenance: commit, date (UTC), node and `tsx` versions, and
  the command.
- **§5.3's fold table re-derived.** Re-siding changes which lanes carry notes, so the per-chart
  "opening set / worst set / clean sets" figures move even though nothing was deleted. Re-run and
  re-paste.
- **§4.7's line shape and §10.1's pasted block refreshed**, because `reportLine` gained the `hand`
  column and `minGap` moves for every chart whose per-lane gaps changed. Paste the fresh sixteen
  lines with this run's provenance beside phase 5's and phase 7's, say which columns moved, and do
  not leave a second copy beside the first (the "pasted twin" the document's own rule forbids).
  §10.2's `--audio` block is not a gate of this phase — leave it as phase 5 left it, with a note that
  it was not re-run.

**Files:** lyra/src/game/chart.test.ts, lyra/src/game/session.test.ts, lyra/src/render/effects/budget.test.ts, lyra/docs/chart-format.md, lyra/src/render/effects/bursts.ts, lyra/src/render/effects/budget.ts
**Tier:** none

## Tests and verification

No declared check tiers, so every gate below is a terminal command run by hand from `lyra/`, after
`npm install` (absent in this worktree; ~539 packages).

| Command | Bar for this phase |
|---|---|
| `npm run typecheck` | clean. `handFindings` is typed against `readonly ChartNote[]` and `DifficultyId`; `GESTURE_SAMPLE_WINDOW_MS` and `GAME_LANE_SIDES` are existing typed imports, not casts. |
| `npm test` | green, all ~2063 tests. The suites that read `charts/` and would notice a slip: `chart.test.ts` (type counts and the same-lane sweep), `song.test.ts`, `session.test.ts` (the two real-chart runs and the `199` pin), `render/effects/breakStar.test.ts`, `render/effects/budget.test.ts` (the nominal peak of 4, the pessimistic 7, `maxConcurrent` = 1 everywhere). |
| `npm run charts:check` | **16/16 pass every rule**, with zero `handFindings` and a `hand` column inside every tier's floor. The phase's headline gate, red after milestone 1 by design. |
| `npm run charts:check -- --self-test` | exits 0, with the five new cases driven **and the known-good fixture still passing first**. |
| `npm run charts:expand` | regenerates all sixteen JSON files from their schedules. |
| `npm run charts:expand:check` | byte-identical on all sixteen — the reviewed schedule and the shipped JSON are the same document. |
| `npm run charts:expand -- --self-test` | passes; the expander's existing refusals still refuse (this phase teaches it nothing new). |
| `node tools/validate-charts/supply.mjs --quiet` | exits 0, including the new two-hand capacity assertion on all sixteen. |
| `node tools/validate-charts/fold.mjs --self-test` | exits 0. Not changed by this phase; run because re-siding changes what the fold report measures. |
| `npm run charts:check -- --audio` | not a gate. Phase 5's §10.2 block stands and its pre-existing `overclock.easy` recall finding (71 %) is expected to persist or shift; do not chase it. |
| `npm run assets:check`, `npm run palette:check`, `npm run telemetry:check`, `npm run deps:check`, `npm run bundle:check` | unchanged and expected green; they read nothing this phase writes. |
| `npm run doc:check` | **still exits 1 with exactly its one pre-existing finding** (`gameplay-tuning.md` §9's unchosen rung). A second finding is a regression this phase caused. |

The data-level assertions the phase is actually about, each owned by a milestone:

- **Zero same-side pairs under the tier's floor on all sixteen charts** — `handFindings` before
  (822) and after (0), with the per-chart counts recorded at milestone 1.
- **Every conflict cleared by a stated lever** — the schedule header comments enumerate them, so a
  reviewer checks the authoring decisions and not only the outcome.
- **No chart thinned** — each chart's note count is unchanged unless a count moved deliberately, and
  every `notesPerSecond` is inside its band. The ones to check first are the six where deletion-only
  breaks the floor: `bloom-theory.normal` 2.59, `pixel-heart.normal` 2.36, `bloom-theory.hard` 2.16,
  `bloom-theory.expert` 3.48, `neon-skyline.hard` 2.61, `pixel-heart.hard` 2.18 — all against their
  floors of 2.6 / 2.6 / 3.4 / 4.2 / 3.4 / 3.4.
- **The type mix and the arc counts did not drift** — 63 holds, 1/2/3/4 arcs per tier (40 total), and
  the four-corner opening set on every chart.
- **Every sustain is still between half a bar and two bars**, which is the rule the shortening lever
  lives next to.
- **Two-hand capacity still clears every chart's note count** (`supply.mjs`), which is the standing
  proof that the set was not thinned to pass.

## Risks and edge cases

1. **The rule can be satisfied by the wrong edit, and the gate cannot tell.** Re-timing and deleting
   both clear pairs; six charts then fail their density floor if notes are dropped. The schedule
   header comments are the only record of *which* lever each pair took, which is why every authoring
   milestone requires them.
2. **`bloom-theory.expert` is the binding chart.** It has 21 spare attack instants of 217, needs 9
   re-times and 66 notes touched, and its density band is the tightest in the set against its own
   music (4.45 against 4.2–5.0, supply ceiling 4.84). Milestone 4 works it first for that reason. If
   180 ms per hand proves unsatisfiable there without thinning, that is a decision for a person, not
   a licence to edit `BUDGETS`.
3. **The known-good fixture fails the new rule on day one** — arithmetically, not probably: the
   one-bar arc swallows the left-side tap two indices later and the half-bar hold leaves 286 ms
   before the next left-side note, both under Easy's 380 ms. The fix is 550 ms spacing with both
   sustains halved (same-side spacing 1100 ≥ 714 + 380). Never weaken the rule or drop the passing
   case.
4. **Re-siding pushes load onto the other hand and nothing measures that.** The only hand-shaped
   quantity in the game is a per-tier millisecond floor; `median` and per-hand peak are reported
   nowhere. Prefer balanced assignments and record the per-hand minimum in the schedule comment where
   it is close — that comment is also the evidence if a later phase wants a balance budget.
5. **Re-siding can trip `sameLaneFindings` on the destination lane,** because rule 4 measures from a
   hold's end and the destination lane has its own history. Expected and correct: the finding is real
   information about the destination, not a false positive. Re-siding must respect
   `minSameLaneGapMs` there.
6. **A re-sided note may land on a lane that is closed at that instant.** The format permits it and
   `foldLane` folds it onto a neighbour, so the chart is legal and the picture is not the one the
   author drew. Prefer destination lanes that are open in the lane model at that instant, and never
   the arc's own arrival lane.
7. **The effects budget is the one thing outside `charts/` this phase can move.** The 420 ms nominal
   peak is pinned at 4 and `burstSlotsFor(4) === 24` is what `EFFECT_BUDGET.burstSlots` and
   `EffectsLayer`'s mount count are derived from. Re-authoring can raise or lower that peak; milestone
   5 re-derives it. If it rises, a renderer constant changes and open question 3 asks whether to
   accept it.
8. **A shortened hold changes what the hold-fill looks like on a device, and every hold in the set is
   currently exactly one bar** (§8.4(b)). Half-bar holds are legal and unused; they are still shorter
   than `playfield.test.ts`'s two-bar bound, so no test moves — but `gameplay-tuning.md` §7 and
   `device-testing.md` §13 were written about one-bar holds. Neither is this phase's to edit; open
   question 5.
9. **The set's left/right asymmetry is load-bearing and invisible.** All 63 holds are on the left
   (52 `upperLeft`, 9 `lowerLeft`, 2 `left`; zero on the right), so the left hand sustains for 16–24 %
   of a chart while the right does 0–13 %. Any mechanical fix that re-sides conflicting notes without
   rebalancing sustains makes it worse. Put some holds and full arcs on the right where a chart
   allows it — the bands do not care and the hands do.
10. **`npm install` is the build's first step and its absence looks like a code bug.** Without
    `node_modules`, `tsx` cannot load `tsconfig.json` and every `@/…` import fails with
    `Cannot find module '@/assets/types'`, which is the failure reproduced above.

## Open questions

1. **Confirm the ladder: 380 / 300 / 240 / 180 ms per hand (recommended), or the judgement-window
   ladder 215 / 195 / 175 / 160?** The first is ~822 pairs and 383 re-times and states the same thing
   `minSameLaneGapMs` states; the second is ~532 pairs and 178 re-times and is derived from a grading
   tolerance. The measurement for both is in "The ladder". Only four numbers in `BUDGETS` change, and
   no milestone's shape changes either way.
2. **Should this phase declare real check tiers?** The done bar is "every milestone merged with its
   declared check tier green" and this repository declares none, so every milestone says
   `**Tier:** none` and is proved by hand-run commands. Creating `.agent/checks.json` with tiers for
   `typecheck`, `test`, `charts:check`, `charts:check -- --self-test` and `charts:expand:check` before
   the build starts would make the bar machine-checkable; only the `**Tier:**` lines change.
3. **If milestone 5 finds the 420 ms effects peak above 4, accept the larger effects budget or bound
   Expert's simultaneity?** Raising it touches `bursts.ts#BURST_SLOTS`, `EFFECT_BUDGET.burstSlots` and
   `EffectsLayer`'s mount count — a rendering change this phase would then own. The alternative is
   authoring Expert to a simultaneity ceiling as an extra constraint.
4. **Should a `flick`'s commitment also tighten the *same-lane* rule?** A flick sweeps through its
   lane, so `summarise`'s same-lane gap arguably ought to count the same 120 ms. This plan leaves rule
   4 alone (it would tighten sixteen charts for a reason nobody asked for) and counts the flick only
   in the per-hand rule. Say if the lane rule should match.
5. **Do the device-facing documents get a note?** `gameplay-tuning.md` §7 and `device-testing.md` §13
   describe holds as one-bar sustains, and some will now be half a bar. Editing them is outside this
   phase and `doc:check` gates the first of them; the plan leaves them alone rather than creating an
   unremarked divergence. A follow-up note, or nothing?
6. **Does the phase want a per-hand *balance* figure rather than only a floor?** Nothing today says
   the hands must carry comparable load — only that each stays under a floor. A reported (not gated)
   per-hand share in the report line would make risk 4 visible without adding a budget; say whether
   that belongs here or in a later phase.
