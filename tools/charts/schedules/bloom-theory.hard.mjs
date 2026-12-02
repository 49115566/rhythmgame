// Bloom Theory — Hard. A hand-authored chart, phase 5, milestone 6.
//
//   npm run charts:expand          # → lyra/charts/bloom-theory/bloom-theory.hard.json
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
// Level 10, and the same figure as `neon-skyline.hard.mjs` — eight slots a bar at
// `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3`, one lane per slot, one-beat holds on phrase-end downbeats, slides and
// inward flicks on the phrase markers — laid on Bloom's slower grid: 150 BPM, so a beat is 400 ms and a
// bar is 1600 ms against Neon's 357 and 1428.
//
// **This is the binding chart of the tier, and the number is 3.48 notes/s against Hard's 3.4 floor.** It
// is the thin margin, and it is a fact about supply rather than about the figure: Bloom's whole song
// supplies 217 distinct attack instants over 44.8 s — a 4.84 notes/s ceiling, the lowest of the four
// songs — and its bars are the longest, so the same eight slots a bar buy fewer notes per second here
// than anywhere else. Measured on this exact shape: six slots give **2.75 notes/s** and seven give
// **3.11**, both below the floor; eight give **3.48**. So the fix for a failing density on this song is
// more notes inside A and B, never a thinner outro and never a `budget.mjs` edit.
//
// **One lane per slot, and slots 0.75 and 1.5 share lane 3 on purpose.** At 150 BPM a beat is 400 ms, a
// half-beat 200 ms and a sixteenth 100 ms — every one below Hard's 240 ms floor — so no lane may take two
// adjacent slots. At four rows the rotation is `0, 2, 3, 1, 3, 2, 0, 1`, and the `0.75 → 1.5` pair is
// **0.75 of a beat, 300 ms**: the chart's tightest same-lane recurrence and its `minGap` below. That is
// 60 ms above Hard's floor, and **120 ms looser than Expert's 180 ms floor**, so the tier above still has
// room to tighten. Lanes 0 and 2 are each used twice a bar 1.5 beats apart (600 ms) — lane 0 from beat
// 2.5 into the next downbeat, lane 2 from 0.5 to 2 — and lane 1 takes beats 1 and 3, two beats (800 ms)
// apart.
//
// **The row timeline moves: 4 → 5 at bar 8, 5 → 6 at bar 12.** `ROW_POLICY.hard` is `constant: false`, so
// the timeline is allowed; it is authored because it is the only route to lanes 4 and 5 before Expert.
// One row per change (`ROW_INCREASE_STEP`), both on section boundaries — bar 8 is mid-A (12800 ms) and
// bar 12 is B's first bar (19200 ms), 6400 ms apart against the 700 ms claim window. **Lanes 4 and 5
// appear only after their widening**: `parseChart` derives each note's lane range from `rowCountAt`, so
// lane 4 first appears at bar 8's beat 2 and lane 5 at bar 12's beat 2.5. The widening moves two slots:
// at five rows beat 2 leaves lane 2 for lane 4, and at six rows beat 2.5 leaves lane 0 for lane 5.
//
// **Six gestures: three slides and three inward flicks**, on bars 6, 9, 10, 13, 17 and 18. Flicks carry
// no `slideDir` — `judgement.ts` negates the lane's outward axis for a flick, so a `slideDir` on one is a
// load error — and both `slideDir` values are used on the slides.
//
// # The three places care is needed, all measured
//
// **Holds are one beat, on phrase-end downbeats in lane 0** (bars 7, 11, 15 and 19). A hold occupies its
// lane until `timeMs + durationMs` and the gap is measured from that end. Lane 0's next use is the same
// bar's beat 2.5, so the measured span is 1.5 beats — **600 ms**. A two-beat hold here measures 200 ms
// and would be refused, which is why the span is one beat on all four Hard charts.
//
// **Bars 20–23 carry only the downbeat, and bars 30–31 have no beat 3.** So the A/B figure — which needs
// the 16th pair in every bar — stops at bar 19, and the outro must fit `0, 0.5, 1, 1.5, 2` in its last
// two bars. The outro is therefore split: **bars 26–29 at beats `0, 1, 2, 3.5`** (all four exist in those
// bars) and **bars 30–31 at beats `0, 1, 2`**. A four-slot figure carried to the end of bar 31 would be
// refused by the expander with "that bar's beats are 0, 0.5, 1, 1.5, 2".
//
// **The break markers sit at bars 20, 22 and 24**, resolving to 32000, 35200 and 38400 ms. Bar 20's
// downbeat is exactly `breakSection.startMs` 32000 and `chart.ts#breakNotesOutsideSection` compares
// inclusively at both ends, so it is legal; bar 26's downbeat is exactly `endMs` 41600 and would also be
// legal, but bar 26 is the outro's first bar and carries taps. Three breaks, one every other bar, is the
// figure Easy and Normal use.
//
// # What this chart measures (Hard's band, `budget.mjs#BUDGETS`)
//
//   153 notes, 3.48 notes/s over its own span, peak 11 in any 2 s, min same-lane gap 300 ms,
//   max 1 concurrent, holds 3 %, taps 92 %, slides+flicks 4 %, 3 breaks, 77 % of notes on a strong
//   transient, first note 6400 ms, rows 4→5→6, offsetMs 0, level 10.
//
// Those are `npm run charts:check -- --chart bloom-theory.hard`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   153 notes / 3.48 s⁻¹  inside 3.4–4.4 ✓      peak 11/2 s    inside ≤ 14 ✓
//   minGap 300 ms         inside ≥ 240 ✓        hold 3 %       inside ≤ 25 % ✓
//   tap 92 %              inside ≥ 45 % ✓       slide+flick 4 % inside ≤ 35 % ✓
//   break 3               inside 3–5 ✓          first 6400 ms  inside ≥ 3000 ✓
//
// **The Normal→Hard step this chart exists to show**, measured off the same report:
//   density   normal 2.89/s  <  hard 3.48/s ✓
//   minGap    normal 400 ms  >  hard 300 ms ✓
//
// **3.48 against a floor of 3.4 is the tier's thinnest margin, and it is 0.08 wide.** That is the same
// shape of margin Bloom's Normal chart already has (2.89 against 2.6), and it is the number to check
// first on any later edit: a note removed anywhere costs 0.02 notes/s, so four removed notes take this
// chart out of its band. The eighth slot is what clears the floor, and there is no ninth to add — see
// below.
//
// **`peak 11` leaves three of the ceiling of 14, and the 77 % strong share is the price of the two 16th
// slots.** Sixteen of the thirty-five weak notes are beat 0.5 — the one slot in A and B whose only voice is
// a lone `hat` (fifteen taps and the bar-17 slide). The other nineteen are in the outro and the break,
// where the melody has left: the six beat-1 notes of bars 26–31, the six beat-2 notes of those same
// bars, the two beat-3.5 notes of bars 28–29, the three downbeats from bar 29 on, and two of the three
// break markers (bar 24's downbeat still carries `kick` and `voxChop`, so it is counted strong). At three beats a bar the peak window has room to spare, but a ninth
// slot is refused on the *gap* rather than the peak: adding beat 3.5 to all sixteen bars of A and B
// measures 169 notes at 3.84 notes/s with a same-lane gap of **200 ms**, 40 ms inside the floor.
//
// **A missed row change costs a hold overlap, and it is reported rather than avoided.** At two rows the
// worst same-lane gap is −200 ms with 4 notes landing inside a ringing hold; three and four rows are
// clean at 100 ms and 200 ms. That is the documented penalty of missing a swipe (`rows.ts`'s own quote),
// and the fix for a fold cost only the phone can judge is fewer row changes here, never a change to
// `rows.ts`.

/**
 * The chart's own header.
 *
 * `level: 10` is `project-description.md` §3.3's Bloom Theory Hard medallion and equals
 * `handoff.ts#SONG_LEVELS['bloom-theory'].hard` — `charts:check` asserts that equality. No `levelSuffix`
 * at level 10; only `13+` and `12+` carry one.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'bloom-theory',
  difficulty: 'hard',
  level: 10,
};

/**
 * The row timeline: 4 rows at the top, 5 from bar 8, 6 from bar 12.
 *
 * The two changes resolve to 12800 ms and 19200 ms — 6400 ms apart, well over the 700 ms claim window —
 * and each raises the count by exactly one row, which is what `ROW_INCREASE_STEP` demands of one up
 * swipe. Starting the run *in* the opening count is free (`session.start` seeds it as claimed), so the
 * first swipe this chart asks for is the one at 12800 ms, midway through section A.
 */
export const rows = [
  { bar: 0, beatInBar: 0, count: 4 },
  { bar: 8, beatInBar: 0, count: 5 },
  { bar: 12, beatInBar: 0, count: 6 },
];

/**
 * The notes, in time order.
 *
 * Grouped by section so the shape is legible: A (bars 4–11), B (12–19), BREAK (20–25), OUTRO (26–31).
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and `slideDir` on a
 * slide.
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
  { bar: 6, beatInBar: 1.5, lane: 3, type: 'slide', slideDir: 'outward' },
  { bar: 6, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 1, type: 'tap' },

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
  { bar: 8, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 8, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 9
  { bar: 9, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 9, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 9, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 9, beatInBar: 2.5, lane: 0, type: 'flick' },
  { bar: 9, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 10, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 3, lane: 1, type: 'flick' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 0, type: 'hold', endBar: 11, endBeat: 1 },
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
  { bar: 12, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 13
  { bar: 13, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 13, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 13, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 13, beatInBar: 2.5, lane: 5, type: 'tap' },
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
  { bar: 15, beatInBar: 0, lane: 0, type: 'hold', endBar: 15, endBeat: 1 },
  { bar: 15, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 15, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 15, beatInBar: 2.5, lane: 5, type: 'tap' },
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
  { bar: 17, beatInBar: 0.5, lane: 2, type: 'slide', slideDir: 'inward' },
  { bar: 17, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 1, type: 'tap' },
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
  { bar: 18, beatInBar: 2, lane: 4, type: 'slide', slideDir: 'outward' },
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
  { bar: 20, beatInBar: 0, lane: 0, type: 'break' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 0, type: 'break' },

  // bar 24
  { bar: 24, beatInBar: 0, lane: 0, type: 'break' },

  // bar 26
  { bar: 26, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 26, beatInBar: 1, lane: 2, type: 'tap' },
  { bar: 26, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 26, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 27
  { bar: 27, beatInBar: 0, lane: 1, type: 'tap' },
  { bar: 27, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 27, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 27, beatInBar: 3.5, lane: 5, type: 'tap' },

  // bar 28
  { bar: 28, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 28, beatInBar: 1, lane: 2, type: 'tap' },
  { bar: 28, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 28, beatInBar: 3.5, lane: 4, type: 'tap' },

  // bar 29
  { bar: 29, beatInBar: 0, lane: 1, type: 'tap' },
  { bar: 29, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 29, beatInBar: 2, lane: 5, type: 'tap' },
  { bar: 29, beatInBar: 3.5, lane: 0, type: 'tap' },

  // bar 30
  { bar: 30, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 30, beatInBar: 1, lane: 4, type: 'tap' },
  { bar: 30, beatInBar: 2, lane: 5, type: 'tap' },

  // bar 31
  { bar: 31, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 31, beatInBar: 1, lane: 4, type: 'tap' },
  { bar: 31, beatInBar: 2, lane: 3, type: 'tap' },
];

/** The one export the expander reads. */
export const schedule = { header, rows, notes };
