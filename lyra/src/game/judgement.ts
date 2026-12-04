/**
 * Judgement: how a note becomes a verdict — phase 3, milestone 4.
 *
 * Three separate jobs, kept separate because they are asked at different moments and
 * only the third one is about the note's time:
 *
 * 1. **`judgementFor`** — the verdict. `(noteTimeMs, inputTimeMs, windows)` →
 *    `Judgement`, by absolute error. Inclusive at every boundary.
 * 2. **`claimNote`** — input *targeting*. Which pending note, if any, this pointer
 *    sample claims. Nearest-first within the window, type rules per note type, and one
 *    claim per note ever.
 * 3. **`isExpired`** — auto-miss. A note nobody claimed becomes a `miss` once its
 *    window is past by `MISS_GRACE_MS`.
 * 4. **`laneChangeRelease`** — the arc's second half. A lane change is a press *and* a
 *    release (§4.2), and only the release earns a judgement: `claimNote` opens the note on
 *    the press, and this function grades the release against the note's **authored end**.
 *
 * # The grace, and why the input is allowed to arrive late
 *
 * Phase-3 plan risk 4: a touch carries a native timestamp of *when it happened*, but
 * the JS handler that delivers it can run tens of milliseconds later, so a frame can
 * call `advanceTo` after the note's window has closed and before the touch is
 * delivered. If expiry were `|Δ| > bad`, that frame would auto-miss a note the player
 * actually hit. So expiry is `|Δ| > bad + MISS_GRACE_MS`, and an input that claims the
 * note inside the grace window is judged normally — which for an input past `bad`
 * means `miss`, so a genuinely late input still scores nothing. The grace changes
 * *who decides* (the input, not the clock's tick) and never changes the verdict.
 *
 * # Nearest-first, and one claim per note
 *
 * Two notes can be in radius at once — the charts this build ships get as close as
 * 86 ms between consecutive note starts against a ±160 ms Bad window, so their windows overlap —
 * and a finger is a fat instrument at a 31 pt touch radius. So `claimNote` considers
 * every in-window candidate and takes the smallest `|Δ|`, which is the note the player
 * was aiming at rather than whichever happens to be first in the array. A note already
 * claimed is never returned again: the reducer removes it from `pending`, and this
 * function additionally refuses a note present in `claimed` — because "one judgement
 * per note" (decision 3) is a counting invariant, and a double claim would show up as
 * a Results card that does not add up.
 *
 * # Break notes are gated on the section, not just the radius
 *
 * `chart.ts` deliberately permits a break note outside `meta.breakSection` (it reports
 * rather than rejects). The judgement rule the milestone asks for lives here: a break
 * accepts a touch near `PLAYFIELD_CENTRE` **and** only while the song's time is inside
 * the break section. The session passes the section in, because this module already
 * takes song timing as arguments rather than importing the registry.
 */

import { laneUnitOutward, type Point } from './geometry';
import {
  FLICK_MIN_SPEED_PX_PER_S,
  GESTURE_SAMPLE_WINDOW_MS,
  LANE_CHANGE_MAX_BACKTRACK_PX,
  LANE_CHANGE_MIN_DURATION_MS,
  LANE_CHANGE_MIN_TRAVEL_FRACTION,
  MISS_GRACE_MS,
  hitRadiusPxFor,
  type JudgementWindows,
} from './tuning';
import type { Judgement, NoteInstance } from './types';

/* -------------------------------------------------------------------------- */
/* The verdict                                                                */
/* -------------------------------------------------------------------------- */

/**
 * The verdict for a note hit at `inputTimeMs`.
 *
 * The windows are inclusive and are checked best-first, so `|Δ| = perfect` is a
 * Perfect and `|Δ| = perfect + 1` is a Great. Outside `bad`, the verdict is `miss` —
 * this function answers for any two times, including an input after the note has
 * already expired, because the session's grace path deliberately lets such an input
 * claim the note and be judged here rather than by the clock.
 */
export function judgementFor(
  noteTimeMs: number,
  inputTimeMs: number,
  windows: JudgementWindows,
): Judgement {
  const error = Math.abs(inputTimeMs - noteTimeMs);
  if (error <= windows.perfect) return 'perfect';
  if (error <= windows.great) return 'great';
  if (error <= windows.good) return 'good';
  if (error <= windows.bad) return 'bad';
  return 'miss';
}

/**
 * Whether `inputTimeMs` is inside the note's claimable range: the Bad window, widened by
 * `graceMs`.
 *
 * The grace is part of the *claim*, not of the verdict: past `bad` the verdict is `miss`
 * either way, but the input still gets to decide it rather than the clock's expiry tick.
 * See the file header. `graceMs` defaults to 0 so the plain window rule is `isWithinWindow`
 * with no argument, and `claimNote` is the one caller that widens it.
 */
export function isWithinWindow(
  noteTimeMs: number,
  inputTimeMs: number,
  windows: JudgementWindows,
  graceMs = 0,
): boolean {
  return Math.abs(inputTimeMs - noteTimeMs) <= windows.bad + graceMs;
}

/* -------------------------------------------------------------------------- */
/* Expiry                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * When a note is past saving: its hit time plus the Bad window plus the grace.
 *
 * Exported so the session's `advanceTo` and the tests agree on the boundary rather
 * than each spelling `bad + grace`.
 */
export function expiryMsFor(noteTimeMs: number, windows: JudgementWindows, graceMs: number): number {
  return noteTimeMs + windows.bad + graceMs;
}

/**
 * Whether a note has expired at `songTimeMs` — the auto-miss trigger.
 *
 * Exclusive: a note is expired strictly *after* its expiry instant, because
 * `songTimeMs === expiryMs` is the last instant at which an input could still claim it.
 */
export function isExpired(
  note: NoteInstance,
  songTimeMs: number,
  windows: JudgementWindows,
  graceMs: number,
): boolean {
  return songTimeMs > expiryMsFor(note.timeMs, windows, graceMs);
}

/* -------------------------------------------------------------------------- */
/* Pointer samples                                                            */
/* -------------------------------------------------------------------------- */

/** Which edge of a touch this sample is. A flick needs a `move`. */
export type PointerPhase = 'down' | 'move' | 'up';

/** One sample of one pointer, in design px on the 1600×1000 canvas. */
export type PointerSample = {
  /** Stable identity from the responder system — two fingers are two pointers. */
  pointerId: number;
  /** Native timestamp, converted to the song's timeline by the caller. */
  timeMs: number;
  point: Point;
  phase: PointerPhase;
};

/** A pointer's recent path, oldest first. The session keeps one per pointer. */
export type PointerTrail = {
  pointerId: number;
  samples: PointerSample[];
};

/**
 * Add a sample to a trail, dropping samples older than the retention window.
 *
 * The retention window is a tuning value (`GESTURE_TRAIL_MS`) because it has to
 * outlast `GESTURE_SAMPLE_WINDOW_MS`: a speed measured over a window with one sample
 * would be noise. Phase 3's lane-change release needs the longer of the two, and the
 * setting already covers it.
 */
export function appendPointerSample(
  trail: PointerTrail | undefined,
  sample: PointerSample,
  retentionMs: number,
): PointerTrail {
  const pointerId = sample.pointerId;
  const kept = (trail?.samples ?? []).filter(existing => sample.timeMs - existing.timeMs <= retentionMs);
  return { pointerId, samples: [...kept, sample] };
}

/**
 * The **oldest** sample still inside the measurement window ending at `latest`, or the
 * oldest sample available when the trail is shorter than the window.
 *
 * Oldest, not nearest: a speed measured between the newest sample and itself is always
 * zero, and one measured over a single frame is noise. Samples are appended in time
 * order, so the first sample within the window is the oldest eligible — and that pair
 * spans the whole window, or as much of it as the trail holds.
 */
function sampleAt(trail: PointerTrail, latest: PointerSample, windowMs: number): PointerSample {
  for (const sample of trail.samples) {
    if (latest.timeMs - sample.timeMs <= windowMs) return sample;
  }
  return trail.samples[0] ?? latest;
}

/** Which way a note's accepted movement runs, as a unit vector. */
function acceptanceAxis(note: NoteInstance): Point {
  const outward = laneUnitOutward(note.geometry);
  // A **flick** is swept *inward*, toward the playfield's centre — back along the lane, i.e.
  // `−laneUnitOutward`. That is the gesture the blue note's arrow points at
  // (`tools/artgen/atlas.mjs`, turned onto the lane by `render/layout.ts`), so the rule and the
  // art say the same thing.
  //
  // It is the only type that turns its direction against the lane. A `laneChange` has an axis of
  // its own — `chordAxis`, below — which is why it does not appear here: that axis needs the *end*
  // target, and the end target is an argument rather than a property of the resolved note.
  if (note.type === 'flick') return { x: -outward.x, y: -outward.y };
  return outward;
}

/**
 * The **chord** axis of a lane change: the unit vector from the start lane's hit target to the
 * end lane's.
 *
 * This is the one gesture axis in the codebase that is neither a lane's outward direction nor a
 * flick's inward one, and it cannot live inside `acceptanceAxis`: that function takes only the
 * note, while the end lane's target depends on the run — on the refold of `toLane` into the lanes
 * the player actually has open (§4.6) — so the caller passes it in. `judgement.ts` therefore stays
 * free of `lanes.ts`, which is the whole point of the parameter (phase-3 plan, D1).
 *
 * A degenerate chord — start and end targets at the same point — returns `{ 0, 0 }` rather than a
 * `NaN` unit vector: a zero axis leaves every `measureMotion` field at 0, and 0 fails the speed
 * threshold, which is the honest answer. (`laneChangeKind` refuses `lane === toLane`, so a
 * validated chart cannot reach this; a hand-built fixture can, and `judgement.test.ts` pins it.)
 */
function chordAxis(startTarget: Point, endTarget: Point): Point {
  const length = distance(startTarget, endTarget);
  if (length === 0) return { x: 0, y: 0 };
  return { x: (endTarget.x - startTarget.x) / length, y: (endTarget.y - startTarget.y) / length };
}

function dot(a: Point, b: Point): number {
  return a.x * b.x + a.y * b.y;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

type MotionAssessment = {
  /** Along-axis speed over the sample window, design px/s. */
  forwardSpeed: number;
  /** Total along-axis displacement over the sample window, design px. */
  forwardDistance: number;
  /** Net along-axis displacement over the whole trail, design px. */
  netForward: number;
  /** The largest backwards step between consecutive samples, design px. */
  maxBacktrack: number;
  /** How long the movement has been sustained, ms (first to last sample). */
  durationMs: number;
};

/**
 * Measure a pointer's movement along an axis.
 *
 * Everything a gesture needs, computed once: the flick reads only `forwardSpeed` today, and
 * phase 3's lane-change release reads `forwardSpeed`, `netForward`, `maxBacktrack` and
 * `durationMs` together. Measuring on the note's own axis (`−laneUnitOutward` for a flick) is
 * what makes the four diagonal lanes behave identically.
 */
export function measureMotion(trail: PointerTrail, axis: Point, windowMs: number): MotionAssessment {
  const samples = trail.samples;
  const latest = samples[samples.length - 1];
  if (!latest) {
    return { forwardSpeed: 0, forwardDistance: 0, netForward: 0, maxBacktrack: 0, durationMs: 0 };
  }

  const earliest = sampleAt(trail, latest, windowMs);
  const forwardDistance = dot(
    { x: latest.point.x - earliest.point.x, y: latest.point.y - earliest.point.y },
    axis,
  );
  const elapsedMs = latest.timeMs - earliest.timeMs;

  const first = samples[0];
  const netForward = dot({ x: latest.point.x - first.point.x, y: latest.point.y - first.point.y }, axis);

  let maxBacktrack = 0;
  for (let index = 1; index < samples.length; index += 1) {
    const previous = samples[index - 1];
    const current = samples[index];
    const step = dot({ x: current.point.x - previous.point.x, y: current.point.y - previous.point.y }, axis);
    if (-step > maxBacktrack) maxBacktrack = -step;
  }

  return {
    forwardSpeed: elapsedMs > 0 ? (forwardDistance * 1000) / elapsedMs : 0,
    forwardDistance,
    netForward,
    maxBacktrack,
    durationMs: latest.timeMs - first.timeMs,
  };
}

/* -------------------------------------------------------------------------- */
/* Type rules                                                                 */
/* -------------------------------------------------------------------------- */

/** Why a pointer did or did not claim a note — the shape the diagnostics overlay counts. */
export type ClaimRejection =
  | 'out-of-radius'
  | 'out-of-window'
  | 'already-claimed'
  | 'needs-press'
  | 'needs-sustained-motion'
  | 'break-outside-section';

export type ClaimResult =
  | { claimed: NoteInstance; rejected: readonly [NoteInstance, ClaimRejection][] }
  | { claimed: undefined; rejected: readonly [NoteInstance, ClaimRejection][] };

/** The break section a break note must fall inside, or `null` when the song has none. */
export type BreakWindow = { startMs: number; endMs: number } | null;

export type ClaimOptions = {
  windows: JudgementWindows;
  /** The song's break section, from `meta.breakSection`. `null` disables break notes. */
  breakSection: BreakWindow;
  /**
   * How far past the Bad window a sample may be and still claim, in ms. Defaults to
   * `MISS_GRACE_MS`.
   *
   * This is the half of the grace that lives in targeting: `isExpired` decides when the
   * *clock* gives up on a note, and this decides how late an *input* may be and still
   * take the note away from the clock. Without it the grace would be inert — the note
   * would stay unexpired for 40 ms with no way to claim it — which is exactly the bug
   * the session test caught.
   */
  graceMs?: number;
  /**
   * The note times already judged, by `NoteInstance.index`. Passed in rather than
   * inferred so a note cannot be claimed twice even by a caller that forgot to remove
   * it from `pending`.
   */
  claimed?: ReadonlySet<number>;
  /** Speed-window override, for tests. Defaults to `GESTURE_SAMPLE_WINDOW_MS`. */
  sampleWindowMs?: number;
};

/**
 * Whether a pointer sample satisfies a note's **type** rule.
 *
 * `tap` has none. `hold` and `laneChange` need a `down` — a press, not a move that
 * happens to pass through the target. `flick` needs a `move` whose **inward** component —
 * along `−laneUnitOutward`, back down the lane toward the centre — exceeds
 * `FLICK_MIN_SPEED_PX_PER_S`; an outward swipe is the rejection, because it is the wrong way.
 * `break` needs the section gate, which is checked separately because it depends on song time
 * rather than on the pointer.
 *
 * **A `laneChange`'s press opens the note and earns no judgement (§5).** It is claimed on its
 * head — by the head window and the start target's radius, exactly like any other note — and the
 * complete judgement is `laneChangeRelease` below, which grades the *release* against the
 * authored end. So the press rule is the hold's: only a `down` may open an arc, because a `move`
 * that happens to cross the start target must not start one. Until milestone 3 wires
 * `laneChangeRelease` into the reducer, a claimed arc simply has no verdict yet; nothing here
 * scores it.
 *
 * A missing trail is a rejection for a flick rather than a pass, so a caller that forgot to record
 * one cannot accidentally accept every flick.
 */
function typeRuleRejection(
  note: NoteInstance,
  sample: PointerSample,
  trail: PointerTrail | undefined,
  options: ClaimOptions,
): ClaimRejection | undefined {
  if (note.type !== 'flick' && note.type !== 'hold' && note.type !== 'laneChange') return undefined;

  if (note.type === 'hold' || note.type === 'laneChange') {
    return sample.phase === 'down' ? undefined : 'needs-press';
  }

  if (!trail) return 'needs-sustained-motion';
  const axis = acceptanceAxis(note);
  const windowMs = options.sampleWindowMs ?? GESTURE_SAMPLE_WINDOW_MS;
  const motion = measureMotion(trail, axis, windowMs);

  return motion.forwardSpeed >= FLICK_MIN_SPEED_PX_PER_S ? undefined : 'needs-sustained-motion';
}

/* -------------------------------------------------------------------------- */
/* The lane change's release                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Why a lane change's release failed to perform the arc — the shape the diagnostics overlay
 * counts.
 *
 * Three members rather than one, because they are three different problems for the player and for
 * the tuning pass, and the overlay already tells a flick's rejections apart for the same reason:
 *
 * - `outside-window` — the release arrived more than the Bad window from the authored end. The
 *   arc's *timing* is wrong; no amount of travel would have saved it.
 * - `end-ring-missed` — on time, but the finger let go away from the end lane's target. The aim is
 *   wrong, or the ring is too small.
 * - `no-travel` — on time, on the end ring, but the finger never really went anywhere: a press and
 *   a release in one spot, a drag too slow or too brief to be a sweep, or one that slid the wrong
 *   way along the chord.
 */
export type LaneChangeRejection = 'no-travel' | 'end-ring-missed' | 'outside-window';

/**
 * What a lane change's release did: the verdict, whether the arc was performed, and — when it was
 * not — which of the three tests said so.
 */
export type LaneChangeRelease = {
  /**
   * The verdict to record. `miss` when `performed` is false, and the release's timing tier when it
   * is true, so `performed ⇔ judgement !== 'miss'` holds by construction.
   */
  judgement: Judgement;
  /**
   * Whether the arc moves the lane. This — not the judgement — is what milestone 3 flips on the
   * lane model: §4.4's settlement is `performed`, and a performed arc of any tier still moves it.
   */
  performed: boolean;
  /** Which test failed first, present exactly when `performed` is false. */
  rejection?: LaneChangeRejection;
};

/** What `laneChangeRelease` needs to know about the run, rather than about the note. */
export type LaneChangeReleaseOptions = {
  windows: JudgementWindows;
  /**
   * Where the finger landed, so travel can be measured across the whole gesture.
   *
   * The press point the reducer recorded when it opened the arc. When omitted, the trail's first
   * sample stands in — which is the same point for every trail the reducer builds, since a press is
   * the trail's first sample.
   */
  pressPoint?: Point;
  /** Backtrack-tolerance override, for tests. Defaults to `LANE_CHANGE_MAX_BACKTRACK_PX`. */
  maxBacktrackPx?: number;
  /** Duration-floor override, for tests. Defaults to `LANE_CHANGE_MIN_DURATION_MS`. */
  minDurationMs?: number;
  /** Travel-fraction override, for tests. Defaults to `LANE_CHANGE_MIN_TRAVEL_FRACTION`. */
  minTravelFraction?: number;
};

/**
 * Judge a lane change's **release** — the second half of the gesture, and the only half that earns
 * a judgement (§5: the press opens the note and scores nothing).
 *
 * The three tests, in the description's order (§4.2, §4.5), and deliberately in this order of
 * **precedence**, so the overlay's three counters move independently of one another:
 *
 * 1. **Tier** — `judgementFor(note.endTimeMs, release.timeMs, windows)`: the release delta against
 *    the *authored end*, never against the head. A release 80 ms early is `great`/`bad` by that
 *    delta even though it is most of a bar from the head, and the lane still settles at the
 *    authored instant (§4.4). Past the Bad window the tier is `miss` and the arc is not performed;
 *    this test comes first because it is the cheapest and the most fundamental — an arc released
 *    half a second off is mistimed no matter how well it was dragged.
 * 2. **End ring** — the release point within `hitRadiusPxFor('laneChange')` of `endTarget`. The
 *    **release sample's** point is used rather than the trail's last sample, so retention can never
 *    perturb this test.
 * 3. **Travel** — measured on the arc's own chord axis (§4.2: "endpoints plus real travel is the
 *    rule"; chasing the drawn curve is not required). A missing trail is a failure rather than a
 *    pass, so a caller that forgot to record samples cannot accept every arc. The four conditions
 *    are `durationMs >= LANE_CHANGE_MIN_DURATION_MS` (one `move` is not a trace), `netForward > 0`
 *    (the drag went *toward* the end lane, not away from it), `maxBacktrack <=
 *    LANE_CHANGE_MAX_BACKTRACK_PX` (a shaky drag is fine, a jitter in place is not) and **the finger
 *    covered at least `LANE_CHANGE_MIN_TRAVEL_FRACTION` of the chord from where it pressed**.
 *
 * # The travel test is a distance, not a speed, and that distinction is the whole fix
 *
 * It used to require `forwardSpeed >= 250 px/s` over the last `GESTURE_SAMPLE_WINDOW_MS`. A player
 * following the arc — which is what the picture now asks for, since the arc unfurls at note speed —
 * spends the note's whole authored duration crossing the chord, and **23 of the 40 arcs the shipped
 * charts author trace slower than 250 px/s**. So an honest trace was rejected as `no-travel` while
 * a late flick through the last 200 ms passed: the rule rewarded the opposite of the drawing.
 *
 * Measuring the net distance from the press point fixes it at the root, and it is the reading
 * `LANE_CHANGE_MIN_DURATION_MS` and `LANE_CHANGE_MAX_BACKTRACK_PX` were always about. It also does
 * **not** rely on `GESTURE_TRAIL_MS`: the press point is recorded by the reducer
 * (`options.pressPoint`), not recovered from a trail that has aged out the moment the trace began.
 * The trail's first sample stands in when no press point is passed, which is the same point for
 * every trail the reducer builds.
 *
 * `release` is assumed to **already be in `trail`**: the reducer appends every sample before it
 * dispatches on the phase, so the trail's last sample is the release itself.
 *
 * `endTarget` is a parameter rather than something derived here, because the end lane is the result
 * of §4.6's refold and therefore depends on the run — `judgement.ts` must not import `lanes.ts`
 * (phase-3 plan, D1). A note with no `endTimeMs` cannot be judged at all, and throws rather than
 * being silently graded against its head.
 */
export function laneChangeRelease(
  note: NoteInstance,
  release: PointerSample,
  trail: PointerTrail | undefined,
  endTarget: Point,
  options: LaneChangeReleaseOptions,
): LaneChangeRelease {
  const endTimeMs = note.endTimeMs;
  if (endTimeMs === undefined) {
    throw new Error(`[judgement] lane change ${note.index} has no endTimeMs, so it cannot be judged`);
  }

  const tier = judgementFor(endTimeMs, release.timeMs, options.windows);
  if (tier === 'miss') return { judgement: 'miss', performed: false, rejection: 'outside-window' };

  if (distance(release.point, endTarget) > hitRadiusPxFor('laneChange')) {
    return { judgement: 'miss', performed: false, rejection: 'end-ring-missed' };
  }

  const axis = chordAxis(note.target, endTarget);
  const motion = trail === undefined ? undefined : measureMotion(trail, axis, GESTURE_SAMPLE_WINDOW_MS);
  if (motion === undefined) return { judgement: 'miss', performed: false, rejection: 'no-travel' };

  /*
   * The press, from the reducer's own record — a trail's first sample only when the caller did not
   * pass one. `measureMotion`'s `netForward` cannot be used for this: it measures from the trail's
   * oldest retained sample, which for a trace that began before `GESTURE_TRAIL_MS` ago is a point
   * along the way, not the press.
   */
  const pressPoint = options.pressPoint ?? trail?.samples[0]?.point;
  if (pressPoint === undefined) return { judgement: 'miss', performed: false, rejection: 'no-travel' };

  const travelledPx = dot({ x: release.point.x - pressPoint.x, y: release.point.y - pressPoint.y }, axis);
  const chordPx = distance(note.target, endTarget);
  const fraction = chordPx > 0 ? travelledPx / chordPx : 0;

  const travelled =
    motion.durationMs >= (options.minDurationMs ?? LANE_CHANGE_MIN_DURATION_MS) &&
    motion.maxBacktrack <= (options.maxBacktrackPx ?? LANE_CHANGE_MAX_BACKTRACK_PX) &&
    travelledPx > 0 &&
    fraction >= (options.minTravelFraction ?? LANE_CHANGE_MIN_TRAVEL_FRACTION);

  if (!travelled) return { judgement: 'miss', performed: false, rejection: 'no-travel' };

  return { judgement: tier, performed: true };
}

/* -------------------------------------------------------------------------- */
/* Claiming                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Which pending note this pointer sample claims — nearest-first, at most one.
 *
 * The order of the tests matters, and it is chosen so a rejection explains the *right*
 * thing:
 *
 * 1. **already claimed** — a judged note is out of consideration entirely.
 * 2. **out of window** — `|Δ| > bad + graceMs`; a note far from the sample is not a
 *    candidate however close the finger is to its target. The grace is included so an
 *    input the JS thread delivered late can still take the note from the clock (see the
 *    file header); the verdict is computed separately and is still `miss` past `bad`.
 * 3. **out of radius** — the sample is not within `hitRadiusPxFor(type)` of the note's
 *    `target`, which is the lane corner for a lane note and `PLAYFIELD_CENTRE` for a
 *    break.
 * 4. **break section** — a break touch before or after the song's break section is
 *    rejected even at dead centre.
 * 5. **type rule** — press / inward flick.
 *
 * Survivors are sorted by `|Δ|` ascending and the first is claimed, so a claimed note
 * is always the nearest survivor rather than the nearest note that then failed its
 * type rule.
 *
 * Every rejection is returned alongside the claim so the diagnostics overlay
 * (milestone 8) can count *why* inputs were dropped. This is the only reason the
 * result is not just `NoteInstance | undefined` — and it is a real reason: "the flick
 * was outward" and "the finger was 90 px from the corner" are different tuning problems.
 */
export function claimNote(
  pending: readonly NoteInstance[],
  sample: PointerSample,
  trail: PointerTrail | undefined,
  options: ClaimOptions,
): ClaimResult {
  const rejected: [NoteInstance, ClaimRejection][] = [];
  const candidates: { note: NoteInstance; error: number }[] = [];

  for (const note of pending) {
    if (options.claimed?.has(note.index)) {
      rejected.push([note, 'already-claimed']);
      continue;
    }
    if (!isWithinWindow(note.timeMs, sample.timeMs, options.windows, options.graceMs ?? MISS_GRACE_MS)) {
      rejected.push([note, 'out-of-window']);
      continue;
    }
    const radius = hitRadiusPxFor(note.type);
    if (distance(sample.point, note.target) > radius) {
      rejected.push([note, 'out-of-radius']);
      continue;
    }
    if (note.type === 'break') {
      const section = options.breakSection;
      if (!section || sample.timeMs < section.startMs || sample.timeMs > section.endMs) {
        rejected.push([note, 'break-outside-section']);
        continue;
      }
    }
    const typeRejection = typeRuleRejection(note, sample, trail, options);
    if (typeRejection) {
      rejected.push([note, typeRejection]);
      continue;
    }
    candidates.push({ note, error: Math.abs(sample.timeMs - note.timeMs) });
  }

  if (candidates.length === 0) return { claimed: undefined, rejected };

  candidates.sort((a, b) => a.error - b.error || a.note.index - b.note.index);
  return { claimed: candidates[0].note, rejected };
}
