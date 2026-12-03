/**
 * The purchase and equip rule set, and the words the toast says — phase 6, milestone 2.
 *
 * Pure functions over a `ProfileState`: nothing here mutates, throws, knows about React, or reads
 * a store. `store.ts` is the only caller that keeps the result, and `shop.tsx` / `shop-item.tsx`
 * (milestones 8–9) are the only callers that keep the outcome.
 *
 * # Why the id is a `string` and not an `ItemId`
 *
 * `08_skin_detail_popup.json`'s screen receives its item through `useLocalSearchParams`, which is
 * `string | string[] | undefined`. A `purchase(profile, itemId: ItemId)` would therefore need a
 * cast at the one boundary where the value is least trustworthy — and a cast is exactly what turns
 * `unknown-item` into an outcome only a test can reach. Taking `string` and answering
 * `unknown-item` makes the fifth outcome reachable **from the app**, which is what milestone 9's
 * gate ("each of the five outcomes is reachable from the screen") actually needs. A deep link to
 * `/shop-item?item=banana` is then a toast, not a crash.
 *
 * # Neither transition throws, and both are total
 *
 * `purchase` returns one of five outcomes and the profile to keep; `equip` returns ok/refusal and
 * the profile. A refusal returns the **same** profile object it was given, so the store's identity
 * check turns a refused action into zero notifications rather than one pointless render. That is
 * also what makes a fast double tap harmless: the second tap sees `already-owned` (or, on a
 * purchase that already landed, an ownership list that now contains the item) and changes nothing.
 *
 * # The order of the five checks is the model, not an implementation detail
 *
 * 1. `unknown-item` — an id not in the catalogue cannot be anything else.
 * 2. `sold-out` — **before** ownership, because Primary is SOLD *and* owned (see
 *    `cosmetics.ts`'s header). Reversing these two would make the flag unreachable for the one
 *    item the wireframe draws it on.
 * 3. `already-owned` — an owned item has nothing to buy, whatever the price says.
 * 4. `insufficient` — coins are checked *after* ownership so a second Pastel says "you have it",
 *    not "you cannot afford it".
 * 5. `purchased` — the only branch that returns a new profile.
 *
 * `price === null` on an item the player does not own (nobody today: both such items —
 * `default` and `mascot` — are owned at first launch) is refused as `sold-out`, because there is
 * no shelf entry to buy from and inventing a sixth outcome for an unreachable state would be a
 * test-only branch.
 *
 * # The toast's words come from here (decision 1)
 *
 * `Toast` "states are `<reason>` strings supplied by the caller so the economy's outcomes and the
 * toast's words cannot drift (they come from one map in `state/economy.ts`)". So every outcome has
 * a line, formatted through `@/game/handoff#formatScore` — the app's one thousands separator — and
 * the insufficient line names **both** numbers ("need 10,000 · you have 123"), which is the plan's
 * risk 3: 10,123 coins buys Pastel and Tropical and then cannot afford the 10,000 partner, and a
 * bare "not enough coins" would read as a bug.
 */

import { formatScore } from '@/game/handoff';

import { cosmeticFor, type CosmeticKind, type ItemId } from './cosmetics';
import type { ProfileState } from './profile';

/* -------------------------------------------------------------------------- */
/* Outcomes                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The five things a purchase can do.
 *
 * `coinsAfter` on `purchased` is what the store's coins become, and `store.purchase` asserts the
 * two agree — the balance a screen draws and the balance the toast implies cannot diverge.
 */
export type PurchaseOutcome =
  | { readonly kind: 'purchased'; readonly itemId: ItemId; readonly coinsAfter: number }
  | {
      readonly kind: 'insufficient';
      readonly itemId: ItemId;
      readonly price: number;
      readonly coins: number;
    }
  | { readonly kind: 'already-owned'; readonly itemId: ItemId }
  | { readonly kind: 'sold-out'; readonly itemId: ItemId }
  | { readonly kind: 'unknown-item'; readonly itemId: string };

/** Every outcome kind, in the order `economy.test.ts` walks them. */
export const PURCHASE_OUTCOME_KINDS = [
  'purchased',
  'insufficient',
  'already-owned',
  'sold-out',
  'unknown-item',
] as const;

export type PurchaseOutcomeKind = (typeof PURCHASE_OUTCOME_KINDS)[number];

/** A purchase's answer: what happened, and the profile to keep. */
export type PurchaseResult = {
  readonly outcome: PurchaseOutcome;
  /**
   * The profile after the attempt — the **same object** for every non-`purchased` outcome, so a
   * refused purchase cannot notify.
   */
  readonly profile: ProfileState;
};

/**
 * Apply a purchase to a profile. Never throws, never mutates.
 *
 * The returned `profile` is a new object with a new `ownedSkins`/`ownedPartners` array on success
 * and the input object otherwise; both arrays are rebuilt rather than pushed to, so the profile a
 * screen is holding cannot change under it.
 */
export function purchase(profile: ProfileState, itemId: string): PurchaseResult {
  const item = cosmeticFor(itemId);
  if (item === null) {
    return { outcome: { kind: 'unknown-item', itemId }, profile };
  }

  if (item.soldOut || item.price === null) {
    return { outcome: { kind: 'sold-out', itemId: item.id }, profile };
  }

  if (owns(profile, item.kind, item.id)) {
    return { outcome: { kind: 'already-owned', itemId: item.id }, profile };
  }

  if (profile.coins < item.price) {
    return {
      outcome: {
        kind: 'insufficient',
        itemId: item.id,
        price: item.price,
        coins: profile.coins,
      },
      profile,
    };
  }

  const coinsAfter = profile.coins - item.price;
  return {
    outcome: { kind: 'purchased', itemId: item.id, coinsAfter },
    profile:
      item.kind === 'skin'
        ? {
            ...profile,
            coins: coinsAfter,
            ownedSkins: [...profile.ownedSkins, item.id],
          }
        : {
            ...profile,
            coins: coinsAfter,
            ownedPartners: [...profile.ownedPartners, item.id],
          },
  };
}

/* -------------------------------------------------------------------------- */
/* Equipping                                                                  */
/* -------------------------------------------------------------------------- */

/** Why an equip was refused. Both are real paths, not defensive branches. */
export type EquipRefusal = 'not-owned' | 'unknown-item';

export type EquipResult =
  | { readonly ok: true; readonly profile: ProfileState }
  | { readonly ok: false; readonly reason: EquipRefusal };

/**
 * Equip an owned cosmetic. Never throws, never mutates.
 *
 * Refused for an unowned item **here** rather than only by a disabled card, because "a fast double
 * tap on a greyed card is a real path" (the plan's words) and because a card's own disabled state
 * is a rendering decision no rule set should depend on.
 *
 * Equipping what is already equipped returns the input profile object: it is a no-op, not a
 * refusal, and it must not notify. Equipping a skin touches `equipped.skin` and nothing else —
 * including `equipped.partner`, which is why the two travel in one object that is spread, not
 * `Object.assign`ed.
 *
 * `kind` is separate from `id` on purpose: the card knows which section it is in, and a partner id
 * arriving as a skin has to be refusable (`unknown-item`, since that id is not on that shelf).
 */
export function equip(profile: ProfileState, kind: CosmeticKind, id: string): EquipResult {
  const item = cosmeticFor(id);
  if (item === null || item.kind !== kind) {
    return { ok: false, reason: 'unknown-item' };
  }

  if (!owns(profile, kind, item.id)) {
    return { ok: false, reason: 'not-owned' };
  }

  if (kind === 'skin' && profile.equipped.skin === item.id) {
    return { ok: true, profile };
  }
  if (kind === 'partner' && profile.equipped.partner === item.id) {
    return { ok: true, profile };
  }

  return {
    ok: true,
    profile: {
      ...profile,
      equipped:
        item.kind === 'skin'
          ? { ...profile.equipped, skin: item.id }
          : { ...profile.equipped, partner: item.id },
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Ownership                                                                  */
/* -------------------------------------------------------------------------- */

/** Whether the profile owns a catalogue item. The one place ownership is read. */
export function owns(profile: ProfileState, kind: CosmeticKind, id: string): boolean {
  return kind === 'skin'
    ? (profile.ownedSkins as readonly string[]).includes(id)
    : (profile.ownedPartners as readonly string[]).includes(id);
}

/* -------------------------------------------------------------------------- */
/* The toast's words                                                          */
/* -------------------------------------------------------------------------- */

/**
 * The line the toast shows for an outcome.
 *
 * Every kind has one, and the tone is the wireframe's own: the two failures that a player can act
 * on say what to do ("tap it again to equip" for an owned item), and the one that cannot be acted
 * on says why (SOLD). `formatScore` is the app's separator, so `10,000` here is the same string
 * `CurrencyPill` and the Results card print.
 *
 * `unknown-item` cannot happen from a screen the app itself draws — only from a deep link or a
 * stale one — so its line is written to be safe if it is ever seen on a device rather than to
 * explain the request id.
 */
export function purchaseMessage(outcome: PurchaseOutcome): string {
  switch (outcome.kind) {
    case 'purchased':
      return 'Purchased. Equip it in Customization.';
    case 'insufficient':
      return `Not enough coins: need ${formatScore(outcome.price)} · you have ${formatScore(outcome.coins)}`;
    case 'already-owned':
      return 'You already own that — equip it in Customization.';
    case 'sold-out':
      return 'Sold out. This one is not for sale.';
    case 'unknown-item':
      return 'That item is not in the shop.';
  }
}

/**
 * The line for a refused equip, and `null` for a success.
 *
 * `null` rather than a "Equipped" message because a successful equip is visible on the screen that
 * did it (the card becomes selected, and Home's mascot changes) — a toast for it would be a second
 * confirmation of something already confirmed. A refusal is the invisible one and needs words.
 *
 * The Shop's pop-up is the one caller for which that reasoning does not hold: it has no ring to
 * move and its label reads `Equip` either way, so a silent success there would look exactly like
 * the button doing nothing. That screen uses {@link equipConfirmationMessage} instead, and this
 * function stays the one place the refusals are worded.
 */
export function equipMessage(result: EquipResult): string | null {
  if (result.ok) return null;
  return result.reason === 'not-owned'
    ? 'You do not own that yet — find it in the Shop.'
    : 'That item is not in the catalogue.';
}

/**
 * The line for the Shop pop-up's `Equip` press: a confirmation on success, `equipMessage`'s line
 * on a refusal.
 *
 * The pop-up has no selected-state ring and its button keeps its `Equip` label after the press, so
 * the toast is the **only** evidence that anything happened — see {@link equipMessage}'s note on
 * why a screen with a visible ring passes `null` instead. The refusal half is delegated rather
 * than reworded, so the two screens cannot disagree about why an equip failed.
 *
 * `title` is the catalogue's own name for the item, so the confirmation cannot call it something
 * the Shop does not.
 */
export function equipConfirmationMessage(result: EquipResult, title: string): string {
  if (!result.ok) return equipMessage(result) ?? 'That item could not be equipped.';
  return `${title} equipped.`;
}

/**
 * The confirm button's label for an item, given what the profile already owns.
 *
 * The pop-up's `price_button` reads `5000` for an unowned item (the wireframe's own text) and has
 * to say something else for an owned one, or the button offers to sell a second copy. One function
 * so the Shop's card and the pop-up's button cannot word it differently.
 *
 * # Ownership is checked before the shelf state, except for a SOLD card
 *
 * The order used to be "SOLD or no price → `SOLD`", which made **Default and Mascot** read `SOLD`
 * on a deep link even though the player owns them and they are on no shelf at all — the same
 * label-lies-about-the-action defect as the pop-up's `Equip` button, one row over. So:
 *
 * 1. a SOLD card says `SOLD` even when owned (`primary` is both — the shelf card is what that word
 *    describes, and the card does not open);
 * 2. an owned item says `Equip`, which is what the press now does for both pop-up and shelf;
 * 3. an unowned, unpriced item says `SOLD` — nothing to buy, and no shelf entry to buy it from
 *    (unreachable today: both such items are owned at first launch).
 */
export function purchaseActionLabel(
  profile: ProfileState,
  kind: CosmeticKind,
  id: ItemId,
): string {
  const item = cosmeticFor(id);
  if (item === null || item.soldOut) return 'SOLD';
  if (owns(profile, kind, id)) return 'Equip';
  if (item.price === null) return 'SOLD';
  return formatScore(item.price);
}

/**
 * The **shelf's** word for an item, given what the profile already owns.
 *
 * A second function rather than a fourth case in {@link purchaseActionLabel}, and the split is the
 * point: the pop-up's button *offers an action*, so an owned item there must say `Equip`; a Shop
 * card *states a shelf fact*, and once you own the thing there is nothing left on the shelf to buy.
 * Sharing one string between the two is what made a bought card read `Equip` and stay pressable —
 * the reported *"buying something doesn't mark it as sold in the shop menu"*.
 *
 * The order is the shelf's own, and it is not the button's order:
 *
 * 1. an id not in the catalogue, a `soldOut` card, and an owned card all read `SOLD` — in each case
 *    the card cannot be bought;
 * 2. an item with no price (`default`, `mascot`) also reads `SOLD`, because there is no shelf entry
 *    to buy — unreachable on the Shop today, since neither is on a shelf order;
 * 3. everything else reads its price, formatted the app's one way.
 *
 * `purchaseActionLabel` keeps its own answers, so the two are pinned as a pair in
 * `economy.test.ts`: immediately after buying Pastel, this one says `SOLD` while that one says
 * `Equip`.
 */
export function shopCardLabel(
  profile: ProfileState,
  kind: CosmeticKind,
  id: ItemId,
): string {
  const item = cosmeticFor(id);
  if (item === null || item.soldOut) return 'SOLD';
  if (owns(profile, kind, id)) return 'SOLD';
  if (item.price === null) return 'SOLD';
  return formatScore(item.price);
}
