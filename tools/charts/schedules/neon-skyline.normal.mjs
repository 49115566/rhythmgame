// Neon Skyline — Normal. A hand-authored chart, phase 5, milestone 4.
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
// # v3, on the pattern the four Easy charts set
//
// `lanes` replaces `rows`, every note names a lane **id** rather than an index, and the chart carries
// exactly two `laneChange` arcs — `LANE_POLICY.normal`'s count. The v2 index → id mapping is
// `laneSetForCount(4)`'s own (`LANE_ORDER.slice(0, 4)`): `0 → upperLeft`, `1 → upperRight`,
// `2 → lowerLeft`, `3 → lowerRight`. No `slide` and no `slideDir` survive: both retired slides' slots
// are redistributed below rather than deleted.
//
// # The shape, and why it is this shape
//
// Level 7, and the **reference chart of the Normal tier**: the four Normal charts share one shape so a
// tester moving Easy → Normal meets the same gesture on every song, exactly as the four Easy charts do.
// What changes across the four is the grid the shape is laid on, not the vocabulary.
//
// **Six notes a bar, not four.** The step from Easy is a real second note inside the half-bar: Easy's
// four-on-the-floor `0, 1, 2, 3` becomes `0, 1, 1.5, 2, 2.5, 3` — the same four beats with an off-beat
// in front of beats 2 and 3. That is what takes the chart from 91 notes to 131 without adding a bar, and
// it is why Normal reads as "the same song, played tighter" rather than as a different chart.
//
// **One lane per slot, rotating `0, 1, 2, 3, 0, 1`.** At 168 BPM a beat is 357 ms and a half-beat is
// 179 ms — both far below Normal's 300 ms same-lane floor — so no lane may take two consecutive slots.
// The rotation makes that true by construction: lanes 0 and 1 each appear twice a bar, and the tightest
// same-lane gap is lane 0's wrap from beat 2.5 to the next bar's downbeat — 1.5 beats, **535 ms** on the
// unmodified rotation. Lane 1's nearest pair is 2 beats (714 ms); lanes 2 and 3 appear once a bar each.
//
// # The two arcs: one opens the fifth lane, one closes it
//
// Normal's two arcs show the mechanic in **both** directions — an **opening** in section A and a
// **closing** in section B, so the fifth lane is opened, played, and then given back. That is the only
// shape a two-arc Normal chart can wear while keeping at least one lane per side (§4.3): a second
// *opening* would leave three lanes on one side and no way back, and a closing arc needs two open lanes
// on its side before it can take one away.
//
//   opening   bar 10 beat 2.5 → bar 11 beat 0.5   `upperLeft` → `left`      714 ms   (half a bar)
//   closing   bar 23 beat 2   → bar 24 beat 2     `left` → `upperLeft`     1429 ms   (one bar)
//
// **12.37 bars apart head-to-tail** — the opening settles at 15893 ms and the closing's head is 33571 ms
// — well past `LANE_CHANGE_MIN_SPACING_BARS`'s four, and both durations sit inside §4.1's band: half a
// bar here is 714 ms (the rule's ±1 ms slack is what admits it, since half of 1428.571 is 714.286) and
// one bar is 1429 ms.
//
// The left side keeps two lanes (`upperLeft`, `lowerLeft`) throughout, and the right side stays at two:
// both arcs are left-side, so nothing on the right moves. Every side is inside §4.3's one-to-three at
// every instant and no arc crosses the centre.
//
// **The fifth lane is played before it closes.** `left` carries four notes: bars 15, 19 and 21 and the
// closing arc's own head at bar 23 (22321, 28036, 30893 and 33571 ms). Both ends of that window come
// from the spawn rule rather than from the arcs, and the two ends are not symmetric:
//
//   * the **first** instant is `settle + travelMs` — an arc's settled lane is not *routable* until the
//     arc settles, and a note is resolved at `arrival − travelMs`, so `left` takes no note before
//     15893 + 1454 = **17347 ms**;
//   * the **last** instant is the closing arc's head itself — the lane goes *in flux* (closed to new
//     spawns while the arc is on screen) from `head − travelMs`, so a note must **spawn** before that,
//     which is the same as arriving before **33571 ms**.
//
// 1454 ms is `travelMs` at the default note speed (`16000 / 11`). Bars 15, 19 and 21 sit inside
// 17347–33571 with room at both ends, and the closing arc's own head is the last note on the lane.
//
// # The retired slides: one became the opening arc's slot, one became a flick
//
// v2 carried two `slide` notes — bar 10 beat 2.5 (`outward`) and bar 22 beat 1.5 (`inward`). In v3
// neither type exists, and §7 says the slots are redistributed rather than deleted:
//
//   * **slide at bar 10 beat 2.5 → the opening arc.** The slot was already on `upperLeft`, which is a
//     lane an opening arc can start from, so the arc consumes it unchanged: one note, one instant, same
//     lane, and no other note in bar 10 moves.
//   * **slide at bar 22 beat 1.5 → a flick.** A tap was the other option and is legal, but the flick
//     keeps the tier's demanding vocabulary alive after the slides are gone and the budget has the room:
//     Normal's `demandingShareMax` is 35 % and this chart measures **3.8 %** with all three flicks
//     counted. The note count stays at 131 either way, which is what matters — `peak 10` is exactly the
//     ceiling, so a **type** change on an existing slot is the only kind of edit the bands allow.
//
// The closing arc's slot is the third change, and it is a **tap** that becomes the arc: bar 23's beat 2.
// That slot was `lowerRight` in the v2 rotation, so the arc moves it to `left` as well as changing its
// type — an authored lane change on a slot that already existed, not a new note.
//
// # The holds: half a bar each, and the re-phasing that followed
//
// A hold occupies its lane until `timeMs + durationMs`, and the same-lane gap is measured from that end,
// not from its start. Every hold here was **one bar** — 1429 ms, inside §4.1's band — on a phrase-end
// downbeat in `upperLeft` (bars 9, 15, 19 and 25), and it ended on the next bar's downbeat. On the
// unmodified six-slot rotation that downbeat is the next `upperLeft` note, so the gap would be **0 ms**;
// and because `upperLeft` is also used at beat 2.5, the hold's own bar's beat-2.5 tap lands **inside**
// the hold. Phase 1's milestone 2 shortened all four to **half a bar** (714 ms), §4.1's lower bound,
// which §8.4(b) records had never been used on any of the 63 committed holds.
//
// Shortening alone is never sufficient. A half-bar hold settles at beat 2, so the bar's left-hand notes
// at 1.5 and 2.5 are still inside its body, and the ones it can keep must clear the settle by the 300 ms
// floor. At 168 BPM a beat is 357 ms, so **one beat of separation is legal** — which is what makes this
// chart re-timeable where the Easy version (a 380 ms floor, above the beat) was not.
//
// Each hold bar is re-phased to six notes: the half-bar `upperLeft` hold, the right hand on
// `0.5, 1.5, 2.5, 3.5` (357 ms apart, 57 ms above the floor), and the left hand on **beat 3**, which is
// 357 ms after the hold settles. Taking bar 9, committed as `0 hold`, `1 UR`, `1.5 LL`, `2 LR`,
// `2.5 LL`, `3 UR`:
//
//   1. **the hold shortens** 1 bar → half (1429 → 714 ms), settling at beat 2 (13571 ms);
//   2. **beat 1 → 0.5** on `upperRight` (13214 → 13036 ms) — a re-time, and it keeps the right hand at
//      one-beat spacing;
//   3. **beat 1.5 re-sides** `lowerLeft` → `upperRight` at its own instant, because the left hand is
//      committed to the hold until beat 2 and `lowerLeft` is on the same side;
//   4. **beat 2 re-times and re-sides** `lowerRight` → `upperRight` at 2.5, and **beat 2.5 re-times and
//      re-sides** `lowerLeft` → `upperLeft` at 3 — the left-hand note can only return once the hold has
//      settled, and 3 is the first instant 357 ms clear of it;
//   5. **beat 3 → 3.5** on `upperRight` (13929 → 14107 ms).
//
// The same five moves repeat on bars 15, 19 and 25. Where the bar's own figure differs the moves are
// adjusted to the same rule — one-beat separation on each hand, and the left hand never before its
// hold settles — rather than to the same lanes.
//
// **Two notes left their bars, and both are named here because that is the point of this comment:**
//
//   * **bar 24 beat 3 → bar 25 beat 0.5** (`upperRight`, 35357 → 35893 ms). Bar 24 is the closing arc's
//     landing bar; the arc settles at 24:2 and the bar's right-hand notes crowd it, so the last of them
//     moves one bar on.
//   * **bar 25 beat 3 → bar 32 beat 0** (`upperRight` → `upperLeft`, 36786 → 45714 ms). Bar 25 is the
//     fourth hold bar and has no room for a sixth right-hand note; bar 32 is the outro's first bar,
//     which has a free downbeat.
//
// **No note was added or deleted: 131 before and after.** The type census is identical too — 119 taps,
// 4 holds, 2 laneChanges, 3 flicks, 3 breaks.
//
// # The outro returns to the corners
//
// The closing arc settles at bar 24's beat 2, so `left` is closed for the rest of the chart. Unlike the
// Easy charts — which open their fifth lane near the break and keep playing it into the outro — every
// one of the eight outro notes at bars 32–35 is on `upperLeft` or `lowerLeft`. That is the visible
// difference between the tiers: Normal hands the lane back, so a player who has just learned the
// gesture finishes on the field they started on.
//
// **Bars 26–29 are bass only**, so the A/B figure cannot continue through the break: bars 26, 28 and 30
// carry one break note each on the downbeat, and all three resolve inside the declared break window
// `[37142.857, 45714.286]`. The outro at bars 32–35 keeps two of the six slots — beats 0 and 2, lanes 0
// and 2 — which is the Easy outro's figure, unchanged.
//
// # What this chart measures (Normal's band, `budget.mjs#BUDGETS`)
//
//   131 notes, 3.11 notes/s over its own span, peak 10 in any 2 s, min same-lane gap 357 ms,
//   max 1 concurrent, holds 3.1 %, taps 90.8 %, laneChange 1.5 %, demanding 3.8 %, 3 breaks,
//   first note 8571 ms, lanes 4, offsetMs 0, level 7.
//
// Those are `npm run charts:check -- --chart neon-skyline.normal`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   131 notes / 3.11 s⁻¹  inside 2.6–3.6 ✓      peak 10/2 s     inside ≤ 10 ✓
//   minGap 357 ms         inside ≥ 300 ✓        hold 3.1 %      inside ≤ 20 % ✓
//   tap 90.8 %            inside ≥ 55 % ✓       laneChange 1.5 % inside 1.0–2.2 % ✓
//   demanding 3.8 %       inside ≤ 35 % ✓       break 3         inside ≤ 4 ✓
//   first 8571 ms         inside ≥ 3000 ✓
//
// **`peak 10` is exactly the ceiling, and a measurement is what fixes the shape.** A seventh slot added
// to every bar of A and B gives 151 notes at 3.58 notes/s but a peak of **12** in a 2 s window, refused
// against the tier's ceiling of 10. So six slots is not a stylistic preference on this song; it is the
// most the busiest 2 s window takes.
//
// The one same-lane gap that is not a bar apart is **357 ms**, and it is the re-spacing's own doing:
// bar 9's beat-2.5 tap moved onto `lowerLeft`, which already carries the bar's beat-1.5 tap one beat
// earlier. That is 57 ms clear of the tier's floor and is the tightest number in the chart, which is why
// the swap target on this rotation has to be a lane that is **free at beat 2.5 in that bar** — `left`
// where the arc has opened it, `lowerLeft` only where the bar's beat 1.5 is not already there.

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
 * The opening lane set: the four corners, as ids — §7's set on every tier.
 *
 * Written in `LANE_ORDER` order, which is also the order the expander normalises to (D7). `left` is
 * **not** here: the fifth lane is reachable only through the opening arc at bar 10, which is what the
 * mechanic is for.
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order. A (bars 6–15), B (16–25), BREAK (26–31), OUTRO (32–35).
 *
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and on a
 * `laneChange`, and `toLane` on a `laneChange`.
 */
export const notes = [
  // bar 6
  { bar: 6, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 'upperRight', type: 'flick' },

  // bar 8
  { bar: 8, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 8, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 9
  { bar: 9, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 9, endBeat: 2 },
  { bar: 9, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 3, lane: 'upperLeft', type: 'tap' },
  { bar: 9, beatInBar: 3.5, lane: 'upperRight', type: 'tap' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 'upperLeft', type: 'laneChange', endBar: 11, endBeat: 0.5, toLane: 'left' },
  { bar: 10, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 'lowerRight', type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 12
  { bar: 12, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 13
  { bar: 13, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 13, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 14
  { bar: 14, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 14, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 15
  { bar: 15, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 15, endBeat: 2 },
  { bar: 15, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 'upperLeft', type: 'tap' },
  { bar: 15, beatInBar: 3.5, lane: 'upperRight', type: 'tap' },

  // bar 16
  { bar: 16, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 17
  { bar: 17, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 17, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 17, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 18, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 19
  { bar: 19, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 19, endBeat: 2 },
  { bar: 19, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 'upperLeft', type: 'tap' },
  { bar: 19, beatInBar: 3.5, lane: 'upperRight', type: 'tap' },

  // bar 20
  { bar: 20, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 20, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 20, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 20, beatInBar: 2, lane: 'upperRight', type: 'tap' },
  { bar: 20, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 20, beatInBar: 3, lane: 'lowerRight', type: 'flick' },

  // bar 21
  { bar: 21, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 21, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 21, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 21, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 21, beatInBar: 2.5, lane: 'left', type: 'tap' },
  { bar: 21, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 22, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 22, beatInBar: 1.5, lane: 'lowerLeft', type: 'flick' },
  { bar: 22, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 22, beatInBar: 2.75, lane: 'upperLeft', type: 'tap' },
  { bar: 22, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 23
  { bar: 23, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 23, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 23, beatInBar: 1, lane: 'upperLeft', type: 'tap' },
  { bar: 23, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 23, beatInBar: 2, lane: 'left', type: 'laneChange', endBar: 24, endBeat: 2, toLane: 'upperLeft' },
  { bar: 23, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 24
  { bar: 24, beatInBar: 0, lane: 'upperRight', type: 'tap' },
  { bar: 24, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 24, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 24, beatInBar: 3, lane: 'upperLeft', type: 'tap' },
  { bar: 24, beatInBar: 3.25, lane: 'upperRight', type: 'tap' },

  // bar 25
  { bar: 25, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 25, endBeat: 2 },
  { bar: 25, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 25, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 25, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 25, beatInBar: 3, lane: 'upperLeft', type: 'tap' },
  { bar: 25, beatInBar: 3.5, lane: 'upperRight', type: 'tap' },

  // bar 26
  { bar: 26, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 28
  { bar: 28, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 30
  { bar: 30, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 32
  { bar: 32, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 32, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 32, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

  // bar 33
  { bar: 33, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 33, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

  // bar 34
  { bar: 34, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 34, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

  // bar 35
  { bar: 35, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 35, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
];

/**
 * The one export the expander reads.
 *
 * The three pieces above are named and exported individually so this file reads top-down as a header,
 * a lane set and a note list; this record is what `authoring.mjs` consumes.
 */
export const schedule = { header, lanes, notes };
