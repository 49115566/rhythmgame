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
  COUNTDOWN_WORDS,
  STALL_PAUSE_MS,
  countdownLabelFor,
  countdownProgress,
  countdownStepMs,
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
});
