# Phase 3 — Gameplay Core: Implementation Plan

## What this phase delivers

The approved description (§ "Phases", phase 3) gives this phase exactly one job:

> Implement the Spreading Notes engine: smoothed audio-derived clock, lane geometry from the wireframe
> vanishing point out to the playfield corners, all five note types with their gesture handling, judgement
> windows, scoring, combo, health bar, pause menu, countdown and song-clear outro. One placeholder chart on
> one song, playable on the phone, tuned until it feels right. This is where the audio-clock risk is retired.

So the phase ends with four things and nothing else:

1. **A gameplay engine under `lyra/src/game/`** — pure TypeScript modules for geometry, clock, chart
   loading, judgement, scoring and health, each testable in Node with no React Native in the process.
2. **A playable gameplay route** — `lyra/app/game.tsx` drawing the real wireframe playfield in Skia, all
   five note types with their own gesture handling, live score/combo/judgement, the health bar, a countdown,
   a song-clear outro, and a pause menu at `lyra/app/pause.tsx`.
3. **One placeholder chart** for Neon Skyline on Expert, plus the chart format and its load-time validation
   that phase 4 will build 15 more charts against.
4. **`lyra/docs/gameplay-tuning.md`** — the method, the measured clock-error distribution, and the recorded
   tuning decisions (offset, windows, travel time, hit radius) with the numbers beside them.

No Results screen (phase 6), no Song Select (phase 5), no charts beyond the one placeholder (phase 4), no
particles or haptic tuning (phase 8).

## How the no-pause constraint shapes this plan

The build system runs milestones back to back and only stops between phases, so no milestone may depend on
a person looking at a phone in the middle of the phase. Phase 1 solved this by putting its single device
session last; phase 3 has the same shape and adopts the same discipline:

1. **Milestones 1–8 never touch the phone.** Each ends at something a machine can check: `npm run typecheck`,
   `npm test` (Node's own test runner over the pure engine modules) and `npx expo export --platform ios`,
   which proves the whole route graph still bundles. They are ordered so the app is bundleable at the end of
   each one.
2. **The tuning pass is a single gate, and it is milestone 9.** "Tuned until it feels right" is a person's
   judgement and cannot be inferred from a bundle. So milestone 9 is one structured device session, and
   milestone 8 exists to make that session *productive*: an in-game diagnostics overlay that reports the
   clock-error distribution, the per-judgement timing deltas and a recommended offset, plus one button that
   copies a plain-text report off the phone with `expo-clipboard` — the same mechanism phase 1 used to get
   observations into the repository without a pause.
3. **The phase's central claim becomes a number, not a vibe.** "This is where the audio-clock risk is
   retired" is only honest if the phase measures the clock. Milestone 2 builds the clock model and tests it
   against synthetic sample streams; milestone 8 measures it on the device; milestone 9 records the
   distribution and states whether it met the tolerance. If it does not, the phase ends **ungreen** with the
   numbers written down and §5.1's documented fallbacks as the next decision — it is not declared green on
   "it felt fine".
4. **The session must continue past a failure.** One gesture failing must not erase the clock evidence. The
   report has one row per check, and `not-run` is not a pass — phase 1's report block worked exactly this way
   and the format is reused deliberately.

A consequence worth stating: the run cannot press a button, so every tuning decision must be expressible as
a constant edit plus a doc cell. That is why the engine's tunables live in one place
(`lyra/src/game/tuning.ts`, created in milestone 4) rather than being scattered through the render code.

## Repository state this plan is written against

Verified in the worktree at `7ce3a50` (the phase-2 close) before planning.

**What exists, and is used by this plan:**

- `lyra/src/spike/playfield.ts` — the playfield geometry from phase 1, and the single most important file
  here. It already derives everything §3.2 needs: `PLAYFIELD_PCT {27,14,46,68}`, `VANISHING_POINT_PCT {50,48}`,
  `PLAYFIELD {432,140,736,680}`, `VANISHING_POINT (800,480)`, `PLAYFIELD_CENTRE`, `PLAYFIELD_DIAMOND`
  (edge midpoints), `PLAYFIELD_CORNERS` `(432,140) (1168,140) (432,820) (1168,820)`, `rayBoxExit()`,
  `LANES` (four `{id, from, to}` with `from` on the spawn-box edge and `to` the corner), `laneById()`,
  `PLAYFIELD_DIAMOND_PATH`, and the `LaneId` union. Phase 1's own risk 15 said phase 3 should *move this
  deliberately* rather than depend on a probe file, and that is what milestone 1 does.
- `lyra/src/spike/playfield.ts` also holds `NOTE_PERIOD_MS`, `NOTE_SPECS`, `noteProgress()`,
  `notePosition()`, `noteRadiusAt()` — explicitly labelled "probe values, not wireframe contracts … phase 3
  owns real timing". They are replaced, not extended.
- `lyra/src/ui/DesignStage.tsx` — `DESIGN_CANVAS {width:1600,height:1000}`, `DESIGN_STAGE_ASPECT`,
  `computeStageRect()`, `StageMetrics {stageWidth, stageHeight, scale, insets, …}`, and the render-prop
  `DesignStage` that must be the root of a screen.
- `lyra/src/assets/registry.ts` — `SONGS: Record<SongId, {audio, meta, events}>`, `BACKGROUNDS`,
  `JACKETS`, `WASHES`, `SFX`, `TAP_VARIATIONS`, `ICONS`, `TEXTURES` and
  `NOTE_SKIN_ATLAS: {image, map}`. Every binary is a literal `require()`; every `.json` is an ES `import`.
- `lyra/src/assets/atlas.ts` — `ATLAS_MAP`, `ATLAS_SIZE`, `ATLAS_FRAME_COUNT`, `frameFor(skin, noteType)`,
  and a validator that throws at import if the committed map drifts from `lyra/src/assets/types.ts`.
- `lyra/src/assets/types.ts` — `SongId`, `DifficultyId`, `NoteType`, `SkinId`, `SECTION_NAMES`, `SongMeta`,
  `SongSchema`, `SongSection`, `BreakSection`, `SongEvents`, `SongEvent`, `AtlasFrame`, `NineSlice`,
  `AnchorOrigin`, `StretchAxis`, `AssetModule`. This is the vocabulary phase 3 imports; it does not define
  a second one.
- `lyra/src/config/renderBackend.ts` — `RENDER_BACKEND = 'skia'`, recorded green by the phase-1 device
  session. Phase 3 reads it and does not re-decide.
- `lyra/src/ui/theme.ts` — `colors`, `type`, `fonts` (system faces only; the project ships no custom fonts).
- `lyra/app/_layout.tsx` (landscape lock, `SafeAreaProvider`, `StatusBar hidden`, `Stack`), `lyra/app/index.tsx`
  (the phase-1 harness), `lyra/app/spike/{render,haptics,audio}.tsx`.
- `lyra/docs/device-testing.md` — §8 records a **last** status-update interval of **32.6 ms** on the iPhone
  13 against a requested 100 ms, and states plainly that average/min/max were **not transcribed**, so
  "phase 3 has a point measurement, not a distribution — read a distribution off the audio screen at the
  start of phase 3 before committing the clock's tolerance". Milestone 2 acts on that instruction.
- `lyra/docs/asset-pipeline.md` §8 defines the interchange this phase consumes, and §6 the sample-exact
  timing rule (`timeMs = round(sample / 44.1)` is exact by construction).

**Measured from the committed assets, not assumed:**

| Song | BPM | `lengthMs` | `breakSection` (ms) |
|---|---|---|---|
| Neon Skyline | 168 | 51428.571 | 37142.857 – 45714.286 |
| Bloom Theory | 150 | 51200 | 32000 – 41600 |
| Overclock | 174 | 49655.17 | 33103.447 – 41379.32 |
| Pixel Heart | 140 | 48000 | 34285.714 – 41142.857 |

Neon Skyline's `events.json` holds **941** events, each with an integer `sample`, `voice`, `bar`,
`beatInBar` and `section`; kicks and snares land on exact beat samples (e.g. `kick` at sample 378000 =
8571.4 ms, bar 6 beat 0). Its BREAK section contains 4 kicks, 16 hats, 34 bass and 3 fx events. The
placeholder chart is generated from that file, which is why its alignment is a fact rather than a claim.

`lyra/assets/img/atlas/note-skins.json` is `1280×512`, `cellSize 256`, 5 columns × 2 rows, with
`anchorUnits: "frame"`. The default skin's frames: tap `186×186`, flick `193×180`, slide `80×177`,
hold `200×84` at `stretchAxis: 'x'` with insets `{left:42,right:72,top:42,bottom:42}`, break `208×199`.
That is what the renderer draws from — no note art is redrawn in code.

**What does not exist and this plan creates:**

`lyra/src/game/` (entirely), `lyra/src/render/` (entirely), `lyra/src/design/` (entirely),
`lyra/src/input/` (entirely), `lyra/app/game.tsx`, `lyra/app/pause.tsx`, `lyra/app/results.tsx`,
`lyra/app/select.tsx`, `lyra/app/dev/clock.tsx`, `lyra/charts/`, `tools/charts/`,
`lyra/docs/gameplay-tuning.md`. There is **no `lyra/node_modules/`** in this worktree, so nothing typechecks
or bundles until `npm install` runs once (network required); the pure engine modules must not need it, which
is one of the reasons they hold no React Native import.

**There is no `.agent/checks.json`, so the project declares no check tiers.** Every milestone in this plan
is therefore `**Tier:** none` and verification is the terminal commands in the Verification section. If
tiers should exist for `typecheck` and the new `test` script, that file has to be created before the build
starts and this plan re-issued (see open question 9).

## The technical decisions this plan makes

Each of these is load-bearing, so each says what it decides, why, and what evidence backs it. Two of the
five come from measurements I ran in this worktree rather than from expectation.

### 1. The engine is pure TypeScript, and the design canvas moves out of React Native

Every judgement, clock and scoring decision must be testable in Node — otherwise "tuned until it feels
right" is the only verification the phase can offer, and a person has to be in the loop for every arithmetic
change.

**Measured, and it changes the file layout:** Node 24's own test runner (`node --test`) runs TypeScript by
stripping types, and in strip-only mode it **rejects TypeScript `enum`** (`ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX:
TypeScript enum is not supported in strip-only mode`) and **rejects extensionless relative imports**
(`import { A } from './a'` fails; `'./a.ts'` works). Both are ordinary things to write in a game engine.

So the tests run through **`tsx`** (`tsx --test`), which I verified handles `enum`, extensionless imports,
and — the point that makes it usable here — the `@/*` path alias from `lyra/tsconfig.json`. The
`tsconfig.json` addition that keeps `tsc --noEmit` happy with the same code is
`"allowImportingTsExtensions": true` if any import carries a `.ts` extension; I verified `tsc` accepts it
alongside `module: "preserve"` / `moduleResolution: "bundler"`. Dev dependencies to add: `tsx` and
`@types/node` (the second is required for `import test from 'node:test'` to typecheck under `strict`).

**And `DESIGN_CANVAS` has to move.** `lyra/src/spike/playfield.ts` imports it from `@/ui/DesignStage`,
which imports `react-native` — so any Node test that touches the geometry would pull React Native into the
test process and fail. `DESIGN_CANVAS` and the geometry therefore go into modules with **no React Native
import at all**: `lyra/src/design/canvas.ts` holds `DESIGN_CANVAS` and `DESIGN_STAGE_ASPECT`;
`DesignStage.tsx` re-exports `DESIGN_CANVAS` so the existing `RenderProbe` import keeps working, and the
probe's `playfield.ts` becomes a one-line re-export shim or is deleted outright (milestone 1 decides, and
says which in its commit message).

### 2. The clock is an audio-anchored, rate-corrected, monotone extrapolation

This is the phase's stated purpose, so it gets the most detail.

`expo-audio`'s `useAudioPlayerStatus` delivers a `currentTime` in seconds at roughly a 30 ms cadence (phase 1
measured a 32.6 ms last interval against a requested 100). That number is quantised by the platform,
reported with unknown latency, and occasionally stale. Three problems follow, and the clock design answers
each one explicitly:

- **Staircase, not smoothness.** Anchoring directly on `currentTime` makes notes jump tens of milliseconds
  per update. So the clock keeps an anchor `(audioMs, receivedAtMs)` and extrapolates with
  `performance.now()` between samples.
- **Rate mismatch.** The audio device clock and `performance.now()` are different oscillators; over 50 s a
  0.1 % difference is 50 ms — larger than the Perfect window. So the clock estimates a **rate** by least
  squares over the last accepted samples (~2 s window), clamped to `[0.98, 1.02]`, defaulting to `1.0` until
  at least 8 samples have been seen. Extrapolation is `audioMs + (now − receivedAt) × rate`.
- **Backwards and duplicate samples.** A sample whose audio position moves backwards by more than a small
  tolerance, or arrives with a non-increasing timestamp, is rejected rather than fed to the fit. The output
  `timeAt()` is additionally **monotone**: it never returns less than the value it last returned, so a bad
  sample can slow the clock but never make a note jump backwards.

Staleness is a named state, not silence: if no sample arrives for more than 250 ms the clock holds with
`rate = 1` and reports `degraded`, which the diagnostics overlay shows, so a stalled audio session is
visible rather than producing plausible-looking garbage.

**Render and judgement read the same anchor.** `lyra/src/game/clock.ts` is pure and synchronous (ingest,
`timeAt`, `state`, `reset`); `lyra/src/game/useSongClock.ts` is the only React/worklet bridge. It writes the
anchor into Reanimated shared values and computes the per-frame `songTimeMs` in a `useFrameCallback` from
the frame's own timestamp, so Skia note positions never touch the JS thread. The JS thread calls
`clock.timeAt(performance.now())` for judgement. Both are the same model, so a note's drawn position and the
moment it is judged cannot disagree by design.

**Judgement uses the input's native timestamp, not the moment the handler runs.** React Native 0.88.1's type
definitions carry `timestamp: number` on the touch/gesture event types (verified in
`types_generated/Libraries/Types/CoreEventTypes.d.ts`), which is a native-domain time. The input path
converts it into `performance.now()`'s domain once and judges with `timeAt(that)`. That is what makes a late
handler harmless: a touch that arrives 20 ms late but carries an accurate timestamp is still judged at its
true time. The conversion constant is measured on the device in milestone 2 (print `timestamp` beside
`performance.now()` for a touch and record the offset), with "use `performance.now()` at handler entry" as
the documented fallback if the domains differ in a way that cannot be established cheaply.

**What the clock cannot remove, and why that is fine:** the constant bias from audio output latency and
status-reporting latency. It is unobservable from inside the app. That bias is precisely what the **Offset**
setting exists for (§3.2: "shifts audio-vs-visual alignment, in 0.1 steps"), and milestone 8's calibration
mode measures the player's mean signed error so the offset can be set from a number. The plan does not
pretend the clock is latency-free; it makes the residual measurable and tunable.

**The retirement criterion.** The phase may call the audio-clock risk retired when the measured error
between the frame extrapolation and the freshest audio sample has **p95 ≤ 12 ms and max ≤ 30 ms** over a
full song, which leaves the Perfect window (±35 ms by default) with real headroom. If those numbers are not
met, §5.1's fallbacks apply in order — (a) interpolate between position samples (already what this design
does, so a failure here means the *cadence* is wrong, not the interpolation), (b) a native-precision
metronome from a short looping buffer, (c) evaluate the `expo-av` route — and the phase ends with the
numbers and the chosen fallback written into `gameplay-tuning.md` as a person's decision.

### 3. One judgement per note, including holds

The Results wireframe counts notes (`Perfect 152, Good 27, Bad 15, Miss 30`), so judgement counts must sum
to the note count or phase 6 will draw a card that does not add up. A hold therefore yields **one**
judgement: its head is judged like a tap on press, and the judgement is **downgraded one tier** if contact
is dropped before the note's end. Releasing within the tail tolerance keeps the tier; keeping contact to the
end and releasing inside the Bad window keeps it too. Dropped entirely becomes a Miss, breaks combo, and
costs health. This is stated here because "two judgements per hold" is the more common design and phase 6
would inherit the wrong arithmetic silently otherwise.

### 4. No new native dependency: the touch layer uses React Native's own responder system

All five gestures need multi-touch with stable pointer identity (a hold sustained while a tap happens on
another lane) plus accurate timestamps. React Native's responder system provides all three:
`onStartShouldSetResponder`, `onResponderGrant/Move/Release`, and `nativeEvent.changedTouches` /
`touches`, each with `identifier` and `timestamp`. It is already installed, works in Expo Go, and — verified
against the bundled module list — `react-native-gesture-handler` is *available* (`~3.3.0`) but **not
installed**, so choosing it would add a dependency and a `GestureHandlerRootView` requirement for no
capability this phase needs. Flick velocity, slide direction and hold duration are all computed from the
touch samples we already track.

`react-native-gesture-handler` is the documented fallback if the tuning pass shows responder latency
affecting judgement honesty — and the engine is built so that swap is a change to one file
(`lyra/src/input/GameSurface.tsx`), because judgement takes `(pointerId, timeMs, position)` and does not
care where they came from.

### 5. Placeholder scope: one chart, one song, and two clearly-marked stand-in routes

The description scopes this phase to **one placeholder chart on one song**. To play it, the run needs a way
in and a way out, and neither exists yet:

- **`lyra/app/select.tsx`** — a minimal stand-in: the four song cards, the four difficulty medallions, and
  Begin. Phase 5 replaces it with the real carousel; the route path is chosen now so phase 5 inherits it.
- **`lyra/app/results.tsx`** — a minimal stand-in that renders the `GameplayResult` the session produced
  (score, accuracy, grade, stamp, per-judgement counts, and `failed` when health ran out). Phase 6 replaces
  the body; the `GameplayResult` contract is what it keeps.

Both files carry a header comment saying which phase replaces them, and `gameplay-tuning.md` says so too, so
neither can be mistaken for a finished screen. Only `difficulty: expert` on `neon-skyline` is playable; the
other buttons exist because the chart lookup must refuse a missing chart with a named error rather than a
blank screen, and that refusal is worth having early.

The chart lives at `lyra/charts/placeholder/neon-skyline.expert.json`, generated by
`tools/charts/placeholder.mjs` from `neon-skyline.events.json`. It is **explicitly not a §3.4 deliverable**:
phase 4 hand-authors the 16 real charts at `lyra/charts/` and owns `tools/validate-charts/`, and its
`charts:check` must exclude the `placeholder/` directory. Generating it is the right call here precisely
because it is throwaway: `timeMs = round(sample / 44.1)` from the synth's own event list means every tap note
sits on a real transient by construction, so the phase's timing tuning is not measuring chart-authoring
error.

## Scope guard

**In scope:** the geometry promotion, the clock model and its bridge, the chart format and loader, the
placeholder chart generator, judgement/scoring/combo/health, the Skia playfield and note rendering for the
atlas's five note types, the touch layer for five gestures, the countdown, the song-clear outro, the pause
menu, the temporary `/select` and `/results` stand-ins, the diagnostics overlay and calibration mode,
`gameplay-tuning.md`, and the `test` script.

**Out of scope, each owned by a later phase — do not build it here:** the 16 real charts and
`tools/validate-charts/` (phase 4); every menu screen, the mascot, the carousel, the settings screen and the
customization screen (phase 5); the real Results/Rewards screens, XP, coins, missions, persistence and the
settings *store* (phase 6); the telemetry event log, SUS, SEQ and export (phase 7); particles, hit effects,
the break supernova expansion, combo punch, **sound design and haptic tuning** (phase 8). In particular
phase 3 wires **no haptics and no tap SFX** — §3.6 puts both under art/polish and phase 8 is where they are
tuned; if the tuning pass shows that hit feedback is needed to judge timing honestly, that is open question
6, not a silent addition.

The phase-1 spike stays untouched except for the deliberate `playfield.ts` promotion in milestone 1, and
`lyra/assets/` is read-only here — this phase consumes phase 2's bytes and generates none.

## Milestones

### 1. Promote the playfield geometry into a pure, tested module

Move the phase-1 geometry out of `src/spike/` into `lyra/src/game/geometry.ts` with no React Native import,
add the gameplay vocabulary, and stand up the Node test runner so every later milestone has a gate.

`lyra/src/design/canvas.ts` exports `DESIGN_CANVAS` and `DESIGN_STAGE_ASPECT` (moved from
`DesignStage.tsx`, which re-exports `DESIGN_CANVAS` so `RenderProbe`'s import keeps working) — required
because geometry helpers must be testable in Node and `DesignStage.tsx` imports `react-native`.
`lyra/src/game/geometry.ts` carries over `pctRectToCanvas`, `pctPointToCanvas`, `fitCanvasInto`,
`canvasPointToStage`, `rayBoxExit`, `PLAYFIELD*`, `VANISHING_POINT*`, `SPAWN_BOX`, `LANES`, `laneById`, the
`Lane`/`LaneId`/`Point`/`Rect` types verbatim, and then adds what a playable game needs and the probe did
not have: `LaneIndex = 0 | 1 | 2 | 3` with its `LANE_ORDER = ['upperLeft','upperRight','lowerLeft','lowerRight']`
mapping (matching `LANES`' own order), `laneLength(lane)`, `laneUnitOutward(lane)` (the unit vector the slide judgement dots against, and whose
negation the flick judgement does), `laneAngleDeg(lane)` (so a sprite can be rotated onto its lane),
`notePositionAt(lane, progress)`, `hitTargetCentre(lane)` and `hitTargetRingRadius`. Two small corrections
land here too: the `SPAWN_BOX_PCT` comment claims it is `hit_targets.bounds_pct`, but
`wireframes/01_gameplay_screen.json` gives `hit_targets` the whole playfield `{27,14,46,68}` — so the comment
is corrected to say the spawn box is a deliberate central box, and `NOTE_PERIOD_MS`/`NOTE_SPECS`/
`noteProgress`/`noteRadiusAt` are marked as probe-only and left behind (phase 3's timing is chart-driven).

`lyra/src/game/types.ts` holds the vocabulary the rest of the phase shares, derived from
`lyra/src/assets/types.ts` rather than re-spelling it (`NoteType`, `SongId`, `DifficultyId`, `SkinId` are
re-exported; `Judgement = 'perfect'|'great'|'good'|'bad'|'miss'`, `ChartNote`, `Chart`, `ChartHeader`,
`NoteInstance`, `GameplayResult`, `GameplayOutcome` are defined here). `lyra/package.json` gains
`"test": "tsx --test \"src/**/*.test.ts\""` and the dev dependencies `tsx` and `@types/node`;
`lyra/tsconfig.json` gains `"types": ["node"]` and `allowImportingTsExtensions` if the build turn finds a
`.ts`-suffixed import necessary. `lyra/src/game/geometry.test.ts` asserts the numbers the wireframe fixes:
playfield `(432,140,736,680)`, the four corners, the diamond's four midpoints, that `PLAYFIELD_CENTRE` equals
`VANISHING_POINT` (the phase-1 consistency assertion, kept), that every lane's `from` sits exactly on the
spawn box edge and its `to` is its corner, that lane lengths are equal to within a millimetre, and that the
outward unit vectors are unit length. The exact `npm test` glob form is confirmed once and committed — I
verified `tsx --test <single file>` works with the `@/*` alias, and `node --test 'src/**/*.test.ts'` works as
a glob, so the form above is expected to pass; if it does not, the build takes the working form and says
which in the commit message.

**Files:** lyra/src/design/canvas.ts, lyra/src/game/geometry.ts, lyra/src/game/geometry.test.ts, lyra/src/game/types.ts, lyra/src/ui/DesignStage.tsx, lyra/src/spike/playfield.ts, lyra/src/spike/RenderProbe.tsx, lyra/package.json, lyra/tsconfig.json
**Tier:** none

### 2. The audio clock: model, bridge, and the distribution measurement

Build the phase's risk-retiring component, with the model pure enough to test against synthetic streams.

`lyra/src/game/clock.ts` is the model, with no React and no `expo-audio`: `AudioAnchorClock` with
`ingest({audioMs, receivedAtMs})`, `timeAt(nowMs)`, `state()` and `reset()`, implementing exactly the design
in decision 2 — sample rejection (duplicate, non-monotone timestamp, backwards audio position beyond a
tolerance), least-squares rate estimation over a ~2 s window clamped to `[0.98, 1.02]`, monotone output
enforced on `timeAt`, and a `degraded` flag after 250 ms without a sample. `lyra/src/game/clock.test.ts`
drives it with constructed streams and asserts the behaviours that matter: a jittered stream yields a
monotone, smooth `timeAt` with no step larger than the jitter; a 0.1 % rate offset is estimated within
0.02 % over 5 s; a backwards jump is rejected without disturbing the anchor; a duplicate sample is a no-op; a
500 ms gap produces `degraded` and a frozen-but-not-rewinding time; and `timeAt` never decreases across any
of them.

`lyra/src/game/useSongClock.ts` is the bridge and the only file here that imports React, Reanimated and
`expo-audio`. It creates the player for `SONGS[songId].audio` (`createAudioPlayer` with
`updateInterval: 100`, per the phase-1 measured cadence), applies `setAudioModeAsync({playsInSilentMode:
true, interruptionMode: 'doNotMix'})` — the mechanism phase 1 proved with the ringer switch off — and on
each `useAudioPlayerStatus` update feeds `clock.ingest({audioMs: status.currentTime * 1000, receivedAtMs:
performance.now()})` while writing the resulting anchor into three shared values. A `useFrameCallback`
computes `songTimeMs` from the frame's own timestamp (no `performance.now()` in the worklet, since its
availability there is version-dependent and the frame timestamp is strictly better anyway) and publishes it
for the renderer; the JS thread keeps calling `clock.timeAt(performance.now())` for judgement. The hook
returns `{player, songTime (SharedValue<number>), readSongTimeMs(), status, clockState}` and owns teardown
(`player.remove()`), because `createAudioPlayer` never releases itself — the same trap phase 1's audio probe
documented.

`lyra/app/dev/clock.tsx` is a diagnostic route that plays the song, prints the **status-interval
distribution** (count, mean, p50, p95, min, max) and the **anchor error** (the freshest sample's audio
position versus `timeAt` at its arrival, as a running p50/p95/max), and prints `nativeEvent.timestamp`
beside `performance.now()` for a tap so the two domains can be related once, on the device. It has a Copy
button using `expo-clipboard`'s `setStringAsync` — the same report-off-the-phone mechanism phase 1 used.
This route is what closes the gap `device-testing.md` §8 names: phase 1 has a point measurement, this gives
the distribution.

**Files:** lyra/src/game/clock.ts, lyra/src/game/clock.test.ts, lyra/src/game/useSongClock.ts, lyra/app/dev/clock.tsx
**Tier:** none

### 3. Chart format, validation and the generated placeholder chart

Define the format phase 4 will author 15 more charts in, and produce the one chart this phase plays.

`lyra/src/game/chart.ts` holds the schema and a `parseChart(value: unknown): Chart` that throws with the
offending note index — the same discipline as `lyra/src/assets/atlas.ts`, and for the same reason: a wrong
chart should fail loudly at load, not draw nothing. The record is §3.4's, with the header §3.4 asks for:
`{schemaVersion, songId, difficulty, level, levelSuffix?, bpm, offsetMs, notes: [{timeMs, lane, type,
durationMs?, slideDir?}]}`. Load-time rules: times monotonically increasing and inside
`SONGS[songId].meta.schema.lengthMs`; `lane` in 0–3; `type` one of `NOTE_TYPES`; `durationMs` present on
holds and only on holds; `slideDir` on slides and only on slides; break notes permitted anywhere but
intended inside `breakSection`. One documented wart, decided here so phase 4 inherits a settled answer:
**`lane` stays required and is ignored for `break` notes** (they are drawn at `PLAYFIELD_CENTRE`, not on a
lane), because a rectangular record is what makes phase 4's validator table simple, and the validator is
told to exempt break from lane-validity checking rather than the format carrying an optional field.

`lyra/src/game/song.ts` resolves a song and a chart to a playable payload: `SONGS[songId]`'s audio module and
`meta`, the chart, `travelMs` from the note-speed setting, and a `NoteInstance[]` with each note's hit time,
lane, type, end time (holds), and its resolved lane geometry. It also derives the countdown window (from
song start to the first note minus a lead-in) and the outro window (last note's end to
`meta.schema.lengthMs`).

`tools/charts/placeholder.mjs` (run as `npm run charts:placeholder`) writes
`lyra/charts/placeholder/neon-skyline.expert.json` deterministically from
`lyra/assets/audio/songs/neon-skyline.events.json` — no randomness, no clock, sorted output, and
`timeMs = round(sample / 44.1)` exactly per `asset-pipeline.md` §6. Mapping, so all five types are exercised:
**tap** from kicks and snares in sections A and B (thinned to a playable density), **hold** from sustained
bass events using their `durationSamples`, **flick** from offbeat hats at bar ends, **slide** from runs of
consecutive lead eighths (the chain direction is outward along the lane, the default `slideDir: 'outward'`),
**break** from the BREAK section's own events with one break note per bar. Lanes are assigned by a
deterministic walk that never places two notes in the same lane closer than a minimum gap, so the
placeholder is playable by construction. `level: 15`, matching §3.3's Neon Skyline Expert.

`lyra/src/game/chart.test.ts` asserts that `parseChart` rejects a non-monotone chart, a time beyond
`lengthMs`, a lane of 4, a hold without `durationMs`, a tap with a `durationMs`, and a slide without
`slideDir` — and that the committed placeholder passes, is strictly monotone, contains all five note types,
includes at least one break inside `breakSection`, and has no same-lane overlap. A second test re-derives
every tap's `timeMs` from `events.json` and asserts it equals an event's `round(sample/44.1)`, which is the
alignment claim made checkable without the device.

**Files:** lyra/src/game/chart.ts, lyra/src/game/chart.test.ts, lyra/src/game/song.ts, tools/charts/placeholder.mjs, lyra/charts/placeholder/neon-skyline.expert.json, lyra/package.json
**Tier:** none
**Depends-on:** 1

### 4. Judgement, scoring, combo, health, and the session reducer — the rule engine

The arithmetic of the whole game, as pure functions with the tunables in one place.

`lyra/src/game/tuning.ts` is the single file the tuning pass edits: per-difficulty judgement windows
(`perfect`, `great`, `good`, `bad` in ms; defaults Expert `35 / 75 / 110 / 160`, scaled wider on easier tiers
so phase 4's Easy is genuinely easy), the note-speed formula
(`travelMs = clamp(TRAVEL_BASE_MS / noteSpeed, 400, 4000)` with `TRAVEL_BASE_MS = 16000`, giving 1455 ms at
the default 11.0), the hit radius (a design-px radius around each lane's corner target and the central break
target), the scoring table, the combo multiplier ladder, the break multiplier, the health deltas
(`miss −8`, `bad −4`, `good +0.5`, `great +1`, `perfect +1.5`, capped 0–100), the grade thresholds
(`SS ≥ 99.5`, `S ≥ 97`, `A ≥ 94`, `B ≥ 90`, `C ≥ 85`, `D ≥ 70`, else `F`) and the stamp rule
(`allPerfect` if every note is Perfect; `fullCombo` if no Miss and no Bad; else `clear`; `failed` when health
reached zero). Every value carries a comment saying whether it is a wireframe fact or a tuning choice —
because most of them are tuning choices and the doc has to be able to tell.

`lyra/src/game/judgement.ts` turns `(note, inputTimeMs)` into a `Judgement` by comparing against
`note.timeMs` with the windows, and owns input *targeting*: given a pointer's position and time, which
pending note in hit radius it claims — nearest-first within the window, one claim per note, and type rules
(hold needs a press, flick needs an inward velocity component above `FLICK_MIN_SPEED`, slide needs sustained
movement along `laneUnitOutward`, break only accepts touches near `PLAYFIELD_CENTRE`). It also owns
auto-miss: a note whose window has passed by `bad + MISS_GRACE_MS` without a claim is Missed, with the grace
existing so a late-but-timestamped touch is never beaten to the note by the pass. `lyra/src/game/scoring.ts`
computes per-note score (base → combo multiplier → break multiplier), running accuracy, grade and stamp.
`lyra/src/game/health.ts` applies deltas with the floor and cap, and reports `depleted`.
`lyra/src/game/session.ts` is the reducer over an immutable `GameplayState`: `start`, `input`, `advanceTo`,
`pause`, `resume`, `restart`, and the derived `outcome: 'countdown' | 'playing' | 'cleared' | 'failed' |
'paused'`, producing a `GameplayResult` — one judgement per note, as decision 3 requires.

Tests, and this is the milestone's real payload: window boundaries at exactly ±35/±75/±110/±160 landing in
the inclusive tier; a note Missed exactly once and never twice; combo incrementing, breaking on Miss and Bad,
and never exceeding the note count; health depleting to `failed` and never below zero; grade thresholds at
their exact boundaries including `SS` at 99.5 and `F` on a failure regardless of accuracy; accuracy equal to
a hand-computed value for a small fixed chart; a hold downgraded one tier on an early release and missing on
a drop-out; a flick rejected when the movement is outward; the break note rejected outside
`breakSection` and outside the central radius; and the invariant that **the sum of the five judgement counts
equals the note count** for every random-ish sequence the test constructs.

**Files:** lyra/src/game/tuning.ts, lyra/src/game/judgement.ts, lyra/src/game/scoring.ts, lyra/src/game/health.ts, lyra/src/game/session.ts, lyra/src/game/judgement.test.ts, lyra/src/game/scoring.test.ts, lyra/src/game/health.test.ts, lyra/src/game/session.test.ts
**Tier:** none
**Depends-on:** 1, 3

### 5. The Skia playfield: lanes, hit targets, five note types, and the HUD

Draw the real wireframe playfield at production fidelity, driven by the clock and a scripted note list — no
input yet, so this milestone is purely about the picture.

`lyra/app/game.tsx` is the route: `DesignStage` at the root (its render prop supplies `StageMetrics`),
`Canvas` inside it at the stage's exact size, `RENDER_BACKEND` read from
`lyra/src/config/renderBackend.ts` (currently `'skia'`) with a named error if it is ever not `'skia'`, so
nobody assumes an SVG gameplay renderer exists. §3.2's geometry is already exact in `geometry.ts`; this
milestone only draws it. `lyra/src/render/Playfield.tsx` composes the song background
(`BACKGROUNDS[songId]`, 2400×1000, bled to fill the stage per §3.8, with an opacity/brightness factor read
from the settings default of 50 so phase 5's slider has a consumer already), the four lane rays from the
spawn box to the corners, the diamond outline from `PLAYFIELD_DIAMOND_PATH`, and the four hit targets as
rings at `PLAYFIELD_CORNERS` — plus the break target at `PLAYFIELD_CENTRE`. `lyra/src/render/NoteSprite.tsx`
draws any note from `NOTE_SKIN_ATLAS`: `useImage(NOTE_SKIN_ATLAS.image)` (verified against the pinned
`@shopify/react-native-skia@2.14.0` typings: `useImage(source, onError) => SkImage | null`), then each frame's
rect from `frameFor(skin, type)` — scaling by the atlas's source size, anchoring with `anchorX/anchorY`
against the frame (not the cell), rotating by `laneAngleDeg` so the slide's vertical chevron chain and the
flick's inward arrow both read correctly along a diagonal lane, mirroring by 180° for `slideDir: 'inward'`,
and scaling with perspective as the note travels outward (`noteRadiusAt`'s intent, reimplemented against the
chart's real progress). Holds use the 9-slice: the head cap is fixed art, the body stretches along
`nineSlice.stretchAxis` to the note's duration so a long hold is visibly longer than a short one — the reason
`atlas.ts` insists holds carry insets. Notes also need a short alpha ramp over the first ~8 % of travel, or
they pop into existence at the spawn box edge. `lyra/src/render/Hud.tsx` draws the wireframe's HUD as RN
`Text`/`View` over the canvas at the spec's own `bounds_pct` values — score label `{31,10,10,5}` and value
`{30,14,14,6}`, combo label `{49,13,9,5}` and value `{50,17,7,5}`, judgement text `{48,21,12,5}`, the pause
button at `{60,11,4,6}` (kept clear of the playfield edge per `A_PAUSE`), and the health bar at
`{38,83,24,4}` per `A_HEALTH`. The judgement pop and combo punch are phase 8; this milestone shows the text
and a static-width bar fill so the state is legible.

`lyra/src/render/playfield.test.ts` covers what is checkable without eyes: that progress maps to the spawn
point at 0 and the corner target at 1, that a note past its time is drawn beyond the target rather than
disappearing, that the sprite's destination rect is inside the stage for every lane at every progress, and
that a hold's stretched body length is monotone in its duration. Visual quality itself is the tuning pass's
and phase 8's judgement.

**Files:** lyra/app/game.tsx, lyra/src/render/Playfield.tsx, lyra/src/render/NoteSprite.tsx, lyra/src/render/Hud.tsx, lyra/src/render/playfield.test.ts
**Tier:** none
**Depends-on:** 1, 2, 3, 4

### 6. Input and the playable loop: five gestures, countdown, and the song-clear outro

Make it a game. After this milestone the placeholder chart is playable end to end on the phone.

`lyra/src/input/GameSurface.tsx` is one full-stage `View` using React Native's responder system (decision 4)
over the canvas, tracking every pointer by `identifier` from `onResponderGrant/Move/Release` with
`nativeEvent.changedTouches[].timestamp` and `locationX/locationY` converted from stage px into design px via
`StageMetrics.scale`. It emits `(pointerId, timeMs, designPoint, phase)` into the session reducer and holds no
game logic itself — which is what makes the `react-native-gesture-handler` fallback a one-file swap. The five
gestures, each judged by `judgement.ts` and never by the surface: **tap** (grant inside a target's hit radius
within the window), **hold** (grant inside the target, contact maintained while the note's body passes, release
measured against the note's end), **flick** (grant plus a velocity whose dot with `−laneUnitOutward` exceeds
`FLICK_MIN_SPEED`), **slide** (grant plus sustained movement along `laneUnitOutward` across the note's chain),
**break** (grant inside the central radius inside the break note's window). `lyra/app/game.tsx` also gains the
countdown (3-2-1-SONG over the derived pre-roll, driven by `songTimeMs`, with the audio already playing so the
player hears the intro), the song-clear outro (a "SONG CLEAR" card over the tail from the last note to
`meta.schema.lengthMs`, then the handoff milestone 7 completes), the `gestureEnabled: false` route option on
`/game` so the iOS back-swipe cannot steal a corner gesture, and `expo-keep-awake`'s `useKeepAwake()` during
play — one call, verified available in Expo Go's bundled set, and it prevents an auto-lock from eating the
single tuning session. Song start seeks to 0, waits for `status.currentTime > 0` before starting the clock,
and treats a stall of more than 1 s during play as a pause (auto-opening the pause menu) so an interruption
cannot leave a stuck screen.

Tests: the session reducer's transition table (`start → countdown → playing → cleared` and
`playing → failed` and the pause/resume round trip), a simulated input sequence through the surface's pure
conversion function proving stage→design coordinates round-trip through `scale`, and the guard that
`advanceTo` is idempotent for a repeated `songTimeMs` so a doubled frame cannot double-judge.

**Files:** lyra/src/input/GameSurface.tsx, lyra/src/input/GameSurface.test.ts, lyra/src/game/session.ts, lyra/app/game.tsx, lyra/app/_layout.tsx, lyra/package.json
**Tier:** none
**Depends-on:** 1, 3, 4, 5

### 7. Pause menu, restart, quit, and the result handoff

Close the loop so a run has a beginning, an end and a way out.

`lyra/app/pause.tsx` is a transparent-modal route (`presentation: 'transparentModal'`, `animation: 'fade'`) as
§5.2's route list requires, so gameplay stays mounted underneath and the player's audio position survives.
It reads the session from the module store rather than route params, and offers Resume / Restart / Quit, with
Restart resetting the reducer and re-seeking the audio to 0, and Quit routing to `/select`. Restart and Quit
are the two places the audio teardown must be exact: exactly one `player.remove()` and no double navigation,
which is why both go through one `endSession()` path in `lyra/src/game/session.ts`. Pause before `player.pause()`
freezes the clock's accounting (the clock is not advanced while paused), and resume re-anchors on the first
post-resume sample rather than extrapolating across the gap — the same 250 ms re-acquisition window the clock
already handles. If the transparent modal misbehaves in Expo Go, the documented fallback is an in-screen
overlay in `game.tsx`; the milestone records which was used.

`lyra/app/select.tsx` is the minimal stand-in described in decision 5: four song cards from `JACKETS`, four
difficulty medallions from `DIFFICULTY_IDS` with §3.3's level numbers, and a Begin that pushes
`/game?song=neon-skyline&difficulty=expert`; every other combination shows "chart not in this phase yet" rather
than navigating into a missing file. `lyra/app/results.tsx` renders the `GameplayResult` from the module
store: score, accuracy to two decimals, grade letter, the stamp word, the five judgement counts, max combo, and
`FAILED` when health emptied — the minimum phase 6 needs in order to keep the contract while replacing the
screen.

Tests extend `session.test.ts`: restart returns to a pristine countdown state with the same chart; pause
freezes `outcome` and resume returns to `playing` without advancing the note cursor; health depletion produces
`outcome: 'failed'` with `grade: 'F'` and `stamp: 'failed'` exactly once; quitting mid-song yields no result
object.

**Files:** lyra/app/pause.tsx, lyra/app/results.tsx, lyra/app/select.tsx, lyra/src/game/session.ts, lyra/src/game/session.test.ts
**Tier:** none
**Depends-on:** 4, 6

### 8. Diagnostics overlay, offset calibration, and the tuning document's method

Make the single device session productive by putting every number it needs to produce on the screen.

`lyra/src/game/diagnostics.ts` accumulates, from the live session and without touching the reducer's
correctness: the clock's status-interval distribution and anchor-error distribution (p50/p95/max), the
signed timing delta for every judged note (so a systematic early/late bias is visible as a mean, separate
from the scatter), a per-note-type breakdown (a flick that is always 20 ms late means the velocity threshold
is wrong, not the offset), the count of inputs that arrived after their note was already Missed (the one
number that says the JS thread is too slow), and the reported frame rate. `lyra/src/render/DevOverlay.tsx`
renders it as a compact two-column panel over the HUD, toggled by a long-press on the pause button so it can
never be hit accidentally mid-song, with a **Copy report** button (`expo-clipboard`, already a dependency) that
copies a plain-text block in the phase-1 report style — one line per measurement, plus one `PASS|FAIL|NOT-RUN`
row per gesture — so the tuning session's evidence reaches the repository as text.

The overlay also carries a **calibration mode**: play a metronome-like 30-second pass of taps on the beat with
no chart, and the mean signed delta is the recommended `offsetMs` (positive offset means "audio is late relative
to the visuals", matching the sign convention the setting uses). This is what turns the Offset setting from a
guess into a measurement, and it is the phase's answer to the residual bias decision 2 describes.

`lyra/docs/gameplay-tuning.md` is written here, complete except for the recorded cells: what the document
proves and does not; the run instructions (both the `npm start` route and the `/dev/clock` route); the
measurement table with `TBD` cells for the two distributions; the per-gesture table; the calibration result;
the list of tunables in `tuning.ts` with their current values and a column for the tuned value; the retirement
criterion (p95 ≤ 12 ms, max ≤ 30 ms) and where to record whether it was met; and the fallback ladder from
§5.1 in case it was not.

**Files:** lyra/src/game/diagnostics.ts, lyra/src/render/DevOverlay.tsx, lyra/app/game.tsx, lyra/docs/gameplay-tuning.md
**Tier:** none
**Depends-on:** 5, 6

### 9. The tuning pass, the clock verdict, and the completed document

The phase gate, and the only milestone that needs a phone. Run in a fixed order, easiest first, so confidence
is high before the risky measurement: `/dev/clock` (read the distributions off the screen and copy the block) →
song start, countdown, first notes (tap only) → holds → flicks → slides → the break section → health depletion
(play deliberately badly to confirm the failed path routes to Results exactly once) → pause, restart, resume,
quit. Every check is recorded in the overlay's report, the session **continues past a failure**, and the report
block is pasted back so `gameplay-tuning.md` can be filled from it rather than from memory.

Then commit the tuning: if the calibration says the offset is not zero, or the distributions say the travel
time is wrong, or a gesture's per-type delta is systematically biased, the change is a constant edit in
`lyra/src/game/tuning.ts` and a row in the document. If the clock misses the retirement criterion, the
document says so, the fallback from decision 2 is recorded as the decision to make, and **the phase ends
ungreen** — the description's whole premise for landing gameplay in phase 3 is that the timing risk gets
settled honestly here rather than discovered at phase 8.

Machine-checkable closing gate, so the milestone is not purely a person's word: `gameplay-tuning.md` contains
no `TBD` and no `not recorded`, has the two distributions filled with numbers, one row per gesture, and either a
"met" or a "not met" against the retirement criterion with the actual figures beside it; and the full headless
gate passes one more time.

**Files:** lyra/src/game/tuning.ts, lyra/src/game/clock.ts, lyra/docs/gameplay-tuning.md
**Tier:** none
**Depends-on:** 2, 4, 8

## Verification

This project declares **no check tiers** — there is no `.agent/checks.json` in the worktree — so every milestone
is `**Tier:** none` and nothing is harness-gated. Verification is the terminal plus, once, the person's hands.
If tiers should exist, `.agent/checks.json` must be created before the build turn starts (open question 9).

**Headless gate, run at the end of every milestone** (all must pass; the run does not carry a broken tree into
the next milestone):

```bash
cd lyra && npm install                        # once, milestone 1 only; needs the npm registry
cd lyra && npm run deps:check                 # installed native modules still match Expo Go's bundled pins
cd lyra && npm run typecheck                  # tsc --noEmit, strict
cd lyra && npm test                           # tsx --test — the pure engine's unit tests
cd lyra && npx expo-doctor                    # config / plugin / dependency sanity
cd lyra && npx expo export --platform ios --output-dir dist   # every route still bundles
```

`npm test` and `expo export` are the load-bearing pair. `npm test` is the only thing that can prove a
judgement window lands where it claims — a person cannot feel a 35 ms boundary — and `expo export` is what
catches a route or import that a device would otherwise discover, which phase 1 and phase 2 both relied on.
`lyra/scripts/check-bundle-assets.mjs` (`npm run bundle:check`) stays available and should be re-run at the
end of the phase, since gameplay now imports more of the registry.

**On-device pass conditions, recorded in milestone 9:**

| Check | Pass condition, observed on the phone |
|---|---|
| Clock distribution (`/dev/clock`, ms 2) | Status interval and anchor error both print a real distribution; anchor error **p95 ≤ 12 ms and max ≤ 30 ms** over a full song |
| Countdown and first note | Countdown is legible, the audio is already playing, and the first tap note arrives at the target on the beat rather than early or late |
| Tap | Notes are hittable by eye; the judgement text agrees with what was heard |
| Hold | Pressing and holding to the end scores a good tier; releasing early visibly downgrades; dropping out misses |
| Flick | An inward swipe is accepted and an outward one is not |
| Slide | A sweep along the lane is accepted; no touch at all misses |
| Break | The break note is hittable at the centre and visibly distinct from the lane notes |
| Health | Deliberately missing drives the bar to zero and routes to Results once, with `FAILED` |
| Pause | Pause stops the music and the notes; Restart returns to the countdown; Quit reaches `/select` |
| Feel | The person's own verdict: is this playable by a first-time tester |

## Risks and edge cases

1. **The tuning session is a person's, and there is exactly one of it in the phase.** Mitigation is the whole
   reason milestone 8 exists: every number the session needs is a readout with a Copy button, and the report
   format is phase 1's, which worked. Residual risk: a session lost to an infrastructure problem (Expo Go
   version, Wi-Fi, auto-lock) costs the tuning, not the code — because milestones 1–8 are all machine-gated.
2. **Audio output latency is not constant.** Speaker, wired and Bluetooth routes differ by up to ~300 ms, and
   the offset is only correct for the route it was measured on. `gameplay-tuning.md` must record which output
   was used, and the calibration should be re-run if the tester changes it. This is the single most likely
   cause of "it felt off" that is not the clock's fault.
3. **The clock could meet its criterion and the game could still feel wrong.** The distribution measures the
   *clock*, not the *chart*, not the note-speed formula, and not the hit radius. That is why milestone 8 also
   records per-note-type signed deltas: a systematic bias in one type with a clean clock points at the
   gesture threshold, and the tuning doc must separate those two failure modes rather than blaming the clock.
4. **Touch handling runs on the JS thread.** A busy JS thread delays *when* the handler runs, not *when* the
   event happened — the native timestamp preserves the truth — but a long task can still delay the *render*
   and can let `advanceTo` auto-miss a note before a late touch lands. Mitigations: rendering is entirely on
   the UI thread (no JS work per frame), the auto-miss grace (`bad + MISS_GRACE_MS`) absorbs late handling,
   and diagnostics counts "inputs that arrived after their note was missed" so the problem is measured instead
   of argued about.
5. **The four hit targets are at the playfield corners, which are near the screen edges.** iOS's own edge
   gestures and the corner-tap affordances compete there, which is the one place this layout is genuinely
   awkward. Mitigations: `gestureEnabled: false` on `/game`; hit radii biased inward from the exact corner
   rather than centred on it; and the tuning pass watches specifically for flicks and slides on the left
   corners.
6. **Multi-touch is required and is easy to get subtly wrong.** A hold sustained while a tap happens must not
   be stolen by the second pointer, and a second finger must not register as a flick. Pointer identity comes
   from `changedTouches[].identifier`; the reducer keys holds by pointer, and the tests drive a two-pointer
   sequence to prove it.
7. **Pause is a route, and a route can unmount the game.** §5.2 lists `pause` as a route, so it is built as a
   transparent modal; if Expo Go misbehaves with `presentation: 'transparentModal'`, the fallback is an
   in-screen overlay. Either way the audio teardown must happen exactly once, which is why Restart and Quit
   share one `endSession()` path.
8. **Interruptions and backgrounding.** A call or notification pauses the audio session; the clock will stall
   and then resume with a large jump. Phase 8 owns the edge-case sweep, but phase 3 must not hang: a stall
   over 1 s auto-pauses, and the clock's 250 ms re-acquisition window prevents a jump from judging notes
   spuriously.
9. **`expo-audio`'s `currentTime` could turn out to be less reliable than 32.6 ms suggested.** It is one point
   measurement, which is exactly what `device-testing.md` §8 warns about. Milestone 2's `/dev/clock` route
   produces the distribution *before* any tuning depends on it, so this is discovered in milestone 2 or 9,
   not at phase 8.
10. **Two stand-in routes sit in the tree.** `app/select.tsx` and `app/results.tsx` are placeholders for phases
    5 and 6. Both carry a header comment naming the phase that replaces them, and the tuning doc repeats it.
    The failure this prevents is a reviewer believing Song Select and Results were delivered.
11. **The placeholder chart could be mistaken for a §3.4 deliverable.** It lives under
    `lyra/charts/placeholder/`, is generated, and phase 4 must exclude that directory from `charts:check`.
    Phase 4 also owns `tools/validate-charts/`; this phase's generator lives in `tools/charts/` so the two
    never collide.
12. **`npm install` needs the registry.** It is reachable now (`npm view expo version` → `58.1.0`), and `tsx`
    installs cleanly. If it stops being reachable, milestone 1 cannot add the test script and everything
    downstream is un-gated — better known at milestone 1 than at milestone 9.
13. **`allowImportingTsExtensions` and `types: ["node"]` alter the global type environment.** Adding Node's
    types to an Expo project can surface `setTimeout`/`console` overload differences. The build turn should add
    them and let `typecheck` tell it whether the app code needs adjusting; the alternative (a separate
    `tsconfig.test.json`) is documented here as the cleaner fallback if the single config gets noisy.
14. **Skia is the only gameplay renderer built.** `RENDER_BACKEND` is `'skia'` and verified green on the
    device, so phase 3 does not build a second full renderer; the geometry stays renderer-agnostic so a
    fallback remains possible. Anyone reading §5.1 in isolation would expect an SVG gameplay path to exist — it
    does not, and `game.tsx` says so with a named error rather than silently rendering nothing.

## Open questions that need a decision

1. **What is the note-speed slider's range?** §3.5 says ±0.1 steps from a default of 11.0 but not the bounds.
   This plan assumes `travelMs = 16000 / noteSpeed` clamped to 400–4000 ms, which makes 11.0 → 1455 ms and 1.0 →
   16 s (absurd). If the slider will span 1–20, the formula should be rebased so both ends are sane; tell me
   the range and milestone 4 fixes the constant instead of phase 5 discovering it.
2. **Are these judgement windows acceptable as the starting point?** Expert `Perfect ±35 / Great ±75 / Good
   ±110 / Bad ±160` ms, scaled wider on easier tiers. They are chosen to sit inside the clock's retirement
   criterion with headroom, not from a reference game — if you have target values, milestone 4 should start
   from them.
3. **Entering gameplay through a `/select` stand-in, or from the existing harness?** I recommend the stand-in,
   because it is the real eventual flow and it hands phase 5 the route path; the cost is one throwaway screen.
4. **Pause as a transparent-modal route (`app/pause.tsx`) or an in-screen overlay?** §5.2 lists `pause` as a
   route, so the plan follows it, with the overlay as a documented fallback. If you would rather not depend on
   transparent-modal behaviour in Expo Go, say so and milestone 7 builds the overlay instead.
5. **Is a generated placeholder chart acceptable?** §3.4's "hand-authored, not algorithmically dumped" applies
   to the 16 real charts; this phase's single placeholder is derived from the synth's own `events.json` so its
   onset alignment is exact by construction, and phase 4 replaces it. If you want the placeholder hand-written
   too, milestone 3 changes shape (and loses the alignment-by-construction property).
6. **Hit feedback in phase 3 or phase 8?** This plan wires no haptics and no tap SFX, because §3.6 and the phase
   list put sound design and haptic tuning in phase 8. But a rhythm game with silent hits is genuinely harder
   to judge during tuning, so there is an argument for the tap SFX only (one `createAudioPlayer` per lane, one
   line each) as a tuning aid. My recommendation: leave it to phase 8, and record it as a known limitation in
   `gameplay-tuning.md` so the tester is not surprised.
7. **Is p95 ≤ 12 ms / max ≤ 30 ms the right retirement criterion?** It is derived from leaving headroom inside
   a ±35 ms Perfect window. If you want a stricter (or looser) bar, it changes what milestone 9 can declare
   green and should be set before the session, not after seeing the numbers.
8. **Adding `tsx` and `@types/node` as dev dependencies** — required for the Node test runner to handle `enum`,
   extensionless imports and the `@/*` alias (all three verified failing or working as described). Confirm that
   is acceptable, since it means `npm install` must succeed in milestone 1.
9. **Create `.agent/checks.json` before the build?** The description names tiers for `typecheck`, `charts:check`
   and `assets:build`. Tiers must be declared by the project to be usable, so this plan is `none` throughout and
   leans on the shell commands above. If you want gates, that file must exist before the build turn starts and
   this plan should be re-issued with a `typecheck` (or `test`) tier on every milestone.
10. **How will the tuning report reach the repository?** The plan assumes the overlay's **Copy report** block is
    pasted into the conversation and the run fills `gameplay-tuning.md` from it, with "read the screen and type
    the numbers" as the fallback if the clipboard is awkward on the phone — the same question phase 1 asked and
    answered the same way.
11. **Do the phase-1 spike routes survive phase 3?** This plan leaves `app/spike/*` and `app/dev/clock.tsx`
    in place as diagnostics; the spike is disposable by design and phase 7 adds a proper diagnostics surface.
    Say if you would rather they be deleted once gameplay is playable.
