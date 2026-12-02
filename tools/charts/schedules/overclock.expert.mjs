// Overclock — Expert. A hand-authored chart, phase 5, milestone 7.
//
//   npm run charts:expand          # → lyra/charts/overclock/overclock.expert.json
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
// Level 16 — the highest medallion in the game — and the same vocabulary as its three siblings:
// **nine slots a bar** in A and B (Pixel Heart takes eleven, because its slower grid needs them to clear
// the same floor), a lane rotation three bars long that walks all six lanes every bar, one inward flick
// per bar on the beat-2 accent, slides on the phrase markers, one-beat holds on phrase-end bars, three
// break markers and a thinned outro. The figure is laid on each song's own grid, exactly as the four
// Hard charts differ.
//
// **This song has the richest supply of the four, and the ceiling is what limits it rather than the
// supply.** Overclock carries 434 distinct attack instants over 44.1 s — a 9.83 notes/s ceiling — and its
// A and B bars each carry all sixteen 16th-note positions. Nine of those sixteen are used:
// `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5`. The six the figure leaves out (`0.25, 1.25, 1.75, 2.75, 3.25,
// 3.75`) all carry `lead` or `snare` and are available — and adding one of them to every A and B bar
// measures **227 notes at 5.16 notes/s, over the 5.0 ceiling**. So the tenth slot is refused by the
// band's density ceiling on this song, which is the first of its two reasons; the same-lane gap is the
// second and is the next section.
//
// # The same-lane gap is already at the tempo's floor, so this chart cannot tighten on Hard
//
// At 174 BPM a beat is 344.83 ms, so the grid quantises the gap upwards:
//
//   0.25 beat =  86 ms — illegal
//   0.5  beat = 172 ms — **below Expert's 180 ms floor**, so illegal
//   0.75 beat = 258 ms — the smallest legal same-lane gap on this song
//
// Hard's chart is already at 258 ms (its `0.75 → 1.5` pair), so Overclock's Expert **cannot** post a
// tighter gap than its Hard and `charts:check`'s per-song ladder prints
// `✗ the same-lane gap does not fall with the tier` for this song. That line is **reported, never
// failed**, and it is expected here: the Expert difficulty on Overclock comes from density (nine slots
// a bar against Hard's eight, 4.71 notes/s against 4.25), from the six-lane rotation covering every
// lane in every bar, and from the gesture share — not from lane spacing a 174 BPM grid cannot give.
//
// A chart of this shape is therefore built so that each bar's nine slots contain exactly **one** 0.75-beat
// same-lane pair (the rotation's `0.75 → 1.5`), and every other same-lane recurrence is at least a beat.
// That measures 258 ms rather than the 517 ms a looser rotation would give: the chart sits on the floor
// the tempo allows instead of idling above it.
//
// **The rotation, three bars long, cycling `v1, v2, v3`.** Each bar's nine slots take distinct lanes
// except the one 0.75-beat pair, and the ordering is chosen so no bar's last lane is the next bar's
// first two:
//
//   v1 = 0 2 1 3 1 4 2 5 3   (lane 1 at 0.75 and 1.5 → 258 ms)
//   v2 = 2 4 3 5 3 0 4 1 5   (lane 3 at 0.75 and 1.5 → 258 ms)
//   v3 = 4 0 5 1 5 2 0 3 1   (lane 5 at 0.75 and 1.5 → 258 ms)
//
// The three rows are the same pattern shifted by two lanes, so every bar uses all six lanes and the
// figure walks the whole field rather than repeating one bar twenty times. Bars 4–23 cycle the three,
// starting on v1 at bar 4.
//
// # The three places care is needed, all measured
//
// **Bar 24 is the trap, and it is 0.447 ms wide.** Bar 24's downbeat resolves to **33103 ms** and
// `breakSection.startMs` is **33103.447**, so a break marker there would fail by less than half a
// millisecond. The breaks therefore sit at **bars 25, 27 and 29** — 34483, 37241 and 40000 ms — the same
// measured choice `overclock.easy.mjs`, `.normal.mjs` and `.hard.mjs` already record. Bars 24, 26 and 28
// carry nothing: the A/B figure stops at bar 23, because bars 24–27 carry only beats 0 and 2 (a held
// `lead` note over a two-beat pulse) and there is no room for nine slots.
//
// **The one-beat holds sit on phrase-end downbeats** (bars 7, 12 and 17), and the downbeat is the only
// slot a hold can take: the 0.75-beat pair means slots 0.75 and 1.5 share a lane, so a hold anywhere
// else would ring into the next note in its own lane. **The measured gap from each hold's end to the
// next note in its lane is 1724 ms** — five beats — so the one-beat span is the same
// one-beat-on-the-downbeat reading the four Hard charts take, with a whole bar of room above it here.
//
// **Bars 33–35 have a different grid, and the outro is built for it.** Those three bars carry
// `0, 0.25 … 1.75, 2.5, 3.5` — no beat 2 and no beat 3 — so a `{0, 1, 2, 3}` figure would be refused
// there.
// The outro takes **beats `0, 1, 2.5, 3.5`** in all six of its bars (bars 30–32 carry all sixteen
// positions, so those four exist there too), walking the lanes `0,1,2,3` / `4,5,0,1` / `2,3,4,5` and
// repeating. That is four slots a bar, and it is kept at four because the outro is where the arpeggio
// hands over to the pulse.
//
// # What this chart measures (Expert's band, `budget.mjs#BUDGETS`)
//
//   207 notes, 4.71 notes/s over its own span, peak 14 in any 2 s, min same-lane gap 258 ms,
//   max 1 concurrent, holds 1 %, taps 84 %, slides+flicks 13 %, 3 breaks, first note 5517 ms,
//   rows 6 constant, offsetMs 0, level 16.
//
// Those are `npm run charts:check -- --chart overclock.expert`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   207 notes / 4.71 s⁻¹  inside 4.2–5.0 ✓      peak 14/2 s    inside ≤ 18 ✓
//   minGap 258 ms         inside ≥ 180 ✓        hold 1 %       inside ≤ 25 % ✓
//   tap 84 %              inside ≥ 35 % ✓       slide+flick 13 % inside ≤ 45 % ✓
//   break 3               inside 3–6 ✓          first 5517 ms  inside ≥ 3000 ✓
//
// **The Hard→Expert step this chart exists to show**, measured off the same report:
//   density   hard 4.25/s  <  expert 4.71/s ✓
//   minGap    hard 258 ms  =  expert 258 ms ✗ — the tempo's floor; see the gap section above
//
// **The row timeline is constant, at six.** `budget.mjs#ROW_POLICY.expert` is `constant: false`, which
// makes a timeline *allowed* rather than required. Lanes 4 and 5 are in the figure from bar 4, so there
// is no widening to gate them behind, and a missed swipe is a fold — a second difficulty axis on top of
// the densest grid in the game. Hard is the tier that exercises the mechanic, moving 4 → 5 → 6; Expert
// spends its budget on density instead, and a constant timeline has no fold cost to report.

/**
 * The chart's own header.
 *
 * `level: 16` is `project-description.md` §3.3's Overclock Expert medallion and equals
 * `handoff.ts#SONG_LEVELS['overclock'].expert` — `charts:check` asserts that equality. No `levelSuffix`
 * at level 16; only `13+` and `12+` carry one.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'overclock',
  difficulty: 'expert',
  level: 16,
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
 * Grouped by section so the shape is legible: A (bars 4–13), B (14–23), BREAK (24–29), OUTRO (30–35).
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and `slideDir` on a
 * slide. The nine slots are `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5`; the lane rotation cycles
 * `v1, v2, v3` from bar 4 (see the header for the three rows and the 258 ms pair in each).
 */
export const notes = [
  // bar 4 — v1
  { bar: 4, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 4, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 4, beatInBar: 0.75, lane: 1, type: 'tap' },
  { bar: 4, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 4, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 4, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 4, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 4, beatInBar: 3, lane: 5, type: 'tap' },
  { bar: 4, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 5 — v2
  { bar: 5, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 5, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 5, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 5, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 5, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 5, beatInBar: 2, lane: 0, type: 'flick' },
  { bar: 5, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 5, beatInBar: 3, lane: 1, type: 'tap' },
  { bar: 5, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 6 — v3
  { bar: 6, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 6, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 0.75, lane: 5, type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 1, type: 'slide', slideDir: 'outward' },
  { bar: 6, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 2, type: 'flick' },
  { bar: 6, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 3, type: 'tap' },
  { bar: 6, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 7 — v1, and the first hold
  { bar: 7, beatInBar: 0, lane: 0, type: 'hold', endBar: 7, endBeat: 1 },
  { bar: 7, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 0.75, lane: 1, type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 7, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 5, type: 'tap' },
  { bar: 7, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 8 — v2
  { bar: 8, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 8, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 8, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 0, type: 'flick' },
  { bar: 8, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 1, type: 'tap' },
  { bar: 8, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 9 — v3
  { bar: 9, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 9, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 9, beatInBar: 0.75, lane: 5, type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 2, type: 'flick' },
  { bar: 9, beatInBar: 2.5, lane: 0, type: 'slide', slideDir: 'inward' },
  { bar: 9, beatInBar: 3, lane: 3, type: 'tap' },
  { bar: 9, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 10 — v1
  { bar: 10, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 10, beatInBar: 0.75, lane: 1, type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 10, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 10, beatInBar: 3, lane: 5, type: 'tap' },
  { bar: 10, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 11 — v2
  { bar: 11, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 11, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 11, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 0, type: 'flick' },
  { bar: 11, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 1, type: 'slide', slideDir: 'outward' },
  { bar: 11, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 12 — v3, and the second hold
  { bar: 12, beatInBar: 0, lane: 4, type: 'hold', endBar: 12, endBeat: 1 },
  { bar: 12, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 12, beatInBar: 0.75, lane: 5, type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 2, type: 'flick' },
  { bar: 12, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 3, type: 'tap' },
  { bar: 12, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 13 — v1
  { bar: 13, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 13, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 13, beatInBar: 0.75, lane: 1, type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 13, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 5, type: 'tap' },
  { bar: 13, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 14 — v2, section B opens
  { bar: 14, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 14, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 14, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 0, type: 'flick' },
  { bar: 14, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 1, type: 'tap' },
  { bar: 14, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 15 — v3
  { bar: 15, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 15, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 15, beatInBar: 0.75, lane: 5, type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 2, type: 'flick' },
  { bar: 15, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 3, type: 'slide', slideDir: 'inward' },
  { bar: 15, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 16 — v1
  { bar: 16, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 16, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 16, beatInBar: 0.75, lane: 1, type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 16, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 5, type: 'tap' },
  { bar: 16, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 17 — v2, and the third hold
  { bar: 17, beatInBar: 0, lane: 2, type: 'hold', endBar: 17, endBeat: 1 },
  { bar: 17, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 17, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 17, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 0, type: 'flick' },
  { bar: 17, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 1, type: 'tap' },
  { bar: 17, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 18 — v3
  { bar: 18, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 18, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 18, beatInBar: 0.75, lane: 5, type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 1, type: 'slide', slideDir: 'outward' },
  { bar: 18, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 2, type: 'flick' },
  { bar: 18, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 3, type: 'tap' },
  { bar: 18, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 19 — v1
  { bar: 19, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 19, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 19, beatInBar: 0.75, lane: 1, type: 'tap' },
  { bar: 19, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 19, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 5, type: 'tap' },
  { bar: 19, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 20 — v2
  { bar: 20, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 20, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 20, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 20, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 20, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 20, beatInBar: 2, lane: 0, type: 'flick' },
  { bar: 20, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 20, beatInBar: 3, lane: 1, type: 'tap' },
  { bar: 20, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 21 — v3
  { bar: 21, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 21, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 21, beatInBar: 0.75, lane: 5, type: 'tap' },
  { bar: 21, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 21, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 21, beatInBar: 2, lane: 2, type: 'flick' },
  { bar: 21, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 21, beatInBar: 3, lane: 3, type: 'slide', slideDir: 'inward' },
  { bar: 21, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 22 — v1
  { bar: 22, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 22, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 22, beatInBar: 0.75, lane: 1, type: 'tap' },
  { bar: 22, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 22, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 22, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 22, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 22, beatInBar: 3, lane: 5, type: 'tap' },
  { bar: 22, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 23 — v2, the last bar before the break, and the fourth hold
  { bar: 23, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 23, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 23, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 23, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 23, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 23, beatInBar: 2, lane: 0, type: 'flick' },
  { bar: 23, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 23, beatInBar: 3, lane: 1, type: 'tap' },
  { bar: 23, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bars 25, 27, 29 — the three break markers, one every other bar on the downbeat
  { bar: 25, beatInBar: 0, lane: 0, type: 'break' },
  { bar: 27, beatInBar: 0, lane: 0, type: 'break' },
  { bar: 29, beatInBar: 0, lane: 0, type: 'break' },

  // bar 30 — the outro, four slots that all exist in bars 30–35
  { bar: 30, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 30, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 30, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 30, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 31
  { bar: 31, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 31, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 31, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 31, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 32
  { bar: 32, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 32, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 32, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 32, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 33 — this bar has no beat 0.25–1.75 accent, but 0, 1, 2.5 and 3.5 all exist
  { bar: 33, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 33, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 33, beatInBar: 2.5, lane: 2, type: 'tap' },
  { bar: 33, beatInBar: 3.5, lane: 3, type: 'tap' },

  // bar 34
  { bar: 34, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 34, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 34, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 34, beatInBar: 3.5, lane: 1, type: 'tap' },

  // bar 35
  { bar: 35, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 35, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 35, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 35, beatInBar: 3.5, lane: 5, type: 'tap' },
];

/** The one export the expander reads. */
export const schedule = { header, rows, notes };
