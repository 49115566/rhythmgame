// Neon Skyline — Easy. The v3 pattern chart of phase 5, milestone 3.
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
// # v3: lanes are ids, and the chart moves one lane once
//
// This chart is **schema v3** (`chart-format.md` §7). Two things are new against the v2 file this
// replaces, and both are the pattern the other fifteen schedules copy:
//
//   * **`lanes` replaces `rows`.** The header names the opening set as ids, and so does every note:
//     there is no integer lane index anywhere in v3, because a lane index meant "the Nth of however
//     many lanes are live at this instant" and that count no longer exists. The mapping from v2's
//     `0–3` is `laneSetForCount(4)`'s own — `LANE_ORDER.slice(0, 4)` — so the four Easy charts stay
//     the same gesture on different grids rather than four unrelated redesigns:
//     `0 → upperLeft`, `1 → upperRight`, `2 → lowerLeft`, `3 → lowerRight`.
//   * **one `laneChange` arc.** `LANE_POLICY.easy` pins the count at exactly one, and Easy opens on
//     all four corners, so the only change a first arc can make is an **opening**: `upperLeft` is
//     open, `left` is closed, both on the left side, and after it the left side carries three lanes
//     and the right two — inside §4.3's one-to-three per side. It is placed at bar 27 (38571 ms,
//     71 % through) so a first-time player meets the mechanic after the chart's shape is established.
//     The outro's beat-2 taps then move to `left`, so the lane the arc opens is played rather than
//     opened and ignored.
//
// # The shape, and why it is this shape
//
// A level-3 chart is the first thing a first-time tester meets, so the whole chart is one gesture:
// **four-on-the-floor taps on the kick and snare**, four per bar, across sections A and B, a one-bar
// hold on the downbeat of each five-bar phrase end, three break notes in the BREAK section, and one
// opening arc. No flicks, and no slides at all — a slide's `slideDir` is gone from the format, and a
// level 3 chart that demanded a swipe would not be Easy. The one arc is the mechanic's simplest
// statement: one lane opens, and nothing closes.
//
// Measured against the committed `events.json`, not assumed:
//
//   * bars 6–25 carry a `kick` on beats 0 and 2 and a `snare` on beats 1 and 3 in every one of the
//     twenty bars (verified: 0 missing), so the four-on-the-floor shape is available on the whole of A
//     and B and every tap lands on an attack voice;
//   * **A and B carry no long bass note.** Every `bass` event there is one eighth long (7056 samples,
//     160 ms), and the only 1428 ms bass events are in the BREAK at bars 30–31. So the holds below are
//     authored as explicit one-bar spans — `endBar`/`endBeat` resolve to their *own* event — rather
//     than read off a start event's `durationSamples`. This is a correction to the phase plan's prose,
//     which says "holds over the long bass notes at phrase ends"; there is no such note to hold in the
//     sections a chart may open in.
//   * bars 32–35 carry a `kick` on beats 0 and 2, so the outro keeps the same vocabulary at half the
//     density as the song lands;
//   * the BREAK downbeats at bars 26, 28 and 30 resolve to 37143, 40000 and 42857 ms, all inside the
//     break window `[37142.857, 45714.286]`; the arc's head at bar 27 (38571 ms) is inside it too,
//     which is a legal place for an arc — `breakFindings` governs `break` notes only.

// # The two places care is needed, both measured
//
// **Lane recurrence.** The four-on-the-floor notes are 357 ms apart (one beat at 168 BPM), which is
// *below* Easy's 380 ms same-lane floor — so no lane may take two consecutive notes. Lanes run
// `upperLeft, upperRight, lowerLeft, lowerRight` across beats `0, 1, 2, 3` in every bar, which makes
// each lane recur exactly once a bar, 1428 ms apart. That is the whole reason the rotation is fixed
// rather than varied: any deviation has to be checked against the floor by hand.
//
// **Holds, and the gap-0 trap.** A hold occupies its lane until `timeMs + durationMs`, and the gap is
// measured from that end, not from its start. Every hold here is **one bar** — 1429 ms at 168 BPM,
// which is what §4.1's half-a-bar-to-two-bars rule asks for — and a one-bar hold in `upperLeft` ends
// on the next bar's downbeat, which in the v2 rotation is the next `upperLeft` tap: gap **0 ms**.
// Lengthening the v2 holds in place and touching nothing else was simulated against the committed
// charts and produces exactly that, three times on this one. So the re-timing is a **lane
// re-spacing**, not a field edit: in the bar after each hold, beats 0 and 2 swap lanes — the downbeat
// vacates `upperLeft` for `lowerLeft`, and that bar's beat-2 tap takes `upperLeft` back. The hold's
// lane then resumes 714 ms after it ended, which is the `minGap` below and the same value the v2
// chart measured, and every bar still carries four distinct corners.
//
// The fourth hold needs no swap and it is worth saying why: it sits at bar 25 and ends at 37143 ms,
// which is bar 26's downbeat — the break's first marker. A `break` carries no lane, so there is nothing
// to re-space, and `upperLeft`'s next real note is the arc's head at 38571 ms, 1428 ms after the hold
// ended.
//
// # What this chart measures (Easy's band, `budget.mjs#BUDGETS`)
//
//   92 notes, 2.18 notes/s over its own span, peak 6 in any 2 s, min same-lane gap 714 ms,
//   max 1 concurrent, holds 4 %, taps 91 %, laneChange 1 %, no flicks, 3 breaks, 97 % of notes on a
//   strong transient, first note 8571 ms, lanes 4, offsetMs 0, level 3.
//
// Those are `npm run charts:check -- --chart neon-skyline.easy`'s own numbers, pasted rather than
// predicted — the note count rose by exactly one against v2's 91, because the chart gained one arc
// and moved no other note, and the density rose with it. The chart file is the record; this is a
// reading of it.
//
//   92 notes / 2.18 s⁻¹  inside 1.5–2.6 ✓      peak 6/2 s     inside ≤ 7 ✓
//   minGap 714 ms        inside ≥ 380 ✓        hold 4 %       inside ≤ 15 % ✓
//   tap 91 %             inside ≥ 65 % ✓       laneChange 1 % inside 0.7–1.9 % ✓
//   break 3              inside 2–3 ✓          first 8571 ms  inside ≥ 3000 ✓
//
// The largest gap between two consecutive notes is **2857 ms**, at 40000 → 42857 and again at
// 42857 → 45714 (the break's bar spacing). The arc at 38571 splits what would have been the first such
// pair — 37143 → 38571 → 40000, two 1428 ms gaps instead of one 2857 ms one — which is why the two
// longest gaps are the last two. Not gated by any budget: it is a milestone 9 on-device condition, and
// 2.9 s is short enough that the break still reads as a held moment rather than a stop.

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
 * The opening lane set: the four corners, as ids.
 *
 * `project-description.md` §7 makes the four corners the opening set on **every** tier, and v3 has no
 * row timeline to widen or narrow it — the fifth and sixth lanes are reachable only by an authored
 * opening arc. That is why this is an array of ids and not the v2 `rows` change list: there is no
 * change to declare, only a set.
 *
 * Written in `LANE_ORDER` order (`upperLeft, upperRight, lowerLeft, lowerRight`), which is also the
 * order the expander normalises to (D7) — so this file reads the same as the JSON it produces.
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order.
 *
 * Grouped by section so the shape is legible: A (bars 6–15), B (16–25), BREAK + the arc (26–31),
 * OUTRO (32–35). Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and
 * on the `laneChange` — which is this file's form of a sustain: the end is its own grid position,
 * resolved to its own event.
 *
 * A `break` carries a `lane` because the format requires one on every note and ignores it on a break
 * (`chart.ts`); it is drawn at the playfield centre and occupies no lane.
 */
export const notes = [
  /* ---- A: bars 6–15, four four-on-the-floor taps a bar, the four corners ---- */

  // bar 6
  { bar: 6, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 7
  { bar: 7, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 8
  { bar: 8, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 9 — the end of A's first five-bar phrase: a one-bar hold in upperLeft instead of a tap, so
  // the phrase lands on a sustain. It rings until bar 10's downbeat, which is why bar 10's first two
  // beats swap lanes below.
  { bar: 9, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 10, endBeat: 0 },
  { bar: 9, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 9, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 10 — the bar the hold rings into. Beats 0 and 2 swap lanes: the downbeat takes lowerLeft and
  // the beat-2 tap takes upperLeft back, 714 ms after the hold ended. Without this the downbeat would
  // land on the hold's own end instant and measure a 0 ms gap.
  { bar: 10, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 10, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 11
  { bar: 11, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 12
  { bar: 12, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 13
  { bar: 13, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 14
  { bar: 14, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 15 — A's last bar, and the phrase's second hold. Same one-bar span, same lane, same reason,
  // and the same swap in bar 16.
  { bar: 15, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 16, endBeat: 0 },
  { bar: 15, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  /* ---- B: bars 16–25, the same shape a step up in brightness ---- */

  // bar 16 — bar 15's hold rings into this downbeat, so beats 0 and 2 swap as in bar 10.
  { bar: 16, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 17
  { bar: 17, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 18
  { bar: 18, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 19 — B's first phrase end, as bar 9.
  { bar: 19, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 20, endBeat: 0 },
  { bar: 19, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 20 — the swap again, for bar 19's hold.
  { bar: 20, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 20, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 20, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 20, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 21
  { bar: 21, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 21, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 21, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 21, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 22
  { bar: 22, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 22, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 22, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 22, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 23
  { bar: 23, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 23, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 23, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 23, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 24
  { bar: 24, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 24, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 24, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 24, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 25 — the last bar of B, held into the break. The song drops to bass and hats at bar 26, so the
  // hold is the seam: it rings as the drums leave. No swap is needed after it, because bar 26's only
  // note is a break marker, which carries no lane.
  { bar: 25, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 26, endBeat: 0 },
  { bar: 25, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 25, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 25, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  /* ---- BREAK: three break notes, and the chart's one arc ---- */

  // The break is the song's breath: bars 26–29 are bass only and 30–31 add hats back. One note every
  // other bar keeps it a held moment rather than a section with a rhythm of its own. Three is inside
  // Easy's 2–3 band, and all three resolve inside the declared break window.
  { bar: 26, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 27 — the arc. One bar long, opening `left` from `upperLeft`: both on the left side, both legal
  // endpoints, and the head instant is free (between the break markers at bars 26 and 28). 71 % through
  // the chart, which is the placement convention for a tier's first arc — late enough that the shape
  // has been established, early enough that the opened lane is played again.
  { bar: 27, beatInBar: 0, lane: 'upperLeft', type: 'laneChange', toLane: 'left', endBar: 28, endBeat: 0 },

  { bar: 28, beatInBar: 0, lane: 'upperLeft', type: 'break' },
  { bar: 30, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  /* ---- OUTRO: bars 32–35, half the density as the song lands ---- */

  // Two taps a bar on the kick: the downbeat on `upperLeft`, and the beat-2 tap on the lane the arc
  // opened, so the fifth lane is played for the rest of the chart rather than opened and ignored.
  { bar: 32, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 32, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 33, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 33, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 34, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 34, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 35, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 35, beatInBar: 2, lane: 'left', type: 'tap' },
];

/**
 * The one export the expander reads.
 *
 * The three pieces above are named and exported individually so this file reads top-down as a header,
 * a lane set and a note list; this record is what `authoring.mjs` consumes.
 */
export const schedule = { header, lanes, notes };
