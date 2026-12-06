# The chart format

A chart is the authored record of *which fingers go where, when* — the file that turns a generated
song into a playable level. Sixteen of them ship (four songs × four difficulties), each hand-authored
as data, and `lyra/src/game/chart.ts#parseChart` is the one function that decides whether a given file
is one.

This document states the format field by field, the **grid rule** that fixes a note's time, the
difficulty budgets with the measurement they were checked against, and the per-song facts an author
needs in front of them. It is a specification, not a tutorial: where it says "must", `parseChart`
throws, and where it says "should", `charts:check` reports.

**Status at phase 5's close, with phase 1's changes marked.** All sixteen charts exist and
`npm run charts:check` passes every rule on all of them (§10). The two sections that need the authored
charts are written rather than owed: **§10** is the report as run at phase close, with the plain gate
and the decoded-audio cross-check pasted verbatim and dated; **§11** is the play session, and it was
**not run** — no device and no first-time tester were available — so it records a stated absence in
`gameplay-tuning.md`'s vocabulary rather than a verdict nobody produced. Two findings came out of the
gate run and each is recorded where it belongs rather than smoothed over: the audio cross-check fails
on one chart for a **detector-band** reason diagnosed in §10.3, and the per-song tier ordering reports
ties on the same-lane-gap axis, described in §10.4 (two songs at phase 5's close, **four** after phase
1's re-authoring, §10.4 says which and why). Where the approved phase plan predicted a number that the
measurement contradicted, §8 states the correction as a correction.

**Phase 1 added §4.8** (the per-hand gap) and re-authored all sixteen charts against it; §4's intro
names it alongside the lane policy and the hold-duration rule as the three rules that are this
document's policy rather than §3.4's. Where phase 1 moved a figure this document owned, the figure
carries both readings rather than only the new one: §5.3 (the fold), §8.4(b) (hold durations), §10.1
(a fresh paste), §10.4 (four `✗` rather than two) and §10.5 (29 self-test cases rather than 24).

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
  "schemaVersion": 3,
  "songId": "neon-skyline",         // one of lyra/src/assets/types.ts#SONG_IDS
  "difficulty": "expert",           // one of DIFFICULTY_IDS
  "level": 15,                      // the medallion's number, positive
  "levelSuffix": "+",               // optional; a 13+ is level 13 with suffix "+"
  "bpm": 168,                       // the song's tempo, positive
  "offsetMs": 0,                    // must be 0 — see §4.6
  "lanes": [                        // required, 2–6 ids, at least one a side
    "upperLeft", "upperRight", "lowerLeft", "lowerRight"
  ],
  "notes": [                        // required, non-empty, strictly increasing in file order
    { "timeMs": 8571, "lane": "upperLeft", "type": "tap" },
    { "timeMs": 9286, "lane": "upperLeft", "type": "flick" },
    { "timeMs": 11429, "lane": "upperLeft", "type": "laneChange", "durationMs": 1071, "toLane": "left" },
    { "timeMs": 15714, "lane": "left", "type": "hold", "durationMs": 1429 },
    { "timeMs": 37143, "lane": "upperLeft", "type": "break" }
  ]
}
```

The five example notes are `neon-skyline.expert.json`'s own first tap, first flick, first lane change,
first hold and first break, verbatim: one of each type, taken from the file rather than invented, so a
reader can diff this block against the committed chart.

### `notes` — the five types

| `type` | Extra field | Gesture |
|---|---|---|
| `tap` | — | touch the target |
| `flick` | — | flick; the motion axis is the **negation** of the lane's outward direction |
| `laneChange` | `durationMs` (> 0) **and** `toLane` (a different lane id) | press at the head target, drag along the arc's chord, release inside the end ring |
| `hold` | `durationMs` (> 0) | touch and keep the finger down for the duration |
| `break` | — | a break-phase note, drawn at the playfield centre |

`durationMs` belongs to a `hold` and to a `laneChange`; `toLane` belongs to a `laneChange` alone. That
is enforced from both ends — a missing field on the type that means it and a present field on the type
that does not are both errors — because a hold record edited down to a tap without deleting
`durationMs` is exactly the copy-paste mistake a permissive reader would play as a tap nobody meant to
write.

The arc's `durationMs` has the hold's rule and one more: it must be **greater than zero**, never zero.
A zero-length arc is a gesture with no length, so it would settle at its head and judge as a release
that never moved. `parseChart` rejects it by name, and `authoring.mjs` refuses to emit one — the
expander resolves the arc's *end* position against the event the synth wrote there, exactly as it
resolves a hold's, so the two gestures share one rule rather than two spellings of it.

`toLane` must be a lane id the layout draws and must differ from `lane`: an arc moves the note to a
different lane. Whether it is on the **same side**, whether the starting lane is its side's last open
lane, and whether the arc would end a side closed are authoring constraints, not format ones — they
live in `lanes.ts#laneInvariantFindings` (§4.3) and `charts:check` reports them. The format only
rejects an arc that goes nowhere.

A `laneChange` and a `flick` are both headed gestures and neither is the other. The flick's axis is
always inward (`judgement.ts`, `wireframe-mapping.md`); the lane change's axis is the chord between
its two lane targets, and its head marker points **+x** along that chord (D2). That deviation is
recorded in `wireframe-mapping.md` rather than here.

### The two warts

**`lane` is required on every note, including `break`, and is ignored for `break`.** A break is drawn
at `PLAYFIELD_CENTRE` and never travels a lane. The field is still authored because a rectangular
record is what makes the validator's table one row per field rather than a per-type field matrix; a
break's lane must still be an id `LANE_ORDER` knows, but it need not appear in the header's `lanes`.

**A note may name a lane the opening set does not list, and it is legal.** `lanes` states the lanes a
chart *opens* with, not the lanes it is allowed to use: a lane change closes its start lane for the
rest of the song, so a note authored on a closed lane is **folded onto the nearest open lane on the
same side** (`lanes.ts#foldLane`, §5.3) rather than refused. That is a deliberate loosening of v2's
per-note range rule (D6), and the fold *is* the behaviour: a validator that refused the file would
take the fallback away from every player who misses a lane change, which is precisely the case the
mechanic exists to survive. The cost is the other direction — an id that is real but closed folds
silently, with no symptom — which is why the acceptance is asserted in the checker rather than left
implicit.

### `lanes` — the opening lane set

`lanes` is **required**. It names the lanes in effect from 0 ms, as ids, and it has its own rules
(`chart.ts#parseLanes`):

- **2–6 entries**, one id per entry, from `LANE_SET_SIZES`;
- **at least one lane on each side** — a chart with a side closed entirely has no target there at
  all, so it is not a chart the game can play;
- **no duplicates**, checked on the **raw array** before normalisation, because `laneSetOf` dedupes
  by design and validating after it would turn a repeated id into a pass.

The order an author writes is **not** constrained: the reader normalises to `LANE_ORDER` order, so
every later reader sees one canonical set and the determinism claim below has an order to mean. All
sixteen committed charts open on the four corners (`upperLeft`, `upperRight`, `lowerLeft`,
`lowerRight`) — not the first four of `LANE_ORDER`. The fifth and sixth lanes become reachable only by
a lane change, which is §5.2's intent: the mechanic is how a chart grows.

### `level` and `levelSuffix`

The medallion's number on §3.3's 1–16+ scale, not the tier. `13+` is `level: 13, levelSuffix: "+"`.
`handoff.ts#SONG_LEVELS` currently holds the table and is the fallback for a pair with no chart;
`charts:check` asserts a chart's level equals it, so §3.3 stays a *checked* fact rather than a table
two files disagree about.

### Key order and formatting

Every file is 2-space indented with a trailing newline, and the header's key order is
`HEADER_KEYS`' (`chart.ts`): `schemaVersion`, `songId`, `difficulty`, `level`, `levelSuffix`, `bpm`,
`offsetMs`, `lanes`, `notes` — so `lanes` sits between `offsetMs` and `notes`, and `levelSuffix`
between `level` and `bpm`. The order is a property of the expander's serialiser, not of
`JSON.stringify`'s insertion order, because `authoring.mjs --check` compares the committed file byte
for byte with what it re-derives — the same byte-compare idiom `assets:check` applies to the committed
art.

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

### Lane changes resolve the same way

A continuous gesture's **end** is an authored `(bar, beatInBar)` position too, and resolves to the
event the synth wrote there — not to `timeMs +` a duration computed by arithmetic. A `hold`'s end and
a `laneChange`'s end are one rule with one name (`authoring.mjs`): the expander resolves both, sets
`durationMs = endMs − timeMs`, and **asserts it is positive**, so a zero-length gesture cannot be
emitted in the first place.

This is why the arc has a real duration rather than a nominal one. The synth's grid is not exactly
uniform (§3's table: Overclock's `samplesPerBeat` is 15,206.8966), so an arc spanning three beats is
not three times an arc spanning one, to the millisecond. Resolving the end position is what makes the
arc's length a fact about the audio rather than a rounding of the author's intent.

Every bar of all four songs carries a `beatInBar: 0` event — **36/36, 32/32, 36/36, 28/28,
verified** — so any bar's downbeat is a legitimate anchor for a note or for a gesture's end, on every
song.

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

Three rules in this section are **policy rather than §3.4's**, and they are stated here because
`charts:check` gates them and a reader deserves to find them in the specification rather than in a
validator's source: the **lane policy** (§5.2), the **half-bar-to-two-bars hold rule** (§4.1), and the
**per-hand gap** (§4.8, added by phase 1). The §3.4 table above stays six rules: a rule this document
adds is not retroactively one of them, and `project-description.md` is an input this document reads
rather than edits.

| §3.4 rule | Where | Verdict on violation |
|---|---|---|
| 1. Times monotonically increasing and inside the audio's real duration | `chart.ts#parseNotes` | throw at load, naming the note index |
| 2. Lanes valid for the note type | `chart.ts#parseNote` (§4.1) | throw at load for an id the layout does not draw, naming the note index; a real-but-closed id folds rather than throws |
| 3. Each tap/hold onset within tolerance of a real transient | `lyra/scripts/validate-charts.ts` + `tools/validate-charts/align.mjs` | `charts:check` finding |
| 4. No same-lane overlap; holds do not collide with the next note | `validate-charts.ts` | `charts:check` finding |
| 5. Density and max simultaneous within the per-difficulty budget | `validate-charts.ts` + `budget.mjs#checkBudgets` | `charts:check` finding |
| 6. At least one BREAK section, and break notes sit inside it | `chart.ts#breakNotesOutsideSection` + `validate-charts.ts` | `charts:check` finding |

### 4.1 Lanes are ids, not ranges

Rule 2 as v3 states it, which is narrower than §3.4's wording:

> A non-`break` note's `lane` (and a `laneChange`'s `toLane`) must be an id `LANE_ORDER` draws.
> Membership of the header's opening set is **not** required.

v2's rule was a range — `0 … rowCountAt(rows, note.timeMs) − 1` — because a note there authored a
*local index* into the lanes live at its own instant, so the valid indices moved with the row count.
v3 authors a name instead, so the only lane-shaped rejection left is "an id the layout does not draw".
A lane change closes its start lane for the rest of the song, and a note authored on a closed lane
**folds onto the nearest open lane on the same side** (`lanes.ts#foldLane`, §5.3).

That makes the failure mode the opposite of v2's, and it is the one §2's second wart states: a typo'd
id that names a real lane folds silently rather than throwing, which is why the fold's acceptance is
asserted rather than left implicit. The direction that must never be silent — playing a note in a lane
the author never named — is still impossible, because a fold only ever lands on a lane the current set
has open.

`break` is exempt from the fold as well as from the set (its lane carries no meaning — §2's first
wart).

**A sustain's length is bounded too, and that is the half-bar-to-two-bars rule.** A `hold` or a
`laneChange` must last between half a bar and two bars of its own song, computed from the chart's
`bpm`:

```
barMs / 2 − 1  ≤  durationMs  ≤  barMs × 2 + 1
```

`lyra/scripts/validate-charts.ts#laneFindings` enforces it on both types (an arc is a gesture that
lasts, so it has the hold's rule), and it lives there rather than in `budget.mjs` because the bound is
a function of the **song**, not of the difficulty — there is no per-tier cell to put it in. The 1 ms
of slack is the chart's own resolution (`round(sample / 44.1)`), and it exists because at 168 bpm half
a bar is 714.286 ms while the shortest legal hold an author can write is 714 ms; a strict comparison
would refuse the first legal hold. §8.4(b) records what the sixteen charts actually use, and phase 1's
re-authoring is what started using the band's lower half.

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

**As run at phase close this gate is red on one chart**, `overclock.easy` at 71.0 %, and §10.3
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
- The lane policy in §5.2.

### 4.7 The report's line shape

One line per chart, so two runs can be compared with `diff`:

```
bloom-theory    easy       L2     lanes 4  76 notes  1.73/s  peak 5/2s  minGap 400ms  hand 400ms  sim 1  hold 5%  break 3  strong 88%  first 6400ms  ✓
```

That is not an invented illustrative line: it is the real first row of §10's report, because an
example nobody can find in the pasted output is a second copy of the format that can drift.

**`hand` is phase 1's column**, inserted between `minGap` and `sim`. It is the chart's measured
`minSameSideGapMs` (§4.8) — the tightest gap one hand gets between two of its notes — and it sits
beside `minGap` because the two are one rule at two levels: one finger's lane, one hand's side. Phase 5
pasted this line without it; the columns that moved when it appeared are named in §10.1.

plus a summary block with the per-tier totals, the within-song monotonicity check, and the inventory
(`16 pairs: 16 present, 0 missing, 0 unexpected`). The report is **printed, never written to a second
file** — the chart is the record, and a second copy of these facts is a number that can drift.

`--partial` reports not-yet-authored pairs as `missing` and exits 0 if every present chart passes
(milestones 3–7 used it). The plain command exits 1 on any missing pair and is the phase gate, run at
phase close in §10.

**The report as run at phase close is §10.** It is pasted there with its command line and date rather
than here, because §3.4 says "the validator's report is part of 'done'" and a report that lives only
in a terminal scrollback is not part of anything.

### 4.8 One hand plays one thing at a time (the per-hand gap)

Phase 1's rule, and the first rule in this document stated about a **hand** rather than about a lane
or a header. Its definition, quoted from the approved phase plan:

> A note is **busy** for its own commitment: `durationMs` for a `hold` or `laneChange`,
> `GESTURE_SAMPLE_WINDOW_MS` for a `flick`, nothing for a `tap`. A note's **side** is
> `lanes.ts#LANE_SIDES[note.lane]`. For two notes on the same side, in time order, the gap is
> `later.timeMs − (earlier.timeMs + earlier's busy time)`. Every same-side pair must have a gap of
> at least `BUDGETS[tier].minSameSideGapMs`. `break` notes are exempt.

The rule is `lyra/scripts/validate-charts.ts#handFindings`; the floor is the `minSameSideGapMs` cell of
`tools/validate-charts/budget.mjs#BUDGETS` (§5.1); `summarise` measures the same quantity as
`minSameSideGapMs` / `sameSidePairs` so the report can print it (§4.7). **Every** same-side pair is
checked, not only consecutive ones: a note that starts inside a long hold is not consecutive with the
hold's head, and a consecutive walk misses 114 of the baseline's 1231 involved notes.

**The three commitment times, and where each comes from.** The gap is measured from the earlier note's
**end**, and "end" is the time the *hand* is free again — not the time the note's own body ends:

| Note type | Busy for | Source |
|---|---|---|
| `hold`, `laneChange` | its `durationMs` | the chart's own field; §4.1 bounds it to half a bar–two bars |
| `flick` | **120 ms** | `GESTURE_SAMPLE_WINDOW_MS` in `lyra/src/game/tuning.ts` — the window `measureMotion` reads the swipe's speed over, imported rather than restated |
| `tap` | nothing | a tap is a press and a release; the finger is free on the frame it lands |

A flick's 120 ms is the one judgement call in the table, and it is the demanding reading: the
re-authoring measured **57** baseline pairs that exist only because a flick is committed (54 at
Expert, 3 at Hard). Treating a flick as instantaneous would have made the charts easier to author
against than they are to play.

**`break` is exempt, and since phase 1 the exemption has a subject.** A `break` is drawn at
`PLAYFIELD_CENTRE` and never travels a lane, so neither hand's reach plays it (§2's first wart; the
same reason §4.3 and `chart.ts` exempt it). At the phase-1 baseline **no** break sat strictly inside a
same-side sustain. After the re-authoring **one does**: `pixel-heart.expert` moves a break to 34286 ms
and it now falls inside a hold on `lowerLeft` running to 36000 ms — a pair on the *left* side by the
rule's definition, which the exemption is exactly what keeps out of `handFindings`. That is the case
the exemption was written for, arriving after the fact, and it is why the rule states the exemption
rather than relying on the measurement that once showed it was free.

**Why the rule is per-side, and why the fold cannot invalidate it.** `lanes.ts#foldLane` resolves a note
on a closed lane to *the nearest open lane on the same side* (its branch 3, keyed on
`LANE_SIDES[authored]`), so **a fold never moves a note across the centre**. A per-side count is
therefore invariant under the fold; a per-lane one is not, which is why the same-lane rule *can* be
violated by a fold and this one cannot. The measurement confirms it rather than merely arguing it: with
all sixteen charts re-authored, **all 49 reachable lane sets are clean on every chart and every
hold overlap is gone** — up from 2–28 clean sets per chart at the baseline (§5.3). A chart that is
per-hand legal is fold-legal by construction, and §5.3 is that corollary measured 784 times.

**The Expert decision, with its measurement.** The request allowed an exception at Expert; this phase
did not take one. Expert's floor is **180 ms**, the same cell the ladder gives it, and there is no
tier-shaped hole in the rule. The re-authored Expert charts measure a same-side **minimum of
180–237 ms** and a **median of 214–357 ms** — so the floor is reached on Bloom Theory Expert at exactly
180 ms and cleared everywhere else, and the charts stayed demanding rather than being flattened. The
floor was not made lower because at 120 ms per hand Expert's density band (4.2–5.0 notes/s) would need
attack instants its music does not supply: `supply.mjs` puts two-hand capacity at 217–317 against
193–207 notes, so 180 ms is what the music can carry. The phase set a **per-hand floor**; it did not
make Expert easy.

**The census, in one line: 822 same-side pairs under their tier's floor at the baseline, 0 after.**

#### The census, before and after, and how the notes moved

The before-column is the committed baseline table in `budget.mjs`'s header, quoted **verbatim** —
that table *is* the phase's baseline, and re-deriving it here would risk a third copy. Counting rule:
every same-side pair, `break` exempt, commitment times as above.

| chart | notes | pairs | involved | inside a sustain | after one | hand-rate | worst ms |
|---|---|---|---|---|---|---|---|
| bloom-theory easy | 76 | 7 | 11 | 4 | 3 | 0 | −800 |
| bloom-theory normal | 127 | 50 | 67 | 13 | 1 | 36 | −1400 |
| bloom-theory hard | 153 | 75 | 118 | 15 | 5 | 55 | −1400 |
| bloom-theory expert | 196 | 47 | 66 | 25 | 5 | 17 | −1400 |
| neon-skyline easy | 92 | 7 | 11 | 4 | 3 | 0 | −715 |
| neon-skyline normal | 131 | 15 | 22 | 11 | 1 | 3 | −1250 |
| neon-skyline hard | 179 | 90 | 142 | 15 | 5 | 70 | −1250 |
| neon-skyline expert | 199 | 124 | 179 | 20 | 9 | 95 | −1250 |
| overclock easy | 93 | 8 | 12 | 4 | 4 | 0 | −690 |
| overclock normal | 135 | 18 | 25 | 8 | 2 | 8 | −1034 |
| overclock hard | 187 | 93 | 148 | 15 | 5 | 73 | −1207 |
| overclock expert | 207 | 119 | 177 | 18 | 8 | 93 | −1207 |
| pixel-heart easy | 76 | 7 | 11 | 4 | 3 | 0 | −858 |
| pixel-heart normal | 107 | 15 | 20 | 12 | 2 | 1 | −1500 |
| pixel-heart hard | 145 | 74 | 116 | 15 | 5 | 54 | −1500 |
| pixel-heart expert | 193 | 73 | 106 | 29 | 6 | 38 | −1500 |
| **sixteen** | **2296** | **822** | **1231** | **212** | **67** | **543** | |

The after-column is one number: **0 pairs, 0 findings, on all sixteen**, with every chart's
`minSameSideGapMs` now inside its floor (Easy 400–535, Normal 300–327, Hard 258–308, Expert
180–237 ms, each against 380 / 300 / 240 / 180) and `handFindings` silent. The type census is
unchanged — 2023 `tap` / 122 `flick` / 40 `laneChange` / 63 `hold` / 48 `break`, 2296 notes — so
nothing was thinned or retyped to clear a pair.

**Which lever each note took**, measured by pairing notes across the two trees on identical `timeMs`
and, within an instant, by lane then type (an instant that kept its notes is unambiguous; the 399
instants that did not are counted as re-timed):

| | notes |
|---|---|
| changed attack instant | **399** |
| kept their instant (and were paired) | **1897** |
| …of those, changed lane **across the centre** (a side change) | **531** |
| …of those, changed lane **within their own side** | **174** |
| …of those, also changed `durationMs` (the shorten lever) | **119** |
| added, removed, or retyped | **0** |

So the split is **705 notes re-laned (531 of them across the centre) against 399 re-timed**, with 119
of the re-laned notes also shortened. The per-chart re-time counts — 0, 27, 40, 0 (Bloom E/N/H/X), 8, 12, 34, 44 (Neon),
8, 20, 91, 44 (Overclock), 0, 14, 48, 9 (Pixel) — reproduce the schedule
headers' recorded re-time counts exactly (bloom hard 40, neon expert 44, overclock hard 91, overclock
expert 44, pixel hard 48, pixel expert 9), which is the cross-check that the pairing method is sound.
The honest headline is "399 notes changed instant; 1897 kept theirs, of which 705 changed lane and 531
of those crossed the centre" — **not** a decomposition of the baseline's 383 must-re-time notes, because
a re-time can free an instant that a different note then occupies.

*Provenance.* Before-tree `47a9cdf`, after-tree **`9ef8854` + this milestone's working tree**,
**2026-12-06 (UTC)**, node **v24.18.0**, `tsx` **4.23.15**. The after-column is
`npm run charts:check` (§10.1); the movement figures are arithmetic over
`lyra/charts/**/*.json` at the two trees, and the before-column is the committed header above.

> **212 or 213?** A naive `gap < 0` sweep over the baseline returns **213** pairs. The committed rule
> returns **212** because it counts a note inside a *sustain* in front of it, and one of the 213 has a
> **flick** in front instead (`bloom-theory.expert`, one flick-committed pair). Both readings are
> defensible; §4.8's definition admits both as findings, and the census table uses the committed 212
> so the before-column matches the number milestone 1 recorded. A reader who re-does the sweep and
> lands on 213 has not found an error.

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
| min same-side gap, ms (one hand's floor, §4.8) | ≥ 380 | ≥ 300 | ≥ 240 | ≥ 180 |
| max concurrent notes (overlapping `[timeMs, endMs]`) | 2 | 2 | 3 | 3 |
| hold share of notes | ≤ 0.15 | ≤ 0.20 | ≤ 0.25 | ≤ 0.25 |
| tap share floor | ≥ 0.65 | ≥ 0.55 | ≥ 0.45 | ≥ 0.35 |
| lane-change share (`laneChange` notes / total), a **band** | 0.007–0.019 | 0.010–0.022 | 0.012–0.026 | 0.014–0.028 |
| demanding share ceiling (`laneChange` + `flick`) | ≤ 0.25 | ≤ 0.35 | ≤ 0.50 | ≤ 0.60 |
| break notes per chart | 2–3 | 2–4 | 3–5 | 3–6 |

The type mix is **two** rows since phase 5 rather than one `slide + flick` ceiling (§5.2 says what each
number is for). Both are re-derived numbers rather than transcribed intentions, so here is what the
sixteen committed charts actually measure against them — denominator the chart's own note count:

| Measurement | easy | normal | hard | expert | Band |
|---|---|---|---|---|---|
| lane-change share, measured | 1.08–1.32 % | 1.48–1.87 % | 1.60–2.07 % | 1.93–2.07 % | inside every tier's band |
| demanding share, measured | 1.08–1.32 % | 3.70–4.67 % | 4.58–5.03 % | 9.18–16.08 % | inside every ceiling |
| **`maxConcurrent`, measured** | **1** | **1** | **1** | **1** | inside every ceiling (2/2/3/3) |

**The `maxConcurrent` row is a re-derivation, and it did not move.** Phase 5's plan (decision 1)
expected it to rise to 2 or 3, because holds were re-timed from one *beat* to between half a bar and
two bars and two ringing holds could then overlap. The measurement disagrees, and the measurement is
what this document records: **every one of the sixteen charts reads 1**, so the band's ceiling is a
limit nothing in the set comes close to.

- **The method**, so the number can be re-derived rather than taken on trust: an edge sweep over every
  note with a `durationMs` — the interval `[timeMs, timeMs + durationMs]`, with an end counted
  *before* a start at the same instant (a lane that frees at `t` can be claimed at `t`). The peak of
  the running count is `maxConcurrent`. That is the same interval arithmetic
  `summary.maxConcurrent` in `budget.mjs` uses and the same `minSameLaneGapMs` measures.
- **Why it reads 1**: no two sustains of any length are ever ringing across the same instant — the
  re-authoring spaces them so a chart with four holds in it has nowhere to stack two. It used to be
  explained by "every hold is exactly one bar", and that is no longer true: phase 1 shortened 119
  notes and most holds now use the band's lower half (§8.4(b)), which makes the spacing argument the
  load-bearing one rather than the duration uniformity. The figure itself did not move — still **1**
  on all sixteen.
- **So this is a confirmation, not a correction.** The plan's wording allows either ("as a correction
  if it moved and as a confirmation if it did not"), and writing a 2 or 3 into this row to match the
  expectation would be a number no chart supports. Two consequences worth stating: the band is real
  headroom rather than a bound the data sits against, and a chart that *did* stack two one-bar holds in
  different lanes would read 2 — which every tier admits, so the rule's teeth are intact for the next
  re-authoring.
- **What phase 5's type-mix rows replace.** The rows above replace a single `slide + flick share
  ceiling` (≤ 0.15 / 0.25 / 0.35 / 0.45). That row described v2's union of two gestures as one
  throttle; v3 needs the arc **count** expressed as a share (the band, which `LANE_POLICY`'s exact
  count makes a reachability statement) *and* the union as a ceiling (which refuses "the retired
  slides became taps, or nothing"). Keeping the old row beside the new ones would put two
  contradictory rules on one page. `budget.mjs#BUDGETS` carries the two fields and no alias.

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
- **`minSameSideGapMs` is the same ladder, one level out, and that is the argument for it.** A hand
  reaches across the three targets on its own side, so "one finger cannot separate two notes in one
  lane" and "one hand cannot separate two notes on one side" are one statement about different
  targets — one finger's lane, 380 ms at Easy; one hand's side, 380 ms at Easy (§4.8). Reusing the
  ladder rather than inventing a second one is deliberate: a second ladder would need a second
  justification, and this way the cell joins `budgetPolicyFindings`' monotonicity check for free ("a
  harder tier may not require a wider per-hand gap"). The alternative the phase plan measured and
  refused was the **judgement-window ladder** (215/195/175/160 ms), which is cheaper — 532 pairs
  instead of 822 — but reasons from a *grading* tolerance rather than from how fast a thumb moves, and
  at Easy would let `minSameLaneGapMs` be more than twice `minSameSideGapMs`, i.e. a hand could play
  two targets faster than one finger could re-hit one target. Expert is 180 ms with **no tier-shaped
  exception**; §4.8 records the decision and its measurement.
- **`breakCount` is a range.** Pixel Heart's whole BREAK section supplies 11 attack instants, so a flat
  "N breaks per chart" would be unsatisfiable there. The range is checked against the section's own
  supply (§7).
- **Monotone, in the table.** `notesPerSecond` rises and `minSameLaneGapMs` (and `minSameSideGapMs`)
  falls from easy to expert, along with the other axes, as a property of `BUDGETS` itself. `budget.mjs`
  asserts that at module load, so a one-line edit that inverts the ladder fails at import rather than
  shipping sixteen charts against an impossible curve. **The assertion is about the bands, not about
  achieved chart values**: `charts:check` prints the per-song ordering separately and does not fail on
  it, and after phase 1's re-authoring **all four songs tie** on same-lane gap (§10.4). Density, the
  axis the curve is mostly about, orders strictly on all four songs.

### 5.2 The lane policy

`budget.mjs#LANE_POLICY`. The lane mechanic replaced the row timeline in v3, and it is a *second*
difficulty axis rather than a freedom: an arc moves which lanes exist, so a missed one does not make a
chart easier, it makes it harder — the notes on the lane that never opened fold onto a neighbour. The
policy therefore states **exactly how many arcs each tier asks for**, and it is a floor *and* a
ceiling:

| Tier | Arcs per chart | Measured minimum spacing | Opening set |
|---|---|---|---|
| easy | **1** | — (one arc cannot be spaced against another) | the four corners |
| normal | **2** | ≥ 9.1 bars | the four corners |
| hard | **3** | ≥ 4.2 bars | the four corners |
| expert | **4** | ≥ 4.2 bars | the four corners |

The spacing column is not a policy number but the measurement `charts:check` prints in its
`per tier:` block: the minimum, over every chart at that tier, of the gap from the earlier arc's
authored **end** to the later arc's **head**. The policy's own floor is
**`LANE_CHANGE_MIN_SPACING_BARS = 4`**, and every tier clears it with room — Normal's 9.1 bars is what
two arcs across a whole chart looks like, and Hard's and Expert's 4.2 is the floor actually binding.

That measurement is **head-to-tail**, and the choice is deliberate (the phase plan's risk 3 names the
two readings): an arc is not finished until it *settles*, so a two-bar arc's body must not sit on top
of the next arc's head. The looser head-to-head reading would allow exactly that.

The two authoring invariants are stated as policy text rather than re-derived, and
`lanes.ts#laneInvariantFindings` is what checks them — called by `charts:check` since milestone 2, the
first caller that function ever had:

- **`one open lane per side throughout`** — a set may shrink to one lane a side but never to none, so
  there is always somewhere for a note to land, folded or not;
- **`no arc crosses the centre`** — an arc moves a lane within its side. A cross-side arc would move
  the target from one hand's territory to the other's, which is a different gesture from the one §4.1
  describes.

Two more facts the policy owns, both of them properties of the data rather than of the predicate:

- **The opening set is the four corners on every tier** (§7). Not the first four of `LANE_ORDER` — the
  four symmetric corners, two a side. The fifth and sixth lanes (`left`, `right`) become reachable only
  by an opening arc, which is §7's intent: the mechanic is how a chart grows.
- **The arcs come out of the retired slides' slots, and the type mix is what keeps that honest.** Across
  the sixteen charts the mandated counts total **40 arcs** (4 × 1 + 4 × 2 + 4 × 3 + 4 × 4) against the
  **46** `slide` notes v2 shipped; the excess six became flicks or taps. §5.1's demanding ceiling is the
  rule that refuses "the retired slides became taps, or nothing", and its lane-change band is the same
  count expressed as a share.

> **A draft band was replaced by the measurement.** Milestone 1's plan carried a lane-change share of
> 0.10–0.40 at Easy widening to 0.10–0.60 at Expert, and open question 3 asked whether that was right.
> It was not reachable: one arc over the 62–117 notes a legal Easy chart holds is ≈ 0.86–1.62 %, and no
> legal chart at any tier clears 2.4 %. A 10 % floor described a chart no density band permits. The
> band in §5.1 is the **measured reachability envelope** — the densest and sparsest a legal chart can
> be at its tier's own arc count — widened by a fifth at each edge. This section describes what
> shipped, not the draft.

The validator **reports the fold cost** for every chart that moves its lanes (§5.3). Since every tier
now mandates at least one arc, that is **all sixteen charts** rather than the four Hard charts of v2.

### 5.3 What a missed lane change costs

`fold.mjs` folds a chart at every **lane set a player could be stuck in** — each side keeping one to
three lanes, so the enumeration is 49 sets over six lanes — and measures two things: the **worst
same-lane gap** after folding, and how many notes land **inside a ringing hold** in their own lane. A
negative gap means the previous hold's body is still ringing when the next note arrives in that lane;
that lane has one target, so the note shares the holding finger's target. It is *ambiguous* rather than
unplayable (`holdPointers` keeps the holding finger out of the way and a second pointer can claim the
incoming note), but it is a real cost.

The measurement's oracle is **each shipped chart's own fold report**: `charts:check` prints the same
numbers for all 49 sets of every chart, and this is that report summarised — one row per chart, the
chart's **opening set** (what a player gets by performing nothing, i.e. missing every arc) and its
**worst set**, plus how many of the 49 sets are clean. Both columns are given: **before** phase 1's
re-authoring (`47a9cdf`) and **after** it (`9ef8854` + this milestone's tree, 2026-12-06 UTC, node
v24.18.0 / tsx 4.23.15, `node tools/validate-charts/fold.mjs --chart <file>`):

| chart | notes | opening set: worst gap | …notes in a hold | worst set | clean sets of 49 |
|---|---|---|---|---|---|
| Bloom Theory Easy | 76 | 800 → **400 ms** | 0 → **0** | −800 → **400 ms** | 28 → **49** |
| Bloom Theory Normal | 127 | −1400 → **400 ms** | 1 → **0** | −1400 → **300 ms** | 4 → **49** |
| Bloom Theory Hard | 153 | −800 → **300 ms** | 4 → **0** | −1400 → **300 ms** | 2 → **49** |
| Bloom Theory Expert | 196 | −1300 → **200 ms** | 3 → **0** | −1400 → **200 ms** | 2 → **49** |
| Neon Skyline Easy | 92 | 714 → **535 ms** | 0 → **0** | −715 → **535 ms** | 28 → **49** |
| Neon Skyline Normal | 131 | −1250 → **357 ms** | 3 → **0** | −1250 → **357 ms** | 7 → **49** |
| Neon Skyline Hard | 179 | −715 → **268 ms** | 4 → **0** | −1250 → **267 ms** | 2 → **49** |
| Neon Skyline Expert | 199 | −1250 → **267 ms** | 4 → **0** | −1250 → **267 ms** | 2 → **49** |
| Overclock Easy | 93 | 689 → **517 ms** | 0 → **0** | −690 → **517 ms** | 28 → **49** |
| Overclock Normal | 135 | −1034 → **344 ms** | 1 → **0** | −1034 → **344 ms** | 8 → **49** |
| Overclock Hard | 187 | −690 → **258 ms** | 4 → **0** | −1207 → **258 ms** | 2 → **49** |
| Overclock Expert | 207 | −1207 → **258 ms** | 4 → **0** | −1207 → **258 ms** | 2 → **49** |
| Pixel Heart Easy | 76 | 857 → **428 ms** | 0 → **0** | −858 → **428 ms** | 28 → **49** |
| Pixel Heart Normal | 107 | −1500 → **321 ms** | 3 → **0** | −1500 → **321 ms** | 7 → **49** |
| Pixel Heart Hard | 145 | −857 → **321 ms** | 4 → **0** | −1500 → **321 ms** | 2 → **49** |
| Pixel Heart Expert | 193 | −1071 → **214 ms** | 1 → **0** | −1500 → **214 ms** | **4** → **49** |

**The re-paste corrected one before-cell.** The previous printing of this table gave Pixel Heart Expert
**8** clean sets where the measurement returns **4**; every other before-cell reproduces exactly at
`47a9cdf`, so it was a pre-existing error in one cell rather than a change, and the 4 is pasted here
with the correction stated rather than silently swapped.

**The number that matters is the clean-sets column, and phase 1 inverts what it says.** Before the
per-hand rule, the opening set of all twelve non-Easy charts was negative and the clean sets ran from
**2 of 49** to 28. After it, **every chart is clean on all 49 sets and the worst gap is positive
everywhere** — 200–535 ms, which is the per-hand floor showing through. That is not a coincidence and
it is not a second achievement: it is a **corollary of §4.8**. `foldLane` resolves a note on a closed
lane to the nearest open lane *on its own side* (branch 3), so a fold can only merge lanes one hand
already owned, and the per-hand floor is the same ladder the same-lane floor uses. A chart that is
per-hand legal is therefore fold-legal **by construction**, and this table is that statement measured
784 times. The reading is now:

- **Missing an arc no longer costs a hand anything it did not already owe.** The old reading — "every
  missed arc costs something, and on Hard and Expert it costs a lot" — was true of the pre-phase-1
  charts and is false of these: a player who performs no arc at all still faces a positive same-lane
  gap on every chart (the floor again, not a lucky configuration), and no note lands inside a ringing
  hold in any of the 784 set-chart pairs.
- **Easy's advantage shrank, and that is the measure of what phase 1 bought.** Before, Easy alone had
  a positive opening set (28 clean sets against 2–8 elsewhere). Now all sixteen are 49/49, so the
  tier difference has moved entirely to *density and floor height* — Easy's 400–535 ms opening gap
  against Expert's 200–267 — rather than to whether the fold is survivable at all.
- **The cost is still not monotone in the number of lanes**, and that remains why the measurement
  enumerates 49 sets rather than a ladder of counts. What changed is that the cost is now always
  zero: a set that keeps the wrong three lanes folds notes onto a lane a hand already owns, and the
  per-hand floor is what makes that free.

**The retired oracle.** Until milestone 8 this measurement had a second source: phase 3's generated
chart published a fold table and `fold.mjs --self-test` re-derived it and required an exact match. Two
independent implementations agreeing on five numbers was the evidence that `fold.mjs`'s restatement of
the game's own fold rule was right. Milestone 8 deleted that chart, so the oracle became **the
sixteen charts' own reports**, quoted above. `fold.mjs --self-test` does not pass silently on the
absence: it carries an algebra self-test for the properties that matter — idempotence, totality, "the
folded lane is open", and "a fold never moves a note across the centre" over all 6 × 49 lane/lane-set
pairs — and a named skip for the deleted chart's table. §9's two cross-checks run inside
`charts:check --self-test`. That "a fold never moves a note across the centre" property is now
load-bearing rather than a curiosity: it is the reason §4.8's rule survives the fold.

**One thing to flag for phase 6.** The full report is now **784 `· fold` lines** (49 per chart × 16),
which is why this section summarises rather than pastes. The printer still emits every line because
until this phase only four charts printed any, and a reader who wants one chart's set-by-set result can
still get it. Trimming the printer to a per-chart summary is a small change to `validate-charts.ts` and
belongs with the rest of phase 6's vocabulary work, not here.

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
downbeat is a legitimate anchor for a note or a gesture's end.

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

### 8.4 What this run's re-authoring contradicted

§8.1–§8.3 are counting rules that had to be **chosen**, and §8's intro says so. This subsection is the
other kind of entry, the one `project-description.md` §7 asks for by name: a **prediction** the
description made about the re-authoring, the **measurement** that came back, and what the difference
means. All four numbers below are re-derived from the sixteen committed charts in `lyra/charts/` at
`e2722c1` rather than carried from the description, and the derivation is arithmetic over `notes` — no
`tsx`, no validator, so a reader can repeat it with the JSON in front of them.

#### (a) `maxConcurrent` did not rise — see §5.1

The description predicted the re-timed holds would push `maxConcurrent` to **2 or 3**, because two
one-to-two-bar holds in different lanes could then ring across the same instant. The measurement is
what §5.1 records, and §5.1 owns both the figure and the edge-sweep method that derives it. **This
entry deliberately does not restate either**, because this document's own rule forbids two owners for
one measurement — `device-testing.md` §13 cites §12 for the frame rate rather than restating it, and
§9's `foldLane` mirror is the same rule applied to a second implementation. A number written twice
drifts once. The correction is recorded here only so that a reader
of §8 sees that the description's most specific prediction is among the ones that did not come true.
§5.1 calls it "a confirmation, not a correction", and that judgement stands — a contradicted
*prediction* is not a corrected *number*.

#### (b) Holds were all exactly one bar — and phase 1 broke that uniformity

The description says holds are re-timed "to half a bar to two bars, typically about one bar"
(`project-description.md` §7, and §2's `durationMs` row). **This entry records phase 5's measurement,
and then phase 1's, because phase 1's re-authoring contradicted it in the direction this paragraph
predicted nobody would bother to go.**

*Phase 5's measurement, at `e2722c1`:* the band's **lower and upper halves were both unused**. Distinct
`durationMs` per song was **1600 ms** for Bloom Theory (150 BPM), **1428 / 1429** for Neon Skyline
(168), **1379 / 1380** for Overclock (174) and **1714 / 1715** for Pixel Heart (140). One bar at each
tempo is 1600, 1428.6, 1379.3 and 1714.3 ms, so every one of the 63 holds sat on its song's bar line,
and the 1 ms splits were the chart's own rounding of the same bar. The reading was: **the range exists
and is never exercised** — a uniformity the re-authoring set out to break and did not, the sort of
outcome a table of durations shows instantly and a prose description hides.

*Phase 1's measurement, at `9ef8854`:* the uniformity **is broken, downward.** **61 of the 63 holds are
now exactly half a bar** and 2 are not: `bloom-theory.expert` runs one at **1200 ms (0.75 bar)** and
`pixel-heart.expert` one at **2143 ms (1.25 bar)**. The distinct holds per song are 800/1200 ms at
Bloom, 714/715 at Neon, 689/690 at Overclock and 857/858/2143 at Pixel — so the half-bar value is
reachable and is what most of the set now uses. Shortening a sustain is one of phase 1's two authoring
levers (§4.8): it widens the gap that follows it in the same lane, so it was the free lever for the
per-hand rule. The band's lower edge is now exercised 61 times rather than zero, and its two-bar edge
is still unused (the longest hold is 1.25 bar). No gate changed: §4.1 permits the whole range, and
every hold is inside half a bar–two bars with the ±1 ms slack.

#### (c) Hold count did not fall — 63 → 63

The description says hold count "may fall to stay inside the tier's hold-share ceiling"
(`project-description.md` §7). It did not fall, and it did not need to: the measured hold shares,
printed per chart in §10.1's report, run **1–5 %** against ceilings of **15 / 20 / 25 / 25 %**. At
Overclock Expert — the tightest case, 207 notes — the chart's 1 % is a factor of 25 under its ceiling.
Total notes moved **2292 → 2296**, so the re-authoring redistributed rather than thinned: four more
notes in the same 63 holds, with the type mix shifting as §5.1's table records.

The prediction was conditional ("may fall", *if* the ceiling bound) and the antecedent was false. The
useful record is the margin: the hold-share ceiling is **not** a constraint these charts press against
on any tier, so a future re-authoring that wants to spend it can, and a rule whose teeth are that far
from the data is protection rather than a design pressure.

#### (d) The self-test's case count was stale in this document

§10.5 said the self-test exits 0 "with all 18 cases"; the measured count is **24**. That is a figure
this document owned and nobody re-derived, which is exactly the drift §10's provenance rule exists to
catch — a paste with a date beside it would have been caught, a number in a sentence was not. §10.5 is
corrected in place rather than annotated, because there is no earlier number worth preserving: 18 was
never a measurement of anything, only a count that had stopped being true.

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

Two cross-checks belong to milestone 2 because they need `tsx` and that milestone's `.mjs` modules
cannot load TypeScript (Node does not resolve `lanes.ts`'s extensionless relative imports or `@/…`
aliases). Naming them here stops them being forgotten:

1. `fold.mjs#foldLane` agrees with `lanes.ts#foldLane` over every lane × reachable-set pair (294
   cases) — the mirror that replaced the deleted chart's published table;
2. `LANE_SIDES` and the layout's lane count agree with `lanes.ts` and `geometry.ts`.

Both run as cases inside `charts:check --self-test` ("`fold.mjs#foldLane` agrees with
`lanes.ts#foldLane` over 294 case(s)" and "`LANE_SIDES` and the layout size agree with `lanes.ts` and
`geometry.ts`"), alongside "`Object.keys(LANE_POLICY)` is DIFFICULTY_IDS, in order", "`Object.keys
(BUDGETS)` is DIFFICULTY_IDS, in order" and "every tier's lane-change band admits the charts its own
density band permits". So the mirrors in `budget.mjs` and `fold.mjs` are guarded by a command rather
than by their header comments. What is *not* machine-proved is the fold **measurement** in `fold.mjs`:
its oracle was the deleted chart's published table, and since milestone 8 its self-test reports a named
skip (§5.3). Its protection is the report `charts:check` prints for **every** chart that moves its
lanes — evidence about real charts, but no longer a second independent implementation required to
agree.

---

## 10. The report, as run at phase close

§3.4 says "the validator's report is part of 'done'". This section makes that literal: both blocks
below are pasted from real runs rather than reconstructed, and each carries its command, its exit code
and its date — because a pasted report with no provenance is a number nobody can reproduce, and
`device-testing.md`'s rule ("a pasted twin drifts") applies to a report as much as to an ffmpeg
command.

**Three runs have read this gate, and each is recorded here rather than in a second copy of a block:**

| Run | Date (UTC) | Tree | Node / tsx | What it did |
|---|---|---|---|---|
| phase 5 | 2026-12-04 | `d673604` | v24.18.0 / 4.23.15 | **pasted** §10.1 and §10.2 |
| phase 7 | 2026-12-04 | `e2722c1` | v24.18.0 / 4.23.15 | re-ran both; §10.1 reproduced byte-for-byte, so **not** re-pasted |
| phase 1 | 2026-12-06 | `9ef8854` | v24.18.0 / 4.23.15 | re-ran the plain gate against the **re-authored** charts; **re-pasted §10.1 in place** |

Phase 5's paste is the one whose shape survived phases 5 and 7 unchanged. **Phase 1 replaced §10.1's
block rather than appending to it**, because the charts changed underneath it: `reportLine` gained the
`hand` column (§4.7), and re-siding moved `minGap` on eight charts, `peak 2s` on seven, `strong` on
eleven and `notes/s` on one. A block that no longer matches a run is not a record, so there is still
**one** copy of §10.1 — phase 1's — and the phase-5 and phase-7 provenance lines above are history
rather than a twin. §10.2's `--audio` block was **not re-run** and stands exactly as phase 5 left it.

Each block is the **validator's own stdout, verbatim**; npm's `notice` preamble is stripped because it
is npm echoing the script line rather than anything the validator printed, and §10.1's `· fold` lines
are summarised in §5.3 rather than pasted here — they are 784 lines, 49 per chart. Everything else —
the blank lines, the indentation and the `✗` annotations — is exactly what the terminal showed.

**Re-running the two commands is what regenerates this section.** Nothing checks this paste: no gate
reads this document. Its protection is provenance plus reproducibility, so the two commands must
reproduce these two blocks. The report sorts everything it iterates, so no `Map` order leaks into the
output: §10.1's block is reproducible from `9ef8854` plus this milestone's working tree, and §10.2's
from `d673604`.

### 10.1 The plain gate — `npm run charts:check`

**Command:** `cd lyra && npm run charts:check` · **Exit code: 0**

**Pasted at phase 1's close, 2026-12-06 (UTC), at `9ef8854` + this scope's tree, node v24.18.0, tsx
4.23.15.** This block **replaces** phase 5's rather than sitting beside it, because phase 1 re-authored
every chart and the figures moved. Section §10's intro carries the three-run provenance.

**What moved, column by column, against the phase-5 paste:**

- **`hand` appears on all sixteen lines** — §4.7's new column, between `minGap` and `sim`.
- **`minGap` moved on eight**: bloom easy 800→400, bloom hard 300→400, neon easy 714→535, neon hard
  267→357, overclock easy 689→517, overclock normal 345→344, pixel easy 857→428, pixel normal
  428→321 ms.
- **`peak 2s` moved on seven**: neon easy 6→7, neon expert 14→13, overclock easy 6→7, overclock
  expert 14→15, overclock hard 13→14, pixel expert 14→15, pixel normal 8→9. Every one is inside its
  tier's ceiling (7 / 10 / 14 / 18), and the Expert rises are the re-timing the schedule headers
  record.
- **`strong` moved on eleven** (largest: neon expert 74→54 %, bloom hard 77→84 %), because a moved note
  lands on whatever transient its new instant carries.
- **`notes/s` moved on one**: neon hard 4.21→4.19.
- **Did not move**: every note count, `lanes 4`, every level, and `sim 1` everywhere. The inventory
  and `per tier:` totals are identical (337/500/664/795 notes); the `hard` spacing figure rose 4.2→4.5
  bars.
- **The `✗` lines went from two to four.** Phase 5's block carried `✗` on Neon Skyline and Overclock; at
  this tree **all four songs** carry it, because re-siding flattened each song's hard→expert same-lane
  gap into a tie. §10.4 now records four rather than two, and the gate still exits 0: the per-song
  block is reported, never failed.

```
bloom-theory    easy       L2     lanes 4  76 notes  1.73/s  peak 5/2s  minGap 400ms  hand 400ms  sim 1  hold 5%  break 3  strong 88%  first 6400ms  ✓
bloom-theory    expert     L13+   lanes 4  196 notes  4.45/s  peak 12/2s  minGap 200ms  hand 180ms  sim 1  hold 2%  break 3  strong 72%  first 6400ms  ✓
bloom-theory    hard       L10    lanes 4  153 notes  3.48/s  peak 11/2s  minGap 400ms  hand 280ms  sim 1  hold 3%  break 3  strong 84%  first 6400ms  ✓
bloom-theory    normal     L6     lanes 4  127 notes  2.89/s  peak 10/2s  minGap 400ms  hand 300ms  sim 1  hold 3%  break 3  strong 72%  first 6400ms  ✓
neon-skyline    easy       L3     lanes 4  92 notes  2.18/s  peak 7/2s  minGap 535ms  hand 535ms  sim 1  hold 4%  break 3  strong 95%  first 8571ms  ✓
neon-skyline    expert     L15    lanes 4  199 notes  4.68/s  peak 13/2s  minGap 267ms  hand 237ms  sim 1  hold 2%  break 3  strong 54%  first 8571ms  ✓
neon-skyline    hard       L11    lanes 4  179 notes  4.19/s  peak 13/2s  minGap 357ms  hand 267ms  sim 1  hold 2%  break 3  strong 75%  first 8571ms  ✓
neon-skyline    normal     L7     lanes 4  131 notes  3.11/s  peak 10/2s  minGap 357ms  hand 327ms  sim 1  hold 3%  break 3  strong 80%  first 8571ms  ✓
overclock       easy       L4     lanes 4  93 notes  2.17/s  peak 7/2s  minGap 517ms  hand 517ms  sim 1  hold 4%  break 3  strong 100%  first 5517ms  ✓
overclock       expert     L16    lanes 4  207 notes  4.71/s  peak 15/2s  minGap 258ms  hand 224ms  sim 1  hold 1%  break 3  strong 97%  first 5517ms  ✓
overclock       hard       L12    lanes 4  187 notes  4.25/s  peak 14/2s  minGap 258ms  hand 258ms  sim 1  hold 2%  break 3  strong 99%  first 5517ms  ✓
overclock       normal     L8     lanes 4  135 notes  3.09/s  peak 10/2s  minGap 344ms  hand 311ms  sim 1  hold 3%  break 3  strong 100%  first 5517ms  ✓
pixel-heart     easy       L1     lanes 4  76 notes  1.89/s  peak 5/2s  minGap 428ms  hand 428ms  sim 1  hold 5%  break 3  strong 100%  first 6857ms  ✓
pixel-heart     expert     L12+   lanes 4  193 notes  4.79/s  peak 15/2s  minGap 214ms  hand 201ms  sim 1  hold 2%  break 3  strong 56%  first 6857ms  ✓
pixel-heart     hard       L9     lanes 4  145 notes  3.60/s  peak 11/2s  minGap 321ms  hand 308ms  sim 1  hold 3%  break 3  strong 75%  first 6857ms  ✓
pixel-heart     normal     L5     lanes 4  107 notes  2.66/s  peak 9/2s  minGap 321ms  hand 308ms  sim 1  hold 4%  break 3  strong 79%  first 6857ms  ✓

16 pairs: 16 present, 0 missing, 0 unexpected
per tier:
  easy    4 chart(s), 337 notes, arcs 1, —
  normal  4 chart(s), 500 notes, arcs 2, spacing ≥ 9.1 bars
  hard    4 chart(s), 664 notes, arcs 3, spacing ≥ 4.5 bars
  expert  4 chart(s), 795 notes, arcs 4, spacing ≥ 4.2 bars
per song, tier order:
  neon-skyline   easy 2.18/s < normal 3.11/s < hard 4.19/s < expert 4.68/s
                 ✗ the same-lane gap does not fall with the tier
  bloom-theory   easy 1.73/s < normal 2.89/s < hard 3.48/s < expert 4.45/s
                 ✗ the same-lane gap does not fall with the tier
  overclock      easy 2.17/s < normal 3.09/s < hard 4.25/s < expert 4.71/s
                 ✗ the same-lane gap does not fall with the tier
  pixel-heart    easy 1.89/s < normal 2.66/s < hard 3.60/s < expert 4.79/s
                 ✗ the same-lane gap does not fall with the tier

charts:check — 16 chart(s) pass every rule
```

Sixteen charts, sixteen `✓`, nothing missing and nothing unexpected. Each line's `lanes 4` column is
the opening set the chart states — the four corners on every tier, §7's rule — and the `per tier:`
block at the foot carries each tier's **arc count and measured minimum spacing**, which is §5.2 in one
table. The `per song, tier order:` block is the **machine half of the difficulty curve** — read §10.4
before relying on it, because all four of its lines now carry a `✗`.

The `· fold` blocks are §5.3's measurement, printed for **every chart** because every tier now
mandates at least one arc; they are omitted here (784 lines) and summarised set-by-set in §5.3. They
are the one part of this gate that **improved** in phase 1 rather than merely moving: every set is
`clean` on all sixteen charts (§5.3).

### 10.2 The decoded-audio cross-check — `npm run charts:check -- --audio`

**Command:** `cd lyra && npm run charts:check -- --audio` · **Exit code: 1**

> **Not re-run by phase 1, and not a gate of it.** `--audio` decodes the `m4a` and measures the chart
> against detected onsets; phase 1 changed no note's relationship to an *event* except by moving it to
> a different event's instant, and §11's bar never included `--audio`. So this block is **phase 5's
> paste, verbatim and dated**, and its sixteen chart lines show phase 5's figures — `minGap 800ms`,
> no `hand` column — which by now differ from §10.1's on the columns that moved. That divergence is
> expected rather than an error: §10.1 was re-run and re-pasted against the re-authored charts, and
> this section is a record of the `--audio` run that happened, not a second copy of the plain gate.
> The one finding below (`overclock.easy`, 71.0 %) has **not** been re-confirmed against the
> re-authored chart; §10.3 diagnoses it as a detector-band fact, which no chart edit changes.

The same report, plus one line per chart measuring the chart against onsets detected in the **decoded
`m4a`** — a different question from the default gate's, which asks only whether each note's instant is
a sample the synth wrote. §4.2 states the two gates: median nearest-onset distance ≤ 10 ms, and ≥ 80 %
of notes with a detected onset within ±10 ms.

**The median gate passes on all sixteen charts**, at 1.1–2.4 ms — an order of magnitude inside the
10 ms allowance. The recall gate fails on one: `overclock.easy` at 71.0 %. **The exit code is 1, and
that is the honest result.** §10.3 diagnoses the cause, and it is not the chart.

```
bloom-theory    easy       L2     lanes 4  76 notes  1.73/s  peak 5/2s  minGap 800ms  sim 1  hold 5%  break 3  strong 88%  first 6400ms  ✓
bloom-theory    expert     L13+   lanes 4  196 notes  4.45/s  peak 12/2s  minGap 200ms  sim 1  hold 2%  break 3  strong 72%  first 6400ms  ✓
bloom-theory    hard       L10    lanes 4  153 notes  3.48/s  peak 11/2s  minGap 300ms  sim 1  hold 3%  break 3  strong 77%  first 6400ms  ✓
bloom-theory    normal     L6     lanes 4  127 notes  2.89/s  peak 10/2s  minGap 400ms  sim 1  hold 3%  break 3  strong 79%  first 6400ms  ✓
neon-skyline    easy       L3     lanes 4  92 notes  2.18/s  peak 6/2s  minGap 714ms  sim 1  hold 4%  break 3  strong 97%  first 8571ms  ✓
neon-skyline    expert     L15    lanes 4  199 notes  4.68/s  peak 14/2s  minGap 267ms  sim 1  hold 2%  break 3  strong 74%  first 8571ms  ✓
neon-skyline    hard       L11    lanes 4  179 notes  4.21/s  peak 13/2s  minGap 267ms  sim 1  hold 2%  break 3  strong 77%  first 8571ms  ✓
neon-skyline    normal     L7     lanes 4  131 notes  3.11/s  peak 10/2s  minGap 357ms  sim 1  hold 3%  break 3  strong 83%  first 8571ms  ✓
overclock       easy       L4     lanes 4  93 notes  2.17/s  peak 6/2s  minGap 689ms  sim 1  hold 4%  break 3  strong 100%  first 5517ms  ✓
overclock       expert     L16    lanes 4  207 notes  4.71/s  peak 14/2s  minGap 258ms  sim 1  hold 1%  break 3  strong 99%  first 5517ms  ✓
overclock       hard       L12    lanes 4  187 notes  4.25/s  peak 13/2s  minGap 258ms  sim 1  hold 2%  break 3  strong 98%  first 5517ms  ✓
overclock       normal     L8     lanes 4  135 notes  3.09/s  peak 10/2s  minGap 345ms  sim 1  hold 3%  break 3  strong 100%  first 5517ms  ✓
pixel-heart     easy       L1     lanes 4  76 notes  1.89/s  peak 5/2s  minGap 857ms  sim 1  hold 5%  break 3  strong 100%  first 6857ms  ✓
pixel-heart     expert     L12+   lanes 4  193 notes  4.79/s  peak 14/2s  minGap 214ms  sim 1  hold 2%  break 3  strong 58%  first 6857ms  ✓
pixel-heart     hard       L9     lanes 4  145 notes  3.60/s  peak 11/2s  minGap 321ms  sim 1  hold 3%  break 3  strong 77%  first 6857ms  ✓
pixel-heart     normal     L5     lanes 4  107 notes  2.66/s  peak 8/2s  minGap 428ms  sim 1  hold 4%  break 3  strong 85%  first 6857ms  ✓

16 pairs: 16 present, 0 missing, 0 unexpected
per tier:
  easy    4 chart(s), 337 notes, arcs 1, —
  normal  4 chart(s), 500 notes, arcs 2, spacing ≥ 9.1 bars
  hard    4 chart(s), 664 notes, arcs 3, spacing ≥ 4.2 bars
  expert  4 chart(s), 795 notes, arcs 4, spacing ≥ 4.2 bars
per song, tier order:
  neon-skyline   easy 2.18/s < normal 3.11/s < hard 4.21/s < expert 4.68/s
                 ✗ the same-lane gap does not fall with the tier
  bloom-theory   easy 1.73/s < normal 2.89/s < hard 3.48/s < expert 4.45/s
  overclock      easy 2.17/s < normal 3.09/s < hard 4.25/s < expert 4.71/s
                 ✗ the same-lane gap does not fall with the tier
  pixel-heart    easy 1.89/s < normal 2.66/s < hard 3.60/s < expert 4.79/s

  audio bloom-theory.easy: median 1.7 ms, 97% within ±10 ms, 76 notes against 699 detected onsets
  audio bloom-theory.expert: median 1.5 ms, 98% within ±10 ms, 196 notes against 699 detected onsets
  audio bloom-theory.hard: median 1.6 ms, 98% within ±10 ms, 153 notes against 699 detected onsets
  audio bloom-theory.normal: median 1.8 ms, 98% within ±10 ms, 127 notes against 699 detected onsets
  audio neon-skyline.easy: median 1.7 ms, 100% within ±10 ms, 92 notes against 968 detected onsets
  audio neon-skyline.expert: median 1.3 ms, 99% within ±10 ms, 199 notes against 968 detected onsets
  audio neon-skyline.hard: median 1.3 ms, 99% within ±10 ms, 179 notes against 968 detected onsets
  audio neon-skyline.normal: median 1.3 ms, 99% within ±10 ms, 131 notes against 968 detected onsets
  audio overclock.easy: median 1.5 ms, 71% within ±10 ms, 93 notes against 549 detected onsets
  audio overclock.expert: median 1.1 ms, 84% within ±10 ms, 207 notes against 549 detected onsets
  audio overclock.hard: median 1.2 ms, 80% within ±10 ms, 187 notes against 549 detected onsets
  audio overclock.normal: median 1.2 ms, 81% within ±10 ms, 135 notes against 549 detected onsets
  audio pixel-heart.easy: median 2.4 ms, 97% within ±10 ms, 76 notes against 800 detected onsets
  audio pixel-heart.expert: median 2.1 ms, 90% within ±10 ms, 193 notes against 800 detected onsets
  audio pixel-heart.hard: median 1.7 ms, 99% within ±10 ms, 145 notes against 800 detected onsets
  audio pixel-heart.normal: median 1.8 ms, 99% within ±10 ms, 107 notes against 800 detected onsets
  - overclock.easy: 71.0% of notes have a detected onset within ±10 ms, below the 80% gate — the gate is 80% and not 100% because the detector's own recall floor is 75%, but this is below even that

charts:check — FAILED: a chart has findings
```

### 10.3 The one finding, diagnosed: the detector's band, not the chart

The failing line is `overclock.easy` at 71.0 % within ±10 ms. Three measurements say that is a fact
about `spectral.mjs`'s band choice rather than about the schedule, and that distinction decides who
owns the fix — so it is made here rather than left as "a chart finding".

**1. The chart is on the grid; the median says so.** A chart genuinely off the grid moves *every*
distance at once, which is exactly what the median gate exists to catch (§4.2). `overclock.easy`'s
median is **1.5 ms** — the same order as the other fifteen charts. A chart written a sixteenth late
would show a median near 40 ms. None does.

**2. The failing notes sit on a low `lead` attack, one sixteenth from the nearest detected onset.** Of
`overclock.easy`'s 93 notes, **27** fall outside the ±10 ms window: 26 taps and 1 arc. The distance for
**all 26 taps** is **84–87 ms**, and 86.21 ms is one sixteenth at 174 BPM. The event at every one of
those 26 instants includes a `lead` — 26 of 26, verified — at **138.6 / 155.6 / 174.6 / 207.7 /
311.1 Hz**. The 27th is the chart's single `laneChange`, 171 ms (two sixteenths) from any detected
onset, at an instant whose events are `bass` + `chordPad` + `lead` — the one arc the chart has lands
between attacks rather than on one, which is a chart observation and not a detector one.

**3. Restoring the detector's full band fixes those notes.** `spectralFlux` sums flux above
`ONSET_MIN_HZ = 1000` Hz — a default with its own measured justification in `spectral.mjs`'s header
(strong-peak precision 96.9 % → 100 %). Measuring the same chart against broadband detection:

| `overclock.easy` | default band (≥ 1000 Hz) | full band (≥ 0 Hz) |
|---|---|---|
| notes with a detected onset within ±10 ms | 66 / 93 = **71.0 %** | 90 / 93 = **96.8 %** |
| distance at the 26 failing `lead` instants · ms | 84–87 | **recovered, 26 of 26** |
| detected onsets in the song | 549 | 1159 |

(Three notes still miss under the full band: the `laneChange` above at 84 ms, and two `break` notes at
12 ms — a `break` is drawn at the playfield centre and is not a tap on an attack, so §4.2's
attack-voice half does not apply to it. None of the three is what fails the gate.)

So the notes are real, they sit on their events, and the audio does have an attack there. The
detector's 1 kHz floor is **above** a lead voice playing 138–208 Hz (and the 311 Hz note's neighbours
too), so at those instants it measured a band the music was not in. §4.2 already anticipates the shape
of this: `AUDIO_WITHIN_RATE_MIN` exists so the gate measures the chart rather than the detector. This
measurement's finding is that **80 % was not low enough for a song whose Easy chart leans on low lead
notes.**

**Full-band detection is not a drop-in fix, which is why no threshold was moved here.** Across all
sixteen charts it raises Overclock — Easy 71.0 → 96.8, Normal 80.7 → 98.5, Hard 80.2 → 97.9, Expert
83.6 → 98.1 — and Neon Skyline (99.2 → 100, 99.4 → 100, 99.5 → 100) but *lowers* Bloom Theory (Normal
97.6 → 95.3, Hard 98.0 → 96.1, Expert 98.5 → 94.9, Easy unchanged at 97.4) and leaves Pixel Heart
where it was, because dropping the floor below 1 kHz lets bass and chord-pad energy through and the
detector then fires on sustain rather than on attack. A correct fix is a measurement — per voice, or a
band chosen from the lead's own register — not a one-line constant change.

**What was deliberately not done, and why.** No chart was re-authored and no tolerance was changed:

- The failing chart is **not** the chart. Re-authoring `overclock.easy` onto hats and snares would
  raise this number while making the chart worse — §7.3's point is that a chart is shaped by what the
  arrangement plays, and on Overclock that is the lead.
- `align.mjs`, `spectral.mjs` and the schedules belong to other milestones. Moving a tolerance here
  would make the plan and the history disagree, which is the one thing this milestone's brief forbids.
- A loosened gate would stop catching the mistake the gate exists for.

**So this is recorded as an open finding with a named owner, not as a pass.** The measurement a fix
needs is, per song, the share of notes whose event voice is a low-register `lead` or `bass` attack
below 1 kHz; `overclock.easy` is the chart where that share (26 of 93) is high enough to breach a 20 %
miss budget. Until then `--audio` is reproducibly red on exactly one chart, for this reason, and a
reader who sees it should not go looking for a bad schedule.

### 10.4 What `per song, tier order:` says, and the four `✗` it carries

This block is the **machine half of "confirm the difficulty curve"** — the counterpart of §11's play
session, which did not run. It is therefore the only measured statement about the curve the phase has,
and it is worth reading closely.

**Density orders strictly on all four songs**, with no `✗` on any of the four density lines:

| Song | easy | normal | hard | expert |
|---|---|---|---|---|
| Neon Skyline | 2.18/s | 3.11/s | 4.19/s | 4.68/s |
| Bloom Theory | 1.73/s | 2.89/s | 3.48/s | 4.45/s |
| Overclock | 2.17/s | 3.09/s | 4.25/s | 4.71/s |
| Pixel Heart | 1.89/s | 2.66/s | 3.60/s | 4.79/s |

**The second axis ties on all four songs, and that is what the four `✗` mean.** The annotation is
`✗ the same-lane gap does not fall with the tier`, printed for **every** song since phase 1's
re-authoring (it was two — Neon Skyline and Overclock — beforehand). In every case it is a single
**tie between Hard and Expert**:

| Song | easy | normal | hard | expert | Verdict |
|---|---|---|---|---|---|
| Neon Skyline | 535 ms | 357 ms | **267 ms** | **267 ms** | tie at hard/expert → `✗` |
| Bloom Theory | **400 ms** | **400 ms** | **400 ms** | 200 ms | ties at easy/normal **and** normal/hard → `✗` |
| Overclock | 517 ms | 344 ms | **258 ms** | **258 ms** | tie at hard/expert → `✗` |
| Pixel Heart | 428 ms | **321 ms** | **321 ms** | 214 ms | tie at normal/hard → `✗` |

The check is exact about what it measures — `previous > current` for each adjacent pair — so equal
values are reported rather than passed, and that is correct behaviour by the checker. The ties are
real and, after phase 1, of two different shapes: Neon Skyline and Overclock still tie at
**hard/expert** (267 ms and 258 ms), while Pixel Heart now ties at **normal/hard** (321 ms) and Bloom
Theory ties at **three adjacent tiers at once** (400 ms at easy, normal and hard, then 200 ms at
Expert — one `✗` line per song covers both of its collapsed pairs). Every tied figure is far above its
tier's 180 ms floor. What separates the tiers on those songs is **density and placement**, not
worst-case same-lane spacing. The ties are a consequence of re-siding: a hand's notes redistributed
across lanes so that the tightest lane interval landed on the same value at adjacent tiers.

**These `✗` do not fail the gate, and that is deliberate rather than an oversight.** The exit code is
0 and the last line reads `16 chart(s) pass every rule`. The per-song block is *reported*, never
*failed* — `budget.mjs` asserts the monotonicity of the **band table** at module load, and the per-song
*achieved* figures are printed for a reader. So the honest statement is narrower than the one §5.1 used
to make, and §5.1 now says which is which.

**All four persist at 2026-12-06 (UTC), at `9ef8854`.** §10.1's re-paste is the record: the four
`✗ the same-lane gap does not fall with the tier` lines are in the block above, under all four songs,
with the tied figures in the table. This is **not** a regression against phase 5's two lines in the
sense of a broken rule — the rule is reported rather than enforced, and the gate exits 0 — but it is a
change phase 1 caused, and it is stated so rather than left for a reader to diff. A reader who arrives
at the report fresh should read the `✗` as a **recorded property of a passing gate**, which is what
they are.

Changing it is phase 9's terrain rather than this phase's: a tighter Expert chart would need the
same-lane floor to actually bind, and §5.1's own third bullet shows it binds nowhere. Re-spacing a
chart to make a tie disappear would be authoring for the report rather than for the player.

### 10.5 The self-test, and what it does not cover

`npm run charts:check -- --self-test` exits **0** with all **29** cases: the known-good fixture passes
first, and every rule then refuses its own violation. §9's two mirror cross-checks run there as named
cases, and phase 1 added five more for the per-hand rule (§4.8) — the tap inside a hold on the same
side, the same tap on the other side passing, the gap-0 settle case, the flick-vs-tap differential
pair, and the pure `handFindings` drive. The count was 24 at phase 5's close; 29 is this tree's. What
is *not* covered is `fold.mjs`'s mirror, which since milestone 8 reports a named skip rather than a
match (§5.3) — and, as the top of this section says, nothing covers the paste itself.

### 10.6 The §11 gate table, as run at phase close

`project-description.md` §11 lists the commands that decide whether phase 7's work is finished. This is
that table with **this run's** exit codes and summary lines, one row per command, all twelve run in one
pass from a clean tree at `e2722c1` on **2026-12-04 (UTC)** with node v24.18.0 and tsx 4.23.15 — the
same provenance §10's intro paragraph records. Eleven of the twelve exit **0**; `doc:check` exits **1**
for its one pre-existing finding, which §11's bar states as the expected result.

Each summary line is the **tool's own last line, verbatim**, not reconstructed. Two mechanical notes, so
the table can be reproduced rather than admired:

- **npm's `notice` preamble is stripped.** Every `npm run` prints `npm notice run lyra@0.1.0 …` and
  `npm notice run <the command>` to stderr first. That is npm echoing the script line, not the tool
  printing, so it is not part of any summary line below. §10's blocks were stripped the same way, and
  the stripping has not changed. One command's summary is **not on stdout**: `doc:check` writes its
  finding to **stderr** and nothing to stdout, which is why its row quotes a line that a
  stdout-only capture would have lost. The other eleven print to stdout.
- **`charts:check` prints 784 `· fold` lines**, 49 per chart. They are §5.3's measurement and are
  summarised there, exactly as §10.1 summarises them; the row below carries the count and the final
  line, which is the same rule §10 set for its own paste. Nothing here pastes 900 lines.

| Command | Exit | Its own summary line |
|---|---|---|
| `npm run typecheck` | **0** | *(nothing — clean; `tsc --noEmit` printed no diagnostic at all)* |
| `npm test` | **0** | `ℹ tests 2063 · ℹ suites 494 · ℹ pass 2063 · ℹ fail 0 · ℹ skipped 0` |
| `npm run charts:check` | **0** | `charts:check — 16 chart(s) pass every rule` — after 784 `· fold` lines (§5.3) |
| `npm run charts:check -- --self-test` | **0** | `charts:check --self-test: 24 case(s) — the fixture passes and every rule refuses its violation` |
| `npm run charts:expand:check` | **0** | 16 `✓ … matches its schedule, byte for byte` lines, one per chart, and no other verdict |
| `npm run assets:check` | **0** | `51 step(s) checked, 0 mismatch(es)` — and, above it, `✓ lyra/assets/manifest.json      byte-identical` |
| `npm run palette:check` | **0** | `check-palette: src/render/songPalette.ts matches tools/artgen/palettes.mjs for 4 songs × glow/wash.` |
| `npm run telemetry:check` | **0** | `check-telemetry-schema: ok — 109 key paths, 10 kinds, 6 refusals, 4 tasks, 10 SUS items, 7 SEQ points.` |
| `npm run deps:check` | **0** | `24 bundled modules checked, 0 mismatch(es)` |
| `npm run bundle:check` | **0** | `bundle: 5300 KB JS · 8622 KB assets` and `pipeline binaries: 38 expected, 38 present, 0 missing` |
| `npm run doc:check` | **1** | `check-tuning-doc: docs/gameplay-tuning.md is INCOMPLETE (1 finding(s)).` → `9: the rung is "not chosen" — that is no longer an acceptable answer; name rung (a), (b) or (c)` |
| `npm run doc:check -- --self-test` | **0** | 8 `ok` lines, one per rule and its reverse, and no `FAIL` |

Four things in that table are worth reading rather than skimming:

- **`doc:check`'s exit 1 is the bar, not a failure.** §11 asks for "the one pre-existing `§9` rung
  finding, and **no new finding**", and the count is **1 finding**. The finding is phase 3's owed
  device decision, which `gameplay-tuning.md` §9 records as deliberately unfilled; phase 7 must not
  "fix" it, and does not. §10.6's closing paragraph records the re-run's count so a second finding
  would have shown up here.
- **`telemetry:check` writes a node warning to stderr** —
  `MODULE_TYPELESS_PACKAGE_JSON`, about `src/telemetry/record.ts`, re-parsed as an ES module because
  it uses module syntax while `package.json` declares no `type`. It is **node's**, it is pre-existing,
  and it is **not a finding**: the exit code is 0 and the `ok — …` line is the command's verdict. It is
  named here once rather than pasted as output or hidden, because a reader who sees it in their own
  terminal should find it already accounted for.
- **`typecheck`'s row has no summary line because the tool has none.** `tsc --noEmit` is silent when it
  is clean, which is the strongest form of the result — there is no "0 errors" line to quote, and
  inventing one would be the sort of paste this section exists to prevent.
- **`--audio` is not in this table.** It is not a §11 gate, it exits 1 by design for `overclock.easy`
  (§10.3), and adding it would put a red row in a phase whose bar is "every gate passes". §10.2's
  phase-5 record stands as it is.

> **This table is phase 7's run, not phase 1's, and it is deliberately left as such.** It is a record
> of twelve commands at `e2722c1`, and the numbers in it are what that tree printed — including the
> `24 case(s)` self-test count that phase 1 later raised to **29** and the `2063`/`2069` test counts it
> later raised to **2093**. Phase 1 did not re-run all twelve and does not restate them here: §10.1's
> fresh paste is phase 1's gate evidence, §10.5 records the 29, and re-running this table would be a
> second copy of a record whose phase has closed.

**Phase 7 re-ran from its finished tree, and nothing moved but the test count.** After the three
documents and the one test were edited, all twelve commands were run again on **2026-12-04 (UTC)** from
that tree. The result is the table above with **one number changed and no exit code changed**: `npm test` printed
`ℹ tests 2069 · ℹ suites 495 · ℹ pass 2069 · ℹ fail 0 · ℹ skipped 0`, measured rather than carried —
2063 was the count before the edit, and the six new assertions in `deviceQa.test.ts` that hold §14 to
its word are the difference (six tests in one new `describe`, which is also why the suite count moved by
one). Every other summary line is **identical**: `charts:check` still ends `16 chart(s) pass every rule`
with 784 `· fold` lines, `charts:check --self-test` is still 24 cases, `charts:expand:check` is still
sixteen `✓` lines, `assets:check` still reports `51 step(s) checked, 0 mismatch(es)`, `typecheck` is
still silent, and `doc:check` still exits **1** with **exactly one** finding — the pre-existing `§9`
rung, and no second one from the tables this phase wrote into `gameplay-tuning.md`. That is the exit
bar's third clause checked rather than asserted: the documents cannot move a chart or an asset, the
suite is the one run that reads `device-testing.md` and the amended test, and it is green with §14 in
the document.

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

### 11.3 The lane mechanic

The lane change gets its own row, because it is the newest thing on the playfield and the only place the
fold is judged by a player rather than measured. It is also the thinnest claim in the phase, so it is
worth stating precisely rather than implying otherwise:

**Every chart moves its lanes.** Since §5.2's policy mandates at least one arc at every tier, all
sixteen charts ask for the gesture — Easy once, Normal twice, Hard three times, Expert four — so "does
the mechanic read as anticipated rather than reacted" applies to **all sixteen**, and the question that
matters on a phone is the *timing* of the countdown-free warning before each arc rather than whether one
appears at all.

| Question | Answer |
|---|---|
| Did the arcs read as anticipated rather than reacted? | not measured — no device |
| What did the chart feel like after a deliberately missed arc? | not measured — no device |
| Which charts ask the question? | all sixteen; 1 / 2 / 3 / 4 arcs by tier |

What *is* measured about the fold is §5.3's table, from the shipped charts' own `charts:check` report:
every non-Easy chart's opening set already has a negative worst gap, and only 2 of each Hard or Expert
chart's 49 reachable lane sets are clean (8 on Pixel Heart Expert, 28 on Easy). That is the cost of a
missed arc measured from the data. It is not a report of what it feels like.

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
