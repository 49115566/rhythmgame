/**
 * The Shop screen, read off disk — phase 6, milestone 8.
 *
 * `app/shop.tsx` cannot be imported by a Node test: it imports `react-native`, `expo-router`,
 * `@shopify/react-native-skia` and `@/assets/registry` (whose `require()` of a `.png` throws under
 * `tsx --test`). So this is the same headless idiom `menuScreens.test.ts`, `pose.test.ts` and
 * `registry.test.ts` use: read the source, strip the comments, and assert about the code that is
 * actually there.
 *
 * # Why this milestone needs a file of its own
 *
 * The milestone declares no check tier, and its on-device gate ("both sections reachable by a swipe
 * and by their tabs, both coin pills read 10,123, Primary and Partner Two draw hatched and do not
 * open, Pastel/Tropical/Partner One open the pop-up, the scroll icon returns to Skins") cannot run
 * here. What *can* be pinned headlessly is the class of claim that otherwise rots silently and that
 * a reviewer would have to re-derive by reading one long screen:
 *
 * 1. **Every one of the wireframe's ten rects is placed through `menuRect`**, and no percentage is
 *    re-stated. A missing tab or a single coin pill is the failure this catches.
 * 2. **The two grids come from the catalogue's shelf orders**, not from a hand-written array that
 *    could disagree with `SHOP_SKIN_ORDER` / `SHOP_PARTNER_ORDER`.
 * 3. **One balance feeds both pills**, from one store read — the wireframe's "two balances, both
 *    10,123" and the phase's "one currency" pass condition.
 * 4. **A sold-out card has no press handler at all** (`PillButton`'s absent-not-greyed doctrine,
 *    applied to a card), and it is drawn muted on a frozen clock.
 * 5. **The pop-up's route is pushed once, with the item's id**, so milestone 9 needs no edit here.
 * 6. **No placeholder, no stand-in copy, and no second audio owner.**
 *
 * # The guard on the guard
 *
 * Every scan asserts a **minimum** number of matches or a source length first, because a regex
 * broken by a reformat otherwise passes vacuously over an empty match. This is `menuScreens.test.ts`'s
 * convention and `pose.test.ts`'s before it; the price is paid the same way.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { SHOP_LAYOUT } from './menuLayout';

/* -------------------------------------------------------------------------- */
/* Reading the screen                                                         */
/* -------------------------------------------------------------------------- */

/** `app/shop.tsx`, resolved from this module's URL rather than the process cwd. */
const SHOP_URL = new URL('../../app/shop.tsx', import.meta.url);

const SHOP_SOURCE = readFileSync(fileURLToPath(SHOP_URL), 'utf8');

/**
 * The file's live code: block comments, then line comments, removed.
 *
 * Not cosmetic. The header *discusses* `[NAME]`, the routes that do not exist yet, the gap borrowed
 * from another spec and the fact that `ATLAS_SKIN_BY_COSMETIC` is stale — so a naive scan finds the
 * very strings it asserts the absence of, in the explanation of why they are absent.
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

const SHOP = liveCodeOf(SHOP_SOURCE);

/** Every rect the shop's spec gives it, by the table's own key. */
const SHOP_KEYS = Object.keys(SHOP_LAYOUT);

/* -------------------------------------------------------------------------- */
/* 1. The stripped source is substantial, and free of placeholders            */
/* -------------------------------------------------------------------------- */

describe('the Shop ships no placeholder and no stand-in label', () => {
  test('the stripped source is substantial, so the scans below mean something', () => {
    assert.ok(SHOP.length > 2500, `app/shop.tsx stripped to ${SHOP.length} chars — stripper broken?`);
  });

  test('no bracketed placeholder text', () => {
    // `[NAME]` is the spec's own placeholder for both partner names; §3.1 bans it. Uppercase-only,
    // for `menuScreens.test.ts`'s reason: an index expression is not a placeholder.
    const found = SHOP.match(/\[[A-Z][A-Z0-9 _/:-]*\]/g) ?? [];
    assert.deepEqual(found, [], `app/shop.tsx contains what looks like a bracketed placeholder: ${found.join(', ')}`);
  });

  test('no "phase 6 replaces", "coming soon" or "placeholder" copy', () => {
    assert.ok(!/phase 6 replaces/i.test(SHOP), 'the screen still says "phase 6 replaces"');
    assert.ok(!/coming soon/i.test(SHOP), 'the screen says "coming soon"');
    assert.ok(!/placeholder/i.test(SHOP), 'the screen says "placeholder"');
  });

  test('both partner names come from the catalogue, not from literals', () => {
    // The wireframe writes `[NAME]` twice; `state/cosmetics.ts` supplies "Pip" and "Vesper". A
    // literal here would be a second copy of the catalogue's title.
    assert.ok(/titleFor\(id\)/.test(SHOP), 'the card name does not come from titleFor');
    assert.ok(!/'Pip'|"Pip"/.test(SHOP), 'the partner name is written as a literal');
    assert.ok(!/Vesper/.test(SHOP), 'the partner name is written as a literal');
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Every wireframe rect, through the one conversion                        */
/* -------------------------------------------------------------------------- */

describe('every one of the shop’s ten rects is placed through menuRect', () => {
  test('no literal 1600, and no wireframe field read directly', () => {
    assert.ok(!/\b1600\b/.test(SHOP), 'app/shop.tsx hard-codes the 1600-px canvas');
    assert.ok(!/bounds_pct/.test(SHOP), 'app/shop.tsx reads a wireframe field directly');
  });

  test('imports SHOP_LAYOUT and menuRect from the milestone-1 table', () => {
    assert.ok(/import \{[^}]*SHOP_LAYOUT[^}]*\} from '@\/ui\/menuLayout'/.test(SHOP), 'SHOP_LAYOUT is not imported');
    assert.ok(/import \{[^}]*menuRect[^}]*\} from '@\/ui\/menuLayout'/.test(SHOP), 'menuRect is not imported');
  });

  test('calls menuRect often enough for ten rects', () => {
    const calls = SHOP.match(/menuRect\(/g) ?? [];
    assert.ok(calls.length >= 8, `app/shop.tsx calls menuRect only ${calls.length} time(s)`);
  });

  test('every key in SHOP_LAYOUT is referenced by name', () => {
    // The completeness claim: a missing tab, a missing pill, or a grid placed by hand instead of
    // from the table is a failure here. The count is asserted first so a table that lost a key
    // cannot make this pass by iterating fewer times.
    assert.equal(SHOP_KEYS.length, 10, `SHOP_LAYOUT has ${SHOP_KEYS.length} keys, not 10`);
    for (const key of SHOP_KEYS) {
      assert.ok(SHOP.includes(`SHOP_LAYOUT.${key}`), `the screen never places SHOP_LAYOUT.${key}`);
    }
  });

  test('no Pct is spread straight into a style', () => {
    // The bug `menuRect`'s docstring names: `x`/`y` simply are not style properties, so a spread
    // typechecks and every box lands at the stage's top-left.
    assert.ok(!/\.\.\.[A-Z_]+_LAYOUT\./.test(SHOP), 'a layout Pct is spread into a style');
  });

  test('card children are re-origined rather than double-offset', () => {
    // `MenuCard`, `SectionTab` and `CurrencyPill` are absolute, so a child placed with its stage
    // `left`/`top` lands double-offset (the trap `IconButton.tsx` records). The `local` helper is
    // what prevents it, and it is applied to every child of a card.
    assert.ok(/function local\(/.test(SHOP), 'there is no card-local origin helper');
    const localised = SHOP.match(/local\(/g) ?? [];
    assert.ok(localised.length >= 8, `only ${localised.length} rect(s) are re-origined into their card`);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The grids come from the catalogue, and both balances from one read      */
/* -------------------------------------------------------------------------- */

describe('the grids and the balances', () => {
  test('the skin and partner cards are mapped from the catalogue’s shelf orders', () => {
    assert.ok(/SHOP_SKIN_ORDER\.map\(/.test(SHOP), 'the skin grid is not built from SHOP_SKIN_ORDER');
    assert.ok(/SHOP_PARTNER_ORDER\.map\(/.test(SHOP), 'the partner grid is not built from SHOP_PARTNER_ORDER');
    assert.ok(/from '@\/state\/cosmetics'/.test(SHOP), 'the catalogue is not imported');
  });

  test('exactly one store read feeds both coin pills', () => {
    const reads = SHOP.match(/useSyncExternalStore\(/g) ?? [];
    assert.equal(reads.length, 1, `the screen reads ${reads.length} stores; one is the claim`);
    assert.ok(/useSyncExternalStore\(subscribe, snapshot, snapshot\)/.test(SHOP), 'the store read is not the documented shape');

    const amounts = SHOP.match(/amount=\{app\.profile\.coins\}/g) ?? [];
    assert.equal(amounts.length, 2, `profile.coins feeds ${amounts.length} pill(s); the wireframe draws two`);
  });

  test('both currency rects are drawn as pills', () => {
    const pills = SHOP.match(/<CurrencyPill/g) ?? [];
    assert.equal(pills.length, 2, `${pills.length} CurrencyPill(s) drawn; both cards carry one`);
    assert.ok(SHOP.includes('boxes.currencySkins'), 'the Skins card has no balance');
    assert.ok(SHOP.includes('boxes.currencyPartner'), 'the Partner card has no balance');
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Sold out is drawn, muted and inert                                      */
/* -------------------------------------------------------------------------- */

describe('sold-out and bought cards are drawn and have no press handler', () => {
  test('the price line comes from the shelf’s own economy function', () => {
    /*
     * Two functions, and the split is the fix for *"buying something doesn't mark it as sold"*:
     * `purchaseActionLabel` words the pop-up's **button** and must answer `Equip` for an owned item,
     * while `shopCardLabel` words this screen's **card** and must answer `SOLD`. Sharing one string
     * made a bought card read `Equip` and stay pressable.
     */
    assert.ok(/import \{[^}]*shopCardLabel[^}]*\} from '@\/state\/economy'/.test(SHOP), 'shopCardLabel is not imported');
    assert.ok(/shopCardLabel\(profile, item\.kind, id\)/.test(SHOP), 'the price line is not shopCardLabel');
    // The pop-up's function is deliberately gone from this file: one card, one function, no drift.
    assert.ok(!/purchaseActionLabel/.test(SHOP), 'the card still reads the pop-up button’s label');
    // A hand-written price anywhere would be the drift that function exists to stop.
    assert.ok(!/['"]5000['"]|['"]10,000['"]/.test(SHOP), 'a price is written as a literal');
  });

  test('a bought card is marked sold, by folding ownership into the unavailable branch', () => {
    // The reported defect, as an assertion about the branch rather than about a screenshot: the
    // card stops being pressable when the player owns the item, not only when the shelf is SOLD.
    assert.ok(/const unavailable = soldOut \|\| owns\(profile, item\.kind, id\);/.test(SHOP), 'ownership is not folded into the unavailable branch');
    assert.ok(/import \{[^}]*owns[^}]*\} from '@\/state\/economy'/.test(SHOP), 'owns is not imported');
    assert.ok(/if \(unavailable\) \{/.test(SHOP), 'the unavailable branch is missing');
  });

  test('the hatch and slash stay on the SOLD card alone, so a bought card keeps its art', () => {
    // "Never available" and "you own it" are different statements. Hatching a card the player just
    // paid for would cross out the payoff — the phase plan's risk 1.
    assert.ok(/soldOut \? styles\.itemCardSoldOut : null/.test(SHOP), 'the owned card takes the sold-out palette');
    assert.ok(/item\.soldOut \? <SoldOutOverlay box=\{preview\} \/> : null/.test(SHOP), 'the overlay is not gated on soldOut alone');
    // And the live partner keeps idling when bought: `muted`/`clock` stay keyed on `soldOut`.
    assert.ok(/muted=\{item\.soldOut\}/.test(SHOP), 'a bought partner is drawn muted');
    assert.ok(/clock=\{item\.soldOut \? frozenClock : clock\}/.test(SHOP), 'a bought partner is on the frozen clock');
  });

  test('an unavailable card is a View with no onPress, not a disabled Pressable', () => {
    assert.ok(/accessibilityRole="text"/.test(SHOP), 'the unavailable card has no non-button role');
    // The accessible name distinguishes the two states, since a reader cannot see the hatch.
    assert.ok(/soldOut \? `\$\{name\}, sold out` : `\$\{name\}, sold`/.test(SHOP), 'the two unavailability causes share one spoken name');
    // "Absent, not greyed": there is no `disabled` anywhere in the file, because a disabled
    // Pressable is a handler that still exists and a card that still looks pressable.
    assert.ok(!/\bdisabled\b/.test(SHOP), 'a card is drawn as a disabled control rather than as a plain View');
  });

  test('the hatch and slash are drawn from Skia paths', () => {
    assert.ok(/function SoldOutOverlay\(/.test(SHOP), 'there is no sold-out overlay');
    assert.ok(/hatch\.push\(/.test(SHOP), 'the overlay draws no hatch');
    assert.ok(/strokeWidth=\{2\.5\}/.test(SHOP), 'the overlay draws no heavier slash');
  });

  test('the sold-out partner is muted and on a frozen clock', () => {
    // The two facts that keep a hatched card from breathing at the eye: `PartnerTwo.tsx` hands
    // both choices to this screen, and both are asserted because either one alone is half the fix.
    assert.ok(/useSharedValue\(0\)/.test(SHOP), 'there is no frozen clock for the sold-out partner');
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The tap, the tabs and the scroll icon                                   */
/* -------------------------------------------------------------------------- */

describe('the screen’s controls', () => {
  test('an available card pushes the pop-up route with its id, exactly once', () => {
    // Milestone 12 appends the preview's on-screen rect as `fromX`/`fromY`/`fromW`/`fromH` so the
    // pop-up can grow its preview out of this card. The claim is unchanged — one navigation target,
    // carrying the item's id — so the pattern anchors on `?item=${id}` and allows the rect tail.
    const pushes = SHOP.match(/router\.push\(`\/shop-item\?item=\$\{id\}&/g) ?? [];
    assert.equal(pushes.length, 1, `the pop-up route appears ${pushes.length} time(s) as a navigation target`);
    assert.ok(
      /fromX=\$\{x\}&fromY=\$\{y\}&fromW=\$\{w\}&fromH=\$\{h\}/.test(SHOP),
      'the pressed card does not pass its preview rect, so the hero transition has no start',
    );
  });

  test('the tabs jump the scroll view rather than being labels', () => {
    assert.ok(/onPress=\{\(\) => jumpTo\('skins'\)\}/.test(SHOP), 'the Skins tab does not jump');
    assert.ok(/onPress=\{\(\) => jumpTo\('partner'\)\}/.test(SHOP), 'the Partner tab does not jump');
    assert.ok(/scrollRef\.current\?\.scrollTo\(/.test(SHOP), 'nothing actually scrolls');
    assert.ok(/<SectionTab/.test(SHOP), 'the tabs are not drawn with SectionTab');
  });

  test('the scroll icon returns to the Skins section', () => {
    assert.ok(/glyph="updown"/.test(SHOP), 'the scroll icon does not draw the up/down glyph');
    const icon = SHOP.indexOf('glyph="updown"');
    const after = SHOP.slice(icon);
    assert.ok(/onPress=\{\(\) => jumpTo\('skins'\)\}/.test(after), 'the scroll icon does not return to Skins');
  });

  test('the active tab is derived from the scroll position without per-frame state', () => {
    // The write is gated on a change: a `setSection` on every frame would re-render both pills and
    // every card at 60 Hz while a thumb is down.
    assert.ok(/setSection\(previous =>/.test(SHOP), 'the section write is not gated on a change');
    assert.ok(/onScroll=\{handleScroll\}/.test(SHOP), 'the scroll position does not drive the tabs');
  });

  test('the swipe hint is a hint, not a control', () => {
    const hint = SHOP.indexOf('<ScrollDownHint');
    assert.notEqual(hint, -1, 'the scroll-down hint is not drawn');
    assert.ok(/Swipe down/.test(SHOP), 'the hint lacks the wireframe’s label');
    assert.ok(/pointerEvents="none"/.test(SHOP), 'the hint can eat a press');
  });

  test('each card carries a way back to Home, and it is a house that goes to the house', () => {
    /*
     * `07_shop.json` draws no exit and its `flows` offer none, so the screen shipped with no way
     * out of the shop — the reported "locks you in the shop menu". Two controls, one per card,
     * on `settings.tsx`'s two-close precedent: the screen scrolls, so one would be off-screen
     * half the time.
     */
    const houses = SHOP.match(/glyph="house"/g) ?? [];
    assert.equal(houses.length, 2, `${houses.length} house control(s) drawn; both cards need one`);

    const replaces = SHOP.match(/router\.replace\('\/home'\)/g) ?? [];
    assert.equal(replaces.length, 2, `${replaces.length} press(es) go to Home; both controls must`);

    assert.ok(SHOP.includes('boxes.homeSkins'), 'the Skins card has no Home control');
    assert.ok(SHOP.includes('boxes.homePartner'), 'the Partner card has no Home control');
    assert.ok(/testID="shop-home-skins"/.test(SHOP), 'the Skins Home control has no test id');
    assert.ok(/testID="shop-home-partner"/.test(SHOP), 'the Partner Home control has no test id');

    // A house that means "wherever you came from" is the bug `select.tsx` and `customization.tsx`
    // both record: it made the one home symbol on those screens behave like a browser back button.
    assert.ok(!/router\.canGoBack\(\)/.test(SHOP), 'the Home control branches on history');
    assert.ok(!/router\.back\(\)/.test(SHOP), 'the Home control pops the stack');

    // Both invented rects must be mapped, not hand-placed, so the shell fit carries them.
    assert.ok(/local\(menuRect\(HOME_AFFORDANCE_SKINS, canvas, scale\), skinsCard\)/.test(SHOP), 'the Skins Home rect is not re-origined into its card');
    assert.ok(/local\(menuRect\(HOME_AFFORDANCE_PARTNER, canvas, scale\), partnerCard\)/.test(SHOP), 'the Partner Home rect is not re-origined into its card');
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Previews, and the mapping this screen must not read through             */
/* -------------------------------------------------------------------------- */

describe('the card previews', () => {
  test('skin previews come from the committed atlas', () => {
    assert.ok(/frameFor\(id, 'tap'\)/.test(SHOP), 'the skin preview is not the atlas’s tap frame');
    assert.ok(/useNoteSkinImage\(\)/.test(SHOP), 'the atlas is not decoded, or is decoded per card');
    assert.ok(/function SkinPreview\(/.test(SHOP), 'there is no clipped frame drawer');
  });

  test('the atlas is read by cosmetic id, not through the stale mapping', () => {
    // `ATLAS_SKIN_BY_COSMETIC` still maps pastel and tropical to null, so reading through
    // `atlasSkinFor` would give two of the three skin cards no preview at all.
    assert.ok(!/atlasSkinFor/.test(SHOP), 'the preview reads through the stale cosmetic→atlas mapping');
  });

  test('partner previews come from the total character registry', () => {
    assert.ok(/CHARACTERS\[id\]/.test(SHOP), 'the partner preview is not resolved through CHARACTERS');
    assert.ok(/import \{ CHARACTERS \} from '@\/render\/characters\/registry'/.test(SHOP), 'the registry is not imported');
  });

  test('the preview canvas is hidden from a screen reader', () => {
    // A Skia node has no accessibility surface; `Mascot.tsx`'s header hands this obligation to the
    // screen, and both platform flags are asserted because either alone leaves one platform
    // announcing a decorative creature.
    assert.ok(/accessibilityElementsHidden/.test(SHOP), 'the preview canvas is not hidden from the screen reader');
    assert.ok(/importantForAccessibility="no-hide-descendants"/.test(SHOP), 'the preview canvas lacks the Android flag');
  });

  test('a missing atlas image degrades rather than throwing', () => {
    // `useImage` returns null for the first frames. The card must draw without art, not crash.
    assert.ok(/if \(image === null\) return null;/.test(SHOP), 'the preview does not handle an undecoded sheet');
  });
});

/* -------------------------------------------------------------------------- */
/* 7. One audio owner, and no menu loop of this screen's own                  */
/* -------------------------------------------------------------------------- */

describe('the Shop does not own the menu loop', () => {
  test('no expo-audio import and no player creation', () => {
    assert.ok(!/from 'expo-audio'/.test(SHOP), 'app/shop.tsx imports expo-audio directly');
    assert.ok(!/createAudioPlayer/.test(SHOP), 'app/shop.tsx creates an audio player');
    assert.ok(!/startMenuBgm|useMenuBgm/.test(SHOP), 'app/shop.tsx starts the menu loop itself');
  });
});
