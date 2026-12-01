# Project Description — High-Fidelity Rhythm Game Demo ("Lyra")

## 1. Goal

Build the **high-fidelity interactive prototype** promised by the course proposal and presentation, as a
real app that runs on an actual iPhone: playable rhythm gameplay with real music, haptics and animated
visuals, wrapped in all ten screens from the low-fidelity wireframes, fully interactive with real state.

The repository today contains only design documentation — a proposal, a slide deck, wireframe notes, and
ten machine-readable wireframe specs. Nothing is built yet. This run turns those specs into a demo that
Ava and Craig can hand to usability-test participants for the Nov 5 milestone, and that looks and feels
like a shipping product rather than a wireframe.

The proposal frames the demo's purpose (`Everett_Truitt_UIUXProjectProposal.md`), and the presentation
states the fidelity target (`Mobile_Rhythm_Game_UIUX_Presentation.md`):

> High-Fidelity Wireframes — Will simulate real gameplay. Will contain basic menu navigation. *Not an actual wireframe.*

The demo is a **UI/UX artifact**, not a finished game: the priority is that the menus, flows and feedback
are real and testable, with gameplay solid enough that testers respond to it honestly.

## 2. Working title

The demo ships as **Lyra** (a lyre; also a constellation — it matches the cloud-logo shape on the Start
screen and the moon-with-star doodle on the jacket placeholder). It appears on the Start screen logo
lockup, the Home menu heading, and the app config. This is a placeholder, easy to change later by editing
one constant — flagged because the wireframe only says `[LOGO]`.

## 3. What is being built

A single **Expo (React Native) + Skia** application in a new top-level `lyra/` directory, plus a
script-driven asset pipeline.

### 3.1 The ten screens, plus the pieces the sketches imply

Every screen is implemented at production fidelity, in landscape, driven by the `bounds_pct` values in the
corresponding wireframe JSON. Real navigation and real state everywhere — no dead buttons, no
`[placeholder]` text, no "coming soon".

| # | Screen | Source spec | Notable real behaviour |
|---|---|---|---|
| 1 | Gameplay | `wireframes/01_gameplay_screen.json` | Playable; Spreading Notes lanes; live score/combo/judgement; health bar; pause |
| 2 | Results | `wireframes/02_results_screen.json` | Real per-song stats, grade SS–F, FC/AP stamp, mascot or jacket |
| 3 | Rewards | `wireframes/03_rewards_screen.json` | Level XP bar animates, coins credited, daily missions reflect real progress |
| 4 | Song Select | `wireframes/04_song_select.json` | DJ-disk carousel of 4 songs, difficulty medallions 1–16+, jacket preview |
| 5 | Home menu | `wireframes/05_home_menu.json` | Five working destinations; animated mascot + pet |
| 6 | Start screen | `wireframes/06_start_screen.json` | Tap-to-start, logo animation, hamburger → Settings |
| 7 | Shop | `wireframes/07_shop.json` | Skins and Partner sections, live coin balance, purchasable, sold-out states |
| 8 | Skin detail pop-up | `wireframes/08_skin_detail_popup.json` | Modal over Shop with preview, flavour text, price, purchase, preview animation |
| 9 | Settings | `wireframes/09_settings.json` | Every row functional (see §3.5); multi-step Delete-account confirmation |
| 10 | Customization | `wireframes/10_customization_menu.json` | Equip owned skins/partners; unowned items greyed and crossed out; `to Shop` |

Additional UI the documentation requires but does not draw:

- **Pause menu** — the pause button "opens pause menu" per the flows in `01_gameplay_screen.json`; needs
  Resume / Restart / Quit-to-Song-Select / settings shortcuts.
- **Delete-account confirmation** — "prompt MULTIPLE TIMES to make sure": three sequential confirmations,
  ending in a data wipe back to first-launch state.
- **Survey screens** — SUS and SEQ, see §3.7.
- **Toast/error states** — insufficient coins, item already owned, and similar.

### 3.2 Gameplay (the core)

**Spreading Notes** as specified in the presentation: six lanes radiate outward from a central vanishing
point (the playfield diamond in `01_gameplay_screen.json`, vanishing point at 50%/48%), and notes travel
**outward** along the lanes toward fixed hit targets near the playfield's edges — the four corners, plus the
playfield's left and right edge midpoints. This is the differentiator of the
whole project — the presentation cites Peng & Lane's finding that Spreading Notes beat Falling Notes on
both responsiveness and gameplay experience — so it must feel deliberate, not like falling notes with a
tilt applied.

The sketch draws four lanes, one per playfield corner. The build ships **six**: the four corners, and two
more along the playfield's horizontal axis aimed at its left and right edge midpoints. Left and right, not
up and down — no lane aims at a top or bottom edge midpoint, so every target sits on the horizon line the
thumbs rest on and none sits in the HUD's band. The two added lanes are appended to the lane order so a
chart's `lane: 0–3` keeps meaning the corner lanes it always meant; `lyra/docs/wireframe-mapping.md`
records the deviation.

Five note types, all playable (from the note-design legend in `01_gameplay_screen.json`):

| Note | Visual | Interaction | Judgement input |
|---|---|---|---|
| **Tap** | Concentric red/white donut ring | Tap the ring as it reaches the target | Touch within target radius |
| **Hold** | Purple capsule with white star cap | Press and hold for the note's duration | Press + maintained contact |
| **Flick** | Teal ring with white inward arrow | Swipe toward screen centre | Touch + fast inward movement |
| **Slide** | Vertical chain of gold chevrons ending in a gold star | Sweep along the chain direction | Touch + sustained directional movement |
| **Break** | Large outlined star at screen centre, rainbow star inside | Special note; triggers the BREAK animation — "faint white star appears, center star expands to fill the outer rim" | Tap at centre in the break window |

Supporting systems:

- **Judgement windows** — Perfect / Great / Good / Bad / Miss (the wireframe names Perfect, Good, Bad,
  Miss; Great is added so judgement feedback is not coarse). Millisecond tiers, tuned per difficulty.
- **Scoring** — combo multiplier, break bonus, accuracy percentage.
- **Health bar** — bottom-centre, as drawn; drops on Miss/Bad, rises on hits; depletion ends the song
  early and routes to Results (a flow the spec explicitly names).
- **Grade** — SS, S, A, B, C, D, F on the Results card, computed from accuracy.
- **Stamp** — CLEAR / Full Combo / All Perfect, per the annotation.
- **Note speed setting** honoured live in gameplay, in 0.1 steps (default 11.0).
- **Offset setting** shifts audio-vs-visual alignment, in 0.1 steps.
- **Countdown** before the first note, and a short "song clear" outro before Results.

### 3.3 Audio — four original songs, generated in-repo

Four fully original tracks, each in a distinct style, generated by a **deterministic script** committed to
the repo (a Node synth writing WAV, then `ffmpeg` to `.m4a`; `ffmpeg` is available on this machine). No
downloaded or sampled music — this keeps the demo free of licensing risk for coursework submission.

| Song | Genre | Tempo | Levels (Easy/Normal/Hard/Expert) |
|---|---|---|---|
| "Neon Skyline" | J-pop, bright, guitar-ish stabs + bell lead | ~168 BPM | 3 / 7 / 11 / 15 |
| "Bloom Theory" | Future bass, supersaw chords, vocal-ish chops | ~150 BPM | 2 / 6 / 10 / 13+ |
| "Overclock" | Drum'n'bass, breakbeat, sub bass, arp | ~174 BPM | 4 / 8 / 12 / 16 |
| "Pixel Heart" | Chiptune, square/triangle leads, noise drums | ~140 BPM | 1 / 5 / 9 / 12+ |

Per song: **45–60 seconds**, arranged as intro → A → B → the **BREAK section** → outro, with a clean
loop-safe tail. Each is authored at a known sample-level length so charts and audio agree exactly. Stems
stay simple and readable (kick, snare/hat, bass, chord pad, lead, FX) so the same note data can drive both
audio and onset checking.

Also generated: **tap sound** (three variations, panned per lane), **break charge** cue, **UI tick**,
**purchase chime**, **stamp hit**, plus a short **menu BGM loop**.

### 3.4 Charts — 16 hand-authored data files, validated against the audio

Four songs × four difficulties = **16 charts**, each hand-authored as data (JSON), not algorithmically
dumped. Each chart records: song id, difficulty id, level on the 1–16+ scale (honouring the `+` variant),
BPM, offset, and a note list of `{timeMs, lane, type, durationMs?, slideDir?}`.

A **validator script** (`npm run charts:check`) enforces, per chart:

1. Times are monotonically increasing and inside the audio's real duration.
2. Lanes are 0–5 and valid for the note type (Flicks and Slides only on lanes the geometry supports).
3. Each tap/hold onset falls within a tolerance window of a real transient in the generated audio.
4. No two notes in the same lane overlap; hold durations do not collide with the next note.
5. Density and max simultaneous-note count stay within a per-difficulty budget, so Easy is genuinely easy
   and Expert genuinely hard.
6. Every song contains at least one BREAK section and its notes sit inside it.

Chart authoring is written against the drum/lead events the synth script already knows about, so alignment
is checkable rather than asserted. The validator's report is part of "done".

### 3.5 Menus, state and economy

Real client-side state, persisted across app restarts (`AsyncStorage`), initialised to look like the
sketches (`Owned: 10,123` coins, `LV 21`, one mission checked):

- **Player profile** — level, XP, coins, per-song best score/grade/accuracy, play count.
- **Shop economy** — three skins (Default owned; Pastel 5000, Tropical 5000, Primary SOLD) and two partners
  (one purchasable, one SOLD) as drawn. Buying deducts coins and flips ownership; sold-out items are
  non-interactive. Insufficient funds shows a real error toast.
- **Customization** — equipping a skin changes note visuals in gameplay immediately; equipping a partner
  changes the mascot on Home and Results. Unowned items are greyed, hatched and crossed out.
- **Note skins** — at minimum the Default skin (as drawn in the legend) plus one alternate (Primary,
  three-colour) that is visually distinct in play, so the Shop has a visible payoff.
- **Daily missions** — three missions derived from real events (e.g. "clear 2 songs", "hit 1000 notes",
  "earn 500 coins"), progress tracked, checkboxes tick, completion awards coins which the Rewards screen
  reflects ("also reflects coins earned from missions").
- **Settings rows, all functional** — Note Speed ±0.1, Offset ±0.1, Background Brightness ±10, Tap Sounds
  on/off, Mascot on/off, BGM Volume slider (0–100, default 75), SFX Volume slider (0–100, default 73),
  Delete account (three-step confirm, wipes storage). Mascot off swaps the Results illustration for the
  song jacket, exactly as annotated.
- **Start screen hamburger → Settings**, including the annotated "transfer account + clear cache" entries —
  implemented honestly as *export save data* / *clear local cache*, since there is no backend.

### 3.6 Art and visual direction

Fully rendered **neon / anime**, not pencil — the presentation says the high-fidelity version is "not an
actual wireframe". The wireframe *layouts and proportions* are kept; the *surface* is production art.

- **Vector characters, drawn in code.** The mascot and the pet creature are built from Skia paths (or
  `react-native-svg` paths if Skia is unavailable — see §5.1), with idle bob, hair/skirt sway, blink, and a
  thumbs-up pose for Results. Partner #2 is a second vector creature. This is the main character-art lift
  and gets dedicated time.
- **Raster generated by script** (`npm run assets:build`, Node + ImageMagick/skia-canvas on this machine):
  four song jackets (1600×1600), four gameplay background stills, menu background washes, a note-skin
  sprite atlas, coin/item icons, achievement and UI textures. Deterministic, regenerable, committed.
- **Gameplay presentation** — lane glow following the beat, particles on hit, judgement pop animation,
  combo counter punch, health-bar shake on damage, break-star supernova expansion, background brightness
  obeying the Settings slider, subtle audio-reactive pulse, per-song palette ambience.
- **Menu polish** — the DJ-disk carousel physically rotates and snaps; jacket art cross-fades; pill buttons
  have press depth and a light sweep; every screen transition is animated (shared-element where it reads
  well); the neon lightning-bolt divider on Home is animated.
- **Haptics** (`expo-haptics`) — light impact per tap hit, selection tick on flick, medium impact on break,
  success notification on Full Combo, warning on health-critical. A master haptics toggle is added to
  Settings (not in the sketch, but a tester will want it).

### 3.7 Telemetry and surveys

The proposal's Nov 5 milestone needs task completion time, UI error rate, SUS and SEQ. All of it is local
and exportable — no backend, no accounts, no network.

- **Event log** — every screen view, navigation action, button tap, mis-tap, setting change and gameplay
  judgement is appended to a local log with a monotonic timestamp and the current screen. Survives app
  restarts, capped by size.
- **SUS** — the standard 10-item, 5-point questionnaire, reachable from Settings, scored by the standard
  formula, stored with a timestamp.
- **SEQ** — a 7-point single-case question ("Overall, how easy was that task?") shown after each of four
  prompted tasks. A **Test Kit** panel in Settings lists the four tasks (e.g. 1: start a song and play it
  through; 2: change the note speed to a specific value; 3: buy a skin and equip it; 4: find your score
  from the last play). The researcher taps *Start task*; reaching the task's target screen auto-presents
  the SEQ and records elapsed time, so task completion time and UI error rate fall out of the log.
- **Export** — one button writes a single JSON session file (events, task timings, SUS, SEQ, gameplay
  results, device/app metadata) and opens the iOS share sheet via `expo-sharing` + `expo-file-system`, so
  it can be AirDropped or mailed off the phone. Format documented in `lyra/docs/telemetry-schema.md`.

### 3.8 Layout and orientation

The specs are a 1600×1000 (16:10) landscape canvas; an iPhone in landscape is ~19.5:9. The app uses a
**fixed 16:10 design stage scaled to fit**, with background art extended to fill the extra width and UI
kept inside the stage. This preserves every `bounds_pct` relationship from the wireframes instead of
distorting them. Orientation is locked to landscape (`expo-screen-orientation`), status bar hidden, and
safe-area insets respected for the notch/Dynamic Island.

## 4. Why this shape

- **The demo exists to be usability-tested.** That is why telemetry and surveys are in scope, why every
  menu button must do something real, and why Delete-account friction and mission progress are implemented
  rather than drawn.
- **Spreading Notes is the project's thesis.** The presentation's argument rests on it, so gameplay must be
  genuinely playable by a first-time tester on a real phone, not a canned animation.
- **Original assets avoid licensing and showcase the team's own design.** All audio and art are generated
  from committed scripts, so the submission is self-contained and every asset is defensibly original.
- **"Highly polished for a wireframe/demo"** means the surface must exceed the artifact's own low
  expectations: real audio, real haptics, real animation, no scaffolding visible to a tester.

## 5. Technical approach and known risks

### 5.1 Stack

**Expo SDK 52+ (React Native), TypeScript, run in Expo Go on the iPhone over the LAN.**
Skia (`@shopify/react-native-skia`) for the playfield, notes, characters and effects;
`react-native-reanimated` for UI-thread animation; `expo-haptics`; `expo-audio` for playback;
`react-native-gesture-handler`; `zustand` (or React context) for state; `AsyncStorage` for persistence.

I agree with React Native here, with one caveat worth stating up front: RN is not a game engine, and this
demo does not need one. The render load is a few dozen vector notes on a fixed playfield plus menu
animation — well within Skia's ability. What RN genuinely makes hard is **sample-accurate audio timing**,
which is the risk the plan spends its first milestone on, not the visuals.

Risks and their mitigations, in build order:

1. **Skia availability in Expo Go.** Expo Go ships a fixed native module set; I will verify Skia renders in
   the installed Expo Go build on the device as **Phase 1**, before any feature work. If it does not, the
   fallback is `react-native-svg` + Reanimated for all vector rendering (visually similar, lower particle
   ceiling), decided at that point rather than in week three.
2. **Audio/visual clock drift.** Notes are positioned from a smoothed clock derived from the audio
   player's reported position, rendered on the UI thread; judgement compares input timestamps against the
   same clock. If `expo-audio` reporting proves too coarse, fallback order is (a) interpolate between
   position samples, (b) a native-precision metronome from a short looping buffer, (c) evaluate the
   `expo-av` route. This is the single biggest technical risk, and why gameplay lands early.
3. **LAN connectivity.** Phone and Linux box on the same Wi-Fi; `npx expo start` then scan. `--tunnel`
   documented as a fallback for a locked-down network.
4. **iOS audio rules.** Audio only starts after a user gesture (the Tap-to-start tap primes the audio
   session); silent-switch behaviour and playback mode configured explicitly so music plays with the
   ringer switch off.
5. **Haptics in Expo Go on iOS** work, but not with Low Power Mode on and are subtly different per device —
   the haptic map is tuned on the actual phone, and haptics are always additive (never the only feedback
   for a hit).

### 5.2 Repository layout

New code lives under `lyra/`; existing documentation is **input only and must not be modified**:

```
lyra/
  app/                 Expo Router routes: index (start), home, select, game, results,
                       rewards, shop, customization, settings, survey, pause
  src/game/            engine: clock, spawn, judgement, scoring, health, chart loading
  src/render/          Skia scenes: playfield, notes, effects, characters, backgrounds
  src/ui/              shared neon components: pill buttons, cards, tabs, sliders, modal
  src/state/           store, persistence, economy, missions, profile
  src/telemetry/       event log, task timer, export
  assets/              generated audio, jackets, backgrounds, icons
  charts/              16 chart JSON files
  docs/                telemetry-schema.md, chart-format.md, device-testing.md
tools/
  synth/               audio generation script -> assets/audio
  artgen/              jacket/background/texture generation -> assets/img
  validate-charts/     chart validator against generated audio
```

The wireframe JSON files stay exactly as they are and act as the layout contract; a short
`lyra/docs/wireframe-mapping.md` records which screen implements which spec file and where the
implementation deviates, and why.

## Phases

### 1. Device spike

Stand up the Expo + TypeScript app in `lyra/`, run it in Expo Go on the iPhone over the LAN, and confirm
the four things that could invalidate the whole plan: Skia renders, haptics fire, audio plays with the
ringer switch off, and landscape orientation locks. Decide the SVG-vs-Skia fallback here and record it in
`lyra/docs/device-testing.md`. Nothing else is built until this is green on the real phone.

### 2. Asset pipeline

Build and run the deterministic generators: `tools/synth` producing the four songs (intro → A → B →
BREAK → outro, 45–60s each, at the tempos and lengths in §3.3) plus tap, break, UI, purchase and stamp
SFX and the menu BGM loop; `tools/artgen` producing four jackets, four gameplay backgrounds, menu washes,
the note-skin atlas and icons. Wire `npm run assets:build` so everything regenerates from scratch offline.
Listen to and look at the output before moving on.

### 3. Gameplay core

Implement the Spreading Notes engine: smoothed audio-derived clock, lane geometry from the wireframe
vanishing point, all five note types with their gesture handling, judgement windows, scoring, combo,
health bar, pause menu, countdown and song-clear outro. One placeholder chart on one song, playable on the
phone, tuned until it feels right. This is where the audio-clock risk is retired.

### 4. Phase 3 Polish

Resolves failing phase 3 exit gate Makes gameplay space span phone width rather than be square Makes notes larger for visibility Makes hitbox match in size Makes gameplay look better without doing phase 8 work (e.g. making cooler looking lanes and diamond

### 5. Charts

Hand-author all 16 charts against the generated audio, then get `npm run charts:check` fully passing, with
its report covering note counts, density, same-lane overlap and onset alignment. Play every chart to
confirm the difficulty curve — Easy clearable by a first-time tester, Expert demanding.

### 6. Menu screens

Build Start, Home, Song Select, Shop, Skin Detail pop-up, Customization and Settings to the wireframe
`bounds_pct` layouts at neon production fidelity, with the vector mascot and pet, the DJ-disk carousel,
animated transitions, and every annotated interaction working — including functional settings rows, the
purchase flow with real coin deduction, equipping cosmetics, and the three-step Delete-account confirmation.

### 7. Results, rewards and economy

Complete the post-song loop: Results with real judgement counts, grade SS–F, CLEAR/FC/AP stamp and the
mascot-or-jacket swap honouring the Mascot setting; Rewards with animated XP bar, coins credited, and daily
missions advancing from real play; persistence of profile, coins, purchases and equipped cosmetics across
restarts.

### 8. Surveys and telemetry

Add the local event log, the four-task Test Kit with automatic timing and SEQ presentation, the SUS
questionnaire in Settings, and single-file JSON export through the iOS share sheet. Document the schema in
`lyra/docs/telemetry-schema.md` and run one complete session end to end.

### 9. Polish and device QA

Particles, hit effects, break supernova, combo punch, sound design, haptic tuning, accessibility labels,
performance on-device, and edge cases (interruptions, backgrounding, insufficient coins, sold-out items).
Then a full manual playthrough of every flow on the iPhone, written up as the run instructions in
`lyra/docs/device-testing.md`.

Audio, art and charts are **not** a trailing "assets" task: phase 2 and phase 4 are named, budgeted
milestones, and the pipeline is scripted so regeneration is cheap.

## 6. Out of scope (explicitly)

- No backend, accounts, cloud save, or real "transfer account".
- No online leaderboards, no social features, no monetisation.
- No story mode, no characters beyond one mascot, one pet and two partners.
- No iOS App Store build, TestFlight, or EAS cloud build — Expo Go over LAN is the distribution method.
  An installable build would be a separate run.
- No Android-specific tuning; it should run there, but the iPhone is the target.
- No changes to the three existing design documents or `wireframes/`.

## 7. How we will know it is done

**Runs on the phone:** launched in Expo Go on the iPhone over Wi-Fi, landscape, no red box, no visible
placeholder text anywhere.

**A full loop is playable:** Start → Home → Song Select (any of 4 songs, any of 4 difficulties) → Gameplay →
Results → Rewards → back to Song Select or Home, with audio, haptics and animated visuals, and the
score/grade actually computed from the notes hit.

**All ten screens plus pause, delete-confirmation and surveys are reachable and functional:** every button
in the wireframes does what its annotation says, and settings changes have visible or audible effect.

**All 16 charts exist and validate:** `npm run charts:check` passes with a report showing note counts,
density and onset alignment per chart; every song has a BREAK section; Easy is clearable by a first-time
tester.

**Assets are original and reproducible:** `npm run assets:build` regenerates all audio and raster art from
scratch into `lyra/assets/` with no network access, and the four songs sound like four different genres at
the specified tempos and lengths.

**State persists and the economy works:** coins, purchases, equipped cosmetics, note speed and volumes
survive an app restart; buying a skin and equipping it visibly changes gameplay.

**Testing kit works:** a session can be run end to end and exported as one JSON file through the iOS share
sheet, containing the event log, task timings, SUS score and SEQ responses.

**Verification commands** (all runnable locally):

```bash
cd lyra && npm run typecheck      # TypeScript clean
cd lyra && npm run charts:check   # 16 charts valid against audio
cd lyra && npm run assets:build   # regenerates audio + raster art deterministically
cd lyra && npm run lint           # if an eslint config is added
```

This repository declares **no check tiers**, so automated check runs are unavailable to this project. If
you want the run's verification wired into the harness, create `.agent/checks.json` with tiers for
`typecheck`, `charts:check` and `assets:build` before the build starts — otherwise verification is the
commands above plus the on-device checklist in `lyra/docs/device-testing.md`.

## 8. Open items for review

- The title **Lyra** (placeholder).
- The four song names, genres and difficulty levels in §3.3.
- The five judgement tiers (Perfect/Great/Good/Bad/Miss) versus the sketch's four.
- Adding a **haptics on/off** setting not present in the sketch.
- The exact four Test Kit tasks in §3.7, since the proposal names the metrics but not the tasks.
