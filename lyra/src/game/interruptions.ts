/**
 * Interruptions: whether losing the foreground pauses the run — phase 9, milestone 7.
 *
 * One decision and one set of words. The decision is {@link interruptionFor}: given the app state
 * the device was in, the app state it moved to, and the run's status, should the run pause, and
 * why. The words are {@link pauseReasonMessage}, which is the one place the pause card's
 * explanation is spelled.
 *
 * # The hazard this file exists for
 *
 * `songTime` is **monotone** (`useSongClock.ts#timeAt` raises a mark and never lowers it, and
 * `song.ts`'s judgement windows assume the value only grows). The clock extrapolates at 1× while
 * the audio is not reporting, so a run that is merely *left alone* through a thirty-second
 * backgrounding does not freeze: it keeps counting, and when the player returns the playfield
 * jumps thirty seconds forward and every note in between auto-misses. There is no way back —
 * a mark that has been raised cannot be lowered.
 *
 * So backgrounding must **pause** the run before that extrapolation has anywhere to go, and the
 * decision below is the one place "should this transition pause" is answered. Do not "simplify"
 * this into a resume-on-return — see the next section.
 *
 * # A return never resumes, and that is deliberate
 *
 * Every transition *out* of the foreground is a candidate pause; every transition back is an
 * `ignore`. Resuming is the player's decision, and an auto-resume would start a song into an audio
 * session nobody has checked is available again (the call may still be up, another app may still
 * own the session). The card says why the run stopped and offers Resume; the player takes it.
 * `background → inactive` and `inactive → active` are therefore both `ignore`, which is what makes
 * "no return transition can re-pause or resume" true rather than a promise.
 *
 * # `inactive` is treated as a pause, and that is a decision
 *
 * iOS delivers `inactive` for a control-centre swipe, a notification-shade pull, an incoming call
 * and the start of a real backgrounding, and the app cannot tell them apart in the time it has.
 * `interruptionFor` pauses on `active → inactive`, so the most common interruption — a player
 * glancing at a notification — freezes the run rather than destroying it. The cost is a pause the
 * player did not ask for; the alternative is a run that is destroyed by a glance.
 *
 * There is **no separate audio-interruption signal**: `expo-audio`'s status "is not guaranteed to
 * flip" when a call takes the session (the plan's own words), and that is why the reason union has
 * `'interrupted'` — the derived `active → inactive` step — rather than a fifth listener on an
 * event the package does not promise. If a future version exposes one, that is a milestone of its
 * own: it would change what `'interrupted'` *means*.
 *
 * # Why this file imports no runtime code
 *
 * `interruptions.test.ts` imports this module and drives the whole transition table as a Node
 * assertion. That is only true while the file has no runtime import — a `react-native` import for
 * `AppStateStatus` would take `tsx --test` down at load time and turn the table into a claim about
 * a phone rather than a check. So {@link INTERRUPTION_APP_STATES} **restates** `AppStateStatus`,
 * exactly as `cues.ts` restates two closed unions, and the test holds the restatement equal to the
 * live type by construction (it is a `as const` tuple the type is derived from, and the test walks
 * it) instead of by importing the device module here.
 *
 * `GameplayStatus` *is* imported — as a type, which TypeScript erases. `sessionStore.ts` imports a
 * type from this module too, so the pair stays acyclic in value terms.
 */

import type { GameplayStatus } from './session';

/* -------------------------------------------------------------------------- */
/* The app's states                                                           */
/* -------------------------------------------------------------------------- */

/**
 * React Native's `AppStateStatus`, restated.
 *
 * A local restatement rather than an import, for the loadability reason in the header. The order is
 * `AppState.js`'s own (`'inactive' | 'background' | 'active' | 'extension' | 'unknown'`), sorted
 * for the test's readability; nothing here depends on the order.
 */
export const INTERRUPTION_APP_STATES = ['active', 'inactive', 'background', 'unknown', 'extension'] as const;

export type InterruptionAppState = (typeof INTERRUPTION_APP_STATES)[number];

/**
 * The states a run is protected *from*: the two that mean "the app is no longer in front".
 *
 * A named tuple rather than a pair of literals in the table below, so the test can iterate the
 * states the table treats as interruptions and so a third one (should React Native add one) is a
 * `typecheck` failure at the table rather than a silent `ignore`.
 */
export const INTERRUPTING_APP_STATES = ['inactive', 'background'] as const;

export type InterruptingAppState = (typeof INTERRUPTING_APP_STATES)[number];

/**
 * Read a raw `AppState` value as one of {@link INTERRUPTION_APP_STATES}.
 *
 * `AppState.currentState` is typed `null | undefined | string` in the installed React Native — not
 * the closed `AppStateStatus` union — so the *seed* for the first transition cannot be cast without
 * a lie, and a cast is exactly the kind of thing that typechecks and then stops matching a device.
 * This is the one conversion, in the pure module, where it can be tested: anything not in the
 * restated union reads as `'unknown'`, which {@link interruptionFor} never pauses on. A `null`
 * current state (the documented "before the first event" value) therefore cannot freeze a run at
 * launch.
 *
 * The listener's *event* argument is the narrowed `AppStateStatus` and needs no coercion, but the
 * route passes it through here anyway so the seed and the events take one path.
 */
export function appStateOf(raw: string | null | undefined): InterruptionAppState {
  const state = raw ?? '';
  return (INTERRUPTION_APP_STATES as readonly string[]).includes(state)
    ? (state as InterruptionAppState)
    : 'unknown';
}

/* -------------------------------------------------------------------------- */
/* The reasons                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Every reason a run is paused, and the whole of the vocabulary the pause card can say.
 *
 * Five, and each is a fact the app can observe:
 *
 * - `'player-pause'` — the pause button, or the diagnostics overlay's long press;
 * - `'backgrounded'` — an `active`/`inactive` → `background` transition;
 * - `'interrupted'` — an `active` → `inactive` transition (a call, a shade pull, a control-centre
 *   swipe: indistinguishable, and all three are the session going away);
 * - `'audio-stall'` — the existing stall watchdog (`countdown.ts#isStalled`). Not this milestone's
 *   decision, but a run paused that way is a run with a reason, so it is in the union;
 * - `'playback-failed'` — the start effect could not play the song. The in-screen card stays what
 *   phase 3 wrote; the reason is recorded so the store and the screen agree rather than because a
 *   pause menu is opened.
 *
 * Exported as a value tuple, not only as a type: the test that pins these five strings, and any
 * later walk over "every reason has words", needs the members at runtime.
 */
export const PAUSE_REASONS = [
  'player-pause',
  'backgrounded',
  'interrupted',
  'audio-stall',
  'playback-failed',
] as const;

export type PauseReason = (typeof PAUSE_REASONS)[number];

/**
 * The pause card's one line of explanation, in the player's words.
 *
 * A `switch` with a `never` default, `purchaseMessage`'s idiom: a sixth reason cannot be added
 * without words, and the compiler is what refuses it. Each line names the cause rather than
 * restating "paused" — the card's eyebrow already says paused, so a sentence that only said it
 * again would be the noise the milestone exists to remove.
 *
 * `'backgrounded'` must name the background and `'interrupted'` must not merely echo its own name;
 * `interruptions.test.ts` asserts both, because these are the two lines a player will actually
 * read and the two a later edit is most likely to make vague.
 */
export function pauseReasonMessage(reason: PauseReason): string {
  switch (reason) {
    case 'player-pause':
      return 'You tapped pause.';
    case 'backgrounded':
      return 'The app went to the background, so the run stopped where you left it.';
    case 'interrupted':
      return 'Something interrupted the app — a call, or a panel over the screen — so the run stopped.';
    case 'audio-stall':
      return 'The audio stopped reporting its position, so the run stopped rather than guess ahead.';
    case 'playback-failed':
      return 'The audio could not start, so there is no song position to play from.';
    default: {
      const unreachable: never = reason;
      return unreachable;
    }
  }
}

/* -------------------------------------------------------------------------- */
/* The decision                                                               */
/* -------------------------------------------------------------------------- */

/**
 * What to do about one app-state transition.
 *
 * `'refuse'` deliberately carries **no reason**: a refusal never opens a card, so a reason field
 * here would have no reader — the "token with no caller" rot `theme.ts#motion` forbids. The plan
 * sketched `{action: 'refuse', reason}`; this is the one place this milestone departed from it,
 * and `interruptions.test.ts` pins the shape so the departure is a decision rather than a drift.
 */
export type InterruptionDecision =
  | { readonly action: 'pause'; readonly reason: PauseReason }
  | { readonly action: 'ignore' }
  | { readonly action: 'refuse' };

export type InterruptionArgs = {
  readonly previousAppState: InterruptionAppState;
  readonly nextAppState: InterruptionAppState;
  readonly runStatus: GameplayStatus;
};

/**
 * Should this app-state transition pause the run?
 *
 * Read the clauses in order; the order **is** the policy.
 *
 * 1. **A finished run refuses.** `cleared` and `failed` have a handoff in flight — the card is
 *    recorded and `/results` is coming — so there is nothing to protect and a pause would race
 *    the navigation.
 * 2. **A paused run ignores.** It is already frozen, and a second push would stack a `/pause`
 *    modal on a `/pause` modal. This is also what the two pause sources agree on: the stall
 *    watchdog and the app-state listener both end in the same menu with different reasons.
 * 3. **`active → inactive` pauses as `'interrupted'`.** See the header: a call, a shade pull and
 *    a control-centre swipe all arrive here.
 * 4. **Into `background` from `active` or `inactive` pauses as `'backgrounded'`.** Accepting
 *    `inactive` is deliberate — it catches the background even if the earlier `inactive` step was
 *    missed, which iOS may not deliver if the app is suspended quickly — and it cannot fire on the
 *    way back because no return transition has `background` as its *next* state.
 * 5. **Everything else ignores**, and that clause is the one that matters most: `background →
 *    inactive`, `inactive → active` and `background → active` are all `ignore`, so returning to
 *    the app never re-pauses and never resumes.
 *
 * `extension` and `unknown` are never interruptions in either direction: `extension` is an iOS
 * app extension owning the screen, which a game does not run inside, and `unknown` is the initial
 * state before the first event — pausing on it would freeze a run at launch.
 */
export function interruptionFor({
  previousAppState,
  nextAppState,
  runStatus,
}: InterruptionArgs): InterruptionDecision {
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
