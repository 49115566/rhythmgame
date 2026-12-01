// Pixel Heart — Normal. A hand-authored chart, phase 5, milestone 5.
//
//   npm run charts:expand          # → lyra/charts/pixel-heart/pixel-heart.normal.json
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
// Level 5 — the lowest Normal medallion, the counterpart of Pixel Heart Easy's level 1 — and the same
// vocabulary as the other three Normal charts: six slots a bar (`0, 1, 1.5, 2, 2.5, 3`), one lane per
// slot rotating `0, 1, 2, 3, 0, 1`, one-beat holds on phrase-end downbeats, two slides, two inward
// flicks, three break notes, and a half-density outro.
//
// **This is the tightest margin of the four Normal charts, and the number is 2.66 notes/s against a 2.6
// floor.** Pixel Heart is 140 BPM with a 428.57 ms beat — the slowest of the four songs and therefore the
// roomiest grid, which means the same six slots a bar buy fewer notes per second here than anywhere
// else: 107 notes over a 40.3 s span. Both neighbouring shapes were measured and both fail: Bloom's
// seven-slot figure gives 123 notes at 3.05 notes/s but a same-lane gap of **214 ms**, 86 ms inside the
// 300 ms floor, and the five-slot figure gives 91 notes at 2.26 notes/s, below the density floor. So the
// shape is fixed and **the fix for a failing density here is more notes inside A and B, never a thinner
// outro and never a `budget.mjs` edit**.
//
// **One lane per slot.** Lane 0 takes beats 0 and 2.5 and wraps to the next bar's downbeat, 1.5 beats —
// **642 ms**, the `minGap` below and the widest of the four Normal charts; lane 1 takes beats 1 and 3,
// two beats apart (857 ms). Lanes 2 and 3 appear once a bar each (1714 ms).
//
// # The two places care is needed, both measured
//
// **The BREAK is only four bars (20–23) and supplies 11 attack instants** — the tightest break supply of
// the four songs, which is why `budget.mjs` makes `breakCount` a range rather than a number. Bars 20–22
// carry a single downbeat each. **Bar 24's downbeat is 41143 ms, past `breakSection.endMs` 41142.857**,
// so it is not break-legal; the third break therefore sits at **bar 23**, one bar earlier than the
// section boundary suggests, which is the same measured choice `pixel-heart.easy.mjs` records.
//
// **Bars 26 and 27 have no beat 3** — their beats are `0, 1, 2` — so the outro uses beats 0 and 2
// throughout its four bars (24–27) rather than a figure that fits only its first half.
//
// **Holds are one beat, on a phrase-end downbeat in lane 0.** The gap is measured from a hold's end, and
// lane 0's next use is the same bar's beat 2.5, so the measured span is 1.5 beats — **642 ms**. A
// two-beat hold was measured too: it leaves 214 ms and is **refused**, 86 ms inside the floor — and Pixel
// Heart is the *roomiest* grid of the four songs. That is the trap worth naming: the one-beat span is not
// a Pixel Heart accommodation but the only span that passes anywhere, which is why it is the same on all
// four charts rather than tuned per song.
//
// # What this chart measures (Normal's band, `budget.mjs#BUDGETS`)
//
//   107 notes, 2.66 notes/s over its own span, peak 8 in any 2 s, min same-lane gap 642 ms,
//   max 1 concurrent, holds 4 %, taps 90 %, slides+flicks 4 %, 3 breaks, 85 % of notes on a strong
//   transient, first note 6857 ms, rows a constant 4, offsetMs 0, level 5.
//
// Those are `npm run charts:check -- --chart pixel-heart.normal`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   107 notes / 2.66 s⁻¹  inside 2.6–3.6 ✓      peak 8/2 s     inside ≤ 10 ✓
//   minGap 642 ms         inside ≥ 300 ✓        hold 4 %       inside ≤ 20 % ✓
//   tap 90 %              inside ≥ 55 % ✓       slide+flick 4 % inside ≤ 25 % ✓
//   break 3               inside 2–4 ✓          first 6857 ms  inside ≥ 3000 ✓
//
// **The Easy→Normal step this chart exists to show**, measured off the same report:
//   density   easy 1.86/s  <  normal 2.66/s ✓
//   minGap    easy 857 ms  >  normal 642 ms ✓
//
// **`peak 8` is the only Normal chart of the four not at the ceiling of 10**, and it is a consequence of
// the slow grid rather than a deliberate margin: a 1714 ms bar holds fewer of a 2 s window's notes here.
// That room is what makes this song the place to fix a density problem, if one ever appears — but it is
// not room to spend on a quieter outro, because the density band is the tighter constraint.

/**
 * The chart's own header.
 *
 * `level: 5` is `project-description.md` §3.3's Pixel Heart Normal medallion and equals
 * `handoff.ts#SONG_LEVELS['pixel-heart'].normal`; `charts:check` asserts the equality. No `levelSuffix`
 * at level 5 — only `13+` and `12+` carry one.
 */
export const header = {
  songId: 'pixel-heart',
  difficulty: 'normal',
  level: 5,
};

/** `budget.mjs#ROW_POLICY.normal` — one change at `timeMs: 0`, count 4, never a second one. */
export const rows = [{ bar: 0, beatInBar: 0, count: 4 }];

/**
 * The notes, in time order. A (bars 4–11), B (12–19), BREAK (20–23), OUTRO (24–27).
 */
export const notes = [
  /* ---- A: bars 4–11, six slots a bar, lanes 0, 1, 2, 3, 0, 1 ---- */

  // bar 4
  { bar: 4, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 4, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 4, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 4, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 4, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 4, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 5
  { bar: 5, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 5, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 5, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 5, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 5, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 5, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 6
  { bar: 6, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 2, type: 'slide', slideDir: 'outward' },
  { bar: 6, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 0, type: 'hold', endBar: 7, endBeat: 1 },
  { bar: 7, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 8
  { bar: 8, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 8, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 9
  { bar: 9, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 9, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 9, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 0, type: 'flick' },
  { bar: 10, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 0, type: 'hold', endBar: 11, endBeat: 1 },
  { bar: 11, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 1, type: 'tap' },

  /* ---- B: bars 12–19, the same figure a step up in brightness ---- */

  // bar 12
  { bar: 12, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 13
  { bar: 13, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 13, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 14
  { bar: 14, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 14, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 15
  { bar: 15, beatInBar: 0, lane: 0, type: 'hold', endBar: 15, endBeat: 1 },
  { bar: 15, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 3, type: 'slide', slideDir: 'inward' },
  { bar: 15, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 16
  { bar: 16, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 17
  { bar: 17, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 17, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 17, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 1, type: 'flick' },
  { bar: 18, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 18, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 19
  { bar: 19, beatInBar: 0, lane: 0, type: 'hold', endBar: 19, endBeat: 1 },
  { bar: 19, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 1, type: 'tap' },

  /* ---- BREAK: bars 20, 22, 23 — bar 24's downbeat is past the section, so 23 is the last break-legal bar ---- */

  // bar 20
  { bar: 20, beatInBar: 0, lane: 0, type: 'break' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 0, type: 'break' },

  // bar 23
  { bar: 23, beatInBar: 0, lane: 0, type: 'break' },

  /* ---- OUTRO: bars 24–27, the two-beat figure at half the density ---- */

  // bar 24
  { bar: 24, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 24, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 25
  { bar: 25, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 25, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 26
  { bar: 26, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 26, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 27
  { bar: 27, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 27, beatInBar: 2, lane: 2, type: 'tap' },
];

/** The one export the expander reads. */
export const schedule = { header, rows, notes };
