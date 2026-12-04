/**
 * The haptic device half — phase 9, milestone 6.
 *
 * `src/feedback/cues.ts` (milestone 1) decides *which* cue a moment earns, whether the player's
 * toggle lets it fire, and when the health bar crosses. This file is the other half: it maps the
 * five names to the four native calls and fires one. **This is the only non-probe file in the
 * repository that imports `expo-haptics`**, and `src/ui/gameFeedback.test.ts` walks `src/` and
 * `app/` to keep that true rather than asserting it about one file.
 *
 * # The map is §3.6's five, and the four calls are the probe's measured ones
 *
 * | cue | call | where the game fires it |
 * |---|---|---|
 * | `tapHit` | `impactAsync(Light)` | the judgement effect, for a caught tap/laneChange/hold |
 * | `flickTick` | `selectionAsync()` | the same effect for a flick, and Customization's equip tick |
 * | `breakImpact` | `impactAsync(Medium)` | the same effect for a caught break |
 * | `fullCombo` | `notificationAsync(Success)` | the handoff effect, on an FC/AP stamp |
 * | `healthCritical` | `notificationAsync(Warning)` | a health-keyed effect, on the downward crossing |
 *
 * Those four calls are the ones `src/spike/HapticsProbe.tsx` put on a phone and asked a person to
 * confirm. `ImpactFeedbackStyle.Heavy` is deliberately absent: `cues.ts` records that the game names
 * a heavy impact nowhere, and a cue nobody decided on is how a feedback map grows a sixth entry by
 * accident.
 *
 * # No state, and no setting read
 *
 * Nothing here caches, throttles, queues or remembers. It holds no previous cue, no timestamp and
 * no reference to the profile store — the toggle is `cues.ts#shouldFireHaptic`'s decision, read by
 * the caller immediately before it calls in. A module that read the setting itself would be a
 * second place a player's Haptics toggle is consulted, and the two could disagree after a save
 * write.
 *
 * The one consequence worth naming: **two cues fired in the same frame both reach the phone.** Two
 * notes judged in one frame is an accepted limitation `app/game.tsx`'s judgement effect documents
 * (its effect is keyed on the newest index, so the second `fireHaptic` never happens at all);
 * `healthCritical` landing on the same frame as a tap does fire twice, and that is correct — they
 * are two different facts about the same instant, and the OS mixes them.
 *
 * # Every failure is swallowed twice, and one warn
 *
 * A device with haptics off at the OS level rejects; a native module can also throw
 * *synchronously* — `HapticsProbe.tsx` states that both outcomes reach the same catch, and its
 * twenty-line preamble is why every call there is wrapped. Both matter here for a reason the probe
 * did not have: this is called from inside React effects during a run, and a synchronous throw from
 * an effect would take the run down for a buzz the player did not ask for. So:
 *
 * - the `try`/`catch` covers the synchronous throw (and the unreachable-cue `throw` below);
 * - `.catch(warn)` covers the rejection;
 * - both land on {@link warn}, so one failed cue produces one line, not two.
 *
 * Nothing is rethrown and nothing is returned: a haptic is additive feedback (§5.1), and a
 * vibration is never worth the note that caused it.
 *
 * # A sixth cue cannot be added without a case
 *
 * {@link callFor}'s `switch` ends in a `never` assignment, so widening `HAPTIC_CUES` in `cues.ts`
 * is a **`typecheck` failure here** rather than a cue that silently does nothing on the phone. That
 * is the same device `handoff.ts#STAMP_WORDS` uses with `Record`, applied to the one shape a
 * `switch` expresses better — a mapping from a name to an expression, one line each.
 *
 * # What this file cannot prove, and who proves it
 *
 * A resolved promise is not a sensation. `HapticsProbe.tsx` records that `impactAsync` and friends
 * resolve whether or not the phone hummed, so every cue this file fires is verified **by hand** in
 * milestone 10's playthrough (`docs/device-testing.md` §13), which carries attempt 1's qualification
 * (§5.2: all four probes `pass`, one confirmed sensation across six calls) rather than reading it
 * away. Low Power Mode makes all five no-ops and does not reject, so the phone's state is part of
 * the recording too.
 */

import * as Haptics from 'expo-haptics';

import type { HapticCue } from './cues';

/* -------------------------------------------------------------------------- */
/* The warn                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The single failure line, for a rejection and for a synchronous throw alike.
 *
 * `console.warn` rather than an error surface: a failed haptic loses nothing the player can act on,
 * and `_layout.tsx`'s orientation lock and `SfxHost.tsx`'s one-shots handle their own native
 * promises the same way. It is exported from nowhere, so a caller cannot log it a second time.
 */
function warn(error: unknown): void {
  console.warn('[lyra] haptic did not fire', error);
}

/* -------------------------------------------------------------------------- */
/* The map                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * The native call for one cue, returned rather than awaited so {@link fireHaptic} owns both failure
 * paths and the map stays one expression per line.
 *
 * The `never` default is this file's completeness proof: adding a sixth name to `HAPTIC_CUES`
 * fails `typecheck` on the assignment, and — because the branch also `throw`s at runtime — a cue
 * that reached here from an untyped source is a warn rather than a silent no-op.
 */
function callFor(cue: HapticCue): Promise<void> {
  switch (cue) {
    case 'tapHit':
      // The description's "light impact per tap hit", covering tap, laneChange and hold.
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    case 'flickTick':
      // Its "selection tick on flick" — the same call Customization's equip tick has always made.
      return Haptics.selectionAsync();
    case 'breakImpact':
      // Its "medium impact on break".
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    case 'fullCombo':
      // Its "success notification on Full Combo".
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    case 'healthCritical':
      // Its "warning on health-critical".
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    default: {
      const unreachable: never = cue;
      throw new Error(`[lyra] unknown haptic cue: ${String(unreachable)}`);
    }
  }
}

/* -------------------------------------------------------------------------- */
/* The one exported function                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Fire one cue. **Fire-and-forget, safe from an effect, safe from a press handler.**
 *
 * The caller owns the question "should this fire at all" — `shouldFireHaptic(profileSnapshot()
 * .settings)` — because that is a decision `cues.ts` makes and a test can hold. This function owns
 * only "make the phone do the thing, and never let it be the reason something else breaks".
 *
 * `onFailure` is for **instrumentation, not recovery**: the diagnostics overlay counts a failed
 * native call so "haptics are never felt" can be answered from a device. It is called with the
 * same error that reaches {@link warn}, and a caller that omits it changes nothing. Recovery would
 * be the wrong use — there is nothing to recover, which is why the return type stays `void`.
 */
export function fireHaptic(cue: HapticCue, onFailure?: (error: unknown) => void): void {
  try {
    // `void` because the value is deliberately dropped: nothing waits on a vibration, and the
    // rejection is handled here rather than by an unhandled-rejection warning.
    void callFor(cue).catch(error => {
      warn(error);
      onFailure?.(error);
    });
  } catch (error: unknown) {
    // A synchronous throw from the native module — see the header. In an effect this is the
    // difference between a missed buzz and a broken run.
    warn(error);
    onFailure?.(error);
  }
}
