// Neon Skyline — Hard. A hand-authored chart, phase 5, milestone 6.
//
//   npm run charts:expand          # → lyra/charts/neon-skyline/neon-skyline.hard.json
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
// Level 11, and the **reference chart of the Hard tier**: all four Hard charts share one shape so a
// tester moving Normal → Hard meets the same figure on every song, exactly as the four Easy and four
// Normal charts do. What changes across the four is the grid the figure is laid on, not the vocabulary.
//
// **Eight slots a bar, and the eighth is the beat-3 slot kept alongside the 16th pair.** Easy is
// four-on-the-floor (`0, 1, 2, 3`); Normal is six slots (`0, 1, 1.5, 2, 2.5, 3`); Bloom Theory's Normal
// spends its seventh slot on the `0.5`/`0.75` sixteenth pair by giving beat 3 up. Hard is all eight —
// `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3`, the pair *and* beat 3 — which takes this chart from Normal's 131
// notes to 179 without changing a single note type.
//
// **The floor sets the slot count, and all four songs set it together.** Measured against the committed
// events with this chart's lane rotation and this row timeline: six slots give **139 notes at 3.27
// notes/s** and seven give **159 at 3.74**, so on Neon alone a seven-slot figure would already clear
// Hard's 3.4 floor. On Bloom Theory the same seven slots measure **3.11** and on Pixel Heart **3.20**,
// both below it. Eight slots clear it on all four — 4.21 / 3.48 / 4.25 / 3.60 — so eight is the tier's
// shape rather than this song's, exactly as the six-slot figure is Normal's.
//
// **One lane per slot, and slots 0.75 and 1.5 share lane 3 on purpose.** At 168 BPM a beat is 357 ms, a
// half-beat 179 ms and a sixteenth 89 ms — every one below Hard's 240 ms floor — so no lane may take two
// adjacent slots. At four rows the rotation is `0, 2, 3, 1, 3, 2, 0, 1` over the eight slots, and it is
// the `0.75 → 1.5` pair (**0.75 of a beat, 267 ms**) that is the chart's tightest same-lane recurrence and
// so its `minGap` below. That is 27 ms above Hard's 240 ms floor, and **87 ms looser than Expert's 180 ms
// floor** — which is the point: the tier above has room to tighten rather than being squeezed by this one.
// Lanes 0 and 2 are each used twice a bar 1.5 beats apart (535 ms) — lane 0 from beat 2.5 into the next
// downbeat, lane 2 from 0.5 to 2 — and lane 1 takes beats 1 and 3, two beats (714 ms) apart.
//
// **The row timeline moves: 4 → 5 at bar 10, 5 → 6 at bar 16.** `budget.mjs#ROW_POLICY.hard` is
// `constant: false`, so a timeline is *allowed*; this one is authored because it is the only way the two
// edge lanes appear on a tier a player reaches before Expert — Easy and Normal are pinned to the middle
// four by their own policy. One row per change (`ROW_INCREASE_STEP`) and each change on a section
// boundary: bar 10 is mid-A (14286 ms) and bar 16 is the first bar of B (22857 ms), 8571 ms apart against
// the 700 ms claim window. **Lanes 4 and 5 are not used until the count has widened**, because
// `chart.ts#parseChart` derives each note's lane range from `rowCountAt` — a lane-4 note in bar 7 would be
// a load error, not a quietly folded note. Lane 4 first appears at bar 10's beat 2 and lane 5 at bar 16's
// beat 2.5, each after its own change has resolved. The widening also moves two slots: at five rows
// beat 2 leaves lane 2 for lane 4, and at six rows beat 2.5 leaves lane 0 for lane 5.
//
// **Slides and inward flicks, one per phrase half.** Four slides (bars 10, 14, 20 and 22; both `slideDir`
// values used) and four flicks (bars 7, 12, 17 and 24). A `flick` carries no `slideDir` — `judgement.ts`
// negates the lane's outward axis for a flick, so every flick is inward by construction and a `slideDir`
// on one is a load error — which is why only the slides name a direction.
//
// # The three places care is needed, all measured
//
// **Holds are one beat and sit on phrase-end downbeats in lane 0** (bars 9, 15, 19 and 25). A hold
// occupies its lane until `timeMs + durationMs` and the gap is measured from that end, not from its start.
// Lane 0's next use is the *same bar's* beat 2.5, so the measured span is 1.5 beats — **535 ms**,
// comfortably above the floor. A two-beat hold here measures 178 ms and is refused; that is why the span
// is one beat on all four Hard charts rather than tuned per song.
//
// **Bars 26–31 carry no 0.75 and no 3.25.** The BREAK's grid is `0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5`, so the
// A/B figure — which uses the `0.75` slot in every bar — cannot run through the break at all. The figure
// therefore stops at bar 25, and the break is three markers at bars 26, 28 and 30, one every other bar on
// the downbeat: the same figure Easy and Normal use. All three resolve inside `[37142.857, 45714.286]`.
//
// **The outro at bars 32–35 keeps four of the eight slots** — beats 0, 1, 2 and 3 — on a lane cycle that
// walks all six: `0,1,2,3` / `4,5,0,1` / `2,3,4,5` / `0,1,2,3`. Bars 32–35 carry the 16th pair, so all
// four beats exist there. The four-slot figure is the landing shape: one step denser than Normal's
// two-slot one, and no denser than the peak window can take.
//
// # What this chart measures (Hard's band, `budget.mjs#BUDGETS`)
//
//   179 notes, 4.21 notes/s over its own span, peak 13 in any 2 s, min same-lane gap 267 ms,
//   max 1 concurrent, holds 2 %, taps 92 %, slides+flicks 4 %, 3 breaks, 77 % of notes on a strong
//   transient, first note 8571 ms, rows 4→5→6, offsetMs 0, level 11.
//
// Those are `npm run charts:check -- --chart neon-skyline.hard`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   179 notes / 4.21 s⁻¹  inside 3.4–4.4 ✓      peak 13/2 s    inside ≤ 14 ✓
//   minGap 267 ms         inside ≥ 240 ✓        hold 2 %       inside ≤ 25 % ✓
//   tap 92 %              inside ≥ 45 % ✓       slide+flick 4 % inside ≤ 35 % ✓
//   break 3               inside 3–5 ✓          first 8571 ms  inside ≥ 3000 ✓
//
// **The Normal→Hard step this chart exists to show**, measured off the same report:
//   density   normal 3.11/s  <  hard 4.21/s ✓
//   minGap    normal 535 ms  >  hard 267 ms ✓
//
// **The 77 % strong share is the tier's cost, and the two 16th slots are what pays it.** Every one of
// A's and B's twenty bars carries `chordPad` alone at beat 0.75 and `bass`+`chordPad`+`hat` — no strong
// voice — at beat 1.5, and this chart puts a note on both: forty of them, thirty-nine taps and the
// bar-12 flick. The other two weak notes are the break markers at bars 26 and 28, whose downbeats are
// bass-led as the drums leave; bar 30's downbeat has its `kick` back and is counted strong. So the share
// is 77 % where Normal measures 83 %: the same song, two more notes a bar, and both of them weak.
//
// **`peak 13` sits one under the ceiling of 14, and a measurement is what fixes the shape.** Eight slots
// a bar at 1428 ms a bar averages 11.2 notes in a 2 s window, so 13 is the boundary case rather than a
// choice. A ninth slot breaks two rows and takes the peak to its ceiling exactly: adding beat 3.5 to all
// twenty bars of A and B measures 199 notes at 4.68 notes/s (over the 4.4 ceiling), a peak of **14** —
// right at the limit — and a same-lane gap of **178 ms**, 62 ms inside the floor. The answer to that is a
// different slot, never a denser one.
//
// **A missed row change costs a hold overlap, and it is reported rather than avoided.** With the timeline
// moving, `charts:check` prints a `· fold` line per count a player could be stuck at. At two rows the
// worst same-lane gap is −179 ms with 4 notes landing inside a ringing hold; three and four rows are
// clean at 89 ms and 178 ms. That is the documented penalty of missing a swipe (`rows.ts`'s own quote),
// and the fix for a fold cost only the phone can judge is fewer row changes here, never a change to
// `rows.ts`.

/**
 * The chart's own header.
 *
 * `level: 11` is `project-description.md` §3.3's Neon Skyline Hard medallion and equals
 * `handoff.ts#SONG_LEVELS['neon-skyline'].hard` — `charts:check` asserts that equality. No `levelSuffix`
 * at level 11; only `13+` and `12+` carry one.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'neon-skyline',
  difficulty: 'hard',
  level: 11,
};

/**
 * The row timeline: 4 rows at the top, 5 from bar 10, 6 from bar 16.
 *
 * The two changes resolve to 14286 ms and 22857 ms — 8571 ms apart, well over the 700 ms claim window —
 * and each raises the count by exactly one row, which is what `ROW_INCREASE_STEP` demands of one up
 * swipe. Starting the run *in* the opening count is free (`session.start` seeds it as claimed), so the
 * first swipe this chart asks for is the one at 14286 ms, in the middle of section A.
 */
export const rows = [
  { bar: 0, beatInBar: 0, count: 4 },
  { bar: 10, beatInBar: 0, count: 5 },
  { bar: 16, beatInBar: 0, count: 6 },
];

/**
 * The notes, in time order.
 *
 * Grouped by section so the shape is legible: A (bars 6–15), B (16–25), BREAK (26–31), OUTRO (32–35).
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and `slideDir` on a
 * slide. The four-row lane rotation is `0, 2, 3, 1, 3, 2, 0, 1`; see the header for the two slots the
 * widening moves.
 */
export const notes = [
  // bar 6
  { bar: 6, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 6, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 7, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 1, type: 'flick' },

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
  { bar: 9, beatInBar: 0, lane: 0, type: 'hold', endBar: 9, endBeat: 1 },
  { bar: 9, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 9, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 9, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 9, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 10, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 0, type: 'slide', slideDir: 'outward' },
  { bar: 10, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 11, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 11, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 12
  { bar: 12, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 12, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 12, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 3, type: 'flick' },
  { bar: 12, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 13
  { bar: 13, beatInBar: 0, lane: 0, type: 'tap' },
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
  { bar: 14, beatInBar: 2, lane: 4, type: 'slide', slideDir: 'outward' },
  { bar: 14, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 15
  { bar: 15, beatInBar: 0, lane: 0, type: 'hold', endBar: 15, endBeat: 1 },
  { bar: 15, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 15, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 15, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 16
  { bar: 16, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 16, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 16, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 17
  { bar: 17, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 17, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 17, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 1, type: 'flick' },
  { bar: 17, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 17, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 18, beatInBar: 0.5, lane: 2, type: 'tap' },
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
  { bar: 20, beatInBar: 2, lane: 4, type: 'slide', slideDir: 'inward' },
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
  { bar: 21, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 22, beatInBar: 0.5, lane: 2, type: 'slide', slideDir: 'inward' },
  { bar: 22, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 22, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 22, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 22, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 22, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 22, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 23
  { bar: 23, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 23, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 23, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 23, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 23, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 23, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 23, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 23, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 24
  { bar: 24, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 24, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 24, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 24, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 24, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 24, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 24, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 24, beatInBar: 3, lane: 1, type: 'flick' },

  // bar 25
  { bar: 25, beatInBar: 0, lane: 0, type: 'hold', endBar: 25, endBeat: 1 },
  { bar: 25, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 25, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 25, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 25, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 25, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 25, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 25, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 26
  { bar: 26, beatInBar: 0, lane: 0, type: 'break' },

  // bar 28
  { bar: 28, beatInBar: 0, lane: 0, type: 'break' },

  // bar 30
  { bar: 30, beatInBar: 0, lane: 0, type: 'break' },

  // bar 32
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
