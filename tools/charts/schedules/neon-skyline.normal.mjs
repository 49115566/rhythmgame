// Neon Skyline — Normal. A hand-authored chart, phase 5, milestone 5.
//
//   npm run charts:expand          # → lyra/charts/neon-skyline/neon-skyline.normal.json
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
// Level 7, and the **reference chart of the Normal tier**: the four Normal charts share one shape so a
// tester moving Easy → Normal meets the same gesture on every song, exactly as the four Easy charts do.
// What changes across the four is the grid the shape is laid on, not the vocabulary.
//
// **Six notes a bar, not four.** The step from Easy is a real second note inside the half-bar: Easy's
// four-on-the-floor `0, 1, 2, 3` becomes `0, 1, 1.5, 2, 2.5, 3` — the same four beats, with an off-beat
// in front of beats 2 and 3. That is what takes the chart from 91 notes to 131 without changing a single
// note type, and it is why Normal reads as "the same song, played tighter" rather than as a different
// chart. Measured, the thinner five-slot figure `0, 1, 1.5, 2, 2.5` gives 111 notes at 2.63 notes/s on
// this song — inside the band, but it is **not** inside it on Bloom Theory (2.16 notes/s) or Pixel Heart
// (2.26), so the 5-slot figure would have made the tier non-uniform. The sixth slot is the tier's, not
// this song's.
//
// **One lane per slot, rotating `0, 1, 2, 3, 0, 1`.** At 168 BPM a beat is 357 ms and a half-beat is
// 179 ms — both far below Normal's 300 ms same-lane floor — so no lane may take two consecutive slots.
// The rotation is what makes that true by construction: lanes 0 and 1 each appear twice a bar, and the
// tightest same-lane gap is lane 0's wrap from beat 2.5 to the next bar's downbeat — 1.5 beats, **535
// ms**, which is the `minGap` below. Lane 1's nearest pair is 2 beats (714 ms), and lanes 2 and 3 appear
// once a bar each (1428 ms).
//
// **Slides and inward flicks are the tier's new vocabulary.** Two of each, on bars 7, 10, 20 and 22 —
// one per phrase half, so the gesture arrives on the same rhythm the loop does. `flick` carries no
// `slideDir`: `judgement.ts` negates the lane's outward axis for a flick, so every flick is inward by
// construction and a `slideDir` on one is a load error. Slides *do* require one, and both values are
// used here.
//
// # The three places care is needed, all measured
//
// **Holds are one beat, and their lane's next note is 1.5 beats later.** A hold occupies its lane until
// `timeMs + durationMs` and the gap is measured from that end, not from its start. Each of the four
// holds sits on a phrase-end downbeat in lane 0 and ends one beat later, and lane 0's next use is that
// same bar's beat 2.5 — so the measured gap is 1.5 beats, **535 ms**, which is the `minGap` below. A
// two-beat hold here was measured at **178 ms** and refused; that is the reason the span is one beat.
//
// **Bars 26–29 are bass only**, so the A/B figure cannot continue through the break: bars 26, 28 and 30
// carry one break note each on the downbeat, and all three resolve inside the declared break window
// `[37142.857, 45714.286]`.
//
// **The outro at bars 32–35 keeps two of the six slots** — beats 0 and 2, lanes 0 and 2 — which is the
// Easy outro's figure, unchanged. The chart thins to the same landing shape it had one tier down rather
// than repeating the A/B figure through the last four bars.
//
// # What this chart measures (Normal's band, `budget.mjs#BUDGETS`)
//
//   131 notes, 3.11 notes/s over its own span, peak 10 in any 2 s, min same-lane gap 535 ms,
//   max 1 concurrent, holds 3 %, taps 92 %, slides+flicks 3 %, 3 breaks, 83 % of notes on a strong
//   transient, first note 8571 ms, rows a constant 4, offsetMs 0, level 7.
//
// Those are `npm run charts:check -- --chart neon-skyline.normal`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   131 notes / 3.11 s⁻¹  inside 2.6–3.6 ✓      peak 10/2 s    inside ≤ 10 ✓
//   minGap 535 ms         inside ≥ 300 ✓        hold 3 %       inside ≤ 20 % ✓
//   tap 92 %              inside ≥ 55 % ✓       slide+flick 3 % inside ≤ 25 % ✓
//   break 3               inside 2–4 ✓          first 8571 ms  inside ≥ 3000 ✓
//
// **The Easy→Normal step this chart exists to show**, measured off the same report:
//   density   easy 2.16/s  <  normal 3.11/s ✓
//   minGap    easy 714 ms  >  normal 535 ms ✓
//
// **`peak 10` is exactly the ceiling, and a measurement is what fixes the shape.** A seventh slot added
// to every bar of A and B gives 151 notes at 3.58 notes/s but a peak of **12** in a 2 s window, refused
// against the tier's ceiling of 10. So six slots is not a stylistic preference on this song; it is the
// most the busiest 2 s window takes.
//
// The 83 % strong share is the one number below 100 %, and it is one slot's doing: **every one of A's
// and B's twenty bars carries `bass`+`chordPad`+`hat` at beat 1.5 with no strong voice**, and this chart
// puts a note there twenty times — nineteen taps and the bar-22 slide. The other two weak notes are the
// break markers at bars 26 and 28, whose downbeats are bass-led as the drums leave. The four holds are
// *not* among them: every phrase-end downbeat carries `kick` and `lead`.

/**
 * The chart's own header.
 *
 * `level: 7` is `project-description.md` §3.3's Neon Skyline Normal medallion and equals
 * `handoff.ts#SONG_LEVELS['neon-skyline'].normal` — `charts:check` asserts that equality. No
 * `levelSuffix` at level 7; only `13+` and `12+` carry one.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'neon-skyline',
  difficulty: 'normal',
  level: 7,
};

/**
 * The row timeline: one change at `timeMs: 0`, count 4, and never a second one.
 *
 * That is `budget.mjs#ROW_POLICY.normal` — the same constant timeline Easy ships, at the same four
 * corner lanes, so the tier a tester reaches second still asks nothing of the row mechanic. Starting the
 * run *in* a count is free: `session.start` seeds the opening count as claimed, so a constant timeline
 * demands no swipe.
 */
export const rows = [{ bar: 0, beatInBar: 0, count: 4 }];

/**
 * The notes, in time order.
 *
 * Grouped by section so the shape is legible: A (bars 6–15), B (16–25), BREAK (26–31), OUTRO (32–35).
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and `slideDir` on a
 * slide.
 */
export const notes = [
  /* ---- A: bars 6–15, six slots a bar, lanes 0, 1, 2, 3, 0, 1 ---- */

  // bar 6
  { bar: 6, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 1, type: 'flick' },

  // bar 8
  { bar: 8, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 8, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 9
  { bar: 9, beatInBar: 0, lane: 0, type: 'hold', endBar: 9, endBeat: 1 },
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
  { bar: 10, beatInBar: 2.5, lane: 0, type: 'slide', slideDir: 'outward' },
  { bar: 10, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 1, type: 'tap' },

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
  { bar: 15, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 15, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 1, type: 'tap' },

  /* ---- B: bars 16–25, the same figure a step up in brightness ---- */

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
  { bar: 18, beatInBar: 1, lane: 1, type: 'tap' },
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

  // bar 20
  { bar: 20, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 20, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 20, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 20, beatInBar: 2, lane: 3, type: 'flick' },
  { bar: 20, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 20, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 21
  { bar: 21, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 21, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 21, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 21, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 21, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 21, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 22, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 22, beatInBar: 1.5, lane: 2, type: 'slide', slideDir: 'inward' },
  { bar: 22, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 22, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 22, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 23
  { bar: 23, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 23, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 23, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 23, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 23, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 23, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 24
  { bar: 24, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 24, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 24, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 24, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 24, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 24, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 25
  { bar: 25, beatInBar: 0, lane: 0, type: 'hold', endBar: 25, endBeat: 1 },
  { bar: 25, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 25, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 25, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 25, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 25, beatInBar: 3, lane: 1, type: 'tap' },

  /* ---- BREAK: bars 26, 28, 30, one note every other bar on the downbeat ---- */

  // bar 26
  { bar: 26, beatInBar: 0, lane: 0, type: 'break' },

  // bar 28
  { bar: 28, beatInBar: 0, lane: 0, type: 'break' },

  // bar 30
  { bar: 30, beatInBar: 0, lane: 0, type: 'break' },

  /* ---- OUTRO: bars 32–35, the two-beat figure at half the density ---- */

  // bar 32
  { bar: 32, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 32, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 33
  { bar: 33, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 33, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 34
  { bar: 34, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 34, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 35
  { bar: 35, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 35, beatInBar: 2, lane: 2, type: 'tap' },
];

/** The one export the expander reads. */
export const schedule = { header, rows, notes };
