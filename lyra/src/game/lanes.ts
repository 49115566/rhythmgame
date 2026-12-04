/**
 * Lanes: which of the six lanes are live at an instant, what a note on a dead lane does, and how a
 * lane-change note opens or closes one — **the live-lane model**.
 *
 * # The rules this file exists to implement, quoted
 *
 * > Every side keeps **one to three live lanes at all times**. A lane is in one of three states:
 * > **open** — has a target, accepts notes; **closed** — no target, no routing (this is what
 * > "compressed away" used to be); **in flux** — closed *to new spawns* while a lane-change note
 * > that settles it is on screen, but still drawn and hittable if notes already in flight are
 * > heading for it.
 * >
 * > A note whose authored lane is not open when the note spawns is folded onto a live lane. The
 * > rule, chosen to match the radial layout rather than an index order: **fold to the nearest open
 * > lane on the same side, measured as geometric distance between hit targets
 * > (`hitTargetCentre`); if that side has no open lane, to the nearest open lane on the other
 * > side.**
 *
 * Three obligations fall out of those paragraphs, and they are the whole of this module:
 *
 * 1. **Geometry decides, not index arithmetic.** The playfield is a radial diamond, not a table,
 *    so "the nearest lane" is a distance between two drawn targets. That is the one thing
 *    `rows.ts#compressLane`'s index rule cannot express, and it is why this module exists.
 * 2. **The fold is a pure, total, idempotent function** of `(authored lane, live lanes)`. No
 *    randomness anywhere — which is what makes "two players who miss the same lane change get the
 *    same chart" true by construction rather than by agreement.
 * 3. **Only a performed lane change moves a lane**, and it settles at its **authored** end, never
 *    at the player's actual release. `performed` is a boolean the session derives; the judgement
 *    tier never enters, because a sloppy but made arc still moves the lane.
 *
 * # Sides
 *
 * The six ids split into two sides of three, and that split is a property of the **id**, not of
 * geometry: `LANE_SIDES` is a table, and this file asserts at load that the table agrees with the
 * reference layout's anchors (see the assertion at the foot). A seventh lane, or a playfield whose
 * lanes moved across the centre, fails at import with a name rather than as a silently wrong fold.
 *
 * # Which fold is which
 *
 * There are **two** resolution functions here and they fold at different instants, deliberately:
 *
 * - `resolveSpawnLanes` folds at **spawn − travel** against the model's routable set, which is
 *   §4.4's rule — and it is the one `session.ts` resolves a run with.
 * - `notesForLaneHistory` folds at **the note's own instant** against a recorded lane-set history.
 *   It is the v2 bridge: `song.ts` resolves a chart against its opening set before any run exists,
 *   and v2 has no arcs, so a caller with a history has no other resolver.
 *
 * A caller that picks the wrong one gets a note that is drawn in one place and judged in another,
 * so each names the other.
 *
 * # Pure, and Node-loadable
 *
 * The import budget is the file's whole reason for being loadable from a script:
 *
 * - **values** from `./geometry` only — `LANE_ORDER`, `hitTargetCentre`, `laneById`,
 *   `REFERENCE_LAYOUT`;
 * - **types** from `./geometry` and `./types`;
 * - nothing else, value or type: the interim swipe's `measureMotion`/`PointerTrail` import from
 *   `./judgement` went with the swipe.
 *
 * Nothing here imports `./rows`, `./tuning`, React, React Native, the asset registry or the
 * renderer. `travelMs` is always an argument and never an import, which is what keeps
 * `charts:check`'s validator able to load this module.
 */

import {
  LANE_ORDER,
  REFERENCE_LAYOUT,
  hitTargetCentre,
  laneById,
  type Lane,
  type LaneId,
  type Point,
} from './geometry';
import type { NoteInstance, NoteType } from './types';

/* -------------------------------------------------------------------------- */
/* Sides and lane sets (D2)                                                   */
/* -------------------------------------------------------------------------- */

/** Which half of the playfield a lane sits on. Exactly one lane per side is the floor. */
export type LaneSide = 'left' | 'right';

/**
 * The side each lane belongs to — `project-description.md` §3.1's table, verbatim.
 *
 * A table rather than a geometric predicate, because "which side is this lane on" is a fact about
 * the id that the rest of the model reasons with (`§4.3` keeps one lane per side open, `§4.1`
 * forbids an arc that crosses the centre) and a predicate derived from the anchor would make every
 * one of those reasonings depend on the canvas width. The **assertion at the foot of this file**
 * is what stops the table and the geometry drifting apart: it checks, per lane, that
 * `laneById(id).anchor.x < REFERENCE_LAYOUT.centre.x` exactly when the table says `left`.
 */
export const LANE_SIDES: Record<LaneId, LaneSide> = {
  upperLeft: 'left',
  lowerLeft: 'left',
  left: 'left',
  upperRight: 'right',
  lowerRight: 'right',
  right: 'right',
};

/** The fewest open lanes a side may have. Below one the side has no target at all. */
export const LANES_PER_SIDE_MIN = 1;

/**
 * The most open lanes a side may have — **the side's physical maximum**.
 *
 * Three, because the six-lane layout puts three lanes on each side. The assertion at the foot of
 * this file checks the layout really does, so a seventh lane cannot make this constant a lie.
 */
export const LANES_PER_SIDE_MAX = 3;

/**
 * Every lane-set size the game supports, ascending: 2–6.
 *
 * Derived from `LANE_ORDER` and `LANES_PER_SIDE_MIN` rather than written as a literal, because the
 * smallest legal set is "one lane on each side" and a literal would be a second thing to keep in
 * step with the layout.
 */
export const LANE_SET_SIZES: readonly number[] = Array.from(
  { length: LANE_ORDER.length - LANES_PER_SIDE_MIN * 2 + 1 },
  (_, offset) => LANES_PER_SIDE_MIN * 2 + offset,
);

/** Whether `value` is a lane-set size the game supports. */
export function isLaneCount(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= LANES_PER_SIDE_MIN * 2 &&
    value <= LANE_ORDER.length
  );
}

/**
 * The lanes that are live, as ids.
 *
 * Always held in `LANE_ORDER` order and deduplicated — see `laneSetOf`, which is the only way this
 * module builds one. That canonical form is load-bearing twice: every set operation below is a
 * `filter`/`includes` over `LANE_ORDER` rather than over the input order, and the determinism
 * claim ("two players hold byte-identical note arrays") is asserted as `JSON.stringify` equality,
 * which needs a stable order to mean anything.
 */
export type LaneSet = readonly LaneId[];

/**
 * Normalise any collection of ids into a `LaneSet`: deduplicated, in `LANE_ORDER` order.
 *
 * Total by construction — anything not in `LANE_ORDER` is dropped rather than thrown on, which is
 * the same defensive posture `compressLane` takes for a hand-built chart that skipped `parseChart`.
 */
export function laneSetOf(ids: readonly LaneId[]): LaneSet {
  return LANE_ORDER.filter(id => ids.includes(id));
}

/** The three lanes on `side`, in `LANE_ORDER` order. */
function lanesOnSide(side: LaneSide): readonly LaneId[] {
  return LANE_ORDER.filter(id => LANE_SIDES[id] === side);
}

/** The open lanes of `live` that sit on `side`, in `LANE_ORDER` order. */
function openOn(side: LaneSide, live: LaneSet): readonly LaneId[] {
  return lanesOnSide(side).filter(id => live.includes(id));
}

/** The closed lanes of `live` that sit on `side`, in `LANE_ORDER` order. */
function closedOn(side: LaneSide, live: LaneSet): readonly LaneId[] {
  return lanesOnSide(side).filter(id => !live.includes(id));
}

/** The lane geometry for `id` in this layout, falling back to the reference one. */
function laneGeometry(id: LaneId, lanes: readonly Lane[]): Lane {
  return lanes.find(lane => lane.id === id) ?? laneById(id);
}

/** The first entry of a candidate list, or `fallback` when it is empty. */
function pick(candidates: readonly LaneId[], fallback: LaneId): LaneId {
  return candidates.length > 0 ? candidates[0] : fallback;
}

/** Some other lane on `lane`'s side — the last-resort partner for a degenerate refold. */
function otherOnSide(lane: LaneId): LaneId {
  const side = LANE_SIDES[lane];
  return lanesOnSide(side).find(id => id !== lane) ?? LANE_ORDER[0];
}

/* -------------------------------------------------------------------------- */
/* The fold (D1)                                                              */
/* -------------------------------------------------------------------------- */

/**
 * The candidate nearest `lane`, measured between **hit targets**, or `null` when there are none.
 *
 * # Why the measurement is `hitTargetCentre` and not an index or an anchor
 *
 * Targets move with canvas width: the corner lanes' inset is derived per width while the two edge
 * lanes take a floor, so "the lane next to this one" is a distance between two drawn targets and
 * nothing else. Measuring there is what makes the fold match the picture on a device instead of on
 * the reference canvas.
 *
 * # The tie-break is a rule, not a discovery
 *
 * Ties are real, not float noise: folding `left` onto `{upperLeft, lowerLeft}` is an exact tie at
 * every width, because the two corner targets mirror about `layout.centre.y` and `left`'s target is
 * on that axis. So the candidates are iterated in **`LANE_ORDER` order** and a candidate wins only
 * on a **strictly** smaller distance — which yields `LANE_ORDER` order as the tie-break with no
 * epsilon and no dependence on the order the caller happened to list the candidates in.
 */
export function nearestOn(lane: LaneId, candidates: readonly LaneId[], lanes: readonly Lane[]): LaneId | null {
  if (candidates.length === 0) return null;

  const origin = hitTargetCentre(laneGeometry(lane, lanes));
  let best: LaneId | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const id of LANE_ORDER) {
    if (!candidates.includes(id)) continue;
    const centre = hitTargetCentre(laneGeometry(id, lanes));
    const distance = Math.hypot(centre.x - origin.x, centre.y - origin.y);
    if (distance < bestDistance) {
      best = id;
      bestDistance = distance;
    }
  }

  return best;
}

/**
 * Fold an authored lane into the lanes that are actually live — **the only fold in the codebase**.
 *
 * The rule, in the order the branches are written (the order is the specification):
 *
 * 1. **`live` is empty** → `LANE_ORDER[0]`. The total-function fallback, the same defensive posture
 *    as `compressLane`'s negative branch: no model may empty a side, so this is unreachable for a
 *    validated chart, and a caller that hands over no lanes gets an answer rather than `undefined`.
 * 2. **Identity** — `authored` is live → `authored`. Written first because it is what makes the
 *    fold **idempotent**: `fold(fold(l, L), L) === fold(l, L)` for every lane and every set, which
 *    is what makes a re-resolve, a replayed frame or a restarted run a no-op on the picture.
 * 3. **Nearest open lane on the same side** — the rule the quote states.
 * 4. **Nearest open lane anywhere** — §3.3's cross-side branch. It is a total-function fallback and
 *    is unreachable for a validated chart, because §4.3 forbids any change that would empty a side.
 * 5. Otherwise `LANE_ORDER[0]`: unreachable, and answering a lane rather than throwing keeps this
 *    function total for a hand-built set that violates §4.3.
 */
export function foldLane(authored: LaneId, live: LaneSet, lanes: readonly Lane[]): LaneId {
  if (live.length === 0) return LANE_ORDER[0];
  if (live.includes(authored)) return authored;

  const side = LANE_SIDES[authored];
  const sameSide = nearestOn(
    authored,
    live.filter(id => LANE_SIDES[id] === side),
    lanes,
  );
  if (sameSide !== null) return sameSide;

  const anywhere = nearestOn(authored, live, lanes);
  if (anywhere !== null) return anywhere;

  return LANE_ORDER[0];
}

/* -------------------------------------------------------------------------- */
/* States, kinds and the in-flux window (D3)                                  */
/* -------------------------------------------------------------------------- */

/**
 * One lane's state at one instant.
 *
 * `inFlux` is a lane that is **closed to new spawns but still drawn and hittable**: an opening arc
 * puts its `toLane` in flux (the lane does not exist yet, and §6 draws its ghost), a closing arc
 * puts its `lane` in flux (the lane exists, notes already on their way still land there, and §4.4
 * says no new note is routed onto it). In flux is not open and not closed, so it is a third state
 * rather than a flag on either.
 */
export type LaneState = 'open' | 'closed' | 'inFlux';

/** Every lane's state, by id. */
export type LaneStates = Record<LaneId, LaneState>;

/** One authored lane change: a start lane, an end lane, a press instant and a head-to-release length. */
export type LaneChangeSpec = {
  /** The **start** lane: where the player presses, and the lane a closing arc closes. */
  readonly lane: LaneId;
  /** The **end** lane: where the player releases, and the lane an opening arc opens. */
  readonly toLane: LaneId;
  /** The press instant, ms — the head. */
  readonly timeMs: number;
  /** Head-to-release length, ms. The lane settles at `timeMs + durationMs`, never at the release. */
  readonly durationMs: number;
};

/**
 * What a lane change does, derived from the lane state at its head rather than authored as a flag.
 *
 * - **opening** — `lane` is open and `toLane` is closed: the player traces to a lane that does not
 *   exist yet, and that lane opens at the release.
 * - **closing** — both are open: the player traces away from the lane that disappears, and `lane`
 *   closes at the release.
 */
export type LaneChangeKind = 'opening' | 'closing';

/** One planned change: the spec, and whether the session has derived that the player made it. */
export type PlannedLaneChange = {
  readonly spec: LaneChangeSpec;
  /**
   * Whether the arc was actually performed — a press in the head window, real travel, and a release
   * inside the Bad window. Derived by the session, and **independent of the judgement tier**: a
   * sloppy arc is graded and still moves the lane (§4.5).
   */
  readonly performed: boolean;
};

/**
 * The whole lane model: where the run opens, and every lane change the chart planned.
 *
 * Pure data. Notes are not here — a note's lane is a function of the model (see the two resolution
 * functions), and keeping the notes out is what lets a caller ask about the lane state at an
 * instant without having resolved anything.
 */
export type LaneModel = {
  /** The lanes live at 0 ms — `project-description.md` §3.2's header field, normalised. */
  readonly opening: LaneSet;
  /** Every planned change, in chart order. */
  readonly changes: readonly PlannedLaneChange[];
};

/**
 * Build the model a run plays: the header's opening set and the chart's arcs, in chart order.
 *
 * # Chart order in, chart order out (D4)
 *
 * `changes` is written in exactly the order the chart lists its `laneChange` notes — which is
 * `timeMs` order, because `chart.ts` refuses a chart that is not strictly increasing — because the
 * derivation in `deriveChanges` is a single ordered sweep and an out-of-order list would make an
 * arc's kind depend on where it happened to sit in the array.
 *
 * # It does not validate §4.3
 *
 * `laneInvariantFindings`/`assertLaneInvariants` are the validator's, over a parsed chart. A model
 * built here from a hand-built fixture must still run, for the same reason `foldLane` and
 * `refoldChange` answer rather than throw: a caller that skipped `parseChart` gets the model it
 * asked for, and checks it with the findings function if it wants to know.
 *
 * # The spec stays authored, forever
 *
 * `performed: false` is D3's opening state and not a default to be filled in later: the model is
 * **the chart plus one boolean per arc**, which is what makes "two players who miss the same arc
 * hold byte-identical notes" true by construction.
 *
 * A caller that needs an arc's playable endpoints calls `refoldChange` **per resolution** and
 * applies the result to the notes it resolved — it must not write the refolded spec back into this
 * model. A model carrying repaired specs would refold a repair against a changed actual set on the
 * next resolution, and an opening→closing flip could ping-pong. This is the one place this module
 * departs from `deriveChanges`' sentence "a caller that refolds writes the refolded spec back into
 * the model": the caller writes it onto the resolved note instead (D5).
 *
 * `opening` is normalised through `laneSetOf`, because the determinism claim is asserted as
 * `JSON.stringify` equality and that needs `LANE_ORDER` order rather than the header's.
 */
export function laneModelFrom(opening: LaneSet, changes: readonly LaneChangeSpec[]): LaneModel {
  return {
    opening: laneSetOf(opening),
    changes: changes.map(spec => ({ spec, performed: false })),
  };
}

/**
 * The same model with one change marked performed — **the one write the session makes to it**.
 *
 * D3's claim is that the model is the chart plus one boolean per arc, and this is the only place
 * that boolean is set: a release that performed the arc. Three properties, each deliberate:
 *
 * - **Immutable** — a new model, so the previous state (and its consumer, the frame that already
 *   drew it) is untouched.
 * - **Idempotent** — an already-performed change returns the *identical* model, so a replayed
 *   release or a re-entrant path cannot allocate a second copy or re-open a settled lane.
 * - **Silent on a bad index** — an index outside `changes` returns the model unchanged rather than
 *   throwing. A caller reaches this only from a planned arc it found in the same model, so the
 *   branch is unreachable; a reducer should not throw where a run can simply keep playing.
 *
 * The *spec* is copied through untouched, which is what keeps the determinism claim true: a
 * performed set produces the same model as any other run with the same performed set, and the
 * refolded endpoints live on the resolved notes rather than here (see `laneModelFrom`).
 */
export function markPerformed(model: LaneModel, changeIndex: number): LaneModel {
  const change = model.changes[changeIndex];
  if (change === undefined || change.performed) return model;

  return {
    ...model,
    changes: model.changes.map((candidate, index) =>
      index === changeIndex ? { ...candidate, performed: true } : candidate,
    ),
  };
}

/**
 * The kind a change has against a given open set — the truth table of §4.1, as four rejections.
 *
 * | `lane` | `toLane` | result |
 * |---|---|---|
 * | === `toLane` | === `lane` | `null` — an arc from a lane to itself is not a change |
 * | open | closed | `opening` |
 * | open | open | `closing` |
 * | closed | open | `null` — an arc must trace *away* from a live lane |
 * | closed | closed | `null` — a closing arc never ends on a closed lane (§4.3.3) |
 * | either, other side | | `null` — no arc crosses the centre (§4.3.1) |
 *
 * The table is written out rather than stated as "not (open, closed-existing)" because each row is
 * a separate authoring mistake and a reader should be able to check the rejection they hit.
 */
export function laneChangeKind(spec: LaneChangeSpec, openAtHead: LaneSet): LaneChangeKind | null {
  if (spec.lane === spec.toLane) return null;
  if (LANE_SIDES[spec.lane] !== LANE_SIDES[spec.toLane]) return null;

  const startOpen = openAtHead.includes(spec.lane);
  const toOpen = openAtHead.includes(spec.toLane);

  if (startOpen && !toOpen) return 'opening';
  if (startOpen && toOpen) return 'closing';
  return null;
}

/**
 * A change paired with the kind the **chart** gives it at its own head, and the intended set that
 * derivation saw.
 *
 * §4.6 refolds an arc "whose endpoints no longer hold", and that sentence only means anything if
 * the chart's intent and the player's state are kept apart:
 *
 * - `intendedAtHead` is the set the **chart** asked for — every earlier change applied as authored.
 *   An arc's *kind* comes from here, so a chart that says "close this lane" still says so after the
 *   player misses the arc that would have opened the other endpoint.
 * - The player's *actual* state is not stored: it is accumulated by `liveAtTime` and read by
 *   `setsAt`, which is where §4.6's repair happens.
 *
 * Collapsing the two would make §4.6's flips unreachable: a closing arc's endpoints are open in the
 * intended set whenever it is authored as a closing, so deriving its kind against the actual set
 * and then folding into the actual set could never find "this side has only one open lane, so flip"
 * — the branch would be dead code, and a missed arc would silently change an arc's kind instead of
 * the chart's intent being preserved and its endpoints repaired.
 */
type DerivedChange = {
  readonly change: PlannedLaneChange;
  readonly index: number;
  /** Derived against `intendedAtHead`, so it is the chart's kind and not a function of the run. */
  readonly kind: LaneChangeKind | null;
  /** Every earlier change applied as authored — the set the kind is derived from. */
  readonly intendedAtHead: LaneSet;
  readonly headMs: number;
  readonly settledMs: number;
};

/** Apply one settled change to a live set. A change with no derivable kind applies nothing. */
function applyChange(live: LaneSet, kind: LaneChangeKind | null, spec: LaneChangeSpec): LaneSet {
  if (kind === 'opening') return laneSetOf([...live, spec.toLane]);
  if (kind === 'closing') return laneSetOf(live.filter(id => id !== spec.lane));
  return live;
}

/**
 * Derive every change's kind, in chart order, against the **intended** state at its own head.
 *
 * Two accumulations run in step, and the difference between them is what §4.6 later needs:
 *
 * - `intended` applies every earlier change as authored, so an arc's **kind** is the chart's
 *   intent and not a function of how the run went. A chart that says "close this lane" still says
 *   so after the player misses the arc that would have opened it.
 * - `actual` applies only the earlier changes the player **performed**, so it is the state the run
 *   really has — the state the endpoints get repaired from and the state the query accumulates.
 *
 * The pass is a single ordered sweep, not a fixed point: an arc can only affect a later arc's head
 * if it has *settled* by then, and an arc settles after its own head, so the sweep is
 * well-founded. Arcs are expected in time order, as a chart authors them (per-chart validation is
 * phase 2's), and the `settledMs > headMs` guard is what makes an arc that has not settled yet
 * contribute nothing rather than contribute early.
 *
 * A change whose endpoints hold no kind (§4.1's rejections) is kept with `kind: null` and applies
 * nothing: it cannot settle a change the chart did not ask for. `refoldChange` is what turns such a
 * spec into a playable one, and a caller that refolds writes the refolded spec back into the model.
 */
function deriveChanges(model: LaneModel): DerivedChange[] {
  const opening = laneSetOf(model.opening);
  const derived: DerivedChange[] = [];

  for (const [index, change] of model.changes.entries()) {
    const headMs = change.spec.timeMs;
    const settledMs = headMs + change.spec.durationMs;

    let intended = opening;
    for (const previous of derived) {
      if (previous.settledMs > headMs) continue;
      intended = applyChange(intended, previous.kind, previous.change.spec);
    }

    derived.push({
      change,
      index,
      kind: laneChangeKind(change.spec, intended),
      intendedAtHead: intended,
      headMs,
      settledMs,
    });
  }

  return derived;
}

/** The **actual** open set at `timeMs` — every performed change that has settled by then. */
function liveAtTime(derived: readonly DerivedChange[], opening: LaneSet, timeMs: number): LaneSet {
  let live = opening;
  for (const arc of derived) {
    if (!arc.change.performed) continue;
    if (arc.settledMs > timeMs) continue;
    live = applyChange(live, arc.kind, arc.change.spec);
  }
  return live;
}

/** The **intended** open set at `timeMs` — every change applied as authored, performed or not. */
function intendedAt(derived: readonly DerivedChange[], opening: LaneSet, timeMs: number): LaneSet {
  let live = opening;
  for (const arc of derived) {
    if (arc.settledMs > timeMs) continue;
    live = applyChange(live, arc.kind, arc.change.spec);
  }
  return live;
}

/** Both open sets at `timeMs`: what the chart asked for, and what the player has. */
function setsAt(derived: readonly DerivedChange[], opening: LaneSet, timeMs: number): { intended: LaneSet; actual: LaneSet } {
  return { intended: intendedAt(derived, opening, timeMs), actual: liveAtTime(derived, opening, timeMs) };
}

/**
 * When an arc's in-flux window opens: **the spawn instant**, `timeMs − travelMs`.
 *
 * §4.4: from the moment the arc spawns the lane it settles is treated as closed for routing, so
 * traffic stops arriving before the player has seen the cue — not from the press.
 *
 * A non-finite `travelMs` collapses the window onto the arc's own head, which is the smallest
 * window that still contains the head; §4.4's claim is about a spawn that leads the head, and a
 * caller that cannot say how far ahead it spawns gets the conservative answer rather than a throw.
 */
function windowStartMs(headMs: number, travelMs: number): number {
  return Number.isFinite(travelMs) ? headMs - travelMs : headMs;
}

/**
 * Every lane's state at `timeMs`.
 *
 * ```
 * inFlux(t)   = { opening ? toLane : lane | timeMs − travelMs ≤ t < settled }
 * routable(t) = opening ∪ {toLane : performed ∧ settled ≤ t} ∖ {lane : performed ∧ settled ≤ t}
 *               ∖ inFlux(t)
 * ```
 *
 * Three details that are decisions rather than arithmetic:
 *
 * - **The window is unconditional on `performed`.** Until the release, nobody knows whether the arc
 *   will be made, so the lane is in flux at the spawn either way. That is what makes a **missed arc
 *   revert by adding and removing nothing** — it never settled, so nothing is left to undo.
 * - **The window closes at `settled`, not at the release.** §4.4: the lane settles at its authored
 *   end, so releasing 80 ms early inside the Bad window still settles the chart at the authored
 *   instant.
 * - **In flux overlays open and closed.** A closing arc's `lane` is still in the live set while its
 *   window is open (it has not settled), and reports `inFlux` rather than `open` — that is exactly
 *   §4.4's "no new note is routed onto a lane in flux" while "notes already in flight keep the lane
 *   they were drawn on".
 */
export function laneStatesAt(model: LaneModel, timeMs: number, travelMs: number): LaneStates {
  const derived = deriveChanges(model);
  const live = liveAtTime(derived, laneSetOf(model.opening), timeMs);

  const inFlux: LaneId[] = [];
  for (const arc of derived) {
    if (arc.kind === null) continue;

    const lane = arc.kind === 'opening' ? arc.change.spec.toLane : arc.change.spec.lane;
    if (timeMs < windowStartMs(arc.headMs, travelMs)) continue;
    if (timeMs >= arc.settledMs) continue;
    inFlux.push(lane);
  }
  const flux = laneSetOf(inFlux);

  const states = {} as LaneStates;
  for (const id of LANE_ORDER) {
    states[id] = flux.includes(id) ? 'inFlux' : live.includes(id) ? 'open' : 'closed';
  }
  return states;
}

/** One lane's state at `timeMs` — `laneStatesAt` for a caller that knows which lane it cares about. */
export function laneStateAt(model: LaneModel, lane: LaneId, timeMs: number, travelMs: number): LaneState {
  return laneStatesAt(model, timeMs, travelMs)[lane];
}

/**
 * The lanes a **new** note may be routed onto at `timeMs`: the open ones, and only those.
 *
 * In flux is not routable — that is the whole purpose of the state. Derived from the states rather
 * than re-derived from the arithmetic so the two cannot disagree: routable is exactly `open`.
 */
export function routableLanesAt(model: LaneModel, timeMs: number, travelMs: number): LaneSet {
  const states = laneStatesAt(model, timeMs, travelMs);
  return laneSetOf(LANE_ORDER.filter(id => states[id] === 'open'));
}

/* -------------------------------------------------------------------------- */
/* The refold and the flip (§4.6)                                             */
/* -------------------------------------------------------------------------- */

/**
 * A spec plus the kind it really has, after refolding.
 *
 * `kind` is non-nullable on purpose: §4.6's claim is that **one of the two kinds always works**,
 * because a side has between one and three lanes and therefore either has a closed lane to open or
 * two open lanes to close between. A refold that could not answer would be a hole in that claim, so
 * the type says it does not.
 */
type RefoldedChange = { readonly spec: LaneChangeSpec; readonly kind: LaneChangeKind };

/** Fold a closing arc's **start**, then re-pick its end from the same side's open lanes. */
function closingSpec(authored: LaneChangeSpec, openSide: readonly LaneId[], lanes: readonly Lane[]): LaneChangeSpec {
  const lane = nearestOn(authored.lane, openSide, lanes) ?? pick(openSide, authored.lane);
  const rest = openSide.filter(id => id !== lane);
  const toLane = rest.includes(authored.toLane)
    ? authored.toLane
    : nearestOn(authored.toLane, rest, lanes) ?? pick(rest, otherOnSide(lane));
  return { ...authored, lane, toLane };
}

/** The end lane for an opening arc: `fromLane`'s nearest closed lane on the same side. */
function closedEndFor(
  fromLane: LaneId,
  authored: LaneChangeSpec,
  closedSide: readonly LaneId[],
  lanes: readonly Lane[],
): LaneId {
  if (authored.toLane !== fromLane && closedSide.includes(authored.toLane)) return authored.toLane;
  return nearestOn(fromLane, closedSide, lanes) ?? pick(closedSide, otherOnSide(fromLane));
}

/**
 * Fold an opening arc's **start** into the nearest open lane, its **end** into the nearest closed
 * one. The identity for a spec whose endpoints already hold, which is why one function serves both
 * §4.6's ordinary rule and its "nothing to fix" case.
 */
function openingKeptStart(
  authored: LaneChangeSpec,
  openSide: readonly LaneId[],
  closedSide: readonly LaneId[],
  lanes: readonly Lane[],
): LaneChangeSpec {
  const lane = nearestOn(authored.lane, openSide, lanes) ?? pick(openSide, authored.lane);
  return { ...authored, lane, toLane: closedEndFor(lane, authored, closedSide, lanes) };
}

/**
 * The flip from closing to opening, keeping the endpoint the new kind needs — **D3's rule**.
 *
 * A closing arc that cannot close (its side is down to one open lane) becomes an opening arc, and
 * the endpoint that already fits is the **folded `toLane`**, which is open: it becomes the new
 * start. The other endpoint is re-picked from the side's closed lanes by the same nearest rule.
 */
function openingKeptEnd(
  authored: LaneChangeSpec,
  openSide: readonly LaneId[],
  closedSide: readonly LaneId[],
  lanes: readonly Lane[],
): LaneChangeSpec {
  const lane = nearestOn(authored.toLane, openSide, lanes) ?? pick(openSide, authored.toLane);
  return { ...authored, lane, toLane: closedEndFor(lane, authored, closedSide, lanes) };
}

/**
 * Refold a change whose authored endpoints no longer hold, and re-derive its kind — §4.6.
 *
 * **Two states are involved, and using one for both jobs is what makes §4.6 unimplementable.**
 *
 * - The arc's **kind** comes from the chart's *intended* state at its head. A chart that says
 *   "close this lane" still says so after the player misses the arc that would have opened the
 *   other endpoint — the intent is the chart's, not a function of the run.
 * - The **endpoints are repaired** against the player's *actual* state. That is what "whose
 *   endpoints no longer hold" means: they do not hold *for this player*, and the repair has to land
 *   on lanes that really are open (or closed) at that instant.
 *
 * If the kind were derived from the actual state too, both flip branches below would be dead code —
 * a closing kind implies both endpoints are open, which implies two open lanes on the side, which is
 * exactly the condition that forbids the flip. So the two-state split is load-bearing, not
 * bookkeeping.
 *
 * The set is taken at the change's own **head**, and the change itself is excluded by construction
 * rather than by an identity test: an arc of positive duration settles after its own head, so it
 * cannot be part of the set at its head. (`durationMs` is half a bar to two bars — phase 2
 * validates it; a hand-built zero-duration arc settles at its head and is therefore read as already
 * applied, which is the honest reading of a zero-length gesture.)
 *
 * The order of the branches is §4.6's own order, and it is the specification:
 *
 * 1. **closing, and the side has ≥ 2 open lanes** — fold both endpoints into the nearest open lanes
 *    on their side. Identity when both already hold.
 * 2. **closing, but the side has one open lane** — the flip: keep the folded `toLane` as the new
 *    start, re-pick the end from the side's closed lanes. Always available, since `3 − 1 = 2`
 *    closed lanes remain.
 * 3. **opening, and the side has a closed lane** — fold the start into the nearest open lane, the
 *    end into the nearest closed one. Identity when both already hold.
 * 4. **opening, but the side is full** — the flip: keep `lane` as the start, re-pick the end from
 *    the same side's open lanes. Always available, since a full side has three of them.
 * 5. **no kind at all** — `lane === toLane`, a cross-side pair, or an endpoint that holds no kind in
 *    the intended state. Prefer an opening when the authored `toLane` is closed there (that is the
 *    arc the author was reaching for), otherwise a closing, which re-picks both endpoints. Both
 *    re-picks stay on **one side**, so a cross-side pair — which §4.3.1 forbids outright — is
 *    repaired rather than carried through.
 *
 * **One or the other always works**, and `lanes.test.ts`'s exhaustion property is what stands in
 * for that sentence: for every reachable pair of (intended, actual) open subsets of a side and
 * every authored same-side pair, the returned kind holds against the actual set it was repaired
 * into.
 */
export function refoldChange(
  spec: LaneChangeSpec,
  model: LaneModel,
  lanes: readonly Lane[],
): { spec: LaneChangeSpec; kind: LaneChangeKind } {
  const derived = deriveChanges(model);
  const opening = laneSetOf(model.opening);
  const { intended, actual } = setsAt(derived, opening, spec.timeMs);
  return refoldAgainst(spec, laneChangeKind(spec, intended), actual, lanes);
}

/**
 * `refoldChange`'s body: the chart's kind, and the player's actual open set to repair against.
 *
 * `authoredKind` is nullable because the chart's own pair may hold no kind at all (§4.1's
 * rejections); branch 5 is the repair for that.
 */
function refoldAgainst(
  authored: LaneChangeSpec,
  authoredKind: LaneChangeKind | null,
  actual: LaneSet,
  lanes: readonly Lane[],
): RefoldedChange {
  /*
   * The side the refolded arc lives on. §4.3 forbids an arc that crosses the centre and forbids a
   * side from emptying, so for an authored chart this is always the authored start's side. The
   * cross-side branch is the total-function fallback, matching `foldLane`'s: a side with no open
   * lane cannot hold an arc, so the arc moves to the side that can.
   */
  let side = LANE_SIDES[authored.lane];
  let openSide = openOn(side, actual);
  let closedSide = closedOn(side, actual);

  if (openSide.length === 0) {
    const elsewhere = nearestOn(authored.lane, actual, lanes) ?? LANE_ORDER[0];
    side = LANE_SIDES[elsewhere];
    openSide = openOn(side, actual);
    closedSide = closedOn(side, actual);
  }

  const canClose = openSide.length >= 2;
  const canOpen = openSide.length >= LANES_PER_SIDE_MIN && closedSide.length > 0;

  if (authoredKind === 'closing') {
    if (canClose) return { spec: closingSpec(authored, openSide, lanes), kind: 'closing' };
    return { spec: openingKeptEnd(authored, openSide, closedSide, lanes), kind: 'opening' };
  }

  if (authoredKind === 'opening') {
    if (canOpen) return { spec: openingKeptStart(authored, openSide, closedSide, lanes), kind: 'opening' };
    return { spec: closingSpec(authored, openSide, lanes), kind: 'closing' };
  }

  /*
   * No kind holds for the authored endpoints in the chart's own state either. Prefer the arc the
   * author was reaching for: an opening if the authored end lane is closed in the actual state,
   * otherwise a closing, which re-picks both endpoints.
   */
  if (canOpen && !actual.includes(authored.toLane)) {
    return { spec: openingKeptStart(authored, openSide, closedSide, lanes), kind: 'opening' };
  }
  if (canClose) return { spec: closingSpec(authored, openSide, lanes), kind: 'closing' };
  if (canOpen) return { spec: openingKeptStart(authored, openSide, closedSide, lanes), kind: 'opening' };

  /*
   * No open lane anywhere: §4.3 forbids this, and it is unreachable for a validated model. The
   * answer is a lane rather than a throw, the same posture `foldLane` takes, so the function stays
   * total for a hand-built model.
   */
  const start = LANE_ORDER[0];
  return {
    spec: { ...authored, lane: start, toLane: otherOnSide(start) },
    kind: 'opening',
  };
}

/* -------------------------------------------------------------------------- */
/* The §4.3 invariant findings                                                */
/* -------------------------------------------------------------------------- */

/**
 * Everything wrong with `model` under §4.3, as human-readable findings — **non-throwing**, because
 * the caller that most needs it is a validator that wants to report every problem at once.
 *
 * §4.3's three authoring constraints, and what together they keep true:
 *
 * 1. both endpoints of a change are on the same side — **no arc crosses the centre**;
 * 2. a closing arc's `lane` is not the last open lane on its side;
 * 3. a closing arc never ends on a closed lane (that is `laneChangeKind`'s derivation, so an arc
 *    that breaks it has no kind and is reported here as well).
 *
 * With those, every side keeps **one to three open lanes**: one because constraint 2 forbids
 * emptying a side, three because three is a side's physical maximum and no arc ever adds a fourth.
 *
 * The two side-occupancy findings are reported against the **opening set** as well as each arc's
 * head, since the opening set is the state at 0 ms and an arc's head is every state after it. `lanes`
 * is the run's own lane table: a model naming a lane the layout does not draw is a finding rather
 * than a silent fallback to the reference geometry.
 */
export function laneInvariantFindings(model: LaneModel, lanes: readonly Lane[]): string[] {
  const findings: string[] = [];
  const derived = deriveChanges(model);
  const opening = laneSetOf(model.opening);

  const known = new Set(lanes.map(lane => lane.id));
  for (const id of opening) {
    if (!known.has(id)) findings.push(`the opening set names ${id}, which this layout does not draw`);
  }

  for (const side of ['left', 'right'] as const) {
    const open = openOn(side, opening);
    if (open.length < LANES_PER_SIDE_MIN) {
      findings.push(`the ${side} side has no open lane at 0 ms — every side keeps at least one`);
    }
    if (open.length > LANES_PER_SIDE_MAX) {
      findings.push(
        `the ${side} side has ${open.length} open lanes at 0 ms, but a side has at most ${LANES_PER_SIDE_MAX}`,
      );
    }
  }

  for (const arc of derived) {
    const spec = arc.change.spec;
    const label = `change ${arc.index} (${spec.lane} → ${spec.toLane} at ${spec.timeMs} ms)`;
    const side = LANE_SIDES[spec.lane];

    if (!known.has(spec.lane) || !known.has(spec.toLane)) {
      findings.push(`${label} names a lane this layout does not draw`);
    }
    if (LANE_SIDES[spec.toLane] !== side) {
      findings.push(`${label} crosses the centre: no arc may run from the ${side} side to the other`);
      continue;
    }
    if (spec.lane === spec.toLane) {
      findings.push(`${label} starts and ends on the same lane`);
      continue;
    }

    const openAtHead = openOn(side, arc.intendedAtHead);
    if (arc.kind === null) {
      const startOpen = arc.intendedAtHead.includes(spec.lane);
      findings.push(
        startOpen
          ? `${label} ends on a lane that is already open, so it is neither an opening nor a closing arc`
          : `${label} starts on a lane that is not open at its head`,
      );
      continue;
    }
    if (arc.kind === 'closing' && openAtHead.length <= 1) {
      findings.push(
        `${label} closes the last open lane on the ${side} side — a closing arc needs two open lanes there`,
      );
    }
  }

  return findings;
}

/**
 * `laneInvariantFindings` as a throw — **the wrapper a validator calls**.
 *
 * Non-empty findings are one error naming every problem, because a chart author fixing a timeline
 * one message at a time is the slow way to learn it was three arcs.
 */
export function assertLaneInvariants(model: LaneModel, lanes: readonly Lane[]): void {
  const findings = laneInvariantFindings(model, lanes);
  if (findings.length === 0) return;
  throw new Error(`[lanes] the lane model breaks §4.3:\n  - ${findings.join('\n  - ')}`);
}

/* -------------------------------------------------------------------------- */
/* The v2 bridge — kept, not retired (D11, phase-6 open question 1)           */
/* -------------------------------------------------------------------------- */

/*
 * Everything from here to `resolveSpawnLanes` exists to read a **chart file** with this module, so
 * that `rows.ts` could be deleted before the charts were re-authored. Phase 2 deleted exactly one
 * function from here (`foldLaneIndex`, because v3 authors a lane id and there is no index left to
 * bridge) and phase 3's milestone 2 deleted the fenced swipe that used to follow. What remains was
 * scheduled for deletion in phase 6's vocabulary sweep, and **phase 6's milestone 2 decided to keep
 * it**: `resolveSong` still accepts an optional count-shaped `rowHistory`, so the pieces it needs
 * stay rather than becoming a hole in the resolver's contract.
 *
 * So this section's status is **live, and deliberately narrow**:
 *
 * - `laneSetOf` is the **main path**, not the bridge: `song.ts` seeds its lane-set history from
 *   `laneSetOf(chart.lanes)`, which is how a v3 header's opening set reaches the fold.
 * - `laneSetHistoryOf` runs **only** when a caller passes the optional `rowHistory` — it is the one
 *   count → lane-set conversion, and its only non-test caller is `song.ts`'s `rowHistory` branch.
 *   The session no longer records a count timeline: `session.ts` resolves against the lane model in
 *   `laneModelFrom`/`laneStatesAt`, so nothing in a real run takes this path.
 * - `laneSetForCount` and `lanesAt` are `laneSetHistoryOf`'s two helpers. `laneSetForCount` is a v2
 *   count → prefix mapping, and `lanesAt` is retained for its empty-history branch alone (a
 *   cumulative scan otherwise; `song.ts` builds exactly the history it needs).
 * - `RelaneableNote` and `notesForLaneHistory` are the bridge's resolver, used by `song.ts` for
 *   **both** paths — the opening set is a one-entry history. Their `lane` is a `LaneId`.
 *
 * `LaneCountChange` is a **structural** `{ timeMs, count }` and deliberately not an import of
 * `types.ts#RowChange`: this module imports no `rows`-shaped module at value or type level, which
 * is what keeps the bridge a self-contained corner of this file rather than a dependency.
 */

/** One v2 row change: an instant and how many lanes are live from it. Structurally `RowChange`. */
export type LaneCountChange = {
  /** Song time the count applies from, ms. */
  readonly timeMs: number;
  /** Lanes live from `timeMs` on, `2 … LANE_ORDER.length`. */
  readonly count: number;
};

/** One lane-set change: an instant and the exact set live from it. */
export type LaneSetChange = {
  readonly timeMs: number;
  readonly lanes: LaneSet;
};

/** Clamp a v2 count into the supported range — the one arithmetic the bridge needs. */
function clampedCount(count: number): number {
  if (!Number.isFinite(count)) return LANE_ORDER.length;
  const whole = Math.round(count);
  const minimum = LANES_PER_SIDE_MIN * 2;
  if (whole < minimum) return minimum;
  if (whole > LANE_ORDER.length) return LANE_ORDER.length;
  return whole;
}

/**
 * The lane set a v2 count means: **`LANE_ORDER.slice(0, count)`**.
 *
 * Faithful by construction, which is the whole of D4. `rows.ts`'s live set *is* a prefix of
 * `LANE_ORDER`, so v2's "the note's lane index is less than the count" and this module's "the
 * note's lane id is in the open set" are the same predicate — which is why the bridge can be a
 * shape conversion and not a re-authoring.
 */
export function laneSetForCount(count: number): LaneSet {
  return laneSetOf(LANE_ORDER.slice(0, clampedCount(count)));
}

/** Map a v2 count timeline into a lane-set history, keeping each entry's instant. */
export function laneSetHistoryOf(changes: readonly LaneCountChange[]): LaneSetChange[] {
  return changes.map(change => ({ timeMs: change.timeMs, lanes: laneSetForCount(change.count) }));
}

/**
 * The lane set in effect at `timeMs` in a history.
 *
 * The last entry at or before `timeMs` wins, and the first entry's set applies before it — the same
 * reading v2's `rowCountAt` took, and the one `session.start` seeds at 0. An **empty** history means
 * every lane, which is v2's "no `rows` timeline" default and the behaviour every pre-v2 fixture
 * relies on.
 */
export function lanesAt(history: readonly LaneSetChange[], timeMs: number): LaneSet {
  if (history.length === 0) return laneSetForCount(LANE_ORDER.length);

  let lanes = laneSetOf(history[0].lanes);
  for (const change of history) {
    if (change.timeMs > timeMs) break;
    lanes = laneSetOf(change.lanes);
  }
  return lanes;
}

/**
 * What a resolver here needs from a note: its identity, its time, and its **authored** lanes.
 *
 * `NoteInstance` is assignable to this, which is what lets a caller re-lane its own note list
 * without a conversion step — the session's `resolveNotes` does exactly that against the same type,
 * so both resolvers in this module take one input shape.
 */
export type RelaneableNote = {
  readonly index: number;
  readonly timeMs: number;
  readonly endTimeMs?: number;
  /** The **authored** lane — an id, so it means one physical lane whatever the live set is doing. */
  readonly lane: LaneId;
  readonly type: NoteType;
  /**
   * The authored **arrival** lane of a `laneChange`, copied through the fold.
   *
   * Not read by anything this phase, and it has to be here anyway: `session.start` rebuilds every
   * note through `notesForLaneHistory`, so a `toLane` that `song.ts` set on `NoteInstance` and the
   * fold dropped would be missing from the run — the only place phase 3 needs both endpoints. Copying
   * it is what makes D8's promise true of the note a player is actually judged against.
   */
  readonly toLane?: LaneId;
};

/**
 * Resolve a note list against a lane-set history — **folds at the note's own instant**.
 *
 * This is the v2 bridge's resolver, and the instant is the decision: v2 has no arcs, so the set a
 * note is folded into is the one in effect when the note is played. Compare `resolveSpawnLanes`,
 * which folds at **spawn − travel** against the model's routable set — §4.4's rule, and the one a
 * chart with lane changes needs. A caller that picks the wrong one draws a note in one lane and
 * judges it in another, so each names the other.
 *
 * Every note keeps its authored `lane` (so a judgement can report what the chart asked for) and
 * gains the folded geometry and target. A `break` note is aimed at `centre` and never travels a
 * lane — that is the format's documented wart (`types.ts#ChartNote`), preserved here rather than
 * fixed:
 * fixing it would move every break star off the rim, which is an art change (`breakStar.ts:242`).
 *
 * Pure, total and **idempotent**: the input already being a `NoteInstance[]` is fine, because every
 * field this writes is overwritten from scratch.
 */
export function notesForLaneHistory(
  notes: readonly RelaneableNote[],
  history: readonly LaneSetChange[],
  lanes: readonly Lane[],
  centre: Point,
): NoteInstance[] {
  return notes.map(note => {
    const id = foldLane(note.lane, lanesAt(history, note.timeMs), lanes);
    const lane = lanes.find(candidate => candidate.id === id);

    /*
     * `?? lanes[0]` is the same guard `song.ts#laneGeometryFor` carries: a note whose lane is
     * outside the layout must not crash the renderer. `parseChart` derives its range from the
     * layout, so this is unreachable for a validated chart.
     */
    const geometry = lane ?? lanes[0];

    const resolved: NoteInstance = {
      index: note.index,
      timeMs: note.timeMs,
      lane: note.lane,
      type: note.type,
      geometry,
      // Hoisted so the hot path does no geometry: the judge tests a touch against `target`, and the
      // renderer reads `geometry`. Both come from the same lane, so they cannot disagree.
      target: note.type === 'break' ? centre : hitTargetCentre(geometry),
    };

    if (note.endTimeMs !== undefined) resolved.endTimeMs = note.endTimeMs;
    if (note.toLane !== undefined) resolved.toLane = note.toLane;

    return resolved;
  });
}

/**
 * Resolve a note list against the **lane model**, folding each note at its **spawn instant** —
 * §4.4's rule. This is the resolver `session.ts` runs a chart through.
 *
 * ```
 * lane(note) = fold(note.lane, routableLanesAt(model, note.timeMs − travelMs, travelMs))
 * ```
 *
 * Spawn, not play, because §4.4 says the lane a note is routed onto is decided when it appears: a
 * note that spawns while its lane is in flux goes elsewhere, and a note already in flight keeps the
 * lane it was drawn on. That is the opposite instant from `notesForLaneHistory`, which folds when
 * the note is *played* — which is why both functions name each other.
 *
 * `travelMs` is an argument and never an import of `tuning.ts`, which is what keeps this module
 * Node-loadable; the session supplies its own configuration's value.
 *
 * It resolves the **head** of every note and nothing more. A `laneChange`'s effective *end* lane is
 * §4.6's refold (`refoldChange`), which depends on the run's actual state and so cannot be answered
 * here — the caller applies it per resolution and writes the result onto `toLane`.
 *
 * `centre` is optional so a four-argument call stays valid. When it is given, a `break` note is
 * aimed at it exactly as `notesForLaneHistory` does — the format's wart, kept rather than fixed
 * (`D7`). Without it a break note gets its lane's target, which is why the session passes it.
 */
export function resolveSpawnLanes(
  model: LaneModel,
  notes: readonly RelaneableNote[],
  travelMs: number,
  lanes: readonly Lane[],
  centre?: Point,
): NoteInstance[] {
  return notes.map(note => {
    const routable = routableLanesAt(model, note.timeMs - travelMs, travelMs);
    const id = foldLane(note.lane, routable, lanes);
    const lane = lanes.find(candidate => candidate.id === id);
    const geometry = lane ?? lanes[0];

    const resolved: NoteInstance = {
      index: note.index,
      timeMs: note.timeMs,
      lane: note.lane,
      type: note.type,
      geometry,
      target: note.type === 'break' && centre !== undefined ? centre : hitTargetCentre(geometry),
    };

    if (note.endTimeMs !== undefined) resolved.endTimeMs = note.endTimeMs;
    if (note.toLane !== undefined) resolved.toLane = note.toLane;

    return resolved;
  });
}

/* -------------------------------------------------------------------------- */
/* The invariants this file's arithmetic rests on                             */
/* -------------------------------------------------------------------------- */

/*
 * Asserted at module load rather than only in a test, because every fold and every state query in
 * this file rests on them and the failure they prevent is silent: a lane on the wrong side is a
 * fold that puts a note on the other half of the screen, and a side with four lanes is a `§4.3`
 * bound that is a lie. A lane added to `geometry.ts`, or a playfield whose lanes moved across the
 * centre, lands here as a named failure before it can be authored against.
 */
for (const id of LANE_ORDER) {
  const side = LANE_SIDES[id];
  if (side !== 'left' && side !== 'right') {
    throw new Error(
      `[lanes] LANE_SIDES has no side for ${id}. A lane added to geometry.ts must be placed on a side, ` +
        'because §4.3 keeps one lane per side open and the fold measures within the authored lane\'s side.',
    );
  }

  const anchor = laneById(id).anchor;
  const leftOfCentre = anchor.x < REFERENCE_LAYOUT.centre.x;
  if (leftOfCentre !== (side === 'left')) {
    throw new Error(
      `[lanes] LANE_SIDES says ${id} is on the ${side} side, but its anchor x is ${anchor.x} against a ` +
        `centre of ${REFERENCE_LAYOUT.centre.x}. The side is a property of the id; a lane that moved across ` +
        'the centre must move in LANE_SIDES too, or every fold will measure against the wrong half.',
    );
  }
}

for (const side of ['left', 'right'] as const) {
  const physical = lanesOnSide(side).length;
  if (physical > LANES_PER_SIDE_MAX) {
    throw new Error(
      `[lanes] the ${side} side has ${physical} lanes in LANE_ORDER but LANES_PER_SIDE_MAX is ` +
        `${LANES_PER_SIDE_MAX}. §4.3's "one to three lanes a side" is arithmetic on this number — fix them together.`,
    );
  }
}

if (LANE_SET_SIZES[LANE_SET_SIZES.length - 1] !== LANE_ORDER.length) {
  throw new Error(
    `[lanes] LANE_SET_SIZES tops out at ${LANE_SET_SIZES[LANE_SET_SIZES.length - 1]} but LANE_ORDER has ` +
      `${LANE_ORDER.length} lanes, so a chart could not name every lane.`,
  );
}
