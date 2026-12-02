/**
 * The menu BGM policy — phase 6, milestone 6. **A file beyond the milestone's declared list**,
 * and the reason is spelled out below rather than hidden.
 *
 * `project-description.md` §3.5 requires a **BGM Volume** row that does something, and the
 * phase-6 plan's decision 8 says what it does: `MENU_BGM` is registered with a populated loop
 * and one owner plays it at `settings.bgmVolume / 100`, from the tap-to-start gesture, across
 * every menu, and **never while a song is playing**. `06_start_screen.json`'s
 * `tap_to_start` interaction and this milestone's own gate both name that press as the start
 * of the loop, so the loop lands here rather than in milestone 11, where the volume rows are.
 *
 * # Why this half is a pure module
 *
 * Three of the four questions decision 8 answers are *arithmetic*, not audio: does the loop
 * play on this route, what gain does this setting mean, and where does the loop actually
 * wrap. Those are the parts a Node test can pin, and that test is the only proof this
 * milestone has that the policy is right rather than plausible — `npm test`'s glob is
 * `src`'s nested `.test.ts` files, and a route cannot be imported under `tsx --test` at all.
 *
 * So this file obeys the constraint every checkable phase-6 module obeys (`songPalette.ts`,
 * `menuLayout.ts`, `pose.ts`): **no React, no React Native, no Skia, no store.** It takes the
 * numbers and the pathname it is asked about as arguments. `MenuBgmHost.tsx` beside it is the
 * other half — the one file here that touches `expo-audio` — and it decides nothing this file
 * does not state.
 *
 * # Why the loop meta is imported as JSON, and not read off `@/assets/registry`
 *
 * `MENU_BGM` lives in `registry.ts`, and `registry.ts` `require()`s every `.m4a`. Under
 * `tsx --test` a `require()` of an audio file throws a `SyntaxError` (Node tries to parse the
 * bytes as JavaScript), which is exactly why `chart.test.ts` and `settings.ts` both refuse to
 * reach that module. So this file imports **the same committed meta file** `registry.ts`
 * imports — `assets/audio/menu/menu-loop.meta.json`, a JSON module Metro inlines and Node
 * parses — rather than restating its numbers. That is the honest form here: there is no second
 * copy to drift, because it is literally the same file, and `menuBgm.test.ts` additionally
 * reads `registry.ts` as text to prove `MENU_BGM` still points at this meta.
 */

import menuLoopMeta from '../../assets/audio/menu/menu-loop.meta.json';

/* -------------------------------------------------------------------------- */
/* Which routes the loop plays on                                             */
/* -------------------------------------------------------------------------- */

/**
 * The menu routes the loop plays on.
 *
 * `/` is the start screen (whose gesture starts the loop) and `/home` is this milestone's
 * other screen. The five after them are milestones 7, 8, 10 and 11 — named here so the policy
 * is **complete before those screens exist**, rather than being patched by each of them. A
 * milestone-11 screen that had to remember to register itself with the audio owner is exactly
 * the bug the single owner exists to prevent.
 *
 * This is an **allowlist**, and the direction is the decision. A list of *exclusions* would
 * need editing every time phase 6 adds a screen, and a screen missing from it would play menu
 * music on top of itself; an allowlist makes a new screen silent until someone says otherwise,
 * which is the failure that is heard as "no music yet" rather than as a bug in the mix.
 *
 * The consequence is named rather than left to be discovered: `/results`, `/pause`, the
 * `/dev/*` harnesses and the `/spike` probes are **not** in the list, so the loop is silent
 * there. For `/pause` that is required (it is a `transparentModal` over a mounted `/game`, and
 * `usePathname()` reports the modal's own path while it is up, so the song is what must be
 * heard); for `/results` it is the honest interim state, because Results is phase 7's and has
 * no audio of its own either way.
 */
export const MENU_BGM_ROUTES: readonly string[] = Object.freeze([
  '/',
  '/home',
  '/select',
  '/shop',
  '/shop-item',
  '/customization',
  '/settings',
]);

/**
 * The route the loop is silent on, stated by name.
 *
 * `/game` is the one that matters: `useSongClock.ts` owns the song's audio and asks for a
 * `doNotMix` session precisely so nothing competes with it, and decision 8's own words are
 * that a menu loop overlapping the song "would break the judgement arithmetic, not just the
 * mix". The allowlist above already answers `false` for it; this tuple exists so the exclusion
 * is a **named fact** rather than a route that happens to be absent, and so
 * `menuBgm.test.ts` can assert the two lists are disjoint — a route in both would be a
 * contradiction the predicate would silently resolve one way.
 */
export const MENU_BGM_PATH_EXCLUSIONS: readonly string[] = Object.freeze(['/game']);

/**
 * Whether the menu loop should be playing on `pathname`.
 *
 * A prefix test rather than equality, for two reasons the router makes real: `/shop-item` is
 * `/shop`'s modal (decision 4) and sits under `/shop`'s family, and a deep link can report a
 * path with a query string still attached (`/shop-item?item=pastel`). Query, hash and a
 * trailing slash are stripped first, so `/home/?x=1` normalises to `/home` and a navigation
 * the player cannot see a difference in does not stop the music.
 *
 * A non-string or empty pathname is **silent**. `usePathname()` can legitimately report `'/'`
 * or an empty string before the router has settled, and the honest answer to "I do not know
 * which route this is" is not to start playing music.
 */
export function menuBgmShouldPlay(pathname: string): boolean {
  if (typeof pathname !== 'string') return false;

  // Query and hash first, then a trailing slash — in that order, so `/home/?x=1` normalises to
  // `/home` rather than leaving the slash behind the query.
  const path = pathname.split('?')[0].split('#')[0];
  const normalised = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
  if (normalised === '') return false;

  // An exclusion wins over the allowlist. Nothing is in both — the test asserts that — so this
  // ordering is a belt-and-braces guard, and it falls in the safe direction if a future route
  // were ever added to both by mistake.
  for (const excluded of MENU_BGM_PATH_EXCLUSIONS) {
    if (normalised === excluded || normalised.startsWith(`${excluded}/`)) return false;
  }

  for (const route of MENU_BGM_ROUTES) {
    // `/` matches only itself. A bare `startsWith('/')` would make every path a menu route,
    // which is the one way this loop could be written to be always-on by accident.
    if (route === '/') {
      if (normalised === '/') return true;
      continue;
    }
    if (normalised === route || normalised.startsWith(`${route}/`)) return true;
  }

  return false;
}

/* -------------------------------------------------------------------------- */
/* Gain                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * The loop's gain for a BGM volume setting, `0–1` — what `player.volume` takes.
 *
 * `expo-audio`'s `AudioPlayer.volume` is documented `0.0 … 1.0` and `settings.bgmVolume` is
 * `0 … 100` (`settings.ts#BGM_VOLUME_DEFAULT` is 75, §3.5's number), so the mapping is one
 * division. A volume of **0 is gain 0** — silent — which is what a player who dragged the
 * slider to zero asked for, and is the case a host would otherwise have to special-case.
 *
 * An infinite or out-of-range value is clamped rather than passed through, and **every
 * non-finite value reads as silence** — `NaN` and both infinities alike. `store.setSetting`
 * already clamps the setting, so a number like that can only be a caller's bug; the honest
 * reading of "gain" is still `0 … 1` for a bug, and between the two wrong answers (silence, or
 * a full-volume blast) silence is the one nobody has to reach for the volume buttons to
 * escape. `Infinity` is deliberately **not** clamped to 1 for that reason: a gain of 1 from a
 * nonsense input is a bug that sounds like a feature. That is `profile.ts#levelProgress`'s
 * guard, in the same shape.
 */
export function menuBgmGain(bgmVolume: number): number {
  if (!Number.isFinite(bgmVolume)) return 0;
  return Math.min(1, Math.max(0, bgmVolume / 100));
}

/* -------------------------------------------------------------------------- */
/* The loop region                                                            */
/* -------------------------------------------------------------------------- */

/**
 * The loop's region, in samples — the committed meta's own `loop` block.
 *
 * `menu-loop.meta.json`'s `loop` is `{startSample: 0, endSample: 882000, lengthSamples: 882000,
 * foldSamples: 15120, lengthMs: 20000}`: **the whole 20.000 s buffer**, with the seam
 * crossfade *already rendered into the audio* by the synth's `foldSamples`. So the fact this
 * constant records is that **looping the file is exactly looping the region** — the host sets
 * `player.loop = true`, plays from the start, and there are no loop points to enforce at run
 * time. A `seekTo(0)` at the end would be a second implementation of a fold the bytes already
 * contain, and would click where the file does not.
 *
 * Exported so the claim is checkable rather than commented: `menuBgm.test.ts` reads the meta
 * file back off disk and asserts this constant still equals it and that the region is the whole
 * buffer. If a future milestone ever renders a loop that does *not* start at 0 or does not span
 * the file, that test is what fails.
 */
export const MENU_BGM_LOOP = Object.freeze({
  startSample: menuLoopMeta.loop.startSample,
  endSample: menuLoopMeta.loop.endSample,
  lengthMs: menuLoopMeta.loop.lengthMs,
});
