/**
 * The pause screen, read off disk — phase 9, milestone 7.
 *
 * `app/pause.tsx` cannot be imported by a Node test: it imports `react-native` and `expo-router`.
 * So this is the headless idiom `resultsScreen.test.ts`, `shopScreen.test.ts` and
 * `gameFeedback.test.ts` all use — read the source, strip the comments, assert about the code that
 * is actually there. A file beyond the milestone's declared list? No: the plan names it as
 * milestone 7's second gate file, and the reason it has to exist is that the milestone's interesting
 * claim is about a *screen* no test can render.
 *
 * # What it pins, and why each rots silently otherwise
 *
 * 1. **The reason comes from the snapshot, not from the card.** `session.reason` — the field
 *    `sessionStore.publish` carries beside the run — is what the line renders. A local constant
 *    would look identical on a phone and would be the exact bug the milestone is about: a card that
 *    always says the same thing regardless of why the run stopped.
 * 2. **The words come from `pauseReasonMessage`.** The card calls it and spells no cause itself. The
 *    scan below is sharp about this: after `colors.background` / `backgroundColor` are set aside
 *    (they are theme tokens, not prose), the word "background" does not appear in the card's live
 *    code at all, and no fragment of any reason message is repeated there. So a later edit cannot
 *    re-spell "the app went to the background" in the screen and leave the module's copy dead.
 * 3. **A run with no reason draws no line**, so a HUD pause and a fresh store are distinguishable
 *    from a backgrounding, and the card does not invent a cause.
 * 4. **`testID="pause-reason"` exists**, because milestone 10's §13.16 device rows point at it when
 *    they walk the backgrounding and interruption steps — without it the row has nothing to look for.
 * 5. **Phase 3's two decisions survive.** Resume is still absent (not disabled) on a `cleared`/
 *    `failed` run, and a store with no run still renders `pause-refusal` rather than a blank card.
 *    This milestone added a subtitle; it did not reopen either ruling.
 *
 * # The guard on the guard
 *
 * Every scan asserts a **minimum stripped length** before the claim it makes, so a regex broken by a
 * reformat fails loudly instead of passing over an empty string. `shopScreen.test.ts` set the
 * convention in this directory and `resultsScreen.test.ts` pays the same price.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import { PAUSE_REASONS, pauseReasonMessage } from '@/game/interruptions';

/* -------------------------------------------------------------------------- */
/* Reading the screen                                                         */
/* -------------------------------------------------------------------------- */

/** `app/pause.tsx`, resolved from this module's URL rather than the process cwd. */
const SCREEN_URL = new URL('../../app/pause.tsx', import.meta.url);

const SCREEN_SOURCE = readFileSync(fileURLToPath(SCREEN_URL), 'utf8');

/**
 * The file's live code: block comments, then line comments, removed.
 *
 * Not cosmetic. The screen's header and the reason block both *discuss* "the app went to the
 * background", `pauseReasonMessage` and the device row, so a raw-text scan would find the very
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

/**
 * The live code with the two theme tokens removed.
 *
 * `colors.background` and `backgroundColor` are style vocabulary, not prose about a backgrounding,
 * and the card legitimately uses both. Removing them is what lets the assertion below say the
 * sharper thing — the card names no *cause* — without a false positive on a legitimate style. The
 * minimum-length guard after the strip is what proves this is a filter and not a way to empty the
 * source.
 */
const SCREEN_WITHOUT_STYLE_TOKENS = SCREEN.replace(/backgroundColor/g, '').replace(/colors\.background/g, '');

/* -------------------------------------------------------------------------- */
/* 1. The line is read from the snapshot and worded by the module             */
/* -------------------------------------------------------------------------- */

describe('the pause reason is read from the snapshot and worded by interruptions.ts', () => {
  test('the stripped source is substantial, so the scans below mean something', () => {
    assert.ok(SCREEN.length > 3000, `app/pause.tsx stripped to ${SCREEN.length} chars — stripper broken?`);
    assert.ok(
      SCREEN_WITHOUT_STYLE_TOKENS.length > 2500,
      `the style-token filter left ${SCREEN_WITHOUT_STYLE_TOKENS.length} chars — it is eating live code`,
    );
  });

  test('the words come from pauseReasonMessage, called on the snapshot’s reason', () => {
    assert.ok(
      /import \{ pauseReasonMessage \} from '@\/game\/interruptions'/.test(SCREEN),
      'the card does not import pauseReasonMessage — the words would be spelled here',
    );
    const calls = SCREEN.match(/pauseReasonMessage\(/g) ?? [];
    assert.equal(calls.length, 1, `pauseReasonMessage is called ${calls.length} time(s); one line needs one`);
    assert.ok(
      /pauseReasonMessage\(session\.reason\)/.test(SCREEN),
      'the message is not derived from the snapshot’s reason',
    );
  });

  test('the reason is the snapshot’s field, not a local constant', () => {
    // `session` is the `useSyncExternalStore` read of `sessionStore`; `.reason` is the field phase 9,
    // milestone 7 added to `SessionSnapshot`. Both halves are asserted, so neither the field nor its
    // source can be swapped for a literal without failing here.
    assert.ok(/session\.reason === null/.test(SCREEN), 'the card tests no reason for emptiness');
    assert.ok(/session\.reason\b/.test(SCREEN), 'the card reads no reason from the snapshot');
    assert.ok(
      /useSyncExternalStore\(subscribe, snapshot, snapshot\)/.test(SCREEN),
      'the snapshot is not read through the documented store triple',
    );
  });

  test('the card spells no cause of its own', () => {
    // The sharp claim: with the two theme tokens set aside, the card's live code says "background"
    // nowhere, and repeats no fragment of any message. A second spelling of the reason — the thing
    // that would rot when the module's wording changed — cannot land here.
    assert.ok(
      !/\bbackground\b/i.test(SCREEN_WITHOUT_STYLE_TOKENS),
      'app/pause.tsx spells a backgrounding itself rather than calling pauseReasonMessage',
    );
    for (const reason of PAUSE_REASONS) {
      // Fourteen characters is long enough that no style token or word can collide with it, and short
      // enough that a real paraphrase of the sentence would. The messages all start with a capital,
      // so this compares a distinctive opening rather than the whole sentence.
      const fragment = pauseReasonMessage(reason).slice(0, 14);
      assert.ok(
        !SCREEN_WITHOUT_STYLE_TOKENS.includes(fragment),
        `app/pause.tsx repeats ${pauseReasonMessage(reason)}’s opening (“${fragment}”) instead of calling the module`,
      );
    }
  });

  test('the line renders conditionally, so a run with no reason draws nothing', () => {
    assert.ok(
      /session\.reason === null \? null :/.test(SCREEN),
      'the reason line is not gated on a null reason — a run with no cause would draw an empty line',
    );
  });

  test('the line carries the testID milestone 10’s device rows look for', () => {
    assert.ok(/testID="pause-reason"/.test(SCREEN), 'the reason line has no testID="pause-reason"');
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Phase 3’s two decisions survive                                         */
/* -------------------------------------------------------------------------- */

describe('the card still offers no Resume on a finished run, and still refuses an empty store', () => {
  test('Resume is absent rather than disabled once the run is over', () => {
    // Phase 3's rule, restated by this milestone because a new subtitle is exactly the kind of edit
    // that a "tidy up the button row" change rides along with.
    assert.ok(
      /session\.status === 'cleared' \|\| session\.status === 'failed'/.test(SCREEN),
      'the card no longer distinguishes a finished run',
    );
    assert.ok(/over \? null :/.test(SCREEN), 'Resume is not gated on the run being over');
    assert.ok(/onChoose\('resume'\)/.test(SCREEN), 'the Resume button is gone entirely');
  });

  test('a store with no run still renders the named refusal', () => {
    assert.ok(/session === null/.test(SCREEN), 'the card never tests for a missing session');
    assert.ok(/testID="pause-refusal"/.test(SCREEN), 'the refusal card has no testID');
    assert.ok(/router\.replace\('\/select'\)/.test(SCREEN), 'the refusal offers no way to Song Select');
  });
});
