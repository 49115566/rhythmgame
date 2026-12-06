/**
 * Every tunable number in the game, in one file — phase 3, milestone 4.
 *
 * This is the file the tuning pass (milestone 9) edits. `docs/gameplay-tuning.md`
 * records a value, a method and a number beside each other, and the value has to be
 * reachable in one place or the document is describing a different program than the
 * one that runs. So: **no behaviour lives here** beyond the two pure formulas the
 * milestone states outright (`travelMsFor`, and the ladder lookup that reads
 * `COMBO_LADDER`). Judgement, scoring, health and the session read these values.
 *
 * # Every number says which kind of number it is
 *
 * The milestone's requirement, and the reason this header is long: the doc has to be
 * able to tell a *wireframe fact* — something `wireframes/*.json` or
 * `project-description.md` actually states, which changing would break a deliverable
 * — from a *tuning choice*, which is a starting value this phase invented and the
 * tuning pass may move. Each constant below carries one of the two tags:
 *
 * - `Wireframe fact:` — the source is named. Do not change it here; change the
 *   wireframe and re-derive.
 * - `Tuning choice:` — no document fixes it. Milestone 9 may change it, and the doc
 *   should then say what it was before and why it moved.
 *
 * Most of this file is the second kind, which is the honest summary of the game's
 * arithmetic: the wireframe draws a score, a combo, a health bar and a grade letter,
 * and fixes none of their values.
 *
 * # Integer tenths, never decimal multipliers
 *
 * Two families of number are stored as integers scaled by ten:
 *
 * - the combo ladder and the break multiplier (`COMBO_LADDER`, `BREAK_MULTIPLIER_TENTHS`),
 *   because `7000 * 1.1` is `7700.000000000001` in float and a score is a number a
 *   player reads;
 * - the grade thresholds (`GRADE_THRESHOLDS_TENTHS`) and the accuracy weights
 *   (`ACCURACY_WEIGHT_TENTHS`), because the grade comparison has to be exact at its
 *   boundary: `(199 / 200) * 100 >= 99.5` is a float comparison that happens to be
 *   true today and is not a fact about arithmetic. See `scoring.ts#gradeFor`, which
 *   compares cross-multiplied integers instead.
 *
 * Nothing here imports React or React Native, so all of it is testable in Node.
 */

import type { DifficultyId, NoteType } from '@/assets/types';
import type { Judgement } from './types';

/** Clamp `value` into `[min, max]`. Exported because health clamps the same way. */
export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/* -------------------------------------------------------------------------- */
/* Judgement windows                                                          */
/* -------------------------------------------------------------------------- */

/**
 * The four *hit* windows, in ms, as absolute error from a note's hit time.
 *
 * A `miss` is the fifth judgement and has no window: it is what is left when the
 * input falls outside `bad`, or when no input claims the note at all (`judgement.ts`
 * owns both). `perfect ≤ great ≤ good ≤ bad` is an invariant the tests assert for
 * every tier — a window set where `great` were narrower than `perfect` would make the
 * ladder meaningless.
 */
export type JudgementWindows = {
  readonly perfect: number;
  readonly great: number;
  readonly good: number;
  readonly bad: number;
};

/**
 * Per-difficulty windows.
 *
 * `Wireframe fact:` the five tier names are the wireframe's (`Perfect`, `Good`,
 * `Bad`, `Miss` in `01_gameplay_screen.json`, plus `Great` added so feedback is not
 * coarse — `types.ts` records that decision). The wireframe draws **no numbers**.
 *
 * `Tuning choice:` every millisecond below, including Expert's `35 / 75 / 110 / 160`.
 * Those are the plan's starting point, chosen to sit inside the clock's retirement
 * criterion with headroom rather than copied from a reference game (phase-3 plan,
 * open question 2 — still open, which is why this is the one edit the tuning pass
 * makes first).
 *
 * `Tuning choice:` the *scaling* to easier tiers. Each tier is wider than the next
 * harder one by a similar ratio (~1.25–1.35 at `perfect`, ~1.15–1.2 at `bad`), so
 * Easy's perfect window is twice Expert's and its bad window is about a third wider.
 * Phase 4 authors Easy charts against these; if Easy turns out not to be genuinely
 * easy that is this table, not the charts.
 */
export const JUDGEMENT_WINDOWS: Record<DifficultyId, JudgementWindows> = {
  easy: { perfect: 70, great: 125, good: 160, bad: 215 },
  normal: { perfect: 55, great: 105, good: 140, bad: 195 },
  hard: { perfect: 45, great: 90, good: 125, bad: 175 },
  expert: { perfect: 35, great: 75, good: 110, bad: 160 },
};

/** The windows for a tier — a named lookup so callers do not index the record by hand. */
export function judgementWindowsFor(difficulty: DifficultyId): JudgementWindows {
  return JUDGEMENT_WINDOWS[difficulty];
}

/* -------------------------------------------------------------------------- */
/* Note travel                                                                */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` the numerator of the note-speed formula — `16000 / noteSpeed`.
 *
 * The derivation is the plan's: `travelMs = 16000 / noteSpeed` clamped to
 * 400–4000 ms, so the default 11.0 gives 16000 / 11 = 1454.5 ms. The number itself
 * is a feel choice: it sets how long a note is visible before its hit time, and
 * therefore how many notes are on screen at a given chart density.
 */
export const TRAVEL_BASE_MS = 16000;

/**
 * `Tuning choice:` the clamp on `travelMs`.
 *
 * Both ends exist to keep a slider from producing an unplayable screen rather than
 * because 400 or 4000 is right: at 400 ms a note crosses the lane in under half a
 * second, at 4000 ms up to four bars of notes are visible at 168 BPM. Phase 5 owns
 * the slider's range (phase-3 plan, open question 1); this clamp is the backstop if
 * that range is never decided.
 */
export const TRAVEL_MIN_MS = 400;
export const TRAVEL_MAX_MS = 4000;

/**
 * `Wireframe fact:` the note-speed setting's default is 11.0 and its steps are 0.1
 * (`project-description.md` §3.5, "Note Speed ±0.1").
 *
 * `Tuning choice:` nothing else about the scale. 11.0 is the number the settings row
 * shows; what it *means* is entirely `travelMsFor`.
 */
export const NOTE_SPEED_DEFAULT = 11;

/** `travelMs = clamp(TRAVEL_BASE_MS / noteSpeed, 400, 4000)` — the milestone's formula. */
export function travelMsFor(noteSpeed: number): number {
  return clamp(TRAVEL_BASE_MS / noteSpeed, TRAVEL_MIN_MS, TRAVEL_MAX_MS);
}

/* -------------------------------------------------------------------------- */
/* Hit radii                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` the touch radius around a lane's corner target, in **design px** — and,
 * since phase 4's milestone 4, the radius of the ring the renderer draws for it.
 *
 * The two were deliberately apart until milestone 4: 14 design px was a probe marker a player
 * aimed at (≈5.2 pt at the measured 0.370 stage scale) while the touch area was 80, a 5.7×
 * mismatch that made the visible thing a lie about where a hit landed. Phase 4's decision 4
 * collapses them: `geometry.ts#targetRingRadius(type)` returns `hitRadiusPxFor(type)`, and
 * `Playfield.tsx` draws with it, so **the ring you see is the area that claims the note**. This
 * file stays the one place the number lives; the geometry side derives rather than copies.
 *
 * 80 design px is ≈30 pt of radius at that scale — about the size of a comfortable button, and
 * small enough that two corner targets (adjacent targets are at least 574 px apart at the
 * reference width and 728 px apart on a measured phone) can never both be inside one radius.
 *
 * Milestone 9 tunes this. `judgement.test.ts` pins the relationships that matter: the drawn
 * corner ring *is* this radius, the drawn break rim *is* `BREAK_RADIUS_DESIGN_PX`, and
 * `break + corner` stays under the corner-to-centre distance so the two touch areas cannot
 * overlap.
 */
export const HIT_RADIUS_DESIGN_PX = 80;

/**
 * `Tuning choice:` the touch radius around `PLAYFIELD_CENTRE` for a break note.
 *
 * Wider than a lane target because the break is one target in the middle of the
 * playfield rather than four at the corners, and because the wireframe draws it as
 * the largest object on the field. 170 design px is ≈66 pt of radius and comfortably
 * inside the 501 px corner-to-centre distance, so a break touch can never be inside a
 * lane's radius as well.
 */
export const BREAK_RADIUS_DESIGN_PX = 170;

/** The touch radius a note type accepts, in design px. */
export function hitRadiusPxFor(type: NoteType): number {
  return type === 'break' ? BREAK_RADIUS_DESIGN_PX : HIT_RADIUS_DESIGN_PX;
}

/* -------------------------------------------------------------------------- */
/* Gesture thresholds                                                         */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` how fast a flick's **inward** component must be, in design px per
 * second, measured along `−laneUnitOutward(note.geometry)` — i.e. back down the lane, toward
 * the playfield's centre, which is the direction the flick note's arrow points.
 *
 * A note travels ~363 px/s along its lane at the default `travelMs` and 11.0, so 900
 * is roughly 2.5× the note's own speed: a deliberate inward swipe, not the drift of
 * a finger resting on the target. High enough that the gesture cannot be satisfied by
 * the note's motion, low enough to be a flick rather than a throw.
 */
export const FLICK_MIN_SPEED_PX_PER_S = 900;

/**
 * `Tuning choice:` how much of an arc's chord the finger must actually *traverse*, for the drag to
 * count as **real travel** — and how long it must take, and how far it may wobble.
 *
 * Measured along the arc's **chord**: the unit vector from the start lane's hit target to the end
 * lane's (`judgement.ts#chordAxis`), because a lane change travels across the playfield rather than
 * down a lane. Chasing the drawn curve is deliberately *not* required (§4.2: "endpoints plus real
 * travel is the rule"), so the chord is the whole test.
 *
 * # Why a fraction of the chord, and not a speed
 *
 * This replaces `LANE_CHANGE_MIN_SPEED_PX_PER_S = 250`, a floor on the finger's speed **over the last
 * 120 ms**. That rule was sized for a flick — a gesture whose point is to be fast — and applied to a
 * drag that is meant to be *drawn*: a player tracing an arc spends its whole authored duration going
 * from one target to the other.
 *
 * Measured over every arc the shipped charts author (40 of them, chords 266 and 519 px): the natural
 * trace speed, `chord / duration`, is **155–257 px/s**, and **23 of the 40 fall below the 250 floor**
 * — every 266 px chord longer than about 1064 ms. So a finger tracing the arc evenly and releasing
 * dead on the end target was rejected as `no-travel`, while a late flick through the last 200 ms
 * passed. The rule rewarded the opposite of the picture the arc draws.
 *
 * 0.5 asks for half the chord: unambiguously a traversal, and clear of the measured floor by a wide
 * margin. A press-and-release in one place moves 0; a jitter in place nets out to ~0; a drag that
 * only starts near the end ring — the old rule's loophole — covers far less than half, which is the
 * flick this rule now refuses. It is measured from the **press point**, not from a fixed fraction of
 * the chord, so a player who presses slightly off-target still only has to cross half the distance
 * *they* were given.
 *
 * **Speed is not graded at all** since the sustain rework. This is a *distance* test, and the note
 * asks the player to make a crossing, so a slow honest trace and a late flick both pass it; the only
 * thing that separates their verdicts is `LANE_CHANGE_TAIL_TOLERANCE_MS`, which rewards finishing
 * near the authored end. Nothing here reads a clock.
 *
 * `LANE_CHANGE_MAX_BACKTRACK_PX` exists so a shaky drag is accepted while a jitter — an oscillator
 * whose net movement cancels — is not. `LANE_CHANGE_MIN_DURATION_MS` refuses a single-sample drag:
 * one `move` is not a trace.
 */
export const LANE_CHANGE_MIN_TRAVEL_FRACTION = 0.5;
export const LANE_CHANGE_MIN_DURATION_MS = 60;

/**
 * `Tuning choice:` how far a lane-change drag may move *backwards* along its chord between
 * two samples and still count as real travel.
 *
 * Exists so a shaky drag is accepted while a jitter — a finger oscillating in place — is
 * not: jitter cancels its own net movement, so it fails the speed test above, and this
 * tolerance stops a single noisy sample from failing a real drag.
 */
export const LANE_CHANGE_MAX_BACKTRACK_PX = 6;

/**
 * `Tuning choice:` how far back a *speed* is measured, in ms.
 *
 * A flick's speed is the along-lane displacement over this window rather than from the
 * moment the finger landed: a long press followed by a quick flick should read as the
 * flick, and measuring from the landing would divide the flick's distance by the whole
 * hold time and reject it. 120 ms is a few frames — long enough that one noisy sample
 * cannot manufacture 900 px/s, short enough that the flick itself dominates.
 */
export const GESTURE_SAMPLE_WINDOW_MS = 120;

/**
 * `Tuning choice:` how long a pointer's sample trail is kept, in ms.
 *
 * Plumbing rather than feel, but it lives here because it must satisfy two of the
 * values above: at least `GESTURE_SAMPLE_WINDOW_MS` (or a speed has no samples to
 * measure over) and well over `LANE_CHANGE_MIN_DURATION_MS` (or a lane-change drag cannot
 * be shown to be sustained). 250 ms is roughly four times the longest of those.
 */
export const GESTURE_TRAIL_MS = 250;

/* -------------------------------------------------------------------------- */
/* Timing tolerance                                                           */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` how long past a note's Bad window the session waits before
 * auto-missing it.
 *
 * The milestone's reason, which is phase-3 plan risk 4: a touch carries a native
 * timestamp of *when it happened*, but the JS handler that delivers it can run late,
 * and `advanceTo` can therefore reach a note's expiry before the late input arrives.
 * The grace makes the input win that race: a touch timestamped inside
 * `bad + MISS_GRACE_MS` still claims the note (and is judged `miss` if it is outside
 * the Bad window) rather than finding the note already gone.
 *
 * # Why 120 and not 40 — the overload fix
 *
 * 40 was "a frame at 24 fps plus a JS-thread hiccup", chosen against phase 1's 32.6 ms
 * status cadence. That budget is too small for the case players actually report: when the
 * JS thread stalls for 60–80 ms (the overload the flakiness work started from), the tick
 * jumps, every note whose window closed inside the gap expires in that one call, and the
 * player's tap — delivered on the next turn, a frame plus handler latency later — finds
 * nothing to claim. The tap was on time; the note was taken away first.
 *
 * So the grace covers the whole late-delivery path rather than one frame of it: an 80 ms
 * stalled frame plus ~30 ms of handler latency, with margin. `lateInputCount` in
 * `session.ts` counts exactly this failure and is the number that says whether 120 is
 * still enough — it stays the measurement this value is chosen from.
 *
 * **The verdict is unchanged.** A claim past `bad` is judged `miss` by `judgementFor`
 * either way; the grace decides *who* settles the note (the input rather than the
 * clock's tick) and never what tier it earns. It is not a widened judgement window, and
 * `judgementWindowsFor` is untouched.
 *
 * # Why this is a constant and not a per-frame deferral
 *
 * The obvious refinement — defer expiry only on frames that jumped — cannot be written
 * in this reducer. `advanceTo` must be a function of song time and not of how the caller
 * chunks it (`session.test.ts`'s "a doubled frame and two single frames reach the same
 * state"), because combo and score would otherwise depend on the frame rate, and a
 * deferral keyed on the gap either never fires (`gap < min(gap, CAP)` is false for every
 * gap) or, written the other way, defers forever under a steady stream of ordinary
 * frames. A larger constant is the deterministic form of the same promise: it buys the
 * late input its turn without making the outcome depend on frame pacing.
 */
export const MISS_GRACE_MS = 120;

/**
 * `Tuning choice:` how close to a hold's tail a release may be and still score a Perfect — and how
 * briefly a hold must be held before an early release counts as an *early release* rather than a
 * drop-out.
 *
 * Since the sustain rework the rule is: kept to the tail (or released inside
 * `HOLD_TAIL_TOLERANCE_MS` of it) is a **Perfect**, whatever the press itself scored; released
 * earlier after a real sustain is one tier down; a tap on a hold is a Miss. The press's own tier
 * gates the note (a press past the Bad window never opens the hold) but does not grade it — a
 * player who held the note down for its whole length has done what a hold asks for.
 *
 * - `HOLD_TAIL_TOLERANCE_MS` is equal to Expert's Bad window (160 ms) rather than a
 *   separate feel number: "released inside the Bad window of the tail" is the phrase
 *   in the plan, and tying it to the window keeps it true on every tier.
 * - `HOLD_MIN_SUSTAIN_MS` splits "let go too soon" from "never held it". Below this,
 *   the player tapped a hold rather than dropping it, and the plan says a hold dropped
 *   entirely is a Miss.
 */
export const HOLD_TAIL_TOLERANCE_MS = 160;
export const HOLD_MIN_SUSTAIN_MS = 120;

/**
 * `Tuning choice:` how early a lane change's gesture may finish and still score a Perfect.
 *
 * The arc is judged like the hold, for the same reason: the note asks the player to *make* the
 * gesture, and a finger that crossed from the start pad to the end pad has made it. Timing only
 * ever moves the verdict *down* from Perfect here — there is no upper bound, so a finger that stays
 * on the end pad past the authored end (or a player who simply does not lift) is never punished.
 * That is the whole fix: the release's tier against the authored end used to make a correctly
 * drawn arc a Miss whenever the player held it longer than a flick.
 *
 * Equal to `HOLD_TAIL_TOLERANCE_MS` and to Expert's Bad window by the same argument — "finished
 * inside the Bad window of the end" is the phrase, so one number on every tier.
 */
export const LANE_CHANGE_TAIL_TOLERANCE_MS = 160;

/**
 * `Tuning choice:` how long past a lane change's authored end the clock waits before deciding an
 * arc whose finger is still down.
 *
 * `HOLD_TAIL_GRACE_MS`'s argument, one type over, and for the same race: an `up` carries the
 * instant it happened but is delivered by a JS handler that can run tens of milliseconds behind the
 * frame calling `advanceTo`. Deciding a still-open arc at its authored end with no grace would let
 * the clock settle a gesture the player was about to finish, and a release that arrived one frame
 * late would be graded against a decision already made. So the arc's tail is due at
 * `endTimeMs + LANE_CHANGE_TAIL_GRACE_MS`, exclusive, exactly as a hold's is.
 *
 * It can be a *grace* rather than a deadline because the verdict does not depend on when the
 * gesture ends, only on where the finger was — see `LANE_CHANGE_TAIL_TOLERANCE_MS`. The wait
 * therefore costs nothing and cannot be gamed: holding on past the end is a Perfect either way.
 */
export const LANE_CHANGE_TAIL_GRACE_MS = 120;

/**
 * `Tuning choice:` how long past a hold's tail the clock waits before resolving it as held.
 *
 * # The race, and why the clock must lose it
 *
 * The tail's auto-resolve reads "the pointer is still down at `endTimeMs`, so contact was kept" —
 * which is the *absence* of an `up`, not evidence of one. But an `up` carries the instant it
 * happened and is delivered later, by a JS handler that can run tens of milliseconds behind the
 * frame that calls `advanceTo`. Without a grace the frame wins: a hold released early, on time for
 * the player, is resolved as a Perfect one frame before its release arrives. That is a **Perfect
 * for a hold that was dropped**, which is the reported symptom — and it is the mirror image of the
 * race `MISS_GRACE_MS` exists to fix, on the other end of a note.
 *
 * So the tail is due at `endTimeMs + HOLD_TAIL_GRACE_MS`, exclusive, exactly as expiry is due at
 * `bad + MISS_GRACE_MS` exclusive. A late `up` then arrives first and `releaseAt` decides on its
 * own timestamp — the honest one — while a genuinely held finger still resolves, one grace later.
 *
 * # Why it is its own constant rather than `MISS_GRACE_MS`
 *
 * `MISS_GRACE_MS` is about *claims*: how late an input may be and still take an unjudged note away
 * from the clock. Overloading it here would make its comment ("the verdict is unchanged") false, and
 * would tie two independent budgets together — a future change to the claim grace would silently
 * change what a hold release can score. Same value, same reasoning, different argument: 120 ms
 * covers an 80 ms stalled frame plus ~30 ms of handler latency, which is the measured overload the
 * grace was sized against.
 *
 * # Why a constant and not a per-frame deferral
 *
 * `MISS_GRACE_MS`'s comment gives the argument in full: a deferral keyed on a frame's gap either
 * never fires or defers forever, and either way it makes the outcome depend on how the caller chunks
 * time — which `advanceTo`'s chunk-independence test forbids. A larger constant is the deterministic
 * form of the same promise.
 */
export const HOLD_TAIL_GRACE_MS = 120;

/* -------------------------------------------------------------------------- */
/* Scoring                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` the points a note is worth at a 1.0 combo multiplier, before the
 * break doubling.
 *
 * `Wireframe fact:` the wireframe shows a score of `1234000` on a 224-note chart, so
 * the *magnitude* is bounded loosely — the score is a seven-digit number, not a
 * percentage. These bases put a flawlessly played Neon Skyline Expert chart (199
 * notes, 3 of them breaks, scored by `noteScore`) at `2745000` before any tuning,
 * which is a seven-digit figure of the same order as that bound, and the tuning pass
 * owns the final figure.
 *
 * Integers, and `bad` is nonzero: the milestone's rule is that Bad breaks combo and
 * costs health, not that it scores nothing. A `miss` scores nothing.
 */
export const BASE_POINTS: Record<Judgement, number> = {
  perfect: 10000,
  great: 7000,
  good: 4000,
  bad: 1000,
  miss: 0,
};

/**
 * `Tuning choice:` the combo multiplier ladder, in integer tenths, as
 * `(minimum combo → multiplier)` pairs in ascending order.
 *
 * The whole ladder is invented — no document states a combo multiplier, only that one
 * exists ("Scoring — combo multiplier, break bonus, accuracy percentage",
 * `project-description.md` §"Supporting systems"). The shape is the deliberate part:
 * flat for the first ten notes so a new player's early notes are not worth less, then
 * three small steps and a last one at 100 for a long chain.
 *
 * Stored as tenths because the alternative is `× 1.1`, and `7000 * 1.1` is
 * `7700.000000000001`.
 */
export const COMBO_LADDER: readonly { readonly minCombo: number; readonly tenths: number }[] = [
  { minCombo: 0, tenths: 10 },
  { minCombo: 10, tenths: 11 },
  { minCombo: 25, tenths: 12 },
  { minCombo: 50, tenths: 13 },
  { minCombo: 100, tenths: 15 },
];

/**
 * `Tuning choice:` the break multiplier, in integer tenths — a break note scores
 * double.
 *
 * `Wireframe fact:` a break is scored differently at all. `project-description.md`
 * §"Supporting systems" names a "break bonus", and `01_gameplay_screen.json` draws the
 * break target as its own central object. The factor of two is this phase's choice.
 */
export const BREAK_MULTIPLIER_TENTHS = 20;

/**
 * `Tuning choice:` how much of a Perfect each tier is worth when computing accuracy,
 * in integer tenths.
 *
 * `Wireframe fact:` accuracy is computed from the judgement counts and shown on the
 * Results card (`02_results_screen.json`: `Perfect 152, Good 27, Bad 15, Miss 30`)
 * beside a grade. The weighting itself is not in any document — the wireframe gives
 * counts and a letter, never a formula — so `10 / 7 / 4 / 1` is this phase's choice:
 * a Great costs 30 % of a note's accuracy, a Good 60 %, a Bad 90 %, a Miss all of it.
 * `scoring.test.ts` pins the arithmetic and `types.ts` records that `accuracy` is
 * `0–1` for display.
 */
export const ACCURACY_WEIGHT_TENTHS: Record<Judgement, number> = {
  perfect: 10,
  great: 7,
  good: 4,
  bad: 1,
  miss: 0,
};

/**
 * `Wireframe fact:` the seven grade letters and their order, `SS ≥ S ≥ A ≥ B ≥ C ≥ D
 * ≥ F`, drawn on the Results card (`02_results_screen.json`: `GRADE A`).
 *
 * `Tuning choice:` every threshold below them — and, since phase 10, the **floor** as
 * well. `D` sits at 0, so any record with at least one judged note grades at least `D`
 * and **`F` means one thing only: the run failed.** That is the semantic `gradeFor` has
 * always given the letter on its first line (`if (failed) return 'F'`), made true from
 * the bottom of the ladder too. A player who finished the song cannot be shown the
 * failure letter, because there is no rung below `D` left to fall through.
 *
 * # The anchor: the wireframe's own results card
 *
 * `wireframe_notes_and_annotations.md` records the Results screen's visible copy as
 * `Perfect 152`, `Good 27`, `Bad 15`, `Miss 30`, `GRADE A`. Under
 * `ACCURACY_WEIGHT_TENTHS` those counts are **73.35 %**, and under the previous ladder
 * (`SS 995, S 970, A 940, B 900, C 850, D 700`) they graded **`D`** — the design record's
 * own example of an `A` was scored as a near-failure. That is the calibration datum this
 * table is now chosen against, and it cannot be met by moving the weights instead: a Miss
 * is 30 of those 224 notes, and reaching a conventional `94 %` would require a Miss to be
 * worth ~55 % of a note, which makes missing nearly free and the tier meaningless. So the
 * **ladder** moved, toward what its author evidently expected.
 *
 * # What moved, and what deliberately did not
 *
 * The old ladder was `995 / 970 / 940 / 900 / 850 / 700`; the new one is
 * `995 / 920 / 720 / 550 / 350 / 0`. `SS` is **unchanged**: the top of the scale already
 * behaved (all-Perfect is `SS`, one Miss in 199 is `S`) and it is the rung `stampFor`'s
 * `allPerfect` badge rides on, so moving it would make the hardest badge cheaper for no
 * calibration reason. The change is concentrated in the middle and bottom, which is where
 * the measured defect was: `C` (85–90 %) and `D` (70–85 %) were dead bands in practice,
 * and **every** rung from 0–70 % was `F`. A full-combo run with no Miss and no Bad — every
 * note Great or better — graded `D`; it now grades `B`.
 *
 * In integer **tenths of a percent**, for the boundary comparison documented in the
 * file header. `F` is the absence of a threshold: nothing at or below `D`'s 0 can match it,
 * so a caller asks `gradeFor` rather than looking one up, and a zero-note record is the one
 * input that still answers `F` (see that function).
 */
export const GRADE_THRESHOLDS_TENTHS: readonly {
  readonly grade: 'SS' | 'S' | 'A' | 'B' | 'C' | 'D';
  readonly minTenths: number;
}[] = [
  { grade: 'SS', minTenths: 995 },
  { grade: 'S', minTenths: 920 },
  { grade: 'A', minTenths: 720 },
  { grade: 'B', minTenths: 550 },
  { grade: 'C', minTenths: 350 },
  { grade: 'D', minTenths: 0 },
];

/* -------------------------------------------------------------------------- */
/* Health                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * `Wireframe fact:` the health bar's *behaviour* — "drops on Miss/Bad, rises on hits;
 * depletion ends the song" (`project-description.md` §"Supporting systems"), drawn at
 * `{38,83,24,4}` in `01_gameplay_screen.json`, and a failed run routes to Results
 * (`wireframe_notes_and_annotations.md`: "Gameplay → Results when the song ends or
 * health is depleted").
 *
 * `Tuning choice:` the per-judgement deltas and the 0–100 scale. The milestone's
 * numbers, unchanged: `miss −8`, `bad −4`, `good +0.5`, `great +1`, `perfect +1.5`.
 * They make a run die after thirteen consecutive misses from full and take about a
 * hundred plain hits to refill from empty, which is the pace a 50-second song wants:
 * one bad section is survivable, a whole verse of misses is not.
 *
 * Fractions are exact in binary (`0.5`, `1.5`), so the cap and floor are exact too —
 * which is what makes "thirteen misses from 100 reach exactly 0" a test rather than an
 * approximation.
 */
export const HEALTH_DELTA: Record<Judgement, number> = {
  perfect: 1.5,
  great: 1,
  good: 0.5,
  bad: -4,
  miss: -8,
};

/** `Tuning choice:` the bar's range. 0 is death, 100 is full. */
export const HEALTH_MIN = 0;
export const HEALTH_MAX = 100;
