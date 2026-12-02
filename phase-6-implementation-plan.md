# Phase 6 — Menu screens: Implementation Plan

## What this phase delivers

The approved description's phase 6 is one sentence, and it is a large one:

> Build Start, Home, Song Select, Shop, Skin Detail pop-up, Customization and Settings to the wireframe
> `bounds_pct` layouts at neon production fidelity, with the vector mascot and pet, the DJ-disk carousel,
> animated transitions, and every annotated interaction working — including functional settings rows, the
> purchase flow with real coin deduction, equipping cosmetics, and the three-step Delete-account
> confirmation.

Read as a checklist:

1. **Seven screens exist and are reachable**: Start, Home, Song Select, Shop, Skin Detail pop-up,
   Customization, Settings. Four of the seven do not exist in any form (`/home`, `/shop`,
   `/customization`, `/settings`, and the pop-up route); two exist as documented stand-ins that say
   "phase 6 replaces this file" in their own headers (`/`, `/select`).
2. **Each is laid out to its wireframe's `bounds_pct`**, not to hand-picked numbers. That is a claim a
   machine can check, and this plan makes it one (milestone 1).
3. **Neon production fidelity.** The wireframes are "plain white/off-white; low-fidelity graphite pencil"
   and every file's `canvas.background` says so. The surface is `project-description.md` §3.6's neon
   anime: the layout is the wireframe's, the art is not. Only the raster art exists (§5.2: phase 2 built
   it); there are no React components, no vector characters, and no motion.
4. **The vector mascot and pet** — Skia paths with idle bob, blink and sway (§3.6), replacing nothing,
   because nothing draws a character today.
5. **The DJ-disk carousel** — the song list rotates and snaps, the jacket cross-fades (§3.6).
6. **Animated transitions** — every screen transition animated, pill buttons with press depth and a light
   sweep, the neon lightning-bolt divider on Home animated (§3.6).
7. **Every annotated interaction works**: all five Home destinations, Home→Start, Song Select→Home and
   →Begin, Shop item→pop-up, pop-up close/purchase/preview, Customization equip and `to Shop`, Start
   hamburger→Settings, tap-to-start→Home, the Settings X→back.
8. **Functional settings rows**: Note Speed ±0.1, Offset ±0.1, Background Brightness ±10, Tap Sounds,
   Mascot, BGM Volume 0–100 (default 75), SFX Volume 0–100 (default 73), plus §3.6's haptics toggle, and
   the annotated "transfer account + clear cache" entries implemented honestly as *export save data* /
   *clear local cache* (§3.5).
9. **The purchase flow with real coin deduction** — buying deducts coins and flips ownership; sold-out
   items are non-interactive; insufficient funds raises a real toast (§3.5).
10. **Equipping cosmetics** — an equipped skin changes note visuals in gameplay immediately; an equipped
    partner changes the mascot on Home (§3.5).
11. **The three-step Delete-account confirmation**, "prompt MULTIPLE TIMES to make sure", ending in a data
    wipe back to first-launch state (§3.1, §3.5).

**Not this phase, and each for a stated reason:** Results (`02_results_screen.json`), Rewards
(`03_rewards_screen.json`), the mission economy that advances from real play, and persistence across
restarts are **phase 7**; the event log, SUS, SEQ, Test Kit and share-sheet export are **phase 8**;
particles, hit effects, haptics tuning, sound design and the device QA pass are **phase 9**. Gameplay's
HUD composition is phase 9's too (recorded in `wireframe-mapping.md` as a known consequence of phase 4's
playfield widening).

The phase ends with **seven screens a tester can walk through on the phone, an economy that really spends
coins, cosmetics that really change what gameplay draws, and a layout claim a Node test can audit against
the wireframe files.**

## Repository state this plan is written against

Verified in this worktree at `f32461a` ("Build milestone 9 of phase 5"), working tree clean.
`lyra/node_modules/` is **absent**, so nothing typechecks, tests or bundles until `npm install` runs once;
`npm install --dry-run` completed here in ~3.4 s, so the registry is reachable and `tsx` is obtainable.

### What exists

Routes (`lyra/app/`): `_layout.tsx`, `index.tsx` (Start, a phase-3 stand-in), `select.tsx` (Song Select, a
phase-3 stand-in), `game.tsx`, `pause.tsx`, `results.tsx`, `dev/clock.tsx`, `spike/*`. **No `home.tsx`,
`shop.tsx`, `settings.tsx`, `customization.tsx`, or pop-up route exists.**

Header and footer text in two routes already names this phase as their replacement:
`app/index.tsx:16` ("**phase 6 replaces this file** along with every other menu"), `app/select.tsx:5`
("**Phase 6 replaces this file**"), `app/results.tsx:4` (phase 6, but Results is phase 7's, see
milestone 4's note below), and `app/index.tsx:94` / `app/select.tsx:192` print "phase 6 replaces this
screen" on screen.

Shared UI: `lyra/src/ui/` holds **only** `DesignStage.tsx`, `stageMetrics.ts`, `theme.ts`. There is no
button, card, tab, stepper, slider, toggle, toast or icon component — every existing screen styles its own
`Pressable` locally (`app/pause.tsx#MenuButton`, `app/results.tsx#CardButton`,
`app/game.tsx#DebugButton`), which is three copies of the same idea phase 6 would otherwise make seven.

State: `lyra/src/state/` **does not exist**. The only module store in the app is
`lyra/src/game/sessionStore.ts` — a mutable module singleton with a listener set, a coarse snapshot
published only when a field changed, `useSyncExternalStore` in the routes, and pure enough that
`sessionStore.test.ts` drives it in Node. That is the shape phase 6's store should copy, and the reason
this plan's store is Node-testable.

Persistence: **`AsyncStorage` is not a dependency** and nothing is persisted (`package.json`'s dependency
list has no `@react-native-async-storage/async-storage`). `src/spike/results.ts:12` says "Deliberately not
persisted: one session, one process".

Themes and layout primitives that already exist and must be reused rather than reinvented:

- `lyra/src/ui/DesignStage.tsx` — the 16:10 stage. Its `aspect` prop defaults to `DESIGN_STAGE_ASPECT`, so
  **every menu already gets the wireframe's canvas**, and its own comment says "the menus pass nothing and
  are unchanged". `StageMetrics.canvas` is `{1600, 1000}` for a 16:10 stage and `scale` is
  `stageHeight / 1000`.
- `lyra/src/game/geometry.ts` — `Pct`, `Rect`, `Size`, `pctRectToCanvas(rect, canvas)`,
  `canvasRectToStage(rect, scale)`. `Hud.tsx` converts `bounds_pct` through exactly this pair, and
  `wireframe-mapping.md` records why the fixed 1600 must not be used directly. **These are the two
  functions the menus must use.**
- `lyra/src/design/canvas.ts` — `DESIGN_CANVAS = {1600, 1000}`, `DESIGN_STAGE_ASPECT = 16/10`,
  `GAMEPLAY_CANVAS_HEIGHT = 1000`. No imports at all, so Node tests can load it.
- `lyra/src/ui/theme.ts` — `colors` (background `#0B0B12`, letterbox, surface `#15151F`, stageBorder,
  textPrimary, textSecondary, accent `#5EE0C0`), `type` (title/label/readout), `fonts.mono`. It says
  "Deliberately small: colours and type only", and that a spacing/radius system is "phase-3+ shape".
- `lyra/src/render/songPalette.ts` — the per-song `glow`/`wash` mirror, checked against upstream by
  `npm run palette:check`.
- `lyra/src/assets/registry.ts` — `SONGS`, `MENU_BGM`, `JACKETS`, `BACKGROUNDS`, `WASHES` (stage / cards /
  results), `SFX` (seven names), `TAP_VARIATIONS`, `ICONS` (coin, item, three badges, three stamps),
  `TEXTURES` (grain, streak, divider), `NOTE_SKIN_ATLAS`. All literal `require()`s. The `divider` texture
  is the neon lightning-bolt asset Home's divider can draw from.
- `lyra/src/assets/atlas.ts` — `ATLAS_MAP`, `frameFor(skin, noteType)`, `ATLAS_SIZE`. It asserts at module
  load that `rows === SKIN_IDS.length`, so **the atlas and the skin id tuple move together or the app
  red-boxes at start**.
- `lyra/src/assets/types.ts` — `SKIN_IDS = ['default', 'primary']`, `NOTE_TYPES` (five),
  `ICON_NAMES`, `TEXTURE_NAMES`, `WASH_NAMES`, `SONG_IDS`, `DIFFICULTY_IDS`.
- `lyra/src/game/tuning.ts` — `NOTE_SPEED_DEFAULT = 11`, `TRAVEL_BASE_MS = 16000`,
  `TRAVEL_MIN_MS = 400`, `TRAVEL_MAX_MS = 4000`, `travelMsFor(noteSpeed)`. Its comment says "Phase 5 owns
  the slider's range … this clamp is the backstop if that range is never decided" — phase 5 did not decide
  it, so the range is this phase's (decision 5).
- `lyra/src/render/Playfield.tsx` — `BACKGROUND_BRIGHTNESS_DEFAULT = 50` and
  `brightnessOverlayOpacity(brightness)` ("100 is untouched, 0 is black"), with the prop already plumbed:
  `app/game.tsx:1068` passes `brightness={BACKGROUND_BRIGHTNESS_DEFAULT}`, a constant.
- `lyra/src/render/NoteSprite.tsx` — **`export const NOTE_SKIN_ID: SkinId = 'default'`**, used by
  `frameFor(NOTE_SKIN_ID, note.type)`. Its comment states the debt this phase pays: "`note-skins.json`
  marks `primary` `"unlocked": false`, so `default` is the only skin a player has. Phase 5's unlock is what
  makes the other reachable; **this constant becomes a setting then.**"
- `lyra/src/game/song.ts` — `resolveSong({meta, chart, travelMs, layout?, rowHistory?})` applies
  `chart.offsetMs` to every note and to every row-timeline entry, and `fail()`s if that pushes a note
  outside `0…lengthMs`. Per-chart `offsetMs` ships as 0 on all sixteen charts (phase 5 decision 8), so
  **the settings Offset row has no consumer today.**
- `lyra/app/game.tsx:309` — the one call site that reads the note speed:
  `travelMsFor(NOTE_SPEED_DEFAULT)`, inside a `useMemo` keyed on `[target, layout]`.
- `lyra/app/game.tsx:97` — the file's own header, still true: "No haptics and no tap SFX (phase 8)."
- `lyra/src/game/useSongClock.ts` — the one file that imports React, Reanimated and `expo-audio`; it owns
  `createAudioPlayer` and teardown ("`createAudioPlayer` **never releases itself**"). Any second audio
  owner phase 6 adds (menu BGM, tap SFX) has to respect that.
- `lyra/src/config/renderBackend.ts` — `RENDER_BACKEND = 'skia'`, decided by phase 1's device session and
  recorded in `docs/device-testing.md`. **Skia is the committed backend**, so the characters and the
  carousel are Skia, with no SVG fallback to design.
- `expo-clipboard` is a dependency and is already used by `src/spike/SpikeReport.tsx`,
  `src/render/DevOverlay.tsx` and `app/dev/clock.tsx`. `expo-haptics` is a dependency, imported only by
  `src/spike/HapticsProbe.tsx`. `expo-file-system` and `expo-sharing` are **not** dependencies.
- `lyra/docs/wireframe-mapping.md` — the layout-deviation record. Its table has **one row** (Gameplay) and
  its closing section, "Adding a row", prescribes exactly what phase 6 must add per screen: what moved,
  why, what is preserved, and any recorded consequence.
- `tools/artgen/atlas.mjs` (774 lines) — draws two skins × five note types, then **measures** the delivered
  PNG: every frame in bounds, frames non-overlapping, no blank cell, hold 9-slice present and uniform,
  and §3.5's distinctness gate (`MIN_SKIN_SILHOUETTE_RMSE = 0.12`, `MIN_SKIN_HUE_DISTANCE = 0.06`) with two
  printed controls. `tools/artgen/palettes.mjs` (414 lines) holds `NOTE_SKINS`, `NOTE_SKIN_ORDER` and
  `assertPaletteTokens()`, which runs at module load and refuses a malformed token, an unlisted skin, or
  two skins drawing the tap in the same ring colour.
- `tools/artgen/render.mjs` (`renderSvg`, `assertTextFreeSvg`), `tools/lib/svg.mjs` (`assertHex`, `mixHex`,
  `hueOfHex`, `hueDistance`), `tools/lib/png.mjs`, `tools/lib/assert.mjs` (`assert`, `assertEqual`,
  `assertRange`, `assertOneOf`, `assertClose`, `describe`, `AssetAssertionError`).
- `lyra/scripts/check-bundle-assets.mjs` — `npm run bundle:check` deletes `dist/`, runs
  `expo export --platform ios`, and asserts every manifest binary is in the asset table **by sha256 of its
  bytes**, and that `.json` outputs are absent by design. Regenerating the atlas therefore re-hashes through
  the manifest and this check stays the proof the bytes landed.
- `lyra/scripts/check-palette-sync.mjs` mirrors only each song's `glow`/`wash`; it cannot be disturbed by
  a new note skin.
- `lyra/scripts/check-tuning-doc.mjs` reads exactly one path (`docs/gameplay-tuning.md`) and, as phase 5's
  plan recorded, is expected to be red — see "The inherited red check" below.
- `rsvg-convert`, `convert`, `montage`, `ffmpeg` and `ffprobe` are all present on this machine; `magick`
  is not (the pipeline uses `convert`/`montage` directly).

### What does not exist, and is this phase's to create

`lyra/src/state/` (the whole economy, settings and cosmetics model), `lyra/src/ui/components/` (the shared
neon kit), `lyra/src/render/characters/` (the vector characters), the five missing routes, and any
`bounds_pct` transcription for a menu screen.

### The inherited red check, and why it is not this phase's

`npm run doc:check` **exits 1** at `f32461a`, verified in this worktree:

```
check-tuning-doc: docs/gameplay-tuning.md is INCOMPLETE (1 finding(s)).
  - 9: the rung is "not chosen" — that is no longer an acceptable answer; name rung (a), (b) or (c)
```

That is phase 4's owed decision about the audio clock, and the document's own text calls it "the correct
state and not a defect to paper over". This phase must not edit `docs/gameplay-tuning.md`, must not
"fix" the finding, and must not report it as a regression it caused. `npm run palette:check` exits 0 at
this head (verified: "matches tools/artgen/palettes.mjs for 4 songs × glow/wash").

### The wireframes this plan is written from

`wireframes/` is **read-only input** (`project-description.md` §5.2, §6: "No changes to the three existing
design documents or `wireframes/`"). The `bounds_pct` values quoted throughout this plan are read from the
committed JSON in this worktree; where a number below disagrees with the file, **the file wins** and the
transcription is the bug.

Two facts about the specs that shape several milestones:

- **A `setting_row` is not one rect.** In `09_settings.json`, `note_speed_row` is
  `{x:28, y:22, w:43, h:5}` while its `value_box_bounds_pct` is `{x:48, y:22, w:10, h:5}` and its two
  stepper buttons are `{x:59, y:21.5, w:6, h:2.3}` and `{x:59, y:24.3, w:6, h:2.3}` — boxes that overlap
  and overhang the row's own rect. So each element's own `bounds_pct` is authoritative, and a row is a
  group of boxes, not a row rect with insets.
- **The two Shop sections are stacked and the screen scrolls.** `07_shop.json`'s Skins card is
  `{x:10, y:10, w:47, h:40}` and its Partner card is `{x:10, y:52, w:47, h:40}` — both inside one 1000-px
  canvas with a `scroll_down_hint` arrow at `{48, 22, 8, 16}` between them. The screen shows both, so
  "scrollable" is a scroll view whose content is the two cards as drawn, not two separate screens.

## The technical decisions this plan makes

These are the choices a build turn would otherwise invent six different ways. Each names what it costs.

### 1. `bounds_pct` is transcribed once, into a table a test compares against the wireframe files

`project-description.md`'s phase 6 says "to the wireframe `bounds_pct` layouts". That is either a claim
someone eyeballs or a claim a machine checks. This plan makes it the second:

`lyra/src/ui/menuLayout.ts` holds, per screen, **only** the rects that come from a wireframe element's own
`bounds_pct`, keyed by that element's `id` — e.g. `START_LAYOUT.logoCloud`, `HOME_LAYOUT.rhythmGame`,
`SHOP_LAYOUT.currencySkins`, `SETTINGS_LAYOUT.noteSpeedValueBox`, `CUSTOMIZATION_LAYOUT.toShop`. Each screen
imports its own entry and converts through `pctRectToCanvas` + `canvasRectToStage` (the `Hud.tsx` idiom),
never through the fixed 1600.

`lyra/src/ui/menuLayout.test.ts` **reads `../wireframes/*.json` with `readFileSync`, resolved from
`import.meta.url`** (the pattern `src/game/chart.test.ts` already uses to read a committed file
cwd-independently), walks each spec's `elements[]` and each `rows[]`/`items[]`/`stepper`/scale-label rect
inside them, and asserts the table's value equals the file's for every element it names. It also asserts
the reverse direction — every element with a `bounds_pct` in a spec is either in the table or in an
explicit `NOT_LAID_OUT` list with a one-line reason — so a missing element is a failure rather than an
omission.

**The cost, stated:** the table is ~90 numbers transcribed by hand, and a wireframe change is now a red
test rather than a silent drift. That is the same trade `Hud.tsx#HUD_PCT` already made and
`wireframe-mapping.md` defends. **The rule that keeps one owner:** the table holds wireframe-derived rects
only. Anything phase 6 invents — a toast's position, the Customization partner row's third card, the
carousel's off-screen row offsets — lives with the screen that draws it and appears in
`wireframe-mapping.md` as a deviation. Without that rule, five milestones would edit one table.

### 2. State is a pure model plus a module store, and it is in memory this phase

`lyra/src/state/` is split the way `sessionStore.ts` and `handoff.ts` already split things:

- **Pure, Node-testable model modules** with no React and no React Native: `profile.ts` (level, xp, coins),
  `cosmetics.ts` (the catalogue and ownership), `economy.ts` (the purchase and equip transitions and their
  outcomes), `settings.ts` (every row's value, range, step and clamp), `missions.ts` (the three missions'
  shape and progress counters).
- **One module store**, `store.ts`, that holds a `ProfileState` and exposes `snapshot()`, `subscribe()`,
  `purchase(itemId)`, `equip(kind, id)`, `setSetting(key, value)`, `resetToFirstLaunch()` — the
  `sessionStore.ts` shape, so `useSyncExternalStore` reads it and `store.test.ts` drives it in Node.

**Persistence is phase 7's**, per the description's own phase 7: "persistence of profile, coins, purchases
and equipped cosmetics across restarts". So this phase's store is memory-only, and three things are
deliberately limited by that:

- "Delete account … wipes storage" resets the store to first-launch state and returns to `/`;
  `resetToFirstLaunch()` is the single call phase 7 makes also clear `AsyncStorage`.
- "Export save data" serialises the in-memory profile/settings/cosmetics to JSON on the **clipboard**
  (`expo-clipboard`, already a dependency and already the app's export idiom in `DevOverlay.tsx`), because
  `expo-file-system` and `expo-sharing` are phase 8's. The button is honest about which it is.
- A reload restores first-launch values. **This is the one place the phase can look broken to a tester**,
  and it is open question 4.

Initial state is the sketch's (§3.5): **10,123 coins**, **LV 21**, one daily mission checked. `xp` starts
at whatever the level-21 display needs, and the level/xp arithmetic is phase 7's.

### 3. The catalogue has four skins and three partners, and it is the only place an item's price and
ownership live

The wireframes describe a shop that cannot be built from the two skins the atlas ships:

- `07_shop.json#skins_grid` sells **Pastel (5000)**, **Tropical (5000)** and **Primary (SOLD)**.
- `10_customization_menu.json#skins_grid` shows **four** skins: Default (selected), Primary (available),
  Pastel (not owned), Tropical (not owned).
- `lyra/src/assets/types.ts#SKIN_IDS` is `['default', 'primary']`, and `tools/artgen/atlas.mjs` draws exactly
  those two rows × five note types.

So **Default and Primary are owned at first launch**, Pastel and Tropical are purchasable, and Primary is
SOLD in the shop because it is *already owned* — not because it is unavailable. That is the only reading
consistent with both wireframes, and it is a trap: a "SOLD ⇒ not owned" model makes Customization draw the
Primary card greyed and crossed out, contradicting `10_customization_menu.json`'s "state: available" and
this phase's own requirement that equipping changes gameplay.

`cosmetics.ts` therefore holds a catalogue with one entry per sellable/equippable item:

```
skaSkins:    default (owned, equipped), primary (owned, SOLD in shop),
             pastel (5000), tropical (5000)
partners:    mascot (owned, equipped — the character Home draws),
             partner-one (10,000), partner-two (SOLD)
```

`SOLD` is a catalogue state, not a price: it renders non-interactive (§3.5: "sold-out items are
non-interactive") and `economy.ts` refuses it with a named outcome. Ownership is separate from the shop's
*shelf*, so an owned item can still be drawn on a shelf as SOLD.

**And the purchase has to mean something**, which is what makes milestone 3 real: §3.5 requires "equipping
a skin changes note visuals in gameplay immediately" and "at minimum the Default skin … plus one alternate
(Primary…) that is visually distinct in play, so the Shop has a visible payoff". If Pastel and Tropical
have no atlas row, buying them changes nothing on screen. So the atlas gains two rows and `SKIN_IDS`
becomes four (milestone 3), passing the pipeline's existing measured distinctness gates. **This is the one
place the plan adds art the phase description does not name**, and it is open question 1.

`AtlasSkin.unlocked` in `note-skins.json` stays what it is — a pipeline record of which skin is the free
one — and the store's ownership is the app's truth. `atlas.ts` keeps validating the flag; nothing reads it
for ownership.

### 4. The Skin Detail pop-up is a `transparentModal` route, and the Shop stays mounted

`08_skin_detail_popup.json`'s canvas says "dimmed/unchanged Shop screen behind a small centered modal".
`app/pause.tsx` already establishes the pattern and documents its two hazards: a `transparentModal` route
keeps the screen beneath mounted, and `gestureEnabled: false` is not cosmetic because a swipe-dismissed
modal with no way back is a dead end.

So `/shop-item?item=<id>` is registered in `app/_layout.tsx` as `{presentation: 'transparentModal',
animation: 'fade', gestureEnabled: false}`, the Shop keeps its scroll position and coin balance live
underneath, and the pop-up reads and writes the store rather than receiving state through params — the same
reasoning `sessionStore.ts` gives for `/pause`. Its close button and the `Escape`-equivalent (back to
`/shop`) both `router.back()`.

The alternative — an in-screen overlay inside `shop.tsx` — is cheaper and was rejected because the wireframe
is explicit that the screen behind is unchanged and because the app already has one documented modal
placement; two modal mechanisms in one app is the thing that makes a later phase guess.

### 5. The note-speed range is 1.0–20.0 in 0.1 steps, and the offset row is ±100.0 ms in 0.1 ms steps

Phase 3 deferred the slider's range to phase 5 and phase 5's plan never named one, so `tuning.ts`'s
`TRAVEL_MIN_MS = 400` / `TRAVEL_MAX_MS = 4000` clamp is currently the only bound. `travelMsFor` is
`clamp(16000 / noteSpeed, 400, 4000)`, so:

- at `noteSpeed = 1.0` the formula gives 16000 ms and the clamp gives **4000** — four bars of notes visible,
  the wall `tuning.ts` calls "up to four bars" and the reason the clamp exists;
- at `noteSpeed = 20.0` the formula gives 800 ms — a note crosses its lane in under a second;
- **both ends of the clamp are reachable from the scale, so the whole displayed range does something**, which
  is what makes the ±0.1 stepper honest rather than partly inert.

`settings.ts` owns `NOTE_SPEED_MIN = 1.0`, `NOTE_SPEED_MAX = 20.0`, `NOTE_SPEED_STEP = 0.1`,
`OFFSET_MIN_MS = -100`, `OFFSET_MAX_MS = 100`, `OFFSET_STEP_MS = 0.1`, `BRIGHTNESS_STEP = 10`,
`BGM_VOLUME_DEFAULT = 75`, `SFX_VOLUME_DEFAULT = 73`, `BRIGHTNESS_DEFAULT = 50` (equal to
`Playfield.tsx#BACKGROUND_BRIGHTNESS_DEFAULT`, which stays the one definition and is imported rather than
restated). Every setter clamps and every stored value is rounded to the step, so `1.0 + 0.1` accumulated
thirty times is `4.0` and not `3.9999999999999996` — a real bug at 0.1 steps, and a test in
`settings.test.ts`.

**The offset's unit is a decision, not a fact** (open question 2): the chart's `offsetMs` is in
milliseconds, the wireframe's row shows `0` with ±0.1 steppers and no unit, so this plan reads the row as
milliseconds at 0.1 ms resolution displayed to one decimal (`−12.4`). If the intended unit is seconds, only
`settings.ts`'s four constants and the row's formatter change.

### 6. Settings take effect at the point of use, read once per run

Three settings have a gameplay consumer that exists today and one that does not:

| Row | Consumer today | Change |
|---|---|---|
| Note Speed | `app/game.tsx:309` `travelMsFor(NOTE_SPEED_DEFAULT)` | read `snapshot().settings.noteSpeed` |
| Background Brightness | `app/game.tsx:1068` `brightness={BACKGROUND_BRIGHTNESS_DEFAULT}` | read the setting; `Playfield` already does the right thing with any 0–100 value |
| Offset | **none** — `resolveSong` reads `chart.offsetMs`, which ships 0 on all sixteen charts | `resolveSong` gains `playerOffsetMs` and adds it to `chart.offsetMs` in **one** place |
| Tap Sounds | **none** — "No haptics and no tap SFX (phase 8)" | see below |
| Mascot | **none** | Home's mascot reads it (milestone 6); Results' jacket swap is phase 7's |
| BGM / SFX Volume | **none** — `MENU_BGM` is registered and nothing plays it | menu BGM owner (milestone 6) |
| Haptics (§3.6) | **none** | gates the one haptics call phase 6 makes |

**Read once per run.** `game.tsx` resolves the song inside a `useMemo` keyed on `[target, layout]`, and the
pause menu has no settings shortcut in this phase's description, so a settings change applies to the next
run rather than mid-song. That avoids a mid-run re-resolve (which would re-bake every `NoteInstance.target`
and shift notes under the player's thumb) and is the honest behaviour as long as no settings entry point
exists inside a run. Recorded in `wireframe-mapping.md`.

**Tap Sounds is the one row whose "functional" claim is thin** and this plan is explicit about it. Phase 3
deferred tap SFX to phase 8 and phase 9 owns "sound design". Phase 6 makes the row functional in the
smallest honest way: the three `TAP_VARIATIONS` players are created **once at run start** (not per tap —
`createAudioPlayer` per hit at 4–5 notes/s would be a leak and a stutter), and a claimed note plays one,
gated by `settings.tapSounds` and scaled by `settings.sfxVolume`. What phase 6 does **not** do is decide
the pan-per-lane policy, the gain curve, or the latency compensation; those are phase 9's, and the row's
existence is what they read. Risk 4 names the latency exposure.

### 7. The characters are Skia, drawn from arithmetic a Node test can pin

§3.6 asks for "Skia paths (or `react-native-svg` paths if Skia is unavailable)" with "idle bob, hair/skirt
sway, blink, and a thumbs-up pose for Results". `RENDER_BACKEND` is `'skia'`, so there is no fallback
decision to make.

The split follows `layout.ts`/`NoteSprite.tsx`: `lyra/src/render/characters/pose.ts` is a **pure module**
with the pose arithmetic — `idlePhase(tMs, seed)`, `bobOffset(phase)`, `swayAngleDeg(phase)`,
`blinkAt(tMs, seed)`, `waveAngleDeg(phase)` — so a Node test pins the motion's amplitude and period
without a device. `Mascot.tsx`, `Pet.tsx` and `Partner.tsx` turn that into Skia nodes and nothing else.

Four characters ship, matching §6's "no characters beyond one mascot, one pet and two partners":

- `Mascot` — the character `05_home_menu.json#mascot` draws (facing left, one arm raised);
- `Pet` — `05_home_menu.json#mascot_pet` (rounded blob, two pointed ears, small squiggle face);
- `PartnerOne` — "a second vector creature" (§3.6), the purchasable 10,000 partner;
- `PartnerTwo` — the SOLD partner's creature. It can never be equipped (SOLD), so its art is only ever a
  preview card; it is drawn at card size, which is why it costs less than the mascot.

`characters/registry.ts` maps a catalogue partner id to a component, total over the catalogue by
construction (`Record<PartnerId, …>`, the `registry.ts` convention), so equipping a partner cannot select
nothing.

The **thumbs-up pose is phase 7's** in the sense that only Results draws it; the pose parameter exists in
`pose.ts` because adding a `pose` prop later is cheaper than re-shaping the component.

### 8. Menu BGM is owned by one component at the menu boundary, and stops at the song

`MENU_BGM` is registered with a populated `loop` region, and §3.5 requires a **BGM Volume** row that does
something. Phase 6 therefore plays it — with the constraint `app/index.tsx` already documents: iOS will not
start an audio session before a gesture, and "a `tap to start` that also had to *prime audio* would be two
jobs for one press". So:

- The **tap-to-start press on `/` both navigates and starts the menu loop** — one gesture, two jobs, which
  is what makes the gesture free rather than a second prompt.
- One owner: a `useMenuBgm()` hook called by a single component that stays mounted across Home, Shop, Song
  Select, Customization and Settings. Mounting a player per screen would restart the loop on every
  navigation, which is the audible version of the bug.
- It **stops when a run starts** and does not resume until the player is back in a menu. Nothing may compete
  with the song's audio — `useSongClock.ts` exists to give the song's clock one owner and menu music that
  overlapped it would break the judgement arithmetic, not just the mix.
- Gain is `settings.bgmVolume / 100`; the loop uses `MENU_BGM.meta.loop`.

This is scope the phase description implies rather than states, and it is open question 6.

### 9. Transitions are router animations plus per-component Reanimated, and nothing else

"Every screen transition is animated (shared-element where it reads well)" (§3.6). With `expo-router` on a
`Stack`, transitions are `Stack.Screen` options — a slide/fade pair declared once in `_layout.tsx` — and the
"shared element where it reads well" case is the one place worth a real hero: the Shop card's preview growing
into the pop-up's `preview_image`. That is done by animating the pop-up's own preview from a measured start
rect passed as a param, **not** by adding a shared-element library (`react-native-shared-element` and
`reanimated-shared-element` are not dependencies and would need `deps:check` to agree with Expo Go's pin).

The rest is local Reanimated: pill press depth (a scale + shadow on `pressed`), the light sweep (a
`TEXURES.streak` translated across the pill on press), the Home divider (`TEXTURES.divider` with an
animated translate + opacity), the jacket cross-fade on Song Select (two stacked `Image`s with crossed
opacity), and the disk rotation (a shared value driven by both drag and snap).

## Scope guard

**In scope:** the seven screens and their routes, the `bounds_pct` table and its test, the shared neon
component kit, `src/state/` and its store, the four vector characters, the carousel, the animations, the
seven settings rows plus haptics, the purchase/equip economy, the delete-account chain, the export-save and
clear-cache entries, the two new atlas rows, and the `wireframe-mapping.md` rows for all seven screens.

**Out of scope, each for a reason:**

- **Results and Rewards screens, grade/stamp display, XP bar animation, daily-mission progress from real
  play, and `AsyncStorage` persistence.** Phase 7, by the description's own phase 7 sentence.
  `app/results.tsx`'s header says "phase 6 replaces this file" — that header is stale, and phase 6 should
  correct the comment rather than build the screen.
- **The event log, SUS, SEQ, the four-task Test Kit and the share-sheet export.** Phase 8. The
  *export save data* entry is not the telemetry export; it is §3.5's honest replacement for "transfer
  account", and it writes profile JSON to the clipboard.
- **Particles, hit effects, judgement pop, combo punch, break supernova, haptic tuning, sound design, and
  the on-device QA pass.** Phase 9.
- **Gameplay HUD composition.** `wireframe-mapping.md` already records "Phase 6 (menus and their layout
  pass) owns that composition" — but phase 9's description owns "polish", and the HUD is not a menu. This
  plan reads the phase-4 record as *naming* the issue, not as assigning the fix, and leaves the HUD alone.
  If the person wants the HUD composition fixed here, that is a question.
- **`lyra/src/game/tuning.ts`.** No judgement window, radius, health delta or travel clamp moves. The
  note-speed *range* is set in `state/settings.ts` (decision 5) and consumes `travelMsFor` as it is.
- **A shop tab on Song Select**, which `game-flow-documentation.md` mentions and neither
  `04_song_select.json` nor this phase's description draws or names.
- **`lyra/docs/gameplay-tuning.md`**, and the red `doc:check` it causes.
- **`wireframes/`, `Everett_Truitt_UIUXProjectProposal.md`, `Mobile_Rhythm_Game_UIUX_Presentation.md`,
  `game-flow-documentation.md`** — §6 makes them read-only.
- **Any Android tuning, portrait layout, or a native/EAS build** (§6).

## Milestones

### 1. The menu layout table, its wireframe audit, and the shared neon component kit

Transcribe every menu screen's wireframe `bounds_pct` into one typed table and prove it against the
committed spec files with a Node test, then build the eight shared components six screens will draw with.

**Files:** lyra/src/ui/menuLayout.ts, lyra/src/ui/menuLayout.test.ts, lyra/src/ui/theme.ts, lyra/src/ui/components/index.ts, lyra/src/ui/components/PillButton.tsx, lyra/src/ui/components/MenuCard.tsx, lyra/src/ui/components/SectionTab.tsx, lyra/src/ui/components/Stepper.tsx, lyra/src/ui/components/VolumeSlider.tsx, lyra/src/ui/components/ToggleRow.tsx, lyra/src/ui/components/Toast.tsx, lyra/src/ui/components/IconButton.tsx, lyra/src/ui/components/CurrencyPill.tsx
**Tier:** none

`menuLayout.ts` is decision 1's table. It exports one frozen object per screen —
`START_LAYOUT`, `HOME_LAYOUT`, `SELECT_LAYOUT`, `SHOP_LAYOUT`, `SKIN_DETAIL_LAYOUT`, `SETTINGS_LAYOUT`,
`CUSTOMIZATION_LAYOUT` — each a `Record<string, Pct>` plus, where a spec nests them, the sub-rects under
names that say which parent they belong to (`SETTINGS_LAYOUT.noteSpeedRow`, `.noteSpeedValueBox`,
`.noteSpeedIncrement`, `.noteSpeedDecrement`). It imports only `Pct` from `@/game/geometry` (a type), so it
is loadable in Node; a screen converts through `pctRectToCanvas` + `canvasRectToStage` itself.

`menuLayout.test.ts` is the audit, and it is the phase's strongest headless artifact:

- it reads `../wireframes/06_start_screen.json`, `05_home_menu.json`, `04_song_select.json`, `07_shop.json`,
  `08_skin_detail_popup.json`, `09_settings.json` and `10_customization_menu.json` from
  `../wireframes/`, resolved via `import.meta.url`;
- for each screen it walks `elements[]`, plus the nested `stepper`, `value_box_bounds_pct`,
  `track_bounds_pct`, `scale_labels[]`, `rows[]` and `items[]` rects, and asserts the table's value deep-equals
  the file's `{x, y, w, h}`;
- and it asserts **completeness** — every element carrying a `bounds_pct` in the spec is either named in the
  table or listed in that screen's `NOT_LAID_OUT` map with a non-empty reason string (the cases: the
  carousel's four `rows[]`, whose positions are the carousel's own because they fan and recede, and
  `09_settings.json`'s `scroll_hint`, which is a gesture affordance the phase draws with the scroll view).

The components, each a small pure renderer with `accessibilityRole` and a `testID`:

- `PillButton` — the neon pill: label, optional leading icon, `variant` (`primary` / `ghost` / `danger`),
  a disabled state that is **absent-not-greyed** for a primary action (the `PauseCard` convention: "a greyed
  button invites a press that cannot work") and *greyed* where the wireframe draws it greyed (Customization's
  unowned cards); press depth and the light sweep are milestone 12's.
- `MenuCard` — the rounded, bordered, neon-lit panel; takes a `Pct` from `menuLayout` and a `wash` from
  `WASHES`; ``cornerRadius`` read from the wireframe's own `style.corner_radius_px` where the spec gives one
  (24, 26, 22, 16) scaled by `metrics.scale`.
- `SectionTab` — the notched flag/banner (`skins_tab`, `partner_tab`, `settings_tab`), with a
  drawn-with-Skia notch rather than a border trick.
- `Stepper` — the `+0.1 / −0.1` pair above/below a value box: `label`, `value` string, `onIncrement`,
  `onDecrement`, `disabled` per end. Two separate pressables at the spec's own rects, not one combined one.
- `VolumeSlider` — a drag-track 0–100 with the spec's three scale labels and a knob; reports integer values.
  Built on `PanResponder` (the app's responder idiom) rather than adding a slider dependency.
- `ToggleRow` — `On` / `Off` value box with a press; used by Tap Sounds, Mascot and Haptics.
- `Toast` — the transient error/confirmation strip: a queue of one, an auto-dismiss timer, `role="alert"`
  and an `accessibilityLiveRegion`; the states are `<reason>` strings supplied by the caller so the economy's
  outcomes and the toast's words cannot drift (they come from one map in `state/economy.ts`).
- `IconButton` — the circular glyph buttons (`settings_menu_button`, `home_button`, `close_button`,
  `preview_button`, `game_settings_close`, `app_settings_close`), glyph drawn with Skia paths
  (`hamburger`, `house`, `x`, `eye`, `updown`), since the app ships no icon font.
- `CurrencyPill` — `ICONS.coin` + a formatted balance; uses `formatScore` from `@/game/handoff`, which is
  already the app's thousands-separator, so `10,123` prints identically on Shop, Rewards (phase 7) and
  Results.

`theme.ts` gains the neon surface the components need without becoming a design system: a `neon` block
(glow colours derived from `tools/artgen/palettes.mjs`'s `DIFFICULTY` accents and the base ramp, mirrored
by hand with the sync check's precedent noted), a `radii` map read off the wireframes' `corner_radius_px`,
and a `space` scale of four steps. The difficulty colours must be the pipeline's, so a medallion on Song
Select and a note in play agree.

### 2. The profile, settings, cosmetics and economy model, and its module store

Build the state phase 6's screens read, as pure modules plus one store, with the sketch's first-launch
values and the purchase/equip transitions unit-tested in Node.

**Files:** lyra/src/state/profile.ts, lyra/src/state/cosmetics.ts, lyra/src/state/economy.ts, lyra/src/state/settings.ts, lyra/src/state/missions.ts, lyra/src/state/store.ts, lyra/src/state/cosmetics.test.ts, lyra/src/state/economy.test.ts, lyra/src/state/settings.test.ts, lyra/src/state/store.test.ts
**Tier:** none

`cosmetics.ts` is decision 3's catalogue:

- `SkinId` gains `'pastel'` and `'tropical'` — **no, it does not**: `SkinId` belongs to
  `@/assets/types` and is the atlas's row tuple, and widening it here would break `atlas.ts` before
  milestone 3 draws the rows. So `cosmetics.ts` declares its own `COSMETIC_SKIN_IDS = ['default', 'primary',
  'pastel', 'tropical']` and a `skinSkin` mapping from a cosmetic id to the `SkinId` gameplay draws with,
  typed so a cosmetic with no atlas row **cannot compile**: `Record<CosmeticSkinId, SkinId>` fails until
  milestone 3 widens `SKIN_IDS`. That is the type-level statement of the dependency, and it is why milestone
  2 cannot land before milestone 3 changes `types.ts` — the build turn should expect to sequence them or to
  land the `types.ts` widening from milestone 3 first.
- `COSMETIC_PARTNER_IDS = ['mascot', 'partner-one', 'partner-two']`, with `partner-two` `soldOut: true`.
- Each entry: `{ id, title, price: number | null, soldOut: boolean, flavour: string }`. `flavour` is the
  pop-up's text — the wireframe draws `[Flavor text]` and §3.1 bans "no `[placeholder]` text", so this phase
  writes four skin flavour lines and three partner ones.
- `INITIAL_OWNED_SKINS = ['default', 'primary']`, `INITIAL_OWNED_PARTNERS = ['mascot']`,
  `INITIAL_EQUIPPED = { skin: 'default', partner: 'mascot' }`.

`economy.ts` is the whole purchase and equip rule set, pure:

```
type PurchaseOutcome =
  | { kind: 'purchased'; itemId; coinsAfter: number }
  | { kind: 'insufficient'; itemId; price: number; coins: number }
  | { kind: 'already-owned'; itemId }
  | { kind: 'sold-out'; itemId }
  | { kind: 'unknown-item'; itemId }
```

`purchase(profile, itemId)` returns an outcome and never throws; `equip(profile, kind, id)` returns
`{ ok: true, profile }` or `{ ok: false, reason: 'not-owned' | 'unknown-item' }`. Equipping an unowned item
is refused here rather than by a disabled card, because a fast double tap on a greyed card is a real path.

`settings.ts` is decision 5's constants plus `clampSetting(key, value)` and the step arithmetic that makes
`+0.1` thirty times land on `4.0`. It also owns `initialSettings()`, which restates the wireframe's defaults
(`noteSpeed 11.0`, `offset 0`, `brightness 50`, `tapSounds true`, `mascot true`, `bgmVolume 75`,
`sfxVolume 73`, `haptics true`) and a test pins every one against the numbers in `09_settings.json` and
`project-description.md` §3.5 so a default cannot drift.

`profile.ts` is `{ level: 21, xp, coins: 10123, ownedSkins, ownedPartners, equipped }` with
`INITIAL_PROFILE` matching §3.5's sketch values. `missions.ts` is the three missions' shape and progress
counters — "clear 2 songs", "hit 1000 notes", "earn 500 coins" — initialised with **one** checked, per §3.5,
and with the `advanceFrom(result)` seam phase 7 calls; nothing in phase 6 calls it, and the module's header
says so.

`store.ts` is the module singleton: `snapshot()` returning a frozen `{ profile, settings }`,
`subscribe()`, and the mutating calls above each of which **replaces only what changed** and notifies only
when a field did (the `sessionStore#publish` identity check, so a slider drag at 60 Hz does not re-render the
Home mascot). `resetToFirstLaunch()` restores `INITIAL_PROFILE` and `initialSettings()` and clears equipped
to default — the single call the delete chain makes and the single call phase 7 extends.

### 3. The atlas gains Pastel and Tropical: two more skins, drawn, measured and regenerable

Add the two purchasable skins' note art to the atlas so equipping a bought skin visibly changes gameplay,
and regenerate the PNG, frame map and manifest through the pipeline's own measured gates.

**Files:** tools/artgen/palettes.mjs, tools/artgen/atlas.mjs, lyra/src/assets/types.ts, lyra/src/assets/atlas.ts, lyra/assets/img/atlas/note-skins.png, lyra/assets/img/atlas/note-skins.json, lyra/assets/manifest.json
**Tier:** none

`tools/artgen/palettes.mjs` gains two `NOTE_SKINS` entries with the five note types each, added to
`NOTE_SKIN_ORDER`. Every colour goes through `assertPaletteTokens()`, which already refuses a missing note
type, an unlisted skin, and two skins sharing the tap ring colour — so the tap hue is forced to differ from
both existing skins' by construction.

`tools/artgen/atlas.mjs` gains two silhouette families and two 9-slice inset sets, in the same
`SILHOUETTES` / `HOLD_NINE_SLICE` / `HOLD_HEAD` maps the two existing skins use. Each must clear the
pipeline's existing gates, which are measured rather than declared:

- `MIN_CELL_INK = 0.02` per cell, so no blank cell;
- `MIN_SKIN_SILHOUETTE_RMSE = 0.12` against **every other skin**, per note type — the module currently
  compares `default` against `primary`; with four skins the comparison must become pairwise across all six
  pairs, which is a real change to `assertSkinDistinctness` and to what it prints;
- `MIN_SKIN_HUE_DISTANCE = 0.06` per note type, same pairwise change;
- both controls (the recolour control's shape RMSE must stay ≤ 1e-6, and its hue must land exactly on the
  repaint colour) must still pass, or the gates are measuring the wrong thing.

`lyra/src/assets/types.ts#SKIN_IDS` becomes four ids in `NOTE_SKIN_ORDER`, and `atlas.ts` needs **no**
change to its logic — it already walks `SKIN_IDS` × `NOTE_TYPES` and asserts `rows === SKIN_IDS.length`,
which is exactly the coupling that makes this one commit. `NOTE_SKIN_ATLAS`, `ATLAS_SIZE` and
`ATLAS_FRAME_COUNT` (now 20) follow automatically.

The atlas is a **RGBA sheet with a fixed 256 px cell**, so the sheet becomes 1280 × 1024. `render.mjs`'s
`assertTextFreeSvg` still forbids baked glyphs, which is why the shop's skin *preview* cards cannot reuse
these frames and instead draw from the same silhouette functions at card size — `atlas.mjs` should export
the silhouette map so a future preview generator can reuse it, or (simpler, and this plan's choice) the
Customization and Shop cards render the skin's five notes from `frameFor` in a 5-up strip.

**Regeneration is not optional.** `npm run assets:build` rewrites `note-skins.png`, `note-skins.json` and
the manifest's two sha256s; `npm run assets:check` re-derives and compares; `npm run bundle:check` proves
the new bytes are the bytes in the Metro bundle. `tools/review/` regenerates `sheet-atlas.png` into
`lyra/assets/review/`, so a reviewer can see all 20 cells at once.

### 4. The mascot and the pet, as vector characters with motion a test can pin

Draw the two characters `05_home_menu.json` shows — the mascot facing left with one arm raised, and the
pet blob at its feet — with idle bob, blink, sway and a wave, from pose arithmetic a Node test owns.

**Files:** lyra/src/render/characters/Mascot.tsx, lyra/src/render/characters/Pet.tsx, lyra/src/render/characters/pose.ts, lyra/src/render/characters/pose.test.ts
**Tier:** none

§3.6 calls this "the main character-art lift" and gives it "dedicated time", so it gets its own milestone and
it is the phase's most open-ended piece of drawing. What keeps it reviewable is the split decision 7 makes:
`pose.ts` is pure and tested, and the two `.tsx` files are translation.

`pose.ts` exports, all functions of `(tMs, seed)` with `seed` a stable per-character constant so the mascot
and the pet breathe out of phase:

- `idlePhase(tMs, seed)` — `(tMs / IDLE_PERIOD_MS + seed) mod 1`;
- `bobOffset(phase)` — a `sin` of at most `BOB_AMPLITUDE_DESIGN_PX` (small: ~6 design px, so the character
  settles rather than floats);
- `swayAngleDeg(phase)` — ±`SWAY_MAX_DEG` at twice the bob's frequency, applied to the hair and skirt groups
  rather than the whole body, which is what makes it read as weight;
- `blinkAt(tMs, seed)` — an eyelid scale 0–1 that is 0 for most of `BLINK_PERIOD_MS` and closes over
  `BLINK_CLOSED_MS`, with a per-character `seed` so two characters never blink together;
- `waveAngleDeg(phase)` — the raised arm's swing, over a longer period.

The test pins: amplitudes within their declared bounds, periodicity (`f(t) === f(t + period)`), continuity at
the wrap, that `blinkAt` is closed for exactly `BLINK_CLOSED_MS` per period, and that two seeds differ. Those
are the things that are wrong invisibly when you are looking at a still frame.

`Mascot.tsx` draws from Skia paths — head, hair, torso, skirt, two arms, two legs — with the pose applied to
groups so `sway` and `wave` compose. It takes `{ width, height, songPalette?, pose?: 'idle' | 'thumbs-up',
muted?: boolean }` and is **pure with respect to the store**: the caller passes `muted` from the Mascot
setting, so the character never imports `state/`.

`Pet.tsx` draws the rounded creature with two pointed ears and the squiggle face, bobbing at a slightly
different seed and period.

Both are `useDerivedValue`-driven on a Reanimated clock, like `NoteSprite`, so the JS thread is not walked
per frame. `pressable`? No — the mascot is decorative and gets `accessibilityElementsHidden`, because a
screen reader announcing a live character on every Home visit is worse than silence.

### 5. The two partner creatures, and the character registry

Draw the purchasable partner and the SOLD partner as vector creatures, and add the registry that makes
"equipped partner" resolve to a character component.

**Files:** lyra/src/render/characters/PartnerOne.tsx, lyra/src/render/characters/PartnerTwo.tsx, lyra/src/render/characters/registry.ts, lyra/src/render/characters/registry.test.ts
**Tier:** none
**Depends-on:** 4

`PartnerOne.tsx` is "a second vector creature" (§3.6) at the same fidelity as the mascot: it is what a tester
sees after spending 10,000 coins, so it cannot be a placeholder. `PartnerTwo.tsx` is the SOLD partner —
drawable, never equippable, so it only ever appears at card size; it is built at the same path vocabulary but
with fewer groups, and its header says why.

`registry.ts` is the total map decision 7 describes:

```
export const CHARACTERS: Record<CosmeticPartnerId, CharacterComponent>
```

with `CosmeticPartnerId` imported from `@/state/cosmetics`, so adding a catalogue partner without drawing it
is a `typecheck` failure. `registry.test.ts` asserts totality by walking `COSMETIC_PARTNER_IDS` and checking a
component exists for each, and that `partner-two` is in the map even though it is SOLD (the map is about what
can be *drawn*, not what can be *worn*).

### 6. The Start screen and the Home menu

Rebuild `/` to `06_start_screen.json` with the logo lockup, tap-to-start, and the hamburger that opens
Settings; build `/home` to `05_home_menu.json` with five working destinations, the animated divider, the
mascot and pet, and the return-to-start glyph.

**Files:** lyra/app/index.tsx, lyra/app/home.tsx
**Tier:** none
**Depends-on:** 1, 2, 4, 5

**The Start screen** replaces the phase-3 stand-in entirely. `06_start_screen.json` gives: `screen_card`
`{18, 17, 58, 62}`, `settings_menu_button` `{70, 19, 4, 5}` (hamburger, top-right, "Open settings menu"),
`logo_cloud` `{27, 32, 38, 27}` with `[LOGO]` inside it, and `tap_to_start` `{30, 68, 32, 5}` with
"Leave splash screen and enter the Home menu".

- `[LOGO]` becomes the **Lyra lockup**: §2 names the working title and says it "appears on the Start screen
  logo lockup", so the cloud blob is drawn as a Skia path (the cloud-with-star shape §2 says "matches the
  cloud-logo shape on the Start screen") with the word "lyra" as text inside it, and the title lives in one
  constant (`LYRA_TITLE`) as §2 requires ("easy to change later by editing one constant"). §3.1 bans
  `[placeholder]` text, so `[LOGO]` cannot survive.
- `tap to start` **navigates to `/home` and starts the menu BGM** in one gesture (decision 8).
- The hamburger opens `/settings` — the same route Home's Settings button opens, with the same X-close
  behaviour, which is why §3.5's "including the annotated 'transfer account + clear cache' entries" resolves
  inside the Settings screen rather than a second one.
- The phase-3 diagnostics strip (`/dev/clock`, `/spike`) **moves** rather than vanishing: phase 4's tuning
  session used it and phase 9's QA will. It becomes a small, low-contrast affordance on `/home` rather than
  on the splash, because a shipping splash screen with two debug links is the "scaffolding visible to a
  tester" §7 forbids. This is a deviation to record.

**The Home menu** implements `05_home_menu.json` exactly: `screen_card` `{11, 18, 62, 66}`,
`rhythm_game_button` `{13, 23, 24, 8}`, `customization_button` `{13, 33, 24, 8}`, `profile_button`
`{13, 45, 11, 7}`, `settings_button` `{26, 48, 11, 6}`, `shop_button` `{13, 54, 11, 6}`,
`menu_divider` `{37, 18, 10, 64}`, `mascot` `{47, 22, 24, 53}`, `mascot_pet` `{48, 68, 24, 12}`,
`return_to_start` `{12, 76, 4, 5}`.

- **Five destinations**: Rhythm Game → `/select`; Customization → `/customization`; Settings → `/settings`;
  Shop → `/shop`; and **Profile**. `05_home_menu.json`'s `flows` list omits Profile, but the element is
  drawn and its `interaction` says "Open Profile". There is no Profile screen in the ten, so the honest
  options are a refusal or a sheet. This plan's choice: Profile opens a **profile sheet** — the mask,
  coin balance, level and per-song best-score rows — drawn inside Home as an overlay rather than a route,
  and recorded in `wireframe-mapping.md`. §3.1 forbids a dead button; a route to nowhere is worse. **Open
  question 5.**
- **Return to Start** → `/` (`replace`, since `/` is a destination, following `select.tsx`'s comment about
  not pushing a stack that a deep link may not have).
- **The mascot** is milestone 4's component, chosen by `CHARACTERS[equippedPartner]`, hidden when
  `settings.mascot` is off, with the pet beside it. Equipping a partner changes this screen — which is
  §3.5's "equipping a partner changes the mascot on Home and Results", the Home half.
- **The divider** is `TEXTURES.divider` on the wireframe's `{37, 18, 10, 64}` band with an animated
  translate and opacity (§3.6's "neon lightning-bolt divider on Home is animated"). This milestone draws it
  static; milestone 12 animates it, so the screen is reviewable on its own.
- The mascot's **press behaviour**: none. `A_MASCOT` labels it "Mascot/Partner" and gives it no interaction.

### 7. Song Select: the DJ-disk carousel

Rebuild `/select` to `04_song_select.json` with the rotating, snapping disk edge, the fanning song rows, the
cross-fading jacket preview, the difficulty medallions from each chart's header, and Begin.

**Files:** lyra/app/select.tsx, lyra/src/ui/carousel.ts, lyra/src/ui/carousel.test.ts
**Tier:** none
**Depends-on:** 1, 2, 6

The current `select.tsx` is four jacket cards in a wrapping row and four medallions, with a documented note
that "phase 6 owns the motion". It already reads the medallion number from each chart's header via
`formatLevel(chart.level, chart.levelSuffix)` and checks availability with `chartFor` — **both must survive**,
and phase 5's milestone 8 exists to make them true. So this milestone replaces the layout and adds the
carousel; it does not re-derive the medallion or the availability answer.

`carousel.ts` is the pure motion model, so the snapping arithmetic is testable without a device:

- `CAROUSEL_SNAP_PX` / `CAROUSEL_DECEL` — the disk's row pitch and the drag's decay;
- `rowTransform(index, offsetPx)` → `{ translateX, translateY, scale, rotateDeg, opacity }`: the wireframe's
  rows "fan out from this curved edge" and "recede toward the left disk edge", so the transform is a
  function of the row's signed distance from the selected index;
- `snapTo(dragOffset, velocity)` → the nearest index with a velocity-aware bias, and
  `settleIndex(index)` clamping at both ends rather than wrapping (four rows, no loop);
- `jacketOpacity(index, offsetPx)` → the cross-fade's two weights (§3.6: "jacket art cross-fades").

The test pins: monotone fan distance, `rowTransform(selected).scale === 1`, snapping to the nearest index from
any offset, the velocity bias moving exactly one index, both clamps, and that the two jacket opacities sum to
1 across a transition.

On screen: `screen_card` `{9, 12, 69, 55}`, `home_button` `{72, 13, 4, 6}`, `dj_disk_edge`
`{10, 27, 6, 26}` (concentric arcs, drawn with Skia and rotating with the drag — `A_DJ`'s "looks like a DJ
Disk"), `song_list` `{14, 19, 31, 42}` with `row_height_px: 96` and `jacket_size_px: 48`, `preview_jacket`
`{53, 20, 16, 21}`, `preview_song_name` `{53, 42, 16, 3}`, `preview_artist` `{53, 45, 16, 3}`,
`available_difficulty_dots` `{53, 49, 16, 4}` (four filled circles at `diameter_px: 22`, `gap_px: 10`, in the
pipeline's difficulty hues), `begin_button` `{55, 55, 12, 5}`, `difficulty_selector` `{81, 47, 15, 6}` with its
`<` chevron outside the left edge.

The four `song_list` rows carry the wireframe's own difficulty numbers (`1, 5, 8, 10+` etc.), which are **the
sketch's invented levels** — §3.3's real table is 3/7/11/15, 2/6/10/13+, 4/8/12/16, 1/5/9/12+. The built
rows print each song's four real levels from its charts, which means two of the four differ from the
wireframe's numbers. Recorded as a deviation with `A_DIFFICULTY` cited: the annotation says the scale is
1→16+ and that the drawn numbers are illustrative.

`difficulty_selector`'s `<` chevron and `A_DIFFICULTY` ("Choose/scroll difficulty tiers"): the four
medallions are all visible at the wireframe's own width, so the chevron is drawn and pressing it advances the
selection by one tier the way a swipe would. Leaving a drawn affordance inert is what §3.1 forbids.

Begin navigates to `/game?song=…&difficulty=…`, unchanged from today's wiring, and the availability refusal
card survives for the same documented reason (`chartFor` can still answer `undefined`).

### 8. The Shop

Build `/shop` to `07_shop.json`: the two stacked sections with their notched tabs, the always-visible coin
balance in each, the item grids with real sold-out states, and a tap that opens the detail pop-up.

**Files:** lyra/app/shop.tsx
**Tier:** none
**Depends-on:** 1, 2, 3, 5, 6

`07_shop.json` draws one scrollable screen holding both sections: `shop_card_skins` `{10, 10, 47, 40}` with
`skins_tab` `{13, 10, 12, 7}`, `currency_skins` `{44, 11, 11, 5}`, `skins_grid` `{13, 19, 41, 24}`;
`scroll_down_hint` `{48, 22, 8, 16}`; then `shop_card_partner` `{10, 52, 47, 40}` with `partner_tab`
`{13, 52, 13, 7}`, `currency_partner` `{44, 53, 11, 5}`, `partners_grid` `{13, 61, 33, 25}`; and
`scroll_icon` `{52, 84, 4, 5}`.

- A `ScrollView` whose content is the two cards at those rects, so the wireframe's vertical composition is
  what a non-scrolling phone shows, and the second section is reached by the gesture the wireframe draws an
  arrow for. The tabs **jump** to their section (`interaction: "Scroll/jump to Skins section"`), which is
  what makes them more than decoration; the `scroll_icon` at `{52, 84, 4, 5}` is the reverse affordance.
- **Each card carries its own `CurrencyPill`** at its own `bounds_pct` and both read the same
  `snapshot().profile.coins`, so a purchase made in the pop-up updates both — which is the wireframe's own
  statement (two balances, both `10,123`).
- **Skins grid**: three cards — Pastel, Tropical, Primary. Primary renders **SOLD** (a diagonal hatch and
  slash across the preview, price reading `SOLD`) and is non-interactive per §3.5, which is also why
  `A_TAP_POPUP`'s arrow points at "the third skin card": the wireframe is showing a sold-out card is still
  *drawn*. Pastel and Tropical are `available` and open the pop-up.
- **Partner grid**: two cards — Partner One (10,000) and Partner Two (SOLD). `partners_grid` is narrower
  (`w: 33`) than the skins grid (`w: 41`), so two cards sit where three do; the card widths must come from
  the wireframe's own `item_style`, not from dividing the grid.
- The `[NAME]` placeholder in both partner cards is §3.1's banned placeholder text, so the catalogue's titles
  replace it: the purchasable partner is named, and Partner Two is named even though it cannot be bought —
  a card with no name is not a card.
- `A_SFX` ("[can also buy special SFX for rhythm gameplay]") is a bracketed *note*, not an element, and this
  phase's description does not name SFX sales. Recorded in `wireframe-mapping.md` as deliberately not built,
  with the note as the reason it is remembered. **Open question 7.**
- Tapping a card navigates to `/shop-item?item=<id>` (milestone 9). Cards for a SOLD item render their hatch
  and slash and have **no** press handler.

### 9. The Skin Detail pop-up and the purchase flow

Build `/shop-item` as a transparent modal to `08_skin_detail_popup.json`, with preview, name, flavour text,
price, the preview animation, a real coin deduction, and the toast states a tester will hit.

**Files:** lyra/app/shop-item.tsx, lyra/app/_layout.tsx
**Tier:** none
**Depends-on:** 2, 8

Registered in `app/_layout.tsx` exactly like `/pause` and for the same recorded reasons (decision 4):
`{presentation: 'transparentModal', animation: 'fade', gestureEnabled: false}`. Its route param is the
catalogue item id; its data comes from `snapshot()`, not from params, so a purchase re-renders the button
into its owned state without a second navigation.

The wireframe's modal is **small** — `modal_card` `{31, 17, 20, 40}` — and its contents are laid out at their
own rects: `close_button` `{48, 18, 2, 3}`, `preview_image` `{37, 20, 8, 11}`, `skin_name`
`{34, 32, 14, 4}`, `flavor_text` `{34, 36, 14, 3}`, `price_button` `{37, 41, 8, 5}`, `preview_button`
`{47, 43, 3, 4}`. At 1600×1000 that modal is 320 × 400 design px, which is small for the flavour line — the
text must fit at the spec's `font_size_px: 18` or the deviation (a taller modal) gets recorded rather than
silently resized.

Behaviour, per the annotations:

- **`price_button`** (`text: "5000"`, "Purchase the skin") calls `purchase(snapshot().profile, itemId)`.
  - `purchased` → the shop's `purchase-chime` SFX plays (it exists in `SFX` and has no consumer), the button
    becomes the owned/equipped state, both coin pills behind the modal update to the deducted balance.
  - `insufficient` → a `Toast` naming the shortfall (`"need 5,000 · you have 123"`-shaped, from a map in
    `economy.ts`), the button stays pressable, nothing is deducted.
  - `already-owned` → a toast, and the button offers Equip instead.
  - `sold-out` → unreachable from a card that does not open, and answered with a toast rather than a crash.
- **`preview_button`** (`A_PREVIEW`: "Button shows a preview of the skin") — this is the one interaction the
  wireframe annotates twice and the one easiest to fake. It shows the skin **as it will look in play**: the
  modal's preview area swaps to a five-note strip rendered from `frameFor(skinSkin(itemId), noteType)` for
  each `NOTE_TYPES` entry, with a short Reanimated emphasis. For a partner it swaps to a large
  `CHARACTERS[itemId]` with its idle motion. **A preview that does not use the real frames is the bug this
  milestone exists to avoid** — it would promise a payoff the atlas does not deliver.
- **`close_button`** and the hardware back both `router.back()` to the Shop, which is still mounted with its
  scroll position.
- The modal's scrim is the `08_skin_detail_popup.json` canvas's "dimmed/unchanged Shop screen", so a
  translucent backdrop rather than an opaque one.

Every path here is exercised by a Node test in milestone 2's `economy.test.ts`; this milestone is the render
and the wiring, and its gate is that each of the five outcomes is reachable from the screen.

### 10. Customization, and equipping made real in gameplay

Build `/customization` to `10_customization_menu.json` with owned/unowned skin and partner cards, the `to
Shop` button, and equip — then make the equipped skin actually change what gameplay draws.

**Files:** lyra/app/customization.tsx, lyra/src/render/NoteSprite.tsx
**Tier:** none
**Depends-on:** 3, 8, 9

`10_customization_menu.json` gives `screen_card` `{14, 10, 58, 74}`, `skins_tab` `{16, 10, 15, 7}`,
`to_shop_button` `{55, 11.5, 11, 4.5}`, `skins_grid` `{17, 19, 46, 23}` with four cards at `w: 9.5, h: 22`
and a `gap` of 2.5, `scroll_hint` `{74, 30, 8, 12}`, `partner_tab` `{16, 47, 15, 6}`, `partner_grid`
`{17, 55, 25, 18}`.

- **Skins row: the wireframe's four cards, exactly** — Default, Primary, Pastel, Tropical. Owned cards are
  pressable and show selection (`A_TAP_SELECT`: "Tap to show selection"); unowned cards are greyed, hatched
  and crossed (`A_GREYED`) with the `(Not Owned)` caption suffix the spec gives, and are **not pressable**
  (pressing one raises a toast pointing at `to Shop` rather than doing nothing at all — a press that is
  silently ignored reads as a broken screen).
- **Partners row: three cards, not two.** `partner_grid` is `w: 25, h: 18` holding two `w: 10.5` cards, and
  the wireframe gives them no labels. The catalogue has three partners and the equipped default (the mascot)
  must be re-selectable — otherwise buying Partner One and equipping it makes the mascot unreachable and
  Customization cannot restore the default. So the row carries mascot + Partner One + Partner Two at the
  spec's card size and the recorded deviation (a third card) goes in `wireframe-mapping.md` with this reason.
  **Open question 5.**
- **`to_shop_button`** → `/shop` (`push`, so back returns to Customization); a back/close control returns to
  `/home`, which the `flows` list requires ("customization_menu → home_menu, trigger: back/close") and which
  the wireframe does not draw — the Home return is therefore an added affordance at the card's top-left,
  recorded.
- **Equip** calls `equip(profile, 'skin' | 'partner', id)`; a successful equip is haptic (`selectionAsync`,
  gated by `settings.haptics`) and the card's selection ring moves. There is no separate "Apply" button in
  the wireframe and none is invented.

**The gameplay seam is the point of the milestone.** `lyra/src/render/NoteSprite.tsx` exports
`NOTE_SKIN_ID: SkinId = 'default'` and calls `frameFor(NOTE_SKIN_ID, note.type)`. That constant must become
a prop, threaded from `app/game.tsx`'s run: `frameFor(skinSkin(snapshot().profile.equipped.skin), note.type)`.
Three constraints:

- `frameFor` is total over `(SkinId, NoteType)` **by construction** (`atlas.ts` validated every pair), so a
  widened `SkinId` cannot produce a missing frame — but the `skinSkin` mapping in `cosmetics.ts` is what
  guarantees the cosmetic id is a real skin, and it is typed so a mismatch fails `typecheck`.
- The skin is **read once per run**, like the other settings (decision 6), so `NoteSprite`'s `frame` stays a
  per-mount constant and no sprite re-renders mid-song. That matters: `frame` is used inside
  `holdBodyFor` and the clip rects, so a mid-run change would be a re-layout of every mounted sprite.
- `NOTE_SKIN_ID` **must not survive as a silently-ignored constant** — it goes, and the file's own comment
  about "this constant becomes a setting then" is answered rather than left dangling.

The visible proof is `skins` with the four atlases distinct: equipping Primary/Pastel/Tropical and starting
Neon Skyline Expert changes every note on screen, which is §3.5's "buying a skin and equipping it visibly
changes gameplay" and §7's "surviving" criterion.

### 11. Settings: every row functional, and the three-step delete chain

Build `/settings` to `09_settings.json` with all eight rows live, the export-save and clear-cache entries,
and Delete account's three sequential confirmations ending in a first-launch reset.

**Files:** lyra/app/settings.tsx, lyra/app/game.tsx, lyra/src/game/song.ts, lyra/src/game/song.test.ts
**Tier:** none
**Depends-on:** 2, 6, 10

Two panels, both with a close button returning to whichever screen opened Settings (`09_settings.json`'s
flows send Settings back to `home_menu`, and the Start screen's hamburger also opens it — so the X does
`router.back()`, which is correct from either entry without a param saying which).

`game_settings_card` `{24, 10, 52, 36}` with `settings_tab` `{26, 10, 14, 6}`, `game_settings_close`
`{71, 12, 3, 4}`, `game_settings_heading` `{28, 17, 22, 4}`, and the four rows at `y: 22, 28, 34, 40.5` with
their value boxes at `x: 48, w: 10` and their steppers at `x: 59, w: 6`.
`app_settings_card` `{24, 52, 52, 38}` with `app_settings_close` `{71, 54, 3, 4}`, `app_settings_heading`
`{28, 56.5, 22, 4}`, `mascot_row` `{28, 61.5, 30, 4.5}` with its value box at `{43, 61.5, 8, 4.5}`,
`bgm_volume_row` `{28, 67, 40, 5}` with `track` `{48, 68.5, 20, 2}`, `sfx_volume_row` `{28, 73, 40, 5}` with
track `{48, 74.5, 20, 2}`, `profile_settings_label` `{28, 79.5, 24, 4}`, `delete_account_button`
`{28, 84, 21, 5}`.

**Game Settings, each row writing through `setSetting`:**

| Row | Wireframe | Behaviour |
|---|---|---|
| Note Speed | `11.0`, ±0.1 | 1.0–20.0 by 0.1; `travelMsFor` reads it next run |
| Offset | `0`, ±0.1 | −100.0…+100.0 ms by 0.1 ms, one decimal displayed |
| Background Brightness | `50`, ±10 | 0–100 by 10; `Playfield` already maps it |
| Tap Sounds | `On` | toggles the run's tap SFX |

The two steppers are **separate pressables** at the spec's own rects (`{59, 21.5, 6, 2.3}` /
`{59, 24.3, 6, 2.3}`), because `09_settings.json` draws them stacked, not side by side — a `+/-` pair the
wrong way round is a fidelity failure a tester feels.

**App settings:**

- **Mascot** `On` — hides Home's character (milestone 6). Results' "if off, slot will show image of song disk
  jacket" is §3.5's and phase 7's; the setting is the one thing both read.
- **BGM Volume** 75 and **SFX Volume** 73 — real sliders 0–100 over their `track_bounds_pct`, with the
  wireframe's three scale labels (`0`, the default, `100`). BGM gain applies to the live menu loop
  immediately, so dragging it is audible; SFX gain applies to the next SFX the app plays.
- **Haptics** (§3.6, not in the sketch) — a `ToggleRow` in the App panel after SFX, gating the one haptics
  call phase 6 makes (equip, purchase, tap-to-start).
- **Export save data / Clear local cache** — §3.5: the "transfer account + clear cache" annotation
  "implemented honestly as *export save data* / *clear local cache*, since there is no backend." Export
  serialises `{profile, settings, version}` to JSON on the clipboard via `expo-clipboard` and toasts the byte
  count; Clear cache calls the same `resetToFirstLaunch()` minus the profile (it clears only derived/cached
  data — in this phase, nothing but the toast), and its toast says what it did. Both sit under
  `profile_settings_label`, above Delete account.
- **Delete account**, three steps, each its own confirmation:
  1. `delete_account_button` → "Delete account?" with the consequence written out and **Cancel** as the
     default-weight action;
  2. → "This erases your level, coins, purchases and equipped cosmetics. Continue?" — wording that names
     what is lost, because a generic "Are you sure?" twice is not the friction `A_DELETE_CONFIRM` asks for;
  3. → a **typed** confirmation requiring the word `DELETE` before the destructive press arms (a third
     same-shaped dialog is a third reflex tap; requiring a word is what actually makes it deliberate — and
     it is a `TextInput`, which is why this is the phase's one keyboard interaction, in landscape, in a
     modal).
  Completing it calls `resetToFirstLaunch()`, toasts, and `router.replace('/')`. Cancelling at any step
  returns to the Settings screen with nothing changed. The first two steps are drawn as stacked modals in
  `_layout.tsx` as `transparentModal`s like `/shop-item`, or as in-screen overlays inside `settings.tsx`;
  this plan's choice is **in-screen overlays**, because all three steps belong to one screen's state and a
  route would have to pass the step number — recorded so the build turn does not build three routes.

**The gameplay seam**, also in this milestone, because the rows are otherwise inert:

- `app/game.tsx:309` — `travelMsFor(snapshot().settings.noteSpeed)` instead of `travelMsFor(NOTE_SPEED_DEFAULT)`.
- `app/game.tsx:1068` — `brightness={snapshot().settings.brightness}`.
- `lyra/src/game/song.ts` — `resolveSong` gains `playerOffsetMs?: number`, defaulting to 0, and computes
  `const offsetMs = chart.offsetMs + playerOffsetMs` **once**, where `chart.offsetMs` is read today (line
  ~179). Everything downstream — every note's `timeMs`, every hold's `endTimeMs`, the row timeline folded in
  `resolveSong` and separately in `app/game.tsx:502` — must use the combined value, or a player offset would
  move the notes and not the rows. **`app/game.tsx:502` restates the offset arithmetic** (it builds
  `rowTimeline` with `change.timeMs + song.chart.offsetMs`); with a player offset that restatement is wrong,
  so it must read the resolved offset from the `PlayableSong` (add `offsetMs` to `PlayableSong`) rather than
  from `song.chart.offsetMs`. This is the phase's one change to an engine module and it has a real trap in
  it.
- `song.test.ts` is a **new** file that pins the offset arithmetic: a positive player offset moves every note
  and every row entry by the same amount; a chart offset and a player offset sum; an offset that pushes a
  note outside `0…lengthMs` still `fail()`s with a message naming both offsets.
- **Tap sounds** (decision 6): the three `TAP_VARIATIONS` players are created once at run start and
  released with the run's other teardown, a claimed note plays one gated by `tapSounds` and scaled by
  `sfxVolume`. What this deliberately does not do — per-lane pan policy, latency compensation — is phase 9's
  and is written down in `wireframe-mapping.md`/the risk list rather than half-built.

### 12. Transitions, the neon pass, and the mapping record

Animate every screen transition, give the pill buttons their press depth and light sweep, animate the Home
divider, and write the seven `wireframe-mapping.md` rows that make each deviation a decision.

**Files:** lyra/app/_layout.tsx, lyra/src/ui/theme.ts, lyra/docs/wireframe-mapping.md, lyra/README.md
**Tier:** none
**Depends-on:** 1, 6, 7, 8, 9, 10, 11

- **Transitions** (§3.6): the stack gets explicit `animation` options — a horizontal slide for the
  forward/back moves between Home, Song Select, Shop, Customization and Settings, the existing `fade` for the
  two `transparentModal`s (`/pause`, `/shop-item`), and the Start→Home move as a `fade` upward so the splash
  dissolves into the menu. The one hero transition worth building is the Shop card's preview growing into the
  pop-up's `preview_image`: the card measures itself and passes its stage rect as a param, and the pop-up
  animates its preview from that rect (decision 9 — no new dependency).
- **Pill press depth and light sweep** (§3.6) land in `PillButton`: a `pressed` scale plus a raised shadow, and
  `TEXTURES.streak` translated across the pill on press with a fading opacity. One component, so every pill in
  the app gets it.
- **The Home divider's animation** — `TEXTURES.divider` with a looping translate and opacity, plus the shared
  `SONG_PALETTE`-free neon tint `theme.ts` provides.
- **The fidelity audit closes here**: every screen walked once against its spec at the phone's stage size, and
  each of the deviations this plan already names — the four real difficulty numbers instead of the sketch's,
  the third partner card, the Profile sheet, the diagnostics strip's move to Home, the `[NAME]`s and
  `[Flavor text]` filled in, the modal's height if the flavour line does not fit, the absent SFX shop, the
  absent shop tab on Song Select, the once-per-run settings read, the tap-sound latency deferral, and the
  absent Results pose — written as a row plus a section in `lyra/docs/wireframe-mapping.md`, in the four-part
  shape that file's own "Adding a row" section prescribes (**what moved**, **why**, **what is preserved**,
  **recorded consequence**).
- **`lyra/README.md`**: the route table gains `/home`, `/shop`, `/shop-item`, `/customization` and
  `/settings`, and loses its "phase 6 replaces it" notes for `/` and `/select`.

## Verification

**This project declares no check tiers.** There is no `.agent/checks.json` in this worktree, so `run_checks`
refuses every call and every milestone above is `**Tier:** none`. Each milestone's gate is therefore a
terminal command the build turn must choose to run — weaker than a harness gate, and the honest statement of
this plan's shape. **This phase is the one where that costs most**: it adds seven screens, a state module and
two committed raster rows, and the strongest artifact it produces (milestone 1's wireframe audit) is a test
nobody is forced to run. Create `.agent/checks.json` with tiers for `typecheck`, `test`, `palette:check` and
`assets:check` before the build starts, then re-issue this plan with real tiers. Open question 3.

**The headless gate, run at the end of every milestone** (a milestone does not carry a red tree forward):

```bash
cd lyra && npm install            # once, milestone 1 — node_modules is absent
cd lyra && npm run typecheck      # tsc --noEmit, strict
cd lyra && npm test               # tsx --test "src/**/*.test.ts"
cd lyra && npm run palette:check  # exits 0 today; a new skin must not disturb it
cd lyra && npm run assets:check   # milestone 3 onward: committed art == a rebuild
cd lyra && npm run bundle:check   # every registry asset resolves inside a real Metro bundle
cd lyra && npm run doc:check      # RED — phase 4's owed decision, not this phase's
```

`npm install` is a real prerequisite and not a formality: with `lyra/node_modules/` absent, `npm test` fails
with `Cannot find module '@/assets/types'` and nothing typechecks, because `expo/tsconfig.base` supplies the
`baseUrl` the `@/*` alias resolves against.

**`npm run doc:check` is red at the start of this phase and stays red.** Verified above at `f32461a`: it
exits 1 on `docs/gameplay-tuning.md` §9's rung, which is phase 4's owed device decision. It is listed so the
build turn does not read it as this phase's failure and does not "fix" it by editing a tuning document.

**Milestone-specific checks, as facts rather than prose:**

| Milestone | What the gate proves |
|---|---|
| 1 | `menuLayout.test.ts` passes, and refuses a perturbed table: change one rect by 1 % and the test names the screen, the element and both values. The completeness direction is proven by deleting one element from the table and watching the test name it. |
| 2 | `economy.test.ts` produces each of the five `PurchaseOutcome`s and each `equip` refusal from a real `INITIAL_PROFILE`; `settings.test.ts` shows `+0.1` thirty times from 1.0 landing exactly on 4.0, every clamp at both ends, and every default equal to `09_settings.json`'s value; `store.test.ts` shows one notify per changed field and **none** for a re-set to the same value; `resetToFirstLaunch()` restores the sketch's 10,123 / LV 21 / one mission checked. |
| 3 | `npm run assets:build` regenerates the atlas with **four** rows and 20 frames; the printed report shows every pairwise silhouette RMSE ≥ 0.12 and hue Δ ≥ 0.06 across all six skin pairs, with both controls still passing; `assets:check` re-derives and matches; `bundle:check` finds the new PNG in the bundle **by sha256**; `ATLAS_FRAME_COUNT === 20` and `atlas.ts` did not need a change. |
| 4 | `pose.test.ts` pins amplitude bounds, periodicity, wrap continuity and that two seeds differ; on the phone, `Mascot` and `Pet` bob, blink and sway, and **nothing** re-renders on the JS thread while idle. |
| 5 | `registry.test.ts` proves `CHARACTERS` is total over `COSMETIC_PARTNER_IDS`; on the phone, all four characters draw and Partner One's motion matches the mascot's quality. |
| 6 | On the phone: tap-to-start reaches Home **and** menu music starts on that one press; the hamburger reaches Settings; all five Home destinations open their screens; return-to-start returns to `/`; the mascot is the equipped partner's and vanishes with the Mascot row off; the divider is at `{37, 18, 10, 64}`. |
| 7 | `carousel.test.ts` pins the fan, the snap from any offset, the velocity bias and both clamps; on the phone, the disk rotates under a drag and snaps to a row, the jacket cross-fades, the medallions read `3 / 7 / 11 / 15`, `13+` and `12+` from the charts, the chevron advances a tier, and Begin starts the selected pair. |
| 8 | On the phone: both sections reachable by a swipe and by their tabs, both coin pills read 10,123, Primary and Partner Two draw hatched and do not open, Pastel/Tropical/Partner One open the pop-up, and the scroll icon returns to Skins. |
| 9 | On the phone, all five outcomes: a 5,000 purchase deducts to 5,123 and both pills update with the chime; a second 5,000 purchase deducts to 123; Partner One at 10,000 then raises the insufficient toast with **no** deduction; an owned item offers Equip; the preview button shows the real frames; close returns to the Shop with its scroll position intact. |
| 10 | On the phone: each of the four skins equips and **starting a run draws that skin's notes** — the §3.5/§7 criterion — and a partner equip changes Home's mascot; unowned cards are hatched, crossed, captioned `(Not Owned)`, and their press points at the Shop. |
| 11 | On the phone: each of the eight rows changes something observable (speed → next run's notes visibly travel faster; offset → next run's notes land visibly early/late; brightness → the playfield dims; tap sounds → a claimed note is silent when off; mascot → Home is bare; BGM slider → the loop's gain moves while dragging; SFX slider → the next chime is quieter; haptics → equipping ticks); Delete account needs **three** confirmations, the third requires typing `DELETE`, cancel at each step changes nothing, and completing it lands on `/` with 10,123 coins and LV 21 back. `song.test.ts` proves the offset arithmetic moves notes and rows together. |
| 12 | Every push/replace between menus is animated and no transition is a hard cut; the pill has press depth and a sweep; the divider moves; the Shop→pop-up hero reads as one element growing. `wireframe-mapping.md` has **eight** rows (Gameplay plus the seven menus) and each new row's section has all four parts. |

**On-device pass conditions** — the phase's real gate, run on the iPhone in Expo Go, landscape:

| Check | Pass condition, observed on the phone |
|---|---|
| Seven screens reachable | Every one of the seven opens from the app itself, with no route typed into a URL bar |
| No placeholder text anywhere | Grepping the seven screens' source for `[` + a capitalised word finds nothing; on screen there is no `[NAME]`, `[Flavor text]`, `[LOGO]`, "phase 6", "placeholder" or "coming soon" |
| No dead buttons | Every element with an `interaction` in the seven specs does what the annotation says, and every element without one is inert |
| One currency | The balance in the Shop's two pills, the pop-up and the profile sheet never disagree |
| One equip state | Equipping on Customization is what Home and gameplay show, without a reload |
| Layout | Each screen's `screen_card` sits at its spec rect at the phone's stage size, edge-for-edge to the percent |
| Music behaves | Menu music starts on tap-to-start, survives every menu navigation without restarting, and is silent during a run |

## Risks and edge cases

1. **The shop sells two skins whose note art does not exist yet, and that is the phase's sharpest
   dependency.** `07_shop.json` prices Pastel and Tropical at 5000 each and `10_customization_menu.json`
   draws all four skins; `SKIN_IDS` is two. Milestone 3 fixes that by extending the atlas, and milestone 2's
   `Record<CosmeticSkinId, SkinId>` mapping makes the gap a **compile error** — so milestones 2 and 3 are
   order-coupled in a way the `Depends-on` lines cannot express (2 does not name a file 3 names, so no
   declaration is required, but 2 will not typecheck until 3's `types.ts` change lands). **The build turn
   should widen `SKIN_IDS` first** and treat milestone 2's mapping as the check that the widening happened.
   If the answer to open question 1 is "no new art", the mapping must instead map both purchasable skins onto
   `primary` — which is a lie the type system cannot catch, which is why the question needs answering before
   the build, not during it.

2. **Primary is owned and SOLD at the same time, and a "SOLD ⇒ not owned" model silently breaks
   Customization.** The wireframes require it: `07_shop.json` renders the Primary card `SOLD`, and
   `10_customization_menu.json` renders Primary `state: available` and Default `selected`. The catalogue
   therefore separates *shelf state* from *ownership* (decision 3), and the two must not be collapsed for
   convenience. The test that keeps it honest is in `economy.test.ts`: `purchase('primary')` returns
   `sold-out` **and** `INITIAL_PROFILE.ownedSkins` contains `primary`.

3. **The initial balance makes the economy look broken on the third purchase.** 10,123 coins buys Pastel
   (5,123 left) and Tropical (123 left), and the 10,000 partner then fails. That is the sketch's own number
   and §3.5 pins it, so it stays — but the insufficient-funds toast must explain itself ("need 10,000 · you
   have 123") rather than flash a red box, and the phase-9 QA list should walk exactly this sequence. The
   alternative — a generous starting balance — would deviate from a value §3.5 states outright.

4. **Tap sounds are the row most likely to be declared "functional" without being usable.**
   `createAudioPlayer` per hit is a leak and a stutter at 4–5 notes/s, so players must be created once per run
   (decision 6) — but a player started on demand still carries iOS's start-up latency, which can be tens of
   milliseconds and would make every tap sound late. Phase 6's obligation is that the toggle **gates playback
   and the gain** and that the players are not per-tap; **latency measurement and compensation are phase 9's**,
   and `wireframe-mapping.md` records that the row is honoured but untuned. If a tester reports the tap sound
   as "wrong", the answer is phase 9, not a `tuning.ts` change here.

5. **A player Offset can push a note off the end of a song, and `resolveSong` currently turns that into a
   throw.** `resolveSong` `fail()`s when `timeMs + offsetMs` leaves `0…lengthMs`, which is correct for a
   hand-authored chart offset (a build-time mistake) and wrong for a player setting (a run-time choice): with
   `OFFSET_MAX_MS = 100`, a chart whose last note sits 20 ms before the end would crash a run when the player
   sets +100 ms. Two mitigations and this plan takes the second: clamp the *chart's* view? No — clamp the
   setting per pair? No. The plan's choice: `resolveSong` keeps its `fail()` for the chart's own offset and
   gets a **distinct, non-fatal path** for the player's — a named outcome the run start surfaces as a refusal
   card ("this pair has no room for a +100 ms offset; try ±80"). The alternative, silently clamping the
   player offset, makes the settings row lie about its value. Either way `song.test.ts` must cover it, and
   the honest edge is that no shipped chart is within 100 ms of its song's edge today — which is exactly why
   this would be found late.

6. **`app/game.tsx:502` restates the offset arithmetic and would silently diverge.** It builds the row
   timeline as `change.timeMs + song.chart.offsetMs`. Adding a player offset to `resolveSong` without fixing
   this leaves notes moved and rows unmoved — the chart folds against the wrong row count at every change,
   which is a gameplay bug that looks like bad luck. The fix (milestone 11) is to carry the combined offset on
   `PlayableSong` and read it in both places; the risk is that a partial change passes `typecheck` and every
   existing test, because no shipped chart has a non-zero offset.

7. **Menu BGM can restart on every navigation, or fight the song.** Two owners is the failure: a player
   created per screen restarts the loop on every push (audible, and it makes the BGM slider sound broken), and
   a player that is not stopped on `/game` breaks the judgement arithmetic rather than just the mix.
   Decision 8's answer is one owner above the menu routes and a stop on run start; the risk is that
   `expo-audio`'s `createAudioPlayer` "never releases itself" (`useSongClock.ts`'s warning) turns a
   per-screen player into a leak a tester will not notice until the phone warms up. `MENU_BGM.meta.loop` is
   populated and `loop: null` on every song — that is the distinction to rely on.

8. **The `transparentModal` for `/shop-item` inherits `/pause`'s two hazards.** A swipe-dismissed modal over a
   Shop that has no back route would strand the player, so `gestureEnabled: false` is required, and the close
   button plus the hardware back must both work. It must also not unmount `/shop`, because the wireframe says
   the Shop behind is "unchanged" and the scroll position is part of that.

9. **`bounds_pct` can be converted the wrong way, and the menus are where that is least visible.** Phase 4
   fixed the HUD's conversion to go through `StageMetrics.canvas` rather than the fixed 1600; a menu that
   hard-codes `1600` would look correct on a 16:10 phone and be wrong the moment the stage is
   letterboxed. `menuLayout.ts` holding only `Pct` values — never pixels — is the structural defence: a screen
   *cannot* get a pixel without calling the two conversion functions.

10. **"Production fidelity" has no custom fonts, and that will show.** `theme.ts` ships platform faces only
    and §3.6 does not ask for font files; `tools/artgen`'s `assertTextFreeSvg` bans glyphs in rasters. So the
    neon look must come from colour, Skia shapes, glow, the textures and motion — not from a display typeface.
    A reviewer comparing against an anime mock will see the difference. The mitigation is that the layout,
    the characters, the motion and the palette carry it, and that is what milestone 12's audit is for; the
    alternative (adding a font) is a new dependency, a licensing question, and a `deps:check` change.

11. **Three near-identical modals could be built three ways.** `/pause` is a `transparentModal` route;
    `/shop-item` will be one too; the delete chain is in-screen overlays. That is two mechanisms, and the
    reason is stated (the delete chain's three steps are one screen's state, the other two are separate
    screens' worth of content). A build turn that makes the delete chain a route has to pass the step number
    through params, and a build turn that makes the pop-up an overlay has to reimplement `/pause`'s scrim
    reasoning. `wireframe-mapping.md` should record the split so the next phase does not "unify" it without
    reading why.

12. **Milestone 1 transcribes ~90 numbers by hand and the test is the only thing that makes it safe.** The
    risk is not that the test fails — it is that a rect is *omitted* from the table and from
    `NOT_LAID_OUT`, and then the screen quietly uses a hand-picked value. The completeness direction of the
    test is therefore load-bearing, not a nicety: it must walk the spec's elements, not the table's keys.

13. **Seven screens of new code against a store that does not persist invites "just add AsyncStorage".**
    Phase 7 owns it, and adding it here would land it without the migration question ("what happens to a store
    written by an older build?"), which is the one thing a persistence layer must answer before it ships. The
    seam is `resetToFirstLaunch()` and the store's constructor; phase 7 fills both. If a tester's reload
    wiping 10,123 coins is judged unacceptable for usability testing, that is open question 4, not a
    mid-build improvisation.

## Open questions that need a decision

1. **Does the atlas gain Pastel and Tropical (milestone 3), or do the two purchasable skins ship with no
   visual payoff?** §3.5 requires "equipping a skin changes note visuals in gameplay immediately" and says the
   shop needs "a visible payoff", and the shop sells exactly those two skins — so this plan adds two measured
   atlas rows (10 new frames, two new palettes, pairwise distinctness gates, a regenerated PNG/JSON/manifest).
   That is art work the phase description does not name. The alternative is to keep two skins and let
   Pastel/Tropical be purchase-only cosmetics, which contradicts §3.5's own sentence and would be recorded as
   a deviation. This plan recommends the atlas extension; it is the first thing to confirm, because
   milestones 2, 8, 9 and 10 all depend on the answer.

2. **What unit is the Offset row?** `09_settings.json` shows `0` with ±0.1 steppers and no unit; the charts'
   `offsetMs` is milliseconds. This plan reads it as **milliseconds at 0.1 ms resolution, −100.0…+100.0**,
   displayed to one decimal. If it means seconds, or if 0.1 ms is finer than anyone wants, only
   `state/settings.ts`'s four constants and one formatter change — but the answer also decides whether risk 5's
   "no room for the offset" edge is reachable at all.

3. **Should `.agent/checks.json` exist before this phase builds?** Every milestone here is `**Tier:** none`,
   so its gate is a command someone remembers to run. This is the phase with the most to gain from a harness
   gate — a layout audit that is never run is a table of numbers someone typed — and `project-description.md`
   §7 asks the same question. If the answer is yes, this plan should be re-issued with real tiers before the
   build starts.

4. **Does phase 6 ship in-memory state, as this plan assumes, or should `AsyncStorage` move forward from
   phase 7?** The description's phase 7 explicitly owns "persistence of profile, coins, purchases and equipped
   cosmetics across restarts". The consequence of deferring it is that a tester who reloads Expo Go loses
   10,123 coins and everything they bought — which may be fine for a scripted usability session and may not be
   fine for a session where the researcher reloads between participants. Buying the persistence layer early
   means answering the migration question early.

5. **Two screens need a third thing the wireframes do not draw: Home's Profile destination and Customization's
   default partner card.** Home draws a Profile button with an `interaction` but no spec file exists for a
   Profile screen, so this plan gives it an in-screen profile sheet; and Customization's partner row draws two
   cards, but with three catalogue partners the equipped default becomes unreachable unless it has a card, so
   this plan draws three. Both are recorded deviations. Confirm the sheet, or specify what Profile should do
   instead; confirm the third card, or specify how the default partner is re-equipped from a two-card row.

6. **Is menu BGM in this phase?** The BGM Volume row is in the wireframe and §3.5 requires it to be
   functional; `MENU_BGM` is generated, registered, and played by nothing. This plan plays it (decision 8),
   because a volume slider for silence is not "functional". If menu music is meant to arrive later, the row
   ships as a stored value with no audible effect and that has to be said on screen or in the record.

7. **Does Shop sell "special SFX for rhythm gameplay"?** `07_shop.json`'s `A_SFX` is a bracketed note —
   "[can also buy special SFX for rhythm gameplay]" — and neither the phase description nor any element rect
   implements it. This plan leaves it out and records it. If it is in scope, it needs a catalogue section, a
   price list, an SFX-ownership state and a gameplay consumer, which is a milestone of its own.
