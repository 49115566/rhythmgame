# Phase 1 — Device Spike: Implementation Plan

## What this phase delivers

The approved description (§ "Phases", phase 1) gives this phase exactly one job:

> Stand up the Expo + TypeScript app in `lyra/`, run it in Expo Go on the iPhone over the LAN, and confirm
> the four things that could invalidate the whole plan: Skia renders, haptics fire, audio plays with the
> ringer switch off, and landscape orientation locks. Decide the SVG-vs-Skia fallback here and record it in
> `lyra/docs/device-testing.md`. Nothing else is built until this is green on the real phone.

So the phase ends with two artifacts and nothing else:

1. A minimal, real Expo + TypeScript app in `lyra/` that boots in Expo Go on the iPhone over the LAN and
   contains one screen per probe, each making a claim the person can confirm or deny in a few seconds.
2. `lyra/docs/device-testing.md` — how to run it, the four probe results from the actual device, and the
   recorded Skia-vs-SVG decision with its consequences for later phases.

No gameplay, no menu screens, no charts, no asset pipeline. The smallest app that can answer "does the
stack hold?", and then the answer.

## How the no-pause constraint shapes this plan

The build system runs milestones back to back and only stops between phases. There is **no human in the
loop between milestones**, so any milestone whose result is a person looking at a phone would stall the
run. This plan is organized around that fact:

1. **Milestones 1–6 never touch the phone.** Every one of them ends at something a machine can check:
   `typecheck`, `expo-doctor`, `expo config`, and `expo export` (a full offline Metro bundle of every
   route). They are ordered so the app is bundleable at the end of each.
2. **Both render backends are built before the session, not after.** The earlier draft of this plan said
   "do not start the SVG fallback unless the device says Skia fails" — that is impossible without a pause,
   because the device's answer arrives only in the last step. So milestone 3 builds the Skia probe *and*
   the `react-native-svg` variant of the same geometry, behind a one-line backend constant. The Skia
   verdict then costs one tap inside the single session instead of another build turn.
3. **The decision is a constant, not a paragraph.** `lyra/src/config/renderBackend.ts` holds
   `'skia' | 'svg'`. The default committed by the run is `'skia'`; milestone 7 flips it only if the phone
   says otherwise. Phase 3 reads that constant, so the verdict needs no re-decision and no extra turn.
4. **The doc is seeded before the session and filled during it.** Milestone 6 writes
   `lyra/docs/device-testing.md` complete except for the four result cells, so the person runs the session
   *by following the document they are about to complete* — with a pre-session checklist, a recovery table
   for the two likely infrastructure failures, and an attempt log. Milestone 7 is then transcription plus
   the verdict, not authoring.

Consequence for the run: **milestone 7 is the phase gate.** The run builds 1–6 straight through and stops
there. It must not declare the phase green on inference, an `expo export` success, or a simulated result;
the description's whole premise is "nothing else is built until this is green on the real phone." If the
session cannot be completed, the phase ends ungreen with that recorded, and the next phase does not start.

A second, less obvious consequence: because the session happens once, probes must be **independently
pass/fail and recordable**, and the session must **continue past a failure** rather than abort — a silent
audio probe must not cost the Skia verdict that the fallback decision depends on. The harness therefore
collects a verdict per probe and copies one report block off the phone.

## Repository state this plan is written against

Verified in the worktree at `3a8a2c9` before planning:

- The repository contains only `project-description.md`, `Everett_Truitt_UIUXProjectProposal.md`,
  `Mobile_Rhythm_Game_UIUX_Presentation.md`, `wireframe_notes_and_annotations.md`, and `wireframes/`
  (10 JSON specs). There is **no** `lyra/`, no root `package.json`, no `.gitignore`, no `.agent/`.
  Every path this plan names under `lyra/` is new, created by milestone 1 or later.
- `node v24.18.0`, `npm 12.0.2` — inside Expo's `engines` range.
- `ffmpeg`, `ffprobe`, ImageMagick `convert`, and `curl` are on the machine. Only `ffmpeg` is needed this
  phase (one spike tone); the rest belong to phase 2.
- The npm registry is reachable (`npm view expo version` → `58.1.0`), so `npm install` works during the
  build and `npx expo-doctor` can resolve.
- The wireframe JSON is the layout contract and is read-only. `wireframes/01_gameplay_screen.json` declares
  `canvas 1600×1000` (`aspect_ratio "16:10"`), playfield `bounds_pct {x:27, y:14, w:46, h:68}`, and
  `vanishing_point_pct {x:50, y:48}`. Milestone 3 draws against those numbers, so the spike exercises the
  geometry the whole game depends on rather than an unrelated rectangle.

**Version pins are evidence, not guesses.** Read out of `expo@58.1.0`'s published
`bundledNativeModules.json` (the module set Expo Go ships natively, so none of these needs a native
rebuild):

| Module | Bundled version | Needed by |
|---|---|---|
| `@shopify/react-native-skia` | `2.14.0` | probe: Skia render |
| `react-native-svg` | `15.16.0` | documented fallback, built in milestone 3 |
| `expo-haptics` | `~58.0.8` | probe: haptics |
| `expo-audio` | `~58.0.12` | probe: audio |
| `expo-screen-orientation` | `~58.0.4` | probe: landscape lock |
| `react-native-reanimated` | `4.7.1` | UI-thread animation |
| `react-native-worklets` | `0.13.0` | Reanimated 4 runtime |
| `expo-router` | `~58.0.33` | navigation, routes |
| `react-native-safe-area-context` | `~5.11.1` | notch insets |
| `react-native-screens` | `~4.30.1` | router peer |
| `expo-status-bar` | `~58.0.5` | hidden status bar |
| `expo-constants` | `~58.0.16` | SDK version readout |
| `expo-device` | `~58.0.5` | device model / iOS version in the report |
| `expo-clipboard` | `~58.0.4` | "Copy report" in the harness |
| `react-native` / `react` | `0.88.1` / `19.3.0` | runtime |

Three consequences worth stating, because they are what keeps this phase cheap:

- **Skia and SVG are both inside Expo Go already**, so the fallback decision costs no rebuild, no reinstall
  and no extra device session — it changes an import behind a constant and a verdict in the doc.
- **`expo-audio` exposes `setAudioModeAsync({ playsInSilentMode, interruptionMode, … })`**, and
  `playsInSilentMode` is the exact knob that decides whether the session category plays through the
  ringer switch. The probe tests the real mechanism the finished app will use. The probe sets it
  *explicitly* rather than trusting a default, and milestone 5 confirms the field name against the
  installed package's own type definitions.
- **Everything this phase needs is in the bundled set.** No custom fonts, no config plugin that needs a
  dev client, nothing that would force an EAS build — which the description explicitly rules out.

## Scope guard

In scope: `lyra/` scaffold, landscape lock, hidden status bar, a 16:10 design stage, four probe screens
(render, haptics, audio, orientation), one spike audio file, the harness, and `lyra/docs/device-testing.md`.

Out of scope, each owned by a later phase — do not build it here, and do not let a probe grow into it: the
asset pipeline and four songs (phase 2), gameplay/clock/judgement (phase 3), charts (phase 4), menu screens
and the vector mascot (phase 5), economy and persistence (phase 6), telemetry/SUS/SEQ (phase 7), particles
and haptic tuning (phase 8). The spike tone is a throwaway signal generator, not the start of `tools/synth`.
Everything under `src/spike/` is disposable by design; only `src/ui/DesignStage.tsx`, `src/ui/theme.ts` and
`src/config/renderBackend.ts` are meant to survive into phase 3.

## Milestones

### 1. Scaffold the `lyra/` Expo + TypeScript workspace

Create the npm project by hand — not via `create-expo-app`, so the tree matches §5.2 and nothing extraneous
lands — with a pinned SDK 58 dependency set installed through `npx expo install`.

`lyra/package.json`: `main: "expo-router/entry"`, scripts `start`, `start:tunnel`, `ios`, `typecheck`
(`tsc --noEmit`), `deps:check` (`node scripts/check-deps.mjs`), `spike:tone`. Dependencies: `expo`,
`expo-router`, `expo-constants`, `expo-device`, `expo-status-bar`, `expo-clipboard`,
`expo-screen-orientation`, `expo-haptics`, `expo-audio`, `@shopify/react-native-skia`, `react-native-svg`,
`react-native-reanimated`, `react-native-worklets`, `react-native-safe-area-context`, `react-native-screens`,
`react`, `react-native` — installed with `npx expo install` so every version lands on the bundled pins
above. Dev dependencies: `typescript`, `@types/react`.

`lyra/app.json`: name/slug `lyra`, a `scheme`, `"orientation": "landscape"`,
`"statusBar": {"hidden": true}`, `plugins: ["expo-router"]`, `newArchEnabled: true`, an iOS
`bundleIdentifier`. `lyra/tsconfig.json`: strict, extending `expo/tsconfig.base`, with a `paths` alias for
`@/*` → `src/*`. `lyra/.gitignore`: `node_modules/`, `.expo/`, `dist/`, `*.tsbuildinfo`, `.DS_Store`.
`lyra/app/_layout.tsx`: `SafeAreaProvider` + `<Stack screenOptions={{ headerShown: false }} />`.
`lyra/app/index.tsx`: placeholder dark screen reading "Lyra — device spike". `lyra/README.md`: the three
commands needed to run it.

`lyra/scripts/check-deps.mjs` is the milestone's real safety net: it reads
`node_modules/expo/bundledNativeModules.json`, compares it against the versions actually installed, and
exits non-zero on any mismatch. That catches the single most likely scaffold mistake at the phase's most
expensive moment — a hand-typed version Expo Go cannot load, discovered at the far end of the build.

**Files:** lyra/package.json, lyra/app.json, lyra/tsconfig.json, lyra/.gitignore, lyra/app/_layout.tsx, lyra/app/index.tsx, lyra/scripts/check-deps.mjs, lyra/README.md
**Tier:** none

### 2. Landscape lock, hidden status bar, and the 16:10 design stage

Make orientation a property of the running app, not just of `app.json`: `ScreenOrientation.lockAsync(
OrientationLock.LANDSCAPE)` on mount in `app/_layout.tsx`, with an on-screen readout of
`getOrientationAsync()` and the platform lock so the lock is *visible* rather than inferred. Build
`src/ui/DesignStage.tsx`: measures the window, computes the largest 16:10 rectangle inside the
safe-area-adjusted landscape area, renders children inside it, and fills the remainder with a flat colour.
That is §3.8's "fixed 16:10 design stage scaled to fit" in its smallest form, and it exists now so all the
`bounds_pct` work in later phases has one place to scale from. `src/ui/theme.ts`: dark background plus a
few colour and type constants. Print the window size and the four safe-area insets on screen — the numbers
that later phases need and that a reviewer will want in the session report.

**Files:** lyra/app/_layout.tsx, lyra/app.json, lyra/app/index.tsx, lyra/src/ui/DesignStage.tsx, lyra/src/ui/theme.ts
**Tier:** none
**Depends-on:** 1

### 3. Render probe — Skia and the SVG fallback, side by side

Add route `app/spike/render.tsx`, component `src/spike/RenderProbe.tsx`, and the shared geometry helper
`src/spike/playfield.ts` that converts `bounds_pct` percentages into stage pixels (percent-of-1600×1000
in, coordinates out — the same helper shape phase 3 will need). The probe draws the real playfield from
`wireframes/01_gameplay_screen.json`: diamond at `{x:27, y:14, w:46, h:68}`, four lane lines radiating from
the vanishing point at 50%/48%, four hit targets at the playfield corners, and several notes animating outward
from the centre along the lanes so it proves *animation*, not a static draw — Skia's `useClock`/`useDerivedValue`
if the installed build exposes them, Reanimated shared values otherwise; milestone 3 checks which and commits
to one.

`src/config/renderBackend.ts` exports `export type RenderBackend = 'skia' | 'svg'` and
`export const RENDER_BACKEND: RenderBackend = 'skia'`, with a comment naming the doc section that records
the verdict. The screen renders `SkiaProbe` or `SvgProbe` from that constant and offers an on-screen toggle
to swap backends live, so a failure is diagnosed in one tap. Both variants draw the same geometry from the
same helper, so the comparison is honest. On screen: the active backend, the Skia runtime version, an
`onLayout` size report, and a frame counter. The fallback is **a switch, not a rewrite** — which is the
whole point of building it before the session.

**Files:** lyra/app/spike/render.tsx, lyra/src/spike/RenderProbe.tsx, lyra/src/spike/playfield.ts, lyra/src/config/renderBackend.ts
**Tier:** none
**Depends-on:** 1, 2

### 4. Haptics probe

Add route `app/spike/haptics.tsx` and `src/spike/HapticsProbe.tsx`: one labelled button per call the game
will actually make — `impactAsync(Light)`, `impactAsync(Medium)`, `impactAsync(Heavy)`, `selectionAsync()`,
`notificationAsync(Success)`, `notificationAsync(Warning)` — each logging its own name plus completion or
error into an on-screen list, so a rejection is visible rather than silent. Each button records its own
pass/fail into the shared results store (milestone 6) as it is pressed. On-screen notes: haptics are
additive in this project (never the only feedback for a hit) and Low Power Mode suppresses them, so the
session must record the Low Power Mode state.

**Files:** lyra/app/spike/haptics.tsx, lyra/src/spike/HapticsProbe.tsx
**Tier:** none
**Depends-on:** 1, 2

### 5. Audio probe and the spike tone

Add route `app/spike/audio.tsx`, `src/spike/AudioProbe.tsx`, and `lyra/scripts/gen-spike-tone.mjs` wired as
`npm run spike:tone`. The script uses `ffmpeg` to write `lyra/assets/audio/spike/spike-tone.m4a` — three
seconds of 440 Hz sine, a soft click at the attack, a short fade out, AAC ~128 kbps, well under ~60 KB —
deterministic, and the exact command recorded in the doc so the file can be regenerated. It is marked
spike-only: phase 2's `tools/synth` supersedes it.

The screen has a **Tap to start** button (the iOS user-gesture requirement, and the same priming gesture the
Start screen will use), which calls `setAudioModeAsync` with `playsInSilentMode: true` and
`interruptionMode: 'doNotMix'` set explicitly, then `createAudioPlayer(...)` + `play()`. It displays live
`useAudioPlayerStatus` data — `playing`, `currentTime`, `duration`, `isBuffering` — plus a sanity tick every
100 ms off the status updates, and an averaged status-update interval readout, which is raw input for phase
3's audio-clock risk. The pass condition is a sentence the person can judge without equipment: *with the
physical ringer switch off, the tone is audible at normal volume*.

**Files:** lyra/app/spike/audio.tsx, lyra/src/spike/AudioProbe.tsx, lyra/scripts/gen-spike-tone.mjs, lyra/assets/audio/spike/spike-tone.m4a, lyra/package.json
**Tier:** none
**Depends-on:** 1, 2

### 6. Harness, results capture, and the seeded `device-testing.md`

Turn `app/index.tsx` into the spike harness: four rows (Render, Orientation, Haptics, Audio) linking to the
probe routes, the live device readout (device model and iOS version from `expo-device`, project SDK version
from `expo-constants`, orientation lock state, window size, safe-area insets), and the orientation probe's
own panel (rotating the phone while the harness is up is the test). Add `src/spike/results.ts` — a
module-level store of `{probe, verdict: 'pass' | 'fail' | 'not-run', note}` with a `useSyncExternalStore`
hook, deliberately not persisted (one session, one process) — and `src/spike/SpikeReport.tsx`, which renders
the four verdicts, lets the person set pass/fail and type a one-line note per probe, and produces a single
plain-text report block (device, iOS, SDK, Expo Go note, four verdicts with notes, audio status interval)
copied with `expo-clipboard`'s `setStringAsync`. That is the artifact the run fills the doc from: with no
mid-phase pause, a paste-back report is how observation reaches the repository.

Then write `lyra/docs/device-testing.md` complete **except** for the observations. Sections: what this
document proves and does not (sample-accurate timing stays unproven until phase 3); the run instructions
(`cd lyra && npx expo start`, scan the QR; `npx expo start --tunnel` as the documented network fallback);
the pre-session checklist (Expo Go updated in the App Store, phone and laptop on the same Wi-Fi, ringer
switch **off**, Low Power Mode off, auto-lock lengthened, brightness up); the recovery table — Expo Go /
SDK mismatch, `--tunnel` needed, silent audio, invisible haptics, blank Skia canvas — with the exact action
for each; the four-row results table with `TBD` cells; the decision section (Skia baseline, SVG + Reanimated
fallback, the `RENDER_BACKEND` constant as the single source of truth, and what the fallback costs phases 3
and 8 and §3.6 character art); the spike-tone command; the recorded audio status-update interval; and an
attempt log table (attempt, date, verdicts, what changed).

**Files:** lyra/app/index.tsx, lyra/src/spike/results.ts, lyra/src/spike/SpikeReport.tsx, lyra/docs/device-testing.md
**Tier:** none
**Depends-on:** 1, 2, 3, 4, 5

### 7. The device session, the verdict, and the completed document

The phase gate, and the only milestone that requires a phone. Run the app in Expo Go on the iPhone over the
LAN and walk one session in a fixed order, easiest first so confidence is high before the risky one:
harness readout → orientation (rotate all four ways, status bar hidden, 16:10 stage letterboxed, non-zero
insets) → render (Skia animating; tap the toggle and confirm the SVG variant draws too) → haptics (all six
buttons distinguishable) → audio (tone audible **with the ringer switch off**, `currentTime` advancing).
Record every verdict and note in the harness, press **Copy report**, and get the block back into the
session. Every failure is recorded and the session **continues** — one probe failing must not erase the
others' evidence.

Then fill the doc: the four result cells, the observed device/iOS/Expo Go versions, the attempt-log row,
and the audio status interval. If Skia failed on the device, flip `RENDER_BACKEND` to `'svg'` so phase 3
inherits the decision mechanically; the doc records the verdict, the evidence, and the consequences either
way. If any probe failed for a code reason, the run fixes and a second session is one more row in the
attempt log — budgeted, not a surprise. If a probe fails for a *platform* reason (audio silent under
Expo Go, Skia absent from the Expo Go build), the doc records the failure and the phase ends there for a
person's decision, exactly as the description requires: nothing else is built until this is green.

**Files:** lyra/docs/device-testing.md, lyra/src/config/renderBackend.ts
**Tier:** none
**Depends-on:** 3, 6

## Verification

This project declares **no check tiers** — there is no `.agent/checks.json` anywhere in the worktree — so
every milestone is `**Tier:** none` and nothing is harness-gated. Verification is the terminal plus, once,
the person's hands. If tiers should exist, `.agent/checks.json` must be created before the build turn
starts (see open questions), and this plan re-issued with a `typecheck` tier.

**Headless gate, run at the end of every one of milestones 1–6** (all must pass; the run does not carry a
broken tree into the next milestone):

```bash
cd lyra && npm run deps:check                  # installed native modules match Expo Go's bundled pins
cd lyra && npm run typecheck                   # tsc --noEmit, strict
cd lyra && npx expo-doctor                     # config / plugin / dependency sanity
cd lyra && npx expo config --type public       # orientation=landscape, statusBar.hidden=true, expo-router plugin
cd lyra && npx expo export --platform ios --output-dir dist   # every route bundles; fails on an unresolvable import
```

`expo export` is the load-bearing one. Because there is no device feedback until the very end, a broken
route or bad import must be caught here and not during the single session: it bundles the real app graph
offline and fails loudly on a bad `expo-router` entry, a missing asset, or a module that is not in the
bundled set.

**Pre-session pre-flight (milestone 7, person, five minutes):** Expo Go at the current App Store version;
phone and laptop on the same Wi-Fi; ringer switch physically off; Low Power Mode off; auto-lock ≥ 2 min.
This is the phase's only chance to catch an infrastructure problem before it costs the session, so it is a
numbered checklist in the doc, not a sentence.

**On-device pass conditions (recorded per probe in milestone 7):**

| Probe | Pass condition, observed on the phone |
|---|---|
| Orientation (ms 2) | With iOS rotation lock off, rotating the phone all four ways keeps the app landscape; status bar hidden; the 16:10 stage letterboxes with filled margins; non-zero safe-area insets reported |
| Render (ms 3) | Diamond, four lanes and outward-moving notes render and animate smoothly on Skia — no red box, no blank canvas, frame counter advancing; the SVG toggle draws comparable geometry |
| Haptics (ms 4) | All six buttons produce a distinguishable tap; no rejection logged; Low Power Mode off |
| Audio (ms 5) | Tone audible after the tap gesture **with the physical ringer switch off**; `currentTime` advances; status ticks appear |

**Machine-checkable bounds on milestone 7**, since the observation itself is not: the completed
`lyra/docs/device-testing.md` contains no `TBD` cells, four verdicts with notes, the device/iOS/Expo Go
versions, an attempt-log row, and — if any verdict is `fail` — the phase status line saying the phase is
**not** green. Grep for `TBD` as the closing check, plus a re-run of the five headless commands.

## Risks and edge cases

1. **The session is all-or-nothing, so scaffold mistakes surface late.** With no pause, a mistake that only
   the phone could reveal is discovered at the end. Mitigations: `deps:check` after every milestone;
   `expo export` after every milestone so the bundle graph is proven offline; the harness's own device
   readout, so an SDK or version mismatch is visible in the first ten seconds of the session rather than at
   the audio probe. Residual risk remains and is the price of the no-pause constraint.
2. **Expo Go SDK mismatch.** The App Store build of Expo Go supports one SDK at a time. If the phone's
   Expo Go is not on SDK 58, Metro refuses the bundle and the session is dead on arrival. Mitigations: pin
   SDK 58 (the current release, matching the pins above); the pre-session checklist says update Expo Go
   before starting; the doc's recovery table gives the exact action (`npx expo install expo@^<SDK Expo Go
   reports> --fix`, re-run `deps:check`, new attempt-log row). This is the most likely way to lose the
   session, so it is the first item on the checklist and the first row of the recovery table.
3. **Ringer-switch audio may not be fixable in Expo Go.** `playsInSilentMode: true` is the mechanism; if it
   still fails, the Expo Go host's audio session is overriding it. The description rules out EAS/TestFlight
   and a local dev client cannot be built on this Linux box, so a failure is a **plan-level stop for a
   person**, not a workaround — which is precisely why the description probes it in phase 1.
4. **Skia is the plan's biggest single dependency.** If it fails, the fallback is `react-native-svg` +
   Reanimated, already installed and already drawn in milestone 3, so the decision costs one constant and
   no extra session. The real cost is the particle ceiling in §3.6 and phase 8 polish; the doc records that,
   not just the verdict.
5. **Probe interference in a single sitting.** Audio and haptics on one screen make a failure ambiguous;
   they are separate routes for that reason, walked one at a time in the fixed order above, with verdicts
   captured per screen.
6. **Haptics are conditional by nature.** Nothing happens in Low Power Mode, and per-device behaviour
   varies, so the session records device model and Low Power Mode state, and no later feature may treat a
   haptic as the only feedback.
7. **LAN connectivity is outside the run's reach.** The sandbox cannot see the phone or the Wi-Fi; AP
   isolation, guest networks and firewalls all break `expo start`. The doc lists `--tunnel` as the fallback
   (needs network for `@expo/ngrok`), and if neither works the session cannot start and the phase stops with
   that written down.
8. **Reanimated 4 requires the New Architecture** (`react-native-worklets` 0.13.0). Expo Go SDK 58 is
   New-Arch only, so this should be a non-issue — but it argues for keeping the probes minimal and avoiding
   legacy animation APIs that would muddy a diagnosis.
9. **A failed-but-fixable probe costs a second session.** The plan budgets for it via the attempt log and
   says so in the doc, rather than pretending one session always suffices.
10. **The scaffold is a template magnet.** No `create-expo-app`; hand-written tree, `lyra/.gitignore`
    committed first so `node_modules/` and `.expo/` never enter the tree, and nothing in `lyra/` that §5.2
    does not list except `scripts/` and `src/spike/`.
11. **Custom fonts and extra native modules** are the classic "works on my machine, not in Expo Go" trap.
    Phase 1 uses system fonts and only bundled modules; fonts arrive with the art in later phases.
12. **Spike tone hygiene.** It must not become the audio pipeline: it lives under `lyra/assets/audio/spike/`,
    is generated by a named script, and the doc says phase 2 replaces it. If Metro does not resolve `.m4a`
    (it is in Metro's default `assetExts`, but confirm), milestone 5 adds it to `metro.config.js`
    `assetExts` rather than switching formats.
13. **`npm install` needs the registry.** Reachable now; if it is not during the build, milestone 1 cannot
    complete and everything downstream is blocked — better known at milestone 1 than at milestone 5.
14. **The run cannot press the buttons.** Every verdict in the table is a human observation carried back as
    text. The machine can prove the code typechecks and bundles; only the person can prove the phone hums,
    beeps and stays sideways — which is exactly why milestone 7 is the gate and not an inference.
15. **`src/spike/` is disposable.** Anything that turns out to be worth keeping (the playfield percentage
    helper, the DesignStage) is named in the doc so phase 3 moves it deliberately rather than depending on
    a probe file.

## Open questions that need a decision

1. **Which Expo Go / SDK is on the phone right now?** This decides whether the scaffold pins SDK 58 or must
   be pinned lower. It is the largest late-discovery risk under the no-pause constraint, so the answer is
   worth having before the build rather than at milestone 7; the plan assumes "update Expo Go, pin SDK 58".
2. **Is the LAN usable for Expo Go, or should `--tunnel` be the documented primary?** If the network
   isolates clients, `expo start` fails and the doc should lead with the tunnel (which in turn needs network
   for `@expo/ngrok`).
3. **If Skia fails, does the run accept the SVG fallback automatically, or stop for a decision?** My
   recommendation: accept automatically and record the consequences, since the fallback is an approved path
   in §5.1 — but say so, because milestone 7 flips the constant without asking again. A different
   preference here changes milestone 7's instructions.
4. **If audio is silent with the ringer switch off under Expo Go, what is acceptable?** Stop and reconsider
   the audio stack, ship a visible "check your ringer switch" affordance for testers, or accept a documented
   limitation for usability testing. This genuinely needs your call; it will not be worked around silently.
5. **Create `.agent/checks.json` before the build?** The description names tiers for `typecheck`,
   `charts:check` and `assets:build`. Tiers must be declared by the project to be usable, so this plan is
   `none` throughout and leans on the shell commands above. If you want milestone gates, that file has to
   exist before the build turn starts and this plan should be re-issued with a `typecheck` tier on
   milestones 1–6.
6. **How will the session report reach the repository?** The plan assumes you press **Copy report** in the
   harness and paste it into the conversation, and the run fills the doc from it — with "read the screen and
   type the four verdicts" as the fallback if the clipboard route is awkward on the phone.
7. **Do the spike routes stay afterwards?** My recommendation: keep `app/spike/*` as a hidden diagnostic
   surface (phase 7 adds diagnostics anyway; re-proving the stack on a new Expo Go version is cheaper than
   rebuilding the probes), and let phase 5 decide. Say if you would rather they be deleted.
8. **Is the committed `.m4a` spike tone acceptable,** or should it be generated at install time only? A
   committed ~60 KB file keeps the spike reproducible on a fresh clone with no `ffmpeg`; generating it
   instead adds a prerequisite. I lean committed, with the command recorded.
