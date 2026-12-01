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
| lanes | upperLeft 21, upperRight 15, lowerLeft 20, lowerRight 20, left 20, right 20 |
| span | first note 8571 ms, last note 44286 ms |
| min same-lane gap | 1428 ms between starts (1428 ms after a hold's end) |
| peak simultaneous | 1 |

All **six** lanes are used, because the generator's walk spreads over every lane the game defines (the
four playfield corners, then the playfield's left and right edge midpoints). Lanes 4 and 5 are ordinary
lanes here rather than overflow — `chart.test.ts` asserts every lane carries at least one note. The
minimum same-lane gap doubled from 714 ms to 1428 ms when the sixth lane arrived, which is that walk's
point: twice as many lanes at the same note density.

3.25 notes/s with no simultaneous notes is deliberately sparse for a level-15 Expert chart
(real Expert charts run 5–8 notes/s). Nothing in the generator tunes density: it is a
consequence of the synth's event list and the five mapping rules. Phase 4's authoring sets
the real density, and phase 9 judges whether this number feels wrong in the hand.
