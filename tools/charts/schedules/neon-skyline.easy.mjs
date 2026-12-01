// Neon Skyline — Easy. The first hand-authored chart of phase 5, milestone 3.
//
//   npm run charts:expand          # → lyra/charts/neon-skyline/neon-skyline.easy.json
//   npm run charts:expand:check    # re-derive and byte-compare
//
// # What this file is
//
// A **schedule**: grid positions, lanes and note types, written by hand. Every decision about which
// beats carry notes, in which lane and as which type is below, in a file a person reads in one sitting.
// `tools/charts/authoring.mjs` is the formatter that turns it into the shipped JSON, and it decides
// nothing — it resolves each `(bar, beatInBar)` to the event the synth wrote at that position, takes
// `round(sample / 44.1)` for the time, and serialises. So a change here is a change to the chart, and a
// change to the JSON alone fails `charts:expand:check`.
//
// # The shape, and why it is this shape
//
// A level-3 chart is the first thing a first-time tester meets, so the whole chart is one gesture:
// **four-on-the-floor taps on the kick and snare**, four per bar, across sections A and B, with a hold
// on the downbeat of each five-bar phrase end and three break notes in the BREAK section. No slides and
// no flicks — `slideFlickShareMax` is a ceiling at this tier and 0 is comfortably under it, and a level
// 3 chart that demanded a swipe would not be Easy.
//
// Measured against the committed `events.json`, not assumed:
//
//   * bars 6–25 carry a `kick` on beats 0 and 2 and a `snare` on beats 1 and 3 in every one of the
//     twenty bars (verified: 0 missing), so the four-on-the-floor shape is available on the whole of A
//     and B and every tap lands on an attack voice;
//   * **A and B carry no long bass note.** Every `bass` event there is one eighth long (7056 samples,
//     160 ms), and the only 1428 ms bass events are in the BREAK at bars 30–31. So the holds below are
//     authored as explicit two-beat spans — `endBar`/`endBeat` resolve to their *own* event — rather
//     than read off a start event's `durationSamples`. This is a correction to the phase plan's prose,
//     which says "holds over the long bass notes at phrase ends"; there is no such note to hold in the
//     sections a chart may open in.
//   * bars 32–35 carry a `kick` on beats 0 and 2, so the outro keeps the same vocabulary at half the
//     density as the song lands;
//   * the BREAK downbeats at bars 26, 28 and 30 resolve to 37143, 40000 and 42857 ms, all inside the
//     break window `[37142.857, 45714.286]`.
//
// # The two places care is needed, both measured
//
// **Lane recurrence.** The four-on-the-floor notes are 357 ms apart (one beat at 168 BPM), which is
// *below* Easy's 380 ms same-lane floor — so no lane may take two consecutive notes. Lanes run
// `0, 1, 2, 3` across beats `0, 1, 2, 3` in every bar, which makes each lane recur exactly once a bar,
// 1428 ms apart. That is the whole reason the rotation is fixed rather than varied: any deviation has
// to be checked against the floor by hand.
//
// **Holds.** A hold occupies its lane until `timeMs + durationMs`, and the gap is measured from that
// end, not from its start. Both of the mistakes available here produce legal JSON that fails the
// validator: a hold whose lane is reused at its own end instant measures 0 ms, and a one-beat hold on
// a bar whose beat-2 tap shares its lane measures 357 ms. So each hold spans **two beats** (714 ms) in
// lane 0, and lane 0's next note is the *next bar's* downbeat, 1428 ms after the hold began — 714 ms
// after it ended, comfortably clear of the floor.
//
// # What this chart measures (Easy's band, `budget.mjs#BUDGETS`)
//
//   91 notes, 2.16 notes/s over its own span, peak 6 in any 2 s, min same-lane gap 714 ms,
//   max 1 concurrent, holds 4 %, taps 92 %, no slides or flicks, 3 breaks, 98 % of notes on a strong
//   transient, first note 8571 ms, rows a constant 4, offsetMs 0, level 3.
//
// Those are `npm run charts:check -- --chart neon-skyline.easy`'s own numbers, pasted rather than
// predicted — an earlier draft of this comment guessed 87–91 notes and `max 2 concurrent`, and the
// validator said 91 and 1. The chart file is the record; this is a reading of it.
//
//   91 notes / 2.16 s⁻¹  inside 1.5–2.6 ✓      peak 6/2 s     inside ≤ 7 ✓
//   minGap 714 ms        inside ≥ 380 ✓        hold 4 %       inside ≤ 15 % ✓
//   tap 92 %             inside ≥ 65 % ✓       slide+flick 0 %  inside ≤ 15 % ✓
//   break 3              inside 2–3 ✓          first 8571 ms  inside ≥ 3000 ✓

/**
 * The chart's own header.
 *
 * `level: 3` is `project-description.md` §3.3's Neon Skyline Easy medallion and equals
 * `handoff.ts#SONG_LEVELS['neon-skyline'].easy` — `charts:check` asserts that equality, so §3.3 stays a
 * checked fact rather than a table two files agree about by luck. There is no `levelSuffix` at level 3;
 * only `13+` and `12+` carry one.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`, because a chart that disagreed with the audio it plays
 * would be a judgement bug on the phone rather than a finding.
 */
export const header = {
  songId: 'neon-skyline',
  difficulty: 'easy',
  level: 3,
};

/**
 * The row timeline: one change at `timeMs: 0`, count 4, and never a second one.
 *
 * That is `budget.mjs#ROW_POLICY.easy` — a **constant** timeline pinned to the four corner lanes — and
 * it means the chart never asks for a swipe. Starting the run *in* a count is free: `session.start`
 * seeds the opening count as claimed, so a constant timeline demands no gesture at all. It is written
 * as `{bar: 0, beatInBar: 0}` rather than a time because every time in this file comes from an event,
 * and bar 0's downbeat resolves to sample 0 → `timeMs: 0`, which is where `chart.ts#parseRows` requires
 * a non-empty timeline to open.
 */
export const rows = [{ bar: 0, beatInBar: 0, count: 4 }];

/**
 * The notes, in time order.
 *
 * Grouped by section so the shape is legible: A (bars 6–15), B (16–25), BREAK (26–31), OUTRO (32–35).
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold — which is this
 * file's form of a sustain: the end is its own grid position, resolved to its own event.
 *
 * A `break` carries a `lane` because the format requires one on every note and ignores it on a break
 * (`chart.ts`); it is drawn at the playfield centre and occupies no lane.
 */
export const notes = [
  /* ---- A: bars 6–15, four four-on-the-floor taps a bar, lanes 0–3 ---- */

  // bar 6
  { bar: 6, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 7
  { bar: 7, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 8
  { bar: 8, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 3, type: 'tap' },

  // bar 9 — the end of A's first five-bar phrase: a two-beat hold in lane 0 instead of a tap, so the
  // phrase lands on a sustain. Lane 0 is not touched again until bar 10's downbeat, 714 ms after this
  // hold ends.
  { bar: 9, beatInBar: 0, lane: 0, type: 'hold', endBar: 9, endBeat: 2 },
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

  // bar 15 — A's last bar, and the phrase's second hold. Same span, same lane, same reason.
  { bar: 15, beatInBar: 0, lane: 0, type: 'hold', endBar: 15, endBeat: 2 },
  { bar: 15, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 3, type: 'tap' },

  /* ---- B: bars 16–25, the same shape a step up in brightness ---- */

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

  // bar 19 — B's first phrase end, as bar 9.
  { bar: 19, beatInBar: 0, lane: 0, type: 'hold', endBar: 19, endBeat: 2 },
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
  // bar 22
  { bar: 22, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 22, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 22, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 22, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 23
  { bar: 23, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 23, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 23, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 23, beatInBar: 3, lane: 3, type: 'tap' },
  // bar 24
  { bar: 24, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 24, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 24, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 24, beatInBar: 3, lane: 3, type: 'tap' },

  // bar 25 — the last bar of B, held into the break. The song drops to bass and hats at bar 26, so the
  // hold is the seam: it rings as the drums leave.
  { bar: 25, beatInBar: 0, lane: 0, type: 'hold', endBar: 25, endBeat: 2 },
  { bar: 25, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 25, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 25, beatInBar: 3, lane: 3, type: 'tap' },

  /* ---- BREAK: three notes, one every other bar, on the downbeat ---- */

  // The break is the song's breath: bars 26–29 are bass only and 30–31 add hats back. One note every
  // other bar keeps it a held moment rather than a section with a rhythm of its own. Three is inside
  // Easy's 2–3 band, and all three resolve inside the declared break window.
  { bar: 26, beatInBar: 0, lane: 0, type: 'break' },
  { bar: 28, beatInBar: 0, lane: 0, type: 'break' },
  { bar: 30, beatInBar: 0, lane: 0, type: 'break' },

  /* ---- OUTRO: bars 32–35, half the density as the song lands ---- */

  // Two taps a bar on the kick, in the outer pair of the four corner lanes. The chart thins rather
  // than stopping dead, which is the same reading the outro's arrangement takes.
  { bar: 32, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 32, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 33, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 33, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 34, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 34, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 35, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 35, beatInBar: 2, lane: 2, type: 'tap' },
];

/**
 * The one export the expander reads.
 *
 * The three pieces above are named and exported individually so this file reads top-down as a header,
 * a timeline and a note list; this record is what `authoring.mjs` consumes.
 */
export const schedule = { header, rows, notes };
