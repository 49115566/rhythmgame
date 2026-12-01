// Overclock — Normal. A hand-authored chart, phase 5, milestone 5.
//
//   npm run charts:expand          # → lyra/charts/overclock/overclock.normal.json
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
// Level 8 — the highest Normal medallion of the four — and the same vocabulary as its siblings: six
// slots a bar with slides and inward flicks on the phrase markers, one-beat holds on phrase-end
// downbeats, three break notes, and an outro that thins as the song lands.
//
// **Density is not the constraint on this song; the outro is.** Overclock is 174 BPM with a 16th-note
// `lead` arpeggio running through all of A and B — 433 distinct attack instants, a 9.81 notes/s ceiling,
// the richest supply of the four songs. Six slots a bar is comfortably inside the band at 3.09 notes/s,
// and a seventh would fit the music; it is not authored because `peakIn2s` is already exactly at the
// tier's ceiling of 10 and the four Normal charts share one shape.
//
// **One lane per slot, rotating `0, 1, 2, 3, 0, 1`.** At 174 BPM a beat is 344.83 ms and a half-beat is
// 172 ms — both below Normal's 300 ms same-lane floor. Both recurring lanes are used at beats `0` and
// `2.5`, so lane 0's wrap to the next bar's downbeat is 1.5 beats — **517 ms**, the `minGap` below —
// while lane 1 takes beats `1` and `3`, two beats (689 ms) apart. Lanes 2 and 3 appear once a bar each
// (1379 ms).
//
// # The four ways this song is not Neon Skyline, all measured
//
// **There is no `kick` anywhere in Overclock.** Its voices are bass, chordPad, fx, hat, lead and snare —
// `budget.mjs#ONSET_ATTACK_VOICES` says so in its own comment. Every tap here lands on the `lead` or
// `snare` that runs through A and B, which is why the strong share below is **100 %**, the highest of the
// four Normal charts.
//
// **Bars 24–27 carry only beats 0 and 2.** The bar is otherwise empty — this is what the song's break
// looks like: a held lead note over a two-beat pulse, not a drumless silence. The A/B figure stops at bar
// 23 because bar 24 has no beat 1, 1.5, 2.5 or 3 for it to land on.
//
// **Bar 24's downbeat resolves to 33103 ms, before `breakSection.startMs` 33103.447.** A break marker
// there would fail `breakFindings` by 0.447 ms — the same class of miss `chart.test.ts` documents for
// Neon's 37143 ms, and the reason `overclock.easy.mjs` puts its breaks at 25/27/29. This chart copies
// that measured choice rather than re-deriving it.
//
// **Bars 33–35 have no beat 2** — their beats are `0, 0.25…1.75, 2.5, 3.5`, so the song's own grid drops
// the on-beat accent and keeps the off-beat. An outro figure at beats `{0, 2}` through bar 35 would be
// refused by the expander with "that bar's beats are 0, 0.25, 0.5, … 2.5, 3.5". So the outro runs bars
// 30–32 at beats 0 and 2, then bars 33–35 at **beats 0 and 2.5** — and `snare` sits on 2.5 there, so the
// second note of each of the last three bars is a legal attack instant rather than a note on nothing.
//
// # What this chart measures (Normal's band, `budget.mjs#BUDGETS`)
//
//   135 notes, 3.09 notes/s over its own span, peak 10 in any 2 s, min same-lane gap 517 ms,
//   max 1 concurrent, holds 3 %, taps 92 %, slides+flicks 3 %, 3 breaks, 100 % of notes on a strong
//   transient, first note 5517 ms, rows a constant 4, offsetMs 0, level 8.
//
// Those are `npm run charts:check -- --chart overclock.normal`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   135 notes / 3.09 s⁻¹  inside 2.6–3.6 ✓      peak 10/2 s    inside ≤ 10 ✓
//   minGap 517 ms         inside ≥ 300 ✓        hold 3 %       inside ≤ 20 % ✓
//   tap 92 %              inside ≥ 55 % ✓       slide+flick 3 % inside ≤ 25 % ✓
//   break 3               inside 2–4 ✓          first 5517 ms  inside ≥ 3000 ✓
//
// **The Easy→Normal step this chart exists to show**, measured off the same report:
//   density   easy 2.15/s  <  normal 3.09/s ✓
//   minGap    easy 689 ms  >  normal 517 ms ✓
//
// The first note at 5517 ms is the earliest of the four Normal charts, because Overclock's intro is the
// shortest (four bars at 174 BPM is 5.5 s). It clears the 3000 ms countdown floor with 2.5 s to spare.
//
// **The holds at one beat are what keep the tier's step visible.** In lane 0 the next note after a
// phrase-end hold is the same bar's beat 2.5, so the measured gap is 1.5 beats — 517 ms. A two-beat hold
// here would measure 172 ms and be refused, which is the tightest such margin of the four songs at this
// tempo and the reason the span is stated as a number rather than as "a hold".

/**
 * The chart's own header.
 *
 * `level: 8` is `project-description.md` §3.3's Overclock Normal medallion and equals
 * `handoff.ts#SONG_LEVELS['overclock'].normal`; `charts:check` asserts the equality. No `levelSuffix` at
 * level 8.
 */
export const header = {
  songId: 'overclock',
  difficulty: 'normal',
  level: 8,
};

/** `budget.mjs#ROW_POLICY.normal` — one change at `timeMs: 0`, count 4, never a second one. */
export const rows = [{ bar: 0, beatInBar: 0, count: 4 }];

/**
 * The notes, in time order. A (bars 4–13), B (14–23), BREAK (24–29), OUTRO (30–35).
 *
 * **Overclock has no `kick` at all**, so this chart's taps land on the `lead`/`snare` instants rather
 * than on a four-on-the-floor kick. Bar 24 is left without notes of its own: its downbeat is before the
 * break section and its only other event is the beat 2 `lead`, which the break markers below step over.
 */
export const notes = [
  /* ---- A: bars 4–13, six slots a bar, lanes 0, 1, 2, 3, 0, 1 ---- */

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
  { bar: 6, beatInBar: 1.5, lane: 2, type: 'tap' },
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
  { bar: 9, beatInBar: 3, lane: 1, type: 'slide', slideDir: 'inward' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 12
  { bar: 12, beatInBar: 0, lane: 0, type: 'hold', endBar: 12, endBeat: 1 },
  { bar: 12, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 3, type: 'flick' },
  { bar: 12, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 13
  { bar: 13, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 13, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 1, type: 'tap' },

  /* ---- B: bars 14–23, the same figure a step up in brightness ---- */

  // bar 14
  { bar: 14, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 14, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 15
  { bar: 15, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 3, type: 'tap' },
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
  { bar: 17, beatInBar: 0, lane: 0, type: 'hold', endBar: 17, endBeat: 1 },
  { bar: 17, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 17, beatInBar: 1.5, lane: 2, type: 'slide', slideDir: 'outward' },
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
  { bar: 19, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 19, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 20
  { bar: 20, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 20, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 20, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 20, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 20, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 20, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 21
  { bar: 21, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 21, beatInBar: 1, lane: 1, type: 'flick' },
  { bar: 21, beatInBar: 1.5, lane: 2, type: 'tap' },
  { bar: 21, beatInBar: 2, lane: 3, type: 'tap' },
  { bar: 21, beatInBar: 2.5, lane: 0, type: 'tap' },
  { bar: 21, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 0, type: 'hold', endBar: 22, endBeat: 1 },
  { bar: 22, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 22, beatInBar: 1.5, lane: 2, type: 'tap' },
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

  /* ---- BREAK: bars 25, 27, 29 — bar 24's downbeat is before the section, so the break starts at 25 ---- */

  // bar 25
  { bar: 25, beatInBar: 0, lane: 0, type: 'break' },

  // bar 27
  { bar: 27, beatInBar: 0, lane: 0, type: 'break' },

  // bar 29
  { bar: 29, beatInBar: 0, lane: 0, type: 'break' },

  /* ---- OUTRO: bars 30–32 at beats 0 and 2, then bars 33–35 at beats 0 and 2.5 ---- */

  // bar 30
  { bar: 30, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 30, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 31
  { bar: 31, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 31, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 32
  { bar: 32, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 32, beatInBar: 2, lane: 2, type: 'tap' },

  // bar 33
  { bar: 33, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 33, beatInBar: 2.5, lane: 2, type: 'tap' },

  // bar 34
  { bar: 34, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 34, beatInBar: 2.5, lane: 2, type: 'tap' },

  // bar 35
  { bar: 35, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 35, beatInBar: 2.5, lane: 2, type: 'tap' },
];

/** The one export the expander reads. */
export const schedule = { header, rows, notes };
