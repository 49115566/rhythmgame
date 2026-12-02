/**
 * The one-shot SFX policy's gate — phase 9, milestone 5.
 *
 * `sfx.ts` is the half of the SFX owner a Node test can reach, and this is what makes its four
 * claims checkable rather than remembered:
 *
 * 1. **The mapping is total and each value is a real asset.** `SFX_FILES` covers `UI_SFX` one-to-one,
 *    every key is a `SfxName` and every value is one too — cross-checked against the live `SFX_NAMES`
 *    tuple and against `registry.ts` read as text, which is the same registry scan `menuBgm.test.ts`
 *    makes for the loop.
 * 2. **The route gate answers what the milestone says.** `/game` refuses `ui-tick` and allows
 *    `break-charge`; every other route plays everything; an unsettled or non-string route is silent;
 *    a query and a trailing slash cannot change the answer.
 * 3. **The exclusion list is disjoint from the loop's allowlist.** A one-shot policy that quietly
 *    became the loop's allowlist would silence `/results` and `/rewards` — the two screens this
 *    milestone exists to un-silence — so the two must not be the same list by accident.
 * 4. **There is one gain rule.** `sfxGainFor` here is asserted to be the **same function object** as
 *    `@/feedback/cues`'s, and its ends, a negative and every non-finite value are pinned.
 *
 * # Why the host is read as text, and what that can honestly prove
 *
 * `SfxHost.tsx` imports `expo-audio`, `expo-router` and `@/assets/registry` (whose `require()` of an
 * `.m4a` throws under `tsx --test`), so it cannot be loaded here. The second block therefore reads
 * its source — the established idiom (`menuBgm.test.ts`, `registry.test.ts`, `tapInstrumentation.test.ts`)
 * — and pins the things a reviewer would otherwise take on trust: one `createAudioPlayer` call in a
 * loop rather than four literals, the gain applied **at play** and not only at mount, a `seekTo(0)`
 * before `play()`, a `remove()` in the unmount cleanup, and **no `setAudioModeAsync`** anywhere in
 * the file — a call there would re-configure the session under the song's `doNotMix` one.
 *
 * # The guard on the guard
 *
 * Both files are asserted **substantial** before anything is claimed about them, because a regex
 * broken by a reformat otherwise passes vacuously over an empty match. The header itself contains
 * `setAudioModeAsync` and `createAudioPlayer` while asserting their absence elsewhere, so every scan
 * runs on comment-stripped source.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { SFX_NAMES, type SfxName } from '@/assets/types';
import { MENU_BGM_ROUTES } from '@/audio/menuBgm';
import {
  SFX_FILES,
  UI_SFX,
  UI_SFX_GAME_ALLOWED,
  UI_SFX_ROUTE_EXCLUSIONS,
  sfxGainFor,
  sfxShouldPlay,
  type UiSfx,
} from '@/audio/sfx';
import { sfxGainFor as sfxGainFromCues } from '@/feedback/cues';

/* -------------------------------------------------------------------------- */
/* Reading the committed files                                                */
/* -------------------------------------------------------------------------- */

/** A committed file's text, resolved from this module's own URL rather than the process cwd. */
function readText(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');
}

/**
 * A source file with its comments removed.
 *
 * Load-bearing for this file in particular: `sfx.ts` and `SfxHost.tsx` both *discuss*
 * `setAudioModeAsync`, `createAudioPlayer`, `require(` and `@/assets/registry` in the prose explaining
 * why each is refused or confined — so a raw-text scan would find the very strings it asserts about
 * in the explanations around them.
 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

const SFX_SOURCE = stripComments(readText('./sfx.ts'));
const HOST_SOURCE = stripComments(readText('./SfxHost.tsx'));
const REGISTRY_SOURCE = stripComments(readText('../assets/registry.ts'));

/* -------------------------------------------------------------------------- */
/* 0. The guard on the guard                                                  */
/* -------------------------------------------------------------------------- */

describe('the scanned sources are substantial', () => {
  test('both files strip to real code', () => {
    // Floors well under each file's real length: this asserts the stripper and the paths are right,
    // not that a file may never shrink. `sfx.ts`'s floor is the lower of the two because its code is
    // three constants and two short functions — the rest of the file is the reasoning, which the
    // stripper removes by design.
    assert.ok(SFX_SOURCE.length > 900, `sfx.ts stripped to ${SFX_SOURCE.length} chars — stripper or path broken?`);
    assert.ok(HOST_SOURCE.length > 1200, `SfxHost.tsx stripped to ${HOST_SOURCE.length} chars — stripper or path broken?`);
    assert.ok(REGISTRY_SOURCE.length > 4000, `registry.ts stripped to ${REGISTRY_SOURCE.length} chars`);
  });
});

/* -------------------------------------------------------------------------- */
/* 1. The cue table                                                           */
/* -------------------------------------------------------------------------- */

describe('SFX_FILES maps every cue to a registered asset', () => {
  test('the four cues are the milestone’s four, and the type admits nothing else', () => {
    // Written out rather than derived: a fifth cue added here without a consumer is precisely the
    // "named but unreachable" rot `theme.ts` warns about, and it should have to be an edit here too.
    assert.deepEqual([...UI_SFX], ['ui-tick', 'stamp-hit', 'purchase-chime', 'break-charge']);
    const typed: readonly SfxName[] = Object.values(SFX_FILES);
    assert.equal(typed.length, UI_SFX.length);
  });

  test('every cue has a file and every file belongs to exactly one cue', () => {
    const keys = Object.keys(SFX_FILES).sort();
    assert.deepEqual(keys, [...UI_SFX].sort(), 'SFX_FILES and UI_SFX do not cover the same cues');

    const values = Object.values(SFX_FILES);
    assert.equal(new Set(values).size, values.length, 'two cues share one asset');
  });

  test('no value is a name the atlas does not know', () => {
    // The `Record<SfxName, …>` type already says this; the runtime check is what catches a cast or a
    // JSON-fed value sneaking in, and it is what makes the registry scan below meaningful.
    for (const value of Object.values(SFX_FILES)) {
      assert.ok(
        (SFX_NAMES as readonly string[]).includes(value),
        `${value} is not in SFX_NAMES, so the registry cannot resolve it`,
      );
    }
  });

  test('registry.ts requires every file the table names', () => {
    // The one claim that needs the registry, and it is a text scan for `menuBgm.test.ts`'s reason:
    // importing `registry.ts` under `tsx --test` throws on the first `.m4a`.
    for (const value of Object.values(SFX_FILES)) {
      assert.ok(
        REGISTRY_SOURCE.includes(`require('../../assets/audio/sfx/${value}.m4a')`),
        `registry.ts has no require() for sfx/${value}.m4a, so the cue would bundle as undefined`,
      );
    }
  });

  test('the table is frozen, so a screen cannot retune a cue', () => {
    assert.ok(Object.isFrozen(SFX_FILES));
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The route gate                                                          */
/* -------------------------------------------------------------------------- */

describe('sfxShouldPlay', () => {
  test('refuses ui-tick on /game, which is what the exclusion exists for', () => {
    // A menu tick under the song would be a second voice competing with `useSongClock`'s `doNotMix`
    // session — and the press that fires it is a gameplay control, not a menu control.
    assert.equal(sfxShouldPlay('/game', 'ui-tick'), false);
  });

  test('allows break-charge on /game, which is why the exception is a named constant', () => {
    // The one cue that must be heard *because* a song is playing. A flat exclusion list cannot say
    // this, which is the whole reason `UI_SFX_GAME_ALLOWED` exists rather than a conditional buried
    // in the predicate.
    assert.equal(sfxShouldPlay('/game', 'break-charge'), true);
  });

  test('refuses every non-allowed cue on /game and its children', () => {
    for (const path of ['/game', '/game/', '/game?difficulty=expert', '/game/paused']) {
      for (const cue of ['ui-tick', 'stamp-hit', 'purchase-chime'] as const) {
        assert.equal(sfxShouldPlay(path, cue), false, `${cue} should be silent on ${path}`);
      }
    }
  });

  test('plays every cue on the menus, including the two post-song screens', () => {
    // The direction of the decision: this is an exclusion list, not an allowlist, so a screen that
    // the loop does not play music on still ticks. `/results` and `/rewards` are the two the
    // milestone exists to un-silence.
    for (const path of ['/', '/home', '/select', '/shop', '/settings', '/customization', '/results', '/rewards', '/pause', '/seq']) {
      for (const cue of UI_SFX) {
        assert.equal(sfxShouldPlay(path, cue), true, `${cue} should play on ${path}`);
      }
    }
  });

  test('a query string or a hash does not change the answer', () => {
    // A deep-linked pop-up or a route with params reports its query in the pathname; a decision that
    // flipped because of `?run=3` would silence a screen the player can see nothing different about.
    assert.equal(sfxShouldPlay('/rewards?run=3', 'purchase-chime'), true);
    assert.equal(sfxShouldPlay('/settings#volume', 'ui-tick'), true);
    assert.equal(sfxShouldPlay('/game?song=neon-skyline', 'ui-tick'), false);
  });

  test('a trailing slash does not change the answer', () => {
    assert.equal(sfxShouldPlay('/rewards/', 'purchase-chime'), true);
    assert.equal(sfxShouldPlay('/game/', 'ui-tick'), false);
    // `/` survives the trailing-slash rule — a naive `slice(0, -1)` makes it `''`, which is silent.
    assert.equal(sfxShouldPlay('/', 'ui-tick'), true);
  });

  test('an empty or non-string path is silent, because the router may not have settled', () => {
    // `usePathname()` reports `''` for the first frames of a cold launch, and the host starts there.
    assert.equal(sfxShouldPlay('', 'ui-tick'), false);
    assert.equal(sfxShouldPlay(undefined as unknown as string, 'ui-tick'), false);
    assert.equal(sfxShouldPlay(null as unknown as string, 'ui-tick'), false);
  });
});

describe('the exclusion list and the loop’s allowlist are two different decisions', () => {
  test('nothing is both excluded from one-shots and allowed the menu loop', () => {
    // `/game` is the only excluded route and it is deliberately absent from `MENU_BGM_ROUTES`, so the
    // disjointness holds for the same reason on both sides. Asserting it names the invariant instead
    // of relying on the predicate's ordering.
    for (const excluded of UI_SFX_ROUTE_EXCLUSIONS) {
      assert.ok(!MENU_BGM_ROUTES.includes(excluded), `${excluded} is both a menu route and an exclusion`);
    }
    assert.ok(UI_SFX_ROUTE_EXCLUSIONS.includes('/game'), '/game must stay an exclusion');
  });

  test('the one-shot list is NOT the loop’s allowlist, or the post-song screens would be silent', () => {
    // The failure this catches: "the loop is silent on /results, so the one-shots must be too" is the
    // exact reasoning the milestone replaces, and copying `MENU_BGM_ROUTES` would implement it.
    assert.ok(!UI_SFX_ROUTE_EXCLUSIONS.includes('/results'));
    assert.ok(!UI_SFX_ROUTE_EXCLUSIONS.includes('/rewards'));
  });

  test('every game-allowed cue is a real cue', () => {
    for (const cue of UI_SFX_GAME_ALLOWED) {
      assert.ok(UI_SFX.includes(cue), `${cue} is allowed on /game but is not a cue`);
    }
    assert.deepEqual([...UI_SFX_GAME_ALLOWED], ['break-charge']);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Gain: one rule, asserted as one binding                                 */
/* -------------------------------------------------------------------------- */

describe('sfxGainFor is the vocabulary module’s own function', () => {
  test('it is the same object, not a copy of the clamp', () => {
    // The milestone's "re-export, not a copy" made machine-checkable. Two implementations could agree
    // for a release and then drift; one binding cannot.
    assert.equal(sfxGainFor, sfxGainFromCues);
  });

  test('maps the wireframe default 73 to 0.73', () => {
    // §3.5 / `09_settings.json`: SFX Volume defaults to 73, and this is the value a player hears on
    // first launch.
    assert.equal(sfxGainFor({ sfxVolume: 73 }), 0.73);
  });

  test('maps the ends of the range to full volume and silence', () => {
    assert.equal(sfxGainFor({ sfxVolume: 100 }), 1);
    assert.equal(sfxGainFor({ sfxVolume: 0 }), 0);
  });

  test('a negative or out-of-range value is clamped, never passed to the player', () => {
    // The setting is clamped by `store.setSetting`, so this can only be a caller's bug — and a gain
    // of 1 from a nonsense input is a bug that sounds like a feature.
    assert.equal(sfxGainFor({ sfxVolume: -5 }), 0);
    assert.equal(sfxGainFor({ sfxVolume: 250 }), 1);
  });

  test('every non-finite value reads as silence rather than a blast', () => {
    for (const volume of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.equal(sfxGainFor({ sfxVolume: volume }), 0, `${volume} should be silence`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 4. sfx.ts imports one type and nothing else                                */
/* -------------------------------------------------------------------------- */

describe('sfx.ts stays reachable from Node', () => {
  test('its only import is the type-only one', () => {
    // The whole reason it can be imported here. `registry.ts` (a `.m4a` `require()`), `expo-audio` and
    // React must all stay out, so this is asserted rather than assumed: a future edit that imported
    // the registry for a nicer `SFX_FILES` would take this file down with a `SyntaxError`.
    const imports = SFX_SOURCE.match(/^import .*$/gm) ?? [];
    assert.equal(imports.length, 1, `sfx.ts has ${imports.length} import statements; it must have exactly one`);
    assert.ok(
      /^import type \{ SfxName \} from '@\/assets\/types';$/.test(imports[0]),
      `sfx.ts's one import is not the type-only SfxName import: ${imports[0]}`,
    );
  });

  test('no registry, no player, no React', () => {
    for (const forbidden of ['@/assets/registry', 'expo-audio', "from 'react'", 'createAudioPlayer']) {
      assert.ok(!SFX_SOURCE.includes(forbidden), `sfx.ts reaches for ${forbidden}`);
    }
    // `export { sfxGainFor } from …` is a re-export and not an `import`, so it is checked separately.
    assert.ok(
      /export \{ sfxGainFor \} from '@\/feedback\/cues';/.test(SFX_SOURCE),
      'sfx.ts does not re-export the one gain rule',
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The host: read as text, because it cannot be imported                   */
/* -------------------------------------------------------------------------- */

describe('SfxHost is the one owner, and decides nothing sfx.ts has not already decided', () => {
  test('it creates one player in a loop rather than four literals', () => {
    // Four literal `createAudioPlayer('…')` calls would mean four places a cue name is spelled, and a
    // fifth cue would be a fifth literal nobody remembered to add.
    const creates = HOST_SOURCE.match(/createAudioPlayer\(/g) ?? [];
    assert.equal(creates.length, 1, `SfxHost creates a player ${creates.length} times; it must be one loop`);
    assert.ok(/for \(const cue of UI_SFX\)/.test(HOST_SOURCE), 'the player loop is not over UI_SFX');
  });

  test('the asset is resolved in the host, through SFX_FILES', () => {
    // The layering claim: `sfx.ts` names the file, the host is where Metro sees a name. `SFX[` inside
    // the create call is what makes `bundle:check` meaningful for these four requires.
    assert.ok(/createAudioPlayer\(SFX\[SFX_FILES\[cue\]\]\)/.test(HOST_SOURCE), 'the host does not resolve the asset through SFX_FILES');
    assert.ok(!SFX_SOURCE.includes('SFX['), 'sfx.ts resolves the asset itself');
  });

  test('the gain is applied at each play, not only at mount', () => {
    // Decision 6's divergence, made visible: dragging SFX Volume must be heard on the next press.
    const play = HOST_SOURCE.indexOf('export function playUiSfx');
    assert.notEqual(play, -1, 'playUiSfx is missing');
    const body = HOST_SOURCE.slice(play);
    const gains = body.match(/sfxGainFor\(snapshot\(\)\.settings\)/g) ?? [];
    assert.equal(gains.length, 1, `playUiSfx applies the gain ${gains.length} times; it must be once, at each play`);
    assert.ok(/player\.volume = sfxGainFor\(/.test(body), 'the gain is not assigned to the player inside playUiSfx');
  });

  test('it rewinds before playing, because a player does not rewind itself', () => {
    assert.ok(/seekTo\(0\)\s*\n?\s*\.then\(\(\) => player\.play\(\)\)/.test(HOST_SOURCE), 'the host plays without seeking to 0');
  });

  test('it refuses a cue on a route sfx.ts refuses, before touching a player', () => {
    const play = HOST_SOURCE.indexOf('export function playUiSfx');
    const body = HOST_SOURCE.slice(play, HOST_SOURCE.indexOf('return null;', play));
    assert.ok(/if \(!sfxShouldPlay\(currentPath, cue\)\) return;/.test(body), 'the host plays without asking sfx.ts');
    assert.ok(
      body.indexOf('sfxShouldPlay(currentPath, cue)') < body.indexOf('players[cue]'),
      'the host reads the player before the route gate, so a refused cue could still play',
    );
  });

  test('a missing player is a no-op rather than a throw', () => {
    assert.ok(/if \(player === undefined\) return;/.test(HOST_SOURCE), 'a missing player is not guarded');
  });

  test('every player is removed on unmount, idempotently', () => {
    // `createAudioPlayer` never releases itself (`useSongClock.ts`), so this cleanup is the only
    // `remove()` the four one-shots will ever get.
    assert.ok(/player\.remove\(\)/.test(HOST_SOURCE), 'the host never releases its players');
    const cleanupAt = HOST_SOURCE.lastIndexOf('return () => {');
    assert.notEqual(cleanupAt, -1, 'there is no unmount cleanup');
    assert.ok(HOST_SOURCE.indexOf('player.remove()') > cleanupAt, 'remove() is outside the unmount cleanup');
  });

  test('it never configures the audio session', () => {
    // Load-bearing: `setAudioModeAsync` is global, and `useSongClock` asks for `doNotMix` for the song
    // and `MenuBgmHost` for the loop. A call here would re-configure the session under a playing song.
    assert.ok(!/setAudioModeAsync/.test(HOST_SOURCE), 'SfxHost sets an audio mode');
  });

  test('it holds no state and renders nothing', () => {
    // A store subscription here would re-render the host on every coin earned to draw nothing; the
    // gain is read at each play instead, from `snapshot()`.
    assert.ok(/return null;/.test(HOST_SOURCE), 'the host renders something');
    assert.ok(!/useSyncExternalStore/.test(HOST_SOURCE), 'the host subscribes to the store');
    assert.ok(!/useState/.test(HOST_SOURCE), 'the host holds React state');
  });
});
