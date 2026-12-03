/**
 * The Skin Detail pop-up, read off disk — phase 6, milestone 9.
 *
 * `app/shop-item.tsx` cannot be imported by a Node test: it imports `react-native`, `expo-router`,
 * `expo-audio`, `@shopify/react-native-skia`, `react-native-reanimated` and `@/assets/registry`
 * (whose `require()` of a `.m4a`/`.png` throws under `tsx --test`). So this is the headless idiom
 * `menuScreens.test.ts`, `carousel.test.ts`, `shopScreen.test.ts`, `pose.test.ts` and
 * `registry.test.ts` all use: read the source, strip the comments, and assert about the code that is
 * actually there. A file beyond the milestone's declared list, for the reason milestones 6, 7 and 8
 * each added one — no route file can be imported here, so this is the only check this milestone can
 * have.
 *
 * # What it pins, and why each one rots silently otherwise
 *
 * 1. **The seven wireframe rects, all placed through `menuRect`**, with no percentage re-stated and
 *    no `Pct` spread into a style. A missing eye button or a hand-placed title is invisible in a
 *    diff and obvious only on a device this milestone cannot run.
 * 2. **Not a `DesignStage` root.** The stage root is opaque, so a pop-up built on it would hide the
 *    Shop the spec calls "dimmed/unchanged" — the whole point of a `transparentModal`. `scale` and
 *    `canvas` must therefore come from `computeStageRect`, which is the numeric claim that this
 *    screen is still laid out on the wireframe's grid.
 * 3. **One store read, and the purchase path the plan names**: `purchaseItem`, `purchaseMessage`,
 *    `purchaseActionLabel`, and no hand-written price — so the pop-up cannot word `5000`, `SOLD` or
 *    `Equip` differently from the Shop's own cards.
 * 4. **All five outcomes reachable.** `purchaseMessage` is total over `PURCHASE_OUTCOME_KINDS`
 *    (milestone 2's `economy.test.ts` proves the economy side; this file proves *this screen* routes
 *    every outcome to it rather than switching on a subset).
 * 5. **The preview draws real art, by cosmetic id.** `frameFor(id, …)` directly and **never**
 *    `atlasSkinFor`, which still maps Pastel and Tropical to `null` — reading through it would give
 *    two of the four skins no preview, which is the "purchase with no payoff" the phase plan's risk
 *    1 forbids. That is the single most valuable assertion here, because the wrong version
 *    typechecks.
 * 6. **The modal's obligations**: the preview canvas hidden from a screen reader, the close guarded
 *    by `canGoBack()`, the chime owning no audio session (`setAudioModeAsync` is `MenuBgmHost`'s and
 *    `useSongClock`'s, and calling it here would disturb the menu loop playing underneath).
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

import { PURCHASE_OUTCOME_KINDS, purchaseMessage, type PurchaseOutcome } from '../state/economy';
import { SKIN_DETAIL_LAYOUT } from './menuLayout';

/* -------------------------------------------------------------------------- */
/* Reading the screen and the layout                                          */
/* -------------------------------------------------------------------------- */

/** `app/shop-item.tsx`, resolved from this module's URL rather than the process cwd. */
const SCREEN_URL = new URL('../../app/shop-item.tsx', import.meta.url);
/** `app/_layout.tsx`, for the route registration. */
const LAYOUT_URL = new URL('../../app/_layout.tsx', import.meta.url);

function readText(url: URL): string {
  return readFileSync(fileURLToPath(url), 'utf8');
}

/**
 * A source file's live code: block comments, then line comments, removed.
 *
 * Not cosmetic. This screen's header *discusses* `atlasSkinFor`, the literal `1600`, `[Flavor text]`,
 * the `SOLD` label and the `skinSkin` helper the plan's prose names — so a naive scan finds the very
 * strings it asserts the absence of, in the explanation of why they are absent. The stripper is
 * `shopScreen.test.ts`'s.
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

const SCREEN_SOURCE = readText(SCREEN_URL);
const SCREEN = liveCodeOf(SCREEN_SOURCE);
const LAYOUT = liveCodeOf(readText(LAYOUT_URL));

/** Every rect the pop-up's spec gives it, by the table's own key. Seven of them. */
const SCREEN_KEYS = Object.keys(SKIN_DETAIL_LAYOUT);

/* -------------------------------------------------------------------------- */
/* 1. Substantial, and free of placeholders                                   */
/* -------------------------------------------------------------------------- */

describe('the pop-up ships no placeholder and no stand-in copy', () => {
  test('the stripped source is substantial, so the scans below mean something', () => {
    assert.ok(SCREEN.length > 3000, `app/shop-item.tsx stripped to ${SCREEN.length} chars — stripper broken?`);
  });

  test('no bracketed placeholder text', () => {
    // `[Flavor text]` is the spec's own placeholder; §3.1 bans it, and the catalogue supplies the
    // real line. Uppercase-only, for `menuScreens.test.ts`'s reason: an index expression is not a
    // placeholder.
    const found = SCREEN.match(/\[[A-Z][A-Z0-9 _/:-]*\]/g) ?? [];
    assert.deepEqual(found, [], `app/shop-item.tsx contains what looks like a bracketed placeholder: ${found.join(', ')}`);
  });

  test('no "phase 6 replaces", "coming soon" or "placeholder" copy', () => {
    assert.ok(!/phase 6 replaces/i.test(SCREEN), 'the screen still says "phase 6 replaces"');
    assert.ok(!/coming soon/i.test(SCREEN), 'the screen says "coming soon"');
    assert.ok(!/placeholder/i.test(SCREEN), 'the screen says "placeholder"');
  });

  test('the name and the flavour come from the catalogue, not from literals', () => {
    // `08_skin_detail_popup.json` writes "Tropical" and `[Flavor text]`; both are catalogue data.
    assert.ok(/titleFor\(item\.id\)/.test(SCREEN), 'the title does not come from titleFor');
    assert.ok(/item\.flavour/.test(SCREEN), 'the flavour does not come from the catalogue entry');
    // Quoted literals only: `colors.textPrimary` is a theme token, not the catalogue's "Primary".
    for (const literal of ['Tropical', 'Pastel', 'Primary', 'Vesper', 'Mascot']) {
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

describe('every one of the pop-up’s seven rects is placed through menuRect', () => {
  test('no literal 1600, no wireframe field read directly, no spread Pct', () => {
    assert.ok(!/\b1600\b/.test(SCREEN), 'app/shop-item.tsx hard-codes the 1600-px canvas');
    assert.ok(!/bounds_pct/.test(SCREEN), 'app/shop-item.tsx reads a wireframe field directly');
    // The bug `menuRect`'s docstring names: `x`/`y` are not style properties, so a spread
    // typechecks and every box lands at the stage's top-left corner.
    assert.ok(!/\.\.\.[A-Z_]+_LAYOUT\./.test(SCREEN), 'a layout Pct is spread into a style');
  });

  test('imports the table and the one conversion from milestone 1’s module', () => {
    assert.ok(
      /import \{[^}]*SKIN_DETAIL_LAYOUT[^}]*\} from '@\/ui\/menuLayout'/.test(SCREEN),
      'SKIN_DETAIL_LAYOUT is not imported',
    );
    assert.ok(/import \{[^}]*menuRect[^}]*\} from '@\/ui\/menuLayout'/.test(SCREEN), 'menuRect is not imported');
  });

  test('every key in SKIN_DETAIL_LAYOUT is referenced, and menuRect is called for each', () => {
    // The count is asserted first so a table that lost a key cannot make this pass by iterating
    // fewer times. Seven is `08_skin_detail_popup.json`'s element count and `menuLayout.test.ts`
    // already audits the table against the spec file itself.
    assert.equal(SCREEN_KEYS.length, 7, `SKIN_DETAIL_LAYOUT has ${SCREEN_KEYS.length} keys, not 7`);
    for (const key of SCREEN_KEYS) {
      assert.ok(SCREEN.includes(`SKIN_DETAIL_LAYOUT.${key}`), `the screen never places SKIN_DETAIL_LAYOUT.${key}`);
    }

    const calls = SCREEN.match(/menuRect\(/g) ?? [];
    assert.ok(calls.length >= 7, `app/shop-item.tsx calls menuRect only ${calls.length} time(s) for seven rects`);
  });

  test('card children are re-origined rather than double-offset', () => {
    // `MenuCard`, `IconButton` and `PillButton` are absolute, so a child placed with its *stage*
    // `left`/`top` lands double-offset (`IconButton.tsx` records the trap). The `local` helper is
    // what prevents it, and it is applied to every child of the card.
    assert.ok(/function local\(/.test(SCREEN), 'there is no card-local origin helper');
    const localised = SCREEN.match(/local\(/g) ?? [];
    assert.ok(localised.length >= 7, `only ${localised.length} rect(s) are re-origined into the card`);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. The stage arithmetic, without an opaque DesignStage root                */
/* -------------------------------------------------------------------------- */

describe('the pop-up computes its own stage metrics', () => {
  test('it is not a DesignStage, because the Shop underneath must stay visible', () => {
    // `DesignStage`'s root is `colors.letterbox`, which is opaque: a stage-sized pop-up would hide
    // the "dimmed/unchanged Shop screen" the spec draws behind the modal. `app/pause.tsx` records
    // the same reason for the same shape.
    assert.ok(!/DesignStage/.test(SCREEN), 'app/shop-item.tsx is built on the opaque DesignStage');
  });

  test('metrics come from the pure computeStageRect, on the window and the insets', () => {
    assert.ok(
      /import \{ computeStageRect \} from '@\/ui\/stageMetrics'/.test(SCREEN),
      'computeStageRect is not imported from the React-Native-free module',
    );
    assert.ok(/computeStageRect\(window, insets\)/.test(SCREEN), 'the metrics are not computed from the window and its insets');
    assert.ok(/useWindowDimensions\(\)/.test(SCREEN), 'the window is never measured');
    assert.ok(/useSafeAreaInsets\(\)/.test(SCREEN), 'the safe-area insets are never read');
  });

  test('the scrim is the token minted for this spec’s "dimmed" background', () => {
    assert.ok(/backgroundColor: neon\.scrim/.test(SCREEN), 'the scrim does not use neon.scrim');
  });
});

/* -------------------------------------------------------------------------- */
/* 3b. The modal fit — the reported "the pop-up is too small"                 */
/* -------------------------------------------------------------------------- */

describe('the pop-up is fitted, and its type with it', () => {
  test('it asks for the modal fit, through the one shell module', () => {
    /*
     * `modal_card` is 20 % × 40 % of the canvas, so kept literally the card covers about a third of
     * a phone's stage and its 18 px flavour text lands near 7 dp. The fit is the fix, and it is a
     * **derivation on top of** `SKIN_DETAIL_LAYOUT` rather than an edit to it: decision 1 keeps the
     * table wireframe-true and `menuLayout.test.ts` audits it in four directions.
     */
    assert.ok(/import \{[^}]*modalFitFor[^}]*\} from '@\/ui\/screenShell'/.test(SCREEN), 'modalFitFor is not imported from the shell module');
    assert.ok(/modalFitFor\(SKIN_DETAIL_LAYOUT, \['modalCard'\]/.test(SCREEN), 'the fit does not union the card');
    assert.ok(/MODAL_SHELL_INSET/.test(SCREEN), 'the fit uses no named modal inset');
  });

  test('every rect is converted against the fitted canvas, and none is hand-placed', () => {
    const fitted = SCREEN.match(/menuRect\(SKIN_DETAIL_LAYOUT\.\w+, fittedCanvas, scale\)/g) ?? [];
    assert.equal(fitted.length, 7, `${fitted.length} of the seven rects are converted against the fitted canvas`);
    // The unfitted canvas must not survive anywhere in the placement: one set of boxes, one space.
    assert.ok(!/menuRect\(SKIN_DETAIL_LAYOUT\.\w+, canvas, scale\)/.test(SCREEN), 'a rect is still placed against the unfitted canvas');
  });

  test('the type tracks the fitted scale — otherwise it is a big card with tiny text', () => {
    /*
     * The card grows twice (`modalFitFor`), so the design px that size its type have to grow twice
     * too. The kit components take `scale` as a prop (`PillButton`'s convention) and are handed
     * `drawScale`; the two card components here take the fitted number under its own name, so a
     * call site cannot pass the stage's `scale` by habit.
     *
     * The failure this guards is the one that typechecks: a large modal whose flavour text is
     * unreadable because the fonts were left on the unfitted scale.
     */
    assert.ok(/drawScale/.test(SCREEN), 'there is no fitted design-px → screen-px scale');

    // Both cards are handed the fitted number, and the toast still takes `scale`.
    const cards = SCREEN.match(/drawScale=\{drawScale\}/g) ?? [];
    assert.equal(cards.length, 2, `${cards.length} card(s) take the fitted scale; the pop-up and the refusal both must`);
    assert.ok(/<Toast[^>]*scale=\{drawScale\}/.test(SCREEN), 'the toast was left on the unfitted scale');

    // The two spec font sizes and the card radius are design px, so they multiply it.
    assert.ok(/SKIN_NAME_FONT_PX \* drawScale/.test(SCREEN), 'the title does not scale the spec’s 26 px');
    assert.ok(/FLAVOR_FONT_PX \* drawScale/.test(SCREEN), 'the flavour does not scale the spec’s 18 px');
    assert.ok(/radii\.modal \* drawScale/.test(SCREEN), 'the card radius does not scale');
    // And the pill inside the card, whose `scale` prop the kit defines.
    assert.ok(/scale=\{drawScale\}/.test(SCREEN), 'the price pill was left on the unfitted scale');
  });

  test('the drawing sits inside a wrapper offset by the fit’s origin', () => {
    // The same two-step `DesignStage` performs: fitted canvas for the arithmetic, an offset wrapper
    // for the drawing. Without the wrapper the card lands at the stage's top-left.
    assert.ok(/left: fit\.originX \* scale/.test(SCREEN), 'the fitted wrapper takes no x origin');
    assert.ok(/top: fit\.originY \* scale/.test(SCREEN), 'the fitted wrapper takes no y origin');
    assert.ok(/width: fittedCanvas\.width \* scale/.test(SCREEN), 'the fitted wrapper is not sized to the fitted canvas');
  });

  test('it is still not a DesignStage — the Shop underneath must stay visible', () => {
    // The whole reason the fit is derived here rather than handed in: `DesignStage`'s root is
    // opaque, and a shell fit on top of it would fill the screen with the modal.
    assert.ok(!/DesignStage/.test(SCREEN), 'the fit arrived by making the pop-up a DesignStage');
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The store, the purchase, and the button’s words                         */
/* -------------------------------------------------------------------------- */

describe('the purchase flow', () => {
  test('exactly one store read, on the documented shape', () => {
    const reads = SCREEN.match(/useSyncExternalStore\(/g) ?? [];
    assert.equal(reads.length, 1, `the screen reads ${reads.length} stores; one is the claim`);
    assert.ok(
      /useSyncExternalStore\(subscribe, snapshot, snapshot\)/.test(SCREEN),
      'the store read is not the documented (subscribe, snapshot, snapshot) shape',
    );
    assert.ok(
      /import \{ equipItem, purchaseItem, snapshot, subscribe \} from '@\/state\/store'/.test(SCREEN),
      'the store is not imported with both write paths the button can take',
    );
  });

  test('the pressed button buys, and every outcome goes to the one message map', () => {
    assert.ok(/purchaseItem\(itemId\)/.test(SCREEN), 'the price button does not call purchaseItem');
    assert.ok(/purchaseMessage\(outcome\)/.test(SCREEN), 'the outcome is not routed through purchaseMessage');
    assert.ok(
      /import \{[^}]*purchaseMessage[^}]*\} from '@\/state\/economy'/.test(SCREEN),
      'purchaseMessage is not imported from the economy',
    );
    // The outcome kind is never tested to choose words — only to choose whether the chime plays.
    // A `switch` on outcome kinds here would be a second copy of the map, free to drift.
    const kindsCompared = SCREEN.match(/outcome\.kind ===/g) ?? [];
    assert.equal(kindsCompared.length, 1, `the screen branches on ${kindsCompared.length} outcome kinds; only 'purchased' earns a branch`);
    assert.ok(/outcome\.kind === 'purchased'/.test(SCREEN), 'the purchased branch is missing, so the chime cannot be gated on it');
  });

  test('an owned shelf item equips, because that is what its label says', () => {
    /*
     * The reported defect: the button read `Equip` for an owned item and called `purchaseItem`,
     * which answered `already-owned` and changed nothing. The branch is **owned and not SOLD**
     * rather than "owned and priced", so `primary` (SOLD *and* owned) keeps producing the
     * `sold-out` outcome the shelf promises, while Default and Mascot — owned, on no shelf, and
     * unpriced — equip rather than being labelled and answered as sold out.
     */
    assert.ok(/equipItem\(resolved\.kind, resolved\.id\)/.test(SCREEN), 'the owned path does not equip');
    assert.ok(
      /!resolved\.soldOut && owns\(app\.profile, resolved\.kind, resolved\.id\)/.test(SCREEN),
      'the equip branch is not gated on being owned and not SOLD',
    );
    assert.ok(
      /KIT_CONTROLS\.equip/.test(SCREEN),
      'an equip from the pop-up is not logged as an equip, so test-kit task 3 cannot see it',
    );
    assert.ok(/equipConfirmationMessage\(/.test(SCREEN), 'an equip has no confirmation, so the press looks dead');
    // The write goes through the store's one equip path, never through the profile object.
    assert.ok(!/profile\.equipped\s*=/.test(SCREEN), 'the pop-up writes the equipped cosmetics directly');
  });

  test('all five outcome kinds have a line the screen can show', () => {
    // `economy.ts` is Node-loadable, so the totality is checked by *calling* it rather than by
    // scanning for the words. A sixth kind added there without a line fails to compile and this
    // loop would fail to run; a kind whose line went missing is what this catches.
    assert.equal(PURCHASE_OUTCOME_KINDS.length, 5, `economy has ${PURCHASE_OUTCOME_KINDS.length} outcome kinds, not 5`);

    const outcomes: Record<(typeof PURCHASE_OUTCOME_KINDS)[number], PurchaseOutcome> = {
      purchased: { kind: 'purchased', itemId: 'pastel', coinsAfter: 5123 },
      insufficient: { kind: 'insufficient', itemId: 'partner-one', price: 10000, coins: 123 },
      'already-owned': { kind: 'already-owned', itemId: 'pastel' },
      'sold-out': { kind: 'sold-out', itemId: 'primary' },
      'unknown-item': { kind: 'unknown-item', itemId: 'banana' },
    };

    for (const kind of PURCHASE_OUTCOME_KINDS) {
      const line = purchaseMessage(outcomes[kind]);
      assert.ok(line.length > 0, `the ${kind} outcome has no line for the toast`);
    }

    // The refusal card uses the same map, so a garbage id deep-linked into the route says the same
    // thing a race would — and does not draw an empty modal.
    assert.ok(
      /purchaseMessage\(\{ kind: 'unknown-item', itemId \}\)/.test(SCREEN),
      'the refusal state does not use the unknown-item line',
    );
    assert.ok(/item === null \?/.test(SCREEN), 'a missing catalogue entry is not branched on, so the screen would crash or draw empty');
  });

  test('the button is labelled by the function the Shop’s cards use', () => {
    assert.ok(
      /import \{[^}]*purchaseActionLabel[^}]*\} from '@\/state\/economy'/.test(SCREEN),
      'purchaseActionLabel is not imported',
    );
    assert.ok(/purchaseActionLabel\(profile, item\.kind, item\.id\)/.test(SCREEN), 'the button label is not purchaseActionLabel');
    // A hand-written price anywhere would be the drift that function exists to stop.
    assert.ok(!/['"]5000['"]|['"]5,000['"]|['"]10,000['"]/.test(SCREEN), 'a price is written as a literal');
    assert.ok(!/['"]SOLD['"]/.test(SCREEN), 'the SOLD label is written as a literal instead of coming from the economy');
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The preview draws real art                                              */
/* -------------------------------------------------------------------------- */

describe('the preview', () => {
  test('the skin frames are read by cosmetic id, never through the stale mapping', () => {
    // `ATLAS_SKIN_BY_COSMETIC` still maps pastel and tropical to null, so `atlasSkinFor` would give
    // two of the four skins no preview at all. `shop.tsx` records the same resolution for its cards.
    assert.ok(/frameFor\(item\.id, 'tap'\)/.test(SCREEN), 'the detail preview is not the atlas’s tap frame');
    assert.ok(/frameFor\(item\.id, noteType\)/.test(SCREEN), 'the in-play strip does not read one frame per note type');
    assert.ok(!/atlasSkinFor/.test(SCREEN), 'the preview reads through the stale cosmetic→atlas mapping');
    assert.ok(!/skinSkin/.test(SCREEN), 'the screen uses skinSkin, which does not exist in this repository');
  });

  test('the in-play strip walks NOTE_TYPES, so a sixth note type cannot be forgotten', () => {
    assert.ok(/NOTE_TYPES\.map\(/.test(SCREEN), 'the strip is not built from NOTE_TYPES');
    assert.ok(
      /import \{[^}]*NOTE_TYPES[^}]*\} from '@\/assets\/types'/.test(SCREEN),
      'NOTE_TYPES is not imported from the asset vocabulary',
    );
  });

  test('partners come from the total character registry', () => {
    assert.ok(/CHARACTERS\[item\.id\]/.test(SCREEN), 'the partner preview is not resolved through CHARACTERS');
    assert.ok(
      /import \{ CHARACTERS \} from '@\/render\/characters\/registry'/.test(SCREEN),
      'the character registry is not imported',
    );
    assert.ok(/stillClock/.test(SCREEN), 'a partner has no still state, so equipping one would always animate');
  });

  test('the eye toggles, and the state is visible rather than one-way', () => {
    assert.ok(/glyph="eye"/.test(SCREEN), 'the preview button does not draw the eye glyph');
    assert.ok(/previous => !previous/.test(SCREEN), 'the preview does not toggle, so it is a dead end');
    assert.ok(/highlighted=\{showingInPlay\}/.test(SCREEN), 'the eye does not show whether the preview is on');
  });

  test('the swap has one short emphasis, and no per-frame React state', () => {
    assert.ok(/withSequence\(/.test(SCREEN), 'the preview swap has no emphasis');
    assert.ok(/withTiming\(/.test(SCREEN), 'the emphasis is not timed');
    assert.ok(!/setState|useState\(showingInPlay/.test(SCREEN), 'a shared value has been lifted into React state');
  });

  test('the preview is hidden from a screen reader', () => {
    // A Skia node has no accessibility surface. Both platform flags are asserted because either one
    // alone leaves one platform announcing a decorative drawing.
    assert.ok(/accessibilityElementsHidden/.test(SCREEN), 'the preview is not hidden from the screen reader');
    assert.ok(
      /importantForAccessibility="no-hide-descendants"/.test(SCREEN),
      'the preview lacks the Android flag',
    );
  });

  test('a missing atlas image degrades rather than throwing', () => {
    // `useNoteSkinImage` returns null for the first frames after mount.
    assert.ok(/if \(image === null\) return null;/.test(SCREEN), 'the preview does not handle an undecoded sheet');
    assert.ok(/useNoteSkinImage\(\)/.test(SCREEN), 'the atlas is not decoded, or is decoded per tile');
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Close, and the audio this screen is allowed to own                      */
/* -------------------------------------------------------------------------- */

describe('closing, and the chime’s limits', () => {
  test('close pops the modal when it can, and lands on the Shop when it cannot', () => {
    // The plan's prose says `router.back()`; `economy.ts` explicitly allows a deep link straight to
    // `/shop-item?item=…`, where there is no history to pop.
    assert.ok(/router\.canGoBack\(\)/.test(SCREEN), 'the close does not guard against having no history');
    assert.ok(/router\.replace\('\/shop'\)/.test(SCREEN), 'a deep-linked pop-up has no way back to the Shop');
    const glyphs = SCREEN.match(/glyph="x"/g) ?? [];
    assert.equal(glyphs.length, 2, `${glyphs.length} close buttons drawn; the card and the refusal each need one`);
  });

  test('the scrim does not dismiss — the wireframe’s only drawn way out is X', () => {
    // A pressable backdrop would be an exit no annotation or flow describes.
    assert.ok(!/scrim[\s\S]{0,40}onPress/.test(SCREEN), 'the scrim eats a press to dismiss the modal');
  });

  test('the chime is created once per mount and released on unmount', () => {
    // `createAudioPlayer` never releases itself (`useSongClock.ts`), so the cleanup is load-bearing.
    assert.ok(/createAudioPlayer\(SFX\['purchase-chime'\]\)/.test(SCREEN), 'the purchase chime is not created from the registry’s SFX');
    assert.ok(/\.remove\(\)/.test(SCREEN), 'the chime player is never released');
    assert.ok(/\}, \[\]\);/.test(SCREEN), 'the chime’s lifetime is not keyed to the mount');
  });

  test('it owns no audio session and no menu loop', () => {
    // `setAudioModeAsync` is global: calling it here would disturb `MenuBgmHost`'s loop, which is
    // playing on this very route (`menuBgm.ts` allowlists `/shop-item`). And the loop itself is the
    // host’s, never a screen’s.
    assert.ok(!/setAudioModeAsync/.test(SCREEN), 'the pop-up changes the global audio session');
    assert.ok(!/startMenuBgm|MenuBgmHost/.test(SCREEN), 'the pop-up starts or hosts the menu loop');
    assert.ok(!/\.loop\s*=/.test(SCREEN), 'the pop-up turns the chime into a loop');
  });
});

/* -------------------------------------------------------------------------- */
/* 7. The route registration                                                  */
/* -------------------------------------------------------------------------- */

describe('the pop-up is registered as a transparent modal', () => {
  test('app/_layout.tsx declares the shop-item screen', () => {
    assert.ok(/name="shop-item"/.test(LAYOUT), 'app/_layout.tsx does not register the shop-item route');
  });

  test('it is a fade-over transparent modal with no dismiss gesture', () => {
    const at = LAYOUT.indexOf('name="shop-item"');
    assert.notEqual(at, -1, 'the shop-item screen is missing, so the scans below would pass vacuously');
    const options = LAYOUT.slice(at, at + 400);

    assert.ok(/presentation: 'transparentModal'/.test(options), 'the pop-up is not a transparent modal, so it would hide the Shop');
    assert.ok(/animation: 'fade'/.test(options), 'the pop-up does not fade');
    assert.ok(/headerShown: false/.test(options), 'the pop-up draws a header');
    assert.ok(/gestureEnabled: false/.test(options), 'a swipe could dismiss a pop-up whose only drawn exit is X');
  });

  test('every modal is registered, and none is a plain push target', () => {
    // Phase 6 registered `/pause` and `/shop-item`; phase 8's milestone 5 added `/seq`, which is the
    // third and is decision 7's. The count is therefore three — this assertion is milestone 9's and
    // **phase 8 milestone 5 changes it**, deliberately and not as a tidy-up. It is asserted as a
    // count of the *presentation option* rather than a list of names, because that is the claim this
    // file is making: a modal is a transparent one. `/seq`'s own registration — its fade, its
    // disabled gesture — is `seqScreen.test.ts`'s, one file over.
    const modals = LAYOUT.match(/presentation: 'transparentModal'/g) ?? [];
    assert.equal(
      modals.length,
      3,
      `${modals.length} transparent modal(s) registered; /pause, /shop-item and /seq are the three`,
    );
    for (const name of ['pause', 'shop-item', 'seq']) {
      assert.ok(new RegExp(`name="${name}"`).test(LAYOUT), `the ${name} route is not registered`);
    }
  });
});
