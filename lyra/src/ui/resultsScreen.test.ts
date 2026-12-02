/**
 * The Results screen, read off disk — phase 7, milestone 4.
 *
 * `app/results.tsx` cannot be imported by a Node test: it imports `react-native`, `expo-router`,
 * `@shopify/react-native-skia`, `react-native-reanimated` and `@/assets/registry` (whose `require()`
 * of a `.png` throws under `tsx --test`). So this is the headless idiom `menuScreens.test.ts`,
 * `customizationScreen.test.ts`, `shopScreen.test.ts` and `skinDetailScreen.test.ts` all use: read
 * the source, strip the comments, and assert about the code that is actually there. A file beyond
 * the milestone's declared list for the reason milestones 6–10 each added one — no route file can be
 * imported here.
 *
 * # What it pins, and why each rots silently otherwise
 *
 * 1. **Every one of the nine rects is placed through `menuRect`.** The table is milestone 1's and
 *    `menuLayout.test.ts` already audits it against `02_results_screen.json`; a screen that reached
 *    past it for a percentage would put a second copy of a wireframe number in the app. The keys are
 *    iterated from `RESULTS_LAYOUT` as a value rather than restated, so a tenth rect added to the
 *    table fails here until the screen places it.
 * 2. **No placeholder and no phase-3 residue.** The spec's Song value is a squiggle, and the phase-3
 *    stand-in printed "phase 3" and "phase 6 replaces this screen". Either left behind is a screen
 *    that tells the player it is unfinished.
 * 3. **Exactly one store read.** The card comes from `sessionStore` **unsubscribed** — `recordResult`
 *    keeps the first card, so it cannot change under the mount — and the profile from one
 *    `(subscribe, snapshot, snapshot)` triple. A second `useSyncExternalStore` would re-render the
 *    card on every coin change.
 * 4. **The stamp is a raster for three stamps and a word for the fourth.** A test written as "no
 *    `Text`-only stamp" would fail the one stamp that must be text, so both branches are asserted.
 * 5. **The mascot-or-jacket swap is decision 9.** `settings.mascot` gates the character, the equipped
 *    partner comes through `CHARACTERS`, the thumbs-up is passed only where it exists, and the
 *    setting off draws `JACKETS[card.songId]`.
 * 6. **The art canvas is hidden from a screen reader**, on both platforms, and `useClock()` is called
 *    once, inside the slot component — so the clock is not created when the setting is off.
 * 7. **The arrow is wired to `/rewards` and nothing pushes.** `/rewards` is milestone 5's and lands on
 *    expo-router's unmatched route until then; Home's precedent is to wire the real path now, and
 *    `menuScreens.test.ts` asserts its three unbuilt routes the same way.
 *
 * # The guard on the guard
 *
 * Every scan asserts a **minimum** match count or a source length first, because a regex broken by a
 * reformat otherwise passes vacuously over an empty match. `shopScreen.test.ts` established the
 * convention in this directory and this file pays the same price.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { RESULTS_LAYOUT } from './menuLayout';

/* -------------------------------------------------------------------------- */
/* Reading the screen                                                         */
/* -------------------------------------------------------------------------- */

/** `app/results.tsx`, resolved from this module's URL rather than the process cwd. */
const SCREEN_URL = new URL('../../app/results.tsx', import.meta.url);

const SCREEN_SOURCE = readFileSync(fileURLToPath(SCREEN_URL), 'utf8');

/**
 * A source file's live code: block comments, then line comments, removed.
 *
 * Not cosmetic. The screen's header *discusses* `[NAME]`-style placeholders, "phase 3", the literal
 * `1600`, `bounds_pct`, `router.push` and the phase-3 stand-in — so a naive scan finds the very
 * strings it asserts the absence of, in the explanation of why they are absent.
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

const SCREEN = liveCodeOf(SCREEN_SOURCE);

/** Every rect the results spec gives it, by the table's own key. Nine of them. */
const SCREEN_KEYS = Object.keys(RESULTS_LAYOUT);

/* -------------------------------------------------------------------------- */
/* 1. Substantial, and free of placeholders                                   */
/* -------------------------------------------------------------------------- */

describe('the Results screen ships no placeholder and no stand-in copy', () => {
  test('the stripped source is substantial, so the scans below mean something', () => {
    assert.ok(SCREEN.length > 6000, `app/results.tsx stripped to ${SCREEN.length} chars — stripper broken?`);
  });

  test('no bracketed placeholder text', () => {
    // The spec writes a squiggle for the Song value and `~~~ (placeholder squiggle)` in the JSON; §3.1
    // bans shipping one. Uppercase-only, for `menuScreens.test.ts`'s reason: an index expression
    // (`CHARACTERS[…]`, `JACKETS[…]`, `ICONS[…]`) is not a placeholder, and a wider pattern would
    // fail on correct code.
    const found = SCREEN.match(/\[[A-Z][A-Z0-9 _/:-]*\]/g) ?? [];
    assert.deepEqual(found, [], `app/results.tsx contains what looks like a bracketed placeholder: ${found.join(', ')}`);
    assert.ok(!/placeholder/i.test(SCREEN), 'the screen says "placeholder"');
    assert.ok(!/~~~/.test(SCREEN), 'the screen ships the spec’s squiggle for the song title');
  });

  test('no phase-3 or "phase 6 replaces" residue', () => {
    // The stand-in said both, on screen and in its header. A rewrite that kept either would advertise
    // the card as temporary — the class of lie `menuScreens.test.ts` already guards on Home and Start.
    assert.ok(!/phase 6 replaces/i.test(SCREEN), 'the screen still says "phase 6 replaces"');
    assert.ok(!/phase 3/i.test(SCREEN), 'the screen still carries a phase-3 label');
    assert.ok(!/stand-in/i.test(SCREEN), 'the screen still calls itself a stand-in');
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Every wireframe rect, through the one conversion                        */
/* -------------------------------------------------------------------------- */

describe('the screen places every wireframe rect through menuRect', () => {
  test('the table still has its nine keys, so the iteration below is the whole spec', () => {
    // The count first: a table that lost a key would otherwise make the loop below pass by iterating
    // fewer times. Milestone 1's audit is what proves the numbers; this is the screen's own count.
    assert.equal(SCREEN_KEYS.length, 9, `RESULTS_LAYOUT has ${SCREEN_KEYS.length} keys, not 9`);
  });

  test('no literal 1600, no wireframe field read directly, no spread Pct', () => {
    assert.ok(!/\b1600\b/.test(SCREEN), 'app/results.tsx hard-codes the 1600-px canvas');
    assert.ok(!/bounds_pct/.test(SCREEN), 'app/results.tsx reads a wireframe field directly');
    // The bug `menuRect`'s docstring names: `x`/`y` are not style properties, so a spread typechecks
    // and every box lands at the stage's top-left corner.
    assert.ok(!/\.\.\.[A-Z_]+_LAYOUT\./.test(SCREEN), 'a layout Pct is spread into a style');
  });

  test('every key in RESULTS_LAYOUT is placed, and menuRect is called for each', () => {
    for (const key of SCREEN_KEYS) {
      assert.ok(SCREEN.includes(`RESULTS_LAYOUT.${key}`), `the screen never places RESULTS_LAYOUT.${key}`);
    }

    const calls = SCREEN.match(/menuRect\(/g) ?? [];
    assert.ok(calls.length >= 9, `app/results.tsx calls menuRect only ${calls.length} time(s); nine rects need nine`);
  });

  test('card children are re-origined rather than double-offset', () => {
    // `MenuCard` is `position: 'absolute'`, so a child placed with its *stage* `left`/`top` lands
    // double-offset (`customization.tsx#local` records the trap).
    assert.ok(/function local\(/.test(SCREEN), 'there is no card-local origin helper');
    const localised = SCREEN.match(/local\(/g) ?? [];
    assert.ok(localised.length >= 9, `only ${localised.length} rect(s) are re-origined into their card`);
  });

  test('the row pitch is derived from the two rects it must clear', () => {
    // The sketch's 40 px `line_spacing_px` cannot hold ten rows between `stats_block`'s top (24) and
    // `grade_value`'s top (58), so the pitch is computed rather than transcribed. Both rects are
    // named in the derivation, which is what keeps a later milestone from quietly re-hard-coding it.
    assert.ok(/rowPitch/.test(SCREEN), 'the row pitch is not a value at all');
    assert.ok(
      /Math\.min\(boxes\.grade\.top, boxes\.stamp\.top\)/.test(SCREEN),
      'the rows’ bottom is not clamped to the grade band and the stamp',
    );
    assert.ok(
      /rowsBottom - boxes\.stats\.top\) \/ rows\.length/.test(SCREEN),
      'the pitch is not the available height divided by the rows drawn',
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 3. One store read, and the card read unsubscribed                          */
/* -------------------------------------------------------------------------- */

describe('the screen reads both stores on their documented shapes', () => {
  test('exactly one useSyncExternalStore, on the profile store’s triple', () => {
    const reads = SCREEN.match(/useSyncExternalStore\(/g) ?? [];
    assert.equal(reads.length, 1, `the screen reads ${reads.length} stores; one is the claim`);
    assert.ok(
      /useSyncExternalStore\(\s*profileStore\.subscribe,\s*profileStore\.snapshot,\s*profileStore\.snapshot,?\s*\)/.test(
        SCREEN,
      ),
      'the profile read is not the aliased (subscribe, snapshot, snapshot) triple store.ts prescribes',
    );
    assert.ok(/import \* as profileStore from '@\/state\/store'/.test(SCREEN), 'the profile store is not aliased');
  });

  test('the card comes from the session store, which is not subscribed', () => {
    // `recordResult` keeps the first card **of the current run** — the store scopes the slot with a
    // token minted when a run begins — so it cannot change under the mount; subscribing would
    // re-render the card on every coin or setting change for a value outside the notifying slice.
    assert.ok(/from '@\/game\/sessionStore'/.test(SCREEN), 'the session store is not imported');
    assert.ok(/\bresult\(\)/.test(SCREEN), 'the card is not read from result()');
    assert.ok(!/sessionStore\.subscribe/.test(SCREEN), 'the session store is subscribed to, which the card does not need');
  });

  test('the refusal keeps a named card, and offers no arrow to Rewards', () => {
    // A deep link, a reload or a quit-then-back arrives with `result() === null`, and a zeroed card
    // would be a lie that looks like a bug. There is no wireframe rect for this, which is the recorded
    // deviation; what matters here is that it exists and that it does not point at Rewards.
    assert.ok(/testID="results-refusal"/.test(SCREEN), 'the refusal card has no testID');
    assert.ok(/router\.replace\('\/select'\)/.test(SCREEN), 'the refusal has no way to Song Select');
    assert.ok(/card === null/.test(SCREEN), 'the screen never tests for a missing card');
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The stamp: a raster for three stamps, a word for the fourth             */
/* -------------------------------------------------------------------------- */

describe('the stamp comes from the pipeline, not from a second drawing', () => {
  test('the three badge stamps are drawn from ICONS through STAMP_ICONS', () => {
    /*
     * The provenance, not the spelling. The screen resolves the name **once** into a local
     * (`const icon = STAMP_ICONS[stamp]`) because the `failed` branch has to test it for `null`
     * before drawing anything, and TypeScript narrows a local but not a re-read of the map. What
     * matters is that the raster comes from `ICONS` keyed by a `STAMP_ICONS` value and never from a
     * second drawing or a bare word:
     */
    assert.ok(/STAMP_ICONS\[stamp\]/.test(SCREEN), 'the stamp name is not read from STAMP_ICONS');
    assert.ok(/ICONS\[icon\]/.test(SCREEN), 'the stamp raster is not drawn from ICONS');
    assert.ok(/source=\{ICONS\[/.test(SCREEN), 'the stamp’s Image does not read the ICONS table');
    assert.ok(/from '@\/game\/handoff'/.test(SCREEN), 'the stamp map is not imported from the view model');
  });

  test('the failed branch draws the word, so the rect is never empty and never lies', () => {
    // The one stamp with no PNG. `STAMP_ICONS.failed` is `null`, and the screen draws
    // `STAMP_WORDS.failed` in that rect rather than a crossed-out `CLEAR`.
    assert.ok(/STAMP_WORDS\.failed/.test(SCREEN), 'the failed stamp draws no word');
    assert.ok(/icon === null/.test(SCREEN), 'the two stamp branches are not keyed on the map’s null');
  });

  test('the square badges are letterboxed rather than squashed', () => {
    // 256 × 256 into an 8 × 9 % rect: `cover` or `stretch` would squash a rubber stamp.
    assert.ok(/resizeMode="contain"/.test(SCREEN), 'the stamp is not drawn with resizeMode="contain"');
    assert.ok(!/resizeMode="stretch"/.test(SCREEN), 'something on the card is stretched');
  });

  test('the settle is armed once, from an effect, so a re-render cannot restart it', () => {
    // A store notification re-renders this card; a shared value assigned in the render body would
    // restart the stamp whenever anything else on the screen moved (`home.tsx` records the same rule).
    assert.ok(/motion\.stampMs/.test(SCREEN), 'the settle does not use the motion token');
    assert.ok(/withTiming\(1, \{[^}]*duration: motion\.stampMs/.test(SCREEN), 'the settle is not a timing to 1');
    assert.ok(/useEffect\(/.test(SCREEN), 'the settle is not started from an effect');
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The mascot-or-jacket swap, and the one clock                            */
/* -------------------------------------------------------------------------- */

describe('the mascot slot follows decision 9', () => {
  test('the setting is read, and it gates the character', () => {
    assert.ok(/settings\.mascot/.test(SCREEN), 'the screen never reads settings.mascot');
    assert.ok(/\{showMascot \?/.test(SCREEN), 'the character slot is not gated on the setting');
  });

  test('the equipped partner is resolved through the total registry', () => {
    assert.ok(
      /CHARACTERS\[profile\.equipped\.partner\]/.test(SCREEN) || /CHARACTERS\[partner\]/.test(SCREEN),
      'the partner is not resolved via CHARACTERS',
    );
    assert.ok(/from '@\/render\/characters\/registry'/.test(SCREEN), 'the character registry is not imported');
  });

  test('the thumbs-up is passed exactly where it exists', () => {
    // Only `Mascot` implements `pose`; `CharacterProps` deliberately omits it so the two partners
    // cannot silently ignore a prop. So the pose is conditioned on the partner, not passed to all.
    assert.ok(/pose="thumbs-up"/.test(SCREEN), 'the thumbs-up pose is never drawn');
    assert.ok(/partner === 'mascot'/.test(SCREEN), 'the thumbs-up is not conditioned on the mascot being equipped');
    assert.ok(/from '@\/render\/characters\/Mascot'/.test(SCREEN), 'Mascot is not imported directly');
  });

  test('the setting off draws the song’s jacket, cover-cropped', () => {
    // `A_MASCOT`: "if off, slot will show image of song disk jacket". 1600 × 1600 into a 19 × 40 %
    // box, so `cover` is the only honest fit — the crop is horizontal and is recorded.
    assert.ok(/JACKETS\[card\.songId\]/.test(SCREEN), 'the jacket slot does not read JACKETS[card.songId]');
    assert.ok(/JACKETS/.test(SCREEN) && /resizeMode="cover"/.test(SCREEN), 'the jacket is not cover-cropped');
  });

  test('the art canvas is hidden from a screen reader, on both platforms', () => {
    // `Mascot.tsx`'s header hands this obligation to whichever screen composes it: a Skia node has no
    // accessibility surface, so the canvas must carry both flags or one platform announces a
    // decorative character on every visit.
    assert.ok(/accessibilityElementsHidden/.test(SCREEN), 'the art canvas is not hidden from the screen reader');
    assert.ok(/importantForAccessibility="no-hide-descendants"/.test(SCREEN), 'the art canvas lacks the Android flag');
  });

  test('there is exactly one useClock, and it lives in the slot component', () => {
    // One clock for one canvas, and none at all when the setting is off — which is why the slot is a
    // component rather than a block in the card's render body.
    const clocks = SCREEN.match(/useClock\(\)/g) ?? [];
    assert.equal(clocks.length, 1, `the screen creates ${clocks.length} clocks; the slot needs one`);
    assert.ok(/function MascotSlot\(/.test(SCREEN), 'there is no slot component to hold the clock');
  });

  test('the bubble says the spec’s line, and a failure line on a failed run', () => {
    assert.ok(/Great Work!!/.test(SCREEN), 'the spec’s bubble text is missing');
    assert.ok(/view\.failed \? BUBBLE_FAILED : BUBBLE_CLEAR/.test(SCREEN), 'the bubble does not switch on failure');
  });
});

/* -------------------------------------------------------------------------- */
/* 6. The one exit, and no pushes                                             */
/* -------------------------------------------------------------------------- */

describe('the arrow is wired to Rewards, and nothing pushes', () => {
  test('the arrow replaces to /rewards', () => {
    // Wiring the real path now is Home's precedent: milestone 5's screen then lands without editing
    // this file, and the cost — an unmatched-route screen until it does — is stated in the header.
    assert.ok(/router\.replace\('\/rewards'\)/.test(SCREEN), 'the arrow is not wired to /rewards');
    assert.ok(!/\/rewards-placeholder/.test(SCREEN), '/rewards was stubbed rather than wired');
  });

  test('there is no router.push anywhere in the file', () => {
    // Both exits replace. A results card is a destination, not a step in a stack a deep link may not
    // have built, and a push would leave a finished run beneath the next screen for a back gesture.
    assert.ok(!/router\.push/.test(SCREEN), 'the screen pushes rather than replaces');
    const replaces = SCREEN.match(/router\.replace\(/g) ?? [];
    assert.equal(replaces.length, 2, `the screen has ${replaces.length} replace(s); the card and the refusal are the two exits`);
  });

  test('the arrow is a drawn glyph, because GLYPH_NAMES has no right arrow', () => {
    // The local path is forced by this milestone's file list — `IconButton.tsx` is not one of its
    // files — and recorded in the doc as a deviation.
    assert.ok(/Path/.test(SCREEN), 'the arrow draws no path');
    assert.ok(/BLOCK_ARROW_PATH/.test(SCREEN), 'the arrow has no authored path');
  });
});
