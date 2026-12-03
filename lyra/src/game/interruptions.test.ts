/**
 * Interruptions — phase 9, milestone 7.
 *
 * The milestone's only declared gate file, and it has two halves that could not be further apart:
 * a **transition table** that is a real assertion over a pure function, and a **source scan** of
 * two screens that a Node test cannot import. Both are here because both are the milestone's
 * claims, and neither belongs in a file a reader would think to look in.
 *
 * # What the table proves, and why it is not just a loop
 *
 * `interruptionFor` is five clauses and the order *is* the policy, so a test that only walked the
 * grid would pass on a function that got the order right by luck. So:
 *
 * - the full grid is asserted against an **independently written** expectation (below), for every
 *   app-state pair and every run status, so a clause reordered anywhere fails somewhere;
 * - and the eight transitions a reader actually cares about are then named one at a time —
 *   `active → inactive` (the control-centre swipe: a decision), `active → background`,
 *   `inactive → background` (the tolerated second step), `background → inactive` (ignore),
 *   `inactive → active` (ignore), `background → active` (ignore: no auto-resume), `unknown →
 *   active` (ignore: the initial state), and `active → active` (the repeated event iOS likes to
 *   send). A grid alone would let all three return paths be deleted together without a line
 *   reading "no auto-resume" ever failing.
 *
 * # What the scan proves, and what it cannot
 *
 * The reason reaches `/pause` through `sessionStore`, and this file proves the two screens'
 * *sources* say the right things (`pauseScreen.test.ts` is the detailed one). The device proof —
 * pull the shade mid-song, an incoming call, and check the run is paused with the audio and the
 * picture in agreement — is milestone 10's §13.16 row and is not duplicated here.
 *
 * # The economy refusals are checked, not asserted in prose
 *
 * The milestone says the two refusals "need no code". That is a claim about the *build*, so it is
 * checked as one: every `PURCHASE_OUTCOME_KINDS` member has a line through `purchaseMessage`, and
 * `app/shop.tsx`'s sold-out branch draws no press handler. The **walk** of those refusals on a
 * phone is milestone 10's §13.12 — the header of the third describe says so, and points at the
 * two tests that already cover the model (`shopScreen.test.ts:184-213`, `economy.test.ts:102-156`).
 *
 * # The guard on the guard
 *
 * Every scan asserts a **minimum stripped length** before the claim it makes, so a regex broken by
 * a reformat fails loudly instead of passing over an empty string. `shopScreen.test.ts` set the
 * convention in this directory; `deviceQa.test.ts` states it as a rule.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

import {
  INTERRUPTING_APP_STATES,
  INTERRUPTION_APP_STATES,
  PAUSE_REASONS,
  interruptionFor,
  pauseReasonMessage,
  type InterruptionAppState,
  type PauseReason,
} from '@/game/interruptions';
import { PURCHASE_OUTCOME_KINDS, purchaseMessage, type PurchaseOutcome } from '@/state/economy';
import type { GameplayStatus } from '@/game/session';

/* -------------------------------------------------------------------------- */
/* Reading sources                                                            */
/* -------------------------------------------------------------------------- */

/** A path's source text, resolved from this module's URL rather than the process cwd. */
function read(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
}

/**
 * A file's live code: block comments, then line comments, removed.
 *
 * Load-bearing for both scans below: `interruptions.ts`'s own header names `react-native` and
 * `AppStateStatus` to explain why it does *not* import them, and both headers describe the very
 * strings the scans assert about. A raw-text scan would find them in the explanation.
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

/* -------------------------------------------------------------------------- */
/* 1. The transition table                                                    */
/* -------------------------------------------------------------------------- */

/** Every run status, in the order `session.ts` declares them. */
const RUN_STATUSES: readonly GameplayStatus[] = ['countdown', 'playing', 'paused', 'cleared', 'failed'];

/**
 * The policy, written a second time as an expectation.
 *
 * Deliberately not a call into `interruptionFor`: an expectation derived from the implementation
 * cannot fail. This is the spec's own table — refuse an over run, ignore a paused one, pause into
 * `inactive` from `active` and into `background` from `active`/`inactive`, and nothing else — and
 * the grid below asserts the implementation agrees with it on every one of the 5 × 5 × 5 cells.
 */
function expectedFor(
  previousAppState: InterruptionAppState,
  nextAppState: InterruptionAppState,
  runStatus: GameplayStatus,
): { action: 'pause'; reason: PauseReason } | { action: 'ignore' } | { action: 'refuse' } {
  if (runStatus === 'cleared' || runStatus === 'failed') return { action: 'refuse' };
  if (runStatus === 'paused') return { action: 'ignore' };
  if (nextAppState === 'inactive' && previousAppState === 'active') {
    return { action: 'pause', reason: 'interrupted' };
  }
  if (
    nextAppState === 'background' &&
    (previousAppState === 'active' || previousAppState === 'inactive')
  ) {
    return { action: 'pause', reason: 'backgrounded' };
  }
  return { action: 'ignore' };
}

describe('interruptionFor, over the whole grid', () => {
  test('the app states are the five React Native declares, and the interrupting pair is a subset', () => {
    // The restated union must be the live one: `AppState.js` declares
    // `'inactive' | 'background' | 'active' | 'extension' | 'unknown'`, and a sixth added upstream
    // would otherwise be silently `ignore`d here. Sorted, so the assertion is about membership.
    assert.deepEqual(
      [...INTERRUPTION_APP_STATES].sort(),
      ['active', 'background', 'extension', 'inactive', 'unknown'],
      'the restated AppStateStatus union has drifted from React Native’s',
    );
    assert.deepEqual([...INTERRUPTING_APP_STATES], ['inactive', 'background']);
    for (const state of INTERRUPTING_APP_STATES) {
      assert.ok(
        (INTERRUPTION_APP_STATES as readonly string[]).includes(state),
        `${state} is interrupting but not an app state`,
      );
    }
  });

  test('every pair × every status lands where the policy says', () => {
    let cells = 0;
    for (const runStatus of RUN_STATUSES) {
      for (const previousAppState of INTERRUPTION_APP_STATES) {
        for (const nextAppState of INTERRUPTION_APP_STATES) {
          assert.deepEqual(
            interruptionFor({ previousAppState, nextAppState, runStatus }),
            expectedFor(previousAppState, nextAppState, runStatus),
            `${previousAppState} → ${nextAppState} while ${runStatus}`,
          );
          cells += 1;
        }
      }
    }
    // Non-vacuity: five statuses × five states × five states. A loop that stopped early would
    // otherwise look like a passing table.
    assert.equal(cells, RUN_STATUSES.length * INTERRUPTION_APP_STATES.length * INTERRUPTION_APP_STATES.length);
    assert.equal(cells, 125);
  });
});

describe('the transitions a reader actually cares about', () => {
  const playing = (previousAppState: InterruptionAppState, nextAppState: InterruptionAppState) =>
    interruptionFor({ previousAppState, nextAppState, runStatus: 'playing' });

  test('active → inactive pauses as an interruption (a control-centre swipe is a decision)', () => {
    // iOS cannot distinguish a call, a shade pull and a control-centre swipe in the time it has, and
    // the interval either of them costs is unrecoverable. So it pauses, and the card says so.
    assert.deepEqual(playing('active', 'inactive'), { action: 'pause', reason: 'interrupted' });
  });

  test('active → background pauses as a backgrounding', () => {
    assert.deepEqual(playing('active', 'background'), { action: 'pause', reason: 'backgrounded' });
  });

  test('inactive → background also pauses, so a missed inactive step cannot lose the run', () => {
    // iOS may suspend the app before the `inactive` event is delivered. Accepting `inactive` as the
    // previous state is what catches the backgrounding anyway.
    assert.deepEqual(playing('inactive', 'background'), { action: 'pause', reason: 'backgrounded' });
  });

  test('background → inactive, inactive → active and background → active act on nothing', () => {
    // The three return paths, and the milestone's "resuming is the player's decision". If any of
    // these paused, a player returning would find a second card on top of the first; if any resumed,
    // a song would start into an audio session nobody has checked.
    for (const [previousAppState, nextAppState] of [
      ['background', 'inactive'],
      ['inactive', 'active'],
      ['background', 'active'],
    ] as const) {
      assert.deepEqual(playing(previousAppState, nextAppState), { action: 'ignore' }, `${previousAppState} → ${nextAppState}`);
    }
  });

  test('unknown → active and active → active act on nothing', () => {
    // `unknown` is the initial state before the first event; pausing on the way out of it would
    // freeze a run at launch. A repeated `active` is an event iOS does send.
    assert.deepEqual(playing('unknown', 'active'), { action: 'ignore' });
    assert.deepEqual(playing('active', 'active'), { action: 'ignore' });
  });

  test('extension and unknown never pause in either direction', () => {
    for (const state of ['extension', 'unknown'] as const) {
      for (const other of INTERRUPTION_APP_STATES) {
        if (state === other) continue;
        // As a *destination* neither is interrupting, so nothing pauses into them.
        assert.deepEqual(playing(other, state).action === 'pause', false, `${other} → ${state} paused`);
      }
    }
  });
});

describe('a finished run refuses, and a paused one ignores', () => {
  test('cleared and failed refuse every transition into an interrupting state', () => {
    for (const runStatus of ['cleared', 'failed'] as const) {
      for (const previousAppState of INTERRUPTION_APP_STATES) {
        for (const nextAppState of INTERRUPTING_APP_STATES) {
          assert.deepEqual(
            interruptionFor({ previousAppState, nextAppState, runStatus }),
            { action: 'refuse' },
            `${previousAppState} → ${nextAppState} while ${runStatus}`,
          );
        }
      }
    }
  });

  test('a refusal carries no reason — the departure from the plan’s shape, pinned', () => {
    // The plan sketched `{action: 'refuse', reason}`. A refusal never opens a card, so a reason
    // would be a token with no reader. The shape is asserted so the deviation stays deliberate.
    const decision = interruptionFor({
      previousAppState: 'active',
      nextAppState: 'background',
      runStatus: 'cleared',
    });
    assert.deepEqual(decision, { action: 'refuse' });
    assert.equal('reason' in decision, false);
  });

  test('a paused run ignores every interruption, so a second card cannot stack', () => {
    for (const previousAppState of INTERRUPTION_APP_STATES) {
      for (const nextAppState of INTERRUPTION_APP_STATES) {
        assert.deepEqual(
          interruptionFor({ previousAppState, nextAppState, runStatus: 'paused' }),
          { action: 'ignore' },
          `${previousAppState} → ${nextAppState} while paused`,
        );
      }
    }
  });

  test('countdown is protected exactly as playing is', () => {
    // A backgrounding during the countdown must not skip it: the reducer resumes into `playing`
    // (`session.ts#resume`), which is phase 3's documented rule and not this milestone's to change.
    for (const previousAppState of INTERRUPTION_APP_STATES) {
      for (const nextAppState of INTERRUPTION_APP_STATES) {
        assert.deepEqual(
          interruptionFor({ previousAppState, nextAppState, runStatus: 'countdown' }),
          interruptionFor({ previousAppState, nextAppState, runStatus: 'playing' }),
          `${previousAppState} → ${nextAppState} differs between countdown and playing`,
        );
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 2. The reasons, and their words                                             */
/* -------------------------------------------------------------------------- */

describe('PAUSE_REASONS is exactly the five strings', () => {
  test('the tuple is the milestone’s five, in order', () => {
    // This assertion is what kills the plan's `'playerk-pause'` typo: it is written as the literal
    // five here, so a renamed member fails here as well as at `typecheck` on every `switch`.
    assert.deepEqual(
      [...PAUSE_REASONS],
      ['player-pause', 'backgrounded', 'interrupted', 'audio-stall', 'playback-failed'],
    );
  });
});

describe('pauseReasonMessage has a line for every reason', () => {
  test('every member yields a non-empty sentence', () => {
    for (const reason of PAUSE_REASONS) {
      const message = pauseReasonMessage(reason);
      assert.equal(typeof message, 'string');
      assert.ok(message.trim().length > 10, `'${reason}' yields "${message}", which is not a sentence`);
    }
  });

  test('backgrounded names the background', () => {
    assert.ok(/background/i.test(pauseReasonMessage('backgrounded')), 'the backgrounded line does not name the background');
  });

  test('interrupted says what happened rather than repeating its own name', () => {
    const message = pauseReasonMessage('interrupted');
    assert.ok(!/^(interrupted|interruption)\.?$/i.test(message.trim()), 'the interrupted line only echoes the word');
    assert.ok(/\b(call|interrupt)/i.test(message), 'the interrupted line names neither a call nor an interruption');
  });

  test('a player pause says the player paused, rather than "paused"', () => {
    // The eyebrow above the reason already reads "paused", so a line that only said it again would
    // be the noise this milestone exists to remove.
    const message = pauseReasonMessage('player-pause');
    assert.match(message, /\b(you|tapped|pause)/i);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. It stays loadable by tsx --test                                         */
/* -------------------------------------------------------------------------- */

describe('interruptions.ts imports nothing at runtime', () => {
  test('every import is `import type`', () => {
    // The `sus.ts`/`cues.ts` proof shape: this test *loading* the module is half the claim, and the
    // scan is the other half. A value import of `react-native` for `AppStateStatus` would still
    // typecheck — and would take `tsx --test` down at load time, turning the table above into a
    // claim about a phone.
    const source = read('../game/interruptions.ts');
    const stripped = liveCodeOf(source);
    assert.ok(stripped.length > 2000, `interruptions.ts stripped to ${stripped.length} chars — stripper broken?`);

    const imports = stripped.match(/^import\s.+$/gm) ?? [];
    assert.ok(imports.length >= 1, 'interruptions.ts has no import at all; the GameplayStatus import went missing');
    for (const line of imports) {
      assert.ok(line.startsWith('import type '), `interruptions.ts has a runtime import: ${line}`);
    }

    for (const forbidden of ['react-native', 'expo-', '@shopify', 'assets/registry']) {
      assert.ok(!stripped.includes(`'${forbidden}`), `interruptions.ts reaches ${forbidden}`);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The two economy refusals need no code — checked, not asserted           */
/* -------------------------------------------------------------------------- */

/** One outcome of each kind, so `purchaseMessage` is exercised rather than inspected. */
const OUTCOME_PER_KIND: Record<(typeof PURCHASE_OUTCOME_KINDS)[number], PurchaseOutcome> = {
  purchased: { kind: 'purchased', itemId: 'pastel', coinsAfter: 5123 },
  insufficient: { kind: 'insufficient', itemId: 'partner-one', price: 10000, coins: 123 },
  'already-owned': { kind: 'already-owned', itemId: 'pastel' },
  'sold-out': { kind: 'sold-out', itemId: 'primary' },
  'unknown-item': { kind: 'unknown-item', itemId: 'banana' },
};

describe('the two economy refusals need no code — the claim, checked', () => {
  /*
   * The milestone's sentence is "the two economy refusals need no code and this milestone says so".
   * A paragraph saying it would be worth nothing; these two checks are what make it a fact about
   * the build. **The walk** of both refusals on a phone — spend the balance down, open the 10,000
   * partner, press a hatched card — is milestone 10's §13.12, and the model is already pinned by
   * `shopScreen.test.ts:184-213` and `economy.test.ts:102-156`; nothing here duplicates either.
   */
  test('every outcome kind has a line through purchaseMessage', () => {
    assert.deepEqual(Object.keys(OUTCOME_PER_KIND).sort(), [...PURCHASE_OUTCOME_KINDS].sort());
    for (const kind of PURCHASE_OUTCOME_KINDS) {
      const message = purchaseMessage(OUTCOME_PER_KIND[kind]);
      assert.ok(message.trim().length > 0, `outcome '${kind}' has no toast line`);
    }
  });

  test('the insufficient line quotes both numbers, so a refusal cannot read as a bug', () => {
    assert.match(purchaseMessage(OUTCOME_PER_KIND.insufficient), /10,000/);
    assert.match(purchaseMessage(OUTCOME_PER_KIND.insufficient), /123/);
  });

  test('a card that cannot be bought in app/shop.tsx draws no press handler', () => {
    const shop = liveCodeOf(read('../../app/shop.tsx'));
    assert.ok(shop.length > 8000, `app/shop.tsx stripped to ${shop.length} chars — stripper broken?`);

    // The branch is `unavailable` — SOLD **or owned** — since a bought card must stop offering to
    // be bought. `shopScreen.test.ts` owns the fuller claim; this one keeps the original statement
    // ("an unavailable card has no handler") true after that branch grew a second cause.
    const start = shop.indexOf('if (unavailable) {');
    assert.notEqual(start, -1, 'app/shop.tsx has no unavailable branch, so there is nothing to check');
    const end = shop.indexOf('\n  return (', start);
    assert.notEqual(end, -1, 'the unavailable branch has no following return; the slice would be the whole file');

    const branch = shop.slice(start, end);
    assert.ok(branch.length > 100, `the unavailable branch sliced to ${branch.length} chars — too short to be the card`);
    assert.ok(!/onPress/.test(branch), 'the unavailable card has a press handler');
    assert.ok(!/onOpen/.test(branch), 'the unavailable card calls the pop-up opener');
    // And it is drawn as a `View`, not a disabled `Pressable`: a disabled Pressable is a handler that
    // still exists and a card that still looks pressable (`PillButton`'s absent-not-greyed rule).
    assert.ok(/<View/.test(branch), 'the unavailable card is not a View');
    assert.ok(!/<Pressable/.test(branch), 'the unavailable card is a Pressable');
  });
});
