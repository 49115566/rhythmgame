# `lyra/charts/` — where charts live

## `placeholder/` — phase 3's generated chart, and nothing else

This directory holds **one file that nobody edited by hand**:

    neon-skyline.expert.json

It is written by `tools/charts/placeholder.mjs` from
`lyra/assets/audio/songs/neon-skyline.events.json`, and it is the one chart phase 3 plays.

**Do not edit it by hand.** Every note's `timeMs` is `round(sample / 44.1)` for an event in
the song's own event list (the rule in `lyra/docs/asset-pipeline.md` §6.5), so a hand edit
is by definition a note that no longer sits on a transient — and the phase's timing tuning
would then be measuring chart-authoring error rather than the audio clock.

    cd lyra && npm run charts:placeholder          # regenerate
    cd lyra && npm run charts:placeholder:check    # byte-compare against the generator

`--check` re-derives the chart and compares it byte for byte, so a file that has drifted
from its generator fails rather than passing quietly. A second run is byte-identical: the
generator reads no clock, calls no random source, and sorts every collection it iterates.

### Phase 4 must exclude this directory

This chart is **not a §3.4 deliverable**. Phase 4 hand-authors the 16 real charts
(four songs × four difficulties) at `lyra/charts/<song>/<song>.<difficulty>.json` and owns
`tools/validate-charts/`. Its `charts:check` **must skip `placeholder/`**: this file is
machine-generated from the synth's events, so it fails any check that assumes a human
authored it — note-per-bar budgets, hand-placed lane patterns, level calibration against
difficulty, and the "no two notes at one instant" wording of an authoring guide.

Generating it was the right call for phase 3 precisely because it is throwaway. When phase 4
lands the real Neon Skyline Expert chart, drop `neon-skyline.expert` from
`CHART_SOURCES` in `lyra/src/game/playable.ts` and delete this directory — the placeholder
should not outlive the phase that made it.

## Numbers, so phase 4 and phase 9 can start from a measurement

Printed by the generator on every run; recorded here because they are the density claim
milestone 9's tuning pass will judge:

| | |
|---|---|
| notes | 116 over 35.715 s → **3.25 notes/s** |
| types | tap 50, hold 10, slide 30, flick 20, break 6 |
| lanes | upperLeft 37, upperRight 28, lowerLeft 27, lowerRight 11, left 7, right 6 |
| span | first note 8571 ms, last note 44286 ms |
| min same-lane gap | 357 ms between starts (357 ms after a hold's end) |
| peak simultaneous | 1 |

### Rows — schema v2, and why the lane counts changed

The chart now carries a `rows` timeline, so **the number of live lanes is a function of time**:

| from | rows live |
|---|---|
| 0 ms | 2 |
| 8571 ms (A) | 3 |
| 22857 ms (B) | 4 |
| 24286 ms (B, +1 bar) | 5 |
| 25714 ms (B, +2 bars) | 6 |
| 45714 ms (OUTRO) | 2 |

A row count is a **prefix** of `LANE_ORDER`, so a note may only author a lane the section it sits in
has: the INTRO authors lanes 0–1, verse A 0–2, and the second verse climbs to all six. That is why
the per-lane counts above are not evenly spread — lanes 4 and 5 are only live for the last two bars
of verse B, and lane 3 for verse B's first bar onward. The `upperLeft` count is the largest partly
because the six break notes sit at lane 0: a break is drawn at the playfield centre and its lane
carries no position, but the record requires the field.

The generator steps an increase **one row per bar**, because a swipe adds one row. A decrease
happens in one change at a section boundary, which is a decision rather than a measurement: the
quote this feature implements describes compression on a *missed* up slide and says nothing about a
down slide, so contracting in one step at a section boundary invents nothing. `lyra/docs/wireframe-mapping.md`
records that as the open question it is.

A change is claimed by a swipe in `[change − 700 ms, change]` — the window **leads** the change and
closes on it. A trailing window would re-lane notes the player had already seen, so the leading one
is the only shape that keeps a note still once it is on screen.

Both the previous numbers and these describe the **authored** chart. A player who misses a row
change gets a folded variant instead — the same notes, with the lanes they could not reach
compressed onto the middle lane they have (`src/game/rows.ts#compressLane`).

### What a missed change costs, measured

The generator folds the chart at every count a player could be stuck at and prints the result, and
the answer is not the comfortable one. This chart's holds are **1231 ms** long (they come from a
whole bass run plus its ring, see the header) while notes arrive every ~178 ms. Two lanes cannot hold
six notes a second *and* a sustain, so a compressed chart has notes landing while a hold still rings
in the same lane:

| count the player is stuck at | worst same-lane gap | notes landing inside a ringing hold |
|---|---|---|
| 2 rows | −1053 ms | 8 |
| 3 rows | −1053 ms | 4 |
| 4 rows | −1053 ms | 4 |
| 5 rows | −160 ms | 2 |
| 6 rows (authored) | 357 ms | 0 |

The overlap is **ambiguous rather than unplayable**: the engine has one target per lane, and a second
pointer can claim the incoming note while `holdPointers` keeps the holding finger out of the way. But
it is a real cost of missing a slide, and **no lane assignment removes it** — the collision is a
function of the notes' *times*, and the row model deliberately does not change when a note happens.
Removing it would mean shortening the derived holds or thinning the chart, both of which are phase 9
decisions about the material rather than consequences of this feature.

That is why the fold is a pure function and nothing more: the quote asks for a **consistent** chart,
not an easy one, and `assertChart` asserts the same-lane gap on the authored lanes while the report
measures what the compressed ones actually do.

All **six** lanes are used, because the generator's walk spreads over every lane live at each note's
own instant, and verse B climbs to six. `chart.test.ts` asserts every lane carries at least one note.
The minimum same-lane gap fell from 1428 ms to 357 ms: earlier sections have only two or three lanes
to spread over, so the walk reaches a lane again sooner than it did when all six were always
available. That is a real consequence of the feature and not a generator regression — it is the same
walk, given fewer lanes to choose from.

3.25 notes/s with no simultaneous notes is deliberately sparse for a level-15 Expert chart
(real Expert charts run 5–8 notes/s). Nothing in the generator tunes density: it is a
consequence of the synth's event list and the five mapping rules. Phase 4's authoring sets
the real density, and phase 9 judges whether this number feels wrong in the hand.
