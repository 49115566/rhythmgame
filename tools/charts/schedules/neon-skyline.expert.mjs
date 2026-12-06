// Neon Skyline — Expert. A hand-authored chart, phase 5, milestone 6.
//
//   npm run charts:expand          # → lyra/charts/neon-skyline/neon-skyline.expert.json
//   npm run charts:expand:check    # re-derive and byte-compare
//
// # What this file is
//
// A **schedule**: grid positions, lanes and note types, written by hand. `tools/charts/authoring.mjs`
// turns it into the shipped JSON and decides nothing — it resolves each `(bar, beatInBar)` to the event
// the synth wrote at that position, takes `round(sample / 44.1)` for the time, and serialises. So a
// change here is a change to the chart, and a change to the JSON alone fails `charts:expand:check`.
//
// # v3: `lanes`, lane ids, and eight slides that are gone
//
// `lanes` replaces `rows`, every note names a lane id, every arc carries a `toLane` and an end
// position, and no `slide` and no `slideDir` survive. The v2 index → id mapping is
// `laneSetForCount(6)`'s (`LANE_ORDER` order): `0 → upperLeft`, `1 → upperRight`, `2 → lowerLeft`,
// `3 → lowerRight`, `4 → left`, `5 → right`. v2's `rows` was `[{0, 6}]` — six lanes from the downbeat
// — so `left` and `right` were live from bar 6 and carry 64 of this chart's 199 notes. v3 closes both
// at 0 ms, and the four arcs below are what re-open them.
//
// # This is the chart with the most slides in the set, and the redistribution is the widest
//
// Eight `slide` notes — more than any other chart — and in v3 the type does not exist. §7 says the
// slots are redistributed rather than deleted, and this chart spends them on **flicks**: all eight
// become flick gestures on their own lanes at their own instants, so the demanding vocabulary the tier
// is named for survives the retirement instead of being quietly replaced by taps:
//
//   bar 9  beat 1  `lowerRight`, outward  → a flick     bar 10 beat 3  `upperRight`, inward → a flick
//   bar 13 beat 1  `right`,      outward  → a flick     bar 14 beat 3  `lowerRight`, inward → a flick
//   bar 17 beat 1  `upperRight`, outward  → a flick     bar 18 beat 3  `right`,      inward → a flick
//   bar 21 beat 1  `lowerRight`, outward  → a flick     bar 22 beat 3  `upperRight`, inward → a flick
//
// The four **arc heads** come from the other side of the ledger: each is a slot v2 played as a tap
// (bars 8:0, 13:0, 18:0 and 24:0), so they cost no note either. The split is net zero —
// 164 taps / 4 holds / 20 flicks / 8 slides / 3 breaks becomes 160 taps / 4 holds / 28 flicks /
// 4 arcs / 3 breaks, and **199 notes either way**.
//
// The count is preserved on purpose: `session.test.ts`'s two real-chart runs pin **199**, this chart
// is the one `chart.test.ts`'s restored block names, and `budget.test.ts` requires it to be *among*
// the charts reaching the nominal 420 ms peak of 4. Every note time below is the instant v2 played,
// so all three stay true without any of them being edited.
//
// # Four arcs, and the kinds are forced rather than chosen
//
// The opening set is the four corners (decision 9), so `left` and `right` are closed at 0 ms and
// reachable only by an authored opening arc. After the opening set each side has two open lanes and
// one closed, so arcs one and two **must** be openings; after them no side has a closed lane, so arcs
// three and four **must** be closings. Any legal four-arc sequence is exactly two openings and two
// closings:
//
//   bar 8  beat 0 → bar 8  beat 3   `upperLeft`  → `left`        opening   11429 → 12500 ms  (1071 ms)
//   bar 13 beat 0 → bar 13 beat 3   `upperRight` → `right`       opening   18571 → 19643 ms  (1072 ms)
//   bar 18 beat 0 → bar 18 beat 3   `upperLeft`  → `lowerLeft`   closing   25714 → 26786 ms  (1072 ms)
//   bar 24 beat 0 → bar 24 beat 3   `upperRight` → `lowerRight`  closing   34286 → 35357 ms  (1071 ms)
//
// The two closings hand back the **corner** lanes rather than the two the openings added — the choice
// this file takes on the plan's open question 1 — so `left` and `right` stay open through the outro
// rather than folding its last twenty-odd notes. `left` carries 27 notes and `right` 22, so both are
// lanes the chart plays rather than gestures it performs and forgets.
//
// # Each arc's spacing, measured head to tail
//
// `LANE_CHANGE_MIN_SPACING_BARS` is 4, measured from the earlier arc's *end* to the later arc's head:
//
//   bar 13's head 18571 − bar 8's settle  12500 =  6071 ms = **4.25 bars** ✓
//   bar 18's head 25714 − bar 13's settle 19643 =  6071 ms = **4.25 bars** ✓
//   bar 24's head 34286 − bar 18's settle 26786 =  7500 ms = **5.25 bars** ✓
//
// **All four arcs fit on downbeats before the break, unlike Bloom and Pixel, because Neon's A+B is
// twenty bars rather than sixteen.** The first head is bar 8 and the last is bar 24, inside the last
// full-grid sixteenth bar of the section before the BREAK — so this chart's fourth arc needs neither a
// returned bar nor an off-downbeat head, and it is the only Expert of the four that can say so. The
// three gaps measure 4.25 / 4.25 / 5.25 bars.
//
// # The new lanes are played inside their real windows
//
// An opened lane is routable only once its arc settles and a note routes at `arrival − travelMs`, so
// the first playable instant is `settle + 1454` (16000 / 11 at the default note speed):
//
//   `left`  opens at 12500; playable from 13955 ms; first note bar 10 beat 0.5 at 14464 ms ✓
//   `right` opens at 19643; playable from 21098 ms; first note bar 15 beat 3 at 22500 ms ✓
//
// A closing lane is in flux from `head − 1454` = 24259 ms (bar 18), and `upperLeft`'s last note before
// that is bar 16's 23571 ms, which spawns at 22116 ✓. `upperRight`'s last note is bar 22's 32321 ms,
// spawning at 30866 — before the fourth arc's flux window opens at 32831, so the close is visible
// rather than a surprise at the last bar.
//
// # The holds: one bar each, and each one is a lane re-spacing
//
// v2's holds were **one beat** (357 ms) on the downbeat of bars 11, 15, 19 and 23 — far below §4.1's
// half-a-bar floor of 713 ms at this tempo. Each is now **one bar** (1428–1429 ms), on a downbeat,
// ending on the next bar's downbeat:
//
//   bar 11 beat 0 → bar 12 beat 0   1429 ms   `left`
//   bar 15 beat 0 → bar 16 beat 0   1428 ms   `upperLeft`
//   bar 19 beat 0 → bar 20 beat 0   1428 ms   `lowerLeft`
//   bar 22 beat 0 → bar 23 beat 0   1428 ms   `lowerLeft`
//
// Lengthening a hold is a **lane re-spacing, not a field edit** (the phase plan's risk 1): a hold
// occupies its lane until `timeMs + durationMs` and the gap is measured from that end, so the notes
// behind each hold in its own lane had to move. Two of the four holds land on `left` and `upperLeft`,
// which are the arc lanes — the bar-11 hold is on the lane the first arc opens, which is why `left`'s
// first note after that arc settles is a hold rather than a tap. **No hold overlaps a gesture**: the
// holds sit on bars 11, 15, 19 and 22, the arcs on bars 8, 13, 18 and 24, and the hold at bar 22 ends
// two bars before the fourth arc's flux window opens. `sim` therefore reads 1, which
// `budget.test.ts` asserts for all sixteen charts.
//
// # Milestone 4: how the 124 hand pairs were cleared, and why Expert takes no exception
//
// **The decision: no Expert exception** — the per-hand floor is **180 ms** here and on all four Experts.
//
// **The measurement.** 124 pairs over 179 notes (20 inside a sustain on its side, 9 in the settle
// margin, 95 hand-rate), worst **−1250 ms**; the right hand carried **56.8 %** of the notes with a
// **179 ms** median same-side gap, already below the floor. After: **0 pairs**, per-hand minimum
// **237 ms**. `supply.mjs` reports **+65 spare attack instants** (264 achievable against 199 notes at
// 180 ms), so the floor was affordable here too.
//
// **Why not, and what it would hide.** Re-siding does least at Expert and re-timing the most while
// Expert is where the supply is most generous; a tier-shaped hole would sit where the charts are
// densest; and a uniform rule stays a rule rather than a budget. The property the phase does **not**
// fix — Expert's 86–107 ms same-side pairs becoming ≥ 180 ms rather than 0, with medians still
// demanding (**357 ms** a hand after) — is what keeps the tier a tier.
//
// **Balance, which no gate measures.** Left/right share **42.3 % / 56.8 % → 50.0 % / 50.0 %**, medians
// 535/179 → **357/357 ms**. This is the chart the plan's risk 4 was written about: it was right-heavy
// with a sub-floor right median, and a mechanical assignment makes that worse. The sides come from the
// two-hand programme that minimises `|left − right|` first, with arcs pinned to their authored side;
// 0 notes folded before and after.
//
// **Which lever cleared them, and what it cost.** Unlike Bloom, re-seating the sustains was not enough:
// this chart also carries **bare** sub-floor triplets — `0.5 / 0.75 / 1.0` spanning **178–179 ms**, three
// attack instants inside one floor — which no lane assignment can two-colour. So all eight sustains
// were cut to **half a bar (714 ms)** and re-seated off their bar's triplet, which released the slots
// the triplet could not use, and **44 notes were re-timed onto instants the re-timing freed** (155 of
// the original 199 instants kept), with 72 re-laned. Count, type census (160 tap / 28 flick / 4 arc /
// 4 hold / 3 break) and span 8571–51071 ms are unchanged. **The cost, recorded rather than hidden:**
// notes on a strong transient fell **74 % → 54 %**, because the spare instants this chart has are in the
// sparse break and outro bars, which sit on weaker voices. No band gates that number; this header is
// where it can be read.
//
// **The demanding-gesture ceiling was measured and is slack — 16.1 %, the highest of the four, against
// 60 %** — 3.7× under the cap.
//
// # What this chart measures (Expert's band, `budget.mjs#BUDGETS`)
//
//   199 notes, 4.682 notes/s over its own span, peak 13 in any 2 s, min same-lane gap 267 ms,
//   per-hand gap 237 ms, max 1 concurrent, holds 2.0 %, taps 80.4 %, laneChange 2.01 %,
//   demanding 16.1 %, 3 breaks, 54 % of notes on a strong transient, first note 8571 ms, lanes 4,
//   4 arcs (2 open, 2 close), offsetMs 0, level 15.
//
// Those are `npm run charts:check -- --chart neon-skyline.expert`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   199 notes / 4.682 s⁻¹ inside 4.2–5.0 ✓     peak 13/2 s    inside ≤ 18 ✓
//   minGap 267 ms         inside ≥ 180 ✓       hold 2.0 %     inside ≤ 25 % ✓
//   tap 80.4 %            inside ≥ 35 % ✓      laneChange 2.01 % inside 1.4–2.8 % ✓
//   demanding 16.1 %      inside ≤ 60 % ✓      break 3        inside 3–6 ✓
//   first 8571 ms         inside ≥ 3000 ✓      arcs 4         LANE_POLICY.expert ✓
//   hand 237 ms           inside ≥ 180 ✓       handFindings 0 (was 124) ✓
//   spacing ≥ 4.50 bars   inside ≥ 4 ✓
//
// **The demanding ceiling does not bind here either, and that is worth stating because this is the
// chart with the most demanding gestures in the set.** Eight retired slides kept as flicks, twenty v2
// flicks and four arcs is 32 of 199 notes — **16.1 %** against a ceiling of 60 %, the highest measured
// share of the four Experts and still 3.7× under the cap. The constraint that actually shapes this
// chart is the four-corner opening set and the 12.75-bar ladder, not the ceiling.
//
// **The 420 ms burst peak is 4 and this chart must stay among the charts that reach it**, which
// `budget.test.ts` asserts by filename. Milestone 4 re-timed 44 notes, so it is now a **measured**
// property rather than one preserved by construction — and it holds (nominal peak **4**), as does the
// pessimistic bound the same test pins at **7** on `pixel-heart.expert`.

/**
 * The chart's own header.
 *
 * `level: 15` is `project-description.md` §3.3's Neon Skyline Expert medallion and equals
 * `handoff.ts#SONG_LEVELS['neon-skyline'].expert` — `charts:check` asserts that equality. No
 * `levelSuffix` at level 15; only `13+` and `12+` carry one.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'neon-skyline',
  difficulty: 'expert',
  level: 15,
};

/**
 * The opening lane set: the four corners, as ids — §7's set on every tier (decision 9).
 *
 * In `LANE_ORDER` order, which is what the expander normalises to (D7). `left` and `right` are not
 * here: the fifth and sixth lanes are reachable only through the two opening arcs at bars 8 and 13,
 * and the two closings at bars 18 and 24 hand back `upperLeft` and `upperRight`.
 */
export const lanes = ['upperLeft', 'upperRight', 'lowerLeft', 'lowerRight'];

/**
 * The notes, in time order. A (bars 6–13), B (14–25), BREAK (26–31), OUTRO (32–35).
 *
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and on a
 * `laneChange`, and `toLane` on a `laneChange`. The nine slots a bar are v2's own
 * (`0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5` on bars 6–15, plus the sixteenth pair `2.75`/`3.25` on
 * bars 6–15 and `3.75` on 16–25); every note time in this file is the instant v2 played, and only the
 * lane, the type and the four holds' spans moved. The header above names where each of those is forced.
 */
export const notes = [
  // bar 6
  { bar: 6, beatInBar: 0, lane: "upperLeft", type: "tap" },
  { bar: 6, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 6, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 6, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 6, beatInBar: 2, lane: "upperLeft", type: "flick" },
  { bar: 6, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 6, beatInBar: 3, lane: "upperLeft", type: "tap" },
  { bar: 6, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 7
  { bar: 7, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 7, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 7, beatInBar: 1, lane: "upperRight", type: "tap" },
  { bar: 7, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 7, beatInBar: 2, lane: "upperRight", type: "flick" },
  { bar: 7, beatInBar: 2.5, lane: "lowerLeft", type: "tap" },
  { bar: 7, beatInBar: 3, lane: "upperRight", type: "tap" },
  { bar: 7, beatInBar: 3.5, lane: "lowerLeft", type: "tap" },

  // bar 8
  { bar: 8, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 8, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 8, beatInBar: 1, lane: "upperLeft", type: "laneChange", endBar: 8, endBeat: 3, toLane: "left" },
  { bar: 8, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 8, beatInBar: 2.75, lane: "lowerRight", type: "tap" },
  { bar: 8, beatInBar: 3.5, lane: "upperRight", type: "tap" },

  // bar 9
  { bar: 9, beatInBar: 0, lane: "upperLeft", type: "tap" },
  { bar: 9, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 9, beatInBar: 1, lane: "lowerLeft", type: "flick" },
  { bar: 9, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 9, beatInBar: 2, lane: "upperLeft", type: "flick" },
  { bar: 9, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 9, beatInBar: 3, lane: "upperLeft", type: "tap" },
  { bar: 9, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 10
  { bar: 10, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 10, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 10, beatInBar: 1, lane: "upperRight", type: "tap" },
  { bar: 10, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 10, beatInBar: 2, lane: "upperRight", type: "flick" },
  { bar: 10, beatInBar: 2.5, lane: "left", type: "tap" },
  { bar: 10, beatInBar: 3, lane: "upperRight", type: "flick" },
  { bar: 10, beatInBar: 3.5, lane: "lowerLeft", type: "tap" },

  // bar 11
  { bar: 11, beatInBar: 0, lane: "upperRight", type: "tap" },
  { bar: 11, beatInBar: 0.75, lane: "upperLeft", type: "tap" },
  { bar: 11, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 11, beatInBar: 1.5, lane: "lowerLeft", type: "flick" },
  { bar: 11, beatInBar: 2, lane: "upperRight", type: "hold", endBar: 12, endBeat: 0 },
  { bar: 11, beatInBar: 2.5, lane: "upperLeft", type: "tap" },
  { bar: 11, beatInBar: 3.25, lane: "lowerLeft", type: "tap" },

  // bar 12
  { bar: 12, beatInBar: 0, lane: "upperLeft", type: "tap" },
  { bar: 12, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 12, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 12, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 12, beatInBar: 2, lane: "left", type: "flick" },
  { bar: 12, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 12, beatInBar: 3.25, lane: "lowerLeft", type: "tap" },
  { bar: 12, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 13
  { bar: 13, beatInBar: 0, lane: "left", type: "tap" },
  { bar: 13, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 13, beatInBar: 1, lane: "upperRight", type: "laneChange", endBar: 13, endBeat: 3, toLane: "right" },
  { bar: 13, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 13, beatInBar: 2.75, lane: "lowerLeft", type: "tap" },
  { bar: 13, beatInBar: 3.5, lane: "upperLeft", type: "tap" },

  // bar 14
  { bar: 14, beatInBar: 0, lane: "right", type: "tap" },
  { bar: 14, beatInBar: 0.75, lane: "upperLeft", type: "tap" },
  { bar: 14, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 14, beatInBar: 1.5, lane: "upperLeft", type: "tap" },
  { bar: 14, beatInBar: 2, lane: "lowerRight", type: "flick" },
  { bar: 14, beatInBar: 2.5, lane: "upperLeft", type: "tap" },
  { bar: 14, beatInBar: 3, lane: "lowerRight", type: "flick" },
  { bar: 14, beatInBar: 3.5, lane: "upperLeft", type: "tap" },

  // bar 15
  { bar: 15, beatInBar: 0, lane: "upperRight", type: "tap" },
  { bar: 15, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 15, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 15, beatInBar: 1.5, lane: "right", type: "flick" },
  { bar: 15, beatInBar: 2, lane: "upperLeft", type: "hold", endBar: 16, endBeat: 0 },
  { bar: 15, beatInBar: 2.75, lane: "right", type: "tap" },
  { bar: 15, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 16
  { bar: 16, beatInBar: 0.75, lane: "lowerRight", type: "tap" },
  { bar: 16, beatInBar: 1, lane: "left", type: "tap" },
  { bar: 16, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 16, beatInBar: 2, lane: "upperLeft", type: "flick" },
  { bar: 16, beatInBar: 2.5, lane: "right", type: "tap" },
  { bar: 16, beatInBar: 3, lane: "upperLeft", type: "tap" },
  { bar: 16, beatInBar: 3.5, lane: "right", type: "tap" },

  // bar 17
  { bar: 17, beatInBar: 0, lane: "left", type: "tap" },
  { bar: 17, beatInBar: 0.75, lane: "left", type: "tap" },
  { bar: 17, beatInBar: 1, lane: "upperRight", type: "flick" },
  { bar: 17, beatInBar: 1.5, lane: "left", type: "tap" },
  { bar: 17, beatInBar: 2, lane: "lowerRight", type: "flick" },
  { bar: 17, beatInBar: 2.5, lane: "upperLeft", type: "tap" },
  { bar: 17, beatInBar: 3, lane: "lowerRight", type: "tap" },
  { bar: 17, beatInBar: 3.5, lane: "upperLeft", type: "tap" },

  // bar 18
  { bar: 18, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 18, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 18, beatInBar: 1, lane: "upperLeft", type: "laneChange", endBar: 18, endBeat: 3, toLane: "lowerLeft" },
  { bar: 18, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 18, beatInBar: 2.5, lane: "right", type: "flick" },
  { bar: 18, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 19
  { bar: 19, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 19, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 19, beatInBar: 1, lane: "right", type: "tap" },
  { bar: 19, beatInBar: 1.5, lane: "left", type: "flick" },
  { bar: 19, beatInBar: 2, lane: "lowerRight", type: "hold", endBar: 20, endBeat: 0 },
  { bar: 19, beatInBar: 2.75, lane: "lowerLeft", type: "tap" },
  { bar: 19, beatInBar: 3.75, lane: "left", type: "tap" },

  // bar 20
  { bar: 20, beatInBar: 0.75, lane: "right", type: "tap" },
  { bar: 20, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 20, beatInBar: 1.5, lane: "right", type: "tap" },
  { bar: 20, beatInBar: 2, lane: "lowerLeft", type: "flick" },
  { bar: 20, beatInBar: 2.5, lane: "right", type: "tap" },
  { bar: 20, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 20, beatInBar: 3.5, lane: "upperRight", type: "tap" },

  // bar 21
  { bar: 21, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 21, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 21, beatInBar: 1, lane: "lowerRight", type: "flick" },
  { bar: 21, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 21, beatInBar: 2, lane: "right", type: "flick" },
  { bar: 21, beatInBar: 2.5, lane: "lowerLeft", type: "tap" },
  { bar: 21, beatInBar: 3, lane: "right", type: "tap" },
  { bar: 21, beatInBar: 3.5, lane: "lowerLeft", type: "tap" },

  // bar 22
  { bar: 22, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 22, beatInBar: 0.75, lane: "lowerRight", type: "tap" },
  { bar: 22, beatInBar: 1, lane: "left", type: "tap" },
  { bar: 22, beatInBar: 1.5, lane: "right", type: "flick" },
  { bar: 22, beatInBar: 2, lane: "lowerLeft", type: "hold", endBar: 23, endBeat: 0 },
  { bar: 22, beatInBar: 2.5, lane: "upperRight", type: "tap" },
  { bar: 22, beatInBar: 3.25, lane: "right", type: "tap" },

  // bar 23
  { bar: 23, beatInBar: 0, lane: "right", type: "tap" },
  { bar: 23, beatInBar: 0.75, lane: "right", type: "tap" },
  { bar: 23, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 23, beatInBar: 1.5, lane: "right", type: "tap" },
  { bar: 23, beatInBar: 2, lane: "lowerLeft", type: "flick" },
  { bar: 23, beatInBar: 2.5, lane: "right", type: "tap" },
  { bar: 23, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 23, beatInBar: 3.25, lane: "upperRight", type: "tap" },
  { bar: 23, beatInBar: 3.75, lane: "left", type: "tap" },

  // bar 24
  { bar: 24, beatInBar: 0, lane: "right", type: "tap" },
  { bar: 24, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 24, beatInBar: 1, lane: "upperRight", type: "laneChange", endBar: 24, endBeat: 3, toLane: "lowerRight" },
  { bar: 24, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 24, beatInBar: 2.75, lane: "left", type: "tap" },
  { bar: 24, beatInBar: 3.5, lane: "lowerLeft", type: "tap" },

  // bar 25
  { bar: 25, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 25, beatInBar: 0.75, lane: "lowerRight", type: "tap" },
  { bar: 25, beatInBar: 1, lane: "left", type: "tap" },
  { bar: 25, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 25, beatInBar: 2, lane: "lowerLeft", type: "flick" },
  { bar: 25, beatInBar: 2.5, lane: "right", type: "tap" },
  { bar: 25, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 25, beatInBar: 3.5, lane: "right", type: "tap" },
  { bar: 25, beatInBar: 3.75, lane: "lowerLeft", type: "tap" },

  // bar 26, a break marker
  { bar: 26, beatInBar: 0, lane: "upperLeft", type: "break" },
  { bar: 26, beatInBar: 0.5, lane: "lowerRight", type: "tap" },
  { bar: 26, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 26, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 26, beatInBar: 2, lane: "lowerLeft", type: "flick" },
  { bar: 26, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 26, beatInBar: 3, lane: "left", type: "tap" },
  { bar: 26, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 27
  { bar: 27, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 27, beatInBar: 0.5, lane: "lowerRight", type: "tap" },
  { bar: 27, beatInBar: 1, lane: "lowerLeft", type: "flick" },
  { bar: 27, beatInBar: 1.5, lane: "right", type: "tap" },
  { bar: 27, beatInBar: 2, lane: "lowerLeft", type: "flick" },
  { bar: 27, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 27, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 27, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 28, a break marker
  { bar: 28, beatInBar: 0, lane: "upperLeft", type: "break" },
  { bar: 28, beatInBar: 0.5, lane: "lowerLeft", type: "tap" },
  { bar: 28, beatInBar: 1, lane: "right", type: "tap" },
  { bar: 28, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 28, beatInBar: 2, lane: "lowerRight", type: "tap" },
  { bar: 28, beatInBar: 2.5, lane: "lowerLeft", type: "tap" },
  { bar: 28, beatInBar: 3, lane: "right", type: "flick" },
  { bar: 28, beatInBar: 3.5, lane: "left", type: "tap" },

  // bar 29
  { bar: 29, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 29, beatInBar: 0.5, lane: "left", type: "tap" },
  { bar: 29, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 29, beatInBar: 1.5, lane: "left", type: "tap" },
  { bar: 29, beatInBar: 2, lane: "right", type: "tap" },
  { bar: 29, beatInBar: 2.5, lane: "lowerLeft", type: "flick" },
  { bar: 29, beatInBar: 3, lane: "lowerRight", type: "tap" },
  { bar: 29, beatInBar: 3.5, lane: "lowerLeft", type: "tap" },

  // bar 30, a break marker
  { bar: 30, beatInBar: 0, lane: "upperLeft", type: "break" },
  { bar: 30, beatInBar: 0.5, lane: "left", type: "flick" },
  { bar: 30, beatInBar: 1, lane: "right", type: "tap" },

  // bar 32
  { bar: 32, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 32, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 32, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 32, beatInBar: 3, lane: "lowerRight", type: "tap" },

  // bar 33
  { bar: 33, beatInBar: 0, lane: "left", type: "tap" },
  { bar: 33, beatInBar: 1, lane: "right", type: "tap" },
  { bar: 33, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 33, beatInBar: 3, lane: "lowerRight", type: "tap" },

  // bar 34
  { bar: 34, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 34, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 34, beatInBar: 2, lane: "left", type: "tap" },
  { bar: 34, beatInBar: 3, lane: "right", type: "tap" },

  // bar 35
  { bar: 35, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 35, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 35, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 35, beatInBar: 3, lane: "lowerRight", type: "tap" },
];

/** The one export the expander reads. */
export const schedule = { header, lanes, notes };
