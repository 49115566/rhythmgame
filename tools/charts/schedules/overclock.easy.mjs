// Overclock — Easy. A hand-authored chart, phase 5, milestone 3.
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
// # v3, on the pattern `neon-skyline.easy.mjs` sets
//
// `lanes` replaces `rows`, every note names a lane **id**, and the chart carries exactly one
// `laneChange` — `LANE_POLICY.easy`'s count. The v2 index → id mapping is `laneSetForCount(4)`'s own
// (`LANE_ORDER.slice(0, 4)`): `0 → upperLeft`, `1 → upperRight`, `2 → lowerLeft`, `3 → lowerRight`. The
// arc opens `left` from `upperLeft` at bar 24, and the outro's beat-2 taps move onto `left` so the
// opened lane is played for the rest of the chart.
//
// # The shape, and why it is this shape
//
// Level 4 — the highest Easy medallion of the four — with the same gesture as its siblings: **one tap
// per beat in the four corners rotating one lane a beat**, a one-bar hold on the downbeat of each
// phrase end, three break notes in the BREAK section, and an outro that thins as the song lands. No
// flicks and no slides. The phase plan allowed "a slide only on Overclock's level 4 if its lead runs
// make one natural"; they do not, on this reasoning: the tier's one arc is the gesture this chart asks
// for, and a level 4 chart that demanded a swipe as well would be the only Easy chart asking for two.
//
// # The two ways this song is not Neon Skyline
//
// **There is no `kick` anywhere in Overclock.** Its voices are bass, chordPad, fx, hat, lead and snare.
// A four-on-the-floor tap shape — the one every other Easy chart uses — is *impossible* to author here,
// and `budget.mjs#ONSET_ATTACK_VOICES` says so in its own comment. What this song does have is a `lead`
// on **every beat of A and B**, so that is what the taps land on: bars 4–23 carry `lead` on all four
// beats in each of the twenty bars (verified, 0 missing), with `snare` on every downbeat and a second
// snare on beat 3 from bar 19 onward, and `bass` underneath. Every one of the 93 notes is therefore on
// a strong transient.
//
// **The beat is 344.83 ms, which is *below* Easy's 380 ms same-lane floor.** 174 BPM is the one tempo in
// the game whose `samplesPerBeat` is not an integer (15206.8966), and its consequence for the chart is
// this: no lane may take two consecutive beats, so the four-corner rotation is not a style choice here
// but the only shape available. Any deviation has to be checked against the floor by hand. It is the
// same reason `neon-skyline.easy.mjs` fixes its rotation, but the margin is different: Neon's beat is
// 357 ms (23 ms short of the floor), Overclock's is 344.83 ms (35 ms short), and Bloom's 400 ms and
// Pixel's 428.57 ms are above it.
//
// # The four grid traps, all measured
//
//   * **Bar 24's downbeat resolves to 33103 ms, before `breakSection.startMs` 33103.447.** A break
//     there fails `breakFindings` — a 0.447 ms miss of exactly the class `chart.test.ts` documents for
//     Neon's 37143 ms. So the break notes begin at bar 25, one bar later than the section boundary
//     suggests. **The arc's head is bar 24's downbeat on purpose**: `breakFindings` governs `break`
//     notes only, a `laneChange` is held to "the instant exists" (`align.mjs`), and A and B are
//     saturated while the outro runs on downbeats — so bar 24 is the last free beat-0 instant inside
//     the chartable window. Do not "fix" this by moving the arc into the break section; there is no
//     free downbeat there, because bars 25, 27 and 29 carry the break markers.
//   * **Bars 33, 34 and 35 have only beats 0 and 1.** Their bars carry two events each — the song is
//     already landing. A four-tap outro through bar 35, or even a two-tap one at beats 0 and 2, is
//     refused by the expander with "that bar's beats are 0, 1." So the outro runs bars 30–32 at beats 0
//     and 2, then bars 33–35 at **beat 0 only**: the shape thins to the downbeat exactly where the song
//     stops supporting anything else. That is also why `left` is played only in bars 30–32: there is no
//     beat 2 to put it on afterwards.
//   * **A is ten bars (4–14) and B is ten (14–24)**, so the phrase holds fall on bars 7, 12, 17 and 22
//     — every five bars, not Neon's every four. Bars 13 and 23 are the unheld bars between phrases.
//   * **Bar 24's own beat 2 is not available to the arc's end.** It exists (33793 ms), but a one-bar
//     arc is the convention this milestone sets; the end resolves to bar 25's downbeat at 34483 ms,
//     which is the break marker's instant — a `break` carries no lane, so nothing collides.
//
// **Holds, and the gap-0 trap.** A hold occupies its lane until `timeMs + durationMs`, and the same-lane
// gap is measured from that end (`summarise`, `sameLaneFindings`). Each hold is **one bar** — 1379 ms,
// inside §4.1's half-a-bar-to-two-bars — so it ends on the next bar's downbeat, and that downbeat is
// the next `upperLeft` tap in the unmodified rotation: gap **0 ms**. Lengthening all four in place and
// touching nothing else was simulated against the committed chart and produces four of those. So each
// hold comes with a **swap in the bar it rings into**: beats 0 and 2 trade lanes, the downbeat vacating
// `upperLeft` for `lowerLeft` and the beat-2 tap taking `upperLeft` back. `upperLeft` then resumes
// 689 ms after the hold ended, which is the `minGap` below — the tightest of the four Easy charts and
// still 309 ms clear of the floor. All four holds need the swap here, unlike Neon's and Bloom's fourth:
// bar 23, the bar bar 22's hold rings into, is a full four-tap bar rather than a break marker.
//
// # What this chart measures (Easy's band, `budget.mjs#BUDGETS`)
//
//   93 notes, 2.17 notes/s over its own span, peak 6 in any 2 s, min same-lane gap 689 ms,
//   max 1 concurrent, holds 4 %, taps 91 %, laneChange 1 %, no flicks, 3 breaks, 100 % of notes on a
//   strong transient, first note 5517 ms, lanes 4, offsetMs 0, level 4.
//
// Those are `npm run charts:check -- --chart overclock.easy`'s own numbers for this chart, pasted
// rather than predicted. The note count is v2's 92 plus exactly one — the arc — and no other note moved
// in time. Where the validator disagrees, the validator is right and this comment is the thing to
// correct.
//
//   93 notes / 2.17 s⁻¹  inside 1.5–2.6 ✓      peak 6/2 s     inside ≤ 7 ✓
//   minGap 689 ms        inside ≥ 380 ✓        hold 4 %       inside ≤ 15 % ✓
//   tap 91 %             inside ≥ 65 % ✓       laneChange 1 % inside 0.7–1.9 % ✓
//   break 3              inside 2–3 ✓          first 5517 ms  inside ≥ 3000 ✓
//
// The 100 % strong share is higher than Neon's 97 % and Bloom's 88 %, because `lead` is a strong voice
// and it is never absent from this song's A and B — not even on the arc's head, which carries `lead`
// alongside `bass` and `chordPad`.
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

/**
 * The opening lane set: the four corners, as ids — §7's set on every tier.
 *
 * Written in `LANE_ORDER` order, which is also the order the expander normalises to (D7).
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order. A (bars 4–13), B (14–23), BREAK + the arc (24–29), OUTRO (30–35).
 *
 * **Overclock has no `kick` at all** — its voices are bass, chordPad, fx, hat, lead, snare — so this
 * chart's taps are on the snare/lead/bass instants rather than on a four-on-the-floor kick. The lead
 * runs on every beat of A and B, which is what makes a one-note-per-beat shape available here.
 */
export const notes = [
  /* ---- A: bars 4–13 ---- */

  // bar 4
  { bar: 4, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 4, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 4, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 4, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 5
  { bar: 5, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 5, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 5, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 5, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 6
  { bar: 6, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 7 — the phrase end: a one-bar hold in upperLeft in place of the downbeat tap.
  { bar: 7, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 8, endBeat: 0 },
  { bar: 7, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 8 — the bar the hold rings into: beats 0 and 2 swap, so the downbeat takes lowerLeft and the
  // beat-2 tap takes upperLeft back 689 ms after the hold ended.
  { bar: 8, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 9
  { bar: 9, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 9, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 10
  { bar: 10, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 11
  { bar: 11, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 12 — A's second phrase end, with the same one-bar span and the same swap in bar 13.
  { bar: 12, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 13, endBeat: 0 },
  { bar: 12, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 13 — the swap for bar 12's hold, and the unheld bar between the phrases.
  { bar: 13, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  /* ---- B: bars 14–23 ---- */

  // bar 14
  { bar: 14, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 15
  { bar: 15, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 16
  { bar: 16, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 17 — B's first phrase end.
  { bar: 17, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 18, endBeat: 0 },
  { bar: 17, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 18 — the swap for bar 17's hold.
  { bar: 18, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 19
  { bar: 19, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 19, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 20
  { bar: 20, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 20, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 20, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 20, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 21
  { bar: 21, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 21, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 21, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 21, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  // bar 22 — B's second phrase end.
  { bar: 22, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 23, endBeat: 0 },
  { bar: 22, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 22, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 22, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 23 — the swap for bar 22's hold, and B's last bar. Bar 24's downbeat resolves to 33103 ms,
  // which is *before* the break section's 33103.447 ms start, so the break notes below begin at bar 25.
  { bar: 23, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 23, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 23, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 23, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  /* ---- BREAK: the chart's one arc, then three break notes ---- */

  // bar 24 — the arc: `left` opens from `upperLeft`, one bar long, head at 33103 ms (65 % through the
  // chart), settling on bar 25's downbeat at 34483 ms. The head is 0.447 ms before the break window
  // opens; that is deliberate and legal, because `breakFindings` governs `break` notes and an arc is
  // held only to "the instant exists". See the header's trap list before moving it.
  { bar: 24, beatInBar: 0, lane: 'upperLeft', type: 'laneChange', toLane: 'left', endBar: 25, endBeat: 0 },

  { bar: 25, beatInBar: 0, lane: 'upperLeft', type: 'break' },
  { bar: 27, beatInBar: 0, lane: 'upperLeft', type: 'break' },
  { bar: 29, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  /* ---- OUTRO: bars 30–32 at beats 0 and 2, then bars 33–35 at beat 0 only ---- */

  // Bars 33–35 carry no beat 2 — the song is already landing — so the shape thins to the downbeat
  // there rather than repeating the two-a-bar figure for three bars it cannot support. The beat-2 tap
  // sits on the lane the arc opened, while that beat exists.
  { bar: 30, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 30, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 31, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 31, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 32, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 32, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 33, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 34, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 35, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
];

/**
 * The one export the expander reads.
 *
 * The three pieces above are named and exported individually so this file reads top-down as a header,
 * a lane set and a note list; this record is what `authoring.mjs` consumes.
 */
export const schedule = { header, lanes, notes };
