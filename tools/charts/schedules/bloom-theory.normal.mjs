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
//   closing   bar 16 beat 0   → bar 17 beat 0    `right` → `upperRight`   1600 ms   (one bar)
//
// **9.13 bars apart head-to-tail** — the opening settles at 11000 ms and the closing's head is 25600 ms
// — well past `LANE_CHANGE_MIN_SPACING_BARS`'s four. Both durations sit inside §4.1's half-a-bar-to-two-
// bars band: half a bar here is 800 ms and one bar 1600 ms.
//
// The opening arc is **half a bar, not a bar**, and it is the same-lane rule that decides it. A one-bar
// arc from bar 6 beat 1.5 would not settle until bar 7 beat 1.5 (11800 ms), and `upperRight` is played at
// bar 7 beats 0.5 and 1.5 — 400 ms and 0 ms before that. Lengthening it in place was measured and
// refused at **−400 ms** on `upperRight`. Half a bar settles at bar 6's beat 3.5, before any of them.
// The closing arc is a full bar because its head is a downbeat, which has a whole bar of grid before the
// next downbeat and nothing in `right` or `upperRight` in between.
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
// # The holds: one bar each, and each one re-spaces the bar it rings into
//
// A hold occupies its lane until `timeMs + durationMs`, and the same-lane gap is measured from that end,
// not from its start. Every hold here is **one bar** — 1600 ms, inside §4.1's band — on a phrase-end
// downbeat in `upperLeft`, and it ends on the next bar's downbeat, which in the unmodified rotation is
// the next `upperLeft` tap: gap **0 ms**. Lengthening the four v2 one-beat holds in place and touching
// nothing else was simulated against the committed chart and produces exactly that, three times (the
// fourth hold ends on the break section's first downbeat, where the only note is a break marker and
// there is nothing to re-space). So the re-timing is a **lane re-spacing**, not a field edit:
//
//   * bar 8's downbeat vacates `upperLeft` for `lowerRight`. `upperLeft` then resumes on bar 9's
//     downbeat, 1600 ms after the hold ended, which is clear of the floor by a bar; the `minGap` this
//     chart measures is still **400 ms**, and it is the rotation's own `0.5 → 1.5` gap on `upperRight`,
//     untouched by any of this;
//   * bar 12's downbeat vacates `upperLeft` for `right`, the lane the opening arc opened: the fifth
//     lane's second use, and part of why it is not opened and ignored;
//   * bar 16's downbeat is the closing arc, which likewise leaves `upperLeft` free;
//   * bar 20's downbeat is a break marker, which carries no lane, so bar 19's hold needs nothing.
//
// `upperLeft` resumes 1600 ms after each hold ends, and every bar still carries its seven slots.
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
//   tap 90.6 %            inside ≥ 55 % ✓       laneChange 1.6 % inside 1.0–2.2 % ✓
//   demanding 3.9 %       inside ≤ 35 % ✓       break 3         inside 2–4 ✓
//   first 6400 ms         inside ≥ 3000 ✓
//
// **`peak 10` is exactly the ceiling.** The note count is unchanged from v2's 127 — every edit above is
// a type, lane or end change on a slot that already existed, and no slot was added or dropped — which is
// what keeps both the peak and the 2.89 notes/s reading where they were. The strong-transient share is
// the lowest of the four Normal charts, and one slot explains most of it: **Bloom's beat 0.5 carries a
// lone `hat`** — no `voxChop`, unlike beats 0, 0.75, 1.5 and 2.5 — so each of A's and B's sixteen bars
// contributes one weak note there. Nine of the outro's taps land on `chordPad`+`hat` as the melody
// leaves, and two of the three break notes are bass-led. The four holds are strong: every phrase-end
// downbeat carries `kick`+`voxChop`.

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
  { bar: 4, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 4, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 4, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 4, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 5
  { bar: 5, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 5, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 5, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 5, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 5, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 5, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 5, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 6
  { bar: 6, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 6, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 6, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 'upperRight', type: 'laneChange', toLane: 'right', endBar: 6, endBeat: 3.5 },
  { bar: 6, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 8, endBeat: 0 },
  { bar: 7, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 8
  { bar: 8, beatInBar: 0, lane: 'lowerRight', type: 'tap' },
  { bar: 8, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 8, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 9
  { bar: 9, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 9, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 'lowerLeft', type: 'flick' },
  { bar: 9, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 'right', type: 'tap' },
  { bar: 10, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 12, endBeat: 0 },
  { bar: 11, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 12
  { bar: 12, beatInBar: 0, lane: 'right', type: 'tap' },
  { bar: 12, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 13
  { bar: 13, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 13, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 13, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 13, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 14
  { bar: 14, beatInBar: 0, lane: 'right', type: 'tap' },
  { bar: 14, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 14, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 14, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 15
  { bar: 15, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 16, endBeat: 0 },
  { bar: 15, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 15, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 16
  { bar: 16, beatInBar: 0, lane: 'right', type: 'laneChange', toLane: 'upperRight', endBar: 17, endBeat: 0 },
  { bar: 16, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 16, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 17
  { bar: 17, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 17, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 17, beatInBar: 0.75, lane: 'lowerLeft', type: 'flick' },
  { bar: 17, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 17, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 17, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 18, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 18, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 18, beatInBar: 2.5, lane: 'lowerRight', type: 'flick' },

  // bar 19
  { bar: 19, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 20, endBeat: 0 },
  { bar: 19, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 19, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },

  // bar 20
  { bar: 20, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 24
  { bar: 24, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 26
  { bar: 26, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 26, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

  // bar 27
  { bar: 27, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 27, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

  // bar 28
  { bar: 28, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 28, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

  // bar 29
  { bar: 29, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 29, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

  // bar 30
  { bar: 30, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 30, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

  // bar 31
  { bar: 31, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 31, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
];

/**
 * The one export the expander reads.
 *
 * The three pieces above are named and exported individually so this file reads top-down as a header,
 * a lane set and a note list; this record is what `authoring.mjs` consumes.
 */
export const schedule = { header, lanes, notes };
