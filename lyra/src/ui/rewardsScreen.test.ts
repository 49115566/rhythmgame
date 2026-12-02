/**
 * The Rewards screen, read off disk — phase 7, milestone 5.
 *
 * `app/rewards.tsx` cannot be imported by a Node test: it imports `react-native`, `expo-router`,
 * `@shopify/react-native-skia`, `react-native-reanimated` and `@/assets/registry` (whose `require()`
 * of a `.png` throws under `tsx --test`). So this is the headless idiom `menuScreens.test.ts`,
 * `customizationScreen.test.ts`, `shopScreen.test.ts`, `skinDetailScreen.test.ts` and
 * `resultsScreen.test.ts` all use: read the source, strip the comments, and assert about the code
 * that is actually there. A file beyond the milestone's declared list for the reason milestones
 * 6–10 each added one — no route file can be imported here.
 *
 * # What it pins, and why each rots silently otherwise
 *
 * 1. **Every one of the fourteen rects is placed through `menuRect`.** The table is milestone 1's and
 *    `menuLayout.test.ts` already audits it against `03_rewards_screen.json`; a screen that reached
 *    past it for a percentage would put a second copy of a wireframe number in the app. The keys are
 *    iterated from `REWARDS_LAYOUT` as a value rather than restated, so a fifteenth rect added to the
 *    table fails here until the screen places it.
 * 2. **No placeholder and no phase-3 residue.** The spec's mission texts are squiggles and its title
 *    is a pencil drawing; §3.1 bans shipping any of that. Either left behind is a screen that tells
 *    the player it is unfinished.
 * 3. **Exactly one store read, and the reward read unsubscribed.** The reward and the card come from
 *    `sessionStore` slots — written once at the handoff, so they cannot change under the mount — and
 *    the profile from one `(subscribe, snapshot, snapshot)` triple.
 * 4. **The bar is `reward.ts`'s, played rather than computed.** `xpBarStages` inside a `useMemo`, one
 *    `withTiming` per stage at `motion.xpFillMs`, chained on the previous leg's completion — and
 *    **no `LEVEL_XP_SPAN`, no `levelProgress`**, which is the source-level statement that this screen
 *    does not divide XP by a level span. A screenshot cannot tell a correct bar from a wrong one and a
 *    single-timing bar is the bug `reward.ts`'s stages exist to prevent, so the shape is asserted.
 * 5. **Both coin figures are the app's formatter.** `coinsFromRun` and `coinsFromMissions` are both
 *    named, the credited total goes through `formatScore`, the balance is `Owned:` on its own line as
 *    the spec's `line_break` says, and the coin is `ICONS.coin` — the asset `CurrencyPill` draws, so
 *    the two screens cannot print or picture different coins.
 * 6. **The mission rows are live state.** `snapshot().missions` mapped, `label`/`progress`/`target`
 *    read, a tick path authored locally (`GLYPH_NAMES` has no tick) and `reward.missionsCompleted`
 *    used for the just-completed row.
 * 7. **The navigation is one push and three replaces.** The Shop is a place the player stepped into;
 *    the two shortcuts and the refusal are destinations. A fourth replace would mean a path added
 *    without deciding what Back should do.
 * 8. **This screen writes nothing and owns no audio.** No `completeRun`, no mission advance, no
 *    purchase, no setting, no audio module — the source-level half of "a second visit pays nothing".
 *    Its chime is phase 9's, played through the one owner in `@/audio/SfxHost`; the screen creates no
 *    player, so "owns no audio" is still exactly true.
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

import { REWARDS_LAYOUT } from './menuLayout';

/* -------------------------------------------------------------------------- */
/* Reading the screen                                                         */
/* -------------------------------------------------------------------------- */

/** `app/rewards.tsx`, resolved from this module's URL rather than the process cwd. */
const SCREEN_URL = new URL('../../app/rewards.tsx', import.meta.url);

const SCREEN_SOURCE = readFileSync(fileURLToPath(SCREEN_URL), 'utf8');

/**
 * A source file's live code: block comments, then line comments, removed.
 *
 * Not cosmetic. The screen's header *discusses* the spec's squiggles, "phase 3", the literal
 * `1600`, `bounds_pct`, `LEVEL_XP_SPAN`, `levelProgress`, `completeRun`, `menuBgm` and `SFX` — so a
 * naive scan would find the very strings it asserts the absence of, in the explanation of why they
 * are absent.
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

/** Every rect the rewards spec gives it, by the table's own key. Fourteen of them. */
const SCREEN_KEYS = Object.keys(REWARDS_LAYOUT);

/* -------------------------------------------------------------------------- */
/* 1. Substantial, and free of placeholders                                   */
/* -------------------------------------------------------------------------- */

describe('the Rewards screen ships no placeholder and no stand-in copy', () => {
  test('the stripped source is substantial, so the scans below mean something', () => {
    assert.ok(SCREEN.length > 6000, `app/rewards.tsx stripped to ${SCREEN.length} chars — stripper broken?`);
  });

  test('no bracketed placeholder text, and no squiggle', () => {
    // The spec writes `~~~ (mission placeholder)` for all three rows and squiggles for the title.
    // Uppercase-only, for `menuScreens.test.ts`'s reason: an index expression (`ICONS[…]`) is not a
    // placeholder, and a wider pattern would fail on correct code.
    const found = SCREEN.match(/\[[A-Z][A-Z0-9 _/:-]*\]/g) ?? [];
    assert.deepEqual(found, [], `app/rewards.tsx contains what looks like a bracketed placeholder: ${found.join(', ')}`);
    assert.ok(!/placeholder/i.test(SCREEN), 'the screen says "placeholder"');
    assert.ok(!/~~~/.test(SCREEN), 'the screen ships the spec’s squiggle for a mission row');
  });

  test('no phase-3 or "phase 6 replaces" residue', () => {
    // The phase-3 stand-in said both. A rewrite that kept either would advertise the card as
    // temporary — the class of lie `menuScreens.test.ts` already guards on Home and Start.
    assert.ok(!/phase 6 replaces/i.test(SCREEN), 'the screen still says "phase 6 replaces"');
    assert.ok(!/phase 3/i.test(SCREEN), 'the screen still carries a phase-3 label');
    assert.ok(!/stand-in/i.test(SCREEN), 'the screen still calls itself a stand-in');
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Every wireframe rect, through the one conversion                        */
/* -------------------------------------------------------------------------- */

describe('the screen places every wireframe rect through menuRect', () => {
  test('the table still has its fourteen keys, so the iteration below is the whole spec', () => {
    // The count first: a table that lost a key would otherwise make the loop below pass by iterating
    // fewer times. Milestone 1's audit is what proves the numbers; this is the screen's own count.
    assert.equal(SCREEN_KEYS.length, 14, `REWARDS_LAYOUT has ${SCREEN_KEYS.length} keys, not 14`);
  });

  test('no literal 1600, no wireframe field read directly, no spread Pct', () => {
    assert.ok(!/\b1600\b/.test(SCREEN), 'app/rewards.tsx hard-codes the 1600-px canvas');
    assert.ok(!/bounds_pct/.test(SCREEN), 'app/rewards.tsx reads a wireframe field directly');
    // The bug `menuRect`'s docstring names: `x`/`y` are not style properties, so a spread typechecks
    // and every box lands at the stage's top-left corner.
    assert.ok(!/\.\.\.[A-Z_]+_LAYOUT\./.test(SCREEN), 'a layout Pct is spread into a style');
  });

  test('every key in REWARDS_LAYOUT is placed, and menuRect is called for each', () => {
    for (const key of SCREEN_KEYS) {
      assert.ok(SCREEN.includes(`REWARDS_LAYOUT.${key}`), `the screen never places REWARDS_LAYOUT.${key}`);
    }

    const calls = SCREEN.match(/menuRect\(/g) ?? [];
    assert.ok(calls.length >= 14, `app/rewards.tsx calls menuRect only ${calls.length} time(s); fourteen rects need fourteen`);
  });

  test('card children are re-origined rather than double-offset', () => {
    /*
     * `MenuCard` is `position: 'absolute'`, so a child placed with its *stage* `left`/`top` lands
     * double-offset (`customization.tsx#local` records the trap). Thirteen of the fourteen rects are
     * card-local; the fourteenth is the card itself, whose box *is* the stage-space rect, so the
     * count is the thirteen `local(menuRect(…)` call sites and not fourteen — stated here rather
     * than rounded up, because a padded assertion is the kind that stops catching anything.
     */
    assert.ok(/function local\(/.test(SCREEN), 'there is no card-local origin helper');
    const localised = SCREEN.match(/local\(menuRect\(/g) ?? [];
    assert.ok(localised.length >= 13, `only ${localised.length} rect(s) are re-origined into their card`);
  });

  test('the two radii come from the tokens, not from literals', () => {
    // `radii.rewards` is `03_rewards_screen.json#rewards_card`'s 26 and `radii.panel` is
    // `#coin_panel`'s and `#missions_panel`'s 14. A bare number here would be a wireframe value
    // living outside the transcribed table `theme.ts` keeps.
    assert.ok(/radii\.rewards \* scale/.test(SCREEN), 'the card radius is not radii.rewards');
    assert.ok(/radii\.panel \* scale/.test(SCREEN), 'the panel radius is not radii.panel');
  });
});

/* -------------------------------------------------------------------------- */
/* 3. One store read, and the reward read unsubscribed                        */
/* -------------------------------------------------------------------------- */

describe('the screen reads both stores on their documented shapes', () => {
  test('exactly one useSyncExternalStore, on the profile store’s triple', () => {
    const reads = SCREEN.match(/useSyncExternalStore\(/g) ?? [];
    assert.equal(reads.length, 1, `the screen reads ${reads.length} stores; one is the claim`);
    assert.ok(
      /useSyncExternalStore\(\s*profileStore\.subscribe,\s*profileStore\.snapshot,\s*profileStore\.snapshot,?\s*\)/.test(
        SCREEN,
      ),
      'the profile read is not the aliased (subscribe, snapshot, snapshot) triple store.ts prescribes',
    );
    assert.ok(/import \* as profileStore from '@\/state\/store'/.test(SCREEN), 'the profile store is not aliased');
  });

  test('the reward and the card come from the session store, which is not subscribed', () => {
    // Both slots are written once at the handoff and the store keeps the first of each, so neither
    // can change under the mount; subscribing would re-render on every coin or setting change for
    // values outside the notifying slice.
    assert.ok(/from '@\/game\/sessionStore'/.test(SCREEN), 'the session store is not imported');
    assert.ok(/\brewardFromSession\(\)/.test(SCREEN), 'the reward is not read from the session slot');
    assert.ok(/\bresult\(\)/.test(SCREEN), 'the card is not read from result()');
    assert.ok(!/sessionStore\.subscribe/.test(SCREEN), 'the session store is subscribed to, which the reward does not need');
  });

  test('the refusal keeps a named card and its own way out', () => {
    // `clearResult` drops the pair when the next run begins, so a Rewards card reached afterwards has
    // no run behind it. A card of zeroes would be a lie about the player's balance; the spec draws no
    // refusal, which is the recorded deviation.
    assert.ok(/testID="rewards-refusal"/.test(SCREEN), 'the refusal card has no testID');
    assert.ok(/reward === null/.test(SCREEN), 'the screen never tests for a missing reward');
  });
});

/* -------------------------------------------------------------------------- */
/* 4. The bar: reward.ts's stages, played once                               */
/* -------------------------------------------------------------------------- */

describe('the XP bar plays reward.ts’s stages and computes no fraction itself', () => {
  test('the stages come from xpBarStages, memoized on the reward', () => {
    assert.ok(
      /useMemo\(\(\) => xpBarStages\(reward\), \[reward\]\)/.test(SCREEN),
      'the stages are not a useMemo over the reward — a fresh array per render would restart the fill',
    );
    assert.ok(/from '@\/state\/reward'/.test(SCREEN), 'the stages are not imported from the reward module');
  });

  test('each leg is one withTiming at motion.xpFillMs, chained on completion', () => {
    assert.ok(
      /withTiming\(\s*stage\.to,\s*\{ duration: motion\.xpFillMs/.test(SCREEN),
      'the leg is not a timing to the stage’s end at motion.xpFillMs',
    );
    // The chain, structurally: the timing's callback takes `finished` and re-enters the stage runner
    // only when the leg completed. A `withSequence` of every leg would run them back to back with no
    // interruption check; a single timing across a level-up is the bug the stages exist to prevent.
    assert.ok(
      /finished => \{[\s\S]*?if \(finished\) runOnJS\(play\)\(index \+ 1\);/.test(SCREEN),
      'the leg does not chain the next stage on its own completion',
    );
    assert.ok(/cancelAnimation\(fill\)/.test(SCREEN), 'an unmount mid-fill is not cancelled');
  });

  test('no local division: neither LEVEL_XP_SPAN nor levelProgress appears', () => {
    // The whole point of `xpBarStages` living in `reward.ts`. A screen that divided XP by the span
    // would clamp at 1 (`profile.ts#levelProgress`), so a level-up would freeze the bar at full — a
    // defect no screenshot review catches and `reward.test.ts` cannot see.
    //
    // Matched as a **call**, not as a word: `REWARDS_LAYOUT.levelProgressBar` contains the substring
    // `levelProgress` and is the spec's own rect name, so a looser pattern would fail correct code.
    assert.ok(!/LEVEL_XP_SPAN/.test(SCREEN), 'the screen divides by the level span');
    assert.ok(!/levelProgress\s*\(/.test(SCREEN), 'the screen computes its own fraction');
    assert.ok(!/from '@\/state\/profile'[\s\S]{0,200}?levelProgress/.test(SCREEN), 'levelProgress is imported');
    assert.ok(/formatXpGain\(reward\)/.test(SCREEN), 'the gain label is not the reward module’s formatter');
  });
});

/* -------------------------------------------------------------------------- */
/* 5. The coins: the app's formatter and the app's coin                       */
/* -------------------------------------------------------------------------- */

describe('the coin panel prints the paid amounts through the app’s formatters', () => {
  test('both halves of the payout are named, and summed once for the credited figure', () => {
    assert.ok(/coinsFromRun/.test(SCREEN), 'the run’s coins are never read');
    assert.ok(/coinsFromMissions/.test(SCREEN), 'the mission payout is never read — the spec’s A_COINS_MISSIONS');
    assert.ok(
      /formatScore\(reward\.coinsFromRun \+ reward\.coinsFromMissions\)/.test(SCREEN),
      'the credited figure is not the sum of the two paid halves',
    );
  });

  test('every figure on the panel goes through formatScore', () => {
    const calls = SCREEN.match(/formatScore\(/g) ?? [];
    assert.ok(calls.length >= 2, `formatScore is called ${calls.length} time(s); the credited and owned figures need it`);
  });

  test('the balance breaks onto its own line, as the spec’s line_break says', () => {
    assert.ok(/Owned:/.test(SCREEN), 'the balance has no "Owned:" label');
    assert.ok(/formatScore\(app\.profile\.coins\)/.test(SCREEN), 'the balance is not the profile’s coins');
  });

  test('the coin is the committed asset, the same one CurrencyPill draws', () => {
    // `ICONS.coin` is pipeline art, so this is an Image over the asset handle rather than a Skia
    // circle — which is what makes the coin look the same here as in the Shop's pill.
    assert.ok(/source=\{ICONS\.coin\}/.test(SCREEN), 'the coin icon is not drawn from ICONS.coin');
    assert.ok(/resizeMode="contain"/.test(SCREEN), 'the coin is not letterboxed into its rect');
  });
});

/* -------------------------------------------------------------------------- */
/* 6. The mission rows: live state, a tick, and the just-completed payout      */
/* -------------------------------------------------------------------------- */

describe('the mission rows are the snapshot’s, not the spec’s squiggles', () => {
  test('the rows are mapped from the live mission set', () => {
    assert.ok(/app\.missions/.test(SCREEN), 'the missions are not read from the snapshot');
    assert.ok(/missions\.map\(/.test(SCREEN), 'the rows are not mapped from the mission set');
    assert.ok(/snapshot/.test(SCREEN), 'the snapshot is never read');
  });

  test('the label, the progress and the target all come from MissionState', () => {
    // The spec’s third row draws `(2/4)`; the numbers must be `MissionState`’s, never the literal.
    for (const field of ['mission.label', 'mission.progress', 'mission.target']) {
      assert.ok(SCREEN.includes(field), `the rows never read ${field}`);
    }
  });

  test('the tick is a locally authored path, and GLYPH_NAMES is not touched', () => {
    // No tick exists in the kit’s `GLYPH_NAMES`, and `IconButton.tsx` is not this milestone’s file —
    // the same trade `app/results.tsx` made for its block arrow.
    assert.ok(/const TICK_PATH =/.test(SCREEN), 'there is no authored tick path');
    assert.ok(/<Path/.test(SCREEN), 'the tick is not drawn as a Skia path');
    assert.ok(!/GLYPH_NAMES/.test(SCREEN), 'the screen reaches into GLYPH_NAMES');
  });

  test('a mission this run completed is drawn as just-completed', () => {
    // §3.5: "completion awards coins which the Rewards screen reflects". The per-row payout caption is
    // the deviation that makes that visible; `missionsCompleted` is the reward's own list, passed into
    // the rows as `completed` so the row does not re-read the reward.
    assert.ok(/reward\.missionsCompleted/.test(SCREEN), 'the just-completed missions are never read');
    assert.ok(
      /completed=\{reward\.missionsCompleted\}/.test(SCREEN),
      'the completion list is not passed into the mission rows',
    );
    assert.ok(/completed\.includes\(mission\.id\)/.test(SCREEN), 'the rows never test membership of the completion list');
  });
});

/* -------------------------------------------------------------------------- */
/* 7. One push, three replaces                                                */
/* -------------------------------------------------------------------------- */

describe('the navigation is one push and three replaces', () => {
  test('the Shop is the one push', () => {
    // A place the player stepped into from this card, so Back is this card.
    const pushes = SCREEN.match(/router\.push\(/g) ?? [];
    assert.equal(pushes.length, 1, `the screen pushes ${pushes.length} time(s); the Shop is the one place`);
    assert.ok(/router\.push\('\/shop'\)/.test(SCREEN), 'the Shop button is not wired to /shop');
  });

  test('both shortcuts and the refusal replace', () => {
    // A Rewards card belongs to a run that has ended, so a back gesture into it is a stack the player
    // cannot account for. That is three exits that replace, and the count is the assertion.
    assert.ok(/router\.replace\('\/home'\)/.test(SCREEN), 'the home shortcut does not replace to /home');
    assert.ok(/router\.replace\('\/select'\)/.test(SCREEN), 'there is no replace to /select');
    const replaces = SCREEN.match(/router\.replace\(/g) ?? [];
    assert.equal(replaces.length, 3, `the screen has ${replaces.length} replace(s); two shortcuts and the refusal are the three`);
  });
});

/* -------------------------------------------------------------------------- */
/* 8. No write path and no audio owner                                        */
/* -------------------------------------------------------------------------- */

describe('the screen writes nothing and owns no audio', () => {
  test('no award, no mission advance, no purchase and no setting write', () => {
    /*
     * The award landed at the handoff (`store.ts#completeRun`), before `/results` drew — which is why a
     * force-quit on this screen keeps the coins and why a second visit pays nothing. A call to any of
     * these from here would be a second payment for one run.
     */
    for (const forbidden of ['completeRun', 'recordMissionProgress', 'advanceFrom', 'purchaseItem', 'setSetting']) {
      assert.ok(!SCREEN.includes(forbidden), `the screen calls ${forbidden}, which is a write this card must not make`);
    }
  });

  test('plays its credit through the one owner, and owns no player of its own', () => {
    /*
     * Phase 7 wrote this as "no audio: /rewards is outside the allowlist and phase 9 owns sound".
     * Phase 9, milestone 5 has now paid that debt, so the claim is replaced rather than deleted:
     *
     * - the screen **still** creates no player and imports no audio module — one owner is the whole
     *   design, and `app/shop-item.tsx`'s own chime is the deliberate exception recorded elsewhere;
     * - it **does** play the chime, through `playUiSfx` from `@/audio/SfxHost`, at the one instant the
     *   credit lands.
     *
     * `SFX` stays forbidden as a bare identifier: a screen reaching the registry for an asset is how
     * a second player gets made. The cue's file is resolved once, in the host.
     */
    for (const forbidden of ['expo-audio', 'menuBgm', 'SFX']) {
      assert.ok(!SCREEN.includes(forbidden), `the screen reaches for ${forbidden}; only the host may`);
    }
    assert.ok(
      /import \{ playUiSfx \} from '@\/audio\/SfxHost'/.test(SCREEN),
      'the screen does not import the one SFX owner',
    );
    assert.ok(/playUiSfx\('purchase-chime'\)/.test(SCREEN), 'the screen never plays the credit chime');
  });
});
