/**
 * Every menu screen's wireframe `bounds_pct`, transcribed once — phase 6, milestone 1; extended by
 * phase 7, milestone 1 with the two post-song screens.
 *
 * `project-description.md`'s phase 6 requires the seven menu screens "to the wireframe `bounds_pct`
 * layouts", and phase 7 requires Results and Rewards at the same fidelity. This module is where that
 * requirement becomes a table, and `menuLayout.test.ts` is what makes it a claim a machine checks
 * rather than a claim someone eyeballed. **All 113 element-level rects across the nine files** plus
 * the four `layout.*` group rects are here — 117 keys.
 *
 * # The table holds wireframe-derived rects only, and the rule that keeps it that way
 *
 * Each key below is a rect a wireframe file actually contains. Anything phase 6 *invents* — a
 * toast's position, the Customization partner row's third card, the carousel's off-screen row
 * offsets — belongs to the screen that draws it and appears in `lyra/docs/wireframe-mapping.md` as
 * a deviation. Without that rule, five later milestones would edit one table and the audit would
 * lose its meaning: "this number is in the wireframe" would stop being true of every row.
 *
 * # How a key is derived, and why it is mechanical
 *
 * The key is the spec element's own `id`, camelCased, plus a fixed suffix vocabulary for a rect the
 * spec nests inside that element:
 *
 * | Spec field                          | Key                        |
 * |-------------------------------------|----------------------------|
 * | `elements[].bounds_pct`             | `<camel(id)>`              |
 * | `elements[].value_box_bounds_pct`   | `<camel(id)>ValueBox`      |
 * | `elements[].stepper.increment`      | `<camel(id)>Increment`     |
 * | `elements[].stepper.decrement`      | `<camel(id)>Decrement`     |
 * | `elements[].track_bounds_pct`       | `<camel(id)>Track`         |
 * | `elements[].scale_labels[i]`        | `<camel(id)>ScaleLabel<i>` |
 * | `elements[].items[].bounds_pct`     | `<camel(item.id)>`         |
 * | `layout.<stem>_bounds_pct` (unique) | `<camel(stem)>Group`       |
 *
 * **Mechanical on purpose.** The audit's completeness direction walks the *spec's* elements, and it
 * can only do that if it can derive the key a given spec rect must occupy without a hand-written
 * mapping that could agree with the table while both were wrong. So the derivation is one rule, and
 * `menuLayout.test.ts` re-implements it from the spec ids — a second, independent derivation of the
 * same rule is exactly what makes the comparison meaningful.
 *
 * The visible cost is `noteSpeedRowValueBox` where the phase-6 plan's prose wrote
 * `noteSpeedValueBox`. The mechanical form is the one that removes a mapping; the prose's form was
 * illustrative, and this is recorded as a deviation rather than half-honoured.
 *
 * # The four `layout.*_bounds_pct` rects that are *not* here
 *
 * Thirteen of the seventeen `layout.*_bounds_pct` rects of the seven phase-6 specs are character-identical
 * to an element's own `bounds_pct` (Start's card, Home's card, Song Select's card, both Shop cards, the
 * modal, both Settings cards, the Skins grid, the Partner grid and both `scroll_hint`s), and Results and
 * Rewards each add one more such restatement — fifteen of nineteen. Transcribing those
 * would give the same rectangle two keys and two chances to drift, so the table keeps **one owner**
 * and the audit asserts the duplication as a property of the spec instead — direction (d) of
 * `menuLayout.test.ts`. Only the four group rects below are genuinely new information, and that stays
 * four after Results and Rewards: both of their `layout` blocks are the card over again.
 *
 * # Why this module is safe to load outside the bundler
 *
 * It imports `Pct` as a **type** and two pure functions from `@/game/geometry`, whose runtime graph
 * is `@/design/canvas` and (transitively) nothing else — no React, no React Native, no `require()`
 * of an asset. That is the same constraint `songPalette.ts` documents, for the same reason:
 * `menuLayout.test.ts` runs under `tsx --test` in Node.
 */

import { canvasRectToStage, pctRectToCanvas, type Pct } from '@/game/geometry';
import type { Size } from '@/game/geometry';

/* -------------------------------------------------------------------------- */
/* The nine screens                                                           */
/* -------------------------------------------------------------------------- */

/**
 * The nine screens with a wireframe spec: phase 6's seven menu screens in the plan's order, then the
 * two post-song screens phase 7 adds. The ids are local names for the screens, not wireframe ids —
 * `06_start_screen.json`'s `wireframe_id` is `start_screen`, and the mapping from
 * this union to a spec file lives in `MENU_SCREENS` below so no test or screen has to restate it.
 */
export type MenuScreenId =
  | 'start'
  | 'home'
  | 'select'
  | 'shop'
  | 'skinDetail'
  | 'settings'
  | 'customization'
  | 'results'
  | 'rewards';

/** What every table is: a key per wireframe rect, in percentage-of-canvas units. */
export type MenuLayout = Readonly<Record<string, Pct>>;

/**
 * `06_start_screen.json` — four rects.
 *
 * The splash card, the hamburger, the logo cloud and the prompt. The spec's
 * `layout.screen_card_bounds_pct` is the card's own `bounds_pct` repeated, so the card has one key
 * (`screenCard`) and the audit proves the repetition.
 */
export const START_LAYOUT = {
  screenCard: { x: 18, y: 17, w: 58, h: 62 },
  settingsMenuButton: { x: 70, y: 19, w: 4, h: 5 },
  logoCloud: { x: 27, y: 32, w: 38, h: 27 },
  tapToStart: { x: 30, y: 68, w: 32, h: 5 },
} as const satisfies Record<string, Pct>;

/**
 * `05_home_menu.json` — ten element rects plus two group rects.
 *
 * `leftMenuGroup` and `rightMascotGroup` are the only genuinely new information in this spec's
 * `layout` block: the other layout rect is the card. The mascot and pet keep their own keys because
 * milestone 6 draws them from these boxes, not from the groups.
 */
export const HOME_LAYOUT = {
  screenCard: { x: 11, y: 18, w: 62, h: 66 },
  rhythmGameButton: { x: 13, y: 23, w: 24, h: 8 },
  customizationButton: { x: 13, y: 33, w: 24, h: 8 },
  profileButton: { x: 13, y: 45, w: 11, h: 7 },
  settingsButton: { x: 26, y: 48, w: 11, h: 6 },
  shopButton: { x: 13, y: 54, w: 11, h: 6 },
  menuDivider: { x: 37, y: 18, w: 10, h: 64 },
  mascot: { x: 47, y: 22, w: 24, h: 53 },
  mascotPet: { x: 48, y: 68, w: 24, h: 12 },
  returnToStart: { x: 12, y: 76, w: 4, h: 5 },
  leftMenuGroup: { x: 13, y: 23, w: 24, h: 52 },
  rightMascotGroup: { x: 38, y: 20, w: 34, h: 62 },
} as const satisfies Record<string, Pct>;

/**
 * `04_song_select.json` — ten element rects plus two group rects.
 *
 * The four `song_list.rows[]` carry **no** `bounds_pct`: their fan and recession are the carousel's
 * own geometry (milestone 7's job, recorded in `wireframe-mapping.md`), so there is nothing to
 * transcribe and nothing to exempt. The same is true of `available_difficulty_dots.items[]` and
 * `difficulty_selector.items[]`. `songList` is the list's container box, which the spec does state.
 *
 * The chevron outside `difficulty_selector`'s left edge is not a rect in the spec — it is a drawn
 * affordance at the container's edge and belongs to the screen.
 */
export const SELECT_LAYOUT = {
  screenCard: { x: 9, y: 12, w: 69, h: 55 },
  homeButton: { x: 72, y: 13, w: 4, h: 6 },
  djDiskEdge: { x: 10, y: 27, w: 6, h: 26 },
  songList: { x: 14, y: 19, w: 31, h: 42 },
  previewJacket: { x: 53, y: 20, w: 16, h: 21 },
  previewSongName: { x: 53, y: 42, w: 16, h: 3 },
  previewArtist: { x: 53, y: 45, w: 16, h: 3 },
  availableDifficultyDots: { x: 53, y: 49, w: 16, h: 4 },
  beginButton: { x: 55, y: 55, w: 12, h: 5 },
  difficultySelector: { x: 81, y: 47, w: 15, h: 6 },
  leftCarouselGroup: { x: 11, y: 18, w: 36, h: 44 },
  rightPreviewGroup: { x: 49, y: 18, w: 27, h: 45 },
} as const satisfies Record<string, Pct>;

/**
 * `07_shop.json` — ten rects, both cards and the three gesture/icons that live beside them.
 *
 * `scrollDownHint` (`{48, 22, 8, 16}`) and `scrollIcon` (`{52, 84, 4, 5}`) are transcribed rather
 * than exempted: the Shop screen draws both, and an exemption list that exists to avoid drawing
 * something is the wrong list. The two `currency_*` boxes are separate rects in the spec at
 * different `y`, so they stay separate keys — the balance is drawn twice on a scrolling screen.
 *
 * `skinsViewGroup` and `partnerViewGroup` are **not** keys: each equals its card's own rect exactly.
 * The audit asserts that rather than feeding the table a second copy.
 */
export const SHOP_LAYOUT = {
  shopCardSkins: { x: 10, y: 10, w: 47, h: 40 },
  skinsTab: { x: 13, y: 10, w: 12, h: 7 },
  currencySkins: { x: 44, y: 11, w: 11, h: 5 },
  skinsGrid: { x: 13, y: 19, w: 41, h: 24 },
  scrollDownHint: { x: 48, y: 22, w: 8, h: 16 },
  shopCardPartner: { x: 10, y: 52, w: 47, h: 40 },
  partnerTab: { x: 13, y: 52, w: 13, h: 7 },
  currencyPartner: { x: 44, y: 53, w: 11, h: 5 },
  partnersGrid: { x: 13, y: 61, w: 33, h: 25 },
  scrollIcon: { x: 52, y: 84, w: 4, h: 5 },
} as const satisfies Record<string, Pct>;

/**
 * `08_skin_detail_popup.json` — seven rects.
 *
 * `previewButton` sits inside the modal's own box in both axes (`47 + 3 < 31 + 20`, `43 + 4 < 17 +
 * 40`) but overlaps no other element's rect, so it is positioned from its own box rather than as an
 * inset child of `priceButton` or of the card.
 *
 * `modalGroup` is not a key: `layout.modal_bounds_pct` equals `modal_card`'s rect exactly.
 */
export const SKIN_DETAIL_LAYOUT = {
  modalCard: { x: 31, y: 17, w: 20, h: 40 },
  closeButton: { x: 48, y: 18, w: 2, h: 3 },
  previewImage: { x: 37, y: 20, w: 8, h: 11 },
  skinName: { x: 34, y: 32, w: 14, h: 4 },
  flavorText: { x: 34, y: 36, w: 14, h: 3 },
  priceButton: { x: 37, y: 41, w: 8, h: 5 },
  previewButton: { x: 47, y: 43, w: 3, h: 4 },
} as const satisfies Record<string, Pct>;

/**
 * `09_settings.json` — thirty-six rects, and the screen where a hand transcription is most likely
 * to err.
 *
 * Three things here are transcribed exactly as the file has them and must not be "tidied":
 *
 * 1. **The stepper buttons are not symmetric about their row.** `note_speed_row` is at `y: 22`,
 *    its increment at `y: 21.5` and its decrement at `y: 24.3`; `offset_row` is at `y: 28` with
 *    `27.5` / `30.3`; `background_brightness_row` at `y: 34` with `33.5` / `36.3`. The increment
 *    sits 0.5 % above the row's top and the decrement 0.3 % below its vertical middle. The pair is
 *    **not** mirrored and normalising it would be a layout change, not a transcription.
 * 2. **`background_brightness_row`'s value box is not on its row's top edge** (`34.5` against the
 *    row's `34`), while the other three rows' value boxes are. That is the file.
 * 3. **`mascot_row` is narrower than the other rows** (`w: 30`, value box at `x: 43, w: 8`), because
 *    the App Settings card's rows do not carry steppers.
 *
 * The two slider rows carry a track and three scale labels each. The labels are transcribed, not
 * computed: `bgmVolumeRowScaleLabel1` is at `x: 57`, which is **not** the geometric midpoint of
 * `0…100` (`58`), and it is the label for `75` — the value the track's knob sits at. Milestone 11
 * places them from these rects for that reason.
 *
 * `gameSettingsGroup`, `appSettingsGroup` and a group for `scroll_hint` are not keys: all three
 * `layout.*_bounds_pct` rects repeat an element's own rect.
 */
export const SETTINGS_LAYOUT = {
  gameSettingsCard: { x: 24, y: 10, w: 52, h: 36 },
  settingsTab: { x: 26, y: 10, w: 14, h: 6 },
  gameSettingsClose: { x: 71, y: 12, w: 3, h: 4 },
  gameSettingsHeading: { x: 28, y: 17, w: 22, h: 4 },
  noteSpeedRow: { x: 28, y: 22, w: 43, h: 5 },
  noteSpeedRowValueBox: { x: 48, y: 22, w: 10, h: 5 },
  noteSpeedRowIncrement: { x: 59, y: 21.5, w: 6, h: 2.3 },
  noteSpeedRowDecrement: { x: 59, y: 24.3, w: 6, h: 2.3 },
  offsetRow: { x: 28, y: 28, w: 43, h: 5 },
  offsetRowValueBox: { x: 48, y: 28, w: 10, h: 5 },
  offsetRowIncrement: { x: 59, y: 27.5, w: 6, h: 2.3 },
  offsetRowDecrement: { x: 59, y: 30.3, w: 6, h: 2.3 },
  backgroundBrightnessRow: { x: 28, y: 34, w: 43, h: 6 },
  backgroundBrightnessRowValueBox: { x: 48, y: 34.5, w: 10, h: 5 },
  backgroundBrightnessRowIncrement: { x: 59, y: 33.5, w: 6, h: 2.3 },
  backgroundBrightnessRowDecrement: { x: 59, y: 36.3, w: 6, h: 2.3 },
  tapSoundsRow: { x: 28, y: 40.5, w: 43, h: 4.5 },
  tapSoundsRowValueBox: { x: 48, y: 40.5, w: 10, h: 4.5 },
  scrollHint: { x: 77, y: 43, w: 9, h: 10 },
  appSettingsCard: { x: 24, y: 52, w: 52, h: 38 },
  appSettingsClose: { x: 71, y: 54, w: 3, h: 4 },
  appSettingsHeading: { x: 28, y: 56.5, w: 22, h: 4 },
  mascotRow: { x: 28, y: 61.5, w: 30, h: 4.5 },
  mascotRowValueBox: { x: 43, y: 61.5, w: 8, h: 4.5 },
  bgmVolumeRow: { x: 28, y: 67, w: 40, h: 5 },
  bgmVolumeRowTrack: { x: 48, y: 68.5, w: 20, h: 2 },
  bgmVolumeRowScaleLabel0: { x: 48, y: 65.8, w: 3, h: 2.5 },
  bgmVolumeRowScaleLabel1: { x: 57, y: 65.8, w: 4, h: 2.5 },
  bgmVolumeRowScaleLabel2: { x: 64.5, y: 65.8, w: 5, h: 2.5 },
  sfxVolumeRow: { x: 28, y: 73, w: 40, h: 5 },
  sfxVolumeRowTrack: { x: 48, y: 74.5, w: 20, h: 2 },
  sfxVolumeRowScaleLabel0: { x: 48, y: 71.8, w: 3, h: 2.5 },
  sfxVolumeRowScaleLabel1: { x: 57, y: 71.8, w: 4, h: 2.5 },
  sfxVolumeRowScaleLabel2: { x: 64.5, y: 71.8, w: 5, h: 2.5 },
  profileSettingsLabel: { x: 28, y: 79.5, w: 24, h: 4 },
  deleteAccountButton: { x: 28, y: 84, w: 21, h: 5 },
} as const satisfies Record<string, Pct>;

/**
 * `10_customization_menu.json` — thirteen rects: the card, both tabs, the `to Shop` button, both
 * grids, the four skin cards, the two partner cards and the scroll hint.
 *
 * The item cards carry their own `bounds_pct` in the spec, which is why they are keys here rather
 * than being derived by dividing their grid: `skinDefault` at `{17.5, 19.5, 9.5, 22}` is inset
 * 0.5 % from `skinsGrid`'s corner and 22 % tall against the grid's 23 %, and a divisor would have to
 * guess both.
 *
 * `skinsGridGroup`, `partnerGridGroup` and a group for the card and the scroll hint are not keys:
 * all four `layout.*_bounds_pct` rects repeat an element's own rect.
 */
export const CUSTOMIZATION_LAYOUT = {
  screenCard: { x: 14, y: 10, w: 58, h: 74 },
  skinsTab: { x: 16, y: 10, w: 15, h: 7 },
  toShopButton: { x: 55, y: 11.5, w: 11, h: 4.5 },
  skinsGrid: { x: 17, y: 19, w: 46, h: 23 },
  skinDefault: { x: 17.5, y: 19.5, w: 9.5, h: 22 },
  skinPrimary: { x: 29.5, y: 19.5, w: 9.5, h: 22 },
  skinPastelLocked: { x: 41.5, y: 19.5, w: 9.5, h: 22 },
  skinTropicalLocked: { x: 53.5, y: 19.5, w: 9.5, h: 22 },
  scrollHint: { x: 74, y: 30, w: 8, h: 12 },
  partnerTab: { x: 16, y: 47, w: 15, h: 6 },
  partnerGrid: { x: 17, y: 55, w: 25, h: 18 },
  partnerOne: { x: 17.5, y: 55.5, w: 10.5, h: 17 },
  partnerTwoLocked: { x: 30, y: 55.5, w: 10.5, h: 17 },
} as const satisfies Record<string, Pct>;

/**
 * `02_results_screen.json` — nine rects, and the first table added after phase 6 closed.
 *
 * The eight `stats_block.rows[]` have **no** `bounds_pct`: they are drawn as rows inside the block's
 * rect, so the walker in `menuLayout.test.ts#expectedRects` never reaches them and there is nothing
 * to transcribe and nothing to exempt. `stats_block` itself is the container box, which the spec does
 * state, so it is a key.
 *
 * No `resultsCardGroup`: `layout.card_bounds_pct` is character-identical to `results_card`'s own
 * rect, which is the audit's direction (d) — one owner, and the audit proves the repetition.
 */
export const RESULTS_LAYOUT = {
  resultsCard: { x: 13, y: 15, w: 56, h: 66 },
  resultsTitle: { x: 30, y: 15, w: 18, h: 6 },
  statsBlock: { x: 16, y: 24, w: 31, h: 43 },
  gradeValue: { x: 17, y: 58, w: 18, h: 6 },
  clearStamp: { x: 31, y: 57, w: 8, h: 9 },
  mascot: { x: 47, y: 24, w: 19, h: 40 },
  mascotSpeechBubble: { x: 53, y: 52, w: 13, h: 11 },
  nextArrow: { x: 57, y: 66, w: 7, h: 8 },
  dividerLine: { x: 45, y: 19, w: 1, h: 58 },
} as const satisfies Record<string, Pct>;

/**
 * `03_rewards_screen.json` — fourteen rects.
 *
 * The three `mission_rows.rows[]` carry no `bounds_pct`, for `stats_block`'s reason: they are drawn
 * inside the block. `layout.card_bounds_pct` repeats `rewards_card`'s own rect, so again no group key.
 *
 * **`mascot` and `shopButton` deliberately repeat keys that exist in other tables.** Both are also
 * keys in `HOME_LAYOUT`, and `screenCard` recurs in four tables. That is not a collision:
 * directions (a)–(c) of the audit compare **one screen's table against one spec file**, so two
 * screens may each own a key of the same name and both be proved. Deduplicating across tables would
 * have to pick one screen's rectangle for both and would silently break the other — if a future
 * screen's `mascot` really is Home's mascot, that belongs in the screen's component, not here.
 *
 * `levelGainLabel` (`{67,18,8,5}`) and `levelValue` (`{67,28,10,5}`) are the same column five points
 * apart with different widths, and `coinsEarned` (`{29,41,11,4}`) / `coinsOwned` (`{26,48,15,6}`) are
 * the pair whose `x` and `y` a transcriber could plausibly swap: those are the two slips
 * `menuLayout.test.ts`'s Rewards self-tests target.
 */
export const REWARDS_LAYOUT = {
  rewardsCard: { x: 12, y: 14, w: 76, h: 70 },
  levelProgressBar: { x: 25, y: 22, w: 48, h: 7 },
  levelGainLabel: { x: 67, y: 18, w: 8, h: 5 },
  levelValue: { x: 67, y: 28, w: 10, h: 5 },
  coinPanel: { x: 24, y: 37, w: 18, h: 30 },
  coinIcon: { x: 26, y: 45, w: 3, h: 4 },
  coinsEarned: { x: 29, y: 41, w: 11, h: 4 },
  coinsOwned: { x: 26, y: 48, w: 15, h: 6 },
  shopButton: { x: 27, y: 57, w: 11, h: 6 },
  missionsPanel: { x: 47, y: 37, w: 33, h: 30 },
  missionsTitle: { x: 50, y: 38, w: 17, h: 4 },
  missionRows: { x: 50, y: 44, w: 27, h: 20 },
  homeShortcut: { x: 14, y: 78, w: 18, h: 6 },
  songSelectShortcut: { x: 64, y: 78, w: 22, h: 6 },
} as const satisfies Record<string, Pct>;

/* -------------------------------------------------------------------------- */
/* The registry, and the exemption lists                                      */
/* -------------------------------------------------------------------------- */

/**
 * Which spec file each screen's table is proved against.
 *
 * One owner for the screen → file mapping, so `menuLayout.test.ts` iterates rather than restating
 * nine filenames, and a screen added to `MenuScreenId` fails to compile until its spec is named.
 *
 * The path is `../../../wireframes/…` **from this file** and is resolved by the test against
 * `import.meta.url`, not against the process's cwd: `lyra/src/ui/` → `lyra/src/` → `lyra/` →
 * the repository root, where `wireframes/` lives. (The phase-6 plan's prose says `../wireframes/`,
 * which would be `lyra/src/wireframes/`; the repository disagrees with the prose and the file wins.)
 */
export const MENU_SCREENS: Readonly<
  Record<MenuScreenId, { readonly specFile: string; readonly layout: MenuLayout }>
> = {
  start: { specFile: '06_start_screen.json', layout: START_LAYOUT },
  home: { specFile: '05_home_menu.json', layout: HOME_LAYOUT },
  select: { specFile: '04_song_select.json', layout: SELECT_LAYOUT },
  shop: { specFile: '07_shop.json', layout: SHOP_LAYOUT },
  skinDetail: { specFile: '08_skin_detail_popup.json', layout: SKIN_DETAIL_LAYOUT },
  settings: { specFile: '09_settings.json', layout: SETTINGS_LAYOUT },
  customization: { specFile: '10_customization_menu.json', layout: CUSTOMIZATION_LAYOUT },
  results: { specFile: '02_results_screen.json', layout: RESULTS_LAYOUT },
  rewards: { specFile: '03_rewards_screen.json', layout: REWARDS_LAYOUT },
};

/**
 * Rects a spec lays out that this table deliberately does **not** carry, with a one-line reason.
 *
 * All nine maps are **empty**, and that is the result of walking every spec rather than a
 * placeholder: all 113 element-level rects across the nine files are transcribable, including the
 * four gesture hints the plan's prose expected to exempt (`07_shop.json#scroll_down_hint`,
 * `07_shop.json#scroll_icon`, `09_settings.json#scroll_hint`, `10_customization_menu.json#scroll_hint`)
 * — they are things Shop, Settings and Customization actually draw, so exempting them would mean
 * placing four rects by hand. The plan's stated example, the carousel's four `rows[]`, does not
 * arise: those rows carry no `bounds_pct` at all, so the audit never sees them. The same holds for
 * `02_results_screen.json#stats_block.rows[]` and `03_rewards_screen.json#mission_rows.rows[]`.
 *
 * The map is kept, and its handling is proved in the test's self-test cases, because the first
 * genuine exemption a later milestone needs must land in a checked mechanism rather than in a
 * silently-skipped `if`.
 */
export const NOT_LAID_OUT: Readonly<Record<MenuScreenId, Readonly<Record<string, string>>>> = {
  start: {},
  home: {},
  select: {},
  shop: {},
  skinDetail: {},
  settings: {},
  customization: {},
  results: {},
  rewards: {},
};

/* -------------------------------------------------------------------------- */
/* One conversion, because nine screens would otherwise write it nine times   */
/* -------------------------------------------------------------------------- */

/** A converted rect, in the vocabulary React Native positions with. */
export type StageBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/**
 * A wireframe `bounds_pct` → a React Native absolute-position box, in stage px.
 *
 * The two conversions are `geometry.ts`'s own, in the order `Hud.tsx` performs them:
 * `pctRectToCanvas` applies the percentage to the canvas the screen is actually drawing on, then
 * `canvasRectToStage` scales design px to screen px. On a 16:10 menu stage `canvas` is
 * `{1600, 1000}`, but it is passed rather than assumed — that is the phase-4 lesson `HudProps.canvas`
 * records, and a menu that reached for the fixed 1600 would be one refactor away from the same bug.
 *
 * The `x`/`y` → `left`/`top` rename is the whole reason this function exists rather than callers
 * spreading a `Rect` into a style: a `Rect` typechecks as a style object, because `x` and `y` are
 * simply not style properties, and every box silently lands at the stage's top-left corner.
 *
 * It lives here rather than in `Hud.tsx` because `Hud.tsx`'s copy is private to gameplay and nine
 * menu screens would otherwise re-derive it. Gameplay is untouched.
 */
export function menuRect(pct: Pct, canvas: Size, scale: number): StageBox {
  const rect = canvasRectToStage(pctRectToCanvas(pct, canvas), scale);
  return { left: rect.x, top: rect.y, width: rect.width, height: rect.height };
}
