/**
 * The countdown, the outro and the stall rule — phase 3, milestone 6.
 *
 * Three small derivations, each with a boundary that is easy to get wrong and impossible to
 * see on a phone:
 *
 * - the countdown's word changes at exactly `endMs − n × step`, and the last word is held to
 *   `endMs` rather than cut off a frame early;
 * - the SONG CLEAR card appears only for a `cleared` run and only past the last note's end;
 * - a stall fires on the **anchor's age**, not on song time.
 *
 * The countdown window below is Neon Skyline's real one: its first note is at 8571 ms, so
 * `countdownWindow` is `[0, 7071]` and the animation occupies its last `LEAD_IN_MS` (1500 ms) —
 * four 375 ms steps. That is the shape the app actually draws, and a test against a round window
 * of 1000 ms would not notice a mistake in the tail derivation.
 *
 * The outro window is **synthetic**, and deliberately so: the real one is a property of whichever
 * chart is loaded (Neon Skyline Expert's is `[51071, 51428.571]`), and these tests are about the
 * rule that the card appears at `startMs` and stays past `endMs`, not about any one chart's tail.
 */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  COUNTDOWN_OVERRUN_MS,
  COUNTDOWN_WORDS,
  STALL_PAUSE_MS,
  countdownLabelFor,
  countdownProgress,
  countdownProgressAt,
  countdownStepMs,
  countdownWordFor,
  countdownWordIndexAt,
  isCountdownOverrun,
  isStalled,
  showOutroCard,
} from '@/game/countdown';
import { LEAD_IN_MS, type TimeWindow } from '@/game/song';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/** Neon Skyline's own pre-roll: `[0, 8571 − 1500]`, the same for every tier on the song. */
const NEON_SKYLINE_COUNTDOWN: TimeWindow = { startMs: 0, endMs: 8571 - LEAD_IN_MS };

/** A synthetic tail, not any chart's: the rule under test is the boundary, not the numbers. */
const SYNTHETIC_OUTRO: TimeWindow = { startMs: 59_000, endMs: 62_000 };

/** Where the animation starts: the window's end minus four steps. */
function animationStart(window: TimeWindow): number {
  return window.endMs - countdownStepMs(window) * COUNTDOWN_WORDS.length;
}

/* -------------------------------------------------------------------------- */
/* Countdown                                                                  */
/* -------------------------------------------------------------------------- */

describe('the countdown reads 3 · 2 · 1 · SONG over the lead-in', () => {
  test('the four steps are 375 ms each on Neon Skyline’s 1500 ms lead-in', () => {
    assert.equal(LEAD_IN_MS, 1500);
    assert.equal(countdownStepMs(NEON_SKYLINE_COUNTDOWN), 375);
    // The animation occupies exactly the lead-in: its start is `endMs − 1500`.
    assert.equal(animationStart(NEON_SKYLINE_COUNTDOWN), 8571 - 1500 - 1500);
  });

  test('nothing is drawn over the song’s intro, before the animation begins', () => {
    const start = animationStart(NEON_SKYLINE_COUNTDOWN);
    assert.equal(countdownLabelFor(0, NEON_SKYLINE_COUNTDOWN), null);
    assert.equal(countdownLabelFor(start - 1, NEON_SKYLINE_COUNTDOWN), null);
    assert.equal(countdownLabelFor(start, NEON_SKYLINE_COUNTDOWN), '3', 'the first step starts at start');
  });

  test('each step is 3, 2, 1, SONG in order, and changes exactly at its boundary', () => {
    const window = NEON_SKYLINE_COUNTDOWN;
    const start = animationStart(window);
    const step = countdownStepMs(window);

    const expected = ['3', '2', '1', 'SONG'] as const;
    for (const [index, word] of expected.entries()) {
      const from = start + step * index;
      // The step's own first instant...
      assert.equal(countdownLabelFor(from, window), word, `step ${index} starts as ${word}`);
      // ...and its last, one ms before the next boundary.
      assert.equal(countdownLabelFor(from + step - 1, window), word, `step ${index} ends as ${word}`);
    }
  });

  test('SONG is held to `endMs` and past it, so the word is never cut off', () => {
    const window = NEON_SKYLINE_COUNTDOWN;
    assert.equal(countdownLabelFor(window.endMs, window), 'SONG');
    assert.equal(countdownLabelFor(window.endMs + 500, window), 'SONG');
  });

  test('a window with no length has no countdown rather than a SONG on frame one', () => {
    assert.equal(countdownLabelFor(0, { startMs: 500, endMs: 500 }), null);
    assert.equal(countdownLabelFor(0, { startMs: 0, endMs: 0 }), null);
    assert.equal(countdownLabelFor(0, { startMs: 100, endMs: 50 }), null);
  });

  test('a shorter lead-in still reads all four words rather than skipping two', () => {
    // A chart whose first note comes 400 ms in: the window is zero-length... so use a
    // 1000 ms window, which is what a shorter `LEAD_IN_MS` would produce.
    const short: TimeWindow = { startMs: 0, endMs: 1000 };
    assert.equal(countdownStepMs(short), 250);
    const start = animationStart(short);
    assert.deepEqual(
      ['3', '2', '1', 'SONG'].map((_, index) => countdownLabelFor(start + 250 * index, short)),
      ['3', '2', '1', 'SONG'],
    );
  });

  test('a non-finite song time has no label', () => {
    assert.equal(countdownLabelFor(Number.NaN, NEON_SKYLINE_COUNTDOWN), null);
  });

  /*
   * The shared formula the route's UI-runtime reaction calls, and the gate that was missing.
   *
   * Both matter for the same reported symptom. `countdownWordIndexAt` is what the reaction asks
   * on the UI thread, where it sees every frame — so a stalled JS frame can no longer move song
   * time past a 375 ms step and skip a numeral. `countdownWordFor` is the status gate: without it
   * the label clamps to `SONG` for every instant past the window and a 96 pt word sits over the
   * break target for the whole song.
   */
  test('the index formula agrees with the four words at every step boundary', () => {
    const window = NEON_SKYLINE_COUNTDOWN;
    const start = animationStart(window);
    const step = countdownStepMs(window);

    for (const [index, word] of COUNTDOWN_WORDS.entries()) {
      const at = start + step * index;
      assert.equal(countdownWordIndexAt(at, window.startMs, window.endMs), index, `${word} starts at its step`);
      assert.equal(
        countdownWordIndexAt(at + step - 1, window.startMs, window.endMs),
        index,
        `${word} holds to its last ms`,
      );
      assert.equal(countdownLabelFor(at, window), word, 'the word helper and the index helper agree');
    }
  });

  test('the index formula reports -1 exactly where the label reports null', () => {
    const window = NEON_SKYLINE_COUNTDOWN;
    for (const songTimeMs of [0, animationStart(window) - 1, Number.NaN, -50]) {
      assert.equal(countdownWordIndexAt(songTimeMs, window.startMs, window.endMs), -1);
      assert.equal(countdownLabelFor(songTimeMs, window), null);
    }
    // A window with no length counts nothing, in both spellings.
    assert.equal(countdownWordIndexAt(0, 500, 500), -1);
    assert.equal(countdownWordIndexAt(0, 0, 0), -1);
  });

  test('the index survives a stalled series: a 400 ms hole does not skip a numeral', () => {
    /*
     * The reported "the countdown sometimes skips numbers", as a sampled series.
     *
     * The route used to sample a *stalled* `state.songTimeMs` at render time, so a catch-up frame
     * jumped straight past a step. The UI-runtime reaction sees every frame, and this asserts the
     * formula is safe for a series with a hole in it as well. Note the arithmetic rather than
     * asserting a round number: skipping a word requires the gap to clear a whole step, so a hole
     * shorter than one 375 ms step cannot skip one *even with no frames drawn inside it*.
     */
    const window = NEON_SKYLINE_COUNTDOWN;
    const start = animationStart(window);
    const step = countdownStepMs(window);

    const sampled: number[] = [];
    for (let t = start; t < window.endMs; t += 16) sampled.push(t);
    const seen = new Set(sampled.map(t => countdownWordIndexAt(t, window.startMs, window.endMs)));
    assert.deepEqual([...seen].sort((a, b) => a - b), [0, 1, 2, 3], 'a 60 Hz series sees all four');

    const holed = [start, start + 400, start + 800, start + 1200, start + 1500 - 20];
    const holedSeen = new Set(holed.map(t => countdownWordIndexAt(t, window.startMs, window.endMs)));
    assert.deepEqual([...holedSeen].sort((a, b) => a - b), [0, 1, 2, 3], 'a 400 ms hole still sees all four');
    assert.ok(step * 2 > 400, 'and that holds because a single hole must clear two steps to skip a word');

    // The pathological case the reaction exists for: a gap long enough to clear two steps. With
    // no frames drawn it *would* skip — which is exactly why the label is read off the shared
    // value on the UI runtime, where a stalled JS thread no longer stops the frames.
    const skipped = [start, start + step * 2 + 1];
    const skippedSeen = new Set(skipped.map(t => countdownWordIndexAt(t, window.startMs, window.endMs)));
    assert.deepEqual([...skippedSeen].sort((a, b) => a - b), [0, 2], 'a two-step gap skips a word, as advertised');
  });

  test('the word is drawn only while the run is counting in', () => {
    // The gate that was missing: `SONG` over the playfield's centre for the whole song.
    assert.equal(countdownWordFor('countdown', 3), 'SONG');
    for (const status of ['playing', 'paused', 'cleared', 'failed'] as const) {
      assert.equal(countdownWordFor(status, 3), null, `${status} must not draw a countdown`);
    }
    // And no word for "none".
    assert.equal(countdownWordFor('countdown', -1), null);
  });

  test('the gate clamps a runaway index rather than reading past the words', () => {
    assert.equal(countdownWordFor('countdown', 99), COUNTDOWN_WORDS[COUNTDOWN_WORDS.length - 1]);
  });

  /*
   * The second bound: a status that is *itself* stuck must not be able to draw a word.
   *
   * This is the reported "the countdown gets stuck on `SONG`". Gating on the status alone could not
   * stop it, because the status is the thing that is wrong: the run never left `countdown`, so every
   * status check agrees there is a countdown on screen while `countdownWordIndexAt` clamps to
   * `SONG`. So the gate also asks whether the pre-roll has overrun its own budget.
   */
  test('an overrun pre-roll draws no word even while the status still says countdown', () => {
    const window = NEON_SKYLINE_COUNTDOWN;
    const overrun = { status: 'countdown' as const, countdownEndMs: window.endMs };

    // Inside the budget: the word is drawn exactly as before.
    assert.equal(countdownWordFor('countdown', 3, { ...overrun, elapsedMs: window.endMs }), 'SONG');
    assert.equal(
      countdownWordFor('countdown', 3, { ...overrun, elapsedMs: window.endMs + COUNTDOWN_OVERRUN_MS }),
      'SONG',
      'the boundary is inclusive — the budget is not exceeded until it is exceeded',
    );

    // Past it: nothing, whatever the index says.
    assert.equal(
      countdownWordFor('countdown', 3, { ...overrun, elapsedMs: window.endMs + COUNTDOWN_OVERRUN_MS + 1 }),
      null,
    );
    assert.equal(countdownWordFor('countdown', 0, { ...overrun, elapsedMs: 1e9 }), null);
  });

  test('the overrun gate is opt-out, so the status gate still stands alone', () => {
    // A caller with no wall clock to hand (or one that has not measured it) must not lose the
    // existing behaviour — that is why the third argument is optional and why `NaN` is "unmeasured".
    assert.equal(countdownWordFor('countdown', 3), 'SONG');
    assert.equal(
      countdownWordFor('countdown', 3, {
        status: 'countdown',
        countdownEndMs: NEON_SKYLINE_COUNTDOWN.endMs,
        elapsedMs: Number.NaN,
      }),
      'SONG',
    );
  });

  test('the fade and the word come from one formula, so they cannot disagree', () => {
    // `countdownProgressAt` is the worklet the route's fade uses; `countdownProgress` is the
    // window-taking spelling. They must be the same function, at every point including the clamps.
    const window = NEON_SKYLINE_COUNTDOWN;
    for (const songTimeMs of [
      -100,
      0,
      animationStart(window) - 1,
      animationStart(window),
      window.endMs - 1,
      window.endMs,
      window.endMs + 5000,
    ]) {
      assert.equal(
        countdownProgressAt(songTimeMs, window.startMs, window.endMs),
        countdownProgress(songTimeMs, window),
        `the two spellings disagree at ${songTimeMs}`,
      );
    }
    // And the degenerate window answers 0 rather than dividing by it.
    assert.equal(countdownProgressAt(0, 500, 500), 0);
    assert.equal(countdownProgressAt(0, 0, 0), 0);
  });

  test('progress is 0 before the animation, 1 at the window’s end, and clamped', () => {
    const window = NEON_SKYLINE_COUNTDOWN;
    assert.equal(countdownProgress(0, window), 0);
    assert.equal(countdownProgress(animationStart(window) - 1, window), 0);
    assert.equal(countdownProgress(animationStart(window), window), 0);
    assert.ok(Math.abs(countdownProgress(animationStart(window) + 750, window) - 0.5) < 1e-9);
    assert.equal(countdownProgress(window.endMs, window), 1);
    assert.equal(countdownProgress(window.endMs + 1000, window), 1);
  });
});

/* -------------------------------------------------------------------------- */
/* Outro                                                                      */
/* -------------------------------------------------------------------------- */

describe('the SONG CLEAR card appears over the outro, only for a cleared run', () => {
  test('a cleared run shows it from the last note’s end', () => {
    assert.equal(showOutroCard('cleared', SYNTHETIC_OUTRO.startMs, SYNTHETIC_OUTRO), true);
    assert.equal(showOutroCard('cleared', SYNTHETIC_OUTRO.startMs + 1, SYNTHETIC_OUTRO), true);
  });

  test('it is not shown before the last note has ended', () => {
    assert.equal(showOutroCard('cleared', SYNTHETIC_OUTRO.startMs - 1, SYNTHETIC_OUTRO), false);
  });

  test('any other status never shows it', () => {
    for (const status of ['countdown', 'playing', 'paused', 'failed'] as const) {
      assert.equal(
        showOutroCard(status, SYNTHETIC_OUTRO.startMs + 100, SYNTHETIC_OUTRO),
        false,
        `${status} must not show SONG CLEAR`,
      );
    }
  });

  test('it is held past the song’s end rather than vanishing', () => {
    // The route has not navigated yet (milestone 7 owns `/results`), so a bare playfield with
    // no card would be a worse state than the card staying up.
    assert.equal(showOutroCard('cleared', SYNTHETIC_OUTRO.endMs + 5000, SYNTHETIC_OUTRO), true);
  });

  test('a non-finite song time does not show it', () => {
    assert.equal(showOutroCard('cleared', Number.NaN, SYNTHETIC_OUTRO), false);
  });
});

/* -------------------------------------------------------------------------- */
/* Stall                                                                      */
/* -------------------------------------------------------------------------- */

describe('a stall is read from the anchor’s age, not from song time', () => {
  test('the threshold is the milestone’s 1 s', () => {
    assert.equal(STALL_PAUSE_MS, 1000);
  });

  test('under a second is not a stall; at or over it is', () => {
    assert.equal(isStalled({ anchorAgeMs: 0, status: 'playing' }), false);
    assert.equal(isStalled({ anchorAgeMs: 999, status: 'playing' }), false);
    assert.equal(isStalled({ anchorAgeMs: 1000, status: 'playing' }), true);
    assert.equal(isStalled({ anchorAgeMs: 5000, status: 'playing' }), true);
  });

  test('a clock that has not anchored at all is not a stall', () => {
    // `NaN` is "playback never started", which is a different symptom with its own notice;
    // auto-pausing over a song that has not begun would be a lie about what happened.
    assert.equal(isStalled({ anchorAgeMs: Number.NaN, status: 'playing' }), false);
  });

  test('only a playing run can stall', () => {
    for (const status of ['countdown', 'paused', 'cleared', 'failed'] as const) {
      assert.equal(
        isStalled({ anchorAgeMs: 10_000, status }),
        false,
        `${status} must not auto-pause on a stall`,
      );
    }
  });

  test('the threshold is overridable, so the rule can be tested without a phone', () => {
    assert.equal(isStalled({ anchorAgeMs: 50, status: 'playing', stallMs: 40 }), true);
    assert.equal(isStalled({ anchorAgeMs: 30, status: 'playing', stallMs: 40 }), false);
  });

  /*
   * The watchdog must not punish the thread it measures.
   *
   * `anchorAgeMs` is a `performance.now()` measurement taken on the JS thread, and the status
   * samples that refresh the anchor are delivered on that same thread. A blocked JS thread
   * therefore stops the samples *and* stops the 4 Hz watchdog, and the first render afterwards
   * sees a huge age — so the old rule fired on the block itself and auto-paused a perfectly good
   * run, which is the game punishing the player for the overload it was already suffering.
   */
  test('an age the JS thread’s own gap explains is not a stall', () => {
    // A 900 ms block on the JS thread: the anchor is 900 ms stale, and the heartbeat was 900 ms
    // late. Nothing here is evidence that the *audio* stopped.
    assert.equal(isStalled({ anchorAgeMs: 900, status: 'playing', jsGapMs: 900 }), false);
    assert.equal(isStalled({ anchorAgeMs: 1200, status: 'playing', jsGapMs: 1150 }), false);
  });

  test('a real audio stall is still caught while the thread is healthy', () => {
    // A watchdog beat that arrived on time, against an anchor that has gone quiet: the audio is
    // genuinely stalled and nothing explains the age but the stream itself.
    assert.equal(isStalled({ anchorAgeMs: 1000, status: 'playing', jsGapMs: 0 }), true);
    // A small jitter-sized gap is within the threshold's own slack — 1000 − 20 is still short of
    // 1 s, so this one is *not* a stall, and the next beat a quarter-second later will be.
    assert.equal(isStalled({ anchorAgeMs: 1000, status: 'playing', jsGapMs: 20 }), false);
    assert.equal(isStalled({ anchorAgeMs: 1250, status: 'playing', jsGapMs: 20 }), true);
  });

  test('the two conditions add up: age minus gap is what is judged', () => {
    // 1500 ms of age, 900 of which is this process being blocked: 600 ms unexplained, under 1 s.
    assert.equal(isStalled({ anchorAgeMs: 1500, status: 'playing', jsGapMs: 900 }), false);
    // The same block plus a genuine 1 s of audio silence: the unexplained part is over the line.
    assert.equal(isStalled({ anchorAgeMs: 2900, status: 'playing', jsGapMs: 900 }), true);
  });

  test('a negative or non-finite gap falls back to the plain age rule', () => {
    // A caller that has not measured the gap must get the old behaviour, not a silent exemption.
    assert.equal(isStalled({ anchorAgeMs: 5000, status: 'playing', jsGapMs: -100 }), true);
    assert.equal(isStalled({ anchorAgeMs: 5000, status: 'playing', jsGapMs: Number.NaN }), true);
  });

  test('the gap cannot make a non-playing or unanchored run a stall', () => {
    assert.equal(isStalled({ anchorAgeMs: 5000, status: 'paused', jsGapMs: 0 }), false);
    assert.equal(isStalled({ anchorAgeMs: Number.NaN, status: 'playing', jsGapMs: 0 }), false);
  });
});
