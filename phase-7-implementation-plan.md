# Phase 7 — Results, rewards and economy: Implementation Plan

## What this phase delivers

The approved description's phase 7 is one sentence, and every clause in it is checkable:

> Complete the post-song loop: Results with real judgement counts, grade SS–F, CLEAR/FC/AP stamp and
> the mascot-or-jacket swap honouring the Mascot setting; Rewards with animated XP bar, coins credited,
> and daily missions advancing from real play; persistence of profile, coins, purchases and equipped
> cosmetics across restarts.

Read as a checklist:

1. **Results shows real judgement counts.** Not placeholders: the five counts `GameplayResult` carries,
   which `session.result()` already refuses to produce unless they sum to the note count.
2. **Grade SS–F.** `scoring.ts#gradeFor` computes it (SS ≥ 99.5 … D ≥ 70, else F, failed always F),
   `handoff.ts#resultCard` already formats the card. Nothing computes a grade in the screen.
3. **CLEAR / FULL COMBO / ALL PERFECT stamp.** `scoring.ts#stampFor` decides it, `handoff.ts#STAMP_WORDS`
   words it, and the pipeline already ships `ICONS['stamp-clear' | 'stamp-full-combo' |
   'stamp-all-perfect']` — assets with no consumer today.
4. **The mascot-or-jacket swap honouring the Mascot setting.** `02_results_screen.json`'s annotation
   `A_MASCOT`: "Mascot/Partner (can be toggled off) — if off, slot will show image of song disk jacket".
   The setting exists (`settings.mascot`) and Home already obeys it; Results must obey it too, and the
   jacket is `JACKETS[songId]`, which exists.
5. **Rewards with an animated XP bar.** `03_rewards_screen.json` draws `level_progress_bar` and a
   `+125` label. `profile.ts` already has `level`, `xp`, `LEVEL_XP_SPAN`, `levelProgress()`. Nothing
   awards XP today.
6. **Coins credited.** §3.5: coins are the one currency, and the Rewards wireframe's `coins_earned`
   (`Coins + 10`), `coin_icon` and `coins_owned` (`Owned: 10,123`) are three separate rects.
7. **Daily missions advancing from real play.** `missions.ts` is built and tested but **nothing calls
   `advanceFrom`** — a test enforces that — and completion coins are unpaid.
8. **Persistence of profile, coins, purchases and equipped cosmetics across restarts.** Nothing is
   persisted: `AsyncStorage` is not a dependency, `store.ts` is memory-only by design, and
   `store.test.ts` has a test asserting that no module in `src/state/` reaches a storage API.

**Not this phase, and each for a stated reason.** The event log, SUS, SEQ, Test Kit and JSON export are
phase 8. Particles, hit effects, the break supernova, haptic tuning, sound design, accessibility and the
full device QA pass are phase 9 — **including any audio on Results and Rewards** (decision 10). The HUD
composition, the audio-clock rung and `docs/gameplay-tuning.md` are not this phase's, and `doc:check`
stays red for phase 4's reason. Charts, the atlas and every raster asset are done and are input only.

The phase ends with **two screens a tester walks through after a real run, an economy in which a run
really pays coins and moves a mission, and state that survives a force-quit of Expo Go.**

## Repository state this plan is written against

Verified in this worktree at `66e9446` ("Build milestone 12 of phase 6"), working tree clean.
`lyra/node_modules/` is **absent**, so nothing typechecks, tests or bundles until `npm install` runs
once; `npm install --dry-run` completed here in ~0.4 s and `npm view` answered, so the registry is
reachable.

### What exists and is this phase's input

**The run's contract, complete.** `src/game/types.ts#GameplayResult` is
`{songId, difficulty, score, accuracy, grade, stamp, judgementCounts, maxCombo, noteCount, outcome,
finishedAtMs}`; `outcome` is `'cleared' | 'failed' | 'quit'` and a quit produces **no** card at all
(`session.ts#endSession`). `src/game/handoff.ts` is the results view model:
`resultCard(card, title) → {title, difficulty, score, accuracy, grade, stamp, rows, maxCombo,
noteCount, failed}`, `judgementRows` walks `JUDGEMENTS` with zeroes included, `STAMP_WORDS` maps the four
stamps to `CLEAR` / `FULL COMBO` / `ALL PERFECT` / `FAILED`, and `formatScore` / `formatAccuracy` are the
app's one formatters. `handoff.test.ts` pins all of it.

**The run handoff.** `app/game.tsx:1176–1195` is the one place a card is produced: two guards
(`handoffRef`, and `recordResult`'s keep-the-first rule), then `router.replace('/results')`.
`src/game/sessionStore.ts` holds the card (`result()` / `recordResult()`), a coarse run snapshot, and a
one-shot command slot; its `clearRun()` deliberately leaves the card alone for `/results`, and `clear()`
(used by Settings' clear-cache) drops everything.

**The app state, memory-only.** `src/state/` holds `profile.ts`, `settings.ts`, `cosmetics.ts`,
`economy.ts`, `missions.ts`, `store.ts` and five test files. `store.ts` is the phase-6 module store:
`snapshot()` → frozen `{profile, settings, missions}`, `subscribe()`, `setSetting`, `purchaseItem`,
`equipItem`, `recordMissionProgress`, `resetToFirstLaunch()`, and `saveData()` with
`SAVE_SCHEMA_VERSION = 1`. Its header states that persistence is phase 7's and that
`resetToFirstLaunch()` is the seam.

**What is written and what is not.** `profile.bests` is all `null` for all sixteen song/tier pairs and
**nothing writes it**; `app/home.tsx:544,648` says so in a comment and in a visible note ("best scores are
recorded by a finished run — Results lands in phase 7, so every row reads — until then"). `missions.ts`
exports `advanceFrom`, `MISSION_CATALOGUE` (targets 2 / 1,000 / 500, `rewardCoins` 100 each) and
`initialMissions()` (the second mission, `hit-notes`, already complete at launch); `store.ts` exports
`recordMissionProgress` and **nothing calls it** (`missions.test.ts` asserts that, scanning `src/state/`
and excluding only `missions.ts` and `store.ts`).

**The screens.** `app/results.tsx` is the phase-3 stand-in (343 lines): it renders `resultCard`, has a
named refusal for `result() === null`, and prints "phase 6 replaces this screen" on screen and in its
header. **There is no `app/rewards.tsx`.** Each existing menu screen is `DesignStage` + `menuRect` +
`MenuCard`/`PillButton`/`IconButton`/`Toast` from `src/ui/components`, with every rect taken from
`src/ui/menuLayout.ts` and no literal `1600` anywhere.

**The layout audit.** `src/ui/menuLayout.ts` holds seven frozen tables, `MENU_SCREENS` (screen → spec
file + table) and `NOT_LAID_OUT` (all seven empty), plus `menuRect(pct, canvas, scale)`.
`src/ui/menuLayout.test.ts` re-derives the key rule from the spec files and asserts three things that
this phase must move deliberately: **the seven specs lay out exactly 94 rects**
(`assert.equal(total, 94)`), **the seven tables hold exactly 94 keys**, and no screen exempts a rect.
`src/ui/wireframeMapping.test.ts` asserts the `docs/wireframe-mapping.md` screens table has **exactly
eight rows** and that each of its seven menu sections carries the four prescribed parts.

**The assets that have no consumer yet.** `ICONS['stamp-clear' | 'stamp-full-combo' |
'stamp-all-perfect']` (three PNGs), `ICONS['badge-gold' | 'badge-silver' | 'badge-bronze']`,
`WASHES.results`, all four `JACKETS`, `SFX['stamp-hit']`, and `ICONS.coin` (already used by
`CurrencyPill`). Everything Results and Rewards needs to draw already exists and is already in the
bundle, so this phase regenerates **no** asset and runs no pipeline.

**The characters.** `src/render/characters/registry.ts` maps the three partner ids to components through
`CHARACTERS`, total over `COSMETIC_PARTNER_IDS`; `Mascot` alone takes `pose?: 'idle' | 'thumbs-up'`, and
`pose.ts#armAngleDeg` / `poseFrameAt` already implement the thumbs-up. The registry's header states the
debt exactly: "phase 7's Results reaction reaches `Mascot` directly (it is the character that has a
thumbs-up)". `CHARACTERS`' `CharacterProps` deliberately has no `pose`.

**The wireframe facts this phase must transcribe.** Read from the committed JSON in this worktree; where
a number below disagrees with the file, **the file wins** and the transcription is the bug.

- `02_results_screen.json` — nine element rects (`results_card` `{13,15,56,66}`, `results_title`
  `{30,15,18,6}`, `stats_block` `{16,24,31,43}`, `grade_value` `{17,58,18,6}`, `clear_stamp`
  `{31,57,8,9}`, `mascot` `{47,24,19,40}`, `mascot_speech_bubble` `{53,52,13,11}`, `next_arrow`
  `{57,66,7,8}`, `divider_line` `{45,19,1,58}`). `layout.card_bounds_pct` repeats `results_card`
  exactly, so no group key. `stats_block.rows[]` carry **no** `bounds_pct` — the eight drawn rows are
  laid out inside the block, so nothing about them needs a table key.
- `03_rewards_screen.json` — fourteen element rects (`rewards_card` `{12,14,76,70}`,
  `level_progress_bar` `{25,22,48,7}`, `level_gain_label` `{67,18,8,5}`, `level_value` `{67,28,10,5}`,
  `coin_panel` `{24,37,18,30}`, `coin_icon` `{26,45,3,4}`, `coins_earned` `{29,41,11,4}`, `coins_owned`
  `{26,48,15,6}`, `shop_button` `{27,57,11,6}`, `missions_panel` `{47,37,33,30}`, `missions_title`
  `{50,38,17,4}`, `mission_rows` `{50,44,27,20}`, `home_shortcut` `{14,78,18,6}`,
  `song_select_shortcut` `{64,78,22,6}`), and `layout.card_bounds_pct` repeats `rewards_card`, so again
  no group key.
- **The Rewards spec does draw a progress caption.** `mission_rows.rows[2].text` is
  `"~~~ (mission placeholder)  (2/4)"`. `missions.ts`'s header records the opposite reading ("the
  planning turn … read a `(2/4)` progress caption into the rewards wireframe. It is not there"). It is
  there, on the third row. Phase 7 therefore draws a `(progress/target)` caption on incomplete rows —
  the numbers from `MissionState`, never the literal `2/4`, and the caption is recorded as a deviation
  because the wireframe's targets are squiggles — and **amends that header paragraph** rather than
  leaving a comment that contradicts the file.

### What does not exist, and is this phase's to create

`app/rewards.tsx`; the Results rewrite; `REWARDS_LAYOUT` and `RESULTS_LAYOUT`; any XP or coin award; any
writer of `profile.bests`; a caller of `advanceFrom`; any persistence layer; `@react-native-async-storage/
async-storage` as a dependency; `Results`/`Rewards` rows in `docs/wireframe-mapping.md`.

### The inherited red check, and why it is not this phase's

`npm run doc:check` **exits 1** at this head, verified in this worktree:

```
check-tuning-doc: docs/gameplay-tuning.md is INCOMPLETE (1 finding(s)).
  - 9: the rung is "not chosen" — that is no longer an acceptable answer; name rung (a), (b) or (c)
```

That is phase 4's owed decision about the audio clock. This phase must not edit
`docs/gameplay-tuning.md`, must not "fix" the finding, and must not report it as a regression it caused.
`npm run palette:check` exits 0 here ("matches tools/artgen/palettes.mjs for 4 songs × glow/wash"), and
nothing in this phase touches the palette.

## The technical decisions this plan makes

These are the choices a build turn would otherwise invent six different ways. Each names what it costs.

### 1. Both screens join the layout audit, and its counts move with them

`project-description.md` requires the wireframe layouts; phase 6 turned that into a machine-checked
table. Results and Rewards are the last two spec files that are not in it, and adding them is cheap and
proves more than a screenshot:

- `MenuScreenId` gains `'results' | 'rewards'`; `MENU_SCREENS` gains both with their spec files;
  `NOT_LAID_OUT` gains two empty maps (the union is total, so a screen added without an entry fails
  `typecheck`).
- `RESULTS_LAYOUT` holds 9 keys, `REWARDS_LAYOUT` 14 — the element ids camelCased by the existing key
  rule (`resultsTitle`, `mascotSpeechBubble`, `nextArrow`, `levelProgressBar`, `levelGainLabel`,
  `missionRows`, `songSelectShortcut`, …). Neither spec needs a `*Group` key: both `card_bounds_pct`
  fields duplicate their card element's own rect, which is the audit's direction (d).
- The audit's two hard-coded numbers move from **94 to 117** (94 + 9 + 14). They are assertions in
  `menuLayout.test.ts`; leaving them at 94 while adding the tables would make the exhaustive walk pass
  vacuously over the two new screens, which is the exact failure the count exists to catch.
- `NOT_LAID_OUT` stays empty for both. `stats_block.rows[]` and `mission_rows.rows[]` carry no rects, so
  the audit never sees them and there is nothing to exempt.

**Cost:** two more tables and two numbers to keep honest. **What it buys:** "every rect on Results and
Rewards is the wireframe's" becomes a Node assertion rather than a review.

### 2. The reward is credited at the handoff, exactly once, and Rewards only reads it

Three of this phase's failure modes are the same bug wearing different clothes: coins paid twice, XP
double-counted, a mission payout that fires on every render. The shape that makes all three impossible:

- `store.ts` gains **`completeRun(card): RunReward`**, called from `app/game.tsx`'s one handoff effect,
  immediately after `recordResult` returns `true`.
- `completeRun` is **idempotent by `card.finishedAtMs`**: it remembers the last stamp it completed and
  returns the same `RunReward` for a repeat rather than paying again. Two guards, for two different
  threats — `recordResult`'s first-card rule stops a second *handoff*, and `finishedAtMs` stops a
  second *award* if any future caller reaches `completeRun` from somewhere else (a re-render of
  `/results`, an "award" button if one is ever added).
- The `RunReward` is published through `sessionStore`, beside the result card:
  `recordReward(reward)` / `reward()`, kept by `clearRun()` for `clearRun`'s reason (the screens that
  read it are what the navigation is for) and dropped by `clear()`.
- **Crediting happens before `/results` is drawn**, not when Rewards opens. So closing Results, or
  force-quitting on Rewards, cannot lose the coins, and re-entering `/rewards` pays nothing because it
  reads a slot rather than doing arithmetic.

**Cost:** two modules know about a finished run (the app store and the run store) rather than one.
**What it buys:** the payout has one call site and one idempotence rule, and both are Node-testable.

### 3. The award table, in one pure module, pinned for monotonicity rather than for magic numbers

§3.5 fixes that a run earns coins and that a mission completion awards coins; it fixes no amounts, and
`03_rewards_screen.json` prints `+125` XP and `+ 10` coins as sketch values. So the numbers are a
`Tuning choice:` in a new pure module, `src/state/reward.ts`, with every figure named:

```
XP_BASE = 20           XP_ACCURACY_SPAN = 120        (× accuracy)
XP_STAMP_BONUS = { allPerfect: 80, fullCombo: 40, clear: 0, failed: 0 }
COINS_BY_GRADE = { SS: 60, S: 50, A: 40, B: 30, C: 20, D: 10, F: 0 }
COINS_FULL_COMBO_BONUS = 5
```

A flawless Expert clear is worth 220 XP and 65 coins; a mid-A clear lands near the wireframe's `+125`
and `+10`. **Failed runs earn 0 XP and 0 coins** (the health bar emptied; there is no score to be
rewarded for) and write no best — see decision 4 of the risks. What the test pins is not the table but
its shape: `coinsFor` is monotone non-decreasing in grade, `xpFor` is zero exactly when the run failed,
a full combo is never worth less than the same grade without one, and both are integers ≥ 0 for every
combination of the four stamps and seven grades.

`missionEventFor(card)` is the second export: `{cleared: outcome === 'cleared', notesHit: noteCount −
miss, coinsEarned: coinsFor(card)}` — `missions.ts`'s own doc defines notes *hit* as every judgement
except a miss, and the coins a run pays are the run's, not a mission payout's.

### 4. Missions pay on the false→true transition, and mission coins never feed the coin mission

`advanceFrom` returns the advanced missions and, deliberately, pays nothing; phase 6's comment says the
caller that pays must "read `complete` before and after (which is the only place a double award can be
written, and now it is one place)". `completeRun` is that place:

1. read the three `complete` flags;
2. `advanceFrom(missions, event)`;
3. sum `rewardCoins` over the missions whose flag flipped false→true;
4. add that sum to the coins, and hand back `missionsCompleted` so the Rewards screen can name them.

Consequences worth stating because a tester will hit them:

- The `hit-notes` mission is **already complete at first launch** (it is the sketch's ticked row), so
  `advanceFrom` never moves it and its 100 coins are never paid. That is correct — the tick is history,
  not an unclaimed reward — and a test asserts it stays true after a run of 1,000+ notes.
- A completion is paid **once**. Because a completed mission never moves again, there is no path back
  to `complete === false` except the daily rollover (decision 8), and that resets progress *and* the
  tick together.
- The `earn-coins` mission counts the coins a **run** pays, never the coins a mission pays. Feeding
  mission income back into the mission would let 100-coin payouts chase a 500-coin target forever.

`recordMissionProgress` stays exported (five tests use it as the raw seam) with a header saying the app
calls `completeRun` so the counters and the payout cannot disagree.

### 5. The XP bar's animation is two-stage across a level-up, and its arithmetic is pure

`levelProgress` clamps to 1, so a single `withTiming` from `xpBefore/1000` to `xpAfter/1000` freezes a
bar at full when the run pushed the player over a level, and shows a bar that *shrank* when the carry
is small. So `reward.ts` exports the stages, and the screen only plays them:

```
xpBarStages({levelBefore, xpBefore, xpGained, levelAfter, xpAfter}) →
  readonly { from: number; to: number; level: number }[]      // 0–1 fractions
```

- no level-up → one stage `{from: xpBefore/span → to: xpAfter/span, level: levelBefore}`;
- each level crossed → a stage to `1` at the level being left, then (unless it is the last and empty) a
  stage from `0` to the carry at the level entered;
- a run that lands exactly on the boundary emits no trailing `0 → 0` stage.

The screen animates the fill's width with one Reanimated `withTiming` per stage, chained on the previous
one's completion callback, at `motion.xpFillMs` (a new token in `src/ui/theme.ts`, whose own rule is that
every value there has a caller). `formatXpGain(reward)` produces the `+125`-shaped label. A screenshot
cannot tell a correct bar from a wrong one; `reward.test.ts` can, and it is the reason the arithmetic is
not in the screen.

### 6. Persistence lives outside `src/state/`, behind a `KeyValueStore` interface, and writes only after it reads

Two constraints, and both are already written down in the repository:

- `store.test.ts` asserts that no module in `src/state/` imports a storage API or calls one, with the
  reason stated: "a store that started writing would land it without the migration question". That
  claim should survive this phase rather than be deleted by it — `src/state/` stays a pure, synchronous,
  Node-loadable model (the property every one of its five test files rests on).
- The store must not be written by an object that has not yet read it: a subscriber installed before
  hydration would fire on the first change and overwrite a real save with first-launch state. That is
  one line of ordering and a data-loss bug if it is wrong.

So the new **`lyra/src/persistence/`** directory, on the same split `src/audio/` uses:

| File | What it is | Node-loadable |
|---|---|---|
| `storage.ts` | `KeyValueStore` = `{ getItem, setItem, removeItem }` (promises), plus `createMemoryStore()` | yes |
| `save.ts` | `SAVE_KEY`, `serializeSave`, `parseSave` (named refusal reasons), `migrate`, `createSaveSession` | yes |
| `AsyncStorageAdapter.ts` | the one file that imports `@react-native-async-storage/async-storage` | no |
| `SaveHost.tsx` | the one React component: load on mount, subscribe after load, flush on background/unmount | no |

`createSaveSession({storage, store, now, delayMs})` is the whole policy and it is pure: `load()` reads
once and hydrates; `schedule(save)` coalesces writes behind one timer; `flush()` writes immediately;
**`schedule` is a no-op before `load()` has resolved**, which is the ordering guarantee as a tested
assertion rather than a comment. Writes are debounced at `SAVE_DEBOUNCE_MS = 400`, because a
`VolumeSlider` drag notifies at 60 Hz and AsyncStorage is one JSON write per notify otherwise.

`app/_layout.tsx` mounts `<SaveHost />` beside `<MenuBgmHost />`, before the `<Stack>` and for the same
reason (`menuScreens.test.ts` asserts the audio host is mounted once and before the stack; the save host
must not disturb that assertion). Hydration resolves in milliseconds and the player cannot reach a coin
balance without a gesture (`/` → `/home`), so there is no visible flash of first-launch coins; what is
visible — briefly, on a cold start — is nothing at all, because the Start screen draws no profile values.

The dependency is `"@react-native-async-storage/async-storage": "2.2.0"`, which is the exact version
`expo@58.1.0`'s `bundledNativeModules.json` pins (verified: `2.2.0`). `npm run deps:check` reads that
file, so a hand-typed range that Expo Go cannot load fails the check rather than the phone.

### 7. The save is versioned to 2 and a version-1 save migrates

`SAVE_SCHEMA_VERSION` becomes `2`, because `SaveData` gains one field: `missionsDay` (decision 8). The
migration is the one thing `store.ts`'s header promised this phase would answer — "what did an older
build write?":

- `parseSave(raw)` returns `{ok: true, save, migratedFrom?}` or `{ok: false, reason}` with the reasons
  `'not-json' | 'not-an-object' | 'unknown-version' | 'bad-shape'` — five named answers, no thrown
  exceptions, because the caller is a launch path and a corrupt save must not red-box the app.
- `migrate` accepts version 1 by filling `missionsDay` with today's key (a v1 build never tracked a
  day, so its missions are today's) and leaves profile/settings/missions untouched — those three shapes
  are unchanged, which is why the bump is safe.
- A version **newer** than this build is refused as `unknown-version` rather than guessed at. The cost
  of refusing is a player who downgraded sees first launch; the cost of guessing is a corrupted save.

`store.ts` gains `hydrateFrom(save: SaveData)`: it rebuilds a snapshot through the existing
`buildSnapshot`, so the hydrated state is deep-frozen and indistinguishable from a set of live edits,
and notifies **once**. `saveData()` includes `missionsDay`. `store.test.ts`'s
`assert.equal(save.saveSchemaVersion, 1)` moves to 2 in the same commit; that test change is deliberate
and named here so it is not mistaken for a regression.

### 8. The daily rollover is one function, one key, applied on load and on completion

§3.5 calls them "Daily missions" and `03_rewards_screen.json` titles the panel "Daily Missions". A
mission set that never resets is a panel with a misleading title, so the phase implements the word:
`missions.ts` gains `dayKeyOf(date)` (local `YYYY-MM-DD`, from the device clock — no UTC, no ISO week)
and `rollOverMissions(missions, previousDay, today)` which returns the same array when the keys match and
a fresh `initialMissions()`-shaped set (all three incomplete, progress 0) when they do not. The ticked
first-launch mission therefore comes back **only** on a genuine first launch, which is what "reset
daily" means.

Applied in two places, both of which already run: `hydrateFrom` (a save written yesterday rolls over on
launch) and `completeRun` (an app left open across midnight rolls over on the next run). Both call the
same function; `missionsDay` in the snapshot is the stored key.

**Cost:** a fourth key in the snapshot and a save field. If the reviewer's answer to open question 3 is
"no reset", three constants, one function and one field come out and nothing else moves.

### 9. The mascot swap: the equipped partner through `CHARACTERS`, the thumbs-up only for the mascot

`A_MASCOT` says the slot shows the Mascot/Partner and, when toggled off, the song's jacket. So:

- `settings.mascot === true` → the slot draws `CHARACTERS[profile.equipped.partner]` at `mascot`'s rect,
  which is what makes the partner equip from Customization visible on Results as well as Home.
- Of the three characters, **only `Mascot` has a `pose` prop** and only it has a thumbs-up (`pose.ts`'s
  `armAngleDeg`), and the registry's header records that the pose is deliberately absent from
  `CharacterProps`. So the thumbs-up is passed exactly when the equipped partner is `mascot`:
  `partner === 'mascot' ? <Mascot … pose="thumbs-up" /> : <Equipped … />`. Widening `CharacterProps`
  would make two components silently ignore a prop — the thing that type refuses.
- `settings.mascot === false` → the slot draws `JACKETS[songId]` with `resizeMode="cover"`. The box is
  19 % × 40 % of a 1600 × 1000 canvas (304 × 400 px) and the jacket is 1600 × 1600, so cover-cropping is
  the only honest fit and is recorded as a deviation.
- The speech bubble's spec text is `Great Work!!`; a failed run says so instead (`Don't give up!`), and
  the swap is recorded. A card that congratulates a player whose health bar emptied is the kind of
  detail that makes a demo feel unfinished.

### 10. No audio in this phase — Results and Rewards are silent, deliberately

`src/audio/menuBgm.ts` is an allowlist and `/results` is already asserted silent
(`menuBgm.test.ts:105`), so this phase inherits silence on Results and adds none on Rewards.
`SFX['stamp-hit']` and the purchase chime exist, and phase 9 owns "sound design" — so a stamp thunk and
any results/rewards music are phase 9's, with one place to add them (`MENU_BGM_ROUTES` plus a player
following `app/shop-item.tsx`'s per-mount pattern). **What this costs:** the stamp lands silently for
now, which a tester may notice. **What it buys:** this phase does not invent an audio owner, and
`menuBgm.test.ts`'s silence assertions stay true instead of being relaxed to fit.

## Scope guard

| In scope | Out of scope, and where it lives instead |
|---|---|
| Results and Rewards layout tables + their audit | The other seven screens' tables (done, untouched) |
| XP/coin arithmetic, the mission event, the award at handoff | Any new tuning of the judgement windows, scoring ladder or grades |
| Results screen, Rewards screen, their mapping rows | Every other screen's layout; the HUD composition (phase 9) |
| Save format, migration, adapter, hydration, wipe | The event log / JSON export through the share sheet (phase 8) |
| `docs/device-testing.md`'s restart script | The full device QA pass, haptics tuning, particles (phase 9) |
| Two new rows in `wireframe-mapping.md` | Editing `wireframes/*.json` or the three design documents (forbidden) |

## Milestones

### 1. The Results and Rewards layout tables, and the audit that proves them

Transcribe the two screens' `bounds_pct` into `menuLayout.ts` and extend the audit so both are checked
rect by rect against the committed spec files.

**Files:** lyra/src/ui/menuLayout.ts, lyra/src/ui/menuLayout.test.ts
**Tier:** none

`RESULTS_LAYOUT` (9 keys) and `REWARDS_LAYOUT` (14 keys), keyed by the existing mechanical rule —
`resultsCard`, `resultsTitle`, `statsBlock`, `gradeValue`, `clearStamp`, `mascot`,
`mascotSpeechBubble`, `nextArrow`, `dividerLine`; `rewardsCard`, `levelProgressBar`, `levelGainLabel`,
`levelValue`, `coinPanel`, `coinIcon`, `coinsEarned`, `coinsOwned`, `shopButton`, `missionsPanel`,
`missionsTitle`, `missionRows`, `homeShortcut`, `songSelectShortcut`. No `*Group` keys: both specs'
`layout.card_bounds_pct` is character-identical to the card element's rect, which is the audit's
direction (d), and `stats_block.rows[]` / `mission_rows.rows[]` carry no `bounds_pct` at all so the
walker never reaches them.

`MenuScreenId` gains `'results' | 'rewards'`; `MENU_SCREENS` names
`02_results_screen.json` / `03_rewards_screen.json`; `NOT_LAID_OUT` gains two empty maps (the `Record`
makes the union total, so a screen without an entry fails `typecheck`). `menuLayout.test.ts`'s two
counts move from **94 to 117**, in both places, in this commit — leaving them at 94 makes the
exhaustive walk pass vacuously over the two new screens, which is exactly the failure the count exists
to catch. The self-test section (`a rect perturbed by 0.1 is refused`) gains a Rewards case, because
`levelGainLabel` at `{67,18,8,5}` and `levelValue` at `{67,28,10,5}` are two rects five pixels apart in
one column and are the most likely hand-transcription slip in the file.

The milestone's proof is `npm test` with `menuLayout.test.ts` green and refusing a perturbed table, and
`npm run typecheck` clean. Nothing draws yet — deliberately: a screen that reads a table nobody has
audited is a screen nobody can trust.

### 2. The reward arithmetic: XP, coins, and what one run contributes to the missions

Add the pure module that decides what a finished run is worth, so no screen and no store does this
arithmetic inline.

**Files:** lyra/src/state/reward.ts, lyra/src/state/reward.test.ts
**Tier:** none

`reward.ts` exports, all total and pure over a `GameplayResult` (a type-only import, so the module is
loadable by `tsx --test` — `@/game/types` and `@/game/scoring` are both Node-safe, as `handoff.ts`'s
tests already prove):

- `RunReward` — `{coinsFromRun, coinsFromMissions, xpGained, levelBefore, xpBefore, levelAfter,
  xpAfter, missionsCompleted}`. `coinsFromMissions` and `missionsCompleted` are filled by the caller
  that pays; `reward.ts` computes the run's own half.
- `coinsFor(card)` and `xpFor(card)` — decision 3's table, both `0` for a failed run.
- `missionEventFor(card)` — `{cleared, notesHit: noteCount − miss, coinsEarned}`.
- `applyXp(level, xp, gained)` — `{levelAfter, xpAfter}`, rolling over as many whole `LEVEL_XP_SPAN`s as
  the gain crosses, carrying the remainder, and treating a non-finite gain as 0 (the `handoff.ts`
  guard idiom).
- `xpBarStages(reward)` and `formatXpGain(reward)` — decision 5's stages and the `+125` label.
- The constants themselves, named and exported so `reward.test.ts` pins them and a later tuning pass is
  a one-file diff.

It must **not** mention `advanceFrom` or `recordMissionProgress`: `missions.test.ts` scans `src/state/`
for those names outside `missions.ts` and `store.ts`, and that boundary stays intact — the reducer is
called by the store, not by an arithmetic module.

The test is the milestone's gate: monotonicity of coins across the seven grades, integer and ≥ 0 for
every (grade, stamp) pair, zero for each failed outcome, `applyXp` at the four interesting points (no
crossing, crossing exactly to a boundary, one level with carry, two levels at once), `xpBarStages` for
all four of decision 5's cases, and `formatXpGain` printing `+0` (not `+0.00`, not `+NaN`) for a failed
run.

### 3. The store records a finished run: bests, coins, XP and mission payouts, exactly once

Make the store the one place a run pays out, and wire it to the handoff that already exists.

**Files:** lyra/src/state/store.ts, lyra/src/state/profile.ts, lyra/src/state/store.test.ts, lyra/src/game/sessionStore.ts, lyra/src/game/sessionStore.test.ts, lyra/app/game.tsx, lyra/app/home.tsx
**Tier:** none

`profile.ts` gains `withBest(profile, card)` (pure): a **cleared** run writes `{score, grade, accuracy,
playCount}` at its own song and tier when there is no record or the score is higher, keeping the
grade/accuracy of the run that owns the score; a **failed** run increments `playCount` only, and only
when a record already exists at that tier (there is nothing to create for a run that recorded nothing).
`playCount` is carried rather than used today — Home's sheet shows score and grade — and the comment
says so.

`store.ts` gains `completeRun(card): RunReward`:

1. return the remembered reward if `card.finishedAtMs` is the one already completed (decision 2);
2. `coinsFromRun = coinsFor(card)`, `xpGained = xpFor(card)`;
3. `before = missions.map(m => m.complete)`; `missions' = advanceFrom(missions, missionEventFor(card))`;
   `missionsCompleted` = ids whose flag flipped; `coinsFromMissions = Σ rewardCoins` over those;
4. build the new profile once — coins + both sums, `applyXp`'s level/xp, `withBest` — and **one**
   snapshot, and notify **once**;
5. remember and return the `RunReward`.

`sessionStore.ts` gains the reward slot beside the card: `recordReward(reward)`, `reward()`,
`clearRun()` leaves it alone (same reason it leaves the card), `clear()` drops it, and a test each.

`app/game.tsx`'s handoff effect gains two lines inside its existing guards:

```ts
if (!recordResult(ended.result)) return;      // already the recorded card
recordReward(completeRun(ended.result));      // pays exactly once
```

`app/home.tsx` loses the "until then" note and the comment above it in the same commit — from this
milestone the profile sheet's four rows show real bests, so the sentence would be a lie the app prints.

Tests: `completeRun` pays coins once and not twice for the same card; a second distinct card pays
again; the `hit-notes` mission's early completion never pays; a mission that flips pays exactly its
`rewardCoins` and appears in `missionsCompleted`; a run that completes nothing adds `coinsFromMissions:
0`; the profile's coins equal `coinsBefore + coinsFromRun + coinsFromMissions` (asserted, so the two
halves cannot disagree with the balance a screen draws); a cleared run writes a best and a lower-scoring
later clear does not overwrite it; a failed run writes nothing new and does not move coins or XP.

### 4. The Results screen: real counts, the SS–F grade, the stamp, and the mascot-or-jacket swap

Replace the phase-3 stand-in with the wireframe's card.

**Files:** lyra/app/results.tsx, lyra/src/ui/resultsScreen.test.ts, lyra/src/game/handoff.ts, lyra/src/game/handoff.test.ts, lyra/src/ui/theme.ts, lyra/docs/wireframe-mapping.md, lyra/src/ui/wireframeMapping.test.ts
**Tier:** none

The screen is `DesignStage` + `WASHES.results` + `MenuCard` for `resultsCard`, every rect from
`RESULTS_LAYOUT` through `menuRect`, and it holds no arithmetic:

- `resultsTitle` reads the spec's `RESULTS`; `statsBlock` lists, in the spec's order, Song, Difficulty,
  Perfect, **Great**, Good, Bad, Miss, Combo, plus Score and Accuracy rows, then `gradeValue` draws the
  letter and the word `GRADE`. The five judgement rows come from `judgementRows` with zeroes included —
  the sum-equals-note-count invariant is the thing the card exists to show — and the two extra rows
  plus the `Great` row are recorded as deviations (the sketch draws four judgements and no score).
- `clearStamp` draws the pipeline's PNG: a new `STAMP_ICONS: Record<GameplayStamp, IconName | null>` in
  `handoff.ts` maps `clear → 'stamp-clear'`, `fullCombo → 'stamp-full-combo'`,
  `allPerfect → 'stamp-all-perfect'`, `failed → null` (a failed run's stamp is the FAILED banner, and a
  crossed-out `CLEAR` PNG would be two claims), with a `handoff.test.ts` case walking every stamp.
  `theme.ts` gains `motion.stampMs` for the stamp's settle animation.
- The mascot slot follows decision 9: `CHARACTERS[profile.equipped.partner]` when `settings.mascot`,
  `Mascot pose="thumbs-up"` when that partner is the mascot, `JACKETS[songId]` with `resizeMode="cover"`
  when the setting is off. The screen needs **both** stores, so it uses the alias the store's header
  prescribes (`import * as profileStore from '@/state/store'` alongside `result()` from
  `@/game/sessionStore`).
- `mascotSpeechBubble` says the spec's `Great Work!!` on a clear and a failure line on a failed run.
- `nextArrow` → `router.replace('/rewards')`; there is no other exit, because the wireframe draws none
  and Rewards is where home/select/shop live.
- The existing refusal (`result() === null` → a named card and a route to `/select`) stays: a deep link,
  a reload, or a quit-then-back must not draw a zeroed card.

`wireframe-mapping.md` gains its **ninth** row (`Results` → `/results` →
`02_results_screen.json`) and a section carrying the file's four prescribed parts; `wireframeMapping
.test.ts`'s row count moves 8 → 9 and its screen list gains the entry. `resultsScreen.test.ts` is the
established headless idiom (`menuScreens.test.ts`'s comment-stripping source scan): every
`RESULTS_LAYOUT` key placed through `menuRect`, no literal `1600`, no `bounds_pct`, no bracketed
placeholder, no "phase 6 replaces" or "phase 3" residue, exactly one
`useSyncExternalStore(subscribe, snapshot, snapshot)` triple, `JACKETS` and `settings.mascot` both
referenced, the stamp sourced from `ICONS` and never from a `Text` word alone, and `router.replace
('/rewards')` present with `router.push` absent.

### 5. The Rewards screen: the animated XP bar, the credited coins, and live mission rows

Add `/rewards` as the wireframe's card, reading the reward the run already paid.

**Files:** lyra/app/rewards.tsx, lyra/src/ui/rewardsScreen.test.ts, lyra/src/ui/theme.ts, lyra/docs/wireframe-mapping.md, lyra/src/ui/wireframeMapping.test.ts
**Tier:** none
**Depends-on:** 4

Fourteen rects, all from `REWARDS_LAYOUT`:

- `levelProgressBar` is the track, filled to `xpBarStages(reward)`'s fractions; each stage is one
  Reanimated `withTiming` at `motion.xpFillMs` chained on the previous stage's completion. The bar's
  *value* is `reward.ts`'s; the screen starts an animation and never computes a fraction.
  `levelGainLabel` prints `formatXpGain(reward)`, `levelValue` prints `formatLevelLabel(profile)` from
  the live snapshot, so a level-up shows the new level while the bar is still filling.
- `coinPanel` draws `coinIcon` (`ICONS.coin`), `coinsEarned` (`Coins + {formatScore(coinsFromRun +
  coinsFromMissions)}`) and `coinsOwned` (`Owned:` on one line and `formatScore(profile.coins)` on the
  next, as the spec's `line_break` says). `formatScore` is the app's one separator, so this number and
  the Shop's `CurrencyPill` cannot print differently.
- `missionsPanel` / `missionsTitle` / `missionRows`: three rows from `snapshot().missions`, a drawn tick
  for a complete one (a local Skia path — `GLYPH_NAMES` has no tick and widening it for one caller is
  the wrong trade), the mission's own label, and a `(progress/target)` caption on incomplete rows
  because `03_rewards_screen.json`'s third row draws one — with the numbers from `MissionState`, never
  the literal `2/4`. A mission in `reward.missionsCompleted` is drawn as just-completed.
- `shopButton` → `router.push('/shop')`; `homeShortcut` → `router.replace('/home')`;
  `songSelectShortcut` → `router.replace('/select')`. The two shortcuts replace rather than push so
  Back cannot return to a Rewards card for a run two screens ago.
- A cold entry (`reward() === null`, or `result() === null`) renders the same named refusal pattern
  Results uses, with `to Song Select` as its way out — a Rewards screen showing `+0` for a run that
  never happened is the lie the Results refusal already refuses to tell.

`theme.ts` gains `motion.xpFillMs` (its one caller is this screen, which is that file's own rule).
`wireframe-mapping.md` gains its **tenth** row and section; `wireframeMapping.test.ts` moves 8 → 10 and
gains both entries; and the same commit appends this phase's cross-cutting notes to the document (the
silence on both screens is phase 9's, the five judgement rows versus the sketch's four, the
`(progress/target)` caption, and the reward slot's session scope) and extends that test's needle list
with them. `rewardsScreen.test.ts` mirrors milestone 4's scan: fourteen keys placed, the bar driven by
`xpBarStages` and not by a local division, both coin figures through `formatScore`, the three mission
rows from the snapshot, exactly one store read plus one `reward()` read, and no audio owner.

### 6. Persistence: the save file, the storage adapter, and hydration on launch

Make the profile survive a restart, behind one interface and one versioned format.

**Files:** lyra/package.json, lyra/src/persistence/storage.ts, lyra/src/persistence/save.ts, lyra/src/persistence/save.test.ts, lyra/src/persistence/AsyncStorageAdapter.ts, lyra/src/persistence/SaveHost.tsx, lyra/app/_layout.tsx, lyra/src/state/store.ts, lyra/src/state/store.test.ts, lyra/src/state/missions.ts, lyra/src/state/missions.test.ts
**Tier:** none
**Depends-on:** 3

1. `package.json` gains `"@react-native-async-storage/async-storage": "2.2.0"` and `npm install` runs;
   `npm run deps:check` must pass, which is the check that Expo Go's bundled version is what was pinned.
2. `storage.ts` — the `KeyValueStore` interface and `createMemoryStore()`, so every policy below is
   Node-testable.
3. `save.ts` — `SAVE_KEY`, `serializeSave`, `parseSave` with its five named refusal reasons,
   `migrate` (v1 → v2, filling `missionsDay`), and `createSaveSession({storage, store, now, delayMs})`
   exposing `load()`, `schedule(save)`, `flush()`, and the **no-write-before-load** rule as an assertion
   in code and in a test.
4. `store.ts` — `hydrateFrom(save)` rebuilds a frozen snapshot and notifies once; `SaveData` gains
   `missionsDay`; `SAVE_SCHEMA_VERSION` becomes 2; the header's "no AsyncStorage" paragraph is rewritten
   to say where persistence now lives and why it is not in this directory.
5. `missions.ts` — `dayKeyOf(date)` and `rollOverMissions(missions, previousDay, today)` (decision 8),
   applied by `hydrateFrom` and by `completeRun`. The header's `(2/4)` paragraph is corrected here too,
   since it is the same file and the same reading.
6. `AsyncStorageAdapter.ts` imports the dependency and nothing else; `SaveHost.tsx` wires load →
   subscribe → schedule, and flushes on unmount. `app/_layout.tsx` mounts it once, before the `<Stack>`.

Tests in `save.test.ts`: a round trip loses nothing (the deep-equal of a `{profile, settings, missions,
missionsDay}` through `serialize → parse`); each of the five refusal reasons is produced from a real
input (a truncated string, `"[]"`, `{"saveSchemaVersion": 99}`, a missing `missions`); a v1 save
migrates with today's day key and its coins intact; the session **does not write before `load()`** even
when the store notifies; writes coalesce (ten schedules inside the delay → one write of the last);
`flush()` writes immediately; and a failed `setItem` is swallowed to a warn rather than thrown, because
a storage error on the launch path must not take the app down.

`store.test.ts` changes: the schema assertion moves to 2; `hydrateFrom` is tested for "replaces
everything and notifies once", "the hydrated snapshot is frozen", and "identical values still notify
once" (the reset's reasoning). The file's **no-storage-in-`src/state`** test stays exactly as it is and
still passes, because the adapter lives in `src/persistence/` — only its comment changes, to say the
claim survived phase 7 and how.

### 7. Durability: the flush, the corrupt save, the wipe, and the documented restart

Prove the save survives the app's lifecycle rather than the happy path, and write down how to check it
on the phone.

**Files:** lyra/src/persistence/SaveHost.tsx, lyra/src/persistence/save.ts, lyra/src/persistence/save.test.ts, lyra/app/settings.tsx, lyra/docs/device-testing.md
**Tier:** none
**Depends-on:** 6

- **Flush points.** `SaveHost` flushes on `AppState` `background`/`inactive` and on unmount, in addition
  to the debounce, because a force-quit of Expo Go is exactly when a pending 400 ms write is lost. The
  AppState listener is added only after `load()` resolved, so it cannot flush first-launch state over a
  real save.
- **The corrupt save.** `parseSave`'s refusal keeps first launch, warns, and **does not** immediately
  overwrite: a save this build cannot read is not a save this build should silently replace. The next
  player-initiated change overwrites it, and the test asserts both halves (no write on refusal; a
  later schedule writes).
- **The wipe.** Delete-account's `resetToFirstLaunch()` already notifies, so the writer stores
  first-launch state and the next launch shows first launch — the honest form of "a data wipe back to
  first-launch state" now that there is a file to wipe. `settingsScreen.test.ts`'s "`resetToFirstLaunch`
  appears exactly once" stays green because the screen's call site does not change.
- **Clear-cache must not wipe the save.** `app/settings.tsx`'s clear-cache touches
  `sessionStore.clear()` — derived run data — and this milestone asserts (in `save.test.ts` and in a
  source scan of the screen) that it never removes `SAVE_KEY`. Wiring the two together is the most
  plausible mistake here and it would delete a tester's purchases.
- **The script.** `docs/device-testing.md` gains a "Persistence across restarts" section: buy Pastel,
  equip it, set note speed to 12.0, play a song and note the coins/best, force-quit Expo Go, relaunch,
  and check that coins, the best row on Home's sheet, the equipped skin in a new run, the note speed and
  the mission progress are all what they were; then run Delete account and confirm the relaunch is back
  at 10,123 / LV 21 / Default. Written as a list a tester can follow, in that file's existing style.

The milestone's gate is `npm test` (the new session and wipe cases) plus that documented run on the
phone. Nothing here is provable by `typecheck`, which is why the script is a deliverable rather than a
footnote.

## Verification

**This project declares no check tiers.** There is no `.agent/checks.json` in this worktree, so
`run_checks` refuses every call and every milestone above is `**Tier:** none`. Each milestone's gate is
therefore a terminal command somebody has to choose to run. **Create `.agent/checks.json` with tiers for
`typecheck`, `test`, `deps:check` and `palette:check` before the build starts** and re-issue this plan
with real tiers; open question 5.

The headless gate, run at the end of every milestone (a milestone does not carry a red tree forward):

```bash
cd lyra && npm install            # once, milestone 1 — node_modules is absent
cd lyra && npm run typecheck      # tsc --noEmit, strict
cd lyra && npm test               # tsx --test "src/**/*.test.ts"
cd lyra && npm run palette:check  # exits 0 today; this phase must not disturb it
cd lyra && npm run deps:check     # milestone 6 onward, and after any dependency edit
cd lyra && npm run bundle:check   # once, at the end: every asset still resolves in a Metro bundle
cd lyra && npm run doc:check      # RED — phase 4's owed decision, not this phase's
```

`npm install` is a real prerequisite and not a formality: with `lyra/node_modules/` absent, tests fail
with `Cannot find module '@/assets/types'` and nothing typechecks, because `expo/tsconfig.base` supplies
the `baseUrl` the `@/*` alias resolves against.

**`npm run doc:check` is red at the start of this phase and stays red** — `docs/gameplay-tuning.md` §9's
rung, phase 4's owed device decision. It is listed so the build turn does not read it as this phase's
failure and does not "fix" it by editing a tuning document.

| Milestone | What the gate proves |
|---|---|
| 1 | `menuLayout.test.ts` green with both new tables; the counts are 117 on both sides; a `levelGainLabel.y` perturbed from 18 to 18.1 is refused naming the key and both values; deleting `missionRows` from the rewards table is refused as an omission naming the element. |
| 2 | `reward.test.ts` pins coins monotone across SS→F, both awards zero for a failed run, `applyXp` at the four crossing cases, `xpBarStages` for no level-up / one level / one level landing exactly on the boundary / two levels, and `formatXpGain` printing `+0` for a failure. |
| 3 | `store.test.ts` shows one notify per completed run, coins equal to `before + run + missions`, a repeat `completeRun` with the same `finishedAtMs` paying nothing, the pre-ticked mission never paying, a flipping mission paying exactly 100, a best written by a clear and not overwritten by a worse one, and a failed run moving neither coins nor XP. `sessionStore.test.ts` shows the reward survives `clearRun()` and not `clear()`. |
| 4 | `resultsScreen.test.ts` green (every key placed, no literal canvas, no residue, stamps from `ICONS`, `JACKETS` and `settings.mascot` present, `replace('/rewards')`); on the phone the card shows real counts for a real run, the stamp is the run's, and toggling Mascot off and replaying swaps the character for the jacket. |
| 5 | `rewardsScreen.test.ts` green; on the phone the bar fills over ~1 s to the right fraction, `+N` matches the coins the balance grew by, the missions show real progress, and a second visit to Rewards shows the same numbers rather than paying again. |
| 6 | `save.test.ts` round trip, five refusal reasons, v1→v2 migration, no-write-before-load, coalescing and flush; `npm run deps:check` passes at `2.2.0`; nothing in `src/state/` imports a storage API (that test is unchanged and still green). |
| 7 | `save.test.ts` shows a refused save is not overwritten until the player changes something, the AppState flush writes synchronously, and clear-cache never removes `SAVE_KEY`; the documented restart script passes on the phone, and Delete account leaves the app at first launch after a relaunch. |

**On-device pass conditions** — the phase's real gate, on the iPhone in Expo Go, landscape:

| Check | Pass condition, observed on the phone |
|---|---|
| The loop closes | Start → Home → Song Select → a song → Results → Rewards → Song Select, and again via Rewards → Home, with no dead end and no route typed into a URL bar |
| Results is the run's | Every count matches the run, the five sum to the note count, the grade letter is the one the accuracy earns, the stamp is the strongest claim that applies, and a health-bar failure shows FAILED |
| The Mascot setting reaches Results | Mascot on → the equipped partner (thumbs-up for the mascot); Mascot off → the song's jacket, cover-cropped, in the same rect |
| Rewards is credited, once | The balance grew by exactly `Coins + N` before Rewards was opened; leaving and re-entering Rewards changes nothing; killing the app on Rewards and relaunching keeps the coins |
| Missions are real | A clear moves "Clear 2 songs"; a run's notes move "Hit 1,000 notes"; the paid-out mission shows a tick and its caption stops moving |
| State survives a restart | Coins, purchases, the equipped skin and partner, note speed, volumes and mission progress are all identical after a force-quit and relaunch; a new run draws the equipped skin |
| Delete wipes | Three confirmations, then a relaunch shows 10,123 coins, LV 21, Default equipped, the sketch's one ticked mission |
| No placeholder, no residue | No `[NAME]`-style text, no "phase 6 replaces", no "coming soon" on either new screen |

## Risks and edge cases

1. **A writer that starts before it has read destroys the save.** `SaveHost` subscribes to the store to
   know when to write; if it subscribes before `load()` resolves, the first notification (the rollover,
   or a setting change in the first frames) writes first-launch state over a real save. This is the
   single most damaging bug available in this phase and it is silent. The mitigation is structural —
   `schedule` is a no-op until `load()` resolves, and `save.test.ts` drives the store to notify before
   `load()` and asserts zero writes — and the ordering is also why `SaveHost` must not be moved inside
   a route, where its mount order depends on navigation.

2. **Coins can be paid twice, in three different ways.** A second handoff (`recordResult` guards it), a
   re-render of a screen that awards in an effect (nothing awards in an effect), and a
   `completeRun` reached twice (`finishedAtMs` guards it). All three are cheap guards and all three are
   tested, because the failure is a wrong balance, not a crash: nothing else in the app would report it.

3. **The mission payout is the one place a double award can be written, and `advanceFrom` deliberately
   does not prevent it.** It clamps and it never un-completes, so it cannot pay twice *by itself* — but
   the caller that pays must read the flags before and after. `completeRun` does it in one function with
   one snapshot, and the test that a pre-ticked mission never pays is the case that would break if the
   payout were computed from `complete` instead of from the transition.

4. **Failed runs earn nothing, and a tester may read that as broken.** §3.5 gives no rule; this plan
   chooses zero coins and zero XP with no best written, on the grounds that a failed run has no score to
   be rewarded for. The Rewards screen therefore shows `+0` and the missions do not tick "Clear 2
   songs" — both correct and both looking like a bug if the copy is careless. The consequence is stated
   in the Rewards row's mapping section and is open question 2.

5. **The audit's hard-coded 94 will silently stop covering the new screens if it is not moved.** This is
   the risk the count exists for: with the tables added and the count left at 94, `auditScreen` runs for
   both new screens (it iterates `MENU_SCREENS`) and the *total* assertion passes on the old number only
   if the walker misses them — which it will not, so the test goes red in the honest direction. The real
   risk is the opposite edit: someone bumps the number and deletes the exhaustive walk. The audit's
   self-test section (perturb one rect, delete one key) is what keeps that from happening.

6. **`SAVE_SCHEMA_VERSION` moving to 2 turns a phase-6 assertion red, and that is intended.** The change
   must be a visible edit in `store.test.ts` with the reason in the diff, not a relaxed assertion. If it
   were left at 1 while the shape grew, `parseSave` would accept a v1 object as complete and hydrate a
   snapshot with `missionsDay: undefined` — which is precisely the migration question the version exists
   to force.

7. **A player Offset, a chart's offset and the row timeline already have one recorded hazard, and this
   phase must not add a second.** `resolveSong` throws when a note leaves the song, and `app/game.tsx`
   builds its row timeline from `song.offsetMs`. Nothing in this phase touches either; the risk is that
   a "fix the reward" change to `game.tsx`'s handoff effect accidentally reorders the effect's guards, so
   the two lines added there must go inside the existing `handoffRef`/`recordResult` structure and the
   file's header comment about "exactly once" must be updated to name the reward as well.

8. **The Results store alias is a real trap, and the store's header names it.** `@/state/store` and
   `@/game/sessionStore` both export `snapshot`; Results and Rewards both need a profile read *and* the
   run's card/reward. The alias is the prescribed resolution and the source-scan tests assert the
   `(subscribe, snapshot, snapshot)` triple, so a build turn that renames one store to dodge the alias
   will fail those tests — which is the right outcome, and the reason the tests assert the exact triple.

9. **The daily rollover can wipe a tester's progress mid-session.** `dayKeyOf` is a local date, so a
   device that crosses midnight mid-test rolls the missions over on the next run — correct behaviour and
   surprising during a usability session on Nov 5. `hydrateFrom` and `completeRun` are the only two call
   sites, both tested with fixed dates; if a session boundary matters, it is a note in
   `docs/device-testing.md`, not a clock change.

10. **`AsyncStorage` is a native module, and Expo Go is the only distribution channel.** The pin must be
    Expo's bundled `2.2.0` or the module fails to load at launch — `deps:check` catches the pin, but only
    if it runs. A dependency added without `npm install` leaves `node_modules` and the tests disagreeing
    about whether the module exists, so milestone 6 installs and runs `deps:check` in the same step.

11. **The reward slot is session-scoped, so a deep link to `/rewards` after a relaunch has no run.** Both
    new screens therefore need the refusal state, and it must be the page's own content rather than a
    blank card — the Results stand-in's `results-refusal` is the pattern to copy. A screen that drew
    `+0` would be indistinguishable from a run that paid nothing.

12. **Nothing in this phase is audible, and the stamp is the one place a tester will notice.** Decision
    10 keeps `SFX['stamp-hit']` unused until phase 9. The honest statement is in the mapping record's
    cross-cutting notes, so a reviewer reads it as a deferral rather than as a missing sound.

13. **`profile.bests` changes what Home shows, and Home's copy says it does not.** The "until then" note
    and its comment must go in milestone 3's commit. A build turn that writes bests and leaves the note
    ships a screen that tells the player its own rows are empty above four filled rows.

## Open questions that need a decision

1. **Are the award numbers acceptable** — 20 + 120 × accuracy + a stamp bonus for XP, and 60…10 coins by
   grade plus 5 for a full combo? They are the phase's only invented numbers in the economy, they are
   named in one module, and the wireframe's `+125` / `+ 10` are the anchor. Answering "yes" makes them
   final; answering with other figures is a one-file change.

2. **Should a failed run earn anything** — coins, XP, or a best? This plan says no to all three (risk 4).
   The alternative — pro-rata coins for a failure — would make the Rewards card look alive after a bad
   run at the cost of a rule nobody can check against a document.

3. **Does "daily missions" mean a daily reset in this phase?** Decision 8 implements one (a local-date
   key, rolled over on load and on completion) because the screen's own title says "Daily". Saying no
   removes three constants, one function and one save field, and nothing else in the plan moves.

4. **Is the `(progress/target)` caption right?** The Rewards spec's third mission row draws `(2/4)`;
   this plan renders a real caption on every incomplete row. The alternative is the caption on the third
   row only, which is what the sketch literally shows and which would be arbitrary once the three
   missions are the player's own.

5. **Should `.agent/checks.json` be created before the build?** With no tiers, every milestone here is
   `Tier: none` and the strongest artifacts — the layout audit, the reward parity tests, the save
   session's ordering test — are tests nobody is forced to run. Tiers for `typecheck`, `test` and
   `deps:check` would make each milestone's gate real.

6. **Should menu music play on `/results` and `/rewards`?** Both are silent today: `/results` by an
   existing assertion, `/rewards` because the allowlist has never heard of it. This plan keeps both
   silent and leaves the sound design to phase 9; the alternative is adding `/rewards` to
   `MENU_BGM_ROUTES` now, which is a one-line change and a test edit.
