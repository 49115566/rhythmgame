// Overclock — Easy. A hand-authored chart, phase 5, milestone 4.
//
//   npm run charts:expand          # → lyra/charts/overclock/overclock.easy.json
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
// Level 4 — the highest Easy medallion of the four — with the same gesture as its siblings: **one tap
// per beat in lanes 0–3 rotating one lane a beat**, a two-beat hold on the downbeat of each phrase end,
// three break notes in the BREAK section, and an outro that thins as the song lands. No slides and no
// flicks. The phase plan allowed "a slide only on Overclock's level 4 if its lead runs make one
// natural"; they do not, on this reasoning: `slideFlickShareMax` is a ceiling rather than a quota, 0 is
// legal at every tier, and milestone 5 is where slides and inward flicks become the tier's vocabulary by
// design. Introducing the gesture one tier early would make the first chart a tester meets ask for a
// swipe that no other Easy chart asks for.
//
// # The two ways this song is not Neon Skyline
//
// **There is no `kick` anywhere in Overclock.** Its voices are bass, chordPad, fx, hat, lead and snare.
// A four-on-the-floor tap shape — the one every other Easy chart uses — is *impossible* to author here,
// and `budget.mjs#ONSET_ATTACK_VOICES` says so in its own comment. What this song does have is a `lead`
// on **every beat of A and B**, so that is what the taps land on: bars 4–23 carry `lead` on all four
// beats in each of the twenty bars (verified, 0 missing), with `snare` on every downbeat and a second
// snare on beat 3 from bar 19 onward, and `bass` underneath. Every one of the 92 notes is therefore on
// a strong transient, which is the 100 % below — higher than Neon Skyline's 98 % and Bloom's 89 %,
// because `lead` is a strong voice and it is never absent from this song's A and B.
//
// **The beat is 344.83 ms, which is *below* Easy's 380 ms same-lane floor.** 174 BPM is the one tempo in
// the game whose `samplesPerBeat` is not an integer (15206.8966), and its consequence for the chart is
// this: no lane may take two consecutive beats, so the rotation `0, 1, 2, 3` is not a style choice here
// but the only shape available. Any deviation has to be checked against the floor by hand. It is the
// same reason `neon-skyline.easy.mjs` fixes its rotation, but the margin is different: Neon's beat is
// 357 ms (23 ms short of the floor), Overclock's is 344.83 ms (35 ms short), and Bloom's 400 ms and
// Pixel's 428.57 ms are above it.
//
// # The three grid traps, all measured
//
//   * **Bar 24's downbeat resolves to 33103 ms, before `breakSection.startMs` 33103.447.** A break
//     there fails `breakFindings` — a 0.447 ms miss of exactly the class `chart.test.ts` documents for
//     Neon's 37143 ms. So the break notes begin at bar 25, one bar later than the section boundary
//     suggests, and bar 24's two events go unused.
//   * **Bars 33, 34 and 35 have only beats 0 and 1.** Their bars carry two events each — the song is
//     already landing. A four-tap outro through bar 35, or even a two-tap one at beats 0 and 2, is
//     refused by the expander with "that bar's beats are 0, 1." So the outro runs bars 30–32 at beats 0
//     and 2, then bars 33–35 at **beat 0 only**: the shape thins to the downbeat exactly where the song
//     stops supporting anything else.
//   * **A is ten bars (4–14) and B is ten (14–24)**, so the phrase holds fall on bars 7, 12, 17 and 22
//     — every five bars, not Neon's every four. Bars 13 and 23 are the unheld bars between phrases.
//
// **Holds.** A hold occupies its lane until `timeMs + durationMs`, and the same-lane gap is measured
// from that end (`summarise`, `sameLaneFindings`). Each hold spans two beats — 690 ms at this tempo —
// in lane 0, so lane 0's next note is the next bar's downbeat, 1379 ms after the hold began: **689 ms
// after it ended**, which is the `minGap` below. That is the tightest `minGap` of the four Easy charts
// and still 309 ms clear of the floor; the constraint is the hold's own length, not the rotation.
//
// # What this chart measures (Easy's band, `budget.mjs#BUDGETS`)
//
//   92 notes, 2.15 notes/s over its own span, peak 6 in any 2 s, min same-lane gap 689 ms,
//   max 1 concurrent, holds 4 %, taps 92 %, no slides or flicks, 3 breaks, 100 % of notes on a strong
//   transient, first note 5517 ms, rows a constant 4, offsetMs 0, level 4.
//
// Those are `npm run charts:check -- --partial`'s own numbers for this chart, pasted rather than
// predicted; the planning turn's hand-derived candidates for the same shape agreed field for field.
// Where the two ever disagree the validator is right and this comment is what gets corrected.
//
//   92 notes / 2.15 s⁻¹  inside 1.5–2.6 ✓      peak 6/2 s     inside ≤ 7 ✓
//   minGap 689 ms        inside ≥ 380 ✓        hold 4 %       inside ≤ 15 % ✓
//   tap 92 %             inside ≥ 65 % ✓       slide+flick 0 %  inside ≤ 15 % ✓
//   break 3              inside 2–3 ✓          first 5517 ms  inside ≥ 3000 ✓
//
// The first note at 5517 ms is the earliest of the four Easy charts, because Overclock's intro is the
// shortest (four bars at 174 BPM is 5.5 s). It clears the 3000 ms countdown floor with 2.5 s to spare.
//
// The largest gap between two consecutive notes is **2759 ms**, at 37241 → 40000 (two bars of break,
// this song's bars being the shortest of the four). No budget gates that number; it is a milestone 9
// on-device condition, and 2.76 s is the shortest of the four songs' — the break never reads as a stop.

/**
 * The chart's own header.
 *
 * `level: 4` is §3.3's Overclock Easy medallion and equals
 * `handoff.ts#SONG_LEVELS['overclock'].easy`; `charts:check` asserts the equality. No
 * `levelSuffix` at level 4.
 */
export const header = {
  songId: 'overclock',
  difficulty: 'easy',
  level: 4,
};

/** `budget.mjs#ROW_POLICY.easy` — one change at `timeMs: 0`, count 4, never a second one. */
export const rows = [{ bar: 0, beatInBar: 0, count: 4 }];

/**
 * The notes, in time order. A (bars 4–13), B (14–23), BREAK (24–29), OUTRO (30–35).
 *
 * **Overclock has no `kick` at all** — its voices are bass, chordPad, fx, hat, lead, snare — so this
 * chart's taps are on the snare/lead/bass instants rather than on a four-on-the-floor kick. The lead
 * runs on every beat of A and B, which is what makes a one-note-per-beat shape available here.
 */
export const notes = [
  /* ---- A: bars 4–13 ---- */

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
  // bar 11
  { bar: 11, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 12 — A's second phrase end.
  { bar: 12, beatInBar: 0, lane: 0, type: 'hold', endBar: 12, endBeat: 2 },
  { bar: 12, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 3, type: 'tap' },

  // bar 13
  { bar: 13, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 3, type: 'tap' },

  /* ---- B: bars 14–23 ---- */

  // bar 14
  { bar: 14, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 15
  { bar: 15, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 16
  { bar: 16, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 17 — B's first phrase end.
  { bar: 17, beatInBar: 0, lane: 0, type: 'hold', endBar: 17, endBeat: 2 },
  { bar: 17, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 3, type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 19
  { bar: 19, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 19, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 20
  { bar: 20, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 20, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 20, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 20, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 21
  { bar: 21, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 21, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 21, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 21, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 22 — B's second phrase end.
  { bar: 22, beatInBar: 0, lane: 0, type: 'hold', endBar: 22, endBeat: 2 },
  { bar: 22, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 22, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 22, beatInBar: 3, lane: 3, type: 'tap' },

  // bar 23 — B's last bar. Bar 24's downbeat resolves to 33103 ms, which is *before* the break
  // section's 33103.447 ms start, so the break notes below begin at bar 25.
  { bar: 23, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 23, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 23, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 23, beatInBar: 3, lane: 3, type: 'tap' },

  /* ---- BREAK: bars 25, 27, 29, one note every other bar on the downbeat ---- */

  { bar: 25, beatInBar: 0, lane: 0, type: 'break' },
  { bar: 27, beatInBar: 0, lane: 0, type: 'break' },
  { bar: 29, beatInBar: 0, lane: 0, type: 'break' },

  /* ---- OUTRO: bars 30–32 at beats 0 and 2, then bars 33–35 at beat 0 only ---- */

  // Bars 33–35 carry no beats 2 or 3 — the song is already landing — so the shape thins to the
  // downbeat there rather than repeating the two-a-bar figure for three bars it cannot support.
  { bar: 30, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 30, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 31, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 31, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 32, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 32, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 33, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 34, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 35, beatInBar: 0, lane: 0, type: 'tap' },
];

/** The one export the expander reads. */
export const schedule = { header, rows, notes };
