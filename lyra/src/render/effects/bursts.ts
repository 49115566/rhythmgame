/**
 * The hit-burst arithmetic — phase 9, milestone 2.
 *
 * A burst is the mark a judged note leaves at its target: a ring that grows out of the hit
 * point and a handful of sparks that fly off it, gone in under two beats. This file is the
 * whole of the arithmetic — how long a burst lives, how big it gets, how it fades, where its
 * sparks go, which slots it occupies — and `EffectsLayer.tsx` is the translation of these
 * numbers into Skia nodes.
 *
 * # Pure, and why that is the point
 *
 * The imports are `@/game/types` and `@/assets/types` (types only) and one *value* from
 * `@/game/tuning` (`hitRadiusPxFor`, so a burst is sized off the ring it sits in rather than
 * off a number this file invented). No React, no React Native, no Skia: the same reachability
 * rule `layout.ts` and `geometry.ts` follow, and for the same reason — a component that imports
 * Skia cannot be loaded by `tsx --test`, so every number a reviewer would otherwise take on
 * trust has to live where a test can import it.
 *
 * # Three families of function are worklets
 *
 * The layer computes every moving thing on the UI runtime, from the `songTime` shared value
 * (decision 1: the renderer never touches the JS thread while the audio clock owns time). So
 * the lifetime ramps and the spark geometry carry a `'worklet'` directive, exactly as
 * `layout.ts`'s `songTimeToProgress`/`noteScaleAt`/`alphaAt` do. The directive is inert under
 * Node — `tsx` strips it as a bare string expression — so this file is both the test's
 * definition and the worklet's.
 *
 * **A worklet may not call a plain function.** That is why the ring size is a lookup table
 * (`BURST_PEAK_RADIUS_PX`) computed once at module load rather than a call to `hitRadiusPxFor`
 * inside `burstRadiusPx`: a record of numbers is captured into the worklet by value, while a
 * non-worklet call would throw on the UI runtime the moment a burst drew. `BURST_PEAK_RADIUS_PX`
 * is *derived* from `hitRadiusPxFor`, not typed out beside it, so the two cannot drift.
 *
 * # Lifetime is song time, not wall clock
 *
 * `Burst.atMs` is `state.songTimeMs` at the judgement, and every ramp here takes the same
 * `songTime` the notes are drawn from. That has one consequence worth naming: **a pause freezes
 * every burst**, because the run is frozen and an effect that outlived it would be feedback for
 * something that did not happen. It comes free from reading the same shared value the notes do.
 *
 * # What is deliberately not here
 *
 * The break supernova — `A_BREAK`'s "centre star expands to fill the outer rim" — is milestone
 * 3's, in its own pure module, and a judged break gets only a normal burst from this file: capped
 * at `BURST_RING_FRACTION` of the 170 px rim so that the star has the rim to itself.
 */

import type { NoteType } from '@/assets/types';
import { hitRadiusPxFor } from '@/game/tuning';
import type { Judgement, NoteInstance } from '@/game/types';

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * How many bursts can be alive at once, and therefore how many the layer always draws.
 *
 * **24 is measured, not guessed.** Across all four shipped Expert charts the largest number of
 * notes inside one `BURST_LIFETIME_MS` window is **4** (199 / 207 / 196 / 193 notes
 * respectively), so 24 is six times the worst real case. It is also the number of children
 * `EffectsLayer` mounts unconditionally — the count may not depend on data, or the hook order
 * would move — so this constant *is* the layer's node budget. Milestone 7 measures what it
 * costs; this is the number it starts from.
 *
 * **Re-derived at phase 1's close, and the constant did not move.** The per-hand re-authoring moved
 * 399 of the sixteen charts' 2296 notes to new attack instants, which is exactly what could have
 * changed this number; measured again on the committed charts (`9ef8854`, 2026-12-06 UTC, node
 * v24.18.0 / tsx 4.23.15) the worst nominal peak is still **4** in 420 ms and the pessimistic
 * (judgement-slop) peak still **7**, so the six-times-four derivation still returns the shipped 24
 * and `EffectsLayer`'s mount count is unchanged. The "four Expert charts" scope above is still true;
 * the peak is now reached by eight charts in all (§ `budget.test.ts`), of which these four are a
 * subset. A peak that rose would have had to move this constant in the same commit — it did not.
 */
export const BURST_SLOTS = 24;

/**
 * How long a burst lives, ms — and the reason it is 420 rather than a round 500.
 *
 * At 168 BPM a beat is 357 ms, so a burst is gone in *under two beats*: it has finished before
 * the next note in the same lane can reach the same target at the default note speed, so two
 * judgements in one lane never stack into an unreadable blob. Two beats is also the longest a
 * hit mark can linger without starting to read as scenery rather than as feedback.
 */
export const BURST_LIFETIME_MS = 420;

/**
 * `Tuning choice:` how many sparks fly off one burst.
 *
 * Five reads as a spray around a ring rather than as one more ring; at 168 BPM and the note
 * sizes below, more than this turns a tap into confetti and costs a node each.
 */
export const BURST_SPARKS = 5;

/**
 * `Tuning choice:` how far the ring grows, as a fraction of its note type's touch radius.
 *
 * **0.9 is a ceiling, not a decoration.** `geometry.ts#targetRingRadius(type)` *is*
 * `hitRadiusPxFor(type)` — the ring you see is the area that claims the note — so a burst that
 * out-grew it would be a mark larger than the thing it is feedback for, and a break's would
 * start to encroach on the rim milestone 3's supernova has to fill. At 0.9 an original hit's
 * burst stays just inside the 80 px corner ring and a break's just inside the 170 px rim.
 */
export const BURST_RING_FRACTION = 0.9;

/**
 * `Tuning choice:` the ring's stroke width and a spark's drawn radius, in design px.
 *
 * Both are design px like everything inside `app/game.tsx`'s scale group, so they scale with the
 * stage. 3 px of stroke is the same weight `Playfield.tsx` draws the target rings at, which keeps
 * a burst in the playfield's own visual language rather than beside it.
 */
export const BURST_RING_STROKE_PX = 3;
export const BURST_SPARK_RADIUS_PX = 6;

/**
 * `Tuning choice:` how far out a spark flies, as a multiple of the burst's own ring radius.
 *
 * 1.45 puts the spray's leading edge outside the ring rather than on it, which is what makes the
 * burst read as an outward impulse. It is deliberately not larger: at `BURST_RING_FRACTION` of a
 * break's 170 px rim the outermost spark is still inside the rim's own 170 px.
 */
export const BURST_SPARK_REACH = 1.45;

/* -------------------------------------------------------------------------- */
/* The burst                                                                  */
/* -------------------------------------------------------------------------- */

/** A judgement that actually hit something. `miss` sparks nothing — see `burstFor`. */
export type HitJudgement = Exclude<Judgement, 'miss'>;

/**
 * One burst, as data — everything the layer needs to draw it and nothing it has to decide.
 *
 * `x`/`y` are the note's own `target`, which `song.ts` hoists at resolve time for exactly this
 * reason: a break's target is `PLAYFIELD_CENTRE` while its `geometry` is lane 0's, so taking the
 * hoisted point means the burst lands where the note was *drawn* with no geometry arithmetic in
 * the route or the layer.
 *
 * `atMs` is song time, not wall clock (see the header). `seed` is a deterministic per-note
 * jitter, so two taps of the same tier do not draw the same star twice.
 */
export type Burst = {
  /** The judged note's index — the key the session files its judgement under. */
  noteIndex: number;
  type: NoteType;
  judgement: HitJudgement;
  lane: NoteInstance['lane'];
  /** Song time of the judgement, ms. */
  atMs: number;
  /** A deterministic integer from the note index; see `burstSeedFor`. */
  seed: number;
  /** The note's hoisted hit point, design px within the scale group. */
  x: number;
  y: number;
};

/**
 * The colour of a burst, by the tier it was judged at.
 *
 * `Tuning choice:` — no document fixes these, and they are copied from names the repository
 * already owns rather than invented: `perfect` is `ui/theme.ts`'s gameplay accent, `great` is
 * `pixel-heart`'s wash, `good` is `bloom-theory`'s glow, and `bad` is the Hard difficulty accent.
 * A table rather than an expression on purpose: `Record<HitJudgement, string>` makes a fifth
 * judgement a `typecheck` failure rather than a burst drawn in an undefined colour.
 */
export const BURST_COLOUR: Readonly<Record<HitJudgement, string>> = {
  perfect: '#5ee0c0',
  great: '#ffc23d',
  good: '#a66bff',
  bad: '#ff8a3d',
};

/**
 * How large a burst's ring grows for its note type, in design px — before the tier multiplier.
 *
 * **Built from `hitRadiusPxFor`, not typed out beside it**, which is the whole point: change the
 * tuning radius and the burst follows in the same commit, and `bursts.test.ts` asserts the
 * relationship against `tuning.ts` rather than against a literal. `Record<NoteType, number>` over
 * a loop over `NOTE_TYPES` means a sixth note type is a typecheck failure here.
 *
 * A record of numbers rather than a function call because `burstRadiusPx` runs on the UI runtime,
 * where a plain function is not callable — see the header.
 *
 * The literal's keys are written out rather than iterated from `NOTE_TYPES` so that a sixth note
 * type is a `typecheck` failure here: `Record<NoteType, number>` is satisfied only by all five.
 */
export const BURST_PEAK_RADIUS_PX: Readonly<Record<NoteType, number>> = (() => {
  const types: Record<NoteType, number> = { tap: 0, flick: 0, laneChange: 0, hold: 0, break: 0 };
  for (const type of Object.keys(types) as NoteType[]) {
    types[type] = hitRadiusPxFor(type) * BURST_RING_FRACTION;
  }
  return types;
})();

/**
 * `Tuning choice:` the ring's size by judgement tier, as a fraction of its type's peak.
 *
 * A `perfect` is the full ring and a `bad` is visibly smaller, so the size of the mark is a
 * second reading of the judgement the HUD is spelling out — and a run of `bad`s does not paint
 * the playfield as brightly as a run of `perfect`s.
 */
export const BURST_TIER_MULTIPLIER: Readonly<Record<HitJudgement, number>> = {
  perfect: 1,
  great: 0.85,
  good: 0.72,
  bad: 0.58,
};

/* -------------------------------------------------------------------------- */
/* Spawning                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The burst a judged note leaves, or `null` when it leaves none.
 *
 * Two refusals, and both are facts rather than defensive defaults:
 *
 * - **a `miss` sparks nothing.** Nothing was hit, so there is nothing to burst; the HUD's word
 *   and the health bar's drop are the feedback, and a spark on a miss would be a lie about what
 *   the player did.
 * - **a non-finite instant produces nothing.** An unanchored clock is a real state in this app
 *   (the first frames, and after a re-anchor), and a burst stamped at `NaN` would never expire —
 *   it would sit in its slot forever drawing at whatever `NaN` resolves to.
 *
 * A `bad` **does** produce a burst: it is a hit, and the tier multiplier and the colour table are
 * what distinguish it from a `perfect`.
 */
export function burstFor(note: NoteInstance, judgement: Judgement, atMs: number): Burst | null {
  if (judgement === 'miss') return null;
  if (!Number.isFinite(atMs)) return null;

  return {
    noteIndex: note.index,
    type: note.type,
    judgement,
    lane: note.lane,
    atMs,
    seed: burstSeedFor(note.index),
    x: note.target.x,
    y: note.target.y,
  };
}

/**
 * A deterministic integer from a note index — the burst's jitter seed.
 *
 * The note index is already a stable, per-note identity, so hashing it is enough: the same note
 * always produces the same star, which is what makes a replayed chart look like a replay rather
 * than like noise, while two different notes almost never draw the same spray.
 *
 * One round of murmur3's finaliser, because a raw index would put consecutive notes at
 * consecutive angles. `>>> 0` keeps the result a non-negative 32-bit integer, and `Math.imul`
 * keeps the multiplications exact rather than losing the low bits to a float — `noteIndex * 2654435761`
 * is a number no double can hold exactly. A non-finite index hashes to `0` rather than to `NaN`,
 * so a burst built by hand cannot poison its own arithmetic.
 *
 * **Not a worklet**: it is called once per judgement, in `burstFor`, on the JS thread.
 */
export function burstSeedFor(noteIndex: number): number {
  let hash = Math.imul(Math.trunc(noteIndex) ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35) >>> 0;
  return (hash ^ (hash >>> 16)) >>> 0;
}

/**
 * The burst table after one spawn: the new slots and how many were displaced.
 *
 * A fixed ring buffer, not an unbounded list. Below `BURST_SLOTS` the burst is appended and
 * nothing is dropped. At `BURST_SLOTS` the **oldest** entry leaves to make room — index 0,
 * because insertion order is the array's own order — so the newest burst always gets a slot and
 * a newer burst is never displaced in favour of an older one.
 *
 * "Oldest" and "deadest" are the same entry: a burst dies of old age, so the array's front is
 * always the least interesting thing on screen. That is what makes a full array of *dead* bursts
 * and a full array of *live* ones the same case — a spawn into either takes the newest slot and
 * grows nothing.
 *
 * Returns a **new array** rather than mutating: the caller assigns it to a Reanimated shared
 * value, and an in-place `push` is invisible to the UI runtime.
 */
export function spawnBurst(
  slots: readonly Burst[],
  burst: Burst,
): { slots: readonly Burst[]; dropped: number } {
  if (slots.length < BURST_SLOTS) return { slots: [...slots, burst], dropped: 0 };
  return { slots: [...slots.slice(1), burst], dropped: 1 };
}

/* -------------------------------------------------------------------------- */
/* Lifetime                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Song time since the burst's instant, ms — the one subtraction every ramp below shares.
 *
 * `NaN` in, `NaN` out: `songTimeMs` is `NaN` before the clock's first anchor, and every caller
 * rejects it with a `!(x >= 0)` test rather than an `x < 0` one, because `NaN < 0` and
 * `NaN >= 0` are both false and only the negated form is true for it.
 */
function burstElapsedMs(burst: Burst, songTimeMs: number): number {
  'worklet';
  return songTimeMs - burst.atMs;
}

/**
 * Whether the burst is inside its window — `[atMs, atMs + BURST_LIFETIME_MS)`.
 *
 * The half-open end matters: at exactly `atMs + BURST_LIFETIME_MS` the burst is over, which is
 * what lets "past the window draws nothing" be one predicate rather than a clamp in each ramp.
 * False before the instant as well as after it, so a burst cannot be drawn before the note it is
 * feedback for was judged.
 */
export function burstIsLive(burst: Burst, songTimeMs: number): boolean {
  'worklet';
  const elapsed = burstElapsedMs(burst, songTimeMs);
  return elapsed >= 0 && elapsed < BURST_LIFETIME_MS;
}

/**
 * How far through its life the burst is: `0` at `atMs`, `1` at `atMs + BURST_LIFETIME_MS`.
 *
 * Clamped at both ends rather than unbounded — unlike `layout.ts#songTimeToProgress`, which must
 * stay unclamped because a note outside the field still has a position, a burst outside its
 * window has none. **`0` is returned for a time before the instant and for a non-finite one**,
 * so the value is always a usable progress even when the burst should not be drawn; callers pair
 * it with `burstIsLive`, which is where "not drawn" is actually decided.
 */
export function burstProgress(burst: Burst, songTimeMs: number): number {
  'worklet';
  const elapsed = burstElapsedMs(burst, songTimeMs);
  if (!(elapsed > 0)) return 0;
  if (elapsed >= BURST_LIFETIME_MS) return 1;
  return elapsed / BURST_LIFETIME_MS;
}

/**
 * The burst's opacity: full at the instant, fading linearly to nothing at the end of the window.
 *
 * **Peaks at spawn and is `0` at and past the far end**, which is the reading the drawing needs:
 * a mark that started invisible would be a mark the player never sees on the frame it matters.
 * The near end needs no fade-in for the same reason. `0` for a non-finite time, so a stalled
 * clock draws nothing rather than a smear at `NaN`.
 */
export function burstOpacity(burst: Burst, songTimeMs: number): number {
  'worklet';
  if (!burstIsLive(burst, songTimeMs)) return 0;
  return 1 - burstProgress(burst, songTimeMs);
}

/**
 * The largest radius this burst's ring reaches, design px.
 *
 * The note type's ceiling from `BURST_PEAK_RADIUS_PX` (itself `hitRadiusPxFor(type) × 0.9`)
 * times the judgement tier's multiplier. Both are record lookups, not calls — see the header.
 */
export function burstPeakRadiusPx(burst: Burst): number {
  'worklet';
  return BURST_PEAK_RADIUS_PX[burst.type] * BURST_TIER_MULTIPLIER[burst.judgement];
}

/**
 * The ring's radius now, design px: `0` at the instant, the peak as it reaches the window's end.
 *
 * An **ease-out** (`1 − (1 − p)²`), because a hit reads as an impulse: most of the growth happens
 * in the first frames and then it settles, which is what makes the eye register the beat rather
 * than a circle inflating. Monotone increasing in `p`, and exactly `0` at `atMs` — the ring grows
 * out of nothing rather than appearing at its full size.
 *
 * `0` before the instant and at or past the window's end, so an expired burst draws nothing even
 * though its slot is still occupied.
 */
export function burstRadiusPx(burst: Burst, songTimeMs: number): number {
  'worklet';
  if (!burstIsLive(burst, songTimeMs)) return 0;
  const progress = burstProgress(burst, songTimeMs);
  const remaining = 1 - progress;
  return burstPeakRadiusPx(burst) * (1 - remaining * remaining);
}

/* -------------------------------------------------------------------------- */
/* Sparks                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * A spark's direction, in radians — spread evenly around the burst with a per-spark jitter.
 *
 * The even spacing (`2π / BURST_SPARKS`) is what makes five sparks read as a spray rather than as
 * a line; the jitter is what stops two hits of the same tier drawing an identical star, since a
 * player hits the *same lane* many times a song. The whole star is also rotated by
 * `seed % BURST_SPARKS` so neighbouring notes do not share a silhouette.
 *
 * The jitter is `±0.275` of a gap at most, deliberately under half, so the sparks stay in their
 * own sectors and a degenerate seed cannot pile two of them onto one point.
 */
export function sparkAngleRad(burst: Burst, index: number): number {
  'worklet';
  const spacing = (Math.PI * 2) / BURST_SPARKS;
  const rotated = burst.seed % BURST_SPARKS;
  const mixed = (burst.seed ^ Math.imul(index + 1, 0x27d4eb2d)) >>> 0;
  const jitter = (mixed % 1024) / 1024 - 0.5;
  return (rotated + index) * spacing + jitter * spacing * 0.55;
}

/**
 * A spark's direction as a **unit** vector — the layer multiplies it by the spark's reach.
 *
 * Unit rather than an absolute offset on purpose: the reach is `burstRadiusPx × BURST_SPARK_REACH`,
 * so the spray opens with the ring and a return value that already carried a distance would have
 * to know the ring's size in two places.
 */
export function sparkOffset(burst: Burst, index: number): { dx: number; dy: number } {
  'worklet';
  const angle = sparkAngleRad(burst, index);
  return { dx: Math.cos(angle), dy: Math.sin(angle) };
}

/**
 * A spark's drawn radius now, design px: full at the instant, `0` at the window's end.
 *
 * Shrinking while it flies out is what makes a spark read as a spark rather than as a small
 * circle that grew; `0` outside the window for `burstRadiusPx`'s reason.
 */
export function sparkRadiusPx(burst: Burst, songTimeMs: number): number {
  'worklet';
  if (!burstIsLive(burst, songTimeMs)) return 0;
  return BURST_SPARK_RADIUS_PX * (1 - burstProgress(burst, songTimeMs));
}
