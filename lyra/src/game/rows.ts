/**
 * Rows: how many lanes are live at a given instant, and what happens to the rest — the
 * row-count model behind the up/down slide.
 *
 * # The rule this file exists to implement, quoted
 *
 * > For up/down slides, players will quickly swipe up/down across the rows. This will change
 * > the number of rows there are. If a player misses this, the game will compress the notes
 * > down to whatever lanes are available. For example, if a player was supposed to go from
 * > two to three lanes and misses that swipe, all notes that would've been in the new lane
 * > will go to the middle lane. This is to maintain consistency across plays (i.e., if two
 * > players miss the same up slide, they should have the same chart to play, rather than
 * > having them be randomly generated and giving someone an easier chart).
 *
 * Two obligations fall out of that paragraph, and they are the whole of this module:
 *
 * 1. **A row count is a property of time**, authored in the chart and reproducible from it.
 * 2. **Compression is a pure, total function** of `(authored lane, available lanes)` with no
 *    randomness anywhere — which is what makes "two players who miss the same slide get the
 *    same chart" true by construction rather than by agreement.
 *
 * # What a "row" is here
 *
 * The playfield is six radial lanes, not a table, so "row" is read as **the number of live
 * lanes** and a row index is an index into `LANE_ORDER`. The live set at `count` is a
 * **prefix** of `LANE_ORDER`, and the prefix order is the identity — local lane `i` *is*
 * canonical `LaneIndex` `i`, at every row count:
 *
 * ```
 * 2 rows  upperLeft upperRight                                    (the two upper corners)
 * 3 rows  upperLeft upperRight lowerLeft
 * 4 rows  upperLeft upperRight lowerLeft lowerRight               (the wireframe's four corners)
 * 5 rows  … plus left
 * 6 rows  … plus right                                            (the full phase-4 layout)
 * ```
 *
 * That choice is load-bearing and it is why this file is short:
 *
 * - **Every phase-4 chart keeps its meaning, bit for bit.** A chart with no `rows` timeline is
 *   a six-row chart, `compressLane(lane, 6) === lane`, and each note resolves onto exactly the
 *   lane geometry it always did. The six-lane layout's pinned numbers and its 116-note chart
 *   are untouched by this feature.
 * - **A row count is a prefix, so growing rows only ever *adds* lanes.** No existing note moves
 *   when a swipe succeeds; only notes in lanes that did not exist get folded.
 * - **Four rows are the four corner lanes** — the wireframe's own four, and the only symmetric
 *   four — so the common case is also the one the art was drawn for. Three and five rows are
 *   one short of a mirror pair, which no prefix ordering of six can avoid; the choice is
 *   recorded here rather than left implicit.
 *
 * A chart authors `lane` in the **local** index space of the row count at that note's time
 * (`0 … rowCountAt(rows, timeMs) − 1`), which `chart.ts` validates. Since local is canonical,
 * that validation is an ordinary range check against a number derived from the timeline — and
 * occupancy carries across a row change with no recomputation, which is what lets the chart
 * generator's `freeAt` array keep its meaning when the count moves.
 *
 * # Compression, and why it is the *whole* of the fallback
 *
 * A missed slide is not a failure state and it is not a re-generation. The player stays at the
 * row count they already had, and the chart's lanes are folded into it. Lanes that still exist
 * keep their index; every lane that does not **folds onto the middle of the ones that do**:
 *
 * ```
 * compressLane(lane, available) = lane < available ? lane : middleLaneOf(available)
 * ```
 *
 * For the paragraph's own example — authored three, available two, a note in the new third
 * lane — `compressLane(2, 2) = middleLaneOf(2) = 0`, the middle of the two lanes the player
 * has. With three available the middle is 1, and so on.
 *
 * Two consequences worth stating, because they are choices rather than arithmetic:
 *
 * - **The fold is idempotent.** `compressLane(compressLane(l, n), n) === compressLane(l, n)`,
 *   so applying a variant twice — a re-resolve, a frame replayed, a restarted run — cannot move
 *   a note again.
 * - **The fold can stack notes in one lane.** Two notes 1428 ms apart in different lanes can
 *   end up 200 ms apart in the middle one. That is the documented penalty of missing a slide:
 *   the quote asks for a *consistent* chart, not an *easy* one. The generator asserts the
 *   same-lane gap on authored lanes only; a compressed variant is deliberately not required to
 *   satisfy it.
 *
 * # Determinism, stated as a property of the data
 *
 * The session records the player's **row history** — the counts they actually had, by time —
 * and never records a change they missed. So the history is a function of the chart and the set
 * of changes claimed, and nothing else: no frame timing, no gesture speed, no random source.
 * Two players who miss the same changes have byte-identical histories, therefore byte-identical
 * resolved notes. `notesForRowHistory` is the one function that turns a history into notes, so
 * "same chart" is one call and not a claim about three modules agreeing.
 *
 * # Pure, and Node-loadable
 *
 * The imports are `LANE_ORDER` and `hitTargetCentre` from `./geometry` (both pure), the note
 * vocabulary from `./types` (types only, plus the `NoteType` re-export it makes), and
 * `measureMotion`/`PointerTrail` from `./judgement`. None of those reaches React, React Native
 * or the asset registry, so `rows.test.ts` runs under `node --test` like every other engine
 * test.
 */

import { LANE_ORDER, hitTargetCentre, type Lane, type LaneIndex, type Point } from './geometry';
import { measureMotion, type PointerTrail } from './judgement';
import type { NoteInstance, NoteType, SlideDir } from './types';

/* -------------------------------------------------------------------------- */
/* The model                                                                  */
/* -------------------------------------------------------------------------- */

/** The fewest live lanes the game can be in. Below two there is no lane to fold onto. */
export const ROW_COUNT_MIN = 2;

/**
 * The most live lanes the game can be in — **the whole layout**.
 *
 * Equal to `LANE_ORDER.length` by the assertion at the foot of this file rather than by hope: a
 * seventh lane appearing in `geometry.ts` would otherwise leave a chart unable to reach it, with
 * no error anywhere.
 */
export const ROW_COUNT_MAX = 6;

/** The row count an empty timeline means: every lane, which is the phase-4 behaviour. */
export const ROW_COUNT_DEFAULT = ROW_COUNT_MAX;

/** Every row count the game supports, ascending. */
export const ROW_COUNTS: readonly number[] = Array.from(
  { length: ROW_COUNT_MAX - ROW_COUNT_MIN + 1 },
  (_, offset) => ROW_COUNT_MIN + offset,
);

/** One row change: an instant and how many lanes are live from it — the chart's, or the player's. */
export type RowChange = {
  /** Song time the count applies from, ms. */
  timeMs: number;
  /** Lanes live from `timeMs` on, `ROW_COUNT_MIN … ROW_COUNT_MAX`. */
  count: number;
};

/** Whether `value` is a row count the game supports. */
export function isRowCount(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isInteger(value) && value >= ROW_COUNT_MIN && value <= ROW_COUNT_MAX
  );
}

/**
 * The row count in effect at `timeMs` in a timeline — a chart's *intent*, or a player's history.
 *
 * The last change at or before `timeMs` wins, and the first change's count applies before it.
 * `chart.ts` requires a non-empty timeline to start at `timeMs: 0`, so for an authored timeline
 * this is simply "the last change at or before `timeMs`"; the same function serves a player's
 * history, which `session.start` also seeds at 0.
 *
 * An **empty** timeline is not an error and not `0`: it means the default count, so a chart with
 * no `rows` is exactly the phase-4 behaviour and every existing caller stays correct.
 */
export function rowCountAt(rows: readonly RowChange[], timeMs: number): number {
  if (rows.length === 0) return ROW_COUNT_DEFAULT;

  let count = rows[0].count;
  for (const change of rows) {
    if (change.timeMs > timeMs) break;
    count = change.count;
  }
  return count;
}

/** The live lane indices at `count` — a prefix of `LANE_ORDER`, which is why local is canonical. */
export function activeLaneIndices(count: number): readonly LaneIndex[] {
  return LANE_ORDER.slice(0, clampedCount(count)).map((_, index) => index as LaneIndex);
}

/**
 * The middle live lane at `count`, as a lane index.
 *
 * `floor((count − 1) / 2)`: 2 → 0, 3 → 1, 4 → 1, 5 → 2, 6 → 2. An even count has two middle
 * lanes and this picks the lower one — the quote does not say which, and the higher one would be
 * equally arbitrary, so the choice is stated here once rather than left to a caller's rounding.
 */
export function middleLaneOf(count: number): number {
  return Math.floor((clampedCount(count) - 1) / 2);
}

/**
 * Fold an authored lane into the lanes the player actually has — **the documented compression,
 * and the only one in the codebase**.
 *
 * Surplus lanes collapse onto `middleLaneOf(available)`; lanes that still exist keep their
 * index. Pure, total (any integer in, a valid lane index out) and idempotent, which is what
 * makes it safe to apply in the resolver, the session and the renderer.
 *
 * The negative branch is the one defensive case: a hand-built chart that skipped `parseChart`
 * could carry `lane: -1`, and a negative index would otherwise answer `LANE_ORDER[-1]`'s
 * `undefined` and resolve onto nothing. Answering 0 here says so rather than leaving it to a
 * fallback two modules away.
 */
export function compressLane(authoredLane: number, available: number): number {
  if (!Number.isFinite(authoredLane) || authoredLane < 0) return 0;
  const live = clampedCount(available);
  const whole = Math.floor(authoredLane);
  return whole < live ? whole : middleLaneOf(live);
}

/**
 * The lane a note is actually played on: its authored lane, folded into the count the player had
 * at that note's own instant.
 *
 * This is the single line that makes "compress the notes down to whatever lanes are available" a
 * property of the note rather than of the frame that happens to be drawing:
 *
 * ```
 * effectiveLane(note, history) = compressLane(note.lane, rowCountAt(history, note.timeMs))
 * ```
 */
export function effectiveLane(authoredLane: number, history: readonly RowChange[], timeMs: number): number {
  return compressLane(authoredLane, rowCountAt(history, timeMs));
}

/** Clamp a count into the supported range — the one arithmetic every accessor above needs. */
function clampedCount(count: number): number {
  if (!Number.isFinite(count)) return ROW_COUNT_DEFAULT;
  const whole = Math.round(count);
  if (whole < ROW_COUNT_MIN) return ROW_COUNT_MIN;
  if (whole > ROW_COUNT_MAX) return ROW_COUNT_MAX;
  return whole;
}

/* -------------------------------------------------------------------------- */
/* Resolving a history into notes                                             */
/* -------------------------------------------------------------------------- */

/**
 * What `notesForRowHistory` needs from a note: its identity, its time, and its **authored** lane.
 *
 * `NoteInstance` is assignable to this, which is what lets the session re-lane its own note list
 * without a conversion step, and what keeps the resolver from having to build geometry before it
 * knows which lanes the notes will use.
 */
export type RelaneableNote = {
  readonly index: number;
  readonly timeMs: number;
  readonly endTimeMs?: number;
  /** The **authored** lane, in the local space of the chart's count at this note's time. */
  readonly lane: LaneIndex;
  readonly type: NoteType;
  readonly slideDir?: SlideDir;
};

/**
 * Resolve a note list against a row history — the one function that turns a history into the
 * notes a run draws and judges.
 *
 * Every note keeps its authored `lane` (so a judgement can report what the chart asked for) and
 * gains the **effective** geometry and target: the lane at `compressLane(lane, count at this
 * note's time)`, from `lanes`. A `break` note is aimed at `centre` and never travels a lane —
 * that is the format's documented wart, and folding it would be meaningless.
 *
 * Pure, total and **idempotent**: the input already being a `NoteInstance[]` is fine, because
 * every field this writes is overwritten from scratch. That is what lets `song.ts` (once) and
 * `session.ts` (on each row change) share one spelling.
 *
 * `lanes` is the run's own lane table — `layout.lanes` — so a device-width canvas resolves
 * targets on the corners that are actually drawn. `centre` is `layout.centre`, the break's aim.
 */
export function notesForRowHistory(
  notes: readonly RelaneableNote[],
  history: readonly RowChange[],
  lanes: readonly Lane[],
  centre: Point,
): NoteInstance[] {
  return notes.map(note => {
    const lane = lanes[compressLane(note.lane, rowCountAt(history, note.timeMs))];

    /*
     * `?? lanes[0]` is the same guard `song.ts#laneGeometryFor` carries, for the same reason: a
     * note whose lane is outside the layout must not crash the renderer. `parseChart` derives
     * its range from the layout, so this is unreachable for a validated chart.
     */
    const geometry = lane ?? lanes[0];

    const resolved: NoteInstance = {
      index: note.index,
      timeMs: note.timeMs,
      lane: note.lane,
      type: note.type,
      geometry,
      // Hoisted so the hot path does no geometry: the judge tests a touch against `target`, and
      // the renderer reads `geometry`. Both come from the same lane, so they cannot disagree.
      target: note.type === 'break' ? centre : hitTargetCentre(geometry),
    };

    if (note.endTimeMs !== undefined) resolved.endTimeMs = note.endTimeMs;
    if (note.slideDir !== undefined) resolved.slideDir = note.slideDir;

    return resolved;
  });
}

/**
 * The chart change a swipe at `timeMs` would claim, or `null`.
 *
 * # Why the window is the gate, and why claiming is by index
 *
 * A row change is something the player *does*, so the only way "missed the slide" can mean
 * anything is if there is a bounded interval in which a swipe counts. That interval is
 * `[change.timeMs − ROW_SWIPE_WINDOW_MS, change.timeMs]` — it **leads** the change and closes on
 * it, so a claim is always made before the count takes effect. See `ROW_SWIPE_WINDOW_MS` for why a
 * trailing window would let a late claim re-lane notes the player had already played.
 *
 * # Why each claim adopts the change's own count
 *
 * A claim sets the player's count to `change.count` — not "one row from where they are". That is
 * the reading that keeps the quote's promise exactly: a player who *makes* the slide is in the
 * count the chart asked for, and a player who misses it stays where they were. It also means a
 * perfect run's row history **equals the chart's timeline**, so the notes a flawless player gets
 * are the authored chart, by construction rather than by a coincidence of arithmetic.
 *
 * # Determinism, which is the point of the whole feature
 *
 * The history entry a claim appends records the change's **authored instant**, not the instant the
 * finger landed. Two players who claim the same set of changes therefore hold identical histories
 * even if they swiped a few frames apart — and because the fold is a pure function of the history,
 * they hold identical note arrays. That is the quote's "two players who miss the same up slide
 * should have the same chart", stated as a property of the data.
 */
export type PendingRowChange = {
  /** Index into the chart timeline — the key a claim is recorded under. */
  readonly index: number;
  readonly change: RowChange;
  readonly direction: RowSwipeDirection;
};

/** The direction a change names: one row up, or one row down. */
export function directionOfChange(timeline: readonly RowChange[], index: number): RowSwipeDirection {
  const previous = timeline[index - 1];
  // A first change has no predecessor to move away from; `chart.ts` opens the timeline at the
  // player's starting count, so it is seeded rather than claimed and this answer is never acted on.
  if (previous === undefined) return 'up';
  return timeline[index].count > previous.count ? 'up' : 'down';
}

/**
 * The earliest unclaimed change whose window contains `timeMs`, or `null`.
 *
 * Index 0 is always considered claimed by the caller (the run opens *in* that count), which is
 * why `claimed` normally contains `0` — this function does not special-case it, so a caller that
 * wants to model "nothing claimed" can pass `[]` and get the opening change back.
 *
 * Several changes can be claimable at once when a chart steps a row less than a window apart; the
 * **earliest** unclaimed one wins, which is the one nearest to what the player was asked to do
 * first, and the choice is a total order rather than a lookup order.
 */
export function pendingRowChange(
  timeline: readonly RowChange[],
  claimed: readonly number[],
  timeMs: number,
): PendingRowChange | null {
  if (timeline.length === 0) return null;

  for (const [index, change] of timeline.entries()) {
    if (claimed.includes(index)) continue;
    // The window **leads** the change and closes on it: `[change − window, change]`.
    if (timeMs > change.timeMs) continue;
    if (timeMs < change.timeMs - ROW_SWIPE_WINDOW_MS) continue;
    return { index, change, direction: directionOfChange(timeline, index) };
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* The gesture                                                                */
/* -------------------------------------------------------------------------- */

/**
 * `Tuning choice:` how early the player may swipe to claim a charted row change, in ms — the
 * window runs `[change.timeMs − ROW_SWIPE_WINDOW_MS, change.timeMs]`.
 *
 * # Why the window *leads* the change rather than following it
 *
 * The change takes effect at its authored instant: from `change.timeMs` on, notes fold against the
 * new count. So a claim made **before** that instant is the only one that cannot rewrite history.
 * A claim made *after* it would append a history entry at the authored instant and therefore
 * re-lane notes the player had already seen and possibly already been judged on — a note would
 * jump lanes mid-flight, and a judgement already filed against the folded target would sit under a
 * different lane than the one drawn. Leading the window removes that class of bug by construction.
 *
 * It is also the honest shape of the mechanic: a row change is a movement you *anticipate* from the
 * music, not one you react to a frame after it has gone by. 700 ms is a shade under two beats at
 * 168 BPM (714 ms), so it is a bar-level cue rather than a twitch.
 */
export const ROW_SWIPE_WINDOW_MS = 700;

/**
 * `Tuning choice:` how fast a row swipe must run **vertically**, in design px per second, and how
 * far it must travel.
 *
 * Under the flick threshold (900 px/s), because a row swipe is a sweep rather than a snap, and
 * 140 px is more than a thumb's wobble at a target it just pressed. Both are measured on the
 * vertical axis only, and both must pass: a slow long drag and a fast twitch are equally not a
 * row swipe.
 */
export const ROW_SWIPE_MIN_SPEED_PX_PER_S = 700;
export const ROW_SWIPE_MIN_DISTANCE_PX = 140;

/**
 * `Tuning choice:` how much the vertical travel must dominate the horizontal for a swipe to be a
 * row change at all, as a ratio.
 *
 * This is the guard against stealing a **note** gesture. The four corner lanes run diagonally and
 * the two edge lanes run horizontally, so a slide or flick travels at up to 45° from vertical;
 * `2.0` means the vertical travel must be at least twice the horizontal, which no lane direction
 * except a near-vertical one can satisfy. Claiming a note is tried *first* regardless
 * (`session.input`), so this is the second line of defence rather than the first.
 */
export const ROW_SWIPE_AXIS_RATIO = 2;

/** Which way a row swipe goes: `up` adds rows, `down` removes them. */
export type RowSwipeDirection = 'up' | 'down';

/** The direction that grows the row count from `from` to `to`, or `null` for no change. */
export function directionFor(from: number, to: number): RowSwipeDirection | null {
  if (to > from) return 'up';
  if (to < from) return 'down';
  return null;
}

/**
 * Whether a pointer's trail is a row swipe, and which way — the recogniser, pure.
 *
 * Deliberately the *same* measurement `judgement.ts` uses for a flick (`measureMotion`), applied
 * to the vertical axis instead of a lane's outward axis. Reusing it rather than writing a second
 * speed measure is what keeps "fast enough" meaning one thing across both gesture families.
 *
 * Returns `null` for a missing or one-sample trail, a sweep not dominated by the vertical, a
 * sweep too slow, and a sweep too short — so a press that wobbles cannot change the row count.
 *
 * `sampleWindowMs` is an argument rather than an import because `tuning.ts` owns that value and
 * `session.ts` passes it, exactly as `claimNote` takes its own window.
 */
export function classifyRowSwipe(
  trail: PointerTrail | undefined,
  sampleWindowMs: number,
): RowSwipeDirection | null {
  if (!trail || trail.samples.length < 2) return null;

  const vertical: Point = { x: 0, y: 1 };
  const motion = measureMotion(trail, vertical, sampleWindowMs);

  if (Math.abs(motion.forwardSpeed) < ROW_SWIPE_MIN_SPEED_PX_PER_S) return null;
  if (Math.abs(motion.netForward) < ROW_SWIPE_MIN_DISTANCE_PX) return null;

  // The whole trail's horizontal travel, so a diagonal sweep is refused even when the *windowed*
  // vertical speed happens to be high.
  const samples = trail.samples;
  const first = samples[0];
  const latest = samples[samples.length - 1];
  if (Math.abs(latest.point.y - first.point.y) < ROW_SWIPE_AXIS_RATIO * Math.abs(latest.point.x - first.point.x)) {
    return null;
  }

  // Design-px y grows downward, so a swipe **up** the screen is a negative forward displacement.
  return motion.netForward < 0 ? 'up' : 'down';
}

/* -------------------------------------------------------------------------- */
/* The one invariant this file's arithmetic rests on                          */
/* -------------------------------------------------------------------------- */

/**
 * `ROW_COUNT_MAX` is the whole layout, and the live set is a prefix of it.
 *
 * A runtime assertion at module load rather than only a test, because every accessor above
 * indexes `LANE_ORDER` by a count and a seventh lane would silently be unreachable by any chart.
 * A lane added to `geometry.ts` lands here as a named failure before it can be authored against.
 */
if (ROW_COUNT_MAX !== LANE_ORDER.length) {
  throw new Error(
    `[rows] ROW_COUNT_MAX is ${ROW_COUNT_MAX} but LANE_ORDER has ${LANE_ORDER.length} lanes. ` +
      'A chart can only reach a lane it can count to — fix them together.',
  );
}
