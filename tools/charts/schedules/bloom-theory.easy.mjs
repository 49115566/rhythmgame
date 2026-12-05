// Bloom Theory — Easy. A hand-authored chart, phase 5, milestone 3.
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
// # v3, on the pattern `neon-skyline.easy.mjs` sets
//
// `lanes` replaces `rows`, every note names a lane **id** rather than an index, and the chart carries
// exactly one `laneChange` — `LANE_POLICY.easy`'s count. The v2 index → id mapping is
// `laneSetForCount(4)`'s own (`LANE_ORDER.slice(0, 4)`): `0 → upperLeft`, `1 → upperRight`,
// `2 → lowerLeft`, `3 → lowerRight`. The arc opens `left` from `upperLeft` at bar 21, and the outro's
// beat-2 taps move onto `left` so the opened lane is played for the rest of the chart.
//
// # The shape, and why it is this shape
//
// Level 2, and the first of the four Easy charts' siblings: the whole chart is one gesture, **one tap
// per beat in the four corners rotating one lane a beat**, across A and B, with a one-bar hold on the
// downbeat of each four-bar phrase end, three break notes in the BREAK section, and a half-density
// outro. No flicks and no slides: a level 2 chart that demanded a swipe would not be Easy.
//
// What differs from Neon Skyline is the grid, and it is measured against the committed `events.json`
// rather than assumed:
//
//   * Bloom is 150 BPM, so a beat is 400 ms and a bar is 1600 ms — versus Neon's 357 ms and 1428 ms.
//     Everything below is a consequence of that: the same beat-rotation is 43 ms looser here, and the
//     holds are 1600 ms rather than 1429.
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
//   * **bar 21 is the arc's head.** Bars 20–23 each carry a single downbeat (32000, 33600, 35200,
//     36800 ms), so the break window offers four bar-0 instants and three of them — 32000, 35200 and
//     38400 — carry the break markers below. The two that remain are 33600 (bar 21) and 36800 (bar 23).
//     Bar 21 is the one chosen: 62 % through the chart, which is the two-thirds placement convention,
//     and it leaves bar 23's downbeat free as the last empty instant before the outro. Either is legal —
//     `breakFindings` governs `break` notes only, and an arc is held to "the instant exists".
//
// # The two places care is needed, both measured
//
// **Lane recurrence.** One beat is 400 ms, which is above Easy's 380 ms same-lane floor by 20 ms — so
// a lane *could* legally take two consecutive beats here, and that is exactly the trap: the margin is
// small enough that a later edit adding a note would breach it without looking wrong. The rotation is
// therefore the same fixed four-corner one as every other Easy chart, which makes each lane recur once
// a bar, 1600 ms apart, and leaves the floor with 1220 ms of headroom rather than 20.
//
// **Holds, and the gap-0 trap — and how phase 1's milestone 2 cleared it.** A hold occupies its lane
// until `timeMs + durationMs`, and the same-lane gap is measured from that end (`summarise`'s
// definition, and `sameLaneFindings`' rule). Each hold is **half a bar** — 800 ms, §4.1's *lower*
// bound — so it settles on beat 2 of its own bar rather than ringing into the next bar's downbeat.
// §8.4(b) records that all 63 committed holds were exactly one bar and that the band's lower half had
// never been used; these four are the first, and shortening is what this milestone exists to do.
//
// The mechanism is worth stating exactly, because it is the same shape on all four Easy charts. A hold
// bar carries three taps that matter: the ones at beats 1 and 2 and the next bar's downbeat. At **one
// bar** the hold swallows beat 2 — a note inside a ringing hold in its own lane — and ends on the next
// downbeat, gap **0 ms**. Shortening to **half a bar** fixes the downbeat (800 ms of clear air) and
// turns the beat-2 tap into a gap-0 violation instead, because it now lands exactly as the hold
// settles. So shortening alone is never sufficient: the beat-2 tap has to move, and the two levers
// this phase allows are re-siding it on the same instant or shortening further (impossible — half a bar
// is the floor).
//
// On Bloom at 150 BPM it is re-siding, and the margin is 20 ms. Each hold's beat-2 tap
// (`lowerLeft` → `upperRight`) has right-hand neighbours at beats 1 and 3 of its own bar, 400 ms away
// on either side: 400 − 380 = **20 ms** of headroom. That is the thinnest arithmetic in this
// milestone and it is a property of the beat rather than of a choice — at 400 ms a beat can carry
// exactly the one right-hand note the re-side needs, and not a millisecond less.
//
// With the hold no longer ringing into the next bar, the lane swap that used to re-space it is dead
// weight, so the bar after each hold returns to the plain rotation: downbeat `upperLeft`, beat 2
// `lowerLeft`. Six notes are that restoration (bars 8, 12 and 16, beats 0 and 2).
//
// The census, which is what this comment is for:
//
//   4 shortens   bars 7, 11, 15, 19 downbeats: `upperLeft` hold, one bar (1600 ms) → half (800 ms)
//   4 re-sides   bars 7, 11, 15, 19 beat 2: `lowerLeft` → `upperRight`, same instant, 400 ms to both
//                right-hand neighbours, floor 380, margin 20 ms
//   6 un-swaps   bars 8, 12, 16 beats 0 and 2: back to the plain rotation now that nothing rings
//
// **No note was added, deleted or re-timed.** The count is 76 before and after, which is what keeps
// the density at 1.73 and the peak at 5; the only band-visible number that moves is `minGap`, from
// 800 ms to **400 ms** — the restoration's own rotation gap, still 20 ms above the floor. The fourth
// hold at bar 19 needs no un-swap and no special case: bar 20's downbeat is a break marker, which
// carries no lane, and bar 19's own beat-3 tap is unchanged.
//
// # What this chart measures (Easy's band, `budget.mjs#BUDGETS`)
//
//   76 notes, 1.73 notes/s over its own span, peak 5 in any 2 s, min same-lane gap 400 ms,
//   max 1 concurrent, holds 5 %, taps 89 %, laneChange 1 %, no flicks, 3 breaks, 88 % of notes on a
//   strong transient, first note 6400 ms, lanes 4, offsetMs 0, level 2.
//
// Those are `npm run charts:check -- --chart bloom-theory.easy`'s own numbers for this chart, pasted
// rather than predicted. The note count is v2's 75 plus exactly one — the arc — and no other note moved
// in time, so the density rose with it. Where the validator ever disagrees, the validator is right and
// this comment is the thing to correct.
//
//   76 notes / 1.73 s⁻¹  inside 1.5–2.6 ✓      peak 5/2 s     inside ≤ 7 ✓
//   minGap 400 ms        inside ≥ 380 ✓        hold 5 %       inside ≤ 15 % ✓
//   tap 89 %             inside ≥ 65 % ✓       laneChange 1 % inside 0.7–1.9 % ✓
//   break 3              inside 2–3 ✓          first 6400 ms  inside ≥ 3000 ✓
//
// **1.73 n/s against a 1.5 floor is the thinnest margin of the four Easy charts**, and it is a fact
// about the count rather than the tempo: 76 notes over a 44.0 s span. Thinning this shape further —
// dropping the outro to one note a bar, say — fails the band, and the fix would be a re-author, never a
// `budget.mjs` edit. The 88 % strong share is the one number that is not near 100 %, and all nine weak
// instants are accounted for: the arc's head at 33600 is `bass` alone (legal — a `laneChange` is held to
// "the instant exists", not to an attack voice), two break notes land on `bass`+`chordPad` and
// `bass`+`fx`, and six of the eight outro taps land on `chordPad`+`hat` or `chordPad` alone as the
// melody leaves.
//
// The largest gap between two consecutive notes is **3200 ms**, at 35200 → 38400 and again at
// 38400 → 41600 (the break's own bar spacing). The arc at 33600 splits what would have been the first
// such pair in half — 32000 → 33600 → 35200, two 1600 ms gaps instead of one 3200 ms one — which is why
// the two longest gaps are the last two. That is not gated by any budget; it is a milestone 9 on-device
// condition, and 3.2 s is short enough not to read as dead air.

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

/**
 * The opening lane set: the four corners, as ids — §7's set on every tier.
 *
 * Written in `LANE_ORDER` order, which is also the order the expander normalises to (D7).
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order. A (bars 4–11), B (12–19), BREAK + the arc (20–25), OUTRO (26–31).
 */
export const notes = [
  /* ---- A: bars 4–11 ---- */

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
  // bar 7 — the phrase end: a half-bar hold in upperLeft in place of the downbeat tap, and the beat-2
  // tap on the right hand at the instant the hold settles (phase 1, milestone 2 — see the header).
  { bar: 7, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 7, endBeat: 2 },
  { bar: 7, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 8 — the rotation resumes on the downbeat, 800 ms after the hold settled. No lane swap is
  // needed any more: the half-bar hold leaves the whole of beat 2 and bar 8 clear.
  { bar: 8, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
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
  // bar 11 — the second phrase end of A: the same half-bar span, and the same re-siding of its
  // beat-2 tap to `upperRight`.
  { bar: 11, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 11, endBeat: 2 },
  { bar: 11, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  /* ---- B: bars 12–19 ---- */

  // bar 12 — the rotation resumes; no swap.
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
  // bar 15 — B's first phrase end: half a bar, and the beat-2 tap re-sided to `upperRight`.
  { bar: 15, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 15, endBeat: 2 },
  { bar: 15, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 16 — the rotation resumes on the downbeat, 800 ms after bar 15's hold settled.
  { bar: 16, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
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
  // bar 19 — B's last bar: half a bar, re-sided the same way. The break marker at bar 20's downbeat
  // carries no lane, so `upperLeft`'s next real note is the arc's head at 33600 ms.
  { bar: 19, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 19, endBeat: 2 },
  { bar: 19, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  /* ---- BREAK: three break notes, and the chart's one arc ---- */

  { bar: 20, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 21 — the arc: `left` opens from `upperLeft`, one bar long, head at 33600 ms (62 % through the
  // chart). The downbeat is free between the break markers at bars 20 and 22, and the end resolves to
  // bar 22's own event 1600 ms later.
  { bar: 21, beatInBar: 0, lane: 'upperLeft', type: 'laneChange', toLane: 'left', endBar: 22, endBeat: 0 },

  { bar: 22, beatInBar: 0, lane: 'upperLeft', type: 'break' },
  { bar: 24, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  /* ---- OUTRO: bars 26, 28, 30, 31, two taps a bar ---- */

  // The downbeat stays on upperLeft; the beat-2 tap sits on the lane the arc opened, so the fifth lane
  // is played for the rest of the chart rather than opened and ignored.
  { bar: 26, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 26, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 28, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 28, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 30, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 30, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 31, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 31, beatInBar: 2, lane: 'left', type: 'tap' },
];

/**
 * The one export the expander reads.
 *
 * The three pieces above are named and exported individually so this file reads top-down as a header,
 * a lane set and a note list; this record is what `authoring.mjs` consumes.
 */
export const schedule = { header, lanes, notes };
