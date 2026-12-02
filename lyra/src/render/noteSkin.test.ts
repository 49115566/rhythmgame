/**
 * The gameplay seam: the equipped skin reaches the note sprite — phase 6, milestone 10.
 *
 * `NoteSprite.tsx` and `app/game.tsx` cannot be imported by a Node test (Skia, React Native,
 * `expo-router`, an asset `require()`), but the *economy* of the seam can be, and the two files'
 * live code can be read off disk. That splits this file in two, and both halves matter:
 *
 * # 1. The payoff, checked by calling the atlas (no device needed)
 *
 * The phase's risk 1 is "buying a skin with no payoff". The sharpest version of that bug is
 * `state/cosmetics.ts#ATLAS_SKIN_BY_COSMETIC`, which still maps `pastel` and `tropical` to `null`
 * (milestone 3 widened `SKIN_IDS` and the atlas to four rows but never flipped the mapping). A
 * gameplay read through `atlasSkinFor` with a `?? 'default'` fallback would draw Default for two of
 * the four skins, and **every check in the repository would still pass** — the frames exist, the
 * mapping is "stale", and nothing compared them.
 *
 * So the central assertion here is the one that would have been red: **every cosmetic skin resolves
 * a real frame for every note type**, read the way gameplay actually reads it (`frameFor(id, type)`
 * by cosmetic id). Two supporting facts make it a proof rather than a coincidence:
 *
 * - `COSMETIC_SKIN_IDS` and `SKIN_IDS` are deep-equal, which is what lets `frameFor` take the
 *   cosmetic id with no cast, and is what will fail first if one tuple gains an id the other lacks.
 * - the four skins' `tap` frames are **pairwise distinct**, so equipping a different skin changes
 *   something a player can see rather than resolving the same rect four times.
 *
 * # 2. The wiring, read as text
 *
 * `NOTE_SKIN_ID` must not survive as a silently-ignored constant — that is the milestone's own
 * words — and the value must arrive from the run, not from a store read inside the sprite (a
 * mid-song skin change would re-lay out every mounted sprite: `frame` feeds `holdBodyFor` and the
 * clip rects). Both are claims about code shape, so they are scanned for in the stripped sources,
 * the `shopScreen.test.ts` idiom.
 *
 * # The guard on the guard
 *
 * Every scan asserts a minimum match count or a source length first, so a regex broken by a
 * reformat cannot pass vacuously over an empty match.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { frameFor } from '@/assets/atlas';
import { NOTE_TYPES, SKIN_IDS, type NoteType, type SkinId } from '@/assets/types';
import { COSMETIC_SKIN_IDS } from '@/state/cosmetics';

/* -------------------------------------------------------------------------- */
/* Reading the two files                                                      */
/* -------------------------------------------------------------------------- */

const SPRITE_URL = new URL('./NoteSprite.tsx', import.meta.url);
const GAME_URL = new URL('../../app/game.tsx', import.meta.url);

function readText(url: URL): string {
  return readFileSync(fileURLToPath(url), 'utf8');
}

/**
 * A file's live code: block comments, then line comments, removed.
 *
 * Not cosmetic. `NoteSprite.tsx`'s header *quotes* the constant it no longer has
 * (`export const NOTE_SKIN_ID: SkinId = 'default'`), and `game.tsx`'s new comment names
 * `profileSnapshot()` and the profile's `equipped.skin` — so a naive scan finds the very strings
 * it asserts the absence or presence of, in prose. `shopScreen.test.ts` established this stripper.
 */
function liveCodeOf(source: string): string {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, '\n');
  return withoutBlocks
    .split('\n')
    .map(line => {
      const index = line.indexOf('//');
      return index === -1 ? line : line.slice(0, index);
    })
    .join('\n');
}

const SPRITE = liveCodeOf(readText(SPRITE_URL));
const GAME = liveCodeOf(readText(GAME_URL));

/* -------------------------------------------------------------------------- */
/* 1. The payoff: every cosmetic skin draws, for every note type              */
/* -------------------------------------------------------------------------- */

describe('an equipped skin cannot be a no-op on screen', () => {
  test('the two id tuples are the same four ids, so the direct read stays type-safe', () => {
    // `frameFor` takes a `SkinId`; gameplay passes a `CosmeticSkinId`. They are the same tuple
    // today, which is why no cast is needed — and the day one gains an id the other lacks this is
    // the assertion that says so, before the cast somebody would otherwise add.
    assert.deepEqual([...COSMETIC_SKIN_IDS], [...SKIN_IDS]);
    assert.equal(SKIN_IDS.length, 4, `SKIN_IDS has ${SKIN_IDS.length} entries, not 4`);
  });

  test('every cosmetic skin resolves a non-empty frame for every note type', () => {
    // The headless statement of "a purchased skin cannot be a no-op". Read by cosmetic id, which
    // is how `shop.tsx`, `shop-item.tsx` and the Customization screen read it — a read through
    // `atlasSkinFor` would return null for pastel and tropical, and this loop is what makes that
    // failure loud instead of invisible.
    for (const skin of COSMETIC_SKIN_IDS) {
      for (const type of NOTE_TYPES) {
        const frame = frameFor(skin as SkinId, type as NoteType);
        assert.ok(frame.w > 0 && frame.h > 0, `frameFor(${skin}, ${type}) is empty (${frame.w}×${frame.h})`);
      }
    }
  });

  test('the four skins draw visibly different taps', () => {
    // Equipping a skin has to change *something*. A mapping that pointed two cosmetics at one row
    // would typecheck, pass the frame check above, and make the purchase invisible.
    const taps = COSMETIC_SKIN_IDS.map(skin => {
      const frame = frameFor(skin as SkinId, 'tap');
      return `${frame.x},${frame.y},${frame.w},${frame.h}`;
    });

    assert.equal(new Set(taps).size, taps.length, `two skins share a tap frame: ${taps.join(' | ')}`);
  });

  test('the holds differ between skins, which is why the skin is frozen per run', () => {
    // Not a requirement — a fact the per-run freeze rests on. `frame` feeds `holdBodyFor` and the
    // clip rects, so a skin that changed mid-song would re-lay out every mounted sprite; that is
    // only interesting because the skins' holds are genuinely different geometry.
    const holds = COSMETIC_SKIN_IDS.map(skin => {
      const frame = frameFor(skin as SkinId, 'hold');
      return `${frame.w}×${frame.h}`;
    });

    assert.ok(new Set(holds).size > 1, `all four skins draw the same hold (${holds.join(', ')}), so the freeze would be moot`);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The seam: the constant is gone and the value arrives from the run       */
/* -------------------------------------------------------------------------- */

describe('NoteSprite takes the skin as a prop', () => {
  test('the stripped source is substantial, so the scans below mean something', () => {
    assert.ok(SPRITE.length > 2500, `NoteSprite.tsx stripped to ${SPRITE.length} chars — stripper broken?`);
    assert.ok(GAME.length > 10000, `app/game.tsx stripped to ${GAME.length} chars — stripper broken?`);
  });

  test('NOTE_SKIN_ID is gone rather than silently ignored', () => {
    assert.ok(!/NOTE_SKIN_ID/.test(SPRITE), 'NoteSprite.tsx still mentions NOTE_SKIN_ID in live code');
  });

  test('the frame is resolved from the prop, not from a literal', () => {
    assert.ok(/frameFor\(skin, note\.type\)/.test(SPRITE), 'the frame is not resolved from the `skin` prop');
    assert.ok(!/frameFor\(\s*['"]/.test(SPRITE), 'a skin id is written as a literal at the frame lookup');
    // The one literal a fallback would use. Its absence is what keeps "draw Default for pastel"
    // from being reintroduced as a defensive default.
    assert.ok(!/['"]default['"]/.test(SPRITE), 'NoteSprite.tsx names a default skin literal');
  });

  test('the prop is required and typed as an atlas row', () => {
    assert.ok(/skin: SkinId/.test(SPRITE), 'the props type does not require a `skin: SkinId`');
    assert.ok(/import type \{ SkinId \} from '@\/assets\/types'/.test(SPRITE), 'SkinId is not imported as a type');
    // Required, not optional: an optional skin with a fallback is the constant wearing a hat.
    assert.ok(!/skin\?:/.test(SPRITE), 'the skin prop is optional');
  });

  test('the sprite does not read the profile store itself', () => {
    // A store read here would let a sprite re-lay out mid-song — see the header. The value comes
    // from the run, as a prop.
    assert.ok(!/useSyncExternalStore|state\/store/.test(SPRITE), 'NoteSprite reads a store, so a skin could change mid-song');
  });
});

describe('the run threads the equipped skin to the sprites', () => {
  test('the run reads the equipped skin', () => {
    assert.ok(/equipped\.skin/.test(GAME), 'app/game.tsx never reads the equipped skin');
    assert.ok(/profileSnapshot\(\)/.test(GAME), 'the profile store is not read under its documented alias');
    assert.ok(
      /import \{ snapshot as profileSnapshot \} from '@\/state\/store'/.test(GAME),
      'the profile store is not imported as profileSnapshot',
    );
  });

  test('the skin is frozen once, from a state initializer', () => {
    // `useState`'s initializer runs at mount, which is the file's documented idiom for a value the
    // run must not re-read (`runSong` above it is the same pattern).
    assert.ok(/useState\(\(\) => profileSnapshot\(\)\.profile\.equipped\.skin\)/.test(GAME), 'the skin is not frozen at run start');
  });

  test('the skin reaches NoteLayer and then each sprite', () => {
    assert.ok(/skin=\{runSkin\}/.test(GAME), 'NoteLayer is not given the run’s skin');
    assert.ok(/skin: SkinId/.test(GAME), 'NoteLayer’s props do not declare the skin');
    assert.ok(/skin=\{skin\}/.test(GAME), 'the sprites are not given the layer’s skin');
    // Exactly one pass-down each: a second `skin=` somewhere would be a second answer.
    const toLayer = GAME.match(/skin=\{runSkin\}/g) ?? [];
    assert.equal(toLayer.length, 1, `the run’s skin is passed to the layer ${toLayer.length} time(s)`);
  });
});
