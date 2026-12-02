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
 * `colors.background`, `colors.surface` and `colors.accent` are untouched, and the neon pass
 * that re-tunes them is milestone 12's.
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
 * cannot load it, and the audit is about rects. Nine occurrences of the field exist across
 * the seven specs, and they resolve to five distinct numbers.
 */
export const radii = {
  /** `06_start_screen.json#screen_card` — `corner_radius_px: 26`. */
  start: 26,
  /**
   * `05_home_menu.json#screen_card`, `04_song_select.json#screen_card`,
   * `07_shop.json#shop_card_skins` / `#shop_card_partner` and
   * `10_customization_menu.json#screen_card` — all `corner_radius_px: 24`. Five occurrences,
   * one value, which is what makes 24 the menu card default.
   */
  card: 24,
  /** `09_settings.json#game_settings_card` / `#app_settings_card` — `corner_radius_px: 22`. */
  settings: 22,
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
