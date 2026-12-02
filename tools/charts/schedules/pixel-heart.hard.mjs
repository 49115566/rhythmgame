// Pixel Heart — Hard. A hand-authored chart, phase 5, milestone 6.
//
//   npm run charts:expand          # → lyra/charts/pixel-heart/pixel-heart.hard.json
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
// Level 9 — the lowest Hard medallion, the counterpart of Pixel Heart Easy's level 1 — and the same
// vocabulary as its three siblings: eight slots a bar at `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3`, one lane per
// slot, one-beat holds on phrase-end downbeats, slides and inward flicks, three break markers, and a
// half-density outro.
//
// **This is the roomiest grid of the four and the tier's second-thinnest chart: 3.60 notes/s against a
// 3.4 floor.** Pixel Heart is 140 BPM with a 428.57 ms beat — the slowest of the four songs — so the same
// eight slots a bar buy fewer notes per second here than anywhere but Bloom Theory, and its A and B are
// only eight bars each. Both neighbouring shapes were measured and both fail: six slots give **113 notes
// at 2.80 notes/s** and seven give **129 at 3.20**, both below the floor. So eight slots is what clears
// it, and **the fix for a failing density here is more notes inside A and B, never a thinner outro and
// never a `budget.mjs` edit**.
//
// **One lane per slot, and slots 0.75 and 1.5 share lane 3 on purpose.** At 140 BPM a beat is 428.57 ms,
// a half-beat 214 ms and a sixteenth 107 ms — so no lane may take two adjacent slots. At four rows the
// rotation is `0, 2, 3, 1, 3, 2, 0, 1`, and the `0.75 → 1.5` pair is **0.75 of a beat, 321 ms**: the
// chart's tightest same-lane recurrence and its `minGap` below. That is the *widest* of the four Hard
// charts' floors — 81 ms clear of Hard's 240 ms — because the slow grid is the roomiest. Lanes 0 and 2 are
// each used twice a bar 1.5 beats apart (642 ms and 643 ms, measured) — lane 0 from beat 2.5 into the next
// downbeat, lane 2 from 0.5 to 2 — and lane 1 takes beats 1 and 3, two beats (857 ms) apart.
//
// **The row timeline moves: 4 → 5 at bar 8, 5 → 6 at bar 12.** `ROW_POLICY.hard` is `constant: false`, so
// the timeline is allowed; it is authored because it is the only route to lanes 4 and 5 before Expert.
// One row per change (`ROW_INCREASE_STEP`), both on section boundaries — bar 8 is mid-A (13714 ms) and
// bar 12 is B's first bar (20571 ms), 6857 ms apart against the 700 ms claim window. **Lanes 4 and 5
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
// bar's beat 2.5, so the measured span is 1.5 beats — **642 ms**. A two-beat hold here measures 214 ms
// and would be refused, 26 ms inside the floor — and Pixel Heart is the *roomiest* grid of the four
// songs. That is the trap worth naming: the one-beat span is not a Pixel Heart accommodation but the only
// span that passes anywhere, which is why it is the same on all four Hard charts rather than tuned.
//
// **The BREAK is only four bars (20–23) and supplies 11 attack instants** — the tightest break supply of
// the four songs, which is why `budget.mjs` makes `breakCount` a range rather than a number. Bars 20–22
// carry a single downbeat each. **Bar 24's downbeat is 41143 ms, past `breakSection.endMs` 41142.857**,
// so it is not break-legal; and bar 23's downbeat at 39429 ms is, so the third marker sits at **bar 23**,
// one bar earlier than the section boundary suggests — the same measured choice `pixel-heart.easy.mjs`
// and `pixel-heart.normal.mjs` already record.
//
// **Bars 26 and 27 have no beat 3 or 3.5** — their beats are `0, 0.25…2` — so the outro is split:
// **bars 24–25 at beats `0, 1, 2, 3`** and **bars 26–27 at beats `0, 1, 2`**. A four-slot figure carried
// through all four bars would be refused by the expander with "that bar's beats are 0, 0.25, … 2".
//
// # What this chart measures (Hard's band, `budget.mjs#BUDGETS`)
//
//   145 notes, 3.60 notes/s over its own span, peak 11 in any 2 s, min same-lane gap 321 ms,
//   max 1 concurrent, holds 3 %, taps 91 %, slides+flicks 4 %, 3 breaks, 77 % of notes on a strong
//   transient, first note 6857 ms, rows 4→5→6, offsetMs 0, level 9.
//
// Those are `npm run charts:check -- --chart pixel-heart.hard`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   145 notes / 3.60 s⁻¹  inside 3.4–4.4 ✓      peak 11/2 s    inside ≤ 14 ✓
//   minGap 321 ms         inside ≥ 240 ✓        hold 3 %       inside ≤ 25 % ✓
//   tap 91 %              inside ≥ 45 % ✓       slide+flick 4 % inside ≤ 35 % ✓
//   break 3               inside 3–5 ✓          first 6857 ms  inside ≥ 3000 ✓
//
// **The Normal→Hard step this chart exists to show**, measured off the same report:
//   density   normal 2.66/s  <  hard 3.60/s ✓
//   minGap    normal 642 ms  >  hard 321 ms ✓
//
// **Both margins are the widest this chart gets and both are a consequence of the slow grid.** 3.60 is
// 0.20 notes/s over the floor — third of the four Hard charts, behind Overclock's 0.85 and Neon's 0.81,
// and ahead only of Bloom Theory's 0.08 — while 321 ms is 81 ms clear of the 240 ms gap floor, which *is*
// the widest of the four. Neither is a deliberate cushion. The `peak 11` has three notes of headroom under
// the ceiling of 14, which is the room this song leaves; it is not room to spend, because a ninth slot is
// refused on the gap: adding beat 3.5 to all sixteen bars of A and B measures 161 notes at 4.00 notes/s
// with a same-lane gap of **214 ms**, 26 ms inside the floor.
//
// **The 77 % strong share is the same figure Neon and Bloom measure, for the same reason.** Thirty-two of
// the thirty-four weak notes are the two 16th slots of A and B: beat 0.75 is a lone `hat` in every one of
// those sixteen bars (sixteen taps) and beat 1.5 is `bass`+`hat` (fourteen taps and the two slides on
// bars 6 and 18). The remaining two are the outro's beat-1 taps on bars 26 and 27, where the only voices
// are `bass`+`hat`. Pixel Heart's Normal
// chart measures 85 % because its six-slot figure never touches either 16th slot; the two notes a bar
// that Hard adds are exactly those two, and both are weak.
//
// **A missed row change costs a hold overlap, and it is reported rather than avoided.** At two rows the
// worst same-lane gap is −215 ms with 4 notes landing inside a ringing hold; three and four rows are
// clean at 107 ms and 214 ms. That is the documented penalty of missing a swipe (`rows.ts`'s own quote),
// and the fix for a fold cost only the phone can judge is fewer row changes here, never a change to
// `rows.ts`.

/**
 * The chart's own header.
 *
 * `level: 9` is `project-description.md` §3.3's Pixel Heart Hard medallion and equals
 * `handoff.ts#SONG_LEVELS['pixel-heart'].hard` — `charts:check` asserts that equality. No `levelSuffix`
 * at level 9; only `13+` and `12+` carry one.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'pixel-heart',
  difficulty: 'hard',
  level: 9,
};

/**
 * The row timeline: 4 rows at the top, 5 from bar 8, 6 from bar 12.
 *
 * The two changes resolve to 13714 ms and 20571 ms — 6857 ms apart, well over the 700 ms claim window —
 * and each raises the count by exactly one row, which is what `ROW_INCREASE_STEP` demands of one up
 * swipe. Starting the run *in* the opening count is free (`session.start` seeds it as claimed), so the
 * first swipe this chart asks for is the one at 13714 ms, midway through section A.
 */
export const rows = [
  { bar: 0, beatInBar: 0, count: 4 },
  { bar: 8, beatInBar: 0, count: 5 },
  { bar: 12, beatInBar: 0, count: 6 },
];

/**
 * The notes, in time order.
 *
 * Grouped by section so the shape is legible: A (bars 4–11), B (12–19), BREAK (20–23), OUTRO (24–27).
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
  { bar: 13, beatInBar: 0.5, lane: 2, type: 'slide', slideDir: 'inward' },
  { bar: 13, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 4, type: 'tap' },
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
  { bar: 17, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 17, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 17, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 4, type: 'flick' },
  { bar: 17, beatInBar: 2.5, lane: 5, type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 18, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 18, beatInBar: 0.75, lane: 3, type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 18, beatInBar: 1.5, lane: 3, type: 'slide', slideDir: 'outward' },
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
  { bar: 20, beatInBar: 0, lane: 0, type: 'break' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 0, type: 'break' },

  // bar 23
  { bar: 23, beatInBar: 0, lane: 0, type: 'break' },

  // bar 24
  { bar: 24, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 24, beatInBar: 1, lane: 2, type: 'tap' },
  { bar: 24, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 24, beatInBar: 3, lane: 5, type: 'tap' },

  // bar 25
  { bar: 25, beatInBar: 0, lane: 1, type: 'tap' },
  { bar: 25, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 25, beatInBar: 2, lane: 5, type: 'tap' },
  { bar: 25, beatInBar: 3, lane: 4, type: 'tap' },

  // bar 26
  { bar: 26, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 26, beatInBar: 1, lane: 4, type: 'tap' },
  { bar: 26, beatInBar: 2, lane: 0, type: 'tap' },

  // bar 27
  { bar: 27, beatInBar: 0, lane: 3, type: 'tap' },
  { bar: 27, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 27, beatInBar: 2, lane: 1, type: 'tap' },
];

/** The one export the expander reads. */
export const schedule = { header, rows, notes };
