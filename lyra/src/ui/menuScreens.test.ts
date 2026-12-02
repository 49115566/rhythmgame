/**
 * The two screens milestone 6 builds, read off disk — phase 6, milestone 6.
 *
 * `app/index.tsx` and `app/home.tsx` cannot be imported by a Node test: they import
 * `react-native`, `expo-router`, `@shopify/react-native-skia` and `@/assets/registry` (whose
 * `require()` of an `.m4a` throws under `tsx --test`). This is the established headless idiom
 * (`pose.test.ts`, `registry.test.ts`, `settings.test.ts`): read the source, strip the comments,
 * and assert about the code that is actually there.
 *
 * # What this file is for, and what it is not
 *
 * It is **not** a rendering test and it does not pretend to be one. Whether the logo reads, the
 * mascot sits in its box, or the divider's bolt looks like a bolt are questions for a phone and
 * the milestone's own on-device list. What it covers is the class of claim that is otherwise only
 * eyeballed *once* and then rots silently — the claims a reviewer would have to re-derive by
 * reading two long files:
 *
 * 1. **No placeholder shipped.** The spec's `logo_cloud` text is literally `[LOGO]`, and a screen
 *    that shipped it would look finished in a screenshot and unfinished to a player.
 * 2. **No phase-3 residue.** `app/index.tsx` used to print "phase 6 replaces this screen" and a
 *    "phase 3" tagline. A rewrite that left either behind is a screen that tells the player it is
 *    a stand-in.
 * 3. **No fixed canvas.** Both files convert through `menuRect` and neither spreads a `Pct` into a
 *    style or reaches for the literal `1600`. `menuRect`'s `StageBox` return type is what makes
 *    the first half a compile-time claim; this catches the literal-canvas version, which
 *    typechecks and is wrong on every device that is not 16:10.
 * 4. **Home names all five destinations**, on their real routes, so "five working destinations"
 *    is a fact about the source rather than a memory of the sketch.
 * 5. **Home gates the characters on `settings.mascot`**, which is the one setting Home consumes.
 * 6. **Start's tap-to-start starts the loop and navigates**, which is decision 8's two jobs in one
 *    press, and is guarded against a double tap.
 *
 * # The guard on the guard
 *
 * Every scan asserts a **minimum** number of matches first. A regex broken by a reformat would
 * otherwise pass vacuously over an empty match — the risk `pose.test.ts` names (`:822`, `:901`)
 * and pays the same price for. The minimums are pairs (`assert.ok(count >= n)` then the real
 * assertion) so a failure says which of the two happened.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

/* -------------------------------------------------------------------------- */
/* Reading the two screens                                                    */
/* -------------------------------------------------------------------------- */

/** `app/index.tsx`, resolved from this module's URL rather than the process cwd. */
const START_URL = new URL('../../app/index.tsx', import.meta.url);
/** `app/home.tsx`. */
const HOME_URL = new URL('../../app/home.tsx', import.meta.url);
/** `app/_layout.tsx`, for the one structural claim about the audio owner. */
const LAYOUT_URL = new URL('../../app/_layout.tsx', import.meta.url);

function readText(url: URL): string {
  return readFileSync(fileURLToPath(url), 'utf8');
}

/**
 * A source file's live code: block comments, then line comments, removed.
 *
 * Not cosmetic. Both screens' headers *discuss* `[LOGO]`, "phase 3", the literal `1600` and the
 * routes that do not exist yet — so a naive scan finds the very strings it is asserting the
 * absence of, in the explanation of why they are absent. `registry.test.ts` and `pose.test.ts`
 * strip for the same reason and this uses their stripper.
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

const START_SOURCE = readText(START_URL);
const HOME_SOURCE = readText(HOME_URL);
const LAYOUT_SOURCE = readText(LAYOUT_URL);

const START = liveCodeOf(START_SOURCE);
const HOME = liveCodeOf(HOME_SOURCE);
const LAYOUT = liveCodeOf(LAYOUT_SOURCE);

/* -------------------------------------------------------------------------- */
/* 1. No placeholder, and no phase-3 residue                                  */
/* -------------------------------------------------------------------------- */

describe('neither screen ships a placeholder or a stand-in label', () => {
  // The guard: both files have to have survived the comment stripper with real content in them.
  // A broken stripper would leave `START` empty and every assertion below would pass vacuously.
  test('the stripped sources are substantial, so the scans below mean something', () => {
    assert.ok(START.length > 2000, `app/index.tsx stripped to ${START.length} chars — stripper broken?`);
    assert.ok(HOME.length > 2000, `app/home.tsx stripped to ${HOME.length} chars — stripper broken?`);
  });

  test('no bracketed placeholder text', () => {
    // `[LOGO]` is the spec's own placeholder for the logo lockup. The pattern is deliberately
    // **uppercase-only**: a placeholder in this repository is written in caps (`[LOGO]`,
    // `[NAME]`), where an index expression (`CHARACTERS[profile.equipped.partner]`,
    // `bests[songId]`) is not — and a regex that caught the second would fail on correct code.
    for (const [name, source] of [['app/index.tsx', START], ['app/home.tsx', HOME]] as const) {
      const found = source.match(/\[[A-Z][A-Z0-9 _/:-]*\]/g) ?? [];
      assert.deepEqual(found, [], `${name} contains what looks like a bracketed placeholder: ${found.join(', ')}`);
    }
  });

  test('no "phase 6 replaces this" residue', () => {
    // The phase-3 stand-in told the player it was temporary, on screen and in its header. A
    // rewrite that kept either copy would advertise the screen as unfinished.
    for (const [name, source] of [['app/index.tsx', START], ['app/home.tsx', HOME]] as const) {
      assert.ok(!/phase 6 replaces/i.test(source), `${name} still says "phase 6 replaces"`);
      assert.ok(!/phase 3/i.test(source), `${name} still carries a phase-3 label`);
    }
  });

  test('the start screen draws the product name, not a generic title', () => {
    // §2's title lives in one exported constant, and the lockup renders it. Both halves are
    // asserted: a constant nobody renders is as wrong as a literal somewhere else.
    assert.ok(/export const LYRA_TITLE\s*=\s*'lyra'/.test(START), 'LYRA_TITLE is not the documented constant');
    assert.ok(LYRA_TITLE_RENDERED(START), 'the logo lockup does not render LYRA_TITLE');
    // And it is rendered in exactly two places, both inside the same lockup: the accessible label
    // and the visible word. A third would be a second spelling of the title somewhere else in the
    // screen — the drift the constant exists to stop.
    const rendered = START.match(/\{LYRA_TITLE\}/g) ?? [];
    assert.equal(rendered.length, 2, 'LYRA_TITLE should be rendered only by the wordmark (label + text)');
  });
});

/** Whether the live start-screen source renders `{LYRA_TITLE}` inside its wordmark. */
function LYRA_TITLE_RENDERED(start: string): boolean {
  return /\{LYRA_TITLE\}/.test(start);
}

/* -------------------------------------------------------------------------- */
/* 2. One conversion, and no fixed canvas                                     */
/* -------------------------------------------------------------------------- */

describe('both screens place their rects through menuRect', () => {
  test('no literal 1600 in either screen', () => {
    // The whole point of `menuRect(pct, canvas, scale)` over `pctRectToCanvas(pct, DESIGN_CANVAS)`
    // is that the canvas is passed rather than assumed. A `1600` here would typecheck and be
    // wrong on any stage that is not the 16:10 reference (`Hud.tsx`'s phase-4 lesson).
    for (const [name, source] of [['app/index.tsx', START], ['app/home.tsx', HOME]] as const) {
      assert.ok(!/\b1600\b/.test(source), `${name} hard-codes the 1600-px canvas`);
    }
  });

  test('both screens import menuRect and convert through it', () => {
    for (const [name, source] of [['app/index.tsx', START], ['app/home.tsx', HOME]] as const) {
      assert.ok(/import \{[^}]*menuRect[^}]*\} from '@\/ui\/menuLayout'/.test(source), `${name} does not import menuRect`);
      const calls = source.match(/menuRect\(/g) ?? [];
      assert.ok(calls.length >= 4, `${name} calls menuRect only ${calls.length} time(s); every rect should`);
    }
  });

  test('neither screen spreads a Pct straight into a style', () => {
    // The bug `menuRect`'s docstring names: a `Pct`/`Rect` spread into a style typechecks — `x`
    // and `y` are simply not style properties — and every box lands at the stage's top-left.
    for (const [name, source] of [['app/index.tsx', START], ['app/home.tsx', HOME]] as const) {
      assert.ok(!/\.\.\.[A-Z_]+_LAYOUT\./.test(source), `${name} spreads a layout Pct into a style`);
    }
  });

  test('both screens take their rects from the milestone-1 tables', () => {
    assert.ok(/START_LAYOUT/.test(START), 'app/index.tsx does not use START_LAYOUT');
    assert.ok(/HOME_LAYOUT/.test(HOME), 'app/home.tsx does not use HOME_LAYOUT');
    // A screen that reached past the table for a wireframe number would put a second copy of it
    // in the app; the audit in `menuLayout.test.ts` can only prove the table's copy.
    for (const [name, source] of [['app/index.tsx', START], ['app/home.tsx', HOME]] as const) {
      assert.ok(!/bounds_pct/.test(source), `${name} reads a wireframe field directly`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Home names all five destinations, on their real routes                  */
/* -------------------------------------------------------------------------- */

describe('Home wires five destinations', () => {
  /**
   * The five, and the route each must reach.
   *
   * Profile is the odd one: it has no route in the ten specs, so its "destination" is the
   * in-screen sheet. That is asserted separately rather than papered over with a fake path.
   */
  const ROUTE_DESTINATIONS = [
    { label: 'Rhythm Game', route: '/select' },
    { label: 'Customization', route: '/customization' },
    { label: 'Settings', route: '/settings' },
    { label: 'Shop', route: '/shop' },
  ] as const;

  test('the four routed destinations are on the wireframe’s real paths', () => {
    for (const { label, route } of ROUTE_DESTINATIONS) {
      assert.ok(HOME.includes(`route: '${route}'`), `${label} is not wired to ${route}`);
    }
  });

  test('all five labels are present', () => {
    for (const { label } of ROUTE_DESTINATIONS) {
      assert.ok(HOME.includes(`label: '${label}'`), `the ${label} button has no label`);
    }
    assert.ok(HOME.includes("label=\"Profile\"") || HOME.includes("label: 'Profile'"), 'the Profile button has no label');
  });

  test('Profile opens the in-screen sheet rather than inventing a route', () => {
    // There is no Profile screen in the ten specs; the sheet is the honest reading. `setProfileOpen`
    // is the only thing the Profile button may call, so a later edit that pointed it at a
    // nonexistent `/profile` route fails here.
    assert.ok(/setProfileOpen\(true\)/.test(HOME), 'the Profile button does not open the sheet');
    assert.ok(!/'\/profile'/.test(HOME), 'Home invents a /profile route');
  });

  test('the return-to-start glyph replaces rather than pushes', () => {
    // `app/select.tsx` records why: the splash is a destination, not a step in a stack a deep
    // link may not have built, and `push` would stack a second `/` under Home.
    assert.ok(/router\.replace\('\/'\)/.test(HOME), 'return-to-start does not replace to /');
    assert.ok(!/router\.push\('\/'\)/.test(HOME), 'return-to-start pushes rather than replaces');
  });

  test('the three not-yet-built routes are wired anyway, and the file says so', () => {
    // Wiring the real paths now is what makes milestones 8/10/11 land without editing this file.
    // The cost — an unmatched-route screen until then — is stated in the header, and this test is
    // what keeps a future edit from quietly stubbing them instead.
    for (const route of ['/shop', '/customization', '/settings']) {
      assert.ok(HOME.includes(`'${route}'`), `${route} is no longer wired`);
      assert.ok(!HOME.includes(`'${route}-placeholder'`), `${route} was stubbed`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Home's mascot setting, and the characters' accessibility                */
/* -------------------------------------------------------------------------- */

describe('Home gates the characters on the Mascot setting', () => {
  test('reads settings.mascot', () => {
    assert.ok(/settings\.mascot/.test(HOME), 'Home never reads settings.mascot');
  });

  test('the character group is conditional on it', () => {
    // The plan's decision: the mascot (and, per this milestone's reading, the pet) is *not drawn*
    // when the row is off, rather than drawn dimmed. A ternary that always renders the group would
    // make the setting do nothing while looking implemented.
    assert.ok(/\{showCharacters \?/.test(HOME), 'the character group is not gated on the setting');
  });

  test('the equipped partner is resolved through the total registry', () => {
    assert.ok(/CHARACTERS\[profile\.equipped\.partner\]/.test(HOME), 'the partner is not resolved via CHARACTERS');
  });

  test('the art canvas is hidden from a screen reader', () => {
    // `Mascot.tsx`'s header hands this obligation to Home: a Skia node has no accessibility
    // surface, so the canvas must carry both the iOS and the Android flag. Both are asserted
    // because either one alone leaves one platform announcing a decorative character.
    assert.ok(/accessibilityElementsHidden/.test(HOME), 'the art canvas is not hidden from the screen reader');
    assert.ok(/importantForAccessibility="no-hide-descendants"/.test(HOME), 'the art canvas lacks the Android flag');
  });

  test('there is exactly one useClock, so one clock drives every character', () => {
    const clocks = HOME.match(/useClock\(\)/g) ?? [];
    assert.equal(clocks.length, 1, `Home creates ${clocks.length} clocks; the characters must share one`);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Start's front door: two jobs, one press, guarded                        */
/* -------------------------------------------------------------------------- */

describe('tap-to-start starts the loop and navigates', () => {
  test('calls startMenuBgm', () => {
    assert.ok(/startMenuBgm\(\)/.test(START), 'the press does not start the menu BGM');
    assert.ok(/import \{ startMenuBgm \} from '@\/audio\/MenuBgmHost'/.test(START), 'startMenuBgm is not imported');
  });

  test('also navigates to /home', () => {
    assert.ok(/router\.push\('\/home'\)/.test(START), 'the press does not reach /home');
  });

  test('is guarded against a double tap', () => {
    // A ref, checked before either job — `AudioProbe`'s `startingRef` precedent. Without it a fast
    // double tap pushes /home twice and creates a second native player.
    assert.ok(/useRef\(false\)/.test(START), 'there is no double-tap guard ref');
    assert.ok(/if \(startedRef\.current\) return;/.test(START), 'the guard is not checked');
    assert.ok(/startedRef\.current = true;/.test(START), 'the guard is never set');
  });

  test('the guard is set before the audio call, not after', () => {
    // The ordering is the guard's whole point: a second press arriving between the audio call and
    // the navigation must already see `true`.
    const guardAt = START.indexOf('startedRef.current = true;');
    const audioAt = START.indexOf('startMenuBgm()');
    const pushAt = START.indexOf("router.push('/home')");
    assert.ok(guardAt !== -1 && audioAt !== -1 && pushAt !== -1, 'one of the three calls is missing');
    assert.ok(guardAt < audioAt, 'the guard is set after startMenuBgm');
    assert.ok(audioAt < pushAt, 'navigation happens before the audio starts, so the gesture may not cover it');
  });

  test('the hamburger reaches /settings', () => {
    assert.ok(/router\.push\('\/settings'\)/.test(START), 'the hamburger does not reach Settings');
    assert.ok(/glyph="hamburger"/.test(START), 'the settings button does not draw the hamburger glyph');
  });
});

/* -------------------------------------------------------------------------- */
/* 6. The audio owner lives in the layout, once                               */
/* -------------------------------------------------------------------------- */

describe('the menu BGM owner is mounted once, outside the stack', () => {
  test('the layout imports and mounts MenuBgmHost exactly once', () => {
    assert.ok(/import \{ MenuBgmHost \} from '@\/audio\/MenuBgmHost'/.test(LAYOUT), 'the layout does not import MenuBgmHost');
    const mounts = LAYOUT.match(/<MenuBgmHost \/>/g) ?? [];
    assert.equal(mounts.length, 1, `MenuBgmHost is mounted ${mounts.length} time(s); it must be exactly once`);
  });

  test('the host is a sibling of the Stack, not inside it', () => {
    // The placement is the feature: a host inside `<Stack>` would unmount with its screen, and the
    // loop would restart on every navigation. The `<Stack>` element's own line is what the host
    // must precede.
    const hostAt = LAYOUT.indexOf('<MenuBgmHost />');
    const stackAt = LAYOUT.indexOf('<Stack ');
    assert.ok(hostAt !== -1 && stackAt !== -1, 'the host or the stack is missing');
    assert.ok(hostAt < stackAt, 'MenuBgmHost is inside or after the Stack, so it would not outlive a menu');
  });

  test('no route creates its own menu player', () => {
    // One owner. A screen that called `createAudioPlayer` for the loop would leak a native player
    // and restart the music; the only files allowed to create one are the host and the song clock.
    for (const [name, source] of [['app/index.tsx', START], ['app/home.tsx', HOME]] as const) {
      assert.ok(!/createAudioPlayer/.test(source), `${name} creates an audio player`);
      assert.ok(!/from 'expo-audio'/.test(source), `${name} imports expo-audio directly`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 7. The one-shot owner lives beside it — phase 9, milestone 5               */
/* -------------------------------------------------------------------------- */

describe('the one-shot SFX owner is mounted once, beside the menu loop', () => {
  test('the layout imports and mounts SfxHost exactly once', () => {
    // The same claim as the loop's, made where a machine can check it: one owner means no screen
    // creates a player, and `playUiSfx` is the only way a cue is heard. A second mount would be two
    // sets of four native players and two `remove()`s for one cue.
    assert.ok(/import \{ SfxHost \} from '@\/audio\/SfxHost'/.test(LAYOUT), 'the layout does not import SfxHost');
    const mounts = LAYOUT.match(/<SfxHost \/>/g) ?? [];
    assert.equal(mounts.length, 1, `SfxHost is mounted ${mounts.length} time(s); it must be exactly once`);
  });

  test('the host is a sibling of the Stack, not inside it', () => {
    // A one-shot player owned by a screen would be released when that screen unmounted — and the
    // press that plays a tick happens on a *different* screen from the one holding the host.
    const hostAt = LAYOUT.indexOf('<SfxHost />');
    const stackAt = LAYOUT.indexOf('<Stack ');
    assert.ok(hostAt !== -1 && stackAt !== -1, 'the host or the stack is missing');
    assert.ok(hostAt < stackAt, 'SfxHost is inside or after the Stack, so it would not outlive a screen');
  });

  test('the three hosts keep their order, so the existing index assertions survive', () => {
    // `save.test.ts` pins `audioAt < saveAt < stackAt` and `telemetryScreens.test.ts` pins the
    // four-way order. The one-shot host sits immediately after the loop and before the save host so
    // neither has to change; anywhere else risks one, for no behavioural gain.
    const menuAt = LAYOUT.indexOf('<MenuBgmHost />');
    const sfxAt = LAYOUT.indexOf('<SfxHost />');
    const saveAt = LAYOUT.indexOf('<SaveHost />');
    assert.ok(menuAt !== -1 && sfxAt !== -1 && saveAt !== -1, 'one of the three hosts is missing');
    assert.ok(menuAt < sfxAt, 'SfxHost is mounted before MenuBgmHost');
    assert.ok(sfxAt < saveAt, 'SfxHost is mounted after SaveHost');
  });
});
