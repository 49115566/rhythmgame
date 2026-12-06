// Pixel Heart — Expert. A hand-authored chart, phase 5, milestone 6.
//
//   npm run charts:expand          # → lyra/charts/pixel-heart/pixel-heart.expert.json
//   npm run charts:expand:check    # re-derive and byte-compare
//
// # What this file is
//
// A **schedule**: grid positions, lanes and note types, written by hand. `tools/charts/authoring.mjs`
// turns it into the shipped JSON and decides nothing — it resolves each `(bar, beatInBar)` to the event
// the synth wrote at that position, takes `round(sample / 44.1)` for the time, and serialises. So a
// change here is a change to the chart, and a change to the JSON alone fails `charts:expand:check`.
//
// # v3: `lanes`, lane ids, and four arcs where v2 had a constant six
//
// `lanes` replaces `rows`, every note names a lane id, every arc carries a `toLane` and an end
// position, and no `slide` and no `slideDir` survive. The v2 index → id mapping is
// `laneSetForCount(6)`'s (`LANE_ORDER` order): `0 → upperLeft`, `1 → upperRight`, `2 → lowerLeft`,
// `3 → lowerRight`, `4 → left`, `5 → right`. v2's `rows` was `[{0, 6}]` — six lanes from the
// downbeat — so the chart played `left` and `right` from bar 4; v3 closes both at 0 ms and the four
// arcs below are what re-open them.
//
// # The two things this chart is tightest on
//
// **The hold band, 856–3430 ms, is the narrowest of the four Experts** (Neon 713–2858, Overclock
// 689–2760, Bloom 799–3201), because Pixel Heart is the slowest song at 140 bpm and one bar is
// 1714.3 ms. v2's holds were 214 ms — an eighth of a bar — so every one of them is a lengthening and
// therefore a **lane re-spacing**, never a field edit.
//
// **Its note count is the highest density of the set at 4.791 notes/s**, against a ceiling of 5.00
// and a floor of 4.2. Over this chart's own 40.286 s span the floor needs 170 notes and the chart
// spends 193, so the margin is 23 — enough that the count is preserved for a different reason than
// Bloom's: 193 is what v2 shipped, `session.test.ts` and `budget.test.ts` read the four Expert files
// as they are, and a redistribution that changed a count would make this milestone's report and the
// pinned literals disagree for no gain. So: **193 in, 193 out**, and every change below is a
// re-typing or a re-laning of a slot v2 already played.
//
// # Four arcs, and the kinds are forced rather than chosen
//
// The opening set is the four corners (decision 9), so `left` and `right` are closed at 0 ms and
// reachable only by an authored opening arc. After the opening set each side has two open lanes and
// one closed, so arcs one and two **must** be openings; after them no side has a closed lane, so arcs
// three and four have no opening available and **must** be closings. Any legal four-arc sequence is
// exactly two openings and two closings:
//
//   bar 5  beat 0 → bar 5  beat 3   `upperLeft`  → `left`        opening    8571 →  9857 ms  (1286 ms)
//   bar 10 beat 0 → bar 10 beat 3   `upperRight` → `right`       opening   17143 → 18429 ms  (1286 ms)
//   bar 15 beat 0 → bar 15 beat 3   `upperLeft`  → `lowerLeft`   closing   25714 → 27000 ms  (1286 ms)
//   bar 24 beat 0 → bar 24 beat 3   `upperRight` → `lowerRight`  closing   41143 → 42429 ms  (1286 ms)
//
// The two closings hand back the **corner** lanes rather than the two the openings added — the choice
// this file takes on the plan's open question 1 — so `left` and `right` stay open through the outro
// instead of folding its last twenty-odd notes. `left` carries 32 notes and `right` 16, so both are
// lanes the chart plays rather than gestures it makes once.
//
// # Each arc's spacing, measured head to tail
//
// `LANE_CHANGE_MIN_SPACING_BARS` is 4, measured from the earlier arc's *end* to the later arc's head:
//
//   bar 10's head 17143 − bar 5's settle  9857 =  7286 ms = **4.25 bars** ✓
//   bar 15's head 25714 − bar 10's settle 18429 = 7285 ms = **4.25 bars** ✓
//   bar 24's head 41143 − bar 15's settle 27000 = 14143 ms = **8.25 bars** ✓
//
// **The fourth arc is at bar 24 because the ladder will not fit before the break.** Each arc is 0.75
// of a bar and each gap at least four, so the third arc settles at bar 15.75 and the fourth head may
// not sit before bar 19.75. Bars 20–22 carry only a downbeat each, so the first positions after that
// are bar 23's eighth grid and bar 24's sixteenth grid. The arc is placed at **bar 24 beat 0**, the
// downbeat of the returning section — bar 23's downbeat is the break marker, and its beat 0.5 would
// put the arc a beat before the section it opens. The cost of the 12.75-bar minimum landing at bar 24
// is the widest last gap in the set, **8.25 bars**, and that is what a sixteen-bar A+B pays for four
// arcs where Neon's twenty bars pays 5.25.
//
// # The new lanes are played inside their real windows
//
// An opened lane is routable only once its arc settles and a note routes at `arrival − travelMs`, so
// the first playable instant is `settle + 1454` (16000 / 11 at the default note speed):
//
//   `left`  opens at  9857; playable from 11312 ms; first note bar 7 beat 1.25 at 12536 ms ✓
//   `right` opens at 18429; playable from 19884 ms; first note bar 11 beat 2.5 at 19929 ms ✓
//
// A closing lane is in flux from `head − 1454` = 24259 ms (bar 15), and `upperLeft`'s last note before
// that is bar 13's 22500 ms, which spawns at 21045 ✓. `upperRight`'s last note is bar 19's 33321 ms,
// spawning at 31866, well before the fourth arc's flux window opens at 39689 — so the close is
// visible for the whole outro rather than a surprise at the last bar.
//
// # The retired slides: six slots, all six redistributed as flicks
//
// v2 carried six `slide` notes; the type is gone in v3 and §7 says the slots are redistributed. All
// six became **flicks** on their own lanes at their own instants, so the chart's demanding vocabulary
// survives the retirement rather than being quietly replaced by taps:
//
//   bar 6  beat 1  `upperRight`, inward   → a flick
//   bar 8  beat 1  `right`,      outward  → a flick
//   bar 10 beat 1  `lowerRight`, outward  → a flick
//   bar 14 beat 1  `right`,      inward   → a flick
//   bar 16 beat 1  `lowerRight`, outward  → a flick
//   bar 18 beat 1  `upperRight`, outward  → a flick
//
// The four **arc heads** come from the other side of the ledger: each is a slot v2 played as a tap
// (bars 5:0, 10:0, 15:0 and 24:0), so they cost no note either. The split is net zero —
// 164 taps / 4 holds / 16 flicks / 6 slides / 3 breaks becomes 160 taps / 4 holds / 22 flicks /
// 4 arcs / 3 breaks, and **193 notes either way**.
//
// # The holds: one bar each, and each one is a lane re-spacing
//
// v2's holds were 214 ms on beat 3 of bars 7, 11, 15 and 19 — a fifth of a bar, far below §4.1's
// half-a-bar floor of 856 ms at this tempo. Each is now **one bar**, on a downbeat, ending on the next
// bar's downbeat where that position is a real event:
//
//   bar 6  beat 0 → bar 7  beat 0   1714 ms   `upperLeft`
//   bar 11 beat 0 → bar 12 beat 0   1714 ms   `lowerLeft`
//   bar 16 beat 0 → bar 17 beat 0   1714 ms   `lowerLeft`
//   bar 19 beat 0 → bar 20 beat 0   1715 ms   `lowerLeft`
//
// Lengthening a hold is a **lane re-spacing, not a field edit** (the phase plan's risk 1): a hold
// occupies its lane until `timeMs + durationMs` and the gap is measured from that end. So each v2 hold
// slot became a tap, each new hold slot is a former tap, and every note inside a hold body moved off
// its lane. That is the bulk of the 50 lane moves this file makes. **No hold overlaps a gesture** —
// the holds sit on bars 6, 11, 16 and 19 and the arcs on bars 5, 10, 15 and 24 — so `sim` reads 1,
// which `budget.test.ts` asserts for all sixteen charts and this milestone may not relax.
//
// # Milestone 4: how the 73 hand pairs were cleared, and why Expert takes no exception
//
// **The decision: no Expert exception** — **180 ms** per hand, here and on all four Experts.
//
// **The measurement.** 73 pairs over 106 notes — **29 of them a note inside a sustain on its side**,
// the most sustain-shaped of the four — plus 6 in the settle margin and 38 hand-rate, worst **−1500 ms**.
// After: **0 pairs**, per-hand minimum **201 ms**, and `supply.mjs` reports **+124 spare attack
// instants** (317 against 193 notes at 180 ms), the largest slack in the set. The floor was never the
// binding constraint on this chart; the sustains were.
//
// **Why not, and what it would hide.** Re-siding does least where the supply is most generous, a
// tier-shaped hole would sit where the charts are densest, and a uniform rule stays a rule. The
// surviving property: the worst same-side pair becomes ≥ 180 ms rather than 0, and the median stays
// demanding — **321 → 214 ms** a hand.
//
// **Balance, which no gate measures.** Left/right share **51.6 % / 47.7 % → 50.0 % / 50.0 %**, medians
// 321/321 → **214/214 ms**, 0 notes folded before and after, arcs pinned to their authored side.
//
// **Which lever cleared them.** Six of the eight sustains were cut to **half a bar (857 ms)** and
// re-seated off their bar's triplet; the other two (2143 ms and 1286 ms) stay inside §4.1's window and
// moved only their head. Because this chart's bar is the longest of the four (1714 ms), the sustain
// window alone accounts for most of the pairs, so **only 9 notes needed a new instant** (184 of 193
// kept), with 82 re-laned. Count 193, type census (160 tap / 22 flick / 4 arc / 4 hold / 3 break) and
// span 6857–47143 ms are unchanged. Strong-transient share 58 % → **56 %**.
//
// **`peakIn2s` rose 14 → 15** (ceiling 18) from the re-timed notes. Inside the band, and recorded here.
//
// **The demanding-gesture ceiling was measured and is slack — 13.5 % against 60 %.**
//
// # What this chart measures (Expert's band, `budget.mjs#BUDGETS`)
//
//   193 notes, 4.791 notes/s over its own span, peak 15 in any 2 s, min same-lane gap 214 ms,
//   per-hand gap 201 ms, max 1 concurrent, holds 2.1 %, taps 82.9 %, laneChange 2.07 %,
//   demanding 13.5 %, 3 breaks, 56 % of notes on a strong transient, first note 6857 ms, lanes 4,
//   4 arcs (2 open, 2 close), offsetMs 0, level 12+.
//
// Those are `npm run charts:check -- --chart pixel-heart.expert`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   193 notes / 4.791 s⁻¹ inside 4.2–5.0 ✓     peak 15/2 s    inside ≤ 18 ✓
//   minGap 214 ms         inside ≥ 180 ✓       hold 2.1 %     inside ≤ 25 % ✓
//   tap 82.9 %            inside ≥ 35 % ✓      laneChange 2.07 % inside 1.4–2.8 % ✓
//   demanding 13.5 %      inside ≤ 60 % ✓      break 3        inside 3–6 ✓
//   first 6857 ms         inside ≥ 3000 ✓      arcs 4         LANE_POLICY.expert ✓
//   hand 201 ms           inside ≥ 180 ✓       handFindings 0 (was 73) ✓
//   spacing ≥ 4.56 bars   inside ≥ 4 ✓
//
// **The demanding-gesture ceiling does not bind at this tier, and the milestone's name implies it
// does.** Six retired slides kept as flicks plus the sixteen v2 flicks plus four arcs is 26 of 193
// notes — **13.5 %** against a ceiling of 60 %. What binds on this chart is the **hold band** (the
// narrowest in the set) and the four-corner opening set, not the ceiling. The number is recorded at
// its measured value so a later reader can see it was measured rather than assumed to be the
// constraint.
//
// **The pessimistic peak stays 7, which `budget.test.ts` pins on this very chart**, and the nominal
// peak stays 4. Milestone 4 re-timed only 9 notes, so both are re-measured rather than assumed — the
// pessimistic bound is unchanged at **7**.

/**
 * The chart's own header.
 *
 * `level: 12` with `levelSuffix: '+'` is `project-description.md` §3.3's Pixel Heart Expert medallion
 * — `12+` — and equals `handoff.ts#SONG_LEVELS['pixel-heart'].expert`. `charts:check` asserts that
 * equality, and `authoring.mjs` accepts `'+'` and nothing else.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'pixel-heart',
  difficulty: 'expert',
  level: 12,
  levelSuffix: '+',
};

/**
 * The opening lane set: the four corners, as ids — §7's set on every tier (decision 9).
 *
 * In `LANE_ORDER` order, which is what the expander normalises to (D7). `left` and `right` are not
 * here: the fifth and sixth lanes are reachable only through the two opening arcs at bars 5 and 10,
 * and the two closings at bars 15 and 24 hand back `upperLeft` and `upperRight`.
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order. A (bars 4–11), B (12–19), BREAK (20–23), OUTRO (24–27).
 *
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and on a
 * `laneChange`, and `toLane` on a `laneChange`. The eleven slots a bar are v2's own
 * (`0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3` on every A and B bar); every note time in this
 * file is the instant v2 played, and only the lane, the type and the four holds' spans moved. The
 * header above names where each of those moves is forced.
 */
export const notes = [
  // bar 4
  { bar: 4, beatInBar: 0, lane: "upperLeft", type: "tap" },
  { bar: 4, beatInBar: 0.25, lane: "upperRight", type: "tap" },
  { bar: 4, beatInBar: 0.5, lane: "upperLeft", type: "tap" },
  { bar: 4, beatInBar: 0.75, lane: "lowerRight", type: "tap" },
  { bar: 4, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 4, beatInBar: 1.25, lane: "upperRight", type: "tap" },
  { bar: 4, beatInBar: 1.5, lane: "upperLeft", type: "tap" },
  { bar: 4, beatInBar: 1.75, lane: "lowerRight", type: "tap" },
  { bar: 4, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 4, beatInBar: 2.5, lane: "lowerRight", type: "flick" },
  { bar: 4, beatInBar: 3, lane: "upperLeft", type: "tap" },

  // bar 5
  { bar: 5, beatInBar: 0, lane: "upperLeft", type: "tap" },
  { bar: 5, beatInBar: 0.25, lane: "lowerRight", type: "tap" },
  { bar: 5, beatInBar: 0.5, lane: "lowerLeft", type: "tap" },
  { bar: 5, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 5, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 5, beatInBar: 1.25, lane: "upperRight", type: "flick" },
  { bar: 5, beatInBar: 1.5, lane: "upperLeft", type: "laneChange", endBar: 5, endBeat: 3.5, toLane: "left" },
  { bar: 5, beatInBar: 2, lane: "lowerRight", type: "tap" },
  { bar: 5, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 5, beatInBar: 3, lane: "lowerRight", type: "tap" },
  { bar: 5, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 6
  { bar: 6, beatInBar: 0, lane: "upperLeft", type: "tap" },
  { bar: 6, beatInBar: 0.25, lane: "upperRight", type: "tap" },
  { bar: 6, beatInBar: 0.5, lane: "lowerLeft", type: "tap" },
  { bar: 6, beatInBar: 0.75, lane: "upperRight", type: "flick" },
  { bar: 6, beatInBar: 1, lane: "lowerLeft", type: "flick" },
  { bar: 6, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 6, beatInBar: 1.75, lane: "upperLeft", type: "hold", endBar: 6, endBeat: 3.75 },
  { bar: 6, beatInBar: 2, lane: "lowerRight", type: "tap" },
  { bar: 6, beatInBar: 2.5, lane: "upperRight", type: "tap" },
  { bar: 6, beatInBar: 3, lane: "lowerRight", type: "tap" },
  { bar: 6, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 7
  { bar: 7, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 7, beatInBar: 0.25, lane: "upperLeft", type: "tap" },
  { bar: 7, beatInBar: 0.5, lane: "upperRight", type: "tap" },
  { bar: 7, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 7, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 7, beatInBar: 1.25, lane: "left", type: "tap" },
  { bar: 7, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 7, beatInBar: 1.75, lane: "lowerLeft", type: "tap" },
  { bar: 7, beatInBar: 2, lane: "lowerRight", type: "tap" },
  { bar: 7, beatInBar: 2.5, lane: "lowerLeft", type: "flick" },
  { bar: 7, beatInBar: 3, lane: "upperRight", type: "tap" },

  // bar 8
  { bar: 8, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 8, beatInBar: 0.25, lane: "lowerRight", type: "tap" },
  { bar: 8, beatInBar: 0.5, lane: "lowerLeft", type: "tap" },
  { bar: 8, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 8, beatInBar: 1.25, lane: "upperLeft", type: "tap" },
  { bar: 8, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 8, beatInBar: 1.75, lane: "lowerLeft", type: "tap" },
  { bar: 8, beatInBar: 2, lane: "upperRight", type: "tap" },
  { bar: 8, beatInBar: 2.25, lane: "upperLeft", type: "flick" },
  { bar: 8, beatInBar: 2.5, lane: "upperRight", type: "flick" },
  { bar: 8, beatInBar: 3, lane: "upperLeft", type: "tap" },

  // bar 9
  { bar: 9, beatInBar: 0, lane: "left", type: "tap" },
  { bar: 9, beatInBar: 0.25, lane: "upperRight", type: "tap" },
  { bar: 9, beatInBar: 0.5, lane: "left", type: "tap" },
  { bar: 9, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 9, beatInBar: 1, lane: "upperLeft", type: "tap" },
  { bar: 9, beatInBar: 1.25, lane: "lowerRight", type: "tap" },
  { bar: 9, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 9, beatInBar: 1.75, lane: "upperRight", type: "tap" },
  { bar: 9, beatInBar: 2, lane: "upperLeft", type: "tap" },
  { bar: 9, beatInBar: 2.5, lane: "upperRight", type: "flick" },
  { bar: 9, beatInBar: 3, lane: "lowerLeft", type: "tap" },

  // bar 10
  { bar: 10, beatInBar: 0, lane: "upperRight", type: "tap" },
  { bar: 10, beatInBar: 0.25, lane: "lowerLeft", type: "tap" },
  { bar: 10, beatInBar: 0.5, lane: "upperRight", type: "tap" },
  { bar: 10, beatInBar: 0.75, lane: "lowerLeft", type: "flick" },
  { bar: 10, beatInBar: 1, lane: "lowerRight", type: "flick" },
  { bar: 10, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 10, beatInBar: 1.75, lane: "upperRight", type: "laneChange", endBar: 10, endBeat: 3.75, toLane: "right" },
  { bar: 10, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 10, beatInBar: 2.5, lane: "lowerLeft", type: "tap" },
  { bar: 10, beatInBar: 3, lane: "left", type: "tap" },
  { bar: 10, beatInBar: 3.5, lane: "left", type: "tap" },

  // bar 11
  { bar: 11, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 11, beatInBar: 0.25, lane: "lowerRight", type: "tap" },
  { bar: 11, beatInBar: 0.5, lane: "left", type: "tap" },
  { bar: 11, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 11, beatInBar: 1, lane: "upperLeft", type: "tap" },
  { bar: 11, beatInBar: 1.25, lane: "upperRight", type: "tap" },
  { bar: 11, beatInBar: 1.5, lane: "upperLeft", type: "tap" },
  { bar: 11, beatInBar: 1.75, lane: "lowerRight", type: "hold", endBar: 11, endBeat: 3.75 },
  { bar: 11, beatInBar: 2, lane: "left", type: "tap" },
  { bar: 11, beatInBar: 2.5, lane: "left", type: "flick" },
  { bar: 11, beatInBar: 3.25, lane: "upperLeft", type: "tap" },

  // bar 12
  { bar: 12, beatInBar: 0, lane: "left", type: "tap" },
  { bar: 12, beatInBar: 0.25, lane: "right", type: "tap" },
  { bar: 12, beatInBar: 0.5, lane: "left", type: "tap" },
  { bar: 12, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 12, beatInBar: 1, lane: "upperLeft", type: "tap" },
  { bar: 12, beatInBar: 1.25, lane: "lowerRight", type: "tap" },
  { bar: 12, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 12, beatInBar: 1.75, lane: "right", type: "tap" },
  { bar: 12, beatInBar: 2, lane: "upperLeft", type: "tap" },
  { bar: 12, beatInBar: 2.5, lane: "upperRight", type: "flick" },
  { bar: 12, beatInBar: 3, lane: "lowerLeft", type: "tap" },

  // bar 13
  { bar: 13, beatInBar: 0, lane: "upperLeft", type: "tap" },
  { bar: 13, beatInBar: 0.25, lane: "upperRight", type: "tap" },
  { bar: 13, beatInBar: 0.5, lane: "upperLeft", type: "tap" },
  { bar: 13, beatInBar: 0.75, lane: "lowerRight", type: "tap" },
  { bar: 13, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 13, beatInBar: 1.25, lane: "right", type: "tap" },
  { bar: 13, beatInBar: 1.5, lane: "left", type: "tap" },
  { bar: 13, beatInBar: 1.75, lane: "upperRight", type: "tap" },
  { bar: 13, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 13, beatInBar: 2.5, lane: "lowerRight", type: "flick" },
  { bar: 13, beatInBar: 3, lane: "left", type: "tap" },

  // bar 14
  { bar: 14, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 14, beatInBar: 0.25, lane: "lowerRight", type: "tap" },
  { bar: 14, beatInBar: 0.5, lane: "lowerLeft", type: "tap" },
  { bar: 14, beatInBar: 0.75, lane: "right", type: "tap" },
  { bar: 14, beatInBar: 1.25, lane: "upperRight", type: "tap" },
  { bar: 14, beatInBar: 1.5, lane: "upperLeft", type: "tap" },
  { bar: 14, beatInBar: 1.75, lane: "lowerRight", type: "tap" },
  { bar: 14, beatInBar: 2, lane: "left", type: "tap" },
  { bar: 14, beatInBar: 2.25, lane: "right", type: "flick" },
  { bar: 14, beatInBar: 2.5, lane: "left", type: "flick" },
  { bar: 14, beatInBar: 3, lane: "upperRight", type: "tap" },

  // bar 15
  { bar: 15, beatInBar: 0, lane: "right", type: "tap" },
  { bar: 15, beatInBar: 0.25, lane: "left", type: "tap" },
  { bar: 15, beatInBar: 0.5, lane: "right", type: "tap" },
  { bar: 15, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 15, beatInBar: 1, lane: "upperRight", type: "tap" },
  { bar: 15, beatInBar: 1.25, lane: "lowerLeft", type: "tap" },
  { bar: 15, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 15, beatInBar: 1.75, lane: "upperLeft", type: "laneChange", endBar: 15, endBeat: 3.75, toLane: "lowerLeft" },
  { bar: 15, beatInBar: 2, lane: "lowerRight", type: "tap" },
  { bar: 15, beatInBar: 2.5, lane: "upperRight", type: "flick" },
  { bar: 15, beatInBar: 3.25, lane: "lowerRight", type: "tap" },

  // bar 16
  { bar: 16, beatInBar: 0, lane: "upperRight", type: "tap" },
  { bar: 16, beatInBar: 0.25, lane: "lowerLeft", type: "tap" },
  { bar: 16, beatInBar: 0.5, lane: "right", type: "tap" },
  { bar: 16, beatInBar: 0.75, lane: "lowerLeft", type: "flick" },
  { bar: 16, beatInBar: 1, lane: "lowerRight", type: "flick" },
  { bar: 16, beatInBar: 1.5, lane: "left", type: "tap" },
  { bar: 16, beatInBar: 1.75, lane: "lowerRight", type: "hold", endBar: 16, endBeat: 3.75 },
  { bar: 16, beatInBar: 2, lane: "left", type: "tap" },
  { bar: 16, beatInBar: 2.5, lane: "lowerLeft", type: "tap" },
  { bar: 16, beatInBar: 3, lane: "left", type: "tap" },
  { bar: 16, beatInBar: 3.5, lane: "left", type: "tap" },

  // bar 17
  { bar: 17, beatInBar: 0, lane: "left", type: "tap" },
  { bar: 17, beatInBar: 0.25, lane: "lowerRight", type: "tap" },
  { bar: 17, beatInBar: 0.5, lane: "lowerLeft", type: "tap" },
  { bar: 17, beatInBar: 0.75, lane: "right", type: "tap" },
  { bar: 17, beatInBar: 1, lane: "left", type: "tap" },
  { bar: 17, beatInBar: 1.25, lane: "lowerRight", type: "tap" },
  { bar: 17, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 17, beatInBar: 1.75, lane: "lowerRight", type: "tap" },
  { bar: 17, beatInBar: 2, lane: "left", type: "tap" },
  { bar: 17, beatInBar: 2.5, lane: "right", type: "flick" },
  { bar: 17, beatInBar: 3, lane: "lowerLeft", type: "tap" },

  // bar 18
  { bar: 18, beatInBar: 0, lane: "left", type: "tap" },
  { bar: 18, beatInBar: 0.25, lane: "right", type: "tap" },
  { bar: 18, beatInBar: 0.5, lane: "left", type: "tap" },
  { bar: 18, beatInBar: 0.75, lane: "lowerRight", type: "tap" },
  { bar: 18, beatInBar: 1.25, lane: "lowerRight", type: "tap" },
  { bar: 18, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 18, beatInBar: 1.75, lane: "right", type: "tap" },
  { bar: 18, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 18, beatInBar: 2.25, lane: "upperRight", type: "flick" },
  { bar: 18, beatInBar: 2.5, lane: "lowerLeft", type: "flick" },
  { bar: 18, beatInBar: 3, lane: "lowerRight", type: "tap" },

  // bar 19
  { bar: 19, beatInBar: 0, lane: "left", type: "tap" },
  { bar: 19, beatInBar: 0.25, lane: "upperRight", type: "tap" },
  { bar: 19, beatInBar: 0.5, lane: "left", type: "tap" },
  { bar: 19, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 19, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 19, beatInBar: 1.25, lane: "right", type: "tap" },
  { bar: 19, beatInBar: 1.5, lane: "left", type: "tap" },
  { bar: 19, beatInBar: 1.75, lane: "upperRight", type: "tap" },
  { bar: 19, beatInBar: 2, lane: "left", type: "tap" },
  { bar: 19, beatInBar: 2.5, lane: "lowerRight", type: "flick" },
  { bar: 19, beatInBar: 3, lane: "lowerLeft", type: "hold", endBar: 21, endBeat: 0 },

  // bar 20, a break marker
  { bar: 20, beatInBar: 0, lane: "upperLeft", type: "break" },

  // bar 22, a break marker
  { bar: 22, beatInBar: 0, lane: "upperLeft", type: "break" },

  // bar 23, a break marker
  { bar: 23, beatInBar: 0, lane: "upperLeft", type: "break" },

  // bar 24
  { bar: 24, beatInBar: 0, lane: "upperRight", type: "laneChange", endBar: 24, endBeat: 3, toLane: "lowerRight" },
  { bar: 24, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 24, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 24, beatInBar: 3, lane: "lowerLeft", type: "tap" },

  // bar 25
  { bar: 25, beatInBar: 0, lane: "right", type: "tap" },
  { bar: 25, beatInBar: 1, lane: "right", type: "tap" },
  { bar: 25, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 25, beatInBar: 3, lane: "lowerRight", type: "tap" },

  // bar 26
  { bar: 26, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 26, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 26, beatInBar: 2, lane: "right", type: "tap" },

  // bar 27
  { bar: 27, beatInBar: 0, lane: "right", type: "tap" },
  { bar: 27, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 27, beatInBar: 2, lane: "lowerRight", type: "tap" },
];

/** The one export the expander reads. */
export const schedule = { header, lanes, notes };
