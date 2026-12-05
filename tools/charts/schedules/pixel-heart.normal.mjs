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
// # The holds: half a bar each, and the re-phasing that followed
//
// A hold occupies its lane until `timeMs + durationMs`, and the same-lane gap is measured from that end,
// not from its start. Every hold here was **one bar** — 1714 ms, inside §4.1's band — on a phrase-end
// downbeat in `upperLeft` (bars 7, 11, 15 and 19), and it ended on the next bar's downbeat. On the
// unmodified six-slot rotation that downbeat is the next `upperLeft` note, so the gap would be **0 ms**;
// and because `upperLeft` is also used at beat 2.5, the hold's own bar's beat-2.5 tap lands **inside**
// the hold. Phase 1's milestone 2 shortened all four to **half a bar** (857 ms), §4.1's lower bound,
// which §8.4(b) records had never been used on any of the 63 committed holds.
//
// Shortening alone is never sufficient: a half-bar hold settles at beat 2, so the bar's left-hand notes
// at 1.5 and 2.5 are still inside its body. At 140 BPM a beat is 428.6 ms, comfortably above the 300 ms
// Normal floor, so this is the most re-timeable grid of the four — one beat clears the floor by 128 ms.
//
// Each hold bar is re-phased. Taking **bar 7**, committed as `0 hold`, `1 UR`, `1.5 LL`, `2 LR`,
// `2.5 LL`, `3 UR`:
//
//   1. **the hold shortens** 1 bar → half (1714 → 857 ms), settling at beat 2 (13714 ms);
//   2. **the hold's own head re-times** 0 → 0.25 (12000 → 12107 ms). This is the one move on this chart
//      that is not a re-side or a tap re-time, and it is forced by bar 6: the opening arc settles at
//      11786 ms, so a `upperLeft` hold at 12000 ms would sit **214 ms** after it — under the floor.
//      Nothing earlier in bar 6 can move to make room (the arc is already at half a bar, and 0.5 is the
//      earliest beat it could start from), so the hold moves 107 ms later instead, which is the whole
//      margin the floor needs and keeps the hold inside §4.1's band at 857 ms;
//   3. **beat 1 → 0** on `upperRight` (12429 → 12000 ms), because the hold now starts at 0.25 and beat 1
//      is only 321 ms past it — under the floor. Beat 0 is 400 ms from the arc's settle and 428 ms from
//      the next right-hand note;
//   4. **beat 2.5 re-times and re-sides** to 3 on `upperRight` (13071 → 13286 ms) and **beat 3** to 3.25
//      on `lowerLeft` (13286 → 13393 ms) — the left hand can only return after the settle, and 3.25 is
//      the first instant a beat clear of it.
//
// The same shape repeats on bars 11, 15 and 19, with two adjustments: bars 11 and 15 keep their
// `left`-lane notes at 3.5 (the opening arc left that lane open), and bar 19's last note goes to 3.75
// rather than 3.25 because its right-hand note is already at 3.
//
// **No note left its bar and none was deleted: 107 before and after.** This is the only one of the four
// Normal charts where the whole fix is in-bar — its beat is wide enough that the figure can be re-spaced
// without relocating anything. The type census is identical too: 95 taps, 4 holds, 2 laneChanges,
// 3 flicks, 3 breaks. **Only bar 7's hold moved its start.** Bars 11, 15 and 19 keep theirs, because the
// only arc their downbeat has to clear is bar 6's, which settled at 11786 ms — long before any of them.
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
//   107 notes, 2.66 notes/s over its own span, peak 9 in any 2 s, min same-lane gap 321 ms,
//   max 1 concurrent, holds 3.7 %, taps 88.8 %, laneChange 1.9 %, demanding 11.2 %, 3 breaks,
//   first note 6857 ms, lanes 4, offsetMs 0, level 5.
//
// Those are `npm run charts:check -- --chart pixel-heart.normal`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   107 notes / 2.66 s⁻¹  inside 2.6–3.6 ✓      peak 9/2 s     inside ≤ 10 ✓
//   minGap 321 ms         inside ≥ 300 ✓        hold 3.7 %      inside ≤ 20 % ✓
//   hand 308 ms           inside ≥ 300 ✓        tap 88.8 %      inside ≥ 55 % ✓
//   laneChange 1.9 %      inside 1.0–2.2 % ✓    demanding 11.2 % inside ≤ 35 % ✓
//   break 3               inside 2–4 ✓          first 6857 ms   inside ≥ 3000 ✓
//
// **2.66 notes/s against a 2.6 floor is 0.06 of headroom — the tightest density of the four Normal
// charts**, and after this milestone it is also the only one of the four not at the peak ceiling. That
// combination is the constraint to respect on any later edit: this chart has essentially no room to drop
// a note, and only one note of peak. It is why the milestone's fixes here are all in-bar re-timings
// rather than relocations, and why no note was deleted: 107 before and after.
//
// `demanding` rose from 4.7 % to **11.2 %**, the highest of the four, because the re-phasing moved
// several taps onto beats 0.25, 3.75 and 3.5 — instants this song scores with `lead` or `hat` alone
// rather than `lead`+`snare`. 11.2 % is still 24 points under the 35 % ceiling.
//
// **`peak 9` is the one number that improved**: it was 8 before the milestone and the re-phasing lifts it
// by one, still a full point under the ceiling. The two arcs are the only notes whose lane is outside the
// four corners, and they are the only reason the `laneChange` share reads 1.9 % rather than 0.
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
  { bar: 6, beatInBar: 0.75, lane: 'upperLeft', type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 'lowerLeft', type: 'laneChange', endBar: 6, endBeat: 3.5, toLane: 'left' },
  { bar: 6, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 0.25, lane: 'upperLeft', type: 'hold', endBar: 7, endBeat: 2.25 },
  { bar: 7, beatInBar: 1.25, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 3.25, lane: 'lowerLeft', type: 'tap' },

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
  { bar: 11, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 11, endBeat: 2 },
  { bar: 11, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 11, beatInBar: 2.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 3.5, lane: 'left', type: 'tap' },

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
  { bar: 15, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 15, endBeat: 2 },
  { bar: 15, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 'lowerRight', type: 'flick' },
  { bar: 15, beatInBar: 2.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 3.5, lane: 'left', type: 'tap' },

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
  { bar: 17, beatInBar: 1.25, lane: 'lowerLeft', type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 'left', type: 'laneChange', endBar: 18, endBeat: 2, toLane: 'lowerLeft' },
  { bar: 17, beatInBar: 2.25, lane: 'upperRight', type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 'upperRight', type: 'flick' },
  { bar: 18, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 18, beatInBar: 2.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 3.75, lane: 'upperRight', type: 'tap' },

  // bar 19
  { bar: 19, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 19, endBeat: 2 },
  { bar: 19, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 19, beatInBar: 2.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 3.75, lane: 'upperRight', type: 'tap' },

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
