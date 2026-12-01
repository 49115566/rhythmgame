/**
 * The per-song palette gameplay draws with — phase 4, milestone 5.
 *
 * `tools/artgen/palettes.mjs` is the project's single source of truth for colour, and it
 * cannot be imported here: it lives outside the Metro root and is a Node ESM module that
 * `../lib/svg.mjs` pulls into its own graph. So the two tokens gameplay needs are **copied**,
 * and the copy is kept honest by a machine rather than by a comment:
 * `lyra/scripts/check-palette-sync.mjs` (`npm run palette:check`) imports both files and fails
 * on any drift, on a song of one set that the other lacks, and on a value that is not
 * `#rrggbb`. That is the same discipline `atlas.ts` applies to the committed frame map and
 * `assets:check` applies to the committed bytes — **a copy is fine when a machine checks it**.
 *
 * # Only two tokens, and why
 *
 * `PaletteNames.glow` is the song's bloom colour and `wash` its low-amplitude radial wash; they
 * are the two colours that give the playfield a song's identity, and they are the only tokens
 * the drawing uses that exist upstream. The neutral structural colours — the wireframe's
 * pencil-graphite restated for a dark stage — have no row in `palettes.mjs`, so they stay local
 * to `Playfield.tsx`. Mirroring a token with no upstream source would make the sync check
 * meaningless: it would have nothing to compare against and could only ever pass.
 *
 * # Static, by type
 *
 * `Readonly<Record<SongId, SongPalette>>` makes a song added to `SONG_IDS` a **typecheck
 * failure** rather than a missing colour at run time, which is the discipline
 * `registry.ts#BACKGROUNDS` uses for the backgrounds. It is also why this module imports the
 * `SongId` type and nothing else: `node --test` and the sync script both load this file, so a
 * value import of an `@/…` alias — a tsconfig `paths` entry Metro and `tsx` understand but Node
 * does not — would make it unloadable outside the bundler. Keep it a type-only import.
 *
 * Nothing here reads a clock, a beat or a judgement: the palette is a lookup keyed by a song id
 * and its values never change while a song plays.
 */

import type { SongId } from '@/assets/types';

/** The two colours a song contributes to the playfield, both `#rrggbb`. */
export type SongPalette = {
  /** The bloom colour: the rail's target end, the diamond's gradient end, the break rim. */
  glow: string;
  /** The wash colour: the rail's spawn end, where the lane is quietest. */
  wash: string;
};

/**
 * The committed mirror of `SONGS[*].glow` / `SONGS[*].wash`, in `SONG_ORDER` order.
 *
 * Values are copied **verbatim** from `tools/artgen/palettes.mjs` (lowercase, as it writes
 * them). `palette:check` compares the strings, so a case change is drift like any other — the
 * script, not a reader's eye, is what keeps the two files agreeing.
 */
export const SONG_PALETTE: Readonly<Record<SongId, SongPalette>> = {
  'neon-skyline': { glow: '#ff2d78', wash: '#35e0d0' },
  'bloom-theory': { glow: '#a66bff', wash: '#5ce1e6' },
  overclock: { glow: '#9dff3d', wash: '#3f7dff' },
  'pixel-heart': { glow: '#ff4d9d', wash: '#ffc23d' },
};
