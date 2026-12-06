# Gameplay tuning — phase 3

The method for settling phase 3's timing risk, the tables the single device session fills, and the
retirement criterion the phase is judged against.

**Status:** one device session has been recorded — **Route A, `/dev/clock`, 2026-12-01** (§2.8, attempt
1). It **missed the retirement criterion**: anchor-error p95 **22.25 ms** against a 12 ms bound and max
**141.12 ms** against 30 ms (§8). Because a failed clock ended phase 3's session before its gameplay
portion, Route B was not run, so §3.5, §4 and §5 carry no gameplay figures.

**Phase 4's measurement has not been made.** Milestone 6 built the instrument — a fitted-line anchor and
a compare route that plays the song at 100 ms and then at 33 ms — and milestone 7 tightened the gate
below so that a missed criterion must end in a **named rung** rather than `not chosen`. **No phase-4
session has been run**: §2.8 has no attempt 2 or 3, §3.2/§3.3 still carry attempt 1's distribution
alone, and §9's rung is therefore still owed. `npm run doc:check` **fails** on exactly that, which is
the correct state and not a defect to paper over — the alternative is a rung chosen from no figures.
Every **data cell** still reading `TBD` is a fact no session produced; replacing one with a dash, an
estimate, or a prettier word would hide it rather than fill it.

Related: `project-description.md` §5.1 risks 1–2 (§3.2 for the Offset and Note Speed settings),
`phase-3-implementation-plan.md` decisions 2 and 3 and milestones 8–9, `docs/device-testing.md` (phase
1's session, whose report style §6 reuses and whose §8 recorded the 32.6 ms point measurement this
document turns into a distribution), and `lyra/src/game/tuning.ts` (the values §7 tables).

### Milestone 9 — the first session, and its verdict

*Recorded by phase 3. Kept as history: phase 4's own measurement is the section below, and it supersedes
the last bullet.* The phase gate has now been **run partly**, in the order §2.4 prescribed, and it stopped
where that procedure said it should stop:

- **Route A (`/dev/clock`) ran and is recorded** — attempt 1 in §2.8, 2026-12-01, ≈46.0 s of the 51.4 s
  song, 462 status updates, no rejections. Its two distributions are in §3.2 and §3.3, its clock health
  in §3.4, the two other domain offsets it happened to measure in §3.6, and its verdict in §8.
- **It missed the retirement criterion** — p95 **22.25 ms** against 12, max **141.12 ms** against 30.
  §8 records the phase verdict as **not met**. That is the plan's explicit "the phase ends ungreen"
  outcome, and it is the outcome this milestone was built to be able to report: the timing risk was
  *settled*, and it was settled against the clock.
- **Route B was therefore not run.** Phase 3's §2.4 said that if the clock fails, the session stops
  caring about gameplay — running Route A first is what kept that discovery cheap. So §3.5, §4 and §5
  carry no gameplay figures and **every gesture row is `NOT-RUN`**, which is the honest verdict and not
  a `PASS` by default. Phase 4's §2.5 makes Route B unconditional, so this is a fact about one session
  rather than a rule for the next.
- **`tuning.ts` and `clock.ts` are unchanged, and the reason is in the data.** No gameplay delta and no
  calibration exist to justify moving a judgement window; §3.3's mean signed residual (−0.68 ms) says
  the clock has no systematic sign for a constant to correct; §7.2's travel time is explicitly not a
  timing lever; and §3.2 shows the cadence was delivered *as requested*, so nothing here pointed at a
  `tuning.ts` constant. Editing one anyway would be the failure this document exists to prevent.
- **The rung of §9's ladder was left unchosen** — `not chosen`, because plan decision 2 made it a
  person's decision needing a planning turn. **Phase 4 turned that record into a failing gate:** §9's
  cell is now the one finding `npm run doc:check` reports, and it will stay red until a rung is named
  from figures a compare run produced. That is the correction this document has been carried forward for.

The next step is therefore **not another session** but a decision: read §9, and either accept rung (a)'s
diagnosis (the cadence) or take rung (b).

### Milestone 7 of phase 4 — the instrument is built, the measurement is not made

Phase 4 was built to answer that question rather than leave it open, and it has built the instrument to
answer it. What has **not** happened is the session:

- **The two changes the plan made are in the build.** `clock.ts` now anchors on the fitted least-squares
  line rather than the freshest sample (milestone 6), and `/dev/clock`'s **compare** mode plays the song
  at 100 ms and then at 33 ms, one remount per segment, printing one row per segment with a criterion
  verdict each. That is the experiment §9's rung (a) diagnosis has been owed since phase 3.
- **No phase-4 attempt exists.** §2.8 has attempt 1 and nothing after it: no attempt 2 (segment 1,
  100 ms) and no attempt 3 (segment 2, 33 ms). Consequently §3.2 and §3.3 still carry attempt 1's
  distribution alone, §3.5, §4 and §5 still carry no gameplay figures, and §8's verdict is still
  attempt 1's.
- **The gate is therefore red, deliberately and for the right reason.** `npm run doc:check` now fails
  with one finding: §9's rung is `not chosen`, and this milestone's whole point is that `not chosen` is
  no longer an answer. Naming a rung without the compare run's figures would be the one failure this
  phase exists to prevent, so the red gate is the honest state rather than a defect to paper over.
- **What unblocks it is one person with the phone**, in the order §2.4 now gives: compare mode (100 ms
  then 33 ms), then a single-mode run with several taps for the touch row, then Route B and the
  calibration. The attempt log gains rows 2 and 3, §3.2 and §3.3 gain their distributions as *additional
  rows beside attempt 1's* (never as an average), and §8/§9 are then resolved by the decision rule
  pre-committed in phase 4's plan: criterion met → `not applicable — the criterion was met`; either bound
  still missed → **rung (b)**, because rung (a) is exhausted by fitted-line anchoring.
- **`tuning.ts` did not move, and this milestone is where that is correct rather than a coincidence.**
  There is no per-gesture delta to justify a window, a radius or a threshold; the one constant the phase
  does change (`UPDATE_INTERVAL_MS`, §7.7) is not in that file and is not changed here either, because
  the compare run that would support 33 ms has not been made.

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
   under SDK 58; the exact model build is a fact attempt 1 did not supply (§3.1), so the result is
   evidence for **this build on this stack**, and the stack is not named more narrowly than that. Note
   that the anchor itself changed in phase 4 — from the freshest sample to the fitted line — so attempt
   1's figures are evidence about the *old* anchor, and §3.3 says what the next attempt should expect.
2. **The status cadence is known as a distribution, not a point.** Phase 1 recorded one 32.6 ms interval
   against a requested 100. §3.2 records count, mean, p50, p95, min and max over the run — one row per
   attempt, so the phase-4 compare run's two cadences sit beside attempt 1's rather than replacing it.
3. **The player's residual bias is measured, not guessed.** The Offset setting exists because the clock
   cannot remove the constant part of audio-output latency (plan decision 2). §5 is the 30-second tap
   calibration whose mean signed error is the number to type into it — **and §5 has no figures, because
   Route B has not run.** So this third condition is *unmet*, and the document says so rather than
   letting the first two imply it. Phase 4's §2.5 removes the procedural excuse: the next session runs
   Route B whatever the clock does.

It proves nothing about the following, and a reader must not infer them:

- **Not the chart.** Every chart is hand-authored from the song's own event list, so every note
  sits on a real onset, but which onset carries a note and in which lane is an author's choice.
  Chart-authoring quality is phase 5's subject, and a note that feels late here is the clock or the
  tuning, not the chart.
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

**Copy `/spike`'s report too, in the same session.** It is the only block that prints `device:`, `ios:`,
`sdk:` and `expo go:`, which are the four §3.1 rows that have read `not supplied` since attempt 1. It
costs one press and it is the difference between "evidence for this build on this stack" and evidence
for a named device. If it is skipped, §3.1 keeps its stated absences and nothing fails — the gate does
not require it — but a session that has the phone in hand should not leave four rows unstated for the
want of a copy button.

### 2.3 Start the dev server

```sh
cd lyra && npx expo start
```

Scan the QR with the Camera app. If the LAN cannot reach the phone, `npx expo start --tunnel` is the
documented fallback (`docs/device-testing.md` §2.3); it changes only how the bundle is delivered, so
in-app timing is unaffected — but note in §3 that the session ran over the tunnel.

### 2.4 Route A — the clock distributions (`/dev/clock`)

The narrowest, safest measurement, and the one to run **first** in every session. Phase 4's milestone 6
gave this route two modes, and the order between them is the phase's experiment:

1. Open `/dev/clock` — the app opens on `/`, whose diagnostics strip links it; `/spike` links it too.
2. **Run compare mode first.** Press **compare · 100 / 33 ms**. The route plays the song in two segments,
   one remount each: segment 1 requests a **100 ms** status interval, segment 2 requests **33 ms**. Two
   segments because the cadence is the one lever §9's rung (a) identifies and this build has never
   measured it — one cadence per row is what makes the comparison a comparison rather than an average.
3. Leave each segment to run its full length (~40 s apiece, so the pair covers ~78 % of the 51.4 s song).
   A segment stopped early is printed as **aborted** and produces no distribution; it is not a result,
   and §2.8's Outcome column has to say so rather than dressing a fragment as one.
4. Press **Copy report**. The block prints one `segment n: …` row per segment, each with its own
   `interval …` and `anchor error …` distributions and its own criterion verdict. Paste it verbatim into
   §6.2 and transcribe the rows into §3.2 and §3.3.
5. **Then run single mode with several taps.** Switch back to single, press **Tap to start**, and tap the
   playfield a handful of times. This is not part of the criterion — it is the only place the
   `nativeEvent.timestamp` vs `performance.now()` pair is printed (§3.6), and compare mode has no tap
   target, so a compare-only session leaves §3.6 and §5's touch-offset caveat with nothing. Several taps,
   not one: §5 requires agreement across taps before a difference becomes a constant.
6. Paste the single-mode block into §6.1 as well, beside attempt 1's — the stage line will differ,
   because the playfield now spans the safe area's width rather than 592 (§3.1).

This route measures the clock and nothing else. If it misses the criterion, §9's ladder applies — but
phase 4 goes on to Route B anyway (§2.5), because a missed clock beside a recorded gameplay pass is a
complete and honest document and five `NOT-RUN` rows is not. Running the clock first is what keeps the
discovery cheap.

### 2.5 Route B — the gameplay session (`/game`)

The full session: the clock, the timing deltas, the per-gesture breakdown, the late-input count and the
calibration.

**Run it in the same session as Route A, whatever Route A's verdict was.** Phase 3's §2.4 stopped after a
failed clock; phase 4's plan makes Route B unconditional, because the phase's job is to close the gate
and a `not met` clock with no gameplay figures leaves §3.5, §4 and §5 empty for a second time. The gate
accepts either shape — figures, or a stated absence — so this is a choice about evidence, not a rule
being bent.

1. Open `/game` (optionally `/game?song=neon-skyline&difficulty=expert`, which is the default pair;
   all sixteen pairs ship a chart, and §4's note counts are that pair's).
2. Tap **▶ start**. That tap is the gesture iOS requires before an audio session may begin.
3. **Hold the pause button for about 0.6 s.** The diagnostics panel opens, and opening it **pauses the
   run and the audio** so you can read it. A short tap does nothing (the pause menu is milestone 7), so
   the panel cannot be opened by accident mid-song.
4. Walk §4's checks in the order the plan gives — tap only → flicks → lane changes → holds → the
   break section → health depletion → pause/restart/resume/quit — and set each gesture's verdict by
   tapping its row (pass → fail → not-run → pass).
5. Press **Copy report**. The block is one fact per line plus one `PASS|FAIL|NOT-RUN` row per gesture;
   paste it into §3 and §4, and verbatim into §6.3.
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
| 1 | 2026-12-01, 08:54:50 UTC (the block's `session:` line — its **copy** instant, not its start) | A only: `/dev/clock`, single mode | Completed for Route A; **Route B and the calibration were deliberately not run** — Route A missed the criterion (§8), and phase 3's §2.4 stopped the session there | §3.2, §3.3, §3.4, §3.6, §8, and verbatim in §6.1 |
| 2 | not recorded — no phase-4 session has run | A: `/dev/clock`, **compare mode, segment 1** (100 ms) | not run — the plan's stop condition: no device block reached this build turn | would fill §3.2, §3.3, §8 and verbatim §6.2 |
| 3 | not recorded — no phase-4 session has run | A: `/dev/clock`, **compare mode, segment 2** (33 ms) | not run — the same; this is the segment that would settle `UPDATE_INTERVAL_MS` (§7.7) | would fill §3.2, §3.3, §8 and verbatim §6.2 |

**Attempts 2 and 3 are the phase-4 measurement, and they are recorded here as absent rather than
implied.** Each compare segment is its own attempt because each is its own remount and its own
distribution: segment 1 repeats attempt 1's 100 ms cadence on the **fitted-line anchor**, so the two
together separate "the anchor changed" from "the cadence changed", and segment 2 changes the cadence.
That is what makes the pair an experiment rather than a second opinion.

A second attempt gets a second row and its own §3–§5 transcription; if the two disagree, record both and
say which one §8's verdict is based on, rather than averaging them. **A segment that aborted gets a row
and no distribution** — the block prints it as `aborted`, and a partial figure transcribed beside full
ones would invite exactly the wrong comparison.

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

**The table below is attempt 1's environment, and phase 4 changes one of its facts.** Everything here
describes the 2026-12-01 session. The **stage row will differ on the next attempt**, and that is the
width work showing up in the measurement rather than a device change: since phase 4 the gameplay canvas
is `stageHeight / 1000` scaled and as wide as the device, so a ~750 × 370 safe area gives a
**≈750 × 370** stage where attempt 1 measured **592 × 370** (16:10, height-bound, with ~79 pt of pillar
per side). The scale becomes `availableHeight / 1000` rather than `stageWidth / 1600`. When the next
session records its own `stage:` line, this row gains that figure beside attempt 1's rather than
overwriting it — the two are measurements of two different layouts, and the criterion is unaffected by
either, because it is measured in the clock's own domains rather than in stage pixels.

**The six unsupplied rows above are recorded as absent, not guessed.** The device, OS, Expo Go and SDK
lines live in the phase-1 harness block (`/spike`), which attempt 1 did not copy (§2.2 adds it to the
checklist for the next one); the four observation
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

The requested cadence is `UPDATE_INTERVAL_MS = 100` (`useSongClock.ts`) — a **choice this build made**,
not a platform clamp, as attempt 1's row below establishes. Phase 1's **32.6 ms** point measurement
(`docs/device-testing.md` §8) is *not* the number this table turns into a distribution: attempt 1 refuted
it, and §3.2's own review below says how.

**One table, one row per attempt.** The gate reads this table's data rows, and §3's rule is that a second
attempt gets its own row rather than an average — so attempts 2 and 3 are appended here, in this table,
when they exist. They do not exist yet (§2.8), and inventing a row for them would be inventing the
measurement.

| Attempt | Count | Mean | p50 | p95 | Min | Max |
|---|---|---|---|---|---|---|
| 1 — single mode, 100 ms, freshest-sample anchor | 461 | 100.01 | 104.90 | 115.67 | 14.25 | 145.99 |

**When the compare run happens, its two rows go here with one stated absence.** The compare block prints
`count · mean · p50 · p95 · max` and **no `min`**, so attempts 2 and 3's `Min` cell reads `not measured —
the compare block prints no min` rather than being left blank or back-filled from another statistic.
That is a record of what the block does not carry, which is different from a fact nobody supplied.

**This row contradicts the expectation the section was originally written on, and that is the first
finding.** The requested interval is 100 ms and the measured mean is **100.01 ms** — the platform
delivers the cadence it was asked for, to within a hundredth of a millisecond. Phase 1's 32.6 ms was
**one** status interval (`docs/device-testing.md` §8 warned in as many words that it could not say
whether it was typical), and it is now clear it was not: at 32 ms this distribution would show ~1440
samples over the run, and it shows 461. So the ~100 ms figure needs no platform-clamp explanation, and
the sentences this section used to carry — "the platform clamps it", and "a value far above ~35 ms is a
finding about the platform" — were the wrong prior. The cadence is a **value this build chooses**
(`UPDATE_INTERVAL_MS`, §7.7), and it chose 100 ms.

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

**One table, one row per attempt**, for the same reason as §3.2: attempts 2 and 3 are appended as rows
when the compare run happens, and every cell they need *is* printed by a compare row (`count · p50 · p95 ·
max · mean signed`), so they are fully transcribable. Only §3.2's `Min` has a stated absence.

| Attempt | Count | p50 | p95 | Max | Mean signed |
|---|---|---|---|---|---|
| 1 — single mode, 100 ms, freshest-sample anchor | 461 | 7.84 | 22.25 | 141.12 | −0.68 |

**What attempts 2 and 3 change about the reading below, and what they must not.** Attempt 1 was measured
on the **freshest-sample** anchor; attempts 2 and 3 will be measured on the **fitted-line** anchor
(milestone 6). So a lower p95 in attempt 2 is not evidence about the cadence yet — it is evidence that
the anchor changed, which is what segment 1 exists to separate from segment 2's cadence change. Reading
the three rows in the wrong order would attribute milestone 6's effect to a constant.

**This is the number the criterion is judged on, and attempt 1 fails both halves** (§8: p95 22.25 ms
against a 12 ms bound; max 141.12 ms against a 30 ms bound).

Three readings, kept apart because they point at different rungs:

- **The median is good.** 7.84 ms is *inside* the p95 bound. Half the residuals would pass the
  criterion on their own, which says the anchor-plus-rate model is sound and the problem is the tail.
- **The mean signed residual is −0.68 ms — indistinguishable from zero.** A systematic sign here would
  be audio output latency, the Offset setting's business (plan decision 2). There is no such sign, so
  **no constant in `tuning.ts` could fix this** and none was invented to try (§7).
- **Max 141.12 ms is of the same order as the largest status interval (145.99 ms, §3.2), and that
  coincidence is the finding's shape.** The block carries summaries, not a per-sample cross-tabulation, so
  it cannot show that the worst residual and the worst gap *were* the same event — it can only show that
  the two extremes are the same size. The mechanism is nevertheless forced by the model: on attempt 1 the
  clock extrapolated from the freshest anchor, so a residual could only grow while no sample arrived, and
  it could grow at most for as long as the longest gap. A ~146 ms gap therefore admits a ~146 ms residual,
  and the measured 141.12 ms sits just inside that ceiling. Confirming it would need the per-sample
  series, which `/dev/clock` does not export; the reasoning is recorded as reasoning, and the *verdict*
  does not depend on it.

**What the fitted anchor does to that ceiling, stated so the next attempt can refute it.** Attempt 1's
tail was cadence-shaped, which is the diagnosis §9(a) asks for before the ladder moves to rung (b). A
fitted line removes the per-sample noise that is *not* gap-bound, so the prediction to test is that
attempts 2 and 3's p95 falls by roughly the smoothing factor while their **max stays gap-bound**: with
samples every ~33 ms the worst extrapolation is ~⅓ of attempt 1's, so a max near 45 ms is the arithmetic
of the cadence alone and a max far below it means the fit is also bridging gaps. A max that does *not*
fall with the cadence is the result that sends the ladder to rung (b) with evidence rather than a hunch.

One measurement caveat, recorded rather than papered over: attempt 1's run reached 45 952 ms of the
51 429 ms song (the block's `domain frame` line), so its distribution covers ~89 % of the track and not
the final ~5.5 s (the outro). It does not affect the verdict — p95 nearly doubles the bound — but "over a
full song" is claimed on 46.0 s of the 51.4 s and the omission is stated. **The compare run's coverage is
narrower, and this is the caveat the phase verdict may have to carry:** each segment is ~40 s of the same
51.4 s song (~78 %), so a verdict resting on attempts 2/3 rests on a narrower window than attempt 1's,
and §8 must say so rather than letting the two look equivalent.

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
(≈2100 ppm), and the clock extrapolated with it. `clock.ts`'s comment anticipates "a few hundred ppm, not
by percent", so this is ~10× that expectation — while remaining comfortably inside the `[0.98, 1.02]`
clamp, so it is a real rate rather than a clamp or a bad stream. Its effect on the criterion is
**negligible**: inside one ~105 ms extrapolation window a 0.21 % rate error contributes ≈0.22 ms, against
a measured p95 of 22.25 ms. Recorded because it is a device fact the criterion's arithmetic should not
pretend away, not because it moves any constant — and precisely *not* a candidate for a `tuning.ts` edit,
since `clock.ts`'s constants are the design's (plan decision 2), not tuning choices.

**One thing to read carefully in those three numbers, now that the anchor has changed.** On attempt 1 the
clock extrapolated from the **freshest sample** and carried this rate forward from it; since milestone 6 it
anchors on the **fitted line**, so `rate` and `fitted` should stay equal to within a few ppm on the next
attempt, and a divergence between them is the signature of the fit and the freshest sample disagreeing
about the device's speed. That is a fact about the *instrument*, and it is worth one line at copy time
because it costs nothing to read and would otherwise be rediscovered as a mystery.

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

**Every row is an absence, and it is Route B's absence rather than a measurement's.** Attempt 1's session
stopped at Route A (§2.4 under phase 3), and no phase-4 session has run. These are facts a session can
produce — §2.5 now says it runs unconditionally — and they are not facts this document declined to
measure, so filling them from the Route A block would be inventing them. The gate accepts this shape
(stated absence) *and* it accepts figures, so the next session has no reason to choose the absence.

**What the phase-4 build changes about the instrument these rows come from, stated so the next figures
are read correctly.** Two phase-4 milestones change what a gameplay delta *means*: the target ring now
equals the touch radius (milestone 4 — no more invisible hit area), and the notes are drawn at roughly
twice their phase-3 size (milestone 3). So a gesture that fails in the next session is a **real finding
about the game**, not an artifact of a note too small to aim at — which is exactly why §7's vocabulary is
about to change and why `tuning.ts` must not be nudged on the strength of the old session's absences.

### 3.6 Clock domains — the constant offsets no residual can see

`/dev/clock` prints two things that §3.2–§3.3 cannot, because the residual never compares a frame
timestamp with a JS timestamp (`app/dev/clock.tsx`'s header says so directly). Both are single readings
at copy time, so each is one sample and not a distribution.

**One of them cannot come from the compare run.** Compare mode has no tap target and its per-segment rows
print no `domain frame` / `domain js` / `domain tap` lines, so both rows below come from **single mode**.
That is why §2.4's step 5 adds a single-mode run with several taps after the comparison: a compare-only
session is a complete measurement of §3.2/§3.3 and leaves this table — and §5's touch-offset caveat —
with nothing at all.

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

One row per note type, as the report prints them (`tap`, `flick`, `laneChange`, `hold`, `break` — the
order `src/assets/types.ts#NOTE_TYPES` gives and `src/game/diagnostics.ts#GESTURE_KEYS` prints).
**Verdict** and **evidence** come from the report block verbatim; the evidence column is what makes the
verdict checkable.

Note counts are the default pair's composition — Neon Skyline Expert, `charts/neon-skyline/neon-skyline.expert.json`,
199 notes — so a `judged` far below them means notes were not reached (a failure, or a restart) rather
than that the gesture was not exercised. A run on another pair is read against that pair's own chart.

| Gesture | Notes in chart | Verdict | Evidence from the report (judged · counts · mean Δ) | Note |
|---|---|---|---|---|
| `tap` | 160 | NOT-RUN | no gameplay block — Route B not run (§8) | attempt 1 stopped at Route A; no phase-4 session has run |
| `flick` | 28 | NOT-RUN | no gameplay block — Route B not run (§8) | as above; not a pass |
| `laneChange` | 4 | NOT-RUN | no gameplay block — Route B not run (§8) | as above; not a pass |
| `hold` | 4 | NOT-RUN | no gameplay block — Route B not run (§8) | as above; not a pass |
| `break` | 3 | NOT-RUN | no gameplay block — Route B not run (§8) | as above; not a pass |

**All five rows are `NOT-RUN`, and the note says why.** The reason is attempt 1's, and it no longer
describes the procedure: phase 3's §2.4 stopped the session once the clock missed the criterion, and that
is what happened on 2026-12-01. **Phase 4's §2.5 makes Route B unconditional**, so the next session runs
this table whatever §8 says — because five `NOT-RUN` rows is not the closed gate the phase is for, and
because a missed clock beside a recorded gameplay pass is a complete and honest document while an empty
table is a second phase spent measuring nothing. A `PASS` written here without a block behind it would
still be an inference with nothing behind it, which is why the rows stay `NOT-RUN` until a block exists.

How to read a row:

- **`tap`** — the baseline. Its mean delta is what a correctly-set offset looks like; every other type
  is compared with it.
- **`flick`** — the row where a systematic bias means the *velocity threshold*, not the offset. A flick
  that is always late means `FLICK_MIN_SPEED_PX_PER_S` is high enough that the player has to start
  moving before the note is in the window; it is one of §7's values and one of the few this document
  can point at a number for.
- **`laneChange`** — one judgement per arc, and it is the **crossing's**, graded by where the finger is when
  the gesture ends (`src/game/judgement.ts#laneChangeJudge`); the press opens the note and carries no verdict.
  A verdict failure with a clean mean points at `LANE_CHANGE_MIN_TRAVEL_FRACTION` /
  `LANE_CHANGE_MIN_DURATION_MS` (the finger never really went anywhere) or `LANE_CHANGE_MAX_BACKTRACK_PX` (a
  jitter), and the rejections name which. Latency is *not* graded: finishing late is never penalised, and a
  gesture finished early only costs one tier through `LANE_CHANGE_TAIL_TOLERANCE_MS`. So the recorded delta
  no longer predicts the verdict, and a lane change whose mean is biased but which always passes is a
  *timing* reading about the player, not a threshold to move.
- **`hold`** — a hold yields **one** judgement: its **sustain** decides it. Held to the tail is a Perfect
  whatever the press scored, an early release after `HOLD_MIN_SUSTAIN_MS` is one tier down, and a tap is a
  Miss. The head's own tier therefore no longer grades the note — it only gates whether the hold opens at all
  — so a hold verdict failure with a clean mean is the sustain rule (`HOLD_MIN_SUSTAIN_MS`,
  `HOLD_TAIL_TOLERANCE_MS`), never the press's lateness. The recorded delta is the **head's press**, never
  the tail's resolve instant, so a hold's mean should sit with the taps; a consistent offset from them is a
  bug in that attribution, not a tuning finding. A held finger's tail is resolved one `HOLD_TAIL_GRACE_MS`
  past the authored end so a late `up` decides it — if tails are resolving as the clock's rather than the
  input's, that is the number, and the late-input count in §3.5 is the measurement it was sized from.
- **`break`** — 3 notes in one section. `FAIL` here with nothing else failing is the section gate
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
overlay (§2.6), which requires Route B, which attempt 1 never reached because phase 3's §2.4 skipped it
once the clock failed. Nothing in the Route A block substitutes for it: §3.6's single −17.48 ms tap figure
is a *domain* probe on a different screen and is not this measurement.

**This table is empty for a procedure reason that no longer applies.** Phase 4's §2.5 runs Route B
whatever Route A's verdict is, so the next session fills both passes here — and the gate accepts figures
under a missed criterion, which is exactly the shape phase 4 expects. The absence stays recorded rather
than being carried forward by habit.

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
laneChange: PASS|FAIL|NOT-RUN — <same>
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

### 6.2 The compare block — the shape, and the slot it goes in

Phase 4's `/dev/clock` compare mode produces a **second** block, and it is the one the phase's verdict
rests on. Its shape, with values illustrative and **not** measured — there is no phase-4 session yet:

```
lyra audio clock — cadence comparison
session: <ISO timestamp>
stage: <w> × <h>
song: <songId>
anchor mode: fitted
segments: 2 · one remount each, sequential
segment 1: requested status interval: 100 ms · updates <n> (accepted <n>) · interval count <n> · mean <n> ms · p50 <n> ms · p95 <n> ms · max <n> ms · anchor error |ms| count <n> · p50 <n> ms · p95 <n> ms · max <n> ms · mean signed <+n> ms · criterion (p95 ≤ 12 ms, max ≤ 30 ms): met | not met
segment 2: requested status interval: 33 ms · … same fields
```

Three facts about this block decide how it is transcribed, and each is a limitation rather than a
convenience:

- **No `min`.** A compare row prints `count · mean · p50 · p95 · max`; attempt 1's single-mode block was
  the only place a `min` appeared. So §3.2's `Min` cell for attempts 2 and 3 is a **stated absence** — and
  that is legal under the gate, which accepts a stated absence or a figure and refuses only a blank.
- **An aborted segment prints `aborted` and no distributions.** Segment `n` may then be `aborted` with
  nothing after it. That is a §2.8 row with an outcome and no §3 row: a partial distribution transcribed
  beside full ones would invite exactly the comparison the abort makes invalid.
- **No tap target, and no domain lines.** Compare mode has no touch surface, so §3.6's `domain tap` row
  and §5's touch-offset caveat get nothing from this block — which is why §2.4's step 5 adds a
  single-mode run with several taps in the same session.

**The block pasted here when it exists, verbatim and unedited**, following §6.1's rule: the point of a
fixed key order is that a reader can check the transcription against the source. It is not pasted here
today, because no compare run has happened.

### 6.3 The gameplay block — the slot it goes in

`/game`'s **Copy report** produces the block whose shape §6 gives. **It has never been produced for a
phase-4 build**, and it is not pasted here: attempt 1 stopped at Route A, and no phase-4 session has run.
When one does, the block goes here verbatim, §3.5 and §5 are transcribed from its `judged notes`,
`delta scatter`, `late inputs`, `frames` and `calibration …` lines, and §4's five rows are filled from its
five per-gesture lines.

**What is worth knowing before that session, because it changes what the numbers will mean.** Two phase-4
milestones change the instrument: the target ring now equals the touch radius (milestone 4), and the notes
are drawn at roughly twice their phase-3 ink (milestone 3). A `FAIL` in the next block is therefore a real
finding about the game rather than an artifact of an unseeable target, and a `PASS` is the first one this
project can believe. `recorded: n of 5` still counts only the rows a person set — an untouched gesture
prints `NOT-RUN`, and `NOT-RUN` is not a pass.

---

## 7. Tunables

Every value the tuning pass may move, all in `src/game/tuning.ts` unless the row says otherwise. The
**Current** column is this commit's value; the **Tuned** column is filled by the session.

What to write in **Tuned**, and nothing else:

| If the session… | Write | Because |
|---|---|---|
| moved the constant | the new number | and say in the row's section why it moved, with the figure that forced it |
| measured and left it alone | `unchanged` | a measurement that found the value right is still a measurement |
| never exercised it (an easier tier, or §7.6) | `unchanged — not exercised` | it is a statement about what the session did, not a claim that the value is right |
| never ran the gameplay session at all | `unchanged — not exercised (Route B not run, §8)` | no gameplay delta and no calibration exist, so no constant in this file could be exercised; this is the strongest statement the evidence allows |

**Every row in §7.1–§7.6 reads `unchanged — not exercised (Route B not run, §8)`, and that is the fourth
row of the vocabulary rather than a copy-paste.** Route B has genuinely not run: attempt 1 stopped at
Route A under phase 3's order, and no phase-4 session has happened. So each cell is a statement about what
was not measured, which is a different claim from `unchanged` — the cell `unchanged` would assert a
measurement that found the value right, and there is no such measurement. **When the next session runs
Route B (§2.5 now makes it unconditional), that cell is the one that changes**, per row, on the strength
of the figure that moved it. §7.7's eight rows are outside that sweep and each carries its own reasoning,
because several of them are not `tuning.ts` gameplay values at all.

An easier tier's windows cannot be tuned from an Expert-only session: the session's deltas say nothing
about how a Normal chart feels. `unchanged — not exercised` is the honest cell for those rows, and it is
deliberately not the same claim as `unchanged`.

**`tuning.ts` did not change in this milestone, and that is the expected outcome rather than an omission.**
The session phase 4 built now measures a *visible* game — the drawn ring equals the touch radius and the
notes are twice the ink they were — so a gesture failing is a real finding to record, not a constant to
nudge. Editing a window or a radius on the strength of no delta would be the failure this document exists
to prevent, and the one constant the phase *does* contemplate changing (`UPDATE_INTERVAL_MS`, §7.7) is not
in this file.

`Wireframe fact:` values are not tunable — they come from `wireframes/*.json` or the description, and
changing one would break a deliverable.

**The Current column was re-derived at `e2722c1` on 2026-12-04 (UTC), and it is not a proofread.** Every
row's **Current** cell in §7.1–§7.7 was read out of the code and compared to the cell: **46 Current cells
checked — 38 in §7.1–§7.6 against `src/game/tuning.ts` (a throwaway `tsx` import that printed the
exports, so the comparison is against the module rather than a second copy of it), and 8 in §7.7 against
the file each row names. 45 matched, and 1 did not** — §7.7's `Offset setting` row still described the
setting as "not built yet", and it is built (that row's correction, and the paragraph it contradicted,
are below). Rows that bundle several constants (`BASE_POINTS`, `COMBO_LADDER`,
`ACCURACY_WEIGHT_TENTHS`, `GRADE_THRESHOLDS_TENTHS`, `HEALTH_DELTA`) were checked element by element
rather than as one string, so the unit above is a **Current cell**, not a constant. **No Tuned cell
moved:** no device session ran, so every one still reads the fourth row of the vocabulary above
(`unchanged — not exercised (Route B not run, §8)`), and `unchanged` alone would assert a measurement
that does not exist.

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
offset. **The derivation changed in phase 4, and the pt figures happen not to.** The scale is now
`availableHeight / 1000` (the canvas is 1000 design units tall and as wide as the device) rather than
`stageWidth / 1600`, so at attempt 1's measured 370 pt of available height the factor is
**370 / 1000 = 0.370** — the same 0.370 this row quoted, arrived at from a different pair of numbers.
80 × 0.370 = **29.6 pt**, and 170 × 0.370 = **62.9 pt**, both unchanged. The old derivation
(`592 / 1600`) is recorded here rather than deleted, because it is the figure that was quoted at the time
and a reader comparing phases should see which arithmetic produced it.

**One thing milestone 4 changed that this row must not be read without:** the *drawn* target ring now
equals the touch radius for every type (`targetRingRadius(type) === hitRadiusPxFor(type)`), so this value
is no longer a hit area the player has to infer from a smaller drawn ring. A gesture failing with its
timing clean is therefore a statement about a radius the player could see, which is what makes this row
worth tuning at all.

### 7.4 Gesture thresholds

| Constant | Current | Kind | Tuned |
|---|---|---|---|
| `FLICK_MIN_SPEED_PX_PER_S` | 900 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `LANE_CHANGE_MIN_TRAVEL_FRACTION` | 0.5 | tuning choice | **replaced `LANE_CHANGE_MIN_SPEED_PX_PER_S` (250)** — a fraction of the chord from the press, not a speed; not yet measured on device |
| `LANE_CHANGE_MIN_DURATION_MS` | 60 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `LANE_CHANGE_MAX_BACKTRACK_PX` | 6 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `GESTURE_SAMPLE_WINDOW_MS` | 120 | tuning choice | unchanged — still the flick's measurement window; the arc's travel no longer reads it |
| `GESTURE_TRAIL_MS` | 250 | tuning choice | unchanged — not exercised (Route B not run, §8) |

`flick` late → the velocity threshold. `laneChange` failing while its mean is clean → the duration,
the backtrack tolerance, or the fraction — a player who crosses less than half the chord. The speed
floor that used to sit here is **gone**: it measured the last 120 ms, and 23 of the 40 arcs the
shipped charts author trace slower than its 250 px/s, so it rejected an honest trace and accepted a
late flick. If sessions now show arcs failing on travel while the trace looks right, the fraction is
the number to move, and 0.5 is a starting point rather than a measurement.

### 7.5 Timing tolerance

| Constant | Current | Kind | Tuned |
|---|---|---|---|
| `MISS_GRACE_MS` | 120 | tuning choice | raised from 40 — covers one 80 ms stalled frame plus handler latency; not yet re-measured on device |
| `HOLD_TAIL_GRACE_MS` | 120 | tuning choice | **new** — the tail resolves one grace past `endTimeMs` so a late `up` decides it, mirroring `MISS_GRACE_MS`; not yet measured on device |
| `HOLD_TAIL_TOLERANCE_MS` | 160 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `HOLD_MIN_SUSTAIN_MS` | 120 | tuning choice | unchanged — not exercised (Route B not run, §8) |

**`MISS_GRACE_MS` is the one row §3.5's late-input count exists to set.** The count is "a press arrived
and its note had already stopped being judgeable"; if it is consistently above zero, the grace is too
small for the JS thread this build runs on, and raising it is the documented move. If it is zero across
a whole song, the grace is at least adequate and may be *lowered* — with the caution that a lower value
makes the game less forgiving of a genuinely late handler, so leaving it is also defensible.

**It was raised from 40 to 120 for the overload fix, and that is a code change rather than a session
finding.** 40 was one 24 fps frame plus a hiccup; the reported failure is a 60–80 ms JS stall, during
which the tick jumps, every note whose window closed inside the gap expires in one call, and the
player's on-time tap is delivered a frame later to find nothing claimable. 120 covers the whole
late-delivery path with margin. The *verdict* is unchanged — a claim past `bad` is judged `miss` either
way — so this widens who settles the note, not the judgement window. `lateInputCount` is still the
measurement that decides whether 120 is enough, and the row above should be re-recorded from a device
session rather than trusted from this note.

### 7.6 Scoring and health (listed for completeness; not this session's target)

The session does not measure these, and a tuning pass should not move them without a reason this
document can state. Every row here keeps `unchanged — not exercised (Route B not run, §8)` — and note
that this row of the vocabulary stays true here **even after Route B runs**, because the session still
does not measure scoring or health; what keeps the no-placeholder gate satisfiable here is the stated
absence, never an invented score.

**One row is the exception, and it moved for a stated reason rather than a session finding:**
`GRADE_THRESHOLDS_TENTHS` was reworked in the grading rework below, because the letter ladder was
mis-calibrated against the deliverable it had to satisfy. That is the kind of change this section's
opening sentence allows — a reason the document can state — and it is recorded in full rather than
folded into the `unchanged` vocabulary.

| Constant | Current | Kind | Tuned |
|---|---|---|---|
| `BASE_POINTS.perfect / great / good / bad / miss` | 10000 / 7000 / 4000 / 1000 / 0 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `COMBO_LADDER` (minCombo → tenths) | 0→10, 10→11, 25→12, 50→13, 100→15 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `BREAK_MULTIPLIER_TENTHS` | 20 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `ACCURACY_WEIGHT_TENTHS` | perfect 10, great 7, good 4, bad 1, miss 0 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `GRADE_THRESHOLDS_TENTHS` | SS 995, S 920, A 720, B 550, C 350, D 0 | wireframe fact (letters), tuning choice (thresholds) | **moved** — from `S 970, A 940, B 900, C 850, D 700`; see below |
| `HEALTH_DELTA` | perfect +1.5, great +1, good +0.5, bad −4, miss −8 | tuning choice | unchanged — not exercised (Route B not run, §8) |
| `HEALTH_MIN` / `HEALTH_MAX` | 0 / 100 | tuning choice | unchanged — not exercised (Route B not run, §8) |

#### The grading rework: a forgiving ladder, and a clear that cannot fail

Two complaints from the person who owns the game, in their words: *"the grading is way too harsh — it's
nearly impossible to get a good grade once you complete the song"*, and *"people shouldn't be able to
still fail after successfully having completed the song."* Read together they are one mis-calibrated
ladder and one violated invariant, and both are fixed here.

**The anchor is the wireframe's own results card.** `wireframe_notes_and_annotations.md:62` records the
Results screen's visible copy as `Perfect 152`, `Good 27`, `Bad 15`, `Miss 30`, `GRADE A`. Under
`ACCURACY_WEIGHT_TENTHS` those counts are weighted `152×10 + 27×4 + 15×1 = 1643` of `2240`, i.e.
**73.35 %** — and under the old ladder that graded **`D`**. The design record's own example of an `A`
was being scored as a near-failure.

That settles the question of *which* lever to move, because the weights cannot do it: a Miss is 30 of
those 224 notes (13.4 % of the chart), and reaching a conventional `A ≥ 94 %` would require a Miss to
be worth ~55 % of a note — which makes missing nearly free and the tier meaningless. So the ladder
moved, toward what its author evidently expected.

| Letter | Before | After | The play it now describes (199-note chart) |
|---|---|---|---|
| `SS` | 99.5 | **99.5** | all Perfect, or a single slip |
| `S` | 97.0 | **92.0** | ~16 missed notes in 199 — strong, with visible mistakes |
| `A` | 94.0 | **72.0** | the wireframe's own card; 10 % missed lands here |
| `B` | 90.0 | **55.0** | a rough run that held together |
| `C` | 85.0 | **35.0** | a rough run that did not |
| `D` | 70.0 | **0.0** | finished the song |
| `F` | below 70 | — | the run failed |

`SS` is deliberately **unchanged**: the top of the scale already behaved (all-Perfect is `SS`, one Miss
in 199 is `S`) and it is the rung the `allPerfect` stamp is tied to, so moving it would make the
hardest badge cheaper for no calibration reason. The old `C` (85–90 %) and `D` (70–85 %) bands were
dead in practice — a 40/40/18/2 profile fell through them at 75.4 % — and **every** rung from 0–70 %
was `F`.

What the same profiles report, measured by `scoring.test.ts`'s arithmetic:

| Play profile | Accuracy | Before | After |
|---|---|---|---|
| all Perfect | 100.00 % | SS | **SS** |
| 198 Perfect + 1 Miss of 199 | 99.50 % | S | **S** |
| 189 Perfect + 10 Miss of 199 | 94.97 % | A | **S** |
| 179 Perfect + 20 Miss of 199 | 89.95 % | C | **A** |
| wireframe card, 152P/27Gd/15B/30M | 73.35 % | D | **A** |
| every note Great (full combo) | 70.00 % | D | **B** |
| 100 Great + 99 Good | 55.08 % | F | **B** |
| every note Good | 40.00 % | F | **C** |
| every note Bad | 10.00 % | F | **D** |
| 20 Perfect + 179 Miss, completed | 10.05 % | F | **D** |

A clean run graded `D` before — no Miss, no Bad, a full combo — which is the complaint in one row.

**`F` now means one thing only: the run failed.** `D` sits at `0`, so every record with at least one
judged note grades at least `D`, and there is no rung left for a completed chart to fall through. The
sole remaining non-failure path to `F` is the zero-note record, which is not a run at all and which no
shipped chart (76–207 notes) can produce. `scoring.test.ts` proves the property exhaustively — every
judgement mix over 24 notes, 20,475 records, none graded `F` after clearing — and pins the wireframe's
152/27/15/30 as a named `A`.

**The second half is a bug fix, not a tuning choice.** The failure branch in `session.ts#resolveNote`
ran unconditionally on the state being produced, while `advanceTo`'s completion check ran after the
event loop — so a Miss that emptied the health bar on the chart's **last** note failed a run that had
already judged every note. The card then read `outcome: 'failed'`, `grade: 'F'`, `stamp: 'failed'` and
paid 0 coins, for a player who finished the song; a hold or arc depleting on its tail reached the same
state. The rule is now stated once, in `chartComplete`: **failure requires an unjudged note to
remain**, and a depleted-but-complete run clears at the last note's authored end. No health value is
rewritten — the bar stays at its floor — and `fail()` is untouched for every run with chart left to
play.

`HEALTH_DELTA` was **not** moved in this rework. It is a separate question (how punishing the game
should be, rather than what a completed run reports) and it still needs a session or a decision; the
invariant above guarantees a *finished* run cannot fail without it.

### 7.7 Values outside `tuning.ts` this document also records

| Constant | File | Current | Kind | Tuned |
|---|---|---|---|---|
| `TOUCH_TIMESTAMP_OFFSET_MS` | `src/input/GameSurface.tsx` | 0 | measurement (§5) | unchanged — one tap sample (−17.48 ms, §3.6) is not a measurement |
| Offset setting | `src/state/settings.ts` (`offsetMs`; `OFFSET_MIN_MS` / `OFFSET_MAX_MS` / `OFFSET_STEP_MS`), applied by `app/game.tsx` as `resolveSong`'s `playerOffsetMs` | default 0, range ±100.0 ms in 0.1 ms steps | measurement (§5) | unchanged — not exercised (Route B not run, §8): the setting exists and applies, but §5's recommended value is still unmeasured |
| `STALL_PAUSE_MS` | `src/game/countdown.ts` | 1000 | design (see the file) | unchanged — not exercised (Route B not run, §8) |
| `COUNTDOWN_OVERRUN_MS` | `src/game/countdown.ts` | 2000 | design (see the file) | new — added by the flakiness fix, below |
| `CLOCK_SYNC_TOLERANCE_MS` | `src/game/clockSync.ts` | 34 | design (see the file) | new — added by the flakiness fix, below |
| `CLOCK_SYNC_HOLD_MS` | `src/game/clockSync.ts` | 500 | design (see the file) | new — added by the flakiness fix, below |
| `CLOCK_SYNC_STEP_MS` | `src/game/clockSync.ts` | 4 | design (see the file) | new — added by the flakiness fix, below |
| `UPDATE_INTERVAL_MS` | `src/game/useSongClock.ts` | 100 | phase-1 measurement, now also the hook's default | unchanged — the compare run that would justify 33 ms has not been made; see below |

**The three `clockSync` constants are the flakiness fix's numbers, and they are judged by a device
reading rather than by this session.** The defect they address is §3.6's open question arriving as a
symptom: the picture is drawn from the UI runtime's frame timestamps and judgement reads
`performance.now()`, and because the renderer's position is monotone it can never give back a lead it
acquires. A persistent lead makes a note look hittable while the judge is still outside its window —
"the notes fly by, but the UI does not allow the user to hit them", with the Miss (if any) landing
after the note has visually gone. `CLOCK_SYNC_TOLERANCE_MS` is the band that is invisible (two frames,
and **under** Expert's ±35 ms Perfect window, so a lead the player could feel is always outside it);
`CLOCK_SYNC_HOLD_MS` is how long an excess must persist before it is acted on, so a single noisy
comparison moves nothing; `CLOCK_SYNC_STEP_MS` is how fast it converges, so the picture slows rather
than snapping back — a rewind would be visible where a 1.6 % slowdown is not.

**How a device session accepts or rejects them.** The overlay's `clock sync · picture vs audio` panel
and the report's `clock sync:` line print `peak lead`, `correction` and `moves`, and the reading is:

- **peak lead under 34 ms with zero moves** — the two readers agreed on this device and the
  reconciliation never had to act. The constants are unexercised and the defect was not present;
  nothing here is a measurement.
- **peak lead well over 34 ms with a non-zero `correction` and `moves` growing** — the defect was
  present and the fix closed it. The number to record is the peak and the settled correction.
- **peak lead well over 34 ms with zero moves** — the defect was present and the fix did **not**
  engage. That is the one reading that means these constants need revisiting: either the hold time
  is too long for this device's excursion shape or the tolerance is too wide for its domain offset.
  Do not move them on the strength of a guess; record the peak and open it as its own question.

`COUNTDOWN_OVERRUN_MS` is a different kind of number and is **not** tuned by feel. `countdown` was the
one status with no exit the run could force — leaving it happens only inside `advanceTo`, which only
the route's tick calls, and the tick returns early while the clock has no anchor — so a `play()` that
resolved without ever reporting a position left the run counting in for the whole song, discarding
every tap and auto-missing nothing. The budget is measured from the run's own pre-roll end (so a long
intro is free) plus 2000 ms, which is roughly twenty requested status intervals: far past any honest
start delay, still well before the first note on every shipped chart. A false positive jumps a slow
start's own countdown; a false negative is the stuck screen arriving a second later.

**`UPDATE_INTERVAL_MS` is the one value this phase could have moved, and it did not move because the
measurement that would move it does not exist.** Milestone 6 made the constant the *default* of
`UseSongClockOptions.updateIntervalMs` rather than the only value the hook can request, so the game still
asks for 100 ms and a diagnostic can ask for 33. Changing the default is a one-line edit in
`useSongClock.ts` — **not** in `tuning.ts` — and the plan's condition for it is that the compare run
*does* support the smaller cadence. No compare run has happened (§2.8, attempts 2 and 3), so the default
stays 100 and this row stays `unchanged`. Recording 33 here while the game still requested 100 would
describe a different program than the one that runs, which is precisely what this document exists to
prevent.

**The Offset setting is built, and that is a correction to this row rather than to the constant.** Until
phase 6 this paragraph read "the Offset setting has no home in this build: there is no settings store
until phase 6". There is one now: `src/state/settings.ts` declares `offsetMs` in `Settings`, carries the
`OFFSET_*` constants and a range of ±100.0 ms in 0.1 steps, `app/settings.tsx` renders the stepper over
it, and `app/game.tsx` passes it to `loadPlayableSong`'s `playerOffsetMs`, which `resolveSong` sums once
with the chart's own author offset. So the setting **applies** — the row's File and Current cells above
were stale, and the phase-7 re-derivation caught them. What has **not** happened is the measurement: §5's
recommended offset is still `not measured — Route B not run`, so there is no number to type into the row
even though the row now exists to type it into. That is why its Tuned cell is the fourth row of the
vocabulary and not `unchanged`: the setting is exercised by nothing yet, and saying `unchanged` would
claim a measurement this document does not have.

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
**not retired**. **Phase 4 has not changed that verdict, because phase 4 has not run a session:** the
fitted anchor and the compare mode are in the build, and neither has been measured on a device (§2.8,
attempts 2 and 3 are recorded as not run). The figures above are attempt 1's, measured on the
freshest-sample anchor at a 100 ms request, and they are the only figures this document has.

**What the phase-4 attempt must state when it lands, in this section, so it cannot be quietly skipped:**

- **which attempt and segment the phase verdict rests on** — §2.8's rule ("say which one §8's verdict is
  based on") applies to segments as much as to attempts;
- **both bounds**, and the session verdict beside them, as the two rows above already do;
- **the coverage caveat**, because each compare segment is ~78 % of the song where attempt 1 covered 89 %
  (§3.3) — a verdict on a narrower window has to say so;
- **the `> Phase verdict:` line with its figures**, because the gate requires that line *and* at least two
  numbers in it, and because a sentence without numbers is an opinion about a measurement.

**Two honesty notes on attempt 1's figures.** The distribution covers 46.0 s of the 51.4 s song (§3.3), so
"over a full song" is claimed on 89% of the track. And the bound is failed by a margin that no reading of
the caveats could close: even the *median* residual (7.84 ms) would leave only 4.2 ms of headroom inside
the 12 ms bound if the distribution were that tight, and it is not — p95 is nearly double the bound. The
verdict is robust to every interpretation of these numbers, which is why it is stated flatly.

If the criterion was **met**, say so here and the phase's clock risk is retired; §9 then reads
`not applicable — the criterion was met`.

If it was **not met**, the phase's clock risk is **not retired** — and unlike phase 3, that is not the end
of the ladder's story: §9 must now **name** a rung. The decision rule is pre-committed in phase 4's plan,
so the outcome is a record rather than a negotiation: either bound missed → **rung (b)**, because rung (a)
is exhausted (fitted-line anchoring *is* interpolation between samples) and rung (c) is not reachable
before (b) is tried. Writing the numbers down honestly was phase 3's job; closing the ladder is phase
4's.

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

**The rung chosen, and why this cell is the one cell in the document that is deliberately left
unfilled.** Phase 3 recorded the rung as *not chosen* because choosing it was a person's decision; phase 4
changed what the gate does about that, and the cell below is now the single reason `npm run doc:check`
fails. That is the intended state: the decision rule is fixed in advance, but the **figures it reads do
not exist yet** (§2.8, attempts 2 and 3 not run), and naming a rung without them would be the one failure
this phase exists to prevent.

| Question | Answer |
|---|---|
| Which rung was chosen | not chosen — the compare run that decides between rung (a)'s diagnosis and rung (b) has not been made (§2.8), so this cell is what `npm run doc:check` now refuses |
| Why (the figures that forced it) | the criterion was **not met** on attempt 1 (§8): p95 22.25 ms against 12, max 141.12 ms against 30, with mean signed residual −0.68 ms (§3.3) — a wide, cadence-shaped tail with no systematic sign. These are attempt 1's figures, measured on the freshest-sample anchor; attempts 2 and 3 will replace this row's reasoning, not merely its numbers |
| What it costs (milestones, or a phase re-plan) | **rung (b)** — a native-precision metronome from a short looping buffer — costs a second time base plus a re-validation of the render/judge pair: the drawn position and the judge currently read one clock and would read two, so every millisecond of skew between them is a new class of bug. Scoped as a phase's work, not a milestone's. **Rung (a) costs nothing further** because it is already built (fitted-line anchoring, milestone 6) and only its measurement is outstanding |
| Recorded by / at (the attempt-log row in §2.8) | attempt 1, 2026-12-01 (§2.8) — the figures are recorded; the rung is owed until attempts 2 and 3 exist |

**The decision rule that will fill this table, so the next turn does not have to invent one.** Phase 4's
plan fixes it in advance precisely so the outcome is a record rather than a negotiation:

| If the compare run's segments measure… | Then this cell reads |
|---|---|
| p95 ≤ 12 ms **and** max ≤ 30 ms | `not applicable — the criterion was met`, and the phase-3 risk is retired |
| either bound still missed | **(b)** — the looping-buffer metronome — with the figures above replaced by the ones that missed, because rung (a) is exhausted (fitted-line anchoring *is* interpolation between samples) and rung (c) is not reachable before (b) is tried |

**A rung named here still has to carry its figures.** The gate accepts `(a)`, `(b)`, `(c)` or `not
applicable` in the cell above — it rejects `not chosen` and it rejects prose that merely contains one of
the letters — and it then requires the "Why" row to hold at least two numbers. A rung with no figures
beside it is a preference, not a reading of a session.

### What §9(a) asks, answered from attempt 1's numbers

Rung (a)'s own instruction is to decide, **before** leaving it, whether §3.2's distribution is "a platform
clamp (a p50 near 32 ms with a tight spread) or a pathological stream (a large spread, or a large `max`
with a normal p50)". The measured distribution is **neither**, and that answer is the useful result:

- **Not a clamp.** A clamp would show a p50 near 32 ms with samples bunched above it. Measured p50 is
  **104.90 ms** on a requested **100 ms**, and the mean is **100.01 ms** — the platform delivers the
  cadence it was asked for, so the ~105 ms medians are the request, not a floor.
- **Not pathological.** A pathological stream would show a large spread or a large `max` against a normal
  p50. The spread is modest (min 14.25 → p95 115.67) and the single max (145.99 ms) is 1.4× the p95.
- **Therefore the cadence is a value this build chooses, not one the platform imposes.**
  `UPDATE_INTERVAL_MS` is 100 ms (`useSongClock.ts`), and §7.7 records it as a phase-1 measurement that
  phase 4 made measurable without changing its value — because phase 1 measured *one* interval and
  attempt 1 shows the request was honoured, so the constant is a **choice that has never been justified
  against the criterion**.

**The experiment §9(a) names is built and not yet run.** If the residual's tail is bounded by the sample
gap, then a smaller gap should shrink the worst-case extrapolation — a hypothesis attempt 1 supports but
does not test, because only one cadence was measured. The cheap next step is therefore **not** rung (b):
it is the compare run, 100 ms then 33 ms, recorded as attempts 2 and 3 (§2.8). If the p95 and max fall
roughly in proportion, the clock is retired by a one-line default change in `useSongClock.ts` (§7.7) and
rung (b) is never needed; if they do not, the tail is not cadence-bound and the ladder genuinely moves to
(b). **That run has not happened**, which is why §7.7's row still reads 100 and why the rung above is owed.

### The fitted anchor's own risk, which attempt 1 could not measure

Milestone 6 changed the anchor from the freshest sample to the **least-squares fitted line**, and that
change carries a risk this section must state rather than leave for a surprise: smoothing has roughly
**2 s of inertia**, so a genuine mid-song jump in the audio position would be followed slowly instead of
immediately. Two things bound the exposure — seeks are *rejected* rather than followed, and a >250 ms
stall degrades to rate 1.0 — but a mid-song discontinuity inside that window is the case where the fitted
line is worse than the fresh anchor it replaced.

**The figure that would reveal it is per-segment `max`, not p95.** A slowly-followed jump shows up as one
large residual, which moves `max` far more than it moves the 95th percentile. So attempts 2 and 3's `max`
figures are load-bearing for two questions at once — whether the tail is cadence-bound, and whether the
fit is dragging — and a `max` that stays near attempt 1's 141 ms while p95 falls is the signature of the
second problem rather than the first.

**Why no constant in `tuning.ts` was changed for this finding.** `UPDATE_INTERVAL_MS` is not in
`tuning.ts` (§7.7 puts it in `useSongClock.ts`), and it is not a gameplay-feel value — it is the sampling
rate of the measurement and the clock. Moving it on the strength of one cadence's distribution would be a
guess; the compare run is how it becomes a measurement. `tuning.ts` holds judgement windows, gesture
thresholds and scoring, and the record contains **no gameplay delta at all** (§3.5, §4), so there is
nothing in that file this evidence points at. That is the fourth row of §7's vocabulary, not a fifth.

If the criterion **was** met, fill this table with `not applicable — the criterion was met` and the
figures beside it, rather than leaving it blank; a blank reads as "nobody decided", which is a different
thing from "no decision was needed".

---

## 10. Where the results go, and who does it

This document is the method. **A device session fills it**, and its closing gate is machine-checkable so
the phase cannot be closed on a person's word:

```sh
cd lyra && npm run doc:check     # the gate below, as a script
cd lyra && npm run doc:check -- --self-test   # proves both directions of every rule the gate reads
```

The checker (`scripts/check-tuning-doc.mjs`) enforces, and exits non-zero until every one holds:

- no **data cell** in any table is a placeholder (`TBD`, `not recorded`);
- §3.2 and §3.3 carry their figures **in every data row** — six and five measurement cells respectively,
  each a number or a stated absence (`not measured — …`), so a second attempt appended as a row is checked
  as strictly as the first and an absence the block cannot supply (the compare block prints no `min`) is
  recorded rather than left blank;
- §3.5 and §5 carry the figures they name **when the criterion was met**, and when it was **not met**
  either a stated reason (`not measured — …`) **or** the figures — because a missed clock beside a
  recorded gameplay pass is this phase's expected shape, and a rule that rejected the figures could only
  be satisfied by overwriting a measurement;
- §4 has one row per gesture — `tap`, `hold`, `flick`, `laneChange`, `break` — each with a `PASS`/`FAIL`/
  `NOT-RUN` verdict and non-empty evidence, and a `NOT-RUN` with a stated reason;
- §8 carries p95 and max as figures, `met`/`not met` against each bound, a session verdict, and a phase
  verdict line with the figures beside it;
- §9 **names a rung** — `(a)`, `(b)`, `(c)`, or `not applicable` when the criterion was met — with at
  least two figures in its "Why" row. **`not chosen` is rejected**, and so is prose that merely contains
  one of the letters; naming the rung is this phase's deliverable, not a decision it may leave owed;
- and the full headless gate passes one more time (`npm run deps:check`, `npm run typecheck`, `npm test`,
  `npx expo-doctor`, `npx expo export --platform ios`).

**Exit 0 means "complete and honest", not "green".** The two are different claims and this document keeps
them apart: the gate closes because every fact is recorded, and §8 may still record the phase as **not
met**. A checker that refused to close on a missed criterion would be unsatisfiable exactly when honesty
mattered most, so the run prints the phase verdict and the rung beside its result — **read the exit code
and that line together**, because exit 0 with `not met` means "recorded, ungreen, ladder closed", never
"passed".

**Why it reads cells and not the whole file.** An earlier draft of this gate said "the file contains no
`TBD` and no `not recorded`". That can never pass: the document has to tell the person what an unfilled
cell looks like, so the instructions — including the sentence defining the gate — contain both strings,
and a whole-file search could only be satisfied by deleting the gate's own definition. Reading table
**data cells** lets the prose say "a cell reading `TBD` is unfilled" while only a cell that still *is* a
placeholder fails. `--self-test` pins that distinction: a filled fixture must pass, an unfilled one must
fail, and prose naming the placeholders must not fail.

**The self-test proves both directions of the rule this phase changed, which is the point of changing it.**
A checker whose only evidence is that it passed is not evidence, so `--self-test` asserts that a document
naming rung **(b)** passes **and** that a document reading `not chosen` **fails** — the second built from
this document's own prose-shaped cell (`not chosen — plan decision 2 makes this a person's call`), not
from the bare token. That distinction matters more than it looks: the bare token fails an
`/\b(a|b|c)\b/` test for reasons unrelated to the bug, while the prose cell is the one the old rule
accepted on the indefinite article in "a person's call". A fixture built on the token would have gone
green over a gate that still lied.

**The honest state as of this milestone:** the checker **fails**, and that is the phase's correct state
rather than a regression. Every number this document has from a phone was measured on 2026-12-01 (the
clock, §3.2–§3.4) or is recorded as unmeasured with the reason it is unmeasured (§3.5, §4, §5) — and
nothing was invented to close a gap. Phase 4 built the instrument to replace attempt 1's distribution
(fitted-line anchor, compare mode) and tightened this gate so the ladder cannot stay open, but **no
phase-4 session has run**, so §9's rung is owed and `doc:check` names exactly that and nothing else.

What remains is **one session and one decision, in that order**. The session is §2.4's compare run
(100 ms then 33 ms), a single-mode tap run for §3.6, and Route B with its calibration; the decision is
§9's, and the rule that makes it is committed in advance above. Running the session without the decision
leaves the gate red; naming the rung without the session would be inventing the evidence.

