/**
 * The countdown, the song-clear outro and the stall rule — phase 3, milestone 6.
 *
 * This file is **one beyond the milestone's declared file list**, for the reason
 * `render/layout.ts` gives: `app/game.tsx` imports React Native and Skia, so `node
 * --test` cannot load it, and a card whose text is decided by an `if` inside a route
 * component is a card no test can pin. The derivation lives here; `game.tsx` renders
 * what this returns and owns no arithmetic of its own.
 *
 * # Everything here is a function of song time, not of React state
 *
 * The countdown is driven by `songTimeMs` — the audio clock's position — so it cannot
 * drift from the music it is counting in. That is the milestone's own requirement ("over
 * the derived pre-roll, driven by `songTimeMs`, with the audio already playing so the
 * player hears the intro"), and it is why `countdownLabelFor` takes an instant rather
 * than an elapsed-ms counter: a counter restarted by a re-render, a pause or a
 * backgrounded app would count a different song than the one playing.
 *
 * # The three numbers below are tuning choices
 *
 * They carry the `Tuning choice:` tag `tuning.ts` established. The *windows* they are
 * measured against are not here: `song.ts` already owns `LEAD_IN_MS` and derives
 * `countdownWindow`/`outroWindow` from the chart, and this module only asks what to
 * display at an instant inside them.
 */

import { LEAD_IN_MS, type TimeWindow } from '@/game/song';
import type { GameplayStatus } from '@/game/session';

/* -------------------------------------------------------------------------- */
/* Countdown                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` the countdown's four words, in order.
 *
 * `3 · 2 · 1 · SONG` is the milestone's own cadence. `SONG` lands on the playlist's
 * downbeat rather than a fourth numeral, which is why it is a word: the player reads it
 * as "here it comes" rather than as a fifth beat.
 */
export const COUNTDOWN_WORDS = ['3', '2', '1', 'SONG'] as const;

export type CountdownWord = (typeof COUNTDOWN_WORDS)[number];

/**
 * The countdown's animation span, end-anchored.
 *
 * `song.ts` derives `countdownWindow` as `[0, firstNoteMs − LEAD_IN_MS]`, so the window is the
 * song's whole intro plus the lead-in, and `endMs` is where play begins. The animation is the
 * **last** `LEAD_IN_MS` of it: the intro plays under nothing, and `3 · 2 · 1 · SONG` lands on the
 * four beats before the first note. A chart whose first note comes sooner than `LEAD_IN_MS` has
 * a shorter window than the animation, so the span is clamped to the window's own length — the
 * animation then fits rather than starting before the song does.
 *
 * A zero-length window has no countdown to show, and `countdownLabelFor` returns `null` for it
 * rather than drawing `SONG` on frame one.
 */
function animationSpanMs(window: TimeWindow): number {
  const span = Math.max(0, window.endMs - window.startMs);
  return Math.min(span, LEAD_IN_MS);
}

/**
 * How long one countdown step occupies, in ms, for a given window — `LEAD_IN_MS / 4` on a
 * full-length pre-roll, i.e. 375 ms, ending exactly on the window's `endMs` where play begins.
 *
 * Derived from the span rather than hard-coded, which is what keeps a shorter lead-in readable:
 * a 1500 ms animation of four 1000 ms steps would show `3` and then `SONG` and skip two numerals.
 */
export function countdownStepMs(window: TimeWindow): number {
  return animationSpanMs(window) / COUNTDOWN_WORDS.length;
}

/**
 * The word to draw at `songTimeMs`, or `null` for "no countdown on screen".
 *
 * The animation occupies the window's **tail** — its last `animationSpanMs` — and `SONG` is held
 * from the final step's start until (and including) `endMs`, so the last thing drawn before play
 * is the word, not a numeral cut off mid-frame.
 *
 * Before the animation begins the answer is `null`: the song's intro is playing and the milestone
 * asks for a countdown over the pre-roll, not a numeral over six bars of intro. The one exception
 * is a window with no length at all, which has nothing to count and returns `null` everywhere.
 */
export function countdownLabelFor(songTimeMs: number, window: TimeWindow): CountdownWord | null {
  if (!Number.isFinite(songTimeMs)) return null;
  if (!(window.endMs > window.startMs)) return null;
  if (songTimeMs < window.startMs) return null;

  const stepMs = countdownStepMs(window);
  if (!(stepMs > 0)) return null;

  // How far into the animation we are; `< 0` means the window's head, which shows nothing.
  const elapsed = songTimeMs - (window.endMs - stepMs * COUNTDOWN_WORDS.length);
  if (elapsed < 0) return null;

  // At or past the end: the last word, held for the instant the clock spends crossing
  // `endMs` (the session flips to `playing` on the same frame).
  const index = Math.min(COUNTDOWN_WORDS.length - 1, Math.floor(elapsed / stepMs));
  return COUNTDOWN_WORDS[index];
}

/**
 * How far through the countdown's animation the clock is, `0`–`1`.
 *
 * The route uses it for the card's fade, so the countdown does not simply pop from word
 * to word. Clamped at both ends, and `0` for a window with nothing to count.
 */
export function countdownProgress(songTimeMs: number, window: TimeWindow): number {
  const span = animationSpanMs(window);
  if (!(span > 0)) return 0;
  const progress = (songTimeMs - (window.endMs - span)) / span;
  if (!(progress > 0)) return 0;
  return progress > 1 ? 1 : progress;
}

/* -------------------------------------------------------------------------- */
/* Outro                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Whether the SONG CLEAR card belongs on screen.
 *
 * Only for a `cleared` run, and only from the moment the last note's end has passed —
 * `outroWindow.startMs` is exactly that instant (`song.ts` derives it from the chart's
 * last note, hold ends included). The second condition is not redundant with the status:
 * `advanceTo` clears a run on the frame the last note's window closes, so a hold whose
 * tail is still ringing can be `cleared`... except that it cannot, because clearing
 * requires the song to be past the last note's *end*. Keeping the time test here means
 * the card cannot appear early if a later milestone relaxes that rule.
 *
 * The card stays up until `outroWindow.endMs` — `meta.schema.lengthMs`, the song's own
 * length — and then the run is over and the handoff (milestone 7's `/results`) owns the
 * screen. Past the end this still returns `true`: a route that has not navigated yet
 * should not fall back to a bare playfield with no card on it.
 */
export function showOutroCard(status: GameplayStatus, songTimeMs: number, window: TimeWindow): boolean {
  if (status !== 'cleared') return false;
  if (!Number.isFinite(songTimeMs)) return false;
  return songTimeMs >= window.startMs;
}

/**
 * `Tuning choice:` how long a stall must last before the route treats it as a pause, in
 * ms.
 *
 * The milestone names 1 s and this is it. It is deliberately **not** the clock's
 * `DEGRADED_AFTER_MS` (250 ms), which is an instrumentation threshold: a hiccup of 250 ms
 * must not put a menu in front of the player, while a call arriving must not leave a
 * stuck screen counting up against nobody. 1 s is roughly four missed status updates at
 * phase 1's measured 32.6 ms cadence — far past jitter, well inside "the player noticed".
 */
export const STALL_PAUSE_MS = 1000;

export type StallArgs = {
  /**
   * `AudioAnchorClockState#anchorAgeMs` — how long since the freshest accepted status
   * sample arrived. `NaN` before the first one.
   *
   * **This, not `songTimeMs`.** `clock.ts` keeps extrapolating at 1× while `degraded`, so
   * song time goes on growing through a stall and only the anchor's age reveals it. A
   * stall rule keyed on song time would never fire.
   */
  anchorAgeMs: number;
  status: GameplayStatus;
  /** Override for the threshold, in ms. Defaults to `STALL_PAUSE_MS`. */
  stallMs?: number;
};

/**
 * Whether the route should pause the run because the audio clock has gone quiet.
 *
 * Only while `playing`: during `countdown` the first status sample legitimately has not
 * arrived yet (the player may be hearing the intro's first frames), and a `paused`,
 * `cleared` or `failed` run has nothing left to protect. A run that never anchored at all
 * — `anchorAgeMs` is `NaN` — is also not a stall by this rule: that is "playback never
 * started", a different symptom with its own notice in the route, and conflating the two
 * would auto-open a pause menu over a song that has not begun.
 */
export function isStalled({ anchorAgeMs, status, stallMs = STALL_PAUSE_MS }: StallArgs): boolean {
  if (status !== 'playing') return false;
  if (!Number.isFinite(anchorAgeMs)) return false;
  return anchorAgeMs >= stallMs;
}
