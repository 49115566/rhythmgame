# The chart format

A chart is the authored record of *which fingers go where, when* — the file that turns a generated
song into a playable level. Sixteen of them ship (four songs × four difficulties), each hand-authored
as data, and `lyra/src/game/chart.ts#parseChart` is the one function that decides whether a given file
is one.

This document states the format field by field, the **grid rule** that fixes a note's time, the
difficulty budgets with the measurement they were checked against, and the per-song facts an author
needs in front of them. It is a specification, not a tutorial: where it says "must", `parseChart`
throws, and where it says "should", `charts:check` reports.

**Status at the end of phase 5.** All sixteen charts exist and `npm run charts:check` passes every
rule on all of them (§10). The two sections that need the authored charts are now written rather than
owed: **§10** is the report as run at phase close, with the plain gate and the decoded-audio
cross-check pasted verbatim and dated; **§11** is the play session, and it was **not run** — no device
and no first-time tester were available — so it records a stated absence in
`gameplay-tuning.md`'s vocabulary rather than a verdict nobody produced. Two findings came out of the
gate run and each is recorded where it belongs rather than smoothed over: the audio cross-check fails
on one chart for a **detector-band** reason diagnosed in §10.3, and the per-song tier ordering reports
two **ties** on the same-lane-gap axis, described in §10.4. Where the approved phase plan predicted a
number that the measurement contradicted, §8 states the correction as a correction.

Everything below was measured from the committed `meta.json` / `events.json` in this worktree unless
it says otherwise, and every table that is a measurement can be re-derived:
`node tools/validate-charts/supply.mjs`.

---

## 1. What a chart is, and what it is not

A chart is a **JSON file** at `lyra/charts/<song>/<song>.<difficulty>.json`, naming its song, its
difficulty, its medallion level and its note list. It is *not* generated from the song's event list:
`project-description.md` §3.4 requires the sixteen charts to be "hand-authored as data (JSON), not
algorithmically dumped", and the reason is audible. A rule over the event list produces a chart that
plays every transient, which is the same density at every tier and no difficulty curve at all — and
its lane choice carries no authorial intent about which finger moves.

The authoring source is a hand-written schedule (`tools/charts/schedules/<song>.<difficulty>.mjs`,
milestone 3) and the expander is a **formatter that decides nothing** — it resolves a grid position
to the song's own event and serialises. Every choice about which beats carry notes, in which lane, as
which type lives in the schedule, in a file a person can read in one sitting.

All sixteen charts are hand-authored and all sixteen are validated: `charts:check` reads every
directory under `lyra/charts/`, with no skip list. There used to be a seventeenth directory — phase 3's
generated placeholder, excluded from the validator while it stood in as the fold measurement's oracle
(§5.3) — and phase 5 milestone 8 deleted it along with the generator that wrote it. Every `charts:`
script the build has now validates authored work.

---

## 2. The JSON, field by field

```jsonc
{
  "schemaVersion": 2,
  "songId": "neon-skyline",         // one of lyra/src/assets/types.ts#SONG_IDS
  "difficulty": "expert",           // one of DIFFICULTY_IDS
  "level": 15,                      // the medallion's number, positive
  "levelSuffix": "+",               // optional; a 13+ is level 13 with suffix "+"
  "bpm": 168,                       // the song's tempo, positive
  "offsetMs": 0,                    // must be 0 — see §4.6
  "rows": [                         // required, may be []
    { "timeMs": 0, "count": 6 }
  ],
  "notes": [                        // required, non-empty, strictly increasing in file order
    { "timeMs": 8571, "lane": 0, "type": "tap" },
    { "timeMs": 8750, "lane": 2, "type": "hold", "durationMs": 1231 },
    { "timeMs": 12250, "lane": 3, "type": "slide", "slideDir": "outward" },
    { "timeMs": 15750, "lane": 5, "type": "flick" },
    { "timeMs": 37143, "lane": 0, "type": "break" }
  ]
}
```

### `notes` — the five types

| `type` | Extra field | Gesture |
|---|---|---|
| `tap` | — | touch the target |
| `hold` | `durationMs` (> 0) | touch and keep the finger down for the duration |
| `slide` | `slideDir` (`"outward"` \| `"inward"`) | drag along the lane's axis |
| `flick` | — | flick; the motion axis is the **negation** of the lane's outward direction |
| `break` | — | a break-phase note, drawn at the playfield centre |

`durationMs` appears **only** on a `hold` and `slideDir` **only** on a `slide`. That is enforced from
both ends — a missing one on the right type and a present one on the wrong type are both errors —
because a hold record edited down to a tap without deleting `durationMs` is exactly the copy-paste
mistake a permissive reader would play as a tap nobody meant to write.

A `slideDir` of `"outward"` is the lane's own direction and is the default reading; `"inward"` negates
it. Neither is a flick: a flick's axis is always inward (`judgement.ts`, `wireframe-mapping.md`), and
that deviation is recorded there rather than here.

### The two warts

**`lane` is required on every note, including `break`, and is ignored for `break`.** A break is drawn
at `PLAYFIELD_CENTRE` and never travels a lane. The field is still authored because a rectangular
record is what makes the validator's table one row per field rather than a per-type field matrix; a
break's lane must be an integer but any integer passes.

**`rows` is required and may be empty.** Empty means "the default count, always" — the whole
phase-3/4 behaviour, six lanes. It is required rather than optional so that a missing key is a typo
the format catches instead of a chart that quietly plays six lanes forever. A non-empty timeline must
**open at `timeMs: 0`**, be **strictly increasing**, and **never repeat a count** (a change to the
count the song is already in has no direction to swipe, so it could only ever be missed).

### `level` and `levelSuffix`

The medallion's number on §3.3's 1–16+ scale, not the tier. `13+` is `level: 13, levelSuffix: "+"`.
`handoff.ts#SONG_LEVELS` currently holds the table and is the fallback for a pair with no chart;
`charts:check` asserts a chart's level equals it, so §3.3 stays a *checked* fact rather than a table
two files disagree about.

### Key order and formatting

Every file is 2-space indented with a trailing newline, and `rows` sits before `notes`. The order is a
property of the expander's serialiser, not of `JSON.stringify`'s insertion order, because
`authoring.mjs --check` compares the committed file byte for byte with what it re-derives — the same
byte-compare idiom `assets:check` applies to the committed art.

---

## 3. The grid rule: a note's time comes from an event, never from arithmetic

This is the format's load-bearing rule and the one an author can silently get wrong.

**A schedule entry names a `(bar, beatInBar)` position. The expander finds the event the synth wrote
at that position, and the note's `timeMs` is `round(sample / 44.1)`.** That is the whole rule.

Why not compute the time: `samplesPerBeat = 44100 × 60 / BPM`, and for 174 BPM it is
**15,206.8966** — not an integer (`asset-pipeline.md` §6; `overclock.meta.json` records
`samplesPerBeatIsInteger: false` rather than hiding it). The synth advances by an **integer sample
accumulator**, so beat *n* is at `round(n × samplesPerBeat)`.

The measured consequence, on the committed files:

| Song | BPM | `samplesPerBeat` | Cumulative-float `acc += beatMs` drift | Tempo rounded to integer samples first | Integer-ms disagreement, float grid vs sample grid |
|---|---|---|---|---|---|
| Neon Skyline | 168 | 15,750 | 0 ms | 0 samples | 0 ms |
| Bloom Theory | 150 | 17,640 | 0 ms | 0 samples | 0 ms |
| **Overclock** | **174** | **15,206.8966** | **0.011 ms** | **15 samples = 0.340 ms** | **0 ms** |
| Pixel Heart | 140 | 18,900 | 0 ms | 0 samples | 0 ms |

**The plan predicted 30 ms of drift by the end of Overclock; the measurement says 0.340 ms** for the
naive-but-plausible variant (round the tempo to an integer sample count, then multiply), and 0.011 ms
for plain cumulative float addition. Stated as a correction, because the honest reason for the rule is
not the size of the number:

- **0.340 ms is small, and the rule is still not optional.** A chart's times are *integers*; whether
  a hand-computed float lands on the same millisecond as the synth's own sample is a coin flip that
  decides whether `±5 ms` onset alignment and a `round()` on a `.5` boundary agree. Deriving the time
  from the sample makes the question disappear rather than making it small.
- **The rule also gives the expander its failure mode.** If no event sits at the named position, the
  expander **fails and names the position**. A chart cannot silently land between two transients.
- **The material is not on the grid anyway.** The four songs supply 1,290 distinct attack instants
  between them (§6), and many sit on sixteenths, offbeats and 2.5/3.5 beats. So the position *is* found
  in `events.json` or it is not authorable — there is no "approximately here".

### The worked example: Overclock, bar 35, beat 3

```
bar 35, beat 3 → beat n = 35 × 4 + 3 = 143
sample  = round(143 × 15206.8966) = 2,174,586
timeMs  = round(2174586 / 44.1)   = 49,310      ← what the chart carries, exact by construction

float bar arithmetic:  35 × (60000/174 × 4) + 3 × (60000/174) = 49310.3448 ms
                        → round() = 49310 ms       (this one happens to agree)
```

It agrees here — and the table above is why that is not the point. `(bar, beat)` float arithmetic on
a non-integer tempo is an *approximation whose error depends on which beat you ask about*, and the
chart format has no tolerance for being one millisecond off an event. On the committed audio the two
grids happen to agree everywhere at integer-millisecond resolution; the rule exists so that this is a
property of the format, not a fact about four songs' tempos that a fifth song could break.

### Row changes resolve the same way

A `rows` entry is authored as `{bar, beatInBar, count}` too, and its `timeMs` comes from the event at
that position. Every bar of all four songs carries a `beatInBar: 0` event — **36/36, 32/32, 36/36,
28/28, verified** — so a row change always has a downbeat to anchor to, on every song.

### The Overclock alias defect, and what the expander must do about it

`overclock.events.json` has **20 events whose `beatInBar` is 4 or 6**, outside the 4-beat bar its own
schema declares (`beatsPerBar: 4`): 8 in INTRO, 12 in BREAK. Measured, and the numbers are in
`supply.mjs`'s output:

- all **20 of 20** carry a sample that also appears under a **canonical** label (`beatInBar < 4`), so
  ignoring the alias loses no audio;
- **0** canonical `(bar, beatInBar)` labels map to more than one sample, so an index keyed on the
  label is unambiguous.

So the expander **excludes any event with `beatInBar >= beatsPerBar` from its index**, and a schedule
entry at such a position must fail with a message naming the bar rather than resolving to the alias.
Encoding the exclusion is milestone 3's; the measurement above is this milestone's justification for
it. The four `lead` events involved are also why Overclock's section *labels* and its sample *times*
disagree at exactly two boundaries (§8).

---

## 4. The six rules, and where each one lives

`project-description.md` §3.4 names six. Four of them are already `parseChart`'s, which is why
`charts:check` reuses that function instead of growing a second spelling of the format; the other two
need the whole chart or the song's events and are added on top.

| §3.4 rule | Where | Verdict on violation |
|---|---|---|
| 1. Times monotonically increasing and inside the audio's real duration | `chart.ts#parseNotes` | throw at load, naming the note index |
| 2. Lanes valid for the note type | `chart.ts#parseNote` | throw at load, naming the note index |
| 3. Each tap/hold onset within tolerance of a real transient | `lyra/scripts/validate-charts.ts` + `tools/validate-charts/align.mjs` | `charts:check` finding |
| 4. No same-lane overlap; holds do not collide with the next note | `validate-charts.ts` | `charts:check` finding |
| 5. Density and max simultaneous within the per-difficulty budget | `validate-charts.ts` + `budget.mjs#checkBudgets` | `charts:check` finding |
| 6. At least one BREAK section, and break notes sit inside it | `chart.ts#breakNotesOutsideSection` + `validate-charts.ts` | `charts:check` finding |

### 4.1 Lane ranges are a function of time

Rule 2 as v2 states it, which is narrower than §3.4's wording:

> A non-`break` note's valid lanes are `0 … rowCountAt(rows, note.timeMs) − 1`.

So a note at 30 s in a three-row section may author lanes **0–2 only**, even though the layout has six.
The failure mode of not doing this is silent in one direction: a validator that accepted a lane the
row count does not have would resolve that note through `compressLane` onto the middle lane, so a
three-row chart authoring `lane: 4` would *play the note* in a lane the author never named, with no
symptom anywhere. Deriving the range per note from the timeline the resolver reads is the guard.

`break` is exempt (its lane carries no meaning — §2's wart).

### 4.2 Onsets are checked against `events.json`, not against decoded audio

The default gate is exact, in two parts:

- **every note's `timeMs` equals `round(sample / 44.1)` for at least one event** in the song's
  `events.json`. The expander guarantees this by construction; the rule catches a hand edit.
- **for `tap` and `hold`, that event's voice is an attack voice** — `kick`, `snare`, `hat`, `bass`,
  `lead`, `voxChop` or `chordPad`, never `fx`. An `fx` event is a reverse-cymbal swell or an impact
  tail; a note on one is a note on nothing.

Reported, never gated: the share of notes on a *strong* transient (`kick`, `snare`, `lead`, `voxChop`)
versus a weak one, and the minimum distance from any note to a strong transient. A chart entirely on
hats plays as if the music had no accents, and that number is how a reviewer sees it.

`--audio` adds a decoded cross-check (median nearest-onset distance ≤ 10 ms, ≥ 80 % of notes with a
detected onset within ±10 ms). Not 100 %, because the detector's own recall floor is
`MIN_TRANSIENT_RECALL = 0.75` by design — a gate demanding 100 % would measure the detector rather
than the chart.

**As run at phase close this gate is red on one chart**, `overclock.easy` at 71.7 %, and §10.3
diagnoses it: the chart's median is 1.5 ms and every failing note sits on a low `lead` attack that the
detector's `ONSET_MIN_HZ = 1000` floor is above. The 80 % figure turns out not to be low enough for a
song whose Easy chart leans on that register. It is recorded as an open finding rather than fixed here,
because the fix is a detector measurement and belongs to the milestone that owns `align.mjs`.

### 4.3 Same-lane overlap

Group non-`break` notes by lane; for consecutive pairs assert

```
next.timeMs >= previous.timeMs + (previous.durationMs ?? 0) + BUDGETS[tier].minSameLaneGapMs
```

which checks start-to-start *and* "after a hold's end" in one comparison. `break` is exempt for §2's
reason.

### 4.4 Density and simultaneity

Three numbers against `checkBudgets`: `notesPerSecond` over the chart's own first-to-last span, the
peak count in any 2 s sliding window, and the peak of overlapping `[timeMs, timeMs + durationMs]`
intervals.

### 4.5 Break section

`breakSection` must be non-null (all four songs have one), `breakNotesOutsideSection` must be empty,
there must be at least one break note, and the count must be inside the tier's band. Note that
`breakNotesOutsideSection` compares **milliseconds, inclusively at both ends** against
`[breakSection.startMs, breakSection.endMs]` — see §8's break table for the instants that admits.

### 4.6 Header hygiene

- `firstNoteMs >= 3000` (`budget.mjs#FIRST_NOTE_MIN_MS`). `resolveSong` derives
  `countdownWindow.endMs = max(0, firstNoteMs − 1500)` and `countdown.ts` draws four steps over the
  window's last 1500 ms, so a first note before 3000 ms truncates or loses the countdown.
- `offsetMs === 0` (`OFFSET_MS_REQUIRED`). The Offset *setting* is phase 6's and
  `docs/gameplay-tuning.md` §7.7 records exactly one tap sample with the note that "one tap sample is
  not a measurement", so there is nothing to nudge a chart against yet.
- `level`/`levelSuffix` equal to `handoff.ts#SONG_LEVELS`.
- The row policy in §5.2.

### 4.7 The report's line shape

One line per chart, so two runs can be compared with `diff`:

```
neon-skyline    easy       L3     rows 4      91 notes  2.16/s  peak 6/2s  minGap 714ms  sim 1  hold 4%  break 3  strong 98%  first 8571ms  ✓
```

That is not an invented illustrative line: it is the real first row of §10's report, because an
example nobody can find in the pasted output is a second copy of the format that can drift.

plus a summary block with the per-tier totals, the within-song monotonicity check, and the inventory
(`16 pairs: 16 present, 0 missing, 0 unexpected`). The report is **printed, never written to a second
file** — the chart is the record, and a second copy of these facts is a number that can drift.

`--partial` reports not-yet-authored pairs as `missing` and exits 0 if every present chart passes
(milestones 3–7 used it). The plain command exits 1 on any missing pair and is the phase gate, run at
phase close in §10.

**The report as run at phase close is §10.** It is pasted there with its command line and date rather
than here, because §3.4 says "the validator's report is part of 'done'" and a report that lives only
in a terminal scrollback is not part of anything.

---

## 5. The budgets

### 5.1 The band table

Transcribed as data in `tools/validate-charts/budget.mjs#BUDGETS`. They are bands, not targets: the
validator asserts *membership*, and `budget.mjs` asserts at module load that **the band table itself**
is monotone across the ladder. That assertion is about the policy, not about any chart: the *achieved*
per-song ordering is printed by `charts:check` and is **reported, never failed** — which matters,
because two songs tie on one axis and §10.4 records it. The band table's monotonicity is the
machine-checkable half of "confirm the difficulty curve"; the per-song figures are a reading of
sixteen charts against it.

| Budget | easy | normal | hard | expert |
|---|---|---|---|---|
| notes/s over the chart's own span | 1.5–2.6 | 2.6–3.6 | 3.4–4.4 | 4.2–5.0 |
| peak notes in any 2 s window | ≤ 7 | ≤ 10 | ≤ 14 | ≤ 18 |
| min same-lane gap, ms (start-to-start **and** after a hold's end) | ≥ 380 | ≥ 300 | ≥ 240 | ≥ 180 |
| max concurrent notes (overlapping `[timeMs, endMs]`) | 2 | 2 | 3 | 3 |
| hold share of notes | ≤ 0.15 | ≤ 0.20 | ≤ 0.25 | ≤ 0.25 |
| tap share floor | ≥ 0.65 | ≥ 0.55 | ≥ 0.45 | ≥ 0.35 |
| slide + flick share ceiling | ≤ 0.15 | ≤ 0.25 | ≤ 0.35 | ≤ 0.45 |
| break notes per chart | 2–3 | 2–4 | 3–5 | 3–6 |

Why each is the number it is:

- **`notesPerSecond`.** Easy's 1.5–2.6 gives ≈ 65–112 notes on a 42.9 s chart; against Neon
  Skyline Expert's 199 notes at 4.68 n/s for a *level 15* chart, that is a visible, real drop.
  `holdShareMax` is 0.25 at both hard and expert on purpose — it is a cap on how much of a chart can
  be sustain, not a difficulty lever above hard.
- **`minSameLaneGapMs`.** Expert's 180 ms against a 160 ms Bad window means two same-lane notes can
  still have overlapping judgement windows (handled nearest-first by `judgement.ts`) but never a gap a
  finger cannot separate. Easy's 380 ms is outside every window, including its own 215 ms.
- **`minSameLaneGapMs` is not what makes a chart sparse.** With six lanes at 5 notes/s a given lane
  recurs every 1.2 s, far above Expert's 180 ms floor; even a four-lane Easy chart at 2.6 notes/s
  recurs every 1.5 s against its 380 ms floor. The floors cannot be what forces sparsity — only the
  song's supply or the author's throttle can — which is what makes a failed density rule a genuine
  authoring error rather than an arithmetic accident.
- **`breakCount` is a range.** Pixel Heart's whole BREAK section supplies 11 attack instants, so a flat
  "N breaks per chart" would be unsatisfiable there. The range is checked against the section's own
  supply (§7).
- **Monotone, in the table.** `notesPerSecond` rises and `minSameLaneGapMs` falls from easy to expert,
  along with the other six axes, as a property of `BUDGETS` itself. `budget.mjs` asserts that at module
  load, so a one-line edit that inverts the ladder fails at import rather than shipping sixteen charts
  against an impossible curve. **The assertion is about the bands, not about achieved chart values**:
  `charts:check` prints the per-song ordering separately and does not fail on it, and on Neon Skyline
  and Overclock the Hard and Expert charts tie on same-lane gap (§10.4). Density, the axis the curve is
  mostly about, orders strictly on all four songs.

### 5.2 The row-count policy

`budget.mjs#ROW_POLICY`. The row mechanic is a *second* difficulty axis and a *compression* risk: a
missed swipe does not make a chart easier, it makes it harder, because the notes the player cannot
reach fold onto the middle live lane. So the two tiers a first-time player meets ask nothing of it:

| Tier | Timeline | Pinned count |
|---|---|---|
| easy | **constant** — one change at `timeMs: 0`, never a second | 4 |
| normal | **constant** | 4 |
| hard | a hand-authored timeline is *allowed* (not required) | — |
| expert | a hand-authored timeline is *allowed* (not required) | — |

Starting the run *in* a count is free: `session.start` seeds the opening count as claimed, so a
constant timeline demands no swipe at all. 4 is the four corner lanes — the wireframe's own four, the
only symmetric four, and two fewer targets than the full field.

A moving timeline obeys two rules, and the asymmetry between them is deliberate:

- an **increase** adds exactly **one row**, because the gesture is a single up swipe;
- consecutive changes are at least **`ROW_CHANGE_MIN_SPACING_MS = 700` ms** apart. That is
  `rows.ts#ROW_SWIPE_WINDOW_MS`, mirrored: the claim window *leads* a change
  (`[change − 700, change]`), so two changes closer together would have overlapping claim windows —
  one gesture's worth of warning for two swipes.
- a **decrease** may be any size, at a section boundary. The design doc describes compression on a
  *missed up slide* and says nothing about a down one, so contracting in one step invents nothing.
  That reading is `wireframe-mapping.md`'s open question and no shipped chart exercises it: the four
  Hard charts step only upward (4 → 5 → 6), so a down change is allowed by the format and unmeasured
  in the data.

The validator **reports the fold cost** for every chart with a moving timeline (§5.3), so "what a
missed change costs" is in the phase's evidence rather than discovered on the phone.

### 5.3 What a missed row change costs

`fold.mjs` folds a chart at every count a player could be stuck at (2–6) and measures two things: the
**worst same-lane gap** after folding, and how many notes land **inside a ringing hold** in their own
lane. A negative gap means the previous hold's body is still ringing when the next note arrives in
that lane — that lane has one target, so the note shares the holding finger's target. It is
*ambiguous* rather than unplayable (`holdPointers` keeps the holding finger out of the way and a
second pointer can claim the incoming note), but it is a real cost.

The measurement's oracle is now **each shipped chart's own fold report**: `charts:check` prints the
same five measurements for every chart whose timeline moves, so "what a missed change costs" is
evidence about a chart the build actually ships rather than about a chart that was deleted. Exactly
four charts move their timeline today — the four **Hard** charts, each stepping 4 → 5 → 6 rows — and
this is their report, quoted from `npm run charts:check`:

| chart | worst same-lane gap at 2 / 3 / 4 / 5 / 6 rows, ms | notes inside a ringing hold at 2 rows |
|---|---|---|
| Neon Skyline Hard | −179 / 89 / 178 / 267 / 267 | 4 |
| Bloom Theory Hard | −200 / 100 / 200 / 300 / 300 | 4 |
| Overclock Hard | −173 / 86 / 172 / 258 / 258 | 4 |
| Pixel Heart Hard | −215 / 107 / 214 / 321 / 321 | 4 |

That is the argument for §5.2's policy in one table: every one of these charts is clean at every
count from three rows up, and negative at two — at two rows the compressed chart is not a sparse
version of the authored one, it is a different and worse chart, which is why the policy forbids
compression that far. The cost also falls monotonically as the player gives up fewer rows: each chart's
authored six rows has the widest gap of any count it could be stuck at, tied only with the five rows it
passes through on the way there. A player who misses an up slide is measurably worse off than one who
does not.

**The retired oracle.** Until milestone 8 this measurement had a second source: phase 3's generated
chart published a fold table (`worst gap −1053 / −1053 / −1053 / −160 / 357 ms`, `8 / 4 /
4 / 2 / 0` notes inside a ringing hold) and `fold.mjs --self-test` re-derived it and required an exact
match. Two independent implementations agreeing on five numbers was the evidence that `fold.mjs`'s
restatement of `compressLane` / `middleLaneOf` / `rowCountAt` was the game's own rule. Milestone 8
deletes that chart, so the self-test now reports a named skip instead — it says the directory is gone
and exits 0, rather than passing silently. The mirror's protection did not disappear with it: §9's two
cross-checks run inside `charts:check --self-test`, and the report above is produced for sixteen
charts, four of which exercise the fold.

---

## 6. The supply, measured

`node tools/validate-charts/supply.mjs` prints all of this and exits non-zero if any band's floor is
unreachable. Counting rule: **distinct attack instants** — distinct integer sample indices from
`events.json`, excluding the `fx` voice, inside the play window `[A.startSample, lengthSamples]`
inclusive. The window is taken in **samples**, not milliseconds, for the reason §8 gives.

| Song | Distinct attack instants | Play-window span | Ceiling if every instant carries a note |
|---|---|---|---|
| Neon Skyline | **322** | 42.857 s | **7.51 notes/s** |
| Bloom Theory | 217 | 44.800 s | **4.84 notes/s** |
| Overclock | **434** | 44.138 s | **9.83 notes/s** |
| Pixel Heart | **317** | 41.143 s | **7.70 notes/s** |

Total: 1,290 attack instants across the four songs.

### 6.1 Every band's floor is reachable, and the tightest case is named

Achievable note count per tier, by a greedy construction at that tier's own same-lane gap floor and
the number of lanes that tier may use (§5.2's policy):

| Song | | easy (4 lanes, 380 ms) | normal (4, 300 ms) | hard (6, 240 ms) | expert (6, 180 ms) |
|---|---|---|---|---|---|
| Neon Skyline | required → achievable | 65 → **298** | 112 → 322 | 146 → 322 | 180 → 322 |
| Bloom Theory | required → achievable | 68 → 217 | 117 → 217 | 153 → 217 | **189 → 217** |
| Overclock | required → achievable | 67 → **354** | 115 → 434 | 151 → 434 | 186 → 434 |
| Pixel Heart | required → achievable | 62 → 317 | 107 → 317 | 140 → 317 | 173 → 317 |

"Required" is `ceil(notesPerSecond.low × span)`. "Achievable" is a *lower bound* on the tier's
capacity — a cleverer packing might fit one or two more — which is the assertion direction that
matters: if the greedy construction clears the floor, a legal chart of that density certainly exists.

**The tightest number in the phase is Bloom Theory Expert: 217 achievable against 189 required, 28
notes of slack (14.8 %).** If an Expert author needs more than 217 notes on Bloom Theory it cannot
exist; the correct response is *placement* — syncopation, inward flicks on offbeat hats, holds across
chord changes — which is what the `13+` level is for.

### 6.2 A correction to the plan's framing: supply sets one ceiling, not every budget

The approved phase plan calls the note supply "the number that sets every difficulty budget", and the
measurement says that is true of one ceiling on one song. Stated as a correction:

- **Supply bounds the Expert ceiling on Bloom Theory, and nothing else.** Bloom's whole supply is
  4.84 notes/s, which is below the Expert band's 5.0 ceiling — so Bloom Expert *cannot* breach its
  ceiling even at full density, and its chart necessarily sits at the bottom of the band. That is the
  property that makes level `13+` (rather than 16) correct. On the other three songs every band
  ceiling is reachable (Neon 7.51, Overclock 9.83, Pixel 7.70 against a maximum ceiling of 5.0).
- **Supply does not discipline Easy at all.** Easy's floor needs 65 notes from Neon's 322 instants.
  Nothing about the music stops an Easy chart being twice as dense as its band; the band's lower edge
  is an **authoring throttle** — how sparse a tier is allowed to be — not a limit the material
  imposes. An author who writes an Easy chart below 1.5 notes/s has written a chart that is too thin,
  not one the song forced.
- **The same-lane floors are not binding anywhere.** §5.1's third bullet; the measurement in the
  table above is the evidence (every achieved figure exceeds its requirement).

So the correct reading is: **supply proves the bands are not aspirational; the bands' lower edges are
content policy.** A future phase that wanted to justify an Easy band would have to argue from play
(§11's session), not from `events.json` — and §11 records that no such session ran, so the band's lower
edge remains a stated authoring policy rather than a played one.

---

## 7. Per song: sections, voices, and what an author cannot write

### 7.1 The section map

The grid in front of an author. All four songs run INTRO / A / B / BREAK / OUTRO; **charts open in
section A** (decision 7: 3000 ms of countdown, and the intros exist so the song has somewhere to go).

| Song | BPM | Bars | `lengthMs` | INTRO | A | B | BREAK (ms) | OUTRO |
|---|---|---|---|---|---|---|---|---|
| Neon Skyline | 168 | 36 | 51428.571 | 6 | 10 | 10 | 6 · 37142.857–45714.286 | 4 |
| Bloom Theory | 150 | 32 | 51200 | 4 | 8 | 8 | 6 · 32000–41600 | 6 |
| Overclock | 174 | 36 | 49655.17 | 4 | 10 | 10 | 6 · 33103.447–41379.32 | 6 |
| Pixel Heart | 140 | 28 | 48000 | 4 | 8 | 8 | 4 · 34285.714–41142.857 | 4 |

Every bar of every song carries a `beatInBar: 0` event (36/36, 32/32, 36/36, 28/28), so any bar's
downbeat is a legitimate anchor for a note or a row change.

### 7.2 Per-section attack supply

Distinct instants by the event's own `section` label:

| Song | INTRO | A | B | BREAK | OUTRO |
|---|---|---|---|---|---|
| Neon Skyline | 45 | 110 | 120 | 48 | 44 |
| Bloom Theory | 31 | 72 | 80 | **20** | 45 |
| Overclock | 33 | 160 | 160 | 38 | 78 |
| Pixel Heart | 30 | 128 | 128 | **11** | 50 |

The two bold cells are why the break budget is a range: an Expert chart wants 3–6 breaks and Pixel
Heart's section has 11 instants to spend, Bloom's 20.

### 7.3 The voice mix, and the shapes it forbids

Events per voice, from each `events.json`'s `countByVoice`:

| Song | kick | snare | hat | bass | lead | voxChop | chordPad | fx |
|---|---|---|---|---|---|---|---|---|
| Neon Skyline | 110 | 58 | 284 | 258 | 126 | — | 98 | 7 |
| Bloom Theory | 44 | 40 | 214 | 70 | — | 129 | 49 | 7 |
| **Overclock** | **—** | 143 | 308 | 57 | 432 | — | 18 | 6 |
| Pixel Heart | 41 | 44 | 340 | 172 | 202 | — | 14 | 6 |

**Overclock has no `kick` at all.** A tap-on-kick shape — the most obvious Easy-note choice on the
other three songs — is impossible to author there, and Overclock Easy has to be shaped from snare,
hat and bass instead. Likewise Bloom Theory has no `lead`, so a slide built on a lead run — the
natural shape, since a run is what a slide traces — cannot exist there. This table is why an author
should read §7 before writing a schedule: the note types are free, but the *shapes* are constrained
by what the arrangement plays.

Two of the eight voices are not attacks: `fx` is excluded from every count in this document, and the
seven attack voices are `budget.mjs#ONSET_ATTACK_VOICES`. `supply.mjs` asserts that every voice in
every events file is one of those eight, so a ninth voice in the synth fails a command rather than
silently vanishing from the supply.

---

## 8. Where the plan's numbers and the measurement differ

Every difference below is a **counting rule** that had to be chosen, not an arithmetic error. The
measured number is the one this document publishes, because the doc must describe the bound the
checker enforces.

### 8.1 Distinct attack instants: the plan says 321 / 217 / 433 / 316, the measurement says 322 / 217 / 434 / 317

Three songs differ by exactly one, and the cause is the same on each: **the play window's start.**

`section A`'s `startMs` is a 3-decimal figure (Neon 8571.429) while its `startSample` is exact
(378000). The downbeat of A is at sample 378000, which is **8571 ms** exactly. A window compared in
milliseconds — `timeMs >= sectionA.startMs` — therefore *drops that downbeat*, because
`8571 >= 8571.429` is false. That discards the one instant every chart most obviously wants, since
every chart opens in A.

So the window is `[A.startSample, lengthSamples]` inclusive, in samples, which is also what
`meta.json`'s own `alignment` field instructs ("align to these indices and to lengthSamples"). Under
that rule: Neon 322, Bloom 217 (A's start is a round 6400 ms, so no instant is lost), Overclock 434,
Pixel Heart 317.

Bloom Theory is the song that agrees with the plan, and it agrees by coincidence: its A starts at
exactly 6400 ms.

### 8.2 Break supply: the label and the time window disagree on two songs

`breakNotesOutsideSection` compares **milliseconds inclusively** against
`[breakSection.startMs, breakSection.endMs]`, and that is the bound a chart is actually held to. The
arrangement's own `section` label is a second, different count:

| Song | BREAK window (ms) | By label | By window (the budget) | Difference |
|---|---|---|---|---|
| Neon Skyline | 37142.857–45714.286 | 48 | **49** | the window admits the OUTRO downbeat at **45714 ms**, which is inside `endMs = 45714.286` |
| Bloom Theory | 32000–41600 | 20 | **21** | the window admits the OUTRO downbeat at **41600 ms**, exactly `endMs` |
| Overclock | 33103.447–41379.32 | 38 | **36** | the BREAK downbeat at **33103 ms** falls *before* `startMs`, and one instant at **42069 ms** (bar 29, `beatInBar: 6` — the alias defect) falls after `endMs` |
| Pixel Heart | 34285.714–41142.857 | 11 | 11 | the only song where the two rules agree |

The plan predicted 49 / 20 / 36 / 11. Two of those are the label count and two are the window count,
which is the sort of mixture that makes a document describe a bound nobody enforces. This document
publishes **the window count**, because that is what a chart may spend, and prints both in
`supply.mjs`'s output so the gap stays visible rather than being papered over.

Both rules pass every assertion either way — Pixel Heart's 11 is far above Expert's 6 — so this is a
documentation decision, not a policy one.

### 8.3 The grid rule's drift is smaller than the plan predicted

§3's table: the plan predicted the non-integer tempo would produce audible drift by the end of a
36-bar song; the measurement is **0.340 ms** for the naive integer-tempo variant and **0.011 ms** for
cumulative float addition, at 174 BPM. The rule stands, on the grounds §3 gives — exactness by
construction, and a failure mode that names the position — rather than on the size of a number that
happens to be small on these four songs.

---

## 9. What was owed, and where it landed

Every row is now filled. This section is kept as the accounting rather than deleted, because a phase
that quietly stops naming what it owed is a phase whose gaps become invisible.

| Owed | Milestone | Where it landed |
|---|---|---|
| `charts:check` itself, with the six rules and its `--self-test` | 2 | §4, §10.5 |
| The schedule format and the expander (with the alias exclusion of §3) | 3 | §1, §3 |
| The sixteen charts | 3–7 | §10's report: 16 present, 0 missing, 0 unexpected |
| The generated chart retired; §5.3's fold table replaced by the shipped charts' own report | 8 | §5.3 |
| The report as run at phase close | 9 | **§10** |
| The `--audio` cross-check, run | 9 | **§10.2**, and its one finding in **§10.3** |
| The play session | 9 | **§11** — recorded as a stated absence; no device was available |

The last row is the one that does not say "done". §11 explains why, and what would change it.

Two cross-checks belong to milestone 2 because they need `tsx` and this milestone's modules cannot
load TypeScript (Node does not resolve `rows.ts`'s extensionless relative imports or `@/…` aliases).
Naming them here stops them being forgotten:

1. `ROW_CHANGE_MIN_SPACING_MS === rows.ts#ROW_SWIPE_WINDOW_MS` (700);
2. `Object.keys(BUDGETS)` deep-equals `types.ts#DIFFICULTY_IDS`, in order.

Both now run as cases inside `charts:check --self-test` ("`ROW_CHANGE_MIN_SPACING_MS` is
rows.ts#ROW_SWIPE_WINDOW_MS" and "`Object.keys(BUDGETS)` is DIFFICULTY_IDS, in order"), so the
mirrors in `budget.mjs` are guarded by a command rather than by their header comments. What is *not*
machine-proved is the fold mirror in `fold.mjs`: its oracle was the deleted chart's
published table, and since milestone 8 its self-test reports a named skip (§5.3). Its protection is
the report `charts:check` prints for the four charts that move their timeline — evidence about real
charts, but no longer a second independent implementation required to agree.

---

## 10. The report, as run at phase close

§3.4 says "the validator's report is part of 'done'". This section makes that literal: both blocks
below are pasted from real runs rather than reconstructed, and each carries its command, its exit code
and its date — because a pasted report with no provenance is a number nobody can reproduce, and
`device-testing.md`'s rule ("a pasted twin drifts") applies to a report as much as to an ffmpeg
command.

Both were run on **2026-12-02 (UTC)** in the phase-5 worktree at `ba5ae7b`, with node v24.18.0 and
tsx 4.23.15, after `npm install` in `lyra/`. Each block is the **validator's own stdout, verbatim**;
npm's `notice` preamble is stripped because it is npm echoing the script line rather than anything the
validator printed. Everything else — the blank lines, the indentation and the `✗` annotations — is
exactly what the terminal showed.

**Re-running the two commands is what regenerates this section.** Nothing checks this paste: no gate
reads this document. Its protection is provenance plus reproducibility, so the two commands must
reproduce these two blocks. Both were run twice and did — the report sorts everything it iterates, so
no `Map` order leaks into the output.

### 10.1 The plain gate — `npm run charts:check`

**Command:** `cd lyra && npm run charts:check` · **Exit code: 0**

Sixteen charts, sixteen `✓`, nothing missing and nothing unexpected. The four `· fold` blocks under
the Hard charts are §5.3's measurement, produced for the charts the build ships rather than for a
fixture; §5.3's table is quoted from this block and agrees with it line for line. The
`per song, tier order:` block at the foot is the **machine half of the difficulty curve** — read
§10.4 before relying on it, because two of its lines carry a `✗`.

```
bloom-theory    easy       L2     rows 4      75 notes  1.70/s  peak 5/2s  minGap 800ms  sim 1  hold 5%  break 3  strong 89%  first 6400ms  ✓
bloom-theory    expert     L13+   rows 6      196 notes  4.45/s  peak 12/2s  minGap 200ms  sim 1  hold 2%  break 3  strong 72%  first 6400ms  ✓
bloom-theory    hard       L10    rows 4-6    153 notes  3.48/s  peak 11/2s  minGap 300ms  sim 1  hold 3%  break 3  strong 77%  first 6400ms  ✓
  · fold 2 rows: worst gap -200 ms (upperLeft: hold @ 11200 → tap @ 11400) — 4 note(s) land inside a ringing hold in their lane: ambiguous, not unplayable
  · fold 3 rows: worst gap 100 ms (upperRight: tap @ 6700 → tap @ 6800) — clean
  · fold 4 rows: worst gap 200 ms (upperRight: tap @ 20000 → tap @ 20200) — clean
  · fold 5 rows: worst gap 300 ms (lowerRight: tap @ 6700 → tap @ 7000) — clean
  · fold 6 rows: worst gap 300 ms (lowerRight: tap @ 6700 → tap @ 7000) — clean
bloom-theory    normal     L6     rows 4      127 notes  2.89/s  peak 10/2s  minGap 400ms  sim 1  hold 3%  break 3  strong 79%  first 6400ms  ✓
neon-skyline    easy       L3     rows 4      91 notes  2.16/s  peak 6/2s  minGap 714ms  sim 1  hold 4%  break 3  strong 98%  first 8571ms  ✓
neon-skyline    expert     L15    rows 6      199 notes  4.68/s  peak 14/2s  minGap 267ms  sim 1  hold 2%  break 3  strong 74%  first 8571ms  ✓
neon-skyline    hard       L11    rows 4-6    179 notes  4.21/s  peak 13/2s  minGap 267ms  sim 1  hold 2%  break 3  strong 77%  first 8571ms  ✓
  · fold 2 rows: worst gap -179 ms (upperLeft: hold @ 21429 → tap @ 21607) — 4 note(s) land inside a ringing hold in their lane: ambiguous, not unplayable
  · fold 3 rows: worst gap 89 ms (upperRight: tap @ 10268 → tap @ 10357) — clean
  · fold 4 rows: worst gap 178 ms (upperRight: tap @ 25179 → tap @ 25357) — clean
  · fold 5 rows: worst gap 267 ms (lowerRight: tap @ 14554 → tap @ 14821) — clean
  · fold 6 rows: worst gap 267 ms (lowerRight: tap @ 14554 → tap @ 14821) — clean
neon-skyline    normal     L7     rows 4      131 notes  3.11/s  peak 10/2s  minGap 535ms  sim 1  hold 3%  break 3  strong 83%  first 8571ms  ✓
overclock       easy       L4     rows 4      92 notes  2.15/s  peak 6/2s  minGap 689ms  sim 1  hold 4%  break 3  strong 100%  first 5517ms  ✓
overclock       expert     L16    rows 6      207 notes  4.71/s  peak 14/2s  minGap 258ms  sim 1  hold 1%  break 3  strong 99%  first 5517ms  ✓
overclock       hard       L12    rows 4-6    187 notes  4.25/s  peak 13/2s  minGap 258ms  sim 1  hold 2%  break 3  strong 98%  first 5517ms  ✓
  · fold 2 rows: worst gap -173 ms (upperLeft: hold @ 17931 → tap @ 18103) — 4 note(s) land inside a ringing hold in their lane: ambiguous, not unplayable
  · fold 3 rows: worst gap 86 ms (upperRight: tap @ 5776 → tap @ 5862) — clean
  · fold 4 rows: worst gap 172 ms (upperRight: tap @ 20000 → tap @ 20172) — clean
  · fold 5 rows: worst gap 258 ms (lowerRight: tap @ 5776 → tap @ 6034) — clean
  · fold 6 rows: worst gap 258 ms (lowerRight: tap @ 5776 → tap @ 6034) — clean
overclock       normal     L8     rows 4      135 notes  3.09/s  peak 10/2s  minGap 517ms  sim 1  hold 3%  break 3  strong 100%  first 5517ms  ✓
pixel-heart     easy       L1     rows 4      75 notes  1.86/s  peak 5/2s  minGap 857ms  sim 1  hold 5%  break 3  strong 100%  first 6857ms  ✓
pixel-heart     expert     L12+   rows 6      193 notes  4.79/s  peak 14/2s  minGap 214ms  sim 1  hold 2%  break 3  strong 58%  first 6857ms  ✓
pixel-heart     hard       L9     rows 4-6    145 notes  3.60/s  peak 11/2s  minGap 321ms  sim 1  hold 3%  break 3  strong 77%  first 6857ms  ✓
  · fold 2 rows: worst gap -215 ms (upperLeft: hold @ 12000 → tap @ 12214) — 4 note(s) land inside a ringing hold in their lane: ambiguous, not unplayable
  · fold 3 rows: worst gap 107 ms (upperRight: tap @ 7179 → tap @ 7286) — clean
  · fold 4 rows: worst gap 214 ms (upperRight: tap @ 21429 → tap @ 21643) — clean
  · fold 5 rows: worst gap 321 ms (lowerRight: tap @ 7179 → tap @ 7500) — clean
  · fold 6 rows: worst gap 321 ms (lowerRight: tap @ 7179 → tap @ 7500) — clean
pixel-heart     normal     L5     rows 4      107 notes  2.66/s  peak 8/2s  minGap 642ms  sim 1  hold 4%  break 3  strong 85%  first 6857ms  ✓

16 pairs: 16 present, 0 missing, 0 unexpected
per tier:
  easy    4 chart(s), 333 notes
  normal  4 chart(s), 500 notes
  hard    4 chart(s), 664 notes
  expert  4 chart(s), 795 notes
per song, tier order:
  neon-skyline   easy 2.16/s < normal 3.11/s < hard 4.21/s < expert 4.68/s
                 ✗ the same-lane gap does not fall with the tier
  bloom-theory   easy 1.70/s < normal 2.89/s < hard 3.48/s < expert 4.45/s
  overclock      easy 2.15/s < normal 3.09/s < hard 4.25/s < expert 4.71/s
                 ✗ the same-lane gap does not fall with the tier
  pixel-heart    easy 1.86/s < normal 2.66/s < hard 3.60/s < expert 4.79/s

charts:check — 16 chart(s) pass every rule
```

### 10.2 The decoded-audio cross-check — `npm run charts:check -- --audio`

**Command:** `cd lyra && npm run charts:check -- --audio` · **Exit code: 1**

The same report, plus one line per chart measuring the chart against onsets detected in the **decoded
`m4a`** — a different question from the default gate's, which asks only whether each note's instant is
a sample the synth wrote. §4.2 states the two gates: median nearest-onset distance ≤ 10 ms, and ≥ 80 %
of notes with a detected onset within ±10 ms.

**The median gate passes on all sixteen charts**, at 1.1–2.4 ms — an order of magnitude inside the
10 ms allowance. The recall gate fails on one: `overclock.easy` at 71.7 %. **The exit code is 1, and
that is the honest result.** §10.3 diagnoses the cause, and it is not the chart.

```
bloom-theory    easy       L2     rows 4      75 notes  1.70/s  peak 5/2s  minGap 800ms  sim 1  hold 5%  break 3  strong 89%  first 6400ms  ✓
bloom-theory    expert     L13+   rows 6      196 notes  4.45/s  peak 12/2s  minGap 200ms  sim 1  hold 2%  break 3  strong 72%  first 6400ms  ✓
bloom-theory    hard       L10    rows 4-6    153 notes  3.48/s  peak 11/2s  minGap 300ms  sim 1  hold 3%  break 3  strong 77%  first 6400ms  ✓
  · fold 2 rows: worst gap -200 ms (upperLeft: hold @ 11200 → tap @ 11400) — 4 note(s) land inside a ringing hold in their lane: ambiguous, not unplayable
  · fold 3 rows: worst gap 100 ms (upperRight: tap @ 6700 → tap @ 6800) — clean
  · fold 4 rows: worst gap 200 ms (upperRight: tap @ 20000 → tap @ 20200) — clean
  · fold 5 rows: worst gap 300 ms (lowerRight: tap @ 6700 → tap @ 7000) — clean
  · fold 6 rows: worst gap 300 ms (lowerRight: tap @ 6700 → tap @ 7000) — clean
bloom-theory    normal     L6     rows 4      127 notes  2.89/s  peak 10/2s  minGap 400ms  sim 1  hold 3%  break 3  strong 79%  first 6400ms  ✓
neon-skyline    easy       L3     rows 4      91 notes  2.16/s  peak 6/2s  minGap 714ms  sim 1  hold 4%  break 3  strong 98%  first 8571ms  ✓
neon-skyline    expert     L15    rows 6      199 notes  4.68/s  peak 14/2s  minGap 267ms  sim 1  hold 2%  break 3  strong 74%  first 8571ms  ✓
neon-skyline    hard       L11    rows 4-6    179 notes  4.21/s  peak 13/2s  minGap 267ms  sim 1  hold 2%  break 3  strong 77%  first 8571ms  ✓
  · fold 2 rows: worst gap -179 ms (upperLeft: hold @ 21429 → tap @ 21607) — 4 note(s) land inside a ringing hold in their lane: ambiguous, not unplayable
  · fold 3 rows: worst gap 89 ms (upperRight: tap @ 10268 → tap @ 10357) — clean
  · fold 4 rows: worst gap 178 ms (upperRight: tap @ 25179 → tap @ 25357) — clean
  · fold 5 rows: worst gap 267 ms (lowerRight: tap @ 14554 → tap @ 14821) — clean
  · fold 6 rows: worst gap 267 ms (lowerRight: tap @ 14554 → tap @ 14821) — clean
neon-skyline    normal     L7     rows 4      131 notes  3.11/s  peak 10/2s  minGap 535ms  sim 1  hold 3%  break 3  strong 83%  first 8571ms  ✓
overclock       easy       L4     rows 4      92 notes  2.15/s  peak 6/2s  minGap 689ms  sim 1  hold 4%  break 3  strong 100%  first 5517ms  ✓
overclock       expert     L16    rows 6      207 notes  4.71/s  peak 14/2s  minGap 258ms  sim 1  hold 1%  break 3  strong 99%  first 5517ms  ✓
overclock       hard       L12    rows 4-6    187 notes  4.25/s  peak 13/2s  minGap 258ms  sim 1  hold 2%  break 3  strong 98%  first 5517ms  ✓
  · fold 2 rows: worst gap -173 ms (upperLeft: hold @ 17931 → tap @ 18103) — 4 note(s) land inside a ringing hold in their lane: ambiguous, not unplayable
  · fold 3 rows: worst gap 86 ms (upperRight: tap @ 5776 → tap @ 5862) — clean
  · fold 4 rows: worst gap 172 ms (upperRight: tap @ 20000 → tap @ 20172) — clean
  · fold 5 rows: worst gap 258 ms (lowerRight: tap @ 5776 → tap @ 6034) — clean
  · fold 6 rows: worst gap 258 ms (lowerRight: tap @ 5776 → tap @ 6034) — clean
overclock       normal     L8     rows 4      135 notes  3.09/s  peak 10/2s  minGap 517ms  sim 1  hold 3%  break 3  strong 100%  first 5517ms  ✓
pixel-heart     easy       L1     rows 4      75 notes  1.86/s  peak 5/2s  minGap 857ms  sim 1  hold 5%  break 3  strong 100%  first 6857ms  ✓
pixel-heart     expert     L12+   rows 6      193 notes  4.79/s  peak 14/2s  minGap 214ms  sim 1  hold 2%  break 3  strong 58%  first 6857ms  ✓
pixel-heart     hard       L9     rows 4-6    145 notes  3.60/s  peak 11/2s  minGap 321ms  sim 1  hold 3%  break 3  strong 77%  first 6857ms  ✓
  · fold 2 rows: worst gap -215 ms (upperLeft: hold @ 12000 → tap @ 12214) — 4 note(s) land inside a ringing hold in their lane: ambiguous, not unplayable
  · fold 3 rows: worst gap 107 ms (upperRight: tap @ 7179 → tap @ 7286) — clean
  · fold 4 rows: worst gap 214 ms (upperRight: tap @ 21429 → tap @ 21643) — clean
  · fold 5 rows: worst gap 321 ms (lowerRight: tap @ 7179 → tap @ 7500) — clean
  · fold 6 rows: worst gap 321 ms (lowerRight: tap @ 7179 → tap @ 7500) — clean
pixel-heart     normal     L5     rows 4      107 notes  2.66/s  peak 8/2s  minGap 642ms  sim 1  hold 4%  break 3  strong 85%  first 6857ms  ✓

16 pairs: 16 present, 0 missing, 0 unexpected
per tier:
  easy    4 chart(s), 333 notes
  normal  4 chart(s), 500 notes
  hard    4 chart(s), 664 notes
  expert  4 chart(s), 795 notes
per song, tier order:
  neon-skyline   easy 2.16/s < normal 3.11/s < hard 4.21/s < expert 4.68/s
                 ✗ the same-lane gap does not fall with the tier
  bloom-theory   easy 1.70/s < normal 2.89/s < hard 3.48/s < expert 4.45/s
  overclock      easy 2.15/s < normal 3.09/s < hard 4.25/s < expert 4.71/s
                 ✗ the same-lane gap does not fall with the tier
  pixel-heart    easy 1.86/s < normal 2.66/s < hard 3.60/s < expert 4.79/s

  audio bloom-theory.easy: median 1.6 ms, 99% within ±10 ms, 75 notes against 699 detected onsets
  audio bloom-theory.expert: median 1.5 ms, 98% within ±10 ms, 196 notes against 699 detected onsets
  audio bloom-theory.hard: median 1.6 ms, 98% within ±10 ms, 153 notes against 699 detected onsets
  audio bloom-theory.normal: median 1.8 ms, 98% within ±10 ms, 127 notes against 699 detected onsets
  audio neon-skyline.easy: median 1.7 ms, 100% within ±10 ms, 91 notes against 968 detected onsets
  audio neon-skyline.expert: median 1.3 ms, 99% within ±10 ms, 199 notes against 968 detected onsets
  audio neon-skyline.hard: median 1.3 ms, 99% within ±10 ms, 179 notes against 968 detected onsets
  audio neon-skyline.normal: median 1.3 ms, 99% within ±10 ms, 131 notes against 968 detected onsets
  audio overclock.easy: median 1.5 ms, 72% within ±10 ms, 92 notes against 549 detected onsets
  audio overclock.expert: median 1.1 ms, 84% within ±10 ms, 207 notes against 549 detected onsets
  audio overclock.hard: median 1.2 ms, 80% within ±10 ms, 187 notes against 549 detected onsets
  audio overclock.normal: median 1.2 ms, 81% within ±10 ms, 135 notes against 549 detected onsets
  audio pixel-heart.easy: median 2.4 ms, 99% within ±10 ms, 75 notes against 800 detected onsets
  audio pixel-heart.expert: median 2.1 ms, 90% within ±10 ms, 193 notes against 800 detected onsets
  audio pixel-heart.hard: median 1.7 ms, 99% within ±10 ms, 145 notes against 800 detected onsets
  audio pixel-heart.normal: median 1.8 ms, 99% within ±10 ms, 107 notes against 800 detected onsets
  - overclock.easy: 71.7% of notes have a detected onset within ±10 ms, below the 80% gate — the gate is 80% and not 100% because the detector's own recall floor is 75%, but this is below even that
```

### 10.3 The one finding, diagnosed: the detector's band, not the chart

The failing line is `overclock.easy` at 71.7 % within ±10 ms. Three measurements say that is a fact
about `spectral.mjs`'s band choice rather than about the schedule, and that distinction decides who
owns the fix — so it is made here rather than left as "a chart finding".

**1. The chart is on the grid; the median says so.** A chart genuinely off the grid moves *every*
distance at once, which is exactly what the median gate exists to catch (§4.2). `overclock.easy`'s
median is **1.5 ms** — the same order as the other fifteen charts. A chart written a sixteenth late
would show a median near 40 ms. None does.

**2. Every failing note sits on a low `lead` attack, one sixteenth from the nearest detected onset.**
Of `overclock.easy`'s 92 notes, 26 fall outside the ±10 ms window. The distance for **all 26** is
**84.1–87.5 ms**, and 86.21 ms is one sixteenth at 174 BPM. The event at every one of those 26 instants
is a `lead` and nothing else — 26 of 26, verified — with `durationSamples` 2426 throughout and a
frequency of **138.6 / 155.6 / 174.6 / 207.7 / 311.1 Hz**.

**3. Restoring the detector's full band fixes those notes.** `spectralFlux` sums flux above
`ONSET_MIN_HZ = 1000` Hz — a default with its own measured justification in `spectral.mjs`'s header
(strong-peak precision 96.9 % → 100 %). Measuring the same chart against broadband detection:

| `overclock.easy` | default band (≥ 1000 Hz) | full band (≥ 0 Hz) |
|---|---|---|
| notes with a detected onset within ±10 ms | 66 / 92 = **71.7 %** | 90 / 92 = **97.8 %** |
| distance at the 26 failing `lead` instants · ms | 84.1–87.5 | **0.02–6.8** (26 of 26 recovered) |
| detected onsets in the song | 549 | 1159 |

(The two notes that still miss under the full band are both `break` notes, at 11.7 ms and 12.3 ms — a
`break` is drawn at the playfield centre and is not a tap on an attack, so §4.2's attack-voice half does
not apply to it. They are inside the ±10 ms window's neighbourhood rather than on the grid, and they are
not what fails the gate.)

So the notes are real, they sit on their events, and the audio does have an attack there. The
detector's 1 kHz floor is **above** a lead voice playing 138–208 Hz (and the 311 Hz note's neighbours
too), so at those instants it measured a band the music was not in. §4.2 already anticipates the shape
of this: `AUDIO_WITHIN_RATE_MIN` exists so the gate measures the chart rather than the detector. This
measurement's finding is that **80 % was not low enough for a song whose Easy chart leans on low lead
notes.**

**Full-band detection is not a drop-in fix, which is why no threshold was moved here.** Across all
sixteen charts it raises Overclock (Easy 71.7 → 97.8, Hard 80.2 → 97.9) but *lowers* Bloom Theory
(98.7 → 98.7, 97.6 → 95.3, 98.0 → 96.1, 98.5 → 94.9), because dropping the floor below 1 kHz lets bass
and chord-pad energy through and the detector then fires on sustain rather than on attack. A correct
fix is a measurement — per voice, or a band chosen from the lead's own register — not a one-line
constant change.

**What was deliberately not done, and why.** No chart was re-authored and no tolerance was changed:

- The failing chart is **not** the chart. Re-authoring `overclock.easy` onto hats and snares would
  raise this number while making the chart worse — §7.3's point is that a chart is shaped by what the
  arrangement plays, and on Overclock that is the lead.
- `align.mjs`, `spectral.mjs` and the schedules belong to other milestones. Moving a tolerance here
  would make the plan and the history disagree, which is the one thing this milestone's brief forbids.
- A loosened gate would stop catching the mistake the gate exists for.

**So this is recorded as an open finding with a named owner, not as a pass.** The measurement a fix
needs is, per song, the share of notes whose event voice is a low-register `lead` or `bass` attack
below 1 kHz; `overclock.easy` is the chart where that share (26 of 92) is high enough to breach a 20 %
miss budget. Until then `--audio` is reproducibly red on exactly one chart, for this reason, and a
reader who sees it should not go looking for a bad schedule.

### 10.4 What `per song, tier order:` says, and the two `✗` it carries

This block is the **machine half of "confirm the difficulty curve"** — the counterpart of §11's play
session, which did not run. It is therefore the only measured statement about the curve the phase has,
and it is worth reading closely.

**Density orders strictly on all four songs**, with no `✗` on any of the four density lines:

| Song | easy | normal | hard | expert |
|---|---|---|---|---|
| Neon Skyline | 2.16/s | 3.11/s | 4.21/s | 4.68/s |
| Bloom Theory | 1.70/s | 2.89/s | 3.48/s | 4.45/s |
| Overclock | 2.15/s | 3.09/s | 4.25/s | 4.71/s |
| Pixel Heart | 1.86/s | 2.66/s | 3.60/s | 4.79/s |

**The second axis ties on two songs, and that is what the two `✗` mean.** The annotation is
`✗ the same-lane gap does not fall with the tier`, printed for **Neon Skyline** and **Overclock**. It
is not a scatter: on both songs it is a single **tie between Hard and Expert** —

| Song | easy | normal | hard | expert | Verdict |
|---|---|---|---|---|---|
| Neon Skyline | 714 ms | 535 ms | **267 ms** | **267 ms** | tie at hard/expert → `✗` |
| Bloom Theory | 800 ms | 400 ms | 300 ms | 200 ms | strictly falling → clean |
| Overclock | 689 ms | 517 ms | **258 ms** | **258 ms** | tie at hard/expert → `✗` |
| Pixel Heart | 857 ms | 642 ms | 321 ms | 214 ms | strictly falling → clean |

The check is exact about what it measures — `previous > current` for each adjacent pair — so equal
values are reported rather than passed, and that is correct behaviour by the checker. The ties are
real: on those two songs the Expert chart's densest lane recurs at exactly the Hard chart's interval,
267 ms and 258 ms, both far above Expert's 180 ms floor. What separates the two tiers on those songs
is **density and placement**, not worst-case same-lane spacing.

**These `✗` do not fail the gate, and that is deliberate rather than an oversight.** The exit code is
0 and the last line reads `16 chart(s) pass every rule`. The per-song block is *reported*, never
*failed* — `budget.mjs` asserts the monotonicity of the **band table** at module load, and the per-song
*achieved* figures are printed for a reader. So the honest statement is narrower than the one §5.1 used
to make, and §5.1 now says which is which.

Changing it is phase 9's terrain rather than this phase's: a tighter Expert chart would need the
same-lane floor to actually bind, and §5.1's own third bullet shows it binds nowhere. Re-spacing a
chart to make a tie disappear would be authoring for the report rather than for the player.

### 10.5 The self-test, and what it does not cover

`npm run charts:check -- --self-test` exits **0** with all 18 cases: the known-good fixture passes
first, and every rule then refuses its own violation. §9's two mirror cross-checks run there as named
cases. What is *not* covered is `fold.mjs`'s mirror, which since milestone 8 reports a named skip
rather than a match (§5.3) — and, as the top of this section says, nothing covers the paste itself.

---

## 11. The play session

The phase's fourth deliverable is a **human** claim: "Play every chart to confirm the difficulty
curve — Easy clearable by a first-time tester, Expert demanding." This section is where that claim is
either recorded or recorded as absent. **It is absent.** No device and no first-time tester were
available to the turn that ran the gate, so the session was not played, and there is no cleared /
attempts / health / worst-tier data to transcribe.

That is stated rather than filled, following `gameplay-tuning.md`'s vocabulary: a `TBD` cell means
*nobody supplied this fact*, and a cell that says why is a **record of an absence, not an empty cell**.
So every row below reads `not measured — …` with the reason, and the two verdicts the phase names are
written as **untested** rather than passed. Dressing an absence as a verdict is the one unrecoverable
outcome here — it is exactly what phase 4's milestone 7 refused to do, and §11's shape copies that
precedent.

### 11.1 The run sheet

The fields are the phase plan's own, one row per chart. Nothing in the right-hand columns exists,
because nothing was played.

| Chart | cleared | attempts | health left | worst tier | first wrong | feel |
|---|---|---|---|---|---|---|
| Neon Skyline Easy | not measured — no device | — | — | — | — | — |
| Neon Skyline Normal | not measured — no device | — | — | — | — | — |
| Neon Skyline Hard | not measured — no device | — | — | — | — | — |
| Neon Skyline Expert | not measured — no device | — | — | — | — | — |
| Bloom Theory Easy | not measured — no device | — | — | — | — | — |
| Bloom Theory Normal | not measured — no device | — | — | — | — | — |
| Bloom Theory Hard | not measured — no device | — | — | — | — | — |
| Bloom Theory Expert | not measured — no device | — | — | — | — | — |
| Overclock Easy | not measured — no device | — | — | — | — | — |
| Overclock Normal | not measured — no device | — | — | — | — | — |
| Overclock Hard | not measured — no device | — | — | — | — | — |
| Overclock Expert | not measured — no device | — | — | — | — | — |
| Pixel Heart Easy | not measured — no device | — | — | — | — | — |
| Pixel Heart Normal | not measured — no device | — | — | — | — | — |
| Pixel Heart Hard | not measured — no device | — | — | — | — | — |
| Pixel Heart Expert | not measured — no device | — | — | — | — | — |

A `—` in a cell is not a zero and not a pass: it means the field applies only to a run, and no run
happened. Where a fact *is* known to be absent for a stated reason, `gameplay-tuning.md` prefers the
stated form over the dash, which is why the `cleared` column says `not measured — no device` rather
than `—`.

### 11.2 The two verdicts

**Easy clearable by a first-time tester — NOT TESTED.** This is a human claim and cannot be
machine-substituted, which is why no part of §10 stands in for it. §10.4 measures that Easy is the
sparsest tier on all four songs and inside every band; it does **not** measure whether a person who has
not played this build can clear one. The correct reading is the phase plan's own fallback: *"not tested
by a first-time tester"*, recorded as a limitation rather than a pass.

**Expert demanding — NOT TESTED, and not contradicted.** The play-side claim is that per song the
Expert row shows more attempts, less health left or a worse worst-tier than the Hard row, so the ladder
orders itself on every song. No row exists to compare. The **machine** half does hold and is in §10.4:
density orders strictly easy < normal < hard < expert on all four songs. The same-lane-gap axis ties
Hard and Expert on Neon Skyline and Overclock, which is the one place the machine half is weaker than
§5.1 once claimed — and it is evidence *against* overstating "the curve is confirmed", not for it.

So: **the curve is consistent with the design on the machine axis, and unconfirmed by play.** The
phase's fourth deliverable is the second half of that sentence, and it is open.

### 11.3 The row mechanic

The row mechanic gets its own row, because it is the newest thing on the playfield and the only place
the fold is judged by a player rather than measured. It is also the thinnest claim in the phase, so it
is worth stating precisely rather than implying otherwise:

**Only the four Hard charts move their timeline.** Every Easy and Normal chart is constant at 4 rows
(§5.2's policy), and every Expert chart is constant at 6 — so "does the row mechanic read as
anticipated rather than reacted" applies to **four charts, not eight**, and the Expert charts never
ask for a swipe at all.

| Question | Answer |
|---|---|
| Did the swipes read as anticipated rather than reacted? | not measured — no device |
| What did the chart feel like after a deliberately missed change? | not measured — no device |
| Which charts ask the question? | the four Hard charts (4 → 5 → 6); Expert is constant at 6 |

What *is* measured about the fold is §5.3's table, from the shipped charts' own `charts:check` report:
at 2 rows each Hard chart has a negative worst gap and 4 notes inside a ringing hold, and at 3 rows and
above each is clean. That is the cost of a missed change measured from the data. It is not a report of
what it feels like.

### 11.4 What the on-device pass would have to show

Left as the conditions a future session must meet, so the absence is actionable rather than just
declared. Each is checkable at the phone and none needs new code:

1. **Sixteen runs minimum**, at the default note speed, one per chart, recording the run sheet's six
   fields. A first-time tester is required for the Easy rows specifically — the implementer's own clear
   does not satisfy "clearable by a first-time tester".
2. **Easy: four clears**, with attempts recorded even when the first attempt clears. A zero-attempt
   Easy row is the evidence §11.2 needs.
3. **Expert: four rows that show more attempts, less health, or a worse worst-tier than the matching
   Hard row** — on every song, not on average. If a song inverts, that song's chart is the thing to
   re-author (§5.1: the bands are the policy; a chart outside its tier is an authoring error).
4. **The four Hard rows** answer §11.3's two questions, once each after a deliberately missed change.
5. **If Easy proves unclearable** because thirteen consecutive misses kill before a player finds their
   feet, that is `HEALTH_DELTA` and therefore **phase 9's**, not a chart edit and not a constant moved
   quietly here. The record must say so in that case rather than re-authoring Easy to fit.

Until a session does that, the honest status of the phase's play deliverable is: **the charts exist,
the gate passes, the machine axis of the curve is measured, and the human axis is not.**
