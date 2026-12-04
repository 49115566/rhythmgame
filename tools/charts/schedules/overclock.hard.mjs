// Overclock — Hard. A hand-authored chart, phase 5, milestone 5.
//
//   npm run charts:expand          # → lyra/charts/overclock/overclock.hard.json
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
// v2's `rows` timeline was `4` at 0 ms, `5` from bar 9, `6` from bar 14. Schema v3 has no timeline, so
// **both changes are out as arcs**, and each stands on the bar its change did:
//
//   bar 9   `upperLeft` → `left`      opening   12414 → 13448 ms  (1034 ms, bar 9 beat 0 → beat 3)
//   bar 14  `upperRight` → `right`    opening   19310 → 20345 ms  (1035 ms, bar 14 beat 0 → beat 3)
//   bar 22  `right` → `upperRight`    closing   30345 → 31379 ms  (1034 ms, bar 22 beat 0 → beat 3)
//
// **The third arc is a closing, and geometry forces exactly one.** Only `left` and `right` are closed in
// the four-corner opening set (§7, decision 9), so the first two arcs must consume them; after that no
// closed lane is left on either side and a third opening would derive no kind at all. `left` opens,
// `right` opens, `right` closes — the sixth lane is played for 7.25 bars before it is handed back, which
// is what makes the tier's three a sequence rather than three of one thing.
//
// # Each arc's spacing, measured head to tail
//
// `LANE_CHANGE_MIN_SPACING_BARS` is 4, measured from the earlier arc's *end* to the later arc's head:
//
//   bar 14's head 19310 − bar 9's settle 13448 = 5862 ms = **4.25 bars** ✓
//   bar 22's head 30345 − bar 14's settle 20345 = 10000 ms = **7.25 bars** ✓
//
// # The two new lanes are played inside their real windows
//
// A note routes at `arrival − travelMs`, so an opened lane takes no note before `settle + travelMs`:
//
//   `left`  from 13448 + 1454 = 14902 ms; first note bar 11 beat 2 at 15862 ms ✓
//   `right` from 20345 + 1454 = 21799 ms; first note bar 16 beat 2.5 at 22931 ms ✓
//
// A closing lane goes in flux at `head − travelMs` = 30345 − 1454 = 28890 ms, and its last non-arc note
// is bar 21 beat 2.5 at 29828 ms, which spawns at 28373 ms ✓. The closing arc's own head is the one note
// on `right` that folds — its lane is in flux at its own spawn by construction — and the fold report
// names it: `right → upperRight` at 30345. The four Normal charts ship that shape for the same reason.
//
// `left` carries fifteen notes (bars 11–21 at beat 2, then four in the outro) and `right` seven, so both
// are lanes the chart plays rather than gestures it performs and forgets.
//
// # The retired slides: four slots, two flicks and two taps
//
// v2 carried four `slide` notes. The type is gone in v3, and §7 says the slots are redistributed:
//
//   bar 9 beat 1.5   `lowerRight`, inward  → **a tap** on `lowerRight`
//   bar 15 beat 2    `left`, outward       → **a flick** on `left`
//   bar 16 beat 2.5  `right`, outward      → **a tap** on `right`
//   bar 18 beat 0.5  `lowerLeft`, inward   → **a flick** on `lowerLeft`
//
// Two flicks and two taps, and no note is added or removed: all four instants are still slots, so the
// re-typing costs nothing and the count stays 187 — which is what keeps `peak 13` one under the ceiling
// of 14. The three **arc heads** (bars 9, 14 and 22) are converted tap slots, so the whole split is net
// zero: v2's 172 taps / 4 slides / 4 holds / 4 flicks / 3 breaks becomes 171 taps / 4 holds / 6 flicks /
// 3 arcs / 3 breaks. `demandingShareMax` is 50 % against a measured 4.8 %.
//
// # The holds: one bar each, and each one re-spaces its bar
//
// v2's holds were one beat (345 ms) in lane 0 at bars 7, 13, 19 and 23. Each is now **one bar**
// (1379 ms) on the downbeat of bars 7, 12, 17 and 21, ending on the next bar's downbeat — inside §4.1's
// half-bar-to-two-bars band. Lengthening a hold is a **lane re-spacing**, not a field edit (the phase
// plan's risk 1), and each hold here forces exactly two moves:
//
//   * the hold's **end bar's downbeat** leaves `upperLeft` for `upperRight` (bars 8, 13, 18 and 22),
//     because it would otherwise land 0 ms after the hold;
//   * the hold bar's **beat 2.5** leaves `upperLeft` for `lowerLeft` (bars 7, 12, 17 and 21), because it
//     lands inside the hold body.
//
// Bar 21's hold ends at 30345 ms, which is bar 22's downbeat — and that downbeat is the **closing arc's
// head**, so the swap and the arc are the same slot. That is the one place on this chart where a hold's
// end and an arc's head coincide, and it is deliberate: the hold hands its lane over as the arc takes it.
//
// `upperLeft` resumes at the end bar's beat 2, 2.5 beats after the hold ended, and every bar of A and B
// still carries its eight slots. The end bar's `upperRight` at beat 0 sits one beat from beat 1's
// `upperRight` — 345 ms, above the 240 ms floor. The chart's measured `minGap` is **258 ms**, and it is
// the base rotation's own: `lowerRight` takes beats 0.75 and 1.5 in every bar, 0.75 of a beat here. That
// is 18 ms above Hard's floor, the tightest number in the tier, and 78 ms looser than Expert's 180 ms.
//
// # The outro returns to the corners plus `left`
//
// The closing arc settles at 31379 ms, so `right` is gone for the rest of the chart while `left` stays
// open. Bars 25, 27 and 29 carry one break marker each — 34483, 37241 and 40000 ms — and all three are
// inside the declared break window `[33103.447, 41379.32]`. The outro keeps four slots a bar on a lane
// cycle that walks `left` and the three corners; bars 33–35 carry beats 0, 1, 2.5 and 3.5, which is the
// grid those bars actually have. Nothing on `right` appears after the close.
//
// # What this chart measures (Hard's band, `budget.mjs#BUDGETS`)
//
//   187 notes, 4.25 notes/s over its own span, peak 13 in any 2 s, min same-lane gap 258 ms,
//   max 1 concurrent, holds 2.1 %, taps 91.4 %, laneChange 1.6 %, demanding 4.8 %, 3 breaks, 98 % of
//   notes on a strong transient, first note 5517 ms, lanes 4, 3 arcs (2 open, 1 close), offsetMs 0,
//   level 12.
//
// Those are `npm run charts:check -- --chart overclock.hard`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   187 notes / 4.25 s⁻¹  inside 3.4–4.4 ✓      peak 13/2 s      inside ≤ 14 ✓
//   minGap 258 ms         inside ≥ 240 ✓        hold 2.1 %       inside ≤ 25 % ✓
//   tap 91.4 %            inside ≥ 45 % ✓       laneChange 1.6 % inside 1.2–2.6 % ✓
//   demanding 4.8 %       inside ≤ 50 % ✓       break 3          inside 3–5 ✓
//   first 5517 ms         inside ≥ 3000 ✓       arcs 3           LANE_POLICY.hard ✓
//
// **The Normal→Hard step this chart exists to show**, measured off the same report: density 3.09/s →
// 4.25/s, minGap 345 ms → 258 ms, and two arcs → three.
//
// **`peak 13` and the 420 ms burst peak of 4 are the two ceilings that constrained the re-spacing.**
// Eight slots a bar at 1379 ms a bar averages 11.6 notes in a 2 s window, so 13 is the boundary case,
// and `budget.test.ts` derives `EFFECT_BUDGET.burstSlots` from the worst 420 ms window across all
// sixteen charts — 4, reached by this chart among others. A re-spacing that pushed a fifth note into
// 420 ms would fail a test this milestone does not own, so every edit above moves a note between slots
// or re-types one and never adds one.

/**
 * The chart's own header.
 *
 * `level: 12` is `project-description.md` §3.3's Overclock Hard medallion and equals
 * `handoff.ts#SONG_LEVELS['overclock'].hard` — `charts:check` asserts that equality. No `levelSuffix`
 * at level 12; only `13+` and `12+` carry one, and this pair is the bare 12.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'overclock',
  difficulty: 'hard',
  level: 12,
};

/**
 * The opening lane set: the four corners, as ids — §7's set on every tier (decision 9).
 *
 * In `LANE_ORDER` order, which is what the expander normalises to (D7). `left` and `right` are not
 * here: the fifth and sixth lanes are reachable only through the two opening arcs.
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order. A (bars 4–13), B (14–23), BREAK (24–29), OUTRO (30–35).
 *
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and on a
 * `laneChange`, and `toLane` on a `laneChange`. The base rotation is the same eight slots a bar the rest
 * of the tier uses — `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3` on
 * `upperLeft, lowerLeft, lowerRight, upperRight, lowerRight, lowerLeft, upperLeft, upperRight` — on
 * Overclock's 1379 ms bar. Bars 33–35 carry `2.5` and `3.5` in the outro rather than `2` and `3`,
 * because that is the grid those bars have; the header names the six places the arcs and the holds
 * re-space the base, and the outro is the seventh.
 */
export const notes = [

  // bar 4
  { bar: 4, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 4, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 4, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 4, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 4, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 4, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 4, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 4, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 5
  { bar: 5, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 5, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 5, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 5, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 5, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 5, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 5, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 5, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 6
  { bar: 6, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 6, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 6, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 'upperRight', type: 'flick' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 8, endBeat: 0 },
  { bar: 7, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 8
  { bar: 8, beatInBar: 0, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 8, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 8, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 9
  { bar: 9, beatInBar: 0, lane: 'upperLeft', type: 'laneChange', endBar: 9, endBeat: 3, toLane: 'left' },
  { bar: 9, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 9, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 9, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 9, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 10, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 10, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 11, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 11, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 'left', type: 'flick' },
  { bar: 11, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 12
  { bar: 12, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 13, endBeat: 0 },
  { bar: 12, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 12, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 'lowerRight', type: 'flick' },
  { bar: 12, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 13
  { bar: 13, beatInBar: 0, lane: 'upperRight', type: 'tap' },
  { bar: 13, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 13, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 13, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 14
  { bar: 14, beatInBar: 0, lane: 'upperRight', type: 'laneChange', endBar: 14, endBeat: 3, toLane: 'right' },
  { bar: 14, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 14, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 'upperLeft', type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 14, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },

  // bar 15
  { bar: 15, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 15, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 15, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 'left', type: 'flick' },
  { bar: 15, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 16
  { bar: 16, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 16, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 16, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 'right', type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 17
  { bar: 17, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 18, endBeat: 0 },
  { bar: 17, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 17, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 17, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 17, beatInBar: 2.5, lane: 'right', type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 0.5, lane: 'lowerLeft', type: 'flick' },
  { bar: 18, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 18, beatInBar: 2.5, lane: 'right', type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 19
  { bar: 19, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 19, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 19, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 19, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 'right', type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 20
  { bar: 20, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 20, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 20, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 20, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 20, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 20, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 20, beatInBar: 2.5, lane: 'right', type: 'tap' },
  { bar: 20, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 21
  { bar: 21, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 22, endBeat: 0 },
  { bar: 21, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 21, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 21, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 21, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 21, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 21, beatInBar: 2.5, lane: 'right', type: 'tap' },
  { bar: 21, beatInBar: 3, lane: 'upperRight', type: 'flick' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 'right', type: 'laneChange', endBar: 22, endBeat: 3, toLane: 'upperRight' },
  { bar: 22, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 22, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 22, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 22, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 22, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 22, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 22, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 23
  { bar: 23, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 23, beatInBar: 0.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 23, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 23, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 23, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 23, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 23, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 23, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 25 — break
  { bar: 25, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 27 — break
  { bar: 27, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 29 — break
  { bar: 29, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 30
  { bar: 30, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 30, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 30, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 30, beatInBar: 3, lane: 'upperRight', type: 'tap' },

  // bar 31
  { bar: 31, beatInBar: 0, lane: 'left', type: 'tap' },
  { bar: 31, beatInBar: 1, lane: 'upperLeft', type: 'tap' },
  { bar: 31, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },
  { bar: 31, beatInBar: 3, lane: 'lowerRight', type: 'tap' },

  // bar 32
  { bar: 32, beatInBar: 0, lane: 'upperRight', type: 'tap' },
  { bar: 32, beatInBar: 1, lane: 'left', type: 'tap' },
  { bar: 32, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 32, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },

  // bar 33
  { bar: 33, beatInBar: 0, lane: 'lowerRight', type: 'tap' },
  { bar: 33, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 33, beatInBar: 2.5, lane: 'left', type: 'tap' },
  { bar: 33, beatInBar: 3.5, lane: 'upperLeft', type: 'tap' },

  // bar 34
  { bar: 34, beatInBar: 0, lane: 'lowerLeft', type: 'tap' },
  { bar: 34, beatInBar: 1, lane: 'lowerRight', type: 'tap' },
  { bar: 34, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 34, beatInBar: 3.5, lane: 'left', type: 'tap' },

  // bar 35
  { bar: 35, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 35, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 35, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 35, beatInBar: 3.5, lane: 'upperRight', type: 'tap' },

];

/** The one export the expander reads. */
export const schedule = { header, lanes, notes };
