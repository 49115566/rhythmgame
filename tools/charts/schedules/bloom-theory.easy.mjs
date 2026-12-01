// Bloom Theory — Easy. A hand-authored chart, phase 5, milestone 4.
//
//   npm run charts:expand          # → lyra/charts/bloom-theory/bloom-theory.easy.json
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
// Level 2, and the first of the four Easy charts' siblings: the whole chart is one gesture, **one tap
// per beat in lanes 0–3 rotating one lane a beat**, across A and B, with a two-beat hold on the
// downbeat of each four-bar phrase end, three break notes in the BREAK section, and a half-density
// outro. No slides and no flicks: `slideFlickShareMax` is a ceiling at this tier, 0 is comfortably
// under it, and a level 2 chart that demanded a swipe would not be Easy. That is the same shape as
// `neon-skyline.easy.mjs`, deliberately — the four Easy charts are meant to be comparable, and this is
// what "comparable" means concretely.
//
// What differs from Neon Skyline is the grid, and it is measured against the committed `events.json`
// rather than assumed:
//
//   * Bloom is 150 BPM, so a beat is 400 ms and a bar is 1600 ms — versus Neon's 357 ms and 1428 ms.
//     Everything below is a consequence of that: the same beat-rotation is 43 ms looser here, and the
//     holds are 800 ms rather than 714.
//   * A is **eight** bars (4–12), not ten, and B is eight (12–20), so the phrase ends fall on bars 7,
//     11, 15 and 19 rather than Neon's 9, 15, 19, 25.
//   * bars 4–19 carry `kick` on beats 0 and 2 and `snare` on beats 1 and 3 in every one of the sixteen
//     bars — verified, 0 missing on either voice at its own beats — so every tap in A and B lands on a
//     **strong** transient. There is no `lead` in this song's A and B at all, which is why those two
//     voices are the shape: they are the only strong pair that covers all four beats.
//   * **bars 30 and 31 have no beat 3.** Their beats are 0, 1, 2. A four-tap outro copied from bars
//     26–29 would be refused by the expander with "that bar's beats are 0, 1, 2", so the outro uses
//     beats 0 and 2 throughout rather than a shape that fits only the first half of it.
//   * the BREAK downbeats at bars 20, 22 and 24 resolve to 32000, 35200 and 38400 ms. Bar 20's is
//     *exactly* `breakSection.startMs` 32000 and bar 26's is *exactly* `endMs` 41600, and
//     `chart.ts#breakNotesOutsideSection` compares inclusively at both ends, so both would be legal —
//     but bar 26 is the outro's first bar and carries taps rather than a break marker, so the third
//     break sits on bar 24, two bars before the section closes. (Bar 27's downbeat at 43200 ms *is*
//     outside, which is why the outro's first break-legal bar to author taps over is 26 and not 28.)
//
// # The two places care is needed, both measured
//
// **Lane recurrence.** One beat is 400 ms, which is above Easy's 380 ms same-lane floor by 20 ms — so
// a lane *could* legally take two consecutive beats here, and that is exactly the trap: the margin is
// small enough that a later edit adding a note would breach it without looking wrong. The rotation is
// therefore the same fixed `0, 1, 2, 3` as every other Easy chart, which makes each lane recur once a
// bar, 1600 ms apart, and leaves the floor with 1220 ms of headroom rather than 20.
//
// **Holds.** A hold occupies its lane until `timeMs + durationMs`, and the same-lane gap is measured
// from that end, not from its start (`summarise`'s definition, and `sameLaneFindings`' rule). Each hold
// spans **two beats** (800 ms) in lane 0, so lane 0's next note is the *next bar's* downbeat, 1600 ms
// after the hold began — 800 ms after it ended. A one-beat hold would leave 400 ms, still legal but
// with nothing to spare; the two-beat span is what the measured `minGap 800ms` is.
//
// # What this chart measures (Easy's band, `budget.mjs#BUDGETS`)
//
//   75 notes, 1.70 notes/s over its own span, peak 5 in any 2 s, min same-lane gap 800 ms,
//   max 1 concurrent, holds 5 %, taps 91 %, no slides or flicks, 3 breaks, 89 % of notes on a strong
//   transient, first note 6400 ms, rows a constant 4, offsetMs 0, level 2.
//
// Those are `npm run charts:check -- --partial`'s own numbers for this chart, pasted rather than
// predicted. The planning turn's hand-derived candidates for this shape were 75 notes, 1.70/s, peak 5,
// gap 800 ms, hold 5 %, tap 91 %, strong 89 % — the validator agreed field for field, and where it ever
// does not, the validator is right and this comment is the thing to correct.
//
//   75 notes / 1.70 s⁻¹  inside 1.5–2.6 ✓      peak 5/2 s     inside ≤ 7 ✓
//   minGap 800 ms        inside ≥ 380 ✓        hold 5 %       inside ≤ 15 % ✓
//   tap 91 %             inside ≥ 65 % ✓       slide+flick 0 %  inside ≤ 15 % ✓
//   break 3              inside 2–3 ✓          first 6400 ms  inside ≥ 3000 ✓
//
// **1.70 n/s against a 1.5 floor is the thinnest margin of the four Easy charts**, and it is a fact
// about the count rather than the tempo: 75 notes over a 44.0 s span. Thinning this shape further —
// dropping the outro to one note a bar, say — fails the band, and the fix would be a re-author, never a
// `budget.mjs` edit. The 89 % strong share is the one number that is not 100 %: two break notes land on
// `bass`+`chordPad` and `bass`+`fx` (no strong voice), and six of the eight outro taps land on
// `chordPad`+`hat` or `chordPad` alone as the melody leaves.
//
// The largest gap between two consecutive notes is **3200 ms**, at 32000 → 35200 (the break's own
// spacing). That is not gated by any budget; it is a milestone 9 on-device condition, and 3.2 s is
// short enough not to read as dead air.

/**
 * The chart's own header.
 *
 * `level: 2` is §3.3's Bloom Theory Easy medallion and equals
 * `handoff.ts#SONG_LEVELS['bloom-theory'].easy`; `charts:check` asserts the equality. No
 * `levelSuffix` at level 2 — only `13+` and `12+` carry one.
 */
export const header = {
  songId: 'bloom-theory',
  difficulty: 'easy',
  level: 2,
};

/** `budget.mjs#ROW_POLICY.easy` — one change at `timeMs: 0`, count 4, never a second one. */
export const rows = [{ bar: 0, beatInBar: 0, count: 4 }];

/**
 * The notes, in time order. A (bars 4–11), B (12–19), BREAK (20–25), OUTRO (26–31).
 */
export const notes = [
  /* ---- A: bars 4–11 ---- */

  // bar 4
  { bar: 4, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 4, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 4, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 4, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 5
  { bar: 5, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 5, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 5, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 5, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 6
  { bar: 6, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 7 — the phrase end: a two-beat hold in lane 0 in place of the downbeat tap.
  { bar: 7, beatInBar: 0, lane: 0, type: 'hold', endBar: 7, endBeat: 2 },
  { bar: 7, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 3, type: 'tap' },

  // bar 8
  { bar: 8, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 9
  { bar: 9, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 9, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 10
  { bar: 10, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 10, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 11 — the second phrase end of A.
  { bar: 11, beatInBar: 0, lane: 0, type: 'hold', endBar: 11, endBeat: 2 },
  { bar: 11, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 3, type: 'tap' },

  /* ---- B: bars 12–19 ---- */

  // bar 12
  { bar: 12, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 13
  { bar: 13, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 14
  { bar: 14, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 15 — B's first phrase end.
  { bar: 15, beatInBar: 0, lane: 0, type: 'hold', endBar: 15, endBeat: 2 },
  { bar: 15, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 3, type: 'tap' },

  // bar 16
  { bar: 16, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 17
  { bar: 17, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 18
  { bar: 18, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 19 — B's last bar, held into the break as the drums leave.
  { bar: 19, beatInBar: 0, lane: 0, type: 'hold', endBar: 19, endBeat: 2 },
  { bar: 19, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 3, type: 'tap' },

  /* ---- BREAK: bars 20, 22, 24, one note every other bar on the downbeat ---- */

  { bar: 20, beatInBar: 0, lane: 0, type: 'break' },
  { bar: 22, beatInBar: 0, lane: 0, type: 'break' },
  { bar: 24, beatInBar: 0, lane: 0, type: 'break' },

  /* ---- OUTRO: bars 26, 28, 30, 31, two taps a bar ---- */

  { bar: 26, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 26, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 28, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 28, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 30, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 30, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 31, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 31, beatInBar: 2, lane: 2, type: 'tap' },
];

/** The one export the expander reads. */
export const schedule = { header, rows, notes };
