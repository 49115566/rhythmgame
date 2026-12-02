/**
 * The character registry — phase 6, milestone 5.
 *
 * # Why this file reads `registry.ts` as text instead of importing it
 *
 * `registry.ts` imports `./Mascot`, `./PartnerOne` and `./PartnerTwo`, and each of those imports
 * `@shopify/react-native-skia`, which **throws without its native module**. `tsx --test` has no
 * native module, so this test cannot load the module under test at all. `pose.test.ts`'s header
 * states the same constraint and the whole file obeys it; this file follows the established
 * headless idiom rather than inventing a second one: read the source, strip comments, and assert
 * about what is there.
 *
 * That constraint has a consequence worth stating plainly, because it decides what this file is
 * *for*:
 *
 * **Totality is proved by the compiler, not here.** `CHARACTERS` is annotated
 * `Readonly<Record<CosmeticPartnerId, CharacterComponent>>`, and a `Record` over a finite literal
 * union cannot be missing a key or hold a stranger — `tsc --noEmit` fails. No Node test can be a
 * stronger statement than that, and a test that tried would be a weaker second copy of the
 * compiler's answer.
 *
 * So the four assertions below are about **drift**, which the compiler cannot see:
 *
 * 1. **The keys are the catalogue's**, in both directions. The annotation catches a *missing*
 *    entry; it does not catch a catalogue that renamed an id, because a rename fails typecheck for
 *    a reason (`mascot` is no longer assignable) that a reader has to reconstruct. Set equality
 *    against `COSMETIC_PARTNER_IDS`, parsed out of the source, says which two names disagree.
 * 2. **`partner-two` is in the map although it is SOLD.** The plan's own point: the map is about
 *    what can be *drawn*, not what can be *worn*. Vesper can never be equipped and is on two cards.
 * 3. **The annotation is still the annotation.** A future refactor to `Partial<Record<…>>` or
 *    `Record<string, …>` would keep every other assertion here green while silently giving up
 *    totality — `Partial` compiles with a key missing, and `Record<string, …>` compiles with
 *    anything. This is the one assertion that guards the proof the compiler is making.
 * 4. **Every value points at a file that exists.** A registry entry naming a component that was
 *    renamed, deleted or never written typechecks the moment the identifier is in scope — and the
 *    only way it is in scope is an `import`, which is what this checks resolves to a real `.tsx`.
 *
 * Every scan carries a **guard on the guard** in the style `pose.test.ts` uses (`:822`, `:901`): a
 * minimum number of keys, imports and live lines, so a regex broken by a reformat fails loudly
 * instead of passing vacuously over an empty match. That risk is real and is the price of a source
 * scan; the alternative — no assertion at all — is worse.
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { CATALOGUE, COSMETIC_PARTNER_IDS } from '@/state/cosmetics';

/* -------------------------------------------------------------------------- */
/* Reading the registry as text                                               */
/* -------------------------------------------------------------------------- */

/** The registry's own file, resolved from this file rather than the working directory. */
const REGISTRY_URL = new URL('./registry.ts', import.meta.url);
const REGISTRY_PATH = fileURLToPath(REGISTRY_URL);

/**
 * `playfield.test.ts`'s stripper, via `pose.test.ts`: block comments, then line comments.
 *
 * Not cosmetic. `registry.ts`'s header *argues* about `Partial<Record<…>>` and about `pose?:`, so a
 * naive scan would find the very strings it is asserting the absence of — and find them in the
 * explanation of the file's own correctness. Stripping first is what makes the assertions about
 * code rather than about prose, which is also why the prose is allowed to be this explicit.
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

const SOURCE = readFileSync(REGISTRY_PATH, 'utf8');
const LIVE = liveCodeOf(SOURCE);

/** One entry of the map literal: the key as written (quotes removed) and the identifier it holds. */
type RegistryEntry = { key: string; value: string };

/**
 * Parse the `CHARACTERS` object literal out of the live source.
 *
 * Two steps, both narrow: find the `Object.freeze({ … })` body that follows
 * `export const CHARACTERS`, then take one line per entry. The entry pattern accepts an unquoted
 * key (`mascot`) and a quoted one (`'partner-one'`, which must be quoted because it is not a valid
 * identifier) and a trailing comma or not, because the map's formatting is not the thing under
 * test and a reformat must not silently empty this list.
 *
 * Returns `null` when the literal cannot be found at all, so the caller can fail with "the pattern
 * is wrong" rather than "the map has no keys" — the two mean different things and only one of them
 * is a bug in `registry.ts`.
 */
function parseRegistryEntries(live: string): RegistryEntry[] | null {
  const body = /export const CHARACTERS[\s\S]*?Object\.freeze\(\{([\s\S]*?)\n\}\);/.exec(live);
  if (!body) return null;

  const entries: RegistryEntry[] = [];
  const entryPattern = /^\s*'?([A-Za-z][\w-]*)'?\s*:\s*([A-Za-z_$][\w$]*)\s*,?\s*$/gm;

  for (const match of body[1].matchAll(entryPattern)) {
    entries.push({ key: match[1], value: match[2] });
  }

  return entries;
}

/** One static `import { … } from './X';` line: the identifiers it binds and the module it names. */
type LocalImport = { identifiers: string[]; module: string };

/**
 * Parse the registry's **value** imports from sibling modules.
 *
 * Deliberately restricted to `./`-relative specifiers with a named list, which is exactly the shape
 * a component import has. `import type …` and the `@/` imports are not matched and do not need to
 * be: a type import is erased, and the components are siblings.
 */
function parseLocalImports(live: string): LocalImport[] {
  const pattern = /^\s*import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+'\.\/([^']+)';$/gm;

  return Array.from(live.matchAll(pattern)).map(match => ({
    identifiers: match[1]
      .split(',')
      .map(identifier => identifier.trim().split(/\s+as\s+/)[0].trim())
      .filter(identifier => identifier.length > 0),
    module: match[2],
  }));
}

/* -------------------------------------------------------------------------- */
/* The assertions                                                             */
/* -------------------------------------------------------------------------- */

describe('the character registry', () => {
  test('its keys are exactly the catalogue’s partner ids, in both directions', () => {
    /*
     * Set equality rather than "every id has an entry", because the two failures are different
     * bugs and both are reachable: a missing key (drawable partner with no art) and a stale key (art
     * for an id the catalogue no longer sells). The compiler catches the first; only this catches
     * the second, and it catches it with a message naming the disagreement rather than with
     * `Property 'mascot2' does not exist`.
     */
    const entries = parseRegistryEntries(LIVE);
    assert.ok(entries, 'the CHARACTERS object literal was not found — the parse pattern is wrong, not the file');

    const keys = entries.map(entry => entry.key).sort();
    const catalogue = [...COSMETIC_PARTNER_IDS].sort();

    assert.deepEqual(
      keys,
      catalogue,
      'CHARACTERS’ keys are not the catalogue’s partner ids: a catalogue partner has no component, ' +
        'or the map holds a component for an id the catalogue does not have',
    );

    // The guard on the guard: a real literal was parsed, not an empty match on a comment.
    assert.ok(entries.length >= 3, `the registry scan found only ${entries.length} entries`);
    assert.ok(catalogue.length >= 3, `the catalogue has only ${catalogue.length} partner ids`);
  });

  test('holds `partner-two`, which is SOLD and can never be worn', () => {
    /*
     * The plan's own sentence: "the map is about what can be *drawn*, not what can be *worn*". Vesper
     * is `soldOut` and unpriced, so `economy.purchase` refuses it and `economy.equip` cannot reach it
     * — and yet `07_shop.json` and `10_customization_menu.json` both draw it, so a registry that
     * omitted SOLD partners would leave two cards with nothing to preview.
     *
     * Asserted as the pair of facts it is: the catalogue says SOLD, the map says drawable. A future
     * reader who "tidies" the map down to equippable partners fails here and reads why.
     */
    const partnerTwo = CATALOGUE['partner-two'];

    assert.equal(partnerTwo.soldOut, true, 'partner-two is no longer SOLD; this assertion is now wrong and should change');
    assert.equal(partnerTwo.price, null, 'a SOLD item must have no price — see cosmetics.ts’s header');
    assert.ok(
      (COSMETIC_PARTNER_IDS as readonly string[]).includes('partner-two'),
      'partner-two left the catalogue’s id tuple',
    );

    const entries = parseRegistryEntries(LIVE);
    assert.ok(entries, 'the CHARACTERS object literal was not found');

    assert.ok(
      entries.some(entry => entry.key === 'partner-two'),
      'CHARACTERS has no partner-two: a SOLD partner still has to be drawable, twice (Shop and Customization)',
    );
  });

  test('is annotated as the total Record, which is what makes it total', () => {
    /*
     * This is the assertion that protects the compiler's proof from being quietly withdrawn.
     *
     * - `Readonly<Record<CosmeticPartnerId, CharacterComponent>>` is the total form.
     * - `Partial<Record<…>>` compiles with a key missing, i.e. an equippable partner would select
     *   `undefined` at run time and draw nothing, with a green build.
     * - `Record<string, …>` compiles with anything and is not keyed by the catalogue at all.
     *
     * A refactor that reached for either would keep every other assertion in this file green, which
     * is exactly why this one exists. It is a string match on an annotation, so it is brittle to
     * formatting on purpose: the annotation is a promise and the promise should have to be restated.
     */
    assert.ok(
      /Record<CosmeticPartnerId,\s*CharacterComponent>/.test(LIVE),
      'CHARACTERS is not annotated `Record<CosmeticPartnerId, CharacterComponent>`; the totality ' +
        'proof is the compiler’s and this annotation is what gives it to the compiler',
    );

    assert.equal(
      /Partial<Record</.test(LIVE),
      false,
      'the registry uses Partial<Record<…>>; a partial map makes a missing character draw nothing at run time',
    );

    assert.equal(
      /Record<string,/.test(LIVE),
      false,
      'the registry is keyed by string; it must be keyed by the catalogue’s id union',
    );

    // And it is frozen, so a screen cannot reassign what every screen draws.
    assert.ok(/Object\.freeze\(/.test(LIVE), 'CHARACTERS is not frozen');

    // The shared props the map promises are the ones every component really takes. Stated as
    // presence, not as an exact shape: a future milestone that *widens* `CharacterProps` should not
    // have to edit this line, while one that drops `clock` should.
    for (const prop of ['width', 'height', 'clock']) {
      assert.ok(
        new RegExp(`\\b${prop}\\b`).test(LIVE),
        `CharacterProps no longer mentions \`${prop}\`; every character takes it`,
      );
    }
  });

  test('every entry points at a component that exists on disk', () => {
    /*
     * The compiler proves the identifier is *bound*; it cannot prove the module behind it still
     * draws a character rather than, say, a thrown-together re-export. So each value is resolved
     * through the registry's own `import` list back to a `./Name` specifier, and that file must
     * exist as a `.tsx` beside the registry.
     *
     * This is what catches the commonest way a registry rots: someone renames `PartnerOne.tsx`,
     * updates the import, and updates the map — all consistent, all typechecked, and the entry now
     * points at the wrong creature's file. It cannot catch *that*; nothing headless can. It catches
     * the other way: an entry added for a component nobody wrote.
     */
    const entries = parseRegistryEntries(LIVE);
    assert.ok(entries, 'the CHARACTERS object literal was not found');

    const imports = parseLocalImports(LIVE);

    // The guard on the guard, first: a broken import pattern would make every lookup below fail
    // with "no import for X", which reads like a registry bug rather than a broken scan.
    assert.ok(imports.length >= 3, `the import scan found only ${imports.length} local imports`);

    for (const { key, value } of entries) {
      const owner = imports.find(candidate => candidate.identifiers.includes(value));
      assert.ok(
        owner,
        `CHARACTERS.${key} = ${value}, but the registry has no \`import { ${value} } from './…'\` — ` +
          'the component is not imported by the file that maps it',
      );

      const file = fileURLToPath(new URL(`./${owner.module}.tsx`, REGISTRY_URL));
      assert.ok(existsSync(file), `CHARACTERS.${key} → ./${owner.module}.tsx does not exist on disk`);
    }

    // And each of the three registered components is a *different* module: two keys pointing at one
    // file would typecheck and would mean equipping a partner is a no-op.
    const modules = entries.map(entry => {
      const owner = imports.find(candidate => candidate.identifiers.includes(entry.value));
      return owner?.module;
    });
    assert.equal(new Set(modules).size, entries.length, `two registry entries share a component module: ${modules.join(', ')}`);
  });
});

/* -------------------------------------------------------------------------- */
/* What the registry deliberately does not hold                               */
/* -------------------------------------------------------------------------- */

describe('the registry excludes the pet, and why that is checked', () => {
  /*
   * `05_home_menu.json` draws the mascot at `{47, 22, 24, 53}` and the pet at `{48, 68, 24, 12}` —
   * **both at once**, overlapping, because the pet sits at the mascot's feet. So the pet is
   * furniture Home composes beside whichever partner is equipped, not something a partner id can
   * select: equipping Pip must not remove it.
   *
   * `pet` is also not a `CosmeticPartnerId`, so it could not be a key. These two facts are one
   * fact, and the risk is that a future milestone "helpfully" widens the catalogue to include the
   * pet so it can go through the registry — at which point the pet becomes equippable, the Home
   * drawing loses a character, and nothing in the type system objects.
   */
  test('`pet` is not a catalogue partner id, so it cannot be a registry key', () => {
    assert.equal(
      (COSMETIC_PARTNER_IDS as readonly string[]).includes('pet'),
      false,
      'pet became a CosmeticPartnerId; it is drawn beside every partner, not instead of one',
    );

    assert.equal(
      Object.hasOwn(CATALOGUE, 'pet'),
      false,
      'the catalogue gained a `pet` entry; the pet has no price and has never been for sale',
    );
  });

  test('no registry entry is keyed `pet` or holds the Pet component', () => {
    const entries = parseRegistryEntries(LIVE);
    assert.ok(entries, 'the CHARACTERS object literal was not found');

    for (const { key, value } of entries) {
      assert.notEqual(key, 'pet', 'the registry maps the pet, which is drawn beside every partner and worn by none');
      assert.notEqual(value, 'Pet', 'a registry entry holds the Pet component');
    }
  });
});
