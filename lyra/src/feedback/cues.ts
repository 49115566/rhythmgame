/**
 * The feedback vocabulary — phase 9, milestone 1.
 *
 * The names the game gives its non-visual feedback, and the four small decisions behind them: which
 * cue a judgement earns, whether the player's toggle lets it fire, when the health bar's warning
 * crosses, and what gain the SFX slider means. Nothing here fires anything — this file decides, and
 * the device halves that act on those decisions are phase 9's milestones 5 and 6.
 *
 * # The five cues are §3.6's, word for word
 *
 * `project-description.md` §"Haptics": *"light impact per tap hit, selection tick on flick, medium
 * impact on break, success notification on Full Combo, warning on health-critical"*. Those are
 * {@link HAPTIC_CUES}, in that order, and they are also the six calls `HapticsProbe.tsx` measured
 * minus the heavy impact — the game names a heavy impact nowhere, so it is not vocabulary here.
 *
 * Three of the five come from a note and a judgement ({@link hapticCueForNote}); the other two do
 * not, and that asymmetry is why the map returns `null` rather than a cue for everything:
 *
 * - `fullCombo` fires from the run handoff, once, when the finished run's stamp is `fullCombo`
 *   (milestone 6, in `app/game.tsx`'s handoff effect);
 * - `healthCritical` fires from the bar's *crossing* of {@link HEALTH_CRITICAL_THRESHOLD}, once per
 *   downward crossing (milestone 6, against the run's health ref).
 *
 * Neither is a property of one note, so neither can be produced by a per-note lookup, and a sixth
 * cue cannot be added without a case: `cues.test.ts` asserts that the cues the note map can emit,
 * plus exactly those two, are the whole of {@link HAPTIC_CUES}.
 *
 * # `miss` and `bad` are silent, and the judgement is read before the type
 *
 * §5.1's rule is that haptics are **additive — never the only feedback for a hit**. Its converse is
 * the one that matters here: a note that was *not* hit has nothing to confirm, so a miss gets
 * silence, not a heavier buzz. `bad` is silent for the same reason — it is a hit the player would
 * rather not have made — and it is also the judgement the health bar penalises, so a buzz there
 * would read as the damage warning and compete with `healthCritical`.
 *
 * The judgement is checked **before** the note type, so a missed break is silent rather than
 * `breakImpact`. Reversing those two lines is a one-character mistake that only shows up as a thud
 * on a note the player missed, which is exactly the kind of thing a test has to pin.
 *
 * # Why this file has no import, and what pays for that
 *
 * The same reason `record.ts` and `sus.ts` are Node-loadable: `cues.test.ts` importing this module
 * **is** the proof that no device, no clock and no React reached a decision. A haptic map that could
 * import `expo-haptics` directly would be the file no test could reach, which is why milestone 6's
 * `haptics.ts` is the only importer of it.
 *
 * The cost is real and is named rather than hidden: {@link HapticNoteType} and
 * {@link HapticJudgement} restate `@/assets/types#NOTE_TYPES` and `@/game/types#JUDGEMENTS` instead
 * of importing them. That is a second spelling of two closed unions, so `cues.test.ts` holds both
 * tuples deep-equal to the live ones on every run — a drift is a red test rather than a cue that
 * silently stops firing. It is `settings.ts#BRIGHTNESS_DEFAULT`'s pattern (restate, then have the
 * test read the source back), not a copy left to rot.
 *
 * # 25 is a feedback constant, not a tuning one
 *
 * `HEALTH_CRITICAL_THRESHOLD` is where the bar is close enough to death for a warning to be *useful*:
 * the bar's range is `0–100` (`tuning.ts#HEALTH_MIN`/`#HEALTH_MAX`), the largest single hit is `−8`
 * (`HEALTH_DELTA.miss`), so 25 is about three misses from the floor — early enough to change a
 * player's next few seconds, late enough not to fire on a bad patch that a couple of hits repairs.
 * `docs/gameplay-tuning.md` is deliberately untouched: this number is not a difficulty knob and
 * milestone 9's tuning pass must not find it in `tuning.ts` and treat it as one.
 *
 * # What is not here, and whose it is
 *
 * - **The crossing's trigger.** This module answers "did the bar go from above the line to at or
 *   below it", not "fire a warning" — that call is milestone 6's, once per run, beside the handoff.
 * - **The device calls.** `haptics.ts` (milestone 6) switches on {@link HapticCue} and is the only
 *   file that imports `expo-haptics`.
 * - **`sfxGainFor`'s other caller.** `app/shop-item.tsx` today inlines the same clamp
 *   (`Math.min(1, Math.max(0, sfxVolume / 100))`, with the same non-finite-is-silence rule). That
 *   duplicate is deliberately **not** collapsed here: the chime belongs to milestone 5's SFX owner,
 *   which re-exports this function, and rewriting the shop pop-up in a vocabulary milestone would put
 *   the milestone's name on a change it did not make. Until then the two must agree, and
 *   `cues.test.ts` pins the rule they share.
 */

/* -------------------------------------------------------------------------- */
/* The cues                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The five haptic cues, in §3.6's order — tap, flick, break, Full Combo, health-critical.
 *
 * Frozen, and a `deepEqual` target rather than a set, because the order is the order a person reads
 * the description in and the order `HapticsProbe.tsx` lays its buttons out. Adding a sixth name here
 * without a case in {@link hapticCueForNote} or a non-note caller fails `cues.test.ts`'s reachability
 * assertion; a name that no caller can reach is the rot `theme.ts` warns about.
 */
export const HAPTIC_CUES = Object.freeze([
  'tapHit',
  'flickTick',
  'breakImpact',
  'fullCombo',
  'healthCritical',
] as const);

/** One haptic cue. Closed, so a typo at a call site is a `typecheck` failure, not a silence. */
export type HapticCue = (typeof HAPTIC_CUES)[number];

/* -------------------------------------------------------------------------- */
/* The two mirrored tuples                                                    */
/* -------------------------------------------------------------------------- */

/**
 * `@/assets/types#NOTE_TYPES`, restated — see the header on import-freedom.
 *
 * `cues.test.ts` asserts this is deep-equal to the live tuple. Widening the atlas to a sixth note
 * type without widening this list means the new type silently gets `tapHit`; narrowing it here means
 * a type that can be hit and cannot buzz.
 */
export const HAPTIC_NOTE_TYPES = Object.freeze(['tap', 'flick', 'laneChange', 'hold', 'break'] as const);

/** One note type, as this module names it. Structurally `@/assets/types#NoteType`. */
export type HapticNoteType = (typeof HAPTIC_NOTE_TYPES)[number];

/**
 * `@/game/types#JUDGEMENTS`, restated — the same bargain as {@link HAPTIC_NOTE_TYPES}.
 *
 * The order matters to the test and to nothing else: it is the ladder from `perfect` down to `miss`,
 * which is the order `JUDGEMENTS` uses and the order a reader expects a grading scale in.
 */
export const HAPTIC_JUDGEMENTS = Object.freeze([
  'perfect',
  'great',
  'good',
  'bad',
  'miss',
] as const);

/** One judgement, as this module names it. Structurally `@/game/types#Judgement`. */
export type HapticJudgement = (typeof HAPTIC_JUDGEMENTS)[number];

/* -------------------------------------------------------------------------- */
/* The note map                                                               */
/* -------------------------------------------------------------------------- */

/**
 * The cue a hit earns, or `null` when it earns none.
 *
 * - `miss` and `bad` → `null`, checked before the type so an unhit break is silent;
 * - `flick` → `flickTick` (the description's "selection tick on flick");
 * - `break` → `breakImpact` (its "medium impact on break");
 * - everything else → `tapHit` — `tap`, `laneChange` and `hold` all confirm with the light impact,
 *   which is the description's single "light impact per tap hit" applied to every contact that is
 *   not one of the two special cases.
 *
 * # A lane change's cue is its *release's*, and it arrives through that fallthrough
 *
 * An arc's press opens the note and carries no verdict at all: the sole judgement is the crossing's,
 * decided by `laneChangeJudge` (`judgement.ts`) on where the finger was when the gesture ended, and
 * that verdict is the `judgement` this function receives for a `laneChange` — from `app/game.tsx`'s
 * judgement effect, exactly as for a tap. So the row above is the *crossing's* row, not a head cue
 * the arc does not have. Three things follow:
 *
 * - a crossing graded `perfect`, `great` or `good` earns `tapHit`, and that light impact **is** the
 *   retired slide's slot — the description's one light impact, confirming the release of a gesture
 *   where it used to confirm the press of a slide;
 * - a release graded `bad` is silent like every other `bad` (see below);
 * - a release that does not happen is a `miss`, and a `miss` is silent because it is a note that
 *   was not hit (§5.1) — this map's general rule, not a lane-change exception.
 *
 * The fallthrough is what implements that, and deliberately: there is no `laneChange` branch here
 * and none should be added. An arc needs no cue a tap does not have, so the missing case is the rule
 * being kept rather than a gap waiting to be filled.
 *
 * `null` rather than a `tapHit` fallback for the two silent judgements: a caller that must branch on
 * the miss is a caller that cannot forget to, and milestone 6's `shouldFireHaptic(cue !== null)`
 * reads as the rule it is.
 */
export function hapticCueForNote(
  type: HapticNoteType,
  judgement: HapticJudgement,
): HapticCue | null {
  if (judgement === 'miss' || judgement === 'bad') return null;
  if (type === 'flick') return 'flickTick';
  if (type === 'break') return 'breakImpact';
  return 'tapHit';
}

/* -------------------------------------------------------------------------- */
/* The toggle                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Whether the player's master toggle lets a haptic fire. One place the setting is read.
 *
 * The parameter is `unknown` and **optional**, and that is the whole point of the function: the value
 * arrives from a **parsed save**, where a hand-edited or older file can hold `'yes'`, `1` or nothing
 * at all — a save written before the toggle existed has no `haptics` key. A truthy value must not fire
 * haptics the player switched off, so the test is `=== true` rather than `Boolean(...)`, and the wide
 * parameter type means the runtime guard is reachable without a cast — `sus.ts#SusAnswerInput`'s
 * reasoning: validity is a runtime question, and this function is where it is answered.
 */
export function shouldFireHaptic(settings: { readonly haptics?: unknown }): boolean {
  return settings.haptics === true;
}

/* -------------------------------------------------------------------------- */
/* The health-critical crossing                                               */
/* -------------------------------------------------------------------------- */

/**
 * The health value at or below which the bar warns — see the header for why 25.
 *
 * A **feedback** constant: it changes how the game speaks, not how hard it is. `tuning.ts` owns the
 * latter and this does not live there.
 */
export const HEALTH_CRITICAL_THRESHOLD = 25;

/**
 * Did the bar just cross the line **downward**?
 *
 * Strictly above before, at or below after: `previous > threshold && next <= threshold`. That fires
 * on the tick that reaches the line, which is the moment a warning is still useful. The alternatives
 * are both worse — `>=`/`<` fires one tick late, after the player has already taken the hit that
 * crossed; and `>`/`<` misses a bar that lands exactly on 25, which is reachable exactly, because
 * every `HEALTH_DELTA` is a binary-exact fraction (`100 − 8 = 92`, `92 − 8 − 8 − 8 − 8 − ...`, and
 * `+1.5`/`+0.5` keep the quarter-points exact).
 *
 * Only downward: healing back above the line must not fire a warning, and it must not re-arm the
 * crossing either — going back up and down again is two crossings, which is correct, because the
 * player really did get close to death twice.
 *
 * A non-finite value at either end reads as "no crossing" rather than as a comparison: `NaN <= 25` is
 * `false` and `Infinity > 25 && -Infinity <= 25` is not a story about a health bar. A stalled or
 * uninitialised bar must not produce a warning, so the guard is explicit rather than incidental.
 */
export function healthCriticalCrossed(
  previous: number,
  next: number,
  threshold: number = HEALTH_CRITICAL_THRESHOLD,
): boolean {
  if (!Number.isFinite(previous) || !Number.isFinite(next) || !Number.isFinite(threshold)) {
    return false;
  }
  return previous > threshold && next <= threshold;
}

/* -------------------------------------------------------------------------- */
/* The SFX gain                                                               */
/* -------------------------------------------------------------------------- */

/**
 * The SFX slider's value (`0–100`) as a player gain (`0–1`).
 *
 * The one rule two callers share: this module's future consumer (milestone 5's `sfx.ts`, which
 * re-exports it) and `app/shop-item.tsx`'s inline copy. Clamped at both ends, and a non-finite value
 * reads as **silence rather than a blast** — `menuBgmGain`'s reasoning applied to the other slider:
 * a `NaN` passed to `AudioPlayer.volume` is a volume nobody chose, and the safe end of that range is
 * the quiet one.
 *
 * `0` and `100` are the ends of the slider and must not be reached by accident: `73` is the default
 * (§3.5 / `09_settings.json`), so `0.73` is the value a player hears on first launch.
 */
export function sfxGainFor(settings: { readonly sfxVolume: number }): number {
  const volume = settings.sfxVolume;
  if (!Number.isFinite(volume)) return 0;
  if (volume <= 0) return 0;
  if (volume >= 100) return 1;
  return volume / 100;
}
