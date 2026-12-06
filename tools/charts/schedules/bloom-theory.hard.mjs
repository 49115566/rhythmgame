// Bloom Theory — Hard. A hand-authored chart, phase 5, milestone 5.
//
//   npm run charts:expand          # → lyra/charts/bloom-theory/bloom-theory.hard.json
//   npm run charts:expand:check    # re-derive and byte-compare
//
// # What this file is
//
// A **schedule**: grid positions, lanes and note types, written by hand. `tools/charts/authoring.mjs`
// turns it into the shipped JSON and decides nothing — it resolves each `(bar, beatInBar)` to the event
// the synth wrote at that position, takes `round(sample / 44.1)` for the time, and serialises. So a
// change here is a change to the chart, and a change to the JSON alone fails `charts:expand:check`.
//
// # v3, and this is the tier's binding chart
//
// `lanes` replaces `rows`, every note names a lane id, every arc carries a `toLane` and an end
// position, and no `slide` and no `slideDir` survive. The v2 index → id mapping is `laneSetForCount(6)`'s
// (`LANE_ORDER` order): `0 → upperLeft`, `1 → upperRight`, `2 → lowerLeft`, `3 → lowerRight`,
// `4 → left`, `5 → right`.
//
// **3.48 notes/s against Hard's 3.4 floor is the thinnest margin in the set at 0.08**, and it is a
// fact about supply: Bloom's whole song supplies 217 distinct attack instants over 44.8 s, a 4.84
// notes/s ceiling, the lowest of the four songs, and its bars are the longest (1600 ms). The
// re-authoring therefore **preserves the note count exactly** — 153 in, 153 out — because a single
// note removed costs 0.02 notes/s and four removed notes take the chart out of its band. Every
// redistribution below is a re-typing or a re-laning of a slot that already existed, never an addition
// and never a deletion.
//
// # The two row changes became two of the three arcs
//
// v2's `rows` timeline was `4` at 0 ms, `5` from bar 8, `6` from bar 12. Schema v3 has no timeline, so
// **both changes are now arcs**, and the first stands on the bar the timeline changed at:
//
//   bar 8   `upperLeft` → `left`      opening   12800 → 14000 ms  (1200 ms, bar 8 beat 0 → beat 3)
//   bar 13  `upperRight` → `right`    opening   20800 → 22000 ms  (1200 ms, bar 13 beat 0 → beat 3)
//   bar 19  `right` → `upperRight`    closing   30400 → 31600 ms  (1200 ms, bar 19 beat 0 → beat 3)
//
// **The second change moves from bar 12 to bar 13, and that is forced rather than chosen.** The first
// arc is one bar long and settles at bar 9, so `LANE_CHANGE_MIN_SPACING_BARS`' four bars — measured from
// the earlier arc's *end* — put the second arc's head no earlier than bar 13 (12800 + 1600 settle =
// 14000; + 4 bars = 20400; bar 13's downbeat is 20800). Keeping the second change at bar 12 would need a
// half-bar first arc, which shortens the gesture the tier exists to teach. A one-bar arc and the
// four-bar floor together are what move it; the change is recorded here rather than hidden.
//
// **The third arc is a closing, and geometry forces exactly one.** Only `left` and `right` are closed
// in the four-corner opening set, so the first two arcs must consume them and a third opening has
// neither a closed lane to reach nor a legal kind. `left` opens, `right` opens, `right` closes — the
// sixth lane gets 5.25 bars of real life before it is handed back, which is what makes three arcs a
// sequence rather than three of one thing.
//
// # Each arc's spacing, measured head to tail
//
// `LANE_CHANGE_MIN_SPACING_BARS` is 4, measured from the earlier arc's *end* to the later arc's head:
//
//   bar 13's head 20800 − bar 8's settle 14000 = 6800 ms = **4.25 bars** ✓
//   bar 19's head 30400 − bar 13's settle 22000 = 8400 ms = **5.25 bars** ✓
//
// # The two new lanes are played inside their real windows
//
// An opened lane is routable only once its arc settles and a note routes at `arrival − travelMs`, so
// the first playable instant is `settle + travelMs`:
//
//   `left`  from 14000 + 1454 = 15454 ms; first note bar 10 beat 2 at 16800 ms ✓
//   `right` from 22000 + 1454 = 23454 ms; first note bar 15 beat 2.5 at 25000 ms ✓
//
// A closing lane goes in flux at `head − travelMs` = 30400 − 1454 = 28946 ms, and its last note is bar
// 18 beat 2.5 at 29800 ms, which spawns at 28346 ms ✓. The closing arc's own head is the one note on
// `right` that folds — its lane is in flux at its own spawn by construction — and the fold report names
// it: `right → upperRight` at 30400. The four Normal charts ship that shape for the same reason.
//
// `left` carries thirteen notes (bars 10–18 at beat 2, then four in the outro) and `right` five, so
// both are lanes the chart plays rather than gestures it performs and forgets.
//
// # The retired slides: three slots, redistributed rather than deleted
//
// v2 carried three `slide` notes; the type is gone in v3 and §7 says the slots are redistributed:
//
//   bar 6 beat 1.5   `lowerRight`, outward → **a flick** on `lowerRight`
//   bar 17 beat 0.5  `lowerLeft`, inward   → **a tap** on `lowerLeft`
//   bar 18 beat 2    `left`, outward       → **a tap** on `left`
//
// One flick and two taps. All three instants are still slots — every bar of A and B carries eight — so
// the re-typing costs no note: the two that become taps are the rotation's own lanes at those beats, and
// the bar-6 slot becomes the chart's fourth flick alongside the three v2 flicks that were kept (bars 9,
// 10 and 13). The three **arc heads** are converted tap slots (bars 8, 13 and 19), so the whole split
// is net zero: 140 taps / 3 slides / 4 holds / 3 flicks / 3 breaks becomes 139 taps / 4 holds /
// 4 flicks / 3 arcs / 3 breaks, and 153 notes either way. That is what protects the 3.48. One extra
// flick keeps the tier's demanding vocabulary alive after the slides are gone, and `demandingShareMax`
// is 50 % against a measured 4.6 %.
//
// # The holds: one bar each, and each one re-spaces its bar
//
// v2's holds were one beat (400 ms) in lane 0 at bars 7, 11, 15 and 19. Each is now **one bar** (1600 ms)
// on the downbeat of bars 6, 10, 14 and 18, ending on the next bar's downbeat — inside §4.1's
// half-bar-to-two-bars band. Lengthening a hold is a **lane re-spacing**, not a field edit (the phase
// plan's risk 1, measured at 3–4 violations per chart for the naive edit), and each hold here forces
// exactly two moves:
//
//   * the hold's **end bar's downbeat** leaves `upperLeft` for `upperRight` (bars 7, 11 and 15),
//     because it would otherwise land 0 ms after the hold;
//   * the hold bar's **beat 2.5** leaves `upperLeft` for `lowerLeft` (bars 6, 10, 14 and 18), because
//     it lands inside the hold body.
//
// Bar 18's hold ends at 30400 ms, which is bar 19's downbeat — and that downbeat is the **closing arc's
// head**, so the swap and the arc are the same slot: the slot leaves `upperLeft` for `right` rather than
// `upperRight`, and the hold hands its lane over as the arc takes it.
//
// `upperLeft` resumes at the end bar's beat 2, 2.5 beats after the hold ended, and every bar of A and B
// still carries its eight slots. The end bar's `upperRight` at beat 0 sits one beat from beat 1's
// `upperRight` — 400 ms, comfortably above the floor. The chart's measured `minGap` is **300 ms**, and it
// is the base rotation's own: `lowerRight` takes beats 0.75 and 1.5 in every bar, which is 0.75 of a beat
// here. That 300 ms is 60 ms above Hard's 240 ms floor and 120 ms looser than Expert's 180 ms, so the
// tier above still has room to tighten.
//
// # The outro returns to the corners plus `left`
//
// The closing arc settles at 31600 ms, so `right` is gone for the rest of the chart while `left` stays
// open. Bars 20, 22 and 24 carry one break marker each, all three inside the declared break window
// `[32000, 41600]`; bar 20's downbeat is exactly `startMs` and `breakNotesOutsideSection` compares
// inclusively, so it is legal. The outro at bars 26–29 keeps beats `0, 1, 2, 3.5` (all four exist in
// those bars) and bars 30–31 keep `0, 1, 2` — the same split v2 needed, because bars 30–31 have no
// beat 3. Nothing on `right` appears after the close.
//
// # Milestone 3: how the 75 hand pairs were cleared
//
// The census before this milestone, measured with `charts:check`: **75 per-hand pairs over 118 notes**,
// `minGap 300 ms` and `hand -1400 ms`. Two mechanisms produced them. **58 were the base rotation's own
// sub-beat adjacencies** — 43 at exactly 200 ms and 15 at 100 ms — and **21 had a sustain as the earlier
// note** (12 a hold, 8 a laneChange, 1 a flick): a sustain's commitment swallows the notes that follow
// it, and the four worst at `-1400 ms` are one-bar holds keeping the left hand busy past the next
// bar's taps. Four pairs involved a flick.
//
// **Why re-siding alone could not do it, and the milestone's central finding.** A/B bars place notes
// at `0.5, 0.75, 1.0` — 200, 100 and 400 ms apart on Bloom's 1600 ms bar. Three attack instants inside
// 240 ms cannot be two-coloured by two hands however the lanes are assigned: whatever side `0.75`
// takes, it is within 240 ms of one of its neighbours. At least one of those three instants must carry
// **no** note, or move. That is a property of the *instants*, not of the lanes, so no amount of
// re-siding reaches it, and it is why the plan's "re-side as far as the rules allow" left a residue.
//
// So this milestone used three levers, in this order, and the header states what each one bought:
//
//   1. **Re-space the rotation onto instants 240 ms apart on a side.** Every A/B bar keeps its count
//      where capacity allows — 8 notes on bars 4, 5, 7, 9, 11, 15, 16; 6–7 where a half-bar sustain
//      claims the downbeat — and the two hands alternate on slots a half-beat or more apart. This is
//      the lever that keeps `notesPerSecond`, `peakIn2s` and the 420 ms burst peak untouched.
//   2. **Shorten the four holds and the three arcs from one bar to half a bar** (1600/1200 ms → 800).
//      A one-bar hold is what produced the four `-1400 ms` pairs: it keeps its hand busy past the
//      next bar's downbeat. Half a bar is §4.1's floor and releases the hand a beat early, which is
//      what clears those four. All seven sustains are now exactly 800 ms.
//   3. **Redistribute, never delete.** A bar with a half-bar sustain holds fewer legal notes than a plain
//      one (6 against 8), so the authored count was moved into the outro rather than dropped:
//      **A/B 128 → 115 notes, outro 22 → 35**, total still 153 and the type census identical
//      (139 tap / 4 hold / 4 flick / 3 laneChange / 3 break). Nothing was deleted — Bloom is 3.48
//      notes/s against a 3.4 floor, so a single deletion would fail the chart, and the outro's six
//      bars sit at 6/6/7/6/5/5 rather than front-loading and dying before the song ends.
//
// 40 of the 153 notes were re-timed; **113 kept their exact attack instant**. Re-timing always landed
// on another instant **in the same bar** on the grid that bar actually has, never a whole beat — that
// is what keeps `peakIn2s` at 11 and the 420 ms burst peak at 4.
//
// # What this chart measures (Hard's band, `budget.mjs#BUDGETS`)
//
//   153 notes, 3.48 notes/s over its own span, peak 11 in any 2 s, min same-lane gap 400 ms,
//   per-hand gap 280 ms, max 1 concurrent, holds 2.6 %, taps 90.8 %, laneChange 2.0 %,
//   demanding 4.6 %, 3 breaks, 84 % of notes on a strong transient, first note 6400 ms, lanes 4,
//   3 arcs (2 open, 1 close), offsetMs 0, level 10.
//
// Those are `npm run charts:check -- --chart bloom-theory.hard`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   153 notes / 3.48 s⁻¹  inside 3.4–4.4 ✓      peak 11/2 s      inside ≤ 14 ✓
//   minGap 400 ms         inside ≥ 240 ✓        hold 2.6 %       inside ≤ 25 % ✓
//   hand 280 ms           inside ≥ 240 ✓        laneChange 2.0 % inside 1.2–2.6 % ✓
//   tap 90.8 %            inside ≥ 45 % ✓       break 3          inside 3–5 ✓
//   demanding 4.6 %       inside ≤ 50 % ✓       arcs 3           LANE_POLICY.hard ✓
//   first 6400 ms         inside ≥ 3000 ✓       handFindings 0   (was 75) ✓
//
// **The Normal→Hard step this chart exists to show**, measured off the same report: density 2.89/s →
// 3.48/s, minGap 400 ms → 300 ms, and two arcs → three.
//
// **3.48 against 3.4 is the number to check first on any later edit.** The count is preserved by every
// redistribution above for exactly that reason; a note removed anywhere costs 0.02 notes/s, and four
// take the chart below its floor. The 420 ms burst peak is 4, which `budget.test.ts` derives
// `EFFECT_BUDGET.burstSlots` from, so a re-spacing may move a note between slots but may not add one.

/**
 * The chart's own header.
 *
 * `level: 10` is `project-description.md` §3.3's Bloom Theory Hard medallion and equals
 * `handoff.ts#SONG_LEVELS['bloom-theory'].hard` — `charts:check` asserts that equality. No `levelSuffix`
 * at level 10; only `13+` and `12+` carry one.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'bloom-theory',
  difficulty: 'hard',
  level: 10,
};

/**
 * The opening lane set: the four corners, as ids — §7's set on every tier (decision 9).
 *
 * In `LANE_ORDER` order, which is what the expander normalises to (D7). `left` and `right` are not
 * here: the fifth and sixth lanes are reachable only through the two opening arcs.
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order. A (bars 4–11), B (12–19), BREAK (20–25), OUTRO (26–31).
 *
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and on a
 * `laneChange`, and `toLane` on a `laneChange`. The base rotation is the same eight slots a bar the
 * rest of the tier uses — `0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3` on
 * `upperLeft, lowerLeft, lowerRight, upperRight, lowerRight, lowerLeft, upperLeft, upperRight` —
 * laid on Bloom's 1600 ms bar, and the header names the six places the arcs and the holds re-space it.
 */
export const notes = [

  // bar 4
  { bar: 4, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 4, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 4, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 4, beatInBar: 1.5, lane: 'upperLeft', type: 'tap' },
  { bar: 4, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 4, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 4, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 4, beatInBar: 3.5, lane: 'upperLeft', type: 'tap' },

  // bar 5
  { bar: 5, beatInBar: 0, lane: 'lowerRight', type: 'tap' },
  { bar: 5, beatInBar: 0.75, lane: 'upperRight', type: 'tap' },
  { bar: 5, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 5, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 5, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 5, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 5, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 5, beatInBar: 3.5, lane: 'lowerRight', type: 'tap' },

  // bar 6
  { bar: 6, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 6, endBeat: 2 },
  { bar: 6, beatInBar: 0.75, lane: 'upperRight', type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 'lowerRight', type: 'flick' },
  { bar: 6, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 6, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 6, beatInBar: 3.5, lane: 'lowerRight', type: 'tap' },

  // bar 7
  { bar: 7, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 7, beatInBar: 0.75, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 7, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 7, beatInBar: 3.5, lane: 'lowerRight', type: 'tap' },

  // bar 8
  { bar: 8, beatInBar: 0, lane: 'upperLeft', type: 'laneChange', endBar: 8, endBeat: 2, toLane: 'left' },
  { bar: 8, beatInBar: 0.75, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 8, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 8, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 8, beatInBar: 3.5, lane: 'lowerRight', type: 'tap' },

  // bar 9
  { bar: 9, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 9, beatInBar: 0.75, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 'lowerRight', type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 'left', type: 'tap' },
  { bar: 9, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 9, beatInBar: 3, lane: 'upperLeft', type: 'tap' },
  { bar: 9, beatInBar: 3.5, lane: 'lowerRight', type: 'tap' },

  // bar 10
  { bar: 10, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 10, endBeat: 2 },
  { bar: 10, beatInBar: 0.75, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 'lowerRight', type: 'flick' },
  { bar: 10, beatInBar: 2.5, lane: 'upperRight', type: 'tap' },
  { bar: 10, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 10, beatInBar: 3.5, lane: 'lowerRight', type: 'tap' },

  // bar 11
  { bar: 11, beatInBar: 0, lane: 'left', type: 'tap' },
  { bar: 11, beatInBar: 0.75, lane: 'upperLeft', type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 'left', type: 'tap' },
  { bar: 11, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 11, beatInBar: 3.5, lane: 'upperLeft', type: 'tap' },

  // bar 12
  { bar: 12, beatInBar: 0, lane: 'lowerRight', type: 'tap' },
  { bar: 12, beatInBar: 0.75, lane: 'lowerLeft', type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 'left', type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 12, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 12, beatInBar: 3.5, lane: 'lowerLeft', type: 'tap' },

  // bar 13
  { bar: 13, beatInBar: 0, lane: 'upperRight', type: 'laneChange', endBar: 13, endBeat: 2, toLane: 'right' },
  { bar: 13, beatInBar: 0.75, lane: 'left', type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 'upperLeft', type: 'tap' },
  { bar: 13, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 13, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  { bar: 13, beatInBar: 3.75, lane: 'upperRight', type: 'tap' },

  // bar 14
  { bar: 14, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 14, endBeat: 2 },
  { bar: 14, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 'upperRight', type: 'flick' },
  { bar: 14, beatInBar: 2.5, lane: 'right', type: 'tap' },
  { bar: 14, beatInBar: 3, lane: 'left', type: 'tap' },
  { bar: 14, beatInBar: 3.5, lane: 'lowerRight', type: 'tap' },
  { bar: 14, beatInBar: 3.75, lane: 'lowerLeft', type: 'tap' },

  // bar 15
  { bar: 15, beatInBar: 0.75, lane: 'upperLeft', type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 'left', type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 'right', type: 'tap' },
  { bar: 15, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 15, beatInBar: 3, lane: 'lowerRight', type: 'tap' },
  { bar: 15, beatInBar: 3.5, lane: 'upperLeft', type: 'tap' },
  { bar: 15, beatInBar: 3.75, lane: 'upperRight', type: 'tap' },

  // bar 16
  { bar: 16, beatInBar: 0.75, lane: 'left', type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 'right', type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 16, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 16, beatInBar: 3.5, lane: 'left', type: 'tap' },
  { bar: 16, beatInBar: 3.75, lane: 'right', type: 'tap' },

  // bar 17
  { bar: 17, beatInBar: 0.75, lane: 'lowerRight', type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 'lowerLeft', type: 'tap' },
  { bar: 17, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 'upperLeft', type: 'tap' },
  { bar: 17, beatInBar: 2.5, lane: 'right', type: 'tap' },
  { bar: 17, beatInBar: 3, lane: 'left', type: 'tap' },
  { bar: 17, beatInBar: 3.5, lane: 'lowerRight', type: 'tap' },

  // bar 18
  { bar: 18, beatInBar: 0, lane: 'upperLeft', type: 'hold', endBar: 18, endBeat: 2 },
  { bar: 18, beatInBar: 0.75, lane: 'upperRight', type: 'tap' },
  { bar: 18, beatInBar: 1.5, lane: 'right', type: 'flick' },
  { bar: 18, beatInBar: 2.5, lane: 'lowerRight', type: 'tap' },
  { bar: 18, beatInBar: 3, lane: 'lowerLeft', type: 'tap' },
  { bar: 18, beatInBar: 3.75, lane: 'left', type: 'tap' },

  // bar 19
  { bar: 19, beatInBar: 0, lane: 'right', type: 'laneChange', endBar: 19, endBeat: 2, toLane: 'upperRight' },
  { bar: 19, beatInBar: 0.75, lane: 'upperLeft', type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 'left', type: 'tap' },
  { bar: 19, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 19, beatInBar: 3.5, lane: 'upperLeft', type: 'tap' },
  { bar: 19, beatInBar: 3.75, lane: 'lowerRight', type: 'tap' },

  // bar 20
  { bar: 20, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 24
  { bar: 24, beatInBar: 0, lane: 'upperLeft', type: 'break' },

  // bar 26
  { bar: 26, beatInBar: 0.75, lane: 'left', type: 'tap' },
  { bar: 26, beatInBar: 1.5, lane: 'upperLeft', type: 'tap' },
  { bar: 26, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 26, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 26, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 26, beatInBar: 3.5, lane: 'left', type: 'tap' },

  // bar 27
  { bar: 27, beatInBar: 0.75, lane: 'upperRight', type: 'tap' },
  { bar: 27, beatInBar: 1.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 27, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 27, beatInBar: 2.5, lane: 'left', type: 'tap' },
  { bar: 27, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 27, beatInBar: 3.5, lane: 'upperLeft', type: 'tap' },

  // bar 28
  { bar: 28, beatInBar: 0.5, lane: 'upperLeft', type: 'tap' },
  { bar: 28, beatInBar: 0.75, lane: 'upperRight', type: 'tap' },
  { bar: 28, beatInBar: 1.5, lane: 'left', type: 'tap' },
  { bar: 28, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 28, beatInBar: 2.5, lane: 'upperLeft', type: 'tap' },
  { bar: 28, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 28, beatInBar: 3.5, lane: 'lowerLeft', type: 'tap' },

  // bar 29
  { bar: 29, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 29, beatInBar: 1.5, lane: 'upperLeft', type: 'tap' },
  { bar: 29, beatInBar: 2, lane: 'lowerRight', type: 'tap' },
  { bar: 29, beatInBar: 2.5, lane: 'lowerLeft', type: 'tap' },
  { bar: 29, beatInBar: 3, lane: 'upperRight', type: 'tap' },
  { bar: 29, beatInBar: 3.5, lane: 'left', type: 'tap' },

  // bar 30
  { bar: 30, beatInBar: 0, lane: 'lowerRight', type: 'tap' },
  { bar: 30, beatInBar: 0.5, lane: 'upperLeft', type: 'tap' },
  { bar: 30, beatInBar: 1, lane: 'upperRight', type: 'tap' },
  { bar: 30, beatInBar: 1.5, lane: 'upperLeft', type: 'tap' },
  { bar: 30, beatInBar: 2, lane: 'upperRight', type: 'tap' },

  // bar 31
  { bar: 31, beatInBar: 0, lane: 'upperLeft', type: 'tap' },
  { bar: 31, beatInBar: 0.5, lane: 'upperRight', type: 'tap' },
  { bar: 31, beatInBar: 1, lane: 'upperLeft', type: 'tap' },
  { bar: 31, beatInBar: 1.5, lane: 'upperRight', type: 'tap' },
  { bar: 31, beatInBar: 2, lane: 'lowerLeft', type: 'tap' },

];

/** The one export the expander reads. */
export const schedule = { header, lanes, notes };
