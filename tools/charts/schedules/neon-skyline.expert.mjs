// Neon Skyline — Expert. A hand-authored chart, phase 5, milestone 7.
//
//   npm run charts:expand          # → lyra/charts/neon-skyline/neon-skyline.expert.json
//   npm run charts:expand:check    # re-derive and byte-compare
//
// # What this file is
//
// A **schedule**: grid positions, lanes and note types, written by hand. `tools/charts/authoring.mjs`
// turns it into the shipped JSON and decides nothing — it resolves each `(bar, beatInBar)` to the event
// the synth wrote at that position, takes `round(sample / 44.1)` for the time, and serialises. So a
// change here is a change to the chart, and a change to the JSON alone fails `charts:expand:check`.
//
// # The shape, and why it is this shape
//
// Level 15, and the **reference chart of the Expert tier**. All four Expert charts share one
// vocabulary — a dense slot figure over A and B, a three-bar lane rotation that reaches all six lanes
// in every bar, one inward flick per bar on the accent, slides on the phrase markers, holds on
// phrase-end bars, three break markers and a thinned outro — laid on each song's own grid. The slot
// *count* is the one thing the grid sets rather than the vocabulary: nine slots a bar on Neon,
// Overclock and Bloom Theory, and eleven on Pixel Heart, whose 140 BPM bar is long enough that nine
// would fall under Expert's density floor (that chart's header carries the measurement).
//
// Neon's A bars (6–15) carry `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 2.75, 3, 3.25, 3.5` and its B bars (16–25)
// add `3.75`. The figure uses nine of those: `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5` — the eighth slot
// Hard already plays, plus beat 3.5 — in **all twenty** bars of A and B, hold bars included.
//
// **Nine slots is the tier's shape and ten is over the ceiling, measured.** Twenty bars at nine slots
// plus three break markers and a sixteen-note outro is **199 notes at 4.68 notes/s**, inside Expert's
// 4.2–5.0 band with 20 notes over the floor (179) and 13 under the ceiling (212). A tenth slot on every
// A and B bar measures **219 notes at 5.15 notes/s — above the 5.0 ceiling**, so the tenth slot is not
// available on this song at this figure; eight slots measures 179 notes at 4.21, which is Hard's chart
// again. Both neighbours are printed by the measurement, not guessed: the same harness that produced
// this chart's row added and removed one slot per A and B bar and re-expanded.
//
// # The same-lane gap cannot tighten below Hard's, and that is arithmetic rather than a choice
//
// At 168 BPM a beat is 357 ms, so the grid quantises the gap upwards:
//
//   0.5 beat = 178 ms  — **below Expert's 180 ms floor**, so illegal
//   0.75 beat = 267 ms — the smallest legal same-lane gap on this song
//
// Hard's chart is already at 267 ms (its `0.75 → 1.5` pair). So Neon Skyline's Expert *cannot* post a
// tighter gap than its Hard, and `charts:check`'s per-song ladder prints
// `✗ the same-lane gap does not fall with the tier` for this song. That line is **reported, never
// failed**, and it is expected here: on this song the Expert tier's difficulty comes from density
// (199 notes at 4.68/s against Hard's 179 at 4.21), from the six-lane rotation covering every lane in
// every bar, and from the gesture share — not from lane spacing. The rotation deliberately contains
// **one** 0.75-beat same-lane pair per bar, so the measured `minGap` is 267 ms rather than the 535 ms a
// looser rotation would give: the chart sits on the floor the tempo allows instead of idling above it.
//
// **The rotation, and why it is three bars long.** Each bar's nine slots take distinct lanes except one
// pair 0.75 of a beat apart, and each bar's last lane differs from the next bar's first two. The three
// variants are one pattern shifted by two lanes, cycling `v1, v2, v3` — so the figure walks the whole
// field rather than repeating one bar twenty times, and every lane is used in every bar:
//
//   v1 = 0 2 1 3 1 4 2 5 3   (lane 1 at 0.75 and 1.5 → 267 ms; the chart's minGap)
//   v2 = 2 4 3 5 3 0 4 1 5   (lane 3 at 0.75 and 1.5 → 267 ms)
//   v3 = 4 0 5 1 5 2 0 3 1   (lane 5 at 0.75 and 1.5 → 267 ms)
//
// Using one pattern per bar and shifting it by two lanes keeps the within-bar property exactly (a shift
// is a bijection on lanes) and moves which lane each slot takes, which is what makes the three bars read
// as three bars instead of one. The measured distinct same-lane spacings are `0.75, 1.25, 1.5, 2, 2.5`
// beats and up — no pair closer than 0.75 of a beat anywhere in the chart.
//
// # The three places care is needed, all measured
//
// **The one-beat holds sit on bar downbeats of the four phrase ends** (bars 11, 15, 19 and 23), and the
// downbeat is the only slot a hold can take: the 0.75-beat pair means slots 0.75 and 1.5 share a lane,
// so a hold anywhere else in the bar would ring into the next note in its own lane. A downbeat hold ends
// on beat 1, and the next note in its lane is **1786 ms later** — five beats, because the rotation's only
// 0.75-beat pair is between slots 1 and 4 and neither is a hold — which is the same
// one-beat-on-the-downbeat reading the four Hard charts take, with far more room here.
//
// **Bars 26–31 are the BREAK, and its grid has no lane for the A/B figure's 0.75 slot.** Its beats are
// `0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5`, so the figure stops at bar 25 and the break is three markers at bars
// 26, 28 and 30 on the downbeat, exactly as Easy, Normal and Hard place them. All three resolve inside
// `[37142.857, 45714.286]`; bar 26's downbeat is `breakSection.startMs` itself and the comparison is
// inclusive at both ends.
//
// **The outro at bars 32–35 keeps four of its many slots** — beats 0, 1, 2 and 3 — on a lane cycle that
// walks all six: `0,1,2,3` / `4,5,0,1` / `2,3,4,5` / `0,1,2,3`. That is Hard's landing shape, and it is
// kept because the outro is where the song decrescendos: filling it would buy density this chart does
// not need and would cost the peak window.
//
// # What this chart measures (Expert's band, `budget.mjs#BUDGETS`)
//
//   199 notes, 4.68 notes/s over its own span, peak 14 in any 2 s, min same-lane gap 267 ms,
//   max 1 concurrent, holds 2 %, taps 82 %, slides+flicks 14 %, 3 breaks, first note 8571 ms,
//   rows 6 constant, offsetMs 0, level 15.
//
// Those are `npm run charts:check -- --chart neon-skyline.expert`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   199 notes / 4.68 s⁻¹  inside 4.2–5.0 ✓      peak 14/2 s    inside ≤ 18 ✓
//   minGap 267 ms         inside ≥ 180 ✓        hold 2 %       inside ≤ 25 % ✓
//   tap 82 %              inside ≥ 35 % ✓       slide+flick 14 % inside ≤ 45 % ✓
//   break 3               inside 3–6 ✓          first 8571 ms  inside ≥ 3000 ✓
//
// **The Hard→Expert step this chart exists to show**, measured off the same report:
//   density   hard 4.21/s  <  expert 4.68/s ✓
//   minGap    hard 267 ms  =  expert 267 ms ✗ — the tempo's floor; see the gap section above
//
// **The row timeline is constant, at six.** `budget.mjs#ROW_POLICY.expert` is `constant: false`, which
// makes a timeline *allowed* rather than required. This chart takes the constant six because lanes 4 and
// 5 are in the figure from bar 6, so there is no widening to gate them behind — and because a missed
// swipe is a fold, which is a second difficulty axis on top of a chart that is already the densest in
// the song. Hard is the tier that exercises the mechanic, moving 4 → 5 → 6; Expert spends its budget on
// density instead, and a constant timeline has no fold cost to report.

/**
 * The chart's own header.
 *
 * `level: 15` is `project-description.md` §3.3's Neon Skyline Expert medallion and equals
 * `handoff.ts#SONG_LEVELS['neon-skyline'].expert` — `charts:check` asserts that equality. No
 * `levelSuffix` at level 15; only `13+` and `12+` carry one.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'neon-skyline',
  difficulty: 'expert',
  level: 15,
};

/**
 * The row timeline: six rows, constant.
 *
 * One change at the song's own downbeat (`timeMs: 0`), which `chart.ts#parseRows` accepts and
 * `session.start` seeds as claimed — so this chart never asks for a swipe. See the header for why Expert
 * takes the constant option the policy allows.
 */
export const rows = [{ bar: 0, beatInBar: 0, count: 6 }];

/**
 * The notes, in time order.
 *
 * Grouped by section so the shape is legible: A (bars 6–15), B (16–25), BREAK (26–31), OUTRO (32–35).
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and `slideDir` on a
 * slide. The nine slots are `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5`; the lane rotation cycles
 * `v1, v2, v3` from bar 6 (see the header for the three rows and the 267 ms pair in each).
 */
export const notes = [
  // bar 6 — v1
  { bar: 6, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 6, beatInBar: 0.75, lane: 1, type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 6, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 5, type: 'tap' },
  { bar: 6, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 7 — v2
  { bar: 7, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 7, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 0, type: 'flick' },
  { bar: 7, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 1, type: 'tap' },
  { bar: 7, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 8 — v3
  { bar: 8, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 8, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 8, beatInBar: 0.75, lane: 5, type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 2, type: 'flick' },
  { bar: 8, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 3, type: 'tap' },
  { bar: 8, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 9 — v1, the slide on the phrase marker
  { bar: 9, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 9, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 9, beatInBar: 0.75, lane: 1, type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 3, type: 'slide', slideDir: 'outward' },
  { bar: 9, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 9, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 9, beatInBar: 3, lane: 5, type: 'tap' },
  { bar: 9, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 10 — v2
  { bar: 10, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 10, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 10, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 0, type: 'flick' },
  { bar: 10, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 10, beatInBar: 3, lane: 1, type: 'slide', slideDir: 'inward' },
  { bar: 10, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 11 — v3, and the first hold
  { bar: 11, beatInBar: 0, lane: 4, type: 'hold', endBar: 11, endBeat: 1 },
  { bar: 11, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 11, beatInBar: 0.75, lane: 5, type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 2, type: 'flick' },
  { bar: 11, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 3, type: 'tap' },
  { bar: 11, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 12 — v1
  { bar: 12, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 12, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 12, beatInBar: 0.75, lane: 1, type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 12, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 5, type: 'tap' },
  { bar: 12, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 13 — v2
  { bar: 13, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 13, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 13, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 5, type: 'slide', slideDir: 'outward' },
  { bar: 13, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 0, type: 'flick' },
  { bar: 13, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 1, type: 'tap' },
  { bar: 13, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 14 — v3
  { bar: 14, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 14, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 14, beatInBar: 0.75, lane: 5, type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 2, type: 'flick' },
  { bar: 14, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 3, type: 'slide', slideDir: 'inward' },
  { bar: 14, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 15 — v1, and the second hold
  { bar: 15, beatInBar: 0, lane: 0, type: 'hold', endBar: 15, endBeat: 1 },
  { bar: 15, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 15, beatInBar: 0.75, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 15, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 5, type: 'tap' },
  { bar: 15, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 16 — v2, section B opens
  { bar: 16, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 16, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 16, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 0, type: 'flick' },
  { bar: 16, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 1, type: 'tap' },
  { bar: 16, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 17 — v3
  { bar: 17, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 17, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 17, beatInBar: 0.75, lane: 5, type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 1, type: 'slide', slideDir: 'outward' },
  { bar: 17, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 2, type: 'flick' },
  { bar: 17, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 3, type: 'tap' },
  { bar: 17, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 18 — v1
  { bar: 18, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 18, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 18, beatInBar: 0.75, lane: 1, type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 18, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 18, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 5, type: 'slide', slideDir: 'inward' },
  { bar: 18, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 19 — v2, and the third hold
  { bar: 19, beatInBar: 0, lane: 2, type: 'hold', endBar: 19, endBeat: 1 },
  { bar: 19, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 19, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 19, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 0, type: 'flick' },
  { bar: 19, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 1, type: 'tap' },
  { bar: 19, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 20 — v3
  { bar: 20, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 20, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 20, beatInBar: 0.75, lane: 5, type: 'tap' },
  { bar: 20, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 20, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 20, beatInBar: 2, lane: 2, type: 'flick' },
  { bar: 20, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 20, beatInBar: 3, lane: 3, type: 'tap' },
  { bar: 20, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 21 — v1
  { bar: 21, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 21, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 21, beatInBar: 0.75, lane: 1, type: 'tap' },
  { bar: 21, beatInBar: 1, lane: 3, type: 'slide', slideDir: 'outward' },
  { bar: 21, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 21, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 21, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 21, beatInBar: 3, lane: 5, type: 'tap' },
  { bar: 21, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 22 — v2
  { bar: 22, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 22, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 22, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 22, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 22, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 22, beatInBar: 2, lane: 0, type: 'flick' },
  { bar: 22, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 22, beatInBar: 3, lane: 1, type: 'slide', slideDir: 'inward' },
  { bar: 22, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 23 — v3, and the fourth hold
  { bar: 23, beatInBar: 0, lane: 4, type: 'hold', endBar: 23, endBeat: 1 },
  { bar: 23, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 23, beatInBar: 0.75, lane: 5, type: 'tap' },
  { bar: 23, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 23, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 23, beatInBar: 2, lane: 2, type: 'flick' },
  { bar: 23, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 23, beatInBar: 3, lane: 3, type: 'tap' },
  { bar: 23, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 24 — v1
  { bar: 24, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 24, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 24, beatInBar: 0.75, lane: 1, type: 'tap' },
  { bar: 24, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 24, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 24, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 24, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 24, beatInBar: 3, lane: 5, type: 'tap' },
  { bar: 24, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 25 — v2, the last bar before the break
  { bar: 25, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 25, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 25, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 25, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 25, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 25, beatInBar: 2, lane: 0, type: 'flick' },
  { bar: 25, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 25, beatInBar: 3, lane: 1, type: 'tap' },
  { bar: 25, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bars 26, 28, 30 — the three break markers, one every other bar on the downbeat
  { bar: 26, beatInBar: 0, lane: 0, type: 'break' },
  { bar: 28, beatInBar: 0, lane: 0, type: 'break' },
  { bar: 30, beatInBar: 0, lane: 0, type: 'break' },

  // bar 32 — the outro, four slots, walking the six lanes
  { bar: 32, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 32, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 32, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 32, beatInBar: 3, lane: 3, type: 'tap' },

  // bar 33
  { bar: 33, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 33, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 33, beatInBar: 2, lane: 0, type: 'tap' },
  { bar: 33, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 34
  { bar: 34, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 34, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 34, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 34, beatInBar: 3, lane: 5, type: 'tap' },

  // bar 35
  { bar: 35, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 35, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 35, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 35, beatInBar: 3, lane: 3, type: 'tap' },
];

/** The one export the expander reads. */
export const schedule = { header, rows, notes };
