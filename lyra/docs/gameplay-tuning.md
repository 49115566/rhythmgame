# Gameplay tuning — phase 3

The method for settling phase 3's timing risk, the tables the single device session fills, and the
retirement criterion the phase is judged against.

**Status:** one device session has been recorded — **Route A, `/dev/clock`, 2026-12-01** (§2.8, attempt
1). It **missed the retirement criterion**: anchor-error p95 **22.25 ms** against a 12 ms bound and max
**141.12 ms** against 30 ms (§8). The plan's instruction for that outcome is followed literally: **the
phase ends ungreen**, and decision 2's fallback is recorded as the decision *to make* (§9) rather than
made here. Because a failed clock ends the session's gameplay portion (§2.4), Route B was not run, so
§3.5, §4 and §5 carry no gameplay figures — that is the procedure working, not an omission. Every **data
cell** still reading `TBD` is a fact this session did not produce; replacing one with a dash, an
estimate, or a prettier word would hide it rather than fill it.

Related: `project-description.md` §5.1 risks 1–2 (§3.2 for the Offset and Note Speed settings),
`phase-3-implementation-plan.md` decisions 2 and 3 and milestones 8–9, `docs/device-testing.md` (phase
1's session, whose report style §6 reuses and whose §8 recorded the 32.6 ms point measurement this
document turns into a distribution), and `lyra/src/game/tuning.ts` (the values §7 tables).

### Milestone 9 — the first session, and its verdict

The phase gate has now been **run partly**, in the order §2.4 prescribes, and it stopped where the
procedure says it should stop:

- **Route A (`/dev/clock`) ran and is recorded** — attempt 1 in §2.8, 2026-12-01, ≈46.0 s of the 51.4 s
  song, 462 status updates, no rejections. Its two distributions are in §3.2 and §3.3, its clock health
  in §3.4, the two other domain offsets it happened to measure in §3.6, and its verdict in §8.
- **It missed the retirement criterion** — p95 **22.25 ms** against 12, max **141.12 ms** against 30.
  §8 records the phase verdict as **not met**. That is the plan's explicit "the phase ends ungreen"
  outcome, and it is the outcome this milestone was built to be able to report: the timing risk is now
  *settled*, and it was settled against the clock.
- **Route B was therefore not run.** §2.4 says that if the clock fails, the session stops caring about
  gameplay — running Route A first is what keeps that discovery cheap. So §3.5, §4 and §5 carry no
  gameplay figures and **every gesture row is `NOT-RUN`**, which is the honest verdict and not a `PASS`
  by default.
- **`tuning.ts` and `clock.ts` are unchanged, and the reason is in the data.** No gameplay delta and no
  calibration exist to justify moving a judgement window; §3.3's mean signed residual (−0.68 ms) says
  the clock has no systematic sign for a constant to correct; §7.2's travel time is explicitly not a
  timing lever; and §3.2 shows the cadence was delivered *as requested*, so nothing here points at a
  `tuning.ts` constant. Editing one anyway would be the failure this document exists to prevent.
- **The rung of §9's ladder is not chosen.** Plan decision 2 makes that a person's decision needing the
  planning turn that owns the next phase. §9 records what each rung weighs and answers the one question
  §9(a) asks before leaving the first rung.

The next step is therefore **not another session** but a decision: read §9, and either accept rung (a)'s
diagnosis (the cadence) or take rung (b).

---

## 1. What this document proves, and what it does not

The phase's central claim is "this is where the audio-clock risk is retired". That claim is only honest
if the clock is measured, so this document is the measurement's record. A **met** against §8's criterion
means, and only means:

1. **The clock's prediction error is small enough to judge against.** Between two audio status samples,
   the clock extrapolates the song's position from its anchor. The *anchor error* is how far that
   extrapolation had drifted from the position the platform next reported, in `performance.now()`'s
   domain. `p95 ≤ 12 ms` and `max ≤ 30 ms` over a full song is the bar, and it is the bar because it
   leaves the Expert Perfect window (±35 ms) real headroom. Measured on a physical iPhone in Expo Go
   under SDK 58; the exact model build is a fact this session did not supply (§3.1), so the result is
   evidence for **this build on this stack**, and the stack is not named more narrowly than that.
2. **The status cadence is known as a distribution, not a point.** Phase 1 recorded one 32.6 ms interval
   against a requested 100. §3.2 records count, mean, p50, p95, min and max over the run.
3. **The player's residual bias is measured, not guessed.** The Offset setting exists because the clock
   cannot remove the constant part of audio-output latency (plan decision 2). §5 is the 30-second tap
   calibration whose mean signed error is the number to type into it — **and §5 has no figures, because
   Route B never ran.** So this third condition is *unmet*, and the document says so rather than letting
   the first two imply it.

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
| 1 | 2026-12-01, 08:54:50 UTC (the block's `session:` line — its **copy** instant, not its start) | A only: `/dev/clock` | Completed for Route A; **Route B and the calibration were deliberately not run** — Route A missed the criterion (§8), and §2.4 stops the session there | §3.2, §3.3, §3.4, §3.6, §8, and verbatim in §6.1 |

A second attempt gets a second row and its own §3–§5 transcription; if the two disagree, record both and
say which one §8's verdict is based on, rather than averaging them.

---

## 3. Measurement table

Transcribe from the block named in each section's **Source** column — there are two blocks and they
carry different facts (§3.1). A cell reading `TBD` or `not recorded` means *nobody supplied this fact*, and
those are the literal strings `npm run doc:check` looks for in data cells, so do not replace one with a
dash. Where a fact is known to be absent for a stated reason, the cell says so (`not supplied — …`,
`not measured — …`) instead: that is a record of an absence, not an empty cell.

### 3.1 Session environment

**Two blocks, not one.** The gameplay diagnostics block (`/game`'s **Copy report**) carries only
`song:`, `stage:` and `session:` — it has no device, OS or SDK lines, and adding them would mean this
milestone editing milestone 8's `diagnostics.ts` for a fact it does not measure. The device facts come
from **phase 1's harness block** (`/spike` → *Copy report*, `src/spike/SpikeReport.tsx`), which prints
`device:`, `ios:`, `sdk:` and `expo go:` in the same session. The left column says which block or
observation each row comes from, so nobody hunts for a line that does not exist.

| Fact | Source | Value |
|---|---|---|
| Date and time | `session:` line of either block | 2026-12-01T08:54:50.541Z — the copy instant; the run had reached 45 952 ms of a 51 429 ms song |
| Device model (name · model id) | phase-1 harness block, `device:` line | not supplied — the phase-1 harness block was not copied this session |
| iOS version (build) | phase-1 harness block, `ios:` line | not supplied — the phase-1 harness block was not copied this session |
| Expo Go version · execution environment | phase-1 harness block, `expo go:` line | not supplied — the phase-1 harness block was not copied this session |
| Project SDK version | phase-1 harness block, `sdk:` line | not supplied — the phase-1 harness block was not copied this session |
| Stage · scale · bound | this block prints size; the harness block adds scale and bound | 592 × 370 (stage px) · scale 0.370 derived as 592/1600; **bound not printed by this block** |
| Ringer switch at the session | observed — §2.2 item 3 | not supplied — only the person at the phone can state it |
| Low Power Mode at the session | observed — §2.2 item 4 | not supplied — only the person at the phone can state it |
| Network (LAN or tunnel) | observed — §2.3 | not supplied — only the person at the phone can state it |
| **Audio output route** (speaker / wired / Bluetooth / AirPlay) | observed — §2.2 | not supplied — only the person at the phone can state it |
| Which route was used (A `/dev/clock`, B `/game`, or both) | observed | A only — `/dev/clock` |

**The six unsupplied rows above are recorded as absent, not guessed.** The device, OS, Expo Go and SDK
lines live in the phase-1 harness block (`/spike`), which this session did not copy; the four observation
rows (ringer, Low Power Mode, network, output route) are facts only the person at the phone can state. A
model id typed from memory is not the same claim as one the app printed, so these stay open rather than
being back-filled from inference — and they are the reason §8's verdict is stated as evidence for *this
build on this stack* rather than for the iPhone 13 by name. The stage row is the one environment fact this
block does supply, and it is worth reading rather than skipping: 592 × 370 is exactly 16:10, so the stage
was **height-bound** — available height 370 with `scale = 592 / 1600 = 0.370`. On a 390 pt-tall landscape
window that implies a 20 pt total vertical inset, which is the home-indicator inset and the shape an
iPhone 13-class device produces in landscape. So the geometry is **consistent with the stack the criterion
is written against**. It is support for that claim, not proof of it: two numbers cannot name a model,
which is why the device row above stays unfilled rather than being inferred from this one.

If phase 1's harness block is not copied, the device facts are missing rather than inferred: record them
from the phone's own Settings → General → About, and say so in the Value column, because a model id typed
from memory is not the same claim as one the app printed.

### 3.2 Status interval · ms

Requested cadence is `UPDATE_INTERVAL_MS = 100` (`useSongClock.ts`); the platform clamps it. Phase 1's
point measurement was **32.6 ms** (`docs/device-testing.md` §8) and that is the number this table turns
into a distribution.

| Count | Mean | p50 | p95 | Min | Max |
|---|---|---|---|---|---|
| 461 | 100.01 | 104.90 | 115.67 | 14.25 | 145.99 |

**This table contradicts the expectation the paragraph above it was written on, and that is the first
finding.** The requested interval is 100 ms and the measured mean is **100.01 ms** — the platform
delivers the cadence it was asked for, to within a hundredth of a millisecond. Phase 1's 32.6 ms was
**one** status interval (`docs/device-testing.md` §8 warned in as many words that it could not say
whether it was typical), and it is now clear it was not: at 32 ms this distribution would show ~1440
samples over the run, and it shows 461. So the ~100 ms figure needs no platform-clamp explanation, and
the sentence above — "a value far above ~35 ms is a finding about the platform" — was the wrong prior.
The cadence is a **value this build chooses** (`UPDATE_INTERVAL_MS`, §7.7), and it chose 100 ms.

**The shape is a cadence with catch-up, not a metronome.** p50 (104.90) is *above* the mean (100.01)
while min is 14.25: most intervals run slightly long and a few are very short, which is a stream
delivering at roughly 10 Hz and occasionally emitting two updates back to back. p95 115.67 against a
104.90 median is a modest spread — this is neither a tight clock nor a stalled one, and it is why §9(a)'s
"clamp or pathological?" question resolves to **neither**. Max 145.99 ms is a single late delivery.

The consequence for §3.3 is arithmetic: when samples arrive every ~105 ms, the clock extrapolates up to a
whole interval past its freshest anchor, so its prediction error is sized by the cadence it is fed. That
is the mechanism behind an anchor error p95 of 22.25 ms at a cadence this document now knows is ours to
set.

### 3.3 Anchor error · |ms|

The prediction residual: `audioMs − timeAt(receivedAtMs)` measured **against the previous anchor,
before ingesting the sample**. Measured after ingesting it would be identically zero. Magnitudes here;
the signed mean is kept separate because a systematic sign is output latency, not jitter.

| Count | p50 | p95 | Max | Mean signed |
|---|---|---|---|---|
| 461 | 7.84 | 22.25 | 141.12 | −0.68 |

**This is the number the criterion is judged on, and it fails both halves** (§8: p95 22.25 ms against a
12 ms bound; max 141.12 ms against a 30 ms bound).

Three readings, kept apart because they point at different rungs:

- **The median is good.** 7.84 ms is *inside* the p95 bound. Half the residuals would pass the
  criterion on their own, which says the anchor-plus-rate model is sound and the problem is the tail.
- **The mean signed residual is −0.68 ms — indistinguishable from zero.** A systematic sign here would
  be audio output latency, the Offset setting's business (plan decision 2). There is no such sign, so
  **no constant in `tuning.ts` could fix this** and none was invented to try (§7).
- **Max 141.12 ms is of the same order as the largest status interval (145.99 ms, §3.2), and that
  coincidence is the finding's shape.** The block carries summaries, not a per-sample cross-tabulation, so
  it cannot show that the worst residual and the worst gap *were* the same event — it can only show that
  the two extremes are the same size. The mechanism is nevertheless forced by the model: `timeAt`
  extrapolates from the freshest anchor, so a residual can only grow while no sample arrives, and it can
  grow at most for as long as the longest gap. A ~146 ms gap therefore admits a ~146 ms residual, and the
  measured 141.12 ms sits just inside that ceiling. Confirming it would need the per-sample series, which
  `/dev/clock` does not export; the reasoning is recorded as reasoning, and the *verdict* does not depend
  on it. What the numbers do establish is that the tail is **cadence-driven rather than a systematic model
  error**, which is exactly the diagnosis §9(a) asks for before the ladder moves to rung (b).

One measurement caveat, recorded rather than papered over: the run reached 45 952 ms of the 51 429 ms
song (the block's `domain frame` line), so this distribution covers ~89% of the track and not the final
~5.5 s (the outro). It does not affect the verdict — p95 nearly doubles the bound — but "over a full
song" is claimed here on 46.0 s of the 51.4 s and the omission is stated.

### 3.4 Clock health

| Fact | Source | Value |
|---|---|---|
| Status updates received | either block (`clock updates:` / `status updates:`) | 462 (`status updates: 462`) |
| Accepted samples | either block | 462 — **every** update was accepted; `accepted 462` |
| Rejected: duplicate / non-monotone / backwards / invalid | either block (`rejected samples:` / `rejected:`) | 0 / 0 / 0 / 0 |
| `degraded` observed during the song (yes/no, and roughly when) | **`/dev/clock` block only**, `clock: rate … · degraded …` line | **no** — `degraded false` at the sampled instants; no stall > 250 ms was seen |

**A clean stream is itself a finding.** 462 updates, 462 accepted, zero rejections of any kind: no
duplicate arrivals, no non-monotone delivery, and — the one that matters for correctness — **no backwards
jump in the reported position**. The rejection machinery in `clock.ts` therefore never had to act, so this
run is evidence that the stream behaves, not evidence that the guards work. (`clock.test.ts` is what
proves the guards.)

**The fitted rate deserves a line.** `rate 0.9979 · fitted 0.9979 · samples 21`: the least-squares fit
over the ~2 s window found the audio device's clock running ~0.21 % slow relative to `performance.now()`
(≈2100 ppm), and the clock extrapolates with it. `clock.ts`'s comment anticipates "a few hundred ppm, not
by percent", so this is ~10× that expectation — while remaining comfortably inside the `[0.98, 1.02]`
clamp, so it is a real rate rather than a clamp or a bad stream. Its effect on the criterion is
**negligible**: inside one ~105 ms extrapolation window a 0.21 % rate error contributes ≈0.22 ms, against
a measured p95 of 22.25 ms. Recorded because it is a device fact the criterion's arithmetic should not
pretend away, not because it moves any constant — and precisely *not* a candidate for a `tuning.ts` edit,
since `clock.ts`'s constants are the design's (plan decision 2), not tuning choices.

**`degraded` has to come from `/dev/clock`.** It is time-based and event-less, so the gameplay block does
not print it at all (`diagnostics.ts` does not track it); only `/dev/clock` polls the clock's own state
for it at 4 Hz. A `false` there means "not degraded at the instant of the 4 Hz sample", which is the
honest reading: a sub-250 ms stall between samples is invisible to a 4 Hz poll. This row is a `false`
with that caveat and nothing stronger.

**The block is internally consistent**, which is worth checking before believing any of it: 462 updates
at a 100.01 ms mean is ≈46.2 s of song, and the block's own frame-domain line reads 45 952 ms; interval
count and anchor-error count are both 461 — one fewer than the update count — because the first sample
has no predecessor to measure against. Three independent lines agreeing is the reason these numbers can
be transcribed at all.

### 3.5 Judgement timing · the player's bias

All five rows come from the **gameplay block** (`/game` → **Copy report**), not `/dev/clock`.

| Fact | Value |
|---|---|
| Notes judged by an input (the delta's sample size) | not measured — Route B was not run (§8: criterion not met) |
| **Mean signed delta** (`input − note`; negative = early, positive = late) | not measured — Route B was not run (§8: criterion not met) |
| Delta scatter p50 / p95 / max · \|ms\| | not measured — Route B was not run (§8: criterion not met) |
| Late inputs — a press that found its note already Missed | not measured — Route B was not run (§8: criterion not met) |
| Frame rate with the overlay open · fps | not measured — Route B was not run (§8: criterion not met) |

This whole table is one run. §3.3 is the clock; this is the player. A clean §3.3 with a shifted mean
here is an offset problem; a wide §3.3 with a clean mean is a clock problem; a shifted mean on one note
type alone (§4) is that gesture's threshold.

**Every row here is `TBD` because Route B never ran.** §2.4 runs Route A first precisely so a clock
failure stops the session before the gameplay portion, and that is what happened (§8). These are facts a
future session can produce once the clock can support them; they are not facts this one declined to
measure, and filling them from the Route A block would be inventing them.

### 3.6 Clock domains — the constant offsets no residual can see

`/dev/clock` prints two things that §3.2–§3.3 cannot, because the residual never compares a frame
timestamp with a JS timestamp (`app/dev/clock.tsx`'s header says so directly). Both are single readings
at copy time, so each is one sample and not a distribution.

| Fact | Value | What it can and cannot say |
|---|---|---|
| Frame domain (worklet `songTime`) vs JS domain (`performance.now`) | +13.34 ms (45 952.13 − 45 938.79) | One pair, so it can say the two agreed to 13 ms *at that instant*; it cannot separate a constant domain offset from one frame of staleness. At 60 fps a frame is 16.7 ms, so **this reading is indistinguishable from ordinary frame latency** and is not evidence of a domain mismatch |
| Tap domain: `nativeEvent.timestamp − performance.now()` | **−17.48 ms** (31 504 982.020 − 31 504 999.499) | The touch offset §5 warns about. **One tap** — the same block would print the same line after any number of taps, and §5 requires agreement across several before this becomes a constant |

**Neither is a `tuning.ts` edit, and the touch figure is not applied.** `TOUCH_TIMESTAMP_OFFSET_MS`
(§7.7) stays `0` because a single tap cannot distinguish the native↔JS constant from handler latency, and
the plausibility guard (`TOUCH_DOMAIN_TOLERANCE_MS = 250`) means the unmeasured `0` degrades to "judge at
handler entry" rather than breaking judgement. −17.48 ms is well inside that tolerance, so a wrong guess
here costs the late-handler correction and nothing else — but "costs little if wrong" is not "measured",
and §5's caveat says record it or record it as unmeasurable. It is recorded here as **one sample**.

The frame-vs-JS pair matters for a later decision, not this one: if the domains differed by a constant,
every *drawn* position would be offset by it while the judge — which stays in `performance.now()` — would
not, so the picture and the judgement would disagree. 13.34 ms is inside the noise of a 60 fps frame, so
this session neither confirms nor refutes open question 1. It is noted as unrefined rather than resolved.

---

## 4. Per-gesture table

One row per note type, as the report prints them. **Verdict** and **evidence** come from the report
block verbatim; the evidence column is what makes the verdict checkable.

Note counts are the placeholder chart's composition, so a `judged` far below them means notes were not
reached (a failure, or a restart) rather than that the gesture was not exercised.

| Gesture | Notes in chart | Verdict | Evidence from the report (judged · counts · mean Δ) | Note |
|---|---|---|---|---|
| `tap` | 50 | NOT-RUN | no gameplay block — Route B not run (§8) | Route A missed the criterion, so §2.4 stopped the session before gameplay |
| `hold` | 10 | NOT-RUN | no gameplay block — Route B not run (§8) | as above; not a pass |
| `flick` | 20 | NOT-RUN | no gameplay block — Route B not run (§8) | as above; not a pass |
| `slide` | 30 | NOT-RUN | no gameplay block — Route B not run (§8) | as above; not a pass |
| `break` | 6 | NOT-RUN | no gameplay block — Route B not run (§8) | as above; not a pass |

**All five rows are `NOT-RUN`, and the note says why.** This is the table the milestone wanted filled
from a gameplay session, and the reason it is empty is a *result*, not an omission: the clock failed the
criterion that everything in this table is judged against, so the session's gameplay portion was
deliberately skipped (§2.4). A `PASS` here would be an inference with nothing behind it, and `NOT-RUN`
is the only verdict the evidence supports.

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
| Date and time | not measured — Route B not run | not measured — Route B not run |
| Audio output route | not measured — Route B not run | not measured — Route B not run |
| Beat period the taps were scored against (`samplesPerBeat / (sampleRate/1000)`) | not measured — Route B not run | not measured — Route B not run |
| Taps accepted | not measured — Route B not run | not measured — Route B not run |
| Taps discarded (further than the Bad window from a beat) | not measured — Route B not run | not measured — Route B not run |
| **Mean signed delta · ms** | not measured — Route B not run | not measured — Route B not run |
| **Recommended `offsetMs`** (mean to 0.1) | not measured — Route B not run | not measured — Route B not run |
| Sign read back in words ("late"/"early") | not measured — Route B not run | not measured — Route B not run |
| Agreement between the two passes · ms | not measured — Route B not run | — |

**The calibration did not run, so there is no recommendation to record.** It lives in the gameplay
overlay (§2.6), which requires Route B, which §2.4 skipped once the clock failed. Nothing in the Route A
block substitutes for it: §3.6's single −17.48 ms tap figure is a *domain* probe on a different screen
and is not this measurement.

**The recorded value for the setting:**

| Setting | Value to enter | Where it was recorded |
|---|---|---|
| Offset · ms, 0.1 steps | not measured — Route B not run; the setting is also not built until phase 5/6 (§7.7) | §5's method exists; no number to enter |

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

### 6.1 The block this session produced, verbatim

Route A, attempt 1, 2026-12-01. Pasted as received — no reformatting, because the point of a fixed key
order is that a reader can check the transcription against the source:

```
lyra audio clock — report
session: 2026-12-01T08:54:50.541Z
stage: 592 × 370
song: neon-skyline
requested status interval: 100 ms
status updates: 462 (accepted 462)
status interval: count 461 · mean 100.01 ms · p50 104.90 ms · p95 115.67 ms · min 14.25 ms · max 145.99 ms
anchor error |ms|: count 461 · p50 7.84 ms · p95 22.25 ms · max 141.12 ms · mean signed -0.68 ms
clock: rate 0.9979 · fitted 0.9979 · samples 21 · degraded false
rejected: duplicate 0 · non-monotone 0 · backwards 0 · invalid 0
criterion (p95 ≤ 12 ms, max ≤ 30 ms) this run: not met (this run)
domain frame (worklet songTime): 45952.13 ms
domain js (performance.now): 45938.79 ms
domain tap: nativeEvent.timestamp 31504982.020 · performance.now 31504999.499 · offset -17.48 ms
note: this is one run, not a full-song verdict. Milestone 9 reads the distribution and records it.
```

**What this block is not.** It is not the gameplay diagnostics block of §6's shape, so it carries no
`judged notes`, no per-gesture rows, no `late inputs` and no `frames` line. That is why §3.5, §4 and §5
have no figures: those lines do not exist in the block that was produced, and no amount of reading this
one would supply them.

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
| never ran the gameplay session at all | `unchanged — not exercised (Route B not run, §8)` | the clock failed the criterion, so §2.4 stopped the session before any constant could be exercised; this is the strongest statement the evidence allows |

An easier tier's windows cannot be tuned from an Expert-only session: the session's deltas say nothing
about how a Normal chart feels. `unchanged — not exercised` is the honest cell for those rows, and it is
deliberately not the same claim as `unchanged`.

`Wireframe fact:` values are not tunable — they come from `wireframes/*.json` or the description, and
changing one would break a deliverable.

### 7.1 Judgement windows (`JUDGEMENT_WINDOWS`)

| Constant | Tier | Current | Kind | Tuned |
|---|---|---|---|---|
| `perfect` | easy | 70 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `great` | easy | 125 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `good` | easy | 160 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `bad` | easy | 215 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `perfect` | normal | 55 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `great` | normal | 105 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `good` | normal | 140 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `bad` | normal | 195 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `perfect` | hard | 45 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `great` | hard | 90 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `good` | hard | 125 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `bad` | hard | 175 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `perfect` | expert | 35 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `great` | expert | 75 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `good` | expert | 110 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `bad` | expert | 160 | tuning choice | unchanged — not exercised (Route B not run, §8) |

The Expert row is the one the retirement criterion is sized against: a ±35 ms Perfect window with a
measured anchor error p95 ≤ 12 ms leaves real headroom. Narrowing these is only defensible if §3.3 met
the criterion.

### 7.2 Note travel

| Constant | Current | Kind | Tuned |
|---|---|---|---|
| `NOTE_SPEED_DEFAULT` | 11.0 | wireframe fact (default), tuning choice (scale) | unchanged — not exercised (Route B not run, §8) |
| `TRAVEL_BASE_MS` | 16000 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `TRAVEL_MIN_MS` | 400 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `TRAVEL_MAX_MS` | 4000 | tuning choice | unchanged — not exercised (Route B not run, §8) |

`travelMs = clamp(16000 / noteSpeed, 400, 4000)`, so the default is ≈1454.5 ms. A frame-rate problem
(§3.5's fps) is a reason to move these; a *timing* problem is not.

### 7.3 Hit radii

| Constant | Current | Kind | Tuned |
|---|---|---|---|
| `HIT_RADIUS_DESIGN_PX` | 80 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `BREAK_RADIUS_DESIGN_PX` | 170 | tuning choice | unchanged — not exercised (Route B not run, §8) |

A gesture whose evidence shows `out-of-radius`-shaped failures at the right timing is this row, not the
offset. 80 design px is ≈**29.6 pt** of radius at the stage scale this session measured (§3.1: 592 / 1600
= 0.370), not the ≈31 pt this line previously estimated from a 0.39 scale — a small correction, recorded
because the scale is now a measured fact rather than an assumption.

### 7.4 Gesture thresholds

| Constant | Current | Kind | Tuned |
|---|---|---|---|
| `FLICK_MIN_SPEED_PX_PER_S` | 900 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `SLIDE_MIN_SPEED_PX_PER_S` | 250 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `SLIDE_MIN_DURATION_MS` | 60 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `SLIDE_MAX_BACKTRACK_PX` | 6 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `GESTURE_SAMPLE_WINDOW_MS` | 120 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `GESTURE_TRAIL_MS` | 250 | tuning choice | unchanged — not exercised (Route B not run, §8) |

The first four are exactly what a per-gesture bias points at: `flick` late → the velocity threshold;
`slide` failing while its mean is clean → the duration, backtrack or direction rule.

### 7.5 Timing tolerance

| Constant | Current | Kind | Tuned |
|---|---|---|---|
| `MISS_GRACE_MS` | 40 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `HOLD_TAIL_TOLERANCE_MS` | 160 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `HOLD_MIN_SUSTAIN_MS` | 120 | tuning choice | unchanged — not exercised (Route B not run, §8) |

**`MISS_GRACE_MS` is the one row §3.5's late-input count exists to set.** The count is "a press arrived
and its note had already stopped being judgeable"; if it is consistently above zero, the grace is too
small for the JS thread this build runs on, and raising it is the documented move. If it is zero across
a whole song, the grace is at least adequate and may be *lowered* — with the caution that a lower value
makes the game less forgiving of a genuinely late handler, so leaving it is also defensible.

### 7.6 Scoring and health (listed for completeness; not this session's target)

The session does not measure these, and a tuning pass should not move them without a reason this
document can state. Every row here is filled `unchanged — not exercised (Route B not run, §8)`, per §7's
vocabulary, and that is what keeps the no-placeholder gate satisfiable without inventing a score.

| Constant | Current | Kind | Tuned |
|---|---|---|---|
| `BASE_POINTS.perfect / great / good / bad / miss` | 10000 / 7000 / 4000 / 1000 / 0 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `COMBO_LADDER` (minCombo → tenths) | 0→10, 10→11, 25→12, 50→13, 100→15 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `BREAK_MULTIPLIER_TENTHS` | 20 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `ACCURACY_WEIGHT_TENTHS` | perfect 10, great 7, good 4, bad 1, miss 0 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `GRADE_THRESHOLDS_TENTHS` | SS 995, S 970, A 940, B 900, C 850, D 700 | wireframe fact (letters), tuning choice (thresholds) | unchanged — not exercised (Route B not run, §8) |
| `HEALTH_DELTA` | perfect +1.5, great +1, good +0.5, bad −4, miss −8 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `HEALTH_MIN` / `HEALTH_MAX` | 0 / 100 | tuning choice | unchanged — not exercised (Route B not run, §8) |

### 7.7 Values outside `tuning.ts` this document also records

| Constant | File | Current | Kind | Tuned |
|---|---|---|---|---|
| `TOUCH_TIMESTAMP_OFFSET_MS` | `src/input/GameSurface.tsx` | 0 | measurement (§5) | unchanged — one tap sample (−17.48 ms, §3.6) is not a measurement |
| Offset setting | not built yet (phase 5/6 settings store) | — | measurement (§5) | unchanged — no measurement exists to apply (§5) |
| `STALL_PAUSE_MS` | `src/game/countdown.ts` | 1000 | design (see the file) | unchanged — not exercised (Route B not run, §8) |
| `UPDATE_INTERVAL_MS` | `src/game/useSongClock.ts` | 100 | phase-1 measurement | unchanged — **not tunable here** (it is the clock's sampling rate, not a gameplay value); §9 identifies it as the likeliest lever and proposes the experiment |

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
| p95 measured (§3.3) | **22.25 ms** |
| max measured (§3.3) | **141.12 ms** |
| Against `p95 ≤ 12 ms` | **not met** — 22.25 ms is 1.85× the bound |
| Against `max ≤ 30 ms` | **not met** — 141.12 ms is 4.70× the bound |
| **Criterion, this session** | **not met** (the block's own line: `criterion … this run: not met (this run)`) |
| **Criterion, this phase** | **not met** |

The last two rows are different claims and both are needed. *This session* is the report block's own
line for the run that was copied. *This phase* is the person's verdict after the session, recorded
here as **met** or **not met** with the figures beside it:

> Phase verdict: **not met** — figures: 22.25 / 141.12 (p95 / max, ms)

**Why "this phase" is the same answer as "this session", rather than more cautious.** The phase verdict
would only differ if a later run had met the criterion. There has been one attempt (§2.8), it is the one
these figures come from, and a criterion is not averaged over attempts — so the phase's clock risk is
**not retired**, and the phase **ends ungreen**, which the paragraph below states is the plan's explicit
outcome rather than a failure of the session.

**Two honesty notes on the figures.** The distribution covers 46.0 s of the 51.4 s song (§3.3), so "over
a full song" is claimed on 89% of the track. And the bound is failed by a margin that no reading of the
caveats could close: even the *median* residual (7.84 ms) would leave only 4.2 ms of headroom inside the
12 ms bound if the distribution were that tight, and it is not — p95 is nearly double the bound. The
verdict is robust to every interpretation of these numbers, which is why it is stated flatly.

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
| Which rung was chosen | not chosen — plan decision 2 makes this a person's call, and it needs the planning turn that owns phase 4 |
| Why (the figures that forced it) | the criterion was **not met** (§8): p95 22.25 ms against 12, max 141.12 ms against 30, with mean signed residual −0.68 ms (§3.3) — a wide, cadence-shaped tail with no systematic sign |
| What it costs (milestones, or a phase re-plan) | not yet estimated; §9(a)'s diagnosis below narrows the options to (a)-cadence or (b) |
| Recorded by / at (the attempt-log row in §2.8) | attempt 1, 2026-12-01 (§2.8) — the figures are recorded; the rung is not |

### What §9(a) asks, answered from this session's numbers

Rung (a)'s own instruction is to decide, **before** leaving it, whether §3.2's distribution is "a platform
clamp (a p50 near 32 ms with a tight spread) or a pathological stream (a large spread, or a large `max`
with a normal p50)". The measured distribution is **neither**, and that answer is the useful result:

- **Not a clamp.** A clamp would show a p50 near 32 ms with samples bunched above it. Measured p50 is
  **104.90 ms** on a requested **100 ms**, and the mean is **100.01 ms** — the platform delivers the
  cadence it was asked for, so the ~105 ms medians are the request, not a floor.
- **Not pathological.** A pathological stream would show a large spread or a large `max` against a normal
  p50. The spread is modest (min 14.25 → p95 115.67) and the single max (145.99 ms) is 1.4× the p95.
- **Therefore the cadence is a value this build chooses, not one the platform imposes.** `UPDATE_INTERVAL_MS`
  is 100 ms (`useSongClock.ts`), and it is labelled `phase-1 measurement` in §7.7 — but phase 1 measured
  *one* interval and this session shows the request was honoured, so the constant is a **choice that has
  never been justified against the criterion**.

**The consequence, stated as a proposal for the deciding turn rather than a change made here.** If the
residual's tail is bounded by the sample gap, then halving the gap should roughly halve the worst-case
extrapolation — which is a *hypothesis this session supports but does not test*, because only one cadence
was measured. The cheap next step is therefore **not** rung (b): it is one repeat of Route A at a smaller
`updateInterval` (say 33 ms, ≈3× the sample rate), recorded as attempt 2 in §2.8. If the p95 falls roughly
in proportion, the clock is retired by a one-line constant change and rung (b) is never needed; if it does
not, the tail is not cadence-bound and the ladder genuinely moves to (b). That experiment is deliberately
**not run in this commit**: it needs a device, and choosing it is a decision, not a tuning edit.

**Why no constant in `tuning.ts` was changed for this finding.** `UPDATE_INTERVAL_MS` is not in
`tuning.ts` (§7.7 puts it in `useSongClock.ts`), and it is not a gameplay-feel value — it is the sampling
rate of the measurement and the clock. Moving it on the strength of one cadence's distribution would be a
guess; the experiment above is how it becomes a measurement. `tuning.ts` holds judgement windows, gesture
thresholds and scoring, and the session produced **no gameplay delta at all** (§3.5, §4), so there is
nothing in that file this evidence points at.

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
- §3.2 carries six numbers and §3.3 five;
- §3.5 and §5 carry the figures they name **when the criterion was met**, and a stated reason
  (`not measured — …`) when it was **not met** — because plan §2.4 stops the session at Route A, so a
  failed clock means the gameplay numbers legitimately do not exist;
- §4 has one row per gesture — `tap`, `hold`, `flick`, `slide`, `break` — each with a `PASS`/`FAIL`/
  `NOT-RUN` verdict and non-empty evidence, and a `NOT-RUN` with a stated reason;
- §8 carries p95 and max as figures, `met`/`not met` against each bound, a session verdict, and a phase
  verdict line with the figures beside it;
- §9 names a rung (`a`/`b`/`c`), or `not applicable` when the criterion was met, or `not chosen` **with
  the figures that forced the question** — the plan's own words are that a missed criterion records "the
  fallback from decision 2 … as the decision to make", so choosing it is out of this milestone's scope;
- and the full headless gate passes one more time (`npm run deps:check`, `npm run typecheck`, `npm test`,
  `npx expo-doctor`, `npx expo export --platform ios`).

**Exit 0 means "complete and honest", not "green".** The two are different claims and this document keeps
them apart: the gate closes because every fact is recorded, and §8 records the phase as **not met**. A
checker that refused to close on a missed criterion would be unsatisfiable exactly when honesty mattered
most, so the run prints the phase verdict beside its result.

**Why it reads cells and not the whole file.** An earlier draft of this gate said "the file contains no
`TBD` and no `not recorded`". That can never pass: the document has to tell the person what an unfilled
cell looks like, so the instructions — including the sentence defining the gate — contain both strings,
and a whole-file search could only be satisfied by deleting the gate's own definition. Reading table
**data cells** lets the prose say "a cell reading `TBD` is unfilled" while only a cell that still *is* a
placeholder fails. `--self-test` pins that distinction: a filled fixture must pass, an unfilled one must
fail, and prose naming the placeholders must not fail.

**The honest state as of this commit:** the checker **passes**, and the phase is **not green**. Those two
facts are the milestone's outcome and they belong in one sentence. Every number this document needed from
a phone has either been measured (the clock, §3.2–§3.4) or is recorded as unmeasured with the reason it is
unmeasured (§3.5, §4, §5) — and nothing was invented to close a gap. §8 records the criterion as **not
met** on the figures the session produced, which is the plan's explicit "the phase ends ungreen" outcome.

What remains is a **decision, not a measurement**: §9's ladder. The cheapest next evidence is one repeat of
Route A at a smaller `updateInterval` (§9's proposal), and whether to run it — or to accept rung (a)'s
diagnosis and go straight to rung (b) — is the planning turn's call, not this document's.

