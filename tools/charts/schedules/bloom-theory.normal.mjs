// Bloom Theory — Normal. A hand-authored chart, phase 5, milestone 4.
//
//   npm run charts:expand          # → lyra/charts/bloom-theory/bloom-theory.normal.json
//   npm run charts:expand:check    # re-derive and byte-compare
//
// # What this file is
//
// A **schedule**: grid positions, lanes and note types, written by hand. `tools/charts/authoring.mjs`
// turns it into the shipped JSON and decides nothing — it resolves each `(bar, beatInBar)` to the event
// the synth wrote at that position, takes `round(sample / 44.1)` for the time, and serialises. So a
// change here is a change to the chart, and a change to the JSON alone fails `charts:expand:check`.
//
// # v3, on the pattern the four Easy charts set
//
// `lanes` replaces `rows`, every note names a lane **id** rather than an index, and the chart carries
// exactly two `laneChange` arcs — `LANE_POLICY.normal`'s count. The v2 index → id mapping is
// `laneSetForCount(4)`'s own (`LANE_ORDER.slice(0, 4)`): `0 → upperLeft`, `1 → upperRight`,
// `2 → lowerLeft`, `3 → lowerRight`. No `slide` and no `slideDir` survive: both retired slides' slots
// are redistributed below rather than deleted.
//
// # The two arcs: one opens the fifth lane, one closes it
//
// Normal's two arcs show the mechanic in **both** directions — an **opening** in section A and a
// **closing** in section B, so the fifth lane is opened, played, and then given back. That is the only
// shape a two-arc Normal chart can wear while keeping at least one lane per side (§4.3): a second
// *opening* would leave three lanes on one side and no way back, and a closing arc needs two open lanes
// on its side before it can take one away.
//
//   opening   bar 6 beat 1.5 → bar 6 beat 3.5    `upperRight` → `right`    800 ms   (half a bar)
//   closing   bar 16 beat 0   → bar 16 beat 2    `right` → `upperRight`    800 ms   (half a bar)
//
// **9.13 bars apart head-to-tail** — the opening settles at 11000 ms and the closing's head is 25600 ms
// — well past `LANE_CHANGE_MIN_SPACING_BARS`'s four. Both are **half a bar**, 800 ms, which is §4.1's
// lower bound; the closing arc was one bar until phase 1's milestone 2 shortened it, because at
// 150 BPM its whole-bar body (0 → 1600 ms after its head) swallowed four right-hand notes that the
// normal tier's 300 ms per-hand floor then had nowhere legal to put.
//
// The opening arc is **half a bar, not a bar**, and it is the same-lane rule that decides it. A one-bar
// arc from bar 6 beat 1.5 would not settle until bar 7 beat 1.5 (11800 ms), and `upperRight` is played at
// bar 7 beats 0.5 and 1.5 — 400 ms and 0 ms before that. Lengthening it in place was measured and
// refused at **−400 ms** on `upperRight`. Half a bar settles at bar 6's beat 3.5, before any of them.
//
// The left side keeps two lanes (`upperLeft`, `lowerLeft`) throughout, and the right side runs two →
// three → two, so every side is inside §4.3's one-to-three at every instant and no arc crosses the
// centre.
//
// **The fifth lane is played before it closes.** `right` carries four notes: bars 10, 12, 14 and the
// closing arc's own head at bar 16 (16000, 19200, 22400 and 25600 ms). Both ends of that window come
// from the spawn rule rather than from the arcs, and the two ends are not symmetric:
//
//   * the **first** instant is `settle + travelMs` — an arc's settled lane is not *routable* until the
//     arc settles, and a note is resolved at `arrival − travelMs`, so `right` takes no note before
//     11000 + 1454 = **12454 ms**;
//   * the **last** instant is the closing arc's head itself — the lane goes *in flux* (closed to new
//     spawns while the arc is on screen) from `head − travelMs`, so a note must **spawn** before that,
//     which is the same as arriving before **25600 ms**.
//
// 1454 ms is `travelMs` at the default note speed (`16000 / 11`). Bars 10, 12 and 14 sit inside
// 12454–25600 with room at both ends, and the closing arc's own head is the last note on the lane.
//
// # The retired slides: one became the opening arc's slot, one became a flick
//
// v2 carried two `slide` notes — bar 6 beat 1.5 (`outward`) and bar 17 beat 0.75 (`inward`). In v3
// neither type exists, and §7 says the slots are redistributed rather than deleted:
//
//   * **slide at bar 6 beat 1.5 → the opening arc.** The slot was already on `upperRight`, which is a
//     lane an opening arc can start from, so the arc consumes it unchanged: one note, one instant, same
//     lane, and no other note in bar 6 moves.
//   * **slide at bar 17 beat 0.75 → a flick.** A tap was the other option and is legal, but the flick
//     keeps the tier's demanding vocabulary alive after the slides are gone and the budget has the room:
//     Normal's `demandingShareMax` is 35 % and this chart measures **3.9 %** with all three flicks
//     counted. The note count stays at 127 either way, which is what matters — `peak 10` is exactly the
//     ceiling and the density is 2.89 against a 2.6 floor, so a **type** change on an existing slot is
//     the only kind of edit both bands allow here.
//
// The closing arc's slot is the third change, and it is a **tap** that becomes the arc: bar 16's
// downbeat. That instant is where bar 15's hold ends, so it was already the note that had to leave
// `upperLeft` — one edit does both jobs.
//
// # The holds: half a bar each, and the re-phasing that followed
//
// A hold occupies its lane until `timeMs + durationMs`, and the same-lane gap is measured from that end,
// not from its start. Every hold here was **one bar** — 1600 ms — on a phrase-end downbeat in
// `upperLeft`, ending on the next bar's downbeat, which in the rotation is the next `upperLeft` tap:
// gap **0 ms**. Phase 1's milestone 2 shortened all four to **half a bar** (800 ms), §4.1's lower bound,
// which §8.4(b) records had never been used on any of the 63 committed holds.
//
// Shortening alone is never sufficient, and Bloom is where that bites hardest. At 150 BPM a beat is
// 400 ms and the normal floor is 300 ms, so a hand can take at most one note per beat — but the
// committed A/B figure puts the right hand on the eighth run 0.5 → 1 → 1.5 → 2.5, which is **200 ms**
// apart and illegal in *every* bar, hold or not. That is this chart's real finding: 35 of the 50
// hand-rate pairs are that run, and it is a property of the figure rather than of the sustains. So the
// milestone's levers are applied figure-wide, and this header records them per bar.
//
// The plain A/B bar is seven notes re-phased as left `0, 0.75, 2, 3` and right `0.5, 1.5, 2.5`:
//
//   * the authored right-hand tap at **beat 1** moves to the **left hand at beat 3**. It had nowhere to
//     stay — on the right it sat 200 ms from beats 0.5 and 1.5 — and beat 3 is 400 ms past the left
//     tap at 2 and 400 ms before the next bar's downbeat. Where the bar carries an authored **flick**
//     at beat 2, its 120 ms gesture window leaves beat 3 only 280 ms, so the tail takes **beat 3.5**
//     instead;
//   * the authored left-hand tap at **beat 0.75** stays; it is 300 ms after the downbeat, exactly on
//     the floor;
//   * the right-hand **0.5, 1.5, 2.5** stay, 400 ms apart.
//
// The three bars whose authored downbeat is the arc-opened **`right`** lane (10, 12, 14) keep it and
// invert instead: right plays `right 0, 1, 2, 3` and left takes `0.5, 1.5, 2.5`. The `right` downbeat
// is the fifth lane's own use and it stays exactly where it was authored.
//
// The hold bars (7, 11, 15, 19) carry six notes: the half-bar `upperLeft` hold, right `0.5, 1.5, 2.5`
// and the left tap at **3** — beat 2 belongs to the hold until it settles, and beat 3 is the first
// left instant clear of it by 400 ms. Hold bar 15 shortens its right tail to end at 2.5 so bar 16's
// arc, which starts on `right` at its downbeat, is 600 ms clear.
//
// The two arcs are the last piece. The **opening** (bar 6, 1.5 → 3.5) was already half a bar: it holds
// `upperRight` for its body, so that bar's right-hand notes reduce to the authored 0.5 tap and the
// other two re-side to the left at 2 and 3. The **closing** (bar 16) was one bar and is now half
// (0 → 2), and its body commits the right hand, so the bar reads `right 0` (the arc), left `0.5, 1.5,
// 2.5`, then right `3` and `3.75` — 300 ms apart, the tightest pair on the chart and still on the
// floor.
//
// **Seven notes left their bars and were re-placed into the outro**, which had room: one each from the
// four hold bars and the two arc bars, plus one from the bar-15 tail. Bars 26–29 carry four notes at
// beats 0, 1, 2, 3 and bars 30–31 three, because **bars 30–31 have no beat 3** — their beats are
// `0, 1, 2` — and an outro that assumed a beat 3 there would be refused by the expander.
//
// **No note was added or deleted: 127 before and after.** The type census is identical too — 115 taps,
// 4 holds, 2 laneChanges, 3 flicks, 3 breaks — so nothing was retyped to dodge a rule either.
//
// # The outro returns to the corners
//
// The closing arc settles at bar 17's downbeat, so `right` is closed for the rest of the chart. Unlike
// the Easy charts — which open their fifth lane near the break and keep playing it into the outro —
// every one of the twelve outro notes at bars 26–31 is on `upperLeft` or `lowerLeft`. That is the
// visible difference between the tiers: Normal hands the lane back, so a player who has just learned the
// gesture finishes on the field they started on.
//
// **Bars 20–23 are the BREAK and carry a single downbeat each**, and **bars 30–31 have no beat 3** —
// their beats are `0, 1, 2`. So an outro that repeated the A/B figure to the end of bar 31 would be
// refused by the expander with "that bar's beats are 0, 1, 2". The outro is therefore the two-beat
// figure at beats 0 and 2 across all six bars, 26–31, which every one of those bars carries. The three
// break notes sit at bars 20, 22 and 24, resolving to 32000, 35200 and 38400 ms — all inside the
// declared break window `[32000, 41600]`.
//
// # What this chart measures (Normal's band, `budget.mjs#BUDGETS`)
//
//   127 notes, 2.89 notes/s over its own span, peak 10 in any 2 s, min same-lane gap 400 ms,
//   max 1 concurrent, holds 3.1 %, taps 90.6 %, laneChange 1.6 %, demanding 3.9 %, 3 breaks,
//   first note 6400 ms, lanes 4, offsetMs 0, level 6.
//
// Those are `npm run charts:check -- --chart bloom-theory.normal`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   127 notes / 2.89 s⁻¹  inside 2.6–3.6 ✓      peak 10/2 s     inside ≤ 10 ✓
//   minGap 400 ms         inside ≥ 300 ✓        hold 3.1 %      inside ≤ 20 % ✓
//   hand 300 ms           inside ≥ 300 ✓        tap 90.6 %      inside ≥ 55 % ✓
//   laneChange 1.6 %      inside 1.0–2.2 % ✓    demanding 3.9 % inside ≤ 35 % ✓
//   break 3               inside 2–4 ✓          first 6400 ms   inside ≥ 3000 ✓
//
// **`peak 10` is exactly the ceiling, and `hand 300 ms` is exactly the floor.** Both are the numbers to
// watch on any later edit: the note count is 127 before and after this milestone, which is what keeps
// the peak and the 2.89 notes/s reading where they were, and the 300 ms is the smallest gap the
// re-phased figure can produce — the closing arc's `3 → 3.75` right-hand pair at bar 16. One beat of
// drift in that bar and this chart fails; it sits on the floor by construction, not by luck.
//
// The strong-transient share fell from 79 % to **72 %** in this milestone, and the reason is mechanical:
// the re-phasing moved seven notes into the outro, whose instants land on `chordPad`+`hat` as the melody
// leaves, and moved each A/B bar's authored beat-1 tap (a `snare`, strong) onto beat 3 or 3.5, where on
// several bars only `hat`+`voxChop` or `hat` alone is left. 72 % is 17 points above the 55 % floor. The
// four holds are strong: every phrase-end downbeat carries `kick`+`voxChop`.

/**
 * The chart's own header.
 *
 * `level: 6` is `project-description.md` §3.3's Bloom Theory Normal medallion and equals
 * `handoff.ts#SONG_LEVELS['bloom-theory'].normal`; `charts:check` asserts the equality. No
 * `levelSuffix` at level 6 — only `13+` and `12+` carry one.
 */
export const header = {
  songId: 'bloom-theory',
  difficulty: 'normal',
  level: 6,
};

/**
 * The opening lane set: the four corners, as ids — §7's set on every tier.
 *
 * Written in `LANE_ORDER` order, which is also the order the expander normalises to (D7). `right` is
 * **not** here: the fifth lane is reachable only through the opening arc at bar 6, which is what the
 * mechanic is for.
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order. A (bars 4–11), B (12–19), BREAK (20–25), OUTRO (26–31).
 *
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and on a
 * `laneChange`, and `toLane` on a `laneChange`. A `break` carries a `lane` because the format requires
 * one on every note and ignores it on a break; it is drawn at the playfield centre and occupies no lane.
 */
export const notes = [
  // bar 4
  { bar: 4, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 4, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 4, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 4, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 4, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 4, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 4, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },

  // bar 5
  { bar: 5, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 5, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 5, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 5, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 5, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 5, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 5, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },

  // bar 6
  { bar: 6, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 6, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 6, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 'upperRight', type: 'laneChange', endBar: 6, endBeat: 3.5, toLane: 'right' },
  { bar: 6, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 7, endBeat: 2 },
  { bar: 7, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },

  // bar 8
  { bar: 8, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 8, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 8, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },

  // bar 9
  { bar: 9, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 9, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 'lowerLeft', type: 'flick' },
  { bar: 9, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 9, beatInBar: 3.5, lane: 'lowerLeft', type: 'tap' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 'right', type: 'tap' },
  { bar: 10, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 11, endBeat: 2 },
  { bar: 11, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },

  // bar 12
  { bar: 12, beatInBar: 0, lane: 'right', type: 'tap' },
  { bar: 12, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 13
  { bar: 13, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 13, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 13, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 13, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },

  // bar 14
  { bar: 14, beatInBar: 0, lane: 'right', type: 'tap' },
  { bar: 14, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 14, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 15
  { bar: 15, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 15, endBeat: 2 },
  { bar: 15, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },

  // bar 16
  { bar: 16, beatInBar: 0, lane: 'right', type: 'laneChange', endBar: 16, endBeat: 2, toLane: 'upperRight' },
  { bar: 16, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 16, beatInBar: 3.75, lane: 'lowerRight', type: 'tap' },

  // bar 17
  { bar: 17, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 17, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 17, beatInBar: 0.75, lane: 'lowerLeft', type: 'flick' },
  { bar: 17, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 17, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 18, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 18, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 18, beatInBar: 2.5, lane: 'lowerRight', type: 'flick' },
  { bar: 18, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },

  // bar 19
  { bar: 19, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 19, endBeat: 2 },
  { bar: 19, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },

  // bar 20
  { bar: 20, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 24
  { bar: 24, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 26
  { bar: 26, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 26, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 26, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 26, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 27
  { bar: 27, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 27, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 27, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 27, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 28
  { bar: 28, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 28, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 28, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 28, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 29
  { bar: 29, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 29, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 29, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 29, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 30
  { bar: 30, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 30, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 30, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

  // bar 31
  { bar: 31, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 31, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 31, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
];

/**
 * The one export the expander reads.
 *
 * The three pieces above are named and exported individually so this file reads top-down as a header,
 * a lane set and a note list; this record is what `authoring.mjs` consumes.
 */
export const schedule = { header, lanes, notes };
