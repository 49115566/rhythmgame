/**
 * The character registry — phase 6, milestone 5.
 *
 * Decision 7's requirement, in the plan's own words: `CHARACTERS` "maps a catalogue partner id to
 * a component, total over the catalogue by construction (`Record<PartnerId, …>`, the `registry.ts`
 * convention), so equipping a partner cannot select nothing." This file is that map.
 *
 * # The type is the proof; the test only guards against drift
 *
 * `Record<CosmeticPartnerId, CharacterComponent>` is what makes the totality real: `tsc --noEmit`
 * fails the moment `COSMETIC_PARTNER_IDS` gains an id without an entry here, or here without the
 * catalogue, because `Record` over a finite literal union cannot be partial. That is a stronger
 * statement than any test in this repository can make, and it is the reason this file is a
 * `.ts` exporting components rather than a component that switches on an id string.
 *
 * `registry.test.ts` is deliberately the weaker half: it cannot `import` this file at all, because
 * this file imports `@shopify/react-native-skia` transitively (through the three components) and
 * the package throws without its native module under `tsx --test`. So it reads this file as text,
 * the way `pose.test.ts` reads the components — and its assertions are about *drift* (a key
 * renamed in the catalogue, an import pointing at a file nobody wrote), not about totality, which
 * the compiler already owns. Milestone 4's `pose.test.ts` header states the same split and the same
 * reason, which is why this file does not repeat it at length.
 *
 * # Three keys, and why `Pet` is not one
 *
 * `COSMETIC_PARTNER_IDS` is `['mascot', 'partner-one', 'partner-two']`, and those are exactly the
 * three keys below. `Pet` is **not** registered, for two independent reasons:
 *
 * 1. **It is not a partner.** `05_home_menu.json` draws the mascot and the pet *at the same time*
 *    (`mascot` at `{47, 22, 24, 53}`, `mascot_pet` at `{48, 68, 24, 12}`, overlapping). The pet is
 *    furniture Home composes beside whichever partner is equipped; equipping Pip must not remove
 *    it. A registry of "things that can be equipped" is the wrong home for a thing that is always
 *    drawn.
 * 2. **`pet` is not a `CosmeticPartnerId`**, so an entry for it would not typecheck — it is not in
 *    `CATALOGUE`, cannot be owned, and has no price. Adding it would mean widening the catalogue's
 *    id tuple to name something no screen can buy or equip.
 *
 * `registry.test.ts` asserts the three-key set against `COSMETIC_PARTNER_IDS` in both directions, so
 * a future reader who adds a `Pet` entry fails there as well as at typecheck.
 *
 * # Why it is store-free, and what the type-only import buys
 *
 * `pose.test.ts` forbids `pose.ts` and `palette.ts` from reaching `@/state` because "the characters
 * are store-pure". This file has to name the catalogue's id vocabulary, and the honest form of that
 * is `import type` — erased at compile time, so the registry's runtime module graph is the three
 * components and nothing else. That matters beyond tidiness: milestone 6's Home imports this file,
 * and a value import of `@/state/cosmetics` here would put the catalogue and every future store
 * module into the characters' bundle whether or not the screen needed them.
 *
 * # `CharacterProps`, and the prop that is deliberately absent
 *
 * The three components do not have identical props today: `Mascot` takes `songPalette?` and
 * `pose?`, `PartnerOne` takes `songPalette?`, `PartnerTwo` takes neither. The shared type is
 * therefore the **intersection** of what they accept and what a caller can supply uniformly:
 * `width`, `height`, `clock`, `muted?`, `songPalette?`.
 *
 * **`pose?: CharacterPose` is deliberately not in it.** `Mascot` has it because Results draws a
 * thumbs-up; neither partner does, and `PartnerTwo` cannot even be equipped. A shared prop that two
 * of three components implement by *ignoring* it is a lie in the type — the exact class of thing
 * `atlas.ts`'s `rows === SKIN_IDS.length` assertion and decision 2's discriminated union refuse
 * elsewhere. The consequence is stated rather than hidden: phase 7's Results reaction reaches
 * `Mascot` directly (it is the character that has a thumbs-up), and if a future milestone wants an
 * equipped partner in that pose, **that** milestone widens `CharacterProps` and every component
 * gains the pose. Widening it now would cost a component that silently drops a prop a caller
 * believes it set.
 *
 * `CharacterComponent` is a plain `ComponentType<CharacterProps>` rather than a hand-written
 * function signature so a component whose props are *wider* than `CharacterProps` is assignable
 * (contravariance: a component accepting `CharacterProps` plus optional extras accepts
 * `CharacterProps`) and a component whose props are *narrower* or differently shaped is not. That
 * is what makes an entry pointing at the wrong component a typecheck failure rather than a runtime
 * surprise inside Skia.
 */

import type { ComponentType } from 'react';
import type { SharedValue } from 'react-native-reanimated';

import type { CosmeticPartnerId } from '@/state/cosmetics';
import type { SongPalette } from '@/render/songPalette';

import { Mascot } from './Mascot';
import { PartnerOne } from './PartnerOne';
import { PartnerTwo } from './PartnerTwo';

/**
 * The props every registered character accepts, and the only props a caller of the registry may
 * pass. See the header for why `pose` is not here.
 */
export type CharacterProps = {
  /** The width the caller allocated, in its own px. Every character fits itself uniformly. */
  readonly width: number;
  /** The height the caller allocated, in its own px. */
  readonly height: number;
  /** The screen's clock. Required: a character never starts one of its own. */
  readonly clock: SharedValue<number>;
  /**
   * The greyscale, not-yet-drawable treatment (decision 7). For a locked Customization card, an
   * unowned Shop card, or Vesper's SOLD card — `./palette` reads it.
   */
  readonly muted?: boolean;
  /**
   * The current song's palette, if the screen has one. Only `glow` is used, and only as trim, so a
   * character keeps its identity across songs (`./palette`'s header).
   */
  readonly songPalette?: SongPalette;
};

/** One drawable character: a Skia node fragment, never a screen. See the header. */
export type CharacterComponent = ComponentType<CharacterProps>;

/**
 * Every equippable partner, keyed by catalogue id — **total by construction**.
 *
 * `Object.freeze` because a registry is a map of what exists, not of what a screen decided: a
 * component that reassigned an entry would change what *every* screen draws. The type is
 * `Readonly<Record<…>>` as well, so the freeze is a runtime backstop rather than the only guard.
 *
 * `mascot` maps to `Mascot` — the id the player owns from first launch (`INITIAL_EQUIPPED.partner`)
 * and the character `05_home_menu.json` draws. The two partners are in the map **whether or not
 * they are owned or even purchasable**: the map is about what can be *drawn* (Vesper is on both
 * shop and customization cards) and only incidentally about what can be *worn* (Vesper cannot).
 */
export const CHARACTERS: Readonly<Record<CosmeticPartnerId, CharacterComponent>> = Object.freeze({
  mascot: Mascot,
  'partner-one': PartnerOne,
  'partner-two': PartnerTwo,
});
