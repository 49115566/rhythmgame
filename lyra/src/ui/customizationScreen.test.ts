/**
 * The Customization screen, read off disk — phase 6, milestone 10.
 *
 * `app/customization.tsx` cannot be imported by a Node test: it imports `react-native`,
 * `expo-router`, `expo-haptics`, `@shopify/react-native-skia`, `react-native-reanimated` and
 * `@/assets/registry` (whose `require()` of a `.png` throws under `tsx --test`). So this is the
 * headless idiom `menuScreens.test.ts`, `shopScreen.test.ts`, `skinDetailScreen.test.ts` and
 * `carousel.test.ts` all use: read the source, strip the comments, and assert about the code that
 * is actually there. A file beyond the milestone's declared list, for the reason milestones 6–9
 * each added one — no route file can be imported here.
 *
 * # What it pins, and why each rots silently otherwise
 *
 * 1. **Every rect placed through `menuRect`, none re-stated.** The table is milestone 1's and
 *    already audited; a screen that reached past it for a percentage would put a second copy of a
 *    wireframe number in the app. The two *invented* rects (the third partner card, the back
 *    affordance) are local constants, which is decision 1's rule.
 * 2. **Both rows come from the catalogue's orders.** A fifth skin added to
 *    `COSMETIC_SKIN_IDS` must appear here without an edit; a hand-written array is how it would be
 *    forgotten.
 * 3. **Equip goes through the store's one write path, and the words come from the economy.** The
 *    screen must not write `profile.equipped` itself (single-writer rule) and must not hand-write a
 *    refusal sentence (`economy.ts#equipMessage` owns them).
 * 4. **Every card is pressable, including the locked ones.** `economy.ts` refuses an unowned item
 *    "here rather than by a disabled card, because a fast double tap on a greyed card is a real
 *    path"; a `disabled` prop would make the refusal unreachable and the press silent.
 * 5. **The previews read the atlas by cosmetic id** (`frameFor(id, 'tap')`) and **never** through
 *    `atlasSkinFor`, whose mapping still has two `null`s — the "purchase with no payoff" the phase
 *    plan's risk 1 forbids. That is the single most valuable assertion here, because the wrong
 *    version typechecks.
 * 6. **The SOLD partner is muted on a frozen clock**, and the character canvases are hidden from a
 *    screen reader on both platforms.
 * 7. **The haptic goes through the one feedback module and honours the toggle** — a rejection must
 *    not cost the press that caused it. Phase 9's milestone 6 moved the device call into
 *    `src/feedback/haptics.ts`; this file's assertion moved with it rather than being deleted, and
 *    the failure-handling half now lives in `gameFeedback.test.ts`.
 * 8. **`to Shop` pushes, and the back control falls back to Home** when there is no history, so a
 *    deep link to `/customization` cannot strand the player.
 *
 * # The guard on the guard
 *
 * Every scan asserts a **minimum** match count or a source length first, because a regex broken by
 * a reformat otherwise passes vacuously over an empty match. `shopScreen.test.ts` established the
 * convention in this directory and this file pays the same price.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { cosmeticFor, COSMETIC_PARTNER_IDS, COSMETIC_SKIN_IDS } from '../state/cosmetics';
import { equip, equipMessage, owns } from '../state/economy';
import { initialProfile } from '../state/profile';
import { SONG_IDS } from '../assets/types';
import { CUSTOMIZATION_LAYOUT } from './menuLayout';

/* -------------------------------------------------------------------------- */
/* Reading the screen                                                         */
/* -------------------------------------------------------------------------- */

/** `app/customization.tsx`, resolved from this module's URL rather than the process cwd. */
const SCREEN_URL = new URL('../../app/customization.tsx', import.meta.url);

const SCREEN_SOURCE = readFileSync(fileURLToPath(SCREEN_URL), 'utf8');

/**
 * A source file's live code: block comments, then line comments, removed.
 *
 * Not cosmetic. The screen's header *discusses* `atlasSkinFor`, `1600`, `[NAME]`, the literal
 * "phase 6" of its own title and the plan's prose — so a naive scan finds the very strings it
 * asserts the absence of, in the explanation of why they are absent.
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

/** Every rect the customization spec gives it, by the table's own key. Thirteen of them. */
const SCREEN_KEYS = Object.keys(CUSTOMIZATION_LAYOUT);

/* -------------------------------------------------------------------------- */
/* 1. Substantial, and free of placeholders                                   */
/* -------------------------------------------------------------------------- */

describe('the Customization screen ships no placeholder and no stand-in copy', () => {
  test('the stripped source is substantial, so the scans below mean something', () => {
    assert.ok(SCREEN.length > 6000, `app/customization.tsx stripped to ${SCREEN.length} chars — stripper broken?`);
  });

  test('no bracketed placeholder text', () => {
    // The spec writes `[NAME]` for the partner names and §3.1 bans it. Uppercase-only, for
    // `menuScreens.test.ts`'s reason: an index expression is not a placeholder. `(Not Owned)` is
    // the spec's own caption and is parentheses, so this pattern is not widened to catch it.
    const found = SCREEN.match(/\[[A-Z][A-Z0-9 _/:-]*\]/g) ?? [];
    assert.deepEqual(found, [], `app/customization.tsx contains what looks like a bracketed placeholder: ${found.join(', ')}`);
  });

  test('no "phase 6 replaces", "coming soon" or "placeholder" copy', () => {
    assert.ok(!/phase 6 replaces/i.test(SCREEN), 'the screen still says "phase 6 replaces"');
    assert.ok(!/coming soon/i.test(SCREEN), 'the screen says "coming soon"');
    assert.ok(!/placeholder/i.test(SCREEN), 'the screen says "placeholder"');
  });

  test('the names come from the catalogue, not from literals', () => {
    // The catalogue supplies "Pip" and "Vesper" where the spec writes `[NAME]`, and "Pastel" /
    // "Tropical" where the spec writes them as labels. Quoted literals only: `colors.textPrimary`
    // is a theme token, not the catalogue's "Primary".
    assert.ok(/titleFor\(id\)/.test(SCREEN), 'the card names do not come from titleFor');
    for (const literal of ['Default', 'Primary', 'Pastel', 'Tropical', 'Pip', 'Vesper', 'Mascot']) {
      assert.ok(
        !new RegExp(`['"\`]${literal}['"\`]`).test(SCREEN),
        `the catalogue's copy for ${literal} is written as a literal`,
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Every wireframe rect, through the one conversion                        */
/* -------------------------------------------------------------------------- */

describe('the screen places every wireframe rect through menuRect', () => {
  test('no literal 1600, no wireframe field read directly, no spread Pct', () => {
    assert.ok(!/\b1600\b/.test(SCREEN), 'app/customization.tsx hard-codes the 1600-px canvas');
    assert.ok(!/bounds_pct/.test(SCREEN), 'app/customization.tsx reads a wireframe field directly');
    // The bug `menuRect`'s docstring names: `x`/`y` are not style properties, so a spread
    // typechecks and every box lands at the stage's top-left corner.
    assert.ok(!/\.\.\.[A-Z_]+_LAYOUT\./.test(SCREEN), 'a layout Pct is spread into a style');
  });

  test('imports the table and the one conversion from milestone 1’s module', () => {
    assert.ok(
      /import \{[^}]*CUSTOMIZATION_LAYOUT[^}]*\} from '@\/ui\/menuLayout'/.test(SCREEN),
      'CUSTOMIZATION_LAYOUT is not imported',
    );
    assert.ok(/import \{[^}]*menuRect[^}]*\} from '@\/ui\/menuLayout'/.test(SCREEN), 'menuRect is not imported');
  });

  test('every key in CUSTOMIZATION_LAYOUT is referenced, and menuRect is called for each', () => {
    // The count first, so a table that lost a key cannot make this pass by iterating fewer times.
    assert.equal(SCREEN_KEYS.length, 13, `CUSTOMIZATION_LAYOUT has ${SCREEN_KEYS.length} keys, not 13`);
    for (const key of SCREEN_KEYS) {
      assert.ok(SCREEN.includes(`CUSTOMIZATION_LAYOUT.${key}`), `the screen never places CUSTOMIZATION_LAYOUT.${key}`);
    }

    const calls = SCREEN.match(/menuRect\(/g) ?? [];
    assert.ok(calls.length >= 8, `app/customization.tsx calls menuRect only ${calls.length} time(s)`);
  });

  test('card children are re-origined rather than double-offset', () => {
    // `MenuCard`, `SectionTab` and `IconButton` are absolute, so a child placed with its *stage*
    // `left`/`top` lands double-offset (`IconButton.tsx` records the trap).
    assert.ok(/function local\(/.test(SCREEN), 'there is no card-local origin helper');
    const localised = SCREEN.match(/local\(/g) ?? [];
    assert.ok(localised.length >= 8, `only ${localised.length} rect(s) are re-origined into their card`);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Both rows come from the catalogue's orders                              */
/* -------------------------------------------------------------------------- */

describe('both rows are driven by the catalogue', () => {
  test('the skin and partner rows are mapped from the customization orders', () => {
    assert.ok(/CUSTOMIZATION_SKIN_ORDER\.map\(/.test(SCREEN), 'the skin row is not built from CUSTOMIZATION_SKIN_ORDER');
    assert.ok(/CUSTOMIZATION_PARTNER_ORDER\.map\(/.test(SCREEN), 'the partner row is not built from CUSTOMIZATION_PARTNER_ORDER');
    assert.ok(/from '@\/state\/cosmetics'/.test(SCREEN), 'the catalogue is not imported');
  });

  test('the two orders and the four skin cards line up', () => {
    // A fifth skin appearing in `COSMETIC_SKIN_IDS` without a card rect is the failure this names:
    // the row is mapped index-wise onto four table rects, so the mismatch is a real one. The
    // partner row is three where the wireframe draws two — the recorded mascot deviation.
    assert.equal(COSMETIC_SKIN_IDS.length, 4, `COSMETIC_SKIN_IDS has ${COSMETIC_SKIN_IDS.length} entries, not 4`);
    assert.equal(COSMETIC_PARTNER_IDS.length, 3, `the partner catalogue has ${COSMETIC_PARTNER_IDS.length} entries, not 3`);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The equip path: one writer, and the economy's words                     */
/* -------------------------------------------------------------------------- */

describe('equipping goes through the store and the economy', () => {
  test('exactly one store read, on the documented shape', () => {
    const reads = SCREEN.match(/useSyncExternalStore\(/g) ?? [];
    assert.equal(reads.length, 1, `the screen reads ${reads.length} stores; one is the claim`);
    assert.ok(
      /useSyncExternalStore\(subscribe, snapshot, snapshot\)/.test(SCREEN),
      'the store read is not the documented (subscribe, snapshot, snapshot) shape',
    );
  });

  test('every press calls equipItem, and the words come from equipMessage', () => {
    assert.ok(/equipItem\(kind, id\)/.test(SCREEN), 'the screen does not equip through equipItem');
    assert.ok(/import \{ equipItem, snapshot, subscribe \} from '@\/state\/store'/.test(SCREEN), 'equipItem is not imported from the store');
    assert.ok(/equipMessage\(result\)/.test(SCREEN), 'the refusal line is not equipMessage’s');
    assert.ok(
      /import \{[^}]*equipMessage[^}]*\} from '@\/state\/economy'/.test(SCREEN),
      'equipMessage is not imported from the economy',
    );
    // A hand-written refusal would be a second copy of a sentence the economy owns. The one the
    // plan quotes is what this forbids.
    assert.ok(!/find it in the Shop/i.test(SCREEN), 'the refusal sentence is hand-written in the screen');
    assert.ok(!/do not own/i.test(SCREEN), 'the refusal sentence is hand-written in the screen');
  });

  test('the screen never writes profile.equipped itself', () => {
    // `store.equipItem` is the one write path; a screen that spread `profile` would notify the
    // store from a render and pre-empt the economy's refusal.
    assert.ok(!/equipped:\s*\{/.test(SCREEN), 'the screen builds an equipped object, so it writes the profile');
    assert.ok(!/\.\.\.profile/.test(SCREEN), 'the screen spreads the profile, which is the write path’s shape');
  });

  test('every card is pressable — including the unowned and SOLD ones', () => {
    // `PillButton`'s absent-not-greyed doctrine is for buttons; a card here is always a pressable,
    // and the refusal is decided by the economy so that a fast double tap reaches it. A `disabled`
    // prop on a card would make that path unreachable and the press silent.
    assert.ok(!/\bdisabled\b/.test(SCREEN), 'a card is drawn as a disabled control, so the refusal is unreachable');
    assert.ok(/onPress=\{\(\) => onEquip\('skin', id\)\}/.test(SCREEN), 'the skin card has no equip press');
    assert.ok(/onPress=\{\(\) => onEquip\('partner', id\)\}/.test(SCREEN), 'the partner card has no equip press');
  });

  test('the refusal path is real: an unowned item is refused with a line', () => {
    // The economy is Node-loadable, so this half is *called* rather than scanned. First launch
    // owns Default and Primary and nothing else, and Vesper is SOLD — both facts the screen draws.
    const profile = initialProfile(SONG_IDS);

    for (const skin of COSMETIC_SKIN_IDS) {
      const result = equip(profile, 'skin', skin);
      if (owns(profile, 'skin', skin)) {
        assert.equal(equipMessage(result), null, `equipping the owned ${skin} should say nothing`);
      } else {
        assert.equal(result.ok, false, `${skin} is not owned at first launch, so it cannot equip`);
        assert.ok((equipMessage(result) ?? '').length > 0, `the refusal for ${skin} has no line`);
      }
    }

    // The partner the shop draws SOLD: owned? No — and the refusal points at the Shop.
    const vesper = equip(profile, 'partner', 'partner-two');
    assert.equal(vesper.ok, false, 'Vesper is not owned at first launch');
    assert.match(equipMessage(vesper) ?? '', /Shop/, 'the refusal does not point at the Shop');

    // And every refusal has a catalogue entry — the screen draws that entry's preview either way.
    for (const id of [...COSMETIC_SKIN_IDS, ...COSMETIC_PARTNER_IDS]) {
      assert.notEqual(cosmeticFor(id), null, `${id} is in an order but not in the catalogue`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The previews, and the mapping this screen must not read through         */
/* -------------------------------------------------------------------------- */

describe('the card previews', () => {
  test('skin previews come from the committed atlas, by cosmetic id', () => {
    assert.ok(/frameFor\(id, 'tap'\)/.test(SCREEN), 'the skin preview is not the atlas’s tap frame');
    assert.ok(/useNoteSkinImage\(\)/.test(SCREEN), 'the atlas is not decoded, or is decoded per card');
    assert.ok(/function SkinPreview\(/.test(SCREEN), 'there is no clipped frame drawer');
  });

  test('the atlas is read by cosmetic id, not through the stale mapping', () => {
    // `ATLAS_SKIN_BY_COSMETIC` still maps pastel and tropical to null, so a read through
    // `atlasSkinFor` would give two of the four cards no preview — the payoff that never arrives.
    assert.ok(!/atlasSkinFor/.test(SCREEN), 'the preview reads through the stale cosmetic→atlas mapping');
  });

  test('partner previews come from the total character registry', () => {
    assert.ok(/CHARACTERS\[id\]/.test(SCREEN), 'the partner preview is not resolved through CHARACTERS');
    assert.ok(/import \{ CHARACTERS \} from '@\/render\/characters\/registry'/.test(SCREEN), 'the registry is not imported');
  });

  test('the SOLD partner is muted and on a frozen clock', () => {
    // The two facts that keep a hatched card from breathing at the eye: `PartnerTwo.tsx` hands
    // both choices to the screen, and both are asserted because either one alone is half the fix.
    assert.ok(/muted=\{item\.soldOut\}/.test(SCREEN), 'the SOLD partner is not drawn muted');
    assert.ok(/useSharedValue\(0\)/.test(SCREEN), 'there is no frozen clock for the SOLD partner');
    assert.ok(/clock=\{item\.soldOut \? frozenClock : clock\}/.test(SCREEN), 'the SOLD partner is not on the frozen clock');
  });

  test('the character canvases are hidden from a screen reader', () => {
    // A Skia node has no accessibility surface; `Mascot.tsx`'s header hands this obligation to the
    // screen. Both platform flags are asserted because either alone leaves one platform
    // announcing a decorative creature.
    assert.ok(/accessibilityElementsHidden/.test(SCREEN), 'the character canvas is not hidden from the screen reader');
    assert.ok(/importantForAccessibility="no-hide-descendants"/.test(SCREEN), 'the character canvas lacks the Android flag');
  });

  test('the locked treatment is drawn, and captioned with the spec’s suffix', () => {
    assert.ok(/function LockedOverlay\(/.test(SCREEN), 'there is no locked overlay');
    assert.ok(/hatch\.push\(/.test(SCREEN), 'the overlay draws no hatch');
    assert.ok(/strokeWidth=\{2\.5\}/.test(SCREEN), 'the overlay draws no heavier slash');
    assert.ok(/\(Not Owned\)/.test(SCREEN), 'the spec’s (Not Owned) caption is missing');
    // Locked-ness is read from the store, not from the table's `skinPastelLocked` key name.
    assert.ok(/owns\(profile, 'skin', id\)/.test(SCREEN), 'skin ownership is not read from the profile');
    assert.ok(/owns\(profile, 'partner', id\)/.test(SCREEN), 'partner ownership is not read from the profile');
  });

  test('a missing atlas image degrades rather than throwing', () => {
    assert.ok(/if \(image === null\) return null;/.test(SCREEN), 'the preview does not handle an undecoded sheet');
  });

  test('the selection is visible and spoken', () => {
    // `A_TAP_SELECT` ("Tap to show selection"): the equipped card carries a ring *and* a selected
    // accessibility state, so a player who cannot see the ring is told which is equipped.
    assert.ok(/function SelectionRing\(/.test(SCREEN), 'there is no selection ring');
    assert.ok(/accessibilityState=\{\{ selected \}\}/.test(SCREEN), 'the selected state is not spoken');
    assert.ok(/profile\.equipped\.skin === id/.test(SCREEN), 'the equipped skin is not compared against the card');
    assert.ok(/profile\.equipped\.partner === id/.test(SCREEN), 'the equipped partner is not compared against the card');
  });
});

/* -------------------------------------------------------------------------- */
/* 6. The haptic, the to Shop button and the way back                         */
/* -------------------------------------------------------------------------- */

describe('the screen’s controls', () => {
  test('the haptic goes through the one module, gated on the settings toggle', () => {
    // Phase 9, milestone 6 moved this screen's tick onto `src/feedback/haptics.ts` — the one
    // importer of `expo-haptics` — so the claim here changed shape rather than subject: a
    // successful equip still ticks, still honours the toggle, and still cannot fail the press.
    //
    // The old assertions (`/Haptics\.selectionAsync\(\)/`, `/\.catch\(/`) are **moved, not
    // deleted**: `flickTick` *is* `selectionAsync()`, so the call is the same one by construction,
    // and the failure handling now lives in `haptics.ts` — `src/ui/gameFeedback.test.ts` is where
    // the `try`, the `.catch` and the warn are asserted. Re-asserting a `.catch` here would demand a
    // second copy of it in the screen, which is exactly what the milestone removed.
    assert.ok(/fireHaptic\('flickTick'\)/.test(SCREEN), 'a successful equip is not haptic');
    assert.ok(/snapshot\(\)\.settings\.haptics/.test(SCREEN), 'the haptic is not gated on settings.haptics');
    assert.ok(/if \(!result\.ok\) return;/.test(SCREEN), 'the haptic is not gated on the equip succeeding');

    // One importer, and it is not a route. The namespace import is what a direct call needs; its
    // absence is what makes "no route touches expo-haptics" true of this screen.
    assert.ok(!/from 'expo-haptics'/.test(SCREEN), 'app/customization.tsx imports expo-haptics directly');
    assert.ok(!/Haptics\./.test(SCREEN), 'app/customization.tsx calls the haptics namespace directly');
    assert.ok(
      /import \{ fireHaptic \} from '@\/feedback\/haptics'/.test(SCREEN),
      'the tick does not come from the feedback module',
    );
  });

  test('the screen owns no audio, because the menu loop is already playing here', () => {
    assert.ok(!/from 'expo-audio'/.test(SCREEN), 'app/customization.tsx imports expo-audio');
    assert.ok(!/setAudioModeAsync/.test(SCREEN), 'the screen changes the global audio session, which would disturb the menu loop');
    assert.ok(!/createAudioPlayer/.test(SCREEN), 'the screen creates an audio player');
  });

  test('to Shop pushes the Shop route', () => {
    assert.ok(/router\.push\('\/shop'\)/.test(SCREEN), 'to Shop does not push /shop');
    assert.ok(!/router\.replace\('\/shop'\)/.test(SCREEN), 'to Shop replaces rather than pushes, so back could not return here');
  });

  test('the back control goes to Home, always — a house glyph is not a browser back button', () => {
    /*
     * The control draws a house, so it goes to the house. The previous version tried
     * `canGoBack() ? back() : replace('/home')`, which made the one home symbol on the screen
     * behave like a stack pop: from `/shop` it returned to `/shop`, and from a deeper stack it
     * went anywhere but Home. That mismatch is what the bug report named.
     *
     * `replace` rather than `push` because Home is a destination, not a step, and a deep-linked
     * `/customization` has no history to go back through — `app/select.tsx` records the same.
     */
    assert.ok(/router\.replace\('\/home'\)/.test(SCREEN), 'the back control does not go to Home');
    assert.ok(!/router\.canGoBack\(\)/.test(SCREEN), 'the back control still branches on history');
    assert.ok(!/router\.back\(\)/.test(SCREEN), 'the back control still pops the stack');
    assert.ok(/glyph="house"/.test(SCREEN), 'the back affordance does not draw the house glyph');
  });

  test('the tabs and the scroll hint jump the scroll view', () => {
    assert.ok(/onPress=\{\(\) => jumpTo\('skins'\)\}/.test(SCREEN), 'the Skins tab does not jump');
    assert.ok(/onPress=\{\(\) => jumpTo\('partner'\)\}/.test(SCREEN), 'the Partner tab does not jump');
    assert.ok(/scrollRef\.current\?\.scrollTo\(/.test(SCREEN), 'nothing actually scrolls');
    assert.ok(/onPress=\{\(\) => jumpTo\('partner'\)\}/.test(SCREEN), 'the scroll hint does not jump');
    assert.ok(/<SectionTab/.test(SCREEN), 'the tabs are not drawn with SectionTab');
  });

  test('the active tab follows the scroll without per-frame state', () => {
    assert.ok(/setSection\(previous =>/.test(SCREEN), 'the section write is not gated on a change');
    assert.ok(/onScroll=\{handleScroll\}/.test(SCREEN), 'the scroll position does not drive the tabs');
  });
});
