# Device testing — phase 1 spike

How to run the spike, what the session did or did not prove, and the render-backend decision that phase 3
inherits.

**Status:** complete. Attempt 1 ran on a physical iPhone 13 in App Store Expo Go under SDK 58 on 2026-11-30 and
recorded all four probes, all `pass` (§5.2). The one qualification is haptics, whose note records a single
confirmed sensation across six calls; that is stated in §5.2 and carried into the phase status rather than
smoothed over. The five headless commands in §9 pass as of this commit, and `RENDER_BACKEND` stays `'skia'`
because the device drew with Skia (§6).

Related: `project-description.md` §5.1 (stack and known risks), §3.6 (art direction), and
`phase-1-implementation-plan.md` (the milestone list this document belongs to).

**A later section is not phase 1's:** §10 is phase 7's persistence script ("Persistence across
restarts"), added by phase 7 milestone 7; §11 is phase 8's one complete session; §12 and §13 are
phase 9's — the performance measurement (milestone 9) and the full playthrough (milestone 10); and §14
is phase 7's other section, the lane mechanic's on-device checklist, added by phase 7's closing
milestone. Everything in §1–§9 is phase 1's record and is unchanged; a reader who came here for the
save-file check can go straight to §10, for the telemetry session to §11, for the playthrough to §13,
and for the lane mechanic's checklist to §14. **Two sections belong to a phase 7** — §10 and §14 — and
they are different phases' worth of work with the same number, which is why §14's heading says which
phase 7 it is.

---

## 1. What this document proves, and what it does not

The phase exists to answer four questions that would invalidate the plan if the answer were no. A **pass**
in the results table means, and only means:

1. **Skia renders** — `@shopify/react-native-skia` 2.14.0 drew the playfield geometry (a diamond, four lane
   lines, four hit targets at the playfield corners and notes moving outward) inside **this** Expo Go build on
   **this** iPhone, and animated.
2. **Haptics fire** — `expo-haptics`' six calls the game will actually make were each felt, not merely
   resolved. *Attempt 1 recorded a `pass` alongside one confirmed sensation of six (§5.2), which falls short of
   this definition — read that row, and this sentence, together before treating haptics as fully proven.*
3. **Audio plays with the ringer switch off** — `expo-audio`'s `setAudioModeAsync({ playsInSilentMode: true,
   interruptionMode: 'doNotMix' })` plus `createAudioPlayer` produced an audible 440 Hz tone with the
   physical silent switch engaged, at normal volume.
4. **Landscape locks** — `expo-screen-orientation`'s `OrientationLock.LANDSCAPE` held through all four
   rotations, with the status bar hidden and the 16:10 stage letterboxed.

Four things this document explicitly does **not** prove:

- **Sample-accurate timing stays unproven until phase 3.** Nothing in phase 1 measures whether a note's
  visual position agrees with the audio clock to within a judgement window. The audio probe records the
  *status-update interval* — the granularity `expo-audio` reports at (§8) — which is an input to phase 3's
  clock design, not a result about it. Phase 3 owns the clock, the interpolation and the judgement, and it
  is where the risk in `project-description.md` §5.1 item 2 is actually retired.
- **Nothing about an installable build.** The spike runs in Expo Go. A release build has a different native
  module set, a different audio session category owner, and no Metro. The description rules out EAS and
  TestFlight for this project, so an installable build is never tested — this is a known, accepted gap, not
  an oversight.
- **Nothing about Android.** There is no Android device in this project's scope, and `expo-haptics`,
  `expo-audio` and orientation behave differently there. Treat every result as iOS-only.
- **Nothing about performance ceilings.** The render probe fits one 16:10 playfield. It does not measure a
  full chart's note count, the judgement layer, or phase 8's particle load.

It also does not prove anything about a *different* phone, a different iOS, or a different Expo Go version.
The observations are one device, one OS build and one client build, on the date in the attempt log. A
verdict is evidence for that stack, which is exactly the stack the plan is written against.

---

## 2. Run instructions

### 2.1 Install, once

```sh
cd lyra && npm install
```

`npm install` needs the npm registry. `npm run deps:check` afterwards confirms every installed native module
matches the version Expo Go ships for SDK 58 — a mismatch here is the most likely way to lose the session,
so run it before touching the phone.

### 2.2 Start the dev server on the LAN

```sh
cd lyra && npx expo start
```

A QR code appears in the terminal. On the iPhone, open the **Camera** app and point it at the QR code;
iOS offers to open the link in Expo Go. (The QR encodes `exp://<laptop-ip>:8081` — if the Camera does not
offer it, open Expo Go and pick the project from the recently-opened list instead.)

The laptop and the phone must be on the **same Wi-Fi network**, and the network must allow the phone to
reach the laptop on port 8081. Guest networks, client-isolation and corporate Wi-Fi commonly do not.

### 2.3 If the LAN cannot reach the phone

```sh
cd lyra && npx expo start --tunnel
```

The documented network fallback. The first run downloads and installs `@expo/ngrok` (a large package — give
it a minute), then prints a QR code whose URL goes through ngrok's relay instead of the LAN. Scan it the
same way.

The tunnel changes **only how the JavaScript bundle is delivered**. Everything the session measures happens
inside the app on the phone, so in-app timing readings are unaffected; what suffers is reload time and the
fluency of the first load. Note in the attempt log that the session ran over the tunnel.

### 2.4 Walk the session in this order

Easiest first, so confidence is high before the risky one. Every probe is independently recorded: a failure
is recorded and the session **continues**, because one silent probe must not erase the others' evidence.

1. **Harness** (`/spike`; the app opens on `/`, whose diagnostics strip links it, and `app/spike/index.tsx`
   is the screen itself). Read the device panel: model, model id, iOS
   version and build, project SDK, Expo Go version. If the SDK is not 58, stop and use recovery row 1. Read
   the orientation panel's `lock` line: it should say `LANDSCAPE`.
2. **Orientation** — no navigation; the panel on the harness **is** the probe. Rotate the phone all four
   ways while watching it.
3. **Render** — tap the Render row. Watch the canvas animate, then tap the `svg` toggle and confirm the
   fallback draws the same geometry.
4. **Haptics** — tap the Haptics row. Press all six calls, then `felt` / `not felt` for each.
5. **Audio** — tap the Audio row. Read the pass condition, then tap **Tap to start** with the ringer switch
   physically off.

Return from a probe with the iOS back gesture (swipe from the left screen edge — the Stack's default
gesture). `/spike/haptics` also has an on-screen `‹ harness` button; `/spike/render` and `/spike/audio` do
not, and that asymmetry is known and accepted for this phase. The harness itself carries a `‹ start` button
back to `/`, because since phase 3 milestone 9 it is a pushed route rather than the landing screen.

### 2.5 Record, then copy the report

On the harness, the right-hand pane is the session report: four rows, each with a `pass` / `fail` pair and a
one-line note. Set all four, then press **Copy report** and paste the block back into the session. That
block is how the observation reaches this document — the run has no mid-phase pause and nothing else
carries the result off the phone.

The block's shape (values illustrative, **not** this session's):

```
lyra device spike — report
session: <ISO timestamp>
device: <model name> (<model id>)
ios: <os version> (<os build>)
sdk: <sdk version>
expo go: <expo go version> · <executionEnvironment>
window / insets: <w> × <h> · t <top> · r <right> · b <bottom> · l <left>
stage: <w> × <h> · scale <n> · <width|height>-bound
orientation: <orientation> · lock: <lock>
backend committed: <skia|svg>
audio status interval: <n> ms (last) | no sample (run the audio probe)

render: PASS|FAIL|NOT-RUN — <note>
orientation: PASS|FAIL|NOT-RUN — <note>
haptics: PASS|FAIL|NOT-RUN — <note>
audio: PASS|FAIL|NOT-RUN — <note>
recorded: <n> of 4
```

Three things to know while using the pane:

- **The store is deliberately not persisted.** One session, one process. Reloading the JS bundle (Expo Go's
  dev menu → Reload, or a Fast Refresh reload) clears all four verdicts. Copy the report before reloading.
- **Re-running a probe replaces that probe's note.** The haptics screen, for example, publishes its own
  computed note on every press. Type a note *after* the probe, not before.
- **`not-run` is not a pass.** The header counts how many probes are recorded; a partial report is still
  worth copying, and milestone 7 transcribes exactly what the block says.

---

## 3. Pre-session checklist

Five minutes, before the first QR scan. Each item has cost a session before. All must be true.

1. **Expo Go is updated in the App Store.** The App Store build supports one SDK at a time; an old build
   cannot load an SDK 58 project at all.
2. **The phone and the laptop are on the same Wi-Fi network**, not a guest SSID, not a VPN.
3. **The ringer switch is off** — the physical switch on the left edge of the phone, showing orange. This is
   the audio probe's actual condition; with it on, a pass is not a pass.
4. **Low Power Mode is off** (Settings → Battery). Low Power Mode suppresses haptics and can affect audio
   session behaviour, so a verdict recorded with it on says nothing about the game.
5. **Auto-lock is lengthened** to at least 2 minutes (Settings → Display & Brightness → Auto-Lock). The
   session involves reading and typing on the phone; a screen that locks mid-probe forces a reload, which
   clears the results store.
6. **Brightness is up.** The render probe's judgement is visual, and a dim screen turns "the notes are
   faint" into a false render verdict.

Also worth doing before starting: close other audio apps (the audio session category is `doNotMix`), and
disconnect Bluetooth headphones so the tone cannot route somewhere you are not listening.

---

## 4. Recovery table

One row per failure that has a fix. Each action is exact: run it, then start a new attempt-log row.

| Symptom | Likely cause | Exact action |
|---|---|---|
| Expo Go opens but Metro refuses the bundle; a red screen about the SDK, or `Project is incompatible with this version of Expo Go`. | The phone's Expo Go is on a different SDK than the project (58). | Update Expo Go in the App Store and re-scan. If the current Expo Go still reports a different SDK on its own error screen, install that SDK's Expo package: `cd lyra && npx expo install expo@^<the SDK Expo Go reports> --fix`, then `cd lyra && npm run deps:check`, then restart with `npx expo start` and open a new attempt-log row. Record the SDK actually run in §5.1. |
| The QR code scans, then the load hangs or fails: `Could not connect to development server`, or a timeout after a long progress bar. | The phone cannot reach the laptop on port 8081 — guest Wi-Fi, client isolation, VPN, or a firewall. | `cd lyra && npx expo start --tunnel` (first run fetches `@expo/ngrok`), scan the new QR. Bundle delivery only changes; in-app timing is unaffected. Note `tunnel` in §5.1 and in the attempt log. |
| The audio probe says it is playing but nothing is audible. | Three distinct causes, in this order: (a) the ringer switch is on, (b) media volume is down or output is routed to Bluetooth/AirPlay, (c) the Expo Go host's audio session overrides `playsInSilentMode`. | Check (a) physically and (b) in Control Center's output picker, then tap **Play again**. If the probe's log shows the mode applied and `timeControlStatus` reads `playing` while nothing is audible, that is (c): record **audio FAIL** with `timeControlStatus`, `reasonForWaitingToPlay` and `playbackState` in the note, and continue the session. Do not raise the volume past normal to make it audible — the pass condition is "at normal volume". |
| The haptics buttons resolve but nothing is felt. | Low Power Mode is on, or the calls resolve without producing a sensation (iOS does not guarantee one). | Read the Low Power Mode line on the haptics screen. If it says ON, turn it off (Settings → Battery), return to the probe and press again. If it says OFF and nothing is felt, press `not felt` for that call — **resolved is not felt** — and record **haptics FAIL** naming the calls that were not felt. Continue the session. |
| The render probe's canvas is blank, a red box, or shows nothing but the size badge. | Either Skia's native module is absent from this Expo Go build, or the canvas host measured zero. | Do not record anything yet. Tap the `svg` toggle and read the red `skia import failed → forced to svg` line; put its text in the note. If the SVG variant draws, the failure is Skia-only — record **render FAIL** with that note. If both variants are blank, read the size badge: `onLayout 0 × 0` is a layout bug, not a renderer verdict, so record it as such. Only then set the verdict. |

---

## 5. Observations

### 5.1 Observed environment

Transcribe from the report block. If a value reads `unknown`, write `unknown` — it is information.

Transcribed from the attempt-1 report block copied on the harness (2026-11-30T19:47:08.323Z). Timestamps are
UTC ISO, exactly as `formatReport` prints them.

| Fact | Value |
|---|---|
| Device model (model id) | iPhone 13 (iPhone14,5) |
| iOS version (build) | 27.2.1 (24B156) |
| Project SDK version | 58.0.0 |
| Expo Go version (`executionEnvironment`) | 1017894 · storeClient |
| Window size · safe-area insets | 844 × 390 · t 0 · r 47 · b 20 · l 47 |
| Stage · scale · bound | 592 × 370 · scale 0.370 · height-bound |
| Orientation · platform lock | UNKNOWN · lock: LANDSCAPE |
| Low Power Mode at the haptics press | off |
| Session network (LAN or tunnel) | unknown — the report block has no network line; the LAN path was the one instructed |
| Report copied at (timestamp) | 2026-11-30T19:47:08.323Z |

Three readings in that table are worth reading rather than skimming:

- **The stage is the letterbox, arithmetically.** 844 − 47 − 47 = 750 pt of window width, less the vertical
  insets 20 + 0 = 370 pt of height. A 16:10 box fitted into 750 × 370 is height-bound at 370 × 1.6 = 592,
  which is the stage printed — with 79 pt of filled margin on each side. This is the Orientation pass
  condition's "16:10 stage letterboxes with filled margins" measured in numbers instead of judged by eye.
- **`orientation: UNKNOWN` beside `lock: LANDSCAPE` is not a contradiction.** `lock` is what the app requested
  and holds; `orientation` is what `ScreenOrientation.getOrientationAsync()` reports back, and it returns
  `UNKNOWN` on iOS while the lock is doing its job (the numeric enum's member 0, printed through
  `orientationName`'s reverse map). Phase 3 must therefore not use `getOrientationAsync()` to answer "am I
  landscape?" — the lock value and the measured window are the trustworthy pair. Recorded here rather than
  tidied away because it is exactly the kind of platform detail that becomes a bug two phases later.
- **The device is physical.** No `· SIMULATOR` suffix, and `storeClient` is Expo Go installed from the App
  Store rather than a debug client. Both are required for any verdict in §5.2 to mean anything.

### 5.2 Results

One row per probe. **Verdict** and **Note** come from the report block verbatim; the note is one line. "Verbatim"
is meant literally: where a note tells against its own verdict, the note is transcribed unchanged and the
discrepancy is discussed below the table rather than edited away.

| Probe | Pass condition, as observed on the phone | Verdict | Note |
|---|---|---|---|
| Orientation | With iOS rotation lock off, rotating the phone all four ways keeps the app landscape; the status bar stays hidden; the 16:10 stage letterboxes with filled margins; non-zero safe-area insets are reported. | pass | landscape |
| Render | Diamond, four lane lines and outward-moving notes render and animate smoothly on Skia — no red box, no blank canvas, frame counter advancing; the `svg` toggle draws comparable geometry. | pass | Circles moving outward to the corners of a diamond |
| Haptics | All six buttons produce a distinguishable tap; no rejection logged; Low Power Mode off. | pass | successful — 6/6 resolved, 1 confirmed felt, 0 not run; Low Power Mode off |
| Audio | Tone audible after the tap gesture **with the physical ringer switch off**; `currentTime` advances; status ticks appear. | pass | a long tone slowly fading |

All four probes are recorded — `recorded: 4 of 4` — and every verdict is `pass`. Nothing was `not-run`, nothing
was `fail`. Four notes still need reading, because a verdict and the sentence beside it are separate claims:

- **Haptics is the row a reader must not skim.** Its verdict is `pass` and its note records `6/6 resolved, 1
  confirmed felt, 0 not run`. Resolution is not sensation — that separation is the whole reason
  `HapticsProbe.tsx` asks for a second `felt` / `not felt` press — so the note evidences a *sensation* for one
  call out of six, and for the other five records only that the promise resolved. The pass condition beside it
  asks for "all six buttons produce a **distinguishable** tap", which one confirmation cannot establish: the
  reason the game's six calls are all here is that they must be told apart. Note also what the string itself
  says about where it came from: `publish()` emits either `all 6 felt and distinguishable; …` or
  `incomplete — <n>/6 resolved, <n> confirmed felt, <n> not run; …`. This note is the **second** template with
  its first word changed to `successful —`, which is exactly what the probe computes for `pressed: 6, felt: 1`
  (it takes the `not-run` branch). So the probe published `not-run` for this state and the harness row was set
  to `pass` by hand. Transcribed verbatim, and carried into the phase status rather than upgraded to "six
  distinguishable haptics proven". **Green on the operator's verdict; one confirmed sensation out of six is
  what the evidence actually contains.** A one-minute re-press of the remaining five calls with `felt` on each
  would close it properly at the start of any later device session.
- **Orientation's note is a single word, and the substance is in §5.1.** `landscape` is thin as prose, but the
  block carries the measurements: lock `LANDSCAPE`, insets `t 0 · r 47 · b 20 · l 47`, and a 592 × 370 stage
  that is exactly 16:10 inside the 750 × 370 safe area. The four-way rotation is the person's observation and
  cannot be recovered from the block — it is a pass on their word, which is what a device session is.
- **Render's note names the geometry, not the backend.** "Circles moving outward to the corners of a diamond"
  describes the animation the probe draws, which is what the pass condition asks for. It says nothing about
  the `svg` toggle, and `backend committed: skia` is the constant rather than a measurement — so read this row
  as "Skia drew and animated on this device", and read the SVG fallback as **unexercised** in this session.
  That does not touch §6: the fallback only decides anything if Skia fails, and it did not.
- **Audio's note describes the tone, not the ringer switch.** The pass condition's load-bearing clause is "with
  the physical ringer switch off", which the note does not restate; that is checklist item 3 (§3) and the
  person's word is its only record. `currentTime` advancing is evidenced independently by §8 — a measured
  status interval cannot exist unless ticks fired.

**Phase status:** **green on all four recorded verdicts, with the haptics caveat above** — attempt 1 ran on a
physical iPhone 13 in App Store Expo Go under SDK 58, and the four probes came back `pass` / `pass` / `pass` /
`pass` with `recorded: 4 of 4`. No probe failed for a code reason, so no fix and no second session were needed.
No probe failed for a platform reason either, so there is no plan-level stop: audio was audible under Expo Go
with the ringer switch off, and Skia is present in the Expo Go build and drew. `RENDER_BACKEND` therefore stays
`'skia'` — §6.1 now states that as evidence rather than commitment.

The caveat is not decoration. Haptics passed on the operator's verdict while the block records **one confirmed
sensation out of six**, so "six distinguishable haptics" is not proven by this session and phase 2 should not
treat it as proven. Everything else the gate asked for is measured. `not-run` is never a pass
(`src/spike/results.ts`), and neither is a resolved-but-unfelt call — which is exactly the distinction
milestone 4 bought with its `felt` / `not felt` pair.

### 5.3 Attempt log

One row per session, including the sessions that failed for infrastructure reasons — that is what makes the
final row trustworthy.

| Attempt | Date | Verdicts (O / R / H / A) | What changed since the previous attempt |
|---|---|---|---|
| 1 | 2026-11-30 (UTC) | pass / pass / pass / pass | First attempt — the scaffold as built, nothing changed. Physical iPhone 13, App Store Expo Go, SDK 58; `recorded: 4 of 4`. No fix was needed, so there is no second row. Haptics passed on the operator's verdict while its note records one confirmed sensation of six — see §5.2. |

---

## 6. The render backend decision

The decision is **not** made in this section's prose. It is made in one constant, and this section says what
that constant means, what evidence flips it, and what each choice costs.

```ts
// lyra/src/config/renderBackend.ts
export type RenderBackend = 'skia' | 'svg';
export const RENDER_BACKEND: RenderBackend = 'skia';
```

**`RENDER_BACKEND` is the single source of truth.** Phase 3 imports it and draws through whichever backend
it names; nothing in phase 3 re-decides, and nothing else in the app writes it. The render probe seeds its
on-screen toggle from it but never writes back, so a tap during the session cannot silently change what
phase 3 inherits. **Only the device session (plan milestone 7) may flip it**, and only on the evidence in
§5.2.

### 6.1 Baseline: Skia

`@shopify/react-native-skia` 2.14.0 is the baseline, per `project-description.md` §5.1. It gives:

- one canvas for the playfield, notes, effects and characters, so a frame is one batch rather than a tree of
  native views;
- `useClock` and shared values on the UI thread, which is the only way the judgement layer can render at
  frame rate while JavaScript is busy;
- shader support (`RuntimeEffect`), which phase 8's effects assume.

**Verified on the device:** `'skia'`. The render probe drew a diamond with four lane lines and notes moving
outward to its corners on the iPhone 13 in Expo Go, and animated (§5.2). The constant says what the code will do;
§5.2 is the session that agreed with it. That agreement is the whole point of the phase: before attempt 1,
reading `'skia'` out of this repository was a commitment and not evidence that Skia drew anything.

The `svg` toggle was not exercised in attempt 1 — the note does not mention it — so the fallback's drawing
path is **unverified on the device**, not proven. That is the correct state of affairs for a baseline that
worked: the fallback exists to be reached only if Skia fails, and it did not fail. Phase 3 inherits `'skia'`
and the fallback stays a switch nobody has thrown.

### 6.2 Fallback: `react-native-svg` + Reanimated

If §5.2's Render verdict is `fail` for a Skia-specific reason, the fallback is `react-native-svg` 15.16.0
for geometry plus Reanimated for the animation. It is a **switch, not a rewrite**: the render probe already
draws both variants from the same design-pixel coordinates in `src/spike/playfield.ts` — Skia through a
scale `Group`, SVG through a `viewBox` — so the geometry (`bounds_pct` → stage pixels, the diamond at
`{x:27, y:14, w:46, h:68}`, the vanishing point at 50%/48%) is shared and phase 3 inherits it unchanged.

One honesty note about the probe's own SVG variant: it is driven by a plain JavaScript
`requestAnimationFrame` loop at roughly 30 Hz, deliberately, because its job is to still draw when the
Skia/worklet machinery is what failed. **That is a lower bound on the fallback's quality, not a measurement
of it.** A real SVG fallback in phase 3 would use Reanimated animated props on the UI thread and would be
smoother than the probe — but it would also fail for a neighbouring reason if the worklet bridge itself were
broken, which is why the probe does not do it that way.

### 6.3 What the fallback costs

Stated concretely, because the cost is the reason the decision is worth recording rather than assuming.

- **Phase 3 (gameplay, clock, judgement).** The playfield renders as SVG paths with Reanimated animated
  props instead of Skia nodes. Two real costs: Skia's `useClock` is gone, so the render clock comes from
  Reanimated's frame callbacks and the audio-derived clock has to drive positions through animated props
  rather than through the Skia canvas' own shared values; and every animated note is a native view whose
  props cross the bridge (Reanimated's UI-thread path keeps it off the JS thread, but it is still per-view
  work, not one canvas). Judgement logic, chart data and `playfield.ts` geometry are unaffected — the
  fallback is a rendering decision, not a gameplay one.
- **Phase 8 (polish and device QA).** The particle ceiling drops. `RuntimeEffect` and custom shaders are
  Skia-only, so the break-star supernova and the hit bursts become path-based and fewer, and the per-frame
  particle budget has to be re-derived at phase 8 rather than assumed. This is the same cost
  `project-description.md` §5.1 item 1 records ("visually similar, lower particle ceiling"), which is why
  the decision is made here rather than in week three.
- **§3.6 character art.** The mascot and the pet creature move from Skia paths to `react-native-svg` paths.
  §3.6 already permits exactly that ("Skia paths (or `react-native-svg` paths if Skia is unavailable — see
  §5.1)"), so this is a cost in timing and texture — the vector work is the same work, drawn through a
  different renderer, with slightly less control over stroke joins and blending — **not** an impossibility.
  The phase 2 raster pipeline (ImageMagick/skia-canvas on the build machine) is unaffected either way.

### 6.4 What the decision does not do

- **It does not decide anything for Android.** No Android device is in scope.
- **It does not close the audio or timing risk.** §8's interval is an input to phase 3, not a verdict on
  it.
- **It does not treat "Skia failed in Expo Go" as "Skia fails".** A failure in this Expo Go build is a fact
  about that build. A development build with the Skia native module linked could restore it — but iOS
  development builds need macOS and Xcode or EAS, and this project's machine is Linux with EAS explicitly
  out of scope. So inside this project's constraints, the Expo Go result *is* the answer, and the document
  records the constraint alongside the verdict.

---

## 7. The spike tone

The audio probe plays one committed asset, `lyra/assets/audio/spike/spike-tone.m4a`: three seconds of 440 Hz
sine with a soft click at the attack and a short fade out, AAC, mono, 44.1 kHz, well under 60 KB. It is
spike-only; phase 2's `tools/synth` supersedes it.

Regenerate it with:

```sh
cd lyra && npm run spike:tone
```

The script prints **the exact ffmpeg invocation it ran**, then asserts the result with `ffprobe` — codec
`aac`, 44100 Hz, mono, duration ≈ 3 s, size under 61440 bytes — and exits non-zero on any mismatch. The
printed line is the record; it is generated from the script's own argument array so it cannot drift. Do not
hand-copy an ffmpeg command into this document: a pasted twin drifts, and the script's whole point is that it
prints what actually ran. If a regeneration is ever needed, paste that line into the attempt log and
regenerate the asset.

`ffmpeg` and `ffprobe` are needed only for regeneration, never for running the app.

---

## 8. Recorded audio status-update interval

Phase 3's clock is the project's biggest technical risk, and this number is its first input: **at what
cadence does `expo-audio` actually deliver status updates on this device?** The audio probe requests a 100 ms
interval (`createAudioPlayer(..., { updateInterval: 100 })` — the package default is 500 ms, so it must be
set explicitly) and measures the real interval between consecutive status objects with `performance.now()`.

Report all of it, as shown on the audio screen; do not round toward a tidier number:

| Reading | Value |
|---|---|
| Requested interval | 100 ms (fixed in `AudioProbe.tsx`) |
| Measured average | not recorded — read off the audio screen, not in the report block |
| Measured min / max | not recorded — read off the audio screen, not in the report block |
| Last sample (the value the report block carries) | 32.6 ms |
| Samples in the window | not recorded — read off the audio screen, not in the report block |
| Ticks / observed rate | not recorded — read off the audio screen, not in the report block |

**What the one number that arrived does say.** The last status-update interval on the iPhone 13 was **32.6 ms**
against a requested 100 ms. That is not a rounding artefact of a 100 ms request — it is a third of it, which
means the platform delivered status callbacks roughly three times faster than asked. Two consequences for phase
3, both useful:

- **The cadence is not the constraint it was assumed to be.** The plan's worry was a *slower* cadence forcing
  the clock to interpolate between sparse ticks; on this device the ticks are dense enough (≈31 Hz) that
  interpolation error is small. A dense tick stream is a gift, not a risk — but it is also not a licence to
  treat each tick as a frame, because…
- **A single last sample is the weakest form of this measurement.** 32.6 ms is *one* interval, taken at the end
  of the probe's window, and it is exactly the number the document warned against presenting as "the interval".
  It says the cadence was 32.6 ms over one 32.6 ms stretch; it cannot say whether that was typical or the
  fastest sample in a jittery set. The average, min/max, sample count and tick rate are printed only on the
  audio screen and were not transcribed into the report block, so **phase 3 has a point measurement, not a
  distribution** — enough to design against a ~30 ms cadence, not enough to size a jitter buffer. Read a
  distribution off the audio screen at the start of phase 3 before committing the clock's tolerance, which
  costs one probe run and closes a gap that is cheap to close now and expensive to discover mid-judgement.

Two cautions for whoever reads these numbers in phase 3:

- **The report block's line is the *last* sample, not the average.** `readAudioInterval()` exposes one
  number; average, min and max live on the audio screen's own readout and must be transcribed by eye from
  §8's table. A last sample presented as "the interval" would be a quiet inaccuracy.
- **A platform clamp is a finding, not a bug.** If the measured average settles well away from 100 ms — a
  slower cadence is the likely direction — that is the number phase 3 has to design around, which is why the
  screen prints requested beside measured.

---

## 9. Reproducing the headless checks

The session can only be run by a person with the phone, but everything before it is checkable on the build
machine. These are the five commands the plan's headless gate runs; all must pass before a session is worth
starting, and again after any fix a session produces:

```sh
cd lyra && npm run deps:check
cd lyra && npm run typecheck
cd lyra && npx expo-doctor
cd lyra && npx expo config --type public
cd lyra && npx expo export --platform ios --output-dir dist
```

`expo export` is the load-bearing one: it bundles the whole app graph offline, so a missing module, a broken
route or an unresolvable asset fails here instead of during the session. `dist/` is git-ignored and is not a
deliverable.

---

## 10. Persistence across restarts (phase 7)

Added by phase 7 milestone 7. §§1–9 are phase 1's record and are untouched by this section.

The save file lands in `src/persistence/`: `save.ts` is the format, the migration, the refusal handling
and the write policy, `AsyncStorageAdapter.ts` is the one import of the native module, and `SaveHost.tsx`
is the one component, mounted once in `app/_layout.tsx`. Everything in it that is a claim about *order*
or *count* is `save.test.ts`'s (`cd lyra && npm test`). This section is the half no Node test can reach:
**does the file actually survive Expo Go being killed?**

### 10.1 What this proves, and what it does not

A pass proves: on this iPhone, in this Expo Go build, coins, purchases, the equipped skin and partner,
the eight settings and the daily mission set are what they were before a force-quit; and the delete
chain leaves first launch behind on the next launch.

Four things it explicitly does **not** prove:

- **A kill inside a storage write.** The `AppState` `'background'`/`'inactive'` flush *starts* the write
  immediately rather than waiting out the 400 ms coalescing window, but `AsyncStorage.setItem` completes
  later. A force-quit inside that latency still loses the last change. `save.test.ts` claims only
  "immediate, not deferred to the window", and this script cannot say more than that either.
- **The corrupt-save path.** There is no import route: "Export save data" copies *out* to the clipboard
  and nothing pastes *in*, so a tester cannot manufacture a payload this build refuses. That case —
  refuse, keep first launch, do not overwrite until the player changes something — is `save.test.ts`'s,
  and its only device-visible symptom is named in §10.7.
- **Android**, and **an installable build**. Both are out of scope for the whole project (§1).
- **Anything about a second phone, iOS version or Expo Go build.** One device, one build, one verdict.

### 10.2 Prerequisites

1. Walk §3's checklist first. Expo Go current, same Wi-Fi, ringer off, Low Power Mode off.
2. **Auto-lock at 2 minutes or more** matters more here than in §2: a screen lock mid-script is a
   backgrounding event, and this script's whole subject is what a backgrounding event writes.
3. `cd lyra && npm test` green, and `cd lyra && npm run deps:check` passing at
   `@react-native-async-storage/async-storage` 2.2.0 — the one new native dependency this phase added.
4. Metro's terminal visible. Two lines from the save's console output are worth watching for:
   `[lyra] save refused (<reason>); starting at first launch` and `[lyra] save write failed`.

### 10.3 Establish a known state

Write these down; every later step compares against them.

1. From Home, open the **profile sheet** (the level button). Record **`LV 21`** and the coin pill's
   **`10,123`**. Every song row reads `—` on a genuinely fresh install.
2. Open **Settings**. Record **Note Speed `11.0`**, **Mascot `On`**, and both volumes.
3. Open **Rewards**. On a fresh launch this shows the **refusal card** — "no reward to show" — because a
   reward is paid once by a finished run (`app/rewards.tsx` returns `<RewardsRefusal />` when
   `reward() === null`). Mission rows are therefore **not readable yet**. That is expected, not a bug,
   and it is why §10.5 exists.

If step 1 does not read 10,123 / LV 21, the device already holds a save from an earlier session. That is
fine for §10.3–§10.5, but the wipe in §10.8 must then start from Delete account, or the result will not
be distinguishable from what was already there.

### 10.4 Spend, equip, change a setting

1. **Shop → Pastel (5,000) → confirm.** The coin pill on the Shop should read **`5,123`** and Pastel's
   card should switch from a price to owned.
2. **Customization → Pastel → equip.** Pastel is now the selected skin card. Leave the partner alone.
3. **Settings → Note Speed → `+` down to `12.0`.**

All three of those went through the store, so the writer has already queued at least three writes; each
one lands within 400 ms of the last change. Wait a beat before the next step so the debounce is not the
thing under test.

### 10.5 Play one song, and record what a run pays

1. **Song Select → any song → play it through** (or fail it — a failed run earns 0 coins and records no
   best, which is its own useful variant, but do the clearing run first).
2. **Results** is the run's: the counts sum to the note count, and the grade letter and stamp are real.
3. **Results → Rewards.** Record **three things**:
   - the coin balance the Rewards coin panel shows;
   - the `+N` XP label;
   - the three mission rows' `(progress/target)` captions. **This is the only place they are visible
     before the process dies** — write them down character for character.

Do **not** try to predict the new balance. A run credits coins for the grade and a full combo and may
also pay a 100-coin completion bonus for a mission that flipped to complete, so the arithmetic is not
`5,123 + something you can guess`. Record, then compare.

### 10.6 The two checks, in this order — Reload proves the read, force-quit proves the write

**Check A — Reload (the read path).** Expo Go's dev menu → **Reload**.

The bundle restarts and `SaveHost` reads `lyra.save`. If what you recorded in §10.4–§10.5 is all back,
then **the file exists, parses, and hydrates**. This proves nothing yet about a force-quit: Reload is a
graceful restart and the previous process had time to finish every write.

**Check B — force-quit (the write path).** Swipe up into the app switcher and swipe Expo Go away. Open
Expo Go and load the project from the same dev server again.

This is the check the milestone exists for. Verify, against your recorded values:

| What to check | Where | Expected |
|---|---|---|
| Coins | Home → profile sheet | the balance you recorded in §10.5, unchanged |
| Level | Home → profile sheet | whatever §10.5 showed — a run may have crossed a level |
| Best score | Home → profile sheet, the song you played | `<score> · <grade>` for that song, `—` for every other row |
| Equipped skin | Customization | Pastel selected; the partner unchanged |
| Note speed | Settings | `12.0` |
| Mascot and volumes | Settings | `On`, and the volumes you recorded |
| Missions | Rewards, **after playing one more short run** | the three `(progress/target)` captions match §10.5's |

**The missions row needs that extra run, and the script says so out loud.** `/rewards` refuses without a
`RunReward` (`app/rewards.tsx`: `if (reward === null || card === null) return <RewardsRefusal />`), so
immediately after a relaunch it shows the refusal card regardless of how perfectly the missions were
saved. Play one short run — a quit leaves no card at all, so play it through or fail it — then open
Rewards and read the captions. They match §10.5's **provided the local day key has not changed**; see
the midnight row in §10.7.

### 10.7 What a failure looks like

| Symptom | What it means | What to do |
|---|---|---|
| Coins back at `10,123` after relaunch, everything at first launch, and Metro shows `save refused (…)` | The write landed but this build cannot read it — or never wrote and the file is from an older build. The reason names which: `not-json`, `not-an-object`, `unknown-version`, `bad-shape`. | Read the reason first. `unknown-version` is a bundle mismatch (wrong build on the phone); `bad-shape` is a payload written by a different build. Record it verbatim in §10.9 and re-run from §10.3. |
| Coins back at `10,123`, no refusal line, and the device had a save before this session | The read found nothing: the write genuinely never happened. | Check Metro for `save write failed`. If there is none, the store subscription is the suspect — record it, it is a real bug. |
| Coins changed but the purchase is gone, or the skin is back to Default while the coins are lower | A partial write, or a write of a **stale** payload: the debounce kept something older than the state on screen. | Record both numbers exactly. This is the class of bug the coalescing tests are about. |
| The app opens at first launch **only after a force-quit**, never after Reload | The read path works and the write path does not — a different bug from the rows above. | Record which of Reload / force-quit failed. That distinction is the whole diagnosis. |
| Missions reset but coins and everything else kept | Almost certainly midnight passed in the device's **local** day. The set is daily by design. | Confirm the time. If it is not near midnight, record it as a real failure. |
| Rewards shows the refusal card right after a relaunch | Expected. Restarting the process clears `sessionStore`'s reward slot, which is per-run, not per-save. | Play one short run, then check the captions. |

### 10.8 The wipe: Delete account, then relaunch

1. **Settings → Delete account.** Three steps: "Delete account?", then "Are you sure?", then type
   `DELETE` (the field capitalises; case and surrounding spaces are forgiven, spelling is not). The
   destructive press is disabled until the word matches.
2. Confirm. The toast reads **"Account deleted. Everything is back to first launch."** and after about
   900 ms the app returns to `/`. The screen behind the toast already shows first-launch values — a
   second confirmation, and the one the tester sees first.
3. **Force-quit Expo Go, then relaunch.** This is the half that matters: the wipe reaches the store
   immediately, but only the writer's subscription puts it on disk.
4. Verify: **`10,123`** coins, **`LV 21`**, **Default** equipped, note speed **`11.0`**, mascot **`On`**,
   every song row **`—`**, and **exactly one ticked mission** on Rewards (which refuses until you play
   once — the same rule as §10.6).

**Clear local cache must NOT wipe the save**, and checking that is cheap: **Settings → Clear local
cache**, read the toast ("Local cache cleared: the run snapshot, pending command and result card."),
then force-quit and relaunch. Coins, purchases, skin and settings must **all still be there**. A
clear-cache that returned the app to 10,123 would be the most expensive bug in that screen, which is why
`save.test.ts` pins it twice — once at the session level with a removal-recording store, once by scanning
`app/settings.tsx`'s comment-stripped live code for `SAVE_KEY`, `removeItem`, `asyncStorageStore` and
`AsyncStorage`.

One accepted, documented limitation: the delete chain waits 900 ms before `router.replace('/')`, which is
comfortably longer than the 400 ms coalescing window, so the ordinary path lands. A hard kill inside the
first 400 ms after confirming does not, and there is no flush seam from the screen to close it — a seam
would need a session singleton that `SaveHost.tsx` deliberately does not expose.

### 10.9 What to record

In the session log, one row per check, in §5.2's shape:

```
save across restart: PASS|FAIL — <the coins/level/skin/speed values, before and after>
delete wipes:        PASS|FAIL — <coins/level/skin/missions after the relaunch>
clear-cache keeps:   PASS|FAIL — <whether the profile survived a clear-cache and relaunch>
network:             LAN|tunnel
```

The `(progress/target)` captions from §10.5 and §10.6 are the only place mission persistence is visible,
so paste them as recorded rather than summarised.


---

## 11. One complete session (phase 8)

Added by phase 8 milestone 8. §§1–9 are phase 1's record and §10 is phase 7's; this section is
untouched by either.

The telemetry lives in `src/telemetry/`: `record.ts` is the document and the ring buffer,
`logSession.ts` the write policy, `store.ts` the one recorder every screen calls, `exportPayload.ts`
the pure export builder and `shareExport.ts` the one file that touches `expo-file-system` and
`expo-sharing`. `TelemetryHost.tsx` is mounted once in `app/_layout.tsx`, beside the audio and save
hosts. The document this section produces is described field by field in
`lyra/docs/telemetry-schema.md`, and `cd lyra && npm run telemetry:check` is what keeps that
description true.

Everything in the log that is a claim about *order*, *count* or *arithmetic* is already a Node test.
This section is the half no Node test can reach: **does a tester's session come off the phone as one
file that a Mac opens, with the four tasks timed and both surveys answered?**

### 11.1 What this proves, and what it does not

A pass proves: on this iPhone, in this Expo Go build, a session walked in the order below leaves one
exported JSON file whose `tasks` array holds four timings with four SEQ answers, whose `surveys` array
holds one SUS with its score, whose `runs` array holds the runs played, and whose `droppedEvents` is
`0`; and that the file AirDrops off the phone and opens on a Mac as valid JSON.

**The session was run on 2026-12-02 and is recorded in §11.9.** Every condition above held except
one: `surveys` held the four SEQ answers and **no SUS**, because the SUS route did not exist at that
head (§11.5). That row is *unmet* rather than failed — a missing screen is not a wrong score — and
§11.9 states it as the gap it was rather than leaving it to be inferred from a count of four. The
route exists now, so a future session fills that row in; this one cannot be retro-fitted.

Five things it explicitly does **not** prove:

- **That the log is a researcher's data.** It is one session on one phone. `droppedEvents: 0` says
  nothing was lost from *this* session; `record.test.ts` is what proves the cap behaves at 5 000.
- **Anything about a different phone, iOS version or Expo Go build.** One device, one build, one
  verdict, as in §1.
- **That an exported file can be read back into the app.** Nothing in this build imports an export —
  `exportPayload.ts` writes and nothing reads (§1.1 of the schema document says so plainly).
- **That the SUS is the standard instrument on the screen.** `sus.test.ts` pins the ten statements,
  the alternating polarity and the formula; this section's SUS step is a *recording* of what a person
  answered, not a proof that the arithmetic is right. It is worth doing both: a hand-computed score
  beside the phone's is the cheap cross-check §11.5 asks for.
- **Android.** Out of scope for the whole project (§1).

### 11.2 Prerequisites

1. Walk §3's checklist first — Expo Go current, same Wi-Fi, ringer off, Low Power Mode off.
2. **Auto-lock at 2 minutes or more.** This session runs several minutes of deliberate interaction,
   and a screen lock in the middle of a timed task is an interruption the timings will record.
3. **`cd lyra && npm run telemetry:check` exits 0.** It compares `docs/telemetry-schema.md` against
   the export builder in both directions: a field the code writes and the document omits, and a field
   the document names and the code does not write. A failure here means the build on the phone and
   the document in your hand describe different files, and the session would produce a file nobody
   can read against the schema. **This is a prerequisite and not an edit to §9** — §9 is phase 1's
   headless-check list and stays as it is.
4. `cd lyra && npm test` green apart from the two inherited reds named in §11.9. Metro's terminal
   visible.
5. A stopwatch, or the phone's own timer, for §11.4's first task. The timings are checked against it
   and the check is the point — see §11.9 on why an unmeasured number is worse than a missing one.

### 11.3 Establish a fresh state

The log is one `AsyncStorage` entry under `lyra.telemetry`, adopted on load: a relaunch **continues**
the same session rather than starting a new one, so a session that begins from an existing log is not
a fresh session and its `counts` are not a fresh session's counts.

**There is no in-app way to clear it.** `store.ts#reset()` forgets the *live* session and its header
records that the record's key belongs to the delete-everything chain, but `app/settings.tsx`'s
`completeDelete` calls only `resetToFirstLaunch()` and never reaches `LOG_KEY`. So the three-step
Delete account wipes the player's profile and **leaves the telemetry log behind**, and the fresh-state
recipe is a device-level one:

1. **Export first if the log holds anything you want** — once cleared it is gone, and there is no
   import route back.
2. Delete Expo Go's stored data for this project: in Expo Go's own project list, remove the project
   (swipe its card), or delete and reinstall Expo Go. Either drops everything under
   `lyra.telemetry` along with `lyra.save`.
3. Re-open the project from Metro. Note that this also returns the **player** to first launch, which
   is what §11.4's step 3 and step 4 need — a profile that already owns both skins cannot complete
   task 3.
4. Open **Settings** once and read the Test Kit panel: all four rows should read `Not started · …`.
   That is the fresh-state confirmation, and it is the panel reading the record rather than a cached
   value.

If you cannot clear it, record the session's starting `counts` from a first export and treat every
figure in §11.9 as relative to that baseline. Say so in the record block: a session with a
pre-existing log is a different measurement, not a wrong one.

### 11.4 The four tasks, in order, with the SEQ after each

The kit's order is fixed and the panel draws it: `play-a-song`, `note-speed`, `buy-and-equip`,
`find-last-score`. Each is started with *Start task* on its own row, and each raises the SEQ **by
itself** when it completes. Answer the SEQ before starting the next task — a task completed and then
killed leaves `awaiting-seq`, which the export shows rather than hides, but a session full of those
is a session whose timings are all visible and half its questions not.

1. **`play-a-song`.** Press *Start task* on the first row. Note the clock. **Song Select → any song →
   play it to the end** (or fail it — a failed run reaches Results too). When Results appears the SEQ
   rises over it. Answer it, and record the elapsed time the panel shows against your stopwatch.
   **`quit` does not complete this task**, and it leaves **no run record** either:
   `endSession(state, 'quit')` returns `result: null`, so neither a `run` event nor a `runs` entry is
   written — the timer simply keeps running. The 2026-12-02 session shows it: a run started and then
   quit from the pause menu (§11.9) added nothing to `runs`.
2. **`note-speed`.** *Start task* on the second row. **Settings → Note Speed → press `+` until it
   reads `12.0`** — ten presses from `11.0`. The SEQ rises as the value lands. Overshooting and
   stepping back is fine: it is the value that completes the task, not the direction.
3. **`buy-and-equip`.** *Start task* on the third row. **Shop → any skin → buy it**, then
   **Customization → that skin → equip**. Both halves must be *accepted*: a purchase refused as
   `already-owned`, `insufficient` or `sold-out` does **not** complete the task, and the panel keeps
   the instruction showing. If the profile already owns both purchasable skins, §11.3's fresh state
   is the fix rather than a second attempt.
4. **`find-last-score`.** *Start task* on the fourth row. **Home → the level button (the profile
   sheet)** and read the score of your last play. The tap completes it, and it needs a run in the
   session — step 1 supplies one.

After the fourth SEQ, the panel's timings list should show four entries and its rows should read
`Answered · …` rather than `Awaiting SEQ · …`.

### 11.5 The SUS

**At the 2026-12-02 session this step could not be completed, and the gap was milestone 6's.** *(That
gap is closed — `app/sus.tsx` exists now; see the note at the end of this section. What follows is the
record of what that session actually saw, left as it was observed.)* The Test Kit panel's
SUS entry pill calls `router.push('/sus')` (`src/ui/TestKitPanel.tsx`), and **`app/sus.tsx` did not
exist** — milestone 6's commit landed `src/telemetry/sus.ts` and `sus.test.ts`, the instrument and its
formula, and not the screen. So the press was dead and there was no way to answer the ten items on the
phone.

**The 2026-12-02 session pressed it, and this is what happened** — the press and its result are both
in the exported log, so the gap is an observation rather than an inference from the tree:

- `events[166]` (zero-based) is a `tap` with `control: "pill"`, `label: "SUS questionnaire"`,
  `screen: "/settings"`, at `atMs` `48407904.71225`.
- The **next** event is a `screenView` of `pathname: "/"` at `atMs` `48409801.399041` — 1 896.686791 ms
  later. The tester reports that the screen said **the page could not be found**.
- There is **no `/sus` among the file's 36 `screenView` entries**, and no `survey` event with
  `surveyKind: "sus"` anywhere in it.
- Getting back needed the *Tap to start* front door: a `tap` at `48412069.045416`, then a `screenView`
  of `/home`. So the tester did not land on the SUS screen and stay there; they were returned to a
  screen the log calls `/` and had to re-enter the app from the start.

What that makes unavailable, precisely:

- `surveys` cannot contain a `sus` entry from a phone session. This session's `surveys` has four
  entries, all `seq`.
- The SUS row of §11.7's check table is **unmet, not failed** — a missing screen is not a wrong score.
- The SUS's own arithmetic is *not* unproven by this: `sus.test.ts` pins the formula against the
  per-item sweep that catches a reversed parity rule, and §11.5's hand-check is redundant with it.
  What is unproven is that a screen exists — and now, additionally, that the panel's press leads
  anywhere.
- One thing it does show: the **telemetry around the failure is sound**. The dead press is logged with
  its screen and its control, and the navigation that followed is logged as its own view. A researcher
  reading this file can see that the SUS was attempted and never offered, which is exactly the kind of
  UI error the log exists to record.

When `app/sus.tsx` lands, the step is: **Settings → the Test Kit panel → the SUS pill**, answer all
ten items (the submit is gated on completeness), submit, and record the score the screen shows beside
one computed by hand from the answers. Hand-scoring is 1 point per `point − 1` on items 1, 3, 5, 7, 9
and `5 − point` on 2, 4, 6, 8, 10, summed and × 2.5.

**The route has since landed, and this paragraph is where the gap closes.** `app/sus.tsx` now exists;
the step is written as a step in §13.14 and the dead press above stays recorded as what the
2026-12-02 session saw. What that session's file cannot tell a reader is whether the press works
*now*, so the row is **still owed a device pass** — §13.18's `SUS (/sus)` row reads
`NOT MEASURED`, not `PASS`.

Two corrections to the paragraph this one replaces, both of which would have sent the next reader
down a wrong path:

- **The screen does *not* need a `<Stack.Screen>` entry.** That claim was wrong. `app/_layout.tsx`
  declares only the routes that need options of their own — `index`'s fade, `game`'s locked gesture
  and the three `transparentModal`s — and `/settings`, `/shop`, `/home`, `/select`, `/results` and
  `/rewards` are all undeclared and all reachable. A file route is a route whether or not the layout
  names it; it simply takes `screenOptions`' default `slide_from_right`. Adding a registration would
  also have broken `telemetryScreens.test.ts`'s exact five-name assertion, so obeying the old wording
  would have turned one missing screen into two failing tests.
- **"Add the file" was never the whole fix.** The push and the route had no test tying them
  together, which is *why* a whole phase shipped with a dead button. `src/ui/susScreen.test.ts` now
  resolves every literal `router.push`/`replace` target in `app/`, `src/ui/` and `src/telemetry/`
  against the route files on disk, so the next screen somebody links to and forgets to write fails
  the suite on the day it lands.

### 11.6 The export

1. **Settings → Export session data.** One press. The iOS share sheet appears over the app.
2. **AirDrop the file to a Mac** (or mail it to yourself). Record the filename exactly — it is
   `lyra-<sessionId>-<YYYYMMDD-HHmmss>.json`, and the timestamp is **UTC**.
3. Open it on the Mac. It must parse as JSON and its first keys must be `exportSchemaVersion`,
   `exportedAtMs`, `device`, `app`, `session`, `events`, `tasks`, `surveys`, `runs`, `droppedEvents`,
   `counts` — the eleven in §2 of `telemetry-schema.md`.

The toast prints `<fileName> — <characters> chars, <itemCount> events`, and the `itemCount` is
`counts.events` from the file you are about to open. Write both down; they are the two easiest
numbers to check and the two that reveal a truncated write fastest.

### 11.7 What to check in the file

Open `telemetry-schema.md` beside it. Each row is checkable without the phone.

| What to check | Where in the file | Expected |
|---|---|---|
| Four task timings | `tasks` | four entries, ids `play-a-song`, `note-speed`, `buy-and-equip`, `find-last-score`, each with `elapsedMs` and `outcome: "answered"` |
| The first task's timing is real | `tasks[0].elapsedMs` | within a second of the stopwatch from §11.4 step 1 |
| Four SEQ answers | `surveys`, filtered `surveyKind: "seq"` | four entries, one per task id, each `answer` 1–7 |
| One SUS with its score | `surveys`, filtered `surveyKind: "sus"` | **one entry** — the questionnaire is built, so its absence is now a finding rather than the §11.5 gap; ten `answers`, a `raw` 0–40 and `score === raw * 2.5` |
| The runs played | `runs` | one entry per finished run, `judgementCounts` summing to `noteCount` |
| Nothing was lost | `droppedEvents` | `0` |
| Nothing was truncated | `counts` against the arrays | `counts.events === events.length`, and the same for `tasks`, `surveys`, `runs` |
| The log is real | `events`, filtered by `kind` | `screenView` entries with plausible monotonic `atMs`, `tap` entries with the right `screen`, and a `survey` event for every `surveys` entry |
| The refusals are distinguishable | `events`, filtered `kind: "tap"` | accepted taps have **no `refusal` key**; a refused purchase has one of the six |
| The clocks agree | `session.startedAtMs`, `exportedAtMs`, `tasks[].elapsedWallMs` | the wall span is plausible for the session; `elapsedWallMs` exceeding `elapsedMs` means the app was suspended mid-task, which is a fact to record rather than a failure |
| The file knows what it ran on | `device`, `app` | `modelName` names your phone; `isDevice` is `true` |

### 11.8 What a failure looks like

| Symptom | What it means | What to do |
|---|---|---|
| *Start task* does nothing, or the panel says `Timings load with the recording…` for ever | The record never loaded — `TelemetryHost`'s read is failing, or there is no session. | Metro's terminal is the first read; a `parseRecord` refusal prints a reason (`not-json`, `not-an-object`, `unknown-version`, `bad-shape`). Record the reason verbatim. |
| A task's row reads the instruction after the action that should complete it | The completing event did not match the predicate. Task 3 is the usual one: a refusal (`already-owned`) is not an acceptance. | Check the action was *accepted* before assuming a bug. If it was, record which task and what the screen did, and check the event is in the export with the right `control`. |
| The SEQ appears twice, or over the wrong screen | Should be impossible: the `presented` mark is set before the push. | Record it as a real failure with the screen behind the modal. |
| The SUS pill returns you to `/` with *the page could not be found* | That file does not exist — Expo Router resolves the push to its unmatched-route screen. **Not** a missing `<Stack.Screen>`: a file route needs no registration, and `/settings`, `/shop`, `/home`, `/select`, `/results` and `/rewards` are all undeclared and reachable. This is the 2026-12-02 session's failure (§11.5), and `app/sus.tsx` now exists. | A real regression now. Record the `atMs` of the press and of the `/` view that follows, and check `app/sus.tsx` is present in the build the phone is running — Metro caches a stale tree. |
| The SEQ never appears after a completion | The host's push and the screen's own navigation raced (`app/game.tsx` replaces to `/results` in the same effect body). | The task's entry will read `awaiting-seq`. Record whether the push happened on a later navigation. |
| The share sheet does not appear, and the toast names a reason | `shareExport.ts` returns three distinct reasons: `unavailable` (a simulator — not a device failure), `write-failed` (nothing on disk), `share-failed` (the file exists; a retry can work). | Record the reason word for word. `write-failed` is the one worth investigating; `share-failed` is worth one retry first. |
| The file will not parse on the Mac, or `counts.events` exceeds `events.length` | A truncated write — the read of the file raced the write. | Record it. `shareExport.ts` awaits `file.write` precisely to prevent this, so a truncation here is a real bug rather than a timing accident. |
| `droppedEvents` is not `0` | The session exceeded 5 000 events. A four-task session does not; several long Expert runs in one log might. | Not a failure of the session — expand the log's history in the record block and treat the beginning of the session as unavailable. |
| Four timings, but one `outcome: "awaiting-seq"` | A SEQ was not answered. | Expected if the modal was dismissed on purpose; record which task, and note that the file shows the question rather than hiding it. |

### 11.9 What was recorded

**The session ran on 2026-12-02.** Every figure below is read out of the exported file
`lyra-mx622p3g-u7fb-20261202-114430.json` and is quoted verbatim, to the digit the file carries. Two
things are **not** measurements and are labelled as such: the stopwatch cross-check, which nobody
supplied a reading for, and the SUS, which could not be administered (§11.5).

```
session run on:        2026-12-02, iPhone 13 (iPhone14,5) / iOS 27.2.1 (24B156),
                       Expo Go 1017894, SDK 58.0.0, executionEnvironment "storeClient", isDevice true
export file:           lyra-mx622p3g-u7fb-20261202-114430.json  (28151 chars, 173 events)
                       — the filename's 20261202-114430 is exportedAtMs 1796211870901 in UTC,
                         so the name and the document agree to the second
task play-a-song:      56361.71645899862 ms  elapsedWallMs 56361 — SEQ 7
                       — stopwatch: NOT TAKEN (see below)
task note-speed:       7913.7768330052495 ms  elapsedWallMs 7913  — SEQ 7
task buy-and-equip:    16002.4782499969 ms    elapsedWallMs 16003 — SEQ 7
task find-last-score:  2166.4034999981523 ms  elapsedWallMs 2166  — SEQ 7
SUS:                   NOT ADMINISTERED — the press resolved to a "page could not be found"
                       screen, no /sus view and no sus entry in the file (§11.5)
runs in the file:      1 — pixel-heart/easy, grade B, stamp clear, score 801600,
                       accuracy 0.9146666666666666, 57/16/1/0/1, maxCombo 64, noteCount 75, coins 30
droppedEvents:         0
counts:                events 173 / tasks 4 / surveys 4 / runs 1
parses as JSON:        PASS — 28151 chars, eleven top-level keys in §2's order
                       (exportSchemaVersion … counts). Verified against §3 on a Mac by the turn
                       that wrote this record; whether the tester opened it there is not recorded,
                       so this row is about the file rather than about §11.6's step 3.
```

The panel's timing text is `(entry.elapsedMs / 1000).toFixed(1)`
(`TestKitPanel.tsx#elapsedText`), so the panel showed `56.4`, `7.9`, `16.0` and `2.2` seconds for those
four numbers. Those are **derived from the file, not read off the screen by the tester** — the panel is
a pure function of `elapsedMs`, so the derivation is exact, but it is a derivation and is labelled as
one. A reader who wants the screen's own word has to be shown the screen.

**The stopwatch row of §11.7 is unmet, and it is the one row this record cannot answer.** No stopwatch
reading was supplied with the file, so no cross-check against an independent clock was made. That row
is not "passed by the panel agreeing with itself" — the file and the panel are one source, and the
whole point of the stopwatch is a second one. It needs a re-run with a timer running, or it stays an
honest gap.

### The seven pass conditions of §11.1, against the file

| Condition | Result | Evidence |
|---|---|---|
| Four timed tasks | **PASS** | `tasks` has four entries, ids in the kit's order, every one `outcome: "answered"`, `clockWentBackwards: false`. |
| Four SEQ answers | **PASS** | Four `surveys` entries, all `surveyKind: "seq"`, one per task id, each `answer: 7` (SEQ's `Very easy` — higher is easier). |
| One SUS with its score | **UNMET** | No `sus` entry; §11.5 records the bounce and the events around it. |
| The runs played | **PASS** | One `runs` entry; its `judgementCounts` sum to 75, which equals its `noteCount`. |
| `droppedEvents` is 0 | **PASS** | `0`, against a cap of 5 000 and 173 events held. |
| `counts` equals the arrays | **PASS** | `counts.events` 173 = `events.length`; `tasks` 4, `surveys` 4, `runs` 1 likewise. |
| Opens on a Mac as JSON | **PASS (by this record, not by a tester)** | Parsed without error; eleven keys in the documented order; the filename's timestamp matches `exportedAtMs`. That the file left the phone is shown by it arriving on a Mac; that a *tester* opened it there is not recorded. |

Two further rows from §11.7, which are not in the pass list but are worth the space:

- **The refusals are half-observed.** Every one of the 39 `tap` events has **no** `refusal` key, so
  accepted taps are distinguishable as designed. But no refused press was exercised — the one purchase
  (`Pip`, `control: "purchase"`, 10,000 coins) was **accepted** — so the six-word refusal vocabulary
  was never seen in a real file. The half that was testable passed; the other half was not tested.
- **The clocks agree.** `elapsedWallMs` and `elapsedMs` differ by less than 1 ms on all four tasks
  (56361 vs 56361.716…, 7913 vs 7913.776…, 16003 vs 16002.478…, 2166 vs 2166.403…), which is the
  integer-wall-clock-versus-float-monotonic rounding rather than a suspension. **No task was
  interrupted**, so §4.1's sleep case is still untested on a device.

### What the file taught us that the instructions did not say

Four observations, each verifiable in the file rather than asserted by the tester.

**1. Quitting a run writes no `runs` entry and no `run` event.** Between the first task's SEQ and
task 2 there is a second attempt: `/rewards` → `/select` → `/game` → `/pause` → `/game` → `/select`.
It judged nothing and left no `run` event and no `runs` entry — `endSession(state, 'quit')` returns
`result: null` by rule. §11.4's step 1 previously said a quit "writes a run record"; that was wrong and
is corrected there.

**2. The dead SUS press is fully legible in the log.** A `tap` labelled `SUS questionnaire`, then a
`screenView` of `/` 1 896.686791 ms later. §11.5 records the sequence. This is the strongest evidence
that the instrumentation is doing its job: the UI error is *in the data*, not only in a tester's note.

**3. The earliest `wallMs` precedes `session.startedAtMs` by 68 ms.** The file's first event is stamped
`wallMs` 1796211709256; `session.startedAtMs` is 1796211709324. That is not a clock stepping backwards
— it is `store.ts`'s "first view is not lost" seam: the screen view is stamped when the route is
reached, held, and replayed after the read resolves, while `startedAtMs` is the wall reading taken
inside `load()` **after** `storage.getItem` returns. A reader taking `[startedAtMs, exportedAtMs]` as
the session's bounds therefore clips its own first event. Use `min(events[].wallMs)` if the true
earliest instant matters; `startedAtMs` is the moment the record was minted. `telemetry-schema.md`
§9.3 says this too.

**4. `atMs` began at 48 259 729.543083, not near zero — because the monotonic clock is
boot-relative, not process-relative.** `store.ts` says `performance.now()` "restarts at zero in each
process" (its header, and the field comment at `store.ts:173`), and `telemetry-schema.md` inherited
that. The measurement disagrees with it: 48 259 729.543 ms is 13.4 hours, which for a process started
from Expo Go minutes earlier is not a plausible process age.

**The shipped React Native source settles which is right.** `performance.now()` resolves through
`NativePerformance::now()`, whose comment is explicit:

```
// This is not spec-compliant, as this is the duration from system boot to
// now, instead of from app startup to now.
```

(`node_modules/react-native/ReactCommon/react/nativemodule/webperformance/NativePerformance.cpp:145`.)
That in turn resolves to `std::chrono::steady_clock` — `mach_absolute_time` on Apple platforms
(`ReactCommon/react/timing/primitives.h`) — which is time since **boot**.

So the inherited sentence is wrong in its consequence, and the consequence matters for a researcher:
**a relaunch does not raise `clockWentBackwards`** and does not zero a task's `elapsedMs`; a **device
reboot** does. `store.ts`'s comments are left as they are here — correcting a source comment is not
this milestone's file list — and are named as follow-up work in the report rather than silently
absorbed. `telemetry-schema.md` §3.1 and §4.1 carry the corrected reading with its evidence.

This session still did not observe either seam: it had no relaunch and no reboot. What changed is that
the *expected* behaviour is now derived from the library rather than assumed, and the observation that
would confirm it on a device — start task 1, force-quit, relaunch, finish task 1 — belongs to a future
pass.

**The fresh state of §11.3 was real, and three things in the file say so.** `session.startedAtMs` is
1796211709324 and the first event's `wallMs` is 1796211709256 — 68 ms earlier and in the same second,
so the record was minted at this launch rather than adopted from a previous one (a stored log would
carry that launch's `startedAtMs`, hours or days earlier). The first event is a `screenView` of `/`,
the front door. And the one purchase was **accepted** rather than refused `already-owned`, which a
profile that already owned `Pip` would not have produced. The panel's own wording before the first
task was pressed is **not** in the export, so that half of §11.3's confirmation is the tester's word
rather than the file's, and is not claimed here.

### What this leaves open

- **The SUS screen did not exist** at that head (§11.5), so "one complete session" was complete in
  everything the shipped build could do and short exactly one survey. The screen exists now; what is
  still owed is a device pass over it, not code.
- **No stopwatch cross-check**, so the timings are internally consistent and externally unverified.
- **`npm test` carries two reds that are not this phase's**: `src/telemetry/sus.ts` imports nothing,
  which fails `telemetryScreens.test.ts`'s "every non-test `.ts` in `src/telemetry/` has at least one
  import specifier" scan; and `src/state/cosmetics.test.ts` asserts `SKIN_IDS` is the two it was, which
  phase 7 widened to four. Neither is phase 8's and neither is fixed here.
- **The exported file is deliberately not committed.** It is one tester's session and it belongs beside
  this record, not inside the repository; `lyra-*.json` is ignored at the root so it cannot be added by
  accident. The figures above are the part that is meant to be kept.

Three rules for filling the block in, each of which still stands for a future session:

- **Verbatim, not rounded.** `56361.71645899862` rather than "about 56 seconds". A rounded timing
  cannot be compared against a second session's.
- **Never invented.** A plausible number in this block is the single most damaging thing this section
  can produce, because nothing downstream can tell it from a measured one. `NOT ADMINISTERED` beside a
  blank is a fact; a guess is a lie with a date on it.
- **The SUS line was a gap until `app/sus.tsx` existed** — and that is no longer the condition, so a
  future session fills it in from the screen's own score and a hand calculation, not from
  `sus.test.ts`'s fixtures, which are a proof of the formula and not a recording of anybody's answers.

---

## 12. Performance (phase 9)

Added by phase 9 milestone 9. §§1–9 are phase 1's record, §10 is phase 7's and §11 is phase 8's;
this section is untouched by any of them, and it renumbers nothing — §13, the full playthrough, is
phase 9 milestone 10's and comes after this one.

This section is the device half of "performance on-device". Its other half is
`src/render/effects/budget.ts` and `src/render/effects/budget.test.ts`, which bound what the effects
layer is allowed to cost and prove the bound against the sixteen committed charts. Neither half can
do the other's job: a test can count the nodes the layer mounts, and only a phone can say what they
cost in milliseconds.

### 12.1 What this proves, and what it does not

A **pass** means: on the iPhone named in §12.4, through Expo Go with Metro attached, playing
`neon-skyline` on `expert` and then `overclock` on `expert` to the end, the diagnostics overlay's
`frame rate` row stayed at or above the number recorded there through the three break sections — the
moment the effects layer carries the most live nodes — and the same held for the second chart.

Five things it explicitly does **not** prove.

- **It is not a release-build number.** The figure is read from an **Expo Go** run with **Metro
  attached**. A debug JS bundle with a packager watching the filesystem is slower than a release
  build, so the recorded number is a floor rather than a typical: a release build would be at or
  above it. It is a number for *this* configuration and nothing else.
- **It is not the game's frame rate.** `DevOverlay.tsx`'s own header says the overlay re-renders at
  4 Hz and that "the frame rate is therefore **the rate with this overlay open**, not the game's
  rate" — the panel perturbs what it measures. The procedure below opens it because it is the only
  instrument the build has; the caveat travels with the number.
- **It does not prove a frame rate for the effects.** The budget's 145 drawable shapes is a node
  count, and a node count is not a frame time. §12.5 says what the measurement's subject is; it does
  not claim the subject is 60 fps because it is 145 shapes.
- **It is not a comparison against effects-off.** §12.5 explains why no such comparison can be made
  in this build.
- **There is no Android figure.** Out of scope for the whole project (§1).

### 12.2 Prerequisites

1. Walk §3's checklist first — Expo Go current, the phone on the same Wi-Fi as Metro, ringer off,
   **Low Power Mode off**. Low Power Mode throttles the GPU and would make the measurement a
   measurement of the battery saver.
2. **Auto-lock at 2 minutes or more.** An expert run of either chart is around two minutes, and a
   screen lock mid-run is both an interruption and a stall that the run has to recover from.
3. **`cd lyra && npm run charts:check` exits 0.** The budget is derived from these charts, so a
   chart that fails its own validator has a note count nobody has vouched for. This is a
   prerequisite and **not** an edit to §9 — §9 is phase 1's headless-check list and stays as it is.
4. **`cd lyra && npx tsx --test src/render/effects/budget.test.ts` green.** It recomputes the
   chart peak, asserts the slot count is the derivation at that peak, and prints the 145 in its
   assertion messages if you want the number confirmed before you go looking for it on a phone.
5. **`cd lyra && npm test` green** apart from the inherited reds named in §11.9.
6. Metro's terminal visible on the same screen, so a reload during the session is noticed rather
   than discovered afterwards. A reload resets the frame counter the overlay is reading.

### 12.3 Procedure

The two charts are the two heaviest shipped ones by note count — `overclock/expert` at 207 notes and
`neon-skyline/expert` at 199 — and both carry three break sections, so both give the layer its
heaviest node moment (a break's burst is the largest ring in the set, `BURST_RING_FRACTION` of a
170 px rim).

1. **Launch the run.** Song Select → Neon Skyline → **Expert** → play. Do not open the overlay yet:
   opening it changes the render load, and the first read should be from a run already in progress.
2. **Open the overlay after the first section**, by **long-pressing the pause button** in the HUD
   (`Hud.tsx`'s `DIAGNOSTICS_LONG_PRESS_MS`; the button tints while the overlay is open). Do not
   release over the pause menu — the long press is the overlay's gesture, and a press it registers
   as a long press is suppressed so the menu does not open as well.
3. **Read two rows, not one.** `frame rate` is the derived figure and `frames` is the raw count the
   worklet accumulated; a frame rate with no count beside it cannot be told from a stale panel. Note
   both, and note the run's position when you read them.
4. **Read the `clock sync · picture vs audio` panel on the same visit.** Three rows matter and they
   are read together: `renderer lead` is the signed gap between what is drawn and what is judged
   (positive means the notes are drawn *ahead* of the audio — the direction that makes a note look
   hittable and refuse to be hit), `peak lead` is the worst of it this session, and `correction` with
   `moves` is what the reconciliation did about it. The reading is in `docs/gameplay-tuning.md` §7.7:
   a peak well over `CLOCK_SYNC_TOLERANCE_MS` with zero moves is the one combination that means the
   fix did not engage on this device, and it is the number to record rather than ignore.
5. **Play through all three break sections with the overlay open**, and read the `frame rate` row
   after the third. This is the heaviest stretch: a break's burst draws the largest ring, and the
   star path is expanding at the same time.
6. **Pause, and read the panel once more** before quitting. A paused run freezes `songTime`, so the
   panel is still and the read is unhurried — which is the read most likely to be accurate.
7. **Repeat steps 1–6 on Overclock / Expert.** Two charts, because one chart's frame rate is a fact
   about one chart.
8. **Fill §12.4 with what the panel said**, verbatim and unrounded, and note the date.

If the overlay shows a rate that falls below the pass condition through a break section, the first
thing to establish is whether the run itself stuttered — the `late input` row and the clock table in
the same panel distinguish a render problem from a judge problem, and only the first is this
section's.

### 12.4 The recording

**Every cell below is `NOT MEASURED`.** This milestone was written and built without a phone in the
room, on 2026-12-02, so the figures below are the section's shape and not its contents. Nothing here
is inferred from another build, another device or another phase's numbers, and a fill-in that is
guessed rather than read would be indistinguishable from a measurement to every reader downstream —
the rule §11 states at its close, applied here.

| Field | `neon-skyline` / expert | `overclock` / expert |
| --- | --- | --- |
| Device | NOT MEASURED — device session required | NOT MEASURED — device session required |
| iOS version | NOT MEASURED — device session required | NOT MEASURED — device session required |
| Expo Go version | NOT MEASURED — device session required | NOT MEASURED — device session required |
| Metro attached | NOT MEASURED — device session required | NOT MEASURED — device session required |
| Date | NOT MEASURED — device session required | NOT MEASURED — device session required |
| `frame rate` mid-run | NOT MEASURED — device session required | NOT MEASURED — device session required |
| `frame rate` through the third break | NOT MEASURED — device session required | NOT MEASURED — device session required |
| `frames` counter at that read | NOT MEASURED — device session required | NOT MEASURED — device session required |
| `peak lead` (clock sync, §12.3 step 4) | NOT MEASURED — device session required | NOT MEASURED — device session required |
| `correction` / `moves` at that read | NOT MEASURED — device session required | NOT MEASURED — device session required |
| Overlay open for the read | NOT MEASURED — device session required | NOT MEASURED — device session required |

Three rules for filling it in, each of which still stands for a future session:

- **Verbatim, not rounded.** The panel's `frame rate` row is already rounded to one decimal; copy what
  it says, and copy the `frames` count exactly. A rounded pair cannot be compared against a second
  session's.
- **Never invented.** A plausible number in this table is the most damaging thing this section can
  produce. `NOT MEASURED — device session required` beside a blank is a fact; a guess is a lie with a
  date on it.
- **State the configuration, not just the number.** An Expo Go figure on a phone in Low Power Mode
  with the packager attached is a different measurement from a release build's, and a table that
  records only the fps hides which one it was.

### 12.5 The two things this measurement cannot compare, and the budget it measures

**The effects-off A/B is unavailable.** The plan asks for the same chart with effects disabled. There
is **no effects toggle in `src/state/settings.ts`**: the settings that exist are Note Speed, Offset,
Background Brightness, Tap Sounds, Mascot, the two volumes and Haptics, and none of them turn the
bursts or the supernova off. So this section says the comparison **was not made** rather than
describing one, and the honest options are named here rather than taken: a dev-only effects switch is
new surface that this milestone does not own, and a comparison against a pre-milestone-2 commit would
be two builds with different effect sets and no toggle between them, which is the same measurement
with a different explanation. If a later phase adds the toggle, this is the paragraph it replaces.

**The frame rate has a subject, and it is a node count.** `effectDrawableCount()` in
`src/render/effects/budget.ts` says the layer always mounts **145 drawable shapes** —
`EFFECT_BUDGET.burstSlots` (24) × `drawablesPerBurst` (1 ring + `BURST_SPARKS` 5 sparks = 6), plus
one break-star path — live bursts or not, because a fixed child count is what keeps React's hook
order static. The overlay's figure is the cost of those shapes plus the notes, the playfield and the
HUD. That is what makes it a number about something: without the 145 a frame rate is a number about
nothing in particular, and without a frame rate the 145 is a guess about milliseconds.

`budget.test.ts` is what keeps both halves true — it recomputes the chart peak, asserts the slot
count is the derivation at that peak, asserts the chart validator's own `maxConcurrent` is **1**
everywhere (a different question: sustained hold overlap, not burst concurrency, and a budget of 2
derived from it would drop most of the feedback a player earned), and asserts this section states
the 145. It deliberately does **not** assert a frame rate: a test that demanded one would be pressure
to invent it.

---

## 13. The full playthrough (phase 9)

Added by phase 9 milestone 10. §§1–9 are phase 1's record, §10 is phase 7's, §11 is phase 8's and §12 is
phase 9's performance measurement; this section is untouched by any of them and it renumbers nothing.

This is the phase's closing deliverable: **every flow, every route, in order, with a pass condition and a
next step for each failure**, run once on the phone and recorded in §13.18. A pass here means a tester
walked the whole build in the order below and every flow's condition held; a row that did not is a finding
with a name, not a gap in the script.

The section is checked for completeness by `src/ui/deviceQa.test.ts`, and §13.20 says exactly what that
scan can and cannot prove. Read those two paragraphs together before treating a green suite as a walked
session: the scan proves the *script* is complete, and only a person with a phone proves the *build* is.

### 13.1 What this proves, and what it does not

A **pass** means: on the iPhone named in §13.18, through Expo Go with Metro attached, landscape, a tester
followed §13.4 to §13.16 in order and every pass condition in them held — every route in `app/` was
reached, the four songs and four difficulties were all playable, the four edge cases the description names
were provoked on purpose, and the recording block in §13.18 carries a figure or a stated absence for every
row.

**The playthrough itself has not been run at this head.** This section was written and built on 2026-12-02
without a phone in the room, exactly as §12 was, so every cell in §13.18 reads `NOT MEASURED — device
session required`. That is a **stated absence rather than a measurement**, and it is the same choice §12.4
made one milestone earlier: a plausible-looking grade or timing in that block would be indistinguishable
from a real one to every reader downstream, which is the single most damaging thing this document could
produce (§11's closing rules, and §12.4's three).

Three things this build does **not** have, and §13 walks all three anyway. This is the awkward part of the
section and it is stated here rather than discovered by a tester:

- **Gameplay fires the five haptics — and the cues have never been felt in a run (phase 9, milestone 6).**
  `src/feedback/haptics.ts` now exists and `app/game.tsx` fires the §3.6 map through it. §13.7's haptics
  step is still written as a step and is still **unrun**: this section was written without a phone, and Low
  Power Mode makes all five cues silent without rejecting, so the step records the phone's Low Power state
  beside its verdict. §4's haptics row and §5.2's qualified `pass` remain the record of what a probe felt.

  **The bug-fix pass added instrumentation rather than a guess.** A player reported the cues are never felt
  in the app even with the setting on, having felt them in the spike. The wiring reads correct end to end —
  `fireCue` gates on `shouldFireHaptic`, which is a strict `=== true`, `settings.ts` defaults `haptics: true`,
  and the judgement effect fires the note cue — so nothing was changed on the strength of a hunch. Instead
  the long-press diagnostics overlay gained a **haptics panel** with three independent counts:

  | Row | Meaning | What a non-zero value points at |
  |---|---|---|
  | `gated` | the toggle refused the cue | the save — a `haptics` value that is not literally `true` |
  | `fired` | the cue reached `fireHaptic` | the device, the audio session or Low Power Mode, not the route |
  | `failed` | the native call threw or rejected | the same `console.warn` line, made visible |

  Read them together with a finger on the phone: `gated > 0` with the Settings row reading On is a
  save-parsing problem; `fired > 0` with nothing felt is the device or the audio session. Neither counter is
  a sensation — nothing in JS can know whether a phone hummed, which is why no arithmetic combines them.

  One candidate cause was checked and **ruled out rather than patched**: `parseSettings` refuses the whole
  save when a settings key is missing or the wrong type, so a save written before the Haptics row existed
  would be dropped wholesale and the toggle would fall back to its default. The `haptics` key and
  `SAVE_SCHEMA_VERSION` both landed in the same commit (`4cbc06c`, phase 6 milestone 2), so no save this
  build can read predates the key. That removes it as an explanation for this report; it remains a real
  forward-compatibility risk for the next settings row, and it is named here rather than silently relied on.
- **A backgrounded run now pauses — and the pause has never been observed (milestone 7).**
  `src/game/interruptions.ts` exists, `app/game.tsx` listens to `AppState` and pauses through the same
  `pauseRun`, and `/pause` carries a named reason (`pause-reason`) drawn from the snapshot. That closes
  §12's monotone-`songTime` hazard by construction, but it is **unrun**: §13.16's backgrounding and
  interruption steps are still the first evidence anyone will have, and they now assert the pause rather
  than record a hazard.
- **The accessibility audit exists — its second half does not (milestone 8).**
  `src/ui/accessibilityAudit.test.ts` now exists: it lexes every `.tsx` under `app/` and `src/`, and fails
  the build on a `<Pressable>` without a role, without a non-empty name, or without a state where the
  component dims or selects it. What it proves is that **names and states exist**; it cannot prove they are
  *helpful*, and a control labelled `button` passes it. §13.16's VoiceOver step is therefore still the only
  evidence about whether the words are any good, and it remains **unmet** — §13.1's last bullet says what
  one pass on one flow is worth.

Two more inherited absences ride along, both with precedent in this document: the SUS questionnaire was
**unreachable for a whole phase** and is now built — `app/sus.tsx` exists at this commit, so §13.14 walks it
as a real step rather than recording a dead press, though §11.5's bounce is what the 2026-12-02 session
actually saw and §13.18's `SUS (/sus)` row is still **not measured**; and **the frame rate is not restated
here** — §12 owns it (§13.18 says why).

Five things this section explicitly does **not** prove:

- **That the build is correct.** It proves a script was followed and lists what happened. Whether a
  judgement *should* have been a Great is §10's and `docs/gameplay-tuning.md`'s question, and phase 4's owed
  rung stays owed (`npm run doc:check` is red at this head and this milestone must not "fix" it).
- **Anything about a different phone, iOS version or Expo Go build.** One device, one build, one verdict, as
  in §1. **No Android** — out of scope for the whole project.
- **A release build.** Expo Go with Metro attached, the same configuration and the same caveat as §12.
- **That the frame rate in §12 was reached again.** §12's figure stands on its own run; this section cites
  it and adds nothing, because two places holding one measurement will eventually disagree.
- **That a screen-reader user can play the game.** §13.16 asks for VoiceOver on one flow. Milestone 8's
  audit proves that every control has a name and, where it can be dimmed, a state — not that either is
  useful. The listening pass is the evidence for that, and it is one flow rather than a product claim.

### 13.2 Prerequisites

1. **Walk §3's checklist first** — Expo Go current, the phone on the same Wi-Fi as Metro, ringer switch off,
   **Low Power Mode off**, auto-lock at 2 minutes or more, brightness up. Every item costs a session if it
   is skipped, and §3 states each one's reason; it is not re-derived here.
2. **Low Power Mode off matters twice in this walk**, and §13.7's haptics step repeats it: Low Power Mode
   makes every haptic a no-op, and a failed haptics row caused by a battery setting is a false finding about
   the code (the phase plan's risk 7).
3. **`cd lyra && npm test` green**, apart from the reds already named in §11.9 — the two that were this
   phase's were cleared by phase 9 milestone 1, so a new red here is a real one and the walk should not
   start on it.
4. **`cd lyra && npx tsx --test src/ui/deviceQa.test.ts` green.** This is the scan §13.20 describes. It
   passing does not mean the walk happened; it means the walk you are holding is complete.
5. **A fresh state, by §11.3's device-level recipe.** There is still no in-app way to clear the telemetry
   log, and the delete chain does not reach it. Two things follow, and both are load-bearing for the walk:
   a fresh state returns the **profile** to first launch — 10,123 coins, `default` + `primary` owned,
   `mascot` equipped (`src/state/profile.ts#INITIAL_COINS`, `src/state/cosmetics.ts`) — which is exactly the
   state §13.12's refusals need; and it makes §13.11's Rewards figures a first-run's rather than a
   continuation's.
6. **Metro's terminal visible**, so a reload is noticed rather than discovered afterwards. A reload mid-run
   resets the frame counter and loses the run's diagnostics, and a playthrough that reloaded three times is a
   playthrough with three sessions in its log.
7. **A stopwatch or the phone's timer**, for §13.7's breakdown and §13.18's timings. §11.4's stopwatch row
   went unmet for the want of one, and a timing with no second clock behind it is a number the panel
   reported about itself.

### 13.3 The order of the walk, and why it is this order

The order is not cosmetic; each block depends on the state the one before it leaves behind.

**Menus before gameplay**, because a Settings change has to be visible in a run that comes *after* it. The
settings read-once rule (`wireframe-mapping.md`, decision 6) means a mid-run change does nothing until the
next run, so Note Speed, Offset, Brightness, Tap Sounds and SFX Volume are all walked in §13.13 and observed
in §13.7 and §13.8. The same rule has a tester-facing consequence worth knowing before you meet it: the
haptics and SFX settings are **read once per run**, so turning haptics off mid-song gives you one more song
of them (the phase plan's risk 8). That is not a bug, and §13.7 says so at the step.

**Gameplay before Results**, because Results has nothing to draw without a real run behind it — and the
Expert and Easy runs are the two runs the rest of the walk reads: §13.10's counts, §13.11's coin credit and
§13.14's export all describe one of them.

**The surveys before the export**, because the export is the artefact the surveys are answers *in*, and
exporting first would capture a file whose `surveys` array is short one SEQ.

**Delete account and the export last, in that order — export first, then delete.** Both end or capture the
state the earlier steps depend on: the export hands off the session's log, and Delete account wipes the
profile to first launch, which is exactly the state §13.12 needed for its refusals and §13.11 needed for its
first-run figures. A walk that deleted first would replay half the script against a reset profile.

The harness screens (§13.15) sit outside the ordered walk because they are instruments rather than flows.
They are reached from Home's diagnostics band, a tester will press them, and a script that reported full
coverage while the band was unwalked would be worse than no script — so they have their own subsection and
their own recording rows.

### 13.4 Start — `/`

`app/index.tsx`. The front door, and the only screen that does two jobs with one press.

1. Cold-launch the project from Metro while watching its terminal. Record whether the bundle loaded on the
   first attempt.
2. Read the screen before touching it: the splash card, the cloud-shaped logo lockup, and "Tap to start"
   near the bottom.
3. **Tap to start.** Watch the logo animation settle.
4. **Listen.** The menu loop should begin on that gesture rather than on launch — iOS gives the app no audio
   session before a user gesture, which is why the gesture is the trigger and not a mount.
5. Read the hamburger in the corner and tap it: it goes to `/settings` (§13.13). Come back to `/` with the
   back gesture, which is the only route in the walk where the system gesture is used on purpose.

**Pass condition.** Tap to start opens `/home` exactly once (a double-push would print `/home` twice in the
telemetry log); the logo animation completes; the menu loop is audible from that press onward; the hamburger
reaches `/settings` and the back gesture returns to `/`.

**If it fails.** A press that does nothing, or one that opens `/home` twice, is `app/index.tsx`'s
`router.push` seam — see §13.17. A silent menu loop with the ringer switch off is §4's audio row, not this
step's.

### 13.5 Home — `/home`

`app/home.tsx`. Five destinations, the artwork, and the profile sheet.

1. Confirm the card, the wash and the divider's bolt are drawn, and that the pet and the equipped partner
   are **animating** rather than static. They share one clock and one canvas; two different speeds is a
   finding.
2. **The four destination pills**, in the wireframe's order: Rhythm Game → `/select`, Customization →
   `/customization`, Settings → `/settings`, Shop → `/shop`. Press each and come back. Do not skip
   Customization's return — it is the one destination whose back path differs.
3. **The fifth destination is the Profile pill.** Open it and read the sheet: the last play's score, the
   grade and the song. It must be a real run from §13.7 or §13.8, not a zero.
4. Close the sheet with the scrim, then with Cancel — both must dismiss it, and a dialog that cannot be
   dismissed is a dead end.
5. **The house icon** returns to `/` by `replace`, so the back gesture from `/` does not re-enter Home.
6. **The diagnostics band.** Three links under the card: "audio clock" → `/dev/clock`, "characters" →
   `/dev/characters`, "device spike" → `/spike`. Press each once and confirm it opens rather than
   erroring; the full walk of them is §13.15. They are low-contrast on purpose — they are instruments, not
   the game.

**Pass condition.** All five destinations reached; the profile sheet shows this session's last run's real
score; both dismissal paths work; all three diagnostics links resolve.

**If it fails.** A pill that opens the wrong screen is `DESTINATIONS`' route in `app/home.tsx`; a sheet with
a zero where a score belongs means §13.7's run did not record, and §13.17's handoff row is the next read.

### 13.6 Song Select — `/select`

`app/select.tsx`. The carousel, the four medallions, and the jacket preview.

1. **Drag the list vertically.** It moves as a single shared value in design px and snaps to a row on
   release; the jacket preview cross-fades continuously while it moves and the text swaps on settle.
2. Check the snap at both ends: dragging past the first or last song must settle back rather than leave a
   row half-off the viewport.
3. **All four songs** must be reachable: `neon-skyline`, `bloom-theory`, `overclock`, `pixel-heart`. Name
   them as you cycle — a song that cannot be selected is a chart the walk never plays.
4. **The medallions.** The strip of four difficulties sits at the selector's right with a `<` chevron at its
   left. Press each of the four — easy, normal, hard, expert — and confirm the level number under the
   medallion changes to that chart's header: `neon-skyline` is 3 / 7 / 11 / 15, `bloom-theory` 2 / 6 / 10 /
   13+, `overclock` 4 / 8 / 12 / 16, `pixel-heart` 1 / 5 / 9 / 12+ (`src/game/handoff.ts#SONG_LEVELS`). A
   level that does not change with the tier is the finding.
5. Press the chevron too — it is a second path to the same selection, and a broken one is invisible if only
   the medallions are used.
6. Read the jacket preview for each song. It must be that song's art, not the previous song's while the text
   already changed.

**Pass condition.** Every one of the four songs × four difficulties is selectable, the medallion's level
matches the chart for that pair, the carousel snaps at both ends, and the jacket preview follows the song.

**If it fails.** A level that never changes is `formatLevel` or a stale `chartFor` read; a medallion whose
press does nothing is the selector's own hit box — §13.17's first row is the general read.

### 13.7 Gameplay, run 1 — Expert, for the difficulty curve

`app/game.tsx`, reached at the route `/game` with a song and a difficulty in the query
(`/game?song=…&difficulty=…`). The first of the two named runs. §3.6's five note types all
appear on Expert — every Normal, Hard and Expert chart carries all five — which is why this run carries
the "all five" condition and §13.8 does not.

1. **Low Power Mode off** — check it again here. This is the run the haptics step belongs to, and a battery
   setting is the most likely cause of a false haptics finding.
2. Select `neon-skyline` on `expert` and start. Watch the **countdown**: `3 · 2 · 1 · SONG`, driven by the
   audio clock rather than a timer, so the labels cannot drift from the music.
3. **Read the HUD before the first note.** Score `0`, combo `0`, health full (100), no judgement word. Note
   the position of the four HUD boxes — nothing in this milestone moved them.
4. **The five note types.** Play through and name each as it arrives: `tap`, `flick`, `laneChange`, `hold`
   and `break`. A type you cannot identify is worth a note in §13.18 even if the run clears; the Easy run
   in §13.8 has four of the five and cannot carry this condition.
5. **The judgement pop.** On each judged note the word should pop — most visibly on two Perfects in a row,
   because the pop is keyed on the judgement's index rather than on the word, so a repeated word must still
   re-pop. A pop that fires only when the word changes is the bug this observation exists for.
6. **The combo punch.** The counter punches up on each increase and **does not** punch when the combo resets
   to zero on a miss.
7. **The health shake.** The bar shakes on damage and **not** on a heal. Deliberately take one `bad` and
   watch; then let a Perfect heal and watch that it does not shake.
8. **The hit particles.** A tap sparks at the hit target, a flick ticks, a `laneChange` sprays where its
   release lands, a hold glows. Two consecutive taps must not look like one sprite repeated — the per-note
   jitter is what makes them differ.
9. **The note voices are one per type, and the pitch is the hint.** With Tap Sounds on in Settings and
   SFX Volume up, confirm that each of the five types makes a **different** sound, and that the same type
   makes the **same** sound every time it appears: the tap is mid, the flick high and bright, the
   `laneChange` low-mid and soft, the hold the highest and longest-ringing, the break the lowest and
   heaviest. The failure to watch for is the one the old build had — a pitch that changes between two
   notes of the same type, because the voice used to rotate over the note index. If two notes of one type
   sound different, or two types sound the same, that is a finding for §13.18 and not a tuning preference.
10. **The break supernova.** On a judged break, the centre star expands to fill the outer rim and **stops at
    it**. Play a break you deliberately miss: it must charge faintly and **never expand**, because the
    expansion is feedback for a hit.
11. **The haptics cues.** With Haptics on in Settings and Low Power Mode off, check each of the five cues
    individually: a light impact per tap hit, a selection tick on a flick, a medium impact on a break, a
    success notification on Full Combo, a warning on health-critical. Record which were felt and which
    resolved only — §5.2's wording, "resolved is not felt", is the standard. **Today this row is unmet:
    milestone 6's.** See §13.1 and write it down as unmet rather than failed.
12. **Pause via the HUD.** Press the pause button once: `/pause` opens (§13.9). Resume and confirm the run
    continues from where it stopped rather than restarting.
13. **The diagnostics long press.** Press and hold the pause button for 600 ms
    (`src/render/Hud.tsx#DIAGNOSTICS_LONG_PRESS_MS`). The overlay opens and the button tints. Do not release
    over the pause menu — a press the overhead registers as a long press is suppressed so the menu does not
    open as well. Close it before playing on. §12.3 documents the gesture and its suppression; this step
    only checks that it works from a live run.
14. **Play to the end**, or to a failed health bar. Either reaches `/results` (§13.10).

**Pass condition.** The countdown agrees with the music; all five note types seen; each of the five note
types makes its own distinct sound and the same type always makes the same sound; the pop re-fires on a
repeated word; the punch fires on an increase and not on a reset; the shake fires on damage and not on a
heal; particles are visible and distinguishable between two adjacent taps; the supernova reaches the rim on
a hit and never expands on a miss; the pause button opens `/pause` and Resume returns to the same position;
the long press opens the overlay without also opening the menu.

The **haptics clause is recorded separately** and is expected to read *unmet — milestone 6* today.

**If it fails.** A run that stutters before a break's node load is §12's question, not this one. A note type
you never see on Expert is a chart or a renderer finding — record which type and the timestamp. A pause that
loses the run's position is `useSongClock`'s anchor gate, and §4's stall row is the first read.

### 13.8 Gameplay, run 2 — Easy, for "clearable by a first-time tester"

`app/game.tsx` via `/game?song=…&difficulty=easy`. The second named run, and it exists for a different
question: not the difficulty curve, but `docs/gameplay-tuning.md` §7's criterion — **the chart must be
clearable by someone who has not played it before**.

1. Pick a song you have not played this session, on **easy**. `pixel-heart` on easy is the shortest.
2. Play it through without a warm-up, at normal Note Speed. Do not restart to improve a section; the point
   is the first attempt.
3. **Expect four note types, not five.** Every `.easy.json` chart carries `tap`, `hold`, `break` and one
   `laneChange` — 68–85 tap, 4 hold, 1 `laneChange` and 3 break notes — so there is **no `flick`** in any of
   the four easy charts, and the one `laneChange` in each means the arc is present but rare. A missing flick
   on Easy is **not** a finding; it is the chart, and a script that demanded five types here would be a bug
   report against a chart behaving correctly. The single `laneChange` is the opposite: it is worth waiting
   for, because a tier that supplied an arc is a tier whose arc has to work.
4. Let the health bar deplete on purpose once, on a second attempt, to see `/results`' `FAILED` stamp and
   the failure line in the speech bubble. Then re-enter and clear it.

**Pass condition.** The run reaches Results with a clear on the first attempt by a tester who has not played
that chart; the four note types that exist on Easy all appear; the failed stamp reads `FAILED` as a word
and a cleared run's stamp is a badge.

**If it fails.** A first attempt that cannot clear is a chart-difficulty finding for
`docs/gameplay-tuning.md`, **not** a bug to fix in this milestone — record the judgement counts from
§13.10 and leave the tuning document alone.

### 13.9 Pause — `/pause`

`app/pause.tsx`, reached from the HUD's pause button and from the stall watchdog.

1. Mid-run, press pause. The card shows the song, the tier, the chart's level and the current health.
2. **Resume** returns to the run at the same position — the audio and the picture must agree on return, and
   the note cursor must not have jumped.
3. **Restart** returns to the countdown with the same chart, not to Song Select.
4. **Quit** leaves for `/select`. Note that it writes **no run record**: `endSession(state, 'quit')` returns
   `null`, so neither a `run` event nor a `runs` entry is written (§11.9 records this being discovered the
   hard way). A quit that adds a run to the export is the finding.
5. **A finished run offers no Resume.** Reach `/pause` after a run has ended — via a stall, or by resuming a
   stale session — and confirm Resume is **absent**, not merely disabled.
6. Read the note under the buttons: it says Restart and Quit are both unrecoverable.

**Pass condition.** Resume preserves the position and the audio/picture agreement; Restart re-counts down
the same chart; Quit reaches `/select` without recording a run; Resume is absent once the run is over.

**If it fails.** A Resume that jumps the note cursor is the monotone-clock hazard §12 and §13.16 share — stop
the walk and record it before continuing.

### 13.10 Results — `/results`

`app/results.tsx`. The card the run paid for.

1. Read the **ten stats rows** and the grade band. Accuracy is two decimals; the score uses thousands
   separators.
2. **The five judgement counts must sum to the note count.** Perfect + Great + Good + Bad + Miss equals
   `noteCount` — that sum is the invariant the card exists to show, and a card whose rows do not add up is
   the most serious finding in this section.
3. **The grade** is the one the counts earn. Cross-check one grade by hand against
   `src/game/tuning.ts#GRADE_THRESHOLDS_TENTHS` if the run was close to a boundary.
4. **The stamp.** `CLEAR`, `FULL COMBO`, `ALL PERFECT` or `FAILED`. A cleared run's badge settles from
   `STAMP_START_SCALE` to 1 over `motion.stampMs` and **`stamp-hit` is audible** as it lands — that sound is
   phase 9 milestone 5's, and a silent stamp is this step's finding.
5. **Mascot-or-jacket.** With Mascot on in Settings the slot draws the equipped partner; with it off it
   draws the song's jacket. A pose only the mascot has, so Pip or Vesper draw idle in the same slot — that
   is the honest rendering, not a broken pose. **And read the hand, not just the character:** a mascot in
   this slot is a `thumbs-up`, so the raised hand must read as *a fist with a thumb up* — a chunky mass
   with knuckle bumps, a short fat thumb off the top-left of it, and a clear outline separating the two —
   and never as a lone long digit standing out of a ball. That reading was the whole bug: at this size the
   hand is about 13 dp, and the earlier drawing was the middle-finger pictogram. If it misreads, say so in
   those words and note whether the outline is visible at all; `scripts/hand-contact-sheet.mjs` renders
   the same two gestures at this scale on a desktop for comparison.
6. Read the speech bubble. A failed run says so there as well as on the stamp.
7. **The arrow** goes to `/rewards` by `replace`; the Song Select shortcut replaces too. Both must clear the
   run behind them, so the back gesture cannot re-enter a finished run.

**Pass condition.** Counts sum to the note count; the grade matches the counts; the stamp word/badge matches
the outcome and `stamp-hit` is heard; the mascot/jacket swap follows the setting; both exits clear the run.

**If it fails.** A sum that is short is a handoff finding: `judgementRows` and the card's own arithmetic are
the two places to read, and §13.17's first row is the general shape.

### 13.11 Rewards — `/rewards`

`app/rewards.tsx`. XP, coins, missions — and the one screen where a sound is timed to a number.

1. **The XP bar fills**, and `purchase-chime` sounds when the bar's last leg lands so the sound and the
   number arrive together. With no level-up pending, the bar should still show its fraction.
2. **The coin panel** credits this run's coins and shows the new balance. Read both numbers and write them
   in §13.18; they are checkable against the export's `runs` entry.
3. **The mission rows.** Each incomplete row shows `(progress/target)`; a row this run completed shows
   `+{rewardCoins}`; a row already complete shows nothing. The targets are the missions' own, never a
   literal from a sketch.
4. **Shop** goes to `/shop` by push; the Home and Song Select shortcuts replace.
5. Leave and come back to `/rewards`. The card re-prints the same numbers — the reward is session-scoped and
   reading is not paying. A second visit that credits coins again is the finding.

**Pass condition.** The chime is heard as the fill completes; the coin panel equals this run's coins plus
the mission payouts; mission captions advance only for rows this run moved; a second visit pays nothing.

**If it fails.** A silent chime is §4's audio read; a card that pays twice is the session-scoped reward rule
in `wireframe-mapping.md`'s cross-cutting notes.

### 13.12 Shop — `/shop`, and Skin Detail — `/shop-item`

`app/shop.tsx` and `app/shop-item.tsx`. This is where the two economy refusals become observable, and the
fresh state from §13.2 is what makes them reachable.

1. **Read both shelves.** Skins and Partner, each with its own tab and its own balance line. The tabs jump
   the scroll rather than re-rendering.
2. **The sold-out card is not interactive.** Every build ships `primary` (a skin, owned at first launch
   and sold out on the shelf). It is drawn hatched and slashed across the preview, its price line reads as
   unavailable, and **a press does nothing** — there is no handler to intercept. A sold-out card that opens
   the pop-up is the finding. `vesper` is **not** in this step any more: it is a 10,000-coin shelf item
   (`state/cosmetics.ts` records the deviation), so it buys and equips like `pip`.
3. **Buy the 5,000 skin.** Open `pastel` (or `tropical`) and buy it. The pop-up's preview animates,
   `purchase-chime` sounds, the balance drops by 5,000, and the toast reads the message
   `src/state/economy.ts#purchaseMessage` produces — "Purchased. Equip it in Customization."
4. **Press the price button a second time.** The label has changed (`purchaseActionLabel`) and pressing it
   equips the item — the bug-fix pass made the `Equip` label do what it says, writing `profile.equipped`
   through `equipItem`. If the label still reads `Equip` and nothing changes, that fix has regressed.
5. **The pop-up is big enough to read.** Open any for-sale item and read its name, flavour and price
   at arm's length. The card fills most of the screen's short side and the type is the spec's 26 px and
   18 px **scaled with the card**, not the small card with small type this build used to draw. The
   dimmed Shop must still be visible at the edges — if the modal fills the screen, the fit has been
   applied as a *page* fit instead of a modal one.
6. **Insufficient coins.** The balance is now 5,123 (10,123 − 5,000) and `Pip` costs 10,000. Open `Pip` and
   press buy. The refusal is `insufficient`, and the copy is **exactly** what the build produces rather
   than a paraphrase: "Not enough coins: need 10,000 · you have 5,123." Record the numbers you actually
   see — if the coffee earlier in the walk cost coins, yours will differ, and the shape of the sentence is
   the assertion, not the figures.
7. **Close the pop-up and read the card you just bought.** Back on `/shop`, the card for `pastel` reads
   **`SOLD`** where it read its price, and **pressing it does nothing** — it is a plain `View` with no
   handler, the same shape the sold-out card has. Its art is **not** hatched or slashed: the hatch means
   "never available", and this one is the thing you just paid for. A bought partner's preview keeps
   idling for the same reason.
8. **Get out of the Shop.** Each card carries a house glyph in its top-right corner. Press the one on
   the card you are looking at: it goes to `/home`. Press it again from the other card: also `/home`.
   Neither should behave like a back button, and neither should leave you on the Shop — the screen
   used to have no exit at all.
9. **The pop-up's back path** returns to `/shop` (`router.replace`, so a failed deep link with no item also
   lands on the shop rather than a blank).

**Pass condition.** The sold-out card is drawn hatched and crossed and does not open; a purchase chimes,
deducts and toasts; pressing `Equip` actually equips and the change is visible in Customization; the
10,000 partner is refused `insufficient` with the message quoting both numbers; the pop-up is legible at
arm's length with the Shop still dimmed behind it; a bought card reads `SOLD` without a hatch and does
not open; both house controls reach `/home`; the pop-up always returns to `/shop`.

**If it fails.** A refusal with no toast is `purchaseMessage`'s switch; a sold-out card that opens is the
`View`-not-`Pressable` rule in `app/shop.tsx`'s header. Phase 9's milestone 7 confirmed no code was needed
for these two refusals; this step is the walk that keeps that claim true.

### 13.13 Customization — `/customization`, and Settings — `/settings`

`app/customization.tsx`, then `app/settings.tsx`. Menu changes first, so §13.7's and §13.8's runs can observe
them.

**Customization.**

1. The row draws the mascot plus the two partners; the equipped item carries the selection ring.
2. **Equip the skin just bought.** The ring moves and, because a skin changes the notes, **a later run's
   note visuals change** — the observation is in §13.7's or §13.8's next run, not on this screen, and a run
   that looks identical is the finding.
3. Equipping a partner changes Home's artwork on return.
4. **Unowned items are greyed and crossed.** Press one: the refusal comes from `equipMessage` — "You do not
   own that yet — find it in the Shop." — and that copy is the toast, not a sentence written here.
5. **to Shop** pushes `/shop`.
6. Equipping **fires a haptic tick** on success in this build — `app/customization.tsx` is the one non-probe
   `expo-haptics` importer, gated on `settings.haptics`. Feel for it with Haptics on.

**Settings.**

7. **All eight rows, in order:** Note Speed (1.0–20.0 by 0.1), Offset (−100.0 to 100.0 ms by 0.1), Background
   Brightness, Tap Sounds, Mascot, BGM Volume, SFX Volume, Haptics. Step one numeric row past its clamp at
   each end and confirm it stops rather than wrapping.
8. **Note Speed's steps must be exact.** Press `+` ten times from 11.0 and read `12.0`, not
   `11.999999999999998`.
9. **Background Brightness** must visibly change the playfield on the next run, not live.
10. **SFX Volume is the one live control, and deliberately so.** Drag it to 0: the **next** UI tick is
    silent, with no restart in between. Drag it back: the tick after is audible. That divergence from the
    read-once rule is recorded in `wireframe-mapping.md` and is the one setting whose liveness this walk
    checks.
11. **Haptics off**: nothing fires — including, later, gameplay's cues once milestone 6 lands. Remember the
    read-once rule: a mid-run toggle gives one more song of the old setting.
12. **The Test Kit panel** is below the Haptics row and **you must scroll to it** — the panel extends the
    scroll content past the wireframe's card stack, and a tester following the sketch alone will not find it.
    Read the four rows and their state text (`Not started · …`, `Awaiting SEQ · …`, `Answered · …`).
13. **Export save data** copies the profile as text to the clipboard — not the same document as §13.14's
    export, and the two labels must not be confused.
14. **Clear local cache** and **Delete account** are the two account entries; Delete account is §13.14's.

**Pass condition.** Every row changes its own value and clamps at both ends; Note Speed steps exactly; the
brightness change lands on the next run; SFX Volume is heard live and Haptics is not heard mid-run; the Test
Kit panel is reachable by scrolling; every row's own label is what the screen draws.

**If it fails.** A stepper that overshoots by a hair is the float-rounding rule in `src/state/settings.ts`
(§13.17 has the row); a value that changes live when it should not is a read-once violation.

### 13.14 Delete account, the surveys, and the export

Three flows, in this order, because the first two write state the export carries and the export is the last
thing that may happen to the log.

**Delete account** (`app/settings.tsx`).

1. Press **Delete account**. Step one asks "Delete account?" and names the consequence; Cancel is the
   default-weight action.
2. **Delete** moves to step two, which restates the consequence. Cancel still works, from every step.
3. **Delete** again moves to step three, which requires the word `DELETE` typed into a field.
4. Type it (case- and whitespace-insensitive) and press the destructive control. `resetToFirstLaunch()` runs,
   a toast confirms, and the route is replaced with `/` after ~900 ms (`DELETE_EXIT_MS`) so the toast is read.
5. **Relaunch the app.** It comes up at first launch: 10,123 coins, `default` + `primary` owned, mascot
   equipped. That relaunch is the proof the wipe persisted and not merely re-rendered.
6. **Note what this does not clear:** the telemetry log (`LOG_KEY`). The delete chain wipes the profile and
   leaves the session's log behind — §11.3's gap, still open.

**The surveys.**

7. **One Test Kit task, to see the SEQ auto-present.** Start `play-a-song`, then play any song to Results.
   The SEQ rises over the screen by itself — it is the `/seq` route, presented as a transparent modal rather
   than pushed on the stack, so it sits over whichever screen the task completed on. Answer 1–7; it records
   the answer and returns you.
8. **The SUS questionnaire — `/sus`.** Press the **SUS questionnaire** pill at the foot of the panel.
   It opens a full screen over Settings: the ten Brooke statements, five answer columns per row, and the
   scale's direction stated once at the top (`1 = Strongly disagree · 5 = Strongly agree`).
   a. **Check the gate before answering anything.** The *Submit* pill reads `Submit` and is greyed, and the
      footer reads `0 of 10 answered`. It must refuse a press — a submission with one row unanswered would
      be a different instrument, not "a bit less", which is why `scoreSus` returns `null` for one.
   b. **Answer all ten.** Every row is required; pick a spread rather than a column of 3s, because a
      constant set scores exactly 50 by construction and proves nothing about the arithmetic.
   c. **Write the ten answers down**, in item order, before submitting.
   d. **Submit.** The questionnaire is replaced by a card reading `Response recorded`, a score to one
      decimal (`SUS 72.5`), its raw sum out of 40, and one **Done** pill. Nothing on the card can be edited
      and there is nothing left to re-submit — that is the double-press guard, since a SUS is not tied to a
      task the way a SEQ is.
   e. **Hand-score the ten answers** and compare: 1 point per `point − 1` on items 1, 3, 5, 7, 9 and
      `5 − point` on 2, 4, 6, 8, 10, summed, then × 2.5. This is the cheap cross-check §11.5 asks for, and
      it is the *only* check that catches a screen showing a number no entry backs.
   f. **Done** returns you to Settings, at the panel, with your scroll position kept.
   g. Do **not** fill the row in from `sus.test.ts`'s fixtures. That test proves the formula; the block
      wants a person's answers.
9. **The SUS is one entry, and it is the last one.** After step 8 the panel's timings list is unchanged (the
   SUS is not a task) and the log has gained exactly one `survey` event with `surveyKind: "sus"` — check it
   in step 13.

**The export.**

10. **Settings → Export session data.** The iOS share sheet appears over the app.
11. AirDrop the file to a Mac (or mail it to yourself). Record the filename exactly: it is
    `lyra-<sessionId>-<YYYYMMDD-HHmmss>.json`, and the timestamp is **UTC**.
12. Check the toast's `<fileName> — <characters> chars, <itemCount> events`, and that `itemCount` equals
    `counts.events` in the file you are about to open.
13. Open it on the Mac and walk §11.7's table against it — the eleven top-level keys, the four task timings,
    the four SEQ answers, the **SUS entry** with its score, the runs, `droppedEvents: 0`, and `counts` equal
    to the arrays. **§11.6 and §11.7 are not re-derived here**: they are the checklist, and a copy in this
    section would be a second place to keep true.
14. Confirm the refusals are distinguishable in the log: accepted taps carry **no** `refusal` key, and a
    refused purchase carries one of the six. §13.12's refusals are what make this checkable this time —
    §11.9 records that the earlier session never exercised one.

**Pass condition.** The three-step chain wipes and a relaunch shows first launch; the SEQ auto-presents and
records; the SUS questionnaire opens, refuses a half-filled submit, shows a score that matches the
hand-scored one, and writes one `sus` entry; the export arrives on a Mac as valid JSON meeting §11.7's rows;
`droppedEvents` is 0.

**If it fails.** A relaunch that shows the old profile means `resetToFirstLaunch` never wrote — §13.17's
delete row. A SUS score that disagrees with the hand calculation is a real finding: record both numbers and
all ten answers verbatim, and check the *screen* against `sus.test.ts` before blaming the formula — the
screen is the newer code. A `sus` entry whose `score !== raw * 2.5` means the store wrote two different
computations, which `store.test.ts` pins against.

### 13.15 The harness screens — `/dev/clock`, `/dev/characters`, `/spike`

Reached from Home's diagnostics band (§13.5). These are **instruments, not flows**: they are outside the
ordered walk, they are not player routes, and the playthrough visits them to confirm they still open and
still read.

| Screen | What it is | What to confirm |
| --- | --- | --- |
| `/dev/clock` | The audio clock's live readout over a real track | It opens, prints a monotonic clock, and the numbers move while a song plays |
| `/dev/characters` | The character and pet art at play, with a pose toggle | It opens; the mascot, pet and partner all draw; and toggling to `thumbs-up` draws a fist with a thumb up rather than a lone digit out of a ball |
| `/spike` | The phase 1 harness index | It opens with its four rows and the orientation panel |
| `/spike/render` | The Skia probe, with its `svg` toggle | It draws, and the toggle switches backend without a red line |
| `/spike/haptics` | The six-button haptics probe | It opens; pressing a button reports Low Power Mode honestly |
| `/spike/audio` | The 440 Hz tone probe with the ringer switch off | It plays, or it reports `timeControlStatus` in its own log |

**Pass condition.** All six open from the band without an error screen, and each still does the one job
listed. Their *verdicts* are §5's and §6's, recorded in 2026-11-30's session; this step checks that the
instruments still run, not that they pass again.

**If it fails.** A harness screen that 404s is a route that moved — §13.17's route row. A probe whose panel
is blank is §4's render row, and it does not block the rest of the walk.

### 13.16 The edge cases

The four the description names, plus force-quit and VoiceOver. Each is provoked on purpose, and each is
written to be walked **today**. Milestones 6, 7 and 8 have landed since this section was first written, so
all three "no code behind them" notes below are superseded; the VoiceOver pass is still owed, because
milestone 8's audit proves a name exists rather than that it helps.

1. **Backgrounding — pull the notification shade mid-song.** Start a run, play eight or ten seconds, then
   drag the shade down and leave it for ~5 seconds. Bring the app back.
   **Expected:** the run is **paused**, the card under `pause-reason` says the app went to the background,
   and the audio and the picture agree. Press Resume and confirm it continues from where it stopped.
   **What this build now does:** milestone 7 pauses through the `AppState` listener before the background
   interval can be extrapolated. **It is unrun** — this section was written without a phone — so if the note
   cursor still jumps and the notes in between auto-miss, record the seconds you were away and whether the
   run failed on the spot: that is a pause that did not land (a dropped navigation, or an event iOS did not
   deliver), and §13.17's row says what it means. Do not restart the walk to hide it.
2. **An interruption — take an incoming call (or invoke Siri).** Same observation, different trigger, and a
   different audio-session path: the call takes the session away and `expo-audio`'s status is not guaranteed
   to flip. A call arrives as `active → inactive`, which milestone 7 treats as a pause with its own reason,
   so record the card's line and whether Resume recovered the audio session. A call that destroys the run is
   still this phase's finding to record.
3. **`inactive` is not `background`.** Swipe Control Centre partly up and back down without leaving the app.
   This is the transition milestone 7 treats as a pause, and it is worth provoking separately from a full
   backgrounding because the two take different routes.
4. **Force-quit and relaunch.** Swipe the app away mid-session and reopen it from Metro. The save must
   survive (phase 7's §10 already proved this; re-confirm rather than assume) and the telemetry log must
   **continue** the same session rather than start a new one — a relaunch adopts the stored record, so the
   export's `counts` should grow rather than reset.
5. **Insufficient coins and sold out** are §13.12's steps 2, 4 and 5. They are listed again here because the
   description names them as edge cases and a reader will look for them under that heading; the procedure is
   not duplicated.
6. **VoiceOver, on one flow.** Turn VoiceOver on (Settings → Accessibility), then walk **Song Select → a
   song → the play button** and out again. Record what is announced for each control, whether a disabled or
   selected state is spoken, and whether the playfield's gesture hint is reachable before the first note.
   **What this proves:** one flow, one device. **What it does not:** that the app is usable with a screen
   reader. Milestone 8's audit proves that a name and a state *exist* for every control; it cannot prove the
   words are useful, so this listening pass is still the only evidence for that half — worth doing even
   though it is one flow.

**Pass condition.** Each of the six is provoked and recorded with what happened; the two refusals behave as
§13.12 describes; the VoiceOver pass names at least the play button and one difficulty medallion.

**If it fails.** Backgrounding and interruption failures are milestone 7's and are recorded, not fixed. A
refusal that cannot be provoked is a **balance** problem — spend coins in §13.12 first, or reset to §13.2's
fresh state. VoiceOver announcing nothing is a milestone 8 finding.

### 13.17 What a failure looks like

One row per symptom this walk can produce. The load and connection failures are §4's, and its table is not
copied here.

| Symptom | What it means | What to do |
| --- | --- | --- |
| A route shows expo-router's not-found screen | That file does not exist, so Expo Router resolves the navigation to its unmatched-route screen. **Not** a `<Stack.Screen>` omission — a file route needs no registration | Record which route, and stop the walk past it: every later step assumes it. `app/sus.tsx` was the known case and now exists (§11.5); a *different* route failing here is a new finding, not a regression of that one |
| A press does nothing on a screen whose press works elsewhere | The control's handler, or its hit box, rather than the screen's state | Record the control's spoken label and its screen; §13.17's `atMs` of the press is what makes the export legible |
| Counts on Results do not sum to the note count | The handoff's arithmetic, not the card's layout | Record all six numbers verbatim. This is the most serious finding in the section |
| The stamp is silent with SFX Volume up | Phase 9 milestone 5's one owner — `SfxHost`'s `stamp-hit` | Record the volume shown on Settings, and whether the UI tick was heard |
| A refusal shows no toast | `purchaseMessage` or `equipMessage` has no line for that outcome | Record which outcome you expected and what the balance was |
| The run jumps forward after returning from the shade or a call | `songTime` extrapolated the background interval — the pause did not land, or `AppState` never delivered the transition | Stop the run. Record the seconds away, the phone's Low Power state, and whether the card under `pause-reason` appeared at all |
| Nothing is felt for any haptic | Low Power Mode on, Haptics off, or milestone 6's absence | Read Low Power Mode on the phone first. If both settings are right, this row is **unmet — milestone 6** |
| A relaunch shows the pre-delete profile | `resetToFirstLaunch` never wrote to `SAVE_KEY` | Record whether the toast appeared and how long you waited before relaunching |
| The export's `itemCount` does not equal `counts.events` | A truncated write, or a read that raced it | Record both numbers verbatim; `shareExport.ts` awaits the write, so this is a real bug |
| A step changes because Settings was left mid-walk | The read-once rule: the change lands on the **next** run | Not a failure. Note which setting and re-run the affected step once |
| The screen reloads by itself | Metro pushed a change, or a crash-and-remount | Note it in the block: a reloaded session is a new session and the export will show two |

### 13.18 The recording

**Every cell below is `NOT MEASURED`.** This section was written and built without a phone in the room, on
2026-12-02, so the rows below are the block's shape and not its contents — the same choice §12.4 made one
milestone earlier, for the same reason. Nothing here is inferred from another build or another phase's
numbers: a fill-in that is guessed rather than read would be indistinguishable from a measurement to every
reader downstream, and a plausible number in this block is the single most damaging thing this section can
produce.

| Field | This session |
| --- | --- |
| Date and session | NOT MEASURED — device session required |
| Device, iOS, Expo Go build | NOT MEASURED — device session required |
| Metro attached | NOT MEASURED — device session required |
| Start (`/`) | NOT MEASURED — device session required |
| Home (`/home`) | NOT MEASURED — device session required |
| Song Select (`/select`) | NOT MEASURED — device session required |
| Gameplay, Expert run | NOT MEASURED — device session required |
| Gameplay, Easy run | NOT MEASURED — device session required |
| Pause (`/pause`) | NOT MEASURED — device session required |
| Results (`/results`) | NOT MEASURED — device session required |
| Rewards (`/rewards`) | NOT MEASURED — device session required |
| Shop (`/shop`) and skin detail (`/shop-item`) | NOT MEASURED — device session required |
| Customization (`/customization`) | NOT MEASURED — device session required |
| Settings (`/settings`) | NOT MEASURED — device session required |
| Delete account | NOT MEASURED — device session required |
| SEQ, on one task | NOT MEASURED — device session required |
| SUS (`/sus`) | NOT MEASURED — device session required |
| Export | NOT MEASURED — device session required |
| Harness screens | NOT MEASURED — device session required |
| Backgrounding | NOT MEASURED — device session required |
| Interruption | NOT MEASURED — device session required |
| Force-quit and relaunch | NOT MEASURED — device session required |
| Insufficient coins and sold out | NOT MEASURED — device session required |
| VoiceOver, one flow | NOT MEASURED — device session required |
| Run grade and judgement counts | NOT MEASURED — device session required |
| Frame rate | See §12.4 |

**The frame rate's row is a reference, not a reading, and that is deliberate.** §12 owns the one measured
frame rate in this document, and two places holding one measurement will eventually disagree — the
`sfxGainFor` rule, applied to a document: one owner per fact. If you take a fresh reading during this walk,
it goes in §12.4 with its configuration, and §13 refers to it.

**The playthrough has not been run.** That is the phase's real gate and it stays open: this section is the
script, complete and checkable, and §13.1's three-absence paragraph says which parts of it cannot pass yet.
Do not read a green `deviceQa.test.ts` as a walked session — §13.20 says exactly what it does and does not
prove.

Three rules for filling the block in, each of which still stands for a future session:

- **Verbatim, not rounded.** A grade, a judgement count, a filename and a timestamp are copied to the digit
  the build printed. A rounded number cannot be compared against a second session's.
- **Never invented.** `NOT MEASURED — device session required` is a fact; a guess is a lie with a date on it.
  This is §11's closing rule and §12.4's, unchanged.
- **A failure is recorded as it happened, in its row.** The backgrounding step is the one most likely to fail
  today, and a row reading "failed — the run was destroyed, 5 s away" is worth more to the next reader than
  an empty cell or a second attempt that hides it.

### 13.19 What this section leaves open

- **The walk has not been performed.** Every row in §13.18 is owed, and the phase's closing gate — "the
  playthrough ran, with its figures recorded" — is open rather than closed.
- **Three features the script walks have been built, and none has been exercised on a phone**:
  gameplay haptics (milestone 6), a backgrounding pause (milestone 7) and the accessibility audit
  (milestone 8). Their code exists at this commit and this section says so rather than claiming an
  absence — §13.7 and §13.16 are now steps that assert a behaviour instead of recording its lack. The
  audit proves that every control carries a name and, where it can be dimmed, a state; it does not prove
  the words are useful, so §13.16's VoiceOver step remains **unmet** rather than written around. The walk
  itself is still owed, and §13.20's route and edge-case scans hold whether the features exist or not.
- **The SUS questionnaire is built and has never been answered on a phone.** `app/sus.tsx` exists at this
  commit, so this is no longer a dead press — §13.14 walks it as a real step. What is owed is the pass:
  §13.18's `SUS (/sus)` row reads `NOT MEASURED`, and §11.5's bounce is the last thing anybody has actually
  observed from that button.
- **`npm run doc:check` is still red**: `docs/gameplay-tuning.md` §9's rung is phase 4's owed device
  decision, and this milestone must not edit that document or "fix" the finding. §13.8 records a
  first-attempt clear-or-fail observation for it, which is the most this section may contribute.

### 13.20 The scan that keeps this section complete

`src/ui/deviceQa.test.ts` is this section's guard, and it is the reason "every flow" is a list a script can
check rather than a claim.

**What it enforces.** That §13 exists, names phase 9, and appears exactly once; that whatever follows it is
phase 7's §14 — dated, naming the lane mechanic, carrying seven items whose every verdict is `NOT-RUN` with
its reason beside it — rather than an unfinished append; that every
player route in `app/` is named in it in backticks, enumerated from disk with `readdirSync` so a route added
tomorrow is covered the day it lands; that `app/`'s subdirectories are exactly the two documented harnesses,
so a third cannot escape the scan silently; that `_layout.tsx` is the one exemption, in one place, with its
reason; that every harness screen is named; that all four songs and all four difficulties appear — imported
from `@/assets/types` rather than retyped, so a renamed song fails this test rather than passing it; that the
four edge cases are named; that the section's tables have no empty, `TBD` or `not recorded` cell — the
`check-tuning-doc.mjs` cell rule, reimplemented locally because that script's other rules belong to a
different document; that the recording block states what it did rather than leaving a hole; and that
`wireframe-mapping.md` still has ten rows *after* this milestone edited it.

**What it cannot enforce.** That anybody played the game. Every assertion above holds just as well over a
section written and never walked, and the honesty vocabulary it checks for is words rather than evidence. It
also asserts no *figure*: no grade, no timing, no frame rate — a test that demanded one would be the pressure
to invent it, which is §12.5's rule and does not weaken because this section is longer. The milestone's real
gate is a person, a phone and §13.18, and this file says so rather than implying otherwise.

---

## 14. The lane mechanic on a phone (this run's phase 7)

Added by phase 7's single milestone. **§10 is the other, earlier phase 7** — "Persistence across
restarts", added by phase 7 milestone 7 when the phase numbers were first used — and that is why this
heading names its subject rather than saying a bare "phase 7": two sections of this document belong to
a phase 7, and a reader who arrives at one by number should not land on the other.

Phase 7 replaced the row timeline with the **lane mechanic**: a chart now names the lanes live at 0 ms,
and a `laneChange` note opens and closes them over time, so a missed arc does not make the chart easier,
it makes it harder — the notes on a lane that never opened fold onto a neighbour. Everything about that
mechanic is checked in data and in `npm test` (`project-description.md` §11 lists the assertions). What
**cannot** be checked without a phone is whether a person can *read* it: whether a hold's fill looks like
it is filling, whether an arc is legible against the corner targets it connects, whether a closed lane
looks closed before it matters.

### 14.1 What this proves, and what it does not

A **pass** means: on the iPhone named in the session's recording row, through Expo Go with Metro
attached, playing the charts the row names, the seven checks below each held — observed, not inferred,
with the run's position noted beside the observation.

Six things it explicitly does **not** prove.

- **It does not prove the mechanic is correct.** Correctness is §11's data assertions and the suite:
  arc counts per tier, spacing, no arc across the centre, the fold leaving every note on a live lane.
  This section proves only that a person can see and act on what those assertions describe.
- **It does not prove difficulty.** Whether Expert is demanding and Easy clearable is §13's walk and
  §11's play session (`chart-format.md` §11), which is recorded there as a stated absence.
- **It does not prove a frame rate.** §12 owns the frame rate and its caveats; item 7 below asks only
  whether the arcs *added* a visible stutter, and it points at §12.4 for the figure rather than
  inventing one.
- **It is not a release-build observation.** Expo Go with a packager attached is slower than a release
  build, which makes a smooth result a floor rather than a typical. §12.1's full caveat travels with
  this one.
- **It does not cover Android.** Out of scope for the project (§1).
- **It did not run.** See §14.4.

### 14.2 Prerequisites

1. Walk §3's checklist first — Expo Go current, the phone on Metro's Wi-Fi, ringer off, **Low Power Mode
   off**. Low Power Mode throttles the GPU, and item 7 is a question about drawing cost.
2. **`cd lyra && npm run charts:check` exits 0**, and **`npm test` is green**. The lane mechanic's
   correctness is those two; there is no point looking for an illegible arc on a chart whose data is
   wrong.
3. **Play a chart that carries arcs on every tier** — at phase 7's close that is all sixteen (§10.1's
   report: arcs 1/2/3/4 for easy/normal/hard/expert) — and play at least one **expert** chart long
   enough to contain four arcs, so item 5 (a deliberately missed arc) has one to miss.
4. **The diagnostics overlay's gesture is known:** long-press the pause button (`Hud.tsx`,
   `DIAGNOSTICS_LONG_PRESS_MS`). Item 7 uses it; §12.3 step 2 records the way it is easy to get wrong.

### 14.3 The checklist

One row per item, verdict in the last column. **Every verdict below is `NOT-RUN`**, with the reason in
the same row, because no session has been held.

| # | What to check | How a pass reads | Verdict |
| --- | --- | --- | --- |
| 1 | **The hold's progress fill is visible and reaches the tail exactly when the note is satisfied.** Watch a held note from head to end on one tier. | The fill grows along the hold and its edge meets the tail as the note settles — not before, not after, and not a fill that stops short on a long hold. | NOT-RUN — no device in this environment, no session held |
| 2 | **The lane-change arc is readable against the lane targets it connects.** Look at an arc while both its start and end lane targets are on screen. | The drawn arc visibly starts at one corner target and ends at the other, so a player can tell which lane will move where without reading a legend. | NOT-RUN — no device in this environment, no session held |
| 3 | **The ghost endpoint says where a new lane will be, and solidifies at the release.** Watch an arc's far end during the approach. | The endpoint is drawn as a ghost (dimmer or outlined) until the arc is released, then becomes solid at the lane it settles — an open lane, in the state §3.1 defines. | NOT-RUN — no device in this environment, no session held |
| 4 | **A lane opens and closes at the right beat — the authored end, not the player's release.** Compare the lane's appearance with the music's beat. | The lane changes state on the chart's authored instant, so a release inside the Bad window still settles at the authored time and a release outside it leaves the lane alone. | NOT-RUN — no device in this environment, no session held |
| 5 | **Deliberately missing an arc folds the following notes onto a live lane, and the run continues.** Let one arc go by unhit, on an expert chart. | The notes that wanted the lane that never opened appear on a live lane and remain hittable; the run does not stall, crash or lose a note; the chart is harder, not broken. | NOT-RUN — no device in this environment, no session held |
| 6 | **Haptics fire on both a hit and a miss, and are distinguishable.** Play with haptics on, feeling for both. | Both a settled note and a missed one produce a haptic, and the two are different enough to tell apart without looking. | NOT-RUN — no device in this environment, no session held |
| 7 | **No frame drops from the extra arc drawing.** Play an expert chart with the diagnostics overlay open, reading `frame rate` and `frames` as §12.3 step 3 says. | The overlay's rate holds through the arcs when compared with the same chart's stretches that carry none; the figures go in §14.4's recording block and the rate's caveats are §12.1's. | NOT-RUN — no device in this environment, no session held |

**Why every verdict is the same word, and how it differs from §12's `NOT MEASURED`.** `NOT-RUN` is the
description's word for a checklist item nobody attempted; `NOT MEASURED` is §12's word for a figure a
session was supposed to read and did not. The difference is what the absent thing is — an *attempt* here,
a *number* there — and both sections mean the same honest thing by their own vocabulary: nobody has been
in the room with this build on a phone.

### 14.4 The recording

**Every cell below is `NOT-RUN`.** This section was written on 2026-12-04 without a phone in the room, so
the block is the section's shape and not its contents — §12.4's and §13.18's choice, for the third time.
A plausible observation here would be indistinguishable from a measurement to every reader downstream.

| Field | This session |
| --- | --- |
| Date and session | NOT-RUN — no device in this environment, no session held |
| Device, iOS, Expo Go build | NOT-RUN — no device in this environment, no session held |
| Metro attached | NOT-RUN — no device in this environment, no session held |
| Chart and tier played | NOT-RUN — no device in this environment, no session held |
| Items 1–4 (fill, arc, ghost endpoint, beat) | NOT-RUN — no device in this environment, no session held |
| Item 5 (a deliberately missed arc) | NOT-RUN — no device in this environment, no session held |
| Item 6 (haptics, hit and miss) | NOT-RUN — no device in this environment, no session held |
| Item 7 (frame rate through the arcs) | NOT-RUN — no device in this environment, no session held; nothing read, so §12.4 carries no figure from this run and this section invents none |

**What a failure looks like.** An arc that cannot be told from a decorative curve, a ghost endpoint that
is already solid, a lane that changes state on the finger rather than the beat, a missed arc that stops
the run, haptics that are one sensation or none, or a rate that visibly steps down only where arcs are —
each of those is a finding against this section, not against the chart, and each names the file it
belongs to: `NoteSprite`/`Playfield` for 1–4, the fold and session for 5, the cues for 6, and the render
budget for 7.
