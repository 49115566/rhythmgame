/**
 * The HUD's three motions, as decisions — phase 9, milestone 4.
 *
 * `project-description.md` §3.6 asks for three motions on the gameplay HUD: the combo value
 * punches when the combo grows, the judgement word pops when a new judgement lands, and the health
 * bar shakes when the bar falls. This file is the whole of *what that means* — six constants and
 * three decisions — and `Hud.tsx` is the translation of them into Reanimated shared values and
 * animated styles.
 *
 * # Pure, and why that is the point
 *
 * **This module has no imports at all.** Not React, not React Native, not
 * `react-native-reanimated`: the same reachability rule `layout.ts`, `geometry.ts`, `bursts.ts` and
 * `breakStar.ts` follow, and for the same reason. `Hud.tsx` cannot be loaded by `tsx --test` (React
 * Native throws at import time), so every rule a reviewer would otherwise take on trust — that a
 * combo *reset* does not punch, that healing does not shake — has to live where a test can import
 * it. `hudMotion.test.ts` loads this file and pins each decision as a table.
 *
 * # Why the durations are not in `theme.ts#motion`
 *
 * `ui/theme.ts` imports `Platform` from `react-native`, so a Node test cannot load it. Its `motion`
 * group is the right home for a *design token shared across screens*, and every entry there is
 * consumed by a route or a component in `@/ui/components`; these six are consumed by exactly one
 * component and are the subject of a test. Putting `COMBO_PUNCH_MS` beside `stampMs` would move it
 * somewhere no test can reach it — precisely the wall this file exists to stay on the near side of.
 * `HEALTH_SHAKE_PX`'s unit rule (below) also only makes sense next to the HUD it moves.
 *
 * # Why these decisions are not worklets
 *
 * **A worklet may not call a plain function** — `bursts.ts`'s `BURST_PEAK_RADIUS_PX` lesson: the
 * UI runtime cannot invoke a non-worklet, and it throws the moment the animation runs. So the
 * decisions below are plain functions on the JS thread, called from `useEffect`s in `Hud.tsx`, and
 * only the *animation* lives on the UI runtime (three shared values read by three
 * `useAnimatedStyle`s). The arithmetic that matters is testable; what crosses to the UI thread is
 * one number per motion.
 *
 * # The ref order, which is the one way to get this wrong
 *
 * Each effect in `Hud.tsx` keeps the previous value in a ref, calls the decider, writes the shared
 * value **only when the answer is `true`**, and then advances the ref *unconditionally*. Both halves
 * are load-bearing:
 *
 * - advancing on `true` only looks correct and is a bug: a combo `40 → 0` on a miss would leave the
 *   ref at 40, and the next `0 → 1` would compare against 40 and never punch again. The symptom
 *   reads as "the punch stopped working after one mistake".
 * - writing the shared value on `false` would restart or cancel a motion that is in flight, on a
 *   component that re-renders ~60 times a second.
 *
 * The effects fire one frame after the judgement, because effects run after the commit. At 60 Hz
 * that is ≤ 17 ms — well under the shortest duration here and under the note spacing of any shipped
 * chart — so it is a stated cost rather than a discovered one. The alternative, deciding during
 * render, would be a render side effect.
 *
 * # Units, and the `_PX` suffix
 *
 * `HEALTH_SHAKE_PX` is in **stage px** — the unit `Hud.tsx` positions every box in — *not* design
 * px multiplied by `StageMetrics.scale`. That is the one place this file's `_PX` differs from
 * `bursts.ts`, where `_PX` means design px inside `game.tsx`'s scale group, and it is deliberate: at
 * the measured 0.370 scale a 3 design px shake would be ~1.1 stage px, which is invisible. It is the
 * same reasoning `theme.ts#motion` gives for keeping `pressSink` in dp rather than design px.
 *
 * # What is deliberately not here
 *
 * **The score's count-up.** §3.6 names it and no milestone in this phase plan claims it. It is not
 * a cue — it is a per-frame interpolation of a value that changes continuously — so it would not fit
 * this file's shape anyway. `Hud.tsx`'s header records it as still undone rather than deleting the
 * promise.
 */

/* -------------------------------------------------------------------------- */
/* Amplitude                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` how far the combo value grows at the peak of its punch — a scale multiplier.
 *
 * **1.18 is larger than `JUDGEMENT_POP_SCALE` on purpose, and the reason is type size.** The combo
 * digit is drawn at `comboValue.height * 0.72` (`{50,17,7,5}` → 28 design px tall box) while the
 * judgement word is drawn in the `{48,21,12,5}` box — a visibly larger face. An 18 % grow on the
 * smaller numeral reads as the same amount of motion as a 12 % grow on the larger word, so the two
 * motions carry equal weight without the HUD shouting.
 *
 * It stays this side of 1.25 because a 4-digit combo is the widest thing the box ever holds and the
 * box does not clip: a larger punch would still be *legal*, but it starts to crowd the pause button
 * at `{60,11,4,6}`. If milestone 10's playthrough sees a collision that is the cue to re-tune this
 * number — not to move a box, because the boxes are the wireframe's.
 */
export const COMBO_PUNCH_SCALE = 1.18;

/**
 * `Tuning choice:` how long the combo punch takes to settle, ms.
 *
 * **Under one beat at 168 BPM (357 ms)**, which is the whole budget: a motion still running when the
 * next note is judged would be motion the player reads as lag rather than as feedback. It is also
 * well inside `BURST_LIFETIME_MS` (420), so the punch that rides beside a hit burst is over before
 * the burst it accompanies has faded — the two are one event, not two competing ones.
 *
 * Shorter than `JUDGEMENT_POP_MS` because the combo digit changes on *every* judgement and the word
 * changes with it: a punch that outlasted the pop would make the small digit the loudest thing on
 * the screen during a fast passage.
 */
export const COMBO_PUNCH_MS = 140;

/**
 * `Tuning choice:` how far the judgement word grows at the peak of its pop — a scale multiplier.
 *
 * Smaller than `COMBO_PUNCH_SCALE` because the word is already the larger type (see that constant's
 * note): the same visual weight, achieved with a smaller number. 1.12 is enough that a repeated
 * `Perfect` is visibly a *new* judgement and not a redraw of the old one, which is the only job the
 * pop has.
 */
export const JUDGEMENT_POP_SCALE = 1.12;

/**
 * `Tuning choice:` how long the judgement pop takes to settle, ms.
 *
 * Under one beat at 168 BPM, and deliberately **shorter than `BURST_LIFETIME_MS`** so the word has
 * settled while the burst at the target is still live: the eye reads the pop, then the ring, rather
 * than having both ask for attention at once. Longer than the punch because the word is the thing
 * being read, and a settle the eye has to chase is a word that flickers.
 */
export const JUDGEMENT_POP_MS = 160;

/**
 * `Tuning choice:` how far the health bar is nudged sideways at the peak of its shake, in **stage
 * px** (see the header's unit note).
 *
 * The bar is `{38,83,24,4}` — 384×40 design px — so 3 stage px is a nudge on a bar roughly twenty
 * times that wide: visible out of the corner of the eye, too small to be mistaken for the fill
 * having moved. It cannot push the fill outside its own track, because the fill is clipped by the
 * track's `overflow: 'hidden'` and the whole track moves rather than the fill inside it.
 */
export const HEALTH_SHAKE_PX = 3;

/**
 * `Tuning choice:` how long one health shake lasts, ms — the longest of the three motions.
 *
 * A `miss` is `-8` health (`tuning.ts#HEALTH_DELTA`) against a `perfect`'s `+1.5`, so the shake is
 * the one piece of HUD feedback that has to survive a dense passage and still be seen: it is the
 * only cue in the game that fires on something the player got *wrong*, and reading it a beat late is
 * the difference between correcting and repeating the mistake. 220 ms is still inside a beat at
 * 168 BPM (357), so it never overlaps the next note's shake, and it is split into two 110 ms legs
 * (out and back) rather than allocated a seventh constant.
 */
export const HEALTH_SHAKE_MS = 220;

/* -------------------------------------------------------------------------- */
/* The three decisions                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Whether the combo value should punch: only when the combo strictly **grew**.
 *
 * The case this exists for is the decrease. A miss resets the combo to `0`, and a punch on the way
 * *down* would be the HUD celebrating a mistake; `40 → 0` therefore does nothing at all.
 * `0 → 1` **must** punch — that is the first note of a new run and the first note after every
 * reset, and it is the case a stale `previousCombo` ref would silently swallow (see the header).
 *
 * A non-finite input refuses rather than comparing: `NaN > 0` is `false` so the comparison would
 * happen to be safe, but `NaN` on the *left* of a subtraction or a future rewrite is not, and "a
 * stalled clock draws nothing" is this repository's stated rule (`alphaAt`, `burstFor`).
 */
export function punchCueFor(previousCombo: number, nextCombo: number): boolean {
  if (!Number.isFinite(previousCombo) || !Number.isFinite(nextCombo)) return false;
  return nextCombo > previousCombo;
}

/**
 * Whether the judgement word should pop: only when a *different* judgement key arrived, and only
 * when there is one.
 *
 * The key is the judged note's index, not the word. **Two consecutive `Perfect`s are one string**,
 * so a pop keyed on the text would fire once and then sit still through the rest of a perfect run —
 * and an effect keyed on an unchanged prop does not run at all. The index changes exactly once per
 * judgement, including an auto-miss, which is the granularity a pop wants.
 *
 * The three refusals, each a different fact:
 *
 * - **`undefined` next** is "nothing has been judged" — the state the run starts in — and popping
 *   there would animate a word that is not on screen.
 * - **equal keys** are a re-render, not a judgement. `Hud` re-renders every frame, so this is the
 *   common case and the reason the decision is made here rather than by an effect's dependencies.
 * - **`undefined` previous with a defined next** *does* pop: the first note of a run has no
 *   predecessor and still deserves its pop.
 *
 * A non-finite key is refused on either side. A note index is a small integer by construction, so a
 * `NaN` one means something upstream is broken, and a pop is not the place to find out.
 */
export function popCueFor(previousKey: number | undefined, nextKey: number | undefined): boolean {
  if (nextKey === undefined || !Number.isFinite(nextKey)) return false;
  if (previousKey === undefined) return true;
  if (!Number.isFinite(previousKey)) return false;
  return nextKey !== previousKey;
}

/**
 * Whether the health bar should shake: only when health strictly **fell**.
 *
 * Health moves in both directions constantly — `perfect` is `+1.5` and `miss` is `-8`, clamped
 * 0–100 — so shaking on any change would shake on most notes of a clean run and mean nothing. The
 * shake is reserved for the decrease, which makes it the only HUD cue that fires on the player's
 * own error. **Healing never shakes**, including a heal to full, and a clamp at 0 or 100 is not a
 * change at all (`100 → 100` through a `+1.5` that was capped is `false` here because the route
 * hands the clamped value).
 *
 * Non-finite inputs refuse, for `punchCueFor`'s reason.
 */
export function shakeCueFor(previousHealth: number, nextHealth: number): boolean {
  if (!Number.isFinite(previousHealth) || !Number.isFinite(nextHealth)) return false;
  return nextHealth < previousHealth;
}
