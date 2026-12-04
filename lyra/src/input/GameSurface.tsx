/**
 * The touch surface — phase 3, milestone 6.
 *
 * One full-stage `View` over the Skia canvas and under the HUD, using React Native's own
 * responder system (phase-3 plan decision 4). It turns every touch edge into
 * `PointerSample`s and hands them to `onSample`; **it holds no game logic**. No radius,
 * no window, no gesture recognition, no notion of a note. Everything that decides what a
 * touch means lives in `judgement.ts`, and everything that decides when it happened lives
 * in `mapping.ts`.
 *
 * That division is the whole point of decision 4's fallback: replacing this file with a
 * `react-native-gesture-handler` implementation is a one-file swap, because the contract
 * on both sides is `(pointerId, timeMs, designPoint, phase)` and nothing in between.
 *
 * # Why `onResponderStart` and `onResponderEnd` are here too
 *
 * This is the part that is easy to get wrong, and it is not obvious from the milestone's
 * one-line description. React Native dispatches:
 *
 * - `onResponderGrant` when *this view becomes* the responder — i.e. for the **first**
 *   finger only. A second finger landing while the view is already the responder does
 *   **not** produce a second grant.
 * - `onResponderStart` for a touch-start *while already the responder* — this is the
 *   second finger's `down`. Without it, a hold sustained by one finger while another
 *   finger taps a different lane would never see that tap, which is precisely the
 *   two-pointer case the session's tests pin (phase-3 plan risk 6).
 * - `onResponderEnd` for one touch lifting while others remain, and `onResponderRelease`
 *   when the last one lifts.
 *
 * So `down` comes from `grant` *and* `start`, and `up` from `end` *and* `release`.
 * Because both pairs can report the same pointer in one event (a platform that grants and
 * starts in the same frame), the pointer registry below de-duplicates: a pointer already
 * down emits no second `down`, and one that is not down emits no `up`. That registry is
 * the surface's own bookkeeping about the responder protocol — it is not game state, and
 * the reducer would ignore a duplicate anyway.
 *
 * # Termination is synthesised into `up`
 *
 * A responder can be taken away — by a system gesture, by an incoming call's overlay, by
 * a parent view claiming it. If that produced no `up`, a hold would stay open in the
 * reducer and its tail would resolve as a hit the player never earned. So `terminate`
 * emits an `up` at each open pointer's **last known point**, and
 * `onResponderTerminationRequest` answers `false` so an ordinary scroll or a parent's
 * claim cannot take the surface in the first place — a sustained hold must not be
 * interrupted by the app's own layout.
 *
 * # The timestamp, not the handler
 *
 * `changedTouches[].timestamp` is when the touch happened, in a native domain;
 * `performance.now()` at handler entry is when JS got to it. `mapping.ts` reconciles the
 * two once, with a plausibility guard, and this file only supplies both numbers. A late
 * handler therefore does not move the judgement — which is the property that lets the
 * whole input path run on the JS thread at all.
 */

import { useCallback, useMemo, useRef } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';

import type { Point } from '@/game/geometry';
import type { PointerSample } from '@/game/judgement';
import { samplesFromTouchEvent, type TouchEventLike } from './mapping';

/**
 * `Tuning choice:` the native↔JS touch timestamp offset used until it is measured, in ms.
 *
 * Decision 2 says to measure `nativeEvent.timestamp − performance.now()` once on the
 * device (`/dev/clock` prints it for a tap) and convert with that constant. Until the
 * tuning session records a number, this is 0, and `mapping.ts`'s plausibility guard means
 * a wrong value degrades to "judge at handler entry" rather than to "nothing is
 * hittable". Milestone 9 is where this becomes a measured constant.
 */
export const TOUCH_TIMESTAMP_OFFSET_MS = 0;

/**
 * The playfield in one sentence — phase 9, milestone 8.
 *
 * The plan asks for "the playfield's four corner targets and the break target … described in one
 * sentence the player can read before the first note", and this is that sentence, in the one place
 * both halves can read it:
 *
 * - **As this view's `accessibilityHint`.** A hint is spoken when the surface takes focus, which is
 *   the precise moment a player needs to know what the field wants.
 * - **As a line in `Priming`** (`app/game.tsx`), above the start button. A hint is only spoken to a
 *   screen-reader user on focus; a sighted player who has never seen this game needs the same words
 *   on the pre-run card, and two hand-written copies would drift.
 *
 * It names all three things the milestone lists and no more: the **four corner rings** (where notes
 * land), the **four gestures** the surface recognises, and the **break target at the centre** (which
 * a note of type `break` claims instead of a corner). It is deliberately not a tutorial — the
 * judgement rules, the timing windows and the streak are the game, and a sentence that tried to
 * teach them would be a paragraph nobody reads.
 */
export const PLAYFIELD_HINT =
  'Notes reach four corner rings: tap, hold, flick or lane change as each one arrives. A break note goes to the ring at the playfield’s centre.';

export type GameSurfaceProps = {
  /** Design px → stage px, from `StageMetrics.scale`. */
  scale: number;
  /**
   * `performance.now()`-domain instant → song ms. The route passes
   * `clock.readSongTimeMs`'s underlying `clock.timeAt`, so a sample is judged at the
   * song position of the *touch*, not of the frame that delivered it.
   */
  songTimeAt: (performanceMs: number) => number;
  /** Every converted sample, in the order the platform reported it. */
  onSample: (sample: PointerSample) => void;
  /** The measured touch offset. Defaults to `TOUCH_TIMESTAMP_OFFSET_MS`. */
  offsetMs?: number;
};

/**
 * The surface.
 *
 * `StyleSheet.absoluteFill` because it covers the whole stage: the four hit targets are
 * the playfield's corners, so a surface that covered only the playfield's diamond would
 * miss them by construction. Not `pointerEvents="none"` when disabled — this component is
 * only mounted while the run is playable, and unmounting is a clearer statement than an
 * inert overlay.
 */
export function GameSurface({ scale, songTimeAt, onSample, offsetMs = TOUCH_TIMESTAMP_OFFSET_MS }: GameSurfaceProps) {  /**
   * Pointers this surface believes are down, and where each was last seen.
   *
   * Two jobs in one map: de-duplicating the grant/start and end/release pairs (a pointer
   * is "down" exactly once), and giving `terminate` a point to synthesise its `up` from.
   * A ref rather than state: it changes on every touch and must never cause a re-render,
   * which for a 100 Hz move stream would be a render per sample.
   */
  const downPointers = useRef(new Map<number, Point>());

  const options = useMemo(
    () => ({ scale, songTimeAt, offsetMs, performanceNowMs: 0 }),
    [scale, songTimeAt, offsetMs],
  );

  /**
   * Convert one event's touches and forward them. The only thing this function decides is
   * which of them are *new* — never what they mean.
   */
  const emit = useCallback(
    (event: GestureResponderEvent, phase: PointerSample['phase']) => {
      const native = event.nativeEvent as unknown as TouchEventLike;
      const samples = samplesFromTouchEvent(native, phase, {
        ...options,
        // Read once per event, not once per touch: two fingers in one event happened at
        // their own timestamps but were delivered together, and the fallback instant is
        // "when this event's handler ran".
        performanceNowMs: performance.now(),
      });

      for (const sample of samples) {
        const alreadyDown = downPointers.current.has(sample.pointerId);

        if (phase === 'down') {
          if (alreadyDown) continue;
          downPointers.current.set(sample.pointerId, sample.point);
        } else {
          if (!alreadyDown) continue;
          downPointers.current.delete(sample.pointerId);
        }

        if (phase === 'move') downPointers.current.set(sample.pointerId, sample.point);
        onSample(sample);
      }
    },
    [onSample, options],
  );

  /**
   * The responder was taken away. Emit an `up` for every pointer still open, at the point
   * it was last seen — the only instant and position this surface can honestly claim.
   *
   * A `move` would be a lie (the finger may have moved somewhere unreported) and silence
   * would leave a hold open to auto-resolve as a hit, so `up` at the last known point is
   * both the truthful and the safe choice: the reducer scores the release against the
   * note's tail, and a terminated hold is judged as the early release it is.
   */
  const terminate = useCallback(() => {
    const open = [...downPointers.current.entries()];
    downPointers.current.clear();
    if (open.length === 0) return;

    const timeMs = songTimeAt(performance.now());
    if (!Number.isFinite(timeMs)) return;

    for (const [pointerId, point] of open) {
      onSample({ pointerId, timeMs, point, phase: 'up' });
    }
  }, [onSample, songTimeAt]);

  return (
    <View
      style={StyleSheet.absoluteFill}
      // The first finger: become the responder for any touch that starts here.
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      // A sustained hold must not be stolen by a parent view or a scroll gesture.
      onResponderTerminationRequest={() => false}
      onResponderGrant={event => emit(event, 'down')}
      // A second (or third) finger landing while this view is already the responder.
      onResponderStart={event => emit(event, 'down')}
      onResponderMove={event => emit(event, 'move')}
      // One of several fingers lifting.
      onResponderEnd={event => emit(event, 'up')}
      // The last finger lifting.
      onResponderRelease={event => emit(event, 'up')}
      onResponderTerminate={terminate}
      accessibilityLabel="Playfield"
      accessibilityHint={PLAYFIELD_HINT}
      testID="game-surface"
    />
  );
}
