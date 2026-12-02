# Phase 9 — Polish and device QA: Implementation Plan

## What this phase delivers

The approved description's phase 9 is one sentence, and it names ten things plus a closing run:

> Particles, hit effects, break supernova, combo punch, sound design, haptic tuning, accessibility
> labels, performance on-device, and edge cases (interruptions, backgrounding, insufficient coins,
> sold-out items). Then a full manual playthrough of every flow on the iPhone, written up as the run
> instructions in `lyra/docs/device-testing.md`.

Read as a checklist, with the clause each milestone answers:

1. **Particles** — the description's §3.6 "particles on hit", inside the gameplay canvas.
2. **Hit effects** — per-note-type feedback at the hit target, so a hit is *seen* as well as scored.
3. **Break supernova** — `01_gameplay_screen.json#A_BREAK`: "Faint white star appears, center star
   expands to fill the outer rim."
4. **Combo punch** — §3.6's "judgement pop animation, combo counter punch, health-bar shake on damage".
5. **Sound design** — §3.3's seven SFX, of which four are wired today and three are not.
6. **Haptic tuning** — §3.6's five-cue map plus the master toggle §3.6 adds "not in the sketch".
7. **Accessibility labels** — every control named, every state announced.
8. **Performance on-device** — a measured frame rate under the heaviest chart with effects on, and a
   budget that keeps it there.
9. **Edge cases** — interruptions, backgrounding, insufficient coins, sold-out items.
10. **The full playthrough**, written as run instructions in `lyra/docs/device-testing.md` and run.

**Not this phase.** No new dependency: `expo-haptics@~58.0.8`, Skia `2.14.0`, `react-native-reanimated`
`4.7.1`, `expo-audio` and `expo-battery` are all installed, so this phase adds nothing to
`package.json` — a deliberate contrast with phase 8's two new native modules and their launch risk.

No asset regeneration is expected either. The three unwired SFX already exist in `lyra/assets/audio/sfx/`
(`break-charge.m4a`, `ui-tick.m4a`, `stamp-hit.m4a`), and particles and the supernova are Skia drawing
rather than raster, so the pipeline is not this phase's. **If** a milestone does find it needs a new
sound or texture, the description's rule applies: it goes in `tools/synth/` or `tools/artgen/` and is
regenerated with `npm run assets:build`, never hand-added to `lyra/assets/`.

Charts are frozen input, and `docs/gameplay-tuning.md` is untouched (see §"The inherited reds", below).

The phase ends with **a phone that has been played through every flow, and a document that says how to
do it again**.

---

## Repository state this plan is written against

Verified in this worktree at **`d827e33`** ("Build milestone 8 of phase 8: The schema document, the
end-to-end session, and the record of both"), working tree clean. `lyra/node_modules/` is **absent**, so
`npm install` runs once before anything typechecks, tests or bundles.

### What exists and is this phase's input

**The judgement seam, twice, and both are documented as the only place to stand.** `app/game.tsx` has
one effect keyed on `state.lastJudgedTiming` feeding `diagnostics.onJudged`, and a second keyed on
`state.lastJudgedIndex`/`state.lastJudgement` that appends the telemetry `judgement` event. The second is
the effect a hit effect belongs beside: it fires exactly once per judged note *including auto-misses*, and
`state.config.notes[lastJudgedIndex]` is the `NoteInstance` — `{index, timeMs, lane, type, geometry,
target}` — so a burst has its lane, its type and its target without touching geometry arithmetic in the
route. `sIts` header states the rule this phase inherits: nothing may be appended from `onSample`, from
`useSongClock`'s worklet or from `input()`.

**The note geometry, already exact.** `src/game/geometry.ts` exports `hitTargetCentre`, `laneAngleDeg`,
`laneLength`, `laneUnitOutward`, `PLAYFIELD_CENTRE` and `LANES`; `src/game/tuning.ts` exports
`HIT_RADIUS_DESIGN_PX = 80`, `BREAK_RADIUS_DESIGN_PX = 170` and `hitRadiusPxFor`. `NoteSprite.tsx`
already demonstrates the pattern this phase's effects must follow: one `useDerivedValue` per moving thing,
written on the UI runtime, driven by the `songTime` shared value, with everything that does not move
computed once at mount on the JS thread.

**The render split, and the scope guard that enforces it.** `src/render/Playfield.tsx` draws the static
art, and `playfield.test.ts` reads it and `songPalette.ts` with comments stripped and **fails if either
contains** `songTime`, `Judgement`, `diagnostics`, `useDerivedValue` or `useFrameCallback`. So the effects
cannot be a prop threaded into `Playfield`: they must be a **sibling Skia node** inside `app/game.tsx`'s
`<Canvas><Group transform>`, exactly where `<NoteLayer>` already sits.

**The HUD, and the motion it does not have.** `src/render/Hud.tsx` is RN `Text`/`View` at the wireframe's
`bounds_pct`, taking `{score, combo, health, judgement, canvas, scale, pauseEnabled, onPause,
diagnosticsOpen, onToggleDiagnostics}`. Its header is explicit: "the judgement pop, the combo punch and
the score's count-up are phase 8's" — stale numbering, but the substance is this phase's, and nothing in
it animates today. `src/ui/theme.ts#motion` holds the *menu* kit's tokens (`pressSink`, `pressMs`,
`sweepMs`, `dividerSweepMs`, `heroMs`, `stampMs`, `xpFillMs`), each with a named caller, and its header
states the rule: a token with no caller is how a design system starts to rot.

**The audio ownership map, which is the sound-design milestone's real constraint.** Three owners exist:
`src/audio/MenuBgmHost.tsx` owns the menu loop (mounted in `app/_layout.tsx`, gated by
`menuBgm.ts#MENU_BGM_ROUTES`), `src/game/useSongClock.ts` owns the song with a `doNotMix` session, and two
routes own one-shot players of their own — `app/game.tsx` creates the three `TAP_VARIATIONS` players once
per run and releases them on unmount, and `app/shop-item.tsx` creates `SFX['purchase-chime']` the same way
with an idempotent `try/catch` removal. `src/assets/registry.ts#SFX` holds seven entries; consumers today
are `tap-1/2/3` (game) and `purchase-chime` (Shop). **`break-charge`, `ui-tick` and `stamp-hit` have no
consumer at all.**

**The guards that will go red the moment sound reaches a new screen, each with its reason written down.**
`rewardsScreen.test.ts` asserts `app/rewards.tsx` contains none of `expo-audio`, `menuBgm`, `SFX`
("the bar is silent by decision 10"); `menuScreens.test.ts` asserts `app/index.tsx` and `app/home.tsx`
create no player and import no `expo-audio`; `shopScreen.test.ts` and `customizationScreen.test.ts` say
the same for their screens; `settingsScreen.test.ts` forbids `createAudioPlayer`, `setAudioModeAsync`,
`useSongClock` and `Haptics.` in Settings. These are **phase 6/7 assertions this phase is allowed to
lift** — and must lift deliberately, recording why in `wireframe-mapping.md`, because a red test with no
recorded reason reads as a regression.

**Haptics: one caller, and it is not gameplay.** `expo-haptics` is imported by exactly one non-probe file:
`app/customization.tsx`, which fires `Haptics.selectionAsync()` on a successful equip, gated on
`snapshot().settings.haptics`, with the promise `.catch`ed and the call gated on `result.ok`. The setting
itself already exists — `src/state/settings.ts` carries `haptics: boolean`, `HAPTICS_DEFAULT = true`, and
`settingsScreen.test.ts` asserts the row is the one control the sketch does not draw. So this phase adds
**no setting**; it makes the existing one mean something for gameplay.

**The settings read-once rule.** `wireframe-mapping.md`'s "The settings read happens once per run" is
load-bearing here: Note Speed, Offset, Background Brightness, Tap Sounds and SFX Volume are resolved at
run mount in `app/game.tsx` via `profileSnapshot()`. Haptic gating must join that group or consciously
diverge from it, and either way the difference is a playthrough observation.

**The stall machinery, which is *not* backgrounding.** `app/game.tsx` runs a 250 ms watchdog
(`STALL_WATCHDOG_MS`) and calls `isStalled({anchorAgeMs, status})` from `src/game/countdown.ts`; a stall
auto-opens `/pause`. `useSongClock.ts` gates its render worklet on `playing` precisely so a pause cannot be
extrapolated into `songTime` — and `songTime` is **monotone**, so an extrapolation is unrecoverable
within a run. Nothing in either file listens to `AppState`. `SaveHost` and `TelemetryHost` do, but only to
flush writes.

**The host-placement assertions a new host must not break.** `save.test.ts` asserts
`audioAt < saveAt < stackAt` by index into `app/_layout.tsx`, and `telemetryScreens.test.ts` asserts
`audioAt < saveAt < telemetryAt < stackAt`. `skinDetailScreen.test.ts` asserts there are **exactly three**
`presentation: 'transparentModal'` registrations (`/pause`, `/shop-item`, `/seq`).

**The refusals, already complete.** `src/state/economy.ts#purchaseMessage` has a line for all five
`PurchaseOutcome` kinds — `purchased`, `insufficient` ("need 10,000 · you have 123"), `already-owned`,
`sold-out`, `unknown-item` — and `equipMessage` covers both equip refusals. `app/shop.tsx` draws a
sold-out card as a plain `View`, so there is no press to intercept. **So the "insufficient coins" and
"sold-out items" halves of the edge-case clause need no new code**: they need to be *walked on the phone
and recorded*, which is milestone 10's job, and fixed there if the walk finds a gap.

**The measurement instrument.** `src/render/DevOverlay.tsx` renders a frame rate from a `useFrameCallback`
worklet and a 4 Hz tick, and `src/game/diagnostics.ts` accumulates the clock distributions, the signed
mean by note type and `lateInputCount`. The overlay is opened by a long press on the pause button and
copies a report block to the clipboard. §3.6's "performance on-device" therefore has a meter; what it
lacks is a budget and a recorded run.

**The chart headroom, for the effect budget.** `npm run charts:check` reports per chart's max simultaneous
note count (`tools/validate-charts/budget.mjs`), so the particle cap can be set against a real number
rather than a guess: the heaviest shipped chart is Neon Skyline Expert at 199 notes.

### What does not exist, and is this phase's to create

Any particle, burst, supernova, punch, shake or hit effect in any form; any file under
`lyra/src/render/effects/`; any haptics call in gameplay; any `ui-tick`, `stamp-hit` or `break-charge`
consumer; any `AppState` handling during a run; any accessibility audit; any effect budget or recorded
frame-rate figure; and `lyra/docs/device-testing.md` §12 and §13.

### The inherited reds, named so nobody reads them as this phase's

1. **`app/sus.tsx` does not exist.** `src/ui/TestKitPanel.tsx` pushes `/sus`, and phase 8's milestone 6
   landed only the pure half (`src/telemetry/sus.ts`). Pressing "SUS questionnaire" in Settings today
   reaches expo-router's unmatched-route screen. `src/ui/susScreen.test.ts` does not exist either.
   **This is phase 8's, not phase 9's** — and milestone 10 has to walk it. Open question 1.
2. **`src/telemetry/sus.ts` has zero import lines**, and `telemetryScreens.test.ts` asserts every
   non-test `.ts` in `src/telemetry/` has at least one import specifier. `npm test` fails on it.
3. **`src/state/cosmetics.test.ts` asserts `[...SKIN_IDS]` equals `['default', 'primary']`**, which phase
   6 widened to four. `npm test` fails on it.
4. **`npm run doc:check` exits 1**: `docs/gameplay-tuning.md` §9 still says `not chosen`, which is phase
   4's owed device decision. This phase must not edit that document and must not "fix" the finding.
5. **`npm run bundle:check` exits 1 at this head** with `No platforms are configured to use the Metro
   bundler in the project Expo config.` It runs `expo export` and `node_modules/` is absent, so this is
   most likely an artefact of the missing install — re-run it after `npm install` and, if it still fails,
   record it as pre-existing rather than chasing it inside this phase.

`npm test`'s two reds are the reason milestone 1 is not purely the feedback vocabulary: a phase whose
gate is "the suite is green, then this" cannot be reviewed against a suite that starts red.

---

## The technical decisions this plan makes

These are the choices a build turn would otherwise invent six different ways. Each names what it costs.

### 1. Effects are a sibling Skia node driven by `songTime`, never a prop into `Playfield`

`playfield.test.ts`'s scope guard is the constraint, and it is a good one: `Playfield.tsx` is static art
and must stay static, or every future change to it risks a clock read that makes the picture and the judge
disagree. So:

- `src/render/effects/bursts.ts` — **pure**, no React, no Skia: `BURST_LIFETIME_MS`, `BURST_SLOTS`,
  `burstFor(note, judgement, atMs)`, `burstOpacity(burst, songTimeMs)`, `burstRadius(...)`,
  `burstSeedFor(noteIndex)` and a `spawnBurst(slots, burst)` that writes into a fixed ring buffer and
  returns the new slots plus the count it displaced. All Node-testable, which is the only way the
  lifetime/opacity/ring arithmetic gets pinned.
- `src/render/effects/EffectsLayer.tsx` — the Skia half. Fixed `BURST_SLOTS` children (a constant, so the
  hook order is static), each a `useDerivedValue` reading the shared slot and `songTime`, exactly
  `NoteSprite`'s idiom. It draws, and decides nothing.
- Spawning is a **JS-thread write in `app/game.tsx`'s existing judgement effect** — one array write per
  judged note, inside the effect that already exists. It never touches `onSample`, the worklet or
  `input()`.

**Because lifetime is `songTime` and not wall clock, a pause freezes every burst.** That is the correct
behaviour (the run is frozen; an effect that outlived it would be feedback for something that did not
happen) and it comes free from reading the same shared value the notes do.

**Cost:** a fixed slot array and a "no slot free, drop the oldest" policy. **What it buys:** the effects
cannot desynchronise from the notes, and the arithmetic is a Node test.

### 2. Feedback is a vocabulary, and the device halves are one file each

Two things in this phase are "a cue fires somewhere": haptics and one-shot sound. Both get the split this
repository already uses three times (`record.ts`/`logSession.ts`, `sus.ts`, `menuBgm.ts`):

- `src/feedback/cues.ts` — **pure, import-free**: `HapticCue` (`tapHit`, `flickTick`, `breakImpact`,
  `fullCombo`, `healthCritical`), `hapticCueForNote(type, judgement)`, `shouldFireHaptic(settings)`,
  `healthCriticalCrossed(previous, next, threshold)`, `sfxGainFor(settings)`.
- `src/feedback/haptics.ts` — the one file that imports `expo-haptics`. `fireHaptic(cue)` maps each cue to
  one call, swallows a rejection with a `console.warn` (a device with haptics off must not cost a press),
  and returns nothing. It holds no state.

`src/feedback/` is a new directory. That is precedented rather than invented: §5.2's layout is a sketch
and the build has already added `src/audio/`, `src/input/`, `src/persistence/`, `src/spike/`,
`src/config/` and `src/design/` beyond it.

**Cost:** eight files became a tenth directory. **What it buys:** the six haptic calls of
`HapticsProbe.tsx`'s map are a named union a Node test can walk, and "no route imports `expo-haptics`" is a
one-line source scan.

### 3. One owner for the one-shots, mounted in the layout — a fourth host, placed after the third

The `ui-tick` on menu controls cannot be per-screen: `PillButton`, `SectionTab` and `Stepper` do not know
which screen they are on, and a player per component would be a player per press. So:

- `src/audio/sfx.ts` — **pure**: `UiSfx = 'ui-tick' | 'stamp-hit' | 'purchase-chime' | 'break-charge'`,
  `SFX_FILES: Record<UiSfx, SfxName>` (type-only import of `SfxName` from `@/assets/types` so the registry
  is never reached), and `sfxShouldPlay(pathname, cue)` — a route gate, so `/game` is excluded from
  `ui-tick` exactly as `menuBgm.ts` excludes it from the loop.
- `src/audio/SfxHost.tsx` — one host, three or four `createAudioPlayer`s created on mount, `volume` set
  from `sfxGainFor` on each play (so a Settings change is heard without a restart, unlike the run-frozen
  settings), `seekTo(0)` then `play()`, idempotent removal on unmount. Rendering `null`.
- Placed in `app/_layout.tsx` **after `TelemetryHost` and before `<Stack>`**, which keeps both existing
  index assertions true and needs no edit to them.
- Callers: the kit's state-changing controls (`Stepper`, `ToggleRow`, `SectionTab`) for `ui-tick`;
  `app/results.tsx` for `stamp-hit` on the stamp's mount; `app/rewards.tsx` for `purchase-chime` on the
  coin credit; `app/game.tsx` for `break-charge` as the break window opens.

**Navigation pills get no tick**, and that is a decision rather than an omission: a screen transition is
already feedback, and a tick on every `PillButton` press plus a haptic plus a telemetry event is three
confirmations of one touch. Open question 4.

**`app/shop-item.tsx` keeps its own chime.** Migrating it would edit a phase-6 screen and the assertion in
`skinDetailScreen.test.ts` that proves the chime is created, for no behavioural gain. It is named here so a
reader who counts two players for `purchase-chime` finds the reason rather than a bug.

### 4. The punch, the pop and the shake are decisions in a pure module and springs in the HUD

`src/render/hudMotion.ts` (pure) holds the constants and the *decisions* — `punchCueFor(previousCombo,
nextCombo)`, `popCueFor(previousKey, nextKey)`, `shakeCueFor(previousHealth, nextHealth)`,
`HEALTH_SHAKE_PX`, `COMBO_PUNCH_SCALE`, `JUDGEMENT_POP_MS` — and `Hud.tsx` turns a cue into
`withSequence(withTiming(...))` on a shared value whose result an `Animated.View` consumes. It cannot be
the other way round: a worklet cannot call a normal module's function, so the *arithmetic* lives on the JS
thread and the *interpolation* is declarative. The test pins the decision table, which is the part that
can be wrong (a combo **decrease** must not punch; a re-render with the same `judgementKey` must not pop).

The HUD needs one new prop, `judgementKey` — `state.lastJudgedIndex` — because two consecutive `Perfect`s
produce the same `judgement` string and a string comparison would miss the second. Combo and health
punch/shake need no new prop: both are compared to a `useRef` of their previous value.

**Cost:** one prop through `app/game.tsx`. **What it buys:** a judgement pop that fires exactly once per
judgement, including on a repeat.

### 5. The break supernova is its own milestone because its timing is a real decision

`A_BREAK` describes two things: a faint white star *appearing*, and the centre star *expanding to fill the
outer rim*. The rim is `BREAK_RADIUS_DESIGN_PX = 170`, drawn by `Playfield.tsx` at
`targetRingRadius('break')`, and `Playsfield.tsx`'s header already says the expansion "is a judgement
animation" and not its own. So the supernova is `src/render/effects/breakStar.ts` (pure: progress from a
`songTime` window, radius from 0 to the rim, opacity envelope) plus one node in `EffectsLayer`, and the
**window** is the thing to decide: charged over the break section's lead-in, expanded on a judged break
note. Open question 5 fixes it; the plan's default is "expand on the judged break note, with a faint
charge from the moment the note becomes visible", because that makes the supernova *feedback for a hit*
rather than a fifth thing happening on its own.

**Cost:** a second `songTime` window to keep honest beside the countdown's and the outro's. **What it
buys:** `A_BREAK` is satisfied as written, and the expansion cannot fire on a break the player missed.

### 6. Backgrounding is the highest-severity bug available in this phase, and it gets a pure decision

Nobody pauses a run when the app is backgrounded today. The render worklet's gate is `status.playing`;
iOS pauses the audio session on backgrounding, but `expo-audio`'s reported status is not guaranteed to
flip, and frames stop. On return, `frame.timestamp` has continued, and if `playing` still reads true the
affine expression extrapolates **the whole background time** into `songTime` — which is monotone, so no
later sample can undo it. The notes are then however many seconds down the lanes and every note in
between is auto-missed. This is the same hazard `useSongClock.ts`'s `awaitFreshAnchor` exists for, reached
by a path that never calls it.

`src/game/interruptions.ts` is the pure part: given `(previousAppState, nextAppState, runStatus,
anchorAgeMs)` it returns one of `{action: 'pause', reason}`, `{action: 'ignore'}` or
`{action: 'refuse', reason}`, with `reason` from a closed union (`'backgrounded' | 'audio-stall' |
'interrupted' | 'playback-failed'`). `app/game.tsx` consumes it in one `AppState` effect: pause the
reducer, pause the player, call `awaitFreshAnchor()`, and open `/pause` if it is not already up. `/pause`
gains a one-line reason so the card explains itself rather than looking like a stray pause.

**Cost:** a second visible reason on the pause card, and an `AppState` listener in a route that has never
had one. **What it buys:** the failure is a pause the player can resume rather than a run destroyed by a
notification.

### 7. Performance is a budget with a test and a measured number, not an adjective

Three parts, in this order, because the measurement is worthless without the cap:

1. `src/render/effects/budget.ts` — `EFFECT_BUDGET = {burstSlots, ringsPerBurst, maxConcurrent}` and a
   `exceedsBudget(count)` helper, with the chart headroom named beside it: the heaviest shipped chart is
   199 notes and `charts:check` reports its max simultaneous count, so the cap is set from that number.
2. A Node test that the ring buffer never drops a *newer* burst to keep an older dead one, and that a
   judgement arriving while every slot is live does not grow the array.
3. One recorded device run with the overlay open: `neon-skyline/expert` and `overclock/expert` played with
   effects on, frame rate read from the overlay, written into `device-testing.md` **§12** with the
   device, the build and the caveat that Metro is attached.

**Cost:** a document section and a number somebody has to sit with a phone to get. **What it buys:**
"performance on-device" becomes a figure with a date on it, and the next person knows what the ceiling was.

### 8. The playthrough is a section with a machine-checkable shape

`docs/device-testing.md` is 995 lines and §1–§11 are phases 1, 7 and 8's records. §12 is the performance
measurement; **§13 is the full playthrough**, and it is written the way §10 and §11 are: numbered steps, a
pass condition per flow, a "what a failure looks like" table, and a recording block filled from the phone.
Every route in `app/` appears in it by name, and `src/ui/deviceQa.test.ts` asserts that, plus that every
flow has both a steps list and a pass condition — the `schemaDoc.test.ts` idiom, applied to the run.

**Cost:** a long document section that has to be kept true. **What it buys:** "every flow" is a list a
script can check is complete, rather than a claim.

---

## Milestones

### 1. The suite goes green, and the feedback vocabulary lands pure

Clear the two inherited `npm test` reds with their reasons recorded, then add `src/feedback/cues.ts` — the
haptic map, its gating, the health-critical crossing and the SFX gain — with a test that walks all of it.

**Files:** lyra/src/feedback/cues.ts, lyra/src/feedback/cues.test.ts, lyra/src/telemetry/sus.ts, lyra/src/state/cosmetics.test.ts
**Tier:** none

The two reds, each fixed at the assertion that is wrong rather than at the code that is right:

- `src/state/cosmetics.test.ts`'s "the partner ids are a different namespace from the atlas SkinIds" test
  ends `assert.deepEqual([...SKIN_IDS], ['default', 'primary'])`, which was true until phase 6's milestone 3
  widened the tuple to four. The claim the test is actually making is the one above it — **no partner id
  collides with an atlas `SkinId`** — so the accidental second assertion is replaced with that claim held
  against the live tuple (`SKIN_IDS.length === 4` asserted separately, from `SKIN_IDS`, so it is a fact
  about the shipped atlas rather than a second copy of the list).
- `src/telemetry/sus.ts` is import-free, and `telemetryScreens.test.ts` requires every non-test module in
  `src/telemetry/` to have at least one import specifier (the non-vacuity guard for its import scan).
  Deleting the guard would weaken a scan that protects five other files, so `sus.ts` gains the one import
  it genuinely has a use for: `import type { SurveyEntry } from './record'` is not honest (it would be an
  unused type), but `sus.ts` **does** carry the item table whose shape `record.ts#SurveyEntry` describes —
  so the import is `import type { SusAnswers } from './record'` with `SusAnswers` declared there and
  re-exported by `sus.ts`, or, if the record does not already hold one, one `import type` of the survey
  kind. The build turn reads both files and picks the shape that makes the import *used*; a fabricated
  import to satisfy a count is the failure mode this note exists to forbid. If neither is honest, the
  alternative is to narrow the scan to "every non-test module except those on a one-name, one-place
  exemption list", `shareExport.ts`'s precedent, and record that instead.

`cues.ts` declares:

- `HAPTIC_CUES = ['tapHit', 'flickTick', 'breakImpact', 'fullCombo', 'healthCritical']` — the five from
  §3.6 ("light impact per tap hit, selection tick on flick, medium impact on break, success notification on
  Full Combo, warning on health-critical"), and the same six calls `HapticsProbe.tsx` measured, minus the
  heavy impact the game does not use.
- `hapticCueForNote(type: NoteType, judgement: Judgement): HapticCue | null` — `null` for a `miss` and a
  `bad` (§5.1's rule that a haptic is never the *only* feedback for a hit means a miss gets none, not a
  heavier one), `flickTick` for a flick, `breakImpact` for a break, `tapHit` otherwise.
- `shouldFireHaptic(settings: {haptics: boolean}): boolean` — one place the toggle is read.
- `healthCriticalCrossed(previous: number, next: number, threshold: number): boolean` — **only** a
  downward crossing (a heal back above the line must not fire a warning), with the threshold exported as
  `HEALTH_CRITICAL_THRESHOLD = 25`.
- `sfxGainFor(settings: {sfxVolume: number}): number` — clamped to `[0, 1]`, a non-finite value reading as
  silence rather than a blast, which is `app/shop-item.tsx#sfxGain`'s existing rule restated once so two
  callers cannot disagree.

The gate: `cues.test.ts` walks `HAPTIC_CUES` (every cue is reachable from at least one input, and the
union's length is asserted so a sixth cannot be added without a case); `hapticCueForNote` over the full
5 × 5 note-type/judgement product with a **miss producing `null` for all five types**; the crossing function
across a table of up, down, equal, at-threshold and non-finite inputs; `sfxGainFor` at 0, 73, 100, −5, 250,
`NaN` and `Infinity`; and two scan assertions that `src/feedback/cues.ts` contains **no import specifier**
at all (the `sus.ts` proof, made deliberately) and that `cues.ts` is loadable — the test importing it *is*
that proof.

### 2. Particles and hit effects: one burst table, drawn on the UI thread

Add `src/render/effects/` — the pure burst arithmetic and the Skia layer that draws it — and spawn a burst
from the judgement effect that already exists in `app/game.tsx`.

**Files:** lyra/src/render/effects/bursts.ts, lyra/src/render/effects/bursts.test.ts, lyra/src/render/effects/EffectsLayer.tsx, lyra/app/game.tsx
**Tier:** none

`bursts.ts` is pure and holds all the arithmetic a reviewer would otherwise have to take on trust:
`BURST_SLOTS = 24` and `BURST_LIFETIME_MS = 420`, both exported with the reason beside them (the lifetime
is under two beats at 168 BPM, so a burst is gone before the next note in the same lane arrives at the
target); `Burst = {noteIndex, type, judgement, lane, atMs, seed}`; `burstFor(note, judgement, atMs)`
refusing a `miss` by returning `null` (nothing was hit, so nothing sparks); `burstOpacity(burst, songTimeMs)`
and `burstRadiusPx(burst, songTimeMs, judgement)` as an ease-out ramp over `BURST_LIFETIME_MS`, both
returning `0` outside their window **and** for a non-finite time, so a stalled clock draws nothing rather
than a smear; `burstSeedFor(noteIndex)` as a deterministic per-note jitter so two taps do not look like one
sprite repeated; and `spawnBurst(slots, burst)` writing into a fixed array and returning
`{slots, dropped}` — oldest displaced first, and never a live burst displaced in favour of a newer one that
is already dead.

`EffectsLayer.tsx` renders `BURST_SLOTS` children from a constant count (static hook order), each one a
`useDerivedValue` over the shared slot array and the `songTime` shared value, drawing a ring plus
`ringsPerBurst` sparks from `TEXTURES.streak` or plain `Circle` nodes — **no `useFrameCallback`**, because
a per-frame worklet of its own would be a second time source beside the clock. It takes `{songTime, bursts,
scale}` and no judgement, no session and no diagnostics.

`app/game.tsx` gains one thing: a `useBursts()` call beside `useNoteSkinImage`, and one `spawn` inside the
**existing** `lastJudgedIndex` effect, guarded by `burstFor` returning non-`null`, using
`state.config.notes[lastJudgedIndex]` for the note and `state.songTimeMs` for the instant. Then
`<EffectsLayer>` is mounted inside the `<Canvas>`'s `<Group transform>`, **after `<NoteLayer>`** so a spark
draws over the note that made it, and hidden while `calibrating` for `<NoteLayer>`'s reason.

The gate: `bursts.test.ts` — the lifetime window (just before, at, just after, and far past); opacity and
radius monotone within the window and exactly `0` at both ends; a `miss` produces `null`; the ring buffer
keeps the newest `BURST_SLOTS` bursts and reports the exact drop count; an array already full of dead
bursts takes a new one without growing; a non-finite `songTimeMs` yields `0`; and the seed function is
deterministic and distributes across `BURST_SLOTS` neighbours. Plus a source scan that `EffectsLayer.tsx`
contains no `useFrameCallback`, no `diagnostics` and no `input(`, and that `Playfield.tsx` remains untouched
by this phase (`playfield.test.ts`'s guard is the real assertion, and it must still pass).

### 3. The break supernova: the centre star expands to the rim

Add the break star's expansion — `A_BREAK`'s "center star expands to fill the outer rim" — as a second
node in the effects layer, timed by song time and fired only by a judged break.

**Files:** lyra/src/render/effects/breakStar.ts, lyra/src/render/effects/breakStar.test.ts, lyra/src/render/effects/EffectsLayer.tsx, lyra/app/game.tsx
**Tier:** none
**Depends-on:** 2

`breakStar.ts` (pure): `BREAK_CHARGE_LEAD_MS = 600` and `BREAK_EXPAND_MS = 520` exported with their
reasons; a `BreakStarWindow = {startMs, endMs}`; `breakChargeProgress(breakAtMs, songTimeMs)` for the faint
white star that appears *before* the note is hit; `breakExpandProgress(judgedAtMs, songTimeMs)` which is
`null` until a break has been judged and then ramps to 1; and `breakRadiusPx(progress)` interpolating from
`BREAK_RADIUS_DESIGN_PX * 0.18` (the wireframe's `6%`-wide centre star scaled into the rim) to
`BREAK_RADIUS_DESIGN_PX` exactly, so the expansion ends *on* the drawn rim rather than near it — the rim
`Playfield.tsx` draws at `targetRingRadius('break')` is the same `hitRadiusPxFor` number, which is why the
end point is a constant and not a proportion.

`app/game.tsx` passes the layer the run's judged break: a `useMemo` over `state.judgements` is too expensive
per frame, so the route keeps `breakJudgedAtMsRef` updated in the existing judgement effect (when
`lastJudgement` is a break judgement) and hands the layer `{breakJudgeMs, breakNoteMs}`. The judged instant
is `state.songTimeMs` at that judgement — song time, not wall clock, for milestone 2's reason.

The gate: `breakStar.test.ts` — the radius is monotone, is `0` before the charge and exactly
`BREAK_RADIUS_DESIGN_PX` at `progress === 1`, and **does not exceed the rim** for any input including a
progress above 1 and a non-finite time; the charge ramps from `0` at `breakAtMs - BREAK_CHARGE_LEAD_MS` to
`1` at `breakAtMs` and holds; `breakExpandProgress` returns `null` for a break that was never judged (the
miss case, which is the whole point of the decision) and `1` forever after the expansion; and the two
durations are asserted as constants so a build turn that halves one has to change a test whose name says
what it measures.

### 4. Combo punch, judgement pop, and the health bar's shake

Give the HUD the three motions §3.6 names, as decisions in a pure module and springs in `Hud.tsx`.

**Files:** lyra/src/render/hudMotion.ts, lyra/src/render/hudMotion.test.ts, lyra/src/render/Hud.tsx, lyra/app/game.tsx
**Tier:** none
**Depends-on:** 2, 3

`hudMotion.ts` is pure and holds only what can be wrong: `COMBO_PUNCH_SCALE = 1.18`, `COMBO_PUNCH_MS = 140`,
`JUDGEMENT_POP_SCALE = 1.12`, `JUDGEMENT_POP_MS = 160`, `HEALTH_SHAKE_PX = 3`, `HEALTH_SHAKE_MS = 220`;
`punchCueFor(previousCombo, nextCombo)` true only on an **increase** (a combo reset to 0 on a miss must not
punch); `popCueFor(previousKey, nextKey)` true only when the key changed and is not `undefined` (so a
re-render cannot re-pop and an auto-miss with no note to name does not pop a stale word);
`shakeCueFor(previousHealth, nextHealth)` true only on a **decrease** (healing must not shake).

`Hud.tsx` imports `react-native-reanimated` (`Animated.View`, `useSharedValue`, `withSequence`,
`withTiming`) and gains three shared values driven by `useEffect`s keyed on those decisions, plus one prop,
`judgementKey?: number`, threaded from `app/game.tsx` as `state.lastJudgedIndex`. Its `HudState` keeps its
existing shape otherwise, and the existing `judgement: string | null` stays what it is — the pop animates
the word that is already there.

The gate: `hudMotion.test.ts` — the decision table over inc/dec/equal and `undefined`; every constant
exported and asserted as a positive finite number (a zero-duration animation is a silently missing one);
and a source scan that `Hud.tsx` reads its cues from `hudMotion` rather than re-deriving them (a minimum
count of `punchCueFor|popCueFor|shakeCueFor` call sites), so the decisions cannot drift from the file that
tests them. On the phone, milestone 10's playthrough watches the pop, the punch and the shake — this
milestone's gate is the table, and the device's is that section's.

### 5. Sound design: one owner for the one-shots, and the three silent SFX get wired

Add `src/audio/sfx.ts` and `src/audio/SfxHost.tsx`, mount the host in the layout, and give `stamp-hit`,
`purchase-chime` (Rewards), `ui-tick` and `break-charge` their consumers — lifting the guard assertions
that said those screens were silent, on the record.

**Files:** lyra/src/audio/sfx.ts, lyra/src/audio/sfx.test.ts, lyra/src/audio/SfxHost.tsx, lyra/app/_layout.tsx, lyra/app/results.tsx, lyra/app/rewards.tsx, lyra/app/game.tsx, lyra/src/ui/components/Stepper.tsx, lyra/src/ui/components/ToggleRow.tsx, lyra/src/ui/components/SectionTab.tsx, lyra/src/ui/rewardsScreen.test.ts, lyra/src/ui/menuScreens.test.ts, lyra/src/ui/settingsScreen.test.ts, lyra/docs/wireframe-mapping.md
**Tier:** none
**Depends-on:** 2, 3, 4

`sfx.ts` (pure, one type-only import of `SfxName` from `@/assets/types` — never `registry.ts`, whose
`require()` of an `.m4a` throws under `tsx --test`, which is `menuBgm.ts`'s documented wall):
`UI_SFX = ['ui-tick', 'stamp-hit', 'purchase-chime', 'break-charge']`, `SFX_FILES: Record<UiSfx, SfxName>`,
`UI_SFX_ROUTE_EXCLUSIONS = ['/game']` — the same named-exclusion shape `MENU_BGM_PATH_EXCLUSIONS` uses, and
disjointness asserted — `sfxShouldPlay(pathname, cue)` returning `false` for a non-finite gain or an
excluded route, and re-exporting `sfxGainFor` from `@/feedback/cues` so there is one gain rule.

`SfxHost.tsx` creates one player per `UI_SFX` entry on mount, sets `player.volume = sfxGainFor(snapshot())`
**at each play** rather than at mount (so dragging SFX Volume is heard within the session, unlike the
run-frozen gameplay settings, and that difference is written down), `seekTo(0)` then `play()` inside a
`try/catch`, and removes every player on unmount with `app/shop-item.tsx`'s idempotent `try/catch`. It
exposes `playUiSfx(cue)` through a module-level binding in the same file (a host plus a fire-and-forget
function, which is how `TelemetryHost` + `store.ts` already pair), so a caller never creates a player.

Callers, each one line: `Stepper`'s increment/decrement, `ToggleRow`'s toggle and `SectionTab`'s select (the
kit's *state-changing* controls, decision 3); `app/results.tsx` plays `stamp-hit` in a mount effect so the
stamp lands audibly — the gap `wireframe-mapping.md` already records as "drawn but not heard";
`app/rewards.tsx` plays `purchase-chime` when the coin credit lands, at the end of `motion.xpFillMs` if a
bar is filling, so the sound and the number arrive together; `app/game.tsx` plays `break-charge` when
`breakChargeProgress` leaves 0, once per break window (a ref latch, so it cannot retrigger per frame).

The two guard tests this lifts, each with its reason replaced rather than deleted: `rewardsScreen.test.ts`'s
"no audio: /rewards is outside the allowlist and phase 9 owns sound" becomes "rewards plays its credit
through the one owner and creates no player of its own" — still forbidding `expo-audio` and
`createAudioPlayer` in the file; `menuScreens.test.ts`'s and `settingsScreen.test.ts`'s player and
`setAudioModeAsync` assertions stay, because the host makes them truer, not less true. If any of them must
change shape, the reason goes in `wireframe-mapping.md`'s cross-cutting notes, replacing the two
"silent by decision 10" paragraphs with what is now true — the Phase-6 notes that say "phase 9 owns sound"
have been waiting for exactly this edit, and leaving them would make the document lie in the opposite
direction.

The gate: `sfx.test.ts` — `SFX_FILES` covers `UI_SFX` one-to-one with no key that is not a `SfxName`;
`sfxShouldPlay` refuses `/game` for `ui-tick` and allows it for `break-charge`; the exclusion list and the
allowlist are disjoint; a `0`, `NaN` or negative gain reads as silence; and `sfx.ts` imports nothing but
the one type. `npm run deps:check` is unaffected (no new dependency) and `bundle:check` is the real proof
the new `require`s resolve — neither module reaches the registry, so the host resolves `SFX[...]` inside
itself, which is where a Metro asset must be named to be bundled.

### 6. Haptic tuning: the map fires in gameplay, and the toggle finally means something

Fire the five haptic cues from the seams that already exist, through `src/feedback/haptics.ts`, gated by the
setting — and leave no route importing `expo-haptics` directly.

**Files:** lyra/src/feedback/haptics.ts, lyra/app/game.tsx, lyra/app/customization.tsx, lyra/src/ui/gameFeedback.test.ts
**Tier:** none
**Depends-on:** 1, 2, 3, 4, 5

`haptics.ts` is the device half and the only file that imports `expo-haptics`: `fireHaptic(cue)` switching
on `HapticCue` to `impactAsync(Light)`, `selectionAsync()`, `impactAsync(Medium)`, and
`notificationAsync(Success | Warning)` — the four calls `HapticsProbe.tsx` measured as felt-able — with one
`.catch(error => console.warn('[lyra] haptic failed', error))` and no return value.

`app/game.tsx` calls it from four places, each already gated and none on a hot path:

- the existing `lastJudgedIndex` effect, `shouldFireHaptic(runSettings) && fireHaptic(hapticCueForNote(...))`;
- the same effect for a break's `breakImpact`, from the same call, because `hapticCueForNote` returns it;
- `healthCriticalCrossed(...)` read against the run's frozen `runHealth` ref, once per downward crossing;
- the handoff effect, immediately after `recordReward(completeRun(...))`, `fireHaptic('fullCombo')` when
  `ended.result.stamp === 'fullCombo'` — one place, and the stamp is already computed there.

`app/customization.tsx`'s equip tick is rewritten to call `fireHaptic('flickTick')` → no: it calls
`fireHaptic` with the same `selectionAsync` cue its own comment describes, so there is **one** haptics
importer. `customizationScreen.test.ts` asserts `Haptics.selectionAsync()`, `snapshot().settings.haptics`
and the `.catch` — that test must be updated to the new seam, deliberately, with the reason in its header.

The gate: `gameFeedback.test.ts`, a source scan on the established idiom — `app/game.tsx` calls
`fireHaptic` at least four times and each call site is inside an effect (`useEffect` before it, within the
same effect body), `app/game.tsx` contains **no** `Haptics.` and no `from 'expo-haptics'`, no route file
imports `expo-haptics` except through the module, `shouldFireHaptic` guards every call site (a minimum
count of `shouldFireHaptic` equal to the `fireHaptic` count), nothing fires from `onSample`/`input(`/a
worklet-marked function, and `healthCriticalCrossed` is called exactly once. On the phone, the six calls
are re-verified by hand in milestone 10 — attempt 1's report recorded "all six felt" alongside a single
confirmed sensation, and that qualification is carried into §13 rather than assumed away.

### 7. Edge cases: backgrounding, interruption, and a pause that explains itself

Make backgrounding and an audio interruption pause the run instead of destroying it, with a named reason on
the pause card — and confirm the two economy refusals need no code.

**Files:** lyra/src/game/interruptions.ts, lyra/src/game/interruptions.test.ts, lyra/app/game.tsx, lyra/app/pause.tsx, lyra/src/ui/pauseScreen.test.ts
**Tier:** none
**Depends-on:** 2, 3, 4, 5, 6

`interruptions.ts` is pure: `PauseReason = 'playerk-pause' | 'backgrounded' | 'audio-stall' |
'interrupted' | 'playback-failed'`, `interruptionFor({previousAppState, nextAppState, runStatus})`
returning `{action: 'pause', reason: 'backgrounded'}` on any transition into `'background'` or
`'inactive'` from an active state while the run is `countdown` or `playing`, `{action: 'ignore'}` for every
other transition (a background→active return does **not** resume anything: resuming is the player's
decision, and an auto-resume would start a song into an unknown audio session), and `{action: 'refuse',
reason}` when a run is already over. Its header states the monotone-mark hazard it exists for, so the next
reader does not "simplify" it into a resume-on-return.

`app/game.tsx` gains one `AppState` effect: on a `pause` decision it calls `pauseRun()`,
`clock.player.pause()` in a `try/catch`, `clock.awaitFreshAnchor()` — the three gates
`useSongClock.ts`'s header already asks for — and `router.push('/pause')` if the pause menu is not
already up. `app/pause.tsx` gains the reason as a one-line subtitle on `PauseCard`, read from
`sessionStore`'s snapshot, so `/pause` after a phone call says "Paused — the app went to the background"
rather than looking like a stray tap. The stall watchdog's existing `openPauseMenu` keeps working, and its
reason becomes `'audio-stall'`.

**The two economy refusals need no code and this milestone says so**: `purchaseMessage` covers all five
outcomes and the sold-out card is not pressable, so what remains is walking them, which is milestone 10's
§13.

The gate: `interruptions.test.ts` — the full transition table, in both directions, for each run status;
`inactive` (the control-centre swipe, which is *not* a backgrounding) treated as a pause: that is a
decision, and this test is where it is stated; a `background`→`active` return acts on nothing; a finished
run refuses rather than pausing. `pauseScreen.test.ts` is a source scan: the card renders a reason from
the snapshot rather than a local constant, the reason string for `'backgrounded'` names the background, and
the card still offers no Resume on a `cleared`/`failed` run. On the phone, milestone 10 pulls the
notification shade mid-song and asserts the run is paused on return with the audio and the picture in
agreement — the one observation that proves the hazard is closed.

### 8. Accessibility: every control named, every state announced, and an audit that fails the build otherwise

Audit every interactive element the app draws and name it, with a source scan strong enough that a new
unnamed control cannot land.

**Files:** lyra/src/ui/accessibilityAudit.test.ts, lyra/src/ui/components/PillButton.tsx, lyra/src/ui/components/IconButton.tsx, lyra/src/ui/components/SectionTab.tsx, lyra/src/ui/components/Stepper.tsx, lyra/src/ui/components/ToggleRow.tsx, lyra/src/ui/components/VolumeSlider.tsx, lyra/src/ui/components/Toast.tsx, lyra/src/render/Hud.tsx, lyra/app/index.tsx, lyra/app/home.tsx, lyra/app/select.tsx, lyra/app/game.tsx, lyra/app/results.tsx, lyra/app/rewards.tsx, lyra/app/shop.tsx, lyra/app/shop-item.tsx, lyra/app/customization.tsx, lyra/app/settings.tsx, lyra/app/pause.tsx, lyra/app/seq.tsx
**Tier:** none
**Depends-on:** 2, 3, 4, 5, 6, 7

The audit is a source scan over `app/*.tsx` and `src/ui/components/*.tsx` (enumerated with `readdirSync`, so
a **new** route is covered the day it lands — `telemetryScreens.test.ts`'s total-scan idiom), which for
every `<Pressable` opening tag requires:

1. `accessibilityRole` — `button`, `switch`, `adjustable`, `tab` or `image`, from a named set;
2. `accessibilityLabel` — non-empty, within the opening tag;
3. `accessibilityState` wherever the component's own props make the control disabled or selected
   (`*Disabled`, `selected`, `value`), so a screen reader can say "dimmed";
4. a minimum count of `Pressable`s found per file, asserted, so a file the scan failed to parse cannot pass
   vacuously — the same guard `tapInstrumentation.test.ts` uses.

Plus, outside the scan: `Toast` is `accessibilityLiveRegion="polite"` (a toast nobody is told about is a
toast for sighted users only); the HUD's score, combo and judgement values are a live region on
`accessibilityLiveRegion="polite"` **or** explicitly opted out with a comment, because a 60 Hz-updating live
region is its own accessibility problem and the decision has to be made either way; `GameSurface`'s
existing hint stays (it already names the four gestures); and the playfield's four corner targets and the
break target are described in one sentence the player can read before the first note.

The audit's own header records the honesty limit: this proves **names and states exist**, not that they are
*helpful*, and a screen-reader pass is not something this phase has a device harness for. Milestone 10's
§13 asks the tester to turn on VoiceOver for one flow and record what it says, which is the only evidence
available for the other half.

The gate: `accessibilityAudit.test.ts` green, with its non-vacuity minimums, and a second assertion that the
audit itself found at least the number of `Pressable`s a hand count found when it was written (so a
regex broken by a reformat fails loudly). Every existing screen test that asserts a specific
`accessibilityLabel` string keeps passing — the labels are added where missing, not renamed.

### 9. Performance: the effect budget, and a measured frame rate on the phone

Bound the effects' cost with a budget and a test, then measure it on the heaviest chart and record the
number.

**Files:** lyra/src/render/effects/budget.ts, lyra/src/render/effects/budget.test.ts, lyra/src/render/effects/EffectsLayer.tsx, lyra/docs/device-testing.md
**Tier:** none
**Depends-on:** 2, 3

`budget.ts` — `EFFECT_BUDGET = {burstSlots: 24, ringsPerBurst: 8, maxConcurrent: 24}` with the headroom
statement beside it: `npm run charts:check`'s report gives the heaviest chart's max simultaneous note count,
and `maxConcurrent` must exceed it (a slot count below the peak would drop a burst the player just earned);
`exceedsBudget(liveCount)`; and `burstSlotsFor(simultaneousNotes)` so the constant has a *reason* rather
than a round number. `EffectsLayer` reads `EFFECT_BUDGET.burstSlots` for its static child count.

The device measurement, written into `docs/device-testing.md` **§12 — Performance (phase 9)** in §8's and
§11's style: the device, the iOS build, the chart, whether the diagnostics overlay was open (it perturbs
what it measures — `SNAPSHOT_INTERVAL_MS`'s own comment says so), and the frame rate read from the
overlay's `frame rate` row with effects on, plus the same chart with effects disabled by the SFX/Haptics
route if a switch exists — otherwise a second run on the previous commit's effects-free build is described
as unavailable rather than invented. §12 states plainly that Metro is attached and this is an Expo Go
number, not a release-build number.

§9's headless-check list is **not** edited (§9 is phase 1's record), and §12 does not renumber anything.

The gate: `budget.test.ts` — `maxConcurrent` exceeds the heaviest chart's reported peak; `exceedsBudget` at
the boundary (equal is not exceeded, one over is); `burstSlotsFor` is monotone and never below 1; and a scan
that `EffectsLayer.tsx` takes its child count from `EFFECT_BUDGET` rather than a literal. On the phone,
§12 carries real numbers, or an honest "not measured" with the reason — the `check-tuning-doc.mjs`
principle, applied by hand rather than by a script, because a plausible number in that section is the most
damaging thing this phase could produce.

### 10. The full playthrough, written as run instructions and run

Write `device-testing.md` §13 — every flow, every route, in order, with pass conditions and a recording
block — run it on the iPhone, record what happened, and prove the section's completeness with a scan.

**Files:** lyra/docs/device-testing.md, lyra/docs/wireframe-mapping.md, lyra/src/ui/deviceQa.test.ts
**Tier:** none
**Depends-on:** 5, 9

§13 covers, in this order, with a numbered step list, a pass condition and a next step for each failure:
pre-session checklist (§3, unchanged); **Start** (tap-to-start, logo animation, hamburger → Settings, and
the loop starting on the gesture); **Home** (all five destinations, mascot and pet animation, the profile
sheet's last-play score); **Song Select** (all four songs × four difficulties reachable, carousel rotation
and snap, medallions, jacket preview); **Gameplay on each of the four tiers** (countdown, all five note
types, the judgement pop, the combo punch, the hit particles, the break supernova, the health shake, pause
via the HUD, the diagnostics long press) — **one Expert run for the difficulty curve and one Easy run for
"clearable by a first-time tester"**, which is §7's own criterion; **pause** (Resume, Restart, Quit,
shortcuts); **Results** (real counts summing to the note count, grade, stamp with `stamp-hit` heard,
mascot-or-jacket per the Mascot setting); **Rewards** (XP bar fill, coins credited, the chime, mission rows
advancing); **Shop** (purchase the 5,000 skin, the chime, the balance drop, the *insufficient coins* refusal
on the 10,000 partner, the sold-out cards being non-interactive); **Skin Detail** (preview animation,
purchase, `already-owned` on a second press); **Customization** (equipping changes gameplay note visuals,
unowned items greyed and crossed, `to Shop`); **Settings** (every row, including Note Speed ±0.1, Offset,
Brightness, Tap Sounds, Mascot, BGM and SFX volume, Haptics, and the four-test-kit panel); **Delete account**
(three confirmations, the wipe, the relaunch to first-launch state); **surveys** (one Test Kit task
auto-presenting the SEQ; the SUS entry, which is the inherited gap — recorded as a gap if open question 1
says so, not skipped silently); **export** (the share sheet, the file read on a Mac); **edge cases** (the
notification shade mid-song, an incoming call, force-quit and relaunch, low coins, sold-out, VoiceOver on
one flow); and the **closing figures** (frame rate, timings, the run's own grade).

The recording block is §11.9's shape: filled from the phone or marked `NOT MEASURED` with the reason, never
a plausible guess. The document's opening paragraph gains one sentence saying which section is phase 9's and
that §1–§11 are earlier phases' records — §10 and §11 already state their own boundaries, so the pattern
exists.

`wireframe-mapping.md` gains the phase-9 cross-cutting note: the two "both post-song screens are silent"
paragraphs and the "HUD composition is named, not taken" paragraph are replaced or extended with what is
now true (Results and Rewards have one shared owner; the HUD's composition was left to this phase and this
is what was done). The screens table gains **no row** — `menuLayout.test.ts`'s 117 and
`wireframeMapping.test.ts`'s ten stay put, and the latter's needle list gains the new note's phrase.

The gate: `deviceQa.test.ts` reads `device-testing.md` and asserts there is an `## 13`-level section naming
phase 9; that every route file in `app/` (enumerated with `readdirSync`) is named in it; that the four
songs and four difficulties appear; that the four named edge cases from the description appear by name
("background", "interrupt", "insufficient", "sold out"); and that the section contains a recording block
with no unfilled placeholder cell — `check-tuning-doc.mjs`'s table-cell rule, applied to this one section.
It also asserts `wireframe-mapping.md` still has its ten rows.

---

## Verification

**This project declares no check tiers.** There is no `.agent/checks.json` in this worktree, so `run_checks`
refuses every call and every milestone above is `**Tier:** none`. Each milestone's gate is a terminal
command somebody has to choose to run, and the strongest artifacts — the burst ring buffer, the break
radius, the haptic decision table, the accessibility audit, the playthrough's completeness — are tests
nobody is forced to run. **Create `.agent/checks.json` with tiers for `typecheck`, `test` and
`deps:check`** before the build starts; the description itself asks for this (§7), and open question 6.

The headless gate, run at the end of every milestone (a milestone does not carry a red tree forward):

```bash
cd lyra && npm install              # once, milestone 1 — node_modules is absent
cd lyra && npm run typecheck        # tsc --noEmit, strict
cd lyra && npm test                 # tsx --test "src/**/*.test.ts"
cd lyra && npm run charts:check     # 16 charts still valid; this phase touches no chart
cd lyra && npm run palette:check    # exits 0 today; this phase must not disturb it
cd lyra && npm run telemetry:check  # exits 0 today; the dev:check for the schema
cd lyra && npm run deps:check       # no dependency is added, so this must stay green untouched
cd lyra && npm run assets:check     # --check: no asset was regenerated by hand
cd lyra && npm run bundle:check     # milestone 5 onward in particular: the host resolves four new require()s
cd lyra && npm run doc:check        # RED — phase 4's owed rung, not this phase's
```

`npm run doc:check` is red at the start of this phase and **stays red**: `docs/gameplay-tuning.md` §9's
rung is `not chosen`, phase 4's owed device decision. It is listed so the build turn does not read it as
this phase's failure and does not "fix" it by editing a tuning document. `npm run bundle:check` fails at
this head with a Metro-config error that is most likely the missing `node_modules`; re-run it after
milestone 1's install and record the result rather than chase it.

| Milestone | What the gate proves |
|---|---|
| 1 | `npm test` goes **from red to green** on the two named reds (with the fix recorded), then `cues.test.ts` green: every cue reachable, a miss cueing nothing across all five note types, the health crossing firing only downward, the gain clamped at seven inputs, and `cues.ts` import-free. |
| 2 | `bursts.test.ts` green: the lifetime window at both edges, opacity/radius monotone and exactly 0 outside, a miss producing no burst, the ring keeping the newest 24 and reporting the exact drop count, a non-finite time drawing nothing; `playfield.test.ts`'s scope guard still passes (which is the proof the effects did not enter the static art). |
| 3 | `breakStar.test.ts` green: radius monotone, exactly `BREAK_RADIUS_DESIGN_PX` at 1 and never past it, `null` for an unjudged break, the charge window's two ends. |
| 4 | `hudMotion.test.ts` green: a combo **decrease** does not punch, an unchanged `judgementKey` does not pop, a heal does not shake; and `Hud.tsx` takes its cues from the module. |
| 5 | `sfx.test.ts` green; `deps:check` untouched and green; `bundle:check` resolving the host's four `SFX[...]` names; `rewardsScreen.test.ts` and `menuScreens.test.ts` updated deliberately with the reason in `wireframe-mapping.md`. On the phone: a purchase chimes, the stamp lands audibly, a break charges audibly, a stepper ticks. |
| 6 | `gameFeedback.test.ts` green: four+ gated `fireHaptic` call sites, no `Haptics.` in any route, no emit on the sample/worklet path, `healthCriticalCrossed` called once. On the phone: all six calls felt and distinguishable, with Low Power Mode off — re-verifying attempt 1's qualified haptics row. |
| 7 | `interruptions.test.ts` green on the full transition table both ways; `pauseScreen.test.ts` showing the reason comes from the snapshot. On the phone: the notification shade mid-song leaves the run **paused with the picture and the audio agreeing**, and Resume continues from the right place. |
| 8 | `accessibilityAudit.test.ts` green with its non-vacuity minimums, every `<Pressable` in every route and kit component carrying a role and a label; every pre-existing labelled control unchanged. |
| 9 | `budget.test.ts` green: the cap exceeds the heaviest chart's reported peak, the boundary cases, the layer's child count from the budget. `device-testing.md` §12 carries a device, a chart and a frame rate — or a stated "not measured". |
| 10 | `deviceQa.test.ts` green: §13 exists, names every route in `app/`, names four songs and four difficulties, names all four edge cases, and has no unfilled recording cell; `wireframeMapping.test.ts` still at ten rows. On the phone: the playthrough ran, with its figures recorded. |

**On-device pass conditions** — the phase's real gate, on the iPhone in Expo Go, landscape:

| Check | Pass condition, observed on the phone |
|---|---|
| A hit is seen | A tap sparks at the target, a flick ticks, a slide streaks, a hold glows; two consecutive taps do not look like one sprite |
| A break is a supernova | The centre star expands to the ring's own radius and stops there, and a *missed* break does not expand |
| The HUD reacts | The judgement word pops on each judge (including two Perfects in a row), the combo punches up and resets without punching, the bar shakes on damage and not on a heal |
| Sound | Nine sounds are audible and separable: three tap variations, break charge, UI tick, purchase chime, stamp hit, menu loop, song |
| Haptics | All five cues are felt and distinguishable, with Low Power Mode off and the toggle on; with it off, nothing fires and nothing breaks |
| Nothing unnamed | Every control announces itself: VoiceOver names it, says whether it is dimmed, and the playfield's gesture hint is readable before the first note |
| It does not stutter | At least 55 fps on the heaviest Expert chart with the overlay closed, and the overlay's own reading recorded |
| Backgrounding is safe | Pulling the notification shade mid-song returns to a paused run whose audio and picture agree, and Resume continues from where it stopped |
| An interruption is safe | An incoming call pauses rather than destroys; the card says why; Resume re-acquires the clock |
| Refusals are honest | Insufficient coins, already-owned and sold-out each say what happened, and no sold-out card opens |
| Nothing else moved | Every phase 6, 7 and 8 flow still works: the save survives a force-quit, the four Test Kit tasks are timed, and the export still AirDrops |

## Risks and edge cases

1. **The backgrounding extrapolation is the most damaging bug available in this phase, and it is silent.**
   `songTime` is monotone, so an extrapolation cannot be undone: the note cursor jumps forward, every note
   in between auto-misses, and the run may fail on the spot. Milestone 7 exists for exactly this, and its
   single most important assertion is the device observation, not the unit test — a transition table cannot
   prove the worklet was gated. A build turn that "simplifies" the effect into a resume-on-return would
   reintroduce it in a form no test in this repository catches.

2. **`playfield.test.ts`'s scope guard will fail the moment an effect is threaded into `Playfield.tsx`.**
   That is the guard doing its job, and the fix is always "put it in `EffectsLayer`", never "add the name to
   the forbidden list's exemption". The forbidden list is a `const` array in a test, and loosening it would
   take one word.

3. **Effects driven by wall clock instead of `songTime` desynchronise, and it looks fine until a pause.**
   Both effects milestones take `songTimeMs` (or the `songTime` shared value) as their only time input. A
   burst or a supernova that used `Date.now()` would keep animating through a pause and then be wrong on
   resume — and a reviewer cannot tell by watching, which is why the lifetime function's signature is the
   assertion.

4. **The four guard tests that declare those screens silent are phase 6's and phase 7's, and lifting them
   without a recorded reason turns a deliberate change into an apparent regression.** Milestone 5 names the
   three files that must change and the document paragraph that must change with them. This is the phase's
   most likely source of a confusing red.

5. **`app/_layout.tsx`'s index assertions are order-based and will pass or fail on placement.** Both
   `audioAt < saveAt < stackAt` and `audioAt < saveAt < telemetryAt < stackAt` hold if the new host goes
   after `TelemetryHost`. Placing it before `SaveHost` would break both; the fix would be to edit two
   assertions in two other phases' tests, which is the outcome to avoid rather than to plan for.

6. **Haptics are the one probe attempt 1 did not fully prove.** `device-testing.md` §5.2 records all four
   probes `pass` with a note recording one confirmed sensation across six calls. This phase tunes a map on
   top of that evidence, so milestone 6's device half and §13's haptics row must re-verify all five cues
   individually — a "resolved" promise is not "felt", which is the probe's own wording.

7. **Low Power Mode makes every haptic a no-op and will be on during somebody's session.** The playthrough's
   §3 checklist already says to turn it off; §13 repeats it at the haptics step, because a failed haptics
   row caused by a battery setting is a false finding about the code.

8. **The haptics and SFX settings are read once per run, so a mid-run toggle does nothing until the next
   run.** That is consistent with `wireframe-mapping.md`'s read-once decision, and it is a tester-facing
   surprise: someone will turn haptics off and feel one more song of them. The playthrough says so at the
   step, and the honest alternative — re-reading per judgement — is rejected because a `profileSnapshot()`
   per judged note on the JS thread is the kind of thing `diagnostics.ts`'s header forbids.

9. **A UI tick on every state-changing control plus a haptic plus a telemetry event is three
   confirmations of one touch.** Milestone 5's decision is that navigation pills get no tick for that
   reason. Open question 4 argues the other side, and the change is one array if the answer goes the other
   way.

10. **`menuLayout.test.ts`'s 117 and `wireframeMapping.test.ts`'s ten must not move.** Phase 9 adds no
    screen and no wireframe rect. A reviewable-looking "let me add a key for this new element" is the
    failure mode both numbers exist to catch, and the audit's message will read "you put a rect in the wrong
    place", not "the number grew".

11. **`ui-tick`'s asset is mono and 60–600 ms, and `expo-audio` players carry start-up latency on iOS.** A
    tick that arrives after the press has settled reads as a second, unrelated sound. The host's
    `seekTo(0)`-then-`play()` is the same shape `app/game.tsx`'s tap players use, and the mitigation if it
    sounds late is to *not* tick rather than to add a compensation delay — the same call
    `wireframe-mapping.md` records for tap-sound latency, and for the same reason: a guessed delay is a
    number nothing can check.

12. **The performance number is an Expo Go number with Metro attached, and describing it as the app's frame
    rate would be a lie.** `DevOverlay`'s own `SNAPSHOT_INTERVAL_MS` comment says the overlay perturbs what
    it measures at 4 Hz, so §12 records whether it was open and refuses to compare two readings taken under
    different conditions.

13. **The accessibility audit proves names exist, not that they are good.** It is a regex over source, so a
    label reading "button" passes it. §13's VoiceOver step is the only evidence for the other half, and it is
    one flow on one device — §13 says so rather than implying a screen-reader audit happened.

14. **The SUS route is missing, and "every flow" cannot include it.** If open question 1 says to build it,
    it is one route file plus one test and must land before milestone 10; if it says not to, §13 records the
    gap in the `NOT MEASURED` form §11.9 already models. Either way the playthrough must not quietly skip a
    Settings button that goes nowhere, because a tester will press it.

15. **Three of these milestones touch `app/game.tsx`, which is phase 3's and now 1,764 lines.** Each one adds
    effects or an effect hook, never a new concern to the reducer, and none may add a call to `onSample`,
    to `input()` or to the render worklet. `tapInstrumentation.test.ts` already asserts the last of those
    for telemetry, and milestone 6's scan asserts it for haptics; the pattern is established, and the risk is
    a build turn that finds the route's judgement effect convenient for one more thing.

## Open questions that need a decision

1. **Does the missing SUS route belong to this phase?** `app/sus.tsx` never landed (phase 8's milestone 6
   shipped only the pure half), so Settings' "SUS questionnaire" button currently reaches expo-router's
   unmatched-route screen, and `src/ui/susScreen.test.ts` does not exist. Phase 9's "full manual playthrough
   of every flow" cannot walk it as it stands. **Recommendation: build it here**, as a small addition before
   milestone 10 — one route file with the ten items, five points each, no half-submit, `replace('/settings')`
   on submit, plus the screen scan phase 8 planned — because a phase whose deliverable is "every flow works
   on the phone" that leaves one Settings button dead is not that deliverable. The alternative is to record
   it as an inherited gap in §13 and hand it back to phase 8's owner, which is defensible and also means the
   phase closes with a known broken button.

2. **The two inherited `npm test` reds: clear them in milestone 1, or keep them named?** Milestone 1 as
   written clears both (`cosmetics.test.ts`'s stale `['default', 'primary']` assertion, and `sus.ts`'s
   zero-import violation of `telemetryScreens.test.ts`'s guard). Clearing them makes every later gate mean
   "green", which is worth having for a phase about polish. The alternative is to leave them and read every
   gate as "green apart from the two named reds" — which is what phase 8 did, and which is how a real
   regression gets mistaken for a known one. **Recommendation: clear them**, recording in each test's header
   that phase 9 did it and why.

3. **Should the playthrough also close phase 4's owed measurement?** `docs/gameplay-tuning.md` §7 and §9 are
   unfilled ("unchanged — not exercised (Route B not run)"), which is why `npm run doc:check` is red. A full
   Expert playthrough with the diagnostics overlay open is exactly the Route B session that document is
   waiting for, and one session would let §7's cells be filled and §9's rung be named — turning `doc:check`
   green and retiring a debt that has been carried since phase 4. **Recommendation: no, not in this phase** —
   it is another phase's document and the plan above says it must not be edited — but the session is being
   run anyway, so the answer is nearly free either way, and it is the person's call rather than the plan's.

4. **Does `ui-tick` belong on menu controls at all?** Milestone 5 puts it on the kit's state-changing
   controls (stepper, toggle, section tab) and not on navigation pills. The other defensible answers are
   "every press" (more feedback, more noise, and a tick on a tap that fails to change anything) and "no tick
   at all" (leaving `ui-tick.m4a` as the second of three unconsumed SFX, which a reviewer would notice in a
   sound-design phase). One array in `sfx.ts` changes it.

5. **When does the break supernova fire, and what is it feedback for?** `A_BREAK` describes a faint star
   appearing and the centre star expanding to fill the rim, but not the trigger. The plan's default:
   a faint charge from the moment the break note becomes visible (`BREAK_CHARGE_LEAD_MS = 600`), then the
   expansion beginning at the instant a break is **judged**, so a missed break charges and never expands.
   The alternatives are expansion on the break *section* opening (nothing to do with the player's hit) and no
   charge at all. The answer decides whether `breakStar.ts`'s window is a note's or a section's, which is a
   different module shape, so it is worth settling before milestone 3 rather than during it.

6. **Should `.agent/checks.json` be created before the build?** With no tiers, every milestone here is
   `Tier: none`, and the phase's best artifacts — the ring buffer's displacement rule, the break radius's
   ceiling, the haptic decision table, the accessibility audit, §13's completeness scan — are tests nobody
   is forced to run. Tiers for `typecheck` and `test` would make nine of the ten milestones' gates real, and
   the description asks for it in §7. **Recommendation: create it**, and re-issue this plan with real tiers
   if that is cheap; otherwise the terminal commands above are the gate and a person has to remember them.
