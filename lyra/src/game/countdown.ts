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
export function countdownWordFor(
  status: GameplayStatus,
  index: number,
  overrun?: CountdownOverrunArgs,
): CountdownWord | null {
  if (status !== 'countdown') return null;
  /*
   * The second, independent bound — and it exists because the first one is not enough.
   *
   * `status` is the reducer's opinion, and the reported "the countdown gets stuck on `SONG`" is
   * precisely a run whose opinion is wrong: it is *still* in `countdown` because the transition has
   * not been applied, while the clock has long since reached the first note. Gating on the status
   * alone therefore cannot stop the label: the status is the thing that is stuck.
   *
   * So the caller passes how much wall-clock time the run has actually spent counting in, and a
   * pre-roll that has overrun its own budget draws nothing whatever the status says. This is
   * belt-and-braces on purpose: the route also recovers the status (see `isCountdownOverrun`), and
   * a display that can *only* be wrong while a second bug is present is the shape that lets a
   * second bug hide.
   */
  if (overrun !== undefined && isCountdownOverrun(overrun)) return null;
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
 *
 * Takes the window as two numbers rather than a `TimeWindow`, for `countdownWordIndexAt`'s
 * reason: it carries `'worklet'` so the route can compute the fade on the UI runtime from the
 * **renderer's** `songTime` — the same clock the word is read from. Deriving the fade from
 * `state.songTimeMs` instead put the word and its opacity on two different timelines whenever the
 * JS tick and the frame clock disagreed, which is the drift `clockSync.ts` exists to bound.
 * `countdownProgress` below is the window-taking spelling of the same formula.
 */
export function countdownProgressAt(songTimeMs: number, startMs: number, endMs: number): number {
  'worklet';
  const window: TimeWindow = { startMs, endMs };
  const span = animationSpanMs(window);
  if (!(span > 0)) return 0;
  const progress = (songTimeMs - (endMs - span)) / span;
  if (!(progress > 0)) return 0;
  return progress > 1 ? 1 : progress;
}

/** `countdownProgressAt` for a window object — one formula, two spellings. */
export function countdownProgress(songTimeMs: number, window: TimeWindow): number {
  return countdownProgressAt(songTimeMs, window.startMs, window.endMs);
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

/* -------------------------------------------------------------------------- */
/* Countdown overrun                                                          */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` how long past a countdown's own end the run may stay in `countdown` before the
 * route treats the status as stuck, in ms.
 *
 * # Why this exists at all
 *
 * `countdown` was the one status with **no exit that the run itself could force**. Leaving it
 * happens only inside `advanceTo`, and `advanceTo` is only called by the route's tick, and the tick
 * returns early while the clock has no anchor:
 *
 * ```
 * const snapshot = clockStateRef.current;
 * if (snapshot.anchor === null) return;      // ← never anchors ⇒ no tick ⇒ no transition
 * ```
 *
 * A `play()` that resolves but never produces a status sample lands exactly there, and the run
 * then sits in `countdown` for the whole song. That is not one symptom but three, because
 * `input()` also returns before judging while the status is not `playing`: every tap is silently
 * discarded (nothing is claimed), and expiry never runs either (nothing is missed). The player
 * sees notes fly past, cannot hit them, and does not even get charged a Miss for them. The `SONG`
 * label stays up because `countdownWordIndexAt` clamps and the status gate cannot fire on a status
 * that never changes.
 *
 * # Why the number is what it is
 *
 * The budget is measured from the run's **own** pre-roll end (not from mount), so a long intro is
 * free: the window is `[0, firstNoteMs − LEAD_IN_MS]` and the countdown legitimately occupies the
 * whole of the song's intro. The margin is therefore the *only* part this constant contributes,
 * and it has to be long enough to cover the slowest honest start — the first status sample
 * arriving after `play()` resolves, which is one status interval (phase 1 measured ~32.6 ms, and
 * `expo-audio` was asked for 100) plus a frame or two, plus a loaded device's scheduling slop.
 *
 * 2000 ms is roughly twenty requested status intervals: far past any plausible start delay, and
 * still well short of the first note's arrival on every shipped chart, so a run that is merely
 * slow is corrected before the player has anything to hit. It is deliberately generous rather than
 * tight for the reason the plan gives: a false positive is a run that jumps its own countdown, and
 * a false negative is only the bug this rule exists to catch arriving a second later.
 */
export const COUNTDOWN_OVERRUN_MS = 2000;

export type CountdownOverrunArgs = {
  status: GameplayStatus;
  /**
   * How long, in wall-clock ms, the run has spent in `countdown`.
   *
   * **Wall clock, not song time** — and that is the whole point. Song time is exactly what is
   * stuck in the failure this rule catches: the tick that would advance it is the tick that is not
   * running. The route measures this from `performance.now()` at the moment the status became
   * `countdown`, so it grows whether or not the clock does.
   *
   * It is compared against the run's own pre-roll length rather than a constant, so the budget is
   * `countdownEndMs + COUNTDOWN_OVERRUN_MS` of elapsed wall time. Pass `0` for "the run began
   * playing immediately", which is a chart with no intro.
   */
  countdownEndMs: number;
  /** `performance.now()`-domain ms elapsed since the run entered `countdown`. `NaN` before then. */
  elapsedMs: number;
  /** Override for the margin, in ms. Defaults to `COUNTDOWN_OVERRUN_MS`. */
  overrunMs?: number;
};

/**
 * Whether a run has been stuck in `countdown` past its own pre-roll.
 *
 * A *pure function of four numbers*, matching `isStalled`'s shape, so it can be pinned by a Node
 * test without a phone — which matters here more than usual, because the failure it guards against
 * is one no unit test can otherwise reach (`app/game.tsx` imports Skia, and the stuck state is
 * produced by a missing callback rather than by a wrong value).
 *
 * Only a `countdown` run can overrun. A `playing` run has left the pre-roll; a `paused` one is
 * deliberately stopped and its wall clock is not evidence about anything; and a `cleared` or
 * `failed` run has no countdown left to correct. Keeping those out is what stops a run that was
 * paused for a minute mid-countdown from being "recovered" the instant it resumes.
 *
 * `isStalled`'s exclusion of `countdown` is **left exactly as it is**: that is a different
 * question ("has the audio gone quiet while we are playing?"), and teaching it about the pre-roll
 * would auto-open a pause menu over a song that has not begun.
 */
export function isCountdownOverrun({
  status,
  countdownEndMs,
  elapsedMs,
  overrunMs = COUNTDOWN_OVERRUN_MS,
}: CountdownOverrunArgs): boolean {
  if (status !== 'countdown') return false;
  if (!Number.isFinite(elapsedMs)) return false;
  // A non-finite pre-roll has no budget to exceed; `song.ts` derives a finite one, so this is
  // "the caller gave us nothing to measure against" rather than a claim about the run.
  if (!Number.isFinite(countdownEndMs)) return false;
  const budget = Math.max(0, countdownEndMs) + Math.max(0, overrunMs);
  return elapsedMs > budget;
}
