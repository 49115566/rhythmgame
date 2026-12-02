/**
 * The cosmetics catalogue — phase 6, milestone 2.
 *
 * One file holds every sellable or equippable thing: its shelf state, its price and its one
 * line of flavour. Shop, Skin Detail pop-up, Customization and the economy all have to agree
 * about those, and a price restated in a screen is a price that will drift. Everything is
 * `Object.freeze`d, there is no React, no React Native and no `require()`, so `tsx --test`
 * loads this file directly — which is what makes `economy.test.ts`'s five purchase outcomes a
 * Node test rather than a device pass.
 *
 * # Two id namespaces, and only one of them is the atlas's
 *
 * `CosmeticSkinId` is the *shop and customization* vocabulary: four skins. `SkinId`
 * (`@/assets/types`) is the *atlas row* tuple — `['default', 'primary']` — and `atlas.ts`
 * throws at module load unless the committed frame map has exactly one row per `SkinId`. So
 * widening `SkinId` here would red-box the app before milestone 3 draws Pastel's and
 * Tropical's frames, which is why this file declares its own tuple and crosses over in
 * `ATLAS_SKIN_BY_COSMETIC`.
 *
 * That mapping is `SkinId | null`, and `null` means **no atlas row yet**. The approved plan
 * typed it `Record<CosmeticSkinId, SkinId>` so that a cosmetic with no art could not compile.
 * That is the right trap, but it cannot live in this milestone: `SkinId` only gains the two
 * ids in milestone 3, and widening the tuple *alone* breaks `atlas.ts`'s
 * `rows === SKIN_IDS.length` check at module load, which breaks `playfield.test.ts`, which
 * imports `ATLAS_MAP`. So milestone 2 could not be green on its own with the plan's literal
 * type. The trap is therefore **deferred by one milestone, not removed**: `cosmetics.test.ts`
 * pins exactly that `default` and `primary` are non-null and `pastel` and `tropical` are null,
 * and milestone 3 flips those two lines and narrows the type to
 * `Record<CosmeticSkinId, SkinId>`. Then the narrowed type is the proof the art landed and the
 * test is what nags until it does. Checked here rather than discovered later: the alternative
 * (mapping the two purchasable skins onto `primary`) typechecks, costs nothing, and makes a
 * purchase a no-op on screen — the lie the plan's risk 1 is about.
 *
 * # SOLD is a shelf state, not a price, and it is not "unowned"
 *
 * `07_shop.json` draws Primary's card `SOLD` and `10_customization_menu.json` draws Primary
 * `state: available` with Default `selected`, so **Primary is owned from first launch and SOLD
 * in the shop at the same time**. The catalogue keeps the two facts in different fields
 * (`soldOut`, and ownership in `INITIAL_OWNED_SKINS`) and `economy.ts` checks `soldOut` before
 * ownership, so `purchase('primary')` is `sold-out` while `equip('skin', 'primary')` works.
 * Collapsing them into "SOLD ⇒ not owned" is the trap: it would grey out a skin the player has.
 *
 * The same split gives Default, which is owned and on no shelf at all: `price: null` and
 * `soldOut: false` mean "nothing to buy", and both of the shop's shelves are listed separately
 * in `SHOP_SKIN_ORDER` / `SHOP_PARTNER_ORDER`. A `price: null` item is not purchasable; a
 * `soldOut` item is drawn hatched and crossed out and is refused with a named outcome.
 *
 * # Vesper is for sale, and this is a recorded departure from the sketch
 *
 * `07_shop.json` draws `partner_two` `SOLD` with a slash across the preview. Kept literally, that
 * made the partner **unreachable from both directions at once**: the shop refused it as `sold-out`,
 * and `INITIAL_OWNED_PARTNERS` did not contain it, so Customization could only ever answer
 * "not owned". The screen showed a creature with no route to ever having it — a bug report, not a
 * shop.
 *
 * So Vesper is a shelf item at **10,000 coins**, the price the sketch prints on the partner beside
 * it and the price the phase-6 plan's economy table budgets for the second partner. `SHOP_PARTNER_
 * ORDER` still holds both partners in the wireframe's order and the catalogue still freezes
 * everything, so the only thing that changed is a state. `docs/wireframe-mapping.md` records the
 * deviation, and `cosmetics.test.ts` no longer reads that one card's `SOLD` back off the spec.
 *
 * Primary stays SOLD, deliberately, because there the sketch and the build agree: it is owned at
 * first launch, so its card is a tombstone for something the player already has.
 *
 * # The orders are the wireframes', and one of them is a recorded deviation
 *
 * `SHOP_SKIN_ORDER` is `07_shop.json`'s three cards left to right (Pastel, Tropical, Primary);
 * `SHOP_PARTNER_ORDER` is its two (Partner One, Partner Two). `CUSTOMIZATION_SKIN_ORDER` is
 * `10_customization_menu.json`'s four; `CUSTOMIZATION_PARTNER_ORDER` is **three**, where the
 * wireframe draws two — the Mascot card is added because the equipped partner has to be
 * visible and re-equippable somewhere, and that screen is the only one that equips. The
 * deviation belongs in `docs/wireframe-mapping.md` at milestone 12, per decision 1's rule that
 * an invented rect is recorded where it is drawn.
 *
 * # The copy is invented, and it has to be
 *
 * §3.1 bans `[placeholder]` text and `08_skin_detail_popup.json` draws `[Flavor text]`, so
 * seven lines exist here that no document supplies. Same for the two partner names: the
 * wireframe writes `[NAME]` twice. Both are written to be short enough for the pop-up's
 * `{x:34, y:36, w:14, h:3}` box at font 18, and none of them contains a bracket — the on-device
 * pass condition greps for exactly that.
 */

import type { SkinId } from '@/assets/types';

/* -------------------------------------------------------------------------- */
/* The ids                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The four skins, in `10_customization_menu.json`'s card order.
 *
 * Deliberately **not** `@/assets/types#SKIN_IDS`: that tuple is the atlas's row list, and the
 * two tuples differ by exactly the two rows milestone 3 draws. See the header.
 */
export const COSMETIC_SKIN_IDS = ['default', 'primary', 'pastel', 'tropical'] as const;

export type CosmeticSkinId = (typeof COSMETIC_SKIN_IDS)[number];

/** The three partners: the mascot Home already draws, plus the two the shop sells. */
export const COSMETIC_PARTNER_IDS = ['mascot', 'partner-one', 'partner-two'] as const;

export type CosmeticPartnerId = (typeof COSMETIC_PARTNER_IDS)[number];

/** Which shelf an item belongs on, and which half of the profile tracks owning it. */
export type CosmeticKind = 'skin' | 'partner';

/** Any catalogue id. Every key of `CATALOGUE` is one of these. */
export type ItemId = CosmeticSkinId | CosmeticPartnerId;

/* -------------------------------------------------------------------------- */
/* The catalogue                                                              */
/* -------------------------------------------------------------------------- */

/**
 * One cosmetic, as the three screens and the economy need it.
 *
 * `kind` is stored rather than derived from which id tuple an id came from, because
 * `economy.equip(profile, kind, id)` takes the two separately (a card knows its own section)
 * and has to be able to refuse a partner id passed as a skin.
 *
 * `price` is `null` for an item with nothing to pay: Default (owned from the start, on no
 * shelf) and the two SOLD items. `soldOut` is *only* about how the shelf draws the card.
 */
type CosmeticItemFields = {
  readonly title: string;
  /** Shop price in coins, or `null` when the item is not for sale. */
  readonly price: number | null;
  /** Drawn hatched and crossed out, and refused by `economy.ts` with `sold-out`. */
  readonly soldOut: boolean;
  /** The pop-up's one line. Invented — see the header. */
  readonly flavour: string;
};

/**
 * A cosmetic, asked by `kind` *and* `id` together.
 *
 * A discriminated union rather than `{ kind: CosmeticKind; id: ItemId }` so that `item.kind ===
 * 'skin'` narrows `item.id` to `CosmeticSkinId`. Without that, every purchase would need
 * `item.id as CosmeticSkinId` at the one place ownership is written — a cast on the field the
 * whole economy is about, which is precisely the kind of assertion `registry.ts` and `atlas.ts`
 * refuse elsewhere.
 */
export type CosmeticSkinItem = CosmeticItemFields & {
  readonly id: CosmeticSkinId;
  readonly kind: 'skin';
};

export type CosmeticPartnerItem = CosmeticItemFields & {
  readonly id: CosmeticPartnerId;
  readonly kind: 'partner';
};

export type CosmeticItem = CosmeticSkinItem | CosmeticPartnerItem;

/**
 * Every cosmetic, keyed by its own id.
 *
 * `Record<ItemId, CosmeticItem>` rather than an array so a missing entry is a `typecheck`
 * failure — the same `registry.ts` convention the rest of the app uses — and `cosmetics.test.ts`
 * asserts every entry's `id` equals its key, because a `Record` cannot say that.
 */
export const CATALOGUE: Readonly<Record<ItemId, CosmeticItem>> = Object.freeze({
  default: Object.freeze({
    id: 'default',
    kind: 'skin',
    title: 'Default',
    price: null,
    soldOut: false,
    flavour: 'The set the game ships with: clean taps and honest timing.',
  }),  primary: Object.freeze({
    id: 'primary',
    kind: 'skin',
    title: 'Primary',
    price: null,
    soldOut: true,
    flavour: 'Three dots, card-sharp — the skin the cover art was drawn for.',
  }),
  pastel: Object.freeze({
    id: 'pastel',
    kind: 'skin',
    title: 'Pastel',
    price: 5000,
    soldOut: false,
    flavour: 'Soft edges, slow bloom, low volume. Neon for quiet rooms.',
  }),
  tropical: Object.freeze({
    id: 'tropical',
    kind: 'skin',
    title: 'Tropical',
    price: 5000,
    soldOut: false,
    flavour: 'Leaf-green flicks and sunset slides: a small holiday in the lane.',
  }),
  mascot: Object.freeze({
    id: 'mascot',
    kind: 'partner',
    title: 'Mascot',
    price: null,
    soldOut: false,
    flavour: 'The one who waves you in. Has opinions about your timing.',
  }),
  'partner-one': Object.freeze({
    id: 'partner-one',
    kind: 'partner',
    title: 'Pip',
    price: 10000,
    soldOut: false,
    flavour: 'A round little thing with leaf-tuft ears. Follows the beat badly.',
  }),
  'partner-two': Object.freeze({
    id: 'partner-two',
    kind: 'partner',
    title: 'Vesper',
    // A shelf item, not a tombstone — see the header's "Vesper is for sale" section.
    price: 10000,
    soldOut: false,
    flavour: 'Wings too small, legs too many. Declines to be explained.',
  }),
} satisfies Record<ItemId, CosmeticItem>);

/* -------------------------------------------------------------------------- */
/* Shelf orders                                                               */
/* -------------------------------------------------------------------------- */

/** `07_shop.json#skins_grid`: Pastel, Tropical, then the SOLD Primary. */
export const SHOP_SKIN_ORDER: readonly CosmeticSkinId[] = Object.freeze([
  'pastel',
  'tropical',
  'primary',
]);

/** `07_shop.json#partners_grid`: Partner One, then Partner Two — both for sale. */
export const SHOP_PARTNER_ORDER: readonly CosmeticPartnerId[] = Object.freeze([
  'partner-one',
  'partner-two',
]);

/** `10_customization_menu.json#skins_grid`: all four, Default first and selected. */
export const CUSTOMIZATION_SKIN_ORDER: readonly CosmeticSkinId[] = Object.freeze([
  ...COSMETIC_SKIN_IDS,
]);

/**
 * Customization's partner row: all three, Mascot first.
 *
 * Three cards where `10_customization_menu.json` draws two — the recorded deviation in the
 * header. Without the Mascot card the screen could not show what is equipped, nor put it back.
 */
export const CUSTOMIZATION_PARTNER_ORDER: readonly CosmeticPartnerId[] = Object.freeze([
  ...COSMETIC_PARTNER_IDS,
]);

/* -------------------------------------------------------------------------- */
/* First launch                                                               */
/* -------------------------------------------------------------------------- */

/**
 * What the player owns before doing anything: the two skins the atlas has drawn.
 *
 * Primary is here **and** `soldOut` in the catalogue — both wireframes at once, and the pair
 * `economy.test.ts` pins.
 */
export const INITIAL_OWNED_SKINS: readonly CosmeticSkinId[] = Object.freeze([
  'default',
  'primary',
]);

/** One partner: the mascot `05_home_menu.json` draws. */
export const INITIAL_OWNED_PARTNERS: readonly CosmeticPartnerId[] = Object.freeze(['mascot']);

/** What the player has equipped. Cosmetic vocabulary, so it lives here and `profile.ts` uses it. */
export type EquippedCosmetics = {
  readonly skin: CosmeticSkinId;
  readonly partner: CosmeticPartnerId;
};

/** `10_customization_menu.json` draws Default selected, and Home draws the mascot. */
export const INITIAL_EQUIPPED: EquippedCosmetics = Object.freeze({
  skin: 'default',
  partner: 'mascot',
});

/* -------------------------------------------------------------------------- */
/* Cosmetic id → atlas row                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The atlas row a cosmetic skin is drawn with in gameplay, or `null` when no row exists yet.
 *
 * Milestone 3's job is to make the two `null`s `'pastel'` and `'tropical'` and to narrow this
 * type to `Record<CosmeticSkinId, SkinId>`; see the header for why the strong type is not
 * available to this milestone. Until then, gameplay (milestone 10) reads an equipped skin
 * through `atlasSkinFor` and falls back to `'default'` — which is correct for the two owned
 * skins and a known, recorded limitation for the two purchasable ones.
 */
export const ATLAS_SKIN_BY_COSMETIC: Readonly<Record<CosmeticSkinId, SkinId | null>> =
  Object.freeze({
    default: 'default',
    primary: 'primary',
    pastel: null,
    tropical: null,
  });

/** The atlas row for a cosmetic skin. `null` = "not drawn yet"; see `ATLAS_SKIN_BY_COSMETIC`. */
export function atlasSkinFor(id: CosmeticSkinId): SkinId | null {
  return ATLAS_SKIN_BY_COSMETIC[id];
}

/* -------------------------------------------------------------------------- */
/* Lookups                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The catalogue entry for an id that arrived as a `string`, or `null`.
 *
 * The shop's pop-up receives its id through `useLocalSearchParams`, so the id is a `string` at
 * the boundary and a garbage one is reachable from the app itself, not only from a test. Both
 * `purchase` and `equip` take `string` for that reason and answer with `unknown-item`.
 */
export function cosmeticFor(id: string): CosmeticItem | null {
  return Object.hasOwn(CATALOGUE, id) ? CATALOGUE[id as ItemId] : null;
}

/** The ids in a kind's catalogue tuple — the full set, owned or not. */
export function cosmeticIdsFor(kind: CosmeticKind): readonly ItemId[] {
  return kind === 'skin' ? COSMETIC_SKIN_IDS : COSMETIC_PARTNER_IDS;
}

/** The display title for an id that is known to be in the catalogue. */
export function titleFor(id: ItemId): string {
  return CATALOGUE[id].title;
}
