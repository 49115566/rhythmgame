// Pixel Heart — Normal. A hand-authored chart, phase 5, milestone 4.
//
//   npm run charts:expand          # → lyra/charts/pixel-heart/pixel-heart.normal.json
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
// Level 5 — the lowest Normal medallion, the counterpart of Pixel Heart Easy's level 1 — and the same
// vocabulary as the other three Normal charts: six slots a bar (`0, 1, 1.5, 2, 2.5, 3`), one lane per
// slot rotating `0, 1, 2, 3, 0, 1`, one-bar holds on phrase-end downbeats, three break notes, a
// half-density outro, and — new in v3 — two arcs that open the fifth lane and then give it back.
//
// **This is the tightest margin of the four Normal charts, and the number is 2.66 notes/s against a 2.6
// floor.** Pixel Heart is 140 BPM with a 428.57 ms beat — the slowest of the four songs and therefore the
// roomiest grid, which means the same six slots a bar buy fewer notes per second here than anywhere
// else: 107 notes over a 40.3 s span. Both neighbouring shapes were measured and both fail: Bloom's
// seven-slot figure gives 123 notes at 3.05 notes/s but a same-lane gap of **214 ms**, 86 ms inside the
// 300 ms floor, and the five-slot figure gives 91 notes at 2.26 notes/s, below the density floor. So the
// shape is fixed, and **the fix for a failing density here is more notes inside A and B, never a thinner
// outro and never a `budget.mjs` edit**.
//
// That is also why **no note is added or removed anywhere in this re-authoring**: every change below is
// a type, lane or end position on a slot that already existed. Adding one note would breach `peak`
// nowhere but would raise the density off a floor this chart sits 0.06 above; dropping one would drop it
// through the floor outright.
//
// **One lane per slot.** Lane 0 takes beats 0 and 2.5 and wraps to the next bar's downbeat, 1.5 beats —
// **642 ms** on the unmodified rotation; lane 1 takes beats 1 and 3, two beats apart (857 ms). Lanes 2
// and 3 appear once a bar each.
//
// # The two arcs: one opens the fifth lane, one closes it
//
// Normal's two arcs show the mechanic in **both** directions — an **opening** in section A and a
// **closing** in section B, so the fifth lane is opened, played, and then given back. That is the only
// shape a two-arc Normal chart can wear while keeping at least one lane per side (§4.3): a second
// *opening* would leave three lanes on one side and no way back, and a closing arc needs two open lanes
// on its side before it can take one away.
//
//   opening   bar 6 beat 1.5 → bar 6 beat 3.5    `lowerLeft` → `left`      857 ms   (half a bar)
//   closing   bar 17 beat 2  → bar 18 beat 2     `left` → `lowerLeft`     1714 ms   (one bar)
//
// **10.62 bars apart head-to-tail** — the opening settles at 11786 ms and the closing's head is 30000 ms
// — well past `LANE_CHANGE_MIN_SPACING_BARS`'s four. Half a bar at this tempo is 857.14 ms, so the
// opening's 857 ms is the rule's own ±1 ms slack in action; the closing is a full bar at 1714 ms.
//
// **The closing arc is at bar 17, not bar 18 → 19.** Bar 19's downbeat is where the last hold sits, and
// bar 20's is a break marker; a closing arc on either would have spent a slot this chart cannot spare.
// Bar 17's beat 2 is the last `left` note before the outro's landing figure, so the arc both closes the
// lane and is its final use.
//
// The left side runs two → three → two (`upperLeft`, `lowerLeft`, plus `left` while the arc holds it
// open) and the right side stays at two, so every side is inside §4.3's one-to-three at every instant
// and no arc crosses the centre.
//
// **The fifth lane is played before it closes.** `left` carries four notes: bars 11, 13 and 15 and the
// closing arc's own head at bar 17 (19929, 23357, 26786 and 30000 ms). Both ends of that window come
// from the spawn rule rather than from the arcs, and the two ends are not symmetric:
//
//   * the **first** instant is `settle + travelMs` — an arc's settled lane is not *routable* until the
//     arc settles, and a note is resolved at `arrival − travelMs`, so `left` takes no note before
//     11786 + 1454 = **13240 ms**;
//   * the **last** instant is the closing arc's head itself — the lane goes *in flux* (closed to new
//     spawns while the arc is on screen) from `head − travelMs`, so a note must **spawn** before that,
//     which is the same as arriving before **30000 ms**.
//
// 1454 ms is `travelMs` at the default note speed (`16000 / 11`). Bars 11, 13 and 15 sit inside
// 13240–30000 with room at both ends, and the closing arc's own head is the last note on the lane.
//
// # The retired slides: one became the opening arc's slot, one became a flick
//
// v2 carried two `slide` notes — bar 6 beat 1.5 (`outward`) and bar 15 beat 2 (`inward`). In v3 neither
// type exists, and §7 says the slots are redistributed rather than deleted:
//
//   * **slide at bar 6 beat 1.5 → the opening arc.** The slot was already on `lowerLeft`, which is a
//     lane an opening arc can start from, so the arc consumes it unchanged: one note, one instant, same
//     lane, and nothing else in bar 6 moves.
//   * **slide at bar 15 beat 2 → a flick.** A tap was the other option and is legal, but the flick keeps
//     the tier's demanding vocabulary alive after the slides are gone and the budget has the room:
//     Normal's `demandingShareMax` is 35 % and this chart measures **4.7 %** with all three flicks
//     counted — the highest of the four Normal charts, and still a quarter of the ceiling. The note
//     count stays at 107 either way.
//
// The closing arc's slot is the third change, and it is a **tap** that becomes the arc: bar 17's beat 2.
// That slot was `lowerRight` in the v2 rotation, so the arc moves it to `left` as well as changing its
// type — an authored lane change on a slot that already existed, not a new note.
//
// # The holds: one bar each, and each one re-spaces two notes
//
// A hold occupies its lane until `timeMs + durationMs`, and the same-lane gap is measured from that end,
// not from its start. Every hold here is **one bar** — 1714 ms, inside §4.1's band — on a phrase-end
// downbeat in `upperLeft` (bars 7, 11, 15 and 19), and it ends on the next bar's downbeat. On the
// unmodified six-slot rotation that downbeat is the next `upperLeft` note, so the gap would be **0 ms**;
// and because lane 0 is also used at beat 2.5, the hold's own bar's beat-2.5 tap lands **inside** the
// hold. Lengthening the four v2 one-beat holds in place was simulated against the committed chart: it
// produces **four violations, the worst at −643 ms** — the widest breach of the four songs, because this
// is the slowest grid — all of them that beat-2.5 tap landing inside the hold. Moving only the beat-2.5
// tap then produces **three more, all at 0 ms**, on the next bar's downbeat. So the re-timing is a
// **lane re-spacing**, not a field edit, and it moves **two** notes per hold rather than one:
//
//   * the hold's own bar's beat-2.5 tap leaves `upperLeft` — bars 7's and 19's go to `lowerLeft`, and
//     bars 11's and 15's go to `left`, the fifth lane the opening arc unclosed at bar 6;
//   * the next bar's downbeat leaves `upperLeft` for `lowerRight` (bars 8, 12 and 16).
//
// `upperLeft` then resumes at the *following* beat 2.5, 2.5 beats after the hold ended. Bar 19's hold
// needs no downbeat swap: bar 20's only note is a break marker, which carries no lane. The tightest
// same-lane pair this creates is **428 ms** — one beat, `lowerLeft`'s beat-1.5 tap to the beat-2.5 tap
// that moved onto it — which is 128 ms clear of the tier's floor and is the `minGap` this chart measures.
// One beat at 140 BPM is the widest such margin of the four Normal charts, which is why this chart can
// afford two swaps per hold where Bloom can afford one.
//
// # The outro returns to the corners
//
// The closing arc settles at bar 18's beat 2, so `left` is closed for the rest of the chart. Unlike the
// Easy charts — which open their fifth lane near the break and keep playing it into the outro — every
// one of the eight outro notes at bars 24–27 is on `upperLeft` or `lowerLeft`. That is the visible
// difference between the tiers: Normal hands the lane back, so a player who has just learned the gesture
// finishes on the field they started on.
//
// **The BREAK is only four bars (20–23) and supplies 11 attack instants** — the tightest break supply of
// the four songs, which is why `budget.mjs` makes `breakCount` a range rather than a number. Bars 20–22
// carry a single downbeat each. **Bar 24's downbeat is 41143 ms, past `breakSection.endMs` 41142.857**,
// so it is not break-legal; the three break notes sit at bars 20, 22 and 23, resolving to 34286, 37714
// and 39429 ms, all inside `[34285.714, 41142.857]`. That is the same measured choice
// `pixel-heart.easy.mjs` records.
//
// **Bars 26 and 27 have no beat 3** — their beats are `0, 1, 2` — so the outro uses beats 0 and 2
// throughout its four bars (24–27) rather than a figure that fits only its first half.
//
// # What this chart measures (Normal's band, `budget.mjs#BUDGETS`)
//
//   107 notes, 2.66 notes/s over its own span, peak 8 in any 2 s, min same-lane gap 428 ms,
//   max 1 concurrent, holds 3.7 %, taps 88.8 %, laneChange 1.9 %, demanding 4.7 %, 3 breaks,
//   first note 6857 ms, lanes 4, offsetMs 0, level 5.
//
// Those are `npm run charts:check -- --chart pixel-heart.normal`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   107 notes / 2.66 s⁻¹  inside 2.6–3.6 ✓      peak 8/2 s     inside ≤ 10 ✓
//   minGap 428 ms         inside ≥ 300 ✓        hold 3.7 %      inside ≤ 20 % ✓
//   tap 88.8 %            inside ≥ 55 % ✓       laneChange 1.9 % inside 1.0–2.2 % ✓
//   demanding 4.7 %       inside ≤ 35 % ✓       break 3         inside 2–4 ✓
//   first 6857 ms         inside ≥ 3000 ✓
//
// **`peak 8` is the only Normal chart of the four not at the ceiling of 10**, and it is a consequence of
// the slow grid rather than a deliberate margin: a 1714 ms bar holds fewer of a 2 s window's notes here.
// That room is what makes this song the place to fix a density problem, if one ever appears — but it is
// not room to spend on a quieter outro, because the density band is the tighter constraint. The two
// arcs are the only notes whose lane is outside the four corners, and they are the only reason the
// `laneChange` share reads 1.9 % rather than 0.

/**
 * The chart's own header.
 *
 * `level: 5` is `project-description.md` §3.3's Pixel Heart Normal medallion and equals
 * `handoff.ts#SONG_LEVELS['pixel-heart'].normal`; `charts:check` asserts the equality. No `levelSuffix`
 * at level 5 — only `13+` and `12+` carry one.
 */
export const header = {
  songId: 'pixel-heart',
  difficulty: 'normal',
  level: 5,
};

/**
 * The opening lane set: the four corners, as ids — §7's set on every tier.
 *
 * Written in `LANE_ORDER` order, which is also the order the expander normalises to (D7). `left` is
 * **not** here: the fifth lane is reachable only through the opening arc at bar 6, which is what the
 * mechanic is for.
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order. A (bars 4–11), B (12–19), BREAK (20–23), OUTRO (24–27).
 *
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and on a
 * `laneChange`, and `toLane` on a `laneChange`.
 */
export const notes = [
  // bar 4
  { bar: 4, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 4, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 4, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 4, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 4, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 4, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 5
  { bar: 5, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 5, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 5, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 5, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 5, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 5, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 6
  { bar: 6, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 'lowerLeft', type: 'laneChange', toLane: 'left', endBar: 6, endBeat: 3.5 },
  { bar: 6, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 8, endBeat: 0 },
  { bar: 7, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 8
  { bar: 8, beatInBar: 0, lane: 'lowerRight', type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 8, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 9
  { bar: 9, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 9, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 9, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 'upperLeft', type: 'flick' },
  { bar: 10, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 12, endBeat: 0 },
  { bar: 11, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 'left', type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 12
  { bar: 12, beatInBar: 0, lane: 'lowerRight', type: 'tap' },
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
  { bar: 13, beatInBar: 2.5, lane: 'left', type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 14
  { bar: 14, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 14, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 15
  { bar: 15, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 16, endBeat: 0 },
  { bar: 15, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 'lowerRight', type: 'flick' },
  { bar: 15, beatInBar: 2.5, lane: 'left', type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 16
  { bar: 16, beatInBar: 0, lane: 'lowerRight', type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 17
  { bar: 17, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 17, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 'left', type: 'laneChange', toLane: 'lowerLeft', endBar: 18, endBeat: 2 },
  { bar: 17, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 'upperRight', type: 'flick' },
  { bar: 18, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 18, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 19
  { bar: 19, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 20, endBeat: 0 },
  { bar: 19, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 20
  { bar: 20, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 23
  { bar: 23, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 24
  { bar: 24, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 24, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

  // bar 25
  { bar: 25, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 25, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

  // bar 26
  { bar: 26, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 26, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

  // bar 27
  { bar: 27, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 27, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
];

/**
 * The one export the expander reads.
 *
 * The three pieces above are named and exported individually so this file reads top-down as a header,
 * a lane set and a note list; this record is what `authoring.mjs` consumes.
 */
export const schedule = { header, lanes, notes };
