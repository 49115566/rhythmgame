/**
 * The in-app asset registry — phase 2, milestone 6.
 *
 * One place where the committed bytes become values the app can hand to a component.
 * Everything here is a literal path or a static `require()` — no path is built by
 * concatenation and no directory is scanned, because **Metro only resolves a literal
 * path**. `require(\`../../assets/img/jackets/${id}.png\`)` typechecks, bundles, and
 * then fails at run time with "unknown module", which is the failure this milestone
 * exists to move from the device to the build.
 *
 * # Two kinds of import, on purpose
 *
 * - **Binaries** (`.m4a`, `.png`) go through `require()`. Metro treats those extensions
 *   as assets, so the file lands in the bundle's asset table and `require()` yields the
 *   number that `Image` and `expo-audio` accept.
 * - **JSON** (`meta`, `events`, the atlas map) goes through ES `import`. Metro inlines a
 *   `.json` module into the JS bundle; it never appears in the asset table. That is a
 *   deliberate split rather than an oversight: reading a `.json` as a runtime *asset*
 *   would need `expo-file-system` to get a URI and fetch its text, and adding a
 *   dependency is not this milestone's business. So no `.json` file is registered as an
 *   asset here, and nothing should expect to find one in the asset table.
 *
 *   The `import` rather than `require()` is not cosmetic: an imported JSON module is
 *   structurally checked against the type it is annotated with, so a generator change
 *   that renames a field fails `typecheck`. `require()` would be `any` plus a cast, and
 *   the cast would be the lie.
 *
 * # The typing is the check
 *
 * `Record<SongId, SongAsset>` and friends are load-bearing. Adding a song to the
 * pipeline and forgetting it here is a `typecheck` failure, not a silent hole that only
 * shows up when phase 3 asks for a jacket that is not there. The id tuples live in
 * `types.ts` beside their generator counterparts for the same reason.
 *
 * # What this file is not
 *
 * No `Asset.fromModule`, no `downloadAsync`, no dimension or duration reads, no
 * rendering. Turning a number into a URI is a load-time decision, and phase 3 makes it
 * once it knows *when* to load. `expo-asset` is not imported here at all, deliberately.
 */

/* Songs — `song/<id>` in `tools/build-assets.mjs` (the synth, milestones 2–3). */
import bloomTheoryEvents from '../../assets/audio/songs/bloom-theory.events.json';
import bloomTheoryMeta from '../../assets/audio/songs/bloom-theory.meta.json';
import neonSkylineEvents from '../../assets/audio/songs/neon-skyline.events.json';
import neonSkylineMeta from '../../assets/audio/songs/neon-skyline.meta.json';
import overclockEvents from '../../assets/audio/songs/overclock.events.json';
import overclockMeta from '../../assets/audio/songs/overclock.meta.json';
import pixelHeartEvents from '../../assets/audio/songs/pixel-heart.events.json';
import pixelHeartMeta from '../../assets/audio/songs/pixel-heart.meta.json';

/* The menu BGM loop — `bgm/menu-loop`, with loop points and its own `bgm/` id. */
import menuLoopEvents from '../../assets/audio/menu/menu-loop.events.json';
import menuLoopMeta from '../../assets/audio/menu/menu-loop.meta.json';

import { ATLAS_MAP } from './atlas';
import {
  type AssetModule,
  type AtlasMap,
  type IconName,
  type NoteType,
  type SfxName,
  type SongEvents,
  type SongId,
  type SongMeta,
  type TextureName,
  type WashName,
} from './types';

/* -------------------------------------------------------------------------- */
/* Song audio and timing data                                                 */
/* -------------------------------------------------------------------------- */

/**
 * One song's three values, keyed under `SONGS`.
 *
 * `events` is bundled because the milestone specifies `SONGS[id].events`, and a future
 * phase may want onsets on the device. Worth knowing: phase 4 reads these four files in
 * Node and phase 3 needs only `meta`, so `events` is ~760 KB of the JS bundle with no
 * runtime caller today. Dropping it is a one-line change to this type plus the eight
 * `events` lines below; the measured export size is in the milestone report so that
 * decision can be made with a number rather than a guess.
 */
export type SongAsset = {
  audio: AssetModule;
  meta: SongMeta;
  events: SongEvents;
};

export const SONGS: Record<SongId, SongAsset> = {
  'neon-skyline': {
    audio: require('../../assets/audio/songs/neon-skyline.m4a') as AssetModule,
    meta: neonSkylineMeta,
    events: neonSkylineEvents,
  },
  'bloom-theory': {
    audio: require('../../assets/audio/songs/bloom-theory.m4a') as AssetModule,
    meta: bloomTheoryMeta,
    events: bloomTheoryEvents,
  },
  overclock: {
    audio: require('../../assets/audio/songs/overclock.m4a') as AssetModule,
    meta: overclockMeta,
    events: overclockEvents,
  },
  'pixel-heart': {
    audio: require('../../assets/audio/songs/pixel-heart.m4a') as AssetModule,
    meta: pixelHeartMeta,
    events: pixelHeartEvents,
  },
};

/**
 * The menu BGM loop.
 *
 * Kept out of `SONGS` on purpose. Its `meta.song` is `bgm/menu-loop`, its `loop` is
 * populated where every song's is `null`, and it is not selectable in Song Select — so
 * filing it under `Record<SongId, …>` would be a type that lies about what the value is.
 * A music-bed consumer wants exactly this shape and nothing song-specific.
 */
export const MENU_BGM: { audio: AssetModule; meta: SongMeta; events: SongEvents } = {
  audio: require('../../assets/audio/menu/menu-loop.m4a') as AssetModule,
  meta: menuLoopMeta,
  events: menuLoopEvents,
};

/* -------------------------------------------------------------------------- */
/* Art                                                                         */
/* -------------------------------------------------------------------------- */

// `art/jacket/<id>` — 1600 × 1600 PNG, imagery only; the title and artist are drawn by
// the app as text (plan decision 1).
export const JACKETS: Record<SongId, AssetModule> = {
  'neon-skyline': require('../../assets/img/jackets/neon-skyline.png') as AssetModule,
  'bloom-theory': require('../../assets/img/jackets/bloom-theory.png') as AssetModule,
  overclock: require('../../assets/img/jackets/overclock.png') as AssetModule,
  'pixel-heart': require('../../assets/img/jackets/pixel-heart.png') as AssetModule,
};

// `art/bg/<id>` — 2400 × 1000 PNG, sized to bleed past the 1600 × 1000 stage.
export const BACKGROUNDS: Record<SongId, AssetModule> = {
  'neon-skyline': require('../../assets/img/bg/neon-skyline.png') as AssetModule,
  'bloom-theory': require('../../assets/img/bg/bloom-theory.png') as AssetModule,
  overclock: require('../../assets/img/bg/overclock.png') as AssetModule,
  'pixel-heart': require('../../assets/img/bg/pixel-heart.png') as AssetModule,
};

// `art/wash/<name>` — the menu backdrops, one per menu family.
export const WASHES: Record<WashName, AssetModule> = {
  stage: require('../../assets/img/washes/stage.png') as AssetModule,
  cards: require('../../assets/img/washes/cards.png') as AssetModule,
  results: require('../../assets/img/washes/results.png') as AssetModule,
};

/* -------------------------------------------------------------------------- */
/* SFX                                                                         */
/* -------------------------------------------------------------------------- */

// `sfx/<name>` — generated in milestone 1. Mono AAC for the cues, stereo for the five
// note voices, 64–600 ms.
export const SFX: Record<SfxName, AssetModule> = {
  'tap-1': require('../../assets/audio/sfx/tap-1.m4a') as AssetModule,
  'tap-2': require('../../assets/audio/sfx/tap-2.m4a') as AssetModule,
  'tap-3': require('../../assets/audio/sfx/tap-3.m4a') as AssetModule,
  'tap-4': require('../../assets/audio/sfx/tap-4.m4a') as AssetModule,
  'tap-5': require('../../assets/audio/sfx/tap-5.m4a') as AssetModule,
  'break-charge': require('../../assets/audio/sfx/break-charge.m4a') as AssetModule,
  'ui-tick': require('../../assets/audio/sfx/ui-tick.m4a') as AssetModule,
  'purchase-chime': require('../../assets/audio/sfx/purchase-chime.m4a') as AssetModule,
  'stamp-hit': require('../../assets/audio/sfx/stamp-hit.m4a') as AssetModule,
};

/**
 * The five note voices, keyed by the note type that selects one.
 *
 * `Record<NoteType, AssetModule>` is the load-bearing half: a sixth note type added to
 * `types.ts#NOTE_TYPES` without a voice here is a `typecheck` failure, so it cannot
 * inherit `undefined` and go silent. `noteVoice.ts` owns *which* voice a type gets — this
 * record only turns its `SfxName` answer into the bundle handle `createAudioPlayer` takes,
 * which is the split `sfx.ts` documents between a policy and the registry.
 *
 * The keys are written out rather than derived from `NOTE_TYPES`, because a `require()` is
 * a literal path: Metro resolves the value, and the key is the type name. Written this way
 * a reader can see the whole mapping at a glance, which is the point of the change this
 * record is part of.
 */
export const NOTE_VOICES: Record<NoteType, AssetModule> = {
  tap: SFX['tap-1'],
  flick: SFX['tap-2'],
  laneChange: SFX['tap-3'],
  hold: SFX['tap-4'],
  break: SFX['tap-5'],
};

/* -------------------------------------------------------------------------- */
/* Icons and UI textures                                                       */
/* -------------------------------------------------------------------------- */

// `art/icon/*`, `art/badge/*`, `art/stamp/*` — 64–512 px PNG.
export const ICONS: Record<IconName, AssetModule> = {
  coin: require('../../assets/img/icons/coin.png') as AssetModule,
  item: require('../../assets/img/icons/item.png') as AssetModule,
  'badge-bronze': require('../../assets/img/icons/badge-bronze.png') as AssetModule,
  'badge-gold': require('../../assets/img/icons/badge-gold.png') as AssetModule,
  'badge-silver': require('../../assets/img/icons/badge-silver.png') as AssetModule,
  'stamp-clear': require('../../assets/img/icons/stamp-clear.png') as AssetModule,
  'stamp-full-combo': require('../../assets/img/icons/stamp-full-combo.png') as AssetModule,
  'stamp-all-perfect': require('../../assets/img/icons/stamp-all-perfect.png') as AssetModule,
};

// `art/texture/*` — the card grain, the neon streak and the divider highlight (§3.6).
// A separate record from `ICONS` because nothing labels a texture; it is a surface.
export const TEXTURES: Record<TextureName, AssetModule> = {
  grain: require('../../assets/img/ui/grain.png') as AssetModule,
  streak: require('../../assets/img/ui/streak.png') as AssetModule,
  divider: require('../../assets/img/ui/divider.png') as AssetModule,
};

/* -------------------------------------------------------------------------- */
/* The note-skin atlas                                                        */
/* -------------------------------------------------------------------------- */

/**
 * The atlas, as the pair phase 3 actually needs: the sheet to draw from and the
 * validated frame map to draw with.
 *
 * Awkward but deliberate — the image needs a `require()` (so it lives here) and the map
 * needs a load-time validator (so it lives in `atlas.ts`, which imports the JSON
 * itself). Joining them in this one constant keeps `import { NOTE_SKIN_ATLAS }` the only
 * thing phase 3 has to know about, and keeps the dependency one-way:
 * `registry → atlas → types`, never back.
 *
 * `map` is `ATLAS_MAP`, which has already thrown at this module's import time if the
 * committed JSON disagrees with `types.ts`. That throw is the intended behaviour.
 */
export const NOTE_SKIN_ATLAS: { image: AssetModule; map: AtlasMap } = {
  image: require('../../assets/img/atlas/note-skins.png') as AssetModule,
  map: ATLAS_MAP,
};
