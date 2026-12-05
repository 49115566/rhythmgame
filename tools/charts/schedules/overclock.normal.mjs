// Overclock — Normal. A hand-authored chart, phase 5, milestone 4.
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
// Level 8 — the highest Normal medallion of the four — and the same vocabulary as its siblings: six
// slots a bar, one-beat holds on phrase-end downbeats grown to one bar, three break notes, and an outro
// that thins as the song lands.
//
// **One lane per slot, rotating `0, 1, 2, 3, 0, 1`.** At 174 BPM a beat is 344.83 ms and a half-beat is
// 172 ms — both below Normal's 300 ms same-lane floor. Both recurring lanes are used at beats `0` and
// `2.5`, so lane 0's wrap to the next bar's downbeat is 1.5 beats — **517 ms** — while lane 1 takes
// beats `1` and `3`, two beats (689 ms) apart. Lanes 2 and 3 appear once a bar each.
//
// **Density is not the constraint on this song; the window is.** Overclock is 174 BPM with a 16th-note
// `lead` arpeggio running through all of A and B — 433 distinct attack instants, a 9.81 notes/s ceiling,
// the richest supply of the four songs. Six slots a bar is comfortably inside the band at 3.09 notes/s,
// and a seventh would fit the music; it is not authored because `peakIn2s` is already exactly at the
// tier's ceiling of 10 and the four Normal charts share one shape.
//
// # The two arcs: one opens the fifth lane, one closes it
//
// Normal's two arcs show the mechanic in **both** directions — an **opening** in section A and a
// **closing** in section B, so the fifth lane is opened, played, and then given back. That is the only
// shape a two-arc Normal chart can wear while keeping at least one lane per side (§4.3): a second
// *opening* would leave three lanes on one side and no way back, and a closing arc needs two open lanes
// on its side before it can take one away.
//
//   opening   bar 9 beat 3  → bar 10 beat 1   `upperRight` → `right`    690 ms   (half a bar)
//   closing   bar 20 beat 2 → bar 21 beat 2   `right` → `upperRight`   1379 ms   (one bar)
//
// **10.25 bars apart head-to-tail** — the opening settles at 14138 ms and the closing's head is 28276 ms
// — well past `LANE_CHANGE_MIN_SPACING_BARS`'s four. Half a bar at this tempo is 689.66 ms, so the
// opening's 690 ms is the rule's own ±1 ms slack in action; the closing is a full bar at 1379 ms.
//
// The left side keeps two lanes (`upperLeft`, `lowerLeft`) throughout, and the right side runs two →
// three → two, so every side is inside §4.3's one-to-three at every instant and no arc crosses the
// centre.
//
// **The fifth lane is played before it closes.** `right` carries four notes: bars 12, 17 and 19 and the
// closing arc's own head at bar 20 (17414, 24310, 27069 and 28276 ms). Both ends of that window come
// from the spawn rule rather than from the arcs, and the two ends are not symmetric:
//
//   * the **first** instant is `settle + travelMs` — an arc's settled lane is not *routable* until the
//     arc settles, and a note is resolved at `arrival − travelMs`, so `right` takes no note before
//     14138 + 1454 = **15592 ms**;
//   * the **last** instant is the closing arc's head itself — the lane goes *in flux* (closed to new
//     spawns while the arc is on screen) from `head − travelMs`, so a note must **spawn** before that,
//     which is the same as arriving before **28276 ms**.
//
// 1454 ms is `travelMs` at the default note speed (`16000 / 11`). Bars 12, 17 and 19 sit inside
// 15592–28276 with room at both ends, and the closing arc's own head is the last note on the lane.
//
// # The retired slides: one became the opening arc's slot, one became a flick
//
// v2 carried two `slide` notes — bar 9 beat 3 (`inward`) and bar 17 beat 1.5 (`outward`). In v3 neither
// type exists, and §7 says the slots are redistributed rather than deleted:
//
//   * **slide at bar 9 beat 3 → the opening arc.** The slot was already on `upperRight`, which is a lane
//     an opening arc can start from, so the arc consumes it unchanged: one note, one instant, same lane,
//     and nothing else in bar 9 moves.
//   * **slide at bar 17 beat 1.5 → a flick.** A tap was the other option and is legal, but the flick
//     keeps the tier's demanding vocabulary alive after the slides are gone and the budget has the room:
//     Normal's `demandingShareMax` is 35 % and this chart measures **3.7 %** with all three flicks
//     counted. The note count stays at 135 either way, which is what matters — `peak 10` is exactly the
//     ceiling, so a **type** change on an existing slot is the only kind of edit the bands allow.
//
// The closing arc's slot is the third change, and it is a **tap** that becomes the arc: bar 20's beat 2.
// That slot was `lowerRight` in the v2 rotation, so the arc moves it to `right` as well as changing its
// type — an authored lane change on a slot that already existed, not a new note.
//
// # The holds: half a bar each, and the re-phasing that followed
//
// A hold occupies its lane until `timeMs + durationMs`, and the same-lane gap is measured from that end,
// not from its start. Every hold here was **one bar** — 1379 ms, inside §4.1's band — on a phrase-end
// downbeat in `upperLeft` (bars 7, 12, 17 and 22), and it ended on the next bar's downbeat. On the
// unmodified six-slot rotation that downbeat is the next `upperLeft` note, so the gap would be **0 ms**;
// and because `upperLeft` is also used at beat 2.5, the hold's own bar's beat-2.5 tap lands **inside**
// the hold. Phase 1's milestone 2 shortened all four to **half a bar** (690 ms), §4.1's lower bound,
// which §8.4(b) records had never been used on any of the 63 committed holds.
//
// Shortening alone is never sufficient: a half-bar hold settles at beat 2, so the bar's left-hand notes
// at 1.5 and 2.5 are still inside its body. At 174 BPM a beat is 344.8 ms — above the 300 ms Normal
// floor by 44.8 ms — so one beat of separation between two notes on one hand **is** legal, which is
// what makes this chart re-timeable at all. (The Easy version of this song could not re-side anything:
// its floor is 380 ms, above the beat. On Normal the floor is 300 ms and a beat clears it.)
//
// Each hold bar is re-phased to six notes. Taking **bar 7**, committed as `0 hold`, `1 UR`, `1.5 LL`,
// `2 LR`, `2.5 UL`, `3 UR`:
//
//   1. **the hold shortens** 1 bar → half (1379 → 690 ms), settling at beat 2 (10345 ms);
//   2. **beat 1 → 0.5** on `upperRight` (10000 → 9828 ms);
//   3. **beat 3 → 3.5** on `upperRight` (10690 → 10862 ms);
//   4. **beat 1.5 re-sides** `lowerLeft` → `upperRight`, and **beat 2 re-times and re-sides**
//      `lowerRight` → `upperRight` at 2.5 — the right hand then runs 0.5, 1.5, 2.5, 3.5 at one beat
//      each, 345 ms apart;
//   5. **beat 2.5 re-times and re-sides** `upperLeft` → `upperLeft` at 3 — the left-hand note can only
//      return once the hold has settled at beat 2, and 3 is the first instant a beat clear of it.
//
// The same five moves repeat on bars 12, 17 and 22. Where a bar also carries an authored **flick** the
// flick keeps its instant or moves by the minimum the spacing allows: bar 12's flick goes 2 → 3.5 on
// `lowerRight`, bar 17's goes 1.5 → 3.25, and bar 21's goes 1 → 3.
//
// **Eight notes left their bars, and every one is named because that is the point of this comment.**
// None was deleted: the count is 135 before and after.
//
//   * **bar 21 beat 2.5 → bar 22 beat 0.5** and **bar 21 beat 3 → bar 22 beat 1.5**. Bar 21 is the
//     closing arc's landing bar and its right hand is crowded; the two notes move one bar on.
//   * **bar 22 beat 2.5 → bar 23 beat 0** and **bar 22 beat 3 → bar 23 beat 1**. Bar 22 is a hold bar
//     with no room for a seventh note.
//   * **bar 23 beat 2.5 → bar 30 beat 0** and **bar 23 beat 3 → bar 30 beat 0.25**. Bar 23 is the last
//     A/B bar; the outro's first bar has the room, and this is the pair that reaches furthest (32586 →
//     41379 ms).
//   * **bar 30 beat 2 → bar 31 beat 0** and **bar 31 beat 2 → bar 32 beat 0**. The outro bars thin as
//     this song lands, and the notes cascade one bar forward rather than being dropped.
//
// **Bars 24–27 carry only beats 0 and 2** and **bars 33–35 have no beat 2** — their beats are
// `0, 0.25…1.75, 2.5, 3.5` — so the outro runs bars 30–32 at beats 0 and 2, then bars 33–35 at
// **beats 0 and 2.5**, where `snare` sits on 2.5 and the note lands on a real attack instant.
//
// # The outro returns to the corners
//
// The closing arc settles at bar 21's beat 2, so `right` is closed for the rest of the chart. Unlike the
// Easy charts — which open their fifth lane near the break and keep playing it into the outro — every
// one of the twelve outro notes at bars 30–35 is on `upperLeft` or `lowerLeft`. That is the visible
// difference between the tiers: Normal hands the lane back, so a player who has just learned the gesture
// finishes on the field they started on.
//
// # The four ways this song is not Neon Skyline, all measured
//
// **There is no `kick` anywhere in Overclock.** Its voices are bass, chordPad, fx, hat, lead and snare —
// `budget.mjs#ONSET_ATTACK_VOICES` says so in its own comment. Every tap here lands on the `lead` or
// `snare` that runs through A and B, which is why the strong share below is **100 %**, the highest of
// the four Normal charts.
//
// **Bars 24–27 carry only beats 0 and 2.** The bar is otherwise empty — this is what the song's break
// looks like: a held lead note over a two-beat pulse, not a drumless silence. The A/B figure stops at bar
// 23 because bar 24 has no beat 1, 1.5, 2.5 or 3 for it to land on.
//
// **Bar 24's downbeat resolves to 33103 ms, before `breakSection.startMs` 33103.447.** A break marker
// there would fail `breakFindings` by 0.447 ms — the same class of miss `chart.test.ts` documents for
// Neon's 37143 ms, and the reason `overclock.easy.mjs` puts its breaks at 25/27/29. This chart copies
// that measured choice rather than re-deriving it. The three break notes resolve to 34483, 37241 and
// 40000 ms, all inside `[33103.447, 41379.32]`.
//
// **Bars 33–35 have no beat 2** — their beats are `0, 0.25…1.75, 2.5, 3.5`, so the song's own grid drops
// the on-beat accent and keeps the off-beat. An outro figure at beats `{0, 2}` through bar 35 would be
// refused by the expander with "that bar's beats are 0, 0.25, 0.5, … 2.5, 3.5". So the outro runs bars
// 30–32 at beats 0 and 2, then bars 33–35 at **beats 0 and 2.5** — and `snare` sits on 2.5 there, so the
// second note of each of the last three bars is a legal attack instant rather than a note on nothing.
//
// # What this chart measures (Normal's band, `budget.mjs#BUDGETS`)
//
//   135 notes, 3.09 notes/s over its own span, peak 10 in any 2 s, min same-lane gap 344 ms,
//   max 1 concurrent, holds 3.0 %, taps 91.1 %, laneChange 1.5 %, demanding 8.9 %, 3 breaks,
//   first note 5517 ms, lanes 4, offsetMs 0, level 8.
//
// Those are `npm run charts:check -- --chart overclock.normal`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   135 notes / 3.09 s⁻¹  inside 2.6–3.6 ✓      peak 10/2 s     inside ≤ 10 ✓
//   minGap 344 ms         inside ≥ 300 ✓        hold 3.0 %      inside ≤ 20 % ✓
//   hand 311 ms           inside ≥ 300 ✓        tap 91.1 %      inside ≥ 55 % ✓
//   laneChange 1.5 %      inside 1.0–2.2 % ✓    demanding 8.9 % inside ≤ 35 % ✓
//   break 3               inside 2–4 ✓          first 5517 ms   inside ≥ 3000 ✓
//
// **`peak 10` is exactly the ceiling and `hand 311 ms` is 11 ms above the floor.** Both are numbers to
// watch on a later edit. The 311 ms is the bar-17→18 pair the re-phasing produced; the beat here is
// 344.8 ms, so any two notes the figure puts a beat and a quarter apart land just over the floor.
//
// `demanding` rose from 3.7 % to **8.9 %** in this milestone, and the cause is the eight relocations:
// four of them landed on the outro's beat-0.25/2.5 instants, which carry `lead` without `snare`, so they
// count as demands rather than taps. 8.9 % is 26 points under the 35 % ceiling.
//
// The first note at 5517 ms is the earliest of the four Normal charts, because Overclock's intro is the
// shortest (four bars at 174 BPM is 5.5 s). It clears the 3000 ms countdown floor with 2.5 s to spare.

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

/**
 * The opening lane set: the four corners, as ids — §7's set on every tier.
 *
 * Written in `LANE_ORDER` order, which is also the order the expander normalises to (D7). `right` is
 * **not** here: the fifth lane is reachable only through the opening arc at bar 9, which is what the
 * mechanic is for.
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order. A (bars 4–13), B (14–23), BREAK (24–29), OUTRO (30–35).
 *
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and on a
 * `laneChange`, and `toLane` on a `laneChange`. Bar 24 is left without notes of its own: its downbeat is
 * before the break section and its only other event is the beat 2 `lead`, which the break markers below
 * step over.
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
  { bar: 6, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 7, endBeat: 2 },
  { bar: 7, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 'upperLeft', type: 'tap' },
  { bar: 7, beatInBar: 3.5, lane: 'upperRight', type: 'tap' },

  // bar 8
  { bar: 8, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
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
  { bar: 9, beatInBar: 3, lane: 'upperRight', type: 'laneChange', endBar: 10, endBeat: 1, toLane: 'right' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 'upperLeft', type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 10, beatInBar: 2.25, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 3.25, lane: 'upperLeft', type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 12
  { bar: 12, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 12, endBeat: 2 },
  { bar: 12, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 'right', type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 'upperLeft', type: 'tap' },
  { bar: 12, beatInBar: 3.5, lane: 'lowerRight', type: 'flick' },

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
  { bar: 15, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 15, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 16
  { bar: 16, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 17
  { bar: 17, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 17, endBeat: 2 },
  { bar: 17, beatInBar: 0.75, lane: 'upperRight', type: 'tap' },
  { bar: 17, beatInBar: 1.75, lane: 'lowerRight', type: 'tap' },
  { bar: 17, beatInBar: 2.75, lane: 'right', type: 'tap' },
  { bar: 17, beatInBar: 3.25, lane: 'lowerLeft', type: 'flick' },
  { bar: 17, beatInBar: 3.75, lane: 'upperRight', type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0.5, lane: 'upperLeft', type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 18, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 19
  { bar: 19, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 19, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 20
  { bar: 20, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 20, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 20, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 20, beatInBar: 2, lane: 'right', type: 'laneChange', endBar: 21, endBeat: 2, toLane: 'upperRight' },
  { bar: 20, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 20, beatInBar: 3.5, lane: 'upperLeft', type: 'tap' },

  // bar 21
  { bar: 21, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 21, beatInBar: 1.75, lane: 'upperLeft', type: 'tap' },
  { bar: 21, beatInBar: 2.75, lane: 'upperLeft', type: 'tap' },
  { bar: 21, beatInBar: 3, lane: 'upperRight', type: 'flick' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 22, endBeat: 2 },
  { bar: 22, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 22, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 22, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 22, beatInBar: 3, lane: 'upperLeft', type: 'tap' },
  { bar: 22, beatInBar: 3.5, lane: 'upperRight', type: 'tap' },

  // bar 23
  { bar: 23, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 23, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 23, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 23, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 23, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 23, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 25
  { bar: 25, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 27
  { bar: 27, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 29
  { bar: 29, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 30
  { bar: 30, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 30, beatInBar: 0.25, lane: 'upperRight', type: 'tap' },
  { bar: 30, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

  // bar 31
  { bar: 31, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 31, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

  // bar 32
  { bar: 32, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 32, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 32, beatInBar: 3, lane: 'upperLeft', type: 'tap' },

  // bar 33
  { bar: 33, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 33, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },

  // bar 34
  { bar: 34, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 34, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },

  // bar 35
  { bar: 35, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 35, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
];

/**
 * The one export the expander reads.
 *
 * The three pieces above are named and exported individually so this file reads top-down as a header,
 * a lane set and a note list; this record is what `authoring.mjs` consumes.
 */
export const schedule = { header, lanes, notes };
