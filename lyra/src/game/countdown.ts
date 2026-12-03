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
  'worklet';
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
  'worklet';
  return animationSpanMs(window) / COUNTDOWN_WORDS.length;
}

/**
 * Which of `COUNTDOWN_WORDS` is on screen at `songTimeMs`, as an index, or `-1` for "none".
 *
 * This is the **single formula** behind both `countdownLabelFor` (the words, for a test and for
 * anything reading song time on the JS thread) and the route's UI-runtime reaction. It carries
 * `'worklet'` because the route computes it from the renderer's shared `songTime` on the UI
 * thread: a label derived from the JS tick is read at *render* time, and a stalled frame moves
 * song time straight past a 375 ms step, so a numeral is never drawn — the reported "the
 * countdown skips numbers". The shared value advances every frame whatever the JS thread is
 * doing, because `useFrameCallback` runs on the UI runtime, so the same formula asked there
 * cannot skip a word.
 *
 * Indices rather than a word string on purpose: putting a word in React state needs a `runOnJS`
 * hop, and comparing two small integers lets the caller hop only when the word actually changes —
 * four times per run instead of sixty times a second.
 *
 * Takes the window as two numbers rather than a `TimeWindow` so the worklet captures numbers; the
 * arithmetic itself is still `animationSpanMs`/`countdownStepMs`, reassembled into a window here,
 * so there is one formula and not two.
 */
export function countdownWordIndexAt(songTimeMs: number, startMs: number, endMs: number): number {
  'worklet';
  if (!Number.isFinite(songTimeMs)) return -1;
  if (!(endMs > startMs)) return -1;
  if (songTimeMs < startMs) return -1;

  const window: TimeWindow = { startMs, endMs };
  const stepMs = countdownStepMs(window);
  if (!(stepMs > 0)) return -1;

  // How far into the animation we are; `< 0` means the window's head, which shows nothing.
  const elapsed = songTimeMs - (endMs - stepMs * COUNTDOWN_WORDS.length);
  if (elapsed < 0) return -1;

  // At or past the end the index clamps to the last word — see the note on `countdownLabelFor`.
  return Math.min(COUNTDOWN_WORDS.length - 1, Math.floor(elapsed / stepMs));
}

/**
 * The word to draw, given the run's status and `countdownWordIndexAt`'s index.
 *
 * **The status gate lives here, not in the route**, because it is the half of this feature that
 * was missing: `countdownWordIndexAt` clamps to `SONG` for every instant past the window, so a
 * route that drew whatever it returned put a 96 pt `SONG` over the playfield's centre — exactly
 * where a break note is judged — for the whole song. A run that is `playing`, `paused`, `cleared`
 * or `failed` has no countdown on screen, whatever the clock says.
 *
 * Pure so the gate can be pinned by a Node test: `game.tsx` imports Skia and cannot be loaded
 * there, and "the card is only up while the run is counting in" is precisely the claim that
 * regressed.
 */
export function countdownWordFor(status: GameplayStatus, index: number): CountdownWord | null {
  if (status !== 'countdown') return null;
  if (!(index >= 0)) return null;
  return COUNTDOWN_WORDS[Math.min(index, COUNTDOWN_WORDS.length - 1)] ?? null;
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
 *
 * # It returns `SONG` for every instant past the window, and that is intentional
 *
 * `Math.min` clamps the index, so every instant at or past `endMs` reads `SONG` — not only the
 * instant of crossing. `countdown.test.ts` pins that deliberately. It means **the route must gate
 * the word on the run still being in `countdown`**; drawing this unconditionally put a 96 pt
 * `SONG` over the playfield's centre — exactly where a break note is judged — for the whole song.
 * `app/game.tsx` does gate it. This function answers "what would the countdown say", which is not
 * the same question as "is a countdown on screen".
 */
export function countdownLabelFor(songTimeMs: number, window: TimeWindow): CountdownWord | null {
  const index = countdownWordIndexAt(songTimeMs, window.startMs, window.endMs);
  return index < 0 ? null : COUNTDOWN_WORDS[index];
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
  /**
   * How long the watchdog itself was late, in ms — the JS-thread gap since its previous tick.
   *
   * # Why the age alone cannot answer this question
   *
   * `anchorAgeMs` is measured with `performance.now()` **on the JS thread**, and the status
   * samples that refresh the anchor are delivered on that same thread. So a blocked JS thread
   * stops the samples *and* stops the watchdog, and the first render after it sees a huge age.
   * The rule then cannot tell "the audio stream went quiet" from "this process was not running",
   * and the old version treated both as a stall — pausing a perfectly good run, mid-song, as a
   * direct punishment for the overload the player was already suffering.
   *
   * So the age is compared against the part of it the JS gap **does not** explain: the stall must
   * still be visible in `anchorAgeMs − jsGapMs`. A real audio stall during a healthy JS thread has
   * a small gap and is caught exactly as before; a 1 s block on the JS thread is not a stall.
   */
  jsGapMs?: number;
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
 *
 * The JS gap is subtracted for the reason `StallArgs#jsGapMs` gives: an age that exists only
 * because this process was not running is not evidence about the audio. `jsGapMs` defaults to
 * 0, so a caller that does not measure it gets the plain age rule.
 */
export function isStalled({
  anchorAgeMs,
  status,
  stallMs = STALL_PAUSE_MS,
  jsGapMs = 0,
}: StallArgs): boolean {
  if (status !== 'playing') return false;
  if (!Number.isFinite(anchorAgeMs)) return false;
  if (!Number.isFinite(jsGapMs) || jsGapMs < 0) return anchorAgeMs >= stallMs;
  return anchorAgeMs - jsGapMs >= stallMs;
}
