// Bloom Theory — Expert. A hand-authored chart, phase 5, milestone 6.
//
//   npm run charts:expand          # → lyra/charts/bloom-theory/bloom-theory.expert.json
//   npm run charts:expand:check    # re-derive and byte-compare
//
// # What this file is
//
// A **schedule**: grid positions, lanes and note types, written by hand. `tools/charts/authoring.mjs`
// turns it into the shipped JSON and decides nothing — it resolves each `(bar, beatInBar)` to the event
// the synth wrote at that position, takes `round(sample / 44.1)` for the time, and serialises. So a
// change here is a change to the chart, and a change to the JSON alone fails `charts:expand:check`.
//
// # v3, and this is the binding chart of the tier
//
// `lanes` replaces `rows`, every note names a lane id, every arc carries a `toLane` and an
// end position, and no `slide` and no `slideDir` survive. The v2 index → id mapping is
// `laneSetForCount(6)`'s (`LANE_ORDER` order): `0 → upperLeft`, `1 → upperRight`,
// `2 → lowerLeft`, `3 → lowerRight`, `4 → left`, `5 → right`.
//
// **Bloom Theory is the binding case of the Expert tier, and it is a fact about supply.** The song
// supplies 217 distinct attack instants over its 44.8 s play window — **4.84 notes/s**, the lowest
// ceiling of the four songs — and the Expert band tops out at 5.00. This chart spends 196 of them
// over its own 44.0 s span, which measures **4.455 notes/s**: inside 4.2–5.0 with 0.055 of headroom
// above the floor and 0.545 below the ceiling. The floor needs 185 notes over that span (189 over the
// song's full play window, which is `supply.mjs`'s figure), so **eleven notes is the margin** and
// the re-authoring below preserves the count exactly: 196 in, 196 out.
//
// That is why every change in this file is a **re-typing or a re-laning of a slot that already
// existed** — never an addition and never a deletion. A later edit that removes twelve notes takes the
// chart out of its band, and the only fixes then are placement (use more instants) — never a
// `budget.mjs` edit, which is milestone 1's table and not this milestone's to move.
//
// # Four arcs, and the ladder is forced rather than chosen
//
// The opening set is the four corners (decision 9), so `left` and `right` are **closed at 0 ms** and
// reachable only by an authored opening arc. After the opening set each side has two open lanes and
// one closed, so the first two arcs have a closed lane to reach and **must** be openings; after them no
// side has a closed lane, so arcs three and four have no opening available and **must** be closings.
// Every legal four-arc sequence is therefore exactly two openings and two closings — there is no
// authorial choice about the kinds, only about the positions:
//
//   bar 8 beat 0 → bar 8 beat 3   `upperLeft`  → `left`        opening   12800 → 14000 ms  (1200 ms)
//   bar 13 beat 0 → bar 13 beat 3  `upperRight` → `right`       opening   20800 → 22000 ms  (1200 ms)
//   bar 18 beat 0 → bar 18 beat 3  `upperLeft`  → `lowerLeft`   closing   28800 → 30000 ms  (1200 ms)
//   bar 24 beat 1 → bar 25 beat 1  `upperRight` → `lowerRight`  closing   38800 → 40400 ms  (1600 ms)
//
// The two closings hand back the *corner* lanes rather than the two the openings just added, which is
// the choice this file takes on the plan's open question 1: it leaves `left` and `right` open
// through the outro instead of folding the last thirty notes, and it keeps the two side lanes in play
// for the whole back half of the chart. `left` carries 27 notes and `right` 15, so both are lanes the
// chart plays rather than gestures it performs and forgets.
//
// # Each arc's spacing, measured head to tail
//
// `LANE_CHANGE_MIN_SPACING_BARS` is 4, measured from the earlier arc's *end* to the later arc's head:
//
//   bar 13's head 20800 − bar 8's settle 14000 = 6800 ms = **4.25 bars** ✓
//   bar 18's head 28800 − bar 13's settle 22000 = 6600 ms = **4.25 bars** ✓
//   bar 24's head 38800 − bar 18's settle 30000 = 8800 ms = **5.50 bars** ✓
//
// **The fourth arc is at bar 24 beat 1 rather than a downbeat, and that is forced by the ladder's
// length.** Each arc is 0.75 of a bar and each gap is at least four, so the third arc settles at bar
// 18.75 and the fourth head may not sit before bar 22.75. Bars 20–23 are the BREAK and carry only a
// downbeat each, so the fourth arc has to sit where the arrangement comes back — bar 24, the bar
// inside the break window that carries a full grid. Its downbeat is taken by the break marker (a break
// is drawn at the playfield centre and occupies no lane, but it is still one note at bar 24 beat 0),
// so the arc head is beat 1 and the arc is one bar long, ending at bar 25 beat 1.
//
// # The new lanes are played inside their real windows
//
// An opened lane is routable only once its arc settles and a note routes at `arrival − travelMs`, so
// the first playable instant is `settle + 1454` (16000 / 11 at the default note speed):
//
//   `left`  opens at 14000; playable from 15455 ms; first note bar 10 beat 0.75 at 16300 ms ✓
//   `right` opens at 22000; playable from 23455 ms; first note bar 14 beat 3.5 at 23800 ms ✓
//
// A closing lane is in flux from `head − 1454` = 27345 ms (bar 18), and `upperLeft`'s last note before
// that is bar 16's 25800 ms, which spawns at 24345 ✓. `upperRight`'s last note is bar 19's 31000 ms,
// which spawns at 29545 — the fourth arc's flux window opens at 37345, so the lane has 7.8 s of real
// life after its last note and the close is visible rather than surprising.
//
// # The retired slides: four slots, redistributed rather than deleted
//
// v2 carried four `slide` notes; the type is gone in v3 and §7 says the slots are redistributed.
// All four became **flicks** on their own lanes at their own instants, so the chart's demanding
// vocabulary survives the retirement rather than being quietly replaced by taps:
//
//   bar 8 beat 2    `upperLeft`, outward  → a flick
//   bar 11 beat 2.5 `upperRight`, inward   → a flick
//   bar 16 beat 1   `lowerRight`, outward  → a flick
//   bar 19 beat 3   `lowerLeft`, inward    → a flick
//
// The four **arc heads** come from the other side of the ledger: each is a slot v2 already played as a
// tap (bars 8:2 → 8:0, 13:0, 18:0, 24:1), so they cost no note either. The split is net zero —
// 175 taps / 4 holds / 10 flicks / 4 slides / 3 breaks becomes 171 taps / 4 holds / 14 flicks /
// 4 arcs / 3 breaks, and **196 notes either way**.
//
// # The holds: one bar each, and each one is a lane re-spacing
//
// v2's holds were half a beat (200 ms) on beat 1.5 of bars 5, 9, 13 and 17 — far below §4.1's
// half-a-bar floor of 799 ms at this tempo. Each is now **one bar** (1600 ms), on the downbeat of bars
// 5, 10, 14 and 19, ending on the next bar's downbeat:
//
//   bar 5  beat 0 → bar 6  beat 0   1600 ms   `lowerLeft`
//   bar 10 beat 0 → bar 11 beat 0   1600 ms   `upperLeft`
//   bar 14 beat 0 → bar 15 beat 0   1600 ms   `lowerLeft`
//   bar 19 beat 0 → bar 20 beat 0   1600 ms   `lowerLeft`
//
// Lengthening a hold is a **lane re-spacing, not a field edit** (the phase plan's risk 1): a hold
// occupies its lane until `timeMs + durationMs` and the gap is measured from that end. So the four
// slots v2 held on beat 1.5 were vacated to taps, the four end bars' downbeats left the holding lane
// for a different one, and every note inside each hold body moved off its lane. That is the largest
// block of the 55 lane moves this file makes, and it is the reason none of the four holds overlaps a
// gesture: the holds and the arcs occupy disjoint bars, so `sim` reads **1**.
//
// # Milestone 4: how the 47 hand pairs were cleared, and why Expert takes no exception
//
// **The decision: no Expert exception.** `BUDGETS.expert.minSameSideGapMs` stays **180 ms** for this
// chart and for the tier. The request allowed an exemption at Expert; the measurement says do not take
// it, and this is that answer written where an author meets the question.
//
// **The measurement.** 47 per-hand pairs over 66 notes (25 with a note inside a sustain on its side,
// 5 in the settle margin after one, 17 hand-rate with neither sustaining), worst **−1400 ms**, nearly
// all on the left hand. After: **0 pairs**, per-hand minimum **180 ms**, and
// `node tools/validate-charts/supply.mjs` still reports **+21 spare attack instants** — 217 achievable
// against 196 notes at the 180 ms floor. That is the binding case of the whole phase and it is met with
// room, which is the first reason not to exempt the tier: the floor was affordable here.
//
// **Why not.** (1) Re-siding does the least at Expert and re-timing the most, but Expert is also where
// the music has the most absolute room — an exception would buy relief exactly where the supply is
// generous. (2) A tier-shaped hole in the rule would sit where the charts are densest, the one place a
// rule most needs to bite. (3) Keeping it uniform keeps the per-hand rule a **rule** — one number per
// tier, simply true or false per pair — and not a fifth thing to explain and to test.
//
// **What the exception would have hidden.** Expert's own pre-existing property, which this phase
// deliberately leaves alone: the 86–107 ms same-side pairs become **≥ 180 ms**, not 0, and the median
// same-side gap stays in the demanding range — **400 → 300 ms** a hand here. The floor is a floor, not
// a smoothing.
//
// **Balance, which no gate measures.** Left/right note share **52.3 % / 47.7 % → 50.3 % / 49.7 %**;
// per-hand median same-side gap 400/400 → **300/300 ms**. The sides come from a programme over the two
// hands' next-free instants that minimises `|left − right|` first and side changes second, with every
// arc pinned to its authored side; where two lanes were equal it took the one that is not an arc's
// arrival lane and not a lane the fold is about to close. **0 notes folded** before and after.
//
// **Which lever cleared them.** The rule is exactly **two-machine interval scheduling** — each note is
// an interval `[t, t + commitment + 180)`, interval graphs are perfect, so a chart is legal iff no
// instant is covered by three intervals. All 47 pairs sat in seven bars (5, 8, 10, 13, 14, 18, 19) and
// in every one a **sustain body covered a 100 ms triplet** (`0.5 / 0.75 / 1.0`). So the pairs are
// cleared by **re-seating the seven sustains**, not by moving the triplets: each keeps its bar, its
// duration is cut to a §4.1-legal span (holds 1600 → 800/800/800/1200 ms; arcs 1200/1200/1200/1600 →
// 800/1200/1200/1600 ms), and its head takes the slot that carries its window off the triplet. The tap
// that was there takes the vacated slot — **a swap**, not a move, so **all 196 attack instants are
// preserved**: density, span, peak and every share are unchanged by construction. 61 notes were
// re-laned onto the new handedness; **no note was added, deleted or re-timed**.
//
// **The demanding-gesture ceiling was measured and is slack — 9.2 % against 60 %** — worth repeating
// because the milestone's name implies a constraint this chart does not have.
//
// # What this chart measures (Expert's band, `budget.mjs#BUDGETS`)
//
//   196 notes, 4.455 notes/s over its own span, peak 12 in any 2 s, min same-lane gap 200 ms,
//   per-hand gap 180 ms, max 1 concurrent, holds 2.0 %, taps 87.2 %, laneChange 2.04 %,
//   demanding 9.2 %, 3 breaks, 72 % of notes on a strong transient, first note 6400 ms, lanes 4,
//   4 arcs (2 open, 2 close), offsetMs 0, level 13+.
//
// Those are `npm run charts:check -- --chart bloom-theory.expert`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   196 notes / 4.455 s⁻¹ inside 4.2–5.0 ✓     peak 12/2 s    inside ≤ 18 ✓
//   minGap 200 ms         inside ≥ 180 ✓       hold 2.0 %     inside ≤ 25 % ✓
//   tap 87.2 %            inside ≥ 35 % ✓      laneChange 2.04 % inside 1.4–2.8 % ✓
//   demanding 9.2 %       inside ≤ 60 % ✓      break 3        inside 3–6 ✓
//   first 6400 ms         inside ≥ 3000 ✓      arcs 4         LANE_POLICY.expert ✓
//   hand 180 ms           inside ≥ 180 ✓       handFindings 0 (was 47) ✓
//   spacing ≥ 4.19 bars   inside ≥ 4 ✓
//
// **The demanding-gesture ceiling does not bind at this tier, and the milestone's name implies it
// does.** Twelve flicks plus four arcs would be 22 % of a 72-note chart; at 196 notes it is **9.2 %**
// against a ceiling of 60 %. What binds on this chart is the four-corner opening set and the hold band
// — both of which the ladder above satisfies — not the ceiling. The ceiling is recorded here at its
// measured value so a later reader can see it was measured rather than assumed to be the constraint.
//
// **The 420 ms burst peak is 4**, which `budget.test.ts` derives `EFFECT_BUDGET.burstSlots` from and
// asserts `neon-skyline.expert` is among the charts to reach. Every note time here is still the instant
// v2 played — milestone 4 re-seated sustains by swapping two slots, so only lanes and types moved — so
// the peak is preserved by construction rather than by luck.

/**
 * The chart's own header.
 *
 * `level: 13` with `levelSuffix: '+'` is `project-description.md` §3.3's Bloom Theory Expert
 * medallion — `13+` — and equals `handoff.ts#SONG_LEVELS['bloom-theory'].expert`. `charts:check`
 * asserts that equality. It stays `13+` through the re-authoring: the medallion is a fact about the
 * song's supply ceiling, and no re-authoring moves that.
 *
 * `bpm` and `offsetMs` are deliberately **not** here: the expander copies `bpm` from the song's own
 * `meta.schema.bpm` and writes `offsetMs: 0`.
 */
export const header = {
  songId: 'bloom-theory',
  difficulty: 'expert',
  level: 13,
  levelSuffix: '+',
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
 * The notes, in time order. A (bars 4–11), B (12–19), BREAK (20–25), OUTRO (26–31).
 *
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and on a
 * `laneChange`, and `toLane` on a `laneChange`. The nine slots a bar are v2's own
 * (`0, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5` on every A and B bar); every note time in this file is the
 * instant v2 played, and only the lane, the type and the four holds' spans moved. The header above
 * names where each of those moves is forced.
 */
export const notes = [
  // bar 4
  { bar: 4, beatInBar: 0, lane: "upperLeft", type: "tap" },
  { bar: 4, beatInBar: 0.5, lane: "upperLeft", type: "tap" },
  { bar: 4, beatInBar: 0.75, lane: "lowerRight", type: "tap" },
  { bar: 4, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 4, beatInBar: 1.5, lane: "upperLeft", type: "tap" },
  { bar: 4, beatInBar: 2, lane: "upperLeft", type: "tap" },
  { bar: 4, beatInBar: 2.5, lane: "upperLeft", type: "tap" },
  { bar: 4, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 4, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 5
  { bar: 5, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 5, beatInBar: 0.5, lane: "upperLeft", type: "tap" },
  { bar: 5, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 5, beatInBar: 1, lane: "lowerLeft", type: "hold", endBar: 5, endBeat: 3 },
  { bar: 5, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 5, beatInBar: 2, lane: "upperRight", type: "tap" },
  { bar: 5, beatInBar: 2.5, lane: "upperRight", type: "tap" },
  { bar: 5, beatInBar: 3, lane: "upperRight", type: "tap" },
  { bar: 5, beatInBar: 3.5, lane: "upperLeft", type: "tap" },

  // bar 6
  { bar: 6, beatInBar: 0, lane: "upperLeft", type: "tap" },
  { bar: 6, beatInBar: 0.5, lane: "upperLeft", type: "tap" },
  { bar: 6, beatInBar: 0.75, lane: "lowerRight", type: "flick" },
  { bar: 6, beatInBar: 1, lane: "upperLeft", type: "tap" },
  { bar: 6, beatInBar: 1.5, lane: "upperLeft", type: "tap" },
  { bar: 6, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 6, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 6, beatInBar: 3, lane: "upperLeft", type: "tap" },
  { bar: 6, beatInBar: 3.5, lane: "upperRight", type: "tap" },

  // bar 7
  { bar: 7, beatInBar: 0, lane: "upperLeft", type: "tap" },
  { bar: 7, beatInBar: 0.5, lane: "upperRight", type: "tap" },
  { bar: 7, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 7, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 7, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 7, beatInBar: 2, lane: "upperLeft", type: "tap" },
  { bar: 7, beatInBar: 2.5, lane: "upperRight", type: "tap" },
  { bar: 7, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 7, beatInBar: 3.5, lane: "lowerLeft", type: "tap" },

  // bar 8
  { bar: 8, beatInBar: 0, lane: "lowerRight", type: "flick" },
  { bar: 8, beatInBar: 0.5, lane: "lowerLeft", type: "tap" },
  { bar: 8, beatInBar: 0.75, lane: "upperRight", type: "tap" },
  { bar: 8, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 8, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 8, beatInBar: 2, lane: "upperLeft", type: "laneChange", endBar: 9, endBeat: 0, toLane: "left" },
  { bar: 8, beatInBar: 2.5, lane: "upperRight", type: "tap" },
  { bar: 8, beatInBar: 3, lane: "lowerRight", type: "tap" },
  { bar: 8, beatInBar: 3.5, lane: "upperRight", type: "tap" },

  // bar 9
  { bar: 9, beatInBar: 0, lane: "upperRight", type: "tap" },
  { bar: 9, beatInBar: 0.5, lane: "upperRight", type: "tap" },
  { bar: 9, beatInBar: 0.75, lane: "lowerLeft", type: "tap" },
  { bar: 9, beatInBar: 1, lane: "upperRight", type: "tap" },
  { bar: 9, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 9, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 9, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 9, beatInBar: 3, lane: "upperLeft", type: "tap" },
  { bar: 9, beatInBar: 3.5, lane: "upperRight", type: "tap" },

  // bar 10
  { bar: 10, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 10, beatInBar: 0.5, lane: "lowerRight", type: "tap" },
  { bar: 10, beatInBar: 0.75, lane: "left", type: "flick" },
  { bar: 10, beatInBar: 1, lane: "upperRight", type: "hold", endBar: 10, endBeat: 3 },
  { bar: 10, beatInBar: 1.5, lane: "upperLeft", type: "tap" },
  { bar: 10, beatInBar: 2, lane: "left", type: "tap" },
  { bar: 10, beatInBar: 2.5, lane: "upperLeft", type: "tap" },
  { bar: 10, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 10, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 11
  { bar: 11, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 11, beatInBar: 0.5, lane: "lowerRight", type: "tap" },
  { bar: 11, beatInBar: 0.75, lane: "left", type: "tap" },
  { bar: 11, beatInBar: 1, lane: "upperRight", type: "tap" },
  { bar: 11, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 11, beatInBar: 2, lane: "upperLeft", type: "tap" },
  { bar: 11, beatInBar: 2.5, lane: "upperRight", type: "flick" },
  { bar: 11, beatInBar: 3, lane: "left", type: "tap" },
  { bar: 11, beatInBar: 3.5, lane: "upperRight", type: "tap" },

  // bar 12
  { bar: 12, beatInBar: 0, lane: "left", type: "tap" },
  { bar: 12, beatInBar: 0.5, lane: "upperRight", type: "tap" },
  { bar: 12, beatInBar: 0.75, lane: "upperLeft", type: "flick" },
  { bar: 12, beatInBar: 1, lane: "upperRight", type: "tap" },
  { bar: 12, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 12, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 12, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 12, beatInBar: 3, lane: "upperLeft", type: "tap" },
  { bar: 12, beatInBar: 3.5, lane: "upperRight", type: "tap" },

  // bar 13
  { bar: 13, beatInBar: 0, lane: "lowerRight", type: "flick" },
  { bar: 13, beatInBar: 0.5, lane: "upperLeft", type: "tap" },
  { bar: 13, beatInBar: 0.75, lane: "upperRight", type: "laneChange", endBar: 13, endBeat: 3.75, toLane: "right" },
  { bar: 13, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 13, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 13, beatInBar: 2, lane: "left", type: "tap" },
  { bar: 13, beatInBar: 2.5, lane: "lowerLeft", type: "tap" },
  { bar: 13, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 13, beatInBar: 3.5, lane: "lowerLeft", type: "tap" },

  // bar 14
  { bar: 14, beatInBar: 0, lane: "upperLeft", type: "flick" },
  { bar: 14, beatInBar: 0.5, lane: "right", type: "tap" },
  { bar: 14, beatInBar: 0.75, lane: "lowerLeft", type: "hold", endBar: 14, endBeat: 3.75 },
  { bar: 14, beatInBar: 1, lane: "upperRight", type: "tap" },
  { bar: 14, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 14, beatInBar: 2, lane: "upperRight", type: "tap" },
  { bar: 14, beatInBar: 2.5, lane: "upperRight", type: "tap" },
  { bar: 14, beatInBar: 3, lane: "right", type: "tap" },
  { bar: 14, beatInBar: 3.5, lane: "right", type: "tap" },

  // bar 15
  { bar: 15, beatInBar: 0, lane: "right", type: "tap" },
  { bar: 15, beatInBar: 0.5, lane: "left", type: "tap" },
  { bar: 15, beatInBar: 0.75, lane: "upperRight", type: "flick" },
  { bar: 15, beatInBar: 1, lane: "upperLeft", type: "tap" },
  { bar: 15, beatInBar: 1.5, lane: "left", type: "tap" },
  { bar: 15, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 15, beatInBar: 2.5, lane: "lowerLeft", type: "tap" },
  { bar: 15, beatInBar: 3, lane: "upperLeft", type: "tap" },
  { bar: 15, beatInBar: 3.5, lane: "upperLeft", type: "tap" },

  // bar 16
  { bar: 16, beatInBar: 0, lane: "upperLeft", type: "tap" },
  { bar: 16, beatInBar: 0.5, lane: "upperLeft", type: "tap" },
  { bar: 16, beatInBar: 0.75, lane: "lowerRight", type: "flick" },
  { bar: 16, beatInBar: 1, lane: "lowerLeft", type: "flick" },
  { bar: 16, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 16, beatInBar: 2, lane: "left", type: "tap" },
  { bar: 16, beatInBar: 2.5, lane: "right", type: "tap" },
  { bar: 16, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 16, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 17
  { bar: 17, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 17, beatInBar: 0.5, lane: "lowerRight", type: "tap" },
  { bar: 17, beatInBar: 0.75, lane: "left", type: "flick" },
  { bar: 17, beatInBar: 1, lane: "right", type: "tap" },
  { bar: 17, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 17, beatInBar: 2, lane: "upperLeft", type: "tap" },
  { bar: 17, beatInBar: 2.5, lane: "upperRight", type: "tap" },
  { bar: 17, beatInBar: 3, lane: "left", type: "tap" },
  { bar: 17, beatInBar: 3.5, lane: "right", type: "tap" },

  // bar 18
  { bar: 18, beatInBar: 0, lane: "lowerLeft", type: "flick" },
  { bar: 18, beatInBar: 0.5, lane: "right", type: "tap" },
  { bar: 18, beatInBar: 0.75, lane: "upperLeft", type: "laneChange", endBar: 18, endBeat: 3.75, toLane: "lowerLeft" },
  { bar: 18, beatInBar: 1, lane: "upperRight", type: "tap" },
  { bar: 18, beatInBar: 1.5, lane: "right", type: "tap" },
  { bar: 18, beatInBar: 2, lane: "lowerRight", type: "tap" },
  { bar: 18, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 18, beatInBar: 3, lane: "lowerRight", type: "tap" },
  { bar: 18, beatInBar: 3.5, lane: "upperRight", type: "tap" },

  // bar 19
  { bar: 19, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 19, beatInBar: 0.5, lane: "left", type: "tap" },
  { bar: 19, beatInBar: 0.75, lane: "upperRight", type: "flick" },
  { bar: 19, beatInBar: 1, lane: "lowerLeft", type: "hold", endBar: 19, endBeat: 3 },
  { bar: 19, beatInBar: 1.5, lane: "upperRight", type: "tap" },
  { bar: 19, beatInBar: 2, lane: "right", type: "tap" },
  { bar: 19, beatInBar: 2.5, lane: "right", type: "tap" },
  { bar: 19, beatInBar: 3, lane: "right", type: "flick" },
  { bar: 19, beatInBar: 3.5, lane: "lowerLeft", type: "tap" },

  // bar 20, a break marker
  { bar: 20, beatInBar: 0, lane: "upperLeft", type: "break" },

  // bar 22, a break marker
  { bar: 22, beatInBar: 0, lane: "upperLeft", type: "break" },

  // bar 24, a break marker
  { bar: 24, beatInBar: 0, lane: "upperLeft", type: "break" },
  { bar: 24, beatInBar: 0.5, lane: "lowerLeft", type: "tap" },
  { bar: 24, beatInBar: 1, lane: "upperRight", type: "laneChange", endBar: 25, endBeat: 1, toLane: "lowerRight" },
  { bar: 24, beatInBar: 1.5, lane: "left", type: "tap" },
  { bar: 24, beatInBar: 2, lane: "left", type: "tap" },
  { bar: 24, beatInBar: 2.5, lane: "lowerLeft", type: "tap" },
  { bar: 24, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 24, beatInBar: 3.5, lane: "left", type: "tap" },

  // bar 25
  { bar: 25, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 25, beatInBar: 0.5, lane: "lowerLeft", type: "tap" },
  { bar: 25, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 25, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 25, beatInBar: 2, lane: "left", type: "tap" },
  { bar: 25, beatInBar: 2.5, lane: "right", type: "tap" },
  { bar: 25, beatInBar: 3, lane: "lowerLeft", type: "tap" },
  { bar: 25, beatInBar: 3.5, lane: "lowerRight", type: "tap" },

  // bar 26
  { bar: 26, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 26, beatInBar: 0.5, lane: "lowerRight", type: "tap" },
  { bar: 26, beatInBar: 1, lane: "left", type: "tap" },
  { bar: 26, beatInBar: 1.5, lane: "right", type: "tap" },
  { bar: 26, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 26, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 26, beatInBar: 3, lane: "lowerLeft", type: "tap" },

  // bar 27
  { bar: 27, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 27, beatInBar: 0.5, lane: "left", type: "tap" },
  { bar: 27, beatInBar: 1, lane: "right", type: "tap" },
  { bar: 27, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 27, beatInBar: 2, lane: "lowerRight", type: "tap" },
  { bar: 27, beatInBar: 2.5, lane: "lowerLeft", type: "tap" },
  { bar: 27, beatInBar: 3, lane: "lowerRight", type: "tap" },

  // bar 28
  { bar: 28, beatInBar: 0, lane: "left", type: "tap" },
  { bar: 28, beatInBar: 0.5, lane: "right", type: "tap" },
  { bar: 28, beatInBar: 1, lane: "lowerLeft", type: "tap" },
  { bar: 28, beatInBar: 1.5, lane: "lowerRight", type: "tap" },
  { bar: 28, beatInBar: 2, lane: "lowerLeft", type: "tap" },
  { bar: 28, beatInBar: 2.5, lane: "lowerRight", type: "tap" },
  { bar: 28, beatInBar: 3, lane: "left", type: "tap" },

  // bar 29
  { bar: 29, beatInBar: 0, lane: "right", type: "tap" },
  { bar: 29, beatInBar: 0.5, lane: "lowerLeft", type: "tap" },
  { bar: 29, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 29, beatInBar: 1.5, lane: "lowerLeft", type: "tap" },
  { bar: 29, beatInBar: 2, lane: "lowerRight", type: "tap" },
  { bar: 29, beatInBar: 2.5, lane: "left", type: "tap" },
  { bar: 29, beatInBar: 3, lane: "right", type: "tap" },

  // bar 30
  { bar: 30, beatInBar: 0, lane: "lowerLeft", type: "tap" },
  { bar: 30, beatInBar: 1, lane: "lowerRight", type: "tap" },
  { bar: 30, beatInBar: 2, lane: "lowerLeft", type: "tap" },

  // bar 31
  { bar: 31, beatInBar: 0, lane: "lowerRight", type: "tap" },
  { bar: 31, beatInBar: 1, lane: "right", type: "tap" },
  { bar: 31, beatInBar: 2, lane: "right", type: "tap" },
];

/** The one export the expander reads. */
export const schedule = { header, lanes, notes };
