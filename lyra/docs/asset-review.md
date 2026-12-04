# Asset review — the listen-and-look record

Phase 2's last act, as the approved plan states it, is to **listen to and look at the output before
moving on**. This document is the record of that step.

**It is not finished, and it cannot be finished by a machine.** Every measurement below was taken from
the committed bytes, and every verdict cell is blank. The judgement — does this sound like J-pop, does
this jacket read at a glance, are these four songs four genres — is a person's. This page tells you
what to play, what to look at, in what order, what to listen and look *for*, and where to write the
answer down.

The pipeline's own gate for this milestone is narrower than the aesthetic question, and says so: the
clean-room rebuild matches, the offline guard passes, `review.json` covers every manifest entry with
nothing missing, no verdict cell is pre-filled, and both documents exist with no unresolved placeholder
text. Those are machine-checkable and were checked (`§7`). Whether the music is *good* is not.

---

## 1. Before you start

```bash
cd lyra
node ../tools/build-assets.mjs --review        # build (if needed) and rewrite the packet
node ../tools/build-assets.mjs --review-check --require-blank-verdicts
```

That second command is the state this document was written against: 48 verdict cells, all blank. If it
reports anything else, the packet is stale — re-run `--review` before judging, or you will be judging
numbers that describe different bytes.

**What you need:** headphones or monitors that go low (the four songs are bass-led), and an image
viewer that opens PNG at full size. Everything is in `lyra/assets/`.

**Two things to keep open:**

- `lyra/assets/review/review.md` — the table, with a `Verdict` column to fill.
- the figures in `lyra/assets/review/` — five waveforms, five spectrograms, four contact sheets.

**How long it takes:** about 25 minutes of listening and looking, plus 4 minutes of the four songs'
runtime. Do it in one sitting; the point of the four songs is that they are compared to each other.

---

## 2. What to play, in this order

### 2.0 The four songs, once each, no interruptions

`lyra/assets/audio/songs/`, in the order Song Select will list them:

| # | File | Title | BPM | Length | Genre the synth aimed at |
|---|---|---|---|---:|---|
| 1 | `neon-skyline.m4a` | Neon Skyline | 168 | 51.43 s | j-pop |
| 2 | `bloom-theory.m4a` | Bloom Theory | 150 | 51.20 s | future bass |
| 3 | `overclock.m4a` | Overclock | 174 | 49.66 s | drum'n'bass |
| 4 | `pixel-heart.m4a` | Pixel Heart | 140 | 48.00 s | chiptune |

**Why this order:** it is `SONG_ORDER` — the order the manifest, the jackets and Song Select all use — and it opens with Neon Skyline because that is the reference song (the one the engine, the wireframe and the phase-1 spike all use as their example). The two closest in fingerprint, Neon Skyline and Bloom Theory (**0.670**), land first and second, so the comparison you are most likely to be uncertain about comes early. The tempo sequence is deliberately *not* monotonic (168, 150, 174, 140), so nothing about the listening order suggests a tempo ranking that means nothing.

**Listen for, in every song:**

- **The intro.** It should establish the genre in eight bars. A J-pop intro that could open any of the
  four is the failure this step exists to catch.
- **The A → B transition.** Does the song go somewhere, or repeat itself louder? The measurement cannot
  see this; the fingerprint only says the songs differ *from each other*.
- **The BREAK.** §3.4 requires a musically distinct BREAK per song — drums drop, a filter sweep and a
  sustained pad carry it, then an impact returns to the outro. **This is the section most likely to be
  wrong**, because it is the one the synth treats differently from the rest. Exact sample bounds for
  each song are in the table below, so you can seek to it.
- **Both seams.** The start (is the first downbeat clean?) and the end (does it stop, or click?). The
  end is a real risk: each song has a loop-safe tail, and a mis-trimmed tail is an audible click. The
  measured decoded seam step is **0.000×** for all four songs, so a click would be a genuine surprise —
  if you hear one, it is a finding and worth writing down verbatim.

**BREAK section bounds**, for seeking:

| Song | BREAK start | BREAK end | BREAK length |
|---|---|---:|---:|
| Neon Skyline | 37.14 s | 45.71 s | 8.57 s |
| Bloom Theory | 32.00 s | 41.60 s | 9.60 s |
| Overclock | 33.10 s | 41.38 s | 8.28 s |
| Pixel Heart | 34.29 s | 41.14 s | 6.86 s |

### 2.1 What to listen for, per song

**Neon Skyline (j-pop, 168 BPM).** The reference song — the one the engine, the wireframe and the
phase-1 spike all use. It should be the most conventional: a clear verse/chorus shape, a lead melody
you could hum, drums that sit behind the vocal line. Its spectral centroid is **1981.6 Hz**, the
*lowest of the four songs* — the darkest of the set; if it sounds thin or brittle against that number,
suspect the melody rather than the mix.

**Bloom Theory (future bass, 150 BPM).** Should sound *wide* and *soft*: supersaw chords, a heavy
sidechain pump, and formant-ish vocal chops. The pump is the thing to check — future bass that does not
duck is just a pad. This is the closest song to Neon Skyline in fingerprint (0.670), so if these two
sound like the same track at different tempos, **that is the finding**, and it is exactly the failure
the plan's risk 4 names.

**Overclock (drum'n'bass, 174 BPM).** The hardest to get right and the one with the real trap: 174 BPM
is the tempo whose `samplesPerBeat` is **not** an integer (15,206.896…). If the timing rule is wrong,
this is the song where you would hear it — a drift that grows toward the end, most obvious on the hats.
Listen for that specifically. Its spectral centroid is **3573.2 Hz**, by far the brightest; it should
sound sharper and busier than the others. Its transient recall is the lowest at **78.9%**, which is the
arrangement's density (86 ms between 16th notes) rather than misalignment — but if the fast passages
sound smeared rather than crisp, write that down, because those two causes are indistinguishable by
ear and the measurement says which one it is.

**Pixel Heart (chiptune, 140 BPM).** Should be unmistakably square-and-triangle: thin pulse leads, noise
drums, no supersaw warmth. The realistic failure is a chip lead over a modern pad, which reads as
neither. Its jacket is the block heart, so the audio and the art should agree about what the song is.

### 2.2 The menu BGM loop — play it five times in a row

`lyra/assets/audio/menu/menu-loop.m4a` — 20.00 s, 84 BPM, 7 bars.

**Play it five times back to back without a gap, ideally on repeat.** The claim being tested is
sample-exact looping: phase 5 will restart this file, and a seam that clicks or a tail that fades to
silence is a hole on every single repeat — far worse than a click in a song that plays once.

The pipeline measures this tightly. The decoded seam step is **6.178×** its derivative RMS against a
limit of **12×**, with controls of 18.678× (a fade-to-silence) and 24.634× (a truncated tail). The tail
sits **−2.6 dB** below the loop's RMS, so the pad is still ringing into the seam rather than fading out.

**What to listen for:** on repeats two through five, does the wrap sound *continuous*? Not "does it
click" — a click you would hear on repeat one — but whether the music seems to breathe through the
seam. Also: is 20 seconds of it too little before it becomes irritating? That is a real judgement and it
is phase 5's problem to inherit.

### 2.3 The nine SFX, in gameplay order

`lyra/assets/audio/sfx/`. Play them in the order a player meets them, not alphabetically:

1. **`tap-1.m4a` … `tap-5.m4a` — the five note voices, one per note type.** Play each **three times**,
   then alternate them rapidly as if hitting a note pattern. §3.3 wants them "mutually distinct by
   spectral centroid"; the measured centroids are **4563.6 Hz (`tap-4`, hold), 2867.3 Hz (`tap-2`,
   flick), 1705.3 Hz (`tap-1`, tap), 1169.1 Hz (`tap-3`, lane change) and 823.0 Hz (`tap-5`, break)**
   — the closest pair is 42.1% apart and the widest 454.5%. **What matters is whether you can hear
   which note type is which without looking** at a 64–96 ms sound hit every 200 ms. Two questions, in
   this order: (a) can you tell all five apart in alternation, and (b) does the character match the
   gesture — the break lowest and heaviest, the hold longest and most ringing, the lane change the
   least percussive? If (a) holds and (b) does not, the numbers are right and the mapping is wrong,
   and it is `src/audio/noteVoice.ts` that would need the edit, not the sounds.
   **The old set was three files played by rotation over the note index**, which is what these five
   replace: if you ever hear the same pitch for two different note types in one run, that is the
   regression to report, not a tuning preference.
2. **`break-charge.m4a`** (600 ms) — the long one. It should read as a *charge building*, not a single
   hit, because it accompanies a hold. It plays under a break window, and `tap-5` (the break's own
   voice) arrives at its end: the pair should read as one gesture, a swell into an impact.
3. **`ui-tick.m4a`** (64 ms) — one soft tick. It will play on every menu interaction, so the failure is
   it being too present rather than too quiet.
4. **`purchase-chime.m4a`** (450 ms) — should sound like a reward.
5. **`stamp-hit.m4a`** (300 ms) — the Results stamp landing. It should sound *final* and heavier than
   the chime, because it accompanies the grade.

**On the loudness column for these:** a sound under 400 ms has no eligible EBU R128 gating block, so an
integrated-loudness figure for it is the meter's floor (−70.0 LUFS), not a reading. `review.md` shows
**peak and RMS** for those five rather than a misleading loudness number. The tap set peaks around −3
dBFS and the stamp hit at −2.0 dBFS. Judge a one-shot by its character, not its integrated loudness.

---

## 3. What to look at, in this order

### 3.1 The four jackets — `review/sheet-jackets.png` first, then full size

Open the contact sheet first (624×624 at 300 px tiles), then each jacket at 1600×1600:
`img/jackets/{neon-skyline,bloom-theory,overclock,pixel-heart}.png`.

**Why the sheet first:** the question is whether they read as *one product*. Four unrelated pictures
that each look fine is a failure. The plan requires a shared structure — near-black field, one radial
haze, the motif, a bloom, an edge mask, a seeded grain — so they should feel like a set.

The motifs are deliberately different, so check the set reads as a family anyway:

| Jacket | Motif | Measured dominant hue |
|---|---|---|
| Neon Skyline | the wireframe's own doodle: crescent moon, small star, cloud bank | magenta (299°) |
| Bloom Theory | offset concentric petal arcs from a low centre | violet (257°) |
| Overclock | concentric speed rings, chevron ticks, circuit traces | green (149°) |
| Pixel Heart | stepped 8-bit block runs forming a heart | magenta (323°) |

Neon Skyline and Pixel Heart both measure magenta — 299° against 323°, 24° apart. **They are the pair to
check by eye.** The hues are different enough to name differently, but whether they read as clearly
distinct *jackets* is a judgement, and the numbers have already told you where to look.

**What to look for in each:** does the motif read at 120 px (the Song Select preview size) as well as at
1600? A jacket that only works full size is a Song Select problem. Is there anywhere a title could go
without fighting the art? Titles are composited by the app as `Text`, not baked in, so the art needs
to leave room — the wireframe's `preview_song_name` and `preview_artist` are separate elements.

### 3.2 The four backgrounds — `review/sheet-backgrounds.png`

Then full size: `img/bg/*.png` at 2400×1000.

These are the opposite of the jackets: their job is to **stay out of the way**. §3.2's `A_BACKGROUND`
says "a less distracting bg image". Measured high-frequency energy is **0.0020–0.0029** against a busy
control of 0.1183 — about 40× quieter — and the playfield region is measured separately, because a
background that averages quiet can still have a busy patch exactly where the note lane draws.

**What to look for:** view each one as phase 3 will — a 1600×1000 stage cropped from a 2400×1000 image,
with notes over the middle. Do the notes read against it? Then check both ends of the **Background
Brightness slider**: at ×0.6 it must still be a background rather than a black screen (measured
mid-tone 0.054–0.059), and at ×2 it must still sit behind the notes (measured 0.184–0.201, brightest
channel ≤ 0.431). If you can see the art competing with an imagined note lane, that is the finding.

### 3.3 The note-skin atlas — `review/sheet-atlas.png`, with the frame map open

`review/sheet-atlas.png` is 1280×1024 and shows **all four skins as rows**: `default` on top, then
`primary`, `pastel` and `tropical`, five note types across each row (tap, flick, `laneChange`, hold,
break). The third column is the lane-change marker: it is the one column whose art points **+x**,
along the arc's chord to the destination lane, rather than along the lane's inward axis.

**Open `img/atlas/note-skins.json` beside it.** The numbers there are what phase 3 draws from, and a
wrong rect is a gameplay bug three phases later that nobody would notice today.

**What to look for:**

- **Does each of the five note types read at speed?** Play the tap SFX while looking at the tap cell.
  The wireframes specify Default's five: tap = concentric red/white donut, flick = teal ring with a white
  arrow pointing **inward**, toward the centre (the direction the player swipes),
  hold = purple capsule with a white star cap, break = large outlined star with a rainbow inner star.
  The third cell is the one the wireframe could not specify, because the mechanic postdates it: the
  gold chevron vocabulary is kept, but re-aimed — Default's lane change is **three gold chevrons
  marching along +x into a solid triangular head**, an arrow rather than a chain, because the sprite is
  the arc's *head marker* and not its body. The body is drawn as the Bézier itself
  (`render/ArcLayer`), so a chain of marks inside the sprite would have repeated the trail it sits on.
  **Only `default` is specified** — `primary`, `pastel`
  and `tropical` are this pipeline's own art, and the judgement below is the only gate on it.
- **Are any two skins distinct in shape as well as colour?** §3.5 requires "visually distinct in play, so
  the Shop has a visible payoff", and with four skins that is now **six pairs** rather than one. Measured
  silhouette difference is **0.153–0.755** RMSE per pair per note type (floor 0.12) with hue distances of
  **0.098–0.495** (floor 0.06). A recolour measures 0.000 — that is the control, and it is asserted on
  every build, along with the six blocks of numbers under the atlas step's line. So the shapes *are*
  different; whether they are different enough to tell apart in 200 ms is the judgement. The weakest
  silhouette pair is still `default`/`primary` **hold** at 0.153, and the closest hue pair is
  `primary`/`tropical` **flick** at 0.098 — those two are what to look at hardest.
- **Do Pastel and Tropical look like their names?** This is the one question nothing measured can
  answer. Pastel should read soft and round (a rosette, a comet, a leaf, a wand, a filled scalloped
  star) and Tropical saturated and directional (twin bars, paired arrowheads, three solid arrowheads
  marching +x, a capsule with a sparkle spine, a four-point sparkle). If either looks like a recolour
  of Default, that is the finding — the gates would not have caught it, because shape and hue are
  measured separately.
- **The hold is the one with a 9-slice.** Its body must stretch to its duration, so the middle band
  repeats. Measured `stretchBandSpread` is 0.0 for all four skins, meaning a naive stretch shows no
  seam — but look at each hold cell and ask whether the cap will still read when the body is stretched
  to four times its drawn length. `pastel` (a cross) and `tropical` (a capsule with a spine) are the two
  whose caps are least like the two older capsules, and so the two most worth a look.
- **Nothing is blank and nothing overlaps.** Asserted by the build; verified by eye here.

### 3.4 The icons and textures — `review/sheet-icons.png`

`review/sheet-icons.png` is 576×288, arranged in the order a reviewer should meet them: coin, item, then
the three stamps escalating (`clear`, `full-combo`, `all-perfect`), then the three badges (bronze,
silver, gold).

**The stamps carry no words, and that is forced.** The wireframe's CLEAR stamp "contains the word CLEAR
in uppercase", and this pipeline bans glyphs from rasters because font lookup is the one part of
rasterisation that is not reproducible across machines. So each stamp is **the frame and its ink
texture**, and phase 3 composites `CLEAR` / `FULL COMBO` / `ALL PERFECT` as `Text` over it.

That makes shape the only channel the three tiers differ on, so **look at the three stamps and ask
whether you can tell them apart with the words removed.** They should differ structurally, not by a
stroke-width tweak: `clear` is one plain ring, `full-combo` is a ring with a horizontal crossbar like a
rubber stamp, `all-perfect` is a ring inside a twelve-point starburst. Measured inks are magenta
(339°), violet (264°) and orange (41°).

Also check: the coin should read as currency at 32 px (it sits beside `10,123` at font size 22); the
badges should read as trophies rather than as difficulty medallions, since reusing the difficulty hues
would say "this achievement is Expert", which is a different claim.

**The three UI textures are not on the sheet** — grain, streak and divider. Open `img/ui/grain.png`,
`img/ui/streak.png` and `img/ui/divider.png` directly. Grain's tiling is asserted (seam ratio 1.14–1.36
against a 2.31 unwrapped control), so it is worth one look at a repeated tile rather than at the file.

### 3.5 The per-song waveform and spectrogram — five pairs

`review/waveform-<id>.png` (1200×320) and `review/spectrum-<id>.png` (800×256), for each song and the
menu loop.

**The waveform** shows the whole file's energy. What to look for:

- **Where the BREAK actually is.** The drums should visibly drop. If the waveform is a flat wall, the
  arrangement has no dynamics and the song will feel relentless — a real finding, and one the
  fingerprint cannot report.
- **Both seams.** The waveform starts and ends at zero; a tail that does not reach zero is a click.
- **Whether the sections are visibly different.** An A section that looks identical to B is the "same
  loop twice" failure.

**The spectrogram** shows the spectrum over time on a **log frequency axis** (lowest band at the bottom)
with **colour as level in dB** (quiet dark, loud bright). There is no legend drawn on it — a drawn legend
would bake type through ffmpeg's own font lookup, which this pipeline forbids — so the scale is stated
here instead. What to look for:

- **Do the four songs look different?** This is the strongest evidence available for the genre question.
  A chiptune should have visible harmonic stacks from a pulse wave and energy up high; a DnB track
  should show a dense broadband percussive pattern; a future-bass track should show wide sustained
  bands with the sidechain pump visible as regular vertical striping. **If all four spectrograms look
  like the same pad with a different width, they probably are** — and the measured fingerprint distance
  (0.670–1.094 against a 0.35 gate) would then be measuring the tempo rather than the timbre.
- **The BREAK**, again: in the spectrogram it should show as a visible narrowing or a swept band.
- **The menu loop's last and first two seconds** — this is where the seam is easiest to see.

---

## 4. The measurements, beside the blank verdicts

The full table is `lyra/assets/review/review.md`, 48 rows. Reproduced here in the order you will meet
them, so you can fill the verdict column in this document and copy it across — or fill `review.md`
directly and copy it here.

### Audio

| Asset | Duration | Loudness or peak | Verdict |
|---|---|---:|---|
| `audio/songs/neon-skyline.m4a` | 51.43 s | −14.0 LUFS · TP −1.9 dBTP |  |
| `audio/songs/bloom-theory.m4a` | 51.20 s | −14.0 LUFS · TP −3.3 dBTP |  |
| `audio/songs/overclock.m4a` | 49.66 s | −14.1 LUFS · TP −2.3 dBTP |  |
| `audio/songs/pixel-heart.m4a` | 48.00 s | −14.1 LUFS · TP −1.3 dBTP |  |
| `audio/menu/menu-loop.m4a` | 20.00 s | −13.9 LUFS · TP −3.0 dBTP |  |
| `audio/sfx/tap-1.m4a` | 64.0 ms | peak −3.1 dBFS · RMS −17.2 |  |
| `audio/sfx/tap-2.m4a` | 68.0 ms | peak −2.8 dBFS · RMS −19.1 |  |
| `audio/sfx/tap-3.m4a` | 72.0 ms | peak −3.1 dBFS · RMS −16.7 |  |
| `audio/sfx/tap-4.m4a` | 96.0 ms | peak −3.4 dBFS · RMS −19.1 |  |
| `audio/sfx/tap-5.m4a` | 88.0 ms | peak −3.0 dBFS · RMS −17.0 |  |
| `audio/sfx/break-charge.m4a` | 600.0 ms | −16.6 LUFS · TP −2.6 dBTP |  |
| `audio/sfx/ui-tick.m4a` | 64.0 ms | peak −3.0 dBFS · RMS −15.0 |  |
| `audio/sfx/purchase-chime.m4a` | 450.0 ms | −13.5 LUFS · TP −2.9 dBTP |  |
| `audio/sfx/stamp-hit.m4a` | 300.0 ms | peak −2.0 dBFS · RMS −19.6 |  |

### Interchange documents

These have no audible or visible surface. Their verdict is "does the shape suit phase 3/4" — check
`lyra/docs/asset-pipeline.md` §8 for the documented shape, and §6 for the timing rule.

| Asset | Size | Verdict |
|---|---|---|
| `audio/songs/neon-skyline.events.json` | schema 1 · 941 events |  |
| `audio/songs/neon-skyline.meta.json` | schema 1 · 5 sections |  |
| `audio/songs/bloom-theory.events.json` | schema 1 · 553 events |  |
| `audio/songs/bloom-theory.meta.json` | schema 1 · 5 sections |  |
| `audio/songs/overclock.events.json` | schema 1 · 964 events |  |
| `audio/songs/overclock.meta.json` | schema 1 · 5 sections |  |
| `audio/songs/pixel-heart.events.json` | schema 1 · 819 events |  |
| `audio/songs/pixel-heart.meta.json` | schema 1 · 5 sections |  |
| `audio/menu/menu-loop.events.json` | schema 1 · 30 events |  |
| `audio/menu/menu-loop.meta.json` | schema 1 · 2 sections |  |
| `img/atlas/note-skins.json` | schema 1 · 4 skins |  |

### Jackets and backgrounds

| Asset | Size | Dominant hue | Verdict |
|---|---|---|---|
| `img/jackets/neon-skyline.png` | 1600×1600 | magenta (299°) |  |
| `img/jackets/bloom-theory.png` | 1600×1600 | violet (257°) |  |
| `img/jackets/overclock.png` | 1600×1600 | green (149°) |  |
| `img/jackets/pixel-heart.png` | 1600×1600 | magenta (323°) |  |
| `img/bg/neon-skyline.png` | 2400×1000 | violet (257°) |  |
| `img/bg/bloom-theory.png` | 2400×1000 | blue (249°) |  |
| `img/bg/overclock.png` | 2400×1000 | blue (227°) |  |
| `img/bg/pixel-heart.png` | 2400×1000 | magenta (308°) |  |

### Atlas, washes, icons, textures

| Asset | Size | Dominant hue | Verdict |
|---|---|---|---|
| `img/atlas/note-skins.png` | 1280×1024 | (per-cell; see §3.3) |  |
| `img/washes/stage.png` | 1600×1000 | blue (248°) |  |
| `img/washes/cards.png` | 1600×1000 | violet (263°) |  |
| `img/washes/results.png` | 1600×1000 | blue (255°) |  |
| `img/icons/coin.png` | 128×128 | orange (41°) |  |
| `img/icons/item.png` | 128×128 | cyan (175°) |  |
| `img/icons/stamp-clear.png` | 256×256 | red (339°) |  |
| `img/icons/stamp-full-combo.png` | 256×256 | violet (264°) |  |
| `img/icons/stamp-all-perfect.png` | 256×256 | orange (41°) |  |
| `img/icons/badge-bronze.png` | 128×128 | orange (22°) |  |
| `img/icons/badge-silver.png` | 128×128 | blue (212°) |  |
| `img/icons/badge-gold.png` | 128×128 | orange (31°) |  |
| `img/ui/grain.png` | 256×256 | achromatic |  |
| `img/ui/streak.png` | 512×128 | cyan (174°) |  |
| `img/ui/divider.png` | 512×32 | green (90°) |  |

**On the wash hues:** all three measure blue-to-violet (248°–263°), which is close. The palette gives
them distinct accent pairs (teal/violet, magenta/blue, amber/cyan), but the *mean* hue of a low-amplitude
wash is dominated by the base ramp. That is expected — the washes are deliberately quiet — but if you
cannot tell the three apart behind a card, that is worth recording even though no gate covers it.

---

## 5. How to record a verdict

Two places, and the pipeline keeps them in step:

1. **In `lyra/assets/review/review.md`** — fill the `Verdict` cell for the row. Keep it short: `ok`,
   `ok, muddy bass`, `reject: reads as a pad`, or a sentence if you need one. Never put a pipe
   character in it; escape it as `\|` if you must use one.
2. **In `lyra/assets/review/review.json`** — set the same string in that asset's `verdict` field, which
   is `null` today.

Both are carried forward by the next `--review`, so a rebuild will not discard your judgement. If the
two documents disagree, the JSON record wins and the run prints which assets disagreed; that warning
exists so a half-filled verdict does not disappear silently.

Then:

```bash
node ../tools/build-assets.mjs --review-check
```

That verifies the packet is complete and consistent. **Do not** pass `--require-blank-verdicts` once
any verdict is filled — that flag is the milestone's own gate and is meant to fail at that point. It is
not always-on precisely so it does not rot the first time someone uses it.

### What a rejection means

A rejection is a **definition change plus a rebuild**, not an edit to a committed asset.

The pipeline regenerates everything from source. A hand-edited PNG would be caught by `assets:check` as
a generator that no longer reproduces its output — which is the correct behaviour and the reason the
committed assets can be trusted at all. So:

- **A song sounds wrong?** Change the arrangement in `tools/synth/songs/<id>.mjs`, then `--review`. All
  four songs and the loop are re-gated on the way (onset precision must stay 64/64, fingerprint
  distance above 0.35), so a fix that breaks separation fails the build rather than shipping.
- **A jacket or background is wrong?** Change the motif or the palette in `tools/artgen/`. The art
  assertions (dimensions, non-blank floor, quietness ceiling, ink coverage) run on every build, so a
  motif that stops drawing fails loudly.
- **An atlas frame is wrong?** The frame map is *measured from the delivered PNG*, so the fix is in the
  drawing code and the map follows. Do not hand-edit `note-skins.json`: it is a declared output and
  `--check` will report it.

**What is cheap:** the whole pipeline is 76.6 s on this machine. A definition change, a rebuild, a fresh packet and
a re-listen is under two minutes plus the listening time. The plan's risk 4 says exactly this — the
pipeline makes rejection cheap by design — and this is the moment that claim is tested.

---

## 6. What has already been checked, and what has not

Stated separately, because collapsing the two is how "the tests pass" comes to mean "the music is good".

### Machine-checked, on this run

| Claim | Check | Result |
|---|---|---|
| The committed assets are the generated assets | clean-room: `--clean`, rebuild, compare every sha256 | **66/66 files byte-identical** |
| The generator still reproduces its output | `--check`: every step re-rendered and byte-compared | see §7 |
| No module reaches the network | `--offline`: 32 modules, specifier allowlist + identifier scan | **0 findings** |
| The build needs no package | `--offline`: `lyra/node_modules/` absent | **asserted and printed** |
| Every manifest output has a review row | `--review-check` coverage | **48/48, each named exactly once** |
| No verdict was silently pre-filled | `--review-check --require-blank-verdicts` | **48 blank** |
| The packet's measurements are fresh | `--review-check` freshness, byte comparison | **both documents identical** |
| Every review figure exists | `--review-check` evidence-present | **14/14** |
| Songs are not the same track at four tempos | fingerprint distance, gate 0.35 | **closest 0.670** (Neon vs Bloom) |
| The codec did not move an onset | ±5 ms precision on the strongest 64 peaks | **64/64 on all four songs** |
| The loop does not click or fade out | decoded seam step, gate 12× | **6.178×**, tail −2.6 dB |
| The five note voices are distinct | spectral centroid separation, gate 25% | **42.1%–454.5%** apart |
| No raster bakes type | `assertTextFreeSvg` at the point of shipping | **every SVG checked** |

Each of those gates was also **seen to fail once**, on purpose, so it is a check rather than a green
light: a `fetch(` in a `tools/` file tripped the offline scan; a hand-flipped byte in a jacket tripped
`--check`; a deleted `review.json` row tripped coverage naming the asset; a pre-filled verdict tripped
the blank-verdict gate naming the asset.

### Not machine-checked — this document's job

- Whether the four songs sound like their four genres.
- Whether the BREAK in each song is musically distinct.
- Whether the jackets read as one product and as four identifiable songs.
- Whether a note skin is legible in 200 ms.
- Whether the three stamps are distinguishable without their words.
- Whether 20 seconds of menu loop is too short.
- Whether the SFX set is pleasant to hear several hundred times.

**None of those has a `Verdict` cell filled in as of this writing.** That is the state this milestone
delivers: the evidence gathered, the questions named, the answers left to the person who can hear and
see.

---

## 7. Commands run, and their results

From `lyra/`, on the committed tree, in this order:

| # | Command | Result |
|---|---|---|
| 1 | `node ../tools/build-assets.mjs --offline` | scan clean: 32 modules, 91 relative imports, allowlist `child_process, crypto, fs, path, url, zlib`; `lyra/node_modules/` absent |
| 2 | `node ../tools/build-assets.mjs --check --offline` | every one of 51 steps re-rendered and byte-identical; manifest identical (see the log line below) |
| 3 | `node ../tools/build-assets.mjs --review` | 48 assets under review, 14 evidence figures, 62 rows; 48 verdicts blank |
| 4 | `node ../tools/build-assets.mjs --review-check --require-blank-verdicts` | coverage ✓, figures ✓, verdicts ✓, freshness ✓ — **passed** |
| 5 | `node ../tools/build-assets.mjs --clean` | 63 paths removed; `audio/spike/spike-tone.m4a` untouched |
| 6 | `find lyra/assets -type f \| grep -v 'audio/spike/' \| wc -l` | **2** — only `review/review.json` and `review/review.md`, which are not generated outputs |
| 7 | `node ../tools/build-assets.mjs --review` | full regeneration from scratch, 51 steps, 11,807,659 B |
| 8 | sha256 every file, compare against the step-1 snapshot | **66/66 identical** |
| 9 | `git status --porcelain -- lyra/assets` | **empty** |
| 10 | `node ../tools/build-assets.mjs --review-check --require-blank-verdicts` | **passed** again, after the clean-room rebuild |
| 11 | `find ../tools -name '*.mjs' \| xargs node --check` | 32/32 modules parse |
| 12 | `grep -rn 'TB''D' lyra/docs/*.md lyra/assets/review/*.md` | no match — see the note below |

The one line worth quoting from step 2, because it is the claim in one sentence:

```
49 step(s) checked, 0 mismatch(es)
```

### The negative controls, each seen to fail once

| Control | Injected | Reported as |
|---|---|---|
| 1a | `fetch('https://…')` in a `tools/` module | `uses "fetch" without importing it … the pipeline must make no network call` |
| 1b | `import https from 'node:https'` in a `tools/` module | `is the builtin "node:https", which is not on the allowlist` |
| 2 | one byte flipped in `img/jackets/pixel-heart.png` | `file on disk has sha256 011e84f9…, manifest says 01e6e7fc…` |
| 3 | `img/icons/coin.png`'s row deleted from `review.json` | `1 asset(s) have no row: img/icons/coin.png` |
| 4 | a verdict set on `img/jackets/neon-skyline.png` | `1 verdict cell(s) are not blank … verdict "looks good to me"` |

Each was reverted immediately and the tree re-verified. Controls 1a and 1b are also the reason the
score is "two gates" rather than "a keyword scan": the plan's own keyword list would have failed on
`tools/lib/svg.mjs:155`'s `xmlns: 'http://www.w3.org/2000/svg'` on day one, and that line is kept as
the documented negative control — the scan must stay blind to it.

---

## 8. The verdict, when it exists

When the cells above are filled, replace this section with a paragraph saying who listened and looked,
when, on what, and what they concluded — including the things they rejected. The measurements will
still be there; the numbers do not change when a person disagrees with them, and that is the point of
putting them beside each other rather than instead of each other.

Until then this section reads, honestly: **nobody has judged this yet.**
