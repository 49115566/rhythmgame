# Phase 2 — Asset Pipeline: Implementation Plan

## What this phase delivers

The approved description (§ "Phases", phase 2) gives this phase exactly one job:

> Build and run the deterministic generators: `tools/synth` producing the four songs (intro → A → B →
> BREAK → outro, 45–60s each, at the tempos and lengths in §3.3) plus tap, break, UI, purchase and stamp
> SFX and the menu BGM loop; `tools/artgen` producing four jackets, four gameplay backgrounds, menu washes,
> the note-skin atlas and icons. Wire `npm run assets:build` so everything regenerates from scratch offline.
> Listen to and look at the output before moving on.

So the phase ends with four artifacts and nothing else:

1. **`tools/`** — a root-level, dependency-free (no `node_modules` required) set of ESM scripts: an audio
   synth that renders the four songs and the SFX set, an art generator that renders every raster, and one
   orchestrator that runs both.
2. **Generated assets in `lyra/assets/`** — four songs with per-song timing data, seven-plus SFX,
   the menu BGM loop, four jackets, four gameplay backgrounds, menu washes, the note-skin atlas with its
   frame map, and the icon/texture set. Committed, because §3.6 says "Deterministic, regenerable, committed".
3. **`npm run assets:build`** — regenerates all of the above from scratch, offline, byte-identically.
4. **A review packet plus two documents** — `lyra/docs/asset-pipeline.md` (how the pipeline works, what
   guarantees it makes) and `lyra/docs/asset-review.md` (the listen-and-look record, with the measurements
   beside the aesthetic verdict).

No gameplay, no charts, no menu screens, no player state. Phase 2 produces the bytes; phases 3–8 consume
them.

## Repository state this plan is written against

Verified in the worktree at `8ed207b` before planning:

- `lyra/` exists with the phase-1 spike: `app/{index,_layout}.tsx`, `app/spike/{render,haptics,audio}.tsx`,
  `src/spike/*`, `src/ui/{DesignStage.tsx,theme.ts}`, `src/config/renderBackend.ts`,
  `scripts/{check-deps.mjs,gen-spike-tone.mjs}`, `docs/device-testing.md`,
  `assets/audio/spike/spike-tone.m4a` (44,391 bytes), `package.json`, `app.json`, `tsconfig.json`.
- There is **no** `tools/` directory, no `lyra/assets/audio/songs/`, no `lyra/assets/img/`, no root
  `package.json`, and **no `.agent/checks.json`**. Every path this plan names outside the list above is new.
- `lyra/package.json` scripts today: `start`, `start:tunnel`, `ios`, `typecheck`, `deps:check`, `spike:tone`.
  Dependencies already include `expo-asset` (`~58.0.21`), which the registry milestone can use.
- `lyra/node_modules/` is **absent** in this worktree. Nothing under `lyra/` typechecks or bundles until
  `npm install` runs once (needs the npm registry). The asset generators themselves must not need it — that
  is one of this phase's guarantees.
- `lyra/.gitignore` is `node_modules/`, `.expo/`, `dist/`, `*.tsbuildinfo`, `.DS_Store`. It does not ignore
  anything under `lyra/assets/`, so generated assets will be committed by default — which is what §3.6 wants,
  and why the temporary-WAV directory needs an ignore entry in milestone 1.
- `RENDER_BACKEND` is `'skia'`, recorded green by the phase-1 device session. Phase 2 is renderer-agnostic:
  it emits PNG raster, which both backends display identically.
- The wireframe JSON is the layout contract and is read-only. §5.2 fixes the tree: `tools/synth/`,
  `tools/artgen/`, `tools/validate-charts/` are **top-level, siblings of `lyra/`**; generated output lives in
  `lyra/assets/`. So `lyra`'s script invokes `node ../tools/build-assets.mjs`, and the generators write to
  `../lyra/assets/…`. `tools/validate-charts/` is phase 4 and is not touched here.

### Toolchain measured on this machine

Not assumed — measured, because the phase's central claim is "deterministic, regenerable".

| Tool | Version / capability | Used for |
|---|---|---|
| `node` | v24.18.0 | all generators, WAV authoring, manifest, checks |
| `npm` | 12.0.2 | `npm run assets:build` |
| `ffmpeg` | 6.1.1-3ubuntu5+esm15 | WAV → `.m4a` (AAC), loudness, spectrograms |
| `ffprobe` | present | duration / sample-rate / channel assertions |
| encoders | `aac`, `pcm_s16le`, `flac`, `libmp3lame` | AAC for delivery, PCM for the intermediate |
| filters | `ebur128`, `loudnorm`, `astats`, `showwavespic`, `showspectrumpic`, `afade`, `adelay`, `highpass`, `lowpass`, `areverse` | loudness normalisation, review art, band analysis |
| ImageMagick | 6.9.12-98 Q16 — `convert`, `identify`, `montage` | PNG post-processing, contact sheets |
| `rsvg-convert` | 2.58.0 (also ImageMagick's `svg` delegate) | SVG → PNG for all art |
| fontconfig | 2250 system fonts | see "no baked text" below |
| node synth cost | 6 voices × 50 s = **215 ms** compute + **57 ms** WAV write (8.8 MB stereo 16-bit 44.1 kHz) | the whole audio pipeline is seconds, not minutes |
| ffmpeg cost | 50 s stereo AAC 160 kbps ≈ **830 KB**, ~5 s | four songs ≈ 3.3 MB, well under a minute |

### Determinism, measured — four findings that shape the plan

I ran each of these rather than trusting the tools' reputations. Two of the four changed the design.

1. **`ffmpeg` AAC output is byte-identical run to run**, including with default multithreading (two 20 s
   encodes: `sha256` equal; also equal with `-threads 1` and with `-movflags +faststart`). Passing
   `-map_metadata -1 -fflags +bitexact -flags:a +bitexact` keeps encoder and version strings out. **So the
   committed `.m4a` files can be byte-compared, and a clean-room rebuild can be asserted exactly.**
2. **ImageMagick PNGs are *not* byte-identical by default.** Two identical `convert` runs differed:
   the file carried a `tIME` chunk. Pixel data was identical (`convert png -> rgb:- | sha256` matched), so the
   difference is container metadata only. Adding `-strip -define png:exclude-chunk=date,time` made the files
   byte-identical across three runs at 1600×1600. **Every PNG the pipeline writes goes through that flag
   set**, and `-depth 8` too (`+noise` produced a 16-bit file, which would double the size and break
   comparisons).
3. **`convert` on an SVG input is not deterministic; `rsvg-convert` is.** Two `convert in.svg` runs gave
   different hashes; two `rsvg-convert` runs of the same SVG gave identical bytes at 1200×1200 and 1600×1600.
   **All SVG rasterisation goes through `rsvg-convert`**, and `convert` is used only for post-processing PNG.
   `montage` contact sheets are deterministic with the same `-strip`/`exclude-chunk` flags.
4. **AAC decoding is not sample-aligned to the source, but the container is.** A 4.000000 s source
   (176,400 frames) decodes to 177,152 frames — 752 extra, the encoder priming and padding — and the 1.000 s
   test click moves **−0.612 ms**. `ffprobe` reports `duration=4.000000`, `duration_ts=176400` exactly.
   **Consequence: chart/audio agreement is defined against container duration and the generator's declared
   sample length, never against a decoded frame count**, and −0.6 ms is two orders of magnitude inside any
   judgement window §3.2 will use. This is written into `asset-pipeline.md` so phase 4 does not rediscover it
   as a bug.

A fifth finding is a limitation, stated rather than papered over: **`unshare -rn` is refused in this sandbox**
(`write failed /proc/self/uid_map: Operation not permitted`), so "offline" cannot be proven by a network
namespace here. The plan's substitute is a static import scan plus a no-`node_modules` build, and a documented
one-minute human proof (fresh clone, Wi-Fi off). See milestone 7 and the risks.

## Design decisions this plan makes

### 1. No text baked into generated rasters

The jackets need the song title and artist. The wireframe draws those as **separate label elements**
(`preview_song_name`, `preview_artist` in `04_song_select.json`), not inside the jacket art, and the app has
real `Text` for them. So the generators emit **imagery only**, and the app composites type at runtime.

That decision removes an entire class of nondeterminism and licensing work. I measured the alternative: with a
private `FONTCONFIG_FILE` pointing at one vendored `.ttf`, text rendering *is* byte-identical across runs — but
it differed from the system-fontconfig render (`48d065b…` vs `5a403cf…`), and system fontconfig resolved a
deliberately-missing family to Noto Sans Regular. Font fallback is the cliff. Keeping glyphs out of the raster
means the art is reproducible on any machine with `rsvg-convert` and no font policy at all. If a later phase
genuinely needs baked text, the private-fontconfig recipe is in `asset-pipeline.md` as the documented path.

### 2. Song timing data is a first-class output, not a side effect

§3.3: "Stems stay simple and readable … so the same note data can drive both audio and onset checking."
§3.4: charts are "written against the drum/lead events the synth script already knows about, so alignment is
checkable rather than asserted."

So each song emits three files: the `.m4a`, a `meta.json` (BPM, sample rate, exact `lengthSamples`,
`lengthMs`, section boundaries in samples and ms, loop points) and an `events.json` (every kick, snare, hat,
bass, chord and lead onset with its **sample index**). Phase 4's validator reads `events.json`; phase 3 reads
`meta.json` for the audio's real duration and the section map. This is the single most load-bearing
interchange in the project and it is cheap to produce now.

### 3. Sample-exact lengths, with the awkward tempo handled explicitly

Bars at 4/4 give these lengths — all four inside §3.3's 45–60 s:

| Song | BPM | ms/bar | Section bars (intro/A/B/BREAK/outro) | Total bars | Length |
|---|---|---|---|---|---|
| Neon Skyline | 168 | 1428.571… | 6 / 10 / 10 / 6 / 4 | 36 | 51.43 s |
| Bloom Theory | 150 | 1600 | 4 / 8 / 8 / 6 / 6 | 32 | 51.20 s |
| Overclock | 174 | 1379.310… | 4 / 10 / 10 / 6 / 6 | 36 | 49.66 s |
| Pixel Heart | 140 | 1714.286… | 4 / 8 / 8 / 4 / 4 | 28 | 48.00 s |

`44100 × 60 / BPM` is an integer for 168 (15,750), 150 (17,640) and 140 (18,900) but **not for 174**
(15,206.896…). A naive per-beat float accumulation drifts, and phase 4's validator would then disagree with
the audio by an audible margin at the end of the song. The synth therefore advances by an **integer sample
accumulator** (`beat n at round(n × samplesPerBeat)`), declares `lengthSamples` as `round(totalBars × 4 ×
samplesPerBeat)`, truncates or pads the rendered buffer to exactly that count, and exports every onset as an
integer sample index. Charts then derive `timeMs = round(sample / 44.1)` from data that is exact by
construction. Recorded as a hard rule in `asset-pipeline.md`.

### 4. Formats, dimensions and a size budget

| Asset group | Format | Dimensions | Why |
|---|---|---|---|
| Songs (×4), menu BGM | `.m4a` AAC 44.1 kHz stereo, 160 kbps | 45–60 s; BGM ~20 s loop | matches the spike tone's container; `expo-audio` plays it |
| SFX (tap ×3, break charge, UI tick, purchase chime, stamp hit) | `.m4a` AAC 44.1 kHz, mono | 60–600 ms | one decoder, one codec; tap ×3 panned per lane |
| Jackets | PNG (24-bit, `-depth 8`) | 1600 × 1600 | §3.6 states the size |
| Gameplay backgrounds | PNG | 2400 × 1000 | §3.8 needs bleed past the 1600×1000 stage |
| Menu washes | PNG | 1600 × 1000 | flat gradients, compress hard |
| Note-skin atlas + frame map | PNG + JSON | 2 skins × 5 note types, 256 px cells | see milestone 5 |
| Icons / UI textures | PNG | 64–512 px | coin, item, stamps, badges |

Measured sizes: 1600×1600 full-colour PNG ≈ 555 KB, `png8` ≈ 270 KB, JPEG q88 ≈ 92 KB (JPEG is also
deterministic); 2400×1000 PNG ≈ 496 KB. **Budget: `lyra/assets/` under 15 MB committed.** PNG everywhere
(neon line art wants lossless); if the budget is exceeded, `png8` for jackets and JPEG q88 for the four
backgrounds are both measured-deterministic fallbacks, and the choice is recorded in the manifest rather than
made silently.

### 5. One orchestrator, one manifest, one determinism contract

`tools/build-assets.mjs` is the only entry point. It runs an ordered step list, each step declaring its
outputs, and writes `lyra/assets/manifest.json`: `{ schemaVersion, generator: { name, version }, steps:
[{ id, outputs: [{ path, bytes, sha256, kind, meta }] }] }` — sorted, no timestamps, no absolute paths.

Contract every step must satisfy, and which the build asserts:

- **Deterministic** — same inputs, byte-identical outputs. The build has a `--check` mode that re-runs every
  step into a temp directory and compares hashes against the manifest, then exits non-zero on any mismatch.
- **Hermetic** — reads only files under the repo, spawns only `ffmpeg`/`ffprobe`/`rsvg-convert`/`convert`.
  No network, no clock, no `Math.random`, no environment-dependent font lookup.
- **Scratch-clean** — `--clean` deletes only its own declared outputs. **`lyra/assets/audio/spike/` is never
  touched**: the phase-1 tone stays as the device-testing record and the pipeline must not eat it.
- **Idempotent** — running it twice in a row changes nothing, including the manifest.
- **Self-asserting** — every step verifies its own output (duration, sample rate, channels, dimensions,
  non-blank variance, loudness band) before the manifest is written; a bad render fails the build rather than
  landing in the repository.

## Scope guard

In scope: `tools/` (synth, artgen, orchestrator, shared lib), generated audio and raster under
`lyra/assets/`, the `assets:build` / `assets:check` npm scripts, an in-app asset registry so the bytes are
reachable from code, the review packet, and `lyra/docs/{asset-pipeline,asset-review}.md`.

Out of scope, each owned by a later phase — do not build it here: the gameplay engine, clock, judgement,
and the consumption of note sprites (phase 3); the 16 charts and `tools/validate-charts/` (phase 4, though it
will read this phase's `events.json`); menu screens and the vector mascot — the mascot is Skia/SVG paths in
code, **not** a generated raster (phase 5); economy and persistence (phase 6); telemetry (phase 7); particles
and on-device tuning (phase 8). The phase-1 spike tone is superseded by this pipeline but is not deleted here.

## Milestones

### 1. Pipeline skeleton, shared audio core, and the SFX set

Stand up `tools/` as a dependency-free ESM tree (no `package.json`, no `node_modules` needed) and prove the
whole determinism contract end to end on the smallest real deliverable: the SFX set from §3.3.

`tools/lib/wav.mjs` writes 16-bit PCM WAV from `Float32Array` channels — RIFF/`fmt `/`data` headers, explicit
channel count, sample rate and frame count, no reliance on any library. `tools/lib/ffmpeg.mjs` wraps
`spawnSync` with a preflight that fails on `ENOENT` with "install ffmpeg" rather than a Node error code,
mirrors the argument-array style (and the printed-command trick) of the existing
`lyra/scripts/gen-spike-tone.mjs`, and encodes with the exact flags measured above
(`-c:a aac -b:a … -ar 44100 -ac … -map_metadata -1 -fflags +bitexact -flags:a +bitexact`).
`tools/lib/rng.mjs` is a seeded `mulberry32`-style PRNG — the only randomness allowed in the pipeline.
`tools/lib/manifest.mjs` builds and writes the sorted, timestamp-free manifest. `tools/lib/assert.mjs` is the
shared assertion kit (fail with a path and a reason, never a stack trace alone).

`tools/synth/sfx.mjs` synthesises, per §3.3: **tap ×3 variations, each panned per lane** (four lanes → the
game pans by lane and picks one of three, so the set is a short pitched click with three slightly different
timbre/decay profiles); **break charge** (a rising noise-plus-sine swell, ~600 ms); **UI tick** (~60 ms
soft blip); **purchase chime** (two-note arpeggio, ~450 ms); **stamp hit** (a low thump plus metallic sparkle,
~300 ms). Each is peak-normalised to about −3 dBFS. Per-lane panning is authored into the file where §3.3 asks
for it (three tap variations, panned), and the lane assignment is documented in `meta`.

`tools/build-assets.mjs` is the orchestrator: ordered step list, `--clean`, `--check`, `--only <id>`, a
`--jobs` free sequential run (determinism before speed), and the manifest write. It starts with the SFX steps
only; later milestones append. `lyra/package.json` gains `assets:build` (`node ../tools/build-assets.mjs`),
`assets:check` (`… --check`) and `assets:clean` (`… --clean`). `lyra/.gitignore` gains
`assets/.tmp/` so intermediate WAVs never enter the tree.

**Files:** tools/build-assets.mjs, tools/lib/wav.mjs, tools/lib/ffmpeg.mjs, tools/lib/rng.mjs, tools/lib/manifest.mjs, tools/lib/assert.mjs, tools/synth/sfx.mjs, lyra/package.json, lyra/.gitignore, lyra/assets/manifest.json
**Tier:** none

### 2. Song engine and "Neon Skyline"

Build the synthesis engine and take one song all the way to a committed `.m4a` with its timing data, so the
engine's shape is proven before three more songs depend on it.

`tools/synth/voices.mjs` gives the voices §3.3 names, kept deliberately simple and readable: `kick`, `snare` /
`hat` (noise plus envelope), `bass` (sine/saw with a low-pass), `chordPad` (detuned saw stack), `lead`
(bell/FM-ish and square variants), `fx` (risers, impacts, reverse cymbals via `areverse`-equivalent
buffer reversal). Each voice is a pure function from `(sampleRate, noteParams) -> Float32Array`, so a voice can
be unit-probed in isolation and the same note list drives both audio and `events.json`.

`tools/synth/engine.mjs` owns the sample-accurate clock: an integer beat accumulator
(`beatSample(n) = round(n × 44100 × 60 / bpm)`), a bar/section scheduler driven by the song definition,
per-section gain automation (filter sweeps, ducking for the future-bass pump, half-time feel for the
drum'n'bass), a stereo mixer with per-voice pan, and a master limiter. Its output is **exactly
`lengthSamples` frames** — computed from the definition and asserted, never "however long the render ran".

`tools/synth/song-render.mjs` turns a song definition into three outputs: the WAV (in `lyra/assets/.tmp/`,
deleted after encoding), the `.m4a` (through `lib/ffmpeg.mjs`, with loudness normalisation to about
−14 LUFS integrated and true peak ≤ −1 dBTP via `loudnorm`/`ebur128`), and `events.json` + `meta.json` from
the scheduler's own event list — the array that produced the audio, which is why alignment is a fact rather
than a claim.

`tools/synth/songs/neon-skyline.mjs` is the J-pop song: ~168 BPM, bright guitar-ish stabs (short saw chords
with a fast decay) and a bell lead, 6/10/10/6/4 bars, 51.43 s.

**Files:** tools/synth/engine.mjs, tools/synth/voices.mjs, tools/synth/song-render.mjs, tools/synth/songs/neon-skyline.mjs, tools/build-assets.mjs, lyra/assets/audio/songs/neon-skyline.m4a
**Tier:** none
**Depends-on:** 1

### 3. The other three songs and the menu BGM loop

Add Bloom Theory (future bass — supersaw chords, heavy sidechain pump, vocal-ish formant chops, ~150 BPM,
32 bars, 51.20 s), Overclock (drum'n'bass — breakbeat from the noise voices, sub bass, arpeggio, ~174 BPM,
36 bars, 49.66 s, the one tempo whose `samplesPerBeat` is not an integer), and Pixel Heart (chiptune — square
and triangle leads, noise drums, ~140 BPM, 28 bars, 48.00 s). Each reuses milestone 2's engine unchanged; a
song that needs an engine change is a signal the engine was too narrow, and the change is allowed but must
keep every earlier song byte-identical (checked by `assets:check`).

Each song's **BREAK section** is musically distinct and identifiable — drums drop, a filter sweep and a
sustained pad carry it, then an impact returns to the outro. §3.4 requires a BREAK section per song and phase 4
will place notes inside it, so `meta.json` carries its exact sample boundaries. Each track also gets a
**loop-safe tail**: a short fade and a reverb/echo tail trimmed so the end does not click and the last bar
could splice to the first without a transient — asserted by a seam-continuity check (the amplitude and
derivative at the final sample against the first).

`tools/synth/menu-bgm.mjs` renders the short menu BGM loop from §3.3: ~20 s, gentle, tempo-stable, with
**declared loop points** in `meta.json` (start/end sample) and the same seam check — the loop must be
sample-exact so phase 5 can restart it without a gap.

Two machine checks stand in for an ear, and are honest about what they can and cannot prove:

- **Onset alignment** — decode each song, detect transients (spectral-flux onset detection in Node over the
  decoded PCM), and assert that each detected strong onset sits within **±5 ms** of a declared `events.json`
  onset. This is tight and meaningful. A *global* BPM estimator is not: I measured a naive autocorrelation
  detector at 0.2–2.6 BPM error (168 → 165.4), which is too loose to gate §3.3's tempo table. Tempo is
  therefore asserted **by construction** (the clock is integer-sample and the definition states the BPM), and
  cross-checked by declaring that every bar-downbeat onset lands on its computed sample.
- **Genre distinctness** — a per-song fingerprint from `ffmpeg` band analysis (`highpass`/`lowpass` splits →
  energy ratios), transient density, spectral centroid and event density, asserted pairwise-separated above a
  threshold. This catches "all four songs came out as the same pad with a different tempo", which is the
  realistic failure. It cannot prove a song sounds like J-pop; that is the listen step in milestone 7.

**Files:** tools/synth/songs/bloom-theory.mjs, tools/synth/songs/overclock.mjs, tools/synth/songs/pixel-heart.mjs, tools/synth/menu-bgm.mjs, tools/synth/engine.mjs, tools/build-assets.mjs
**Tier:** none
**Depends-on:** 1, 2

### 4. Art canvas core, four jackets, four gameplay backgrounds

Stand up the raster half of the pipeline with the two largest, most visible asset groups.

`tools/lib/svg.mjs` builds SVG documents in Node — an element tree serialised to a string, with helpers for
gradients, radial glows, star/polygon paths, chevrons, noise overlays and masks. `tools/artgen/palettes.mjs`
defines the neon palette tokens (background near-black, per-song accent pairs, the difficulty colours §3.6's
notes cite: Easy purple, Normal teal/blue, Hard orange/brown, Expert red/pink) and the four songs' distinct
schemes so the jackets, backgrounds and gameplay ambience agree. `tools/artgen/render.mjs` is the one place
that shells out to `rsvg-convert` and then post-processes the PNG through `convert` with
`-strip -define png:exclude-chunk=date,time -depth 8` — the two flags whose absence I measured producing
non-identical bytes.

I verified librsvg applies `feGaussianBlur` and `feMerge` (a glow produced soft falloff and a measurably higher
standard deviation than the same ring unfiltered), plus gradients, masks and text. So glows, bloom and mask
fades are available; a hand-built blur (repeated semi-transparent strokes) is the fallback if any effect
misbehaves, and the render step asserts each image is non-blank (mean and standard deviation above a floor) so
a silently-filterless render cannot ship.

**Four jackets, 1600×1600**, one per song, each built from that song's palette and a motif drawn from its
genre — the wireframe's own doodle (crescent moon, small star, cloud shape in `04_song_select.json`) is the
starting motif for one of them so the art reads as the same product. Composed from seeded geometry, not
noise: every jacket is regenerable and diffable. **Four gameplay backgrounds, 2400×1000** — per §3.6 and
§3.2's `A_BACKGROUND` annotation ("a less distracting bg image") these are deliberately quiet: dark, low
contrast, a wide gradient plus faint motif, no high-frequency detail that would compete with notes. They must
survive the Background Brightness slider at both ends, so their mid-tone is measured and recorded.

**Files:** tools/lib/svg.mjs, tools/artgen/palettes.mjs, tools/artgen/render.mjs, tools/artgen/jackets.mjs, tools/artgen/backgrounds.mjs, tools/build-assets.mjs, lyra/assets/img/jackets/neon-skyline.png, lyra/assets/img/bg/neon-skyline.png
**Tier:** none
**Depends-on:** 1, 2, 3

### 5. Menu washes, note-skin atlas, icons and UI textures

Finish the raster set with the pieces phases 3–5 consume directly.

**Menu washes** (`tools/artgen/washes.mjs`) — wide 1600×1000 soft gradient fields, a few variants, used behind
the menu cards so §3.6's "menu background washes" is not a flat colour. Low-frequency only, so they compress
and stay out of the way of text.

**Note-skin atlas** (`tools/artgen/atlas.mjs`) — the load-bearing one. Two skins × all five note types from
the legend in `01_gameplay_screen.json`:

- **Default** — tap: concentric red/white donut; flick: teal ring with outward white arrow; slide: vertical gold
  chevron chain with a gold star terminal; hold: purple capsule with a white star cap; break: large outlined
  star with a rainbow inner star.
- **Primary** — the three-colour alternate §3.5 requires ("visually distinct in play, so the Shop has a
  visible payoff"): the same five silhouettes rebuilt in a red/yellow/blue primary scheme, distinct in
  *shape cues as well as hue* so it reads at speed and on a small phone screen.

Rendered into a single PNG with a fixed cell grid (256 px cells at the sheet's design scale) and, crucially,
a companion `note-skins.json` frame map: skin → note type → `{x, y, w, h, anchorX, anchorY}` plus the hold
capsule's 9-slice insets (a hold's body must stretch to its duration, so its cap art cannot be one rect). The
build asserts every frame is in bounds, no two frames overlap, every (skin, note type) pair is present, and no
cell is blank — the map is what phase 3 draws from, so a wrong rect is a gameplay bug three phases later.

**Icons and UI textures** (`tools/artgen/icons.mjs`) — coin, item/generic shop item, the three stamps
(CLEAR / Full Combo / All Perfect per §3.2 and the `03_rewards_screen.json` annotations), achievement badges,
and a small set of UI textures (card grain, neon streak, divider highlight) for §3.6's polish. Sized for the
places the wireframes name (coin next to `10,123` and `+125`; a stamp area on Results).

**Files:** tools/artgen/washes.mjs, tools/artgen/atlas.mjs, tools/artgen/icons.mjs, tools/build-assets.mjs, lyra/assets/img/atlas/note-skins.png, lyra/assets/img/atlas/note-skins.json
**Tier:** none
**Depends-on:** 1, 2, 3, 4

### 6. In-app asset registry and bundle resolution

Make the bytes reachable from code, and prove they resolve inside a real Metro bundle — otherwise the pipeline
produces files that phase 3 cannot load and nobody finds out until the device.

`lyra/src/assets/registry.ts` holds **static `require()` calls** (Metro only resolves literal paths) for every
committed asset, behind typed lookups: `SONGS[id] -> { audio, meta, events }`, `JACKETS[songId]`,
`BACKGROUNDS[songId]`, `WASHES`, `SFX[name]`, `ICONS[name]`, `NOTE_SKIN_ATLAS`. `lyra/src/assets/atlas.ts`
imports `note-skins.json` and re-exports a typed frame lookup validated at module load (a missing skin or note
type throws with the offending pair named). `lyra/src/assets/types.ts` holds the shared types including
`SongId`, `DifficultyId` and the atlas frame shape, so phase 3 imports one vocabulary rather than redefining
it. Nothing here renders anything; it is a typed index and a set of assertions, deliberately small.

Verification is the bundle, not a screen: `npx expo export --platform ios` must succeed with every asset
present in the output's asset table, which is the same check phase 1 used to prove route resolution. This
milestone needs `npm install` (registry) once — the one point in the phase where the network is required, and
it is required for the *app*, not for asset generation.

**Files:** lyra/src/assets/registry.ts, lyra/src/assets/atlas.ts, lyra/src/assets/types.ts
**Tier:** none
**Depends-on:** 5

### 7. Clean-room rebuild, offline guard, review packet, and the documents

Turn the pipeline's promises into evidence, and produce the artifacts the "listen and look" step needs.

**Clean-room rebuild** — delete every declared output (preserving `lyra/assets/audio/spike/`), run
`npm run assets:build` from scratch, and assert the regenerated tree is byte-identical to what is committed
(`assets:check` against the committed manifest). This is the check that proves the committed assets are the
generated assets and not hand-edited: with AAC and PNG both measured byte-deterministic, a mismatch is a real
finding, not noise.

**Offline guard** — since `unshare -rn` is refused here, two substitutes plus one honest caveat:
(a) `tools/build-assets.mjs --offline` sets a flag and the build **statically scans** every `tools/**/*.mjs`
for `fetch`, `http`, `https`, `net`, `dns`, `tls` imports/uses and fails on a hit; (b) the build must complete
with `lyra/node_modules/` absent and `npm_config_offline=true`, proving it depends on no package and no
registry. The caveat — a true network-namespace proof needs a fresh clone with Wi-Fi off, one minute of a
person's time — goes in `asset-pipeline.md` as a numbered instruction, not as a claim the run cannot make.

**Review packet** in `lyra/assets/review/` — the material for "listen to and look at the output":
per song, a `showwavespic` waveform image, a `showspectrumpic` spectrogram, and the `ebur128` loudness/true-peak
readings; one `montage` contact sheet of all four jackets, one of the four backgrounds, one of the atlas, one
of the icons; and a single `review.json` + `review.md` table naming every asset with its duration/dimensions,
bytes, loudness or dominant hue, and a blank `verdict` cell. `lyra/docs/asset-pipeline.md` documents the tree,
the determinism contract and its measured basis (the four findings above, with the numbers), the sample-exact
timing rule, the interchange formats for phases 3 and 4, and the size budget. `lyra/docs/asset-review.md`
is the listen-and-look record: what to play, what to look at, in what order, with the measurements beside the
blank verdicts.

The aesthetic verdict is a person's, and this plan says so rather than inferring it. The run's gate for this
milestone is machine-checkable: the clean-room rebuild matches, the offline guard passes, `review.json` covers
every manifest entry with nothing missing, no `verdict` cell silently pre-filled, and both documents exist
with no `TBD` outside the verdict column.

**Files:** tools/build-assets.mjs, lyra/assets/manifest.json, lyra/assets/review/review.json, lyra/assets/review/review.md, lyra/docs/asset-pipeline.md, lyra/docs/asset-review.md
**Tier:** none
**Depends-on:** 1, 2, 3, 4, 5, 6

## Verification

This project declares **no check tiers** — there is no `.agent/checks.json` in the worktree — so every
milestone is `**Tier:** none` and nothing is harness-gated. Verification is the terminal. If tiers should
exist, `.agent/checks.json` must be created **before** the build turn, and this plan re-issued with an
`assets:build` and a `typecheck` tier (see open questions).

**Pipeline gate, run at the end of every milestone** (all must pass; a broken pipeline is not carried forward):

```bash
cd lyra && npm run assets:build          # full regeneration from source, writes the manifest
cd lyra && npm run assets:check          # re-runs every step, byte-compares against the manifest
cd lyra && npm run assets:build          # second run: proves idempotence (manifest unchanged)
node --check ../tools/build-assets.mjs && for f in ../tools/**/*.mjs; do node --check "$f"; done
```

`assets:check` is the load-bearing one: it re-renders everything into a temp directory and diffs hashes, so a
step that has quietly become time-, font- or thread-dependent fails here rather than in a phase-4 chart
mismatch. Every milestone also re-runs the previous milestone's assertions — adding songs must not perturb the
SFX bytes, and adding art must not perturb audio.

**Per-asset assertions each milestone's steps perform on their own output** (fail the build, never warn):

| Class | Assertion |
|---|---|
| Song audio | container duration equals declared `lengthMs` within 1 ms; `ffprobe` sample rate 44100, 2 channels, codec `aac`; integrated loudness inside the target band; true peak ≤ −1 dBTP; every strong detected onset within ±5 ms of a declared event; all five sections present and ordered; BREAK section non-empty |
| Menu BGM | as above, plus loop points inside the file and a seam-continuity check across them |
| SFX | duration inside its declared window; mono; peak-normalised; tap ×3 mutually distinct by spectral centroid; break/UI/purchase/stamp all present |
| Jackets / backgrounds / washes | exact dimensions; 8-bit sRGB; mean and standard deviation above a blank-image floor; byte-identical on re-render |
| Atlas | every (skin, note type) frame present; all rects in bounds; no overlapping rects; no blank cell; hold capsule has 9-slice insets; JSON parses against `types.ts`'s shape |
| Icons | every named icon present at its expected size |
| Manifest | sorted; no timestamps or absolute paths; every declared output exists with a matching hash; total size under budget |

**App-side gate for milestone 6 only:** `cd lyra && npm install && npm run typecheck && npm run deps:check &&
npx expo export --platform ios --output-dir dist` — the export is what proves every registry `require()`
resolves and lands in the bundle's asset table.

**Final phase gate (milestone 7):** clean-room rebuild byte-identical to the committed tree; `--offline`
static scan clean; `review.json` covering every manifest entry; both documents present with no `TBD` outside the
review verdict column. The human listening/looking is recorded in `asset-review.md` and is the phase's last
act — it is not something this plan can claim on the run's behalf.

## Risks and edge cases

1. **Determinism is a claim until it is measured, and two common tools default to nondeterministic.** I
   found two: ImageMagick's `tIME` chunk, and `convert` reading SVG. Both are cheap to fix once known and
   expensive to discover at milestone 7, when a byte-mismatch looks like a corrupt generator. Mitigation: the
   flag set is centralised in `tools/artgen/render.mjs` (one place, milestone 4) and `assets:check` runs at
   every milestone from milestone 1 onward — before any art exists, so the flags are proven on audio first.
2. **The 174 BPM song is the timing trap.** `samplesPerBeat` is 15,206.896…; per-beat float accumulation
   drifts enough that phase 4's validator would disagree with the audio by an audible margin near the end.
   Mitigation: integer sample accumulator, `lengthSamples` declared and truncated to, onsets exported as
   integer sample indices, and the ±5 ms onset assertion catching any drift immediately.
3. **AAC priming makes decoded audio longer than the container.** Measured: 752 extra frames, click displaced
   −0.612 ms. If phase 4 or phase 3 measures alignment by decoding and counting frames, everything reads
   ~17 ms long and offsets look wrong. Mitigation: the rule is documented in `asset-pipeline.md` (align to
   container duration and declared sample length), `meta.json` carries `lengthSamples` explicitly, and the
   number is recorded so it cannot be mistaken for a bug.
4. **"Four distinct genres" is an aesthetic claim a script cannot make.** The realistic failure is four
   variations of the same track. Mitigation: per-genre voices and arranging decisions that differ structurally
   (future bass's ducking, DnB's breakbeat subdivision, chiptune's pulse-lead and noise drums, J-pop's stab
   rhythm), a measured fingerprint separation, and the listen step in milestone 7 — with the fingerprint
   *beside* the verdict rather than instead of it. If a song fails the ear test, the fix is a definition change
   and a rebuild, which the pipeline makes cheap by design.
5. **Baked text would poison determinism.** The jacket title is the obvious temptation. Measured: font
   fallback is environment-dependent (a missing family resolved to Noto Sans Regular under system fontconfig;
   a private `FONTCONFIG_FILE` produced different bytes again). Mitigation: no text in rasters at all — the
   wireframe draws titles as separate labels — so the art is reproducibly fontless, and the private-fontconfig
   recipe is documented if a later phase insists.
6. **"Offline" cannot be proven by a network namespace in this sandbox.** `unshare -rn` failed with
   `Operation not permitted`. Mitigation: static import scan, a build that completes with `node_modules`
   absent, and a documented one-minute fresh-clone proof for the person. Stated as a limitation, not hidden.
7. **The phase-1 spike tone must survive `--clean`.** `lyra/assets/audio/spike/spike-tone.m4a` is referenced by
   `src/spike/AudioProbe.tsx` and by `docs/device-testing.md` §7; a `--clean` that globs `lyra/assets/audio/**`
   would delete a committed asset the device record depends on. Mitigation: `--clean` removes only declared
   outputs, the spike directory is outside every step's declaration, and milestone 1 asserts the file's hash is
   unchanged after a clean build.
8. **Size budget creep.** Four 1600×1600 PNGs plus four 2400×1000 backgrounds plus an atlas, washes, icons and
   four songs could reach 15–20 MB, and these files are committed forever and shipped to a phone over Wi-Fi.
   Mitigation: measured per-file sizes in the design above, a hard budget asserted in the manifest step, and
   measured-deterministic fallbacks (`png8` ≈ 270 KB, JPEG q88 ≈ 92 KB) with the choice recorded in the
   manifest rather than made quietly.
9. **The atlas frame map is a contract with phase 3.** A wrong rect or a misordered cell is invisible in the
   pipeline and obvious only in play, several phases later. Mitigation: the atlas ships with a machine-checked
   frame map (bounds, overlap, completeness, non-blank), a typed in-app lookup that throws on an unknown pair,
   and 9-slice insets for the stretchable hold capsule.
10. **Milestone 6 is the only step that needs the network.** `npm install` is required for `expo export`, and
    the registry is reachable now but is outside the run's control. Mitigation: it is the last-but-one
    milestone so a failure cannot invalidate the generated assets (which need no packages), and the milestone
    names it explicitly so the failure is diagnosable.
11. **The generators are the project's longest-lived scripts** and will be re-run by hand for years. A
    dependency-free tree (`tools/` with no `package.json`) means they still run on a fresh clone with no
    `npm install` — verified feasible by phase 1's `.mjs` script style and Node 24's ESM support. Mitigation:
    keep every generator dependency-free and reachable via `node ../tools/build-assets.mjs`.
12. **Loudness normalisation can mask a synthesis bug.** If a song is quiet or clipping, `loudnorm` will
    "fix" it and hide the cause. Mitigation: assert pre-normalisation peak and RMS in a wide but finite band,
    so a silent or hard-clipped render fails before normalisation, and record both numbers in the review table.

## Open questions that need a decision

1. **Create `.agent/checks.json` before the build?** The description names tiers for `typecheck`,
   `charts:check` and `assets:build`. This project declares none, so every milestone here is `**Tier:** none`
   and leans on the shell commands above. If you want milestone gates, that file must exist **before** the
   build turn starts and this plan should be re-issued with an `assets:build` tier (and `typecheck` on
   milestone 6).
2. **How far should the "listen and look" gate reach?** My recommendation: the run produces the review packet
   and both documents, and the *aesthetic* verdict is yours between phases — this plan does not claim it. The
   alternative is to treat "sounds like J-pop / drum'n'bass / chiptune / future bass" as a build-time gate,
   which no script can honestly decide. If you want a harder gate, the honest form is "you listen and reply
   before phase 3 starts", which costs one pause.
3. **Which song gets the wireframe's own jacket doodle?** The crescent-moon-and-cloud motif in
   `04_song_select.json` is the only art the sketches specify. My recommendation: it becomes **Neon Skyline**'s
   jacket (the default-selected song in Song Select), so the first jacket a tester sees is recognisably the
   one from the wireframe. Say if you would rather it stay a neutral placeholder for all four.
4. **Is a menu BGM loop ~20 s the right length?** §3.3 says only "a short menu BGM loop". 20 s at a gentle
   tempo is long enough not to feel repetitive across the menus and short enough to stay small. Say if you want
   it shorter, or want a separate loop per screen.
5. **Should the review packet's spectrograms and contact sheets be committed?** My recommendation: yes — they
   are the evidence that the assets were looked at, and they are small (a few hundred KB total). The
   alternative is to generate them on demand and commit only `review.json`, which keeps the tree leaner but
   loses the record.
6. **Do the SFX need to be `.m4a`, or would uncompressed `.wav` be better for tap latency?** I plan `.m4a`
   for one codec and small size, matching the spike tone; `expo-audio` decodes both. A raw WAV for the tap
   sounds specifically would remove any decoder latency risk in the most timing-critical sound in the game, at
   roughly 25× the bytes for a 60 ms file (~5 KB vs ~100 KB total, so trivially affordable). My
   recommendation: WAV for the three tap sounds and the break cue, `.m4a` for the rest — flag this if you would
   rather keep one format everywhere.
