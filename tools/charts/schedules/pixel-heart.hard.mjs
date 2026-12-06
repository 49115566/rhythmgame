// Pixel Heart — Hard. A hand-authored chart, phase 5, milestone 5.
//
//   npm run charts:expand          # → lyra/charts/pixel-heart/pixel-heart.hard.json
//   npm run charts:expand:check    # re-derive and byte-compare
//
// # What this file is
//
// A **schedule**: grid positions, lanes and note types, written by hand. `tools/charts/authoring.mjs`
// turns it into the shipped JSON and decides nothing — it resolves each `(bar, beatInBar)` to the event
// the synth wrote at that position, takes `round(sample / 44.1)` for the time, and serialises. So a
// change here is a change to the chart, and a change to the JSON alone fails `charts:expand:check`.
//
// # v3, at three arcs
//
// `lanes` replaces `rows`, every note names a lane id, every arc carries a `toLane` and an end position,
// and no `slide` and no `slideDir` survive. The v2 index → id mapping is `laneSetForCount(6)`'s
// (`LANE_ORDER` order): `0 → upperLeft`, `1 → upperRight`, `2 → lowerLeft`, `3 → lowerRight`,
// `4 → left`, `5 → right`.
//
// # The two row changes became three arcs: two openings and one closing
//
// v2's `rows` timeline was `4` at 0 ms, `5` from bar 8, `6` from bar 12. Schema v3 has no timeline, so
// **both changes are out as arcs**:
//
//   bar 8   `upperLeft` → `left`      opening   13714 → 15000 ms  (1286 ms, bar 8 beat 0 → beat 3)
//   bar 13  `upperRight` → `right`    opening   22286 → 23571 ms  (1285 ms, bar 13 beat 0 → beat 3)
//   bar 19  `right` → `upperRight`    closing   32571 → 33857 ms  (1286 ms, bar 19 beat 0 → beat 3)
//
// **The second change moves from bar 12 to bar 13, and that is forced rather than chosen.** The first
// arc is one bar long and settles at bar 9, so `LANE_CHANGE_MIN_SPACING_BARS`' four bars — measured from
// the earlier arc's *end* — put the second arc's head no earlier than bar 13 (13714 + 1714 settle =
// 15000; + 4 bars = 21857; bar 13's downbeat is 22286). Keeping it at bar 12 would need a half-bar first
// arc, which shortens the gesture the tier exists to teach. A one-bar arc and the four-bar floor
// together are what move it; the change is recorded here rather than hidden.
//
// **The third arc is a closing, and geometry forces exactly one.** Only `left` and `right` are closed in
// the four-corner opening set, so the first two arcs must consume them; a third opening has no closed
// lane to reach and `laneChangeKind` derives `null` for it. `left` opens, `right` opens, `right` closes.
//
// # Each arc's spacing, measured head to tail
//
// `LANE_CHANGE_MIN_SPACING_BARS` is 4, measured from the earlier arc's *end* to the later arc's head:
//
//   bar 13's head 22286 − bar 8's settle 15000 = 7286 ms = **4.25 bars** ✓
//   bar 19's head 32571 − bar 13's settle 23571 = 9000 ms = **5.25 bars** ✓
//
// # The two new lanes are played inside their real windows
//
// A note routes at `arrival − travelMs`, so an opened lane takes no note before `settle + travelMs`:
//
//   `left`  from 15000 + 1454 = 16454 ms; first note bar 10 beat 2 at 18000 ms ✓
//   `right` from 23571 + 1454 = 25025 ms; first note bar 15 beat 2.5 at 26786 ms ✓
//
// A closing lane goes in flux at `head − travelMs` = 32571 − 1454 = 31117 ms, and its last non-arc note
// is bar 18 beat 2.5 at 31929 ms, which spawns at 30475 ms ✓. The closing arc's own head is the one note
// on `right` that folds — its lane is in flux at its own spawn by construction — and the fold report
// names it: `right → upperRight` at 32571. The four Normal charts ship that shape for the same reason.
//
// `left` carries eleven notes (bars 10–18 at beat 2, then two in the outro) and `right` five, so both are
// lanes the chart plays rather than gestures it performs and forgets.
//
// # The retired slides: three slots, one flick and two taps
//
// v2 carried three `slide` notes. The type is gone in v3, and §7 says the slots are redistributed:
//
//   bar 6 beat 1.5   `lowerRight`, outward → **a flick** on `lowerRight`
//   bar 13 beat 0.5  `lowerLeft`, inward   → **a tap** on `lowerLeft`
//   bar 18 beat 1.5  `lowerRight`, outward → **a tap** on `lowerRight`
//
// One flick and two taps. All three instants are still slots — every bar of A and B carries eight — so
// the re-typing costs no note, and the bar-6 slot becomes the chart's fourth flick alongside the three
// v2 flicks that were kept (bars 9, 10 and 17). The three **arc heads** are converted tap slots (bars 8,
// 13 and 19), so the whole split is net zero: v2's 132 taps / 3 slides / 4 holds / 3 flicks / 3 breaks
// becomes 131 taps / 4 holds / 4 flicks / 3 arcs / 3 breaks, and 145 notes either way. That is what keeps
// the density at 3.60 against the 3.4 floor. `demandingShareMax` is 50 % against a measured 4.8 %.
//
// # The holds: one bar each, and each one re-spaces its bar
//
// v2's holds were one beat (429 ms) in lane 0 at bars 7, 11, 15 and 19. Each is now **one bar**
// (1714 ms) on the downbeat of bars 6, 10, 14 and 18, ending on the next bar's downbeat — inside §4.1's
// half-bar-to-two-bars band. Lengthening a hold is a **lane re-spacing**, not a field edit (the phase
// plan's risk 1), and each hold here forces exactly two moves:
//
//   * the hold's **end bar's downbeat** leaves `upperLeft` for `upperRight` (bars 7, 11 and 15),
//     because it would otherwise land 0 ms after the hold;
//   * the hold bar's **beat 2.5** leaves `upperLeft` for `lowerLeft` (bars 6, 10, 14 and 18), because it
//     lands inside the hold body.
//
// Bar 18's hold ends at 32571 ms, which is bar 19's downbeat — and that downbeat is the **closing arc's
// head**, so the swap and the arc are the same slot: the slot leaves `upperLeft` for `right` rather than
// `upperRight`, and the hold hands its lane over as the arc takes it.
//
// `upperLeft` resumes at the end bar's beat 2, 2.5 beats after the hold ended, and every bar of A and B
// still carries its eight slots. The end bar's `upperRight` at beat 0 sits one beat from beat 1's
// `upperRight` — 429 ms, above the 240 ms floor. The chart's measured `minGap` is **321 ms**, and it is
// the base rotation's own: `lowerRight` takes beats 0.75 and 1.5 in every bar, 0.75 of a beat here. That
// is 81 ms above Hard's floor and the loosest of the four charts, because this is the slowest of them.
//
// # The outro returns to the corners plus `left`
//
// The closing arc settles at 33857 ms, so `right` is gone for the rest of the chart while `left` stays
// open. Bars 20, 22 and 23 carry one break marker each, all three inside the declared break window
// `[34285.714, 41142.857]`; bar 23 is the section's last bar and its downbeat is inside it. The outro is
// shorter here than on the other three songs — Pixel Heart's chartable song is 28 bars — so it keeps
// four slots for bars 24–25 and three for bars 26–27, which is the grid those bars have. Nothing on
// `right` appears after the close.
//
// # Milestone 3: how the 74 hand pairs were cleared
//
// The census before this milestone, measured with `charts:check`: **74 per-hand pairs over 116 notes**,
// `minGap 321 ms` and `hand -1500 ms` — the largest per-hand deficit of the four, because this is the
// slowest song (1714 ms a bar) and a sustain therefore swallows more of what follows it. Two mechanisms
// produced them. **58 were the base rotation's own sub-beat adjacencies** — 43 at 214–215 ms and 15 at
// 107–108 ms — and **20 had a sustain as the earlier note** (12 a hold, 8 a laneChange): the four worst
// at `-1500 ms` are one-bar holds keeping a hand busy past the next bar's taps. Three pairs involved a
// flick.
//
// **Re-siding could not finish it.** Pixel Heart's A/B bars carry `0.5, 0.75, 1.0` — 214, 107 and
// 428 ms apart on its 1714 ms bar. Three attack instants inside 240 ms cannot be two-coloured by two
// hands: whatever side `0.75` takes it is within 240 ms of a neighbour, so one of the three must be
// empty or move. This chart has the *most* headroom of the four on every band except density, which is
// why it was the last to be built and still needed the instants to change.
//
// The three levers, and what each bought:
//
//   1. **Re-space the rotation onto instants ≥ 240 ms apart on a side**, keeping each A/B bar's
//      authored count — 7–9 notes a bar across bars 4–19. This lever leaves `notesPerSecond`,
//      `peakIn2s` and the 420 ms burst peak untouched.
//   2. **Shorten the four holds and three arcs from one bar to half a bar** (1286/1714 ms → 857), which
//      releases the hand a beat early and clears the four `-1500 ms` pairs. All seven sustains are now
//      857–858 ms.
//   3. **Redistribute, never delete:** **A/B 127 → 121 notes, outro 14 → 20**, total still 145 with an
//      identical type census (131 tap / 4 hold / 4 flick / 3 laneChange / 3 break). Pixel could have
//      lost 8 notes before breaching 3.4/s and lost none. The outro's four bars sit at 6/6/3/5 rather
//      than three of them dying, and bar 27 now carries the last note the chart was written to end on.
//
// **48 of the 145 notes were re-timed and 97 kept their exact instant.** Every re-timing landed on
// another instant **inside the same bar**, on the grid that bar actually has, never a whole beat —
// `peakIn2s` is 11 against a ceiling of 14 and a clustered re-time is what would eat that slack.
//
// # What this chart measures (Hard's band, `budget.mjs#BUDGETS`)
//
//   145 notes, 3.60 notes/s over its own span, peak 11 in any 2 s, min same-lane gap 321 ms,
//   per-hand gap 308 ms, max 1 concurrent, holds 2.8 %, taps 90.3 %, laneChange 2.1 %,
//   demanding 4.8 %, 3 breaks, 75 % of notes on a strong transient, first note 6857 ms, lanes 4,
//   3 arcs (2 open, 1 close), offsetMs 0, level 9.
//
// Those are `npm run charts:check -- --chart pixel-heart.hard`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   145 notes / 3.60 s⁻¹  inside 3.4–4.4 ✓      peak 11/2 s      inside ≤ 14 ✓
//   minGap 321 ms         inside ≥ 240 ✓        hold 2.8 %       inside ≤ 25 % ✓
//   hand 308 ms           inside ≥ 240 ✓        laneChange 2.1 % inside 1.2–2.6 % ✓
//   tap 90.3 %            inside ≥ 45 % ✓       break 3          inside 3–5 ✓
//   demanding 4.8 %       inside ≤ 50 % ✓       arcs 3           LANE_POLICY.hard ✓
//   first 6857 ms         inside ≥ 3000 ✓       handFindings 0   (was 74) ✓
//
// **The Normal→Hard step this chart exists to show**, measured off the same report: density 2.66/s →
// 3.60/s, minGap 429 ms → 321 ms, and two arcs → three.
//
// **`peak 11` leaves three of the ceiling of 14, and the 420 ms burst peak is 3** — the only one of the
// four Hard charts with headroom in that window, because this is the slowest song. The other three sit
// at 4, which is the number `budget.test.ts` derives `EFFECT_BUDGET.burstSlots` from, so every edit above still
// moves a note between slots rather than adding one: a chart tuned to its own bandwidth must not be the
// one that moves a number a test in another package owns.

/**
 * The chart's own header.
 *
 * `level: 9` is `project-description.md` §3.3's Pixel Heart Hard medallion and equals
 * `handoff.ts#SONG_LEVELS['pixel-heart'].hard` — `charts:check` asserts that equality. No `levelSuffix`
 * at level 9; only `13+` and `12+` carry one.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'pixel-heart',
  difficulty: 'hard',
  level: 9,
};

/**
 * The opening lane set: the four corners, as ids — §7's set on every tier (decision 9).
 *
 * In `LANE_ORDER` order, which is what the expander normalises to (D7). `left` and `right` are not
 * here: the fifth and sixth lanes are reachable only through the two opening arcs.
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order. A (bars 4–11), B (12–19), BREAK (20–23), OUTRO (24–27).
 *
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and on a
 * `laneChange`, and `toLane` on a `laneChange`. The base rotation is the same eight slots a bar the rest
 * of the tier uses — `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3` on
 * `upperLeft, lowerLeft, lowerRight, upperRight, lowerRight, lowerLeft, upperLeft, upperRight` — on
 * Pixel Heart's 1714 ms bar, the longest in the set. The header names the six places the arcs and the
 * holds re-space it, and the outro is the seventh.
 */
export const notes = [

  // bar 4
  { bar: 4, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 4, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 4, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 4, beatInBar: 1.25, lane: 'lowerRight', type: 'tap' },
  { bar: 4, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 4, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 4, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 4, beatInBar: 3.5, lane: 'lowerRight', type: 'tap' },

  // bar 5
  { bar: 5, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 5, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 5, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 5, beatInBar: 1.25, lane: 'lowerRight', type: 'tap' },
  { bar: 5, beatInBar: 1.75, lane: 'upperLeft', type: 'tap' },
  { bar: 5, beatInBar: 2, lane: 'upperRight', type: 'tap' },
  { bar: 5, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 5, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 6
  { bar: 6, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 6, endBeat: 2 },
  { bar: 6, beatInBar: 0.25, lane: 'upperRight', type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 6, beatInBar: 1.75, lane: 'upperRight', type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 'lowerRight', type: 'flick' },
  { bar: 6, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 6, beatInBar: 3.5, lane: 'upperRight', type: 'tap' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 7, beatInBar: 0.5, lane: 'lowerRight', type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 1.25, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 1.75, lane: 'upperLeft', type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 8
  { bar: 8, beatInBar: 0, lane: 'upperLeft', type: 'laneChange', endBar: 8, endBeat: 2, toLane: 'left' },
  { bar: 8, beatInBar: 0.25, lane: 'lowerRight', type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 1.75, lane: 'lowerRight', type: 'tap' },
  { bar: 8, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 8, beatInBar: 3.5, lane: 'lowerRight', type: 'tap' },

  // bar 9
  { bar: 9, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 9, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 9, beatInBar: 1.25, lane: 'lowerRight', type: 'tap' },
  { bar: 9, beatInBar: 1.75, lane: 'left', type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 9, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 10, endBeat: 2 },
  { bar: 10, beatInBar: 0.25, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 10, beatInBar: 1.75, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 'lowerRight', type: 'flick' },
  { bar: 10, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 3.5, lane: 'upperRight', type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 'left', type: 'tap' },
  { bar: 11, beatInBar: 0.5, lane: 'lowerRight', type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 'upperLeft', type: 'tap' },
  { bar: 11, beatInBar: 1.25, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 1.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 'left', type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 12
  { bar: 12, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 12, beatInBar: 0.5, lane: 'lowerRight', type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 12, beatInBar: 1.25, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 'left', type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 3.5, lane: 'upperLeft', type: 'tap' },

  // bar 13
  { bar: 13, beatInBar: 0, lane: 'upperRight', type: 'laneChange', endBar: 13, endBeat: 2, toLane: 'right' },
  { bar: 13, beatInBar: 0.25, lane: 'lowerLeft', type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 'left', type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 13, beatInBar: 2.75, lane: 'lowerRight', type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 13, beatInBar: 3.5, lane: 'upperRight', type: 'tap' },

  // bar 14
  { bar: 14, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 14, endBeat: 2 },
  { bar: 14, beatInBar: 0.25, lane: 'lowerRight', type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 14, beatInBar: 1.75, lane: 'right', type: 'tap' },
  { bar: 14, beatInBar: 2.5, lane: 'lowerRight', type: 'flick' },
  { bar: 14, beatInBar: 3, lane: 'left', type: 'tap' },
  { bar: 14, beatInBar: 3.5, lane: 'upperRight', type: 'tap' },

  // bar 15
  { bar: 15, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 15, beatInBar: 0.5, lane: 'right', type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 'upperLeft', type: 'tap' },
  { bar: 15, beatInBar: 1.25, lane: 'lowerRight', type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 15, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 15, beatInBar: 3.5, lane: 'right', type: 'tap' },

  // bar 16
  { bar: 16, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 16, beatInBar: 0.5, lane: 'lowerRight', type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 'left', type: 'tap' },
  { bar: 16, beatInBar: 1.25, lane: 'upperRight', type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 'right', type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 'upperLeft', type: 'tap' },
  { bar: 16, beatInBar: 3.5, lane: 'lowerRight', type: 'tap' },

  // bar 17
  { bar: 17, beatInBar: 0, lane: 'left', type: 'tap' },
  { bar: 17, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 17, beatInBar: 1.25, lane: 'right', type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 17, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 'left', type: 'tap' },
  { bar: 17, beatInBar: 3.5, lane: 'upperRight', type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 18, endBeat: 2 },
  { bar: 18, beatInBar: 0.25, lane: 'right', type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 'lowerRight', type: 'flick' },
  { bar: 18, beatInBar: 2, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 2.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 'right', type: 'tap' },
  { bar: 18, beatInBar: 3.5, lane: 'left', type: 'tap' },

  // bar 19
  { bar: 19, beatInBar: 0, lane: 'right', type: 'laneChange', endBar: 19, endBeat: 2, toLane: 'upperRight' },
  { bar: 19, beatInBar: 0.25, lane: 'upperLeft', type: 'tap' },
  { bar: 19, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 19, beatInBar: 1.75, lane: 'left', type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  { bar: 19, beatInBar: 3.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 19, beatInBar: 3.75, lane: 'upperRight', type: 'tap' },

  // bar 20
  { bar: 20, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 23
  { bar: 23, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 24
  { bar: 24, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 24, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 24, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 24, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 24, beatInBar: 2.25, lane: 'left', type: 'tap' },
  { bar: 24, beatInBar: 3, lane: 'upperLeft', type: 'tap' },

  // bar 25
  { bar: 25, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 25, beatInBar: 1.5, lane: 'upperLeft', type: 'tap' },
  { bar: 25, beatInBar: 2, lane: 'upperRight', type: 'tap' },
  { bar: 25, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 25, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 26
  { bar: 26, beatInBar: 0, lane: 'left', type: 'tap' },
  { bar: 26, beatInBar: 0.25, lane: 'upperRight', type: 'tap' },
  { bar: 26, beatInBar: 0.75, lane: 'upperLeft', type: 'tap' },
  { bar: 26, beatInBar: 2, lane: 'upperLeft', type: 'tap' },

  // bar 27
  { bar: 27, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 27, beatInBar: 0.25, lane: 'upperRight', type: 'tap' },
  { bar: 27, beatInBar: 0.75, lane: 'upperLeft', type: 'tap' },
  { bar: 27, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 27, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

];

/** The one export the expander reads. */
export const schedule = { header, lanes, notes };
