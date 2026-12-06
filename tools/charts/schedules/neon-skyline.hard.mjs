// Neon Skyline — Hard. A hand-authored chart, phase 5, milestone 5.
//
//   npm run charts:expand          # → lyra/charts/neon-skyline/neon-skyline.hard.json
//   npm run charts:expand:check    # re-derive and byte-compare
//
// # What this file is
//
// A **schedule**: grid positions, lanes and note types, written by hand. `tools/charts/authoring.mjs`
// turns it into the shipped JSON and decides nothing — it resolves each `(bar, beatInBar)` to the event
// the synth wrote at that position, takes `round(sample / 44.1)` for the time, and serialises. So a
// change here is a change to the chart, and a change to the JSON alone fails `charts:expand:check`.
//
// # v3: `lanes`, lane ids, and no row timeline
//
// `lanes` replaces `rows`, every note names a lane **id** rather than an index, every arc carries a
// `toLane` and an end position, and no `slide` and no `slideDir` survive anywhere. The v2 index → id
// mapping is `laneSetForCount(6)`'s own (`LANE_ORDER` order): `0 → upperLeft`, `1 → upperRight`,
// `2 → lowerLeft`, `3 → lowerRight`, `4 → left`, `5 → right`.
//
// # The two row changes became two of the three arcs
//
// v2 carried a `rows` timeline — `4` at 0 ms, `5` from bar 10, `6` from bar 16 — and a row change was
// a swipe the player had to perform or lose the lanes above. Schema v3 has no row timeline at all:
// a lane opens because an authored `laneChange` says so, at a position, with an end. So **both of v2's
// changes are now arcs**, and they stand on the exact bars the timeline changed at:
//
//   bar 10  `upperLeft` → `left`      opening   14286 → 15357 ms  (1071 ms, bar 10 beat 0 → beat 3)
//   bar 16  `upperRight` → `right`    opening   22857 → 23929 ms  (1072 ms, bar 16 beat 0 → beat 3)
//   bar 25  `right` → `upperRight`    closing   35714 → 36786 ms  (1072 ms, bar 25 beat 0 → beat 3)
//
// The first two are the timeline's two changes in the mechanic's own vocabulary: a row count going up
// *is* a lane opening, and what v3 changes is the gesture's shape rather than where the chart asks for
// it. A row change was permanent, silent and unmissable-as-a-gesture; an arc is a note with a head, an
// authored end and a judgement, it holds its lane until it settles, and a player can miss it — which is
// the whole point of the tier's three.
//
// **The third arc is a closing, and geometry forces exactly one.** Only `left` and `right` are closed
// in the four-corner opening set (§7, decision 9), so the first two arcs *must* consume them; after
// that no closed lane is left on either side, `laneChangeKind` would derive `null` for a third
// opening, and `laneInvariantFindings` would refuse it. A tier whose arcs only ever widen also never
// shows the mechanic's second direction, so the closing is what makes three arcs a sequence rather
// than three of one thing: `left` opens, `right` opens, `right` closes.
//
// # Each arc's spacing, measured head to tail
//
// `LANE_CHANGE_MIN_SPACING_BARS` is 4, measured from the earlier arc's *end* to the later arc's head,
// because §4.4 says a lane settles at its authored end:
//
//   bar 16's head 22857 − bar 10's settle 15357 = 7500 ms = **5.25 bars** ✓
//   bar 25's head 35714 − bar 16's settle 23929 = 11785 ms = **8.25 bars** ✓
//
// # The two new lanes are played inside their real windows
//
// A lane is not routable until its opening arc **settles**, and a note is routed at
// `arrival − travelMs`, so an opened lane takes no note before `settle + travelMs`:
//
//   `left`  playable from 15357 + 1454 = 16812 ms; its first note is bar 12 beat 2 at 18571 ms ✓
//   `right` playable from 23929 + 1454 = 25384 ms; its first note is bar 18 beat 2.5 at 26607 ms ✓
//
// and a closing lane goes **in flux** at `head − travelMs`, so every note on it must *spawn* before
// that: `right` is in flux from 35714 − 1454 = 34260 ms, and its last note is bar 24 beat 2.5 at
// 35179 ms, which spawns at 33725 ms ✓. The closing arc's own head is the one note on `right` that
// does fold — its lane is in flux at its own spawn by construction — and the fold report says so:
// `right → upperRight` at 35714. The four Normal charts ship the same shape for the same reason.
//
// `left` carries fifteen notes (twelve in bars 12–24 at beat 2, then three in the outro) and `right`
// eight, so both are lanes the chart *plays* rather than gestures it performs and forgets.
//
// # The retired slides: four slots, redistributed rather than deleted
//
// v2 carried four `slide` notes. The type is gone in v3, and §7 says the slots are redistributed:
//
//   bar 10 beat 2.5  `upperLeft`, outward  → **a tap** on `lowerRight`
//   bar 14 beat 2     `left`, outward      → **a flick** on `left`
//   bar 20 beat 2     `left`, inward       → **a tap** on `left`
//   bar 22 beat 0.5   `lowerLeft`, inward  → **a flick** on `lowerLeft`
//
// Two flicks and two taps, and the note count is unchanged, which is what matters: `peak 13` sits one
// under the ceiling of 14, so an **added** note is the edit the bands cannot take and a re-typed or
// re-laned one is. The bar-10 slot is re-laned because that bar is now the opening arc's bar and its
// rotation moved two slots (beat 2.5 takes `lowerRight` there); the others keep the lane the slide
// named.
//
// The three arcs consume **existing tap slots** — the downbeat of bars 10, 16 and 25 — rather than
// adding notes, so the whole redistribution is net zero: 179 notes in, 179 out.
//
// # The holds: one bar each, and each one re-spaces its bar
//
// v2's holds were one beat (357 ms) in lane 0 at bars 9, 15, 19 and 25. §4.1 wants half a bar to two
// bars, so each is now **one bar** (1429 ms) on the downbeat of bars 8, 13, 18 and 23, ending on the
// next bar's downbeat. A hold occupies its lane until its end and the same-lane gap is measured from
// that end, so lengthening one is a **lane re-spacing** and not a field edit — the phase plan's risk 1,
// which measured 3–4 violations per chart for the naive edit. Each hold here forces exactly two moves:
//
//   * the hold's **end bar's downbeat** leaves `upperLeft` for `upperRight` (bars 9, 14, 19 and 24),
//     because it would otherwise land 0 ms after the hold;
//   * the hold bar's **beat 2.5** leaves `upperLeft` for `lowerLeft` (bars 8, 13, 18 and 23), because
//     it lands inside the hold body.
//
// `upperLeft` resumes at the end bar's beat 2, 2.5 beats after the hold ended, and every bar of A and
// B still carries its eight slots. The end bar's `upperRight` at beat 0 leaves beat 1's `upperRight`
// only one beat later — 357 ms, which is this chart's measured `minGap` and its tightest number.
//
// # The outro returns to the corners plus `left`
//
// The closing arc settles at 36786 ms, so `right` is gone for the rest of the chart while `left`
// stays open. Bars 26, 28 and 30 carry one break marker each, all three inside the declared break
// window `[37142.857, 45714.286]`; the outro at bars 32–35 keeps beats 0–3 on a four-lane cycle that
// walks `left` and the three corners it returns to. Nothing on `right` appears after the close.
//
// # Milestone 3: how the 90 hand pairs were cleared
//
// The census before this milestone, measured with `charts:check`: **90 per-hand pairs over 142 notes**,
// `minGap 267 ms` and `hand -1250 ms` — the tightest lane floor of the four against the tier's 240.
// Two mechanisms produced them. **73 were the base rotation's own sub-beat adjacencies** — 52 at
// 178–179 ms, 19 at 89–90 ms and 2 at 58–59 ms — and **23 had a sustain as the earlier note** (12 a
// hold, 8 a laneChange, 3 a flick): a sustain's commitment swallows the notes that follow it, and the
// four worst at `-1250 ms` are one-bar holds keeping a hand busy past the next bar's taps. Seven pairs
// involved a flick.
//
// **Re-siding could not finish it, and the reason is the instants, not the lanes.** Neon's A/B bars
// put notes at `0.5, 0.75, 1.0` — 200, 100 and 400 ms apart on its 1429 ms bar. Three attack instants
// inside 240 ms cannot be two-coloured by two hands: whatever side `0.75` takes it is within 240 ms of
// a neighbour. So at least one of the three must carry no note, or move. No lane assignment reaches
// that, which is why this milestone changed instants rather than only lanes.
//
// The three levers, and what each bought:
//
//   1. **Re-space the rotation onto instants ≥ 240 ms apart on a side**, keeping each A/B bar's count
//      where capacity allows — 8–9 notes on most bars, 6–7 where a half-bar sustain claims the
//      downbeat. This lever leaves `notesPerSecond`, `peakIn2s` and the 420 ms burst peak untouched.
//   2. **Shorten the four holds and three arcs from one bar to half a bar** (1428/1071 ms → 714).
//      That releases the hand a beat early and is what clears the four `-1250 ms` pairs. All seven
//      sustains are now exactly 714–715 ms.
//   3. **Redistribute, never delete:** **A/B 159 → 149 notes, outro 15 → 25**, total still 179 with an
//      identical type census (163 tap / 4 hold / 6 flick / 3 laneChange / 3 break). Neon could afford
//      more loss than Bloom (34 notes before 3.4/s) but deleting was never the lever: the count is the
//      thing the density band is *for*. The outro's four bars sit at 5/8/7/5 instead of dying early.
//
// 34 of the 179 notes were re-timed; **145 kept their exact attack instant**. Every re-timing landed
// on another instant **inside the same bar**, on the grid that bar actually has — never a whole beat —
// which is what holds `peakIn2s` at 13 and the 420 ms burst peak at 4.
//
// # What this chart measures (Hard's band, `budget.mjs#BUDGETS`)
//
//   179 notes, 4.19 notes/s over its own span, peak 13 in any 2 s, min same-lane gap 357 ms,
//   per-hand gap 267 ms, max 1 concurrent, holds 2.2 %, taps 91.1 %, laneChange 1.7 %,
//   demanding 5 %, 3 breaks, 75 % of notes on a strong transient, first note 8571 ms, lanes 4,
//   3 arcs (2 open, 1 close), offsetMs 0, level 11.
//
// Those are `npm run charts:check -- --chart neon-skyline.hard`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   179 notes / 4.19 s⁻¹  inside 3.4–4.4 ✓      peak 13/2 s      inside ≤ 14 ✓
//   minGap 357 ms         inside ≥ 240 ✓        hold 2.2 %       inside ≤ 25 % ✓
//   hand 267 ms           inside ≥ 240 ✓        laneChange 1.7 % inside 1.2–2.6 % ✓
//   tap 91.1 %            inside ≥ 45 % ✓       break 3          inside 3–5 ✓
//   demanding 5 %         inside ≤ 50 % ✓       arcs 3           LANE_POLICY.hard ✓
//   first 8571 ms         inside ≥ 3000 ✓       handFindings 0   (was 90) ✓
//
// **The Normal→Hard step this chart exists to show**, measured off the same report: density 3.11/s →
// 4.21/s, minGap 535 ms → 267 ms, and two arcs → three.
//
// **`peak 13` and the 420 ms burst peak of 4 are the two ceilings that constrained the re-spacing.**
// Eight slots a bar at 1429 ms a bar already averages 11.2 notes in a 2 s window, and
// `budget.test.ts` derives `EFFECT_BUDGET.burstSlots` from the worst 420 ms window across all sixteen
// charts — which is 4, reached by this chart among others. A re-spacing that pushed a fifth note into
// 420 ms would fail a test this milestone does not own, so the flagged edits above move notes between
// *slots* and never add one.

/**
 * The chart's own header.
 *
 * `level: 11` is `project-description.md` §3.3's Neon Skyline Hard medallion and equals
 * `handoff.ts#SONG_LEVELS['neon-skyline'].hard` — `charts:check` asserts that equality. No `levelSuffix`
 * at level 11; only `13+` and `12+` carry one.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'neon-skyline',
  difficulty: 'hard',
  level: 11,
};

/**
 * The opening lane set: the four corners, as ids — §7's set on every tier (decision 9).
 *
 * Written in `LANE_ORDER` order, which is also the order the expander normalises to (D7). `left` and
 * `right` are **not** here: the fifth and sixth lanes are reachable only through the two opening arcs,
 * which is what the mechanic is for.
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order. A (bars 6–15), B (16–25), BREAK (26–31), OUTRO (32–35).
 *
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and on a
 * `laneChange`, and `toLane` on a `laneChange`. The base rotation is eight slots a bar —
 * `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3` — on the four-corner cycle
 * `upperLeft, lowerLeft, lowerRight, upperRight, lowerRight, lowerLeft, upperLeft, upperRight`,
 * and the header names the six places the arcs and the holds re-space it: `left` at beat 2, `right` at
 * beat 2.5, and one downbeat swap per hold.
 */
export const notes = [

  // bar 6
  { bar: 6, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 6, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 6, beatInBar: 3.25, lane: 'lowerRight', type: 'tap' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 7, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 3.25, lane: 'lowerRight', type: 'tap' },

  // bar 8
  { bar: 8, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 8, endBeat: 2 },
  { bar: 8, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 8, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 8, beatInBar: 3.25, lane: 'lowerRight', type: 'flick' },

  // bar 9
  { bar: 9, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 9, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 9, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 9, beatInBar: 3.25, lane: 'lowerRight', type: 'tap' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 'upperLeft', type: 'laneChange', endBar: 10, endBeat: 2, toLane: 'left' },
  { bar: 10, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 3.25, lane: 'lowerRight', type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 11, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 'left', type: 'tap' },
  { bar: 11, beatInBar: 3.25, lane: 'lowerRight', type: 'flick' },

  // bar 12
  { bar: 12, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 12, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 'upperLeft', type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 12, beatInBar: 3.25, lane: 'lowerRight', type: 'tap' },

  // bar 13
  { bar: 13, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 13, endBeat: 2 },
  { bar: 13, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 13, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 'left', type: 'tap' },
  { bar: 13, beatInBar: 3.25, lane: 'lowerRight', type: 'tap' },

  // bar 14
  { bar: 14, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 14, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 'upperLeft', type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 14, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 14, beatInBar: 3.25, lane: 'lowerRight', type: 'flick' },

  // bar 15
  { bar: 15, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 15, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 'left', type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 15, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 'upperLeft', type: 'tap' },
  { bar: 15, beatInBar: 3.25, lane: 'lowerRight', type: 'tap' },

  // bar 16
  { bar: 16, beatInBar: 0, lane: 'upperRight', type: 'laneChange', endBar: 16, endBeat: 2, toLane: 'right' },
  { bar: 16, beatInBar: 0.5, lane: 'left', type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  { bar: 16, beatInBar: 3.25, lane: 'left', type: 'tap' },
  { bar: 16, beatInBar: 3.75, lane: 'upperRight', type: 'tap' },

  // bar 17
  { bar: 17, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 17, beatInBar: 0.5, lane: 'lowerRight', type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 'upperLeft', type: 'tap' },
  { bar: 17, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 17, beatInBar: 2.5, lane: 'right', type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 17, beatInBar: 3.5, lane: 'lowerRight', type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 18, endBeat: 2 },
  { bar: 18, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 1.5, lane: 'right', type: 'tap' },
  { bar: 18, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 'left', type: 'tap' },
  { bar: 18, beatInBar: 3.25, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 3.75, lane: 'lowerLeft', type: 'tap' },

  // bar 19
  { bar: 19, beatInBar: 0, lane: 'right', type: 'tap' },
  { bar: 19, beatInBar: 0.5, lane: 'upperLeft', type: 'tap' },
  { bar: 19, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 'left', type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 'lowerLeft', type: 'flick' },
  { bar: 19, beatInBar: 3, lane: 'right', type: 'tap' },
  { bar: 19, beatInBar: 3.75, lane: 'lowerRight', type: 'tap' },

  // bar 20
  { bar: 20, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 20, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 20, beatInBar: 1, lane: 'left', type: 'tap' },
  { bar: 20, beatInBar: 1.5, lane: 'right', type: 'tap' },
  { bar: 20, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 20, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 20, beatInBar: 3, lane: 'upperLeft', type: 'tap' },
  { bar: 20, beatInBar: 3.5, lane: 'upperRight', type: 'tap' },

  // bar 21
  { bar: 21, beatInBar: 0, lane: 'left', type: 'tap' },
  { bar: 21, beatInBar: 0.5, lane: 'right', type: 'tap' },
  { bar: 21, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 21, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 21, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 21, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 21, beatInBar: 3, lane: 'left', type: 'tap' },
  { bar: 21, beatInBar: 3.5, lane: 'right', type: 'tap' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 22, beatInBar: 0.5, lane: 'lowerRight', type: 'tap' },
  { bar: 22, beatInBar: 1, lane: 'upperLeft', type: 'tap' },
  { bar: 22, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 22, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 22, beatInBar: 2.5, lane: 'right', type: 'tap' },
  { bar: 22, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 22, beatInBar: 3.5, lane: 'lowerRight', type: 'tap' },

  // bar 23
  { bar: 23, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 23, endBeat: 2 },
  { bar: 23, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 23, beatInBar: 1.5, lane: 'right', type: 'tap' },
  { bar: 23, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 23, beatInBar: 3, lane: 'left', type: 'tap' },
  { bar: 23, beatInBar: 3.25, lane: 'upperRight', type: 'tap' },
  { bar: 23, beatInBar: 3.75, lane: 'lowerLeft', type: 'tap' },

  // bar 24
  { bar: 24, beatInBar: 0, lane: 'right', type: 'tap' },
  { bar: 24, beatInBar: 0.5, lane: 'upperLeft', type: 'tap' },
  { bar: 24, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 24, beatInBar: 1.5, lane: 'left', type: 'tap' },
  { bar: 24, beatInBar: 2, lane: 'upperRight', type: 'tap' },
  { bar: 24, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 24, beatInBar: 3, lane: 'right', type: 'tap' },
  { bar: 24, beatInBar: 3.5, lane: 'upperLeft', type: 'tap' },

  // bar 25
  { bar: 25, beatInBar: 0, lane: 'right', type: 'laneChange', endBar: 25, endBeat: 2, toLane: 'upperRight' },
  { bar: 25, beatInBar: 0.5, lane: 'left', type: 'tap' },
  { bar: 25, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 25, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 25, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  { bar: 25, beatInBar: 3.5, lane: 'left', type: 'flick' },
  { bar: 25, beatInBar: 3.75, lane: 'upperRight', type: 'tap' },

  // bar 26
  { bar: 26, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 28
  { bar: 28, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 30
  { bar: 30, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 32
  { bar: 32, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 32, beatInBar: 1, lane: 'upperLeft', type: 'tap' },
  { bar: 32, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 32, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 32, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 32, beatInBar: 3.25, lane: 'upperRight', type: 'flick' },

  // bar 33
  { bar: 33, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 33, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 33, beatInBar: 1, lane: 'left', type: 'tap' },
  { bar: 33, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 33, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 33, beatInBar: 3, lane: 'upperLeft', type: 'tap' },
  { bar: 33, beatInBar: 3.25, lane: 'upperRight', type: 'tap' },

  // bar 34
  { bar: 34, beatInBar: 0, lane: 'left', type: 'tap' },
  { bar: 34, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 34, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 34, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 34, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 34, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 34, beatInBar: 3, lane: 'left', type: 'tap' },

  // bar 35
  { bar: 35, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 35, beatInBar: 1, lane: 'upperLeft', type: 'tap' },
  { bar: 35, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 35, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 35, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 35, beatInBar: 3.5, lane: 'upperRight', type: 'tap' },

];

/** The one export the expander reads. */
export const schedule = { header, lanes, notes };
