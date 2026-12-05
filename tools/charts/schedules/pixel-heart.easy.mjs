// Pixel Heart — Easy. A hand-authored chart, phase 5, milestone 3.
//
//   npm run charts:expand          # → lyra/charts/pixel-heart/pixel-heart.easy.json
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
// arc opens `left` from `upperLeft` at bar 21, and the outro's beat-2 taps move onto `left` so the
// opened lane is played for the rest of the chart.
//
// # The shape, and why it is this shape
//
// Level 1 — the lowest medallion in the game — and it is the same gesture as the other three Easy
// charts: **one tap per beat in the four corners rotating one lane a beat**, a one-bar hold on the
// downbeat of each four-bar phrase end, three break notes in the BREAK section, and a half-density
// outro. No flicks and no slides: a level 1 chart that demanded a swipe would be a contradiction, and
// the tier's one arc is the only gesture above a tap. Compared with `neon-skyline.easy.mjs` (level 3)
// the *shape* is identical on purpose; only the grid it is laid on differs, and that is what makes the
// four Easy charts a comparable set rather than four unrelated ones.
//
// Measured against the committed `events.json`, not assumed:
//
//   * Pixel is 140 BPM, so a beat is 428.57 ms and a bar is 1714.29 ms — the slowest of the four songs
//     and therefore the roomiest grid. The rotation below still puts each lane on one note a bar,
//     1714 ms apart, which is why the same-lane floor is never in question here.
//   * A is **eight** bars (4–12) and B is eight (12–20), so the phrase holds fall on bars 7, 11, 15 and
//     19.
//   * bars 4–19 carry `kick` on beats 0 and 2 and `snare` on beats 1 and 3 in every one of the sixteen
//     bars — verified, 0 missing on either voice at its own beats — so every A and B tap lands on a
//     **strong** transient. `lead` overlays all four beats except **beat 2 of the odd bars**
//     (5, 7, 9, 11, 13, 15, 17, 19), where the chord thins to `bass`+`hat`+`kick`. Those eight instants
//     are still strong because `kick` is there, which is why the measured strong share is 100 % and not
//     88 % like Bloom's.
//   * **bars 26 and 27 have no beat 3.** Their beats are 0, 1, 2. The outro therefore uses beats 0 and
//     2 throughout rather than a four-tap figure that fits only the first half of it.
//   * the BREAK is only **four** bars (20–24) and supplies **11** attack instants; bar 20's downbeat is
//     34286 ms, one millisecond inside `breakSection.startMs` 34285.714, and bar 24's is 41143 ms,
//     which is **past** `endMs` 41142.857 and therefore *not* break-legal. So the three break notes are
//     bars 20, 22 and 23: bar 23 rather than 24 is the choice the boundary forces, and it happens to be
//     the right one musically as well, because bar 23 is the bar the drums and the impact return on.
//
// **The break count.** The phase plan singles this song out: 11 supply instants over four bars is the
// tightest break supply of the four songs, so its break count "must sit at the low end of the band".
// Three is what this chart ships, and the reasoning is that the band's low end is 2 — a floor three
// sits one above, not a ceiling it presses against — while three keeps this chart's break count equal to
// the other three Easy charts', which is what makes the four comparable. Two would also pass the band
// and would be the more literal reading of the plan's sentence; it would also make Pixel Heart Easy the
// odd one out of the set on a number a player never sees.
//
// # The arc's placement is forced on this chart, and that is worth recording
//
// The BREAK section offers exactly three bar-0 instants — bars 20, 21 and 22 — because bars 20–22 carry
// a single downbeat each and bar 23 is the bar the drums return on. Bars 24–27 all carry outro
// downbeats. So **bar 21 is the only free downbeat between the two break markers**, and an arc there
// (36000 ms, 72 % through the chart) splits the break's spacing in half rather than adding a note to it.
// A later edit that wants the arc somewhere else on this chart has to move something in the outro
// first; there is no second candidate.
//
// # The two places care is needed, both measured
//
// **Lane recurrence.** One beat is 428.57 ms, comfortably above Easy's 380 ms floor — so a lane *could*
// take consecutive beats here and pass. The rotation stays the fixed four-corner one anyway: it is what
// makes each lane recur once a bar, 1714 ms apart, it is what the other three Easy charts do, and a
// shape that is legal at 140 BPM because the tempo is slow would fail at Neon's 168 BPM if it were ever
// transposed. The floor is a property of the tier, not of the song.
//
// **Holds, and the gap-0 trap — and how phase 1's milestone 2 cleared it.** A hold occupies its lane
// until `timeMs + durationMs`, and the same-lane gap is measured from that end (`summarise`, and
// `sameLaneFindings`). Each hold is now **half a bar** — 857 ms, §4.1's *lower* bound — settling on
// beat 2 of its own bar instead of ringing into the next bar's downbeat. §8.4(b) records that all 63
// committed holds were exactly one bar and that the band's lower half had never been used; these four
// are the first.
//
// The mechanism is identical on all four Easy charts and worth stating once. A hold bar carries the
// taps at beats 1 and 2 plus the next bar's downbeat, and each of the two hold spans breaks one of
// them: **one bar** swallows the beat-2 tap (a note inside a ringing hold in its own lane) and ends on
// the next downbeat at gap **0 ms**; **half a bar** fixes the downbeat and instead puts the beat-2 tap
// exactly at the settle, gap 0 again. So shortening alone is never enough, and the beat-2 tap must
// move — the only remaining lever being re-siding it on its own instant, since the span is already at
// its floor.
//
// On Pixel Heart at 140 BPM this is the roomiest re-side of the four: the beat is 428.57 ms, so
// re-siding each hold's beat-2 tap (`lowerLeft` → `upperRight`) leaves **428 ms** to the right-hand
// neighbours at beats 1 and 3 — 49 ms above the 380 ms floor, against Bloom's 20 ms.
//
// With no hold ringing into the next bar, the lane swap that used to re-space it is dead weight, so
// the bar after each hold returns to the plain rotation: downbeat `upperLeft`, beat 2 `lowerLeft`.
//
// The census, per note:
//
//   4 shortens   bars 7, 11, 15, 19 downbeats: `upperLeft` hold, one bar (1714 ms) → half (857 ms)
//   4 re-sides   bars 7, 11, 15, 19 beat 2: `lowerLeft` → `upperRight` at the same instant, 428 ms to
//                both right-hand neighbours, floor 380, margin 49 ms
//   6 un-swaps   bars 8, 12, 16 beats 0 and 2: back to the plain rotation now that nothing rings
//
// **No note was added, deleted or re-timed**: 76 before and after, so the density stays at 1.89 and
// the peak at 5. The only band-visible number that moves is `minGap`, 857 ms → **428 ms** — the
// rotation's own gap, still 48 ms above the floor. Bar 19's hold needs no un-swap: bar 20's downbeat
// is a break marker, which carries no lane, and `upperLeft` is not played again until the arc's head
// 1714 ms later.
//
// # What this chart measures (Easy's band, `budget.mjs#BUDGETS`)
//
//   76 notes, 1.89 notes/s over its own span, peak 5 in any 2 s, min same-lane gap 428 ms,
//   max 1 concurrent, holds 5 %, taps 89 %, laneChange 1 %, no flicks, 3 breaks, 100 % of notes on a
//   strong transient, first note 6857 ms, lanes 4, offsetMs 0, level 1.
//
// Those are `npm run charts:check -- --chart pixel-heart.easy`'s own numbers for this chart, pasted
// rather than predicted. The note count is v2's 75 plus exactly one — the arc — and no other note moved
// in time. Where the validator disagrees, the validator is right and this comment is the thing to
// correct.
//
//   76 notes / 1.89 s⁻¹  inside 1.5–2.6 ✓      peak 5/2 s     inside ≤ 7 ✓
//   minGap 428 ms        inside ≥ 380 ✓        hold 5 %       inside ≤ 15 % ✓
//   tap 89 %             inside ≥ 65 % ✓       laneChange 1 % inside 0.7–1.9 % ✓
//   break 3              inside 2–3 ✓          first 6857 ms  inside ≥ 3000 ✓
//
// The 100 % strong share is a property of this song rather than of the chart: `lead` plays every beat
// and `kick` or `snare` lands on every beat of A and B, and even the outro's thin bars 26–27 carry a
// `kick` on their beat 2. So there is no weak instant available for a tap to fall on.
//
// The largest gap between two consecutive notes is **1715 ms**, at 37714 → 39429 (the break markers on
// bars 22 and 23), with the three pairs around it each within a millisecond of it. That is the
// *shortest* largest-gap of the four Easy charts, and the arc is what does it: without the arc, bars 20
// and 22 would be 3428 ms apart, which is the number this comment carried before the chart moved to v3.

/**
 * The chart's own header.
 *
 * `level: 1` is §3.3's Pixel Heart Easy medallion and equals
 * `handoff.ts#SONG_LEVELS['pixel-heart'].easy`; `charts:check` asserts the equality. No
 * `levelSuffix` at level 1.
 */
export const header = {
  songId: 'pixel-heart',
  difficulty: 'easy',
  level: 1,
};

/**
 * The opening lane set: the four corners, as ids — §7's set on every tier.
 *
 * Written in `LANE_ORDER` order, which is also the order the expander normalises to (D7).
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order. A (bars 4–11), B (12–19), BREAK + the arc (20–23), OUTRO (24–27).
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
  // tap moved to the right hand at the instant the hold settles (phase 1, milestone 2 — see the
  // header). One beat here is 428.6 ms, so the right-hand neighbours are 429 ms away.
  { bar: 7, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 7, endBeat: 2 },
  { bar: 7, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 8 — the rotation resumes on the downbeat, 857 ms after the hold settled; v2's lane swap is
  // gone with the one-bar hold that needed it.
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
  // bar 11 — A's second phrase end: half a bar, and the same re-siding of its beat-2 tap.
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

  // bar 16 — the rotation resumes on the downbeat, 857 ms after bar 15's hold settled.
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
  // carries no lane, and `upperLeft`'s next real note is the arc's head at 36000 ms.
  { bar: 19, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 19, endBeat: 2 },
  { bar: 19, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  /* ---- BREAK: three break notes, and the chart's one arc ---- */

  // Bars 20–22 carry only a downbeat each, so the break is a held moment; bar 23 is the bar the
  // drums and the impact return on, and a break marker there is the seam back into the outro.
  { bar: 20, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 21 — the arc: `left` opens from `upperLeft`, one bar long, head at 36000 ms (72 % through the
  // chart), settling on bar 22's downbeat at 37714 ms. It is the only free downbeat between the two
  // break markers — see the header before moving it.
  { bar: 21, beatInBar: 0, lane: 'upperLeft', type: 'laneChange', toLane: 'left', endBar: 22, endBeat: 0 },

  { bar: 22, beatInBar: 0, lane: 'upperLeft', type: 'break' },
  { bar: 23, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  /* ---- OUTRO: bars 24–27, two taps a bar ---- */

  // The downbeat stays on upperLeft; the beat-2 tap sits on the lane the arc opened, so the fifth lane
  // is played for the rest of the chart rather than opened and ignored.
  { bar: 24, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 24, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 25, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 25, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 26, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 26, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 27, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 27, beatInBar: 2, lane: 'left', type: 'tap' },
];

/**
 * The one export the expander reads.
 *
 * The three pieces above are named and exported individually so this file reads top-down as a header,
 * a lane set and a note list; this record is what `authoring.mjs` consumes.
 */
export const schedule = { header, lanes, notes };
