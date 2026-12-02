/**
 * The catalogue — phase 6, milestone 2.
 *
 * Four claims, and they are the four ways `cosmetics.ts` can be wrong in a way a screen would
 * display rather than report:
 *
 * 1. every price and every SOLD matches `07_shop.json` (read from the committed file, not restated
 *    here), so a typo in a price is a red test;
 * 2. **Primary is owned and SOLD at once** — the plan's risk 2, the pair that a "SOLD ⇒ not owned"
 *    model silently breaks;
 * 3. the atlas mapping says `null` for exactly the two skins milestone 3 draws, which is the
 *    deferred compiler trap rather than a removed one;
 * 4. no display string contains a `[`, the on-device pass condition for placeholder text.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import {
  ATLAS_SKIN_BY_COSMETIC,
  CATALOGUE,
  COSMETIC_PARTNER_IDS,
  COSMETIC_SKIN_IDS,
  CUSTOMIZATION_PARTNER_ORDER,
  CUSTOMIZATION_SKIN_ORDER,
  INITIAL_EQUIPPED,
  INITIAL_OWNED_PARTNERS,
  INITIAL_OWNED_SKINS,
  SHOP_PARTNER_ORDER,
  SHOP_SKIN_ORDER,
  atlasSkinFor,
  cosmeticFor,
  cosmeticIdsFor,
  titleFor,
  type CosmeticPartnerId,
  type CosmeticSkinId,
  type ItemId,
} from '@/state/cosmetics';
import { SKIN_IDS } from '@/assets/types';

/* -------------------------------------------------------------------------- */
/* The wireframe                                                              */
/* -------------------------------------------------------------------------- */

type ShopItem = { id: string; name: string; price: string; state: string };
type ShopGrid = { id: string; items: ShopItem[] };

const shop = JSON.parse(
  readFileSync(new URL('../../../wireframes/07_shop.json', import.meta.url), 'utf8'),
) as { elements: ShopGrid[] };

function grid(id: 'skins_grid' | 'partners_grid'): ShopItem[] {
  const element = shop.elements.find(candidate => candidate.id === id);
  assert.ok(element !== undefined, `07_shop.json has no ${id}`);
  return element.items;
}

/** The coin figure the wireframe prints, as a number — `10,000` and `5000` both parse. */
function priceOf(item: ShopItem): number | 'SOLD' {
  return item.price === 'SOLD' ? 'SOLD' : Number(item.price.replace(/,/g, ''));
}

/* -------------------------------------------------------------------------- */
/* The catalogue                                                              */
/* -------------------------------------------------------------------------- */

describe('the catalogue', () => {
  test('every key is its entry’s own id, and every id tuple is covered', () => {
    for (const [key, item] of Object.entries(CATALOGUE)) {
      assert.equal(item.id, key, `${key}: the entry's id is ${item.id}`);
    }
    for (const id of [...COSMETIC_SKIN_IDS, ...COSMETIC_PARTNER_IDS]) {
      assert.ok(Object.hasOwn(CATALOGUE, id), `${id} is in an id tuple but not in the catalogue`);
    }
    assert.equal(Object.keys(CATALOGUE).length, COSMETIC_SKIN_IDS.length + COSMETIC_PARTNER_IDS.length);
  });

  test('a priced item is an integer above zero, and a SOLD one has no price', () => {
    for (const item of Object.values(CATALOGUE)) {
      if (item.soldOut) {
        assert.equal(item.price, null, `${item.id} is SOLD and priced ${item.price}`);
      } else if (item.price !== null) {
        assert.ok(Number.isInteger(item.price), `${item.id}'s price ${item.price} is not an integer`);
        assert.ok(item.price > 0, `${item.id}'s price ${item.price} is not positive`);
      }
    }
  });

  test('the skins shelf is 07_shop.json’s three cards, in its order and at its prices', () => {
    const cards = grid('skins_grid');
    assert.equal(SHOP_SKIN_ORDER.length, cards.length, 'the shop draws a different number of skills');

    SHOP_SKIN_ORDER.forEach((id, index) => {
      const card = cards[index];
      assert.ok(card !== undefined, `the wireframe has no skin card at ${index}`);
      const item = CATALOGUE[id];
      // The wireframe's names are the catalogue's titles — one of the two is redundant, and this
      // is what keeps them the same one.
      assert.equal(item.title, card.name, `card ${index}: title ${item.title} vs ${card.name}`);
      const expected = priceOf(card);
      assert.equal(
        expected === 'SOLD' ? 'SOLD' : item.price,
        expected,
        `${id}: price ${item.price} vs the wireframe's ${expected}`,
      );
      assert.equal(item.soldOut, expected === 'SOLD', `${id}: soldOut disagrees with the wireframe`);
    });
  });

  test('the partner shelf is 07_shop.json’s two cards, with Vesper priced by the recorded deviation', () => {
    /*
     * The sketch draws `partner_two` SOLD, and this build sells it. That is the one shelf cell
     * where the catalogue deliberately disagrees with the wireframe, and the reason is written in
     * `cosmetics.ts`'s header: kept SOLD **and** unowned, the partner is unreachable from both the
     * Shop and Customization, which is the reported defect. So the card's *order* is still the
     * sketch's and its *price* is the sketch's own partner price — only its state is the build's.
     *
     * Written as an explicit exception rather than a skip: a second disagreement appearing here
     * fails the loop, which is what keeps "one recorded deviation" a fact rather than a claim.
     */
    const cards = grid('partners_grid');
    assert.equal(SHOP_PARTNER_ORDER.length, cards.length, 'the shop draws a different number of partners');

    const DEVIATION = 'partner-two';

    SHOP_PARTNER_ORDER.forEach((id, index) => {
      const card = cards[index];
      assert.ok(card !== undefined, `the wireframe has no partner card at ${index}`);
      const item = CATALOGUE[id];
      const expected = priceOf(card);

      if (id === DEVIATION) {
        assert.equal(expected, 'SOLD', 'the wireframe no longer draws Vesper SOLD; this exception is stale');
        assert.equal(item.soldOut, false, 'Vesper is SOLD again, so it is unreachable from both screens');
        assert.equal(typeof item.price, 'number', 'Vesper has no price, so the shop cannot sell it');
        return;
      }

      assert.equal(
        expected === 'SOLD' ? 'SOLD' : item.price,
        expected,
        `${id}: price ${item.price} vs the wireframe's ${expected}`,
      );
      assert.equal(item.soldOut, expected === 'SOLD', `${id}: soldOut disagrees with the wireframe`);
    });
  });

  test('the customization orders are the whole catalogue, skins in the wireframe’s order', () => {
    assert.deepEqual([...CUSTOMIZATION_SKIN_ORDER], [...COSMETIC_SKIN_IDS]);
    assert.deepEqual([...CUSTOMIZATION_SKIN_ORDER], ['default', 'primary', 'pastel', 'tropical']);
    assert.equal(CUSTOMIZATION_SKIN_ORDER[0], 'default', '10_customization_menu.json selects Default');
    // Three, where that wireframe draws two: the Mascot card is the recorded deviation, and it has
    // to be the equipped partner's card or the screen cannot show what is equipped.
    assert.deepEqual([...CUSTOMIZATION_PARTNER_ORDER], [...COSMETIC_PARTNER_IDS]);
    assert.equal(CUSTOMIZATION_PARTNER_ORDER[0], INITIAL_EQUIPPED.partner);
  });

  test('a non-skin item is not on the skins shelf, and a non-partner is not on the partner shelf', () => {
    assert.deepEqual([...cosmeticIdsFor('skin')], [...COSMETIC_SKIN_IDS]);
    assert.deepEqual([...cosmeticIdsFor('partner')], [...COSMETIC_PARTNER_IDS]);
    for (const id of SHOP_SKIN_ORDER) assert.equal(CATALOGUE[id].kind, 'skin', id);
    for (const id of SHOP_PARTNER_ORDER) assert.equal(CATALOGUE[id].kind, 'partner', id);
  });
});

/* -------------------------------------------------------------------------- */
/* First launch                                                               */
/* -------------------------------------------------------------------------- */

describe('first launch', () => {
  test('the equipped skin and partner are both owned', () => {
    assert.ok(
      (INITIAL_OWNED_SKINS as readonly string[]).includes(INITIAL_EQUIPPED.skin),
      `equipped ${INITIAL_EQUIPPED.skin} is not owned`,
    );
    assert.ok(
      (INITIAL_OWNED_PARTNERS as readonly string[]).includes(INITIAL_EQUIPPED.partner),
      `equipped ${INITIAL_EQUIPPED.partner} is not owned`,
    );
  });

  test('Primary is owned AND sold out — the plan’s risk 2, as one assertion', () => {
    // 07_shop.json draws its card SOLD; 10_customization_menu.json draws it `available` with
    // Default selected. Both at once, or Customization greys out a skin the player has.
    assert.ok((INITIAL_OWNED_SKINS as readonly string[]).includes('primary'));
    assert.equal(CATALOGUE.primary.soldOut, true);
    assert.equal(CATALOGUE.primary.price, null);
  });

  test('exactly the two atlas rows are owned, and only Mascot among the partners', () => {
    assert.deepEqual([...INITIAL_OWNED_SKINS], ['default', 'primary']);
    assert.deepEqual([...INITIAL_OWNED_PARTNERS], ['mascot']);
  });
});

/* -------------------------------------------------------------------------- */
/* The atlas mapping                                                          */
/* -------------------------------------------------------------------------- */

describe('the cosmetic → atlas mapping', () => {
  test('is defined for all four skins, and every non-null row is a real SkinId', () => {
    const rows = Object.keys(ATLAS_SKIN_BY_COSMETIC).sort();
    assert.deepEqual(rows, [...COSMETIC_SKIN_IDS].sort());

    // The catalogue's half of `render/noteSkin.test.ts`'s claim: the atlas `SkinId` tuple and the
    // cosmetic shelf are **the same four ids in the same order**, which is what lets a cosmetic id
    // reach an atlas row without a lookup table. Asserted here, against the live tuple, where a
    // fifth cosmetic skin with no atlas row or a reordered pair becomes a red test rather than a
    // note drawn in the wrong palette. This is the assertion that replaces the stale
    // `['default', 'primary']` copy — see the namespace test below.
    assert.deepEqual([...SKIN_IDS], [...COSMETIC_SKIN_IDS]);

    for (const [id, row] of Object.entries(ATLAS_SKIN_BY_COSMETIC)) {
      if (row !== null) {
        assert.ok(
          (SKIN_IDS as readonly string[]).includes(row),
          `${id} maps to ${row}, which is not in SKIN_IDS`,
        );
        assert.equal(atlasSkinFor(id as CosmeticSkinId), row);
      }
    }
  });

  test('the two owned skins draw; the two purchasable ones have no row until milestone 3', () => {
    // The deferred compiler trap. When milestone 3 lands the atlas rows, these two assertions flip
    // to non-null and `ATLAS_SKIN_BY_COSMETIC` narrows to `Record<CosmeticSkinId, SkinId>` — at
    // which point the *type* is the proof and this test is what nags until then.
    assert.equal(atlasSkinFor('default'), 'default');
    assert.equal(atlasSkinFor('primary'), 'primary');
    assert.equal(atlasSkinFor('pastel'), null);
    assert.equal(atlasSkinFor('tropical'), null);
  });

  test('every owned skin has a row, so first-launch gameplay can draw what is equipped', () => {
    // The consequence that matters: equipping any skin the player owns at first launch changes
    // what gameplay draws. A null here would mean a purchase with no payoff *and* no default.
    for (const id of INITIAL_OWNED_SKINS) {
      assert.notEqual(atlasSkinFor(id), null, `${id} is owned but has no atlas row`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Copy                                                                       */
/* -------------------------------------------------------------------------- */

describe('the display copy', () => {
  test('no title or flavour line contains a bracket — §3.1’s ban on placeholder text', () => {
    for (const item of Object.values(CATALOGUE)) {
      assert.ok(!item.title.includes('['), `${item.id}'s title contains a bracket: ${item.title}`);
      assert.ok(!item.flavour.includes('['), `${item.id}'s flavour contains a bracket`);
      assert.ok(item.flavour.length > 0, `${item.id} has no flavour line`);
      assert.ok(!item.flavour.includes(']'));
    }
  });

  test('the two partner names are real names, since the wireframe writes [NAME]', () => {
    for (const id of COSMETIC_PARTNER_IDS) {
      const title = titleFor(id);
      assert.ok(title.length > 1, `${id} has no title`);
      assert.ok(!/^\[.*\]$/.test(title), `${id} is still the wireframe's placeholder`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Lookups                                                                    */
/* -------------------------------------------------------------------------- */

describe('cosmeticFor', () => {
  test('finds every catalogue id', () => {
    for (const id of Object.keys(CATALOGUE) as ItemId[]) {
      assert.equal(cosmeticFor(id)?.id, id);
    }
  });

  test('is null for a garbage id and for an Object.prototype name', () => {
    // `Object.hasOwn` rather than `id in CATALOGUE`: `'toString' in CATALOGUE` is true, and a
    // deep-linked `?item=toString` would then buy a function.
    assert.equal(cosmeticFor('banana'), null);
    assert.equal(cosmeticFor(''), null);
    assert.equal(cosmeticFor('toString'), null);
    assert.equal(cosmeticFor('__proto__'), null);
  });

  test('the catalogue and its orders are frozen', () => {
    assert.ok(Object.isFrozen(CATALOGUE));
    assert.ok(Object.isFrozen(CATALOGUE.pastel));
    assert.ok(Object.isFrozen(SHOP_SKIN_ORDER));
    assert.ok(Object.isFrozen(CUSTOMIZATION_PARTNER_ORDER));
    assert.throws(() => {
      (CATALOGUE as Record<string, unknown>).pastel = {};
    }, TypeError);
  });

  test('the partner ids are a different namespace from the atlas SkinIds', () => {
    // A structural claim, cheap to state: no cosmetic partner id is an atlas row. That is the whole
    // of what this test was ever establishing. It used to close with
    // `assert.deepEqual([...SKIN_IDS], ['default', 'primary'])`, which was a second, accidental copy
    // of the atlas tuple: phase 6's milestone 3 widened `SKIN_IDS` to its four rows, so the line went
    // red for a reason that had nothing to do with partner ids. It is gone rather than updated —
    // `SKIN_IDS.length === 4` would be a tautology, since `as const` gives `.length` the literal type
    // `4`, and the live claim (the two tuples are one set) is now asserted in the mapping test above.
    for (const id of COSMETIC_PARTNER_IDS as readonly CosmeticPartnerId[]) {
      assert.ok(!(SKIN_IDS as readonly string[]).includes(id), `${id} collides with a SkinId`);
    }
  });
});
