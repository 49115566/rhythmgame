// Pixel Heart — Expert. A hand-authored chart, phase 5, milestone 7.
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
// # The shape, and why it is this shape
//
// Level **12+** — the game's lowest Expert medallion — and the same vocabulary as its three siblings:
// a dense slot figure over A and B, a lane rotation three bars long that walks all six lanes every bar,
// inward flicks on the accent, slides on the phrase markers, holds on four phrase-end bars, three break
// markers and a thinned outro. Two numbers are this song's own: the figure takes **eleven** slots a bar
// rather than the nine the other three use, because at 140 BPM a bar is the longest in the game and nine
// slots would fall under the floor; and the holds are half a beat rather than one, because eleven slots
// leave no slot-adjacent room for a longer sustain.
//
// **Eleven slots, because the slowest grid needs them to clear Expert's floor.** At 140 BPM a bar is
// 1714 ms — the longest of the four songs — so the same density costs more slots a bar here than
// anywhere else. Sixteen bars of A and B at eleven slots is 176 notes, plus three breaks and fourteen
// outro notes: **193 notes at 4.79 notes/s**, inside Expert's 4.2–5.0 band. The neighbours are measured
// by re-expanding this chart with one slot added or removed per A and B bar: **nine slots measures 161
// notes at 4.00 notes/s — below the 4.2 floor** — ten measures 177 at 4.39, and twelve measures 209 at
// 5.19, over the 5.0 ceiling. So eleven is the widest figure this song allows and nine is too thin; ten
// is legal but leaves the chart on the band's bottom edge, which is Bloom Theory's job, not this
// song's.
//
// # The same-lane gap tightens from Hard's 321 ms to 214 ms, and 214 ms is the floor the tempo allows
//
// At 140 BPM a beat is 428.57 ms, so the grid quantises the gap upwards:
//
//   0.25 beat = 107 ms — illegal
//   0.5  beat = 214 ms — the smallest legal same-lane gap on this song
//
// Hard's chart sits at 321 ms (0.75 of a beat), so this chart **does** fall with the tier — 321 → 214,
// a 107 ms tightening, and the largest step any of the four songs can show. The rotation is built so
// that every bar's only 0.5-beat same-lane pair is slots 0 and 0.5 on the bar's opening lane, and every
// other same-lane recurrence is at least 1.25 beats (536 ms):
//
//   v1 = 0 1 0 2 3 4 5 1 2 3 4   (lane 0 at beats 0 and 0.5 → 214 ms; lane 1 at 0.25 and 1.75; lane 3 at 1 and 2.5)
//   v2 = 2 3 2 4 5 0 1 3 4 5 0   (v1 shifted two lanes — lane 2 at beats 0 and 0.5 → 214 ms)
//   v3 = 4 5 4 0 1 2 3 5 0 1 2   (v1 shifted four lanes — lane 4 at beats 0 and 0.5 → 214 ms)
//
// Eleven slots over six lanes means some lane is used twice in every bar by pigeonhole; putting that
// second use immediately after the first is what keeps the chart on the tempo's floor instead of idling
// three quarters of a beat above it, and it is the one place the figure is deliberately tight.
//
// # The three places care is needed, all measured
//
// **The holds are half a beat, on beat 3 of four phrase-end bars** (7, 11, 15 and 19), ending on 3.5.
// A hold occupies its lane until `timeMs + durationMs` and the gap is measured from that end, so a
// slot-10 hold — the bar's last use of its lane — is the placement that cannot ring into the next note in
// that lane. The measured gaps from each hold's end to the next note in its lane are **536, 536, 536 and
// 8786 ms** (1.25, 1.25, 1.25 and 20.5 beats), the last being bar 19's at the end of section B. A
// **one-beat** hold is what makes those first three tight rather than comfortable: it would consume a
// whole beat of the 1.25 and leave 0.25 of a beat, **107 ms — below Expert's 180 ms floor**. That is why
// this chart's holds are half a beat where the other three Expert charts hold for a whole one, and the
// trade is the eleven-slot figure: it leaves no slot-adjacent room for a longer sustain anywhere.
//
// **The BREAK is only four bars (20–23) and supplies 11 attack instants.** Bars 20–22 carry a single
// downbeat each, so the three markers sit at **bars 20, 22 and 23** — not 24, because **bar 24's
// downbeat is 41143 ms, past `breakSection.endMs` 41142.857**, while bar 23's 39429 ms is inside. That
// is the same measured choice `pixel-heart.easy.mjs`, `.normal.mjs` and `.hard.mjs` already record, and
// three breaks is the bottom of Expert's 3–6 band: this section could not supply six.
//
// **Bars 26 and 27 stop at beat 2**, and the outro is split for it: **bars 24–25 at beats `0, 1, 2, 3`**
// and **bars 26–27 at beats `0, 1, 2`**. A four-slot figure carried through all four bars would be
// refused by the expander with "that bar's beats are 0, 0.25, … 2".
//
// # What this chart measures (Expert's band, `budget.mjs#BUDGETS`)
//
//   193 notes, 4.79 notes/s over its own span, peak 14 in any 2 s, min same-lane gap 214 ms,
//   max 1 concurrent, holds 2 %, taps 85 %, slides+flicks 11 %, 3 breaks, first note 6857 ms,
//   rows 6 constant, offsetMs 0, level 12+.
//
// Those are `npm run charts:check -- --chart pixel-heart.expert`'s own numbers, pasted rather than
// predicted. The chart file is the record; this is a reading of it.
//
//   193 notes / 4.79 s⁻¹  inside 4.2–5.0 ✓      peak 14/2 s    inside ≤ 18 ✓
//   minGap 214 ms         inside ≥ 180 ✓        hold 2 %       inside ≤ 25 % ✓
//   tap 85 %              inside ≥ 35 % ✓       slide+flick 11 % inside ≤ 45 % ✓
//   break 3               inside 3–6 ✓          first 6857 ms  inside ≥ 3000 ✓
//
// **The Hard→Expert step this chart exists to show**, measured off the same report:
//   density   hard 3.60/s  <  expert 4.79/s ✓
//   minGap    hard 321 ms  >  expert 214 ms ✓
//
// **The row timeline is constant, at six.** `budget.mjs#ROW_POLICY.expert` is `constant: false`, which
// makes a timeline *allowed* rather than required. Lanes 4 and 5 are in the figure from bar 4, so there
// is no widening to gate them behind, and a missed swipe is a fold — a second difficulty axis on top of
// the densest figure this song has. Hard is the tier that exercises the mechanic, moving 4 → 5 → 6;
// Expert spends its budget on density instead, and a constant timeline has no fold cost to report.

/**
 * The chart's own header.
 *
 * `level: 12` with `levelSuffix: '+'` is `project-description.md` §3.3's Pixel Heart Expert medallion —
 * `12+` — and equals `handoff.ts#SONG_LEVELS['pixel-heart'].expert`. It is the **second** committed chart
 * to carry a suffix (Bloom Theory Expert's `13+` is the first), and `charts:check` asserts the pair
 * formats to the table's string.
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
 * The row timeline: six rows, constant.
 *
 * One change at the song's own downbeat (`timeMs: 0`), which `chart.ts#parseRows` accepts and
 * `session.start` seeds as claimed — so this chart never asks for a swipe. See the header for why Expert
 * takes the constant option the policy allows.
 */
export const rows = [{ bar: 0, beatInBar: 0, count: 6 }];

/**
 * The notes, in time order.
 *
 * Grouped by section so the shape is legible: A (bars 4–11), B (12–19), BREAK (20–23), OUTRO (24–27).
 * Every entry is `{bar, beatInBar, lane, type}`, plus `endBar`/`endBeat` on a hold and `slideDir` on a
 * slide. The eleven slots are `0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3`; the lane rotation
 * cycles `v1, v2, v3` from bar 4 (see the header for the three rows and the 214 ms pair in each).
 */
export const notes = [
  // bar 4 — v1, section A opens
  { bar: 4, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 4, beatInBar: 0.25, lane: 1, type: 'tap' },
  { bar: 4, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 4, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 4, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 4, beatInBar: 1.25, lane: 4, type: 'tap' },
  { bar: 4, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 4, beatInBar: 1.75, lane: 1, type: 'tap' },
  { bar: 4, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 4, beatInBar: 2.5, lane: 3, type: 'flick' },
  { bar: 4, beatInBar: 3, lane: 4, type: 'tap' },

  // bar 5 — v2
  { bar: 5, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 5, beatInBar: 0.25, lane: 3, type: 'tap' },
  { bar: 5, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 5, beatInBar: 0.75, lane: 4, type: 'tap' },
  { bar: 5, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 5, beatInBar: 1.25, lane: 0, type: 'tap' },
  { bar: 5, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 5, beatInBar: 1.75, lane: 3, type: 'tap' },
  { bar: 5, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 5, beatInBar: 2.5, lane: 5, type: 'flick' },
  { bar: 5, beatInBar: 3, lane: 0, type: 'tap' },

  // bar 6 — v3
  { bar: 6, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 6, beatInBar: 0.25, lane: 5, type: 'tap' },
  { bar: 6, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 6, beatInBar: 0.75, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 1, lane: 1, type: 'slide', slideDir: 'inward' },
  { bar: 6, beatInBar: 1.25, lane: 2, type: 'tap' },
  { bar: 6, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 6, beatInBar: 1.75, lane: 5, type: 'tap' },
  { bar: 6, beatInBar: 2, lane: 0, type: 'tap' },
  { bar: 6, beatInBar: 2.5, lane: 1, type: 'flick' },
  { bar: 6, beatInBar: 3, lane: 2, type: 'tap' },

  // bar 7 — v1
  { bar: 7, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 7, beatInBar: 0.25, lane: 1, type: 'tap' },
  { bar: 7, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 7, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 7, beatInBar: 1.25, lane: 4, type: 'tap' },
  { bar: 7, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 7, beatInBar: 1.75, lane: 1, type: 'tap' },
  { bar: 7, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 7, beatInBar: 2.5, lane: 3, type: 'flick' },
  { bar: 7, beatInBar: 3, lane: 4, type: 'hold', endBar: 7, endBeat: 3.5 },

  // bar 8 — v2
  { bar: 8, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 8, beatInBar: 0.25, lane: 3, type: 'tap' },
  { bar: 8, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 8, beatInBar: 0.75, lane: 4, type: 'tap' },
  { bar: 8, beatInBar: 1, lane: 5, type: 'slide', slideDir: 'outward' },
  { bar: 8, beatInBar: 1.25, lane: 0, type: 'tap' },
  { bar: 8, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 8, beatInBar: 1.75, lane: 3, type: 'tap' },
  { bar: 8, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 8, beatInBar: 2.5, lane: 5, type: 'flick' },
  { bar: 8, beatInBar: 3, lane: 0, type: 'tap' },

  // bar 9 — v3
  { bar: 9, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 9, beatInBar: 0.25, lane: 5, type: 'tap' },
  { bar: 9, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 9, beatInBar: 0.75, lane: 0, type: 'tap' },
  { bar: 9, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 9, beatInBar: 1.25, lane: 2, type: 'tap' },
  { bar: 9, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 9, beatInBar: 1.75, lane: 5, type: 'tap' },
  { bar: 9, beatInBar: 2, lane: 0, type: 'tap' },
  { bar: 9, beatInBar: 2.5, lane: 1, type: 'flick' },
  { bar: 9, beatInBar: 3, lane: 2, type: 'tap' },

  // bar 10 — v1
  { bar: 10, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 0.25, lane: 1, type: 'tap' },
  { bar: 10, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 10, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 10, beatInBar: 1, lane: 3, type: 'slide', slideDir: 'outward' },
  { bar: 10, beatInBar: 1.25, lane: 4, type: 'tap' },
  { bar: 10, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 10, beatInBar: 1.75, lane: 1, type: 'tap' },
  { bar: 10, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 10, beatInBar: 2.5, lane: 3, type: 'flick' },
  { bar: 10, beatInBar: 3, lane: 4, type: 'tap' },

  // bar 11 — v2
  { bar: 11, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 11, beatInBar: 0.25, lane: 3, type: 'tap' },
  { bar: 11, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 11, beatInBar: 0.75, lane: 4, type: 'tap' },
  { bar: 11, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 11, beatInBar: 1.25, lane: 0, type: 'tap' },
  { bar: 11, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 11, beatInBar: 1.75, lane: 3, type: 'tap' },
  { bar: 11, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 11, beatInBar: 2.5, lane: 5, type: 'flick' },
  { bar: 11, beatInBar: 3, lane: 0, type: 'hold', endBar: 11, endBeat: 3.5 },

  // bar 12 — v3
  { bar: 12, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 12, beatInBar: 0.25, lane: 5, type: 'tap' },
  { bar: 12, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 12, beatInBar: 0.75, lane: 0, type: 'tap' },
  { bar: 12, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 12, beatInBar: 1.25, lane: 2, type: 'tap' },
  { bar: 12, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 12, beatInBar: 1.75, lane: 5, type: 'tap' },
  { bar: 12, beatInBar: 2, lane: 0, type: 'tap' },
  { bar: 12, beatInBar: 2.5, lane: 1, type: 'flick' },
  { bar: 12, beatInBar: 3, lane: 2, type: 'tap' },

  // bar 13 — v1
  { bar: 13, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 13, beatInBar: 0.25, lane: 1, type: 'tap' },
  { bar: 13, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 13, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 13, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 13, beatInBar: 1.25, lane: 4, type: 'tap' },
  { bar: 13, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 13, beatInBar: 1.75, lane: 1, type: 'tap' },
  { bar: 13, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 13, beatInBar: 2.5, lane: 3, type: 'flick' },
  { bar: 13, beatInBar: 3, lane: 4, type: 'tap' },

  // bar 14 — v2
  { bar: 14, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 14, beatInBar: 0.25, lane: 3, type: 'tap' },
  { bar: 14, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 14, beatInBar: 0.75, lane: 4, type: 'tap' },
  { bar: 14, beatInBar: 1, lane: 5, type: 'slide', slideDir: 'inward' },
  { bar: 14, beatInBar: 1.25, lane: 0, type: 'tap' },
  { bar: 14, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 14, beatInBar: 1.75, lane: 3, type: 'tap' },
  { bar: 14, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 14, beatInBar: 2.5, lane: 5, type: 'flick' },
  { bar: 14, beatInBar: 3, lane: 0, type: 'tap' },

  // bar 15 — v3
  { bar: 15, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 15, beatInBar: 0.25, lane: 5, type: 'tap' },
  { bar: 15, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 15, beatInBar: 0.75, lane: 0, type: 'tap' },
  { bar: 15, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 15, beatInBar: 1.25, lane: 2, type: 'tap' },
  { bar: 15, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 15, beatInBar: 1.75, lane: 5, type: 'tap' },
  { bar: 15, beatInBar: 2, lane: 0, type: 'tap' },
  { bar: 15, beatInBar: 2.5, lane: 1, type: 'flick' },
  { bar: 15, beatInBar: 3, lane: 2, type: 'hold', endBar: 15, endBeat: 3.5 },

  // bar 16 — v1
  { bar: 16, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 16, beatInBar: 0.25, lane: 1, type: 'tap' },
  { bar: 16, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 16, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 16, beatInBar: 1, lane: 3, type: 'slide', slideDir: 'outward' },
  { bar: 16, beatInBar: 1.25, lane: 4, type: 'tap' },
  { bar: 16, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 16, beatInBar: 1.75, lane: 1, type: 'tap' },
  { bar: 16, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 16, beatInBar: 2.5, lane: 3, type: 'flick' },
  { bar: 16, beatInBar: 3, lane: 4, type: 'tap' },

  // bar 17 — v2
  { bar: 17, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 17, beatInBar: 0.25, lane: 3, type: 'tap' },
  { bar: 17, beatInBar: 0.5, lane: 2, type: 'tap' },
  { bar: 17, beatInBar: 0.75, lane: 4, type: 'tap' },
  { bar: 17, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 17, beatInBar: 1.25, lane: 0, type: 'tap' },
  { bar: 17, beatInBar: 1.5, lane: 1, type: 'tap' },
  { bar: 17, beatInBar: 1.75, lane: 3, type: 'tap' },
  { bar: 17, beatInBar: 2, lane: 4, type: 'tap' },
  { bar: 17, beatInBar: 2.5, lane: 5, type: 'flick' },
  { bar: 17, beatInBar: 3, lane: 0, type: 'tap' },

  // bar 18 — v3
  { bar: 18, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 18, beatInBar: 0.25, lane: 5, type: 'tap' },
  { bar: 18, beatInBar: 0.5, lane: 4, type: 'tap' },
  { bar: 18, beatInBar: 0.75, lane: 0, type: 'tap' },
  { bar: 18, beatInBar: 1, lane: 1, type: 'slide', slideDir: 'outward' },
  { bar: 18, beatInBar: 1.25, lane: 2, type: 'tap' },
  { bar: 18, beatInBar: 1.5, lane: 3, type: 'tap' },
  { bar: 18, beatInBar: 1.75, lane: 5, type: 'tap' },
  { bar: 18, beatInBar: 2, lane: 0, type: 'tap' },
  { bar: 18, beatInBar: 2.5, lane: 1, type: 'flick' },
  { bar: 18, beatInBar: 3, lane: 2, type: 'tap' },

  // bar 19 — v1
  { bar: 19, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 19, beatInBar: 0.25, lane: 1, type: 'tap' },
  { bar: 19, beatInBar: 0.5, lane: 0, type: 'tap' },
  { bar: 19, beatInBar: 0.75, lane: 2, type: 'tap' },
  { bar: 19, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 19, beatInBar: 1.25, lane: 4, type: 'tap' },
  { bar: 19, beatInBar: 1.5, lane: 5, type: 'tap' },
  { bar: 19, beatInBar: 1.75, lane: 1, type: 'tap' },
  { bar: 19, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 19, beatInBar: 2.5, lane: 3, type: 'flick' },
  { bar: 19, beatInBar: 3, lane: 4, type: 'hold', endBar: 19, endBeat: 3.5 },

  // bar 20 — the three break markers, one every other bar on the downbeat
  { bar: 20, beatInBar: 0, lane: 0, type: 'break' },

  // bar 22
  { bar: 22, beatInBar: 0, lane: 0, type: 'break' },

  // bar 23 — bar 23 rather than 24: bar 24's downbeat is past `breakSection.endMs`
  { bar: 23, beatInBar: 0, lane: 0, type: 'break' },

  // bar 24 — the outro, four slots on bars 24–25 and three on 26–27
  { bar: 24, beatInBar: 0, lane: 0, type: 'tap' },
  { bar: 24, beatInBar: 1, lane: 1, type: 'tap' },
  { bar: 24, beatInBar: 2, lane: 2, type: 'tap' },
  { bar: 24, beatInBar: 3, lane: 3, type: 'tap' },

  // bar 25
  { bar: 25, beatInBar: 0, lane: 4, type: 'tap' },
  { bar: 25, beatInBar: 1, lane: 5, type: 'tap' },
  { bar: 25, beatInBar: 2, lane: 0, type: 'tap' },
  { bar: 25, beatInBar: 3, lane: 1, type: 'tap' },

  // bar 26
  { bar: 26, beatInBar: 0, lane: 2, type: 'tap' },
  { bar: 26, beatInBar: 1, lane: 3, type: 'tap' },
  { bar: 26, beatInBar: 2, lane: 4, type: 'tap' },

  // bar 27
  { bar: 27, beatInBar: 0, lane: 5, type: 'tap' },
  { bar: 27, beatInBar: 1, lane: 0, type: 'tap' },
  { bar: 27, beatInBar: 2, lane: 1, type: 'tap' },
];

/** The one export the expander reads. */
export const schedule = { header, rows, notes };
