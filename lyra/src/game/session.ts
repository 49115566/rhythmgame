/**
 * The session reducer: one run, as an immutable value — phase 3, milestone 4.
 *
 * `GameplayState` is everything a run knows. Every function here is pure and returns a
 * new state; nothing mutates, nothing reads a clock, nothing touches React. The
 * renderer draws the state, the input layer produces `PointerSample`s, and a frame
 * calls `advanceTo` — which is why the whole game's rules are testable in Node without
 * a device (phase-3 plan decision 1).
 *
 * # `status`, not `outcome`
 *
 * The milestone calls the derived in-flight value `outcome`
 * (`'countdown' | 'playing' | 'cleared' | 'failed' | 'paused'`), but
 * `GameplayResult.outcome` is already `'cleared' | 'failed' | 'quit'` (`types.ts`,
 * whose header explicitly reserves the in-flight states for "the reducer's state, not
 * a *result*"). Reusing the name for a five-value union on the state would make
 * `state.outcome` and `result.outcome` two different types with one spelling, which is
 * the trap `NoteInstance`'s `lane`/`geometry` comment warns about. So the state field
 * is **`status`**, and `result()` maps it to `GameplayResult.outcome`. It is the same
 * value the milestone asks for, under a name that cannot be confused with the result's.
 *
 * # One judgement per note, holds included
 *
 * Phase-3 plan decision 3: a hold yields **one** judgement, and since the sustain rework
 * that judgement is about the **sustain**, not about the head's timing:
 *
 * - contact kept to the tail, or released inside `HOLD_TAIL_TOLERANCE_MS` of it →
 *   **`perfect`**, whatever tier the press itself scored. Holding a note all the way
 *   through is the thing a hold asks for, and a player who did it has earned the top tier
 *   even if they were 50 ms late pressing it (that lateness is already what a *tap* is
 *   penalised for, and a hold is not a tap);
 * - released earlier but sustained at least `HOLD_MIN_SUSTAIN_MS` → **one tier down from
 *   Perfect** (`great`), because the gesture was real but was not carried to its end;
 * - released sooner than that (a tap on a hold), or the run ending with it open →
 *   `miss`, which is the plan's "dropped entirely".
 *
 * The head's own tier still *gates* the note: a press inside the claim grace but past the
 * Bad window is a `miss` and never opens a hold at all, so a wild press scores nothing.
 * Inside the Bad window, though, the head's tier is recorded nowhere but the diagnostics —
 * see `input`'s hold branch and `releaseAt`.
 *
 * The consequence for the Results card is the reason the rule matters: `judgementCounts`
 * sums to the number of notes carrying a judgement, and `result()` throws rather than
 * returning a card that does not add up. A failed run resolves fewer notes than the chart
 * holds, and that is the honest card — see `fail()` below.
 *
 * # A completed chart cannot fail
 *
 * The same "what can a card say" question, from the other end, and the invariant the grading
 * rework added: **failure requires an unjudged note to remain.** A run that has judged every
 * note in the chart is `cleared`, whatever the health bar reads — so `resolveNote` tests
 * completion before it takes its failure branch (see the comment there), and `chartComplete`
 * is the one spelling of "every note is judged" that `advanceTo`'s completion path shares.
 * The complement matters as much: `fail()` is **not** unreachable, and every run with chart
 * left to play still dies on an empty bar exactly as before.
 *
 * # The clock is injected, including the wall clock
 *
 * The reducer takes `songTimeMs` from the caller (the audio clock) and `wallClockMs`
 * for `finishedAtMs`, rather than reading `Date.now()` itself. A `Date.now()` inside a
 * reducer makes it impure and its tests unrepeatable — and `finishedAtMs` is the one
 * field of a result that is a wall-clock instant rather than song time.
 *
 * `advanceTo` is **idempotent** for a repeated `songTimeMs`: a doubled frame must not
 * double-judge a note, and returning the identical state object is the strongest
 * statement of that.
 *
 * # A paused run is frozen, and `endSession` is the only way out
 *
 * Milestone 7 adds the two rules a pause menu needs, and both are stated here rather
 * than left to the route:
 *
 * - **`advanceTo` on a paused run returns the identical object.** Song time does not
 *   move, nothing is judged, and the note cursor stays exactly where the player left it.
 *   The route also stops reading the clock while paused, but a reducer that says "paused
 *   means frozen" is the one statement a test can pin — and it is what makes resume
 *   re-anchor on the first post-resume sample instead of replaying a gap.
 * - **`input` while paused is dropped entirely**, trail included. A sample recorded
 *   during a pause would sit in the trail with the *same* song time as the press after
 *   resume (the song did not advance), so `GESTURE_TRAIL_MS` would never age it out and a
 *   stale finger could lend its velocity to the first flick back.
 *
 * `endSession` is the single exit: restart, quit and the results handoff all go through
 * it, so "one `player.remove()` and no double navigation" has one place to be true. It
 * performs **no** teardown — releasing the player is `useSongClock`'s unmount cleanup,
 * and the way to keep exactly one `remove()` is to not add a second caller.
 */

import { applyHealth, initialHealth } from './health';
import {
  LANE_ORDER,
  REFERENCE_LAYOUT,
  hitTargetCentre,
  laneById,
  type Lane,
  type LaneId,
  type LaneIndex,
  type LaneTargetState,
  type LaneTargetStates,
  type Point,
} from './geometry';
import {
  appendPointerSample,
  claimNote,
  expiryMsFor,
  isWithinWindow,
  judgementFor,
  laneChangeJudge,
  type BreakWindow,
  type LaneChangeDecision,
  type PointerSample,
  type PointerTrail,
} from './judgement';
import {
  accuracyFor,
  gradeFor,
  noteScore,
  stampFor,
  withJudgement,
  type Grade,
  type JudgementCounts,
} from './scoring';
import {
  GESTURE_TRAIL_MS,
  HOLD_MIN_SUSTAIN_MS,
  HOLD_TAIL_GRACE_MS,
  HOLD_TAIL_TOLERANCE_MS,
  LANE_CHANGE_TAIL_GRACE_MS,
  MISS_GRACE_MS,
  NOTE_SPEED_DEFAULT,
  hitRadiusPxFor,
  judgementWindowsFor,
  travelMsFor,
  type JudgementWindows,
} from './tuning';
import {
  laneModelFrom,
  laneSetOf,
  laneStatesAt,
  markPerformed,
  refoldChange,
  resolveSpawnLanes,
  type LaneChangeKind,
  type LaneChangeSpec,
  type LaneModel,
  type LaneSet,
  type LaneState,
  type LaneStates,
  type RelaneableNote,
} from './lanes';
import type { DifficultyId, GameplayResult, Judgement, NoteInstance, NoteType, SongId } from './types';
import { JUDGEMENTS } from './types';

/** The run's in-flight status — the milestone's "outcome", plus the paused state. */
export type GameplayStatus = 'countdown' | 'playing' | 'cleared' | 'failed' | 'paused';

/**
 * One judged note's timing, recorded for the diagnostics overlay — phase 3, milestone 8.
 *
 * Negative is early, positive is late, and the sign is the whole point. A distribution of `|Δ|`
 * says how wide the scatter is; the *mean* of the signed values says which way the player is
 * biased, and those are different findings with different fixes (phase-3 plan decision 2: a
 * systematic sign is output latency — the Offset setting — while a wide spread is jitter).
 *
 * # The anchor is per type, because the instant a note is judged at is per type
 *
 * `deltaMs = inputTimeMs − anchorMs`, where the anchor is the instant the judgement is *about*:
 *
 * - a **tap** — its head, `note.timeMs` (the note's only instant);
 * - a **hold** — its head's press instant, even though the verdict lands at the tail: the tail is
 *   a time, not an input, and scoring a hold at its tail would make every hold read uniformly
 *   early (see `releaseAt`);
 * - a **lane change** — its **authored end**, `note.endTimeMs`, because that is the instant the
 *   gesture is decided against (`judgement.ts#laneChangeJudge`) and therefore the only anchor whose
 *   sign means "finished early / late". The verdict no longer follows from it (finishing late is
 *   free), so the delta is a measurement of the player rather than a predictor of the tier.
 *
 * A caller that wants "how is the player timed" must not mix an arc's release delta with a tap's
 * head delta as though they were the same measurement — they are the same *unit*, and that is all
 * the overlay needs to plot them side by side. This is why the field is `deltaMs` and not
 * `headDeltaMs`: what it is measured from is recorded here, once, per type.
 *
 * A note the clock auto-missed contributes nothing here: there was no input, so inventing a delta
 * for it would drag the mean toward "early" by exactly the amount the player never played. That is
 * why `resolveNote` takes the input's instant as an option and why this is `undefined` after an
 * auto-miss.
 */
export type JudgedTiming = {
  readonly noteIndex: number;
  readonly type: NoteType;
  readonly judgement: Judgement;
  /** Signed: `inputTimeMs − anchorMs` (tap head, hold press, arc authored end). Negative is early. */
  readonly deltaMs: number;
};

/** Everything a run is configured with. Fixed for the run; `restart` reuses it. */
export type SessionConfig = {
  songId: SongId;
  difficulty: DifficultyId;
  /**
   * Every note, in chart order, **as authored** — resolved against the lane model into
   * `GameplayState.notes`, which is what the run actually draws and judges.
   *
   * `index` is the key every judgement is filed under, and resolving never adds, removes or
   * renumbers a note, so this list and `state.notes` are always the same length and order.
   */
  notes: readonly NoteInstance[];
  /** The tier's windows. Defaults to `judgementWindowsFor(difficulty)` when built. */
  windows: JudgementWindows;
  /** `meta.breakSection`, or `null` for a song with no break. Gates break notes. */
  breakSection: BreakWindow;
  /** Song time at which the countdown ends and play begins. `0` starts immediately. */
  countdownEndMs: number;
  /** How long past a note's window the session waits before auto-missing it. */
  missGraceMs: number;
  /**
   * The lanes the chart opens in — schema v3's header field, and the lane model's `opening` (D2).
   *
   * Defaults to every lane, which is what an empty v2 history meant (`lanesAt`'s empty branch) and
   * what every pre-v3 fixture relies on: every lane live from the start, so every note's authored
   * lane is open and the fold is the identity.
   *
   * This is the set at **0 ms of the run**, not the set at the song's offset: the model is applied
   * before the first settle, so a chart's own `offsetMs` reaches the notes (through `song.ts`) and
   * never the lane state.
   */
  openingLanes: LaneSet;
  /**
   * How long a note is on screen, ms — `song.travelMs` from the app, `travelMsFor(NOTE_SPEED_DEFAULT)`
   * by default.
   *
   * It is configuration rather than an import because it is what makes the in-flux window
   * (`timeMs − travelMs`) and therefore the spawn instant computable at all (D2). The default
   * matches what the app passes at the default Note Speed, so a fixture and a real run fold
   * identically; at any other Note Speed the two legitimately differ.
   */
  travelMs: number;
  /**
   * The lane table a fold indexes into — `layout.lanes`, defaulted to the reference layout's.
   *
   * Carried rather than imported so a device-width canvas folds onto the corners it actually
   * draws, for the same reason `NoteInstance.target` is baked at resolve time.
   */
  lanes: readonly Lane[];
  /** The playfield centre, for a break note's target after a fold. */
  centre: Point;
};

/**
 * A hold whose head has been hit and whose tail is still to come.
 *
 * There is deliberately **no head verdict here**. A hold's judgement is about its sustain (see
 * the file header): kept to the tail is Perfect, dropped after a real hold is one tier down, and
 * a tap is a Miss. Carrying the press's tier would invite the two resolution paths — the tail
 * event in `advanceTo` and the release rule in `releaseAt` — to start disagreeing about which
 * one decides the notes, which is the drift this type used to have.
 *
 * What the press instant is still needed for is telling "held then dropped" from "tapped", and
 * for the diagnostics delta, which is honestly anchored on the press because that is when the
 * only *input* of the gesture happened.
 */
export type OpenHold = {
  /** The pointer that pressed it. Only that pointer's release can resolve it early. */
  pointerId: number;
  /** When the press landed, song ms. Used to tell "held then dropped" from "tapped". */
  pressTimeMs: number;
};

/**
 * A lane change whose head has been claimed and whose gesture is still to come.
 *
 * Contrast `OpenHold`, which records only when its press landed: **an arc's press earns no
 * judgement either** (§5), and since the sustain rework neither does a hold's — both types are
 * judged by what the finger does *after* the press. An arc's verdict comes from where the finger
 * is when the gesture ends (its release, or its authored tail if the finger is still down), and
 * `judgement.ts#laneChangeJudge` grades that.
 *
 * `pointerId` is the whole of the ownership rule: only the finger that pressed the head may
 * release it, and a finger with an open arc claims nothing else on the way across (the same rule
 * `holdPointers` imposes on a held finger, and load-bearing here because a drag from one target to
 * another crosses the targets of whatever else is landing along the way).
 *
 * `pressTimeMs` is recorded rather than judged: it is what lets the diagnostics and a later
 * milestone tell "released after a real drag" from "pressed and lifted in one spot" without
 * re-deriving the trail, and it is the honest record of when the gesture began.
 */
export type OpenLaneChange = {
  /** The pointer that pressed the head. Only that pointer's release can judge the arc. */
  pointerId: number;
  /** When the press landed, song ms. Carries no verdict — see the type's comment. */
  pressTimeMs: number;
  /**
   * Where the press landed. The origin the gesture's travel is measured from.
   *
   * Recorded here rather than read out of the pointer's trail at release, because the trail only
   * retains `GESTURE_TRAIL_MS` — and an arc's authored span is up to two bars, so by the time the
   * player releases, the press is long gone from the evidence. A travel test that started at the
   * trail's oldest sample could never see the crossing it is meant to require.
   */
  pressPoint: Point;
  /**
   * Where this pointer was last seen, and when — the *decision point* if the note's authored end
   * passes while the finger is still down.
   *
   * Necessary because a finger resting on the end pad sends no samples at all: the last `move` can
   * be hundreds of milliseconds before the end, so the trail alone cannot answer "was the finger
   * still on the pad when the arc ran out?". Updated on every sample from the owning pointer.
   */
  lastPoint: Point;
  /** Song ms of `lastPoint`. */
  lastPointMs: number;
};

/**
 * One run, immutably.
 *
 * `judgements` is keyed by `NoteInstance.index` rather than held as an array: a note is
 * judged once, and a record makes "is this note judged?" a lookup instead of a scan on
 * every input. `counts` is derived data kept alongside it because the Results card and
 * the HUD both read it on every frame.
 */
export type GameplayState = {
  readonly config: SessionConfig;
  readonly status: GameplayStatus;
  /** Song time, monotone: `advanceTo` never moves it backwards. */
  readonly songTimeMs: number;
  readonly judgements: Readonly<Record<number, Judgement>>;
  readonly counts: JudgementCounts;
  readonly score: number;
  readonly combo: number;
  readonly maxCombo: number;
  readonly health: number;
  /** Holds open at this instant, by note index. */
  readonly openHolds: Readonly<Record<number, OpenHold>>;
  /**
   * Lane changes pressed and not yet released, by note index — the arc's open gesture.
   *
   * Keyed by note index like `openHolds`, not by pointer: the arc belongs to the note, and the
   * pointer that may judge it is recorded inside. A claimed `laneChange` opens here instead of
   * resolving, and three things close it:
   *
   * - an `up` from the pointer that owns it — judged by `releasePointer` against the authored end;
   * - `pause` — settled as a Miss, because a pause is not a release (§4.5);
   * - `fail` — dropped with the open holds, because the run is over and there is no release left.
   *
   * **Such an arc is never auto-missed while it is open** (D8): a lane change is judged at its
   * authored end, up to two bars after its head, so `advanceTo`'s expiry scan skips a note with an
   * open arc and anchors the expiry of the rest on each note's own type.
   */
  readonly openLaneChanges: Readonly<Record<number, OpenLaneChange>>;
  /** Pointer identity: `pointerId` → the note index it is holding. */
  readonly holdPointers: Readonly<Record<number, number>>;
  /**
   * Pointer identity: `pointerId` → the note index it **claimed during this press**, judged or
   * held alike.
   *
   * This is what keeps one pointer to one gesture: a tap or a flick resolves on the sample that
   * claimed it and would otherwise leave nothing behind, so a caller (or a later milestone's arc
   * ownership) can still ask "has this press already been spent?". Cleared when the pointer lifts
   * (with its trail), and on pause, so a fresh press is a fresh gesture.
   */
  readonly claimedPointers: Readonly<Record<number, number>>;
  /** Each pointer's recent path, by pointer id. */
  readonly trails: Readonly<Record<number, PointerTrail>>;
  /** Wall-clock epoch ms at which the run finished. Absent while in flight. */
  readonly finishedAtMs?: number;
  /**
   * The most recently resolved note's judgement, or absent before anything is judged.
   *
   * The HUD shows one word, and `judgements` cannot answer "which was newest": it is a
   * record keyed by note index, and a song's indices are numeric string keys, so
   * `Object.keys` order is ascending index rather than arrival order — a hold that
   * resolves at its tail would report a note judged earlier. This field is set inside
   * `resolveNote`, which is the single place every judgement is finalised, so no path
   * can record a verdict without also making it the newest one.
   */
  readonly lastJudgement?: Judgement;
  /** The note index `lastJudgement` belongs to, so a caller can tell a re-render from a new hit. */
  readonly lastJudgedIndex?: number;
  /**
   * The signed timing of the newest judgement an **input** produced — milestone 8.
   *
   * Present only when an input caused the judgement. An auto-miss has no input, so it
   * carries no delta, and a caller that wants "how is the player timed" must not read a
   * zero for one; `undefined` says "there is nothing to measure here" honestly.
   *
   * A hold attributes this to its **head's press**, never to the instant its tail
   * resolved: the tail is a time, not an input, and scoring a hold at its tail would make
   * every hold read uniformly early.
   */
  readonly lastJudgedTiming?: JudgedTiming;
  /**
   * How many inputs arrived to find their note already auto-missed — the JS-thread number.
   *
   * A cumulative count, not a flag, because the diagnostics overlay sums it across a
   * restart and a single "yes, once" would lose how often it happened. The detection is
   * in `input()` and is described there; it never changes a judgement.
   */
  readonly lateInputCount: number;
  /**
   * The run's lane model: the chart's opening set, plus every arc it planned and whether the player
   * performed it — **the history is the model, not a timeline** (D3).
   *
   * The `performed` flags *are* the record of what the player did, so there is no second timeline to
   * disagree with them. That is what makes "two players who miss the same arc hold byte-identical
   * notes" true by construction: the model is a pure function of the chart plus one boolean per arc,
   * and every note's lane is a function of the model (see `lanes.ts`'s two resolvers).
   *
   * The specs inside it stay **authored** for the whole run. A refold is applied per resolution and
   * written onto the resolved note, never back into this field — a repaired spec written here would
   * be repaired again against a changed actual set on the next resolution (see `laneModelFrom`).
   */
  readonly laneModel: LaneModel;
  /**
   * The notes this run actually plays: `config.notes` resolved against `laneModel`.
   *
   * Same length and order as `config.notes` — resolving re-lanes a note but never adds, drops or
   * renumbers one — so `judgements`' keys, `noteCount` and the Results invariant are all untouched.
   * This is what the judge, the renderer and every derivation read; `config.notes` is only ever the
   * authored source a re-folder starts from.
   */
  readonly notes: readonly NoteInstance[];
};

/** What a caller supplies to build a run. Windows and the grace default from `tuning`. */
export type SessionInit = {
  songId: SongId;
  difficulty: DifficultyId;
  notes: readonly NoteInstance[];
  breakSection: BreakWindow;
  /** Defaults to `0`: the run begins playing on the first `advanceTo`. */
  countdownEndMs?: number;
  /** Defaults to `tuning.MISS_GRACE_MS`. */
  missGraceMs?: number;
  /** Defaults to `judgementWindowsFor(difficulty)` — the tier's table. */
  windows?: JudgementWindows;
  /**
   * The lanes the chart opens in — schema v3's header set, `chart.lanes` as the app passes it.
   *
   * Defaults to **every lane**, which is what a caller that predates v3 (every test fixture, every
   * hand-built chart) behaved like: every lane live from the start, so the fold never moves a note.
   * An empty array is normalised to every lane as well, by `laneModelFrom`'s `LaneSet` argument — a
   * set with no lane cannot be a live state, and answering "all six" is the same fallback
   * `lanesAt`'s empty branch took.
   */
  openingLanes?: LaneSet;
  /** How long a note is on screen, ms. Defaults to `travelMsFor(NOTE_SPEED_DEFAULT)`. */
  travelMs?: number;
  /** The lane table a fold indexes into. Defaults to the reference layout's six lanes. */
  lanes?: readonly Lane[];
  /** The playfield centre, a folded break note's target. Defaults to the reference layout's. */
  centre?: Point;
};

/**
 * A fresh run, in `countdown`.
 *
 * Built from an explicit record rather than from a `PlayableSong` so this module does
 * not import `song.ts`: the reducer only needs the notes, the tier and the break
 * section, and taking exactly those keeps the dependency arrow one-way.
 */
export function start(init: SessionInit): GameplayState {
  const config: SessionConfig = {
    songId: init.songId,
    difficulty: init.difficulty,
    notes: init.notes,
    windows: init.windows ?? judgementWindowsFor(init.difficulty),
    breakSection: init.breakSection,
    countdownEndMs: init.countdownEndMs ?? 0,
    missGraceMs: init.missGraceMs ?? MISS_GRACE_MS,
    openingLanes: laneSetOf(init.openingLanes ?? LANE_ORDER),
    travelMs: init.travelMs ?? travelMsFor(NOTE_SPEED_DEFAULT),
    lanes: init.lanes ?? REFERENCE_LAYOUT.lanes,
    centre: init.centre ?? REFERENCE_LAYOUT.centre,
  };

  /*
   * The model is the chart: the header's opening set, and one planned change per authored
   * `laneChange`, every one of them not yet performed (D3, D4). Nothing here reads the clock or the
   * player — a run's lane state is a function of the chart plus the booleans, which is what makes
   * the determinism claim hold rather than being argued for.
   */
  const arcs = plannedArcs(config.notes);
  const laneModel = laneModelFrom(
    config.openingLanes,
    arcs.map(arc => arc.spec),
  );

  return {
    config,
    status: 'countdown',
    songTimeMs: 0,
    judgements: {},
    counts: zeroCounts(),
    score: 0,
    combo: 0,
    maxCombo: 0,
    health: initialHealth(),
    openHolds: {},
    openLaneChanges: {},
    holdPointers: {},
    claimedPointers: {},
    trails: {},
    finishedAtMs: undefined,
    lateInputCount: 0,
    laneModel,
    notes: resolveNotes(config, laneModel, arcs),
  };
}

/** One authored arc, and where it sits in `config.notes` — the key a refold is written back under. */
type PlannedArc = {
  readonly index: number;
  readonly spec: LaneChangeSpec;
};

/**
 * The chart's lane changes, as specs, in chart order — D4's discovery pass.
 *
 * `durationMs` comes from the **resolved** note (`endTimeMs − timeMs`), so a chart offset has already
 * shifted the head and the settle instant by the time the model is built, and the model never
 * re-derives that shift.
 *
 * A `laneChange` missing `endTimeMs` or `toLane` is skipped rather than throwing: `parseChart`
 * enforces the pair in both directions, so this is unreachable for a parsed chart, and a hand-built
 * fixture that leaves one out gets that note resolved by the spawn fold alone — which is the honest
 * reading of a note that names no arc, not a crash in a reducer.
 */
function plannedArcs(notes: readonly NoteInstance[]): PlannedArc[] {
  const arcs: PlannedArc[] = [];
  for (const note of notes) {
    if (note.type !== 'laneChange') continue;
    if (note.endTimeMs === undefined || note.toLane === undefined) continue;
    arcs.push({
      index: note.index,
      spec: { lane: note.lane, toLane: note.toLane, timeMs: note.timeMs, durationMs: note.endTimeMs - note.timeMs },
    });
  }
  return arcs;
}

/**
 * Resolve the authored notes against the lane model — a fresh run's one pass through `lanes.ts`.
 *
 * Two folds, in D5's order:
 *
 * 1. **every note's head** through `resolveSpawnLanes`, which folds at **spawn − travel** (§4.4);
 * 2. **each arc's tail** through `refoldChange`, whose refolded `toLane` is written onto the resolved
 *    note at that arc's index (§4.6 including the kind flip).
 *
 * So a resolved `NoteInstance` carries the effective **start** lane in `geometry` and the effective
 * **end** lane in `toLane`; the authored pair stays on `config.notes`. The end lane is looked up by
 * note index rather than re-derived from a resolved note, because the spec being refolded must be
 * the authored one — see `laneModelFrom` for why the model's copy is never written back.
 *
 * `config.centre` is passed so a `break` note still aims at the middle of the playfield.
 *
 * Cost: `resolveSpawnLanes` calls `routableLanesAt` per note and `refoldChange` derives the model per
 * arc, so one resolution is O(notes × arcs²). That is fine once per run (1–4 arcs, ~200 notes) and
 * it is not a per-frame path; `reResolveFrom` below is the one that runs mid-run, and it pays this
 * cost at most a handful of times (see its comment).
 */
function resolveNotes(
  config: SessionConfig,
  model: LaneModel,
  arcs: readonly PlannedArc[],
): NoteInstance[] {
  /*
   * `config.notes` is already a `NoteInstance[]`, which `RelaneableNote` is a structural subset of;
   * the cast is that subset rather than a conversion. Every field the fold reads (`lane`, `timeMs`,
   * `index`, `type`) is the authored one, because the resolver never rewrites `lane`.
   */
  const resolved = resolveSpawnLanes(
    model,
    config.notes as readonly RelaneableNote[],
    config.travelMs,
    config.lanes,
    config.centre,
  );

  const endLanes = endLanesFor(config, model, arcs);

  return resolved.map(note => {
    const endLane = endLanes.get(note.index);
    // The index is the arc's own, so this cannot miss; a note that names no arc keeps its `toLane`.
    return endLane === undefined ? note : { ...note, toLane: endLane };
  });
}

/**
 * Each planned arc's **effective end lane**, by note index — §4.6's refold of every arc in the model.
 *
 * Factored out of `resolveNotes` because both resolvers need it and only one of them resolves every
 * note: a re-resolve must write the *current* end lane onto the arcs it re-resolves, and neither
 * resolver may see an end lane computed from a model of a different vintage.
 */
function endLanesFor(
  config: SessionConfig,
  model: LaneModel,
  arcs: readonly PlannedArc[],
): Map<number, LaneId> {
  const endLanes = new Map<number, LaneId>();
  for (const arc of arcs) {
    endLanes.set(arc.index, refoldChange(arc.spec, model, config.lanes).spec.toLane);
  }
  return endLanes;
}

/**
 * Re-resolve the notes that have **not yet spawned**, and pin every note that has — D7.
 *
 * A note's lane is decided at its spawn instant (§4.4): `note.timeMs − travelMs`. Once that instant
 * is past, the note is in flight, drawn on a lane, and — if it has already been judged — judged
 * against that lane's target. So a settlement that arrives later must not move it. That is the whole
 * of D6's "a late-but-in-window release needs no retroactive repair": `lanes.ts` accumulates
 * `performed ∧ settledMs <= t`, so recording `performed` late makes the lane have been open or
 * closed *since its authored end* with no mutation of history — and pinning is what keeps the notes
 * that spawned in the gap consistent with the picture the player saw.
 *
 * # The predicate is the run's clock, not the sample's
 *
 * `spawned = note.timeMs − travelMs <= state.songTimeMs`. A touch can carry a timestamp ahead of the
 * last frame the reducer saw (the JS thread delivers samples between ticks), and asking the *sample*
 * would re-resolve a note that the last drawn frame had already put in flight — a note that jumped
 * lanes under a finger that never moved. The settle-crossing frame in `advanceTo` then does the rest,
 * which is the only other place a note's routing can change.
 *
 * # Cost
 *
 * One `resolveSpawnLanes` over the not-yet-spawned suffix plus one `refoldChange` per arc, called
 * only when a `performed` flag actually changed (on a release, and on the frame that crosses a
 * performed arc's settle). That is a handful of times a run, not a frame. Allocating the suffix is
 * the same array the resolver returns, so the copy-through is one `map`.
 */
function reResolveFrom(state: GameplayState): GameplayState {
  const config = state.config;
  const arcs = plannedArcs(config.notes);
  // No arc can have flipped, so no routing can have changed: nothing to recompute.
  if (arcs.length === 0) return state;

  /*
   * The already-spawned prefix is copied through **by reference** — the note objects are immutable
   * and already resolved, so re-resolving them would be the bug this function exists to prevent.
   * Only the tail is handed to the resolver. The boundary is found by bisection over the
   * time-ordered note list (`chart.ts` guarantees the order and a resolve never reorders), so the
   * cost is the suffix rather than the song.
   */
  const travelMs = config.travelMs;
  const notes = state.notes;
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (notes[mid].timeMs - travelMs <= state.songTimeMs) lo = mid + 1;
    else hi = mid;
  }
  if (lo === notes.length) return state;

  const resolved = resolveSpawnLanes(
    state.laneModel,
    notes.slice(lo) as readonly RelaneableNote[],
    travelMs,
    config.lanes,
    config.centre,
  );
  const endLanes = endLanesFor(config, state.laneModel, arcs);

  const tail = resolved.map(note => {
    const endLane = endLanes.get(note.index);
    return endLane === undefined ? note : { ...note, toLane: endLane };
  });

  return { ...state, notes: [...notes.slice(0, lo), ...tail] };
}

/** A zeroed tally, walked from `JUDGEMENTS` so a tier cannot be missed. */
function zeroCounts(): JudgementCounts {
  const counts = {} as JudgementCounts;
  for (const judgement of JUDGEMENTS) counts[judgement] = 0;
  return counts;
}

/** Restart: the same configuration, a run that has judged nothing. */
export function restart(state: GameplayState): GameplayState {
  return start({
    songId: state.config.songId,
    difficulty: state.config.difficulty,
    notes: state.config.notes,
    breakSection: state.config.breakSection,
    countdownEndMs: state.config.countdownEndMs,
    missGraceMs: state.config.missGraceMs,
    windows: state.config.windows,
    openingLanes: state.config.openingLanes,
    travelMs: state.config.travelMs,
    lanes: state.config.lanes,
    centre: state.config.centre,
  });
}

/* -------------------------------------------------------------------------- */
/* Pause                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Pause a live run. A run that has not started, or is over, is unaffected.
 *
 * # An open hold is settled at the pause instant
 *
 * A hold whose head was hit and whose tail is still to come cannot survive a pause.
 * Physical contact does not survive it either — the pause menu is a different screen, and
 * on a real interruption the finger is gone — so leaving the hold open would let its tail
 * resolve at `endTimeMs` as a hit nobody earned. The rule that settles it is the reducer's
 * existing early-release rule, measured at the instant the run is paused: contact is
 * treated as released *there*, so a hold paused inside the tail's tolerance is a Perfect,
 * one paused after a real sustain is one tier down, and one paused almost immediately is
 * the drop-out it is.
 *
 * The settlement can end the run: a hold resolved as a `miss` costs health, and a bar at
 * its floor fails. In that case `failed` stands and this returns it rather than a paused
 * run — a failure is not something a pause can undo.
 *
 * # An open lane change is settled as a Miss, because a pause is not a release
 *
 * The same argument, one step softer since the sustain rework. A pause ends contact exactly as a
 * lift does, so an arc is settled **at the pause instant, from where the finger was last seen** —
 * `resolveArc`'s seam — rather than as a flat Miss. A finger that had already crossed to the end pad
 * is judged on the crossing (Perfect inside the tail's tolerance, one tier down before it), and one
 * that had not is a Miss, which is what `laneChangeJudge` says about a gesture that never arrived.
 * `performed` follows the verdict, so a crossed arc still settles its lane.
 *
 * That is the hold's rule (`releaseAt`) at the pause instant, and it is what "a pause is not a
 * release" should have meant: the gesture is over because contact is, and the honest question is
 * what the player had done by then, not whether they were given a chance to finish.
 *
 * **`claimedPointers` is cleared with them**, for the same physical reason: a pause ends the
 * contact that carried it. Keeping the record across a pause would let a resumed finger inherit
 * "this press is already spent on a note" from before the menu.
 */
export function pause(state: GameplayState): GameplayState {
  if (state.status !== 'playing' && state.status !== 'countdown') return state;

  let settled = state;
  for (const note of settled.notes) {
    const hold = settled.openHolds[note.index];
    if (hold === undefined) continue;
    settled = releaseAt(settled, note, hold, settled.songTimeMs);
  }

  for (const note of settled.notes) {
    const arc = settled.openLaneChanges[note.index];
    if (arc === undefined) continue;
    settled = resolveArc(
      settled,
      note.index,
      { point: arc.lastPoint, pointMs: arc.lastPointMs, released: true },
      undefined,
      settled.trails[arc.pointerId],
    );
  }
  if (settled.status === 'failed') return settled;

  return { ...settled, status: 'paused', claimedPointers: {} };
}

/**
 * Resolve one open hold as released at `releaseTimeMs` — the early-release rule, factored
 * out so `releasePointer` and `pause` cannot spell the three cases differently.
 *
 * The verdict never looks at the press's *tier*, only at how long the hold was actually held:
 * inside the tail's tolerance is a Perfect, a real sustain that stopped early is one tier down,
 * and anything shorter is a tap on a hold and a Miss. A press far enough off to be a Miss never
 * reached here — `input` refuses to open the hold at all.
 */
function releaseAt(
  state: GameplayState,
  note: NoteInstance,
  hold: OpenHold,
  releaseTimeMs: number,
): GameplayState {
  let verdict: Judgement;
  if (note.endTimeMs !== undefined && releaseTimeMs >= note.endTimeMs - HOLD_TAIL_TOLERANCE_MS) {
    verdict = 'perfect';
  } else if (releaseTimeMs - hold.pressTimeMs >= HOLD_MIN_SUSTAIN_MS) {
    verdict = downgrade('perfect');
  } else {
    verdict = 'miss';
  }

  const openHolds = { ...state.openHolds };
  delete openHolds[note.index];
  const holdPointers = { ...state.holdPointers };
  delete holdPointers[hold.pointerId];

  /*
   * The press's instant, not the release's: a hold's timing is when its *head* was hit,
   * and the release is the tail. Scoring at the release would make every hold read
   * uniformly late by its duration — up to 0.9 s on the charts this build ships — which would swamp
   * the session mean and make the Offset recommendation nonsense.
   *
   * True for `pause`'s settlement as well as a real release: the pause settles a hold at
   * the instant it is paused, and that instant is not an input at all, so the only honest
   * delta is still the head's.
   */
  return resolveNote(
    { ...state, openHolds, holdPointers },
    note,
    verdict,
    undefined,
    { inputTimeMs: hold.pressTimeMs },
  );
}

/**
 * Resume a paused run.
 *
 * Always resumes into `playing`, even if the run was paused during its countdown: the
 * audio clock is what says how much time is left, and re-entering `countdown` for a
 * remaining 200 ms would show a countdown frame the player never hears. The alternative
 * (remembering the pre-pause status) is milestone 6's countdown animation's decision,
 * and it can be made there by holding the countdown end in the state it already has.
 */
export function resume(state: GameplayState): GameplayState {
  if (state.status !== 'paused') return state;
  return { ...state, status: 'playing' };
}

/* -------------------------------------------------------------------------- */
/* Judging one note                                                           */
/* -------------------------------------------------------------------------- */

/** Downgrade a hold's head verdict by exactly one tier. */
export function downgrade(judgement: Judgement): Judgement {
  const index = JUDGEMENTS.indexOf(judgement);
  // `miss` is the floor: there is nothing below it.
  return JUDGEMENTS[Math.min(index + 1, JUDGEMENTS.length - 1)];
}

/**
 * How a judgement was produced, for the diagnostics delta: the input's instant, and the instant it
 * is measured against.
 *
 * Both optional, and both meaningful only together. `anchorMs` defaults to `note.timeMs`, which is
 * the tap's anchor and the honest fallback for a type that has only one instant; a hold passes its
 * press as `inputTimeMs` against the same default (its head *is* `timeMs`), and a lane change passes
 * the release against `endTimeMs`. An auto-miss passes nothing.
 */
type JudgementInput = {
  /** When the input that earned this judgement happened, song ms. */
  readonly inputTimeMs?: number;
  /** What that instant is measured against — `note.timeMs` when omitted. */
  readonly anchorMs?: number;
};

/**
 * Record one note's final judgement and apply every consequence.
 *
 * The single place that touches score, combo, health and the counts, so no path can
 * apply one and forget another:
 *
 * - `score += noteScore(judgement, comboBefore, isBreak)` — the multiplier uses the
 *   combo *before* this note, so the first note of a chain is not paid at 1.1;
 * - `perfect`/`great`/`good` extend the combo, `bad`/`miss` reset it — the milestone's
 *   rule, and the reason `bad` is not a "half combo";
 * - health applies its delta with the floor and cap;
 * - a depleted bar ends the run as `failed`, and that is the only place `failed` is set.
 */
function resolveNote(
  state: GameplayState,
  note: NoteInstance,
  judgement: Judgement,
  wallClockMs: number | undefined,
  input?: JudgementInput,
): GameplayState {
  const comboBefore = state.combo;
  const scored = noteScore(judgement, comboBefore, note.type === 'break');
  const keepsCombo = judgement === 'perfect' || judgement === 'great' || judgement === 'good';
  const combo = keepsCombo ? comboBefore + 1 : 0;
  const applied = applyHealth(state.health, judgement);

  /*
   * The diagnostics delta, and only when an input caused this judgement.
   *
   * The anchor is per type and the caller supplies it: a tap is measured against its head, a hold
   * against its head's press (the tail's resolve instant is a time, not an input, so scoring a hold
   * at its tail would make every hold read uniformly early), and a lane change against its
   * **authored end**, which is the instant `laneChangeJudge` decides the gesture against. The default is
   * the note's own `timeMs`, because that is right for a tap and for a hold, and a caller that
   * forgets the anchor gets the note's head rather than a silently different number.
   *
   * An auto-miss passes nothing, and `undefined` is the honest answer — a delta invented for a note
   * nobody played would bias the mean toward "early" by exactly the amount the player never played.
   */
  const inputTimeMs = input?.inputTimeMs;
  const anchorMs = input?.anchorMs ?? note.timeMs;
  const timing: JudgedTiming | undefined =
    inputTimeMs === undefined || !Number.isFinite(inputTimeMs)
      ? undefined
      : {
          noteIndex: note.index,
          type: note.type,
          judgement,
          deltaMs: inputTimeMs - anchorMs,
        };

  const next: GameplayState = {
    ...state,
    judgements: { ...state.judgements, [note.index]: judgement },
    counts: withJudgement(state.counts, judgement),
    score: state.score + scored,
    combo,
    maxCombo: Math.max(state.maxCombo, combo),
    health: applied.health,
    // The HUD's one word. Set here rather than derived from `judgements`, whose numeric
    // keys iterate in index order rather than in arrival order — see the field's comment.
    lastJudgement: judgement,
    lastJudgedIndex: note.index,
    // The diagnostics' one timing. Set by the same statement so the two cannot disagree
    // about which note is newest; an auto-miss clears it rather than leaving the previous
    // note's delta looking like this one's.
    lastJudgedTiming: timing,
  };

  /*
   * # A completed chart cannot fail
   *
   * **Failure requires an unjudged note to remain.** The failure branch used to be unconditional —
   * `applied.depleted ? fail(...) : next` — and because it runs on the state being *produced*,
   * while `advanceTo`'s completion check runs after the event loop, a Miss that emptied the bar on
   * the chart's **last** note called `fail()` on a run that had already judged every note. The card
   * then read `outcome: 'failed'`, `grade: 'F'`, `stamp: 'failed'` and paid 0 coins — for a player
   * who finished the song. A hold or arc depleting on its tail reached the same state.
   *
   * So completion is tested *here*, against `next` rather than against the incoming `state`: `state`
   * is the run before this note was judged, so it would still see the note being judged as unjudged
   * and fail it — the same bug inverted and harder to spot. When every note is judged the run stays
   * `playing` at health 0, and `advanceTo`'s existing completion path clears it at `lastEndMs`.
   *
   * Two things this deliberately leaves alone:
   *
   * - **No health value is rewritten.** The bar stays at its floor; nothing pretends the run was
   *   healthier than it was. `result()` reports what actually happened.
   * - **`fail()` is not made unreachable.** It stays the answer for every run with a note still to
   *   play, and it is the only place `failed` is set.
   *
   * `advanceTo` keeps its own *two* conditions (all judged **and** past the last end). They are not
   * redundant: an arc judged at an early release is judged before its authored `endTimeMs`, so "all
   * judged" does not imply "past the last end".
   */
  if (!applied.depleted) return next;
  if (chartComplete(next)) return next;
  return fail(next, wallClockMs);
}

/**
 * Is every note in the chart judged — i.e. has the chart been **completed**?
 *
 * The one statement of completion in this module, read by both `resolveNote` (which must not fail a
 * completed run) and `advanceTo` (which clears one). Spelling it once is what keeps the two from
 * disagreeing about the instant a chart becomes complete, which is exactly the seam the invariant
 * lives on.
 *
 * Note what it does **not** say: nothing about song time. A chart can be fully judged before the
 * song reaches its last note's authored end — an arc released early, or a hold whose tail resolves
 * after a later tap — which is why `advanceTo` checks this *and* `time >= lastEndMs` before it
 * clears. Completion is about the judgements; clearing is about the clock.
 */
function chartComplete(state: GameplayState): boolean {
  return state.notes.every(note => state.judgements[note.index] !== undefined);
}

/**
 * End the run as failed.
 *
 * **A run that has judged every note cannot fail — that rule lives in `resolveNote`, not here.**
 * `fail` still means what it always meant, and every run with a note left to play still reaches it
 * on the same conditions.
 *
 * **Notes the player never reached are not judged.** This used to stamp every unjudged note
 * `miss`, which made a run that died 20 notes in report the other 380 as misses — the reported
 * "on failure, everything that never flew by is counted as a miss". A note that never reached the
 * judgement line was not missed by anybody; it was never played. So the card describes the portion
 * of the chart the player actually reached, and `result()`'s invariant is about the judgements
 * that exist rather than about the chart's length.
 *
 * Health is not applied again — the bar is already at its floor, and re-applying `−8` per note
 * would be a lie about how far below zero it went.
 *
 * The open holds and the open lane changes are dropped rather than resolved: the run is over, its
 * pointer set is gone, and a hold that was being sustained — or an arc whose release never came —
 * has no tail left to judge.
 */
function fail(state: GameplayState, wallClockMs: number | undefined): GameplayState {
  if (state.status === 'failed') return state;

  return {
    ...state,
    status: 'failed',
    combo: 0,
    openHolds: {},
    openLaneChanges: {},
    holdPointers: {},
    claimedPointers: {},
    finishedAtMs: wallClockMs,
  };
}

/**
 * End the run as cleared.
 *
 * Reached when every note has a judgement *and* the song has played past the last
 * note's end — the second condition is what keeps a hold missed at its head from
 * showing SONG CLEAR over a verse the player is still hearing.
 */
function clear(state: GameplayState, wallClockMs: number | undefined): GameplayState {
  return { ...state, status: 'cleared', finishedAtMs: wallClockMs };
}

/* -------------------------------------------------------------------------- */
/* Input                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * The claimable subset of an already-narrowed note list: not judged, and not currently open.
 *
 * Takes the list rather than reading `state.notes` so the input path can filter the few notes
 * inside its claim window (`notesInClaimWindow`) without spreading the whole state to pretend they
 * are the whole chart — that spread was itself a per-pointer-sample allocation on the path this
 * work exists to shorten.
 *
 * **Open lane changes are dropped as well as open holds**, and that is not symmetrical bookkeeping:
 * `openLaneChanges` is keyed by note index, so without this a *second* finger pressing the same arc's
 * head would overwrite the first finger's entry and silently steal the gesture — the first finger's
 * release would then find nothing to judge. A hold cannot be stolen this way (its pointer is checked
 * before the claim), and an arc must not be either.
 */
function pendingAmong(state: GameplayState, notes: readonly NoteInstance[]): NoteInstance[] {
  return notes.filter(
    note =>
      state.judgements[note.index] === undefined &&
      state.openHolds[note.index] === undefined &&
      state.openLaneChanges[note.index] === undefined,
  );
}

/**
 * The notes whose claim window could contain `inputTimeMs` — the input path's windowed scan.
 *
 * `input()` used to build a `Set` from every judgement in the run and filter the **whole chart**
 * on every pointer sample. A flick's `move` stream arrives at ~100 Hz, so on Neon Skyline Expert
 * that was ~200 notes visited and a 200-entry `Set` allocated a hundred times a second — on the
 * one path whose latency the player actually feels. This returns the handful of notes that could
 * possibly be claimed instead, so the work is bounded by the window rather than by the song.
 *
 * # Why a binary search is sound here
 *
 * `state.notes` is in strictly increasing `timeMs` order: `chart.ts` refuses a chart that is not,
 * and resolving (`lanes.ts#resolveSpawnLanes`) re-lanes a note without reordering or
 * renumbering it. So both edges can be found by bisection, and the result is exactly "every note
 * whose hit time is within `bad + grace` of the sample".
 *
 * # The span is deliberately the widest one in play
 *
 * `claimNote` defaults its grace to `MISS_GRACE_MS` while expiry uses `config.missGraceMs`, and a
 * caller may one day set them apart. Taking the larger keeps this a **superset** of what
 * `claimNote` would accept, so windowing can narrow the work but can never change a claim —
 * which is the only property that matters here.
 */
function notesInClaimWindow(state: GameplayState, inputTimeMs: number): readonly NoteInstance[] {
  const notes = state.notes;
  if (notes.length === 0 || !Number.isFinite(inputTimeMs)) return notes;

  const span = state.config.windows.bad + Math.max(MISS_GRACE_MS, state.config.missGraceMs);
  const from = inputTimeMs - span;
  const to = inputTimeMs + span;

  /** First index whose `timeMs` is `>= bound`. */
  const lowerBound = (bound: number): number => {
    let lo = 0;
    let hi = notes.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (notes[mid].timeMs < bound) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  const start = lowerBound(from);
  // `to + 1` would be wrong for fractional times; bisect the inclusive upper edge instead.
  let lo = start;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (notes[mid].timeMs <= to) lo = mid + 1;
    else hi = mid;
  }

  return start === 0 && lo === notes.length ? notes : notes.slice(start, lo);
}

/**
 * One pointer sample, reduced.
 *
 * - `down` / `move` try to claim a note. A claimed hold or lane change **opens** rather than
 *   judging, so its verdict can be decided later — at its tail for a hold, at its release for an
 *   arc, because the press itself earns nothing on either.
 * - `up` resolves whatever this pointer owns: a hold by the early-release rule, and an arc by
 *   `laneChangeJudge`, on the same release if a finger somehow owns both.
 * - a `move` from a pointer that already owns an arc only updates that arc's `lastPoint`, so the
 *   clock knows where the finger was resting when the note's authored end arrives.
 *
 * A sample in any status other than `playing` is ignored (the input layer keeps
 * collecting trails during the countdown so the first flick has history, but nothing
 * is judged until play starts). Trails are recorded in every status for that reason —
 * **except while paused**, where the sample is dropped whole: song time does not advance
 * during a pause, so a trail recorded there would never age out of `GESTURE_TRAIL_MS` and
 * a stale finger could lend its velocity to the first flick after resume.
 *
 * A pointer that is already sustaining a hold claims nothing else (phase-3 plan risk
 * 6): one finger cannot both hold a note and flick another, and letting its `move`
 * samples claim would make the second note depend on where the held finger drifted.
 * The other finger is unaffected, which is what the two-pointer test pins.
 *
 * **A pointer with an open lane change claims nothing else either**, and that rule is
 * load-bearing rather than a symmetry: an arc is a drag from one target to another, so its path
 * crosses the targets of whatever else is landing on the way. Without the rule, dragging through
 * a tap's target would tap it as a side effect of a gesture the player was already making.
 *
 * `wallClockMs` is injected for the same reason `advanceTo`'s is: a run can fail on an
 * input (a Miss that empties the bar), and the result's `finishedAtMs` must then be
 * the caller's frame time rather than a `Date.now()` read inside a pure reducer.
 */
export function input(state: GameplayState, sample: PointerSample, wallClockMs?: number): GameplayState {
  // A paused run records nothing, trail included — see the trailing paragraph of the
  // comment above. Dropping the sample whole is the only way a trail cannot outlive the
  // pause: song time does not move while paused, so nothing would age it out.
  if (state.status === 'paused') return state;

  const trail = appendPointerSample(state.trails[sample.pointerId], sample, GESTURE_TRAIL_MS);
  let withTrail: GameplayState = {
    ...state,
    trails: { ...state.trails, [sample.pointerId]: trail },
  };

  // The run may already be live at this sample's own instant even though the reducer has not been
  // ticked out of the countdown yet — see `pastCountdown`. Without this line the sample below is
  // discarded, and the note it was aimed at is neither claimed nor missed.
  withTrail = pastCountdown(withTrail, sample);

  if (withTrail.status !== 'playing') return withTrail;

  if (sample.phase === 'up') return releasePointer(withTrail, sample, wallClockMs);

  // Already holding something: this pointer's job is to finish that gesture, not to start or judge
  // another.
  if (withTrail.holdPointers[sample.pointerId] !== undefined) return withTrail;

  /*
   * Tracing an arc: the sample's only job is to move the arc's decision point.
   *
   * `lastPoint` is what answers "where was the finger when the note's authored end ran out?", and
   * it cannot be read off the trail at that moment: a finger resting still on the end pad sends no
   * samples, and the trail only retains `GESTURE_TRAIL_MS`. So every sample from the owning pointer
   * updates it here, and the arc resolves it as a miss rather than starting anything else — the arc
   * is a drag across the playfield, and its path crosses the targets of whatever else is landing on
   * the way.
   */
  const openArc = openArcFor(withTrail, sample.pointerId);
  if (openArc !== undefined) {
    const arc = withTrail.openLaneChanges[openArc];
    if (arc === undefined) return withTrail;
    return {
      ...withTrail,
      openLaneChanges: {
        ...withTrail.openLaneChanges,
        [openArc]: { ...arc, lastPoint: sample.point, lastPointMs: sample.timeMs },
      },
    };
  }

  /*
   * Only the notes that could possibly be claimed at this instant are offered to `claimNote`.
   *
   * This used to build a `Set` of every judgement in the run and filter the whole chart — on the
   * `move` stream of a flick that is ~100 times a second over ~200 notes, with a fresh Set each
   * time. `notesInClaimWindow` bisects the (time-ordered) note list instead, so the cost is the
   * few notes inside `bad + grace` rather than the length of the song.
   *
   * The `claimed` set is scoped to that same window rather than to the run, for the same reason:
   * the old line narrowed the candidate scan and then still materialised a `Set` of every
   * judgement in the song, per sample, which was the one allocation on this path that grew with
   * the chart. A note outside the window cannot be claimed at this instant, so windowing this set
   * cannot change an outcome — and `pendingAmong` has already dropped judged and open-held notes,
   * which is why this is belt-and-braces rather than the mechanism.
   */
  const inWindow = notesInClaimWindow(withTrail, sample.timeMs);
  const judged = new Set<number>();
  for (const note of inWindow) {
    if (withTrail.judgements[note.index] !== undefined) judged.add(note.index);
  }

  const { claimed } = claimNote(pendingAmong(withTrail, inWindow), sample, trail, {
    windows: withTrail.config.windows,
    breakSection: withTrail.config.breakSection,
    claimed: judged,
  });
  const lateInput = withTrail.lateInputCount + lateInputArrivals(withTrail, sample);
  if (!claimed) {
    /*
     * Nothing to judge. The sample's only other effect is the late-input tally above, so the state
     * is returned with that and nothing else.
     *
     * It used to be offered to the **row swipe** recogniser here, which is why claim order was
     * load-bearing: a sample that could hit a note had to hit it, or a slide up a lane would read as
     * a row change. §4.2 deletes the free-standing swipe, so there is no second gesture for a spare
     * sample to be — a pointer that claims nothing has done nothing.
     */
    return { ...withTrail, lateInputCount: lateInput };
  }

  // Remember that this pointer's press was spent on a note, whatever the note type. Cleared on
  // release with the trail, so the next press is a fresh gesture.
  const claimedPointers = { ...withTrail.claimedPointers, [sample.pointerId]: claimed.index };
  const withClaim: GameplayState = { ...withTrail, claimedPointers, lateInputCount: lateInput };

  const verdict = judgementFor(claimed.timeMs, sample.timeMs, withTrail.config.windows);

  // A hold inside the grace but past its Bad window is a `miss` and needs no tail: the
  // press was not a hit, so there is nothing to sustain. This is now the *only* place the
  // head's timing decides a hold: inside the Bad window the press opens the hold and the
  // sustain decides the verdict (see the file header), so the tier computed above is used
  // as a gate and never stored.
  if (claimed.type === 'hold' && verdict !== 'miss') {
    const openHolds = {
      ...withClaim.openHolds,
      [claimed.index]: { pointerId: sample.pointerId, pressTimeMs: sample.timeMs },
    };
    const holdPointers = { ...withClaim.holdPointers, [sample.pointerId]: claimed.index };
    return { ...withClaim, openHolds, holdPointers };
  }

  /*
   * A lane change opens on **any** successful claim, including one inside the grace but past the
   * head's Bad window — deliberately unlike the hold branch above.
   *
   * The hold needs a non-miss head because its head *is* part of its gesture: a press 200 ms late is
   * already a Miss with nothing left to sustain. An arc's press carries no verdict at all; the
   * gesture is judged by where the finger ends up (`judgement.ts#laneChangeJudge`). So a long arc
   * pressed 200 ms late can still cross to the end pad before its authored end and be performed, and
   * refusing to open it here would throw that away. `judgementFor`'s `verdict` above is therefore
   * computed for a hold's benefit only and must not gate an arc.
   *
   * A `laneChange` with no `endTimeMs` cannot be judged as an arc at all — `plannedArcs` skipped it,
   * so it names no change and `laneChangeJudge` would throw — and falls through to the tap path
   * below, which is the honest reading of a note that names no arc.
   */
  if (claimed.type === 'laneChange' && claimed.endTimeMs !== undefined) {
    return {
      ...withClaim,
      openLaneChanges: {
        ...withClaim.openLaneChanges,
        [claimed.index]: {
          pointerId: sample.pointerId,
          pressTimeMs: sample.timeMs,
          pressPoint: sample.point,
          lastPoint: sample.point,
          lastPointMs: sample.timeMs,
        },
      },
    };
  }

  return resolveNote(withClaim, claimed, verdict, wallClockMs, { inputTimeMs: sample.timeMs });
}

/**
 * The run, if this input's own instant is enough to have started play — else the run unchanged.
 *
 * # The bug this closes
 *
 * `input()` returned before judging anything unless the status was already `playing`. The
 * transition out of `countdown` happens inside `advanceTo`, which runs on the route's
 * `requestAnimationFrame` tick — so a JS thread busy enough to starve that tick leaves the run in
 * `countdown` while the **UI runtime** keeps drawing notes at sixty frames a second. The player
 * then taps a note that is visibly on its target, the sample reaches this function, and it is
 * silently discarded: not claimed, not rejected, not counted. And because `advanceTo` is also what
 * auto-misses expired notes, nothing is charged as a Miss either. That is the report exactly —
 * "the notes fly by, but the UI does not allow the user to hit them, and it does not count them as
 * misses either" — and it was one early `return` that promised it was harmless.
 *
 * # Why promoting here is the right fix rather than a patch
 *
 * A touch carries the instant it *happened*, and that instant is ground truth about whether play
 * has started: if it is at or past `countdownEndMs`, the song is into its first note whether or
 * not React has processed the transition. Judging the sample against the run's own clock would
 * make the outcome depend on frame pacing — the exact property the chunk-independence test exists
 * to forbid — so the status is promoted from the sample's instant and nothing else changes.
 *
 * `songTimeMs` is deliberately **not** raised here. Promoting it from an input would let one stale
 * or bogus timestamp jump the session's clock forward and expire every note in between; the tick is
 * what advances time, and it will next run. All this does is stop the run from refusing to judge a
 * sample it can see is live.
 *
 * Only `countdown` is promoted. A `paused` run was already dropped by `input` (its clock is frozen,
 * so "past the pre-roll" may be true of the wall clock and false of the song), and a `cleared` or
 * `failed` run must never accept another judgement.
 *
 * An `up` is not promoted: a release is only meaningful for a hold this run opened, and a hold
 * cannot be open before play began. Leaving it alone also keeps "the first thing the countdown
 * accepts is a press" true, which is what the regression test pins.
 */
function pastCountdown(state: GameplayState, sample: PointerSample): GameplayState {
  if (state.status !== 'countdown') return state;
  if (sample.phase === 'up') return state;
  if (!Number.isFinite(sample.timeMs)) return state;
  if (!(sample.timeMs >= state.config.countdownEndMs)) return state;
  return { ...state, status: 'playing' };
}

/**
 * Whether this input arrived to find the note it was aimed at **already Missed** — the
 * diagnostics overlay's JS-thread number (milestone 8).
 *
 * Returns 0 or 1: the count is over *inputs*, not over notes. An input can be near two
 * missed notes at once (consecutive notes are 178 ms apart against a ±160 ms window) and
 * it is still one late input.
 *
 * # How "already Missed" is detected, and why it is not `claimNote`'s rejection list
 *
 * `pendingAmong` filters judged notes out, so a note the clock auto-missed never reaches
 * `claimNote` and can never produce an `already-claimed` rejection. The only way to see
 * it is to ask the state directly: **for each note already judged `miss`, could this
 * input's own instant have claimed it if it had arrived on time?** If yes, the input was
 * in the right place at the right time and the *note* had already been taken away by the
 * clock — which is precisely "the JS thread delivered this too late".
 *
 * Only `down` samples are asked. A `move` is the flick and lane-change stream at ~100 Hz and
 * asking it this question would count one late gesture dozens of times; a press is the
 * one edge that unambiguously means "I am hitting this note".
 *
 * # It changes no judgement
 *
 * The function reads `judgements`, `config` and the sample, and returns a number. Nothing
 * about what the input claimed, what tier it earned or whether the run failed depends on
 * it — the overlay prints it and the tuning pass reads it, and that is all.
 */
function lateInputArrivals(state: GameplayState, sample: PointerSample): number {
  if (sample.phase !== 'down') return 0;
  const { windows } = state.config;

  /*
   * Scanned over the claim window rather than the whole chart, for the same reason `input()`
   * windows its claim: an input far from every note in time cannot be a late arrival to one, and
   * this runs on every press. The window is `bad + grace` around the sample, which is exactly
   * `isWithinWindow`'s test below — so the narrowing is a subset of the same predicate and the
   * count cannot change.
   */
  for (const note of notesInClaimWindow(state, sample.timeMs)) {
    if (state.judgements[note.index] !== 'miss') continue;
    if (!isWithinWindow(note.timeMs, sample.timeMs, windows, state.config.missGraceMs)) continue;
    if (pointDistance(sample.point, note.target) > hitRadiusPxFor(note.type)) continue;

    if (note.type === 'break') {
      const section = state.config.breakSection;
      if (!section || sample.timeMs < section.startMs || sample.timeMs > section.endMs) continue;
    }

    return 1;
  }
  return 0;
}

/**
 * Euclidean distance between two design-px points.
 *
 * Three lines, local, rather than exported from `geometry.ts`: `judgement.ts` keeps the
 * same helper private for the same reason, and widening another milestone's module to
 * share three lines of arithmetic is a change that file's header does not ask for.
 */
function pointDistance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * The note index of the arc `pointerId` is currently tracing, or `undefined` when it is free.
 *
 * A scan of `openLaneChanges` rather than a mirror `laneChangePointers` record, kept short because
 * it must not allocate on the per-sample path: `for…in` over the open arcs, bounded by the number
 * of fingers down, and no `Object.values` array. A second record would also be a second thing to
 * keep in step with `openLaneChanges` — the drift this deliberately does not risk.
 *
 * It answers exactly one question — "has this pointer already spent its press on an arc?" — which
 * is the busy check `input` applies before offering anything to `claimNote`.
 */
function openArcFor(state: GameplayState, pointerId: number): number | undefined {
  const arcs = state.openLaneChanges;
  for (const key in arcs) {
    if (arcs[Number(key)].pointerId === pointerId) return Number(key);
  }
  return undefined;
}

/**
 * The hit target of the lane an arc **effectively ends on** — the point a release must land near.
 *
 * `note.toLane` on a resolved note is already the refolded end lane (D5), so this is a lookup and
 * never a refold: the arc's playable end was decided when the note was resolved, and the release is
 * judged against the lane the player was shown. A lane id outside the run's own table falls back to
 * the reference layout's geometry, which is unreachable for a validated chart and keeps a
 * hand-built fixture from throwing.
 */
function endTargetFor(state: GameplayState, note: NoteInstance): Point | undefined {
  const endLane = note.toLane;
  if (endLane === undefined) return undefined;
  const lane = state.config.lanes.find(candidate => candidate.id === endLane);
  return hitTargetCentre(lane ?? laneById(endLane));
}

/**
 * Release a pointer: resolve the hold it owns **and** the arc it is tracing, on one `up`.
 *
 * A finger is one gesture, but the reducer has two things it can be doing, and a release must end
 * whichever it finds — both if a caller somehow arranged that, since neither resolves the other.
 *
 * The hold's three cases are phase-3 plan decision 3's, as the sustain rework reads them, in order:
 * the release is at or past the tail's tolerance (**Perfect**, whatever the press scored), the
 * release came after a real sustain (one tier down), or the pointer never really held the note (a
 * Miss). `releaseAt` owns that rule, so the release and the pause-time settlement cannot disagree.
 *
 * The arc is `judgement.ts#laneChangeJudge`'s: the verdict comes from where the finger is at the
 * release and whether it crossed, `performed` from that plus real travel. Its verdict is recorded
 * through `resolveNote` with `anchorMs: note.endTimeMs` — the release-against-end delta the
 * diagnostics overlay plots — and when it performed, the lane model is marked and the unspawned
 * notes are re-resolved (D6/D7). A release that performed nothing changes no routing at all, which
 * is `lanes.ts`'s claim that a missed arc reverts by adding and removing nothing.
 *
 * **The trail is read before it is dropped.** The release sample is appended by `input` before it
 * dispatches here, so the trail's last sample is the release itself and the whole point of keeping
 * it is what `measureMotion` reads out of it. A release also drops the trail after that: the next
 * press on the same id is a new gesture, and a stale trail would let it inherit the previous one's
 * speed.
 */
function releasePointer(
  state: GameplayState,
  sample: PointerSample,
  wallClockMs?: number,
): GameplayState {
  // Read what the gesture earned before the evidence is thrown away.
  const trail = state.trails[sample.pointerId];

  const trails = { ...state.trails };
  delete trails[sample.pointerId];
  // The press is over, so the pointer's "already spent on a note" mark goes with it: the next
  // press on the same id is a fresh gesture and may claim a note.
  const claimedPointers = { ...state.claimedPointers };
  delete claimedPointers[sample.pointerId];

  let next: GameplayState = { ...state, trails, claimedPointers };

  /*
   * The hold first, because it is the branch that can end the run: a Miss that empties the bar sets
   * `failed`, and the arc loop below then sees a finished run. A release can fail the run, and
   * `finishedAtMs` must be the caller's frame time — `releaseAt` is shared with `pause`, which has
   * no frame.
   */
  const noteIndex = next.holdPointers[sample.pointerId];
  if (noteIndex !== undefined) {
    const hold = next.openHolds[noteIndex];
    const holdNote = next.notes.find(candidate => candidate.index === noteIndex);
    if (hold && holdNote && holdNote.endTimeMs !== undefined) {
      next = releaseAt(next, holdNote, hold, sample.timeMs);
      if (next.status === 'failed' && next.finishedAtMs === undefined) {
        next = { ...next, finishedAtMs: wallClockMs };
      }
    }
  }

  const arcIndex = openArcFor(next, sample.pointerId);
  if (arcIndex === undefined) return next;

  const arc = next.openLaneChanges[arcIndex];
  if (arc === undefined) return next;

  /*
   * The release decides the arc at its own point and instant. Both are passed explicitly rather than
   * left for the judge to dig out of the trail, because the clock's tail decision below has neither
   * — see `resolveArc`. The trail goes with them: it holds the travel evidence, and this function
   * dropped it from the state a few lines up.
   */
  return resolveArc(
    next,
    arcIndex,
    { point: sample.point, pointMs: sample.timeMs, released: true },
    wallClockMs,
    trail,
  );
}

/**
 * Resolve one open lane change — the single place its verdict, its diagnostics record and its lane
 * settlement are applied, so the release path and the clock's tail cannot spell them differently.
 *
 * `decision` is where the finger was and when, and whether it let go. The two callers are the two
 * ways a gesture ends:
 *
 * - `releasePointer` — the finger lifted, so `decision` is the `up` sample itself;
 * - `advanceTo`'s arc tail — the note's authored end passed with the finger still down, so
 *   `decision` is the arc's `lastPoint`/`lastPointMs`. **`released: false` is not a failure**: the
 *   finger is on the end pad and the crossing happened, which is exactly the gesture the note asked
 *   for. This is the case that used to be unreachable — an arc nobody lifted could never resolve,
 *   and because an open arc is skipped by the expiry scan *and* blocks `allJudged`, such a run could
 *   never clear at all.
 *
 * A decision with no input instant — the tail, from a finger that never sent a final sample — passes
 * `inputTimeMs: undefined`, the auto-miss posture: there is no measurement to plot, and inventing
 * one at the clock's instant would put a number in the timing histogram that the player did not
 * produce.
 */
function resolveArc(
  state: GameplayState,
  arcIndex: number,
  decision: LaneChangeDecision,
  wallClockMs?: number,
  /** The pointer's trail, for the travel test. Read by the caller **before** it drops it. */
  trail?: PointerTrail,
): GameplayState {
  const note = state.notes.find(candidate => candidate.index === arcIndex);
  const openLaneChanges = { ...state.openLaneChanges };
  delete openLaneChanges[arcIndex];

  // Unreachable from `input` (an arc only opens with an `endTimeMs`, and a resolved note at that
  // index is the one it opened on), and dropping the gesture is the honest answer if it happens.
  const endTarget = note === undefined ? undefined : endTargetFor(state, note);
  if (!note || note.endTimeMs === undefined || endTarget === undefined) {
    return { ...state, openLaneChanges };
  }

  const arc = state.openLaneChanges[arcIndex];
  const verdict = laneChangeJudge(note, decision, trail, endTarget, { pressPoint: arc?.pressPoint });

  let next = resolveNote({ ...state, openLaneChanges }, note, verdict.judgement, wallClockMs, {
    inputTimeMs: decision.pointMs,
    anchorMs: note.endTimeMs,
  });
  if (next.status === 'failed' && next.finishedAtMs === undefined) {
    next = { ...next, finishedAtMs: wallClockMs };
  }

  if (!verdict.performed) return next;

  /*
   * The arc moved the lane. `markPerformed` records it **on the model**, and `reResolveFrom` folds
   * the notes that have not spawned yet onto the new set (D6: the lane settled at its authored end,
   * so already-spawned notes keep the lane they were drawn on — see `reResolveFrom`).
   *
   * The change index is the arc's position in `plannedArcs`, which is its position in
   * `laneModel.changes` by construction: `start` builds the one from the other, in chart order, with
   * no filtering between them.
   */
  const arcs = plannedArcs(next.config.notes);
  const changeIndex = arcs.findIndex(candidate => candidate.index === arcIndex);
  if (changeIndex === -1) return next;

  return reResolveFrom({ ...next, laneModel: markPerformed(next.laneModel, changeIndex) });
}

/* -------------------------------------------------------------------------- */
/* Time                                                                       */
/* -------------------------------------------------------------------------- */

/**
 * The instant a note is judged at, for expiry — D8's per-type anchor.
 *
 * A lane change is decided at its **authored end** (`judgement.ts#laneChangeJudge`, and the clock's
 * arc-tail event, both measure against it), so its expiry has to be anchored there too: anchoring it
 * on `timeMs` would
 * auto-miss every arc while the player was still tracing it, up to two bars early. Every other type
 * is judged at its head, so `timeMs` is right for them — a hold's head is what the tail's tolerance
 * and its release rule are both measured from.
 */
function expiryAnchorMs(note: NoteInstance): number {
  return note.type === 'laneChange' && note.endTimeMs !== undefined ? note.endTimeMs : note.timeMs;
}

/**
 * Re-resolve the unspawned notes if this frame crossed a **performed** arc's authored settle — D7's
 * second trigger.
 *
 * `performed` can become true after the instant it applies to (a release inside the Bad window can
 * land after the authored end), and `lanes.ts` then makes the lane have been open or closed *since
 * the authored end* with no mutation of history. What that leaves behind is the notes that spawned
 * in the gap: they were routed against the pre-settlement set and must keep it, while notes that
 * have not spawned must fold onto the new one. `reResolveFrom` is exactly that split, so this
 * function's whole job is deciding whether to call it.
 *
 * The test is over the model's changes — 1–4 of them — and never over the chart: `plannedArcs`
 * (an O(notes) scan) runs only when a trigger fires, which is at most once per performed arc per
 * run. A repeated frame that has already crossed the settle does not fire again, because the
 * comparison is against the *previous* song time.
 */
function reResolveSettledArcs(state: GameplayState, previousSongTimeMs: number): GameplayState {
  for (const change of state.laneModel.changes) {
    if (!change.performed) continue;
    const settledMs = change.spec.timeMs + change.spec.durationMs;
    if (settledMs > previousSongTimeMs && settledMs <= state.songTimeMs) {
      return reResolveFrom(state);
    }
  }
  return state;
}

/**
 * Advance the run to `songTimeMs`.
 *
 * Everything that can happen without an input happens here, in **resolution-time
 * order**: a hold's tail, a note's expiry, and (when it is reached) the countdown's
 * end. Sorting by the instant each event is due is what makes the order independent of
 * how the caller chunks its frames — a doubled frame and two single frames must produce
 * the same state, or combo and score would depend on the frame rate.
 *
 * Idempotent: a repeated `songTimeMs` returns the identical state object. That is the
 * guard phase-3 plan milestone 6 names ("a doubled frame cannot double-judge").
 *
 * `wallClockMs` is the epoch ms that becomes `finishedAtMs` if this call ends the run —
 * injected for the reason in the header. When omitted, a finished run leaves
 * `finishedAtMs` unset and `result()` reports `0`.
 */
export function advanceTo(
  state: GameplayState,
  songTimeMs: number,
  wallClockMs?: number,
): GameplayState {
  // Paused means frozen: the identical object, so song time does not move, nothing is
  // judged and the note cursor stays where the player left it. The route also stops
  // reading the clock while paused; this is the statement a test can pin, and it is what
  // makes resume re-anchor on the first post-resume sample rather than replay the gap.
  if (state.status === 'paused') return state;
  if (!Number.isFinite(songTimeMs)) return state;
  // Monotone, and idempotent at the same instant for a live run. The countdown is the
  // one status where a repeated instant can still change the state — it is the
  // transition out of `countdown` — so it is checked first and then flat.
  const time = Math.max(state.songTimeMs, songTimeMs);
  if (time === state.songTimeMs && state.status !== 'countdown') return state;

  let next: GameplayState = { ...state, songTimeMs: time };

  if (next.status === 'countdown' && time >= next.config.countdownEndMs) {
    next = { ...next, status: 'playing' };
  }
  if (next.status !== 'playing') return next;

  // Events due at or before `time`, in the order they are due. Two events at the same
  // instant are ordered tail-before-expiry, and both before a later one — a stable
  // total order so the reducer is a function of the time, not of the chunking.
  type Due =
    | { at: number; kind: 'tail'; note: NoteInstance }
    | { at: number; kind: 'arc-tail'; note: NoteInstance }
    | { at: number; kind: 'expiry'; note: NoteInstance };

  const due: Due[] = [];

  /*
   * Open holds first — at most as many as there are fingers, and usually zero.
   *
   * They cannot be found by the expiry scan below: a hold's tail is due at its `endTimeMs`, which
   * can be well past its head's time, so it is not reachable by walking forward until a note stops
   * being expired. The scan is over `notes` rather than over `Object.keys(openHolds)` on purpose —
   * that would index `notes` by note index and silently assume the indices are dense from zero,
   * which nothing in this module promises. It is O(n), but it is **skipped entirely** on the
   * common frame, because a run has no open holds unless a finger is down.
   */
  if (Object.keys(next.openHolds).length > 0) {
    for (const note of next.notes) {
      if (next.openHolds[note.index] === undefined) continue;
      if (note.endTimeMs === undefined) continue;
      /*
       * Due at `endTimeMs + HOLD_TAIL_GRACE_MS`, **exclusive**, so a release the JS thread delivers
       * a frame late still decides the tail on its own timestamp. See `HOLD_TAIL_GRACE_MS`: without
       * the grace the clock wins the race and scores a dropped hold as Perfect. The comparison is
       * `>` for `isExpired`'s reason — the due instant is the last one the input could still claim.
       */
      const dueAt = note.endTimeMs + HOLD_TAIL_GRACE_MS;
      if (time > dueAt) due.push({ at: dueAt, kind: 'tail', note });
    }
  }

  /*
   * Open arcs next, for `HOLD_TAIL_GRACE_MS`'s reason one type over.
   *
   * An arc whose finger is still down at its authored end has to be decided by the clock, or it is
   * never decided at all: the expiry scan skips an open arc (D8) and `allJudged` cannot be true
   * while one is open, so a run where the player never lifted the finger could not clear. The
   * decision uses the arc's own `lastPoint`, so it asks "was the finger on the end pad when the note
   * ran out?" — a question the trail cannot answer, because a finger resting still sends nothing.
   *
   * Due at `endTimeMs + LANE_CHANGE_TAIL_GRACE_MS`, exclusive, so an `up` the JS thread delivers a
   * frame late still decides on its own timestamp, and gated on `endTimeMs + offset` being passed —
   * the same conservative form the expiry scan breaks on — so no later expiry can be skipped.
   */
  if (Object.keys(next.openLaneChanges).length > 0) {
    for (const note of next.notes) {
      if (next.openLaneChanges[note.index] === undefined) continue;
      if (note.endTimeMs === undefined) continue;
      const dueAt = note.endTimeMs + LANE_CHANGE_TAIL_GRACE_MS;
      if (time > dueAt) due.push({ at: dueAt, kind: 'arc-tail', note });
    }
  }

  /*
   * Expiries, with an **early break** rather than a whole-chart scan.
   *
   * `isExpired` is monotone in the note's time, and note times increase with index, so the first
   * note that has *not* expired ends the search: every later note is even further in the future.
   * That turns the common frame — nothing due — into one cheap lookup per note plus a single
   * failed comparison, and allocates nothing at all. The old code walked all ~200 notes twice and
   * `.every()`/`.reduce()`d them again on every frame.
   *
   * # The expiry offset is hoisted out of the loop, and derived rather than restated
   *
   * `bad + grace` is the same number for every note in a run — the windows are the tier's and the
   * grace is the run's configuration — so reading it off `next.config` inside the loop was ~200
   * property-chain walks and an `isExpired` call per frame for a constant. `expiryMsFor(0, …)` is
   * `0 + bad + grace`, i.e. exactly the offset `isExpired` adds to a note's time, so the hoist
   * keeps one source of truth for the arithmetic instead of restating it here. The exclusive
   * comparison (`>`, not `>=`) is `isExpired`'s rule: a note expires strictly *after* its expiry
   * instant, because that instant is the last one an input could still claim it at.
   *
   * # Why there is no cursor
   *
   * The plan for this work proposed carrying a "first note not yet resolved" cursor in the state to
   * skip the judged prefix outright. That is deliberately **not** done: it would add derived state
   * to a pure reducer whose central guarantee is that the outcome is a function of the time and not
   * of the chunking, and the prefix it would skip is a few hundred object lookups on a path that
   * runs once per frame — not on the input path, whose latency the player actually feels. The
   * scaling allocation on *that* path (the per-sample `judged` set) is fixed in `input()`; this loop
   * allocates nothing, and the honest engineering call is to leave a correct O(n) frame scan alone
   * rather than trade a proven invariant for it.
   *
   * # The anchor is per type, and the early break stays on the conservative bound (D8)
   *
   * A lane change is judged at its **authored end**, up to two bars after its head, so anchoring its
   * expiry on `timeMs` would auto-miss every arc while the player is still tracing it. Its expiry is
   * therefore `endTimeMs + offset`; every other type keeps `timeMs + offset` (a hold's head is what
   * is judged at its head, so `timeMs` is right for it).
   *
   * The **break** stays where it was — on `timeMs + offset`, the conservative bound — and that is
   * what keeps it sound. For any later note `timeMs' >= timeMs`, so its real expiry is either
   * `timeMs' + offset >= timeMs + offset` or `endTimeMs' + offset >= timeMs' + offset >= timeMs +
   * offset`. So if this note has not expired by the conservative bound, no later note has either,
   * and stopping is correct. Anchoring the break on each note's real expiry instead would be the
   * bug this paragraph exists to prevent: a live long arc ahead of an ordinary note would stop the
   * scan before the ordinary note, and its Miss would never happen — silently, because the card
   * still adds up.
   *
   * An **open arc is skipped**, and skipped without breaking: it is not expired by definition while
   * its gesture is in progress, and the notes after it must still be scanned.
   */
  const expiryOffsetMs = expiryMsFor(0, next.config.windows, next.config.missGraceMs);
  for (const note of next.notes) {
    if (!(time > note.timeMs + expiryOffsetMs)) break;
    if (next.judgements[note.index] !== undefined) continue;
    if (next.openHolds[note.index] !== undefined) continue;
    // An arc being traced is not auto-missed (D8); the loop continues rather than breaking, because
    // the conservative bound above is what the break reads.
    if (next.openLaneChanges[note.index] !== undefined) continue;

    const anchorMs = expiryAnchorMs(note);
    due.push({ at: anchorMs + expiryOffsetMs, kind: 'expiry', note });
  }

  due.sort((a, b) => a.at - b.at || a.note.index - b.note.index);

  for (const event of due) {
    if (next.status !== 'playing') break;
    if (event.kind === 'tail') {
      const open = next.openHolds[event.note.index];
      if (!open) continue;
      const openHolds = { ...next.openHolds };
      delete openHolds[event.note.index];
      const holdPointers = { ...next.holdPointers };
      delete holdPointers[open.pointerId];
      // The pointer is still down at the tail: contact was kept for the whole note, so the
      // verdict is a Perfect — the same answer `releaseAt` gives a release inside the tail's
      // tolerance, which is what keeps the clock and a late `up` from disagreeing. The
      // diagnostics delta is the head's press for the reason `releasePointer` gives.
      next = resolveNote(
        { ...next, openHolds, holdPointers },
        event.note,
        'perfect',
        wallClockMs,
        { inputTimeMs: open.pressTimeMs },
      );
      continue;
    }

    if (event.kind === 'arc-tail') {
      const arc = next.openLaneChanges[event.note.index];
      if (arc === undefined) continue;
      /*
       * The finger was still down when the note ran out, so the decision is where it was last seen.
       * A stationary finger is the case this exists for, and it is not a failure: `laneChangeJudge`
       * asks where the finger is, not when it left, so a `released: false` decision on the end pad
       * after a real crossing is a Perfect.
       */
      next = resolveArc(
        next,
        event.note.index,
        { point: arc.lastPoint, pointMs: arc.lastPointMs, released: false },
        wallClockMs,
        next.trails[arc.pointerId],
      );
      continue;
    }

    if (next.judgements[event.note.index] !== undefined) continue;
    /*
     * The real expiry, not just the conservative bound the scan broke on. An arc's anchor is its
     * authored end, so its window can still be open at a `time` that has passed `timeMs + offset` —
     * the scan visits it (the break is conservative), and this line is what says "not yet".
     * `isExpired`'s rule is exclusive, so `at < time` and not `at <= time`.
     */
    if (!(time > event.at)) continue;
    next = resolveNote(next, event.note, 'miss', wallClockMs);
  }

  if (next.status !== 'playing') return next;

  /*
   * D7's second trigger: **a frame that crossed a performed arc's authored settle**.
   *
   * A late-but-in-window release flips `performed` at the release; `lanes.ts` then makes the lane
   * have been open or closed since the arc's authored end, so the notes that spawned *before* the
   * authored end were routed against the old set. `reResolveFrom` pins those (they had spawned) and
   * folds only the ones that had not, which is exactly the set this frame just brought into the
   * world. Every other frame fires this at most once over one or two arcs; the loop is over
   * `laneModel.changes` (1–4), never over the chart.
   */
  next = reResolveSettledArcs(next, state.songTimeMs);

  if (next.status !== 'playing') return next;

  // Cleared: every note judged (`chartComplete`, the same rule `resolveNote` must not fail on), and
  // the song past the last note's end.
  if (!chartComplete(next)) return next;

  const lastEndMs = next.notes.reduce(
    (latest, note) => Math.max(latest, note.endTimeMs ?? note.timeMs),
    Number.NEGATIVE_INFINITY,
  );
  if (time >= lastEndMs) return clear(next, wallClockMs);
  return next;
}

/* -------------------------------------------------------------------------- */
/* Derivations                                                                */
/* -------------------------------------------------------------------------- */

/** How many notes have a final judgement. */
export function judgedCount(state: GameplayState): number {
  return Object.keys(state.judgements).length;
}

/** How many notes are still open — unjudged, whether or not a hold is being sustained. */
export function pendingCount(state: GameplayState): number {
  return state.notes.length - judgedCount(state);
}

/**
 * The lanes the player currently has — **drawn**, which is open *or* in flux (§3.1).
 *
 * One `laneStatesAt` call per derive, never one per lane: the states are a `LANE_ORDER`-keyed map,
 * so reading all six out of one derivation is the whole reason it returns a record rather than a
 * set. `activeLaneIndicesFor` and `lanePictureOf` both read this, so they cannot disagree about which
 * lanes the player has.
 *
 * In flux counts as drawn on purpose: an arc's lane is still drawn and still hittable while the
 * gesture that settles it is on screen — it is only closed *to new spawns*. The routable set is the
 * open lanes alone (`routableLanesAt`), and that is the fold's business, not the picture's.
 */
function liveLanesOf(state: GameplayState): LaneSet {
  const states = laneStatesAt(state.laneModel, state.songTimeMs, state.config.travelMs);
  return laneSetOf(LANE_ORDER.filter(id => states[id] !== 'closed'));
}

/**
 * The canonical lane indices the player currently draws, in `LANE_ORDER` order — membership, not a
 * prefix.
 *
 * Derived from the same drawn set `lanePictureOf` maps to lanes, so the two always describe the same
 * lanes. The renderer maps the picture's `live` to `config.lanes` and drops the rails of every lane
 * outside it, which is what makes a lane change *visible*: a rail appearing at spawn and vanishing
 * at settle is the picture of a lane change landing.
 *
 * Membership rather than a count, and that is the whole reason this accessor exists beside the
 * picture: phase 3's `rowCount` made a non-prefix lane set unreachable to the renderer, which sliced
 * `layout.lanes` and drew `upperLeft` where `left` now was. The count is gone; a set is what the
 * drawing takes.
 */
export function activeLaneIndicesFor(state: GameplayState): readonly LaneIndex[] {
  const live = liveLanesOf(state);
  const indices: LaneIndex[] = [];
  LANE_ORDER.forEach((id, index) => {
    if (live.includes(id)) indices.push(index as LaneIndex);
  });
  return indices;
}

/*
 * `LaneTargetState` and `LaneTargetStates` are declared in `@/game/geometry` — moved there in phase
 * 4's milestone 4, with their doc comments, so the renderer can name them without importing this
 * module (`playfield.test.ts`'s scope guard forbids that, and D3 is why nobody has to weaken it).
 * Re-exported here so this file's callers and its tests keep the imports they have always used.
 */
export type { LaneTargetState, LaneTargetStates };

/** `solid` outranks `ghost`, which outranks `hidden` — see `raise` in `laneTargetStates`. */
const TARGET_STRENGTH: Record<LaneTargetState, number> = { hidden: 0, ghost: 1, solid: 2 };

/**
 * Has this note reached its spawn instant — `timeMs − travelMs`, with `lanes.ts#windowStartMs`'s
 * finite guard.
 *
 * Mirrored rather than imported (`windowStartMs` is private to `lanes.ts`) so that the ghost and the
 * in-flux window agree on the head of a hand-built fixture with a non-finite `travelMs`: both
 * collapse onto the head rather than one of them opening a window the other never sees.
 */
function hasSpawned(noteTimeMs: number, travelMs: number, timeMs: number): boolean {
  return (Number.isFinite(travelMs) ? noteTimeMs - travelMs : noteTimeMs) <= timeMs;
}

/**
 * Has this note **landed** — finished its flight and been judged for good?
 *
 * Not the same question as "is it judged", and the difference is the hold: a hold's head is judged
 * at the press (`resolveNote` writes the tier then), while its body is still in flight, so
 * `judgements[note.index]` is already set for a note that is emphatically still on its way. Reading
 * "unjudged" as "in flight" would therefore drop a sustained hold out of rule 3 and make §4.4's
 * "their target stays drawn until the last of them lands" false for the one note that can actually
 * still be in the air when a lane settles — a tap's flight is exactly `travelMs`.
 *
 * So a note has landed when it has a judgement *and* is not an open hold. A head that missed, or an
 * expiry, resolves with no open hold and therefore lands immediately: nothing more is coming to that
 * lane.
 */
function hasLanded(state: GameplayState, note: NoteInstance): boolean {
  if (state.judgements[note.index] === undefined) return false;
  return state.openHolds[note.index] === undefined;
}

/**
 * Every lane's **target** at this instant — solid, ghost or hidden (§4.4 and §6).
 *
 * The renderer's other half of a lane change. `activeLaneIndicesFor` says which lanes are *drawn*
 * (`open` or in flux); this says what to draw **at** them, and the two are deliberately different
 * questions — which is the finding phase 4 has to be handed rather than left to guess:
 *
 * - a closing arc's lane is *drawn* with **no** target at all, since it is about to disappear;
 * - a lane whose rail has already gone can still hold a **solid** target, because §4.4 says of the
 *   notes already in flight "their target stays drawn until the last of them lands".
 *
 * So a renderer that derived targets from `activeLaneIndicesFor` would draw the first case wrong and
 * drop the second. Rails come from the lane set; targets come from here.
 *
 * # Three rules, three clocks
 *
 * The plan's §4.4/§6 rules are kept as three separate facts and then composed, rather than written
 * as one `laneStatesAt` chain — the chain would hide every ghost behind the closed-lane rule, since
 * the lane a ghost is drawn on **is** in flux (not open) at exactly the instant that matters:
 *
 * 1. **Liveness — the lane's own clock (`laneStatesAt`).** One call per derive, never one per lane,
 *    and an `open` lane's target is solid. No other clock is consulted.
 * 2. **The arc's life — spawn, release, Miss.** An **opening** arc's effective end lane
 *    (`note.toLane`, the resolved pair, so the ghost is drawn where the release must land) is a
 *    ghost from the arc's spawn until it is judged; it is **solid from the release** (§6: "The
 *    target becomes solid at the release") and **hidden once its Miss is final**. Solidity and
 *    liveness are therefore two instants before the lane settles: the release makes the target
 *    solid, the authored end makes the lane open. A performed arc's contribution stops at its own
 *    authored end — from then on rule 1 owns the lane, which is what lets a later closing arc take
 *    the target away again.
 * 3. **The notes' clock — the last one lands.** Any lane with an **unjudged, already-spawned** note
 *    in flight on it is solid, and keeps being solid for as long as the last such note is. This is
 *    §4.4's closing clause, and it is the one rule that can outlive the rail it belongs to.
 *
 * # Composition order is load-bearing
 *
 * Strongest wins: `solid > ghost > hidden`. A note flying at a lane now cannot be less true than "a
 * target is coming", and an arc's ghost cannot hide a lane that is open. A final Miss does not
 * override a solid either, for the same reason: a Miss hides the *arc's* promise, not a note that is
 * already in the air.
 *
 * # Two exclusions, and neither is cosmetic
 *
 * **`laneChange`** notes do not count as in flight on their own lane: a closing arc's unjudged head
 * sits on the very lane it is closing, so counting it would make rule 3 trivially true and leave the
 * §4.4 clause unreachable. **`break`** notes do not either: their target is the playfield centre
 * (`config.centre`), a lane they never land on.
 *
 * A `hold` counts until its tail, because that is when it lands — and a hold is the note that makes
 * "unjudged" the wrong test for this rule: its head is judged at the press, so `judgements` is
 * already set while its body is still in flight. `hasLanded` is that distinction, and a tap never
 * needs it, since a tap's flight is exactly `travelMs` and can never still be open at a settle.
 *
 * # Indexing and cost
 *
 * Arcs are paired positionally with `state.notes`, on `SessionConfig.notes`'s documented invariant
 * that `index` and array position never diverge: `start` builds `laneModel.changes` from exactly the
 * notes `plannedArcs` accepts, in chart order, with no filtering between them. The kind of each arc
 * comes from `refoldChange` — the chart's intent, repaired against the run — rather than from the
 * resolved endpoints alone, so a flipped arc names the lane it is really drawn between. That is one
 * `refoldChange` per arc (1–4) per call, and the drive is a walk over the notes already in hand, so
 * a frame costs one `laneStatesAt`, O(notes) hasLanded lookups and one refold per arc — never one
 * `laneStatesAt` or one note scan per lane.
 *
 * A **failed** run drops its open arcs without judging them (`fail`), so the picture can freeze
 * with a ghost still showing. That is harmless — the run is over and nothing is drawn — and it is
 * recorded here rather than patched, because inventing a verdict for an arc nobody released would
 * be the thing `fail` exists to avoid.
 */
export function laneTargetStates(state: GameplayState): LaneTargetStates {
  const config = state.config;
  const timeMs = state.songTimeMs;

  const targets = {} as LaneTargetStates;
  for (const id of LANE_ORDER) targets[id] = 'hidden';

  /** Keep the strongest claim on a lane; `solid > ghost > hidden`. */
  const raise = (lane: LaneId, to: LaneTargetState): void => {
    if (TARGET_STRENGTH[to] > TARGET_STRENGTH[targets[lane]]) targets[lane] = to;
  };

  // Rule 1 — the lane's own clock, one `laneStatesAt` for all six lanes.
  const states = laneStatesAt(state.laneModel, timeMs, config.travelMs);
  for (const id of LANE_ORDER) {
    if (states[id] === 'open') raise(id, 'solid');
  }

  // Rule 3 — one pass over the notes, never one per lane.
  for (const note of state.notes) {
    if (note.type === 'laneChange' || note.type === 'break') continue;
    if (hasLanded(state, note)) continue;
    if (!hasSpawned(note.timeMs, config.travelMs, timeMs)) continue;
    raise(note.geometry.id, 'solid');
  }

  /*
   * Rule 2 — the arc's own life. Only an **opening** arc has a ghost: a closing arc's destination is
   * already open (rule 1) and its source lane is rule 3's business. The orientation comes from
   * `refoldChange` (the chart's intent, repaired against the run) and the lane from the resolved
   * note, so a flipped arc ghosts the lane it is really drawn towards.
   *
   * The changes are paired positionally: `start` builds `laneModel.changes` from exactly the notes
   * `plannedArcs` accepts, in chart order, with no filtering between them — the same pairing
   * `releasePointer` relies on. The walk is over `state.notes` rather than a fresh `plannedArcs`
   * array so this allocates nothing on a per-frame path.
   */
  let changeIndex = 0;
  for (const note of state.notes) {
    if (note.type !== 'laneChange') continue;
    if (note.endTimeMs === undefined || note.toLane === undefined) continue;
    const change = state.laneModel.changes[changeIndex];
    changeIndex += 1;
    if (change === undefined) continue;

    if (refoldChange(change.spec, state.laneModel, config.lanes).kind !== 'opening') continue;

    if (change.performed) {
      // Solid at the **release**, held only until the lane settles: at the authored end rule 1 owns
      // the lane, which is what lets a later closing arc take the target away again.
      if (timeMs < note.endTimeMs) raise(note.toLane, 'solid');
      continue;
    }
    // A Miss is final, and it was never a solid — the ghost goes with the verdict, not the clock.
    if (state.judgements[note.index] !== undefined) continue;
    // Before the spawn there is nothing on screen to be a ghost of.
    if (!hasSpawned(note.timeMs, config.travelMs, timeMs)) continue;
    raise(note.toLane, 'ghost');
  }

  return targets;
}

/* -------------------------------------------------------------------------- */
/* The lane picture — phase 4, milestone 4                                    */
/* -------------------------------------------------------------------------- */

/**
 * One planned lane-change arc, as the arc layer draws it — phase 4, milestone 5.
 *
 * Every field is **resolved**: `from`/`to` are the run's own targets, not the reference layout's,
 * and `startLane`/`endLane` are the lanes the note was folded onto. That is the whole point of the
 * picture carrying them (phase 3's D5, drawn): a renderer that read `config.notes` would draw the
 * authored pair, and one that read `laneById` would put the arc on the targets of the **reference**
 * layout — right at 1600 px and ~40 px wrong at 2027.
 *
 * `headMs` is the note's `timeMs` (the press) and `endMs` its authored end (the release), so the
 * fill's fraction is `arcFillProgress(headMs, endMs, songTime)` and nothing here has to know what
 * that means. `spawnMs` is the head less the run's `travelMs` — the instant the arc appears, which
 * the layer culls on.
 */
export type LaneArc = {
  /** The note's index, so a caller can name the arc a judgement is filed under. */
  readonly index: number;
  /** The **resolved** start lane — the note's folded `geometry.id`. */
  readonly startLane: LaneId;
  /** The **resolved** end lane — `note.toLane`, already the refolded end. */
  readonly endLane: LaneId;
  /** The start target: `hitTargetCentre` of the resolved start lane. */
  readonly from: Point;
  /** The end target, resolved from `config.lanes` exactly as `endTargetFor` does. */
  readonly to: Point;
  /** When the arc appears: `headMs − travelMs`, with `hasSpawned`'s finite guard. */
  readonly spawnMs: number;
  /** The press instant — the fill starts here. */
  readonly headMs: number;
  /** The authored end — the fill is full here, and the arc is drawn until then. */
  readonly endMs: number;
  /** The kind the chart intended, repaired against the run (`refoldChange`). */
  readonly kind: LaneChangeKind;
};

/**
 * Every planned arc, in chart order, as the layer draws it — **unfiltered by time**.
 *
 * Deliberately not narrowed to a visibility window here. An array of 1–4 arcs keeps its identity for
 * the whole run, which is what lets the route's memo hand it to a `memo`ed layer and have the memo
 * hold; the layer culls per frame from `spawnMs`/`endMs`, where a number costs nothing. Filtering
 * here would allocate a fresh array on every spawn and every settle — twice per arc, on the JS
 * thread — to save the layer an `if`.
 *
 * # The pairing, and why it is positional
 *
 * `state.laneModel.changes[i]` is the i-th arc, because `start` builds the model from exactly the
 * notes `plannedArcs` accepts, in chart order, with no filtering between them — the same invariant
 * `laneTargetStates` and `releasePointer` already rely on. A note `plannedArcs` would skip (a
 * `laneChange` with no `endTimeMs` or no `toLane`, unreachable for a parsed chart) is skipped here
 * too, and skipped *before* the index advances, which is what keeps the pairing exact.
 *
 * # The end target is `endTargetFor`'s, not `laneById`'s
 *
 * `endTargetFor` resolves the end lane against the **run's** `config.lanes` and falls back to the
 * reference layout only for an id the run does not carry. Re-spelling that lookup here would be a
 * second copy of a rule that decides where a release is judged to land — and the wrong source
 * (`laneById`) is invisible at 1600 px, which is the width every fixture used before phase 4.
 */
function arcsOf(state: GameplayState): LaneArc[] {
  const config = state.config;
  const arcs: LaneArc[] = [];

  let changeIndex = 0;
  for (const note of state.notes) {
    if (note.type !== 'laneChange') continue;
    if (note.endTimeMs === undefined || note.toLane === undefined) continue;

    const change = state.laneModel.changes[changeIndex];
    changeIndex += 1;
    if (change === undefined) continue;

    const to = endTargetFor(state, note);
    if (to === undefined) continue;

    arcs.push({
      index: note.index,
      startLane: note.geometry.id,
      endLane: note.toLane,
      from: note.target,
      to,
      // `lanes.ts#windowStartMs`'s finite guard, mirrored here for `hasSpawned`'s reason: a hand-built
      // fixture with a non-finite `travelMs` collapses onto the head rather than opening a window the
      // ghost never sees.
      spawnMs: Number.isFinite(config.travelMs) ? note.timeMs - config.travelMs : note.timeMs,
      headMs: note.timeMs,
      endMs: note.endTimeMs,
      kind: refoldChange(change.spec, state.laneModel, config.lanes).kind,
    });
  }

  return arcs;
}

/**
 * One character per (lane state, target state) pair — `signatureOf`'s alphabet.
 *
 * Nine combinations, nine distinct characters, so a signature reads lane by lane and positionally:
 * character `i` is `LANE_ORDER[i]`. Total by construction over the two unions, which is what lets
 * `signatureOf` be a table lookup rather than a conditional chain nobody can count.
 *
 * The alphabet is grouped so a glance at a signature says which clock moved:
 *
 * - `a`–`f` — the lane and its target agreeing: `hidden` on closed (`a`), opened (`c`), in flux
 *   (`f`);
 * - `g`–`i` — the two **disagreements**, which are the states this whole derivation exists for: a
 *   lane drawn with nothing at it (`g`), a lane drawn faintly with a target waiting on it (`d`, and
 *   `e` once the release makes it `solid`), and a target outliving its rail (`b`, §4.4's clause).
 *
 * A `ghost` cannot occur on an `open` lane (`laneTargetStates`' rule 2), and the table lists it
 * anyway: being total over both unions is what makes the lookup safe for a state a hand-built
 * fixture could produce, and a `hidden` character on a drawn lane is exactly the picture a closing
 * arc's source lane has.
 */
const ONE_CHAR_PER_LANE: Record<LaneState, Record<LaneTargetState, string>> = {
  closed: { hidden: 'a', ghost: 'b', solid: 'c' },
  inFlux: { hidden: 'f', ghost: 'd', solid: 'e' },
  open: { hidden: 'g', ghost: 'h', solid: 'i' },
};

/**
 * One character per lane **id**, in `LANE_ORDER` order — the arc characters' alphabet.
 *
 * A digit rather than a letter, so an arc's three-character group in a signature reads as
 * `"23c"` (lane 2 → lane 3, closing) and cannot be confused with a lane's own state character.
 * Total over `LaneId` by construction, which is what lets `signatureOf` index it.
 */
const ONE_CHAR_PER_LANE_ID: Record<LaneId, string> = LANE_ORDER.reduce(
  (table, id, index) => {
    table[id] = String(index);
    return table;
  },
  {} as Record<LaneId, string>,
);

/** One character per arc kind — the third character of an arc's group in the signature. */
const ONE_CHAR_PER_ARC_KIND: Record<LaneChangeKind, string> = { opening: 'o', closing: 'c' };

/**
 * The signature of one instant: one character per `LANE_ORDER` lane, in that order, then three per
 * planned arc.
 *
 * Built from exactly the derivations the picture is built from, so the string cannot describe a
 * picture the run is not drawing.
 *
 * # Anything the picture gains belongs in here
 *
 * The signature is the `useMemo` key `app/game.tsx` hands the lane picture, so it is a **complete**
 * description of that picture or the memo serves a stale one: a field added to `LanePicture` without
 * a matching character here is invisible until someone notices the jank or a lane that should have
 * moved. That is the trade D4 makes — six rails off the per-frame render path in exchange for a
 * string that has to be kept total — and `lanePictureOf(state).signature` is this same string, so a
 * caller can always ask the picture what it was built from.
 *
 * # Why an arc's characters name its lanes and not just its kind
 *
 * Phase 4 milestone 5 appends **three** characters per arc: start lane id, end lane id, kind. The
 * kind alone would miss the case the memo key exists for — a refold can re-pick an arc's endpoints
 * while its kind stays `opening` (an opening arc whose destination lane was taken by an earlier
 * missed arc is still an opening arc), and a route keyed on the kind would then go on drawing the
 * arc to the lane it used to end on. The lane **ids** are what the drawing is a function of.
 *
 * The lane characters alone would miss it too: `arcs` is a fourth field of the picture whose
 * contents change without any lane's state changing, since a re-resolve moves endpoints that sit on
 * lanes which are already `inFlux` either way.
 *
 * # Cost
 *
 * One `laneStatesAt` here plus one inside `laneTargetStates` (plus its O(notes) note walk), and then
 * one walk over the notes for the arcs plus one `refoldChange` per arc (1–4). That is a third
 * O(notes) pass per frame — the deleted `rowCount` spent one `laneStatesAt` and no walk — and it is
 * deliberate: it is what keeps `arcs`, the targets and the two lane sets agreeing, and re-deriving
 * them separately would be more work, not less. Do not "optimise" `laneTargetStates`' rule-3 walk or
 * `arcsOf` out to pay for it — the last note landing is what makes a rail-less target disappear, and
 * the resolved pair is what makes a refolded arc draw where it is judged.
 */
function signatureOf(states: LaneStates, targets: LaneTargetStates, arcs: readonly LaneArc[]): string {
  let signature = '';
  for (const id of LANE_ORDER) signature += ONE_CHAR_PER_LANE[states[id]][targets[id]];
  for (const arc of arcs) {
    signature += ONE_CHAR_PER_LANE_ID[arc.startLane];
    signature += ONE_CHAR_PER_LANE_ID[arc.endLane];
    signature += ONE_CHAR_PER_ARC_KIND[arc.kind];
  }
  return signature;
}

/**
 * One instant's lane picture as a **string** — the thing `app/game.tsx` memoises on.
 *
 * Pure, cheap enough for every frame, and equal for two identical instants however they were
 * produced: it reads the lane model, the notes and the judgements, and nothing else. It changes at
 * an arc's **spawn** and at its authored **settle** (§4.4's two instants), at a release, at an arc's
 * final Miss, and at a note's spawn and landing — because rule 3's `hidden → solid` is part of the
 * picture too. Between those instants it is constant, which is what makes the memo hold rather than
 * merely exist.
 */
export function laneSignatureOf(state: GameplayState): string {
  const states = laneStatesAt(state.laneModel, state.songTimeMs, state.config.travelMs);
  return signatureOf(states, laneTargetStates(state), arcsOf(state));
}

/**
 * The lane picture the playfield is drawn from — **one** derivation of the run, per frame.
 *
 * `live` and `flux` are `Lane` objects from the run's own `config.lanes`, in `LANE_ORDER` order, so
 * the renderer maps them straight to geometry and never re-derives a lane index or reaches for
 * `laneById` (the reference layout — right only at 1600 px wide).
 *
 * `flux ⊆ live` by construction rather than by agreement: both are read out of one `laneStatesAt`,
 * and a lane that is in flux is not closed, so it is drawn. `targets` is the *other* derivation —
 * `laneTargetStates`, over all six lanes — and that split is the point of the shape (D5): rails
 * follow the drawn set, targets follow the target states, and a `solid` target therefore survives
 * its rail on the last note's clock (§4.4's closing clause). Flattening the two would lose that.
 *
 * `signature` is `laneSignatureOf(state)`'s own string, computed here from the same three
 * derivations rather than by a second call, so the memo key and the picture cannot disagree.
 *
 * `arcs` is phase 4 milestone 5's: each planned arc's **resolved** endpoints, its spawn instant, its
 * authored span and its kind — everything the arc layer draws from and nothing it has to derive. The
 * array is unfiltered by time on purpose (`arcsOf` says why): one identity for the run, culled per
 * frame inside the layer.
 */
export type LanePicture = {
  /** The lanes whose rails are drawn, `LANE_ORDER` order, from the run's `config.lanes`. */
  live: readonly Lane[];
  /** The subset of `live` that is `inFlux` — drawn faint, because it is not yet the player's. */
  flux: readonly Lane[];
  /** What to draw **at** each lane, all six: `solid` ring and bracket, `ghost` ring only, else none. */
  targets: LaneTargetStates;
  /** Every planned arc in chart order, resolved — see `LaneArc`. */
  arcs: readonly LaneArc[];
  /** The `useMemo` key: a complete description of this picture at this instant. */
  signature: string;
};

/**
 * The lane picture at the run's own instant — see `LanePicture`.
 *
 * Four props' worth of one derivation, so the renderer can take a set instead of a count: phase 3's
 * `rowCount` forced `Playfield` to slice `layout.lanes`, which drew `upperLeft` where `left` now is
 * as soon as a lane set was not a prefix — and a closing arc opening another lane makes one. The
 * picture is a set all the way to the drawing, so the prefix bug cannot come back.
 */
export function lanePictureOf(state: GameplayState): LanePicture {
  const config = state.config;
  const states = laneStatesAt(state.laneModel, state.songTimeMs, config.travelMs);
  const targets = laneTargetStates(state);
  const arcs = arcsOf(state);

  const lanes = config.lanes;
  const live: Lane[] = [];
  const flux: Lane[] = [];
  for (const lane of lanes) {
    const state_ = states[lane.id];
    if (state_ === 'closed') continue;
    live.push(lane);
    if (state_ === 'inFlux') flux.push(lane);
  }

  return { live, flux, targets, arcs, signature: signatureOf(states, targets, arcs) };
}

/**
 * The mid-run invariant, as a number: `perfect + great + good + bad + miss`.
 *
 * Equal to `judgedCount` at every instant and to `noteCount` when the run is over.
 * Exported so `session.test.ts` can assert the identity through random sequences
 * without reaching into the counts record by hand.
 */
export function countedTotal(state: GameplayState): number {
  return JUDGEMENTS.reduce((total, judgement) => total + state.counts[judgement], 0);
}

/**
 * The finished run's `GameplayResult`.
 *
 * Throws when the run is still in flight: a results card for a run that has not
 * finished is not a partial answer, it is the wrong question, and a caller that can
 * return one would put the outro on screen mid-song.
 *
 * # The finished invariant, and why it is about the judgements rather than the chart
 *
 * Two things are checked, and they are the whole of "the card adds up":
 *
 * 1. **Every judgement is counted exactly once** — the five counts sum to the number of notes
 *    carrying a judgement. This is `countedTotal === judgedCount` at the instant the run ends,
 *    and it is what `types.ts` states.
 * 2. **No more judgements than notes** — a counted total above the chart's length would mean a
 *    note was judged twice, which the one-judgement-per-note rule forbids.
 *
 * A **failed** run legitimately has fewer judgements than notes: `fail()` does not invent misses
 * for notes that never reached the judgement line, because the player never played them. So
 * `noteCount` reports the notes actually resolved rather than the chart's length — the same
 * meaning `docs/telemetry-schema.md` already gives the field ("total notes judged") — and the card
 * describes the portion of the chart the run reached.
 */
export function result(state: GameplayState): GameplayResult {
  if (state.status !== 'cleared' && state.status !== 'failed') {
    throw new Error(`session: result() called on a run that is still ${state.status}`);
  }

  const total = countedTotal(state);
  const judged = judgedCount(state);
  if (total !== judged) {
    throw new Error(
      `session: the judgement counts sum to ${total} but ${judged} notes carry a judgement — ` +
        'every judgement must be counted exactly once (phase-3 plan decision 3)',
    );
  }
  if (judged > state.notes.length) {
    throw new Error(
      `session: ${judged} notes carry a judgement but the chart has ${state.notes.length} — ` +
        'a note was judged twice',
    );
  }

  const failed = state.status === 'failed';
  const grade: Grade = gradeFor(state.counts, failed);

  return {
    songId: state.config.songId,
    difficulty: state.config.difficulty,
    score: state.score,
    accuracy: accuracyFor(state.counts),
    grade,
    stamp: stampFor(state.counts, failed),
    judgementCounts: state.counts,
    maxCombo: state.maxCombo,
    noteCount: judged,
    outcome: failed ? 'failed' : 'cleared',
    finishedAtMs: state.finishedAtMs ?? 0,
  };
}

/** Re-exported so a caller can build a sample without importing `judgement.ts`. */
export type { PointerSample, PointerTrail };

/* -------------------------------------------------------------------------- */
/* The way out                                                                */
/* -------------------------------------------------------------------------- */

/** Why a run is being ended. The three exits of milestone 7's pause menu and handoff. */
export type EndReason = 'handoff' | 'restart' | 'quit';

/** Where the caller should go next. `results` and `select` are routes; `game` is a remount. */
export type EndDestination = 'results' | 'select' | 'game';

/**
 * What ending a run produces: the state to show, the card to publish (or not), and the
 * route to go to.
 *
 * A record rather than three separate functions, because the point of milestone 7's
 * "one `endSession()` path" is that **every** exit answers all three questions. A
 * caller cannot take the navigation without the card, or the card without the state.
 */
export type SessionEnd = {
  readonly state: GameplayState;
  readonly result: GameplayResult | null;
  readonly next: EndDestination;
};

/**
 * End a run — the single path restart, quit and the results handoff all take.
 *
 * - **`handoff`**: the run finished on its own. Produces the card and sends the caller to
 *   `/results`. Throws for a run that is still in flight, naming the status, with the
 *   same discipline `result()` uses: a card for a song still playing is the wrong
 *   question, and a caller that could get one would put Results on screen mid-song.
 * - **`restart`**: the same chart, a run that has judged nothing. `result` is `null` on
 *   purpose — a restart is not a finish, and publishing a card for it would make the
 *   abandoned attempt look like a result.
 * - **`quit`**: nothing but the way out. The run is returned untouched and `result` is
 *   `null`, because the milestone's rule is that quitting mid-song yields **no** result
 *   object: a card for an abandoned song is a score the player did not earn.
 *
 * # It performs no teardown, and that is the point
 *
 * The milestone's "exactly one `player.remove()`" is satisfied by **not adding a second
 * caller**: `useSongClock`'s unmount cleanup owns the release, and a restart is a
 * remount, so the old player is freed by the old mount's cleanup and the new one is
 * created by the new mount. Nothing here touches the player, the router or React — this
 * module is pure, and the composer that owns the no-double-navigation rule is the route.
 *
 * `wallClockMs` is the epoch ms that becomes `finishedAtMs` for a handoff, injected for
 * the reason the file header gives.
 */
export function endSession(
  state: GameplayState,
  reason: EndReason,
  wallClockMs?: number,
): SessionEnd {
  if (reason === 'handoff') {
    if (state.status !== 'cleared' && state.status !== 'failed') {
      throw new Error(
        `session: endSession('handoff') called on a run that is still ${state.status} — ` +
          'only a cleared or failed run has a card to hand over',
      );
    }

    // A run that may have cleared without a wall clock (a caller that omitted it) gets
    // the injected one here rather than reporting epoch 0 on the card's date line.
    const stamped =
      state.finishedAtMs === undefined && wallClockMs !== undefined
        ? { ...state, finishedAtMs: wallClockMs }
        : state;

    return { state: stamped, result: result(stamped), next: 'results' };
  }

  if (reason === 'restart') {
    return { state: restart(state), result: null, next: 'game' };
  }

  return { state, result: null, next: 'select' };
}

