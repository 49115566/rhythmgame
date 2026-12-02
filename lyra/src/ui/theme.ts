import { Platform } from 'react-native';

/**
 * Design tokens for Lyra.
 *
 * Deliberately small: colours and type only. A spacing/radius/scale system is
 * phase-3+ shape, not phase-1 spike shape — adding one now would be inventing a
 * design system around four probe screens.
 *
 * Every value here is a system-font / plain-colour constant. The project ships
 * no custom fonts (phase 1 keeps to the platform's own faces), so `fonts` names
 * platform faces rather than font files.
 *
 * # Phase 6, milestone 1 added `neon`, `radii` and `space`, and nothing else
 *
 * The menus needed three token families the phase-1 block had no place for, and the whole
 * addition is **purely additive on purpose**: fourteen files import this module
 * (`Hud.tsx`, `DevOverlay.tsx`, four spike probes and seven routes), so moving a value in
 * `colors` would be a gameplay change wearing a menus commit. Nothing above or below moved;
 * `colors.background`, `colors.surface` and `colors.accent` are untouched.
 *
 * # The neon pass was made at milestone 12, and it too left `colors` alone
 *
 * Milestone 1 wrote that "the neon pass that re-tunes them is milestone 12's", and milestone 12
 * deliberately did **not** re-tune them. The pass is additive: `neon.bolt` and `neon.sweep`
 * name the two hues the menu kit already drew from artgen sources, and `motion` names the
 * durations and depths its three animations use. A bump to `colors.accent` would move the
 * gameplay HUD's and the diagnostics overlay's colour (`Hud.tsx`, `DevOverlay.tsx`,
 * `app/game.tsx`, `app/select.tsx` read it), and a bump to `surface`/`background` would move
 * `/pause` and every spike screen — all of them visible *during a run*, which makes that a
 * gameplay-visual decision and not a menus one. The menus' neon lift is carried by `neon`, by
 * the committed textures and by `motion`; `colors` stays the phase-1 gameplay palette.
 *
 * Each new family is here because a component in `@/ui/components` consumes it this
 * milestone. A token with no caller is how a design system starts to rot, so the `space`
 * scale is four steps, not eight, and the difficulty hues exist because Song Select's
 * medallions and the playfield's notes must agree.
 */

export const colors = {
  /** The design stage itself — §3.8's 1600×1000 canvas. */
  background: '#0B0B12',
  /**
   * Everything outside the stage. Deliberately darker than `background` so the
   * stage rectangle is visible as a rectangle rather than inferred by its
   * contents. §3.8: background art extends past the stage, UI stays inside.
   */
  letterbox: '#000000',
  /** Raised panel-ish fill, e.g. a readout block against `background`. */
  surface: '#15151F',
  /** Hairline border drawn around the stage edge. */
  stageBorder: 'rgba(242, 242, 247, 0.14)',
  textPrimary: '#F2F2F7',
  textSecondary: '#8E8E9A',
  accent: '#5EE0C0',
} as const;

export const type = {
  title: {
    fontSize: 28,
    letterSpacing: 1,
    color: colors.textPrimary,
  },
  label: {
    fontSize: 13,
    letterSpacing: 0.6,
    color: colors.textSecondary,
  },
  /**
   * For printed numbers. Monospace so window/inset digits line up in a column
   * and are easy to transcribe into the session report.
   */
  readout: {
    fontSize: 13,
    letterSpacing: 0.5,
    color: colors.textPrimary,
  },
} as const;

export const fonts = {
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }) as string,
} as const;

/* -------------------------------------------------------------------------- */
/* Neon surfaces — phase 6, milestone 1                                       */
/* -------------------------------------------------------------------------- */

/**
 * The neon layer the seven menu screens draw with.
 *
 * §3.6's surface is "neon anime": a dark stage, bright cyan-teal edges and each item's own
 * hue. These are *surfaces and glows*, not a second palette — `colors` still owns the
 * background, text and the gameplay accent, and nothing here restates one of those values.
 *
 * # `bolt` and `sweep` are the file's one exception to "every token has a caller"
 *
 * Their consumer is not a component: it is the two committed rasters `TEXTURES.divider` and
 * `TEXTURES.streak`, which `tools/artgen/icons.mjs` generates in these exact colours. No code
 * reads the values because a `tintColor` on either `Image` would flatten the texture's own
 * gradient to one hue, and that is a visual change only a phone can judge (phase-6 plan risk 11).
 * They exist so the hue the builds *do* draw is named in the app rather than only in `tools/`,
 * and so the gap `palette:check` leaves — it checks each song's `glow`/`wash` and not
 * `ICONS.ui` — is written down beside the values it does not cover.
 *
 * # `difficulty` is a mirror, and the mirror's risk is named
 *
 * The four accents are copied **verbatim** from `tools/artgen/palettes.mjs#DIFFICULTY`
 * (`easy #a66bff`, `normal #35e0d0`, `hard #ff8a3d`, `expert #ff2d78`, lowercase, as that
 * file writes them). The copy exists because `tools/` is a dependency-free Node ESM
 * package outside the Metro root and cannot be imported by the app — the same constraint
 * `songPalette.ts` documents for the per-song glow and wash.
 *
 * Unlike `songPalette.ts`, **`npm run palette:check` does not compare these today**: it
 * checks each song's `glow`/`wash` and nothing else. So a hue drifting here would be silent,
 * and the drift would be exactly the thing decision 1 of the phase-6 plan exists to prevent
 * — a medallion on Song Select and a note in play disagreeing about what "Hard" looks like.
 * That gap is recorded as an open follow-up rather than papered over with a comment that
 * claims a check it does not have.
 */
export const neon = {
  /** The primary edge/glow hue: pills, tabs, card outlines. Same family as `colors.accent`. */
  edge: '#5EE0C0',
  /** The dimmest lit edge — an inactive tab, a disabled card's border. */
  edgeDim: 'rgba(94, 224, 192, 0.34)',
  /** The bloom behind a lit element. `rgba` so it layers over a wash without hiding it. */
  glow: 'rgba(94, 224, 192, 0.22)',
  /** A destructive action's hue (Delete account). Warm, so it cannot read as primary. */
  danger: '#FF4D6D',
  /** A destructive action's bloom. */
  dangerGlow: 'rgba(255, 77, 109, 0.20)',
  /** A card's own fill, laid over the screen wash. Slightly lifted from `colors.surface`. */
  card: 'rgba(21, 21, 31, 0.82)',
  /** The scrim a modal draws over the screen behind it — `08_skin_detail_popup.json`'s "dimmed". */
  scrim: 'rgba(11, 11, 18, 0.72)',
  /** A raised track's unlit portion (a slider's remainder, a stepper's backing). */
  track: 'rgba(242, 242, 247, 0.16)',
  /**
   * The Home divider's bolt highlight — milestone 12.
   *
   * Copied from `tools/artgen/palettes.mjs#ICONS.ui.divider` (`#9dff3d`, lowercase as that file
   * writes it), which is the hue `TEXTURES.divider` is actually generated in. It is *not* a
   * second opinion: the committed PNG carries this colour, and before this token existed nothing
   * in the app named it — the divider read as "lime over a teal bolt" as an accident of two
   * artgen entries. Naming it is the neon pass's whole job on Home.
   *
   * The risk `difficulty`'s note gives applies here too: `npm run palette:check` checks each
   * song's `glow`/`wash` and **not** `ICONS.ui`, so a drift in this value would be silent. The
   * `Image` that draws the texture is left untinted on purpose — a `tintColor` flattens the
   * streak's own gradient to one hue, which is a visual change only a phone can judge — so this
   * token is the *reported* hue of the asset rather than a filter over it.
   */
  bolt: '#9dff3d',
  /**
   * The press light-sweep's hue, from `tools/artgen/palettes.mjs#ICONS.ui.streak` (`#35e0d0`).
   *
   * The same mirroring rule as `bolt`: the committed `TEXTURES.streak` is generated in this
   * colour and nothing in the app named it before this milestone. The sweep does **not** tint
   * the streak, for `bolt`'s reason; the token exists so the value has one place to be read
   * from when a screen wants the colour as a *drawing* value (a border, a glow) rather than as
   * a texture.
   */
  sweep: '#35e0d0',
  /**
   * The four difficulty accents, mirroring `tools/artgen/palettes.mjs#DIFFICULTY[*].accent`.
   * Keyed by `DifficultyId`, so a fifth difficulty tier is a `typecheck` failure rather than a
   * medallion drawn in an undefined colour.
   */
  difficulty: {
    easy: '#a66bff',
    normal: '#35e0d0',
    hard: '#ff8a3d',
    expert: '#ff2d78',
  },
} as const;

/**
 * Corner radii, in **design px** — multiply by `StageMetrics.scale` before handing one to a
 * React Native `borderRadius` or a Skia `r`.
 *
 * Every value but `pill` and `tab` is transcribed from a wireframe's own
 * `style.corner_radius_px`, with the source named, because that is the one radius claim the
 * wireframes actually make. They are transcribed by hand rather than audited by
 * `menuLayout.test.ts`: `theme.ts` imports `react-native` (for `Platform`), so a Node test
 * cannot load it, and the audit is about rects. Fourteen occurrences of the field exist across
 * the ten specs and resolve to six distinct numbers; the five this table carries are 14, 16, 22,
 * 24 and 26. The sixth, 12, is `01_gameplay_screen.json#playfield`'s, and it is deliberately not
 * here: gameplay's geometry is `gameplayLayout.ts`'s, not a menu card's.
 */
export const radii = {
  /** `06_start_screen.json#screen_card` — `corner_radius_px: 26`. */
  start: 26,
  /**
   * `03_rewards_screen.json#rewards_card` — `corner_radius_px: 26`.
   *
   * The same number as `start`, and a **separate key on purpose**: this file's rule is that every
   * value names its own source, and one key serving two specs would make a later edit to either
   * card's radius look safe when it moves the other card with it. The duplication is the source
   * being named twice, not two opinions about 26.
   */
  rewards: 26,
  /**
   * `05_home_menu.json#screen_card`, `04_song_select.json#screen_card`,
   * `07_shop.json#shop_card_skins` / `#shop_card_partner` and
   * `10_customization_menu.json#screen_card` — all `corner_radius_px: 24`. Five occurrences,
   * one value, which is what makes 24 the menu card default.
   */
  card: 24,
  /** `09_settings.json#game_settings_card` / `#app_settings_card` — `corner_radius_px: 22`. */
  settings: 22,
  /**
   * `03_rewards_screen.json#coin_panel` **and** `#missions_panel` — both `corner_radius_px: 14`.
   *
   * One token for two panels rather than one per panel: they are drawn side by side at `y: 37` and
   * the spec rounds them identically, so a divergence between them could only be a mistake.
   */
  panel: 14,
  /** `08_skin_detail_popup.json#modal_card` — `corner_radius_px: 16`. */
  modal: 16,
  /**
   * The pill buttons (`rhythm_game_button` "rounded pill", `begin_button` "oval / pill",
   * `tap_to_start`). Not a wireframe number: a pill is half its height, and the components
   * clamp to that themselves. This is the fallback for a caller that wants "fully rounded"
   * without measuring.
   */
  pill: 999,
  /**
   * A `SectionTab`'s leading corner. The wireframes draw the tab as a "flag/banner with
   * notched end" and give no radius, so this is a drawing choice recorded here rather than
   * in seven screens.
   */
  tab: 10,
} as const;

/**
 * The spacing scale, in design px — four steps, each with a caller this milestone.
 *
 * The wireframes give padding only as `padding_px` on two Home buttons (18) and as
 * per-element font sizes, so this is a **drawing choice**, not a transcription: the menu kit
 * is what needs it and nothing else does. Multiply by `StageMetrics.scale` like `radii`.
 */
export const space = {
  /** The gap between a value box and its stepper, and inside a pill's leading icon. */
  xs: 4,
  /** A row's internal padding, and the gap between two adjacent cards. */
  sm: 8,
  /** `05_home_menu.json#rhythm_game_button` / `#customization_button` — `padding_px: 18`. */
  md: 18,
  /** A card's inset from its own edge to its content. */
  lg: 24,
} as const;

/* -------------------------------------------------------------------------- */
/* Motion — phase 6, milestone 12; `stampMs` added in phase 7                  */
/* -------------------------------------------------------------------------- */

/**
 * The animations milestone 12 builds, plus the one phase 7 adds.
 *
 * Every value here has a caller, on `space`'s rule ("a token with no caller is how a design
 * system starts to rot"): `pressSink`/`pressScale`/`sweepMs` are `PillButton`'s,
 * `dividerSweepMs` is `HomeArtwork`'s in `app/home.tsx`, `heroMs` is `app/shop-item.tsx`'s,
 * `stampMs` is `app/results.tsx`'s, and `xpFillMs` is `app/rewards.tsx`'s — one `withTiming` per
 * bar stage. Route transitions are **not** here:
 * a stack's animation is a named option (`'slide_from_right'`, `'fade_from_bottom'`) that
 * `app/_layout.tsx` declares, and `animationDuration` is not honoured by iOS's native stack, so
 * a duration token for it would name a promise the platform does not keep.
 *
 * `pressSink` and `pressScale` are in **dp**, not design px, because they are applied by
 * Reanimated to a view whose box is already scaled by `StageMetrics.scale` — a 2 dp sink is a
 * thumb-sized movement on any stage, where a design-px one would vanish on a small phone. They
 * are small on purpose: this is the "raised" half of a press, not a travel animation.
 */
export const motion = {
  /** How far the pill's drawing sinks on press-in, in dp. The pressable itself does not move. */
  pressSink: 2,
  /** The pill's drawing scale at the deepest point of a press. */
  pressScale: 0.97,
  /** A press-in/press-out's duration, in ms — short enough to read as weight, not as a lag. */
  pressMs: 90,
  /** One light sweep across a pill, in ms. Long enough to cross a wide button. */
  sweepMs: 420,
  /** One pass of the Home divider's highlight along the bolt, in ms. */
  dividerSweepMs: 2600,
  /** The divider bolt's own opacity breath, in ms — half a sweep, so the two are not in lockstep. */
  dividerBreathMs: 1300,
  /**
   * The Shop card's preview growing into the pop-up's `preview_image`, in ms.
   *
   * The caller is `app/shop-item.tsx`'s hero layer, and this length is chosen against the native
   * modal's own fade rather than in isolation: a hero much shorter than the fade would finish
   * before the card it belongs to appeared, and much longer would still be growing after the
   * screen has settled.
   */
  heroMs: 320,
  /**
   * The Results card's stamp landing, in ms — `app/results.tsx` is the one caller.
   *
   * The motion is a scale settle from `STAMP_START_SCALE` (1.3) down to 1, so the stamp reads as
   * having been pressed onto the card rather than faded in. 180 ms is chosen against the card
   * itself rather than in isolation: the player's eye arrives at `grade_value` from the stamp's own
   * upper-left, so a settle much longer than this is still moving while the grade is being read,
   * and a much shorter one is a jump cut rather than a landing.
   */
  stampMs: 180,
  /**
   * One leg of the Rewards screen's XP bar filling, in ms — `app/rewards.tsx` is the one caller.
   *
   * `Tuning choice:`. Longer than `stampMs` on purpose, because the two motions measure opposite
   * things: the stamp is a *settle* that must be over before the grade is read, and this is a
   * *fill* whose length is the whole point — a bar that crosses its box in 180 ms reads as a jump
   * cut rather than as a gain. 700 ms puts a single-stage run just under a second, and a run that
   * crosses a level plays two legs (~1.4 s) — long enough to be watched, short enough that nobody
   * waits for it. The phase plan's on-device row asks for "roughly a second"; this is that number,
   * per stage, and the stages are `reward.ts#xpBarStages`'.
   */
  xpFillMs: 700,
} as const;
