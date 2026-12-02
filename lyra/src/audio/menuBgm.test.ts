/**
 * The menu BGM policy — phase 6, milestone 6.
 *
 * `menuBgm.ts` is the half of the menu-BGM owner a Node test can reach, and this is what makes
 * decision 8's three arithmetic claims checkable rather than remembered:
 *
 * 1. **Where the loop plays.** `/game` is silent; every menu is not; a query string or a
 *    trailing slash cannot change the answer. This is the assertion that would catch the one
 *    bug that matters — menu music under a song, which decision 8 says would break the
 *    judgement arithmetic and not merely the mix.
 * 2. **What the volume setting means.** `75` is `0.75`, `0` is silence, and a number that can
 *    only be a caller's bug reads as silence rather than a blast.
 * 3. **Where the loop wraps.** The committed meta's loop region is the whole buffer, so
 *    `player.loop = true` on the file *is* looping the region. This is checked against
 *    `assets/audio/menu/menu-loop.meta.json` **read off disk**, and `registry.ts` is read as
 *    text to prove its `MENU_BGM` still points at that same meta file — the two halves of
 *    "there is no second copy of these numbers".
 *
 * # Why the source scan for `registry.ts`, and not an import
 *
 * `registry.ts` `require()`s every `.m4a`, which throws a `SyntaxError` under `tsx --test`
 * (Node tries to parse the audio bytes as JavaScript). `chart.test.ts` and `settings.ts` both
 * document the same wall. So the one claim that needs `registry.ts` — that `MENU_BGM` is wired
 * to the menu loop's meta — is made by reading the file and stripping comments, which is the
 * established idiom in this repository (`pose.test.ts`, `registry.test.ts`).
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import {
  MENU_BGM_LOOP,
  MENU_BGM_PATH_EXCLUSIONS,
  MENU_BGM_ROUTES,
  menuBgmGain,
  menuBgmShouldPlay,
} from '@/audio/menuBgm';

/* -------------------------------------------------------------------------- */
/* Reading the committed files                                                */
/* -------------------------------------------------------------------------- */

/** A committed file's text, resolved from this module's own URL rather than the process cwd. */
function readText(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');
}

/** A committed JSON file, parsed. */
function readJson(relativePath: string): unknown {
  return JSON.parse(readText(relativePath)) as unknown;
}

/**
 * A source file with its comments removed.
 *
 * A scan for "does this file still contain X" is worthless against a file that *mentions* X in
 * the prose explaining why X is gone — which is the exact shape of this repository's headers.
 * Both comment forms are stripped: `menuBgm.test.ts` itself contains the strings it asserts
 * are absent elsewhere, so the guard has to be on the guard.
 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

type LoopMeta = {
  schema: { lengthSamples: number; lengthMs: number };
  loop: { startSample: number; endSample: number; foldSamples: number; lengthMs: number } | null;
};

const MENU_LOOP_META = readJson('../../assets/audio/menu/menu-loop.meta.json') as LoopMeta;

/* -------------------------------------------------------------------------- */
/* 1. Where the loop plays                                                    */
/* -------------------------------------------------------------------------- */

describe('menuBgmShouldPlay', () => {
  test('plays on the two screens this milestone builds', () => {
    assert.equal(menuBgmShouldPlay('/'), true);
    assert.equal(menuBgmShouldPlay('/home'), true);
  });

  test('plays on every menu route, because the loop outlives a screen', () => {
    // The policy's own list, not a second spelling of it: a route added to `MENU_BGM_ROUTES`
    // is asserted here automatically, which is what keeps this test from drifting from the
    // module it is testing.
    for (const route of MENU_BGM_ROUTES) {
      assert.equal(menuBgmShouldPlay(route), true, `${route} is a menu route but was refused`);
    }
  });

  test('is silent on /game, which is the whole of decision 8', () => {
    assert.equal(menuBgmShouldPlay('/game'), false);
  });

  test('is silent on /pause, so the song is what is heard under the pause menu', () => {
    // `/pause` is a `transparentModal` over a mounted `/game`, and `usePathname()` reports the
    // modal's own path while it is up. If the loop played there it would play over a paused
    // song — the one mix decision that is not a taste question.
    assert.equal(menuBgmShouldPlay('/pause'), false);
  });

  test('is silent on the harness routes, which are instruments and not menus', () => {
    for (const route of ['/results', '/spike', '/dev/clock', '/dev/characters', '/game/paused']) {
      assert.equal(menuBgmShouldPlay(route), false, `${route} is not a menu route`);
    }
  });

  test('a query string or a hash does not change the answer', () => {
    // A deep-linked pop-up or a dev route with params reports its query in the pathname, and a
    // path whose decision flipped because it carried `?item=pastel` would stop the music on a
    // navigation the player cannot see.
    assert.equal(menuBgmShouldPlay('/shop-item?item=pastel'), true);
    assert.equal(menuBgmShouldPlay('/settings?row=bgmVolume'), true);
    assert.equal(menuBgmShouldPlay('/home#top'), true);
    assert.equal(menuBgmShouldPlay('/game?song=neon-skyline'), false);
  });

  test('a trailing slash does not change the answer', () => {
    assert.equal(menuBgmShouldPlay('/home/'), true);
    assert.equal(menuBgmShouldPlay('/game/'), false);
    // `/` itself must survive the trailing-slash rule — a naive `slice(0, -1)` makes it `''`.
    assert.equal(menuBgmShouldPlay('/'), true);
  });

  test('an empty or unknown path is silent, because the router may not have settled', () => {
    // `usePathname()` can report `''` for the first frame; the honest answer to "unknown route"
    // is not to start music.
    assert.equal(menuBgmShouldPlay(''), false);
  });

  test('a non-string is silent rather than throwing', () => {
    // The signature says `string`, so this is a guard against a JS caller or a router upgrade
    // that hands back `undefined` — a crash in the audio owner would take the screen with it.
    assert.equal(menuBgmShouldPlay(undefined as unknown as string), false);
    assert.equal(menuBgmShouldPlay(null as unknown as string), false);
  });

  test('the allowlist and the exclusion list are disjoint', () => {
    // A route in both would be a contradiction the predicate resolves one way silently. The
    // loops above would already fail if `/game` were in `MENU_BGM_ROUTES`, but asserting the
    // disjointness directly names the invariant instead of relying on a side effect.
    for (const excluded of MENU_BGM_PATH_EXCLUSIONS) {
      assert.ok(
        !MENU_BGM_ROUTES.includes(excluded),
        `${excluded} is both a menu route and an exclusion`,
      );
    }
    assert.ok(MENU_BGM_PATH_EXCLUSIONS.includes('/game'), '/game must stay an exclusion');
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Gain                                                                    */
/* -------------------------------------------------------------------------- */

describe('menuBgmGain', () => {
  test('maps the wireframe default 75 to 0.75', () => {
    // §3.5 / `09_settings.json`: BGM Volume defaults to 75, and the fill fraction drawn is 0.75.
    assert.equal(menuBgmGain(75), 0.75);
  });

  test('maps the ends of the range to full volume and silence', () => {
    assert.equal(menuBgmGain(100), 1);
    assert.equal(menuBgmGain(0), 0);
  });

  test('never leaves 0…1, whatever it is handed', () => {
    // The setting is clamped by `store.setSetting`, so a bad number here is a caller's bug —
    // and the honest reading of "gain" is still `0…1` for a bug.
    assert.equal(menuBgmGain(-40), 0);
    assert.equal(menuBgmGain(500), 1);
    assert.equal(menuBgmGain(Number.NaN), 0);
    // `Infinity` is silence too, and deliberately **not** clamped to 1: a full-volume blast
    // from a nonsense input is a bug that sounds like a feature, and the player would have to
    // reach for the volume buttons to escape it.
    assert.equal(menuBgmGain(Number.POSITIVE_INFINITY), 0);
    assert.equal(menuBgmGain(Number.NEGATIVE_INFINITY), 0);
  });

  test('is monotone, so dragging the slider never reverses the volume', () => {
    let previous = -1;
    for (let volume = 0; volume <= 100; volume += 1) {
      const gain = menuBgmGain(volume);
      assert.ok(gain >= previous, `gain fell from ${previous} to ${gain} at volume ${volume}`);
      previous = gain;
    }
    assert.equal(previous, 1);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The loop region                                                         */
/* -------------------------------------------------------------------------- */

describe('MENU_BGM_LOOP', () => {
  test('is the committed meta file’s own loop block', () => {
    const loop = MENU_LOOP_META.loop;
    assert.notEqual(loop, null, 'menu-loop.meta.json has no loop region, so there is nothing to loop');
    assert.equal(MENU_BGM_LOOP.startSample, loop!.startSample);
    assert.equal(MENU_BGM_LOOP.endSample, loop!.endSample);
    assert.equal(MENU_BGM_LOOP.lengthMs, loop!.lengthMs);
  });

  test('spans the whole buffer, which is what makes `loop = true` correct', () => {
    // The load-bearing fact: the seam crossfade is already rendered into the audio (the meta's
    // `foldSamples`), so looping the *file* is exactly looping the region. A region that did
    // not span the buffer would need a `seekTo` at the end, and `MenuBgmHost` deliberately has
    // none — this test is what would catch the two drifting apart.
    const loop = MENU_LOOP_META.loop;
    assert.notEqual(loop, null);
    assert.equal(loop!.startSample, 0, 'the region must start at the buffer’s first sample');
    assert.equal(
      loop!.endSample,
      MENU_LOOP_META.schema.lengthSamples,
      'the region must end at the buffer’s last sample',
    );
    assert.equal(loop!.lengthMs, MENU_LOOP_META.schema.lengthMs);
  });

  test('is a whole 20 s, so a navigation does not land mid-phrase', () => {
    assert.equal(MENU_BGM_LOOP.lengthMs, 20000);
  });

  test('is frozen, so a route cannot retune the loop', () => {
    assert.ok(Object.isFrozen(MENU_BGM_LOOP));
    assert.throws(() => {
      (MENU_BGM_LOOP as { endSample: number }).endSample = 1;
    }, TypeError);
  });

  test('MENU_BGM in the registry is still wired to this very meta file', () => {
    // The other half of "there is no second copy of these numbers": `menuBgm.ts` imports the
    // meta JSON directly, and `registry.ts` builds `MENU_BGM` from the same file. If a later
    // milestone pointed `MENU_BGM.audio` at a different loop, this constant would describe a
    // region the app no longer plays.
    const registry = stripComments(readText('../assets/registry.ts'));
    assert.ok(
      registry.includes("import menuLoopMeta from '../../assets/audio/menu/menu-loop.meta.json'"),
      'registry.ts no longer imports the menu loop meta this module reads',
    );
    assert.ok(
      registry.includes("require('../../assets/audio/menu/menu-loop.m4a')"),
      'registry.ts no longer requires the menu loop audio',
    );
    // `MENU_BGM` is the export that pairs them; a rename would leave the two assertions above
    // true while the app played nothing.
    assert.ok(/export const MENU_BGM\b/.test(registry), 'registry.ts no longer exports MENU_BGM');
  });
});
