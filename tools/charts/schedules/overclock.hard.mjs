// Overclock — Hard. A hand-authored chart, phase 5, milestone 6.
//
//   npm run charts:expand          # → lyra/charts/overclock/overclock.hard.json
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
// Level 12 — the highest Hard medallion of the four — and the same figure as its siblings: eight slots a
// bar at `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3`, one lane per slot, one-beat holds on phrase-end downbeats,
// slides and inward flicks on the phrase markers, three break markers, and an outro that thins as the
// song lands.
//
// **This is the song that could be denser, and deliberately is not.** Overclock is 174 BPM with a
// 16th-note `lead` arpeggio running through all of A and B — 434 distinct attack instants, a 9.83
// notes/s ceiling, the richest supply of the four songs. Eight slots measure 4.25 notes/s, comfortably
// inside the band, and a ninth would fit the music's supply; it is refused on two measured axes rather
// than on the audio: adding beat 3.5 to all twenty bars of A and B measures 207 notes at 4.71 notes/s
// (over the 4.4 ceiling) with a same-lane gap of **172 ms**, 68 ms inside the 240 ms floor. Measured the
// other way, seven slots give 167 notes at 3.80
// notes/s — inside every Hard row *on this song* — but the same seven slots give 3.11 on Bloom Theory and
// 3.20 on Pixel Heart, both below the floor. So eight is the tier's shape rather than this song's need,
// exactly as the six-slot figure is Normal's.
//
// **One lane per slot, and slots 0.75 and 1.5 share lane 3 on purpose.** At 174 BPM a beat is 344.83 ms, a
// half-beat 172 ms and a sixteenth 86 ms — every one below Hard's 240 ms floor — so no lane may take two
// adjacent slots. At four rows the rotation is `0, 2, 3, 1, 3, 2, 0, 1`, and the `0.75 → 1.5` pair is
// **0.75 of a beat, 258 ms**: the chart's tightest same-lane recurrence and its `minGap` below. That is
// 18 ms above Hard's floor — the tightest margin of the four Hard charts, on the fastest grid — and **78 ms
// looser than Expert's 180 ms floor**, so the tier above has room to tighten. Lanes 0 and 2 are each used
// twice a bar 1.5 beats apart (517 ms) — lane 0 from beat 2.5 into the next downbeat, lane 2 from 0.5 to
// 2 — and lane 1 takes beats 1 and 3, two beats (689 ms) apart.
//
// **The row timeline moves: 4 → 5 at bar 9, 5 → 6 at bar 14.** `ROW_POLICY.hard` is `constant: false`, so
// the timeline is allowed; it is authored because it is the only route to lanes 4 and 5 before Expert.
// One row per change (`ROW_INCREASE_STEP`), both on section boundaries — bar 9 is mid-A (12414 ms) and
// bar 14 is B's first bar (19310 ms), 6896 ms apart against the 700 ms claim window. **Lanes 4 and 5
// appear only after their widening**: `parseChart` derives each note's lane range from `rowCountAt`, so
// lane 4 first appears at bar 9's beat 2 and lane 5 at bar 14's beat 2.5. The widening moves two slots:
// at five rows beat 2 leaves lane 2 for lane 4, and at six rows beat 2.5 leaves lane 0 for lane 5.
//
// **Eight gestures: four slides and four inward flicks**, on bars 6, 9, 11, 12, 15, 16, 18 and 21.
// Flicks carry no `slideDir` — `judgement.ts` negates the lane's outward axis for a flick, so a
// `slideDir` on one is a load error — and both `slideDir` values are used on the slides.
//
// # The three places care is needed, all measured
//
// **Holds are one beat, on phrase-end downbeats in lane 0** (bars 7, 13, 19 and 23). A hold occupies its
// lane until `timeMs + durationMs` and the gap is measured from that end. Lane 0's next use is the same
// bar's beat 2.5, so the measured span is 1.5 beats — **517 ms**. A two-beat hold here measures 172 ms
// and would be refused, 68 ms inside the floor — the tightest such margin of the four songs at this
// tempo, and the reason the one-beat span is stated as a number rather than as "a hold".
//
// **Bar 24 is the trap, and bars 33–35 have no beat 2.** Bar 24's downbeat resolves to **33103 ms**, and
// `breakSection.startMs` is **33103.447** — so a break marker there would fail `breakFindings` by
// 0.447 ms. The breaks therefore sit at **bars 25, 27 and 29**, the same measured choice
// `overclock.easy.mjs` and `overclock.normal.mjs` already record, and their downbeats resolve to 34483,
// 37241 and 40000 ms, all inside `[33103.447, 41379.32]`. Bars 24–27 carry only beats 0 and 2 — the
// song's break is a held lead note over a two-beat pulse — so the A/B figure stops at bar 23.
//
// **The outro is split, because the last three bars have a different grid.** Bars 30–32 carry all
// sixteen 16th-note positions, so they take four taps at beats `0, 1, 2, 3`. Bars 33–35 drop the on-beat
// accent and keep the off-beat — their beats are `0, 0.25…1.75, 2.5, 3.5` — so a `{0, 1, 2, 3}` figure
// there would be refused by the expander with "that bar's beats are 0, 0.25, 0.5, … 2.5, 3.5". They take
// **beats `0, 1, 2.5, 3.5`** instead, and `snare` sits on 2.5 there while `bass` sits on 3.5, so all four
// are legal attack instants rather than notes on nothing.
//
// # What this chart measures (Hard's band, `budget.mjs#BUDGETS`)
//
//   187 notes, 4.25 notes/s over its own span, peak 13 in any 2 s, min same-lane gap 258 ms,
//   max 1 concurrent, holds 2 %, taps 92 %, slides+flicks 4 %, 3 breaks, 98 % of notes on a strong
//   transient, first note 5517 ms, rows 4→5→6, offsetMs 0, level 12.
//
// Those are `npm run charts:check -- --chart overclock.hard`'s own numbers, pasted rather than predicted.
// The chart file is the record; this is a reading of it.
//
//   187 notes / 4.25 s⁻¹  inside 3.4–4.4 ✓      peak 13/2 s    inside ≤ 14 ✓
//   minGap 258 ms         inside ≥ 240 ✓        hold 2 %       inside ≤ 25 % ✓
//   tap 92 %              inside ≥ 45 % ✓       slide+flick 4 % inside ≤ 35 % ✓
//   break 3               inside 3–5 ✓          first 5517 ms  inside ≥ 3000 ✓
//
// **The Normal→Hard step this chart exists to show**, measured off the same report:
//   density   normal 3.09/s  <  hard 4.25/s ✓
//   minGap    normal 517 ms  >  hard 258 ms ✓
//
// The first note at 5517 ms is the earliest of the four Hard charts, because Overclock's intro is the
// shortest — four bars at 174 BPM is 5.5 s. It clears the 3000 ms countdown floor with 2.5 s to spare.
//
// **The 98 % strong share is the highest of the four Hard charts, and it is this song's voice map.**
// Every note in A and B lands on `lead` or `snare` — there is no `kick` anywhere in Overclock, and the
// arrangement is dense enough that the two sixteenth slots are `lead`-led rather than bare. Only three
// notes are weak, and they are all beat 3.5 of the last three bars, where the only voice left is `bass`.
// Overclock's Normal chart measures 100 %; the drop to 98 % is exactly those three outro notes.
//
// **`peak 13` sits one under the ceiling of 14.** Eight slots a bar at 1379 ms a bar averages 11.6 notes
// in a 2 s window, so 13 is the boundary case rather than a choice: a ninth slot takes the measured peak
// to 14 and the density to 4.71, and the answer to that is a different slot, never a denser one.
//
// **A missed row change costs a hold overlap, and it is reported rather than avoided.** At two rows the
// worst same-lane gap is −173 ms with 4 notes landing inside a ringing hold; three and four rows are
// clean at 86 ms and 172 ms. That is the documented penalty of missing a swipe (`rows.ts`'s own quote),
// and the fix for a fold cost only the phone can judge is fewer row changes here, never a change to
// `rows.ts`.

/**
 * The chart's own header.
 *
 * `level: 12` is `project-description.md` §3.3's Overclock Hard medallion and equals
 * `handoff.ts#SONG_LEVELS['overclock'].hard` — `charts:check` asserts that equality. No `levelSuffix` at
 * level 12; only `13+` and `12+` carry one, and this pair is the bare 12.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'overclock',
  difficulty: 'hard',
  level: 12,
};

/**
 * The row timeline: 4 rows at the top, 5 from bar 9, 6 from bar 14.
 *
 * The two changes resolve to 12414 ms and 19310 ms — 6896 ms apart, well over the 700 ms claim window —
 * and each raises the count by exactly one row, which is what `ROW_INCREASE_STEP` demands of one up
 * swipe. Starting the run *in* the opening count is free (`session.start` seeds it as claimed), so the
 * first swipe this chart asks for is the one at 12414 ms, inside section A.
 */
export const rows = [
  { bar: 0, beatInBar: 0, count: 4 },
  { bar: 9, beatInBar: 0, count: 5 },
  { bar: 14, beatInBar: 0, count: 6 },
];

/**
 * The notes, in time order.
 *
 * Grouped by section so the shape is legible: A (bars 4–13), B (14–23), BREAK (24–29), OUTRO (30–35).
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and `slideDir` on a
 * slide. **Bar 24 carries no notes at all**: its downbeat is 0.447 ms before the break section opens and
 * its only other event, the beat-2 `lead`, is stepped over by the break markers at 25, 27 and 29.
 */
export const notes = [
  // bar 4
  { bar: 4, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 4, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 4, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 4, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 4, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 4, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 4, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 4, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 5
  { bar: 5, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 5, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 5, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 5, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 5, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 5, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 5, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 5, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 6
  { bar: 6, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 6, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 1, type: 'flick' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 0, type: 'hold', endBar: 7, endBeat: 1 },
  { bar: 7, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 8
  { bar: 8, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 8, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 8, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 8, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 9
  { bar: 9, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 9, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 9, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 3, type: 'slide', slideDir: 'inward' },
  { bar: 9, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 9, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 9, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 10, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 11, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 11, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 11, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 12
  { bar: 12, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 12, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 12, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 0, type: 'flick' },
  { bar: 12, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 13
  { bar: 13, beatInBar: 0, lane: 0, type: 'hold', endBar: 13, endBeat: 1 },
  { bar: 13, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 13, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 13, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 14
  { bar: 14, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 14, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 14, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 14, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 15
  { bar: 15, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 15, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 15, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 4, type: 'slide', slideDir: 'outward' },
  { bar: 15, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 16
  { bar: 16, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 16, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 16, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 5, type: 'slide', slideDir: 'outward' },
  { bar: 16, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 17
  { bar: 17, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 17, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 17, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 17, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 17, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 18, beatInBar: 0.5, lane: 2, type: 'slide', slideDir: 'inward' },
  { bar: 18, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 18, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 18, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 19
  { bar: 19, beatInBar: 0, lane: 0, type: 'hold', endBar: 19, endBeat: 1 },
  { bar: 19, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 19, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 19, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 20
  { bar: 20, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 20, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 20, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 20, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 20, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 20, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 20, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 20, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 21
  { bar: 21, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 21, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 21, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 21, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 21, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 21, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 21, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 21, beatInBar: 3, lane: 1, type: 'flick' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 22, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 22, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 22, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 22, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 22, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 22, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 22, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 23
  { bar: 23, beatInBar: 0, lane: 0, type: 'hold', endBar: 23, endBeat: 1 },
  { bar: 23, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 23, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 23, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 23, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 23, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 23, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 23, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 25
  { bar: 25, beatInBar: 0, lane: 0, type: 'break' },

  // bar 27
  { bar: 27, beatInBar: 0, lane: 0, type: 'break' },

  // bar 29
  { bar: 29, beatInBar: 0, lane: 0, type: 'break' },

  // bar 30
  { bar: 30, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 30, beatInBar: 1, lane: 2, type: 'tap' },
  { bar: 30, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 30, beatInBar: 3, lane: 5, type: 'tap' },

  // bar 31
  { bar: 31, beatInBar: 0, lane: 1, type: 'tap' },
  { bar: 31, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 31, beatInBar: 2, lane: 5, type: 'tap' },
  { bar: 31, beatInBar: 3, lane: 4, type: 'tap' },

  // bar 32
  { bar: 32, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 32, beatInBar: 1, lane: 4, type: 'tap' },
  { bar: 32, beatInBar: 2, lane: 0, type: 'tap' },
  { bar: 32, beatInBar: 3, lane: 3, type: 'tap' },

  // bar 33
  { bar: 33, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 33, beatInBar: 1, lane: 2, type: 'tap' },
  { bar: 33, beatInBar: 2.5, lane: 4, type: 'tap' },
  { bar: 33, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 34
  { bar: 34, beatInBar: 0, lane: 1, type: 'tap' },
  { bar: 34, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 34, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 34, beatInBar: 3.5, lane: 4, type: 'tap' },

  // bar 35
  { bar: 35, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 35, beatInBar: 1, lane: 4, type: 'tap' },
  { bar: 35, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 35, beatInBar: 3.5, lane: 1, type: 'tap' },
];

/** The one export the expander reads. */
export const schedule = { header, rows, notes };
