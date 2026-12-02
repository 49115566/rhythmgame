/**
 * `/game`'s exits, read off disk — the regression guard for the reported crash.
 *
 * # The defect this file is named after
 *
 * The report was *"the app crashes whenever a song gets played"*, with no message. Two hundred
 * lines of header in `game.tsx` describe four exits, and the bug-fix pass found the one that
 * disagreed with its own documentation: **the in-song `restart` button called `onRestart`
 * directly**, which bumps `Playable`'s generation and remounts `GameSession` — so between the bump
 * and the outgoing mount's cleanup, two `expo-audio` players are live over one `doNotMix` audio
 * session. On iOS that overlap aborts the process rather than raising a JS error, which is exactly
 * why nothing appeared in a red box and why the reducer was not the culprit: 60 seeded
 * play-throughs with holds, pauses, failures and handoffs never throw.
 *
 * # Why a source scan rather than a test of behaviour
 *
 * `app/game.tsx` imports React Native, Skia and `expo-audio`, so no Node test can mount it, and
 * the failure mode is a *native* abort that no JS test could observe even with a renderer. What can
 * be checked is the thing that was actually wrong and that a reviewer would otherwise have to
 * re-derive by reading a 2 300-line file: **every path that stops or replaces the run's audio goes
 * through one helper, in one order, at every call site.**
 *
 * The scans below therefore assert three distinct claims:
 *
 * 1. **One pause helper.** `stopAudio` holds the `player.pause()` that an exit performs, and no
 *    exit calls `player.pause()` itself. The two other pauses in the file (`pauseRun`,
 *    `stopCalibration`) are not exits — they keep the player for a resume — and are asserted to
 *    stay where they are rather than merely not counted.
 * 2. **Stop before leave, at every exit.** `leaveToSelect`, `restartRun` and the results handoff
 *    each call `stopAudio()` *before* their navigation or remount, which is the ordering that makes
 *    "release is not the same instant as navigation" a property of the code.
 * 3. **The in-song restart uses the shared path.** The controls' `onPress` is `restartRun`, not the
 *    `onRestart` prop — the one-word difference that was the bug.
 *
 * `liveCodeOf` strips comments first, and that is load-bearing: this file's header and `game.tsx`'s
 * own prose both *name* the calls being checked, so a raw-text scan would find the strings it is
 * looking for in the paragraphs explaining them. That is the same stripper `gameFeedback.test.ts`
 * uses, for the same reason.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

/** `app/game.tsx`'s source, resolved from this module's URL rather than the process cwd. */
function read(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
}

/** A file's live code: block comments, then line comments, removed. */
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

const GAME = liveCodeOf(read('../../app/game.tsx'));

/**
 * One `const name = useCallback(` … `}, [deps]);` body, as offsets into {@link GAME}.
 *
 * A `useCallback` in this file ends at the two-space `  }, [` that closes it, or at `  }, []);`
 * when it has no dependencies. Searched from the declaration so a later helper with the same shape
 * cannot be mistaken for an earlier one.
 */
function callbackBody(name: string): { start: number; end: number } {
  const start = GAME.indexOf(`const ${name} = useCallback(`);
  assert.notEqual(start, -1, `app/game.tsx has no \`const ${name} = useCallback(\``);
  const end = GAME.indexOf('\n  }, [', start);
  assert.notEqual(end, -1, `${name}'s useCallback has no dependency array, so its body cannot be delimited`);
  return { start, end };
}

/** Where a token first appears at or after `from`, or `-1`. */
function indexFrom(token: string, from: number): number {
  const at = GAME.indexOf(token, from);
  return at;
}

describe('app/game.tsx: one helper performs the pause an exit needs', () => {
  test('the stripped source is substantial, so the scans below mean something', () => {
    assert.ok(GAME.length > 20_000, `app/game.tsx stripped to ${GAME.length} chars — stripper or path broken?`);
    for (const line of [
      'export default function GameRoute()',
      'export function ErrorBoundary(',
      'const stopAudio = useCallback(',
    ]) {
      assert.ok(GAME.includes(line), `app/game.tsx lost its code: ${line}`);
    }
  });

  test('stopAudio is the only exit that pauses, and it wraps the call', () => {
    const { start, end } = callbackBody('stopAudio');
    const body = GAME.slice(start, end);

    assert.ok(body.includes('clock.player.pause()'), 'stopAudio does not pause the player');
    assert.ok(/try \{/.test(body), 'stopAudio does not wrap the pause, so a native reset could throw out of an exit');
    assert.ok(/catch \{/.test(body), 'stopAudio does not catch; a throwing pause would take the navigation with it');
  });

  test('the file has exactly three pauses, and each is named here', () => {
    /*
     * Not "one pause in the whole file": `pauseRun` pauses a run that is going to be resumed, and
     * `stopCalibration` pauses after a calibration pass — neither is an exit, and both keeping the
     * player is the correct behaviour. So the count is pinned at three with the three owners named,
     * which fails if a fourth appears as well as if one moves.
     */
    const pauses = GAME.match(/clock\.player\.pause\(\)/g) ?? [];
    assert.equal(pauses.length, 3, `app/game.tsx pauses the player ${pauses.length} time(s); expected pauseRun, stopCalibration and stopAudio`);

    for (const name of ['stopAudio', 'pauseRun', 'stopCalibration']) {
      const { start, end } = callbackBody(name);
      assert.ok(
        GAME.slice(start, end).includes('clock.player.pause()'),
        `${name} no longer pauses the player`,
      );
    }
  });

  test('pauseRun and stopCalibration keep their own pause, with a warn', () => {
    /*
     * Both are pauses a resume follows, so they must **not** be routed through `stopAudio` — a
     * shared helper would be one refactor away from stopping the audio on a pause the player means
     * to come back from. Each warns instead of swallowing, because a failed pause here leaves a
     * song audible under the menu, which is a bug the log should name.
     */
    for (const name of ['pauseRun', 'stopCalibration']) {
      const { start, end } = callbackBody(name);
      const body = GAME.slice(start, end);
      assert.ok(!body.includes('stopAudio()'), `${name} stops the audio; a paused run must keep its player`);
      assert.ok(/console\.warn\(/.test(body), `${name} swallows a failed pause without a warn`);
    }
  });
});

describe('app/game.tsx: every exit stops the audio before it leaves', () => {
  test('leaveToSelect stops first, then replaces', () => {
    const { start, end } = callbackBody('leaveToSelect');
    const stop = indexFrom('stopAudio()', start);
    const replace = indexFrom("router.replace('/select')", start);

    assert.ok(stop !== -1, 'leaveToSelect does not call stopAudio');
    assert.ok(replace !== -1 && replace < end, "leaveToSelect does not replace to '/select'");
    assert.ok(stop < replace, 'leaveToSelect navigates before it stops the audio — the reported "old song keeps playing"');
  });

  test('restartRun stops first, then remounts', () => {
    const { start, end } = callbackBody('restartRun');
    const stop = indexFrom('stopAudio()', start);
    const restart = indexFrom('onRestart()', start);

    assert.ok(stop !== -1, 'restartRun does not call stopAudio');
    assert.ok(restart !== -1 && restart < end, 'restartRun does not call onRestart');
    assert.ok(
      stop < restart,
      'restartRun remounts before it stops the audio — two live players over one audio session, which is the reported crash',
    );
  });

  test('the results handoff stops first, then replaces', () => {
    // The handoff is inline in an effect rather than in a callback, so its two statements are
    // located in the file's own text rather than through `callbackBody`.
    const record = GAME.indexOf('telemetry.recordRun({ result: ended.result');
    assert.notEqual(record, -1, 'the handoff no longer records the run');

    const stop = indexFrom('stopAudio()', record);
    const replace = indexFrom("router.replace('/results')", record);
    assert.ok(stop !== -1, 'the handoff does not call stopAudio');
    assert.ok(replace !== -1, "the handoff does not replace to '/results'");
    assert.ok(stop < replace, 'the handoff navigates before it stops the audio');
  });

  test('no exit calls player.pause() itself', () => {
    // The defect's shape: a call site that pauses on its own is a call site free to forget. Every
    // `clock.player.pause()` must sit inside one of the three named helpers.
    const owners = ['stopAudio', 'pauseRun', 'stopCalibration'].map(callbackBody);
    for (const match of GAME.matchAll(/clock\.player\.pause\(\)/g)) {
      const at = match.index ?? -1;
      const inside = owners.some(({ start, end }) => at > start && at < end);
      assert.ok(inside, `a \`player.pause()\` at offset ${at} sits outside every named helper: an exit is pausing by hand again`);
    }
  });
});

describe('app/game.tsx: the in-song restart goes through the shared path', () => {
  test('the controls’ onPress is restartRun, never the bare onRestart prop', () => {
    /*
     * The one-word bug. `onRestart` is `Playable`'s prop, and calling it from the button skipped
     * every one of `restartRun`'s guarantees — the pause first of all.
     */
    const restartButton = GAME.match(/<DebugButton label="restart" onPress=\{([^}]+)\}/);
    assert.notEqual(restartButton, null, 'the in-song restart button is gone or reshaped');
    assert.equal(
      restartButton?.[1],
      'restartRun',
      `the in-song restart calls ${String(restartButton?.[1])}; it must call restartRun so the old player is paused first`,
    );
    assert.ok(
      !/onPress=\{onRestart\}/.test(GAME),
      'a control calls the bare onRestart prop, which skips the pause the remount needs',
    );
  });

  test('the pause menu’s restart command also uses restartRun', () => {
    // The other restart path: `endSession(state, 'restart')` then the shared helper, so the two
    // controls cannot drift apart again.
    const command = GAME.indexOf("if (command === 'restart')");
    assert.notEqual(command, -1, "the pause menu's restart command is gone");
    const call = indexFrom('restartRun()', command);
    assert.notEqual(call, -1, "the pause menu's restart does not call restartRun");
    assert.ok(
      !/ended\.next === 'game'\) onRestart\(\)/.test(GAME),
      "the pause menu's restart calls onRestart directly again",
    );
  });
});

describe('app/game.tsx: a failure in the route names itself', () => {
  test('the route exports expo-router’s ErrorBoundary, and prints the message', () => {
    /*
     * Gameplay is the one screen with an audio session, a native player and a frame loop, and it
     * had no boundary — so a throw during the run was the navigator's unhandled error, which in a
     * release build is the app going away with no message. The card is what makes the *next* report
     * of this class of crash arrive with its words attached.
     */
    assert.ok(/export function ErrorBoundary\(/.test(GAME), 'the route exports no ErrorBoundary');
    assert.ok(/ErrorBoundaryProps/.test(GAME), 'the boundary is not typed by expo-router’s own props');

    const start = GAME.indexOf('export function ErrorBoundary(');
    const body = GAME.slice(start, GAME.indexOf('\n}', start));
    assert.ok(/error\.message/.test(body), 'the boundary does not print the error message');
    assert.ok(/router\.replace\('\/select'\)/.test(body), 'the boundary offers no way back to Song Select');
    assert.ok(/retry\(\)/.test(body), 'the boundary has no retry');
  });
});
