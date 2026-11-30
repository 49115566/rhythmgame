# Device testing — phase 1 spike

How to run the spike, what the session did or did not prove, and the render-backend decision that phase 3
inherits.

**Status:** the structure, the instructions and the decision rule are complete; the **observations are not**.
Attempt 1 has not been run, so every phone-derived cell in §5 records `not run` and §8 records
`not recorded`. The code side is proven headlessly — the five commands in §9 all pass as of this commit —
but that proves the app bundles, not that the phone hums, beeps and stays sideways. Phase 1 is **not green**
until one person runs the session and transcribes the report block.

Related: `project-description.md` §5.1 (stack and known risks), §3.6 (art direction), and
`phase-1-implementation-plan.md` (the milestone list this document belongs to).

---

## 1. What this document proves, and what it does not

The phase exists to answer four questions that would invalidate the plan if the answer were no. A **pass**
in the results table means, and only means:

1. **Skia renders** — `@shopify/react-native-skia` 2.14.0 drew the playfield geometry (a diamond, four lane
   lines, four hit targets and notes moving inward) inside **this** Expo Go build on **this** iPhone, and
   animated.
2. **Haptics fire** — `expo-haptics`' six calls the game will actually make were each felt, not merely
   resolved.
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

1. **Harness** (`app/index.tsx`, the screen you land on). Read the device panel: model, model id, iOS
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
not, and that asymmetry is known and accepted for this phase.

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
| The render probe's canvas is blank, a red box, or shows nothing but the size badge. | Either Skia's native module is absent from this Expo Go build, or the canvas host measured zero. | Do not record anything yet. Tap the `svg` toggle and read the red `skia import failed → forced to svg` line; put its text in the note. If the SVG variant draws, the failure is Skia-only — record **render FAIL** with that note. If both variants are blank, read the size badge: `w 0 h 0` is a layout bug, not a renderer verdict, so record it as such. Only then set the verdict. |

---

## 5. Observations

### 5.1 Observed environment

Transcribe from the report block. If a value reads `unknown`, write `unknown` — it is information.

**No report block has been supplied for this document.** Nothing below was observed on a phone: attempt 1
was not run, so every cell here records the absence of an observation rather than a value. A cell reading
`not run` is a statement of fact about this document, not a placeholder — a fillable placeholder would
claim a session is coming, and none has happened.

| Fact | Value |
|---|---|
| Device model (model id) | not run — no report block |
| iOS version (build) | not run — no report block |
| Project SDK version | not run — no report block |
| Expo Go version (`executionEnvironment`) | not run — no report block |
| Window size · safe-area insets | not run — no report block |
| Orientation · platform lock | not run — no report block |
| Low Power Mode at the haptics press | not run — no report block |
| Session network (LAN or tunnel) | not run — no report block |
| Report copied at (timestamp) | not run — no report block |

### 5.2 Results

One row per probe. **Verdict** and **Note** come from the report block verbatim; the note is one line.

| Probe | Pass condition, as observed on the phone | Verdict | Note |
|---|---|---|---|
| Orientation | With iOS rotation lock off, rotating the phone all four ways keeps the app landscape; the status bar stays hidden; the 16:10 stage letterboxes with filled margins; non-zero safe-area insets are reported. | not-run | No session — attempt 1 was not run, so nothing was rotated. |
| Render | Diamond, four lane lines and inward-moving notes render and animate smoothly on Skia — no red box, no blank canvas, frame counter advancing; the `svg` toggle draws comparable geometry. | not-run | No session — Skia was never drawn on a device, so the backend is unverified, not confirmed. |
| Haptics | All six buttons produce a distinguishable tap; no rejection logged; Low Power Mode off. | not-run | No session — none of the six calls was pressed. |
| Audio | Tone audible after the tap gesture **with the physical ringer switch off**; `currentTime` advances; status ticks appear. | not-run | No session — the tone was never played under Expo Go. |

**Phase status:** **not green** — attempt 1 did not happen, so all four probes are `not-run` and the phase
has no verdict to report. This is the honest form of the gate: `not-run` is never a pass (`src/spike/results.ts`),
and a document with no placeholder cells is not the same claim as a green one. The code side is ready and
proven headlessly (§9's five commands all pass as of this commit), so the remaining work is one human
session, not a fix. If any verdict comes back `fail`, phase 1 is still **not** green and phase 2 does not
start; a platform failure (audio silent under Expo Go, Skia absent from the Expo Go build) is a plan-level
stop for a person's decision, exactly as the description requires.

### 5.3 Attempt log

One row per session, including the sessions that failed for infrastructure reasons — that is what makes the
final row trustworthy.

| Attempt | Date | Verdicts (O / R / H / A) | What changed since the previous attempt |
|---|---|---|---|
| 1 | not run | not-run / not-run / not-run / not-run | First attempt — the scaffold as built, nothing changed yet. |
| 2 | — | — | Reserved: the next attempt after attempt 1 actually runs. A second row is one session, budgeted by the plan, not a surprise. |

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

**Committed today:** `'skia'`. That is a commitment, not a verification — the constant says what the code
will do, and §5.2 says whether the phone agreed. Reading `'skia'` out of this repository is not evidence
that Skia drew anything.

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
| Last sample (the value the report block carries) | not recorded — no report block |
| Samples in the window | not recorded — read off the audio screen, not in the report block |
| Ticks / observed rate | not recorded — read off the audio screen, not in the report block |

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
