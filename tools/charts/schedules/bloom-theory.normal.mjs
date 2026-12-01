// Bloom Theory — Normal. A hand-authored chart, phase 5, milestone 5.
//
//   npm run charts:expand          # → lyra/charts/bloom-theory/bloom-theory.normal.json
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
// Level 6. The same vocabulary as `neon-skyline.normal.mjs` — six-or-seven notes a bar with slides and
// inward flicks on the phrase markers — laid on Bloom's slower grid: 150 BPM, so a beat is 400 ms and a
// bar is 1600 ms versus Neon's 357 and 1428.
//
// **This is the one song where the tier needs seven slots a bar, not six.** Measured against the
// committed `events.json`, the six-slot figure the other three Normal charts use gives 111 notes at
// **2.52 notes/s — below Normal's 2.6 floor** — and the five-slot figure gives 95 notes at 2.16, which is
// still inside *Easy's* 1.5–2.6 band, so a tier written that thin would not be a step at all. Bloom's
// supply is the thinnest of the four songs (217 distinct attack instants over 44.8 s, a 4.84 notes/s
// ceiling) and its bars are the longest, so the tier's floor reaches further into each bar here than
// anywhere else.
//
// The seven slots are `0, 0.5, 0.75, 1, 1.5, 2, 2.5`: they **replace the other charts' beat-3 slot with
// the `0.5`/`0.75` pair**, which is what takes the chart to 127 notes and 2.89 notes/s. Beat 0.75 is the
// sixteenth-note `voxChop` that runs through bars 4–19. Keeping beat 3 as an eighth slot was measured
// and is refused: 143 notes at 3.25 notes/s, but a peak of **11** in a 2 s window against the ceiling
// of 10.
//
// **One lane per slot, rotating `0, 1, 2, 3, 1, 2, 3`.** Seven slots over four lanes means lanes 1, 2
// and 3 each appear twice a bar, so the rotation cannot be a simple `i % 4`. It is fixed by hand and
// checked against the floor: lane 1 at beats `0.5` and `1.5` is **400 ms** apart, which is the `minGap`
// below and 100 ms clear of Normal's 300 ms floor. That is the tightest number in the chart, and it is
// why slot `1` and slot `1.5` could not both be lane 1 at a faster tempo.
//
// # The three places care is needed, all measured
//
// **Holds are one beat on a phrase-end downbeat in lane 0.** A hold occupies its lane until
// `timeMs + durationMs` and the gap is measured from that end. Lane 0 is used once a bar — at the
// downbeat, which is the hold — so its next note is the *next bar's* downbeat, three beats after the hold
// ends: 1200 ms, comfortably clear. A two-beat hold would leave 800 ms, also legal, but the one-beat span
// is what keeps the four holds at 3 % and the figure identical to the other three charts'.
//
// **Bars 20–23 are the BREAK and carry a single downbeat each**, and **bars 30–31 have no beat 3**.
// Their beats are `0, 1, 2` — so an outro that repeated the A/B figure to the end of bar 31 would be
// refused by the expander with "that bar's beats are 0, 1, 2". The outro is therefore the two-beat
// figure at beats 0 and 2 across all six bars, 26–31, which every one of those bars carries.
//
// **The break notes sit at bars 20, 22 and 24.** Their downbeats resolve to 32000, 35200 and 38400 ms:
// bar 20's is exactly `breakSection.startMs` and bar 24's is inside, while bar 26's is exactly `endMs`
// 41600 — legal, since `chart.ts#breakNotesOutsideSection` compares inclusively at both ends — but bar 26
// is the outro's first bar and carries taps. Three breaks, one every other bar, is the same figure the
// other three Normal charts use.
//
// # What this chart measures (Normal's band, `budget.mjs#BUDGETS`)
//
//   127 notes, 2.89 notes/s over its own span, peak 10 in any 2 s, min same-lane gap 400 ms,
//   max 1 concurrent, holds 3 %, taps 91 %, slides+flicks 3 %, 3 breaks, 79 % of notes on a strong
//   transient, first note 6400 ms, rows a constant 4, offsetMs 0, level 6.
//
// Those are `npm run charts:check -- --chart bloom-theory.normal`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   127 notes / 2.89 s⁻¹  inside 2.6–3.6 ✓      peak 10/2 s    inside ≤ 10 ✓
//   minGap 400 ms         inside ≥ 300 ✓        hold 3 %       inside ≤ 20 % ✓
//   tap 91 %              inside ≥ 55 % ✓       slide+flick 3 % inside ≤ 25 % ✓
//   break 3               inside 2–4 ✓          first 6400 ms  inside ≥ 3000 ✓
//
// **The Easy→Normal step this chart exists to show**, measured off the same report:
//   density   easy 1.70/s  <  normal 2.89/s ✓
//   minGap    easy 800 ms  >  normal 400 ms ✓
//
// Bloom's Easy chart is the thinnest of the four (1.70 notes/s against a 1.5 floor, as its own header
// records), so the step here is the widest of the four tiers' — 1.19 notes/s — and it is a fact about
// the count rather than the tempo: 127 notes against Easy's 75 over almost the same span.
//
// **`peak 10` is exactly the ceiling**, as on the other three Normal charts. A seventh slot is already
// spent here (it is what clears the floor), so no bar may take an eighth and no note may be added
// anywhere. The 79 % strong share is the lowest of the four Normal charts, and one slot explains most of
// it: **Bloom's beat 0.5 carries a lone `hat`** — no `voxChop`, unlike beats 0, 0.75, 1.5 and 2.5, while
// beats 1 and 2 carry `snare` and `kick` — so each of A's and B's sixteen bars contributes one weak note
// there. Nine of the outro's taps land on `chordPad`+`hat` as the melody leaves, and two of the three
// break notes are bass-led. The four holds are strong: every phrase-end downbeat carries
// `kick`+`voxChop`.

/**
 * The chart's own header.
 *
 * `level: 6` is `project-description.md` §3.3's Bloom Theory Normal medallion and equals
 * `handoff.ts#SONG_LEVELS['bloom-theory'].normal`; `charts:check` asserts the equality. No
 * `levelSuffix` at level 6 — only `13+` and `12+` carry one.
 */
export const header = {
  songId: 'bloom-theory',
  difficulty: 'normal',
  level: 6,
};

/** `budget.mjs#ROW_POLICY.normal` — one change at `timeMs: 0`, count 4, never a second one. */
export const rows = [{ bar: 0, beatInBar: 0, count: 4 }];

/**
 * The notes, in time order. A (bars 4–11), B (12–19), BREAK (20–25), OUTRO (26–31).
 */
export const notes = [
  /* ---- A: bars 4–11, seven slots a bar, lanes 0, 1, 2, 3, 1, 2, 3 ---- */

  // bar 4
  { bar: 4, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 4, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 4, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 4, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 4, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 4, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 4, beatInBar: 2.5, lane: 3, type: 'tap' },

  // bar 5
  { bar: 5, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 5, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 5, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 5, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 5, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 5, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 5, beatInBar: 2.5, lane: 3, type: 'tap' },

  // bar 6
  { bar: 6, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 6, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 1, type: 'slide', slideDir: 'outward' },
  { bar: 6, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 3, type: 'tap' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 0, type: 'hold', endBar: 7, endBeat: 1 },
  { bar: 7, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 7, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 3, type: 'tap' },

  // bar 8
  { bar: 8, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 8, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 8, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 8, beatInBar: 2.5, lane: 3, type: 'tap' },

  // bar 9
  { bar: 9, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 9, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 9, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 2, type: 'flick' },
  { bar: 9, beatInBar: 2.5, lane: 3, type: 'tap' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 10, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 3, type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 0, type: 'hold', endBar: 11, endBeat: 1 },
  { bar: 11, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 11, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 3, type: 'tap' },

  /* ---- B: bars 12–19, the same figure a step up in brightness ---- */

  // bar 12
  { bar: 12, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 12, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 12, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 3, type: 'tap' },

  // bar 13
  { bar: 13, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 13, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 13, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 13, beatInBar: 2.5, lane: 3, type: 'tap' },

  // bar 14
  { bar: 14, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 14, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 14, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 14, beatInBar: 2.5, lane: 3, type: 'tap' },

  // bar 15
  { bar: 15, beatInBar: 0, lane: 0, type: 'hold', endBar: 15, endBeat: 1 },
  { bar: 15, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 15, beatInBar: 2.5, lane: 3, type: 'tap' },

  // bar 16
  { bar: 16, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 16, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 16, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 3, type: 'tap' },

  // bar 17
  { bar: 17, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 17, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 17, beatInBar: 0.75, lane: 2, type: 'slide', slideDir: 'inward' },
  { bar: 17, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 17, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 17, beatInBar: 2.5, lane: 3, type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 18, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 18, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 18, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 18, beatInBar: 2.5, lane: 3, type: 'flick' },

  // bar 19
  { bar: 19, beatInBar: 0, lane: 0, type: 'hold', endBar: 19, endBeat: 1 },
  { bar: 19, beatInBar: 0.5, lane: 1, type: 'tap' },
  { bar: 19, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 19, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 3, type: 'tap' },

  /* ---- BREAK: bars 20, 22, 24, one note every other bar on the downbeat ---- */

  // bar 20
  { bar: 20, beatInBar: 0, lane: 0, type: 'break' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 0, type: 'break' },

  // bar 24
  { bar: 24, beatInBar: 0, lane: 0, type: 'break' },

  /* ---- OUTRO: bars 26–31, the two-beat figure as the melody thins ---- */

  // bar 26
  { bar: 26, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 26, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 27
  { bar: 27, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 27, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 28
  { bar: 28, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 28, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 29
  { bar: 29, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 29, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 30
  { bar: 30, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 30, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 31
  { bar: 31, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 31, beatInBar: 2, lane: 2, type: 'tap' },
];

/** The one export the expander reads. */
export const schedule = { header, rows, notes };
