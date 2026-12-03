# Lyra — a high-fidelity rhythm game demo

Lyra is the interactive prototype for *UI Design and Usability Testing of a Student-Designed Rhythm
Game* (Ava Everett, Craig Truitt — CS 5312). It is a landscape iPhone app with real, playable rhythm
gameplay — **Spreading Notes**, which travel outward from a centre vanishing point toward hit targets
at the playfield edges — wrapped in the ten menu screens from the low-fidelity wireframes, with real
state, real economy, local telemetry and SUS/SEQ surveys so the demo can be handed to usability-test
participants.

It is a UI/UX artifact, not a shipping game: the menus, flows and feedback are finished, and gameplay
is solid enough that testers respond to it honestly.

- **Stack:** Expo SDK 58 (React Native 0.88) + TypeScript, Skia for the playfield and characters,
  `expo-audio`, `expo-haptics`, `expo-router`.
- **Runs in:** App Store **Expo Go** on a physical iPhone. There is no native build, no EAS, no
  TestFlight and no Android target — see [What is not set up yet](#what-is-not-set-up-yet).

---

## What is in the repository

| Path | What it is |
|---|---|
| `lyra/` | The app. Everything you run lives here. |
| `lyra/app/` | Expo Router routes — one file per screen. |
| `lyra/src/` | Engine and support code: `game/` (clock, chart parsing, judgement), `render/`, `ui/`, `state/`, `telemetry/`, `persistence/`. |
| `lyra/assets/` | Committed generated media: 4 songs, menu loop, 7 SFX, jackets, backgrounds, washes, sprite atlas, manifest. |
| `lyra/charts/` | 16 hand-authored charts (4 songs × 4 difficulties) as JSON. |
| `lyra/docs/` | The specification documents — chart format, asset pipeline, telemetry schema, device testing, gameplay tuning, wireframe mapping. |
| `tools/` | Dependency-free ESM asset generators and the chart authoring/validation pipeline. Sibling of `lyra/`, no `package.json` of its own. |
| `wireframes/` | Ten machine-readable wireframe specs (1600×1000). **Read-only layout contract** — the app draws against these `bounds_pct` values. |
| `*.md` at the root | Source documentation: the proposal, the presentation, the project description, the nine phase plans, and the notes/annotations. Input only — do not edit. |

`wireframes/*.json` and the root `*.md` files are the design record. Changes to the implementation go
under `lyra/`, and any deliberate departure from a wireframe is recorded in
`lyra/docs/wireframe-mapping.md`.

---

## Prerequisites

Check these before the first install. Node and npm are the only hard requirements:

| Need | Version / detail |
|---|---|
| **Node.js** | A version Expo 58 accepts — the `engines` range is `^22.13.0 \|\| ^24.3.0 \|\| ^26.0.0 \|\| >=27.0.0`. Built and tested on Node 24. |
| **npm** | Ships with Node. Built and tested on npm 12. |
| **Network access to the npm registry** | `npm install` fetches ~540 packages. |
| **An iPhone** | iOS only. No simulator workflow is documented; the app is landscape-locked and needs real haptics and audio to be judged. |
| **Expo Go, current, from the App Store** | The App Store build supports one SDK at a time and must be on **SDK 58**. An older Expo Go cannot load this project at all. |
| **Phone and computer on the same Wi-Fi** | The dev server is reached over the LAN on port 8081. Guest networks, client isolation, VPNs and corporate Wi-Fi block this. |

Optional, only if you will regenerate art or audio (the committed assets are already in `lyra/assets/`):

| Tool | Used for |
|---|---|
| `ffmpeg` (with `ffprobe`) | song/SFX encoding, probes, loudness and onset measurement |
| `rsvg-convert` (librsvg) | rasterising SVG art |
| `convert`, `identify`, `montage` (ImageMagick) | PNG normalisation, review figures |

`brew install ffmpeg librsvg imagemagick` on macOS, or `apt install ffmpeg librsvg2-bin imagemagick`
on Debian/Ubuntu.

You do **not** need an Expo account, a developer team, a paid Apple developer membership, Xcode, a
simulator, or a globally installed `expo` CLI — `npx expo` resolves the local copy. `expo start` does
not require signing in.

---

## First-time setup

Nothing is installed yet in a fresh clone: there is no `node_modules/`, no `.expo/`, no build output.
The whole first run is three commands plus a QR scan.

### 1. Install the app's dependencies

```sh
cd lyra
npm install
```

This is the only setup step. It reads `lyra/package-lock.json`, so the versions are the ones this app
was built against — about 540 packages, roughly 40 s on a warm npm cache and a couple of minutes cold.

### 2. Confirm the native module versions match Expo Go

```sh
cd lyra
npm run deps:check
```

This compares every installed native module against the versions bundled with SDK 58 — the set the
installed Expo Go can actually load. A mismatch is the most likely way to lose a session, so run it
before touching the phone. It prints `24 bundled modules checked, 0 mismatch(es)` when healthy; if it
does not, `npx expo install --check` fixes the pins.

### 3. Start the dev server

```sh
cd lyra
npm start
```

A QR code appears in the terminal. On the iPhone, open the **Camera** app and point it at the code;
iOS offers to open the link in **Expo Go**. (The code encodes `exp://<your-ip>:8081`. If the Camera
does not offer it, open Expo Go and pick the project from the recently-opened list.)

If the LAN cannot reach the phone, use the tunnel fallback. The first run downloads a large ngrok
package, so give it a minute:

```sh
cd lyra
npm run start:tunnel
```

The tunnel changes only how the JavaScript bundle is delivered; in-app timing is unaffected.

### 4. Walk through the app

The app opens on the **Start** screen. Everything else is one or two presses away — no route ever
needs to be typed into a URL bar:

Start → Home → Rhythm Game → Song Select → Gameplay → Results → Rewards, plus Customization, Shop,
Skin Detail and Settings. All sixteen song/difficulty pairs are playable.

Run it in landscape. Hold the pause button for ~0.6 s during a run to open the diagnostics overlay.

A few things worth knowing on the first run:

- **Start with the tap.** The "tap to start" press primes the iOS audio session; audio will not play
  before a user gesture.
- **Ringer switch off, Low Power Mode off.** Haptics are suppressed by Low Power Mode, and the game is
  designed to play music with the physical silent switch engaged.
- **The app persists state** (`AsyncStorage`): coins, level, purchases, settings, best scores and the
  telemetry log all survive a restart. Settings → *Delete account* wipes it back to first-launch state
  through a deliberate three-step confirmation.
- **The dev routes** (`/spike`, `/dev/clock`, `/dev/characters`) are the phase-1 device harness and the
  phase-3 audio-clock instrument. They are not part of the ten screens; ignore them unless you are
  re-running a measurement. `lyra/README.md` tabulates the main routes and the probes.

---

## Everyday commands

Run all of these from `lyra/`.

| Command | What it does | Expected result |
|---|---|---|
| `npm start` | Expo dev server on the LAN | QR code |
| `npm run start:tunnel` | Dev server through ngrok | QR code, slower first load |
| `npm test` | Node's test runner over `src/**/*.test.ts` (~1,900 tests) | all pass |
| `npm run typecheck` | TypeScript, strict, no emit | clean |
| `npm run deps:check` | Native module pins vs. SDK 58 / Expo Go | 0 mismatches |
| `npm run charts:check` | Validates all 16 charts against the generated audio | 16 charts pass every rule |
| `npm run palette:check` | Keeps the app's song palette identical to the generator's | matches for 4 songs |
| `npm run telemetry:check` | Keeps `lyra/docs/telemetry-schema.md` and the export code in step | both directions agree |
| `npm run bundle:check` | Metro-bundles the app and proves every committed asset lands in it (~15 s) | every asset present |
| `npm run assets:check` | Re-runs all 49 generation steps (60 files) and byte-compares against what is committed (`tools/`; needs ffmpeg + librsvg + ImageMagick) | identical bytes; minutes, not seconds |
| `npm run doc:check` | Gate on `lyra/docs/gameplay-tuning.md` | **fails by design** — see below |

`npm run assets:build` regenerates `lyra/assets/` from `tools/` (deterministic, ~77 s) and
`npm run assets:clean` deletes only the declared outputs. Never hand-add a file to `lyra/assets/`; it
belongs in `tools/synth/` or `tools/artgen/`.

## Known state

These are real, recorded states of the project rather than defects to paper over:

- **`npm run doc:check` fails, on purpose.** Phase 4's device measurement was never run, so
  `lyra/docs/gameplay-tuning.md` §9 has no named rung and the gate refuses to pass. The document says so
  in its own status paragraph. It goes green when someone runs the compare session on the phone.
- **Asset review verdicts are blank.** `lyra/docs/asset-review.md` and `lyra/assets/review/review.md`
  hold every measurement, but the listen-and-look judgement is a person's and is unfilled.
- **Timing is measured, not perfect.** Anchor-error p95 on the one recorded device session was 22.25 ms
  against a 12 ms bound; details and consequences are in `lyra/docs/gameplay-tuning.md` §8.

## What is not set up yet

Deliberately out of scope, so a new reader does not go looking:

- **No native build.** The app runs in Expo Go only. There is no `ios/` or `android/` directory, no EAS
  project, no installable `.ipa` and no TestFlight. Adding a native build would mean a new native module
  set and a different audio-session owner, which `lyra/docs/device-testing.md` §1 documents as an
  accepted gap.
- **No Android support.** Every result in the docs is iOS-only; `expo-haptics`, `expo-audio` and
  orientation behave differently on Android.
- **No backend, no accounts, no network at runtime.** Everything — profile, economy, telemetry, surveys
  — is local, exported as one JSON file via the iOS share sheet. Settings' "transfer account" and
  "clear cache" rows are implemented honestly as *export save data* and *clear local cache*.
- **No CI.** Nothing runs the checks above automatically; run them by hand.
- **No `.agent/checks.json`.** This repository declares no verification tiers, so agent tooling falls
  back to the commands in the table above.

## Where to read more

| Document | What it covers |
|---|---|
| `project-description.md` | The full specification the implementation was built against. |
| `lyra/README.md` | The main routes, and the dev instrumentation. |
| `lyra/docs/wireframe-mapping.md` | Which screen implements which wireframe, and every deliberate deviation. |
| `lyra/docs/chart-format.md` | The chart file format, the grid rule, and the difficulty budgets. |
| `lyra/docs/asset-pipeline.md` | How the art and audio are generated, and the determinism guarantees. |
| `lyra/docs/gameplay-tuning.md` | The audio clock, judgement windows, and the device measurements. |
| `lyra/docs/telemetry-schema.md` | The exported session file, field by field. |
| `lyra/docs/device-testing.md` | Run instructions for the device sessions and the record of the ones held. |
| `phase-1-…` to `phase-9-implementation-plan.md` | The approved plan for each phase, with the repository state it was written against. |
