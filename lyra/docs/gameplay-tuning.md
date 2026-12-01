# Gameplay tuning — phase 3

The method for settling phase 3's timing risk, the tables the single device session fills, and the
retirement criterion the phase is judged against.

**Status:** the method is complete, the instrument exists, and the closing gate is a script
(`npm run doc:check`) — but **no measurement has been recorded yet**, so the gate is open and the phase
is not green. Every **data cell** that needs a device session still reads `TBD` or `not recorded`. Those
two strings are deliberate and are exactly what the checker looks for: a `TBD` is a cell nobody measured,
so replacing one with a dash, an estimate, or a prettier word would not satisfy the gate — it would hide
it. Nothing in this document is a result until the session replaces those cells with numbers.

Related: `project-description.md` §5.1 risks 1–2 (§3.2 for the Offset and Note Speed settings),
`phase-3-implementation-plan.md` decisions 2 and 3 and milestones 8–9, `docs/device-testing.md` (phase
1's session, whose report style §6 reuses and whose §8 recorded the 32.6 ms point measurement this
document turns into a distribution), and `lyra/src/game/tuning.ts` (the values §7 tables).

### Milestone 9, as of this commit

Milestone 9 built the **gate** and the **procedure**; it did **not** run the session, because the
session needs a physical iPhone and this work ran without one. What that means, stated plainly so the
next reader is not misled:

- **No number here is invented.** Every cell a phone must produce is still a placeholder, and the gate
  reports them rather than hiding them.
- **`tuning.ts` and `clock.ts` are unchanged.** With no calibration, no distribution and no per-gesture
  delta, there is no evidence that any constant should move — and a tuning pass that edits a constant
  without evidence is the one thing this document exists to prevent.
- **The phase is not green.** `npm run doc:check` exits non-zero on this document, by design.
- **What milestone 9 did deliver:** the run order (§2.4–§2.6), the attempt log (§2.8), a per-row source
  for every fact (§3), and the closing gate as a script with a two-directional self-test (§10).

The next step is a person with a phone: run §2, paste the two blocks into §3, and `npm run doc:check`
is what says the phase may be called green.

---

## 1. What this document proves, and what it does not

The phase's central claim is "this is where the audio-clock risk is retired". That claim is only honest
if the clock is measured, so this document is the measurement's record. A **met** against §8's criterion
means, and only means:

1. **The clock's prediction error is small enough to judge against.** Between two audio status samples,
   the clock extrapolates the song's position from its anchor. The *anchor error* is how far that
   extrapolation had drifted from the position the platform next reported, in `performance.now()`'s
   domain, measured on a physical iPhone 13 in Expo Go under SDK 58. `p95 ≤ 12 ms` and `max ≤ 30 ms`
   over a full song is the bar, and it is the bar because it leaves the Expert Perfect window (±35 ms)
   real headroom.
2. **The status cadence is known as a distribution, not a point.** Phase 1 recorded one 32.6 ms interval
   against a requested 100. This document records count, mean, p50, p95, min and max over a whole song.
3. **The player's residual bias is measured, not guessed.** The Offset setting exists because the clock
   cannot remove the constant part of audio-output latency (plan decision 2). §5 records a 30-second tap
   calibration whose mean signed error is the number to type into it.

It proves nothing about the following, and a reader must not infer them:

- **Not the chart.** The placeholder chart is generated from the synth's own event list, so every tap
  sits on a real transient. Chart-authoring error is phase 4's, and a note that feels late here is the
  clock or the tuning, not the chart.
- **Not the judgement windows.** §8 records whether the clock is good enough for the windows; it does
  not decide what the windows should be. That is §7's tuning column and the values are still
  unchosen.
- **Not the hit radius or the note speed as *feel*.** Those are §7 rows the session may move on the
  basis of the per-gesture deltas, but "it feels right" is a person's verdict recorded beside a number,
  not a number.
- **Not Android, not a release build, not another phone or iOS.** One device, one OS build, one Expo Go
  build, on the date in the attempt log. The results are evidence for that stack, which is the stack
  the plan is written against.
- **Not the frame rate under load.** §6 records the frame rate **with the diagnostics overlay open**,
  because that is where the counter lives. It is evidence about the overlay, not a performance ceiling
  for the game.
- **Not that one gesture's `PASS` is machine-proven.** §4's rows are the person's verdict. The report
  prints derived evidence beside each row (how many notes of that type were judged, and how they were
  timed), and a reader should check that evidence before believing the verdict — `PASS` beside
  `judged 0` is an inference with nothing behind it.

---

## 2. Run instructions

### 2.1 Install, once

```sh
cd lyra && npm install
cd lyra && npm run deps:check
```

`deps:check` confirms every installed native module matches the version Expo Go ships for SDK 58. A
mismatch is the most likely way to lose the session, so run it before touching the phone.

### 2.2 Pre-session checklist

The same five items as `docs/device-testing.md` §3, because each has cost a session before:

1. Expo Go is updated in the App Store (it supports one SDK at a time).
2. Phone and laptop are on the same Wi-Fi, not a guest SSID, not a VPN.
3. The **ringer switch is off** (physical switch, showing orange). The audio session is
   `playsInSilentMode: true`, so the song plays regardless — but record what the switch was doing,
   because a reading taken with it on is not comparable with phase 1.
4. **Low Power Mode is off** (Settings → Battery). It suppresses haptics and can affect audio session
   behaviour and frame rate, so §6's numbers taken with it on say nothing useful.
5. **Auto-lock is at least 2 minutes**, and Brightness is up.

Also: close other audio apps (the session is `doNotMix`), and **record the output route** in §5 — a
Bluetooth or AirPlay output changes the answer by up to ~300 ms, which is larger than every window in
the game.

### 2.3 Start the dev server

```sh
cd lyra && npx expo start
```

Scan the QR with the Camera app. If the LAN cannot reach the phone, `npx expo start --tunnel` is the
documented fallback (`docs/device-testing.md` §2.3); it changes only how the bundle is delivered, so
in-app timing is unaffected — but note in §3 that the session ran over the tunnel.

### 2.4 Route A — the clock distribution alone (`/dev/clock`)

The narrowest, safest measurement, and the one to run **first** in every session:

1. Open `/dev/clock` — the app opens on `/`, whose diagnostics strip links it; `/spike` links it too.
2. Tap **Tap to start**. The song plays; the screen samples the clock for as long as you leave it.
3. Leave it for the **whole track** (~51 s). A distribution wants every sample, not the first ten
   seconds.
4. Read the two panels — *status interval* and *anchor error* — and press **Copy report**.
5. Paste the block into §3.

This route measures the clock and nothing else. If it fails the criterion, the session stops caring
about gameplay and §9's ladder applies; running it first is what keeps that discovery cheap.

### 2.5 Route B — the gameplay session (`/game`)

The full session: the clock, the timing deltas, the per-gesture breakdown, the late-input count and the
calibration.

1. Open `/game` (optionally `/game?song=neon-skyline&difficulty=expert`, which is the only pair this
   build ships a chart for; the default is that pair).
2. Tap **▶ start**. That tap is the gesture iOS requires before an audio session may begin.
3. **Hold the pause button for about 0.6 s.** The diagnostics panel opens, and opening it **pauses the
   run and the audio** so you can read it. A short tap does nothing (the pause menu is milestone 7), so
   the panel cannot be opened by accident mid-song.
4. Walk §4's checks in the order the plan gives — tap only → holds → flicks → slides → the break
   section → health depletion → pause/restart/resume/quit — and set each gesture's verdict by tapping
   its row (pass → fail → not-run → pass).
5. Press **Copy report**. The block is one fact per line plus one `PASS|FAIL|NOT-RUN` row per gesture;
   paste it into §3 and §4.
6. To close the panel, long-press the pause button again (or tap **close**). Closing resumes the run and
   the audio.

The run **continues past a failure**: a gesture failing does not end the session, and `not-run` is not a
pass. Play deliberately badly once to confirm the failure path, then restart and continue.

### 2.6 Calibration

§5's measurement. Inside the panel:

1. Press **start calibration**. The audio plays; the chart is not drawn and no note is judged (the
   reducer stays paused), so nothing can be missed.
2. **Tap the playfield on the beat** for 30 seconds. Tap anywhere on the playfield, not on a button —
   the taps go through the same touch pipeline that judges notes, which is the point.
3. The strip shows the running tap count, mean signed delta and the recommendation. A tap further than
   the tier's Bad window from a beat is discarded (it would have been a Miss in a chart) and the count
   of discards is shown.
4. At 30 s the pass ends by itself and freezes. Read **recommended offsetMs** and record it in §5.
5. **Do it twice.** Two passes whose recommendations disagree by more than ~5 ms are not a measurement;
   the usual cause is tapping with the finger's travel rather than on the beat, or a route change
   between the passes.

The recommendation's sign is the setting's: **positive means audio is late relative to the visuals.**
It is the mean of `tap − beat`, so a positive mean means the taps were consistently late. A negative
recommendation is just as valid and must not be "corrected" to zero.

### 2.7 Before you type the number in — read §5's caveat

The recommendation is two effects in one number. Do not record it as "the audio latency" until the touch
timestamp offset has been measured; §5 says why.

### 2.8 Attempt log

One row per attempt, in order. §1's "on the date in the attempt log" and §9's "Recorded by / at" both
point here, and the reason it exists is that a session that fails halfway is still evidence: an attempt
that produced no distributions because the clock stalled is a finding about the clock, and the next
attempt needs to know it happened rather than rediscovering it.

| # | Date and time | Route(s) run | Outcome (completed / abandoned, and why) | Report block pasted into |
|---|---|---|---|---|
| 1 | TBD | TBD | TBD | TBD |

A second attempt gets a second row and its own §3–§5 transcription; if the two disagree, record both and
say which one §8's verdict is based on, rather than averaging them.

---

## 3. Measurement table

Transcribe from the block named in each section's **Source** column — there are two blocks and they
carry different facts (§3.1). `TBD` in a **Value** cell means *not yet measured by a device session*; it
is the literal string `npm run doc:check` looks for in data cells, so do not replace it with a dash.

### 3.1 Session environment

**Two blocks, not one.** The gameplay diagnostics block (`/game`'s **Copy report**) carries only
`song:`, `stage:` and `session:` — it has no device, OS or SDK lines, and adding them would mean this
milestone editing milestone 8's `diagnostics.ts` for a fact it does not measure. The device facts come
from **phase 1's harness block** (`/spike` → *Copy report*, `src/spike/SpikeReport.tsx`), which prints
`device:`, `ios:`, `sdk:` and `expo go:` in the same session. The left column says which block or
observation each row comes from, so nobody hunts for a line that does not exist.

| Fact | Source | Value |
|---|---|---|
| Date and time | `session:` line of either block | TBD |
| Device model (name · model id) | phase-1 harness block, `device:` line | TBD |
| iOS version (build) | phase-1 harness block, `ios:` line | TBD |
| Expo Go version · execution environment | phase-1 harness block, `expo go:` line | TBD |
| Project SDK version | phase-1 harness block, `sdk:` line | TBD |
| Stage · scale · bound | phase-1 harness block, `stage:` line (the gameplay block has stage size only, no scale) | TBD |
| Ringer switch at the session | observed — §2.2 item 3 | TBD |
| Low Power Mode at the session | observed — §2.2 item 4 | TBD |
| Network (LAN or tunnel) | observed — §2.3 | TBD |
| **Audio output route** (speaker / wired / Bluetooth / AirPlay) | observed — §2.2 | TBD |
| Which route was used (A `/dev/clock`, B `/game`, or both) | observed | TBD |

If phase 1's harness block is not copied, the device facts are missing rather than inferred: record them
from the phone's own Settings → General → About, and say so in the Value column, because a model id typed
from memory is not the same claim as one the app printed.

### 3.2 Status interval · ms

Requested cadence is `UPDATE_INTERVAL_MS = 100` (`useSongClock.ts`); the platform clamps it. Phase 1's
point measurement was **32.6 ms** (`docs/device-testing.md` §8) and that is the number this table turns
into a distribution.

| Count | Mean | p50 | p95 | Min | Max |
|---|---|---|---|---|---|
| TBD | TBD | TBD | TBD | TBD | TBD |

A value far above ~35 ms is a finding about the platform, not a bug: report it as shown. A very large
`max` with a small `p95` is a JS-thread hiccup somewhere in the song, and §6's late-input count is the
number that says whether it mattered.

### 3.3 Anchor error · |ms|

The prediction residual: `audioMs − timeAt(receivedAtMs)` measured **against the previous anchor,
before ingesting the sample**. Measured after ingesting it would be identically zero. Magnitudes here;
the signed mean is kept separate because a systematic sign is output latency, not jitter.

| Count | p50 | p95 | Max | Mean signed |
|---|---|---|---|---|
| TBD | TBD | TBD | TBD | TBD |

### 3.4 Clock health

| Fact | Source | Value |
|---|---|---|
| Status updates received | either block (`clock updates:` / `status updates:`) | TBD |
| Accepted samples | either block | TBD |
| Rejected: duplicate / non-monotone / backwards / invalid | either block (`rejected samples:` / `rejected:`) | TBD |
| `degraded` observed during the song (yes/no, and roughly when) | **`/dev/clock` block only**, `clock: rate … · degraded …` line | TBD |

**`degraded` has to come from `/dev/clock`.** It is time-based and event-less, so the gameplay block does
not print it at all (`diagnostics.ts` does not track it); only `/dev/clock` polls the clock's own state
for it at 4 Hz. A `false` there means "not degraded at the instant of the 4 Hz sample", which is the
honest reading: a sub-250 ms stall between samples is invisible to a 4 Hz poll. Run §2.4 for this row.

### 3.5 Judgement timing · the player's bias

All five rows come from the **gameplay block** (`/game` → **Copy report**), not `/dev/clock`.

| Fact | Value |
|---|---|
| Notes judged by an input (the delta's sample size) | TBD |
| **Mean signed delta** (`input − note`; negative = early, positive = late) | TBD |
| Delta scatter p50 / p95 / max · \|ms\| | TBD |
| Late inputs — a press that found its note already Missed | TBD |
| Frame rate with the overlay open · fps | TBD |

This whole table is one run. §3.3 is the clock; this is the player. A clean §3.3 with a shifted mean
here is an offset problem; a wide §3.3 with a clean mean is a clock problem; a shifted mean on one note
type alone (§4) is that gesture's threshold.

---

## 4. Per-gesture table

One row per note type, as the report prints them. **Verdict** and **evidence** come from the report
block verbatim; the evidence column is what makes the verdict checkable.

Note counts are the placeholder chart's composition, so a `judged` far below them means notes were not
reached (a failure, or a restart) rather than that the gesture was not exercised.

| Gesture | Notes in chart | Verdict | Evidence from the report (judged · counts · mean Δ) | Note |
|---|---|---|---|---|
| `tap` | 50 | TBD | TBD | TBD |
| `hold` | 10 | TBD | TBD | TBD |
| `flick` | 20 | TBD | TBD | TBD |
| `slide` | 30 | TBD | TBD | TBD |
| `break` | 6 | TBD | TBD | TBD |

How to read a row:

- **`tap`** — the baseline. Its mean delta is what a correctly-set offset looks like; every other type
  is compared with it.
- **`hold`** — a hold yields **one** judgement (plan decision 3): its head is judged like a tap, its
  tail decides whether the tier stands or drops one. The recorded delta is the **head's press**, never
  the tail's resolve instant, so a hold's mean should sit with the taps. A hold mean that is later than
  the taps by any consistent amount is a bug in that attribution, not a tuning finding; a *verdict*
  failure with a clean mean is the sustain rule (`HOLD_MIN_SUSTAIN_MS`, `HOLD_TAIL_TOLERANCE_MS`).
- **`flick`** — the row where a systematic bias means the *velocity threshold*, not the offset. A flick
  that is always late means `FLICK_MIN_SPEED_PX_PER_S` is high enough that the player has to start
  moving before the note is in the window; it is one of §7's values and one of the few this document
  can point at a number for.
- **`slide`** — a biased slide is `SLIDE_MIN_SPEED_PX_PER_S` / `SLIDE_MIN_DURATION_MS`; a `FAIL` with a
  clean mean is more likely the direction rule or the backtrack tolerance.
- **`break`** — 6 notes in one section. `FAIL` here with nothing else failing is the section gate
  (`break-outside-section`) or the break radius, not the timing.

---

## 5. Calibration result

The Offset setting is `project-description.md` §3.2's "shifts audio-vs-visual alignment, in 0.1 steps".
Until this session it is a guess; this table is what turns it into a measurement.

| Fact | Pass 1 | Pass 2 |
|---|---|---|
| Date and time | TBD | TBD |
| Audio output route | TBD | TBD |
| Beat period the taps were scored against (`samplesPerBeat / (sampleRate/1000)`) | TBD | TBD |
| Taps accepted | TBD | TBD |
| Taps discarded (further than the Bad window from a beat) | TBD | TBD |
| **Mean signed delta · ms** | TBD | TBD |
| **Recommended `offsetMs`** (mean to 0.1) | TBD | TBD |
| Sign read back in words ("late"/"early") | TBD | TBD |
| Agreement between the two passes · ms | TBD | — |

**The recorded value for the setting:**

| Setting | Value to enter | Where it was recorded |
|---|---|---|
| Offset · ms, 0.1 steps | TBD | TBD |

### The caveat this number carries

The mean signed delta mixes **three** things, and only one of them is the Offset setting's business:

1. **Audio output latency** — the time between the player starting to render a sample and the speaker
   emitting it. This is what the setting exists to cancel.
2. **The touch timestamp domain error.** `GameSurface.tsx`'s `TOUCH_TIMESTAMP_OFFSET_MS` is still `0`:
   the conversion from a touch's native timestamp into `performance.now()`'s domain has never been
   measured on this device. `mapping.ts`'s plausibility guard means a wrong value degrades to "judge at
   handler entry" rather than making notes unjudgeable — but if the two domains differ by a constant,
   that constant is inside this mean.
3. **The player's own bias** — the systematic part of "I tap slightly ahead of the beat".

**So: measure the touch offset first, or record the recommendation as "two effects in one number".**
The measurement is one tap on `/dev/clock`, which prints `nativeEvent.timestamp` beside
`performance.now()` and their difference. Enter that difference as `TOUCH_TIMESTAMP_OFFSET_MS` only if
it is stable across several taps; if it is not stable, record it as unmeasurable and say so here, and
treat §5's recommendation as the combined figure it is.

---

## 6. The report block

The session's evidence reaches this document as text, through the overlay's **Copy report** button
(`expo-clipboard`, phase 1's mechanism). One fact per line, keys in a fixed order, no markdown and no
tabs, so a cell can be filled by grepping for its line. The shape (values illustrative, **not** this
session's):

```
lyra gameplay diagnostics — report
session: <ISO timestamp>
song: <songId> · <difficulty>
stage: <w> × <h>
clock updates: <n> (accepted <n>)
status interval: count <n> · mean <n> ms · p50 <n> ms · p95 <n> ms · min <n> ms · max <n> ms
anchor error |ms|: count <n> · p50 <n> ms · p95 <n> ms · max <n> ms · mean signed <+n> ms
criterion (p95 ≤ 12 ms, max ≤ 30 ms) this session: met | not met | no data
rejected samples: duplicate <n> · non-monotone <n> · backwards <n> · invalid <n>
judged notes: <n> · mean signed delta <+n> ms
delta scatter |ms|: p50 <n> ms · p95 <n> ms · max <n> ms
late inputs (note already missed): <n>
frames: <n> fps over <n> frames (overlay open)
calibration: <n> s · beat <n> ms · taps <n> · rejected <n>
calibration mean delta: <+n> ms
calibration recommended offsetMs: <n>
tap: PASS|FAIL|NOT-RUN — judged <n> · perfect <n> · great <n> · good <n> · bad <n> · miss <n> · mean Δ <+n> ms
flick: PASS|FAIL|NOT-RUN — <same>
slide: PASS|FAIL|NOT-RUN — <same>
hold: PASS|FAIL|NOT-RUN — <same>
break: PASS|FAIL|NOT-RUN — <same>
recorded: <n> of 5
```

Three things to know while using it:

- **Nothing is green by inference.** An untouched gesture prints `NOT-RUN`, and a default report
  contains no `PASS` at all. `recorded: n of 5` counts only the rows a person set.
- **The block is one run's.** A restart keeps the clock distributions and the calibration (they belong
  to the session) and clears the timing deltas (they belong to the run), so the block copied after a
  restart has a smaller `judged notes` than the song had. Copy after the run you want recorded.
- **The frame rate is measured with the panel open.** It is not the game's rate and must not be
  recorded as one.

---

## 7. Tunables

Every value the tuning pass may move, all in `src/game/tuning.ts` unless the row says otherwise. The
**Current** column is this commit's value; the **Tuned** column is empty until the session fills it.

What to write in **Tuned**, and nothing else:

| If the session… | Write | Because |
|---|---|---|
| moved the constant | the new number | and say in the row's section why it moved, with the figure that forced it |
| measured and left it alone | `unchanged` | a measurement that found the value right is still a measurement |
| never exercised it (an easier tier, or §7.6) | `unchanged — not exercised by the Expert session` | it is a statement about what the session did, not a claim that the value is right |

An easier tier's windows cannot be tuned from an Expert-only session: the session's deltas say nothing
about how a Normal chart feels. `unchanged — not exercised` is the honest cell for those rows, and it is
deliberately not the same claim as `unchanged`.

`Wireframe fact:` values are not tunable — they come from `wireframes/*.json` or the description, and
changing one would break a deliverable.

### 7.1 Judgement windows (`JUDGEMENT_WINDOWS`)

| Constant | Tier | Current | Kind | Tuned |
|---|---|---|---|---|
| `perfect` | easy | 70 | tuning choice | TBD |
| `great` | easy | 125 | tuning choice | TBD |
| `good` | easy | 160 | tuning choice | TBD |
| `bad` | easy | 215 | tuning choice | TBD |
| `perfect` | normal | 55 | tuning choice | TBD |
| `great` | normal | 105 | tuning choice | TBD |
| `good` | normal | 140 | tuning choice | TBD |
| `bad` | normal | 195 | tuning choice | TBD |
| `perfect` | hard | 45 | tuning choice | TBD |
| `great` | hard | 90 | tuning choice | TBD |
| `good` | hard | 125 | tuning choice | TBD |
| `bad` | hard | 175 | tuning choice | TBD |
| `perfect` | expert | 35 | tuning choice | TBD |
| `great` | expert | 75 | tuning choice | TBD |
| `good` | expert | 110 | tuning choice | TBD |
| `bad` | expert | 160 | tuning choice | TBD |

The Expert row is the one the retirement criterion is sized against: a ±35 ms Perfect window with a
measured anchor error p95 ≤ 12 ms leaves real headroom. Narrowing these is only defensible if §3.3 met
the criterion.

### 7.2 Note travel

| Constant | Current | Kind | Tuned |
|---|---|---|---|
| `NOTE_SPEED_DEFAULT` | 11.0 | wireframe fact (default), tuning choice (scale) | TBD |
| `TRAVEL_BASE_MS` | 16000 | tuning choice | TBD |
| `TRAVEL_MIN_MS` | 400 | tuning choice | TBD |
| `TRAVEL_MAX_MS` | 4000 | tuning choice | TBD |

`travelMs = clamp(16000 / noteSpeed, 400, 4000)`, so the default is ≈1454.5 ms. A frame-rate problem
(§3.5's fps) is a reason to move these; a *timing* problem is not.

### 7.3 Hit radii

| Constant | Current | Kind | Tuned |
|---|---|---|---|
| `HIT_RADIUS_DESIGN_PX` | 80 | tuning choice | TBD |
| `BREAK_RADIUS_DESIGN_PX` | 170 | tuning choice | TBD |

A gesture whose evidence shows `out-of-radius`-shaped failures at the right timing is this row, not the
offset. 80 design px is ≈31 pt of radius at the iPhone 13's 0.39 stage scale.

### 7.4 Gesture thresholds

| Constant | Current | Kind | Tuned |
|---|---|---|---|
| `FLICK_MIN_SPEED_PX_PER_S` | 900 | tuning choice | TBD |
| `SLIDE_MIN_SPEED_PX_PER_S` | 250 | tuning choice | TBD |
| `SLIDE_MIN_DURATION_MS` | 60 | tuning choice | TBD |
| `SLIDE_MAX_BACKTRACK_PX` | 6 | tuning choice | TBD |
| `GESTURE_SAMPLE_WINDOW_MS` | 120 | tuning choice | TBD |
| `GESTURE_TRAIL_MS` | 250 | tuning choice | TBD |

The first four are exactly what a per-gesture bias points at: `flick` late → the velocity threshold;
`slide` failing while its mean is clean → the duration, backtrack or direction rule.

### 7.5 Timing tolerance

| Constant | Current | Kind | Tuned |
|---|---|---|---|
| `MISS_GRACE_MS` | 40 | tuning choice | TBD |
| `HOLD_TAIL_TOLERANCE_MS` | 160 | tuning choice | TBD |
| `HOLD_MIN_SUSTAIN_MS` | 120 | tuning choice | TBD |

**`MISS_GRACE_MS` is the one row §3.5's late-input count exists to set.** The count is "a press arrived
and its note had already stopped being judgeable"; if it is consistently above zero, the grace is too
small for the JS thread this build runs on, and raising it is the documented move. If it is zero across
a whole song, the grace is at least adequate and may be *lowered* — with the caution that a lower value
makes the game less forgiving of a genuinely late handler, so leaving it is also defensible.

### 7.6 Scoring and health (listed for completeness; not this session's target)

The session does not measure these, and a tuning pass should not move them without a reason this
document can state. Every row here is filled `unchanged — not exercised by the Expert session`, per §7's
vocabulary, and that is what keeps the no-placeholder gate satisfiable without inventing a score.

| Constant | Current | Kind | Tuned |
|---|---|---|---|
| `BASE_POINTS.perfect / great / good / bad / miss` | 10000 / 7000 / 4000 / 1000 / 0 | tuning choice | TBD |
| `COMBO_LADDER` (minCombo → tenths) | 0→10, 10→11, 25→12, 50→13, 100→15 | tuning choice | TBD |
| `BREAK_MULTIPLIER_TENTHS` | 20 | tuning choice | TBD |
| `ACCURACY_WEIGHT_TENTHS` | perfect 10, great 7, good 4, bad 1, miss 0 | tuning choice | TBD |
| `GRADE_THRESHOLDS_TENTHS` | SS 995, S 970, A 940, B 900, C 850, D 700 | wireframe fact (letters), tuning choice (thresholds) | TBD |
| `HEALTH_DELTA` | perfect +1.5, great +1, good +0.5, bad −4, miss −8 | tuning choice | TBD |
| `HEALTH_MIN` / `HEALTH_MAX` | 0 / 100 | tuning choice | TBD |

### 7.7 Values outside `tuning.ts` this document also records

| Constant | File | Current | Kind | Tuned |
|---|---|---|---|---|
| `TOUCH_TIMESTAMP_OFFSET_MS` | `src/input/GameSurface.tsx` | 0 | measurement (§5) | TBD |
| Offset setting | not built yet (phase 5/6 settings store) | — | measurement (§5) | TBD |
| `STALL_PAUSE_MS` | `src/game/countdown.ts` | 1000 | design (see the file) | TBD |
| `UPDATE_INTERVAL_MS` | `src/game/useSongClock.ts` | 100 | phase-1 measurement | not tunable |

The Offset setting has no home in this build: there is no settings store until phase 6 and `tuning.ts`
holds no offset constant. Until one exists, §5's recommendation is recorded here and **not applied** —
applying it would then need a constant in `tuning.ts` and one application point in the resolve path.
That is a deliberate deferral, stated so it cannot be mistaken for the value having been applied.

---

## 8. The retirement criterion

Plan decision 2, verbatim: the audio-clock risk may be called retired when the measured error between
the frame extrapolation and the freshest audio sample has **p95 ≤ 12 ms and max ≤ 30 ms over a full
song.**

| Question | Answer |
|---|---|
| p95 measured (§3.3) | TBD |
| max measured (§3.3) | TBD |
| Against `p95 ≤ 12 ms` | TBD |
| Against `max ≤ 30 ms` | TBD |
| **Criterion, this session** | TBD |
| **Criterion, this phase** | **not recorded** |

The last two rows are different claims and both are needed. *This session* is the report block's own
line for the run that was copied. *This phase* is the person's verdict after the session, recorded
here as **met** or **not met** with the figures beside it:

> Phase verdict: **not recorded** — figures: TBD / TBD (p95 / max, ms)

If the criterion was **met**, say so here and the phase's clock risk is retired; §9 stays as the record
of what would have happened.

If it was **not met**, the phase **ends ungreen**. That is the plan's explicit outcome, not a failure of
the session: writing the numbers down honestly is what the phase was for, and §9 is the decision that
follows.

---

## 9. If the criterion was not met — the fallback ladder

`project-description.md` §5.1 risk 2, in order. Each rung costs more than the one before, so they are
attempted in order and the first that meets the criterion stops the ladder.

**(a) Interpolate between position samples.** This is *already* what the clock does — the anchor plus a
least-squares rate is exactly an interpolation between the samples it has. So failing here does not mean
"interpolate harder": rung (a) failing points at the **cadence**, not the interpolation. The question to
answer before moving on is whether §3.2's distribution is a platform clamp (a p50 near 32 ms with a
tight spread) or a pathological stream (a large spread, or a large `max` with a normal p50). A clamped
cadence is not fixable in JS and the ladder moves to (b); a pathological stream may be a JS-thread
problem, and the late-input count in §3.5 is where to look for its gameplay consequence.

**(b) A native-precision metronome from a short looping buffer.** If the platform's reported position
cannot support the criterion, stop trusting it for *judgement* and drive the timing from a short looping
buffer the app owns. This is a real design change — a second time base, and a re-validation of the
render/judge pair — and the plan scopes it as the second rung for that reason.

**(c) Evaluate the `expo-av` route.** A different audio package reports position differently. This is
the last rung, and it is an evaluation rather than a commitment.

**The rung chosen is a person's decision and is recorded here:**

| Question | Answer |
|---|---|
| Which rung was chosen | TBD |
| Why (the figures that forced it) | TBD |
| What it costs (milestones, or a phase re-plan) | TBD |
| Recorded by / at (the attempt-log row in §2.8) | TBD |

If the criterion **was** met, fill this table with `not applicable — the criterion was met` and the
figures beside it, rather than leaving it blank; a blank reads as "nobody decided", which is a different
thing from "no decision was needed".

---

## 10. Where the results go, and who does it

This document is the method. **Milestone 9 is the session that fills it**, and its closing gate is
machine-checkable so the phase cannot be closed on a person's word:

```sh
cd lyra && npm run doc:check     # the gate below, as a script
cd lyra && npm run doc:check -- --self-test   # proves the checker passes a filled doc and fails an empty one
```

The checker (`scripts/check-tuning-doc.mjs`) enforces, and exits non-zero until every one holds:

- no **data cell** in any table is a placeholder (`TBD`, `not recorded`);
- §3.2 carries six numbers, §3.3 five, §3.5 the five rows it names;
- §4 has one row per gesture — `tap`, `hold`, `flick`, `slide`, `break` — each with a `PASS`/`FAIL`/
  `NOT-RUN` verdict and non-empty evidence, and a `NOT-RUN` with a stated reason;
- §5 carries a numeric mean delta and recommendation in both passes;
- §8 carries p95 and max as figures, `met`/`not met` against each bound, a session verdict, and a phase
  verdict line with the figures beside it;
- §9 names a rung (`a`/`b`/`c`) — or `not applicable` when the criterion was met;
- and the full headless gate passes one more time (`npm run deps:check`, `npm run typecheck`, `npm test`,
  `npx expo-doctor`, `npx expo export --platform ios`).

**Why it reads cells and not the whole file.** An earlier draft of this gate said "the file contains no
`TBD` and no `not recorded`". That can never pass: the document has to tell the person what an unfilled
cell looks like, so the instructions — including the sentence defining the gate — contain both strings,
and a whole-file search could only be satisfied by deleting the gate's own definition. Reading table
**data cells** lets the prose say "a cell reading `TBD` is unfilled" while only a cell that still *is* a
placeholder fails. `--self-test` pins that distinction: a filled fixture must pass, an unfilled one must
fail, and prose naming the placeholders must not fail.

**The honest state as of this commit:** the checker **fails**, by design, and the phase is **not green**.
The method, the instrument and the gate are complete; the measurement needs a phone, and no number in
this document was invented to close the gate. Until a session fills §3–§5 and §8, this document is a
method with its evidence columns open — which is what milestone 8 owns and what it is honest to leave
behind.

