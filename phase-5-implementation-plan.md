# Phase 5 — Re-author the sixteen charts

## What this phase is

The approved description's phase 5 is one paragraph:

> All 16 schedules rewritten to v3 (§7): header `lanes`, lane-id notes, `laneChange` arcs at the
> tier's count and spacing, holds at half a bar to two bars, notes re-spaced freely inside the bands.
> Then `npm run charts:expand` to regenerate every chart JSON. The retired slides' slots are
> redistributed, not merely deleted.
>
> *Exit bar:* `charts:check` reports **16/16 passing**, with the per-tier lane-change count and
> spacing table and the new fold report; `charts:expand:check` byte-identical. `budget.mjs` carries
> `LANE_POLICY`, the split type-mix numbers, and the re-derived `maxConcurrent` measurement with its
> provenance recorded in `chart-format.md` §5.1.

Read as a checklist, five things have to become true:

1. **Sixteen schedules authored in v3.** Every one of `tools/charts/schedules/<song>.<tier>.mjs`
   exports `lanes` (the opening set) instead of `rows`, names notes by lane id instead of index,
   carries `toLane` on each `laneChange`, and carries no `slide` and no `slideDir`.
2. **The mechanic is in the data at the right dose.** Easy 1 arc, Normal 2, Hard 3, Expert 4, with
   consecutive arcs at least 4 bars apart, each arc satisfying §4.3's three constraints. The opening
   set is the four corners on every tier.
3. **Holds are re-timed** to between half a bar and two bars, typically about one bar — which is the
   change that makes §2.1's judgement tiers bite, and the reason §11's on-device checklist has a hold
   fill to look at on a phone at all.
4. **The retired slides' slots are redistributed.** The 46 `slide` notes across the twelve non-Easy
   charts do not simply vanish: some become `laneChange` arcs (4 + 8 + 12 + 16 = 40 of the tier's
   mandated counts come from somewhere), some become flicks or taps so the density bands and the
   demanding-gesture ceiling both still hold, and the note count of each chart moves deliberately
   rather than by accident.
5. **The policy table and the validator report carry the phase's numbers.** `budget.mjs#ROW_POLICY`
   becomes `LANE_POLICY`; the single `slideFlickShareMax` becomes a per-tier lane-change share band
   plus a demanding-gesture ceiling; `maxConcurrent` is re-derived from the new charts and its
   provenance is written into `lyra/docs/chart-format.md` §5.1; and `fold.mjs` measures at each lane
   set a player can be stuck in rather than at each row count.

Not in this phase: any further engine work (phase 3 settled the lane model, `lanes.ts` is complete and
has `laneInvariantFindings` waiting for a caller), any further rendering (phase 4 landed the arc layer,
the hold fill and the atlas column), the vocabulary sweep through `lyra/src`, `lyra/scripts`, `tools/`
and the docs listed in §9 (phase 6 — this phase touches `budget.mjs`, `fold.mjs`, `validate-charts.ts`
and `chart-format.md`, and leaves the rest of the renaming alone), and the written record plus the
on-device checklist (phase 7). **`lyra/src/game/tuning.ts` is not edited here**: the judgement windows,
hit radii and travel formula are settled, and a chart that is hard to clear is a chart to re-author.

## Repository state this plan is written against

Verified in this worktree at `242ce91` ("Build milestone 5 of phase 4: The arc layer: the Bézier, its
progress fill, the head marker"), working tree clean. Phases 1–4 are landed. The critical fact is that
**the readers moved and the data did not**:

- `tools/charts/authoring.mjs` already writes **schema v3**. It reads `schedule.lanes`,
  `schedule.header`, and `schedule.notes` with lane ids, `endBar`/`endBeat` on a hold *and* on a
  `laneChange`, and `toLane` on a `laneChange`; it serialises the v3 key order (`lanes` where `rows`
  was) with `LANE_ORDER`-normalised lanes (D7).
- `lyra/src/game/chart.ts#parseChart` already reads v3 (`CHART_SCHEMA_VERSION = 3`), requires `lanes`
  of 2–6 with at least one lane per side, rejects `rows`/`slideDir`/`slide`, and type-gates
  `durationMs` and `toLane`.
- All sixteen committed charts in `lyra/charts/` are **still v2** — `schemaVersion: 2`, a `rows`
  timeline, integer lanes, and 46 `slide` notes between them.

So the tree is currently in a state where every gate that reads chart data is red **by design** (phase
2's "leaves red" 4), and this phase is what turns it green. Measured, not assumed:

- `npm run charts:expand:check` fails all sixteen with `the schedule has no lanes array`.
- `charts:check` cannot be run at all in this worktree yet: `lyra/node_modules/` is absent, so
  `tsx` cannot load `tsconfig.json` (which `extends expo/tsconfig.base`), and every `@/…` import fails. The
  failure message names `npm install`; it is not a code bug. **The first build step is `npm install`
  in `lyra/`.**
- `node tools/validate-charts/supply.mjs --quiet` exits 0 today and prints the per-song supply; the
  bands it checks are still reachable with the row policy in place.
- `node tools/validate-charts/fold.mjs --self-test` exits 0 and reports a **named skip** for the
  published fold table, because `lyra/charts/placeholder/` is gone.

### What the committed charts measure today

Counted from the sixteen JSON files, so the redistribution targets below start from facts:

| chart | notes | notes/s | slide | flick | hold | hold ms | rows |
|---|---|---|---|---|---|---|---|
| bloom-theory easy | 75 | 1.70 | 0 | 0 | 4 | 800 | 4 |
| bloom-theory normal | 127 | 2.89 | 2 | 2 | 4 | 400 | 4 |
| bloom-theory hard | 153 | 3.48 | 3 | 3 | 4 | 400 | 4→5→6 |
| bloom-theory expert | 196 | 4.45 | 4 | 10 | 4 | 200 | 6 |
| neon-skyline easy | 91 | 2.16 | 0 | 0 | 4 | 714–715 | 4 |
| neon-skyline normal | 131 | 3.11 | 2 | 2 | 4 | 357 | 4 |
| neon-skyline hard | 179 | 4.21 | 4 | 4 | 4 | 357 | 4→5→6 |
| neon-skyline expert | 199 | 4.68 | 8 | 20 | 4 | 357 | 6 |
| overclock easy | 92 | 2.15 | 0 | 0 | 4 | 689–690 | 4 |
| overclock normal | 135 | 3.09 | 2 | 2 | 4 | 345 | 4 |
| overclock hard | 187 | 4.25 | 4 | 4 | 4 | 345 | 4→5→6 |
| overclock expert | 207 | 4.71 | 6 | 20 | 3 | 345 | 6 |
| pixel-heart easy | 75 | 1.86 | 0 | 0 | 4 | 857–858 | 4 |
| pixel-heart normal | 107 | 2.66 | 2 | 2 | 4 | 429 | 4 |
| pixel-heart hard | 145 | 3.60 | 3 | 3 | 4 | 429 | 4→5→6 |
| pixel-heart expert | 193 | 4.79 | 6 | 16 | 4 | 214 | 6 |

Three facts from that table drive the whole phase:

- **Every hold is one beat.** 200–858 ms is `60_000 / bpm` on each song. There is no hold longer than
  one bar anywhere, and no chart has two holds overlapping: `maxConcurrent` reads **1 on all sixteen**.
- **Easy has no demanding gesture at all**, which is correct, and is why Easy's mandated one arc is the
  first thing that tier asks of the mechanic.
- **The four Hard charts are the only ones that move a lane**, and only upward (4 → 5 → 6). In v3 there
  is no row timeline at all, so the Hard charts' two changes each must become authored arcs or the tier's
  count and the retirement of `rows` disagree.

### Measured constraints the authoring has to respect

Run against the committed `events.json` / `meta.json`, because a schedule can only name positions the
synth wrote:

| song | bpm | bar ms | half-bar source (beat 2 in a bar) | one-bar target exists | two-bar target exists | two bars from a beat-2 head |
|---|---|---|---|---|---|---|
| neon-skyline | 168 | 1428.6 | 36 bars | 35 | 34 | 34 |
| bloom-theory | 150 | 1600.0 | 28 | 31 | 30 | 24 |
| overclock | 174 | 1379.3 | 33 | 35 | 34 | 31 |
| pixel-heart | 140 | 1714.3 | 25 | 27 | 26 | 21 |

So: a half-bar hold needs a head on beat 2 with its end on the next bar's beat 0, and beat 2 exists in
every chartable bar of three songs but only 25 of Bloom Theory's 28. A two-bar hold needs its head's
bar and the bar two later to both carry the end position, which is available 21–34 times per song
depending on the shape. **A hold is only authorable where the end position resolves to a real event** —
`authoring.mjs` asserts exactly that, and a bar whose beats do not include the named end is a refusal
that lists the beats the bar does have.

### What a naive re-timing would break

Replacing every hold with a one-bar hold, without moving anything else, was simulated against the
committed charts: it leaves **3–4 same-lane gap violations per chart** on twelve of the sixteen (the
four Expert charts survive because their holds are short and isolated; Pixel Heart Expert still breaks
with 3). That is the trap this phase must not fall into. A hold occupies its lane until
`timeMs + durationMs` and §4.3's gap is measured from that end, so a hold lengthened in place eats the
note behind it in its own lane. **Lengthening a hold is a re-spacing of its lane, not a field edit.**

## Decisions this plan takes

These are choices the description leaves open, or that the description states in one sentence and the
data makes concrete. Each is recorded here because a Build turn should not have to re-derive it.

1. **`maxConcurrent` will move, and the description expects it to.** §8 says the measurement is
   "re-derived from the new charts and recorded … as a correction if it moves". With one-bar to two-bar
   holds on four songs, two holds in different lanes *can* now overlap, and `maxConcurrent` becomes the
   honest count of simultaneously ringing holds rather than a constant 1. The re-derivation is therefore
   a real measurement with a real expectation of change — milestone 4 records whatever it says, and
   `chart-format.md` §5.1 states the new number beside the band, as a correction if it moved and as a
   confirmation if it did not.
2. **The hold-fill test's two-bar bound becomes reachable, and that test does not change.** 
   `playfield.test.ts` asserts the fill at `HOLD_MIN_SUSTAIN_MS` through two bars of the fastest song
   (`TWO_BARS_MS = 2 × 4 × 60_000 / 168 ≈ 2857 ms`), and its comment says no committed chart reaches two
   bars, which the re-authoring makes false. The test's *assertion* is a bound and stays; its comment
   is a claim about the data and milestone 5 updates it. Nothing else in that file moves.
3. **Two committed-chart tests come back, and they are milestone 5's to write.** 
   `chart.test.ts` has an **empty** `describe('the committed chart — restored in phase 5')` block whose
   comment names exactly what belongs there: the Neon Skyline Expert file parses against its own song's
   timing, its header agrees with the meta, its notes are strictly monotone integers, it exercises all
   five note types with known counts, every break is inside the break section, and no two same-lane
   notes overlap counting a hold's end as occupancy — plus the alignment suite (every time is some
   event's `round(sample / 44.1)`, ids are the closed asset ids). This phase fills that block in.
   `session.test.ts`'s two real-chart runs are the same debt: one plays the Expert chart note for note
   and asserts it clears, the other plays it with no input and asserts the failure accounting stops
   early. Both are red today for the documented v2 reason and both come back here.
4. **The arc count is per tier, and it is a floor *and* a ceiling.** `LANE_POLICY` states Easy 1 /
   Normal 2 / Hard 3 / Expert 4. §7's "the retired slides' slots are redistributed, not merely deleted"
   is satisfiable at those counts because the four tiers total 40 arcs against 46 retired slides; the
   excess six are absorbed as flicks or taps, which is precisely what "the split type-mix numbers"
   in §8 is for. A chart with *more* arcs than its tier's count is refused, because §7 says "at the
   tier's count".
5. **`slideFlickShareMax` becomes two numbers per tier, and the old name goes.** §8 is explicit: "a
   per-tier band on the lane-change share" **and** "a demanding-gesture ceiling covering flicks + lane
   changes together". Two fields, each with a floor or ceiling, and both in `budget.mjs#BUDGETS`. The
   old single field is deleted rather than kept as an alias, because a second name for a stricter rule
   is a way for a chart to pass one and fail the other.
6. **`fold.mjs` measures lane sets, not row counts.** §8: "moves from folding at a row count to folding
   at each lane set a player can be stuck in". The reachable stuck sets are the sets §4.3 permits: each
   side keeps one to three lanes, so the enumeration is over the block (left, right) sizes. The report
   keeps its two numbers (worst same-lane gap after folding; how many notes land inside a ringing hold)
   and stops printing a `2 rows … 6 rows` ladder that has no meaning in v3.
7. **`LANE_POLICY` owns four things and `checkRowPolicy` is retired with its last driver.** The policy
   carries the per-tier count, the 4-bar minimum spacing, "at least one open lane per side throughout"
   and "no arc crosses the centre". The latter two are already implemented in
   `lanes.ts#laneInvariantFindings`, which has **no caller outside its own tests today** — the
   validator is the caller it was written for. `checkRowPolicy`, `ROW_POLICY`, `ROW_CHANGE_MIN_SPACING_MS`
   and `ROW_INCREASE_STEP` in `budget.mjs` go, along with the self-test case and the `supply.mjs` import
   that read them. Phase 6's sweep then has one fewer thing to chase.
8. **Half a bar to two bars is checked by the validator, from the song's own bpm.** `barMs = 4 × 60_000 / bpm`
   is a property of the chart's song (`ChartHeader.bpm`, which the expander copies from `meta.json`), so
   the rule needs no new constant and no song table. It applies to holds only: §4.1 gives a
   `laneChange` the same half-bar-to-two-bar range, and the same rule covers it.
9. **The four corners are the opening set on every tier.** §7 says so ("The opening set is the four
   corner lanes on every tier"), and it is what makes Easy's and Normal's one and two arcs the first
   thing those tiers ask. The fifth and sixth lanes become reachable only by an opening arc, which is
   the mechanic working as §4.1 describes it.

## Milestones

### 1. `LANE_POLICY` and the split type-mix numbers in `budget.mjs`

Replace `ROW_POLICY` with `LANE_POLICY` — per-tier lane-change count (Easy 1 / Normal 2 / Hard 3 /
Expert 4), a 4-bar minimum spacing, and the two authoring invariants stated as policy text rather than
re-derived (one open lane per side throughout, no arc across the centre) — and replace the single
`slideFlickShareMax` in `BUDGETS` with two fields per tier: a lane-change share **band** and a
demanding-gesture **ceiling** over flicks + lane changes together. Add `checkLanePolicy`, the pure
predicate `LANE_POLICY` exists for: per-chart arc count equals the tier's, consecutive arcs are at least
4 bars apart measured from the earlier arc's *end* to the later arc's *head*, and every arc's endpoints
are on one side and distinct. Keep `budgetPolicyFindings` and extend it to assert the new numbers are
monotone (the lane-change share band rises with the tier, the demanding ceiling does not fall) and that
each tier's count is a positive integer. Delete `ROW_POLICY`, `ROW_CHANGE_MIN_SPACING_MS`,
`ROW_INCREASE_STEP` and `checkRowPolicy`, and move `supply.mjs`'s two `ROW_POLICY` reads onto
`LANE_POLICY` (its "how many lanes may an author use" question becomes "six, since a set is named", and
its pin check disappears because no tier pins a count any more). The module must still load and
self-assert at import under plain `node`.

The numbers themselves, chosen against the committed charts so that a re-authored chart can satisfy
both the old density bands and the new mix rules: the lane-change share band is **0.10–0.40** at Easy
and widens to **0.10–0.60** at Expert, and the demanding ceiling is **0.25 / 0.35 / 0.50 / 0.60** for
easy / normal / hard / expert. At those values the current charts' demanded shares (slides + flicks,
which the v3 field measures) sit comfortably inside: Easy 0 %, Normal ≈ 3 %, Hard ≈ 4 %, Expert ≈ 7–12 %.
The band's *floor* is what forces the arcs to exist as more than a token, and its ceiling is what keeps
a whole chart from becoming arcs.

**Files:** tools/validate-charts/budget.mjs, tools/validate-charts/supply.mjs
**Tier:** none

### 2. `fold.mjs` reports at lane sets, and `charts:check` prints it

Rewrite `fold.mjs`'s measurement around lane sets. The reachable stuck sets are every (left, right)
pair with one to three lanes per side, enumerated in `LANE_ORDER` order so the report is byte-stable;
for each, fold every note through the *same* rule the game uses (§3.3's nearest-open-lane-on-the-same-side,
cross-side only as the unreachable fallback) and report two numbers exactly as today: the worst same-lane
gap after folding, and how many notes land inside a ringing hold in their own lane. The row-count
mirrors (`ROW_COUNT_MIN/MAX/DEFAULT`, `middleLaneOf`, `compressLane`, `rowCountAt`) and the placeholder
oracle go: the chart that oracle described was deleted in phase 3, the self-test has reported a named
skip ever since, and the replacement oracle is the sixteen charts' own reports, which is what §5.3
already says. The new module restates `foldLane` and `LANE_SIDES` (a `.mjs` under `tools/` still cannot
import `lanes.ts`) and carries an algebra self-test for the properties that matter: idempotence, totality,
"the folded lane is open", and "a fold never moves a note across the centre" — which is the property the
new rule has that `compressLane` never did.

Then wire it in `lyra/scripts/validate-charts.ts`. `rowFindings`' empty slot (the comment at line 430
is the marker) becomes `laneFindings`: `checkLanePolicy` over the chart's arcs, `laneInvariantFindings`
over a `laneModelFrom(chart.lanes, arcs)` — this is the first caller that function has ever had — and a
hold-duration rule (half a bar to two bars from `chart.bpm`) for holds and arcs. The per-chart report
line gains the lane column that `ChartReport`'s doc says phase 5 adds ("Phase 5's `LANE_POLICY` adds the
lanes column that replaces them"), the fold block is printed for every chart that moves its lanes, and a
per-tier table of arc count and minimum spacing is printed once at the foot beside the existing per-tier
totals. `checkRowPolicy`'s import and its self-test case go; the self-test gains cases for each new
refusal (an arc one bar after the previous one, an Easy chart with two arcs, an arc whose endpoints are
on different sides, a hold of three bars).

**Files:** tools/validate-charts/fold.mjs, lyra/scripts/validate-charts.ts
**Tier:** none

### 3. The four Easy schedules, and the first twenty-one arcs of the set

Re-author `bloom-theory.easy.mjs`, `neon-skyline.easy.mjs`, `overclock.easy.mjs` and
`pixel-heart.easy.mjs` as v3: export `lanes` (the four corners) instead of `rows`, name every note by
lane id, give each chart its single `laneChange` with `toLane` and an end position, and re-time the
existing four holds to between half a bar and two bars. Re-space the notes freely inside Easy's bands
(1.5–2.6 notes/s, peak ≤ 7 in 2 s, same-lane gap ≥ 380 ms) — a one-bar hold occupies its lane for
1379–1714 ms, so anything sharing that lane within the floor has to move, and the simulation above says
3–4 pairs will need it per chart. The single arc is **opening** on Easy (all four corners open, so the
only thing a first arc can do is open the fifth lane) at around two-thirds through the chart, so a
first-time player meets it after the chart's shape is established. Then run `npm run charts:expand` to
write the four JSON files and `npm run charts:check -- --partial` (with `npm install` first) to see the
four pass their bands.

This milestone exists on its own because Easy is the tier whose re-authoring sets the pattern — the
lane-id spelling, the hold re-timing discipline, the arc's placement convention and the schedule
comments that record what was measured — and because four charts is as much as one review can hold.

**Files:** tools/charts/schedules/bloom-theory.easy.mjs, tools/charts/schedules/neon-skyline.easy.mjs, tools/charts/schedules/overclock.easy.mjs, tools/charts/schedules/pixel-heart.easy.mjs, lyra/charts/bloom-theory/bloom-theory.easy.json, lyra/charts/neon-skyline/neon-skyline.easy.json, lyra/charts/overclock/overclock.easy.json, lyra/charts/pixel-heart/pixel-heart.easy.json
**Tier:** none

### 4. The four Normal schedules, and the slide redistribution begins

Re-author the four Normal schedules the same way, at two arcs each: one **opening** and one **closing**
per chart, at least four bars between the first's end and the second's head, so the fifth lane opens
and then something closes — which is the only way a Normal chart can show the mechanic in both
directions while keeping at least one lane per side. Redistribute each chart's two retired `slide`
slots: one becomes an arc slot, the other becomes a flick or a tap, and the schedule's header comment
says which and why. Re-time the holds and re-space inside Normal's bands (2.6–3.6 notes/s, peak ≤ 10,
gap ≥ 300 ms). Expand and check.

**Files:** tools/charts/schedules/bloom-theory.normal.mjs, tools/charts/schedules/neon-skyline.normal.mjs, tools/charts/schedules/overclock.normal.mjs, tools/charts/schedules/pixel-heart.normal.mjs, lyra/charts/bloom-theory/bloom-theory.normal.json, lyra/charts/neon-skyline/neon-skyline.normal.json, lyra/charts/overclock/overclock.normal.json, lyra/charts/pixel-heart/pixel-heart.normal.json
**Tier:** none

### 5. The four Hard schedules, and the row timeline's two changes become arcs

Re-author the four Hard schedules at three arcs each. These are the charts with the most to say: each
carries a moving row timeline today (4 → 5 → 6 at bars 8–10 and 12–16), and **both of those changes
have to become authored arcs** or the tier's count and the retired timeline disagree. Re-space the note
lists, keep every arc's spacing at four bars or more, and re-time the holds inside Hard's bands
(3.4–4.4 notes/s, peak ≤ 14, gap ≥ 240 ms, hold share ≤ 0.25). The retired slides (3 or 4 per chart) go
into the arc slots and into flicks and taps, and the schedule's comment records the split. Expand and
check.

**Files:** tools/charts/schedules/bloom-theory.hard.mjs, tools/charts/schedules/neon-skyline.hard.mjs, tools/charts/schedules/overclock.hard.mjs, tools/charts/schedules/pixel-heart.hard.mjs, lyra/charts/bloom-theory/bloom-theory.hard.json, lyra/charts/neon-skyline/neon-skyline.hard.json, lyra/charts/overclock/overclock.hard.json, lyra/charts/pixel-heart/pixel-heart.hard.json
**Tier:** none

### 6. The four Expert schedules, and the demanding-gesture ceiling under pressure

Re-author the four Expert schedules at four arcs each, inside the tightest bands in the set (4.2–5.0
notes/s, peak ≤ 18, gap ≥ 180 ms, hold share ≤ 0.25). Expert is where the new ceiling earns its keep:
these charts carry 16–20 flicks and 4–8 slides today, so flicks + arcs has to stay under the tier's
demanding ceiling while the note count stays in the band and the four arcs stay four bars apart. Bloom
Theory Expert is the binding case — its whole supply is 4.84 notes/s against a band ceiling of 5.0, so
it sits at the bottom of its band and its re-authoring has the least room. Expand and check.

**Files:** tools/charts/schedules/bloom-theory.expert.mjs, tools/charts/schedules/neon-skyline.expert.mjs, tools/charts/schedules/overclock.expert.mjs, tools/charts/schedules/pixel-heart.expert.mjs, lyra/charts/bloom-theory/bloom-theory.expert.json, lyra/charts/neon-skyline/neon-skyline.expert.json, lyra/charts/overclock/overclock.expert.json, lyra/charts/pixel-heart/pixel-heart.expert.json
**Tier:** none

### 7. The committed-chart tests come back, and the re-derived measurement is recorded

Fill in `chart.test.ts`'s empty `describe('the committed chart — restored in phase 5')` block with the
two suites its own comment names: the Neon Skyline Expert file parses against its own song's timing, its
header agrees with the meta it names, its notes are strictly monotone integers, it exercises all five
note types with the counts it actually ships, every break sits inside the break section, and no two
notes on one lane overlap counting a hold's end as occupancy; plus the alignment suite (every note time
is some event's `round(sample / 44.1)`, and the ids it claims are the closed asset ids). Then the two
`session.test.ts` runs: play the real Expert chart note for note and assert it clears with every
judgement dead on; play it with no input and assert the failure accounting stops at the note that ended
the run. Both currently carry a "red until phase 5" comment, and both need their pinned `199` brought
into line with whatever the re-authored chart ships — which is the point at which the Expert chart's
note count stops being a number two files agree about by luck.

Then run `npm run charts:check` **without `--partial`** across the whole set, and record what it
measured into `lyra/docs/chart-format.md`: the sixteen-line report into §10.1's shape, the new
`maxConcurrent` figure into §5.1 beside the band (as a correction if it moved, which decision 1 above
expects it to), the per-tier lane-change count and spacing table, and the fold report for every chart
that moves its lanes. §5.2 and §5.3's row-policy prose is replaced by the lane policy it now describes;
§5.3's "exactly four charts move their timeline" sentence becomes the new count. Also update
`playfield.test.ts`'s comment that no committed chart reaches two bars (decision 2).

**Files:** lyra/src/game/chart.test.ts, lyra/src/game/session.test.ts, lyra/src/render/playfield.test.ts, lyra/docs/chart-format.md
**Tier:** none

## Tests and verification

There are **no declared check tiers** in this repository — `.agent/checks.json` does not exist — so
`run_checks` would refuse every call and every gate below is a terminal command someone has to run. If
this project should have tiers, create `.agent/checks.json` with `typecheck`, `test`, `charts:check`,
`charts:expand:check` and `assets:check` before the build starts; §11 says the same.

Run from `lyra/`, after `npm install` (absent in a fresh worktree; ~539 packages):

| Command | Bar for this phase |
|---|---|
| `npm run typecheck` | clean. No `rows`, `slide`, `slideDir`, `rowswatch`/`ROW_SWIPE_*` introduced by new code; the `fold.mjs` and `budget.mjs` imports that changed still typecheck through `allowJs`. |
| `npm test` | green, including the restored committed-chart suites and the two real-chart session runs. **This is the milestone that finally makes `npm test` literally green** — today three suites are red by design. |
| `npm run charts:check` | **16/16**, no `--partial`. The report shows the per-tier lane-change count and spacing table, the lanes column, and the fold report for every chart that moves its lanes. |
| `npm run charts:check -- --self-test` | passes, with the new refusals driven: an Easy chart with two arcs, arcs one bar apart, a cross-centre arc, a three-bar hold. |
| `npm run charts:expand:check` | byte-identical on all sixteen. |
| `npm run charts:expand -- --self-test` | passes; the expander's existing refusals (no `lanes` array, an unknown lane id, a `toLane` equal to `lane`, a hold whose end is not after its start) still refuse. |
| `node tools/validate-charts/supply.mjs --quiet` | exits 0: every band floor is still reachable at the tier's own floor. Expected to pass — the re-authored charts are sparser in *holds*, not in notes. |
| `node tools/validate-charts/fold.mjs --self-test` | exits 0 with the new algebra properties and **no named skip** — the placeholder oracle is replaced by the lane-set enumeration. |
| `npm run assets:check` | still passes; this phase touches no art. It is run because `assets:manifest` and the atlas are the neighbour a chart re-authoring must not disturb. |

The data-level assertions the phase is actually about, each owned by a milestone:

- Every chart's arc count equals its tier's `LANE_POLICY` count, and consecutive arcs are at least four
  bars apart head-to-tail (milestone 1's predicate, driven by milestone 2's validator).
- No arc crosses the centre; no arc would leave a side empty (`lanes.ts#laneInvariantFindings`, called
  for the first time in milestone 2).
- Every hold and every arc's duration is between half a bar and two bars of its own song's bpm.
- The demanding-gesture share (flicks + arcs) is inside each tier's ceiling and the lane-change share
  is inside its band.
- `maxConcurrent` is measured, and the number in `chart-format.md` §5.1 is the one the run printed.
- A missed arc leaves a chart whose resolved notes are byte-identical to the same chart played with the
  same miss by a second run, and every note sits on a live lane at its spawn — **already proven** by
  `session.test.ts`'s phase-3 cases, and driven here against a *real* committed chart rather than a
  fixture for the first time.

## Risks and edge cases

1. **The hold re-timing is the phase's one real trap, and it is silent.** A hold lengthened in place
   produces legal JSON and fails the same-lane rule; the simulation above measured 3–4 violations per
   chart on twelve of the sixteen. Every hold edit is a lane re-spacing: the note behind it in its own
   lane must move, or the hold must be shortened, or the lane must change. A Build turn that edits only
   `endBar`/`endBeat` and expects `charts:check` to tell it what to do next will spend the whole
   milestone chasing findings one at a time.
2. **Long holds can make `maxConcurrent` breach the band, and that is an authoring answer, not a
   constant to move.** If two holds ring across the same instant the sweep counts 2 (or 3), and Easy's
   band ceiling is 2 while Hard's and Expert's is 3. The fix is to place holds so they do not stack —
   which the tier's `holdShareMax` already encourages — not to raise the ceiling. Raising it would
   delete the rule's only teeth.
3. **The four-bar spacing rule has two readings and the plan picks one.** Measured head-to-tail
   (the earlier arc's authored end to the later arc's head) it is the stricter, and it is the one that
   matches §4.4's "the lane settles at the authored end": an arc is not finished until it settles. The
   looser head-to-head reading would let a two-bar arc sit on top of the next one. If the build finds
   the head-to-tail rule unsatisfiable on Bloom Theory Expert (the tightest chart), that is a
   conversation about the tier's arc count, not a reason to loosen the rule silently.
4. **Expert's demanding ceiling and its arc count pull in opposite directions.** Bloom Theory Expert
   has 189 required notes from 217 achievable and 10 flicks plus 4 arcs to place. If the ceiling
   refuses a legal count, the answer is fewer flicks, not more arcs — the arcs are mandated and the
   flicks are not. Record whichever way it resolves in the schedule's comment.
5. **The two-bar hold can run out of song.** `parseChart` refuses a gesture that ends past
   `lengthMs`, and the last available two-bar target is bar 34 of 36 (Neon), 30 of 32 (Bloom), 34 of 36
   (Overclock) and 26 of 28 (Pixel Heart). A two-bar hold authored near the outro is a refusal at
   expand time; the chart's tail has room for one bar, not two.
6. **The opening set of four corners makes the fifth and sixth lanes reachable only by an arc.** That is
   the design working, but it has a consequence the authoring must respect: an arc that *closes* a
   corner when only one corner remains on that side is refused by §4.3, so the sequence of arcs on a
   chart has to be planned as a whole. Three arcs on a side with two lanes open do not have three
   independent choices. Plan each chart's arc sequence on paper before writing notes.
7. **`chart.test.ts`'s restored block and `session.test.ts`'s `199` will both need a real number.**
   They are written as "the counts it actually ships" and "199 notes" respectively, and the second is
   a literal that the re-authoring will almost certainly falsify. The honest fix is to derive the count
   from the parsed chart in the test, with the literal kept only as a sanity floor — a hard-coded
   `199` that a chart edit breaks teaches the next author to edit the test.
8. **`supply.mjs`'s row-policy read is a live dependency, not dead prose.** It imports `ROW_POLICY` and
   `ROW_COUNT_MAX` from `fold.mjs` and uses both to print "how many lanes may an author use". Deleting
   them without moving that report leaves a `node` command that throws on import — a tool nobody runs
   from the test suite, so it fails silently until someone does.
9. **`charts:check`'s self-test drives `checkRowPolicy`.** That case is the only caller the rule has
   (`validate-charts.ts:1075`), and it goes with the rule. Removing the rule without removing the case
   is a `typecheck` error; removing the case without adding the new ones is a self-test that has lost
   the four refusals this phase's whole policy rests on.
10. **No `.agent/checks.json`, so nothing runs any of this automatically.** Every gate above is a
    command a person chooses to run, and a green `npm test` in a worktree with no `node_modules` is not
    green at all — it is a load failure that reads like a pass if nobody looks at the exit code.

## Open questions that need a decision

1. **Is a missed arc's refold visible in a *committed* chart's numbers?** §4.6's refold and §3.3's fold
   are total, so any chart's notes resolve to *some* lane whatever the player does. The plan asserts
   the determinism claim against a real chart (milestone 7) but does not assert that a real chart *needs*
   a refold — no committed chart can, because §4.3 forbids the authoring that would require one. If the
   phase is expected to demonstrate §4.6 on shipped data, that is a different (and arguably unsound)
   requirement; say so and the plan will name the fixture it uses instead.
2. **`maxConcurrent`'s new number and the effect budget.** `lyra/src/render/effects/budget.test.ts`
   asserts `validatorMaxConcurrent(chart) === 1` for all sixteen charts, with a long comment explaining
   that the chart field is *not* the basis for `BURST_SLOTS` (24). The re-authoring will move that
   number to 2 or 3, and that test will fail. The honest fix is to relax the assertion to "at most the
   tier's band ceiling" and keep the comment's point intact — but it is `lyra/src/render/effects/`, which
   this phase otherwise does not touch, and the comment's whole purpose is to stop a future reader
   "tightening" 24 to 2. Decide: relax the assertion in place (recommended, and it keeps the trap
   documented), or leave it red and hand it to phase 6's sweep.
3. **The lane-change share band's numbers.** Milestone 1 proposes 0.10–0.40 at Easy widening to
   0.10–0.60 at Expert, with the demanding ceiling at 0.25/0.35/0.50/0.60. Those are chosen to admit the
   re-authored charts with headroom, not derived from a measurement of what a chart *should* be. If you
   have a view on how much of a chart should be lane changes — the description says only that there
   should be a band — say so before milestone 1, because the charts in milestones 3–6 are authored
   against it.
4. **The `slideFlickShare` field name.** `validate-charts.ts#summarise` computes it from `laneChange +
   flick` today and its comment says "the field keeps its v2 name and `budget.mjs`'s key is phase 5's to
   rename". Renaming it to `demandingShare` touches the report's shape and the effect-budget test's
   reading. Rename as part of this phase (recommended, since the field now has two consumers on two
   names), or leave the name and rename in phase 6's sweep?
5. **What happens to the four Hard charts' *fold* evidence.** §5.3's table quotes four Hard charts'
   measured cost of a missed up-swipe. In v3 there is no up-swipe: a missed arc costs one Miss and no
   lane moves (§4.5), and the fold only applies to notes on a lane the player *cannot* reach. So that
   table's premise is retired, and its replacement is the new lane-set report whose numbers will be
   worse in some places and better in others. The plan writes the new numbers into §5.3 and says the old
   table described a mechanic that no longer exists; if you would rather the old table stay as history,
   that is a documentation choice to make now.
