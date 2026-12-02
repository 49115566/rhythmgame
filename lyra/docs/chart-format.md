# The chart format

A chart is the authored record of *which fingers go where, when* — the file that turns a generated
song into a playable level. Sixteen of them ship (four songs × four difficulties), each hand-authored
as data, and `lyra/src/game/chart.ts#parseChart` is the one function that decides whether a given file
is one.

This document states the format field by field, the **grid rule** that fixes a note's time, the
difficulty budgets with the measurement they were checked against, and the per-song facts an author
needs in front of them. It is a specification, not a tutorial: where it says "must", `parseChart`
throws, and where it says "should", `charts:check` reports.

**Status at the end of milestone 1.** The format, the budgets, the row policy and the supply
measurement are settled and machine-readable (`tools/validate-charts/budget.mjs`,
`supply.mjs`, `fold.mjs`); the sixteen charts do not exist yet. So this document's §4 (the rules
`charts:check` enforces) names where each rule lives and what it will refuse, and the two sections
that need the authored charts — the report as run at phase close, and the play session — are
milestone 9's and are marked as owed. Where the approved phase plan predicted a number that the
measurement contradicted, §8 states the correction as a correction.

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
neon-skyline   easy    L3    rows 4    92 notes  1.94/s  peak 7/2s  minGap 412ms  sim 2  hold 11%  break 3  strong 88%  first 8571ms  ✓
```

plus a summary block with the per-tier totals, the within-song monotonicity check, and the inventory
(`16 present, 0 missing, 0 unexpected`). The report is **printed, never written to a second file** —
the chart is the record, and a second copy of these facts is a number that can drift.

`--partial` reports not-yet-authored pairs as `missing` and exits 0 if every present chart passes
(milestones 3–7 use it). The plain command exits 1 on any missing pair and is the phase gate
(milestone 8).

**Owed by milestone 9:** the report as run at phase close, pasted here, because §3.4 says "the
validator's report is part of 'done'" and a report that lives only in a terminal scrollback is not
part of anything.

---

## 5. The budgets

### 5.1 The band table

Transcribed as data in `tools/validate-charts/budget.mjs#BUDGETS`. They are bands, not targets: the
validator asserts *membership*, and the tier ordering within each song is itself asserted, which is
the machine-checkable half of "confirm the difficulty curve".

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
- **Monotone, per song.** `notesPerSecond(easy) < … < notesPerSecond(expert)` and
  `minSameLaneGap(easy) > … > minSameLaneGap(expert)`, plus the other six axes. `budget.mjs` asserts
  the ladder's consistency at module load, so a one-line edit that inverts it fails at import rather
  than shipping sixteen charts against an impossible curve.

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
(milestone 9's session), not from `events.json`.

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

## 9. What is owed, and by which milestone

| Owed | Milestone |
|---|---|
| `charts:check` itself, with the six rules and its `--self-test` | 2 |
| The schedule format and the expander (with the alias exclusion of §3) | 3 |
| The sixteen charts | 3–7 |
| The generated chart retired; §5.3's fold table replaced by the shipped charts' own report | 8 |
| The report as run at phase close (+ `--audio`), and the play session | 9 |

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
