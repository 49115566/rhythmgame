// Overclock — Expert. A hand-authored chart, phase 5, milestone 6.
//
//   npm run charts:expand          # → lyra/charts/overclock/overclock.expert.json
//   npm run charts:expand:check    # re-derive and byte-compare
//
// # What this file is
//
// A **schedule**: grid positions, lanes and note types, written by hand. `tools/charts/authoring.mjs`
// turns it into the shipped JSON and decides nothing — it resolves each `(bar, beatInBar)` to the event
// the synth wrote at that position, takes `round(sample / 44.1)` for the time, and serialises. So a
// change here is a change to the chart, and a change to the JSON alone fails `charts:expand:check`.
//
// # v3: `lanes`, lane ids, and the densest chart in the set
//
// `lanes` replaces `rows`, every note names a lane id, every arc carries a `toLane` and an end
// position, and no `slide` and no `slideDir` survive. The v2 index → id mapping is
// `laneSetForCount(6)`'s (`LANE_ORDER` order): `0 → upperLeft`, `1 → upperRight`, `2 → lowerLeft`,
// `3 → lowerRight`, `4 → left`, `5 → right`. v2's `rows` was `[{0, 6}]` — six lanes from the downbeat
// — so `left` and `right` were live from bar 4 and carry 68 of this chart's 207 notes. v3 closes both
// at 0 ms, and the four arcs below are what re-open them.
//
// **207 notes is the largest count in the set** (`telemetry/record.ts` names it as the number its
// event ring is sized for), and at 4.708 notes/s over a 44.0 s span it sits mid-band against Expert's
// 4.2–5.0. The floor needs 185 notes over that span, so the margin is 22. The count is preserved
// exactly — 207 in, 207 out — for the reason `record.ts` gives: a count that moved would make this
// milestone's report and that file's stated maximum disagree for no gain. Every change below is a
// re-typing or a re-laning of a slot v2 already played.
//
// # Four arcs, and the kinds are forced rather than chosen
//
// The opening set is the four corners (decision 9), so `left` and `right` are closed at 0 ms and
// reachable only by an authored opening arc. After the opening set each side has two open lanes and
// one closed, so arcs one and two **must** be openings; after them no side has a closed lane, so arcs
// three and four **must** be closings. Any legal four-arc sequence is exactly two openings and two
// closings:
//
//   bar 5  beat 0 → bar 5  beat 3   `upperLeft`  → `left`        opening    6897 →  7931 ms  (1034 ms)
//   bar 10 beat 0 → bar 10 beat 3   `upperRight` → `right`       opening   13793 → 14828 ms  (1035 ms)
//   bar 15 beat 0 → bar 15 beat 3   `upperLeft`  → `lowerLeft`   closing   20690 → 21724 ms  (1034 ms)
//   bar 20 beat 0 → bar 20 beat 3   `upperRight` → `lowerRight`  closing   27586 → 28621 ms  (1035 ms)
//
// The two closings hand back the **corner** lanes rather than the two the openings added — the choice
// this file takes on the plan's open question 1 — so `left` and `right` stay open through the outro
// rather than folding its last twenty-odd notes. `left` carries 32 notes and `right` 27, so both are
// lanes the chart plays rather than gestures it performs and forgets.
//
// # Each arc's spacing, measured head to tail
//
// `LANE_CHANGE_MIN_SPACING_BARS` is 4, measured from the earlier arc's *end* to the later arc's head:
//
//   bar 10's head 13793 − bar 5's settle  7931 =  5862 ms = **4.25 bars** ✓
//   bar 15's head 20690 − bar 10's settle 14828 =  5862 ms = **4.25 bars** ✓
//   bar 20's head 27586 − bar 15's settle 21724 =  5862 ms = **4.25 bars** ✓
//
// **Every gap here is the minimum 4.25, and that is what makes this the ladder with the least room
// left over.** Each arc is 0.75 of a bar and each gap is exactly four, so the ladder spans
// 12.75 bars — the shortest legal arrangement — and Overclock's first head is bar 5, early enough that
// the fourth arc lands at bar 20, a downbeat inside A+B with four bars to spare before the BREAK. So no
// arc needs the break-return bar the way Bloom's and Pixel's fourth ones do; the cost of seating the
// ladder this early is that every gap sits at the floor rather than spread.
//
// # The new lanes are played inside their real windows
//
// An opened lane is routable only once its arc settles and a note routes at `arrival − travelMs`, so
// the first playable instant is `settle + 1454` (16000 / 11 at the default note speed):
//
//   `left`  opens at  7931; playable from  9386 ms; first note bar 7 beat 2 at 10345 ms ✓
//   `right` opens at 14828; playable from 16283 ms; first note bar 11 beat 3.5 at 16379 ms ✓
//
// A closing lane is in flux from `head − 1454` = 19235 ms (bar 15), and `upperLeft`'s last note before
// that is bar 13's 17931 ms, which spawns at 16476 ✓. `upperRight`'s last note is bar 18's 26034 ms,
// spawning at 24579 — before the fourth arc's flux window opens at 26131, so the close is visible
// rather than a surprise at the last bar.
//
// # The retired slides: six slots, all six redistributed as flicks
//
// v2 carried six `slide` notes; the type is gone in v3 and §7 says the slots are redistributed. All six
// became **flicks** on their own lanes at their own instants, so the chart's demanding vocabulary
// survives the retirement rather than being quietly replaced by taps:
//
//   bar 6  beat 1   `upperRight`, outward  → a flick
//   bar 9  beat 2.5 `upperLeft`,  inward   → a flick
//   bar 11 beat 3   `upperRight`, outward  → a flick
//   bar 15 beat 3   `lowerRight`, inward   → a flick
//   bar 18 beat 1   `upperRight`, outward  → a flick
//   bar 21 beat 3   `lowerRight`, inward   → a flick
//
// The four **arc heads** come from the other side of the ledger: each is a slot v2 played as a tap
// (bars 5:0, 10:0, 15:0 and 20:0), so they cost no note either. The split is net zero —
// 175 taps / 3 holds / 20 flicks / 6 slides / 3 breaks becomes 171 taps / 3 holds / 26 flicks /
// 4 arcs / 3 breaks, and **207 notes either way**.
//
// # The holds: one bar each, and each one is a lane re-spacing
//
// v2 carried **three** holds, not four — Overclock is the one Expert chart without a fourth — at
// 345 ms each, a quarter of a bar and far below §4.1's half-a-bar floor of 689 ms at this tempo. Each
// is now **one bar** (1379–1380 ms), on a downbeat, ending on the next bar's downbeat:
//
//   bar 7  beat 0 → bar 8  beat 0   1379 ms   `upperLeft`
//   bar 12 beat 0 → bar 13 beat 0   1379 ms   `left`
//   bar 17 beat 0 → bar 18 beat 0   1380 ms   `lowerLeft`
//
// Lengthening a hold is a **lane re-spacing, not a field edit** (the phase plan's risk 1): a hold
// occupies its lane until `timeMs + durationMs` and the gap is measured from that end, so the notes
// behind each hold in its own lane had to move. The bar-12 hold sits on `left`, the lane the first arc
// opens, so that hold's slot arrived with the arc rather than existing beforehand. **No hold overlaps a
// gesture** — the holds sit on bars 7, 12 and 17 and the arcs on bars 5, 10, 15 and 20 — so `sim` reads
// 1, which `budget.test.ts` asserts for all sixteen charts.
//
// # Milestone 4: how the 119 hand pairs were cleared, and why Expert takes no exception
//
// **The decision: no Expert exception** — **180 ms** per hand, here and on all four Experts.
//
// **The measurement.** 119 pairs over 177 notes (18 inside a sustain, 8 in the settle margin, 93
// hand-rate), worst **−1207 ms**; the right hand carried **55.1 %** of the notes with a **173 ms**
// median same-side gap. After: **0 pairs**, per-hand minimum **224 ms**, and `supply.mjs` reports
// **+90 spare attack instants** (297 against 207 notes at 180 ms).
//
// **Why not, and what it would hide.** The same three reasons as its siblings — re-siding does least
// where the supply is most generous, a tier-shaped hole would sit where the charts are densest, and a
// uniform rule stays a rule — and the same surviving property: the worst same-side pair becomes
// ≥ 180 ms rather than 0, with the median staying demanding (**259 ms** a hand after, from 517/173).
//
// **Balance, which no gate measures.** Left/right share **44.1 % / 55.1 % → 50.0 % / 50.0 %**, medians
// 517/173 → **259/259 ms**; 0 notes folded before and after. Sides come from the two-hand programme
// that minimises `|left − right|` first and side changes second, with every arc pinned to its
// authored side — the even split is chosen over the smaller-churn assignment for exactly this reason.
//
// **Which lever cleared them.** All seven sustains were cut to **half a bar (689–690 ms)** and
// re-seated off their bar's triplet; the slots that freed were taken by **44 re-timed notes** (163 of
// 207 original instants kept), with 75 re-laned. This chart also carries **bare** sub-floor triplets
// (11 of them, 172–173 ms across), which no lane assignment can two-colour, so re-timing was
// unavoidable. Count 207, type census (171 tap / 26 flick / 4 arc / 3 hold / 3 break) and span
// 5517–49483 ms are unchanged. Strong-transient share 99 % → **97 %**.
//
// **`peakIn2s` rose 14 → 15** (the tier ceiling is 18) because re-timed notes landed nearer existing
// ones in the busiest 2 s. Inside the band, and recorded here rather than left to be discovered.
//
// **The demanding ceiling was measured and is slack — 14.5 % against 60 %.**
//
// # What this chart measures (Expert's band, `budget.mjs#BUDGETS`)
//
//   207 notes, 4.708 notes/s over its own span, peak 15 in any 2 s, min same-lane gap 258 ms,
//   per-hand gap 224 ms, max 1 concurrent, holds 1.4 %, taps 82.6 %, laneChange 1.93 %,
//   demanding 14.5 %, 3 breaks, 97 % of notes on a strong transient, first note 5517 ms, lanes 4,
//   4 arcs (2 open, 2 close), offsetMs 0, level 16.
//
// Those are `npm run charts:check -- --chart overclock.expert`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   207 notes / 4.708 s⁻¹ inside 4.2–5.0 ✓     peak 15/2 s    inside ≤ 18 ✓
//   minGap 258 ms         inside ≥ 180 ✓       hold 1.4 %     inside ≤ 25 % ✓
//   tap 82.6 %            inside ≥ 35 % ✓      laneChange 1.93 % inside 1.4–2.8 % ✓
//   demanding 14.5 %      inside ≤ 60 % ✓      break 3        inside 3–6 ✓
//   first 5517 ms         inside ≥ 3000 ✓      arcs 4         LANE_POLICY.expert ✓
//   hand 224 ms           inside ≥ 180 ✓       handFindings 0 (was 119) ✓
//   spacing ≥ 4.50 bars   inside ≥ 4 ✓
//
// **The demanding ceiling does not bind here, and this chart is the one where that is most surprising
// because it ships the most notes.** Six retired slides kept as flicks plus the twenty v2 flicks plus
// four arcs is 30 of 207 notes — **14.5 %** against a ceiling of 60 %. What shapes this chart is the
// four-corner opening set and the 12.75-bar ladder, not the ceiling; the number is recorded at its
// measured value so a later reader can see it was measured rather than assumed.
//
// **The 420 ms burst peak is 4**, which `budget.test.ts` derives `EFFECT_BUDGET.burstSlots` from.
// Milestone 4 re-timed 44 notes, so it is now measured rather than preserved by construction, and it
// holds: nominal peak **4**, pessimistic **6**.
//
// **`left` and `right` are the lanes v2 played from bar 4**, and after the opening arcs they carry the
// most notes of any pair in the chart (`left` 32, `right` 27) across every section. That is what makes
// this the Expert where the four-corner opening set costs the most: 59 notes had to find a corner or a
// freshly opened lane, which is the bulk of the 59 lane moves below.

/**
 * The chart's own header.
 *
 * `level: 16` is `project-description.md` §3.3's Overclock Expert medallion and equals
 * `handoff.ts#SONG_LEVELS['overclock'].expert` — `charts:check` asserts that equality. No
 * `levelSuffix` at level 16; only `13+` and `12+` carry one.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'overclock',
  difficulty: 'expert',
  level: 16,
};

/**
 * The opening lane set: the four corners, as ids — §7's set on every tier (decision 9).
 *
 * In `LANE_ORDER` order, which is what the expander normalises to (D7). `left` and `right` are not
 * here: the fifth and sixth lanes are reachable only through the two opening arcs at bars 5 and 10,
 * and the two closings at bars 15 and 20 hand back `upperLeft` and `upperRight`.
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order. A (bars 4–11), B (12–23), BREAK (24–27), OUTRO (28–35).
 *
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and on a
 * `laneChange`, and `toLane` on a `laneChange`. The nine slots a bar are v2's own
 * (`0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5` on every A and B bar, with the sixteenth pair available on
 * every one of them); every note time in this file is the instant v2 played, and only the lane, the
 * type and the three holds' spans moved. The header above names where each of those is forced.
 */
export const notes = [
  // bar 4
  { bar: 4, beatInBar: 0, lane: "upperLeft", type: "tap" },
  { bar: 4, beatInBar: 0.25, lane: "lowerRight", type: "tap" },
  { bar: 4, beatInBar: 0.75, lane: "upperLeft", type: "tap" },
  { bar: 4, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 4, beatInBar: 1.5, lane: "upperLeft", type: "tap" },
  { bar: 4, beatInBar: 2, lane: "upperRight", type: "flick" },
  { bar: 4, beatInBar: 2.5, lane: "lowerLeft", type: "tap" },
  { bar: 4, beatInBar: 3, lane: "upperRight", type: "tap" },
  { bar: 4, beatInBar: 3.5, lane: "lowerLeft", type: "tap" },

  // bar 5
  { bar: 5, beatInBar: 0, lane: "upperRight", type: "tap" },
  { bar: 5, beatInBar: 0.25, lane: "lowerLeft", type: "tap" },
  { bar: 5, beatInBar: 0.75, lane: "lowerRight", type: "tap" },
  { bar: 5, beatInBar: 1, lane: "upperLeft", type: "laneChange", endBar: 5, endBeat: 3, toLane: "left" },
  { bar: 5, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 5, beatInBar: 2.25, lane: "upperRight", type: "tap" },
  { bar: 5, beatInBar: 3, lane: "lowerRight", type: "tap" },
  { bar: 5, beatInBar: 3.75, lane: "upperRight", type: "tap" },

  // bar 6
  { bar: 6, beatInBar: 0, lane: "upperLeft", type: "tap" },
  { bar: 6, beatInBar: 0.75, lane: "upperLeft", type: "tap" },
  { bar: 6, beatInBar: 1, lane: "lowerRight", type: "flick" },
  { bar: 6, beatInBar: 1.5, lane: "upperLeft", type: "tap" },
  { bar: 6, beatInBar: 2, lane: "lowerRight", type: "flick" },
  { bar: 6, beatInBar: 2.5, lane: "upperLeft", type: "tap" },
  { bar: 6, beatInBar: 3, lane: "lowerRight", type: "tap" },
  { bar: 6, beatInBar: 3.5, lane: "upperLeft", type: "tap" },

  // bar 7
  { bar: 7, beatInBar: 0, lane: "upperRight", type: "tap" },
  { bar: 7, beatInBar: 0.25, lane: "lowerLeft", type: "tap" },
  { bar: 7, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 7, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 7, beatInBar: 1.75, lane: "lowerRight", type: "tap" },
  { bar: 7, beatInBar: 2, lane: "upperLeft", type: "hold", endBar: 8, endBeat: 0 },
  { bar: 7, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 7, beatInBar: 3.25, lane: "upperRight", type: "tap" },

  // bar 8
  { bar: 8, beatInBar: 0.25, lane: "upperRight", type: "tap" },
  { bar: 8, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 8, beatInBar: 1, lane: "upperRight", type: "tap" },
  { bar: 8, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 8, beatInBar: 2, lane: "upperRight", type: "flick" },
  { bar: 8, beatInBar: 2.5, lane: "left", type: "tap" },
  { bar: 8, beatInBar: 3, lane: "upperRight", type: "tap" },
  { bar: 8, beatInBar: 3.5, lane: "lowerLeft", type: "tap" },

  // bar 9
  { bar: 9, beatInBar: 0, lane: "upperRight", type: "tap" },
  { bar: 9, beatInBar: 0.25, lane: "upperLeft", type: "tap" },
  { bar: 9, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 9, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 9, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 9, beatInBar: 2, lane: "lowerLeft", type: "flick" },
  { bar: 9, beatInBar: 2.5, lane: "upperRight", type: "flick" },
  { bar: 9, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 9, beatInBar: 3.5, lane: "upperRight", type: "tap" },

  // bar 10
  { bar: 10, beatInBar: 0, lane: "upperLeft", type: "tap" },
  { bar: 10, beatInBar: 0.25, lane: "lowerRight", type: "tap" },
  { bar: 10, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 10, beatInBar: 1, lane: "upperRight", type: "laneChange", endBar: 10, endBeat: 3, toLane: "right" },
  { bar: 10, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 10, beatInBar: 2.25, lane: "lowerLeft", type: "tap" },
  { bar: 10, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 10, beatInBar: 3.75, lane: "upperLeft", type: "tap" },

  // bar 11
  { bar: 11, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 11, beatInBar: 0.5, lane: "left", type: "tap" },
  { bar: 11, beatInBar: 0.75, lane: "lowerRight", type: "tap" },
  { bar: 11, beatInBar: 1.25, lane: "upperLeft", type: "tap" },
  { bar: 11, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 11, beatInBar: 2, lane: "upperLeft", type: "flick" },
  { bar: 11, beatInBar: 2.5, lane: "right", type: "tap" },
  { bar: 11, beatInBar: 3, lane: "upperLeft", type: "flick" },
  { bar: 11, beatInBar: 3.5, lane: "right", type: "tap" },

  // bar 12
  { bar: 12, beatInBar: 0, lane: "left", type: "tap" },
  { bar: 12, beatInBar: 0.25, lane: "upperRight", type: "tap" },
  { bar: 12, beatInBar: 0.75, lane: "left", type: "tap" },
  { bar: 12, beatInBar: 1, lane: "upperRight", type: "tap" },
  { bar: 12, beatInBar: 1.5, lane: "lowerLeft", type: "flick" },
  { bar: 12, beatInBar: 2, lane: "right", type: "hold", endBar: 13, endBeat: 0 },
  { bar: 12, beatInBar: 2.75, lane: "lowerLeft", type: "tap" },
  { bar: 12, beatInBar: 3.75, lane: "upperLeft", type: "tap" },

  // bar 13
  { bar: 13, beatInBar: 0.5, lane: "lowerLeft", type: "tap" },
  { bar: 13, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 13, beatInBar: 1.25, lane: "lowerLeft", type: "tap" },
  { bar: 13, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 13, beatInBar: 2, lane: "left", type: "flick" },
  { bar: 13, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 13, beatInBar: 3, lane: "left", type: "tap" },
  { bar: 13, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 14
  { bar: 14, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 14, beatInBar: 0.25, lane: "right", type: "tap" },
  { bar: 14, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 14, beatInBar: 1, lane: "right", type: "tap" },
  { bar: 14, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 14, beatInBar: 2, lane: "upperRight", type: "flick" },
  { bar: 14, beatInBar: 2.5, lane: "left", type: "tap" },
  { bar: 14, beatInBar: 3, lane: "upperRight", type: "tap" },
  { bar: 14, beatInBar: 3.5, lane: "left", type: "tap" },

  // bar 15
  { bar: 15, beatInBar: 0, lane: "upperRight", type: "tap" },
  { bar: 15, beatInBar: 0.25, lane: "lowerLeft", type: "tap" },
  { bar: 15, beatInBar: 0.75, lane: "right", type: "tap" },
  { bar: 15, beatInBar: 1, lane: "upperLeft", type: "laneChange", endBar: 15, endBeat: 3, toLane: "lowerLeft" },
  { bar: 15, beatInBar: 1.5, lane: "right", type: "tap" },
  { bar: 15, beatInBar: 2.25, lane: "right", type: "tap" },
  { bar: 15, beatInBar: 3, lane: "lowerRight", type: "flick" },
  { bar: 15, beatInBar: 3.75, lane: "lowerLeft", type: "tap" },

  // bar 16
  { bar: 16, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 16, beatInBar: 0.5, lane: "left", type: "tap" },
  { bar: 16, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 16, beatInBar: 1.25, lane: "lowerLeft", type: "tap" },
  { bar: 16, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 16, beatInBar: 2, lane: "left", type: "flick" },
  { bar: 16, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 16, beatInBar: 3, lane: "left", type: "tap" },
  { bar: 16, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 17
  { bar: 17, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 17, beatInBar: 0.25, lane: "right", type: "tap" },
  { bar: 17, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 17, beatInBar: 1, lane: "right", type: "tap" },
  { bar: 17, beatInBar: 1.5, lane: "left", type: "flick" },
  { bar: 17, beatInBar: 2, lane: "lowerRight", type: "hold", endBar: 18, endBeat: 0 },
  { bar: 17, beatInBar: 2.75, lane: "lowerLeft", type: "tap" },
  { bar: 17, beatInBar: 3.75, lane: "left", type: "tap" },

  // bar 18
  { bar: 18, beatInBar: 0.75, lane: "left", type: "tap" },
  { bar: 18, beatInBar: 1, lane: "lowerRight", type: "flick" },
  { bar: 18, beatInBar: 1.5, lane: "left", type: "tap" },
  { bar: 18, beatInBar: 2, lane: "lowerRight", type: "flick" },
  { bar: 18, beatInBar: 2.5, lane: "left", type: "tap" },
  { bar: 18, beatInBar: 3, lane: "lowerRight", type: "tap" },
  { bar: 18, beatInBar: 3.5, lane: "lowerLeft", type: "tap" },

  // bar 19
  { bar: 19, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 19, beatInBar: 0.25, lane: "left", type: "tap" },
  { bar: 19, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 19, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 19, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 19, beatInBar: 2, lane: "left", type: "flick" },
  { bar: 19, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 19, beatInBar: 3, lane: "left", type: "tap" },
  { bar: 19, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 20
  { bar: 20, beatInBar: 0, lane: "left", type: "tap" },
  { bar: 20, beatInBar: 0.25, lane: "right", type: "tap" },
  { bar: 20, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 20, beatInBar: 1, lane: "upperRight", type: "laneChange", endBar: 20, endBeat: 3, toLane: "lowerRight" },
  { bar: 20, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 20, beatInBar: 2.25, lane: "left", type: "tap" },
  { bar: 20, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 20, beatInBar: 3.75, lane: "left", type: "tap" },

  // bar 21
  { bar: 21, beatInBar: 0, lane: "right", type: "tap" },
  { bar: 21, beatInBar: 0.5, lane: "lowerLeft", type: "tap" },
  { bar: 21, beatInBar: 0.75, lane: "right", type: "tap" },
  { bar: 21, beatInBar: 1.25, lane: "lowerLeft", type: "tap" },
  { bar: 21, beatInBar: 1.5, lane: "right", type: "tap" },
  { bar: 21, beatInBar: 2, lane: "lowerLeft", type: "flick" },
  { bar: 21, beatInBar: 2.5, lane: "right", type: "tap" },
  { bar: 21, beatInBar: 3, lane: "lowerLeft", type: "flick" },
  { bar: 21, beatInBar: 3.5, lane: "right", type: "tap" },

  // bar 22
  { bar: 22, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 22, beatInBar: 0.25, lane: "right", type: "tap" },
  { bar: 22, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 22, beatInBar: 1, lane: "right", type: "tap" },
  { bar: 22, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 22, beatInBar: 2, lane: "right", type: "flick" },
  { bar: 22, beatInBar: 2.5, lane: "lowerLeft", type: "tap" },
  { bar: 22, beatInBar: 3, lane: "right", type: "tap" },
  { bar: 22, beatInBar: 3.5, lane: "lowerLeft", type: "tap" },

  // bar 23
  { bar: 23, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 23, beatInBar: 0.25, lane: "left", type: "tap" },
  { bar: 23, beatInBar: 0.75, lane: "lowerRight", type: "tap" },
  { bar: 23, beatInBar: 1, lane: "left", type: "tap" },
  { bar: 23, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 23, beatInBar: 2, lane: "lowerLeft", type: "flick" },
  { bar: 23, beatInBar: 2.5, lane: "right", type: "tap" },
  { bar: 23, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 23, beatInBar: 3.5, lane: "right", type: "tap" },
  { bar: 23, beatInBar: 3.75, lane: "lowerLeft", type: "flick" },

  // bar 24
  { bar: 24, beatInBar: 2, lane: "lowerLeft", type: "tap" },

  // bar 25, a break marker
  { bar: 25, beatInBar: 0, lane: "upperLeft", type: "break" },
  { bar: 25, beatInBar: 2, lane: "right", type: "flick" },

  // bar 26
  { bar: 26, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 26, beatInBar: 2, lane: "right", type: "flick" },

  // bar 27, a break marker
  { bar: 27, beatInBar: 0, lane: "upperLeft", type: "break" },
  { bar: 27, beatInBar: 2, lane: "lowerLeft", type: "tap" },

  // bar 28
  { bar: 28, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 28, beatInBar: 0.25, lane: "lowerLeft", type: "flick" },
  { bar: 28, beatInBar: 0.75, lane: "lowerRight", type: "tap" },
  { bar: 28, beatInBar: 1.25, lane: "left", type: "tap" },
  { bar: 28, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 28, beatInBar: 2, lane: "lowerLeft", type: "flick" },

  // bar 29, a break marker
  { bar: 29, beatInBar: 0, lane: "upperLeft", type: "break" },

  // bar 30
  { bar: 30, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 30, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 30, beatInBar: 2.5, lane: "lowerLeft", type: "tap" },
  { bar: 30, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 31
  { bar: 31, beatInBar: 0, lane: "left", type: "tap" },
  { bar: 31, beatInBar: 1, lane: "right", type: "tap" },
  { bar: 31, beatInBar: 2.5, lane: "lowerLeft", type: "tap" },
  { bar: 31, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 32
  { bar: 32, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 32, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 32, beatInBar: 2.5, lane: "left", type: "tap" },
  { bar: 32, beatInBar: 3.5, lane: "right", type: "tap" },

  // bar 33
  { bar: 33, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 33, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 33, beatInBar: 2.5, lane: "lowerLeft", type: "tap" },
  { bar: 33, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 34
  { bar: 34, beatInBar: 0, lane: "left", type: "tap" },
  { bar: 34, beatInBar: 1, lane: "right", type: "tap" },
  { bar: 34, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 34, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 35
  { bar: 35, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 35, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 35, beatInBar: 2.5, lane: "right", type: "tap" },
  { bar: 35, beatInBar: 3.5, lane: "right", type: "tap" },
];

/** The one export the expander reads. */
export const schedule = { header, lanes, notes };
