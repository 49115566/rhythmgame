/**
 * The purchase and equip rule set — phase 6, milestone 2.
 *
 * The milestone's own gate is in the plan's verification table: "`economy.test.ts` produces each of
 * the five `PurchaseOutcome`s and each `equip` refusal from a real `INITIAL_PROFILE`". So every
 * outcome here is reached from `initialProfile(...)`, not from a hand-built stub — a stub would
 * prove the branch exists while leaving the initial balance's interaction with it untested.
 *
 * Four claims beyond the five outcomes:
 *
 * - **the sketch's own spending sequence**: 10,123 → Pastel → 5,123 → Tropical → 123 → the 10,000
 *   partner is `insufficient`. That is the plan's risk 3 verbatim, and it is the sequence a phase-9
 *   tester will walk;
 * - a refusal changes **neither** coins nor ownership, and returns the profile object it was given;
 * - `sold-out` on Primary leaves `primary` in `ownedSkins` — risk 2's pair;
 * - the toast has a line for every outcome, and the insufficient line names both numbers.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { SONG_IDS } from '@/assets/types';
import { INITIAL_OWNED_PARTNERS, INITIAL_OWNED_SKINS } from '@/state/cosmetics';
import {
  PURCHASE_OUTCOME_KINDS,
  equip,
  equipConfirmationMessage,
  equipMessage,
  owns,
  purchase,
  purchaseActionLabel,
  purchaseMessage,
  shopCardLabel,
  type PurchaseOutcome,
} from '@/state/economy';
import { INITIAL_COINS, initialProfile, type ProfileState } from '@/state/profile';

/** The real first-launch profile — every outcome below is reached from this. */
function profile(): ProfileState {
  return initialProfile(SONG_IDS);
}

/** The outcome, for a test that only cares which branch ran. */
function kindOf(outcome: PurchaseOutcome): string {
  return outcome.kind;
}

/* -------------------------------------------------------------------------- */
/* First launch                                                               */
/* -------------------------------------------------------------------------- */

describe('the first-launch profile', () => {
  test('is §3.5’s sketch: 10,123 coins, LV 21, Default equipped, nothing played', () => {
    const state = profile();
    assert.equal(state.coins, 10123);
    assert.equal(state.coins, INITIAL_COINS);
    assert.equal(state.level, 21);
    assert.deepEqual([...state.ownedSkins], [...INITIAL_OWNED_SKINS]);
    assert.deepEqual([...state.ownedPartners], [...INITIAL_OWNED_PARTNERS]);
    assert.deepEqual(state.equipped, { skin: 'default', partner: 'mascot' });

    // Sixteen slots, all empty: four songs × four tiers, and *no* invented best.
    let slots = 0;
    for (const song of SONG_IDS) {
      for (const best of Object.values(state.bests[song])) {
        assert.equal(best, null, `${song} already has a best`);
        slots += 1;
      }
    }
    assert.equal(slots, SONG_IDS.length * 4);
  });

  test('hands back fresh arrays each call, so a mutation cannot leak between profiles', () => {
    const first = profile();
    const second = profile();
    assert.notEqual(first, second);
    assert.notEqual(first.ownedSkins, second.ownedSkins);
    assert.notEqual(first.equipped, second.equipped);
    assert.notEqual(first.bests, second.bests);
  });
});

/* -------------------------------------------------------------------------- */
/* The five outcomes                                                          */
/* -------------------------------------------------------------------------- */

describe('purchase: all five outcomes from a real profile', () => {
  test('purchased — Pastel, 5,000, leaving 5,123', () => {
    const before = profile();
    const { outcome, profile: after } = purchase(before, 'pastel');

    assert.equal(outcome.kind, 'purchased');
    assert.ok(outcome.kind === 'purchased');
    assert.equal(outcome.itemId, 'pastel');
    assert.equal(outcome.coinsAfter, 5123);
    assert.equal(after.coins, 5123);
    assert.ok(owns(after, 'skin', 'pastel'));
    assert.deepEqual([...after.ownedSkins], ['default', 'primary', 'pastel']);
    // A purchase is not an equip: what gameplay draws is unchanged until Customization says so.
    assert.equal(after.equipped.skin, 'default');
    assert.equal(before.coins, 10123, 'the input profile was mutated');
  });

  test('insufficient — Partner One at 10,000 after the sketch’s two purchases', () => {
    const afterPastel = purchase(profile(), 'pastel').profile;
    const afterTropical = purchase(afterPastel, 'tropical').profile;
    assert.equal(afterTropical.coins, 123);

    const { outcome, profile: unchanged } = purchase(afterTropical, 'partner-one');
    assert.equal(outcome.kind, 'insufficient');
    assert.ok(outcome.kind === 'insufficient');
    assert.equal(outcome.price, 10000);
    assert.equal(outcome.coins, 123);
    // No deduction and no ownership: an insufficient purchase is inert.
    assert.equal(unchanged, afterTropical, 'a refusal replaced the profile');
    assert.ok(!owns(unchanged, 'partner', 'partner-one'));
  });

  test('already-owned — a second Pastel', () => {
    const afterPastel = purchase(profile(), 'pastel').profile;
    const { outcome, profile: unchanged } = purchase(afterPastel, 'pastel');

    assert.equal(outcome.kind, 'already-owned');
    assert.equal(unchanged, afterPastel);
    assert.equal(unchanged.coins, 5123, 'a second Pastel charged for itself');
    assert.equal(unchanged.ownedSkins.filter(id => id === 'pastel').length, 1);
  });

  test('sold-out — Primary, which the player already owns (the plan’s risk 2)', () => {
    const before = profile();
    const { outcome, profile: unchanged } = purchase(before, 'primary');

    assert.equal(outcome.kind, 'sold-out');
    assert.ok(outcome.kind === 'sold-out');
    assert.equal(outcome.itemId, 'primary');
    assert.equal(unchanged, before, 'a SOLD purchase replaced the profile');
    // The pair that a "SOLD ⇒ not owned" model breaks: refused *and* owned, so Customization can
    // still equip it while the shop's card stays non-interactive.
    assert.ok((before.ownedSkins as readonly string[]).includes('primary'));

    const equipped = equip(before, 'skin', 'primary');
    assert.ok(equipped.ok, 'a SOLD-but-owned skin could not be equipped');
    assert.equal(equipped.profile.equipped.skin, 'primary');
  });

  test('Vesper is on the shelf: bought, then worn — the round trip the report asked for', () => {
    /*
     * The reported defect was that Vesper was **unreachable from both directions at once**: the
     * shop refused it `sold-out`, and it was not in `INITIAL_OWNED_PARTNERS`, so Customization
     * could only ever answer `not-owned`. Buy-then-equip is the whole assertion, because each half
     * is reachable on its own while the pair is not.
     *
     * 10,000 of the sketch's first-launch 10,123 is the partner shelf's own price, and it leaves
     * 123 — the same balance the two 5,000 skins leave, which is the phase-6 economy table's shape.
     */
    const before = profile();
    assert.ok(!owns(before, 'partner', 'partner-two'), 'Vesper is owned at first launch, so this proves nothing');

    const bought = purchase(before, 'partner-two');
    assert.equal(bought.outcome.kind, 'purchased');
    assert.equal(bought.profile.coins, before.coins - 10000);
    assert.ok(owns(bought.profile, 'partner', 'partner-two'));

    const equipped = equip(bought.profile, 'partner', 'partner-two');
    assert.ok(equipped.ok, 'a bought Vesper could not be equipped');
    assert.equal(equipped.profile.equipped.partner, 'partner-two');
    // And equipping moved the partner only.
    assert.equal(equipped.profile.equipped.skin, before.equipped.skin);
  });

  test('sold-out — Default and Mascot, which are owned and on no shelf', () => {
    // Not a wireframe case (both are owned at first launch, so `already-owned` would fire first if
    // the shelf check did not), but the order of the checks is what the model is, so it is pinned.
    assert.equal(kindOf(purchase(profile(), 'default').outcome), 'sold-out');
    assert.equal(kindOf(purchase(profile(), 'mascot').outcome), 'sold-out');
  });

  test('unknown-item — a garbage id, reachable from a deep link', () => {
    const before = profile();
    const { outcome, profile: unchanged } = purchase(before, 'banana');

    assert.equal(outcome.kind, 'unknown-item');
    assert.ok(outcome.kind === 'unknown-item');
    assert.equal(outcome.itemId, 'banana');
    assert.equal(unchanged, before);
  });

  test('every kind in PURCHASE_OUTCOME_KINDS is produced by one of the cases above', () => {
    // The plan's gate, as a completeness check: a sixth kind added to the union without a scenario
    // here would make this list shorter than the union, and the deep-equal would say so.
    const first = profile();
    const afterPastel = purchase(first, 'pastel').profile;
    const depleted = purchase(afterPastel, 'tropical').profile;

    // Each scenario names the state it starts from, because two of the five are only reachable
    // after something else happened — which is the point of testing them from a real profile.
    const scenarios: readonly (readonly [ProfileState, string])[] = [
      [first, 'pastel'],
      [first, 'primary'],
      [first, 'partner-two'],
      [first, 'banana'],
      [afterPastel, 'pastel'],
      [depleted, 'partner-one'],
    ];
    const reached = new Set(scenarios.map(([state, id]) => kindOf(purchase(state, id).outcome)));

    assert.deepEqual([...reached].sort(), [...PURCHASE_OUTCOME_KINDS].sort());
  });
});

/* -------------------------------------------------------------------------- */
/* Equipping                                                                  */
/* -------------------------------------------------------------------------- */

describe('equip', () => {
  test('equips an owned skin, touching the skin and nothing else', () => {
    const before = profile();
    const result = equip(before, 'skin', 'primary');

    assert.ok(result.ok);
    assert.equal(result.profile.equipped.skin, 'primary');
    assert.equal(result.profile.equipped.partner, 'mascot', 'equipping a skin moved the partner');
    assert.equal(result.profile.coins, before.coins);
    assert.deepEqual([...result.profile.ownedSkins], [...before.ownedSkins]);
    assert.equal(before.equipped.skin, 'default', 'the input profile was mutated');
  });

  test('equips an owned partner, touching the partner and nothing else', () => {
    const bought = purchase(profile(), 'pastel').profile;
    const result = equip(bought, 'partner', 'mascot');
    assert.ok(result.ok);
    // Mascot is already equipped: a no-op, not a refusal, and the same object so nothing notifies.
    assert.equal(result.profile, bought);

    const equippedSkin = equip(bought, 'skin', 'pastel');
    assert.ok(equippedSkin.ok);
    const back = equip(equippedSkin.profile, 'partner', 'mascot');
    assert.ok(back.ok);
    assert.equal(back.profile.equipped.skin, 'pastel', 'equipping a partner moved the skin');
  });

  test('not-owned — Pastel before it is bought', () => {
    const before = profile();
    const result = equip(before, 'skin', 'pastel');

    assert.equal(result.ok, false);
    assert.ok(!result.ok);
    assert.equal(result.reason, 'not-owned');
    assert.ok(!owns(before, 'skin', 'pastel'));
  });

  test('not-owned — Partner One, and Partner Two even though the shop draws it', () => {
    assert.deepEqual(equip(profile(), 'partner', 'partner-one'), {
      ok: false,
      reason: 'not-owned',
    });
    assert.deepEqual(equip(profile(), 'partner', 'partner-two'), {
      ok: false,
      reason: 'not-owned',
    });
  });

  test('unknown-item — a garbage id, and a real id asked for as the wrong kind', () => {
    assert.deepEqual(equip(profile(), 'skin', 'banana'), { ok: false, reason: 'unknown-item' });
    // The pop-up gets its id from a param and its kind from the card it was opened from, so this
    // mismatch is reachable: a partner id on the skins shelf must not equip a partner.
    assert.deepEqual(equip(profile(), 'skin', 'mascot'), { ok: false, reason: 'unknown-item' });
    assert.deepEqual(equip(profile(), 'partner', 'default'), { ok: false, reason: 'unknown-item' });
  });

  test('equipping what is already equipped is a no-op that returns the same profile', () => {
    const before = profile();
    const result = equip(before, 'skin', 'default');
    assert.ok(result.ok);
    assert.equal(result.profile, before);

    const partner = equip(before, 'partner', 'mascot');
    assert.ok(partner.ok);
    assert.equal(partner.profile, before);
  });
});

/* -------------------------------------------------------------------------- */
/* The toast's words                                                          */
/* -------------------------------------------------------------------------- */

describe('the messages', () => {
  test('every outcome kind has a non-empty line', () => {
    const outcomes: PurchaseOutcome[] = [
      { kind: 'purchased', itemId: 'pastel', coinsAfter: 5123 },
      { kind: 'insufficient', itemId: 'partner-one', price: 10000, coins: 123 },
      { kind: 'already-owned', itemId: 'pastel' },
      { kind: 'sold-out', itemId: 'primary' },
      { kind: 'unknown-item', itemId: 'banana' },
    ];

    const seen = new Set(outcomes.map(outcome => kindOf(outcome)));
    assert.deepEqual([...seen].sort(), [...PURCHASE_OUTCOME_KINDS].sort());

    for (const outcome of outcomes) {
      const message = purchaseMessage(outcome);
      assert.ok(message.length > 0, `${outcome.kind} has no message`);
      assert.ok(!message.includes('['), `${outcome.kind}'s message contains a bracket`);
    }
  });

  test('the insufficient line names both numbers, formatted the app’s way', () => {
    // Risk 3: 10,123 coins buys both 5,000 skins and then cannot afford the 10,000 partner, so the
    // toast has to explain itself rather than flash a red box.
    const afterTwoSkins = purchase(purchase(profile(), 'pastel').profile, 'tropical').profile;
    const { outcome } = purchase(afterTwoSkins, 'partner-one');
    assert.equal(outcome.kind, 'insufficient');

    const message = purchaseMessage(outcome);
    assert.ok(message.includes('10,000'), `"${message}" does not name the price`);
    assert.ok(message.includes('123'), `"${message}" does not name the balance`);
    // No stray `123.0` or `10000`: the formatter is the one the CurrencyPill uses.
    assert.ok(!message.includes('10000'), `"${message}" is unformatted`);
  });

  test('a refusal has words and a success does not', () => {
    assert.equal(equipMessage({ ok: true, profile: profile() }), null);
    assert.notEqual(equipMessage({ ok: false, reason: 'not-owned' }), null);
    assert.notEqual(equipMessage({ ok: false, reason: 'unknown-item' }), null);
    assert.ok(equipMessage({ ok: false, reason: 'not-owned' })?.includes('Shop'));
  });

  test('the Shop pop-up’s equip confirmation names the item, and a refusal keeps its own words', () => {
    /*
     * The pop-up has no selected-state ring, so a silent success there is indistinguishable from
     * the button doing nothing — the reported "the equip button doesn't actually work". This line
     * is the evidence, and the refusal half is delegated so the two screens cannot disagree about
     * why an equip failed.
     */
    const ok = equipConfirmationMessage({ ok: true, profile: profile() }, 'Pip');
    assert.ok(ok.includes('Pip'), `"${ok}" does not name the item`);
    assert.equal(
      equipConfirmationMessage({ ok: false, reason: 'not-owned' }, 'Pip'),
      equipMessage({ ok: false, reason: 'not-owned' }),
      'a refused equip was reworded rather than delegated',
    );
    assert.equal(
      equipConfirmationMessage({ ok: false, reason: 'unknown-item' }, 'banana'),
      equipMessage({ ok: false, reason: 'unknown-item' }),
    );
  });

  test('the pop-up’s button says the price, Equip, or SOLD', () => {
    const before = profile();
    assert.equal(purchaseActionLabel(before, 'skin', 'pastel'), '5,000');
    assert.equal(purchaseActionLabel(before, 'skin', 'primary'), 'SOLD');
    assert.equal(purchaseActionLabel(before, 'partner', 'partner-one'), '10,000');
    // Vesper is a shelf item now, so its button reads its price rather than SOLD — the fix for the
    // partner that could not be reached from either the Shop or Customization.
    assert.equal(purchaseActionLabel(before, 'partner', 'partner-two'), '10,000');

    const afterPastel = purchase(before, 'pastel').profile;
    assert.equal(purchaseActionLabel(afterPastel, 'skin', 'pastel'), 'Equip');
    // Owned *and* SOLD: the label is still SOLD, because the shelf card is what it describes, and
    // the screen routes an owned item to its own equip path instead of to this button.
    assert.equal(purchaseActionLabel(afterPastel, 'skin', 'primary'), 'SOLD');

    const afterVesper = purchase(before, 'partner-two').profile;
    assert.equal(purchaseActionLabel(afterVesper, 'partner', 'partner-two'), 'Equip');
  });

  test('an owned item on no shelf says Equip, not SOLD', () => {
    /*
     * Default and Mascot are owned at first launch and have no price — they are not for sale at
     * all. The label used to check `price === null` before ownership and answer `SOLD`, so a deep
     * link to either said "sold out" about an item the player already has, and pressing it
     * confirmed that lie. Same class as the pop-up's `Equip` button: the word has to match the
     * action, and ownership is the fact that decides an equip.
     *
     * `primary` stays `SOLD` because it is a SOLD card on the shelf — that word describes the
     * shelf, not the player's ownership.
     */
    const owned = profile();
    assert.equal(purchaseActionLabel(owned, 'skin', 'default'), 'Equip');
    assert.equal(purchaseActionLabel(owned, 'partner', 'mascot'), 'Equip');
    assert.equal(purchaseActionLabel(owned, 'skin', 'primary'), 'SOLD', 'a SOLD shelf card still says SOLD');
  });

  test('the shelf’s card says SOLD once you own the item, and the pop-up’s button still says Equip', () => {
    /*
     * The reported defect — *"buying something doesn't mark it as sold in the shop menu"* — is the
     * reason there are two functions rather than one. A card states a shelf fact ("nothing here to
     * buy"), a button offers an action ("press to equip"), and the same string cannot do both.
     *
     * This test is written as a **pair** so the split is the claim: a later "simplification" that
     * re-merged them would fail one half here and the other in `economy.test.ts`'s button test.
     */
    const before = profile();
    assert.equal(shopCardLabel(before, 'skin', 'pastel'), '5,000', 'an unbought card does not show its price');
    assert.equal(shopCardLabel(before, 'partner', 'partner-one'), '10,000');
    assert.equal(shopCardLabel(before, 'skin', 'primary'), 'SOLD', 'the SOLD card’s label changed');
    // Owned at first launch and on no shelf: nothing to buy, so the card says SOLD.
    assert.equal(shopCardLabel(before, 'skin', 'default'), 'SOLD');
    assert.equal(shopCardLabel(before, 'partner', 'mascot'), 'SOLD');

    // The instant after a purchase, which is the state the pop-up leaves the Shop in.
    const afterPastel = purchase(before, 'pastel').profile;
    assert.equal(shopCardLabel(afterPastel, 'skin', 'pastel'), 'SOLD', 'a bought card still shows a price');
    assert.equal(
      purchaseActionLabel(afterPastel, 'skin', 'pastel'),
      'Equip',
      'the pop-up’s button must still offer its one action after a purchase',
    );

    // The partner path, so the test is about the shelf and not about skins.
    const afterPip = purchase(before, 'partner-one').profile;
    assert.equal(shopCardLabel(afterPip, 'partner', 'partner-one'), 'SOLD');
    assert.equal(purchaseActionLabel(afterPip, 'partner', 'partner-one'), 'Equip');
  });

  test('an id that is not in the catalogue is SOLD on a card, never a crash', () => {
    /*
     * Unreachable from the Shop — its grids come from the catalogue's own shelf orders — but the
     * function takes a `string` id because `shop-item.tsx` receives one from a URL, and the honest
     * answer for garbage is the same "nothing to buy" the shelf says for `primary`.
     */
    assert.equal(shopCardLabel(profile(), 'skin', 'banana' as never), 'SOLD');
  });
});
