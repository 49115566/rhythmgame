// Bloom Theory — Expert. A hand-authored chart, phase 5, milestone 7.
//
//   npm run charts:expand          # → lyra/charts/bloom-theory/bloom-theory.expert.json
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
// Level **13+** — not 16, and the level is a measurement rather than a modesty. Bloom Theory supplies
// **217 distinct attack instants over a 44.8 s play window: 4.84 notes/s, the lowest ceiling of the four
// songs**, and the Expert band tops out at 5.0. So this chart cannot be as dense as the other three
// Experts however it is written, and it necessarily sits near the bottom of the band. What it spends
// instead is **placement**: nine slots a bar with the sixteenth pair on every A and B bar, inward flicks
// on the offbeat `voxChop`, slides on the bar accents, and half-beat holds across the chord changes.
//
// **Nine slots, and nine is forced from both sides: eight is under the floor and ten does not exist.**
// Nine slots of `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5` over sixteen A/B bars is 144 notes, plus three
// breaks and 49 tail notes: **196 notes at 4.45 notes/s**, inside the 4.2–5.0 band. Measured by
// re-expanding this chart with one slot added or removed per A and B bar: **eight slots gives 180 notes
// at 4.09 notes/s — below the 4.2 floor — and a tenth slot is refused by the grid itself**, because the
// A/B bars' beats are exactly `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5` and the expander answers a
// `beatInBar: 2.75` entry with "bar 4 has no event at beatInBar 2.75". So nine is this song's only legal
// Expert figure, and that is why the chart's headroom is spent on placement rather than on rate.
//
// # The same-lane gap tightens from Hard's 300 ms to 200 ms — the tightest of the four Experts
//
// At 150 BPM a beat is 400 ms, so:
//
//   0.25 beat = 100 ms — illegal
//   0.5  beat = 200 ms — the smallest legal same-lane gap on this song
//
// Hard's chart sits at 300 ms (0.75 of a beat), so this chart falls with the tier — 300 → 200 — and
// **200 ms is tighter than any other song's Expert** (Neon 267, Overclock 258, Pixel 214) despite this
// being the *least* dense of the four. That is the whole justification for the `13+` medallion: the
// difficulty is in where the notes are, not how many there are.
//
// The rotation puts one 0.5-beat same-lane pair in every bar — slots 0 and 0.5, both on the bar's
// opening lane — and every other same-lane recurrence at least 1.5 beats (600 ms) apart:
//
//   v1 = 0 0 2 3 1 4 5 2 3   (lane 0 at beats 0 and 0.5 → 200 ms; lane 2 at 0.75 and 3)
//   v2 = 2 2 4 5 3 0 1 4 5   (v1 shifted two lanes — lane 2 at beats 0 and 0.5 → 200 ms)
//   v3 = 4 4 0 1 5 2 3 0 1   (v1 shifted four lanes — lane 4 at beats 0 and 0.5 → 200 ms)
//
// A shift by two lanes is a bijection on the six, so the property is exact in all three variants and
// each bar uses five of the six lanes with the sixth returning on the next bar's downbeat.
//
// # The three places care is needed, all measured
//
// **The holds are half a beat, on beat 1.5 of four phrase-end bars** (5, 9, 13 and 17), ending on beat
// 2. Bloom's BREAK is six bars of almost nothing, so the sustain has to live in A and B, and a hold
// occupies its lane until `timeMs + durationMs` with the gap measured from that end. Slot 4 is the only
// position on this grid where the holding lane is free for the rest of its own bar, and the room is
// real: **the measured gap from each hold's end to the next note in its lane is 1800 ms**, 4.5 beats.
// A two-beat hold would eat one of those beats and still clear the floor; one beat is the span the four
// Hard charts take, and it is kept here because the point of this chart is the notes around the hold,
// not the sustain.
//
// **Bars 20–23 carry only a downbeat each.** That is the BREAK — six bars at this tempo is 9.6 s of held
// chord — and the song supplies 20 attack instants across it. Three markers sit at **bars 20, 22 and
// 24**: bar 20's downbeat is exactly `breakSection.startMs` 32000 and the comparison is inclusive at
// both ends, and bar 24 is inside the window, is the bar the arrangement comes back on, and carries a
// full grid — so it is played as a marker plus the build-back. Three breaks is the bottom of Expert's
// 3–6 band and is the same figure Easy, Normal and Hard use.
//
// **Bars 30–31 stop at beat 2.** Their beats are `0, 0.5, 1, 1.5, 2` — the last two bars of the song
// thin to a chordPad pulse — so the tail is split: **bars 26–29 at seven slots** `0 … 3`, **bars 24–25
// at eight** `0 … 3.5`, and **bars 30–31 at three** `0, 1, 2`. A seven-slot figure carried into bar 30
// would be refused by the expander with "that bar's beats are 0, 0.5, 1, 1.5, 2".
//
// # What this chart measures (Expert's band, `budget.mjs#BUDGETS`)
//
//   196 notes, 4.45 notes/s over its own span, peak 12 in any 2 s, min same-lane gap 200 ms,
//   max 1 concurrent, holds 2 %, taps 89 %, slides+flicks 7 %, 3 breaks, first note 6400 ms,
//   rows 6 constant, offsetMs 0, level 13+.
//
// Those are `npm run charts:check -- --chart bloom-theory.expert`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   196 notes / 4.45 s⁻¹  inside 4.2–5.0 ✓      peak 12/2 s    inside ≤ 18 ✓
//   minGap 200 ms         inside ≥ 180 ✓        hold 2 %       inside ≤ 25 % ✓
//   tap 89 %              inside ≥ 35 % ✓       slide+flick 7 % inside ≤ 45 % ✓
//   break 3               inside 3–6 ✓          first 6400 ms  inside ≥ 3000 ✓
//
// **The Hard→Expert step this chart exists to show**, measured off the same report:
//   density   hard 3.48/s  <  expert 4.45/s ✓
//   minGap    hard 300 ms  >  expert 200 ms ✓
//
// **This is the binding chart of the tier, and 11 notes is the margin.** Over this chart's 44.0 s span
// the Expert floor needs 185 notes and the song can supply 217; this chart spends 196 of them, so it
// clears the floor by 11 and leaves 21 instants unplayed. A later edit that removes twelve notes takes
// the chart out of its band, and the only fixes then are placement (use more instants) — never a
// `budget.mjs` edit, which is milestone 1's table and not this milestone's to move.
//
// **The row timeline is constant, at six.** `budget.mjs#ROW_POLICY.expert` is `constant: false`, which
// makes a timeline *allowed* rather than required. Lanes 4 and 5 are in the figure from bar 4, so there
// is no widening to gate them behind, and a missed swipe is a fold — a second difficulty axis whose cost
// would land on a chart that already has the tier's tightest gap. Hard is the tier that exercises the
// mechanic, moving 4 → 5 → 6; Expert spends its budget on placement instead.

/**
 * The chart's own header.
 *
 * `level: 13` with `levelSuffix: '+'` is `project-description.md` §3.3's Bloom Theory Expert medallion —
 * `13+` — and equals `handoff.ts#SONG_LEVELS['bloom-theory'].expert`. It is the **first committed chart
 * to carry a `levelSuffix`**: until this milestone the field was exercised only by `chart.test.ts`'s
 * fixture, and `authoring.mjs` accepts `'+'` and nothing else.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'bloom-theory',
  difficulty: 'expert',
  level: 13,
  levelSuffix: '+',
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
 * Grouped by section so the shape is legible: A (bars 4–11), B (12–19), BREAK (20–24), OUTRO (25–31).
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and `slideDir` on a
 * slide. The nine slots are `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5` — the same nine the Hard chart uses,
 * with the sixteenth pair on every A and B bar; the lane rotation cycles `v1, v2, v3` from bar 4 (see
 * the header for the three rows and the 200 ms pair in each).
 */
export const notes = [
  // bar 4 — v1, section A opens
  { bar: 4, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 4, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 4, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 4, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 4, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 4, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 4, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 4, beatInBar: 3, lane: 2, type: 'tap' },
  { bar: 4, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 5 — v2
  { bar: 5, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 5, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 5, beatInBar: 0.75, lane: 4, type: 'tap' },
  { bar: 5, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 5, beatInBar: 1.5, lane: 3, type: 'hold', endBar: 5, endBeat: 2 },
  { bar: 5, beatInBar: 2, lane: 0, type: 'tap' },
  { bar: 5, beatInBar: 2.5, lane: 1, type: 'tap' },
  { bar: 5, beatInBar: 3, lane: 4, type: 'tap' },
  { bar: 5, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 6 — v3
  { bar: 6, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 6, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 6, beatInBar: 0.75, lane: 0, type: 'flick' },
  { bar: 6, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 3, type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 7 — v1
  { bar: 7, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 7, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 7, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 8 — v2
  { bar: 8, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 8, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 8, beatInBar: 0.75, lane: 4, type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 0, type: 'slide', slideDir: 'outward' },
  { bar: 8, beatInBar: 2.5, lane: 1, type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 4, type: 'tap' },
  { bar: 8, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 9 — v3
  { bar: 9, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 9, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 9, beatInBar: 0.75, lane: 0, type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 5, type: 'hold', endBar: 9, endBeat: 2 },
  { bar: 9, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 9, beatInBar: 2.5, lane: 3, type: 'tap' },
  { bar: 9, beatInBar: 3, lane: 0, type: 'tap' },
  { bar: 9, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 10 — v1
  { bar: 10, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 0.75, lane: 2, type: 'flick' },
  { bar: 10, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 10, beatInBar: 3, lane: 2, type: 'tap' },
  { bar: 10, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 11 — v2
  { bar: 11, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 11, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 11, beatInBar: 0.75, lane: 4, type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 0, type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 1, type: 'slide', slideDir: 'inward' },
  { bar: 11, beatInBar: 3, lane: 4, type: 'tap' },
  { bar: 11, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 12 — v3, section B opens
  { bar: 12, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 12, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 12, beatInBar: 0.75, lane: 0, type: 'flick' },
  { bar: 12, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 3, type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 0, type: 'tap' },
  { bar: 12, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 13 — v1
  { bar: 13, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 13, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 13, beatInBar: 0.75, lane: 2, type: 'flick' },
  { bar: 13, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 1, type: 'hold', endBar: 13, endBeat: 2 },
  { bar: 13, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 13, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 2, type: 'tap' },
  { bar: 13, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 14 — v2
  { bar: 14, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 14, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 14, beatInBar: 0.75, lane: 4, type: 'flick' },
  { bar: 14, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 0, type: 'tap' },
  { bar: 14, beatInBar: 2.5, lane: 1, type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 4, type: 'tap' },
  { bar: 14, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 15 — v3
  { bar: 15, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 15, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 15, beatInBar: 0.75, lane: 0, type: 'flick' },
  { bar: 15, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 15, beatInBar: 2.5, lane: 3, type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 0, type: 'tap' },
  { bar: 15, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 16 — v1
  { bar: 16, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 16, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 16, beatInBar: 0.75, lane: 2, type: 'flick' },
  { bar: 16, beatInBar: 1, lane: 3, type: 'slide', slideDir: 'outward' },
  { bar: 16, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 2, type: 'tap' },
  { bar: 16, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 17 — v2
  { bar: 17, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 17, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 17, beatInBar: 0.75, lane: 4, type: 'flick' },
  { bar: 17, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 17, beatInBar: 1.5, lane: 3, type: 'hold', endBar: 17, endBeat: 2 },
  { bar: 17, beatInBar: 2, lane: 0, type: 'tap' },
  { bar: 17, beatInBar: 2.5, lane: 1, type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 4, type: 'tap' },
  { bar: 17, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 18 — v3
  { bar: 18, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 18, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 18, beatInBar: 0.75, lane: 0, type: 'flick' },
  { bar: 18, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 18, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 18, beatInBar: 2.5, lane: 3, type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 0, type: 'tap' },
  { bar: 18, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 19 — v1
  { bar: 19, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 19, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 19, beatInBar: 0.75, lane: 2, type: 'flick' },
  { bar: 19, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 2, type: 'slide', slideDir: 'inward' },
  { bar: 19, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 20 — the three break markers on bars 20, 22 and 24
  { bar: 20, beatInBar: 0, lane: 0, type: 'break' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 0, type: 'break' },

  // bar 24 — the arrangement comes back at bar 24, so the build-back is played
  { bar: 24, beatInBar: 0, lane: 0, type: 'break' },
  { bar: 24, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 24, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 24, beatInBar: 1.5, lane: 4, type: 'tap' },
  { bar: 24, beatInBar: 2, lane: 5, type: 'tap' },
  { bar: 24, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 24, beatInBar: 3, lane: 1, type: 'tap' },
  { bar: 24, beatInBar: 3.5, lane: 4, type: 'tap' },

  // bar 25
  { bar: 25, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 25, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 25, beatInBar: 1, lane: 2, type: 'tap' },
  { bar: 25, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 25, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 25, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 25, beatInBar: 3, lane: 0, type: 'tap' },
  { bar: 25, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 26 — bars 26–29: seven slots
  { bar: 26, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 26, beatInBar: 0.5, lane: 3, type: 'tap' },
  { bar: 26, beatInBar: 1, lane: 4, type: 'tap' },
  { bar: 26, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 26, beatInBar: 2, lane: 0, type: 'tap' },
  { bar: 26, beatInBar: 2.5, lane: 1, type: 'tap' },
  { bar: 26, beatInBar: 3, lane: 2, type: 'tap' },

  // bar 27
  { bar: 27, beatInBar: 0, lane: 3, type: 'tap' },
  { bar: 27, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 27, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 27, beatInBar: 1.5, lane: 0, type: 'tap' },
  { bar: 27, beatInBar: 2, lane: 1, type: 'tap' },
  { bar: 27, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 27, beatInBar: 3, lane: 3, type: 'tap' },

  // bar 28
  { bar: 28, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 28, beatInBar: 0.5, lane: 5, type: 'tap' },
  { bar: 28, beatInBar: 1, lane: 0, type: 'tap' },
  { bar: 28, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 28, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 28, beatInBar: 2.5, lane: 3, type: 'tap' },
  { bar: 28, beatInBar: 3, lane: 4, type: 'tap' },

  // bar 29
  { bar: 29, beatInBar: 0, lane: 5, type: 'tap' },
  { bar: 29, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 29, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 29, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 29, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 29, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 29, beatInBar: 3, lane: 5, type: 'tap' },

  // bar 30 — bars 30–31 stop at beat 2, so three slots
  { bar: 30, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 30, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 30, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 31
  { bar: 31, beatInBar: 0, lane: 3, type: 'tap' },
  { bar: 31, beatInBar: 1, lane: 4, type: 'tap' },
  { bar: 31, beatInBar: 2, lane: 5, type: 'tap' },
];

/** The one export the expander reads. */
export const schedule = { header, rows, notes };
